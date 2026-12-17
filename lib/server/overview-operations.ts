import { z } from "zod";
import { ApiError } from "@/lib/http";
import { createServiceSupabase } from "@/lib/supabase/server";
import { CHANNEL_STATUSES, DEFAULT_OPERATION, type ChannelOperation } from "@/lib/youtube-process/operations";
import { buildChannels, EMPTY_FEED, type Feed } from "@/lib/youtube-process/publishing";
import { compact, instagramHandle } from "@/lib/youtube-process/publishing-map";
import type { RequestActor } from "./auth";
import { contentLocations } from "./content-locations";
import { overviewDirectory } from "./overview-directory";
import { overviewMetaCatalog } from "./overview-meta";
import { overviewYoutubeCatalog } from "./overview-youtube";
import { ypUuid } from "./youtube-process-stages";

const KIND = "content_channel_operation_v1";
const COLUMNS = "id,version,metadata";
const change = z.object({
  key: z.string().min(1).max(256),
  status: z.enum(CHANNEL_STATUSES),
  version: z.number().int().min(0).max(2147483647),
}).strict();
const stored = z.object({
  id: z.string(), version: z.number().int().positive(),
  metadata: z.object({ kind: z.literal(KIND), space: z.literal("personal"), binding: z.string().optional(), status: z.enum(CHANNEL_STATUSES), since: z.string().datetime() }),
});
const conflict = () => new ApiError(409, "RECORD_VERSION_CONFLICT", "채널 상태가 바뀌었어요. 새로 불러온 뒤 다시 선택해 주세요.");
const unavailable = () => new ApiError(503, "CHANNEL_OPERATION_UNAVAILABLE", "운영 상태를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.");
const mayEdit = (actor: RequestActor) => actor.type === "user" && actor.role === "admin";

// Use the same grouping and duplicate-name rules as the screen. Only the caller's
// directory, visible cards and connections count. Drafts, receipts and placeholders
// must never authorize a read or a write, even when someone supplies a handle.
type Target = { id: string; previous?: string };
type Saved = { id: string; binding?: string; operation: ChannelOperation };

function channelIds(feed: Feed, catalogIncomplete = false) {
  const { directory, instagram, socialChecks, youtube: { channels, checks } } = feed;
  const catalog = { ...EMPTY_FEED, directory, instagram, socialChecks, youtube: { ...EMPTY_FEED.youtube, channels, checks } };
  const ids = new Map<string, Target>();
  for (const group of buildChannels(catalog, [], [], new Map(), Date.now())) {
    if (group.platform === "youtube" ? group.key === "youtube:채널미확인" : !instagramHandle(group.name)) continue;
    const labelId = ypUuid(KIND + ":" + group.key);
    if (group.platform !== "youtube") {
      ids.set(group.key, { id: labelId });
      continue;
    }
    const name = compact(group.name);
    const mapped = directory.filter(plan => compact(plan.name) === name);
    const cards = channels.filter(card => compact(card.name) === name && card.youtube);
    const matches = new Set([...cards.map(card => card.youtube), ...checks.filter(c => compact(c.name) === name).map(c => c.channelId)]);
    const plan = mapped.length === 1 ? mapped[0] : undefined;
    // Never fall back to a name when a source failed, or pool same-name channels.
    const channelId = group.check?.channelId || plan?.publicChannelId;
    if (!channelId && catalogIncomplete) throw unavailable();
    if (!group.check && (matches.size > 1 || mapped.length > 1)) continue;
    // A private connection with the same title alone must not inherit the
    // directory's pre-launch status. Require a unique map-to-ID or card link.
    const inherit = plan && matches.size <= 1 && (plan.publicChannelId
      ? plan.publicChannelId === channelId : cards.length === 1 && cards[0].youtube === channelId);
    ids.set(group.key, channelId ? { id: ypUuid(KIND + ":yt-id:" + channelId), previous: inherit ? labelId : undefined } : { id: labelId });
  }
  return ids;
}

async function resolveChannel(actor: RequestActor, key: string) {
  const { map, instagram } = await overviewDirectory(actor, (await contentLocations()).docs);
  const catalog = { ...EMPTY_FEED, directory: map, instagram };
  if (key.startsWith("youtube:")) {
    const { channels, targets, warnings } = await overviewYoutubeCatalog(actor, map);
    const checks = Array.from(targets, ([channelId, name]) => ({ channelId, name, at: null }));
    catalog.youtube = { ...EMPTY_FEED.youtube, channels, checks };
    return channelIds(catalog, warnings.length > 0).get(key);
  } else {
    catalog.socialChecks = await overviewMetaCatalog(actor);
  }
  return channelIds(catalog).get(key);
}

function decode(row: unknown) {
  const parsed = stored.safeParse(row);
  if (!parsed.success) throw unavailable();
  const { id, version, metadata: { status, since, binding } } = parsed.data;
  return { id, binding, operation: { status, since, version } };
}

// With the existing personal-space RLS policy, no authenticated client owns
// these service-only rows or their history. Only the scoped projection is shared.
// Raw handles, channel names and connection identifiers never enter metadata.
async function readOperations(targets: Target[]) {
  const ids = targets.flatMap(target => target.previous ? [target.id, target.previous] : [target.id]);
  const result = new Map<string, Saved>();
  for (let start = 0; start < ids.length; start += 80) {
    const list = ids.slice(start, start + 80).join(","); // Server-generated UUIDs only.
    const { data, error } = await createServiceSupabase().from("os_records").select(COLUMNS)
      .eq("record_type", "company_setting").eq("metadata->>kind", KIND).eq("metadata->>space", "personal")
      .is("owner_id", null).is("archived_at", null)
      .or(`id.in.(${list}),metadata->>binding.in.(${list})`);
    if (error || !data) throw unavailable();
    for (const row of data) {
      const saved = decode(row);
      const identity = saved.binding ?? saved.id;
      if (!result.has(identity) || !saved.binding) result.set(identity, saved);
    }
  }
  return ({ id, previous }: Target) => result.get(id) ?? (previous ? result.get(previous) : undefined);
}

export async function attachChannelOperations(actor: RequestActor, feed: Feed, catalogIncomplete = false) {
  try {
    const ids = channelIds(feed, catalogIncomplete);
    const values = await readOperations([...ids.values()]);
    feed.operations = Object.fromEntries(Array.from(ids, ([key, target]) => [key, values(target)?.operation ?? DEFAULT_OPERATION]));
    feed.canManageOperations = mayEdit(actor);
  } catch {
    feed.operationsUnavailable = true;
    feed.canManageOperations = false;
    feed.warnings.push("채널 운영 상태 조회 실패 · 발행 누락 판단을 보류했어요.");
  }
}

export async function saveChannelOperation(actor: RequestActor, body: unknown): Promise<ChannelOperation> {
  if (!mayEdit(actor)) throw new ApiError(403, "ADMIN_REQUIRED", "채널 운영 상태는 관리자만 변경할 수 있어요.");
  const parsed = change.safeParse(body);
  if (!parsed.success) throw new ApiError(400, "CHANNEL_OPERATION_INVALID", "채널과 운영 상태를 확인해 주세요.");
  const { key, status, version } = parsed.data;
  const target = await resolveChannel(actor, key).catch(() => { throw unavailable(); });
  if (!target) throw new ApiError(404, "CHANNEL_NOT_FOUND", "이 채널을 찾을 수 없어요. 목록을 새로 불러와 주세요.");

  const saved = (await readOperations([target]))(target);
  const id = saved?.id ?? target.id;
  const current = saved?.operation ?? DEFAULT_OPERATION;
  if (version !== current.version) throw conflict();
  if (status === current.status) return current; // Selecting active twice must not reset the alert window.

  const service = createServiceSupabase();
  // Bind an unconnected row in the same compare-and-swap as the first edit.
  // This preserves its version history and makes it follow the ID after a rename.
  const binding = id !== target.id ? target.id : undefined;
  const metadata = { kind: KIND, space: "personal", binding, status, since: new Date().toISOString() };
  const query = version
    ? service.from("os_records").update({ metadata, updated_by: actor.id })
      .eq("id", id).eq("record_type", "company_setting").eq("metadata->>kind", KIND).eq("metadata->>space", "personal")
      .is("owner_id", null).is("archived_at", null).eq("version", version)
    : service.from("os_records").insert({ id, metadata, record_type: "company_setting", title: "콘텐츠 채널 운영 상태",
      status: "active", owner_id: null, created_by: actor.id, updated_by: actor.id });
  const { data, error } = await query.select(COLUMNS).maybeSingle();
  if (error?.code === "23505" || (!error && !data)) throw conflict();
  if (error) throw new ApiError(503, "CHANNEL_OPERATION_SAVE_FAILED", "채널 운영 상태를 저장하지 못했어요. 다시 시도해 주세요.");
  return decode(data).operation;
}
