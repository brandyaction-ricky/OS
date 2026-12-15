import type { RequestActor } from "./auth";
import { instagramPostId } from "../cardnews/cards.ts";
import { isCardTestTitle } from "../cardnews/sources.ts";
import { parseYoutubeRef } from "../youtube-process/project.ts";
import { xPostUrl } from "../youtube-process/x-search.ts";

export interface SocialItem {
  id: string;
  platform: "instagram" | "threads" | "youtube" | "x" | "other";
  account: string;
  title: string;
  format: string;
  state: "work" | "ai" | "review" | "planned" | "scheduled" | "published" | "blocked" | "unverified" | "held";
  stage: string;
  at: string;
  due?: string;
  href: string;
  url?: string;
  projectId?: string;
  author?: string;
}

type Platform = SocialItem["platform"];
type Progress = Pick<SocialItem, "state" | "stage">;
type Post = {
  id: string; title: string; owner_id: string; status: string; updated_at: string; starts_at: string | null;
  source_url: string | null; parent_id: string | null; space: string | null; shared: string | null;
  channel: string | null; platform: string | null; format: string | null; platformFormat: string | null;
  accountPlatform: string | null; handle: string | null; publishedAt: string | null; permalink: string | null;
  generatedBy: string | null; operation: string | null; errorCode: string | null;
  origin: string | null; isTest: string | null; mock: string | null;
};
type Receipt = {
  publish_record_id: string; platform: Platform; status: string; at: string; permalink: string | null;
  account_handle: string | null; method: string | null;
};
type Job = { target: string; stage: string; updated_at: string; expires: string | null; via: string | null };
const LIMIT = 500;
const fields = [
  "id,title,owner_id,status,updated_at,starts_at,source_url,parent_id",
  "space:metadata->>space,shared:metadata->>shared,channel:metadata->>channel,platform:metadata->>platform",
  "format:metadata->>format,platformFormat:metadata->>platformFormat,accountPlatform:metadata->account->>platform",
  "handle:metadata->account->>handle,publishedAt:metadata->>publishedAt,permalink:metadata->>permalink",
  "generatedBy:metadata->>generatedBy,operation:metadata->publishOperation->>state,errorCode:metadata->publishError->>code",
  "origin:metadata->>origin,isTest:metadata->>isTest,mock:metadata->>mockPublished",
].join(",");

function platformFor(post: Post): Platform {
  const channel = post.accountPlatform || post.platform || post.channel;
  if (channel === "instagram" || channel === "card" || post.platformFormat?.startsWith("ig_")) return "instagram";
  if (channel === "threads" || post.platformFormat?.startsWith("threads")) return "threads";
  if (channel === "x" || channel === "twitter") return "x";
  // A personal shorts draft may be posted on both YouTube and Instagram. Its final destination is on the receipt.
  if (channel === "youtube" || post.platform === "shorts") return "youtube";
  return "other";
}

function formatFor(post: Post, platform: Platform) {
  const format = post.platformFormat || post.format;
  if (platform === "instagram") return format === "ig_reel" || post.channel === "shorts" ? "릴스" : "카드뉴스";
  if (platform === "threads") return format === "threads_chain" ? "글타래" : "스레드";
  if (platform === "x") return "게시글";
  if (post.channel === "shorts" || post.platform === "shorts" || format === "yt_shorts") return "쇼츠";
  if (platform === "youtube") return "본편";
  if (post.platform === "column" || format === "seo_column") return "칼럼";
  if (post.platform === "essay" || format === "essay") return "에세이";
  return "게시물";
}

// Keep only a public post address. Never echo query strings, credentials or a source/reference URL for a draft.
function postLink(platform: Platform, value: string | null) {
  if (!value || value.length > 2048) return;
  let url: URL;
  try { url = new URL(value); } catch { return; }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return;
  if (platform === "instagram" && instagramPostId(value)) return { url: url.origin + url.pathname };
  if (platform === "threads" && /^(?:www\.)?threads\.(?:net|com)$/.test(url.hostname)) {
    const match = /^\/@([\w.]+)\/post\/[\w-]+\/?$/.exec(url.pathname);
    if (match) return { url: url.origin + url.pathname, author: match[1] };
  }
  if (platform === "youtube") return parseYoutubeRef(value) ?? undefined;
  if (platform === "x") return xPostUrl(value) ?? undefined;
}

function progress(post: Post, job: Job | undefined): Progress {
  if (post.errorCode === "PUBLISH_RESULT_UNCERTAIN" || post.errorCode === "PUBLICATION_RESULT_PENDING")
    return { state: "unverified", stage: "게시 결과 확인 필요" };
  if (post.operation === "failed" || post.errorCode) return { state: "blocked", stage: "게시 실패" };
  if (post.operation === "running") return { state: "work", stage: "게시 처리 중" };
  switch (post.status) {
    case "scheduled": return { state: "scheduled", stage: "게시 확인 예약" };
    case "ready": return { state: "planned", stage: "발행 준비" };
    case "review": return { state: "review", stage: "최종 확인 대기" };
    case "changes":
    case "blocked": return { state: "blocked", stage: "수정 요청" };
    case "hold": return { state: "held", stage: "보류" };
    case "arrived": return { state: "review", stage: "AI 결과 도착" };
    case "ai": return { state: "ai", stage: "AI 작업 중" };
    case "done": return { state: "unverified", stage: "게시 기록 확인 필요" };
  }
  // Older jobs remain after the draft is changed, adopted, or sent to review.
  if (job) {
    if (job.stage === "running") {
      if (job.via === "copy") return { state: "work", stage: "AI 결과 입력 대기" };
      if (job.expires && Date.parse(job.expires) < Date.now()) return { state: "blocked", stage: "AI 응답 지연" };
      return { state: "ai", stage: "AI 작업 중" };
    }
    if (job.stage === "queued") return { state: "work", stage: "AI 실행 대기" };
    if (job.stage === "failed") return { state: "blocked", stage: "AI 작업 실패" };
    if (job.stage === "completed") return { state: "review", stage: "AI 결과 도착" };
  }
  return { state: "work", stage: "제작 중" };
}

function workHref(post: Post, own: boolean, receipt?: Receipt) {
  const id = encodeURIComponent(post.id);
  if (receipt) return "/automation/calendar?tab=history";
  if (post.space !== "personal") return post.parent_id ? `/content/publishing?sourceId=${encodeURIComponent(post.parent_id)}` : "/automation/dashboard";
  if (post.status === "review") return `/automation/review?sel=${id}`;
  if (own && ["ready", "scheduled"].includes(post.status)) return `/automation/calendar?tab=schedule&pub=${id}`;
  if (post.channel === "threads") return `/automation/threads?${own ? "" : "scope=team&"}sel=${id}`;
  if (post.channel === "card" || post.channel === "shorts") return `/automation/${post.channel === "card" ? "cardnews" : "shorts"}?sel=${id}`;
  return "/automation/dashboard";
}

function socialItem(post: Post, own: boolean, job?: Job, receipt?: Receipt): SocialItem {
  const platform = receipt?.platform ?? platformFor(post);
  const due = post.starts_at && Number.isFinite(Date.parse(post.starts_at)) ? post.starts_at : undefined;
  const base = {
    id: `social:${post.id}:${platform}`, platform, title: post.title || "제목 없는 게시물",
    format: formatFor(post, platform), account: (receipt?.account_handle || post.handle || "").replace(/^@/, "").trim(),
    at: post.updated_at, href: workHref(post, own, receipt),
    ...(due ? { due } : {}),
    ...(["claude", "claude-queue", "claude-api"].includes(post.generatedBy ?? "") ? { author: "Claude" } : {}),
  };
  if (receipt?.status === "failed") return { ...base, state: "blocked", stage: "게시 실패", at: receipt.at };
  if (receipt || post.status === "published") {
    // Per-platform history supersedes the first URL/time copied to the draft (notably for cross-posted shorts).
    const when = receipt ? receipt.at : post.publishedAt;
    const address = receipt ? receipt.permalink : post.permalink || post.source_url;
    const link = postLink(platform, address);
    const dated = when && Number.isFinite(Date.parse(when)) && Date.parse(when) <= Date.now();
    if (!dated || !link || (receipt && receipt.status !== "published") || (!receipt && post.space === "personal")) {
      return { ...base, state: "unverified", stage: !link ? "게시 주소 미확인" : !dated ? "게시 시각 미확인" : "게시 기록 확인 필요",
        at: dated ? when : post.updated_at };
    }
    const handle = "author" in link && typeof link.author === "string" ? link.author : "";
    return { ...base, account: base.account || handle, state: "published", stage: receipt?.method === "manual" ? "직접 게시" : "게시 완료",
      at: when, url: link.url };
  }
  const active = post.status === "draft" && job && Date.parse(job.updated_at) >= Date.parse(post.updated_at) ? job : undefined;
  return { ...base, ...progress(post, active), at: active?.updated_at ?? base.at };
}

/** Read with the caller's RLS scope only. The publication view exposes the last event per (post, platform) to its owner. */
export async function overviewSocial(actor: RequestActor): Promise<{ items: SocialItem[]; warnings: string[] }> {
  const warnings: string[] = [];
  if (actor.type !== "user") return { items: [], warnings: ["소셜 게시물은 직원 로그인 후 확인할 수 있습니다."] };
  const [posts, receipts, jobs] = await Promise.allSettled([
    actor.supabase.from("os_records").select(fields).eq("record_type", "content_publish").is("archived_at", null)
      .is("metadata->>youtubeVideoId", null).is("metadata->>ypProjectId", null)
      .order("updated_at", { ascending: false }).limit(LIMIT + 1),
    actor.supabase.from("os_publication_log_v").select("publish_record_id,platform,status,at,permalink,account_handle,method")
      .eq("owner_id", actor.ownerId).order("at", { ascending: false }).limit(LIMIT + 1),
    actor.supabase.from("os_records").select("target:metadata->>targetId,stage,updated_at,expires:metadata->>leaseExpiresAt,via:metadata->>via")
      .eq("record_type", "ai_job").eq("owner_id", actor.ownerId).eq("metadata->>space", "personal").is("archived_at", null)
      .in("metadata->>proc", ["threads", "card-fill", "card-caption", "image", "shorts-cut", "shorts-desc"])
      .order("updated_at", { ascending: false }).limit(LIMIT + 1),
  ]);
  function read<T>(result: PromiseSettledResult<{ data: unknown[] | null; error: unknown }>, label: string): T[] {
    if (result.status === "rejected" || result.value.error || !result.value.data) {
      warnings.push(`${label} 조회 실패`);
      return [];
    }
    if (result.value.data.length > LIMIT) warnings.push(`${label} 최근 ${LIMIT}건 기준`);
    return result.value.data.slice(0, LIMIT) as T[];
  }
  const history = new Map<string, Receipt[]>();
  for (const event of read<Receipt>(receipts, "내 게시 이력")) {
    const group = history.get(event.publish_record_id) ?? [];
    group.push(event);
    history.set(event.publish_record_id, group);
  }
  const latest = new Map<string, Job>();
  for (const job of read<Job>(jobs, "소셜 AI 작업")) if (!latest.has(job.target)) latest.set(job.target, job);
  const items: SocialItem[] = [];
  for (const post of read<Post>(posts, "소셜 게시물")) {
    const own = post.owner_id === actor.ownerId;
    if (post.space === "personal" && !own && post.shared !== "team") continue;
    if (post.isTest === "true" || post.mock === "true" || post.origin === "market" || post.origin === "test"
      || isCardTestTitle(post.title) || /^\[(?:DEV QA|개발검수|E2E|운영검수|독립평가)/i.test(post.title)
      || ["cancelled", "deleted"].includes(post.status)) continue;
    const events = own && history.get(post.id);
    if (events) {
      // A delete is a tombstone: never fall back to the stale "published" status stored on the post itself.
      for (const event of events) if (event.status !== "deleted") items.push(socialItem(post, own, undefined, event));
    } else items.push(socialItem(post, own, own ? latest.get(post.id) : undefined));
  }
  // A link can also be recorded manually on a second draft. Share URLs and provider domain variants identify one post.
  const seen = new Set<string>();
  const unique = items.filter(item => {
    if (!item.url) return true;
    const key = item.platform === "instagram" ? "ig:" + instagramPostId(item.url)
      : item.platform === "threads" ? "threads:" + new URL(item.url).pathname.split("/post/")[1].replace(/\/$/, "")
      : item.url;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { items: unique, warnings };
}
