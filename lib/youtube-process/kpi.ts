// 채널 KPI (리키 화면 기획서 2026-12-23, 대표 2026-12-25 「이대로 반영하자」): four channels, each against its own recent videos, and one
// hypothesis at a time per channel. Pure rules only — the store is lib/server/content-kpi.ts, the screens components/youtube-process-kpi*.tsx.
//
// How a number is made comparable: every video counts its first 3 days (Pacific days, like YouTube Analytics), never its total, so a
// video from last week and one from two months ago are read at the same age. Analytics settles about two days late, so the week shown
// for Monday M holds the videos published M-11 … M-5 (their third day is M-9 … M-3). 유입 is typed by hand for the calendar week before M.
import { addDays } from "../youtube-channel-analytics.ts";

export type KpiKey = "reach" | "ctr" | "hook" | "avg" | "press" | "inflow" | "landing" | "views";
export type KpiChannelId = "brandy" | "think" | "marketing" | "ssam";
/** `no`: which of the nine 객체 the number belongs to. */
export const KPI_METRICS: Record<KpiKey, { no: number; label: string }> = {
  reach: { no: 1, label: "구독자 밖 도달" }, ctr: { no: 2, label: "클릭률" }, hook: { no: 3, label: "처음 30초에 남은 비율" }, avg: { no: 4, label: "평균 시청" },
  press: { no: 5, label: "누르는 비율" }, inflow: { no: 6, label: "마이인 유입" }, landing: { no: 6, label: "랜딩페이지 유입" }, views: { no: 1, label: "조회수" },
};
export const KPI_OBJECTS = ["", "주제 기획", "썸네일·제목", "내용 일치", "시퀀스 구성", "영상 내 메시지", "CTA · 링크 3곳", "편성", "링크·측정", "도착 화면"];
export const KPI_CHANNELS: { id: KpiChannelId; name: string; channelId: string }[] = [
  { id: "brandy", name: "브랜디액션", channelId: "UCURAgO0jG3i2QN0iC7Dh8nA" },
  { id: "think", name: "베이직한 생각", channelId: "UCkzJu49ifV3-dlCKXlAAEbg" },
  { id: "marketing", name: "베이직한 마케팅", channelId: "UC6G77jPAAy455286NzinAgQ" },
  { id: "ssam", name: "쌈마이인", channelId: "UCuo5Op1tvik18M7JdRefh6Q" },
];
export const channelName = (id: KpiChannelId) => KPI_CHANNELS.find(channel => channel.id === id)!.name;
/** Typed by hand, one number per channel per week, until the MYIN site can send visits. */
export const isWeekly = (key: KpiKey): key is "inflow" | "landing" => key === "inflow" || key === "landing";
export const SHOW_CHOICES: KpiKey[] = ["ctr", "avg", "reach", "hook", "press"];
export const REP_CHOICES: KpiKey[] = ["inflow", "views", "landing"];

export interface KpiSettings { rep: Record<KpiChannelId, KpiKey>; show: KpiKey[]; count: 5 | 10; band: 3 | 5 | 10; day: "월요일" | "금요일"; owners: Partial<Record<KpiChannelId, string>> }
/** 대표 KPI: 리키 12-21 · 12-23. The rest are the plan's proposals. */
export const DEFAULT_SETTINGS: KpiSettings = { rep: { brandy: "inflow", think: "views", marketing: "landing", ssam: "inflow" }, show: ["ctr", "avg", "reach"], count: 10, band: 5, day: "월요일", owners: {} };

export interface KpiVideo { id: string; title: string; url: string; published: string; reach?: number | null; hook?: number | null; ctr?: number | null; avg?: number | null; views?: number | null }
export interface KpiHand { value: number; by: string; at: string }
export type Verdict = "맞음" | "틀림";
export interface KpiHypothesis {
  id: string; channel: KpiChannelId; metric: KpiKey; change: string; base: number; hope: number; need: number; keep: string;
  /** First day (KST) a video counts for it. */
  from: string; due: string; by: string; byId: string; at: string; more?: boolean;
  verdict?: Verdict; why?: string; values?: { title: string; value: number }[]; judgedBy?: string; judgedAt?: string; taskId?: string;
  /** What 되돌리기 puts back after 더 봄. */
  before?: { need: number; due: string };
}
export interface KpiState { settings: KpiSettings; hypotheses: KpiHypothesis[]; hand: Record<string, KpiHand> }
export const EMPTY_STATE: KpiState = { settings: DEFAULT_SETTINGS, hypotheses: [], hand: {} };
export type KpiVideos = Record<KpiChannelId, KpiVideo[]>;

// ── Dates ──
export const DAYS_PER_VIDEO = 3;
/** Days after publishing until the first 3 days are final. */
export const SETTLED = DAYS_PER_VIDEO + 2;
export const kstToday = (now: number) => new Date(now + 9 * 3_600_000).toISOString().slice(0, 10);
export const mondayOf = (day: string) => addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
export const weekVideos = (videos: KpiVideo[], week: string) => videos.filter(video => video.published >= addDays(week, -11) && video.published <= addDays(week, -5));
export const handKey = (channel: KpiChannelId, metric: KpiKey, week: string) => `${channel}:${metric}:${week}`;
export const md = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;

// ── Numbers ──
export function median(list: number[]) {
  if (!list.length) return null;
  const sorted = [...list].sort((a, b) => a - b), half = sorted.length >> 1;
  return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
}
export function formatKpi(key: KpiKey, value: number) {
  if (key === "avg") { const s = Math.round(value); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; }
  if (key === "ctr" || key === "press") return `${value.toFixed(1)}%`;
  if (key === "reach" || key === "hook") return `${Math.round(value)}%`;
  return `${Math.round(value).toLocaleString("ko-KR")}${key === "views" ? "회" : "명"}`;
}
/** What a person typed, as the number stored; NaN when it is not one. */
export function parseKpi(key: KpiKey, text: string) {
  const typed = text.trim();
  if (key === "avg") { const m = typed.match(/^(\d{1,3}):([0-5]?\d)$/); return m ? Number(m[1]) * 60 + Number(m[2]) : NaN; }
  const m = typed.replace(/,/g, "").match(/^(\d+(?:\.\d+)?)\s*(?:%|명|회)?$/);
  return m ? Number(m[1]) : NaN;
}
const has = (value: number | null | undefined): value is number => typeof value === "number" && Number.isFinite(value);
const valueOf = (video: KpiVideo, key: KpiKey) => key === "press" || isWeekly(key) ? null : video[key];

/**
 * `later`: the OS cannot make this number yet. `now` null: nobody typed it (hand) or no video that week (`empty`).
 * `base` is the median of the videos (weeks) before this one; `n` of `need` says how many there were.
 */
export interface KpiReading { now: number | null; base: number | null; n: number; need: number; unit: "편" | "주"; hand?: KpiHand | true; later?: boolean; empty?: boolean }
export function reading(state: KpiState, videos: KpiVideos, channel: KpiChannelId, key: KpiKey, week: string, settings = state.settings): KpiReading {
  if (key === "press") return { now: null, base: null, n: 0, need: settings.count, unit: "편", later: true };
  if (isWeekly(key)) {
    const past = Array.from({ length: 8 }, (_, i) => state.hand[handKey(channel, key, addDays(week, -7 * (i + 1)))]?.value).filter(has);
    const own = state.hand[handKey(channel, key, week)];
    return { now: own?.value ?? null, base: median(past), n: past.length, need: 8, unit: "주", hand: own ?? true };
  }
  const list = videos[channel] ?? [];
  const own = weekVideos(list, week);
  const past = list.filter(video => video.published < addDays(week, -11)).sort((a, b) => b.published.localeCompare(a.published)).map(video => valueOf(video, key)).filter(has).slice(0, settings.count);
  const now = median(own.map(video => valueOf(video, key)).filter(has));
  return { now, base: median(past), n: past.length, need: settings.count, unit: "편", ...(now === null ? { empty: true } : {}) };
}
export type KpiTone = "up" | "down" | "same" | "warn";
export function status(value: KpiReading, band: number): [KpiTone, string] {
  if (value.later) return ["same", "준비 중"];
  if (value.empty) return ["same", "새 영상 없음"];
  if (value.now === null) return ["warn", "적기"];
  if (value.base === null || value.n < value.need) return ["same", "모으는 중"];
  if (value.base === 0) return value.now > 0 ? ["up", "▲ 위"] : ["same", "– 비슷"];
  const gap = (value.now - value.base) / value.base * 100;
  return Math.abs(gap) <= band + 1e-9 ? ["same", "– 비슷"] : gap > 0 ? ["up", "▲ 위"] : ["down", "▼ 아래"];
}
export const baseText = (value: KpiReading, key: KpiKey) => value.later ? "" : value.base === null ? "기준 없음"
  : value.n < value.need ? `기준 ${value.n}/${value.need}${value.unit}` : `기준 ${formatKpi(key, value.base)}`;
/** A card's rows: the chosen numbers in 객체 order, the 대표 KPI last. */
export const cardRows = (settings: KpiSettings, channel: KpiChannelId): KpiKey[] => [
  ...settings.show.filter(key => key !== settings.rep[channel]).sort((a, b) => KPI_METRICS[a].no - KPI_METRICS[b].no), settings.rep[channel]];
export const countTone = (state: KpiState, videos: KpiVideos, week: string, tone: KpiTone, settings = state.settings) =>
  KPI_CHANNELS.reduce((sum, { id }) => sum + cardRows(settings, id).filter(key => status(reading(state, videos, id, key, week, settings), settings.band)[0] === tone).length, 0);

// ── Hypotheses ──
export const liveOf = (state: KpiState, channel: KpiChannelId) => state.hypotheses.find(item => item.channel === channel && !item.verdict);
/** The first `need` videos (or typed weeks) since it was written, oldest first. A judged one keeps what it was judged on. */
export function valuesOf(state: KpiState, videos: KpiVideos, item: KpiHypothesis): { title: string; value: number }[] {
  if (item.values) return item.values;
  if (isWeekly(item.metric)) {
    const prefix = `${item.channel}:${item.metric}:`;
    // The week shown for Monday M counts the seven days before it, so M itself must be a full week past `from`.
    return Object.entries(state.hand).filter(([key]) => key.startsWith(prefix) && key.slice(prefix.length) >= addDays(item.from, 7)).sort(([a], [b]) => a.localeCompare(b))
      .slice(0, item.need).map(([key, hand]) => ({ title: `${md(key.slice(prefix.length))} 주`, value: hand.value }));
  }
  return (videos[item.channel] ?? []).filter(video => video.published >= item.from && has(valueOf(video, item.metric))).sort((a, b) => a.published.localeCompare(b.published))
    .slice(0, item.need).map(video => ({ title: video.title, value: valueOf(video, item.metric)! }));
}
export type HypothesisStage = "due" | "run" | "done";
/** Due once every video is in, or on its day with at least one. */
export function stageOf(item: KpiHypothesis, count: number, today: string): HypothesisStage {
  return item.verdict ? "done" : count > 0 && (count >= item.need || today >= item.due) ? "due" : "run";
}
export function calculate(item: Pick<KpiHypothesis, "base" | "hope">, values: { value: number }[]): { result: number | null; verdict: Verdict; text: string } {
  const result = median(values.map(item => item.value));
  if (result === null) return { result, verdict: "틀림", text: "아직 숫자가 없음" };
  return result >= item.hope ? { result, verdict: "맞음", text: "기대값을 넘음" }
    : { result, verdict: "틀림", text: result > item.base ? "기준보다 좋아졌지만 기대값에는 못 미침" : "기준선도 못 넘음" };
}
/** 판정일: how long `need` more videos take at the last four weeks' pace, plus the days their numbers settle, on the next 판정 요일. */
export function dueDay(videos: KpiVideo[], metric: KpiKey, need: number, day: KpiSettings["day"], today: string) {
  const perWeek = isWeekly(metric) ? 1 : Math.max(1, videos.filter(video => video.published > addDays(today, -28)).length / 4);
  const ready = addDays(today, Math.ceil(need / perWeek * 7) + (isWeekly(metric) ? 0 : SETTLED));
  const target = day === "금요일" ? 5 : 1;
  return addDays(ready, (target - new Date(`${ready}T00:00:00Z`).getUTCDay() + 7) % 7);
}
/** The baseline a new hypothesis starts from: this week's reading; fewer videos than asked still give a 임시 one. */
export const currentBase = (state: KpiState, videos: KpiVideos, channel: KpiChannelId, metric: KpiKey, today: string) => {
  if (isWeekly(metric)) return reading(state, videos, channel, metric, addDays(mondayOf(today), 7));
  const past = (videos[channel] ?? []).slice().sort((a, b) => b.published.localeCompare(a.published)).map(video => valueOf(video, metric)).filter(has).slice(0, state.settings.count);
  return { now: null, base: median(past), n: past.length, need: state.settings.count, unit: "편" as const };
};

// ── Changes ──
export interface HypothesisInput { channel: KpiChannelId; metric: KpiKey; change: string; hope: number; need: 3 | 5; keep: string }
export type KpiChange =
  | { action: "number"; channel: KpiChannelId; metric: "inflow" | "landing"; week: string; value: number | null }
  | { action: "add"; hypothesis: HypothesisInput }
  | { action: "remove"; id: string }
  | { action: "judge"; id: string; verdict: Verdict | "더 봄"; why: string }
  | { action: "unjudge"; id: string }
  | { action: "settings"; settings: KpiSettings };
export interface KpiActor { id: string; name: string; admin: boolean }
/** 대표 do everything, any time; a channel's owner types its numbers, writes its hypotheses and judges them (대표 2026-12-25). */
export const canKpi = (settings: KpiSettings, who: Pick<KpiActor, "id" | "admin">, what: "number" | "hypothesis" | "judge" | "settings", channel?: KpiChannelId) =>
  who.admin || (what !== "settings" && Boolean(channel && who.id && settings.owners[channel] === who.id));
/** 협업 담당자 (소속 「RS 협업」 · 「외부 협업」) do not see the KPI; every employee does (대표 2026-12-25). */
export const seesKpi = (who: { role?: string; affiliation?: string | null } | null) => who?.role === "admin" || !/협업/.test(who?.affiliation ?? "");

export class KpiError extends Error { readonly status: number; constructor(message: string, status = 400) { super(message); this.status = status; } }
const refuse = (message: string, status?: number): never => { throw new KpiError(message, status); };
const CHANNEL_IDS = KPI_CHANNELS.map(channel => channel.id) as string[];

/** What is wrong with a new hypothesis as typed, by field. */
export function hypothesisProblems(input: { change: string; hope: number }, base: number | null, metric: KpiKey) {
  const problems: { change?: string; hope?: string } = {};
  if (!input.change.trim()) problems.change = "바꿀 것 하나를 적어 주세요";
  if (!Number.isFinite(input.hope)) problems.hope = metric === "avg" ? "분:초로 적어 주세요. 예: 2:40" : "숫자로 적어 주세요";
  else if (base === null) problems.hope = "아직 견줄 기준선이 없어요";
  else if (input.hope <= base) problems.hope = `지금 기준선 ${formatKpi(metric, base)}보다 높게 적어 주세요`;
  return problems;
}
export function cleanSettings(raw: Partial<KpiSettings> | null | undefined): KpiSettings {
  const pick = <T,>(list: readonly T[], value: unknown, fallback: T) => list.includes(value as T) ? value as T : fallback;
  const show = Array.isArray(raw?.show) ? SHOW_CHOICES.filter(key => raw.show!.includes(key)).slice(0, 3) : DEFAULT_SETTINGS.show;
  const owners = Object.fromEntries(CHANNEL_IDS.flatMap(id => { const owner = raw?.owners?.[id as KpiChannelId]; return typeof owner === "string" && /^[\w-]{1,64}$/.test(owner) ? [[id, owner]] : []; }));
  return { rep: Object.fromEntries(CHANNEL_IDS.map(id => [id, pick(REP_CHOICES, raw?.rep?.[id as KpiChannelId], DEFAULT_SETTINGS.rep[id as KpiChannelId])])) as KpiSettings["rep"],
    show, count: pick([5, 10] as const, raw?.count, 10), band: pick([3, 5, 10] as const, raw?.band, 5), day: pick(["월요일", "금요일"] as const, raw?.day, "월요일"), owners };
}

/** The state after one change; throws KpiError with the sentence the person reads. The caller makes (or archives) the 굳힐 일 task. */
export function applyKpiChange(state: KpiState, change: KpiChange, who: KpiActor, videos: KpiVideos, now: { iso: string; today: string; id: string }): KpiState {
  const allowed = (what: Parameters<typeof canKpi>[2], channel?: KpiChannelId) => canKpi(state.settings, who, what, channel) || refuse(what === "judge" ? "판정은 이 채널 담당과 대표님들이 확정해요." : what === "settings" ? "기준은 대표님들이 고쳐요." : "이 채널 담당만 할 수 있어요.", 403);
  const channelOk = (id: unknown) => CHANNEL_IDS.includes(String(id)) || refuse("채널을 골라 주세요.");
  const find = (id: string) => state.hypotheses.find(item => item.id === id) ?? refuse("이미 지워진 가설이에요. 새로고침해 주세요.", 404);
  const put = (next: KpiHypothesis) => ({ ...state, hypotheses: state.hypotheses.map(item => item.id === next.id ? next : item) });
  switch (change.action) {
    case "number": {
      channelOk(change.channel); allowed("number", change.channel);
      if (!isWeekly(change.metric) || !/^\d{4}-\d{2}-\d{2}$/.test(change.week) || mondayOf(change.week) !== change.week || change.week > now.today) refuse("적을 수 있는 주가 아니에요.");
      const key = handKey(change.channel, change.metric, change.week), hand = { ...state.hand };
      if (change.value === null) delete hand[key];
      else {
        if (!Number.isInteger(change.value) || change.value < 0 || change.value > 9_999_999) refuse("숫자로 적어 주세요. 없으면 0을 적어 주세요.");
        hand[key] = { value: change.value, by: who.name, at: now.iso };
      }
      return { ...state, hand };
    }
    case "add": {
      const input = change.hypothesis;
      channelOk(input?.channel); allowed("hypothesis", input.channel);
      if (!(input.metric in KPI_METRICS) || input.metric === "press" || input.metric === "views") refuse("객체를 골라 주세요.");
      if (input.need !== 3 && input.need !== 5) refuse("편수를 골라 주세요.");
      if (liveOf(state, input.channel)) refuse("이 채널은 진행 중인 가설이 있어요. 한 번에 하나만 봐요.", 409);
      const { base } = currentBase(state, videos, input.channel, input.metric, now.today);
      const text = String(input.change ?? "").trim(), keep = String(input.keep ?? "").trim(), problems = hypothesisProblems({ change: text, hope: input.hope }, base, input.metric);
      if (problems.change || problems.hope) refuse(`${problems.change ?? problems.hope}.`);
      if (text.length > 60 || keep.length > 60) refuse("60자 안으로 적어 주세요.");
      return { ...state, hypotheses: [...state.hypotheses, { id: now.id, channel: input.channel, metric: input.metric, change: text, base: base!, hope: input.hope, need: input.need, keep,
        from: now.today, due: dueDay(videos[input.channel] ?? [], input.metric, input.need, state.settings.day, now.today), by: who.name, byId: who.id, at: now.iso }] };
    }
    case "remove": {
      const item = find(change.id);
      allowed("hypothesis", item.channel);
      if (item.verdict || item.before) refuse("판정한 가설은 장부에 남겨요.", 409);
      return { ...state, hypotheses: state.hypotheses.filter(other => other.id !== item.id) };
    }
    case "judge": {
      const item = find(change.id);
      allowed("judge", item.channel);
      if (item.verdict) refuse("이미 판정한 가설이에요. 새로고침해 주세요.", 409);
      const values = valuesOf(state, videos, item), why = String(change.why ?? "").trim();
      if (stageOf(item, values.length, now.today) !== "due") refuse("아직 판정할 숫자가 모이지 않았어요.", 409);
      if (why.length > 80) refuse("까닭은 80자 안으로 적어 주세요.");
      if (change.verdict === "더 봄") {
        if (item.more) refuse("더 보기는 한 번만 할 수 있어요.", 409);
        const need = item.need + 2;
        return put({ ...item, more: true, need, due: dueDay(videos[item.channel] ?? [], item.metric, 2, state.settings.day, now.today), before: { need: item.need, due: item.due } });
      }
      if (change.verdict !== "맞음" && change.verdict !== "틀림") refuse("판정을 골라 주세요.");
      return put({ ...item, verdict: change.verdict as Verdict, why, values, judgedBy: who.name, judgedAt: now.iso, ...(change.verdict === "맞음" ? { taskId: now.id } : {}) });
    }
    case "unjudge": {
      const item = find(change.id);
      allowed("judge", item.channel);
      if (item.verdict) {
        if (liveOf(state, item.channel)) refuse("이 채널에 새 가설이 진행 중이라 되돌릴 수 없어요.", 409);
        return put({ ...item, verdict: undefined, why: undefined, values: undefined, judgedBy: undefined, judgedAt: undefined, taskId: undefined });
      }
      if (!item.before) return refuse("되돌릴 판정이 없어요.", 409);
      return put({ ...item, ...item.before, before: undefined, more: undefined });
    }
    case "settings": {
      allowed("settings");
      const settings = cleanSettings(change.settings);
      if (!settings.show.length) refuse("함께 볼 숫자를 하나 이상 골라 주세요.");
      return { ...state, settings };
    }
    default: return refuse("할 수 없는 일이에요.");
  }
}

// ── What the store sends ──
export interface KpiBoard { state: KpiState; videos: KpiVideos; through: string | null; members: { id: string; name: string }[]; me: { id: string; admin: boolean } }
export interface MetricDayRow { day: string; video: string | null; channel: string | null; title: string | null; source_url: string | null; published: string | null; views: number | string | null; minutes: number | string | null; impressions: number | string | null; ctr: number | string | null }
export type VideoExtra = Record<string, { reach: number | null; hook: number | null }>;
/** One line per 롱폼 whose first 3 days are final. `publishedDay` is the Pacific day, like the rows'. */
export function videosFromDays(rows: MetricDayRow[], extra: VideoExtra, today: string, publishedDay: (iso: string) => string): KpiVideos {
  const out: KpiVideos = { brandy: [], think: [], marketing: [], ssam: [] };
  const byVideo = new Map<string, MetricDayRow[]>();
  for (const row of rows) if (row.video && row.published) byVideo.set(row.video, [...(byVideo.get(row.video) ?? []), row]);
  for (const [id, days] of byVideo) {
    const first = days[0], published = publishedDay(first.published!), channel = KPI_CHANNELS.find(item => item.channelId === first.channel);
    if (!channel || addDays(published, SETTLED) > today) continue;
    const span = days.filter(row => row.day >= published && row.day < addDays(published, DAYS_PER_VIDEO));
    const sum = (pick: (row: MetricDayRow) => number) => span.reduce((total, row) => total + pick(row), 0);
    const views = sum(row => Number(row.views ?? 0)), shown = sum(row => row.ctr === null ? 0 : Number(row.impressions ?? 0));
    out[channel.id].push({ id, title: first.title ?? "제목 없음", url: first.source_url ?? `https://www.youtube.com/watch?v=${id}`, published,
      views: span.length ? views : null, avg: views ? sum(row => Number(row.minutes ?? 0)) * 60 / views : null,
      ctr: shown ? sum(row => row.ctr === null ? 0 : Number(row.ctr) * Number(row.impressions ?? 0)) / shown : null, reach: extra[id]?.reach ?? null, hook: extra[id]?.hook ?? null });
  }
  for (const list of Object.values(out)) list.sort((a, b) => b.published.localeCompare(a.published));
  return out;
}

/** 다음 회의 준비 · 홈: what the weekly meeting has to settle, from the board alone. */
export function kpiAgenda(board: Pick<KpiBoard, "state" | "videos">, today: string) {
  const { state, videos } = board, week = mondayOf(today);
  const due = state.hypotheses.filter(item => stageOf(item, valuesOf(state, videos, item).length, today) === "due");
  const missing = KPI_CHANNELS.flatMap(({ id }) => cardRows(state.settings, id).filter(key => isWeekly(key) && reading(state, videos, id, key, week).now === null).map(key => ({ channel: id, key })));
  return { week, due, missing, idle: KPI_CHANNELS.filter(({ id }) => !liveOf(state, id)).map(({ id }) => id), running: state.hypotheses.filter(item => !item.verdict).length - due.length,
    down: countTone(state, videos, week, "down"), kept: state.hypotheses.filter(item => item.verdict === "맞음" && kstToday(Date.parse(item.judgedAt!)) >= addDays(week, -7)) };
}
