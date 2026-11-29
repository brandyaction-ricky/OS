import { createHash } from "node:crypto";
import { ApiError } from "@/lib/http";
import { createServiceSupabase } from "@/lib/supabase/server";
import { addDays, parseYtDays, ptDay } from "@/lib/youtube-channel-analytics";
import { CHANNEL_DAILY_KIND, CHANNEL_REGISTRY_TITLE, dataApiDay, dayIn, parseChannelRegistry, previousDay, topGainer, uploadsOn, type DailyVideo, type RegisteredChannel } from "@/lib/youtube-channel-daily";
import { youtubeAnalyticsConnected } from "./channel-metrics";
import { google } from "./youtube-channel-analytics";
import { channelVideos, youtube } from "./youtube-observation";
import { getYoutubeAccessToken, type YoutubeStoredConnection } from "./youtube-oauth";

// 채널 하루 기록: a channel with a YouTube Analytics login (브랜디액션) gets exact Pacific-day numbers that settle about 2 days late;
// any other registered channel (개인 채널 included) needs only its ID: the public counts are read once a day after midnight KST
// and the day's views and subscriber change are today's counts minus yesterday's.
// ponytail: the public path sees only the latest 50 uploads for 신규 공개 and 조회 1위; enough for a daily briefing.
const KST = "Asia/Seoul", PT = "America/Los_Angeles", REREAD_DAYS = 9;
const uuid = (parts: unknown[]) => { const hex = createHash("sha256").update(JSON.stringify(parts)).digest("hex"); return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`; };
const rowId = (channelId: string, day: string) => uuid(["yt-channel-day", channelId, day]);
type Rows = { columnHeaders?: unknown; rows?: unknown[][] };

async function registry() {
  const db = createServiceSupabase();
  const { data, error } = await db.from("os_documents").select("content_md").eq("title", CHANNEL_REGISTRY_TITLE).is("archived_at", null).order("updated_at", { ascending: false }).limit(1);
  if (error) throw new ApiError(503, "CHANNEL_REGISTRY_UNAVAILABLE", "유튜브 채널 등록부를 읽지 못했습니다.");
  return parseChannelRegistry(data?.[0]?.content_md ?? "");
}

async function publicCounts(channelId: string) {
  const item = (await youtube("channels", { part: "statistics,snippet", id: channelId }))[0] as { snippet?: { title?: string }; statistics?: { viewCount?: string; subscriberCount?: string; hiddenSubscriberCount?: boolean } } | undefined;
  if (!item) throw new ApiError(404, "CHANNEL_NOT_FOUND", "채널을 찾지 못했습니다.");
  return { title: item.snippet?.title ?? "", totalViews: Number(item.statistics?.viewCount ?? 0), subscriberCount: item.statistics?.hiddenSubscriberCount ? null : Number(item.statistics?.subscriberCount ?? 0) };
}

async function analyticsDays(token: string, channel: RegisteredChannel, videos: DailyVideo[], today: string) {
  const report = (params: Record<string, string>) => google<Rows>(`https://youtubeanalytics.googleapis.com/v2/reports?${new URLSearchParams({ ids: "channel==MINE", ...params })}`, token);
  const daily = await report({ startDate: addDays(today, -REREAD_DAYS), endDate: today, dimensions: "day", sort: "day", metrics: "views,subscribersGained,subscribersLost" });
  const days = parseYtDays(daily.columnHeaders, daily.rows ?? []);
  const latest = days.at(-1)?.day ?? null;
  const out = [];
  for (const day of days) {
    const top = (await report({ startDate: day.day, endDate: day.day, dimensions: "video", metrics: "views", sort: "-views", maxResults: "1" })).rows?.[0];
    const videoId = top ? String(top[0]) : "";
    const title = videos.find((video) => video.id === videoId)?.title
      ?? (videoId ? ((await youtube("videos", { part: "snippet", id: videoId }))[0]?.snippet?.title ?? "") : "");
    out.push({ day: day.day, tz: PT, views: day.views ?? 0, subscribersGained: day.subscribersGained ?? 0, subscribersLost: day.subscribersLost ?? 0,
      subscribersNet: (day.subscribersGained ?? 0) - (day.subscribersLost ?? 0), subscriberCount: null, uploads: uploadsOn(videos, day.day, PT),
      topVideo: videoId ? { videoId, title, views: Number(top![1] ?? 0) } : null, dataSource: "youtube_analytics", complete: true, latestAvailableDay: latest });
  }
  return out;
}

export async function syncChannelDaily(now = new Date()) {
  const db = createServiceSupabase(), measuredAt = now.toISOString();
  const [channels, { data: connections, error }] = await Promise.all([registry(), db.from("os_youtube_connections").select("*")]);
  if (error) throw new ApiError(503, "YOUTUBE_CONNECTIONS_UNAVAILABLE", "YouTube 연결을 읽지 못했습니다.");
  const linked = (connections ?? []) as YoutubeStoredConnection[];
  const fallbackOwner = linked[0]?.owner_id ?? null;
  const counts = { channels: channels.length, rows: 0, analytics: 0, public: 0, failures: 0 };
  for (const channel of channels) {
    try {
      const connection = linked.find((item) => (item as { channel_id?: string }).channel_id === channel.channelId && youtubeAnalyticsConnected(item));
      // A channel with no upload yet has no uploads playlist to read (404): count it as no videos.
      const videos: DailyVideo[] = (await channelVideos(channel).catch(() => [])).map((video) => ({ id: video.id, title: video.title, publishedAt: video.publishedAt, views: video.views, durationSeconds: video.durationSeconds }));
      const counted = await publicCounts(channel.channelId);
      const title = counted.title || channel.title;
      let days;
      if (connection) {
        days = await analyticsDays(await getYoutubeAccessToken(connection.owner_id, channel.channelId), channel, videos, ptDay(now));
        counts.analytics++;
      } else {
        // Run after midnight KST: the day that just ended. A run during the day writes today so far; the night run replaces it.
        const day = dayIn(new Date(now.getTime() - 3_600_000), KST);
        const { data: prior } = await db.from("os_records").select("metadata").eq("id", rowId(channel.channelId, previousDay(day))).maybeSingle();
        const previous = prior?.metadata?.snapshot ?? null;
        const snapshot = { totalViews: counted.totalViews, subscriberCount: counted.subscriberCount, videoViews: Object.fromEntries(videos.map((video) => [video.id, video.views])) };
        days = [{ day, tz: KST, ...dataApiDay(snapshot, previous), subscriberCount: counted.subscriberCount, uploads: uploadsOn(videos, day, KST),
          topVideo: topGainer(videos, previous?.videoViews ?? null), dataSource: "data_api", complete: previous != null, latestAvailableDay: day, snapshot }];
        counts.public++;
      }
      const owner = connection?.owner_id ?? fallbackOwner;
      const rows = days.map((day) => ({ id: rowId(channel.channelId, day.day), record_type: "channel_metric", title: `${title} ${day.day} 채널 하루`, description: "유튜브 채널 하루 기록",
        status: "done", brand: channel.personal ? "" : "브랜디액션", team: "콘텐츠", stage: "채널 자동 수집", owner_id: owner, created_by: owner, updated_by: owner,
        source_url: `https://www.youtube.com/channel/${channel.channelId}`, metric_current: day.views, metric_unit: "views",
        starts_at: day.tz === KST ? `${day.day}T00:00:00+09:00` : `${day.day}T12:00:00Z`,
        metadata: { kind: CHANNEL_DAILY_KIND, platform: "YouTube", channelId: channel.channelId, channelTitle: title, scope: channel.personal ? "personal" : "company",
          currentSubscriberCount: counted.subscriberCount, measuredAt, ...day } }));
      const { error: writeError } = await db.from("os_records").upsert(rows, { onConflict: "id" });
      if (writeError) throw new Error("channel day save failed");
      counts.rows += rows.length;
    } catch (reason) { console.error(JSON.stringify({ event: "channel_daily_failed", channel: channel.channelId, message: reason instanceof Error ? reason.message : String(reason) })); counts.failures++; }
  }
  return counts;
}
