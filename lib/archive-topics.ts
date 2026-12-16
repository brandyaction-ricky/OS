// 아카이브에서 뽑은 주제 후보 (개발 요청 2026-12-15): the reference cards the daily runs and the saved posts bring in, grouped by AI into
// topics for one channel, before anyone picks 롱폼 · 숏폼 · 카드뉴스. Pure rules here; the reading, AI and saving are in lib/server/archive-topics.ts.
import { cardGrade, gradePasses, type CardGrade, type GradeBounds, type GradeFilter } from "./archive-grade.ts";

export const TOPIC_ROOMS = ["매일 리서치", "인스타 저장함", "인스타 아카이빙"] as const;
/** 인스타 저장함 is what 대표 saved by hand: it counts without numbers. */
export const SAVED_ROOM = "인스타 저장함";
export const TOPIC_DAYS = [7, 30] as const;
export type TopicDays = (typeof TOPIC_DAYS)[number];
/** 기여도 기준: 「Good 이상」 = 계정 평균의 1.5배 이상 (the archive's own Good bound). */
export const TOPIC_BARS = ["Good 이상", "Great만", "Normal 이상"] as const satisfies readonly GradeFilter[];
export type TopicBar = (typeof TOPIC_BARS)[number];
export const DEFAULT_TOPIC_BAR: TopicBar = "Good 이상";
export const TOPIC_FORMATS = { longform: "롱폼", short: "숏폼", card: "카드뉴스" } as const;
export type TopicFormat = keyof typeof TOPIC_FORMATS;
export const TOPIC_VERDICTS = ["추천", "보완", "보류"] as const;
/** ponytail: the most cards one AI call reads (≈80 × 0.5 KB); the best by 기여도 first, saved posts before cards with no numbers. */
export const TOPIC_CARD_LIMIT = 80;
export const TOPIC_MAX = 5;

export interface TopicCardInput { id: string; room: string; at: string; createdAt?: string; state: string; platform: string; format: string;
  views?: unknown; likes?: unknown; followers?: unknown; avgViews?: unknown; avgLikes?: unknown }

/** The cards a run reads: from the three rooms, inside the period, not used or put away, and past the 기여도 bar (saved posts always). */
export function topicCards<T extends TopicCardInput>(cards: T[], { days, bar, now, bounds }: { days: number; bar: TopicBar; now: number; bounds?: GradeBounds }) {
  const since = now - days * 86_400_000;
  const graded = cards.flatMap((card) => {
    if (!(TOPIC_ROOMS as readonly string[]).includes(card.room) || card.state === "사용함" || card.state === "보관") return [];
    if (!(Date.parse(card.at || card.createdAt || "") >= since)) return [];
    const grade = cardGrade(card, bounds);
    return card.room === SAVED_ROOM || gradePasses(grade.contrib, bar) ? [{ card, grade }] : [];
  });
  return graded.sort((a, b) => (b.grade.contribRatio ?? -1) - (a.grade.contribRatio ?? -1)).slice(0, TOPIC_CARD_LIMIT) as { card: T; grade: CardGrade }[];
}

export interface TopicEvidence { id: string; title: string; link: string; room: string; perf: string; contrib: string }
export interface TopicCandidate {
  id: string; title: string; reader: string; why: string; angle: string; evidence: TopicEvidence[]; format: TopicFormat;
  verdict: (typeof TOPIC_VERDICTS)[number]; reason: string; checked: string; unchecked: string; usedAt?: string; usedAs?: TopicFormat;
}

const text = (value: unknown, max: number) => typeof value === "string" ? value.trim().slice(0, max) : "";
/** The AI's answer read safely: evidence only from the cards it was given, every candidate with at least one, at most five. */
export function readCandidates(raw: unknown, given: Map<string, TopicEvidence>, makeId: () => string): TopicCandidate[] {
  const list = raw && typeof raw === "object" && Array.isArray((raw as { candidates?: unknown }).candidates) ? (raw as { candidates: unknown[] }).candidates : [];
  return list.flatMap((item) => {
    const row = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    const ids = Array.isArray(row.evidence) ? [...new Set(row.evidence.map(String))] : [];
    const evidence = ids.flatMap((id) => given.get(id) ?? []);
    const title = text(row.title, 120);
    if (!title || !evidence.length) return [];
    const format = (Object.keys(TOPIC_FORMATS) as TopicFormat[]).includes(row.format as TopicFormat) ? row.format as TopicFormat : "short";
    const verdict = (TOPIC_VERDICTS as readonly string[]).includes(String(row.verdict)) ? row.verdict as TopicCandidate["verdict"] : "보완";
    return [{ id: makeId(), title, reader: text(row.reader, 300), why: text(row.why, 500), angle: text(row.angle, 400), evidence, format, verdict,
      reason: text(row.reason, 400), checked: text(row.checked, 300), unchecked: text(row.unchecked, 300) }];
  }).slice(0, TOPIC_MAX);
}

/** The 재료 표 line a 롱폼 · 숏폼 · 카드뉴스 carries in its 전달 사항, so the script's 출처 doc_id goes back to the cards. */
export const evidenceNote = (candidate: Pick<TopicCandidate, "title" | "why" | "evidence"> & { angle?: string }) => [`아카이브 주제 후보: ${candidate.title}`,
  candidate.why ? `왜 반응했나: ${candidate.why}` : "", candidate.angle ? `우리 각도: ${candidate.angle}` : "", "근거 카드 (재료 표 출처 doc_id):",
  ...candidate.evidence.map((card) => `- ${card.title} · ${card.link || "링크 없음"} · doc_id: ${card.id}`)].filter(Boolean).join("\n").slice(0, 2000);
