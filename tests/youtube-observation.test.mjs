import assert from "node:assert/strict";
import test from "node:test";
import { outlierBaseline, youtubeAgeCheckpoint, youtubeFormatBucket, youtubeMomentum } from "../lib/youtube-outliers.ts";

const now = Date.parse("2026-09-09T00:00:00Z");
const video = (id, views, durationSeconds = 900, ageDays = 10) => ({ id, channelId: "channel", title: `영상 ${id}`, publishedAt: new Date(now - ageDays * 86_400_000).toISOString(), views, durationSeconds });

test("company outliers compare the same channel, duration format and age window", () => {
  const peers = Array.from({ length: 20 }, (_, index) => video(`peer-${index}`, 100, 900, 8 + index / 10));
  const wrongFormat = Array.from({ length: 20 }, (_, index) => video(`short-long-${index}`, 1, 300, 9));
  const result = outlierBaseline(video("target", 400, 900, 10), [...peers, ...wrongFormat], now);
  assert.equal(result.sampleCount, 20);
  assert.equal(result.formatBucket, "12–30분");
  assert.equal(result.ratio, 4);
  assert.equal(result.outlier, true);
  assert.deepEqual(new Set(result.sampleIds), new Set(peers.map((item) => item.id)));
});

test("fixed checkpoint and format labels are explicit", () => {
  assert.equal(youtubeFormatBucket(239), null);
  assert.equal(youtubeFormatBucket(600), "4–12분");
  assert.equal(youtubeFormatBucket(1_200), "12–30분");
  assert.equal(youtubeAgeCheckpoint(video("seven", 1, 900, 7).publishedAt, now), "D+7");
  assert.equal(youtubeAgeCheckpoint(video("thirty", 1, 900, 30).publishedAt, now), "D+30");
  assert.equal(youtubeAgeCheckpoint(video("ninety", 1, 900, 90).publishedAt, now), "D+90");
});

test("early rising signals require both velocity and positive acceleration", () => {
  const rising = youtubeMomentum([
    { views: 100, measuredAt: "2026-09-09T00:00:00Z" },
    { views: 140, measuredAt: "2026-09-09T01:00:00Z" },
    { views: 240, measuredAt: "2026-09-09T02:00:00Z" },
  ]);
  assert.equal(rising.velocity, 100); assert.equal(rising.previousVelocity, 40); assert.equal(rising.rising, true);
  assert.equal(youtubeMomentum([{ views: 1, measuredAt: "2026-09-09T00:00:00Z" }]).state, "insufficient");
});

test("watched channels go in turns of 25 a run (own channels every hour); only recent watched videos keep the hourly count", async () => {
  const { channelsThisRun, keepsHourlyMetric, MARKET_PER_RUN } = await import("../lib/youtube-outliers.ts");
  const market = Array.from({ length: 132 }, (_, i) => ({ channelId: `c${String(i).padStart(3, "0")}`, origin: "market" }));
  const own = [{ channelId: "mine", origin: "own" }];
  const seen = new Map();
  for (let hour = 0; hour < 6; hour += 1) {
    const run = channelsThisRun([...market, ...own], hour * 3_600_000);
    assert.ok(run.some(c => c.channelId === "mine"));
    assert.ok(run.length - 1 <= MARKET_PER_RUN);
    for (const c of run) seen.set(c.channelId, (seen.get(c.channelId) ?? 0) + 1);
  }
  assert.ok(market.every(c => seen.get(c.channelId) === 1));   // every one once in six hours
  assert.equal(channelsThisRun(market.slice(0, 4), 0).length, 4);
  assert.equal(keepsHourlyMetric("own", "2020-01-01T00:00:00Z", now), true);
  assert.equal(keepsHourlyMetric("market", new Date(now - 3 * 86_400_000).toISOString(), now), true);
  assert.equal(keepsHourlyMetric("market", new Date(now - 30 * 86_400_000).toISOString(), now), false);
});
