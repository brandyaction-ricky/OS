import { classroomName, compact, instagramHandle, type ChannelPlan } from "./publishing-map.ts";
import type { SocialItem } from "../server/overview-social.ts";
import type { ScheduleEntry } from "./schedule-entries.ts";
import { isCardTestProject } from "../cardnews/sources.ts";
import { instagramPostId } from "../cardnews/cards.ts";
import { addDays } from "../youtube-channel-analytics.ts";
import { projectHref, projectName, type YpProject } from "./project.ts";
import type { ChannelOperation } from "./operations.ts";
import type { OvRow } from "./overview.ts";

export interface Plan { id: string; date?: string; intended?: string; sent?: string; video?: string }
interface Check { channelId: string; name: string; at: string | null; truncated?: boolean; oldest?: string; empty?: boolean }
export interface SocialCheck {
  platform: "instagram" | "threads";
  account: string;
  at: string | null;
  reason?: "expired" | "failed" | "unverified" | "disconnected";
  truncated?: boolean;
  oldest?: string;
}
export interface Feed {
  operations?: Record<string, ChannelOperation>;
  canManageOperations?: boolean;
  operationsUnavailable?: boolean;
  directory: ChannelPlan[];
  instagram?: string[];
  mainWarnings?: string[];
  classroomWarnings?: string[];
  youtube: {
    publicWarning?: string;
    channels: { id: string; name: string; youtube?: string }[];
    videos: { id: string; channelId: string; channelName: string; title: string; publishedAt: string; short: boolean }[];
    uploads: { id: string; projectId: string; channelId: string; title: string; at: string; privacy: string; short: boolean; clip: boolean }[];
    checks: Check[];
  };
  social: SocialItem[];
  socialChecks?: SocialCheck[];
  socialAccountsIncomplete?: boolean;
  plans: Plan[];
  entries: Pick<ScheduleEntry, "id" | "kind" | "date" | "title" | "assigneeId">[];
  warnings: string[];
}

export const PLATFORMS = { youtube: "유튜브", instagram: "인스타그램", threads: "Threads", x: "X", other: "기타" };
export type Platform = keyof typeof PLATFORMS;
export type Piece = SocialItem & { image?: string; source?: string; channel: string; skipDeadline?: boolean };
export type Group = { operation?: ChannelOperation; classroom: boolean; key: string; platform: Platform; name: string; check?: Check; socialCheck?: SocialCheck; items: Piece[]; target: number; from?: string };
export const EMPTY_FEED: Feed = { directory: [], youtube: { channels: [], checks: [], videos: [], uploads: [] }, social: [], entries: [], plans: [], warnings: [] };

const videoId = /^[\w-]{11}$/;
export function kst(value: string | number | undefined) {
  if (value == null || value === "") return "";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const ms = typeof value === "number" ? value : Date.parse(value);
  return Number.isFinite(ms) ? new Date(ms + 32400000).toISOString().slice(0, 16) : "";
}
export const day = (at: Parameters<typeof kst>[0]) => kst(at).slice(0, 10);
export const sevenDays = (end: string) => Array.from({ length: 7 }, (_, i) => addDays(end, i - 6));
// An alert is a projection of the current operation period. Never change dates,
// scheduled actions or receipts, or backfill missed days after a restart.
function skipWarnings(operation: ChannelOperation | undefined, due: string) {
  if (!operation) return false;
  if (operation.status !== "active") return true;
  return !!operation.since && (due.length > 10 ? Date.parse(due) < Date.parse(operation.since) : due < day(operation.since));
}
export const workError = (item: Piece) => item.state === "blocked" && !item.revision;
function elapsedDeadline(item: Piece, now: number) {
  if (!item.due || item.state === "published" || item.state === "held") return false;
  return item.state === "scheduled" && item.due.length > 10 ? Date.parse(item.due) < now : day(item.due) < day(now);
}
export const late = (item: Piece, now: number) => !item.skipDeadline && elapsedDeadline(item, now);
export const upcoming = (item: Piece, now: number) => !!item.due && !["published", "held"].includes(item.state) && !elapsedDeadline(item, now);
export const attention = (item: Piece, now: number) => ["blocked", "review", "unverified"].includes(item.state) || late(item, now);
export function eventDate(item: Piece) {
  return day(item.state === "published" ? item.at : item.due);
}

const socialProblems = { expired: "연결 만료", failed: "조회 실패", unverified: "계정 미확인", disconnected: "미연결" };
export function socialProblem(check: SocialCheck) {
  return check.reason ? socialProblems[check.reason] : day(check.at ?? "") ? "" : "조회 미확인";
}
export function socialStatus(check: SocialCheck) {
  const problem = socialProblem(check);
  if (problem) return problem + " · OS 기록만 표시";
  const oldest = check.truncated && day(check.oldest);
  return "직접 조회 · " + kst(check.at ?? "").replace("T", " ") + " · 최근 최대 50건"
    + (oldest ? " · " + oldest + " 및 이전은 일부 미확인" : "");
}

// A partial last day of a paginated feed is not evidence of a complete day.
function coverage(group: Group, date: string, today: string) {
  if (date > today || (group.platform !== "youtube" && !group.socialCheck)) return "none";
  const check = group.check ?? group.socialCheck;
  if (!check?.at || group.socialCheck?.reason) return "incomplete";
  const checked = day(check.at);
  const oldest = day(check.oldest);
  if (checked < date || (checked === date && date !== today)) return "incomplete";
  if (check.truncated && (!oldest || oldest >= date)) return "incomplete";
  return "verified";
}
export function incompleteDay(group: Group, date: string, today: string) {
  return coverage(group, date, today) === "incomplete";
}

function projectState(row?: OvRow): Piece["state"] {
  if (!row) return "unverified";
  if (row.state === "blocked") return "blocked";
  if (row.state === "ai") return "ai";
  if (row.state === "decide" || row.state === "result" || row.now.includes("컨펌 대기")) return "review";
  return row.now.includes("보류됨") ? "held" : "work";
}

// A missing or inaccessible card may belong to the other space.
export function unresolvedChannel(project: YpProject, channels: Feed["youtube"]["channels"]) {
  const { channel, type, purpose } = project.yp.topic;
  return !!channel && type !== "card" && purpose !== "ad" && !channels.some(c => c.id === channel);
}

export function buildChannels(feed: Feed, projects: YpProject[], rows: OvRow[], people: Map<string, string>, now: number, demo = false) {
  const { videos, uploads, channels, checks } = feed.youtube;
  const groups = new Map<string, Group>();
  const directory = new Map(feed.directory.map(plan => [compact(plan.name), plan]));
  const seen = new Set<string>();
  const assigned = new Map(channels.map(c => [c.id, c]));
  const byId = new Map(projects.map(p => [p.id, p]));
  const pending = new Map(rows.map(r => [r.id, r]));
  const plans = new Map(feed.plans.map(p => [p.id, p]));
  // A card and the public registry can use different names for the same channel.
  // Prefer the mapped classroom label for every source, including work in progress.
  const names = new Map(channels.filter(c => c.youtube).map(c => [c.youtube, c.name]));
  for (const c of checks) {
    const card = names.get(c.channelId);
    if (!card || !classroomName(card, feed.directory) || classroomName(c.name, feed.directory)) names.set(c.channelId, c.name);
  }
  for (const plan of feed.directory) {
    if (plan.classroom && plan.publicChannelId) names.set(plan.publicChannelId, plan.name);
  }
  const ambiguous = new Set<string>();
  const labels = [...names.values()].map(compact);
  for (const [id, name] of names) {
    if (!id || labels.indexOf(compact(name)) === labels.lastIndexOf(compact(name))) continue;
    // Keep identically named channels separate. Never pool their daily quotas.
    const distinct = name + " · " + id.slice(-6);
    if (classroomName(name, feed.directory)) ambiguous.add(compact(distinct));
    names.set(id, distinct);
  }
  const missing = (platform: Platform) => platform === "youtube" ? "채널 미확인" : platform === "other" ? "기타 콘텐츠" : "계정 미지정";
  function group(platform: Platform, account: string) {
    const plan = platform === "youtube" ? directory.get(compact(account)) : undefined;
    const name = platform === "instagram" || platform === "threads" ? instagramHandle(account) || missing(platform) : plan?.name || account.trim() || missing(platform);
    const classroom = platform === "youtube" && (ambiguous.has(compact(name)) || classroomName(name, feed.directory));
    const key = platform + ":" + compact(name);
    if (!groups.has(key)) {
      const operation = feed.operations?.[key];
      groups.set(key, { name, key, platform, classroom, items: [], operation,
        target: feed.operationsUnavailable ? 0 : plan?.daily ?? 0, from: plan?.from });
    }
    return groups.get(key)!;
  }
  for (const handle of feed.instagram ?? []) if (instagramHandle(handle)) group("instagram", handle);
  for (const check of feed.socialChecks ?? []) {
    const account = instagramHandle(check.account);
    const dest = group(check.platform, account);
    // An account with an unknown handle cannot verify unattributed OS posts.
    dest.socialCheck = account ? { ...check, account } : { ...check, account, at: null, reason: check.reason ?? "unverified" };
  }
  for (const plan of feed.directory) group("youtube", plan.name);
  for (const c of channels) group("youtube", names.get(c.youtube) || c.name);
  for (const check of checks) group("youtube", names.get(check.channelId) ?? check.name).check = check;
  function add(item: SocialItem, key = item.id, image?: string, source?: string) {
    if (seen.has(key)) return;
    seen.add(key);
    const dest = group(item.platform, item.account);
    const unconfirmed = item.state === "published" && (!day(item.at) || Date.parse(item.at) > now);
    dest.items.push({ ...item, id: key, account: dest.name, channel: dest.key, image, source,
      ...(item.due && (feed.operationsUnavailable || skipWarnings(dest.operation, item.due)) ? { skipDeadline: true } : {}),
      ...(unconfirmed ? { state: "unverified", stage: "게시 시각 확인" } : {}) });
  }
  const linked = new Set<string>();
  const receipts = new Map(uploads.map(u => [u.id, u]));
  const tests = new Set(projects.filter(isCardTestProject).map(p => p.id));
  const projectVideos = new Map(feed.plans.filter(p => p.video).map(p => [p.video, p.id]));
  const plannedChannel = (p?: YpProject) => {
    const card = p?.yp.topic.channel ? assigned.get(p.yp.topic.channel) : channels[0];
    return names.get(card?.youtube) || card?.name || (p && !p.yp.topic.channel ? feed.directory[0]?.name : "") || "";
  };
  const who = (id?: string | null) => id ? people.get(id) : undefined;
  const ytLink = (id: string) => demo ? undefined : "https://www.youtube.com/watch?v=" + id;
  const ytImage = (id: string) => demo ? undefined : "https://i.ytimg.com/vi/" + id + "/mqdefault.jpg";
  // A receipt and a public listing of the same ID count once, with the actual publication time.
  for (const v of videos) {
    const upload = receipts.get(v.id);
    const projectId = upload?.projectId || projectVideos.get(v.id);
    if (!videoId.test(v.id) || (projectId && tests.has(projectId))) continue;
    const project = projectId && byId.get(projectId);
    if (projectId && !upload?.clip) linked.add(projectId);
    add({ id: v.id, platform: "youtube", title: v.title, account: names.get(v.channelId) || v.channelName,
      format: (upload?.short ?? v.short) ? "쇼츠" : "본편", state: "published", at: v.publishedAt, stage: "공개",
      url: ytLink(v.id), href: project ? projectHref(project) : "", author: project ? who(project.assigneeId) : undefined,
    }, "yt:" + v.id, ytImage(v.id), "유튜브 공개 목록");
  }
  for (const u of uploads) {
    if (!videoId.test(u.id) || tests.has(u.projectId) || seen.has("yt:" + u.id)) continue;
    const project = byId.get(u.projectId);
    if (project && !names.has(u.channelId) && unresolvedChannel(project, channels)) continue;
    const plan = plans.get(u.projectId);
    const due = !u.clip && plan?.video === u.id ? plan.sent : undefined;
    // An upload preference is not evidence that the video is currently public.
    if (!u.clip) linked.add(u.projectId);
    add({ id: u.id, platform: "youtube", title: u.title, account: names.get(u.channelId) || "",
      format: u.short ? "쇼츠" : "본편", at: u.at, due, author: who(project?.assigneeId),
      state: due ? "scheduled" : "unverified",
      stage: due ? "공개 예약" : u.privacy === "private" ? "비공개 업로드" : u.privacy === "unlisted" ? "일부 공개" : "공개 확인 필요",
      href: project ? projectHref(project) : "/content/projects",
    }, "yt:" + u.id, undefined, "OS 업로드 기록");
  }
  for (const s of feed.social) {
    if (s.projectId && tests.has(s.projectId)) continue;
    if (s.projectId && s.state === "published") linked.add(s.projectId);
    const instagram = s.platform === "instagram" && s.url && instagramPostId(s.url);
    const threads = s.platform === "threads" && s.url?.match(/\/post\/([\w-]+)(?:[/?#]|$)/)?.[1];
    const youtube = s.platform === "youtube" && s.url?.match(/[?&]v=([\w-]{11})(?:&|$)/)?.[1];
    // A social receipt alone cannot prove the YouTube video is public or identify its channel.
    const item = s.platform === "youtube" && s.state === "published" ? { ...s, state: "unverified" as const, stage: "유튜브 공개 확인 필요" } : s;
    add(item, instagram ? "ig:" + instagram : threads ? "threads:" + threads : youtube ? "yt:" + youtube : s.id,
      undefined, s.provider ? PLATFORMS[s.platform] + " 직접 조회" : "소셜 발행 기록");
  }
  for (const p of projects) {
    if (tests.has(p.id) || unresolvedChannel(p, channels)) continue;
    const row = pending.get(p.id);
    const plan = plans.get(p.id);
    const card = p.yp.cardPublication;
    const topic = p.yp.topic;
    const ad = topic.purpose === "ad";
    const platform = topic.type === "card" ? "instagram" : ad ? "other" : "youtube";
    const format = topic.type === "card" ? "카드뉴스" : ad ? "광고" : topic.type === "short" ? "숏폼" : "본편";
    const account = platform === "youtube" ? plannedChannel(p) : "";
    const base = { title: projectName(p), href: projectHref(p), author: who(p.assigneeId), format, account, platform } as const;
    if (card?.status === "published" && platform === "instagram") {
      for (const [i, url] of card.urls.entries()) {
        const code = instagramPostId(url);
        if (!code) continue;
        add({ ...base, id: code, state: "published", stage: "게시 기록", url, at: card.at,
          title: base.title + (card.urls.length > 1 ? " · " + (i + 1) + "편" : "") }, "ig:" + code, undefined, "카드뉴스 게시 기록");
        linked.add(p.id);
      }
    }
    // A published longform can still have a separate clips/column task.
    const failed = row?.state === "blocked" || !!row?.failures?.length;
    if (linked.has(p.id) && p.yp.stage !== "shorts" && !failed) continue;
    // Keep a failed follow-up visible even when its original video is already public.
    const follow = p.yp.stage === "shorts" || linked.has(p.id);
    const booked = !follow && plan?.sent;
    const held = card?.status === "withheld";
    const state = held ? "held" : failed ? "blocked" : booked ? "scheduled" : projectState(row);
    const step = row?.failures?.length ? row.failures.join(" · ") : row?.now.replace(/^다음: /, "");
    const executor = row?.job?.executor || row?.job?.engine;
    const engine = row?.job && !(failed && row.state !== "blocked") && (executor === "gpt" ? "GPT" : executor === "claude" ? "Claude" : "직원 AI");
    if (ad && !row && !booked && !plan?.date && !plan?.intended) continue;
    add({ ...base, id: "p:" + p.id, state, at: p.updatedAt, projectId: p.id, format: follow ? p.yp.stage === "shorts" ? "쇼츠 · 칼럼" : "후속 작업" : format,
      due: follow || held ? undefined : plan?.sent || plan?.intended || plan?.date,
      stage: held ? "게시 보류" : state === "scheduled" ? "공개 예약" : row ? row.stage + " · " + step : "제작 완료 · 게시 미확인",
      author: [engine, base.author].filter(Boolean).join(" · "),
    });
  }
  for (const e of feed.entries) {
    const platform = e.kind === "스레드" ? "threads" : e.kind === "카드뉴스" ? "instagram" : ["쇼츠", "롱폼"].includes(e.kind) ? "youtube" : "other";
    add({ id: "entry:" + e.id, platform, account: "", title: e.title, format: e.kind, author: who(e.assigneeId),
      state: "planned", stage: "직접 추가한 일정", at: "", due: e.date, href: "/content/schedule" });
  }
  for (const platform of ["instagram", "threads"] as const) {
    if (![...groups.values()].some(g => g.platform === platform)) group(platform, "");
  }
  // Only the live feed supplies checks. Keep account rows even before a first post.
  if (feed.socialChecks) for (const g of groups.values()) {
    if (g.platform !== "instagram" && g.platform !== "threads") continue;
    const account = instagramHandle(g.name);
    g.socialCheck ??= { platform: g.platform, account, at: null, reason: feed.socialAccountsIncomplete || (!account && g.items.length) ? "unverified" : "disconnected" };
  }
  const order = Object.keys(PLATFORMS);
  return [...groups.values()].sort((a, b) => order.indexOf(a.platform) - order.indexOf(b.platform));
}

export function cell(group: Group, date: string, today: string) {
  const records = group.items.filter(i => eventDate(i) === date);
  const published = records.filter(i => i.state === "published");
  const shorts = published.filter(i => i.format === "쇼츠").length;
  const long = published.filter(i => i.format === "본편").length;
  const target = group.from && date >= group.from && !skipWarnings(group.operation, date) ? group.target : 0;
  const result = coverage(group, date, today);
  const verified = result === "verified", incomplete = result === "incomplete";
  const count = published.length;
  const planned = records.filter(i => i.state !== "published" && i.state !== "held").length;
  const met = target && long >= target && shorts >= target;
  const status: "met" | "missed" | "pending" | "published" | "planned" | "unknown" | "empty" = met ? "met" : target && verified && date < today ? "missed" : target && verified ? "pending"
    : count ? "published" : planned ? "planned" : incomplete ? "unknown" : "empty";
  return { count, planned, shorts, long, target, status, verified, incomplete, records } as const;
}
