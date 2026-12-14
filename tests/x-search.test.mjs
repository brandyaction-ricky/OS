import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { bundleWords, X_BUNDLES, xPostUrl, xSearchUrl } from "../lib/youtube-process/x-search.ts";

test("the X search address carries the words, 좋아요 하한, 기간 and language with X's own operators", () => {
  const url = new URL(xSearchUrl({ words: bundleWords(X_BUNDLES[1], "en"), days: 7, minLikes: 1000, lang: "en", sort: "top", today: new Date("2026-12-14T12:00:00Z") }));
  assert.equal(url.origin + url.pathname, "https://x.com/search");
  assert.equal(url.searchParams.get("q"), "(career OR \"quit my job\") min_faves:1000 since:2026-12-07 lang:en");
  assert.equal(url.searchParams.get("f"), "top");
  const plain = new URL(xSearchUrl({ words: "퇴사", days: 30, minLikes: 0, lang: "all", sort: "live", today: new Date("2026-12-14T12:00:00Z") }));
  assert.equal(plain.searchParams.get("q"), "퇴사 since:2026-11-14");
  assert.equal(plain.searchParams.get("f"), "live");
});

test("only an X post address is taken as the 근거 link", () => {
  assert.deepEqual(xPostUrl("https://twitter.com/someone_1/status/1866000000000000001?s=20"), { url: "https://x.com/someone_1/status/1866000000000000001", author: "@someone_1" });
  assert.equal(xPostUrl("https://x.com/search?q=ai"), null);
  assert.equal(xPostUrl("https://evil.example/x.com/a/status/123456"), null);
});

test("the tab only opens X in the staff member's browser: no server call, no stored X login", () => {
  const screen = readFileSync(new URL("../components/youtube-process-x-search.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(screen, /apiRequest|fetch\(/);
  assert.match(screen, /target="_blank" rel="noreferrer"/);
});
