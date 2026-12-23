import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { bundleWords, headOf, isKorean, X_BUNDLES, xPostFacts, xPostUrl, xSearchUrl } from "../lib/youtube-process/x-search.ts";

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
  assert.deepEqual(xPostUrl("https://twitter.com/someone_1/status/1866000000000000001?s=20"), { url: "https://x.com/someone_1/status/1866000000000000001", author: "@someone_1", id: "1866000000000000001" });
  assert.equal(xPostUrl("https://x.com/search?q=ai"), null);
  assert.equal(xPostUrl("https://evil.example/x.com/a/status/123456"), null);
});

test("the search only opens X in the staff member's browser, and no X login or X API key is kept: a pasted post is read from X's public embed answer", () => {
  const screen = readFileSync(new URL("../components/youtube-process-x-search.tsx", import.meta.url), "utf8");
  const server = readFileSync(new URL("../lib/server/x-post.ts", import.meta.url), "utf8");
  assert.match(screen, /target="_blank" rel="noreferrer"/);
  assert.deepEqual([...server.matchAll(/https:\/\/[\w.]+/g)].map(m => m[0]), ["https://publish.x.com"]);
  assert.doesNotMatch(server, /process\.env|authorization/i);
});

// 직원 요청 2026-12-23. The first answer is X's own for the first post there is; the others keep its shape.
test("X's embed answer gives the words, their language and the day; links to pictures are left out", () => {
  const answer = (lang, words) => `<blockquote class="twitter-tweet"><p lang="${lang}" dir="ltr">${words}</p>&mdash; jack (@jack) <a href="https://x.com/jack/status/20?ref_src=twsrc%5Etfw">March 21, 2006</a></blockquote>\n\n`;
  assert.deepEqual(xPostFacts(answer("en", "just setting up my twttr"), "20"), { text: "just setting up my twttr", lang: "en", date: "" });
  // 1866000000000000001 was made 2024-12-09 06:12 UTC; the day is the Korean one.
  assert.deepEqual(xPostFacts(answer("ja", '一行目 &amp; &#39;二&#39;<br><br>三行目 <a href="https://t.co/Ab1">https://t.co/Ab1</a> <a href="https://t.co/x">pic.twitter.com/Zz9</a>'), "1866000000000000001"),
    { text: "一行目 & '二'\n三行目", lang: "ja", date: "2024-12-09" });
  assert.equal(xPostFacts(answer("zxx", '<a href="https://t.co/x">https://t.co/x</a>'), "1866000000000000001").text, "");
  assert.equal(xPostFacts("<html>no post</html>", "1866000000000000001").text, "");
});

test("a Korean post stays as written, another language is translated, and the head ends on a sentence", () => {
  assert.equal(isKorean("퇴사하고 AI로 월 500 벌기"), true);
  assert.equal(isKorean("I quit my job 진짜"), false);
  assert.equal(isKorean("仕事を辞めた"), false);
  assert.equal(isKorean("🔥 100%"), true);
  assert.equal(headOf("짧은\n글"), "짧은 글");
  assert.equal(headOf(`${"가".repeat(120)}. ${"나".repeat(120)}`), `${"가".repeat(120)}.`);
  const long = headOf("다".repeat(300));
  assert.equal(long.length, 200); assert.ok(long.endsWith("…"));
});
