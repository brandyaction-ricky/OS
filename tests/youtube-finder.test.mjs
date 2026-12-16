import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { EMPTY_FILTER, exposureRatio, filterCount, finderRow, matchesFilter, PRESETS, sortRows, thinPoints } from "../lib/youtube-process/finder.ts";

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

test("the finder tables are server-only and the screen is on the menu", () => {
  const sql = readFileSync(new URL("../supabase/migrations/20261216150000_youtube_finder.sql", import.meta.url), "utf8");
  for (const table of ["os_yt_finder_videos", "os_yt_finder_marks"]) {
    assert.match(sql, new RegExp(`alter table public.${table} enable row level security`));
    assert.match(sql, new RegExp(`revoke all on table public.${table} from public, anon, authenticated`));
  }
  assert.doesNotMatch(sql, /drop table|alter table public\.os_records|delete from/i);
  assert.match(sql, /folder text not null default ''/);
  assert.match(sql, /memo text not null default ''/);
  assert.match(readFileSync(new URL("../lib/youtube-process/navigation.ts", import.meta.url), "utf8"), /"\/content\/finder": "finder"/);
  assert.match(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"), /content\/finder\/measure/);
});
