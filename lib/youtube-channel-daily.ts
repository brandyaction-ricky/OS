import { addDays, ytFormat } from "./youtube-channel-analytics.ts";

// 채널 하루 기록 (2026-11-29 요청): one record per registered YouTube channel per day, for the morning briefing.
export const CHANNEL_REGISTRY_TITLE = "유튜브 채널 등록부";
export const CHANNEL_DAILY_KIND = "youtube_channel_daily";
export type RegisteredChannel = { channelId: string; title: string; personal: boolean };
export type DailyVideo = { id: string; title: string; publishedAt: string; views: number; durationSeconds: number };

const CHANNEL_ID = /^UC[0-9A-Za-z_-]{22}$/;
/** Table rows of the registry document: any row with a channel ID cell. First cell = name; a cell saying 개인 = personal channel. */
export function parseChannelRegistry(markdown: string): RegisteredChannel[] {
  const rows = markdown.split("\n").filter((line) => line.trim().startsWith("|")).map((line) => line.split("|").slice(1, -1).map((cell) => cell.trim().replace(/`/g, "")));
  const channels = rows.flatMap((cells) => {
    const channelId = cells.find((cell) => CHANNEL_ID.test(cell));
    return channelId ? [{ channelId, title: cells[0] && cells[0] !== channelId ? cells[0] : channelId, personal: cells.some((cell) => cell === "개인") }] : [];
  });
  return [...new Map(channels.map((channel) => [channel.channelId, channel])).values()];
}

const formatters = new Map<string, Intl.DateTimeFormat>();
export function dayIn(at: string | Date, timeZone: string) {
  if (!formatters.has(timeZone)) formatters.set(timeZone, new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }));
  return formatters.get(timeZone)!.format(typeof at === "string" ? new Date(at) : at);
}

export function uploadsOn(videos: DailyVideo[], day: string, timeZone: string) {
  const same = videos.filter((video) => video.publishedAt && dayIn(video.publishedAt, timeZone) === day);
  const shorts = same.filter((video) => ytFormat(video.durationSeconds) === "shorts").length;
  return { total: same.length, long: same.length - shorts, shorts };
}

/** The video that gained the most views since the previous snapshot (a video new since then counts all its views). */
export function topGainer(videos: DailyVideo[], previous: Record<string, number> | null) {
  if (!previous) return null;
  const gains = videos.map((video) => ({ videoId: video.id, title: video.title, views: video.views - (previous[video.id] ?? 0) })).filter((item) => item.views > 0);
  return gains.sort((a, b) => b.views - a.views)[0] ?? null;
}

type Snapshot = { totalViews: number; subscriberCount: number | null; videoViews: Record<string, number> };
/** Public Data API path (no channel login): today's counts minus yesterday's snapshot of the same channel. */
export function dataApiDay(now: Snapshot, previous: Snapshot | null) {
  const net = previous && now.subscriberCount != null && previous.subscriberCount != null ? now.subscriberCount - previous.subscriberCount : null;
  return { views: previous ? Math.max(0, now.totalViews - previous.totalViews) : null, subscribersGained: null, subscribersLost: null, subscribersNet: net };
}

export const previousDay = (day: string) => addDays(day, -1);
