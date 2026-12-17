import { createServiceSupabase } from "@/lib/supabase/server";
import { instagramHandle } from "../youtube-process/publishing-map.ts";
import type { SocialCheck } from "../youtube-process/publishing";
import type { RequestActor } from "./auth";
import { canUseConnection } from "./channel-access";
import { metaRead } from "./meta-collection";
import { readUnifiedHistory } from "./instagram-unified-connections";
import { authorizeMetaConnection, metaAccountKey, metaMode, type MetaConnection } from "./meta-oauth";
import { mergePublications, overviewSocial, postLink, type AccountRef, type SocialItem } from "./overview-social";

type Connection = Pick<MetaConnection, "owner_id" | "platform" | "external_account_id" | "account_name"
  | "team_shared" | "status" | "account_type" | "token_expires_at" | "updated_at">;
type History = { check: SocialCheck; items: SocialItem[] };
const LIMIT = 50;
const MAX_ACCOUNTS = 12;
const CACHE_MS = 5 * 60_000;

// Read the same owner/team scope on every request, including cache hits. Fetch credentials
// only for an authorized, active account that actually needs a new Graph request.
async function visibleConnections(actor: RequestActor) {
  if (actor.type !== "user" || metaMode() !== "live") return [];
  const db = createServiceSupabase();
  const { data, error } = await db.from("os_meta_connections")
    .select("owner_id,platform,external_account_id,account_name,team_shared,status,account_type,token_expires_at,updated_at")
    .or("owner_id.eq." + actor.id + ",team_shared.eq.true").neq("account_type", "MOCK")
    .order("updated_at", { ascending: false }).limit(MAX_ACCOUNTS + 1);
  if (error || !data) throw new Error("계정 목록 조회 실패");
  const visible = (data as Connection[]).filter(c => canUseConnection(actor, c) && c.account_type !== "MOCK"
    && (c.platform === "instagram" || c.platform === "threads"));
  if (!visible.length) return [];
  const owners = [...new Set(visible.map(c => c.owner_id))];
  const profiles = await db.from("os_profiles").select("id,is_active").in("id", owners);
  if (profiles.error || !profiles.data) throw new Error("계정 상태 확인 실패");
  const active = new Set(profiles.data.filter(p => p.is_active === true).map(p => p.id));
  return visible.filter(c => active.has(c.owner_id));
}

// Authorize dashboard settings from the same visible accounts, without reading posts or credentials.
export async function overviewMetaCatalog(actor: RequestActor): Promise<SocialCheck[]> {
  const rows = await visibleConnections(actor);
  return rows.slice(0, MAX_ACCOUNTS).map(row => ({ platform: row.platform, account: instagramHandle(row.account_name), at: null }));
}

function toPost(account: AccountRef, row: Record<string, unknown>): SocialItem | undefined {
  const { platform, handle } = account;
  const ig = platform === "instagram";
  const link = typeof row.permalink === "string" && postLink(platform, row.permalink);
  if (!link || !row.id || typeof row.timestamp !== "string") return;
  const time = Date.parse(row.timestamp);
  if (!Number.isFinite(time) || time > Date.now()) return;
  const author = "author" in link ? link.author : undefined;
  if (author && instagramHandle(author) !== handle) return;
  if (typeof row.username !== "string" || instagramHandle(row.username) !== handle) return;
  const format = !ig ? "스레드" : row.media_product_type === "REELS" ? "릴스"
    : row.media_type === "CAROUSEL_ALBUM" ? "슬라이드" : row.media_type === "VIDEO" ? "동영상" : "사진";
  const caption = ig ? row.caption : row.text;
  const text = typeof caption === "string" ? caption.replace(/\s+/g, " ").trim() : "";
  const code = new URL(link.url).pathname.split("/").filter(Boolean).pop();
  return {
    id: platform + ":" + code, account: handle, platform, title: Array.from(text).slice(0, 160).join("") || format + " 게시물",
    format, at: new Date(time).toISOString(), href: "", url: link.url, stage: "게시 확인", state: "published", provider: true,
  };
}

async function readHistory(actor: RequestActor, account: AccountRef): Promise<History> {
  const { owner, platform, key, handle } = account;
  const connection = await authorizeMetaConnection(actor, owner, platform, "use", key);
  if (metaAccountKey(connection) !== key || instagramHandle(connection.account_name) !== handle) throw new Error("계정 변경");
  const ig = platform === "instagram";
  const response = connection.account_type === "INSTAGRAM_UNIFIED_READ" ? await readUnifiedHistory(connection) : await metaRead(connection, ig ? "me/media" : "me/threads", {
    fields: ig ? "id,username,caption,media_type,media_product_type,timestamp,permalink"
      : "id,username,text,media_type,timestamp,permalink", limit: String(LIMIT),
  });
  if (!Array.isArray(response.data)) throw new Error("목록 미확인");
  const rows = response.data.slice(0, LIMIT);
  const items = rows.map(row => row && toPost(account, row))
    .filter((item): item is SocialItem => !!item).sort((a, b) => b.at.localeCompare(a.at));
  // Never follow, return or cache a provider-supplied next URL. It may carry a token.
  const partial = rows.length !== items.length;
  const truncated = partial || !!response.paging?.next || rows.length === LIMIT;
  return { items, check: { account: handle, platform, at: new Date().toISOString(), truncated,
    oldest: truncated && !partial ? items.at(-1)?.at : undefined } };
}

// Cache the safe projection only, keyed by connection revision, never by a bearer token.
const recent = new Map<string, { until: number; history: History }>();
const pending = new Map<string, Promise<History>>();
async function history(actor: RequestActor, row: Connection, account: AccountRef): Promise<History> {
  const check = { platform: account.platform, account: account.handle, at: null };
  if (row.status === "expired" || Date.parse(row.token_expires_at) <= Date.now())
    return { items: [], check: { ...check, reason: "expired" } };
  if (row.status !== "connected" || !Number.isFinite(Date.parse(row.token_expires_at)))
    return { items: [], check: { ...check, reason: "disconnected" } };
  const id = [account.key, account.handle, row.updated_at].join("/");
  const cached = recent.get(id);
  if (cached && cached.until > Date.now()) return cached.history;
  const running = pending.get(id);
  if (running) return running;
  const query = readHistory(actor, account).then(result => {
    if (recent.size >= 64) recent.delete(recent.keys().next().value!);
    recent.set(id, { until: Date.now() + CACHE_MS, history: result });
    return result;
  }).catch((): History => ({ items: [], check: { ...check, reason: "failed" } })).finally(() => pending.delete(id));
  pending.set(id, query);
  return query;
}

export async function overviewPublications(actor: RequestActor) {
  const connections = await visibleConnections(actor).catch(() => null);
  const warnings: string[] = [];
  if (!connections) warnings.push("소셜 계정 연결 상태 조회 실패");
  if (connections && connections.length > MAX_ACCOUNTS) warnings.push("최근 연결 계정 " + MAX_ACCOUNTS + "개 기준");
  const rows = (connections ?? []).slice(0, MAX_ACCOUNTS);
  const refs: AccountRef[] = rows.map(row => ({
    platform: row.platform, key: metaAccountKey(row), owner: row.owner_id, handle: instagramHandle(row.account_name),
  }));
  const unique = (ref: AccountRef) => ref.handle && refs.filter(a => a.platform === ref.platform && a.handle === ref.handle).length === 1;
  const [os, ...live] = await Promise.all([
    overviewSocial(actor, refs.filter(unique)).catch(() => ({ items: [], warnings: ["OS 소셜 게시 기록 조회 실패"] })),
    ...rows.map((row, index): Promise<History> => {
      const account = refs[index];
      return unique(account) ? history(actor, row, account)
        : Promise.resolve({ items: [], check: { platform: row.platform, account: account.handle, at: null, reason: "unverified" } });
    }),
  ] as const);
  return {
    items: mergePublications(os.items, live.flatMap(s => s.items)), checks: live.map(s => s.check),
    incomplete: !connections || connections.length > MAX_ACCOUNTS || metaMode() !== "live",
    warnings: [...warnings, ...os.warnings],
  };
}
