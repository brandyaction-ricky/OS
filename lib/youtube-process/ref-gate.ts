import type { PackagingRef } from "./discover";

// 패키징_절차 「참고 영상 관문과 대안 단계 (2026-12-16)」. The numbers live here once; the card and the screens read them from here.
export const REF_GATE = { times: 3, minViews: 50_000, need: 5, searches: 10, shortSeconds: 180 } as const;
export type RefStage = 1 | 2 | 3 | 4;
export const REF_STAGE_NAME: Record<RefStage, string> = { 1: "같은 고민", 2: "넓힌 고민", 3: "같은 시청자, 다른 주제", 4: "우리 채널" };
/** A reference that passed 관문 1, with the stage whose search found it and — once judged — the 관문 2 verdict. */
export type GateRef = PackagingRef & { stage: RefStage; query?: string; same?: boolean; reason?: string; pull?: "image" | "copy"; ctr?: number; retention?: number };
export type RefVerdict = { n: number; same: boolean; reason: string; pull?: "image" | "copy" };

/** 관문 1 (never relaxed): 조회수 ÷ 구독자 3배 이상 and 5만 회 이상; a hidden subscriber count has no ratio and does not count. */
export const isOutlier = (ref: Pick<PackagingRef, "ratio" | "views">) => ref.ratio !== null && ref.ratio >= REF_GATE.times && ref.views >= REF_GATE.minViews;
/** 롱폼과 쇼츠는 따로 센다: Shorts run up to three minutes, so the second count decides when the search kept it. */
const sameFormat = (ref: PackagingRef, short: boolean) => (ref.seconds === undefined ? ref.short : ref.seconds <= REF_GATE.shortSeconds) === short;
/** 같은 언어 (대표 2026-12-17): a Korean query keeps titles with Hangul; any other query keeps titles written only in Latin letters. */
const HANGUL = /\p{Script=Hangul}/u, NOT_LATIN = /[^\p{Script=Latin}\P{L}]/u;
export const sameLanguage = (title: string, query: string) => HANGUL.test(query) ? HANGUL.test(title) : !NOT_LATIN.test(title);
// ponytail: YouTube's 음악 · 스포츠 · 게임 categories, drama · anime · 무협 words in the title, drama · 극장 · anime channels; widen the lists when another kind keeps slipping through.
// Story dramas and anime recaps file under 인물·블로그 (22) like real references, so only words tell them apart. 애니어그램 stays.
const OFF_CATEGORIES = new Set(["10", "17", "20"]);
const FAR_TITLE = /웹\s?드라마|숏\s?드라마|단편\s?드라마|short\s?drama|mini\s?drama|短剧|短劇|漫剧|#cdrama|#kdrama|애니(?!어그램)|anime|무협/i;
const FAR_CHANNEL = /드라마|drama|극장|애니(?!어그램)|anime/i;
export const offTopic = (ref: Pick<PackagingRef, "title" | "category"> & { channel?: string }) => OFF_CATEGORIES.has(ref.category ?? "") || FAR_TITLE.test(ref.title) || FAR_CHANNEL.test(ref.channel ?? "");
/** 관문 앞 거르기 (대표 2026-12-17): other-language titles and far-off kinds go before 관문 1, counted apart from it. */
export const fitRefs = (refs: PackagingRef[], query: string) => { const kept = refs.filter(ref => sameLanguage(ref.title, query) && !offTopic(ref)); return { kept, dropped: refs.length - kept.length }; };
export const gateRefs = (refs: PackagingRef[], short: boolean, stage: RefStage, query?: string): GateRef[] =>
  refs.filter(ref => isOutlier(ref) && sameFormat(ref, short)).map(ref => ({ ...ref, stage, ...(query ? { query } : {}) }));

/** Refs with the AI's verdicts laid on (row n = position + 1); a row judged before keeps its verdict. */
export const judged = (refs: GateRef[], verdicts: RefVerdict[]): GateRef[] => {
  const byN = new Map(verdicts.map(verdict => [verdict.n, verdict]));
  return refs.map((ref, index) => { const v = byN.get(index + 1); return v ? { ...ref, same: v.same, reason: v.reason, ...(v.pull ? { pull: v.pull } : {}) } : ref; });
};
/** The videos a stage's formula may stand on: 1~3 widen the topic step by step, 4 is our own channel only. */
export const basisOf = (refs: GateRef[], stage: RefStage) => refs.filter(ref => ref.same && (stage === 4 ? ref.stage === 4 : ref.stage <= stage));
export const stageNeed = (stage: RefStage) => stage === 4 ? 1 : REF_GATE.need;

/** Why a result's 단계 does not hold: a stage skipped, a verdict for a row that is not there, or too few videos behind it. */
export function gateProblems(refs: GateRef[], verdicts: RefVerdict[], stage: RefStage, tried: RefStage[]) {
  const problems: string[] = [];
  for (const verdict of verdicts) if (verdict.n > refs.length) problems.push(`verdicts의 ${verdict.n}번 영상은 없어요 — 1~${refs.length}번 중에서 적어요`);
  for (let before = 2 as RefStage; before <= stage; before = (before + 1) as RefStage)
    if (!tried.includes(before)) problems.push(`${before}단계(${REF_STAGE_NAME[before]})를 action=search로 찾지 않았어요 — 단계는 차례로 내려가요`);
  const count = basisOf(judged(refs, verdicts), stage).length;
  if (count < stageNeed(stage)) problems.push(stage === 4 ? "4단계 근거로 쓴 우리 채널 영상이 없어요(verdicts에 same=true로 적어요). 없으면 lack으로 끝내요"
    : `${stage}단계 근거가 ${count}편이에요(같은 고민으로 판정한 아웃라이어 ${REF_GATE.need}편 필요) — ${stage + 1}단계로 넓혀 action=search로 다시 찾아요`);
  return problems;
}
/** 「참고 영상 부족」 is only said after every stage was searched. */
export const lackProblems = (tried: RefStage[]) => ([2, 3, 4] as RefStage[]).filter(stage => !tried.includes(stage))
  .map(stage => `${stage}단계(${REF_STAGE_NAME[stage]})를 아직 찾지 않았어요 — action=search로 찾은 뒤에 lack을 내요`);

/** One line for the screens: which stage the formula came from and how many videos back it. */
export const basisLine = (stage: RefStage, count: number) =>
  `${stage}단계 ${REF_STAGE_NAME[stage]} · 근거 ${count}편${stage === 4 ? " (우리 채널에서 클릭률 · 시청 유지가 좋았던 영상)" : ` (조회수 ÷ 구독자 ${REF_GATE.times}배 이상 · ${REF_GATE.minViews / 10_000}만 회 이상)`}`;
