import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";
import ts from "typescript";
import * as sources from "../lib/myin-photo-sources.ts";

// 2026-12-25: 7 shorts stood still with 「사진을 찾지 못했어요 — 다른 검색어로 써요」 while the photo sites were closed (Unsplash's hourly limit) or
// busy (Wikimedia, HTTP 200 with an error). A site that does not answer is asked again, then named; it is never "no photo".
class ApiError extends Error { constructor(status, code, message, details) { super(message); this.status = status; this.code = code; this.details = details; } }
const json = (body, init) => new Response(JSON.stringify(body), init);
const BUSY = () => json({ error: { code: "cirrussearch-too-busy-error", info: "Search is currently too busy." } });
const LIMIT = () => new Response("Rate Limit Exceeded", { status: 403, headers: { "x-ratelimit-limit": "50", "x-ratelimit-remaining": "0" } });
const WIKI = () => json({ query: { pages: { 1: { title: "File:A.jpg", index: 1, imageinfo: [{ thumburl: "https://thumb.wikimedia.org/a.jpg", url: "https://upload.wikimedia.org/a.jpg",
  descriptionurl: "https://commons.wikimedia.org/wiki/File:A.jpg", mime: "image/jpeg", width: 10, height: 10, extmetadata: { LicenseShortName: { value: "CC0" }, Artist: { value: "Lee" } } }] } } } });

function photos({ unsplash, wiki }) {
  const calls = { unsplash: 0, wiki: 0 };
  const source = readFileSync(new URL("../lib/server/myin-photo-candidates.ts", import.meta.url), "utf8");
  const modules = { "@/lib/http": { ApiError }, "@/lib/server/auth": {}, "@/lib/screen-stock": { screenLicenseOk: () => true }, "@/lib/server/myin-run": {},
    "@/lib/myin-photo-sources": { ...sources, askPhotoSite: (site, ask, waits) => sources.askPhotoSite(site, ask, waits, async () => {}) } };
  const exports = {};
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
    exports, require: (name) => { assert(name in modules, name); return modules[name]; }, process: { env: { UNSPLASH_ACCESS_KEY: "fixture" } }, URL, URLSearchParams, AbortSignal, console: { warn() {} },
    fetch: async (url) => url.startsWith("https://api.unsplash.com") ? unsplash(calls.unsplash++) : wiki(calls.wiki++) });
  return { api: exports, calls };
}
const NONE = () => json({ results: [] }), EMPTY = () => json({ batchcomplete: "" });

test("a busy Wikimedia search is asked again and its photo used", async () => {
  const { api, calls } = photos({ unsplash: NONE, wiki: (n) => n < 2 ? BUSY() : WIKI() });
  assert.equal((await api.myinPhotoForQuery("coffee shop")).url, "https://thumb.wikimedia.org/a.jpg");
  assert.deepEqual(calls, { unsplash: 1, wiki: 3 });
});

test("sites that stay closed stop the storyboard with their own reason, not 422 (GPT is not paid for other words)", async () => {
  const both = photos({ unsplash: LIMIT, wiki: BUSY });
  await assert.rejects(both.api.myinPhotoForQuery("coffee shop"), (error) => error.status === 503 && /Unsplash의 1시간 한도 50번을 다 썼어요.*1시간 뒤/.test(error.message));
  assert.equal(both.calls.unsplash, 1, "a used-up limit is not asked again");
  assert.equal(both.calls.wiki, 5);
  await assert.rejects(photos({ unsplash: NONE, wiki: BUSY }).api.myinPhotoForQuery("x"), /위키미디어가 지금 붐벼요.*5분 뒤/);
  await assert.rejects(photos({ unsplash: LIMIT, wiki: EMPTY }).api.myinPhotoForQuery("x"), /1시간 한도/, "Unsplash might have had it");
  await assert.rejects(photos({ unsplash: LIMIT, wiki: EMPTY }).api.myinUnsplashPhoto("x", "landscape"), /1시간 한도/, "「익숙한 화면」 as well");
  await assert.rejects(photos({ unsplash: NONE, wiki: BUSY }).api.myinCommonsPhoto("A.jpg"), /붐벼요/);
  const gpt = readFileSync(new URL("../lib/server/youtube-gpt-jobs.ts", import.meta.url), "utf8");
  assert.match(gpt, /error\.status === 422\) \{ issues = error\.message; continue; \} throw error;/, "only a 422 goes back to GPT");
});

test("a limit with a Wikimedia photo still gives the photo; truly nothing is still null", async () => {
  assert.ok(await photos({ unsplash: LIMIT, wiki: WIKI }).api.myinPhotoForQuery("x"));
  assert.equal(await photos({ unsplash: NONE, wiki: EMPTY }).api.myinPhotoForQuery("x"), null);
});

test("후보 찾기 names the site it could not look at, and why", async () => {
  const { missing, candidates } = await photos({ unsplash: LIMIT, wiki: BUSY }).api.findMyinPhotoCandidates("desk");
  assert.equal(candidates.length, 0);
  assert.deepEqual([...missing].sort(), ["Unsplash (1시간 한도 50번을 다 썼어요)", "위키미디어 (지금 붐벼요)"]);
});

test("a dropped connection is busy; a refused key is neither busy nor a limit", () => {
  assert.equal(sources.readPhotoSite("Unsplash", 0, undefined, "").problem.busy, true);
  assert.match(sources.readPhotoSite("Unsplash", 401, new Headers(), '{"errors":["OAuth error"]}').problem.short, /오류 401/);
  assert.match(sources.readPhotoSite("Unsplash", 429, new Headers(), "").problem.short, /한도를 다 썼어요/);
});

test("too many in one minute (Wikimedia 429) waits the seconds it names, or stops at once when a person is waiting", async () => {
  const many = () => new Response("You are making too many requests to the API.", { status: 429, headers: { "retry-after": "43" } });
  const run = async (waits) => { const slept = []; let n = 0;
    const read = await sources.askPhotoSite("위키미디어", async () => n++ ? WIKI() : many(), waits, async (ms) => { slept.push(ms); }); return { read, slept }; };
  const storyboard = await run([2_000, 16_000]);
  assert.ok("page" in storyboard.read); assert.deepEqual(storyboard.slept, [43_000]);
  const screen = await run([1_000, 2_500]);
  assert.match(screen.read.problem.short, /지금 붐벼요/); assert.deepEqual(screen.slept, []);
});

test("a storyboard's Wikimedia searches go one after another", async () => {
  let open = 0, most = 0;
  const { api } = photos({ unsplash: LIMIT, wiki: async () => { most = Math.max(most, ++open); await new Promise((done) => setTimeout(done, 2)); open--; return WIKI(); } });
  assert.equal((await Promise.all(["a", "b", "c", "d"].map((w) => api.myinPhotoForQuery(w)))).filter(Boolean).length, 4);
  assert.equal(most, 1);
});
