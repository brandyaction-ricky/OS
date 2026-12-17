import { createHash } from "node:crypto";
import { z } from "zod";
import { ApiError } from "@/lib/http";
import { decodeHtmlEntities } from "@/lib/html-entities";
import { createServiceSupabase } from "@/lib/supabase/server";
import { finderRow, thinPoints, videoIdOf, type FinderVideo, type Keep, type Point } from "@/lib/youtube-process/finder";
import type { RequestActor } from "./auth";
import { chunks, seconds, youtube } from "./youtube-discover";

// 영상 찾기 (대표 2026-12-16, 뷰트랩식). Quota: a search is 100 units for 50 videos; their counts 1; each new channel's average
// (its last 50 uploads) 2, kept a week. Re-measuring is 1 unit per 50 videos: search finds every 3 hours for 3 days, collected
// ones daily — the counts 노출 확률 needs. A search is kept 12 hours, so the same search again (or 검색 내역) spends nothing.
const SEARCH_KIND = "youtube_finder_search";
const CACHE_HOURS = 12, WATCH_DAYS = 3, CHANNEL_AVG_DAYS = 7, MAX_NEW_CHANNELS = 60;
export const VIDEOS = "os_yt_finder_videos", MARKS = "os_yt_finder_marks";
export const COUNTRIES = { KR: "ko", US: "en", JP: "ja" } as const;

// 구조 보관함 (제목 구조 쪼개기에서 저장): one title's frame, its slots and what each slot does.
export const structureSchema = z.object({ frame: z.string().trim().min(3).max(160),
  slots: z.array(z.object({ key: z.string().regex(/^[A-D]$/), text: z.string().trim().min(1).max(80), meaning: z.string().trim().min(1).max(60) })).min(1).max(4),
  why: z.string().trim().max(160).default(""), example: z.string().trim().min(1).max(200), videoId: z.string().regex(/^[\w-]{11}$/).optional(),
  channelTitle: z.string().trim().max(100).default(""), views: z.number().int().min(0).optional() });

export const finderPostSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("search"), q: z.string().trim().min(1).max(120), country: z.enum(["KR", "US", "JP"]).default("KR"), pageToken: z.string().max(200).optional(), short: z.boolean().default(false) }),
  z.object({ action: z.literal("measure"), ids: z.array(z.string().regex(/^[\w-]{11}$/)).min(1).max(300) }),
  z.object({ action: z.literal("mark"), kind: z.enum(["collect", "hide_video", "hide_channel", "watch_channel"]), on: z.boolean(),
    targets: z.array(z.object({ id: z.string().min(1).max(64), label: z.string().max(300).default("") })).min(1).max(300) }),
  // 수집한 영상: put my 수집 of these videos in a folder and/or write its memo (collects the video for me if I had not).
  // 채널 찾기: channels for a keyword
  z.object({ action: z.literal("channels"), q: z.string().trim().min(1).max(120), country: z.enum(["KR", "US", "JP"]).default("KR"), pageToken: z.string().max(200).optional() }),
  // 링크로 수집: YouTube links (or ids) pasted in 수집한 영상.
  z.object({ action: z.literal("add"), urls: z.array(z.string().trim().min(1).max(300)).min(1).max(20) }),
  z.object({ action: z.literal("keep"), ids: z.array(z.string().regex(/^[\w-]{11}$/)).min(1).max(300), folder: z.string().trim().max(40).optional(), memo: z.string().trim().max(300).optional() }),
  // 제목 구조 쪼개기 (회사 AI 한 번, topic이 있으면 「우리 주제로 바꿔 보기」 제목 3개도) · 구조 보관함에 저장 · 보관함에서 빼기
  z.object({ action: z.literal("titles"), titles: z.array(z.string().trim().min(1).max(200)).min(1).max(10), topic: z.string().trim().min(1).max(120).optional() }),
  z.object({ action: z.literal("structure"), structure: structureSchema }),
  z.object({ action: z.literal("structure_off"), id: z.string().uuid() }),
  // 비슷한 썸네일: one of a kept video, words (말로 찾기) or our own picture (a data: URL the screen shrank to 480px).
  z.object({ action: z.literal("similar_thumbs"), id: z.string().regex(/^[\w-]{11}$/).optional(), text: z.string().trim().min(2).max(120).optional(),
    image: z.string().max(1_500_000).regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/).optional() }),
]);

type Raw = { id?: string; snippet?: { title?: string; channelId?: string; channelTitle?: string; publishedAt?: string; liveBroadcastContent?: string; thumbnails?: Record<string, { url?: string }> };
  statistics?: { viewCount?: string; likeCount?: string; commentCount?: string }; contentDetails?: { duration?: string }; player?: { embedWidth?: string; embedHeight?: string }; status?: { license?: string } };
type Channel = { id?: string; statistics?: { subscriberCount?: string; hiddenSubscriberCount?: boolean; videoCount?: string }; contentDetails?: { relatedPlaylists?: { uploads?: string } } };
type Info = { title: string; channelTitle: string; publishedAt: string | null; seconds: number; thumb: string; likes: number | null; comments: number | null;
  subscribers: number | null; channelAvg: number | null; channelAvgAt?: string; vertical?: boolean; cc?: boolean; channelVideos?: number | null };
export type Stored = { id: string; channel_id: string; info: Info; views: number; points: Point[]; watch_until: string };
/** A kept row as a finder video, before anyone's 수집 or 제거 is put on it. */
export const videoOf = (row: Stored): FinderVideo => ({ id: row.id, title: row.info.title, channelId: row.channel_id, channelTitle: row.info.channelTitle, publishedAt: row.info.publishedAt,
  seconds: row.info.seconds, thumb: row.info.thumb, views: Number(row.views), likes: row.info.likes, comments: row.info.comments, subscribers: row.info.subscribers, channelAvg: row.info.channelAvg,
  vertical: row.info.vertical, cc: row.info.cc, channelVideos: row.info.channelVideos ?? null, points: row.points, collectedBy: [], keeps: [], hidden: false });

export const apiKey = () => {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) throw new ApiError(503, "YOUTUBE_NOT_CONFIGURED", "유튜브 검색 연결이 없어요.");
  return key;
};
const count = (value?: string) => value === undefined ? null : Number(value);
const nowSec = () => Math.floor(Date.now() / 1000);
export const failed = () => new ApiError(503, "FINDER_STORE_FAILED", "영상 기록을 불러오지 못했어요. 잠시 후 다시 해 주세요.");

async function stored(ids: string[]) {
  const service = createServiceSupabase();
  const rows: Stored[] = [];
  for (const part of chunks(ids, 200)) {
    const { data, error } = await service.from(VIDEOS).select("id,channel_id,info,views,points,watch_until").in("id", part);
    if (error) throw failed();
    rows.push(...(data as Stored[]));
  }
  return new Map(rows.map(row => [row.id, row]));
}

/** A channel's average views over its last 50 uploads (2 units). */
async function channelAverage(uploads: string | undefined, key: string) {
  if (!uploads) return null;
  const items = (await youtube<{ items?: { contentDetails?: { videoId?: string } }[] }>("playlistItems", { part: "contentDetails", playlistId: uploads, maxResults: "50" }, key).catch(() => ({ items: [] }))).items ?? [];
  const ids = items.map(item => item.contentDetails?.videoId).filter((id): id is string => Boolean(id));
  if (!ids.length) return null;
  const raw = (await youtube<{ items?: Raw[] }>("videos", { part: "statistics,snippet", id: ids.join(",") }, key).catch(() => ({ items: [] as Raw[] }))).items ?? [];
  const views = raw.filter(video => (video.snippet?.liveBroadcastContent ?? "none") === "none").map(video => Number(video.statistics?.viewCount ?? 0));
  return views.length ? Math.round(views.reduce((sum, value) => sum + value, 0) / views.length) : null;
}

/** Fetch the videos' details and counts and keep them, each count added to its points. */
export async function refreshVideos(ids: string[], key: string) {
  const raws = (await Promise.all(chunks(ids, 50).map(part => // player with maxWidth gives the embed size, so a vertical (쇼츠) video shows taller than wide; same 1 unit.
    youtube<{ items?: Raw[] }>("videos", { part: "snippet,statistics,contentDetails,player,status", maxWidth: "180", id: part.join(",") }, key)))).flatMap(body => body.items ?? [])
    .filter(video => video.id && video.snippet?.channelId && video.statistics && (video.snippet.liveBroadcastContent ?? "none") === "none");
  const old = await stored(raws.map(video => video.id!));
  const channelIds = [...new Set(raws.map(video => video.snippet!.channelId!))];
  const channels = (await Promise.all(chunks(channelIds, 50).map(part => youtube<{ items?: Channel[] }>("channels", { part: "statistics,contentDetails", id: part.join(",") }, key)))).flatMap(body => body.items ?? []);
  // A channel average measured this week on any kept video of the channel is reused.
  const known = new Map<string, { avg: number | null; at: string }>();
  const service = createServiceSupabase();
  for (const part of chunks(channelIds, 100)) {
    const { data } = await service.from(VIDEOS).select("channel_id,info").in("channel_id", part).gte("info->>channelAvgAt", new Date(Date.now() - CHANNEL_AVG_DAYS * 86_400_000).toISOString());
    for (const row of (data ?? []) as { channel_id: string; info: Info }[]) if (row.info.channelAvgAt) known.set(row.channel_id, { avg: row.info.channelAvg, at: row.info.channelAvgAt });
  }
  const fresh = channels.filter(channel => channel.id && !known.has(channel.id)).slice(0, MAX_NEW_CHANNELS);
  const at = new Date().toISOString();
  await Promise.all(fresh.map(async channel => known.set(channel.id!, { avg: await channelAverage(channel.contentDetails?.relatedPlaylists?.uploads, key), at })));
  const subscribers = new Map(channels.map(channel => [channel.id, channel.statistics?.hiddenSubscriberCount ? null : count(channel.statistics?.subscriberCount)]));
  const uploads = new Map(channels.map(channel => [channel.id, count(channel.statistics?.videoCount)]));
  const now = nowSec(), watch = new Date(Date.now() + WATCH_DAYS * 86_400_000).toISOString();
  const rows = raws.map(video => {
    const snippet = video.snippet!, channelId = snippet.channelId!, views = Number(video.statistics?.viewCount ?? 0), before = old.get(video.id!);
    const average = known.get(channelId);
    const info: Info = { title: decodeHtmlEntities(snippet.title ?? "제목 없음"), channelTitle: decodeHtmlEntities(snippet.channelTitle ?? ""), publishedAt: snippet.publishedAt ?? null,
      seconds: seconds(video.contentDetails?.duration), thumb: snippet.thumbnails?.medium?.url ?? snippet.thumbnails?.high?.url ?? "",
      likes: count(video.statistics?.likeCount), comments: count(video.statistics?.commentCount), subscribers: subscribers.get(channelId) ?? null,
      channelAvg: average?.avg ?? null, ...(average ? { channelAvgAt: average.at } : {}), cc: video.status?.license === "creativeCommon", channelVideos: uploads.get(channelId) ?? null,
      ...(video.player?.embedWidth && video.player.embedHeight ? { vertical: Number(video.player.embedHeight) > Number(video.player.embedWidth) } : {}) };
    return { id: video.id!, channel_id: channelId, info, views, points: thinPoints([...(before?.points ?? []), [now, views]]), measured_at: at,
      watch_until: before && before.watch_until > watch ? before.watch_until : watch };
  });
  if (rows.length) { const { error } = await service.from(VIDEOS).upsert(rows); if (error) throw failed(); }
}

/** Add a fresh count to each video: the 노출 확률 분석 button, and the hourly run for whatever is due. */
async function measure(rows: Stored[], key: string) {
  const now = nowSec(), at = new Date().toISOString();
  const byId = new Map(rows.map(row => [row.id, row]));
  const counts = (await Promise.all(chunks(rows.map(row => row.id), 50).map(part => youtube<{ items?: Raw[] }>("videos", { part: "statistics", id: part.join(",") }, key)))).flatMap(body => body.items ?? []);
  const updates = counts.filter(video => video.id && byId.has(video.id)).map(video => {
    const row = byId.get(video.id!)!, views = Number(video.statistics?.viewCount ?? row.views);
    return { id: row.id, channel_id: row.channel_id, views, points: thinPoints([...row.points, [now, views]]), measured_at: at,
      info: { ...row.info, likes: count(video.statistics?.likeCount) ?? row.info.likes, comments: count(video.statistics?.commentCount) ?? row.info.comments } };
  });
  for (const part of chunks(updates, 500)) { const { error } = await createServiceSupabase().from(VIDEOS).upsert(part); if (error) throw failed(); }
  return updates.length;
}

/** The hourly run: search finds every 3 hours while watched, collected videos daily; unwatched, uncollected rows go after 30 days. */
// ponytail: 1,000 watched + 1,000 collected a run (oldest count first) — page through if more than that is ever due each hour.
export async function measureDueVideos() {
  const service = createServiceSupabase(), now = Date.now();
  const iso = (hours: number) => new Date(now - hours * 3_600_000).toISOString();
  const [watched, collected] = await Promise.all([
    service.from(VIDEOS).select("id,channel_id,info,views,points,watch_until").gt("watch_until", new Date(now).toISOString()).lt("measured_at", iso(3)).order("measured_at").limit(1000),
    service.from(VIDEOS).select("id,channel_id,info,views,points,watch_until").eq("collected", true).lt("measured_at", iso(20)).order("measured_at").limit(1000),
  ]);
  if (watched.error || collected.error) throw failed();
  const rows = [...new Map([...(watched.data as Stored[]), ...(collected.data as Stored[])].map(row => [row.id, row])).values()];
  const measured = rows.length ? await measure(rows, apiKey()) : 0;
  const { count: removed } = await service.from(VIDEOS).delete({ count: "exact" }).eq("collected", false).lt("watch_until", iso(30 * 24));
  return { measured, removed: removed ?? 0 };
}

/** The rows for these ids in their order, with who collected each and whether this person removed it. */
export async function readRows(actor: RequestActor, ids: string[]) {
  const service = createServiceSupabase();
  const videos = await stored(ids);
  const marks: { user_id: string; kind: string; target: string; by_name: string; folder: string; memo: string; created_at: string }[] = [];
  for (const part of chunks(ids, 200)) {
    const { data, error } = await service.from(MARKS).select("user_id,kind,target,by_name,folder,memo,created_at").in("target", part).or(`kind.eq.collect,and(kind.eq.hide_video,user_id.eq.${actor.ownerId})`);
    if (error) throw failed();
    marks.push(...data);
  }
  // Channel removals are by channel id: this person's, all of them.
  const { data: hiddenChannels, error } = await service.from(MARKS).select("target").eq("user_id", actor.ownerId).eq("kind", "hide_channel");
  if (error) throw failed();
  const channelsOff = new Set((hiddenChannels ?? []).map(row => row.target as string));
  const keeps = new Map<string, Keep[]>(), videosOff = new Set<string>();
  for (const mark of marks) {
    if (mark.kind === "collect") keeps.set(mark.target, [...(keeps.get(mark.target) ?? []), { by: mark.by_name || "직원", at: mark.created_at, folder: mark.folder, memo: mark.memo, mine: mark.user_id === actor.ownerId }]);
    else videosOff.add(mark.target);
  }
  return ids.flatMap(id => {
    const row = videos.get(id);
    if (!row) return [];
    return [finderRow({ ...videoOf(row), collectedBy: (keeps.get(id) ?? []).map(keep => keep.by), keeps: keeps.get(id) ?? [], hidden: videosOff.has(id) || channelsOff.has(row.channel_id) })];
  });
}

export async function searchFinder(actor: RequestActor, input: { q: string; country: keyof typeof COUNTRIES; pageToken?: string; short?: boolean }) {
  const cacheKey = createHash("sha256").update(JSON.stringify(["finder1", input.q.toLowerCase(), input.country, input.pageToken ?? "", ...(input.short ? ["short"] : [])])).digest("hex");
  const service = createServiceSupabase();
  const { data: hits, error } = await service.from("os_records").select("id,metadata").eq("record_type", "content_package").eq("metadata->>packageKind", SEARCH_KIND)
    .eq("metadata->>cacheKey", cacheKey).is("archived_at", null).gte("created_at", new Date(Date.now() - CACHE_HOURS * 3_600_000).toISOString()).order("created_at", { ascending: false }).limit(1);
  if (error) throw failed();
  const hit = hits?.[0] as { id: string; metadata: { ids: string[]; next: string | null; at: string } } | undefined;
  if (hit) return { rows: await readRows(actor, hit.metadata.ids), next: hit.metadata.next, at: hit.metadata.at, cached: true, historyId: hit.id, short: Boolean(input.short) };
  const key = apiKey();
  const found = await youtube<{ nextPageToken?: string; items?: { id?: { videoId?: string } }[] }>("search", { part: "snippet", type: "video", q: input.q, maxResults: "50",
    regionCode: input.country, relevanceLanguage: COUNTRIES[input.country], safeSearch: "none", ...(input.short ? { videoDuration: "short" } : {}), ...(input.pageToken ? { pageToken: input.pageToken } : {}) }, key);
  const ids = [...new Set((found.items ?? []).map(item => item.id?.videoId).filter((id): id is string => Boolean(id)))];
  if (ids.length) await refreshVideos(ids, key);
  const at = new Date().toISOString(), next = found.nextPageToken ?? null;
  const { data: saved, error: saveError } = await service.from("os_records").insert({ record_type: "content_package", title: `영상 찾기 · ${input.q}`, description: "", status: "done", priority: "normal",
    owner_id: actor.ownerId, created_by: actor.ownerId, updated_by: actor.ownerId, team: actor.team, tags: ["영상찾기"],
    metadata: { packageKind: SEARCH_KIND, cacheKey, q: input.q, country: input.country, page: input.pageToken ? "more" : "first", ids, next, at, byName: actor.name, ...(input.short ? { short: true } : {}) } }).select("id").single();
  if (saveError) throw failed();
  return { rows: await readRows(actor, ids), next, at, cached: false, historyId: saved.id as string, short: Boolean(input.short) };
}

/** 검색 내역: the team's searches of the last 30 days (first pages), newest first. */
export async function finderHistory(actor: RequestActor) {
  const { data, error } = await createServiceSupabase().from("os_records").select("id,created_by,metadata").eq("record_type", "content_package").eq("metadata->>packageKind", SEARCH_KIND)
    .eq("metadata->>page", "first").is("archived_at", null).gte("created_at", new Date(Date.now() - 30 * 86_400_000).toISOString()).order("created_at", { ascending: false }).limit(80);
  if (error) throw failed();
  return { history: (data as { id: string; created_by: string; metadata: { q: string; country: string; ids: string[]; at: string; byName?: string; short?: boolean } }[])
    .map(row => ({ id: row.id, q: row.metadata.q, country: row.metadata.country, count: row.metadata.ids.length, at: row.metadata.at, by: row.metadata.byName ?? "", mine: row.created_by === actor.ownerId, short: Boolean(row.metadata.short) })) };
}

/** Reopen a saved search with today's numbers: no YouTube search spent. */
export async function openFinderHistory(actor: RequestActor, id: string) {
  const { data, error } = await createServiceSupabase().from("os_records").select("id,metadata").eq("id", id).eq("metadata->>packageKind", SEARCH_KIND).maybeSingle();
  if (error) throw failed();
  if (!data) throw new ApiError(404, "FINDER_HISTORY_NOT_FOUND", "검색 내역을 찾지 못했어요.");
  const meta = data.metadata as { q: string; country: string; ids: string[]; next: string | null; at: string; short?: boolean };
  return { rows: await readRows(actor, meta.ids), next: meta.next, at: meta.at, cached: true, historyId: data.id as string, q: meta.q, country: meta.country, short: Boolean(meta.short) };
}

/** 수집한 영상: everything the team collected, newest first. */
export async function finderCollected(actor: RequestActor) {
  const { data, error } = await createServiceSupabase().from(MARKS).select("target").eq("kind", "collect").order("created_at", { ascending: false }).limit(1000);
  if (error) throw failed();
  return { rows: await readRows(actor, [...new Set((data ?? []).map(row => row.target as string))]) };
}

/** 노출 확률 분석: count these videos again now (those counted in the last hour are skipped). */
export async function measureFinder(actor: RequestActor, ids: string[]) {
  const due = [...(await stored(ids)).values()].filter(row => (row.points.at(-1)?.[0] ?? 0) < nowSec() - 3600);
  const measured = due.length ? await measure(due, apiKey()) : 0;
  return { measured, rows: await readRows(actor, ids) };
}

/** 영상 수집 · 영상 제거 · 채널 제거 · 채널 분석에 추가 (and undoing them). A collected video is counted daily while anyone keeps it. */
export async function markFinder(actor: RequestActor, input: { kind: "collect" | "hide_video" | "hide_channel" | "watch_channel"; on: boolean; targets: { id: string; label: string }[] }) {
  const service = createServiceSupabase(), ids = input.targets.map(target => target.id);
  // 100 at a time: ids travel in the request address.
  for (const part of chunks(ids, 100)) {
    const result = input.on
      ? await service.from(MARKS).upsert(input.targets.filter(target => part.includes(target.id)).map(target => ({ user_id: actor.ownerId, kind: input.kind, target: target.id, label: target.label, by_name: actor.name.slice(0, 80) })))
      : await service.from(MARKS).delete().eq("user_id", actor.ownerId).eq("kind", input.kind).in("target", part);
    if (result.error) throw failed();
    if (input.kind !== "collect") continue;
    const { data, error } = await service.from(MARKS).select("target").eq("kind", "collect").in("target", part);
    if (error) throw failed();
    const kept = new Set((data ?? []).map(row => row.target as string));
    const on = part.filter(id => kept.has(id)), off = part.filter(id => !kept.has(id));
    const flagged = await Promise.all([on.length ? service.from(VIDEOS).update({ collected: true }).in("id", on) : null, off.length ? service.from(VIDEOS).update({ collected: false }).in("id", off) : null]);
    if (flagged.some(done => done?.error)) throw failed();
  }
  return { ok: true };
}

/** 링크로 수집 (뷰트랩 「수집할 영상 URL 입력」): read the linked videos from YouTube (1 unit a 50) and collect them for me. */
export async function addFinder(actor: RequestActor, urls: string[]) {
  const ids = [...new Set(urls.flatMap(url => url.split(/\s+/)).map(videoIdOf).filter((id): id is string => Boolean(id)))];
  if (!ids.length) throw new ApiError(400, "FINDER_INPUT_INVALID", "유튜브 영상 링크를 붙여 넣어 주세요.");
  await refreshVideos(ids, apiKey());
  const found = await stored(ids);
  if (found.size) await markFinder(actor, { kind: "collect", on: true, targets: [...found.values()].map(row => ({ id: row.id, label: `${row.info.title} · ${row.info.channelTitle}`.slice(0, 300) })) });
  return { added: found.size, missing: ids.length - found.size };
}

/** 수집한 영상의 폴더 · 메모: mine, on each of these videos (a video I had not collected becomes mine too). */
export async function keepFinder(actor: RequestActor, input: { ids: string[]; folder?: string; memo?: string }) {
  const service = createServiceSupabase();
  for (const part of chunks(input.ids, 100)) {
    const { error } = await service.from(MARKS).upsert(part.map(id => ({ user_id: actor.ownerId, kind: "collect", target: id, by_name: actor.name.slice(0, 80),
      ...(input.folder === undefined ? {} : { folder: input.folder }), ...(input.memo === undefined ? {} : { memo: input.memo }) })));
    if (error) throw failed();
    const flagged = await service.from(VIDEOS).update({ collected: true }).in("id", part);
    if (flagged.error) throw failed();
  }
  return { ok: true };
}

/** 제거한 것: this person's removed videos and channels, to bring back. */
export async function finderHidden(actor: RequestActor) {
  const { data, error } = await createServiceSupabase().from(MARKS).select("kind,target,label,created_at").eq("user_id", actor.ownerId).in("kind", ["hide_video", "hide_channel"]).order("created_at", { ascending: false }).limit(500);
  if (error) throw failed();
  return { hidden: (data ?? []) as { kind: "hide_video" | "hide_channel"; target: string; label: string; created_at: string }[] };
}
