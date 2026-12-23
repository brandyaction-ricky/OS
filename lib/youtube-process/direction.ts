// 영상 방향 (요청 2026-12-22): who it is for (정밀 타겟) · what it does for them (해 주는 일) · what they leave with (약속). Decided on 주제, shown
// wherever titles and thumbnails are written, and each of them is judged against it. A judgement never blocks saving or a 컨펌.
import { editableFields } from "./confirm.ts";
import type { YpProject, YpTopic } from "./project";
import { scriptKey, type YpPlan } from "./stages.ts";

/** 해 주는 일: one of these, or the person's own words (직접 쓰기). */
export const GIVES = [
  { name: "개념 이해", line: "무엇인지 알게 해 줘요" },
  { name: "방법 · 순서", line: "어떻게 하는지 차례로 알려 줘요" },
  { name: "비교 · 선택", line: "무엇을 고를지 정하게 해 줘요" },
  { name: "생각 바꾸기", line: "보는 눈을 바꿔 줘요" },
  { name: "소식 해설", line: "새 소식이 무슨 뜻인지 풀어 줘요" },
] as const;
export const GIVES_MAX = 40;
export const PROMISE_MAX = 2000;
export const FIT_WHY_MAX = 200;
export interface YpDirection { gives?: string; promise?: string }
type Topic = Pick<YpTopic, "type" | "target" | "direction">;
export const hasDirection = (topic: Pick<YpTopic, "type">) => topic.type === "live" || topic.type === "anim";

/** 약속 has one place: the 주제. A 기획안 written before that keeps showing its own until somebody changes it. */
export const promiseOf = (topic: Topic, opening: string) => topic.direction?.promise?.trim() || opening;
export const withPromise = <P extends Pick<YpPlan, "opening">>(plan: P, topic: Topic): P => {
  const opening = hasDirection(topic) ? promiseOf(topic, plan.opening) : plan.opening;
  return opening === plan.opening ? plan : { ...plan, opening };
};
/** A patch laid over what is there; a blank takes the part away. */
export function nextDirection(prev: YpDirection | undefined, patch: YpDirection): YpDirection | undefined {
  const gives = (patch.gives ?? prev?.gives ?? "").trim(), promise = (patch.promise ?? prev?.promise ?? "").trim();
  return gives || promise ? { ...(gives ? { gives } : {}), ...(promise ? { promise } : {}) } : undefined;
}
/** What may change now: both until the 기획안 is confirmed; afterwards only a 해 주는 일 nobody has chosen yet. */
export function directionOpen(project: Pick<YpProject, "yp">): (keyof YpDirection)[] {
  const { topic, stage } = project.yp;
  if ((stage === "topic" || stage === "draft") && editableFields(project, stage) === "all") return ["gives", "promise"];
  return hasDirection(topic) && !topic.direction?.gives ? ["gives"] : [];
}

const flat = (text: string | undefined) => (text ?? "").replace(/\s+/g, " ").trim();
/** Which direction a judgement was made under; "" while there is none. `opening` = the 기획안's 약속, for the ones written before. */
export function directionKey(topic: Topic, opening: string) {
  const gives = flat(topic.direction?.gives), promise = flat(promiseOf(topic, opening));
  return hasDirection(topic) && (gives || promise) ? scriptKey(JSON.stringify([flat(topic.target), gives, promise])) : "";
}

/** dir = directionKey when the words were written or judged; on · why = 방향 맞음(true) · 벗어남 and its reason, for exactly `text`; ai = still the AI's. */
export interface YpFit { dir: string; text?: string; on?: boolean; why?: string; ai?: true }
/** null: nothing to judge. again: written under another direction. open: not judged yet. */
export function fitState(text: string | undefined, fit: YpFit | undefined, key: string): "again" | "open" | "on" | "off" | null {
  if (!key || !flat(text)) return null;
  if (fit?.dir !== key) return "again";
  return fit.on === undefined || flat(fit.text) !== flat(text) ? "open" : fit.on ? "on" : "off";
}
type Row = { id: string; text?: string; copy?: string; fit?: YpFit };
const wordsOf = (row: Row) => row.text ?? row.copy ?? "";
/** New or changed words are written under the direction of now; untouched ones keep the one they were written under (→ 다시 확인). */
export function stampFits<T extends Row>(prev: Row[], next: T[], key: string): T[] {
  return !key ? next : next.map(row => {
    const words = flat(wordsOf(row));
    return !words || row.fit?.dir === key || prev.some(old => old.id === row.id && flat(wordsOf(old)) === words) ? row : { ...row, fit: { dir: key } };
  });
}
/** The AI's judgement goes only where no person's own still stands. */
export const fitOpen = (row: Row, key: string) => { const state = fitState(wordsOf(row), row.fit, key); return Boolean(state) && !((state === "on" || state === "off") && !row.fit!.ai); };

/** Same 해 주는 일 as ours first, the order otherwise kept. */
export const sameFirst = <T extends { gives?: string }>(rows: T[], gives: string | undefined): T[] =>
  gives ? [...rows.filter(row => row.gives === gives), ...rows.filter(row => row.gives !== gives)] : rows;
/** The direction as an AI's card says it, or null. */
export const directionForAi = (topic: Topic, opening: string) => directionKey(topic, opening)
  ? { 누가: topic.target, "해 주는 일": topic.direction?.gives ?? "(아직 안 정함)", 약속: promiseOf(topic, opening) || "(아직 안 적음)" } : null;
/** The rule every AI that writes or judges titles and thumbnails reads beside it. */
export const DIRECTION_RULE = "「벗어남」 = 해 주는 일이나 약속과 다른 것을 기대하게 만드는 문구. 예) 개념을 이해시키는 영상인데 「딱 3가지만 하세요」처럼 할 일을 약속하면 벗어남입니다. 표현이 세거나 짧은 것만으로는 벗어남이 아닙니다.";
