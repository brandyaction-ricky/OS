import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import { cardGrade, daysSince, stillCounting } from "../lib/archive-grade.ts";
import { readArchive, withArchiveNumbers } from "../lib/telegram-archive.ts";

// 인스타 카드 반응 수치 (개발 요청 2026-12-11): Business Discovery through the company's business account, with a fake Graph API.
class ApiError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }
function reach(answer) {
  const calls = [], compiled = { exports: {} };
  const fetch = async (url) => { const u = new URL(url); calls.push(u); const body = answer(u, calls.length); return { ok: !body.error, status: body.error ? 400 : 200, json: async () => body }; };
  runInNewContext(ts.transpileModule(readFileSync(new URL("../lib/server/instagram-reach.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { module: compiled, exports: compiled.exports, require: (name) => ({ "@/lib/http": { ApiError } })[name], console: { warn() {} }, fetch, URL, URLSearchParams, AbortSignal, Set, Map, Promise,
      process: { env: { INSTAGRAM_DISCOVERY_TOKEN: "t", INSTAGRAM_DISCOVERY_USER_ID: "17841400000000000" } } });
  return { api: compiled.exports, calls };
}
const post = (code, views, likes, comments) => ({ permalink: `https://www.instagram.com/reel/${code}/`, ...(views ? { view_count: views } : {}), like_count: likes, comments_count: comments });

test("a post's short code from every address shape", () => {
  const { api } = reach(() => ({}));
  assert.equal(api.instagramCode("https://www.instagram.com/reel/DAbc123xyz/?igsh=1"), "DAbc123xyz");
  assert.equal(api.instagramCode("https://instagram.com/p/C9zz_-11/"), "C9zz_-11");
  assert.equal(api.instagramCode("https://www.instagram.com/someone/reel/DAbc123xyz/"), "DAbc123xyz");
  assert.equal(api.instagramCode("https://www.instagram.com/someone/"), "");
});

test("account from oEmbed, the post found on page 2, averages from the latest page", async () => {
  const { api, calls } = reach((u, n) => {
    if (u.pathname.endsWith("/instagram_oembed")) return { html: "<a>A post shared by 누군가 (@some.one)</a>" };
    return n === 2
      ? { business_discovery: { followers_count: 10000, media: { data: [post("A1aaaaa", 2000, 100, 5), post("A2aaaaa", 4000, 300, 9)], paging: { cursors: { after: "CUR" } } } } }
      : { business_discovery: { followers_count: 10000, media: { data: [post("DAbc123xyz", 50000, 900, 40)] } } };
  });
  assert.equal(api.instagramReady(), true);
  const facts = await api.instagramCardFacts("https://www.instagram.com/reel/DAbc123xyz/", "");
  assert.deepEqual({ ...facts }, { channel: "@some.one", followers: 10000, avgViews: 3000, avgLikes: 200, views: 50000, likes: 900, comments: 40 });
  assert.match(calls[1].searchParams.get("fields"), /business_discovery\.username\(some\.one\)\{followers_count,media\.limit\(50\)\{permalink,like_count,comments_count,view_count\}\}/);
  assert.match(calls[2].searchParams.get("fields"), /media\.limit\(50\)\.after\(CUR\)/, "the next page by its cursor");
  const grade = cardGrade({ platform: "Instagram", format: "숏폼", views: facts.views, likes: facts.likes, followers: facts.followers, avgViews: facts.avgViews, avgLikes: facts.avgLikes });
  assert.equal(grade.basis, "조회");
});

test("view_count refused: asked again without it, and the reel grades by likes", async () => {
  const { api, calls } = reach((u) => /view_count/.test(u.searchParams.get("fields") ?? "")
    ? { error: { code: 100, message: "(#100) Tried accessing nonexisting field (view_count)" } }
    : { business_discovery: { followers_count: 5000, media: { data: [post("Q1abcde", 0, 250, 3)] } } });
  const facts = await api.instagramCardFacts("https://www.instagram.com/reel/Q1zzzzz/", "@acct");
  assert.equal(calls.length, 2);
  assert.equal(facts.reachNote, "최근 게시물 200개 안에서 못 찾음", "another post");
  const found = await api.instagramCardFacts("https://www.instagram.com/reel/Q1abcde/", "acct", 1);
  assert.equal(found.views, null);
  assert.equal(cardGrade({ platform: "Instagram", format: "숏폼", views: "", likes: "250", followers: "5000", avgLikes: "250" }).basis, "좋아요");
});

test("a personal account leaves a reason; a hit limit leaves nothing so the daily run retries", async () => {
  const personal = reach(() => ({ error: { code: 110, message: "Cannot find User" } }));
  assert.deepEqual({ ...(await personal.api.instagramCardFacts("https://www.instagram.com/p/XYZ12/", "@private.one")) }, { channel: "@private.one", reachNote: "개인 계정이거나 비공개·없는 계정" });
  const limited = reach(() => ({ error: { code: 4, message: "Application request limit reached" } }));
  assert.deepEqual({ ...(await limited.api.instagramCardFacts("https://www.instagram.com/p/XYZ12/", "@a")) }, {});
  const unknown = reach(() => ({ error: { code: 100 } }));
  assert.match((await unknown.api.instagramCardFacts("https://www.instagram.com/p/XYZ12/", "")).reachNote, /계정 이름을 못 찾음/);
});

test("card header: comments, average likes, the reason line, and 「집계 중」 before day 7", () => {
  const card = "---\n링크: https://www.instagram.com/reel/A/\n플랫폼: Instagram\n올린 시각: 2026-12-01T05:00:00.000Z\n상태: 새로 들어옴\n---\n# 제목\n";
  const filled = withArchiveNumbers(card, { views: 900, likes: 30, comments: 4, followers: 1000, avgViews: 450, avgLikes: 20 }, "2026-12-02");
  const read = readArchive(filled);
  assert.deepEqual([read.views, read.likes, read.comments, read.followers, read.avgViews, read.avgLikes, read.checkedAt], ["900", "30", "4", "1000", "450", "20", "2026-12-02"]);
  assert.equal(withArchiveNumbers(filled, { views: 900, likes: 30 }, "2026-12-08").includes("반응 확인일: 2026-12-08"), true, "the same numbers still move the day");
  assert.equal(readArchive("---\n댓글수: 12\n수치 메모: 개인 계정이거나 비공개·없는 계정\n---\n").comments, "12", "the daily research's field name");
  assert.equal(daysSince("2026-12-01T23:00:00Z", "2026-12-08"), 7);
  assert.equal(stillCounting({ platform: "Instagram", at: read.at, checkedAt: "2026-12-02" }), true);
  assert.equal(stillCounting({ platform: "Instagram", at: read.at, checkedAt: "2026-12-08" }), false);
  assert.equal(stillCounting({ platform: "YouTube", at: read.at, checkedAt: "2026-12-02" }), false);
});
