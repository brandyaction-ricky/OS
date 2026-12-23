// 구조를 가져온 영상 (요청 2026-12-22): 주제 참고 영상 says people care about this worry; a structure source says which video a title's or
// a thumbnail's wording came from. It lives inside its candidate, so it moves with it and goes with it.
import { sameRef, type YpRef } from "./project.ts";
import { isOutlier, REF_GATE } from "./ref-gate.ts";
import type { YpFit } from "./direction";
import type { YpPlan, YpPlanRef } from "./stages";

/** 왜 눌렸나 (요청 2026-12-22): one biggest reason and the ones that helped. */
export const LEADS = ["문구", "이미지", "권위", "주제"] as const;
export type YpLead = (typeof LEADS)[number];
export const LEAD_NAME: Record<YpLead, string> = { 문구: "문구", 이미지: "이미지", 권위: "권위(출연자)", 주제: "주제" };
/** The lines a person or the PD's own AI fills in; ai = the ones still exactly as the AI wrote them. */
export const WHY_FIELDS = ["lead", "helped", "basis", "structure", "cannot", "gives"] as const;
export type YpWhyField = (typeof WHY_FIELDS)[number];
/** gives = what that video does for its viewers (해 주는 일, 영상 방향 2026-12-22): the ones that do the same as ours come first. */
export interface YpWhy { lead?: YpLead; helped?: YpLead[]; basis?: string; structure?: string; cannot?: string; gives?: string }
interface YpSourceVideo { url: string; videoId: string; title?: string; channel?: string; views?: number; subscribers?: number | null; median?: number | null }
/**
 * views · subscribers · median (그 채널의 평소 조회수) as read when it was linked (at). structure = 우리가 가져올 것 한 줄, cannot = 가져올 수 없는 것,
 * copy = 원본 썸네일의 글자 (썸네일 후보만), same = 같은 구조인 다른 영상.
 */
export interface YpSource extends YpSourceVideo, YpWhy { at?: string; copy?: string; ai?: YpWhyField[]; same?: YpSourceVideo[] }
export const SAME_MAX = 12;
/** What YouTube says about a reference now; median = that channel's normal views (null when unknown, or for a Short); blocked = it plays on YouTube only. */
export interface YpRefFacts { videoId: string; title: string; channel: string; views: number; subscribers: number | null; median: number | null; blocked?: true }

type Rows = Pick<YpPlan, "titles" | "thumbs">;
/** 몇 배, one decimal; null when there is nothing to divide by. */
export const times = (views: number | undefined, base: number | null | undefined) => views !== undefined && base ? Math.round(views / base * 10) / 10 : null;
export const sourceFrom = (ref: YpRef, facts: YpRefFacts | undefined, at: string): YpSource => ({ url: ref.url, videoId: ref.videoId ?? "",
  ...(facts ? { title: facts.title.slice(0, 200), channel: facts.channel.slice(0, 120), views: facts.views, subscribers: facts.subscribers, median: facts.median, at } : ref.title ? { title: ref.title } : {}) });
export const sourceVideos = (source: YpSource): YpSourceVideo[] => [source, ...(source.same ?? [])];
/** Every video a candidate stands on, the ones with the same structure included. */
export const planSources = (plan: Rows): (YpSourceVideo & { gives?: string })[] => [...plan.titles, ...plan.thumbs].flatMap(row => row.source ? sourceVideos(row.source) : []);

/** 근거 = the videos with this structure that pass 관문 1 (구독자 3배 · 5만 회); under five it is a 시험 후보. It never blocks. */
export function evidence(source: YpSource) {
  const all = sourceVideos(source), count = all.filter(row => row.views !== undefined && isOutlier({ ratio: times(row.views, row.subscribers), views: row.views })).length;
  return { count, left: all.length - count, thin: count < REF_GATE.need };
}
/** 「구독자 대비 6.8배 · 채널 평소 대비 확인 불가」: both, because a big channel's ordinary video can be many times its subscribers. */
export const ratiosText = (row: YpSourceVideo) => ([["구독자", row.subscribers], ["채널 평소", row.median]] as const).map(([name, base]) => { const ratio = times(row.views, base); return `${name} 대비 ${ratio === null ? "확인 불가" : `${ratio}배`}`; }).join(" · ");
const filled = (value: unknown) => Array.isArray(value) ? value.length > 0 : Boolean(value);
export const whyFilled = (source: YpSource) => WHY_FIELDS.some(field => field !== "gives" && filled(source[field]));
/** A person's edit: the fields they touched are theirs from now on. */
export function editWhy(source: YpSource, patch: YpWhy): YpSource {
  const { ai, ...rest } = source, left = (ai ?? []).filter(field => !(field in patch));
  return { ...rest, ...patch, ...(left.length ? { ai: left } : {}) };
}
/** The AI's answer goes only where nobody wrote: an empty field, or one that is still the AI's own. */
export const whyOpen = (source: YpSource) => WHY_FIELDS.filter(field => !filled(source[field]) || source.ai?.includes(field));
export function fillWhy(source: YpSource, value: YpWhy): YpSource {
  const open = whyOpen(source).filter(field => filled(value[field]));
  const next = { ...source, ...Object.fromEntries(open.map(field => [field, value[field]])) };
  if (next.lead && next.helped) next.helped = next.helped.filter(item => item !== next.lead);
  return { ...next, ai: WHY_FIELDS.filter(field => open.includes(field) || source.ai?.includes(field)) };
}

/**
 * The AI filled in 「왜 눌렸나」 or 「방향 맞음 · 벗어남」 while the PD was typing elsewhere: theirs = the saved plan now, base = the one the screen started from.
 * When nothing but those lines moved, mine with them laid in; null when somebody changed something else (then the screen asks to reload).
 */
export function withTheirWhy<P extends Rows>(mine: P, theirs: P, base: P): P | null {
  const rows = [...theirs.titles, ...theirs.thumbs], before = [...base.titles, ...base.thumbs];
  // Only the lines the AI wrote are left out of the comparison: another person's words count as a change.
  const bareRow = <T extends { id: string; source?: YpSource; fit?: YpFit }>(row: T) => {
    const their = rows.find(item => item.id === row.id), written: readonly string[] = ["ai", ...(their?.source?.ai ?? [])];
    return { ...row, ...(their?.fit?.ai ? { fit: undefined } : {}), ...(row.source ? { source: Object.fromEntries(Object.entries(row.source).filter(([key]) => !written.includes(key))) } : {}) };
  };
  const bare = (plan: Rows) => plain({ ...plan, titles: plan.titles.map(bareRow), thumbs: plan.thumbs.map(bareRow) });
  if (bare(theirs) !== bare(base)) return null;
  const lay = <T extends { id: string; source?: YpSource; fit?: YpFit }>(list: T[]) => list.map(row => {
    const found = rows.find(item => item.id === row.id), their = found?.source;
    // A judgement I touched on this screen stays mine.
    const judged = found?.fit?.ai && plain(row.fit) === plain(before.find(item => item.id === row.id)?.fit) ? { ...row, fit: found.fit } : row;
    return judged.source && their?.ai?.length && their.videoId === judged.source.videoId ? { ...judged, source: fillWhy(judged.source, Object.fromEntries(their.ai.map(field => [field, their[field]]))) } : judged;
  });
  return { ...mine, titles: lay(mine.titles), thumbs: lay(mine.thumbs) };
}
/** Key order does not matter: a row read back from the database has its keys in another order. */
export const plain = (value: unknown) => JSON.stringify(value, (_, item) => item && typeof item === "object" && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a < b ? -1 : 1)) : item);
/** The sources with the candidate they belong to, for the staff AI's card. */
export const structureSources = (plan: Rows) => ([["제목", plan.titles], ["썸네일", plan.thumbs]] as const).flatMap(([name, rows]) => (rows as Rows["titles"]).flatMap((row, index) => row.source
  ? [{ slot: `${name} ${"ABC"[index] ?? "예비"}`, title: row.source.title ?? "", url: row.source.url, thumbnail: `https://i.ytimg.com/vi/${row.source.videoId}/hqdefault.jpg`, structure: row.source.structure ?? "",
    ...(row.source.lead ? { why: [row.source.lead, ...(row.source.helped ?? [])] } : {}), ...(row.source.basis ? { basis: row.source.basis } : {}), ...(row.source.cannot ? { cannot: row.source.cannot } : {}),
    ...(row.source.gives ? { gives: row.source.gives } : {}), ...(row.source.copy ? { copy: row.source.copy } : {}), ...(row.source.same?.length ? { sameStructure: row.source.same.map(item => item.title ?? item.url) } : {}) }] : []));
/** An AI draft replaces every candidate: the videos linked to the old ones stay in the 기획안's own list instead of vanishing. */
export const refsKept = (plan: Rows & Pick<YpPlan, "extraRefs">): YpPlanRef[] => planSources(plan).reduce<YpPlanRef[]>((list, source) => list.length >= 50 || list.some(ref => sameRef(ref, source)) ? list
  : [...list, { url: source.url, videoId: source.videoId, ...(source.title ? { title: [source.title, source.channel].filter(Boolean).join(" · ").slice(0, 200) } : {}), ...(source.gives ? { gives: source.gives } : {}) }], plan.extraRefs);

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
  const both = (words: string) => wordPatterns(words).filter(pattern => { const re = new RegExp(pattern, "u"); return re.test(a) && re.test(b); });
  // 가져올 것 may be a sentence about the structure rather than its words: then our own words tell what both have.
  const named = both(structure), shared = named.length ? named : both(b);
  return { original: mark(a, shared), ours: mark(b, shared) };
}
