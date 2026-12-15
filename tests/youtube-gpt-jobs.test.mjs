import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import * as gptDraft from "../lib/youtube-process/gpt-draft.ts";
import * as canonTrace from "../lib/youtube-process/canon-trace.ts";

// GPT 초안 (owner 2026-10-29, ③): the OS does a staff-AI job card with the company's GPT credit — the card's documents pasted in,
// one retry with the OS's format problems, and the job failed (not left hanging) when GPT cannot meet the format.
class ApiError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }
const source = await readFile(new URL("../lib/server/youtube-gpt-jobs.ts", import.meta.url), "utf8");

function load({ answers, complete, task, onPhase = () => {}, docText = "정본 본문" }) {
  const calls = { prompts: [], completed: [], failed: [], phases: [] };
  const docs = [{ id: "11111111-2222-3333-4444-555555555555", title: "발행 키트 정본", current_version: 2, content_md: docText }];
  const supabase = { from: () => ({ select: () => ({ in: (_col, ids) => ({ neq: async () => ({ data: docs.filter((doc) => ids.includes(doc.id)) }) }) }) }) };
  const modules = {
    "next/server": { after: () => undefined }, "@/lib/http": { ApiError }, "@/lib/supabase/server": { createServiceSupabase: () => supabase },
    "@/lib/youtube-process/gpt-draft": gptDraft, "@/lib/youtube-process/canon-trace": canonTrace, "./openai-credit": { creditTier: async () => "precise" }, "./youtube-process-ai": { displayName: async () => "PD" },
    "./youtube-process-stages": { readStages: async () => ({}) },
    "./content-model": { generateContentText: async (request) => { calls.prompts.push(request); return answers.shift(); } },
    "./youtube-ai-jobs": {
      staffJobRequestSchema: { parse: (value) => value },
      cardJobPhase: async (_agent, _id, _lease, phase) => { calls.phases.push(phase); onPhase(phase); },
      claimStaffJob: async (agent, jobId, byGpt) => { calls.agent = agent; assert.equal(byGpt, true, "GPT takes its own jobs only"); return { task, jobId, lease: "lease-1", instructions: "## 먼저 끝까지 열 문서 (doc_id로 엽니다)\n- 발행 키트 정본 (doc_id: 11111111-2222-3333-4444-555555555555)\nresult = { desc }" }; },
      completeStaffJob: async (_agent, input) => { calls.completed.push(input); return complete(input); },
      failStaffJob: async (_agent, input) => { calls.failed.push(input); return { closed: true }; },
      requestStaffJob: async () => ({ id: "job", status: "backlog" }),
    },
  };
  const compiled = { exports: {} };
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { module: compiled, exports: compiled.exports, require: (name) => modules[name], console });
  return { jobs: compiled.exports, calls };
}
const owner = { id: "owner", name: "PD", team: "" };

test("GPT gets the card's documents, answers once more with the OS's format problem, and completes as the job owner's AI", async () => {
  let tries = 0;
  const { jobs, calls } = load({
    answers: ["not json", JSON.stringify({ result: { desc: "설명란 v1" } }), JSON.stringify({ desc: "설명란 v2" })],
    complete: (input) => { tries++; if (tries === 1) throw new ApiError(422, "KIT_INVALID", "설명란 첫 줄이 비었어요"); return { done: true, desc: input.result.desc }; },
  });
  // first answer is not JSON → asked again; the second is wrapped in { result } and rejected by the save → asked again with that problem
  await assert.rejects(jobs.runGptJob("job-1", owner, "precise"), /형식을 맞추지 못했어요/);
  assert.equal(calls.prompts.length, 2, "two tries at most");
  assert.ok(calls.prompts[0].cachedPrefix.includes("=== [발행 키트 정본]") && calls.prompts[0].cachedPrefix.includes("정본 본문"), "the card's document is pasted in");
  assert.equal(calls.prompts[0].model, "gpt-6-astra");
  assert.equal(calls.prompts[0].effort, "high");
  assert.equal(calls.prompts[0].jsonSchema, undefined, "any one JSON object: the card describes its own result shape");
  assert.ok(calls.prompts[1].prompt.includes("JSON 객체 하나로만"), "the second try says what was wrong");
  assert.deepEqual(JSON.parse(JSON.stringify(calls.completed.map((input) => input.result))), [{ desc: "설명란 v1" }], "{ result: … } is unwrapped");
  assert.equal(calls.failed.length, 1, "a job GPT could not finish is failed so the screen shows 다시 만들기");
  assert.match(calls.failed[0].reason, /설명란 첫 줄이 비었어요/);

  const ok = load({ answers: [JSON.stringify({ desc: "설명란" })], complete: (input) => ({ done: true, desc: input.result.desc }) });
  assert.deepEqual(await ok.jobs.runGptJob("job-2", owner, "saving"), { done: true, desc: "설명란" });
  assert.equal(ok.calls.prompts[0].model, "gpt-6.1-sol");
  assert.equal(ok.calls.failed.length, 0);
});

test("a storyboard gets room to finish a long video: 48k, medium effort, inside the route's 800 s; other jobs keep 32k", async () => {
  // 12-15: a 92-paragraph storyboard at high effort ran past 32k twice and came back unfinished.
  const board = load({ task: "storyboard", answers: ["{}"], complete: () => ({ done: true }) });
  await board.jobs.runGptJob("job", owner, "precise");
  assert.deepEqual([board.calls.prompts[0].maxTokens, board.calls.prompts[0].effort, board.calls.prompts[0].timeoutMs], [48_000, "medium", 720_000]);
  const card = load({ task: "card", answers: ["{}"], complete: () => ({ done: true }) });
  await card.jobs.runGptJob("job", owner, "precise");
  assert.deepEqual([card.calls.prompts[0].maxTokens, card.calls.prompts[0].effort], [32_000, "high"]);
});

test("card jobs record progress and a cancelled lease prevents saving a late answer", async () => {
  const options = { task: "card", answers: ["{}"], complete: () => ({ done: true }) };
  const first = load(options);
  await first.jobs.runGptJob("job", owner, "precise");
  assert.deepEqual(first.calls.phases, ["card_writing", "card_checking"]);
  const stopped = load({ ...options, answers: ["{}"], onPhase: phase => {
    if (phase === "card_checking") throw new ApiError(409, "LEASE_LOST", "작업 취소");
  } });
  await assert.rejects(stopped.jobs.runGptJob("job", owner, "precise"), /취소/);
  assert.equal(stopped.calls.completed.length, 0);
});

test("only the derivative tasks and the 카드뉴스 draft take GPT, and a draft says whose it is", () => {
  assert.deepEqual([...gptDraft.GPT_DRAFT_TASKS], ["kit", "column", "short-topics", "short-formula", "short-script", "short", "card", "short-recycle"]);
  assert.deepEqual([...gptDraft.GPT_AUTO_TASKS], ["kit", "column", "short-topics"], "숏폼 대본 waits for the PD's topic and formula");
  assert.equal(gptDraft.isGptTask("script"), false, "the 원고 stays with the staff AI (원고 공정 정본 §12-1)");
  assert.equal(gptDraft.draftTag("유쓰", "gpt-6-astra"), "GPT 초안 · GPT-6 Astra");
  assert.equal(gptDraft.draftTag("유쓰", "claude-opus-5-5"), "AI 초안 · 유쓰");
});

test("제작 GPT는 수령한 정본 버전만 열고 중간에 바뀐 문서는 다시 요청한다", async () => {
  const { jobs } = load({ answers: [], complete: () => ({}) });
  const ref = { id: "11111111-2222-3333-4444-555555555555", title: "발행 키트 정본", version: 2 };
  assert.match(await jobs.cardDocs("별도 지시 없음", [ref]), /정본 본문/);
  assert.equal(await jobs.cardDocs(`추가 자료 (doc_id: ${ref.id})`, []), "");
  await assert.rejects(jobs.cardDocs("", [{ ...ref, version: 1 }]), /정본이 바뀌었어요/);
});

test("ad AI stops before generation when it cannot read the complete canon", async () => {
  const h=load({answers:[],complete:()=>({}),task:"short",docText:"x".repeat(40_001)});
  await assert.rejects(h.jobs.runGptJob("job",owner,"saving"), /정본 전체/);
  assert.equal(h.calls.prompts.length,0); assert.equal(h.calls.failed.length,1);
  // Other tasks keep the 40,000-letter cut instead of stopping.
  const cut=load({answers:[JSON.stringify({desc:"d"})],complete:()=>({done:true}),task:"kit",docText:"x".repeat(40_000)+"§TAIL§"});
  await cut.jobs.runGptJob("job",owner,"saving");
  assert.ok(!cut.calls.prompts[0].cachedPrefix.includes("§TAIL§"));
});

test("an ad reads a long product canon by its overview and facts sections only", async () => {
  const md=["# 정밀 보고서 정본\n머리말","## 판 기록\n"+"판".repeat(30_000),"## 0. 한눈에 보기\n가격 68,000원","## 1. 상품 사실\n17개 장","## 2. 장 목차\n"+"목".repeat(30_000)].join("\n");
  const { jobs }=load({answers:[],complete:()=>({}),docText:md});
  const ref={id:"11111111-2222-3333-4444-555555555555",title:"정밀 보고서 정본",version:2,sections:canonTrace.PRODUCT_CANON_SECTIONS};
  const pasted=await jobs.cardDocs("",[ref],true);
  assert.ok(pasted.includes("머리말")&&pasted.includes("가격 68,000원")&&pasted.includes("17개 장"));
  assert.ok(!pasted.includes("판 기록")&&!pasted.includes("장 목차"),"how the report is built stays out");
  assert.ok(pasted.length<200);
  // A document without those headings is read whole.
  assert.equal(canonTrace.canonSections("# 채널\n## 0. 지금 볼 운영판\n규칙",canonTrace.PRODUCT_CANON_SECTIONS),"# 채널\n## 0. 지금 볼 운영판\n규칙");
});

test("the OS's GPT reads the shared documents a staff AI key reads (an ad's product canon) and writes none", async () => {
  const h=load({answers:[JSON.stringify({desc:"d"})],complete:()=>({done:true})});
  await h.jobs.runGptJob("job",owner,"saving");
  assert.deepEqual([...h.calls.agent.allowedStatuses],["team","review","reviewed","canonical"]);
  assert.deepEqual([...h.calls.agent.writableStatuses],[]);
});

// 업로드 뒤 저절로 (요청 11-25): after a longform's upload the 칼럼 goes public on MYIN and the 숏폼 5편 are made, with nothing made twice.
function loadFollow({ stages, myin = [], made = [], fail = new Set() }) {
  const calls = { myin, made, notices: [], requested: [] };
  let after;
  const modules = {
    "next/server": { after: (fn) => { after = fn; } }, "@/lib/http": { ApiError }, "@/lib/supabase/server": { createServiceSupabase: () => ({}) },
    "@/lib/youtube-process/gpt-draft": gptDraft, "@/lib/youtube-process/canon-trace": canonTrace, "./openai-credit": { creditTier: async () => "saving" }, "./youtube-process-ai": { displayName: async () => "PD" },
    "@/lib/seo-column": { columnEmptyPlaces: (html, fills, auto) => (html.match(/data-slot="([^"]+)"/g) ?? []).map((m) => m.slice(11, -1)).filter((slot) => !fills[slot] && !(slot === "hero" && auto.hero) && !(slot === "video" && auto.video)) },
    "./youtube-process-stages": {
      readStages: async () => stages,
      columnSite: async () => "myin",
      columnToMyin: async (_actor, id, input) => { calls.myin.push({ id, ...input }); return { stage: { version: input.expectedVersion + 1 } }; },
    },
    "./youtube-process": { getYoutubeProject: async (_actor, id) => ({ id }), notify: async (to, reason, id, key) => { calls.notices.push({ to, reason, id, key }); } },
    "./youtube-process-short-recycle": { makeShortFromRecycle: async (_actor, id, input) => { if (fail.has(input.itemId)) throw new Error("title too long"); calls.made.push({ id, ...input }); } },
    "./youtube-ai-jobs": { staffJobRequestSchema: { parse: (value) => value }, requestStaffJob: async (actor, input, gpt, auto) => { calls.requested.push({ ownerId: actor.ownerId, input, gpt, auto }); return { id: "job", status: "active" }; } },
  };
  const compiled = { exports: {} };
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { module: compiled, exports: compiled.exports, require: (name) => modules[name], console: { ...console, error: () => undefined }, process: { env: { OPENAI_API_KEY: "set" } } });
  return { jobs: compiled.exports, calls, after: () => after?.() };
}
const uploaded = (extra = {}) => ({ upload: { data: { run: { status: "done", follow: true, videoUrl: "https://www.youtube.com/watch?v=x" }, ...extra } }, make: { data: { thumbs: { A: { path: "t.png" } } } },
  column: { version: 3, data: { items: [{ id: "c1", html: '<figure class="ph hero" data-slot="hero"></figure><figure class="ph video" data-slot="video"></figure><figure class="ph" data-slot="1"></figure>', fills: { 1: { url: "https://a/b.jpg" } } }] } },
  shortTopics: { data: { recycle: { items: [{ id: "a" }, { id: "b" }, { id: "c" }] } } } });

test("after the upload the 칼럼 goes out and public by itself, unless a place stays empty or it was already sent", async () => {
  const ok = loadFollow({ stages: uploaded() });
  await ok.jobs.publishColumnAfterUpload("p1", owner);
  assert.deepEqual(ok.calls.myin.map((call) => [call.action, call.expectedVersion]), [["send", 3], ["publish", 4]], "sent as a draft, then made public on the version the send left");
  assert.deepEqual(JSON.parse(JSON.stringify(ok.calls.notices.map((notice) => [notice.to, notice.reason]))), [[["owner"], "ai_result"]], "the PD hears it once");

  const empty = uploaded(); empty.column.data.items[0].fills = {};
  const held = loadFollow({ stages: empty });
  await held.jobs.publishColumnAfterUpload("p1", owner);
  assert.equal(held.calls.myin.length, 0, "an empty image place keeps the 칼럼 back");
  assert.equal(held.calls.notices.length, 1, "and the PD is told");

  const sent = uploaded(); sent.column.data.items[0].myin = { status: "draft" };
  const before = uploaded(); before.upload.data.run.follow = undefined;
  for (const stages of [sent, before]) {
    const none = loadFollow({ stages });
    await none.jobs.publishColumnAfterUpload("p1", owner);
    assert.equal(none.calls.myin.length + none.calls.notices.length, 0, "a 칼럼 already sent, or an upload without 저절로, is left alone");
  }
});

test("after the upload the picked stretches become 숏폼 that start their voice; a refused one stays, nothing is made twice", async () => {
  const run = loadFollow({ stages: uploaded(), fail: new Set(["b"]) });
  await run.jobs.makeRecycleAfterUpload("p1", owner);
  assert.deepEqual(run.calls.made.map((call) => [call.itemId, call.start]), [["a", true], ["c", true]]);
  const again = uploaded(); again.shortTopics.data.recycle.items[0].made = { projectId: "s1" };
  const once = loadFollow({ stages: again });
  await once.jobs.makeRecycleAfterUpload("p1", owner);
  assert.equal(once.calls.made.length, 0, "the PD already made one: the rest are theirs");
});

test("the upload starts on GPT only what is missing, as the PD's own auto job", async () => {
  const fresh = uploaded(); fresh.shortTopics.data.recycle = undefined;
  const run = loadFollow({ stages: fresh });
  run.jobs.scheduleUploadFollowUps({ id: "p1", assigneeId: "pd" }, owner);
  await run.after();
  assert.deepEqual(run.calls.requested.map((call) => [call.ownerId, call.input.task, call.gpt.tier, call.auto]), [["pd", "short-recycle", "saving", true]], "the 칼럼 already there is not written again");
  assert.deepEqual(run.calls.myin.map((call) => call.action), ["send", "publish"]);
});
