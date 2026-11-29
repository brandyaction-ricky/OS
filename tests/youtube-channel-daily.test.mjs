import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { dataApiDay, dayIn, parseChannelRegistry, topGainer, uploadsOn } from "../lib/youtube-channel-daily.ts";

test("registry reads channel rows from the document table", () => {
  const md = "| 채널 | 채널 ID | 범위 |\n|---|---|---|\n| 회사 채널 | UCaaaaaaaaaaaaaaaaaaaaaa | 회사 |\n| 내 채널 | `UCbbbbbbbbbbbbbbbbbbbbbb` | 개인 |\n| 준비 중 | (개설 후) | 회사 |";
  assert.deepEqual(parseChannelRegistry(md), [
    { channelId: "UCaaaaaaaaaaaaaaaaaaaaaa", title: "회사 채널", personal: false },
    { channelId: "UCbbbbbbbbbbbbbbbbbbbbbb", title: "내 채널", personal: true },
  ]);
});

test("days, uploads and the top gainer", () => {
  assert.equal(dayIn("2026-11-28T15:30:00Z", "Asia/Seoul"), "2026-11-29");
  const videos = [
    { id: "a", title: "롱폼", publishedAt: "2026-11-28T03:00:00Z", views: 500, durationSeconds: 900 },
    { id: "b", title: "쇼츠", publishedAt: "2026-11-28T10:00:00Z", views: 900, durationSeconds: 40 },
    { id: "c", title: "옛 영상", publishedAt: "2026-10-01T03:00:00Z", views: 10_000, durationSeconds: 900 },
  ];
  assert.deepEqual(uploadsOn(videos, "2026-11-28", "Asia/Seoul"), { total: 2, long: 1, shorts: 1 });
  assert.deepEqual(topGainer(videos, { a: 100, c: 9_000 }), { videoId: "c", title: "옛 영상", views: 1_000 });
  assert.equal(topGainer(videos, null), null);
});

test("public path subtracts yesterday's snapshot", () => {
  assert.deepEqual(dataApiDay({ totalViews: 1200, subscriberCount: 52, videoViews: {} }, { totalViews: 1000, subscriberCount: 50, videoViews: {} }),
    { views: 200, subscribersGained: null, subscribersLost: null, subscribersNet: 2 });
  assert.equal(dataApiDay({ totalViews: 1200, subscriberCount: 52, videoViews: {} }, null).views, null);
});

test("channel days are their own record type and run nightly", () => {
  const server = readFileSync(new URL("../lib/server/youtube-channel-daily.ts", import.meta.url), "utf8");
  assert.match(server, /record_type: "channel_metric"/);
  assert.match(server, /channelVideos\(channel\)\.catch\(\(\) => \[\]\)/);
  assert.match(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"), /channel-daily", "schedule": "10 15 \* \* \*"/);
  assert.match(readFileSync(new URL("../supabase/migrations/20261129120000_channel_metric_record_type.sql", import.meta.url), "utf8"), /'content_feedback','channel_metric'/);
});
