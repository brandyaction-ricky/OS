// 영상 찾기 (대표 2026-12-16, 뷰트랩식): the numbers on each found video and the 추천 찾기 buttons.
// 기여도 = 조회수 ÷ 채널 평균 조회수 · 성과도 = 조회수 ÷ 구독자 (the archive's boundaries) ·
// 노출 확률 = 최근 하루 조회수 증가 ÷ 올린 뒤 하루 평균 증가 (대표 확인: "지금 이 영상을 계속 보여주고 있나").
import { DEFAULT_GRADE_BOUNDS, GRADES, step, type Grade } from "../archive-grade.ts";

/** [epoch seconds, views] */
export type Point = [number, number];
/** One person's 수집 of a video: who, when, and the folder and memo they gave it. */
export interface Keep { by: string; at: string; folder: string; memo: string; mine: boolean }
export interface FinderVideo {
  id: string; title: string; channelId: string; channelTitle: string; publishedAt: string | null; seconds: number; thumb: string;
  views: number; likes: number | null; comments: number | null; subscribers: number | null; channelAvg: number | null;
  points: Point[]; collectedBy: string[]; hidden: boolean;
  /** 수집한 영상 only */
  keeps?: Keep[];
}
export interface FinderRow extends FinderVideo {
  contrib: number | null; perf: number | null; exposure: number | null; commentRate: number | null; short: boolean;
  grade: { contrib: Grade | null; perf: Grade | null; exposure: Grade | null };
  /** 노출 확률 about a day earlier, and whether an old video's grade has gone up to Good or better since (다시 뜨는 영상). */
  exposureWas: number | null; rising: boolean;
}

/** ≥2배 Great · ≥1배 Good · ≥0.5배 Normal · ≥0.2배 Bad · 그 아래 Worst */
export const EXPOSURE_EDGES = [0.2, 0.5, 1, 2];
const HOUR = 3600, DAY = 86_400;

/** Recent daily gain ÷ average daily gain since upload; null (측정 중) until two counts at least 3 hours apart. */
export function exposureRatio(points: Point[], publishedAt: string | null): number | null {
  const published = publishedAt ? Date.parse(publishedAt) / 1000 : NaN;
  const last = points.at(-1);
  if (!last || !Number.isFinite(published)) return null;
  // The earlier count closest to a day before the latest, 3 to 48 hours back.
  const earlier = points.filter(([t]) => last[0] - t >= 3 * HOUR && last[0] - t <= 48 * HOUR)
    .sort((a, b) => Math.abs(last[0] - a[0] - DAY) - Math.abs(last[0] - b[0] - DAY))[0];
  if (!earlier) return null;
  const recent = Math.max(0, last[1] - earlier[1]) / (last[0] - earlier[0]) * DAY;
  const average = last[1] / Math.max(1, (last[0] - published) / DAY);
  return average > 0 ? Math.round(recent / average * 100) / 100 : null;
}

/** Every count of the last 14 days; before that one a day (the day's last). */
export function thinPoints(points: Point[], now = Date.now() / 1000): Point[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0]);
  const byDay = new Map<number, Point>();
  const recent: Point[] = [];
  for (const point of sorted) { if (now - point[0] <= 14 * DAY) recent.push(point); else byDay.set(Math.floor(point[0] / DAY), point); }
  return [...byDay.values(), ...recent].slice(-400);
}

export const isShortVideo = (video: { seconds: number; title: string }) => video.seconds > 0 && (video.seconds <= 60 || (video.seconds <= 180 && /#shorts/i.test(video.title)));
const ratio = (top: number | null, bottom: number | null) => top !== null && bottom ? Math.round(top / bottom * 100) / 100 : null;

export function finderRow(video: FinderVideo): FinderRow {
  const contrib = ratio(video.views, video.channelAvg), perf = ratio(video.views, video.subscribers), exposure = exposureRatio(video.points, video.publishedAt);
  const last = video.points.at(-1), published = video.publishedAt ? Date.parse(video.publishedAt) / 1000 : NaN;
  const exposureWas = last ? exposureRatio(video.points.filter(([t]) => last[0] - t >= 20 * HOUR), video.publishedAt) : null;
  const order = (value: number | null) => { const grade = step(value, EXPOSURE_EDGES); return grade ? GRADES.indexOf(grade) : -1; };
  // 다시 뜨는 영상: posted over 30 days ago, now Good or better, and a grade higher than a day earlier.
  const rising = Boolean(last) && exposure !== null && exposureWas !== null && exposure >= EXPOSURE_EDGES[2] && order(exposure) !== order(exposureWas)
    && exposure > exposureWas && last![0] - published > 30 * DAY;
  return { ...video, contrib, perf, exposure, exposureWas, rising, short: isShortVideo(video),
    commentRate: video.comments !== null && video.views ? Math.round(video.comments / video.views * 10000) / 100 : null,
    grade: { contrib: step(contrib, DEFAULT_GRADE_BOUNDS.contrib), perf: step(perf, DEFAULT_GRADE_BOUNDS.perfViews), exposure: step(exposure, EXPOSURE_EDGES) } };
}

export const LENGTHS = [
  { id: "short", label: "1분 이하", test: (s: number) => s <= 60 },
  { id: "mid", label: "1~8분", test: (s: number) => s > 60 && s <= 480 },
  { id: "long", label: "8~20분", test: (s: number) => s > 480 && s <= 1200 },
  { id: "xl", label: "20분 이상", test: (s: number) => s > 1200 },
] as const;
export interface FinderFilter {
  kind: "all" | "long" | "short";
  /** 게시 기간: within the last N days */
  days: number | null;
  /** 오래된 영상만: posted more than N days ago */
  olderThan: number | null;
  minViews: number | null; maxViews: number | null; minSubs: number | null; maxSubs: number | null;
  lengths: string[];
  contrib: Grade[]; perf: Grade[]; exposure: Grade[];
  /** 댓글 비율 % 이상 */
  minComments: number | null;
}
export const EMPTY_FILTER: FinderFilter = { kind: "all", days: null, olderThan: null, minViews: null, maxViews: null, minSubs: null, maxSubs: null, lengths: [], contrib: [], perf: [], exposure: [], minComments: null };
const GOOD_UP: Grade[] = ["Good", "Great"];

export type SortKey = "views" | "subscribers" | "contrib" | "perf" | "exposure" | "commentRate" | "publishedAt";
/** 추천 찾기: the ways the owner looks for references, one button each, in words staff know without the course. */
export const PRESETS: { id: string; label: string; hint: string; filter: Partial<FinderFilter>; sort: SortKey }[] = [
  { id: "perf", label: "성과 좋은 영상", hint: "채널 평균보다 · 구독자보다 많이 본 영상 (기여도·성과도 Good 이상)", filter: { contrib: GOOD_UP, perf: GOOD_UP }, sort: "perf" },
  { id: "pushed", label: "지금 밀어 주는 영상", hint: "유튜브가 요즘 더 보여 주는 영상 (노출 확률 Good 이상)", filter: { exposure: GOOD_UP }, sort: "exposure" },
  { id: "evergreen", label: "오래됐는데 아직 뜨는 영상", hint: "1년 넘었는데 노출 확률 Good 이상 — 한 번 더 올라갈 수 있는 주제", filter: { olderThan: 365, exposure: GOOD_UP }, sort: "exposure" },
  { id: "intro", label: "도입부 참고할 영상", hint: "5만 회 이상, 댓글이 많이 달린 순", filter: { minViews: 50_000, kind: "long" }, sort: "commentRate" },
  { id: "thumb", label: "썸네일이 센 영상", hint: "8분 이하로 짧은데 기여도·성과도 Good 이상 — 썸네일·제목이 끌었어요", filter: { kind: "long", lengths: ["mid"], contrib: GOOD_UP, perf: GOOD_UP }, sort: "contrib" },
  { id: "shorts", label: "잘 된 쇼츠", hint: "쇼츠 중 채널 평균보다 많이 본 영상", filter: { kind: "short", contrib: GOOD_UP }, sort: "contrib" },
];

export function matchesFilter(row: FinderRow, filter: FinderFilter, now = Date.now()) {
  const age = row.publishedAt ? (now - Date.parse(row.publishedAt)) / 86_400_000 : null;
  const within = (value: number | null, min: number | null, max: number | null) => (min === null || (value ?? -1) >= min) && (max === null || (value !== null && value <= max));
  return (filter.kind === "all" || (filter.kind === "short") === row.short)
    && (filter.days === null || (age !== null && age <= filter.days))
    && (filter.olderThan === null || (age !== null && age >= filter.olderThan))
    && within(row.views, filter.minViews, filter.maxViews) && within(row.subscribers, filter.minSubs, filter.maxSubs)
    && (!filter.lengths.length || LENGTHS.some(length => filter.lengths.includes(length.id) && length.test(row.seconds)))
    && (!filter.contrib.length || (row.grade.contrib !== null && filter.contrib.includes(row.grade.contrib)))
    && (!filter.perf.length || (row.grade.perf !== null && filter.perf.includes(row.grade.perf)))
    && (!filter.exposure.length || (row.grade.exposure !== null && filter.exposure.includes(row.grade.exposure)))
    && (filter.minComments === null || (row.commentRate ?? -1) >= filter.minComments);
}

/** How many filter conditions are on, for the 필터 button's badge. */
export const filterCount = (filter: FinderFilter) => (Object.keys(EMPTY_FILTER) as (keyof FinderFilter)[])
  .filter(key => JSON.stringify(filter[key]) !== JSON.stringify(EMPTY_FILTER[key])).length;

export function sortRows(rows: FinderRow[], key: SortKey, desc = true) {
  const value = (row: FinderRow) => key === "publishedAt" ? (row.publishedAt ? Date.parse(row.publishedAt) : null) : row[key];
  // Rows without the number (측정 중, 구독자 숨김) go last either way.
  return [...rows].sort((a, b) => { const x = value(a), y = value(b); return x === null ? (y === null ? 0 : 1) : y === null ? -1 : desc ? y - x : x - y; });
}

export { GRADES };
