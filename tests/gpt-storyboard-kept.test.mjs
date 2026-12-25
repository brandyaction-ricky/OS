import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import crypto from "node:crypto";
import vm from "node:vm";
import test from "node:test";
import ts from "typescript";
import * as zod from "zod";
import * as gptDraft from "../lib/youtube-process/gpt-draft.ts";

// 2026-12-25: GPT wrote a storyboard, Unsplash's hourly limit ran out while its photos were looked up, and the paid answer was thrown away;
// pressing again paid for another. Now the answer and the photos found stay on the job, and the next press looks up only the rest.
class ApiError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }
const owner = "11111111-1111-4111-8111-111111111111", project = "22222222-2222-4222-8222-222222222222", run = "33333333-3333-4333-8333-333333333333";
const load = (path, modules) => {
  const compiled = { exports: {} };
  vm.runInNewContext(ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { module: compiled, exports: compiled.exports, require: (name) => modules[name] ?? {}, process: { env: { OPENAI_API_KEY: "test-not-a-key" } }, console: { error() {} } });
  return compiled.exports;
};
const plain = (value) => JSON.parse(JSON.stringify(value));
const answer = (...queries) => JSON.stringify({ result: { assets: queries.map((query, i) => ({ file: `p${i}.jpg`, query })) } });

/** open(query) says what the photo sites do: "photo", "none", or "closed" (the hourly limit). */
function harness(answers) {
  const rows = new Map(), calls = { gpt: [], looked: [], saved: [] }, scheduled = [];
  const site = { open: () => "photo" }, words = { at: "2026-12-25T00:00:00Z" };
  const db = () => ({ from() {
    const filters = []; let write, insert, last = false;
    const value = (row, key) => key.startsWith("metadata->>") ? row.metadata[key.slice(11)] : row[key];
    const found = () => { const list = [...rows.values()].filter((row) => filters.every((fits) => fits(row))); return last ? list.reverse() : list; };
    const q = { select: () => q, limit: () => q, neq: () => q, order(_key, how) { last = how?.ascending === false; return q; },
      eq(key, want) { filters.push((row) => value(row, key) === want); return q; }, is(key, want) { return q.eq(key, want); },
      in(key, list) { filters.push((row) => list.includes(value(row, key))); return q; }, update(row) { write = row; return q; }, insert(row) { insert = row; return q; },
      async maybeSingle() { const row = insert ? { version: 1, archived_at: null, ...insert } : found()[0]; if (!row) return { data: null, error: null };
        const next = write ? { ...row, ...write, version: row.version + 1 } : row; rows.set(next.id, plain(next)); return { data: plain(next), error: null }; },
      then(done) { return Promise.resolve(done({ data: plain(found()), error: null })); } };
    return q;
  } });
  const common = { "@/lib/http": { ApiError }, "@/lib/supabase/server": { createServiceSupabase: db } };
  const jobs = load("../lib/server/youtube-ai-jobs.ts", { ...common, "node:crypto": crypto, zod, "@/lib/youtube-process/stages": { SLOTS: ["A", "B", "C"] },
    "./image-creatives": { imageJobRequestSchema: zod.z.any(), renderTarget: zod.z.string() }, "./youtube-process-card-job": { cardFormatsSchema: zod.z.any() },
    "./content-pipeline": { readPipeline: async () => ({ source: { id: project, owner_id: owner, title: "샘플", record_type: "x", metadata: {} }, writing: {} }) },
    "./youtube-process-ai": { isYoutubeV1: () => false, v1Stages: () => ({ project: { yp: { topic: {} } } }) }, "./channel-canon": { channelContext: async () => null }, "./diagram-catalog": { readDiagramCatalog: async () => [] },
    "@/lib/diagram-catalog": { diagramCatalogTypes: () => [] }, "@/lib/myin-script": { myinCleanScript: (text) => text }, "@/lib/web-short-storyboard": { webShortSpoken: () => "" },
    "./myin-run": { myinRunWithWords: async () => ({ record: { id: run, stage: "words_ready" }, run: { renderer: "web", layout: "short", sourceId: project, words: { ...words, durationSeconds: 30 } }, words: [], markdown: "", title: "샘플" }),
      myinRecyclePhotos: async () => [{ file: "long.jpg", url: "https://long", source: "롱폼", license: "" }], saveMyinStoryboard: async (_db, _record, _run, board) => { calls.saved.push(board); } },
    "./myin-photo-candidates": { myinPhotoForQuery: async (query) => { calls.looked.push(query); const does = site.open(query);
      if (does === "closed") throw new ApiError(503, "MYIN_PHOTO_SITE", "사진 사이트 Unsplash의 1시간 한도 50번을 다 썼어요.");
      return does === "none" ? null : { url: `https://photo/${query}`, source: "작가", license: "Unsplash 라이선스" }; } },
    "./myin-storyboard-job": { MYIN_CARD_DOCS: [], SHORT_CARD_DOCS: [], WEB_SHORT_CARD_DOCS: [], myinStoryboardInputKey: (id, at, note) => crypto.createHash("sha256").update(id + at + note).digest("hex"), webShortCard: () => "카드",
      recyclePhotoIssues: (assets, photos) => assets.filter((a) => !photos.some((p) => p.url === a.url)).map((a) => `${a.file}: 찾은 사진이 아니에요`),
      checkWebShortResult: (result) => ({ storyboard: { scenes: [] }, assets: result.assets, reasons: [], fuzzy: [], notes: [] }) },
  });
  const gpt = load("../lib/server/youtube-gpt-jobs.ts", { ...common, "next/server": { after: (work) => scheduled.push(work) }, "@/lib/youtube-process/gpt-draft": gptDraft, "./youtube-ai-jobs": jobs,
    "./youtube-process-ai": { displayName: async () => "PD" }, "./openai-credit": { creditTier: async () => "precise" },
    "./content-model": { generateContentText: async (request) => { calls.gpt.push(request.prompt); return answers.shift(); } } });
  /** One press of the button, run to its end. */
  const press = async () => { const job = await gpt.requestGptStoryboard(project, owner); await scheduled.pop()(); return rows.get(job.id); };
  return { press, jobs, calls, site, words };
}

test("the storyboard GPT wrote is kept when a photo site stops, and the next press looks up only the missing photos", async () => {
  const h = harness([answer("coffee", "office", "rain"), answer("other")]);
  h.site.open = (query) => query === "coffee" ? "photo" : "closed";
  const stopped = await h.press();
  assert.equal(stopped.status, "blocked");
  assert.match(stopped.metadata.failReason, /한도 50번을 다 썼어요\. 써 둔 기획표는 보관했어요\. 다시 누르면 남은 사진만 찾아요/);
  assert.equal(h.jobs.publicStaffJob(stopped).kept, true, "the button can say it");

  h.calls.looked = [];
  h.site.open = (query) => query === "office" ? "photo" : "closed";
  const again = await h.press();
  assert.equal(again.status, "blocked");
  assert.deepEqual(h.calls.looked, ["office", "rain"], "the photo already found is not asked again");

  h.calls.looked = [];
  h.site.open = () => "photo";
  const done = await h.press();
  assert.equal(done.status, "done");
  assert.deepEqual(h.calls.looked, ["rain"]);
  assert.deepEqual(plain(h.calls.saved[0].assets.map((a) => [a.file, a.url])), [["p0.jpg", "https://photo/coffee"], ["p1.jpg", "https://photo/office"], ["p2.jpg", "https://photo/rain"]]);
  assert.equal(h.calls.gpt.length, 1, "GPT was paid for once");
  assert.equal(done.metadata.kept, undefined);
});

test("a kept storyboard whose photo does not exist goes back to GPT once, with that problem; photos found are not looked up again", async () => {
  const h = harness([answer("coffee", "unicorn office"), answer("coffee", "office")]);
  h.site.open = (query) => query === "coffee" ? "photo" : "closed";
  await h.press();
  h.calls.looked = [];
  h.site.open = (query) => query === "unicorn office" ? "none" : "photo";
  const done = await h.press();
  assert.equal(done.status, "done");
  assert.equal(h.calls.gpt.length, 2);
  assert.match(h.calls.gpt[1], /「unicorn office」로 사진을 찾지 못했어요/);
  assert.deepEqual(h.calls.looked, ["unicorn office", "office"]);
});

test("new words of the video (a voice made again) need a new storyboard; the same search words are looked up once", async () => {
  const h = harness([answer("coffee"), answer("office", "office")]);
  h.site.open = () => "closed";
  await h.press();
  h.words.at = "2026-12-26T00:00:00Z"; h.calls.looked = [];
  h.site.open = () => "photo";
  assert.equal((await h.press()).status, "done");
  assert.equal(h.calls.gpt.length, 2);
  assert.deepEqual(h.calls.looked, ["office"]);
});
