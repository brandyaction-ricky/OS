// 한눈에 보기 (리키 관제실 시안 v0.1 P1, owner decision 2026-10-31: its own menu, an everyday name): every piece of content work
// that is still open — people's steps and the jobs handed to staff AI — in one list, sorted by what it needs now. Colour is for
// state only (결정 = warning · AI = purple · 막힘 = danger · 끝 = mint); the channel is written out.
import { isCardTestTitle } from "../cardnews/sources.ts";
import type { TopicPlatform } from "../content-platforms.ts";
import { gateName } from "./confirm.ts";
import { nextAction } from "./next.ts";
import { YP_STAGE_INDEX, projectName, type YpGate, type YpProject } from "./project.ts";

export type OvState = "decide" | "result" | "ai" | "blocked" | "human" | "wait";
export const OV_STATES: { state: OvState; label: string; sub: string }[] = [
  { state: "decide", label: "내 승인 필요", sub: "내가 승인할 요청" },
  { state: "result", label: "AI 결과 도착", sub: "초안·작업 결과" },
  { state: "ai", label: "AI 일하는 중", sub: "맡긴 일" },
  { state: "blocked", label: "막힘", sub: "다시 맡기거나 고쳐야 해요" },
  { state: "human", label: "사람 작업 중", sub: "담당자 차례" },
  { state: "wait", label: "대기 · 보류", sub: "다른 사람 컨펌이나 보류" },
];
/** 결론 먼저 (시안 P2): what the staff AI wrote on top of its result. */
export interface OvReport { conclusion: string; did: string[]; evidence: string[]; canon?: string }
/** An open staff-AI job on a video, or a result that arrived with a report and nobody took yet, as the overview API sends it (never the lease). */
export interface OvJob {
  sourceId: string; task: string; status: "backlog" | "active" | "blocked" | "done" | "cancelled"; requestedAt: string; claimedAt: string | null; failReason: string | null;
  leaseLive?: boolean; requestedStage?: string; taskKey?: string; closedAt?: string; executor?: string; engine?: "gpt" | "claude";
  id?: string; ownerId?: string; myinRunId?: string; doneAt?: string | null; report?: OvReport | null;
}
/** A Threads post from the content automation list (personal records). */
export interface OvThread { id: string; ownerId: string; title: string; status: string; updatedAt: string; isTest?: boolean; canReview?: boolean }
export interface OvRow {
  id: string; channel: TopicPlatform; title: string; stage: string; assigneeId: string | null; state: OvState;
  /** The one line under the title: what is happening now. */
  now: string; since: string | null; href: string; gate?: YpGate; job?: OvJob; failures?: string[]; productionError?: string; pastJobs?: OvJob[]; overdue?: boolean;
  /** 지금 할 일 (KPI 기획서 2026-12-23 2쪽): what this row asks of the viewer now; absent when it is someone else's turn. */
  todo?: OvTodo;
}
export type OvTodo = "ok" | "fix" | "retry" | "result" | "make";
export interface OvDecision { at: string; title: string; what: string; href: string; channel: TopicPlatform }

// content-platforms projectPlatform, kept here because that module pulls server-only code into the unit tests.
const platformOf = (topic: YpProject["yp"]["topic"]): TopicPlatform => topic.type === "card" ? "card" : topic.type === "short" ? (topic.purpose === "ad" ? "ad" : "short") : "longform";
const GATE_OF: Partial<Record<YpProject["yp"]["stage"], YpGate>> = { topic: "topic", draft: "draft", review: "review" };
const minutes = (from: string, now: number) => Math.max(0, Math.round((now - Date.parse(from)) / 60_000));
/** "4분째" · "3시간째" · "2일째". */
export function elapsed(from: string, now: number) {
  const m = minutes(from, now);
  return m < 60 ? `${m}분째` : m < 1440 ? `${Math.floor(m / 60)}시간째` : `${Math.floor(m / 1440)}일째`;
}
const movedOn = (project: YpProject | undefined, doneAt?: string | null) => !project || !doneAt
  || Object.values(project.yp.gates).some(gate => (gate.requestedAt ?? "") > doneAt || (gate.decidedAt ?? "") > doneAt);
const legacyTaskStage: Record<string, YpProject["yp"]["stage"]> = {
  plan: "draft", "source-why": "draft", direction: "draft", flow: "draft", script: "outline", "short-script": "draft", "short-formula": "topic",
  "topic-formula": "topic", "short": "make", card: "draft", storyboard: "make",
};

export function jobIsPast(project: YpProject, job: OvJob) {
  if (job.closedAt || job.status === "cancelled" || project.yp.stage === "done") return true;
  if (job.requestedStage && job.requestedStage !== project.yp.stage) return true;
  if (project.yp.stageEnteredAt && job.requestedAt < project.yp.stageEnteredAt) return true;
  const stage = !job.requestedStage && job.taskKey ? legacyTaskStage[job.taskKey] : undefined;
  if (stage && YP_STAGE_INDEX[stage] < YP_STAGE_INDEX[project.yp.stage]) return true;
  return job.status === "done" ? movedOn(project, job.doneAt) : movedOn(project, job.requestedAt);
}

// Keep legacy test titles in the team lists and stalled-work cleanup. They should not
// require a decision by default. A blocked item always remains in the error group.
export const testTitle = (title: string) => isCardTestTitle(title) || /^\s*\[(?:DEV QA|QA|개발검수|E2E|운영검수|독립평가|test|[^\]]{0,32}(?:시험|테스트|시범|발행 금지))/iu.test(title);

export function overviewRows(projects: YpProject[], jobs: OvJob[], me: { id: string; canConfirm: boolean }, now = Date.now(), threads: OvThread[] = [], includeTests = false) {
  const jobsByProject = new Map<string, OvJob[]>();
  for (const job of jobs) {
    const group = jobsByProject.get(job.sourceId);
    if (group) group.push(job); else jobsByProject.set(job.sourceId, [job]);
  }
  const rows: OvRow[] = [];
  let done = 0;
  for (const project of projects) {
    if (project.yp.isTest && !includeTests) continue;
    if (project.yp.stage === "done") {
      if (project.yp.topic.type !== "card" || project.yp.cardPublication?.status === "published") done += 1;
      if (project.yp.topic.type === "card" && !project.yp.cardPublication) rows.push({ id: project.id, channel: "card", title: projectName(project), stage: "내보내기",
        assigneeId: project.assigneeId, state: "human", now: "게시 기록 확인", since: project.yp.contentUpdatedAt, href: nextAction(project).href });
      continue;
    }
    const actionable = Boolean(me.id) && (includeTests || !testTitle(project.title));
    const responsible = project.assigneeId ?? project.ownerId;
    const next = nextAction(project);
    const gate = GATE_OF[project.yp.stage];
    const info = gate ? project.yp.gates[gate] : undefined;
    const candidates = (jobsByProject.get(project.id) ?? []).slice().sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
    const completions = new Map<string, string>();
    for (const item of candidates) {
      const task = item.taskKey ?? item.task;
      if (item.status === "done" && item.doneAt && item.doneAt > (completions.get(task) ?? "")) completions.set(task, item.doneAt);
    }
    const latestTasks = new Set<string>();
    const current = candidates.filter(item => {
      const task = item.taskKey ?? item.task;
      if (item.status !== "done" && (completions.get(task) ?? "") > item.requestedAt) return false;
      if (latestTasks.has(task)) return false;
      latestTasks.add(task);
      return !jobIsPast(project, item);
    });
    // The inbox has one primary action. A successful sibling task must not
    // hide another task's unresolved failure in the publishing dashboard.
    const job = info?.state === "wait" ? undefined : current[0];
    const failures = current.flatMap(item => item.status === "blocked" ? [item.task]
      : item.status === "active" && item.leaseLive === false ? [item.task + " · 응답 없음"] : []);
    const pastJobs = candidates.filter(item => item !== job);
    const base = { id: project.id, channel: platformOf(project.yp.topic), title: projectName(project), stage: `${Math.min(next.step + 1, next.total)}/${next.total} · ${next.stepName}`,
      assigneeId: project.assigneeId, href: next.href, ...(gate ? { gate } : {}), ...(job ? { job } : {}), ...(failures.length ? { failures } : {}), ...(pastJobs.length ? { pastJobs } : {}) };
    const turn = actionable && responsible === me.id;
    if (gate && info?.state === "wait") {
      // A PD can optionally self-confirm elsewhere. This inbox is for the approver
      // who can rule on a pending request, with a fallback for older unnamed requests.
      // Asked of nobody in particular = every approver's turn, as its notice already is (dueReminders).
      const mine = actionable && me.canConfirm && (!info.requestedTo || info.requestedTo === me.id);
      rows.push({ ...base, state: mine ? "decide" : "wait", now: `${gateName(gate, project.yp.topic.type)}${mine ? "" : " 대기"} · ${info.requestedAt ? elapsed(info.requestedAt, now) : ""}`.replace(/ · $/, ""), since: info.requestedAt ?? null });
    }
    else if (job?.status === "done") {
      const mine = actionable && job.id && job.report && (job.ownerId === me.id || responsible === me.id);
      rows.push({ ...base, state: mine ? "result" : "human", ...(turn ? { todo: "result" as const } : {}), now: `AI 결과 도착 · ${job.task}${mine ? "" : " · 담당자 확인 중"}`, since: job.doneAt ?? job.requestedAt });
    }
    else if (job?.status === "blocked" || (job?.status === "active" && job.leaseLive === false)) {
      const since = job.claimedAt ?? job.requestedAt;
      rows.push({ ...base, state: "blocked", ...(turn || (actionable && job.ownerId === me.id) ? { todo: "retry" as const } : {}), now: job.status === "active" ? `응답 없음 · ${elapsed(since, now)}` : `${job.task} · 다시 확인 필요`, since });
    }
    else if (job) rows.push({ ...base, state: job.status === "active" ? "ai" : "wait", now: job.status === "active" ? `${job.task} · ${elapsed(job.claimedAt ?? job.requestedAt, now)}` : `${job.task} · 실행 대기`, since: job.claimedAt ?? job.requestedAt });
    else if (next.tone === "hold") rows.push({ ...base, state: "wait", now: next.text, since: info?.decidedAt ?? null });
    else rows.push({ ...base, state: "human", ...(turn ? { todo: next.tone === "fix" ? "fix" as const : "make" as const } : {}), now: next.tone === "fix" ? next.text : `다음: ${next.button}`, since: project.yp.contentUpdatedAt });
  }
  for (const item of threads) {
    if (!me.id || item.ownerId !== me.id || ["cancelled", "deleted"].includes(item.status) || (item.isTest && !includeTests)) continue;
    if (item.status === "published") { done += 1; continue; }
    const actionable = includeTests || !testTitle(item.title);
    // A private post needs its owner's final review. A shared post may instead
    // be waiting for a designated team reviewer, even when I wrote it.
    const waitingForTeam = item.status === "review" && item.canReview === false;
    const state: OvState = waitingForTeam ? "wait"
      : item.status === "review" && actionable ? "decide"
      : item.status === "arrived" && actionable ? "result"
      : item.status === "blocked" ? "blocked" : item.status === "ai" ? "ai"
      : item.status === "ready" || item.status === "scheduled" ? "wait" : "human";
    const now = { review: waitingForTeam ? "팀 검토자 승인 대기" : "최종 확인 · 다섯 가지 직접 확인", arrived: "AI 결과 도착", ai: "AI 작업 중", ready: "발행 준비", scheduled: "게시 예정", blocked: "고칠 것", changes: "고칠 것" }[item.status] ?? "다음: 스레드 쓰기";
    rows.push({ id: item.id, channel: "threads", title: item.title || "제목 없는 글", stage: "스레드", assigneeId: item.ownerId, state, now, since: item.updatedAt,
      href: `/automation/${item.status === "review" && !waitingForTeam ? "review" : "threads"}?sel=${encodeURIComponent(item.id)}` });
  }
  for (const row of rows) {
    if (row.state === "decide") row.todo = "ok";
    else if (row.state === "result") row.todo = "result";
    else if (row.channel === "threads" && (includeTests || !testTitle(row.title)) && (row.state === "human" || row.state === "blocked")) row.todo = row.state === "blocked" ? "retry" : "make";
    row.overdue = Boolean(row.since && (row.state === "decide" || row.state === "result" || row.state === "human" || (row.state === "wait" && row.gate && !row.job))
      && !row.now.startsWith("보류됨") && now - Date.parse(row.since) > 7 * 86_400_000);
  }
  // Oldest first inside a group: what has waited longest is read first.
  rows.sort((a, b) => OV_STATES.findIndex(s => s.state === a.state) - OV_STATES.findIndex(s => s.state === b.state) || (a.since ?? "9999").localeCompare(b.since ?? "9999"));
  return { rows, done };
}

const TODO_ORDER: Record<OvTodo, number> = { ok: 0, fix: 0, retry: 1, result: 2, make: 3 };
/** 지금 할 일: work a person waits on first (컨펌 · 고칠 것), then what is stuck, AI results, and what to make — the longest wait first. */
export const myTurns = (rows: OvRow[]) => rows.filter(row => row.todo).sort((a, b) => TODO_ORDER[a.todo!] - TODO_ORDER[b.todo!] || (a.since ?? "9999").localeCompare(b.since ?? "9999"));

/** 오늘 내린 결정 (daysAgo 0) · 어제 (1): steps confirmed, sent back or held that Korean day, newest first. */
export function decisionsToday(projects: YpProject[], now = Date.now(), daysAgo = 0, includeTests = false, decidedBy?: string) {
  const day = (value: number) => new Date(value + 9 * 3_600_000).toISOString().slice(0, 10);
  const target = day(now - daysAgo * 86_400_000);
  const RESULT: Record<string, string> = { ok: "컨펌", changes: "수정 요청", hold: "보류" };
  const list: OvDecision[] = [];
  for (const project of projects) for (const gate of ["topic", "draft", "review"] as YpGate[]) {
    const info = project.yp.gates[gate];
    if (decidedBy !== undefined && (!decidedBy || info?.decidedBy !== decidedBy)) continue;
    if (!includeTests && (project.yp.isTest || (decidedBy !== undefined && testTitle(project.title)))) continue;
    if (!info?.decidedAt || !RESULT[info.state] || day(Date.parse(info.decidedAt)) !== target) continue;
    list.push({ at: info.decidedAt, title: projectName(project), what: `${gateName(gate, project.yp.topic.type)} → ${RESULT[info.state]}${info.self ? " (PD)" : ""}`, href: nextAction(project).href, channel: platformOf(project.yp.topic) });
  }
  return list.sort((a, b) => b.at.localeCompare(a.at));
}

/** 지도 보기 (시안 P3): the channels in 새 일 시작하기 order, each with its open work. */
export const MAP_CHANNELS: TopicPlatform[] = ["longform", "short", "ad", "card", "threads"];
export const mapBranches = (rows: OvRow[]) => MAP_CHANNELS.map(channel => ({ channel, rows: rows.filter(row => row.channel === channel) }));

/**
 * 채널 확대 (시안 P3): one channel's record for a Korean day — decisions plus the AI jobs asked for, taken and
 * finished that day — newest first. 다음 is what the channel's open work needs next, waiting work last.
 */
export function channelDay(rows: OvRow[], decisions: OvDecision[], channel: TopicPlatform, now = Date.now(), daysAgo = 0) {
  const day = (iso: string) => new Date(Date.parse(iso) + 9 * 3_600_000).toISOString().slice(0, 10);
  const target = new Date(now - daysAgo * 86_400_000 + 9 * 3_600_000).toISOString().slice(0, 10);
  const log: { at: string; title: string; what: string }[] = decisions.filter(item => item.channel === channel && day(item.at) === target).map(({ at, title, what }) => ({ at, title, what }));
  for (const row of rows) if (row.channel === channel && row.job) {
    const { job } = row;
    for (const [at, what] of [[job.requestedAt, "맡김"], [job.claimedAt, "AI가 가져감"], [job.doneAt, "결과 도착"]] as const) if (at && day(at) === target) log.push({ at, title: row.title, what: `${job.task} · ${what}` });
  }
  return log.sort((a, b) => b.at.localeCompare(a.at));
}
export const channelNext = (rows: OvRow[], channel: TopicPlatform) => rows.filter(row => row.channel === channel && row.state !== "wait").slice(0, 5);

/** 지켜보기: what a row is doing, without the minutes that tick on their own ("4분째"). */
const doing = (row: OvRow) => [row.state, row.stage, row.gate ?? "", row.job ? `${row.job.status}:${row.job.task}:${row.job.doneAt ?? ""}` : ""].join("|");
/** Rows that are new or doing something else since the last look. */
export function changedRows(before: OvRow[], after: OvRow[]) {
  const seen = new Map(before.map(row => [row.id, doing(row)]));
  return after.filter(row => seen.get(row.id) !== doing(row)).map(row => row.id);
}

/** Keep approvals, delivered results and running jobs distinct on every menu. */
export function overviewCounts(rows: OvRow[]) {
  const total = { decide: 0, result: 0, ai: 0 }, todo = rows.filter(row => row.todo).length;
  const by: Partial<Record<TopicPlatform, typeof total>> = {};
  for (const { state, channel } of rows) {
    if (state !== "decide" && state !== "result" && state !== "ai") continue;
    const slot = by[channel] ??= { decide: 0, result: 0, ai: 0 };
    slot[state] += 1;
    total[state] += 1;
  }
  return { ...total, todo, by };
}
/** The same numbers with what 홈 needs: every row that is my turn (to add up without counting one twice) and the first three. */
export const homeCounts = (rows: OvRow[]) => { const mine = myTurns(rows); return { ...overviewCounts(rows), mine: mine.map(row => row.id), next: mine.slice(0, 3).map(({ id, title, channel, todo }) => ({ id, title, channel, todo })) }; };

/**
 * 멈춘 일 정리 (대표 12-17 「관리하기 편하게」): the work past 7 days, grouped by the person it waits on, oldest first, each line
 * tagged so it can be sorted out — 30일 넘음 (likely left behind), 같은 제목 (a copy), 시험 같음 (a title that reads like a test).
 */
export type StalledTag = "old" | "dup" | "test";
export interface StalledRow { row: OvRow; days: number; tags: StalledTag[] }
export function stalledGroups(rows: OvRow[], now = Date.now()) {
  const stalled = rows.filter(row => row.overdue && row.since);
  const titles = new Map<string, number>();
  for (const row of rows) titles.set(row.title.trim(), (titles.get(row.title.trim()) ?? 0) + 1);
  const lines: StalledRow[] = stalled.map(row => {
    const days = Math.floor((now - Date.parse(row.since!)) / 86_400_000);
    const tags: StalledTag[] = [];
    if (days > 30) tags.push("old");
    if ((titles.get(row.title.trim()) ?? 0) > 1) tags.push("dup");
    if (testTitle(row.title)) tags.push("test");
    return { row, days, tags };
  }).sort((a, b) => b.days - a.days);
  const byPerson = new Map<string, StalledRow[]>();
  for (const line of lines) { const key = line.row.assigneeId ?? ""; byPerson.set(key, [...(byPerson.get(key) ?? []), line]); }
  const groups = [...byPerson].map(([assigneeId, items]) => ({ assigneeId: assigneeId || null, items })).sort((a, b) => b.items.length - a.items.length);
  const count = (tag: StalledTag) => lines.filter(line => line.tags.includes(tag)).length;
  return { total: lines.length, old: count("old"), dup: count("dup"), test: count("test"), groups };
}
