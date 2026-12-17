import { createHash } from "node:crypto";
import { ApiError } from "@/lib/http";
import { decodeHtmlEntities } from "@/lib/html-entities";
import { createServiceSupabase } from "@/lib/supabase/server";
import { discoverCategoriesOf, matchesDiscoverScope } from "@/lib/youtube-process/discover";
import { channelRow, finderRow, HOT_CATEGORIES, isStopped, recentGain, type FinderChannel, type Point } from "@/lib/youtube-process/finder";
import type { RequestActor } from "./auth";
import { readChannelStyles } from "./youtube-channel-styles";
import { apiKey, COUNTRIES, failed, MARKS, readRows, refreshVideos, VIDEOS, videoOf, type Stored } from "./youtube-finder";
import { chunks, youtube } from "./youtube-discover";

// 채널 찾기 · 채널 분석 · 핫 비디오 (대표 2026-12-16). Quota: a channel search is 100 units + 1 for the channels' numbers; opening a
// channel is 1 + up to 4 (its last 200 uploads) + their counts 4; a day's 핫 비디오 for one country is 6 lists (1 each) + counts.
// Everything is kept 12 hours (핫 비디오: the day), so opening it again spends nothing.
const CHANNELS_KIND = "youtube_finder_channels", CHANNEL_KIND = "youtube_finder_channel", HOT_KIND = "youtube_finder_hot", HOT_CHANNELS_KIND = "youtube_finder_hot_channels";
const CACHE_HOURS = 12, MAX_UPLOADS = 200;
type Country = keyof typeof COUNTRIES;
type RawChannel = { id?: string; snippet?: { title?: string; description?: string; publishedAt?: string; thumbnails?: Record<string, { url?: string }> };
  statistics?: { subscriberCount?: string; hiddenSubscriberCount?: boolean; videoCount?: string; viewCount?: string }; contentDetails?: { relatedPlaylists?: { uploads?: string } } };

const toChannel = (raw: RawChannel): FinderChannel => ({ id: raw.id!, title: decodeHtmlEntities(raw.snippet?.title ?? "채널"), about: decodeHtmlEntities(raw.snippet?.description ?? "").replace(/\s+/g, " ").slice(0, 200),
  thumb: raw.snippet?.thumbnails?.default?.url ?? raw.snippet?.thumbnails?.medium?.url ?? "", subscribers: raw.statistics?.hiddenSubscriberCount ? null : Number(raw.statistics?.subscriberCount ?? 0),
  videos: Number(raw.statistics?.videoCount ?? 0), views: Number(raw.statistics?.viewCount ?? 0), createdAt: raw.snippet?.publishedAt ?? null });

async function cached<T>(kind: string, cacheKey: string, sinceIso: string) {
  const { data, error } = await createServiceSupabase().from("os_records").select("id,metadata").eq("record_type", "content_package").eq("metadata->>packageKind", kind)
    .eq("metadata->>cacheKey", cacheKey).is("archived_at", null).gte("created_at", sinceIso).order("created_at", { ascending: false }).limit(1);
  if (error) throw failed();
  return data?.[0]?.metadata as T | undefined;
}
async function keep(actor: RequestActor | null, kind: string, title: string, metadata: Record<string, unknown>) {
  const service = createServiceSupabase();
  let owner = actor ? { id: actor.ownerId, team: actor.team } : null;
  if (!owner) { // the hourly run has no person: file it under whoever last used the finder
    const { data } = await service.from("os_records").select("owner_id,team").eq("record_type", "content_package").contains("tags", ["영상찾기"]).order("created_at", { ascending: false }).limit(1);
    if (!data?.[0]) return;
    owner = { id: data[0].owner_id as string, team: data[0].team as string };
  }
  const { error } = await service.from("os_records").insert({ record_type: "content_package", title, description: "", status: "done", priority: "normal",
    owner_id: owner.id, created_by: owner.id, updated_by: owner.id, team: owner.team, tags: ["영상찾기"], metadata: { packageKind: kind, ...metadata } });
  if (error) throw failed();
}
const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
const hash = (parts: unknown[]) => createHash("sha256").update(JSON.stringify(parts)).digest("hex");
const hiddenChannels = async (actor: RequestActor) => {
  const { data, error } = await createServiceSupabase().from(MARKS).select("target").eq("user_id", actor.ownerId).eq("kind", "hide_channel");
  if (error) throw failed();
  return new Set((data ?? []).map(row => row.target as string));
};

/** 채널 찾기: channels for a keyword with 구독자 · 영상 수 · 개설일 · 평균 조회수 (this person's removed channels left out). */
export async function searchChannels(actor: RequestActor, input: { q: string; country: Country; pageToken?: string }) {
  const cacheKey = hash(["channels1", input.q.toLowerCase(), input.country, input.pageToken ?? ""]);
  type Kept = { channels: FinderChannel[]; next: string | null; at: string };
  let kept = await cached<Kept>(CHANNELS_KIND, cacheKey, hoursAgo(CACHE_HOURS));
  const wasCached = Boolean(kept);
  if (!kept) {
    const key = apiKey();
    const found = await youtube<{ nextPageToken?: string; items?: { id?: { channelId?: string } }[] }>("search", { part: "snippet", type: "channel", q: input.q, maxResults: "50",
      regionCode: input.country, relevanceLanguage: COUNTRIES[input.country], ...(input.pageToken ? { pageToken: input.pageToken } : {}) }, key);
    const ids = [...new Set((found.items ?? []).map(item => item.id?.channelId).filter((id): id is string => Boolean(id)))];
    const raws = ids.length ? (await youtube<{ items?: RawChannel[] }>("channels", { part: "snippet,statistics", id: ids.join(",") }, key)).items ?? [] : [];
    const byId = new Map(raws.filter(raw => raw.id).map(raw => [raw.id!, toChannel(raw)]));
    kept = { channels: ids.flatMap(id => byId.get(id) ?? []), next: found.nextPageToken ?? null, at: new Date().toISOString() };
    await keep(actor, CHANNELS_KIND, `채널 찾기 · ${input.q}`, { cacheKey, q: input.q, country: input.country, ...kept });
  }
  return { channels: await present(actor, kept.channels), next: kept.next, at: kept.at, cached: wasCached };
}

/** Our channels: the channel cards that name their YouTube channel, each with its 분류 (주제 찾기's words). */
async function ourCards() {
  const { styles } = await readChannelStyles();
  return styles.flatMap((style, index) => /^UC[\w-]{22}$/.test(style.youtube ?? "") ? [{ id: style.youtube!, name: style.name, categories: discoverCategoriesOf(style, index === 0) }] : []);
}
/** A channel list as the screen shows it: this person's removed channels left out, 채널 분석 already, and which of ours it shares a topic with. */
async function present(actor: RequestActor, channels: FinderChannel[]) {
  const [off, watched, ours] = await Promise.all([hiddenChannels(actor), watchedChannels(), ourCards()]);
  const added = new Set([...watched.channels.map(channel => channel.id), ...ours.map(card => card.id)]);
  return channels.filter(channel => !off.has(channel.id)).map(channel => ({ ...channelRow(channel), watched: added.has(channel.id),
    overlap: ours.some(card => card.id === channel.id) ? undefined : ours.find(card => matchesDiscoverScope(`${channel.title} ${channel.about}`, "all", card.categories))?.name }));
}

/** 채널 분석 맨 위 우리 채널, each with 멈춤 (isStopped) counted from the counts already kept — null until its uploads were first read. */
export async function ourChannels() {
  const ours = await ourCards();
  if (!ours.length) return [];
  const { data, error } = await createServiceSupabase().from(VIDEOS).select("id,channel_id,info,views,points,watch_until").in("channel_id", ours.map(card => card.id)).limit(2000);
  if (error) throw failed();
  const rows = (data as Stored[]).map(row => finderRow(videoOf(row)));
  return ours.map(card => { const mine = rows.filter(row => row.channelId === card.id); return { id: card.id, title: card.name, stopped: mine.length ? mine.filter(row => isStopped(row)).length : null }; });
}

/** Hourly: our channels and the ones the team added are read again when 12 hours old, so their uploads stay counted every 3 hours (멈춤, 최근 48시간). */
export async function refreshTrackedChannels() {
  const ids = [...new Set([...(await ourCards()).map(card => card.id), ...(await watchedChannels()).channels.map(channel => channel.id)])];
  // ponytail: 40 channels an hour at most (about 10 quota units each per 12 hours); page through if the team adds more.
  return (await Promise.all(ids.slice(0, 40).map(id => keptChannel(null, id).then(() => id, () => null)))).filter(Boolean);
}

/** 채널 추적 (nexlev): each channel's view gain over the last 48 hours from the counts the hourly run keeps; a channel without two counts 48 hours apart is left out. */
export async function channelGain(ids: string[]) {
  const service = createServiceSupabase(), gain: Record<string, { gain: number; videos: number }> = {};
  // ponytail: one read per channel (up to 1,000 videos each); fine for the few dozen channels the team watches.
  await Promise.all(ids.map(async id => {
    const { data } = await service.from(VIDEOS).select("points").eq("channel_id", id).limit(1_000);
    for (const row of (data ?? []) as { points: Point[] }[]) {
      const views = recentGain(row.points ?? []);
      if (views === null) continue;
      gain[id] = { gain: Math.round((gain[id]?.gain ?? 0) + views), videos: (gain[id]?.videos ?? 0) + 1 };
    }
  }));
  return gain;
}

/** 채널 분석: the channels the team added, newest first. */
export async function watchedChannels() {
  const { data, error } = await createServiceSupabase().from(MARKS).select("target,label,by_name,created_at").eq("kind", "watch_channel").order("created_at", { ascending: false }).limit(200);
  if (error) throw failed();
  const seen = new Set<string>();
  return { channels: (data ?? []).filter(row => !seen.has(row.target as string) && seen.add(row.target as string))
    .map(row => ({ id: row.target as string, title: (row.label as string) || "채널", by: row.by_name as string, at: row.created_at as string })) };
}

/** One channel's numbers and its last 200 upload ids; read from YouTube (and the uploads counted again) when 12 hours old. */
async function keptChannel(actor: RequestActor | null, id: string) {
  type Kept = { channel: FinderChannel; ids: string[]; at: string };
  let kept = await cached<Kept>(CHANNEL_KIND, id, hoursAgo(CACHE_HOURS));
  if (!kept) {
    const key = apiKey();
    const raw = (await youtube<{ items?: RawChannel[] }>("channels", { part: "snippet,statistics,contentDetails", id }, key)).items?.[0];
    if (!raw?.id) throw new ApiError(404, "FINDER_CHANNEL_NOT_FOUND", "유튜브에서 이 채널을 찾지 못했어요.");
    const uploads = raw.contentDetails?.relatedPlaylists?.uploads, ids: string[] = [];
    // ponytail: the last 200 uploads only — page further if 퍼스트 히트 of older channels matters.
    for (let pageToken: string | undefined, page = 0; uploads && page < MAX_UPLOADS / 50; page++) {
      const body = await youtube<{ nextPageToken?: string; items?: { contentDetails?: { videoId?: string } }[] }>("playlistItems", { part: "contentDetails", playlistId: uploads, maxResults: "50", ...(pageToken ? { pageToken } : {}) }, key)
        .catch(() => ({ items: [], nextPageToken: undefined }));
      ids.push(...(body.items ?? []).map(item => item.contentDetails?.videoId).filter((video): video is string => Boolean(video)));
      if (!(pageToken = body.nextPageToken)) break;
    }
    if (ids.length) await refreshVideos(ids, key);
    kept = { channel: toChannel(raw), ids, at: new Date().toISOString() };
    await keep(actor, CHANNEL_KIND, `채널 분석 · ${kept.channel.title}`, { cacheKey: id, ...kept });
  }
  return kept;
}
/** 채널 분석: one channel's numbers and its last 200 uploads as finder rows. */
export async function analyzeChannel(actor: RequestActor, id: string) {
  const kept = await keptChannel(actor, id);
  return { channel: channelRow(kept.channel), rows: await readRows(actor, kept.ids), at: kept.at };
}

const kstDate = (ms = Date.now()) => new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);
type Hot = { date: string; country: Country; lists: Record<string, string[]>; at: string };

/** Store today's 핫 비디오 for one country unless it is already there: YouTube's 인기 chart, overall and for each 정보성 category. */
export async function storeHot(actor: RequestActor | null, country: Country) {
  const date = kstDate(), cacheKey = `${date}:${country}`;
  const had = await cached<Hot>(HOT_KIND, cacheKey, hoursAgo(48));
  if (had) return had;
  const key = apiKey();
  const lists: Record<string, string[]> = {};
  await Promise.all(["all", ...HOT_CATEGORIES.map(([id]) => id)].map(async category => {
    // A category with no chart in this country answers with an error: an empty list.
    const body = await youtube<{ items?: { id?: string }[] }>("videos", { part: "id", chart: "mostPopular", regionCode: country, maxResults: "50", ...(category === "all" ? {} : { videoCategoryId: category }) }, key).catch(() => ({ items: [] }));
    lists[category] = (body.items ?? []).map(item => item.id).filter((id): id is string => Boolean(id));
  }));
  const ids = [...new Set(Object.values(lists).flat())];
  if (!ids.length) throw new ApiError(502, "YOUTUBE_SEARCH_FAILED", "유튜브 인기 영상을 불러오지 못했어요. 잠시 후 다시 해 주세요.");
  for (const part of chunks(ids, 100)) await refreshVideos(part, key);
  const hot: Hot = { date, country, lists, at: new Date().toISOString() };
  await keep(actor, HOT_KIND, `핫 비디오 · ${date} · ${country}`, { cacheKey, ...hot });
  return hot;
}

/** 핫 비디오: one day's list for a country (today's is fetched if nobody has yet) and the days that are stored. */
export async function hotVideos(actor: RequestActor, country: Country, date?: string) {
  const today = kstDate();
  const { data, error } = await createServiceSupabase().from("os_records").select("metadata").eq("record_type", "content_package").eq("metadata->>packageKind", HOT_KIND)
    .eq("metadata->>country", country).is("archived_at", null).gte("created_at", hoursAgo(15 * 24)).order("created_at", { ascending: false }).limit(40);
  if (error) throw failed();
  const stored = new Map((data ?? []).map(row => [(row.metadata as Hot).date, row.metadata as Hot]));
  const day = date ?? today;
  const hot = stored.get(day) ?? (day === today ? await storeHot(actor, country) : null);
  if (!hot) throw new ApiError(404, "FINDER_HOT_NOT_FOUND", "그날 저장한 목록이 없어요.");
  const ids = [...new Set(Object.values(hot.lists).flat())];
  return { date: hot.date, dates: [...new Set([today, ...stored.keys()])].sort().slice(-7), lists: hot.lists, rows: await readRows(actor, ids), at: hot.at };
}

/** 핫 채널 (교육: 「핫 채널 … 채널 개설일을 최신순으로 정렬」): the channels behind today's 정보성 핫 비디오 with their 성장 속도 — 1 unit per 50 channels, kept for the day. */
export async function hotChannels(actor: RequestActor, country: Country) {
  const hot = await storeHot(actor, country), cacheKey = `${hot.date}:${country}`;
  type Kept = { channels: FinderChannel[]; at: string };
  let kept = await cached<Kept>(HOT_CHANNELS_KIND, cacheKey, hoursAgo(48));
  const wasCached = Boolean(kept);
  if (!kept) {
    const videoIds = [...new Set(HOT_CATEGORIES.flatMap(([category]) => hot.lists[category] ?? []))], channelIds = new Set<string>();
    for (const part of chunks(videoIds, 200)) {
      const { data, error } = await createServiceSupabase().from(VIDEOS).select("channel_id").in("id", part);
      if (error) throw failed();
      for (const row of data ?? []) channelIds.add(row.channel_id as string);
    }
    const key = apiKey();
    const raws = (await Promise.all(chunks([...channelIds], 50).map(part => youtube<{ items?: RawChannel[] }>("channels", { part: "snippet,statistics", id: part.join(",") }, key)))).flatMap(body => body.items ?? []);
    kept = { channels: raws.filter(raw => raw.id).map(toChannel), at: new Date().toISOString() };
    await keep(actor, HOT_CHANNELS_KIND, `핫 채널 · ${hot.date} · ${country}`, { cacheKey, country, ...kept });
  }
  return { channels: await present(actor, kept.channels), next: null, at: kept.at, cached: wasCached };
}

/** 영상 상세 (뷰트랩): the description, tags and the channel's totals — 2 units, read when the detail opens, nothing stored. */
export async function videoInfo(id: string) {
  type Snippet = { items?: { snippet?: { description?: string; tags?: string[]; channelId?: string } }[] };
  const key = apiKey(), video = (await youtube<Snippet>("videos", { part: "snippet", id }, key)).items?.[0]?.snippet;
  if (!video) throw new ApiError(404, "FINDER_VIDEO_NOT_FOUND", "유튜브에서 이 영상을 찾지 못했어요.");
  const raw = video.channelId ? (await youtube<{ items?: RawChannel[] }>("channels", { part: "snippet,statistics", id: video.channelId }, key).catch(() => ({ items: [] }))).items?.[0] : undefined;
  return { description: decodeHtmlEntities(video.description ?? "").slice(0, 3000), tags: (video.tags ?? []).slice(0, 30), channel: raw?.id ? channelRow(toChannel(raw)) : null };
}

/** 댓글 모으기: a video's top comments by YouTube's own order (1 unit), most liked first. Nothing is stored. */
export async function videoComments(id: string) {
  type Thread = { snippet?: { topLevelComment?: { snippet?: { textOriginal?: string; authorDisplayName?: string; likeCount?: number; publishedAt?: string } }; totalReplyCount?: number } };
  const body = await youtube<{ items?: Thread[] }>("commentThreads", { part: "snippet", videoId: id, order: "relevance", maxResults: "50", textFormat: "plainText" }, apiKey())
    .catch(() => { throw new ApiError(502, "YOUTUBE_SEARCH_FAILED", "댓글을 불러오지 못했어요. 댓글을 막아 둔 영상일 수 있어요."); });
  return { comments: (body.items ?? []).map(item => { const top = item.snippet?.topLevelComment?.snippet;
    return { text: (top?.textOriginal ?? "").slice(0, 1000), by: top?.authorDisplayName ?? "", likes: top?.likeCount ?? 0, replies: item.snippet?.totalReplyCount ?? 0, at: top?.publishedAt ?? "" }; })
    .filter(comment => comment.text).sort((a, b) => b.likes - a.likes) };
}
