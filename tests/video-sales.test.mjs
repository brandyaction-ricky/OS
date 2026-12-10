import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { classifyContent, salesChunks, videoSales } from "../lib/video-sales.ts";

// 마이인 영상별 매출 (2026-11-11): MYIN's money per UTM matched to videos — 구매 전 유입 (l) first, 최초 유입 (f) beside it.
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const maps = { codes: { "yp-1a2b3c4d": ["AbCdEfGhIjK"], "yp-99999999": ["AbCdEfGhIjK", "ZZZZZZZZZZZ"] },
  videos: { AbCdEfGhIjK: { videoId: "AbCdEfGhIjK", title: "영상 A" }, ZZZZZZZZZZZ: { videoId: "ZZZZZZZZZZZ", title: "영상 Z" } } };
const row = (view, d, src, cnt, orders, net, cmp = "longform") => ({ view, d, src, med: "organic", cmp, cnt, orders, gross: net, refunded: 0, net });

test("a code names a video by its exact id or an OS upload code; two videos on one code is a 충돌, an unknown id is 미매핑", () => {
  assert.deepEqual(classifyContent("AbCdEfGhIjK", maps), { kind: "video", videoIds: ["AbCdEfGhIjK"] });
  assert.deepEqual(classifyContent("abcdefghijk", maps).kind, "unmapped", "case is kept: a different id is not this video");
  assert.deepEqual(classifyContent("yp-1a2b3c4d", maps), { kind: "video", videoIds: ["AbCdEfGhIjK"] });
  assert.equal(classifyContent("yp-99999999", maps).kind, "conflict");
  assert.equal(classifyContent("yp-00000000", maps).kind, "unmapped");
  assert.equal(classifyContent("profile", maps).kind, "nonVideo");
  assert.equal(classifyContent(null, maps).kind, "nonVideo");
});

test("one video adds up all its codes once per order; the totals reconcile and the two views are never added", () => {
  const s = videoSales([
    row("l", "2026-11-02", "youtube", "AbCdEfGhIjK", 2, 116000), row("l", "2026-11-03", "youtube", "yp-1a2b3c4d", 1, 68000),
    row("l", "2026-11-03", "youtube", "yp-99999999", 1, 19800), row("l", "2026-11-03", "youtube", "XXXXXXXXXXX", 1, 9900),
    row("l", "2026-11-03", "youtube", "profile", 1, 30000, "channel"), row("l", "2026-11-03", "meta", null, 1, 50000), row("l", "2026-11-03", null, null, 1, 7000),
    row("f", "2026-11-02", "youtube", "AbCdEfGhIjK", 1, 68000), row("f", "2026-11-02", "meta", null, 6, 232700),
  ], maps);
  assert.equal(s.videos.length, 1);
  assert.deepEqual([s.videos[0].title, s.videos[0].money.l, s.videos[0].money.f], ["영상 A", { orders: 3, net: 184000 }, { orders: 1, net: 68000 }]);
  assert.deepEqual(s.videos[0].codes.sort(), ["AbCdEfGhIjK", "yp-1a2b3c4d"]);
  assert.deepEqual(s.videos[0].daily, [{ d: "2026-11-02", orders: 2, net: 116000 }, { d: "2026-11-03", orders: 1, net: 68000 }]);
  const t = s.totals;
  assert.equal(t.youtube.l.net, t.video.l.net + t.conflict.l.net + t.unmapped.l.net + t.profile.l.net + t.nonVideo.l.net);
  assert.equal(t.all.l.net, t.youtube.l.net + t.otherSource.l.net + t.unknown.l.net);
  assert.equal(t.all.l.net, t.all.f.net, "both views count the same orders");
  assert.deepEqual([s.conflicts[0].cnt, s.unmapped[0].cnt, s.nonVideo[0].cnt], ["yp-99999999", "XXXXXXXXXXX", "profile"]);
});

test("the OS reads MYIN through its server key, keeps the last good figures when MYIN fails, and the page shows the panel", () => {
  const server = read("lib/server/myin-sales.ts");
  assert.match(server, /\/api\/integrations\/brandy-os\/sales\?/);
  assert.match(server, /authorization: `Bearer \$\{secret\}`/);
  assert.match(server, /if \(hit\) return \{ \.\.\.hit\.value, stale: \{ reason/);
  assert.match(server, /MYIN_SALES_NOT_READY/);
  const route = read("app/api/v1/content/video-sales/route.ts");
  assert.match(route, /await authenticateRequest\(request\);/);
  assert.match(route, />= 731\)/);
  assert.match(server, /salesChunks\(from, to\)\.map\(\(piece\) => myinSales\(piece\.from, piece\.to\)\)/);
  assert.match(read("components/content-performance-dashboard.tsx"), /\{tab === "sales" \? youtubeOnly \? <VideoSalesPanel from=\{from\} to=\{to\} \/>/);
  assert.doesNotMatch(read("components/video-sales-panel.tsx"), /style=\{\{/);
});

test("1천 조회당 매출 stays blank under 1,000 views, so one sale on a few views does not top the sort", () => {
  const page = read("components/content-performance-dashboard.tsx");
  assert.match(page, /perK: group\.revenue !== null && group\.views !== null && group\.views >= 1000 \? Math\.round\(group\.revenue \/ group\.views \* 1000\) : null/);
  assert.match(page, /1천 조회당 매출은 조회 1,000회부터 보여요/);
});

test("전체 보기 reads MYIN 92 days at a time: every day once, no piece longer than MYIN takes", () => {
  assert.deepEqual(salesChunks("2026-11-01", "2026-11-30"), [{ from: "2026-11-01", to: "2026-11-30" }]);
  const pieces = salesChunks("2026-07-01", "2026-12-09");
  assert.deepEqual(pieces, [{ from: "2026-07-01", to: "2026-09-30" }, { from: "2026-10-01", to: "2026-12-09" }]);
  for (const piece of pieces) assert.ok((Date.parse(piece.to) - Date.parse(piece.from)) / 86_400_000 < 92);
  assert.equal(salesChunks("2026-07-01", "2026-09-30").length, 1, "exactly 92 days is one call");
  assert.equal(salesChunks("2026-07-01", "2026-10-01").length, 2);
});

test("라클 GA rows sit beside 마이인's: 구매 전 유입 only, kept apart per video and in total, 프로필 링크 by month, bad codes 미매핑", () => {
  const lk = (d, src, cnt, orders, net, cmp = "jindan_report") => ({ ...row("l", d, src, cnt, orders, net, cmp), lk: true });
  const s = videoSales([
    row("l", "2026-10-29", "youtube", "AbCdEfGhIjK", 1, 63000), row("f", "2026-10-29", "youtube", "AbCdEfGhIjK", 1, 63000),
    lk("2026-08-03", "youtube", "AbCdEfGhIjK", 2, 196000), lk("2026-08-04", "youtube", "FUW8kIbQC4", 1, 98000),
    lk("2026-08-05", "youtube", "profile_link", 1, 59000, "diagnostic_report"), row("l", "2026-11-02", "youtube", "profile_link", 1, 89000, "sales"),
    lk("2026-08-05", "youtube", "(not set)", 1, 59000, "(referral)"), lk("2026-08-06", "(direct)", "(not set)", 3, 177000, "(direct)"),
  ], maps);
  const video = s.videos[0], t = s.totals;
  assert.deepEqual([video.money.l, video.lk, video.money.f], [{ orders: 3, net: 259000 }, { orders: 2, net: 196000 }, { orders: 1, net: 63000 }], "GA adds to 구매 전 유입 only");
  assert.deepEqual(t.lk.l, { orders: 5, net: 412000 }, "the 라클 part of YouTube money; (direct) is not YouTube");
  assert.deepEqual(t.lk.f, { orders: 0, net: 0 });
  assert.deepEqual(s.unmapped.map((x) => [x.cnt, x.lk]), [["FUW8kIbQC4", true]]);
  assert.deepEqual(s.profileMonths, [{ month: "2026-08", myin: { orders: 0, net: 0 }, lk: { orders: 1, net: 59000 } }, { month: "2026-11", myin: { orders: 1, net: 89000 }, lk: { orders: 0, net: 0 } }]);
  assert.equal(t.youtube.l.net, t.video.l.net + t.conflict.l.net + t.unmapped.l.net + t.profile.l.net + t.nonVideo.l.net);
  assert.equal(s.nonVideo[0].cnt, "(not set)");
});

test("the server adds the 라클 table's rows, keeps them when MYIN fails, and 전체 보기 starts 2026-06-01", () => {
  const server = read("lib/server/myin-sales.ts");
  assert.match(server, /from\("os_liveklass_ga_sales"\)/);
  assert.match(server, /if \(lk\.length\) return \{/);
  assert.match(read("lib/performance-period.ts"), /ALL_FROM = "2026-06-01"/);
  assert.match(read("components/content-performance-dashboard.tsx"), /to >= SALES_FROM/, "before any sales day the 영상별 tab shows 「—」, not 0");
});
