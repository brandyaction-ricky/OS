import assert from "node:assert/strict";
import crypto from "node:crypto";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import * as zod from "zod";
import * as formats from "../lib/cardnews/formats.ts";
import * as production from "../lib/cardnews/production.ts";
import * as confirm from "../lib/youtube-process/confirm.ts";
import * as project from "../lib/youtube-process/project.ts";

// 카드뉴스 초안 (설계서 2026-10-30 §4-2): the job card is written from the format list, and nothing over a limit is saved.
class ApiError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }
const source = await readFile(new URL("../lib/server/youtube-process-card-job.ts", import.meta.url), "utf8");
let stored = { id: "cards", version: 1, data: { source: { kind: "none", title: "", text: "", at: "" }, focus: "", drafts: [], picked: "" } };
let conflicts = 0;
const modules = { "@/lib/cardnews/production": production, "node:crypto": crypto, zod, "@/lib/http": { ApiError }, "@/lib/cardnews/formats": formats, "@/lib/youtube-process/confirm": confirm, "@/lib/youtube-process/project": project,
  "./youtube-process-stages": {
    readStages: async () => ({ cards: structuredClone(stored) }),
    writeStage: async (_supabase, _owner, _team, _project, kind, current, data) => {
      assert.equal(kind, "cards");
      if (conflicts) { conflicts--; throw new ApiError(409, "RECORD_VERSION_CONFLICT", "conflict"); }
      stored = { id: current.id, version: current.version + 1, data };
      return { id: current.id, version: stored.version };
    },
  } };
const compiled = { exports: {} };
runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
  { module: compiled, exports: compiled.exports, require: (name) => modules[name] });
const job = compiled.exports;

const quote = (text = "버티는 힘이 약한 게 아니라 버틸 이유가 안 보이는 거예요") => ({ format: "quote", caption: "이유가 보이면 덜 지쳐요.", hashtags: ["#직장인", "커리어", "번아웃"],
  slides: [{ type: "cover", fields: { head: "월요일이 유난히 무거운 이유" } }, ...[1, 2, 3, 4].map(n => ({ type: "line", fields: { text: `${text} ${n}` } })),
    { type: "end", fields: { line: "저장해 두고 다시 봐요", action: "프로필에서 보기" } }] });

test("the format text comes from the format list, field by field", () => {
  const text = job.cardFormatSpec(["list", "myth"]);
  for (const id of ["list", "myth"]) for (const spec of formats.CARD_FORMATS[id].slides) for (const field of spec.fields)
    assert.ok(text.includes(`${field.key}(${field.label}, ${field.max}자까지`), `${id}.${spec.type}.${field.key}`);
  assert.match(text, /format: "list"/); assert.doesNotMatch(text, /format: "quote"/);
});

test("the GPT brief uses the art direction for the selected type only", () => {
  const card = job.cardJobCard({ project: { title: "주제", yp: { topic: { target: "독자", note: "" } } },
    cards: { source: { kind: "none", title: "", text: "" }, focus: "", production: {
      title: "주제", format: "compare", memo: "", detail: "", direction: "",
      styleNotes: { information: "정보형 전용 요청", explanation: "같은 사례의 전후를 좌우로 배치" },
    } }, formats: ["compare"], canon: null, voice: [], leaseMinutes: 30 });
  assert.match(card, /"visualDirection": "같은 사례의 전후를 좌우로 배치"/);
  assert.doesNotMatch(card, /정보형 전용 요청/);
});

test("the card lists the 정본 by doc_id (GPT pastes it in from there) and the source as data", () => {
  const card = job.cardJobCard({ project: { title: "주제", yp: { topic: { target: "3년 차", note: "" } } }, cards: { source: { kind: "threads", title: "글", text: "원문" }, focus: "" },
    formats: ["quote"], canon: { id: "11111111-2222-4333-8444-555555555555" }, voice: [], leaseMinutes: 30 });
  assert.match(card, /doc_id: 11111111-2222-4333-8444-555555555555/);
  assert.match(card, /"text": "원문"/);
  assert.match(card, /무료 진단/);
  assert.doesNotMatch(card, /웹툰형 — 이야기로/);
  const toon = job.cardJobCard({ project: { title: "주제", yp: { topic: { target: "3년 차", note: "" } } }, cards: { source: { kind: "threads", title: "글", text: "원문" }, focus: "" },
    formats: ["webtoon"], canon: null, voice: [], leaseMinutes: 30 });
  for (const rule of [/급하게 넣지 않습니다/, /오그라들지 않게/, /클리셰를 적극적으로/, /처음 보는 사람 눈으로/]) assert.match(toon, rule);
  assert.match(toon, /않습니다\.\n\n## 웹툰형 — 이야기로 씁니다\n- [^]*않기\)\.\n\n## 먼저 끝까지/);
  assert.match(card, /않습니다\.\n\n## 먼저 끝까지/);
  assert.equal(job.canonVersion("> **정본 묶음: v0.1 (2026-10-30).**", 4), "v0.1");
  assert.equal(job.canonVersion("정본 묶음 줄 없음", 4), "doc v4");
});

test("a field over its limit, a missing format or an unknown field comes back with every problem", () => {
  const long = quote("가".repeat(60));
  assert.throws(() => job.checkCardResult({ recommend: { formats: ["quote"], why: "" }, drafts: [long] }, ["quote"]),
    (error) => error.status === 422 && /넘쳐요/.test(error.message) && (error.message.match(/넘쳐요/g) ?? []).length === 4);
  assert.throws(() => job.checkCardResult({ recommend: { formats: [], why: "" }, drafts: [quote()] }, ["quote", "list"]), (error) => error.status === 422 && /정리형\(list\)/.test(error.message));
  const extra = quote(); extra.slides[0].fields.emoji = "x";
  assert.throws(() => job.checkCardResult({ recommend: { formats: [], why: "" }, drafts: [extra] }, ["quote"]), (error) => /없는 칸 "emoji"/.test(error.message));
  const ok = job.checkCardResult({ recommend: { formats: ["quote", "nope", "quote"], why: " 짧은 문장 " }, drafts: [quote()] }, ["quote"]);
  assert.deepEqual(JSON.parse(JSON.stringify(ok.recommend)), { formats: ["quote"], why: "짧은 문장" });
  assert.deepEqual([...ok.drafts[0].hashtags], ["직장인", "커리어", "번아웃"]);
});

test("new drafts are added beside the others, the PD keeps the choice, and at most 12 stay", async () => {
  const author = { by: "리키", model: "gpt-6.1-sol", jobId: "job", canon: "v0.1" };
  const result = job.checkCardResult({ recommend: { formats: ["quote"], why: "" }, drafts: [quote()] }, ["quote"]);
  conflicts = 1;
  const saved = await job.saveCardDrafts(null, "owner", "", {}, result, author);
  assert.equal(stored.data.drafts.length, 1);
  assert.equal(stored.data.picked, "");
  assert.equal(saved.picked, "");
  const picked = stored.data.drafts[0].id;
  stored.data.picked = picked;
  const retried = await job.saveCardDrafts(null, "owner", "", {}, result, author);
  assert.equal(retried.picked, picked);
  assert.equal(stored.data.drafts.length, 1);
  assert.equal(stored.data.drafts[0].ai.sig, formats.cardSignature(result.drafts[0]));
  assert.equal(stored.data.drafts[0].ai.canon, "v0.1");
  // A PD-made draft and the picked one survive; the oldest unpicked AI drafts make room.
  const mine = { ...formats.emptyCardDraft("list", "mine", "PD", "t"), at: "t" };
  stored.data.drafts = [stored.data.drafts[0], mine, ...Array.from({ length: 10 }, (_, n) => ({ ...stored.data.drafts[0], id: `old${n}` }))];
  await job.saveCardDrafts(null, "owner", "", {}, result, { ...author, jobId: "another" });
  const ids = stored.data.drafts.map(draft => draft.id);
  assert.equal(ids.length, 12);
  assert.ok(ids.includes(picked) && stored.data.picked === picked && ids.includes("mine") && !ids.includes("old0"));
});

test("AI submissions reject a repeated body card", () => {
  const draft = quote();
  draft.slides[2] = structuredClone(draft.slides[1]);
  assert.throws(() => job.checkCardResult({ recommend: { formats: [], why: "" }, drafts: [draft] }, ["quote"]), /원고가 앞 장과 같아요/);
});

test("information scenes retain their cast and reject copied or missing actions", () => {
  const draft = quote();
  draft.slides.forEach((slide, i) => {
    slide.scene = { kind: "character", character: formats.GUIDE_CAST[i], action: "행동 예시 " + i };
  });
  const result = { recommend: { formats: [], why: "" }, drafts: [draft] };
  assert.equal(job.checkCardResult(result, ["quote"]).drafts[0].slides[2].scene.character, formats.GUIDE_CAST[2]);
  draft.slides[3].scene.action = draft.slides[2].scene.action;
  assert.throws(() => job.checkCardResult(result, ["quote"]), /그림 설명이 앞 장과 같습니다/);
  delete draft.slides[3].scene;
  assert.throws(() => job.checkCardResult(result, ["quote"]), /관찰 가능한 행동/);
});

test("a first single production outline opens for editing without confirming it", async () => {
  stored.data = { ...stored.data, drafts: [], picked: "" };
  const result = job.checkCardResult({ recommend: { formats: ["quote"], why: "" }, drafts: [quote()] }, ["quote"]);
  const author = { production: { format: "quote", title: "질문", memo: "", direction: "", detail: "" },
    by: "PD", model: "test", canon: "v1", jobId: "first-outline" };
  const saved = await job.saveCardDrafts(null, "owner", "", {}, result, author);
  assert.equal(saved.picked, stored.data.drafts[0].id);
  assert.equal(stored.data.drafts[0].outline, true);
  assert.equal(stored.data.confirmed, undefined);
  await job.saveCardDrafts(null, "owner", "", {}, result, { ...author, jobId: "next-outline" });
  assert.equal(stored.data.picked, saved.picked);
});
