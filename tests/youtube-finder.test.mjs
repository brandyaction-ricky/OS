import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { CHANNEL_PRESETS, channelRow, commonTitleWords, EMPTY_FILTER, exposureRatio, filterCount, finderRow, firstHit, isStopped, kindSplit, matchesFilter, matchesText, rangeStats, recentGain, PRESETS, similarQuery, sortChannels, sortRows, thinPoints, videoIdOf } from "../lib/youtube-process/finder.ts";

// 영상 찾기 (대표 2026-12-16): 노출 확률 = 최근 하루 조회수 증가 ÷ 올린 뒤 하루 평균 증가.
const DAY = 86_400, NOW = Date.UTC(2026, 11, 16) / 1000;
const published = (daysAgo) => new Date((NOW - daysAgo * DAY) * 1000).toISOString();
const video = (over = {}) => ({ id: "abcdefghijk", title: "영상", channelId: "c1", channelTitle: "채널", publishedAt: published(100), seconds: 600, thumb: "",
  views: 100_000, likes: 10, comments: 500, subscribers: 10_000, channelAvg: 20_000, points: [], collectedBy: [], hidden: false, ...over });

test("노출 확률 is the recent daily gain over the average daily gain since upload", () => {
  // 100 days old, 100,000 views: 1,000 a day on average. +2,100 in the last day = 2.1배 = Great.
  const points = [[NOW - DAY, 97_900], [NOW, 100_000]];
  assert.equal(exposureRatio(points, published(100)), 2.1);
  assert.equal(finderRow(video({ points })).grade.exposure, "Great");
  assert.equal(finderRow(video({ points: [[NOW - DAY, 99_000], [NOW, 100_000]] })).grade.exposure, "Good");
  assert.equal(finderRow(video({ points: [[NOW - DAY, 99_900], [NOW, 100_000]] })).grade.exposure, "Worst");
  // a 6-hour gap is scaled to a day: +525 in 6 hours = 2,100 a day
  assert.equal(exposureRatio([[NOW - DAY / 4, 99_475], [NOW, 100_000]], published(100)), 2.1);
});

test("노출 확률 is 측정 중 until two counts at least three hours apart", () => {
  assert.equal(exposureRatio([[NOW, 100_000]], published(100)), null);
  assert.equal(exposureRatio([[NOW - 3600, 99_000], [NOW, 100_000]], published(100)), null);
  assert.equal(exposureRatio([[NOW - DAY, 99_000], [NOW, 100_000]], null), null);
  assert.equal(finderRow(video()).grade.exposure, null);
  // a count that went down (YouTube corrections) is no gain, not a negative one
  assert.equal(exposureRatio([[NOW - DAY, 100_500], [NOW, 100_000]], published(100)), 0);
});

test("기여도 and 성과도 use the archive's boundaries", () => {
  const row = finderRow(video());
  assert.equal(row.contrib, 5); assert.equal(row.grade.contrib, "Great");
  assert.equal(row.perf, 10); assert.equal(row.grade.perf, "Great");
  assert.equal(row.commentRate, 0.5);
  const hiddenSubs = finderRow(video({ subscribers: null, channelAvg: null }));
  assert.equal(hiddenSubs.perf, null); assert.equal(hiddenSubs.grade.contrib, null);
});

test("older counts thin to one a day; the last two weeks stay", () => {
  const points = [];
  for (let hour = 24 * 30; hour >= 0; hour -= 3) points.push([NOW - hour * 3600, 1000 - hour]);
  const thinned = thinPoints(points, NOW);
  const old = thinned.filter(([t]) => NOW - t > 14 * DAY), recent = thinned.filter(([t]) => NOW - t <= 14 * DAY);
  assert.equal(recent.length, 14 * 8 + 1);
  assert.ok(old.length >= 15 && old.length <= 17);
  assert.deepEqual(thinned.at(-1), [NOW, 1000]);
  assert.ok(thinned.every((point, index) => !index || point[0] > thinned[index - 1][0]));
});

test("filters, 추천 찾기 presets and sorting", () => {
  const now = NOW * 1000;
  const great = finderRow(video({ id: "a".repeat(11), points: [[NOW - DAY, 97_900], [NOW, 100_000]], publishedAt: published(400) }));
  const pending = finderRow(video({ id: "b".repeat(11), views: 30_000 }));
  const short = finderRow(video({ id: "c".repeat(11), seconds: 40 }));
  assert.ok(matchesFilter(great, EMPTY_FILTER, now) && matchesFilter(pending, EMPTY_FILTER, now));
  const preset = (id) => ({ ...EMPTY_FILTER, ...PRESETS.find(item => item.id === id).filter });
  assert.ok(matchesFilter(great, preset("evergreen"), now));
  assert.ok(!matchesFilter(pending, preset("evergreen"), now), "a video still being measured is not 지금 밀어 주는");
  assert.ok(!matchesFilter(pending, preset("intro"), now), "under 50,000 views");
  assert.ok(matchesFilter(short, preset("shorts"), now) && !matchesFilter(great, preset("shorts"), now));
  assert.ok(!matchesFilter(great, { ...EMPTY_FILTER, days: 30 }, now));
  assert.ok(!matchesFilter(finderRow(video({ subscribers: null })), { ...EMPTY_FILTER, maxSubs: 10_000 }, now), "hidden subscribers do not pass a 구독자 이하 filter");
  assert.equal(filterCount(EMPTY_FILTER), 0);
  assert.equal(filterCount(preset("thumb")), 4);
  assert.deepEqual(sortRows([pending, great], "exposure").map(row => row.id[0]), ["a", "b"], "측정 중 goes last");
  assert.deepEqual(sortRows([pending, great], "exposure", false).map(row => row.id[0]), ["a", "b"]);
  assert.deepEqual(sortRows([pending, great], "views", false).map(row => row.id[0]), ["b", "a"]);
});

test("다시 뜨는 영상: an old video whose 노출 확률 went up a grade to Good or better since a day earlier", () => {
  // 1,000 a day on average over 100 days; counts each day for three days.
  const counts = (gains) => { let views = 100_000 - gains.reduce((a, b) => a + b, 0); return [[NOW - 3 * DAY, views], ...gains.map((gain, index) => [NOW - (2 - index) * DAY, views += gain])]; };
  const rose = finderRow(video({ points: counts([200, 300, 2500]) }));
  assert.equal(rose.exposureWas, 0.3);
  assert.equal(rose.exposure, 2.5);
  assert.equal(rose.rising, true);
  assert.equal(finderRow(video({ points: counts([2500, 2500, 2500]) })).rising, false, "already Great a day earlier");
  assert.equal(finderRow(video({ points: counts([200, 300, 700]) })).rising, false, "went up but is still under Good");
  assert.equal(finderRow(video({ points: counts([2500, 2500, 300]) })).rising, false, "went down");
  assert.equal(finderRow(video({ publishedAt: published(10), views: 10_000, points: counts([200, 300, 2500]).map(([t, v]) => [t, v - 90_000]) })).rising, false, "a new video is not 다시 뜨는");
  assert.equal(finderRow(video({ points: [[NOW, 100_000]] })).rising, false, "측정 중");
});

test("채널 찾기: 평균 조회수, 성과도 and 성장 속도 come from the channel's own totals", () => {
  const now = NOW * 1000, months = (count) => new Date(now - count * 30 * DAY * 1000).toISOString();
  const channel = (over = {}) => channelRow({ id: "UC1", title: "채널", about: "", thumb: "", subscribers: 12_000, videos: 40, views: 2_000_000, createdAt: months(6), ...over }, now);
  const small = channel();
  assert.equal(small.avgViews, 50_000);
  assert.equal(small.monthly, 2000);
  assert.equal(small.grade.growth, "Good");
  assert.equal(small.perf, 4.17);
  const [fresh, tiny] = CHANNEL_PRESETS;
  assert.ok(fresh.test(small, now) && tiny.test(small, now));
  const old = channel({ id: "UC2", createdAt: months(60), subscribers: 600_000 });
  assert.equal(old.monthly, 10_000);
  assert.ok(!fresh.test(old, now), "five years old");
  assert.ok(!tiny.test(old, now), "600,000 subscribers");
  const hidden = channel({ id: "UC3", subscribers: null });
  assert.equal(hidden.monthly, null);
  assert.equal(hidden.grade.growth, null);
  assert.ok(!tiny.test(hidden, now), "hidden subscribers do not pass");
  assert.deepEqual(sortChannels([hidden, small, old], "monthly").map(row => row.id), ["UC2", "UC1", "UC3"], "unknown last");
  assert.deepEqual(sortChannels([small, old], "createdAt", false).map(row => row.id), ["UC2", "UC1"], "oldest first");
  assert.equal(channel({ videos: 0, views: 0 }).avgViews, null);
});

test("퍼스트 히트 is the first upload with three times the average of everything before it", () => {
  const uploads = (views) => views.map((count, index) => ({ id: `v${index}`, views: count, publishedAt: published(100 - index) }));
  assert.deepEqual(firstHit(uploads([100, 100, 100, 100, 900, 400, 500])), { id: "v4", nth: 5, lift: 4.5 });
  assert.equal(firstHit(uploads([100, 900, 100, 100, 200])), null, "a big second video is not judged: fewer than three before it");
  assert.equal(firstHit(uploads([100, 100, 100, 250, 280])), null);
  assert.deepEqual(firstHit(uploads([100, 100, 100, 300])), { id: "v3", nth: 4, lift: null }, "nothing after it yet");
  assert.equal(firstHit(uploads([0, 0, 0, 50])), null, "no average to compare with");
  assert.deepEqual(firstHit([...uploads([100, 100, 100, 100, 900])].reverse()).id, "v4", "order comes from the upload date");
});

test("제목만 모아 보기 counts a word once a title and keeps the ones in two titles or more", () => {
  assert.deepEqual(commonTitleWords(["절대 하면 안 되는 3가지", "의사가 절대 안 먹는 음식 3가지", "절대 절대 사지 마세요"]), [["절대", 3], ["3가지", 2]]);
  assert.deepEqual(commonTitleWords(["하나", "둘"]), []);
});

test("the finder tables are server-only and the screen is on the menu", () => {
  const sql = readFileSync(new URL("../supabase/migrations/20261216150000_youtube_finder.sql", import.meta.url), "utf8");
  for (const table of ["os_yt_finder_videos", "os_yt_finder_marks"]) {
    assert.match(sql, new RegExp(`alter table public.${table} enable row level security`));
    assert.match(sql, new RegExp(`revoke all on table public.${table} from public, anon, authenticated`));
  }
  assert.doesNotMatch(sql, /drop table|alter table public\.os_records|delete from/i);
  assert.match(sql, /folder text not null default ''/);
  assert.match(sql, /memo text not null default ''/);
  assert.match(sql, /'watch_channel'/);
  assert.match(readFileSync(new URL("../lib/youtube-process/navigation.ts", import.meta.url), "utf8"), /"\/content\/finder": "finder"/);
  assert.match(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"), /content\/finder\/measure/);
});

test("멈춤 = a long video 2 weeks to 6 months old whose last day is under a fifth of its usual day", () => {
  const now = NOW * 1000, at = (days, gain, over = {}) => finderRow(video({ publishedAt: published(days), views: days * 1000, points: [[NOW - DAY, days * 1000 - gain], [NOW, days * 1000]], ...over }));
  assert.equal(isStopped(at(60, 100), now), true);          // 0.1배 Worst
  assert.equal(isStopped(at(60, 900), now), false);         // 0.9배 Normal
  assert.equal(isStopped(at(7, 10), now), false);           // too new to judge
  assert.equal(isStopped(at(400, 10), now), false);         // older than 6 months
  assert.equal(isStopped(at(60, 100, { seconds: 40 }), now), false); // shorts left out
  assert.equal(isStopped(finderRow(video({ publishedAt: published(60) })), now), false); // 측정 중
});

test("우리와 주제가 겹치는 채널 is the channels the server marked with one of ours", () => {
  const overlap = CHANNEL_PRESETS.find(item => item.id === "overlap");
  const base = { id: "c", title: "채널", about: "", thumb: "", subscribers: 1000, videos: 10, views: 10_000, createdAt: null };
  assert.equal(overlap.test({ ...channelRow(base), overlap: "베이직한 생각" }, NOW * 1000), true);
  assert.equal(overlap.test(channelRow(base), NOW * 1000), false);
});

test("쇼츠 = up to 3 minutes and vertical; rows without the embed size keep the 1-minute / #shorts rule", () => {
  assert.equal(finderRow(video({ seconds: 150, vertical: true })).short, true);
  assert.equal(finderRow(video({ seconds: 150, vertical: false })).short, false);
  assert.equal(finderRow(video({ seconds: 200, vertical: true })).short, false);
  assert.equal(finderRow(video({ seconds: 50 })).short, true);
  assert.equal(finderRow(video({ seconds: 150, title: "출근길 #Shorts" })).short, true);
  assert.equal(finderRow(video({ seconds: 150 })).short, false);
});

test("좋아요 range narrows like 조회수 and 구독자", () => {
  const row = finderRow(video({ likes: 5_000 }));
  assert.equal(matchesFilter(row, { ...EMPTY_FILTER, minLikes: 1_000 }), true);
  assert.equal(matchesFilter(row, { ...EMPTY_FILTER, minLikes: 10_000 }), false);
  assert.equal(matchesFilter(finderRow(video({ likes: null })), { ...EMPTY_FILTER, maxLikes: 10_000 }), false);
  assert.equal(filterCount({ ...EMPTY_FILTER, minLikes: 1_000, maxLikes: 9_000 }), 2);
});

test("작은 채널에서 터진 영상 = up to 10,000 subscribers, 성과도 Great, last 90 days", () => {
  const now = Date.parse("2026-12-16T00:00:00Z"), preset = PRESETS.find(item => item.id === "small");
  const row = (subscribers, views, days) => finderRow({ id: "x", title: "t", channelId: "c", channelTitle: "c", publishedAt: new Date(now - days * 86_400_000).toISOString(), seconds: 600, thumb: "",
    views, likes: null, comments: 0, subscribers, channelAvg: 1_000, collectedBy: [], hidden: false, points: [] });
  const filter = { ...EMPTY_FILTER, ...preset.filter };
  assert.equal(matchesFilter(row(8_000, 200_000, 30), filter, now), true);
  assert.equal(matchesFilter(row(30_000, 900_000, 30), filter, now), false, "a big channel is not small");
  assert.equal(matchesFilter(row(8_000, 200_000, 200), filter, now), false, "older than 90 days");
  assert.equal(matchesFilter(row(8_000, 9_000, 30), filter, now), false, "not more than its subscribers by far");
});

test("비슷한 영상 searches the title without hashtags; 롱폼 · 쇼츠 splits averages and the shorts share", () => {
  assert.equal(similarQuery("팀장이 말 안 하는 기준 | 직장인 #shorts #강점"), "팀장이 말 안 하는 기준 직장인");
  assert.deepEqual(kindSplit([{ short: false, views: 100 }, { short: false, views: 300 }, { short: true, views: 1_000 }, { short: true, views: 3_000 }]),
    { long: { count: 2, avg: 200 }, short: { count: 2, avg: 2_000 }, shortShare: 50 });
  assert.deepEqual(kindSplit([]), { long: { count: 0, avg: null }, short: { count: 0, avg: null }, shortShare: 0 });
});

test("최근 48시간 = newest count minus the newest one 48+ hours older, scaled to 48 hours; stale or too short gives null", () => {
  const now = 1_800_000_000, hour = 3600;
  assert.equal(Math.round(recentGain([[now - 60 * hour, 1_000], [now - 50 * hour, 1_500], [now - hour, 3_900]], 48, now)), 2_351);
  assert.equal(recentGain([[now - 47 * hour, 100], [now - hour, 600]], 48, now), null, "under 48 hours apart");
  assert.equal(recentGain([[now - 60 * hour, 100], [now - 10 * hour, 900]], 48, now), null, "last count older than 6 hours");
  assert.equal(recentGain([], 48, now), null);
});

test("뷰트랩 보완: CC만 보기 · 결과 안 검색 · 채널 영상 수 정렬 · 합계·평균·중앙값 · 링크 읽기 · 구독 전환", () => {
  const cc = finderRow(video({ id: "cccccccccc1", cc: true, channelVideos: 40, title: "직장인 강점 찾기" })), plain = finderRow(video({ id: "pppppppppp1", channelVideos: 900 })), old = finderRow(video({ id: "oooooooooo1" }));
  assert.deepEqual([cc, plain, old].filter(row => matchesFilter(row, { ...EMPTY_FILTER, cc: true })).map(row => row.id), ["cccccccccc1"], "모르는 영상은 CC로 치지 않는다");
  assert.equal(filterCount({ ...EMPTY_FILTER, cc: true }), 1);
  assert.ok(matchesText(cc, "강점 채널") && !matchesText(cc, "퇴사"), "제목과 채널 이름에서 모든 말을 찾는다");
  assert.deepEqual(sortRows([old, cc, plain], "channelVideos").map(row => row.id), ["pppppppppp1", "cccccccccc1", "oooooooooo1"], "모르는 값은 맨 뒤");
  assert.deepEqual(rangeStats([3, null, 1, 10, 2]), { sum: 16, avg: 4, median: 3 });
  assert.equal(rangeStats([1, 4]).median, 3);
  assert.equal(rangeStats([null]), null);
  assert.deepEqual(["https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3", "youtu.be/dQw4w9WgXcQ?si=x", "https://m.youtube.com/shorts/dQw4w9WgXcQ", "https://www.youtube.com/watch?feature=share&v=dQw4w9WgXcQ", "dQw4w9WgXcQ"].map(videoIdOf), Array(5).fill("dQw4w9WgXcQ"));
  assert.equal(videoIdOf("https://example.com/watch?v=dQw4w9WgXcQ"), null, "유튜브 링크만");
  assert.equal(videoIdOf("https://youtube.com/watch?v=dQw4w9WgXcQx"), null, "11자를 넘는 id는 아니다");
  const channel = channelRow({ id: "UC1", title: "채널", about: "", thumb: "", subscribers: 12_000, videos: 40, views: 2_000_000, createdAt: null });
  assert.equal(channel.subRate, 0.6, "조회 100회당 구독자 0.6명");
  assert.equal(channelRow({ ...channel, subscribers: null }).subRate, null);
});
