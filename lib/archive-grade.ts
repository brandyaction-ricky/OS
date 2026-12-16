// 아카이브 성과 등급 (개발 요청 2026-12-10, 뷰트랩식): how far a reference went for the size of its account.
// 성과도 = 조회(게시물은 좋아요) ÷ 팔로워 · 기여도 = 조회(좋아요) ÷ 그 계정 평균. Never stored: worked out on screen from the card's numbers,
// so a changed 경계값 shows at once.

export const GRADES = ["Worst", "Bad", "Normal", "Good", "Great"] as const;
export type Grade = (typeof GRADES)[number];

/** Four boundaries each, low to high: below the first is Worst, at or above the last is Great. */
export interface GradeBounds { perfViews: number[]; perfLikes: number[]; contrib: number[] }
export const DEFAULT_GRADE_BOUNDS: GradeBounds = {
  perfViews: [0.3, 1, 3, 10],          // 조회 ÷ 팔로워, 배
  perfLikes: [0.005, 0.01, 0.03, 0.1], // 좋아요 ÷ 팔로워 (0.5% · 1% · 3% · 10%)
  contrib: [0.3, 0.7, 1.5, 3],         // 조회(좋아요) ÷ 계정 평균, 배
};

const bounds = (value: unknown, fallback: number[]) => Array.isArray(value) && value.length === 4 && value.every((n, i) => typeof n === "number" && n > 0 && (i === 0 || n > value[i - 1])) ? value as number[] : fallback;
/** A saved setting read back safely: a broken list falls back to the starting values. */
export const gradeBounds = (value: unknown): GradeBounds => {
  const saved = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  return { perfViews: bounds(saved.perfViews, DEFAULT_GRADE_BOUNDS.perfViews), perfLikes: bounds(saved.perfLikes, DEFAULT_GRADE_BOUNDS.perfLikes), contrib: bounds(saved.contrib, DEFAULT_GRADE_BOUNDS.contrib) };
};

/** 「267.4만」 · 「4,432」 · 「1.2천」 · 「3.4K」 · 「2M」 → a number (null when it is none). */
export function countOf(text: unknown): number | null {
  const raw = String(text ?? "").replace(/[,\s]/g, "");
  const match = raw.match(/^(\d+(?:\.\d+)?)(억|만|천|k|m)?/i);
  if (!match) return null;
  const unit = { 억: 1e8, 만: 1e4, 천: 1e3, k: 1e3, m: 1e6 }[(match[2] ?? "").toLowerCase() as "억"] ?? 1;
  const value = Math.round(Number(match[1]) * unit);
  return Number.isFinite(value) && value > 0 ? value : null;
}

/** The 「반응: 조회 267.4만 · 좋아요 4,432」 line some cards carry in their text. */
export function reactionLine(text: string) {
  const row = text.match(/반응\s*[:：]\s*([^\n]+)/)?.[1] ?? "";
  return { views: countOf(row.match(/조회(?:수)?\s*([\d.,]+\s*[억만천kKmM]?)/)?.[1]), likes: countOf(row.match(/좋아요(?:수)?\s*([\d.,]+\s*[억만천kKmM]?)/)?.[1]) };
}

export interface GradeInput { platform: string; format: string; views?: unknown; likes?: unknown; followers?: unknown; avgViews?: unknown; avgLikes?: unknown }
export interface CardGrade {
  /** 조회 for videos (릴스 · 쇼츠 · 롱폼), 좋아요 for an Instagram post, whose views are not public */
  basis: "조회" | "좋아요";
  value: number | null; perf: Grade | null; contrib: Grade | null; perfRatio: number | null; contribRatio: number | null;
}

export const step = (ratio: number | null, edges: number[]): Grade | null => ratio === null ? null : GRADES[edges.filter((edge) => ratio >= edge).length];
const ratio = (top: number | null, bottom: number | null) => top !== null && bottom ? top / bottom : null;

export function cardGrade(card: GradeInput, edges: GradeBounds = DEFAULT_GRADE_BOUNDS): CardGrade {
  // a reel whose views the API did not give (view_count missing) grades by likes too
  const post = card.platform === "Instagram" && (card.format === "게시물" || card.format === "이미지" || (!countOf(card.views) && countOf(card.likes) !== null));
  const value = countOf(post ? card.likes : card.views);
  const perfRatio = ratio(value, countOf(card.followers)), contribRatio = ratio(value, countOf(post ? card.avgLikes : card.avgViews));
  return { basis: post ? "좋아요" : "조회", value, perfRatio, contribRatio,
    perf: step(perfRatio, post ? edges.perfLikes : edges.perfViews), contrib: step(contribRatio, edges.contrib) };
}

/** The filter choices: 전체 / Great만 / Good 이상 / Normal 이상 / 수치 없음. */
export const GRADE_FILTERS = ["전체", "Great만", "Good 이상", "Normal 이상", "수치 없음"] as const;
export type GradeFilter = (typeof GRADE_FILTERS)[number];
export function gradePasses(grade: Grade | null, filter: GradeFilter) {
  if (filter === "전체") return true;
  if (filter === "수치 없음") return grade === null;
  if (grade === null) return false;
  return GRADES.indexOf(grade) >= GRADES.indexOf(filter === "Great만" ? "Great" : filter === "Good 이상" ? "Good" : "Normal");
}

/** 「평소보다 높음 (+4,486%)」 · 「평소보다 낮음 (−40%)」: how far it sits from the account's own average. */
export function versusUsual(contribRatio: number | null) {
  if (contribRatio === null) return "";
  const percent = Math.round((contribRatio - 1) * 100);
  return percent >= 0 ? `평소보다 높음 (+${percent.toLocaleString("ko-KR")}%)` : `평소보다 낮음 (−${Math.abs(percent).toLocaleString("ko-KR")}%)`;
}

/** Whole days from the day a card came in to `day` (both read as dates): the 1일 · 7일 재확인 and 「집계 중」 count by these. */
export const daysSince = (at: string, day: string) => {
  const from = Date.parse(at.slice(0, 10)), to = Date.parse(day.slice(0, 10));
  return Number.isFinite(from) && Number.isFinite(to) ? Math.round((to - from) / 86_400_000) : null;
};
/** An Instagram card read before its 7th day is still 「집계 중」; from day 7 its numbers stand. */
export const stillCounting = (card: { platform: string; at: string; checkedAt?: string }) => {
  const days = card.platform === "Instagram" && card.checkedAt ? daysSince(card.at, card.checkedAt) : null;
  return days !== null && days < 7;
};
