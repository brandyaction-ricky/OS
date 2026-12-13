// 인스타 카드 반응 수치 (개발 요청 2026-12-11): Instagram Graph API Business Discovery through the company's Instagram business account
// (Facebook Login path, graph.facebook.com). Another account's post cannot be looked up by its address: the account's recent posts are
// paged through until the card's short code turns up. Shares and saves are owner-only insights and are never read.
import { ApiError } from "@/lib/http";

const GRAPH = () => `https://graph.facebook.com/${/^v\d+\.\d+$/.test(process.env.META_INSTAGRAM_GRAPH_VERSION ?? "") ? process.env.META_INSTAGRAM_GRAPH_VERSION : "v23.0"}`;
const token = () => process.env.INSTAGRAM_DISCOVERY_TOKEN?.trim() ?? "";
const ownId = () => process.env.INSTAGRAM_DISCOVERY_USER_ID?.trim() ?? "";
/** The key is set (the owner puts a long-lived token and the business account id in the environment). */
export const instagramReady = () => Boolean(token() && /^\d+$/.test(ownId()));

/** Meta's call limit: stop now, the daily run goes on tomorrow. */
export class InstagramLimit extends Error {}
const LIMIT_CODES = new Set([4, 17, 32, 613, 80002]);

interface GraphError { code?: number; error_subcode?: number; message?: string }
async function graph(path: string, params: Record<string, string>) {
  const response = await fetch(`${GRAPH()}/${path}?${new URLSearchParams({ ...params, access_token: token() })}`, { signal: AbortSignal.timeout(15_000), cache: "no-store" });
  const body = await response.json().catch(() => ({})) as { error?: GraphError } & Record<string, unknown>;
  const error = body.error;
  if (error && LIMIT_CODES.has(Number(error.code))) throw new InstagramLimit("INSTAGRAM_LIMIT");
  if (error && Number(error.code) === 190) throw new ApiError(503, "INSTAGRAM_TOKEN", "인스타 연결 키가 만료됐거나 맞지 않아요. 새 키를 넣어 주세요.");
  return { body, error: error ?? (response.ok ? null : { code: response.status }) };
}

/** A post's short code from any of its addresses (/p/, /reel/, /reels/, /tv/, also after an account name). */
export function instagramCode(url: string) {
  try { return new URL(url).pathname.match(/\/(?:p|reels?|tv)\/([\w-]{5,})/)?.[1] ?? ""; } catch { return ""; }
}

/** The account a post belongs to, from Meta's oEmbed (same key): author_name, else the 「(@name)」 in the embed text. "" when unknown. */
export async function instagramAuthor(url: string) {
  const { body, error } = await graph("instagram_oembed", { url, fields: "author_name,html" });
  if (error) return "";
  const name = String(body.author_name ?? "").trim() || String(body.html ?? "").match(/\(@([A-Za-z0-9._]{1,30})\)/)?.[1] || "";
  return /^[A-Za-z0-9._]{1,30}$/.test(name.replace(/^@/, "")) ? name.replace(/^@/, "") : "";
}

export interface InstagramPost { views: number | null; likes: number | null; comments: number | null }
export type InstagramAccount = { ok: true; followers: number | null; avgViews: number | null; avgLikes: number | null; posts: Map<string, InstagramPost> }
  | { ok: false; reason: string };
const n = (value: unknown) => typeof value === "number" && value > 0 ? value : null;
const mean = (values: (number | null)[]) => { const kept = values.filter((v): v is number => v !== null); return kept.length ? Math.round(kept.reduce((a, b) => a + b, 0) / kept.length) : null; };
// view_count is new to business_discovery: if this Graph version refuses the field, ask again without it (reels then grade by likes).
let withViews = true;

/** One account: followers, its averages over the latest page of posts, and the cards' posts found within `pages` pages of 50. */
export async function instagramAccount(username: string, codes: Set<string>, pages: number): Promise<InstagramAccount> {
  const posts = new Map<string, InstagramPost>();
  let followers: number | null = null, recent: InstagramPost[] = [], after = "";
  for (let page = 0; page < pages; page += 1) {
    const media = `media.limit(50)${after ? `.after(${after})` : ""}{permalink,like_count,comments_count${withViews ? ",view_count" : ""}}`;
    const { body, error } = await graph(ownId(), { fields: `business_discovery.username(${username}){followers_count,${media}}` });
    if (error && withViews && /view_count/.test(String(error.message ?? ""))) { withViews = false; page -= 1; continue; }
    if (error) return page ? { ok: true, followers, avgViews: mean(recent.map((p) => p.views)), avgLikes: mean(recent.map((p) => p.likes)), posts }
      : { ok: false, reason: "개인 계정이거나 비공개·없는 계정" };
    const found = body.business_discovery as { followers_count?: number; media?: { data?: Record<string, unknown>[]; paging?: { cursors?: { after?: string } } } } | undefined;
    followers ??= n(found?.followers_count);
    const rows = (found?.media?.data ?? []).map((item) => ({ code: instagramCode(String(item.permalink ?? "")), views: n(item.view_count), likes: n(item.like_count), comments: n(item.comments_count) }));
    if (!page) recent = rows;
    for (const row of rows) if (codes.has(row.code)) posts.set(row.code, { views: row.views, likes: row.likes, comments: row.comments });
    after = found?.media?.paging?.cursors?.after ?? "";
    if (!after || [...codes].every((code) => posts.has(code))) break;
  }
  return { ok: true, followers, avgViews: mean(recent.map((p) => p.views)), avgLikes: mean(recent.map((p) => p.likes)), posts };
}

/** The numbers one card gets: account name (from the address, else oEmbed), the post and its account. A note says why none came; a hit
 *  limit or a failure leaves both empty so the daily run tries again. Never throws. */
export async function instagramCardFacts(url: string, handle: string, pages = 4) {
  const out: { channel?: string; views?: number | null; likes?: number | null; comments?: number | null; followers?: number | null; avgViews?: number | null;
    avgLikes?: number | null; reachNote?: string } = {};
  try {
    const name = handle.replace(/^@/, "") || await instagramAuthor(url);
    if (!name) return { reachNote: "계정 이름을 못 찾음(삭제·비공개 게시물일 수 있음)" };
    out.channel = `@${name}`;
    const code = instagramCode(url), account = await instagramAccount(name, new Set(code ? [code] : []), code ? pages : 1);
    if (!account.ok) return { ...out, reachNote: account.reason };
    Object.assign(out, { followers: account.followers, avgViews: account.avgViews, avgLikes: account.avgLikes });
    const post = code ? account.posts.get(code) : undefined;
    if (post) Object.assign(out, post);
    else if (code) out.reachNote = `최근 게시물 ${pages * 50}개 안에서 못 찾음`;
  } catch (error) {
    if (!(error instanceof InstagramLimit)) console.warn("instagram-reach", error instanceof ApiError ? error.code : "INSTAGRAM_FAILED");
    return {};
  }
  return out;
}
