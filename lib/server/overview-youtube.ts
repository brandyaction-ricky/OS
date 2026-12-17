import { unstable_cache } from "next/cache";
import { ApiError } from "@/lib/http";
import { ytFormat } from "@/lib/youtube-channel-analytics";
import { CHANNEL_REGISTRY_TITLE, parseChannelRegistry } from "@/lib/youtube-channel-daily";
import type { RequestActor } from "./auth";
import { readChannelStyles } from "./youtube-channel-styles";
import { channelVideos } from "./youtube-observation";
import { CHANNEL_ID, matchYoutubeCards, overviewYoutubeConnections } from "./overview-youtube-connections";

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const MAX_CHANNELS = 12, MAX_UPLOADS = 500, CACHE_SECONDS = 15 * 60;
type Check = { channelId: string; name: string; at: string | null; oldest?: string; truncated?: boolean; empty?: boolean };
type Upload = { id: string; projectId: string; channelId: string; title: string; at: string; privacy: string; short: boolean; clip: boolean };

// Only public API results are shared. Never cache a person's registry, channel cards, project IDs or uploads.
// Include the 15-minute interval in the key so the first visit each morning never sees yesterday’s stale data.
const readPublic = unstable_cache(async ({ channelId }: { channelId: string; interval: number }) => {
  const { videos, truncated, empty } = await channelVideos({ channelId }, { publicOnly: true, signal: AbortSignal.timeout(6_000) });
  const items = videos.map(({ id, title, publishedAt, durationSeconds }) => ({ id, title, publishedAt, short: ytFormat(durationSeconds) === "shorts" }));
  return { items, truncated, empty, at: new Date().toISOString() };
}, ["overview-public-videos-v2"], { revalidate: CACHE_SECONDS });

const inFlight = new Map<string, ReturnType<typeof readPublic>>();
function publicVideos(channelId: string) {
  const pending = inFlight.get(channelId);
  if (pending) return pending;
  const fresh = readPublic({ channelId, interval: Math.floor(Date.now() / (CACHE_SECONDS * 1000)) }).finally(() => inFlight.delete(channelId));
  inFlight.set(channelId, fresh);
  return fresh;
}

export async function overviewRegistry(actor: RequestActor) {
  const admin = actor.role === "admin";
  let query = actor.supabase.from("os_documents").select("content_md").eq("title", CHANNEL_REGISTRY_TITLE)
    .is("archived_at", null).neq("status", "archived");
  // A personal draft with the same title must never expand the team feed.
  if (!admin) query = query.in("status", ["canonical", "team", "reviewed"]);
  const { data, error } = await query.order("updated_at", { ascending: false }).limit(admin ? 1 : 2);
  if (error || data?.length !== 1) return null;
  const markdown = String(data[0].content_md ?? "");
  const rows = parseChannelRegistry(markdown);
  if (admin) return rows;
  // The daily collector treats a missing scope as company. Access here requires an explicit, unambiguous 회사 row.
  const approved = new Set<string>(), excluded = new Set<string>();
  for (const line of markdown.split("\n")) {
    const [entry] = parseChannelRegistry(line);
    if (!entry) continue;
    const cells = line.split("|").slice(1, -1).map(cell => cell.trim().replace(/`/g, ""));
    if (cells.length === 3 && cells[1] === entry.channelId && cells[2] === "회사" && !entry.personal) approved.add(entry.channelId);
    else excluded.add(entry.channelId);
  }
  return rows.filter(row => approved.has(row.channelId) && !excluded.has(row.channelId));
}

async function uploadRecords(actor: RequestActor, allowed: string[]) {
  if (actor.role !== "admin" && !allowed.length) return [];
  let query = actor.supabase.from("os_records")
    .select("parent_id,title,owner_id,video:metadata->>youtubeVideoId,channel:metadata->>channelId,project:metadata->>projectId,clip:metadata->>clipId,format:metadata->>format,privacy:metadata->>privacyStatus,uploaded:metadata->>uploadedAt,published:metadata->>publishedAt,space:metadata->>space,scope:metadata->>scope,test:metadata->>isTest,mock:metadata->>mock")
    .eq("record_type", "content_publish").in("status", ["ready", "published"]).eq("metadata->>platform", "youtube").not("metadata->>youtubeVideoId", "is", null)
    .is("archived_at", null);
  if (actor.role !== "admin") query = query.in("metadata->>channelId", allowed);
  const { data, error } = await query.order("created_at", { ascending: false }).limit(MAX_UPLOADS);
  return error ? null : data;
}

/** Read-only. The caller has passed youtubeActor. No channel IDs or URLs come from request parameters. */
export async function overviewYoutubeCatalog(actor: RequestActor, directory: { name: string; publicChannelId?: string }[] = []) {
  if (actor.type !== "user") throw new ApiError(403, "USER_REQUIRED", "로그인한 구성원만 확인할 수 있습니다.");
  const admin = actor.role === "admin";
  const [registered, cards, connected] = await Promise.all([
    overviewRegistry(actor).catch(() => null), readChannelStyles().catch(() => null), overviewYoutubeConnections(actor).catch(() => null),
  ]);
  const registry = new Map((registered ?? []).map(row => [row.channelId, row.title]));
  const warnings: string[] = [];
  if (!registered) warnings.push("유튜브 채널 등록부를 확인하지 못했어요.");
  if (!connected) warnings.push("연결된 유튜브 채널을 확인하지 못했어요.");
  if (!cards) warnings.push("유튜브 채널 카드를 확인하지 못했어요.");

  // A connection enables public history only. It never grants access to
  // additional workflow cards, upload receipts or personal registry rows.
  const permitted = (cards?.styles ?? []).filter(card => admin || (card.youtube && registry.has(card.youtube)));
  const channels = matchYoutubeCards(permitted, connected ?? [], registry);
  const labels = new Map(registry);
  for (const card of channels) {
    if (card.youtube && (!labels.has(card.youtube) || labels.get(card.youtube) === card.youtube)) labels.set(card.youtube, card.name);
  }
  const targets = new Map((connected ?? []).map(c => [c.channelId, c.title]));
  for (const [id, name] of labels) if (!targets.has(id) || name !== id) targets.set(id, name);
  // The admin's map can name a public feed even when the channel was never
  // connected for uploading. It has no bearing on card or receipt access.
  if (admin) {
    for (const { name, publicChannelId } of directory) {
      if (publicChannelId && CHANNEL_ID.test(publicChannelId) && name.trim()) targets.set(publicChannelId, name.trim());
    }
  }

  return { registry, channels, targets, warnings };
}

export async function overviewYoutube(actor: RequestActor, directory: { name: string; publicChannelId?: string }[] = []) {
  const { registry, channels, targets, warnings } = await overviewYoutubeCatalog(actor, directory);
  const catalogIncomplete = warnings.length > 0;
  const admin = actor.role === "admin";
  const records = await uploadRecords(actor, [...registry.keys()]).catch(() => null);
  if (!records) warnings.push("OS의 유튜브 업로드 기록을 불러오지 못했어요.");
  if (records?.length === MAX_UPLOADS) warnings.push("최근 유튜브 업로드 기록 500건을 확인했어요.");

  const byId = new Map<string, Upload>();
  for (const row of records ?? []) {
    if (!VIDEO_ID.test(row.video) || !CHANNEL_ID.test(row.channel) || row.test === "true" || row.mock === "true") continue;
    const mine = row.owner_id === actor.ownerId;
    if (!admin && (!registry.has(row.channel) || row.scope === "personal" || (row.privacy !== "public" && !mine))) continue;
    if (row.space === "personal" && !mine) continue;
    const at = row.published || row.uploaded;
    if (!Number.isFinite(Date.parse(at)) || byId.has(row.video)) continue;
    byId.set(row.video, { id: row.video, projectId: row.project || row.parent_id || "", channelId: row.channel,
      title: String(row.title ?? "").slice(0, 300), at, privacy: row.privacy ?? "", short: row.format === "shorts" || Boolean(row.clip), clip: Boolean(row.clip) });
  }
  const uploads = [...byId.values()];
  // A public check is separate from a successful upload. Sources without a recent result stay unverified.
  if (targets.size > MAX_CHANNELS) warnings.push(`유튜브 공개 확인은 연결 계정을 우선해 최대 ${MAX_CHANNELS}개 채널까지 제공해요.`);
  const configured = Boolean(process.env.YOUTUBE_API_KEY?.trim());
  const results = await Promise.all([...targets].map(async ([channelId, name], index) => {
    const check: Check = { channelId, name, at: null };
    const page = configured && index < MAX_CHANNELS ? await publicVideos(channelId).catch(() => null) : null;
    if (!page) return { check, videos: [] };
    check.at = page.at;
    if (page.empty) check.empty = true;
    const videos = page.items.map(item => {
      const upload = byId.get(item.id);
      return { ...item, channelId, channelName: name, short: upload?.channelId === channelId ? upload.short : item.short };
    });
    if (page.truncated) {
      check.truncated = true;
      check.oldest = videos.map(item => item.publishedAt).sort()[0];
    }
    return { check, videos };
  }));
  const publicWarning = results.some(row => row.check.at === null)
    ? configured ? "일부 유튜브 채널의 공개 여부를 확인하지 못했어요." : "유튜브가 연결되지 않아 공개 여부를 확인할 수 없어요." : "";
  if (publicWarning) warnings.push(publicWarning);
  const videos = [...new Map(results.flatMap(row => row.videos).map(item => [item.id, item])).values()];
  return { channels, videos, uploads, checks: results.map(row => row.check), warnings, publicWarning, catalogIncomplete };
}
