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
  /** taller than wide (from the embed size); missing on rows kept before 12-16 */
  vertical?: boolean;
  /** 크리에이티브 커먼즈 (CC만 보기) and the channel's 총 영상 수; missing on rows kept before 12-17 */
  cc?: boolean; channelVideos?: number | null;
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

// 쇼츠 = up to 3 minutes and vertical; rows without the embed size fall back to 1 minute or a #shorts title.
export const isShortVideo = (video: { seconds: number; title: string; vertical?: boolean }) => video.seconds > 0 && video.seconds <= 180
  && (video.vertical === true || video.seconds <= 60 || /#shorts/i.test(video.title));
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
  minViews: number | null; maxViews: number | null; minSubs: number | null; maxSubs: number | null; minLikes: number | null; maxLikes: number | null;
  lengths: string[];
  contrib: Grade[]; perf: Grade[]; exposure: Grade[];
  /** 댓글 비율 % 이상 */
  minComments: number | null;
  /** CC만 보기 (뷰트랩) */
  cc: boolean;
}
export const EMPTY_FILTER: FinderFilter = { kind: "all", days: null, olderThan: null, minViews: null, maxViews: null, minSubs: null, maxSubs: null, minLikes: null, maxLikes: null, lengths: [], contrib: [], perf: [], exposure: [], minComments: null, cc: false };
const GOOD_UP: Grade[] = ["Good", "Great"];

export type SortKey = "views" | "subscribers" | "likes" | "contrib" | "perf" | "exposure" | "commentRate" | "publishedAt" | "channelVideos";
/** 추천 찾기: the ways the owner looks for references, one button each, in words staff know without the course. */
/**
 * 멈춤 (교육 5-2 「조회수 성장이 멈춘 제목은 노출 확률이 높게 나오는 제목으로 변경」): 올린 지 2주~6개월 된 롱폼 중 노출 확률 Worst —
 * 우리 채널에서 제목을 바꿔 볼 후보. ponytail: the 2-week and 6-month edges are a default, not the owner's number yet.
 */
export const STOPPED_DAYS = [14, 180] as const;
export function isStopped(row: FinderRow, now = Date.now()) {
  const age = row.publishedAt ? (now - Date.parse(row.publishedAt)) / (DAY * 1000) : -1;
  return !row.short && row.grade.exposure === "Worst" && age >= STOPPED_DAYS[0] && age <= STOPPED_DAYS[1];
}

export const PRESETS: { id: string; label: string; hint: string; filter: Partial<FinderFilter>; sort: SortKey }[] = [
  { id: "perf", label: "성과 좋은 영상", hint: "채널 평균보다 · 구독자보다 많이 본 영상 (기여도·성과도 Good 이상)", filter: { contrib: GOOD_UP, perf: GOOD_UP }, sort: "perf" },
  { id: "pushed", label: "지금 밀어 주는 영상", hint: "유튜브가 요즘 더 보여 주는 영상 (노출 확률 Good 이상)", filter: { exposure: GOOD_UP }, sort: "exposure" },
  { id: "evergreen", label: "오래됐는데 아직 뜨는 영상", hint: "1년 넘었는데 노출 확률 Good 이상 — 한 번 더 올라갈 수 있는 주제", filter: { olderThan: 365, exposure: GOOD_UP }, sort: "exposure" },
  { id: "intro", label: "도입부 참고할 영상", hint: "5만 회 이상, 댓글이 많이 달린 순", filter: { minViews: 50_000, kind: "long" }, sort: "commentRate" },
  { id: "thumb", label: "썸네일이 센 영상", hint: "8분 이하로 짧은데 기여도·성과도 Good 이상 — 썸네일·제목이 끌었어요", filter: { kind: "long", lengths: ["mid"], contrib: GOOD_UP, perf: GOOD_UP }, sort: "contrib" },
  { id: "shorts", label: "잘 된 쇼츠", hint: "쇼츠 중 채널 평균보다 많이 본 영상", filter: { kind: "short", contrib: GOOD_UP }, sort: "contrib" },
  // nexlev 「작은 채널에서 터진 영상」 (대표 2026-12-16): a small channel's hit is the topic, not the channel's reach.
  { id: "small", label: "작은 채널에서 터진 영상", hint: "구독자 1만 이하 채널인데 구독자보다 훨씬 많이 본 최근 90일 영상 (성과도 Great) — 채널 힘이 아니라 주제가 끌었어요", filter: { maxSubs: 10_000, perf: ["Great"], days: 90 }, sort: "perf" },
];

export function matchesFilter(row: FinderRow, filter: FinderFilter, now = Date.now()) {
  const age = row.publishedAt ? (now - Date.parse(row.publishedAt)) / 86_400_000 : null;
  const within = (value: number | null, min: number | null, max: number | null) => (min === null || (value ?? -1) >= min) && (max === null || (value !== null && value <= max));
  return (filter.kind === "all" || (filter.kind === "short") === row.short)
    && (filter.days === null || (age !== null && age <= filter.days))
    && (filter.olderThan === null || (age !== null && age >= filter.olderThan))
    && within(row.views, filter.minViews, filter.maxViews) && within(row.subscribers, filter.minSubs, filter.maxSubs) && within(row.likes, filter.minLikes, filter.maxLikes)
    && (!filter.lengths.length || LENGTHS.some(length => filter.lengths.includes(length.id) && length.test(row.seconds)))
    && (!filter.contrib.length || (row.grade.contrib !== null && filter.contrib.includes(row.grade.contrib)))
    && (!filter.perf.length || (row.grade.perf !== null && filter.perf.includes(row.grade.perf)))
    && (!filter.exposure.length || (row.grade.exposure !== null && filter.exposure.includes(row.grade.exposure)))
    && (filter.minComments === null || (row.commentRate ?? -1) >= filter.minComments)
    && (!filter.cc || row.cc === true);
}
/** 결과 안 검색 (뷰트랩): every word of the text in the title or the channel name, case ignored. */
export const matchesText = (row: { title: string; channelTitle: string }, text: string) => {
  const hay = `${row.title} ${row.channelTitle}`.toLowerCase();
  return text.toLowerCase().split(/\s+/).every(word => hay.includes(word));
};
/** 필터의 합계 · 평균 · 중앙값 (뷰트랩): of the known values. */
export function rangeStats(values: (number | null | undefined)[]) {
  const known = values.filter((value): value is number => typeof value === "number").sort((a, b) => a - b);
  if (!known.length) return null;
  const sum = known.reduce((total, value) => total + value, 0), mid = known.length >> 1;
  return { sum, avg: Math.round(sum / known.length), median: known.length % 2 ? known[mid] : Math.round((known[mid - 1] + known[mid]) / 2) };
}
/** 링크로 수집: the video id in a YouTube link (watch, youtu.be, shorts, live, embed) or a bare id. */
export function videoIdOf(text: string) {
  const value = text.trim();
  if (/^[\w-]{11}$/.test(value)) return value;
  return value.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|live\/|embed\/))([\w-]{11})(?![\w-])/)?.[1] ?? null;
}

/** How many filter conditions are on, for the 필터 button's badge. */
export const filterCount = (filter: FinderFilter) => (Object.keys(EMPTY_FILTER) as (keyof FinderFilter)[])
  .filter(key => JSON.stringify(filter[key]) !== JSON.stringify(EMPTY_FILTER[key])).length;

export function sortRows(rows: FinderRow[], key: SortKey, desc = true) {
  const value = (row: FinderRow) => key === "publishedAt" ? (row.publishedAt ? Date.parse(row.publishedAt) : null) : row[key] ?? null;
  // Rows without the number (측정 중, 구독자 숨김) go last either way.
  return [...rows].sort((a, b) => { const x = value(a), y = value(b); return x === null ? (y === null ? 0 : 1) : y === null ? -1 : desc ? y - x : x - y; });
}

export { GRADES };

// 채널 찾기 · 채널 분석 (대표 2026-12-16)
export interface FinderChannel { id: string; title: string; about: string; thumb: string; subscribers: number | null; videos: number; views: number; createdAt: string | null }
export interface ChannelRow extends FinderChannel {
  /** 총 조회수 ÷ 영상 수 */
  avgViews: number | null;
  /** 평균 조회수 ÷ 구독자 (the video 성과도, for the whole channel) */
  perf: number | null;
  /** 성장 속도: 구독자 ÷ 개설 뒤 개월 수 = 한 달 평균 구독자 증가 */
  monthly: number | null;
  /** 조회수 대비 구독 전환 (뷰트랩): 구독자 ÷ 총 조회수 × 100 = 조회 100회당 구독자 */
  subRate: number | null;
  grade: { perf: Grade | null; growth: Grade | null };
  /** 우리와 주제가 겹치는 채널: the name of our channel whose 분류 words its name or 소개 uses (set by the server). */
  overlap?: string;
}
/** 한 달 평균 구독자 증가: ≥3,000 Great · ≥1,000 Good · ≥300 Normal · ≥100 Bad · 그 아래 Worst */
export const GROWTH_EDGES = [100, 300, 1000, 3000];
export function channelRow(channel: FinderChannel, now = Date.now()): ChannelRow {
  const avgViews = channel.videos ? Math.round(channel.views / channel.videos) : null;
  const months = channel.createdAt ? Math.max(1, (now - Date.parse(channel.createdAt)) / (30 * DAY * 1000)) : null;
  const monthly = channel.subscribers !== null && months ? Math.round(channel.subscribers / months) : null;
  const perf = ratio(avgViews, channel.subscribers), subRate = channel.subscribers !== null && channel.views ? Math.round(channel.subscribers / channel.views * 10_000) / 100 : null;
  return { ...channel, avgViews, perf, monthly, subRate, grade: { perf: step(perf, DEFAULT_GRADE_BOUNDS.perfViews), growth: step(monthly, GROWTH_EDGES) } };
}
export type ChannelSortKey = "subscribers" | "videos" | "createdAt" | "avgViews" | "perf" | "monthly" | "subRate";
export const CHANNEL_PRESETS: { id: string; label: string; hint: string; sort: ChannelSortKey; test: (row: ChannelRow, now: number) => boolean }[] = [
  { id: "new", label: "최근 생겨서 빨리 크는 채널", hint: "개설 2년 이내 · 성장 속도 Good 이상 · 개설일 최신순", sort: "createdAt",
    test: (row, now) => Boolean(row.createdAt) && now - Date.parse(row.createdAt!) <= 730 * DAY * 1000 && GOOD_UP.includes(row.grade.growth as Grade) },
  { id: "small", label: "작은데 조회수가 잘 나오는 채널", hint: "구독자 5만 이하 · 성과도 Good 이상 · 성과도 높은 순", sort: "perf",
    test: row => row.subscribers !== null && row.subscribers <= 50_000 && GOOD_UP.includes(row.grade.perf as Grade) },
  { id: "overlap", label: "우리와 주제가 겹치는 채널", hint: "채널 이름 · 소개에 우리 채널 분류의 말이 들어간 채널 · 성장 속도 빠른 순", sort: "monthly", test: row => Boolean(row.overlap) },
];
/** Unknown values last, whichever way the list is sorted. */
export function sortChannels<T extends ChannelRow>(rows: T[], key: ChannelSortKey, desc = true) {
  const value = (row: ChannelRow) => key === "createdAt" ? (row.createdAt ? Date.parse(row.createdAt) : null) : row[key];
  return [...rows].sort((a, b) => { const x = value(a), y = value(b); return x === null ? (y === null ? 0 : 1) : y === null ? -1 : desc ? y - x : x - y; });
}

/** 터진 영상: 3 times its channel's usual views or more. */
export const HIT_TIMES = 3;
/**
 * 퍼스트 히트: in upload order, the first video (after at least 3 earlier ones) with 3 times the average views of everything before it;
 * lift = average views after it ÷ average before it.
 */
export function firstHit(rows: { id: string; views: number; publishedAt: string | null }[]): { id: string; nth: number; lift: number | null } | null {
  const ordered = rows.filter(row => row.publishedAt).sort((a, b) => a.publishedAt!.localeCompare(b.publishedAt!));
  let sum = 0;
  for (let index = 0; index < ordered.length; index++) {
    if (index >= 3 && sum > 0 && ordered[index].views >= HIT_TIMES * (sum / index)) {
      const after = ordered.slice(index + 1);
      return { id: ordered[index].id, nth: index + 1, lift: after.length ? Math.round(after.reduce((total, row) => total + row.views, 0) / after.length / (sum / index) * 10) / 10 : null };
    }
    sum += ordered[index].views;
  }
  return null;
}

/** 구조 보관함: a title's frame (slots as [A] [B] …), what each slot held and does, and where it came from. */
export interface TitleStructure { id: string; frame: string; slots: { key: string; text: string; meaning: string }[]; why: string; example: string; videoId?: string;
  channelTitle: string; views?: number; by: string; at: string }

// 핫 비디오 (대표 2026-12-16): YouTube's own categories; 정보성 = the ones a how-to or knowledge channel sits in.
export const HOT_CATEGORIES = [["27", "교육"], ["26", "노하우 · 스타일"], ["28", "과학 · 기술"], ["25", "뉴스 · 시사"], ["22", "인물 · 블로그"]] as const;
/** Words (2 letters or more) that appear in two or more of these titles, most frequent first: 제목만 모아 보기. */
export function commonTitleWords(titles: string[], limit = 8): [string, number][] {
  const counts = new Map<string, number>();
  for (const title of titles) for (const word of new Set(title.split(/[^\p{L}\p{N}]+/u).filter(part => part.length >= 2 && !/^\d+$/.test(part)))) counts.set(word, (counts.get(word) ?? 0) + 1);
  return [...counts].filter(([, count]) => count >= 2).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ko")).slice(0, limit);
}

/** 비슷한 영상: the title as a search, without hashtags and separators (YouTube's relevance does the rest). */
export const similarQuery = (title: string) => title.replace(/#\S+/g, " ").replace(/[|·•]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);

/** 롱폼 · 쇼츠 (nexlev): how many of each, their average views, and the share of shorts. */
export function kindSplit(rows: { short: boolean; views: number }[]) {
  const part = (short: boolean) => { const list = rows.filter(row => row.short === short); return { count: list.length, avg: list.length ? Math.round(list.reduce((sum, row) => sum + row.views, 0) / list.length) : null }; };
  return { long: part(false), short: part(true), shortShare: rows.length ? Math.round(rows.filter(row => row.short).length / rows.length * 100) : 0 };
}

/** 최근 48시간 (nexlev 채널 추적): views gained over the last `hours` — the newest count (taken in the last 6 hours) minus the newest count at
 * least `hours` older, scaled to exactly `hours`; null without such a pair. */
export function recentGain(points: Point[], hours = 48, now = Date.now() / 1000) {
  const sorted = [...points].sort((a, b) => a[0] - b[0]), last = sorted.at(-1);
  if (!last || last[0] < now - 6 * 3600) return null;
  const base = sorted.filter(point => point[0] <= last[0] - hours * 3600).at(-1);
  return base ? Math.max(0, last[1] - base[1]) * hours * 3600 / (last[0] - base[0]) : null;
}
