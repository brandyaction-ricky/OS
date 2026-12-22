// 구조를 가져온 영상 (요청 2026-12-22): 주제 참고 영상 says people care about this worry; a structure source says which video a title's or
// a thumbnail's wording came from. It lives inside its candidate, so it moves with it and goes with it.
import { sameRef, type YpRef } from "./project.ts";
import type { YpPlan } from "./stages";

/** views · subscribers as read when it was linked (at). structure = 가져온 구조 한 줄, copy = 원본 썸네일의 글자 (썸네일 후보만). */
export interface YpSource { url: string; videoId: string; title?: string; channel?: string; views?: number; subscribers?: number | null; at?: string; structure?: string; copy?: string }
/** What YouTube says about a reference now; median = that channel's normal views (null when unknown, or for a Short). */
export interface YpRefFacts { videoId: string; title: string; channel: string; views: number; subscribers: number | null; median: number | null }

type Rows = Pick<YpPlan, "titles" | "thumbs">;
/** 몇 배, one decimal; null when there is nothing to divide by. */
export const times = (views: number | undefined, base: number | null | undefined) => views !== undefined && base ? Math.round(views / base * 10) / 10 : null;
export const sourceFrom = (ref: YpRef, facts: YpRefFacts | undefined, at: string): YpSource => ({ url: ref.url, videoId: ref.videoId ?? "",
  ...(facts ? { title: facts.title.slice(0, 200), channel: facts.channel.slice(0, 120), views: facts.views, subscribers: facts.subscribers, at } : ref.title ? { title: ref.title } : {}) });
export const planSources = (plan: Rows): YpSource[] => [...plan.titles, ...plan.thumbs].flatMap(row => row.source ? [row.source] : []);
/** The sources with the candidate they belong to, for the staff AI's card. */
export const structureSources = (plan: Rows) => ([["제목", plan.titles], ["썸네일", plan.thumbs]] as const).flatMap(([name, rows]) => (rows as Rows["titles"]).flatMap((row, index) => row.source
  ? [{ slot: `${name} ${"ABC"[index] ?? "예비"}`, title: row.source.title ?? "", url: row.source.url, thumbnail: `https://i.ytimg.com/vi/${row.source.videoId}/hqdefault.jpg`, structure: row.source.structure ?? "", ...(row.source.copy ? { copy: row.source.copy } : {}) }] : []));
/** An AI draft replaces every candidate: the videos linked to the old ones stay in the 기획안's own list instead of vanishing. */
export const refsKept = (plan: Rows & Pick<YpPlan, "extraRefs">): YpRef[] => planSources(plan).reduce<YpRef[]>((list, source) => list.length >= 50 || list.some(ref => sameRef(ref, source)) ? list
  : [...list, { url: source.url, videoId: source.videoId, ...(source.title ? { title: [source.title, source.channel].filter(Boolean).join(" · ").slice(0, 200) } : {}) }], plan.extraRefs);

export type Part = { text: string; on: boolean };
const LETTER = "[\\p{L}\\p{N}]";
/** 「딱 N분 만에 [결과]」 → its fixed words as patterns: N and digits match any number, spaces inside a word do not matter, [자리] is left out. */
function wordPatterns(structure: string) {
  const words = structure.normalize("NFC").replace(/\[[^\]]*\]/g, " ").split(/[^\p{L}\p{N}]+/u).filter(word => word && !/^[A-MO-Z]$/.test(word));
  return [...new Set(words)].map(word => {
    const units = word.replace(/(?<![A-Za-z])N(?![A-Za-z])/g, "0").match(/\d+|./gu)!;
    const body = units.map(unit => /^\d/.test(unit) ? "\\d+" : unit).join("\\s*");
    return units.length === 1 ? `(?<!${LETTER})${body}(?!${LETTER})` : body;
  });
}
const mark = (text: string, patterns: string[]): Part[] => {
  if (!patterns.length || !text) return text ? [{ text, on: false }] : [];
  // Longer words first, so 「정리해드립니다」 is not cut by 「정리」.
  return text.split(new RegExp(`(${[...patterns].sort((a, b) => b.length - a.length).join("|")})`, "u")).flatMap((part, index) => part ? [{ text: part, on: index % 2 === 1 }] : []);
};
/** 가져온 부분을 같은 색으로: the words of 가져온 구조 (or, before it is written, our own words) that both the original and ours have. */
export function sharedMarks(structure: string, original: string, ours: string) {
  const [a, b] = [original.normalize("NFC"), ours.normalize("NFC")];
  const shared = wordPatterns(structure.trim() || b).filter(pattern => { const re = new RegExp(pattern, "u"); return re.test(a) && re.test(b); });
  return { original: mark(a, shared), ours: mark(b, shared) };
}
