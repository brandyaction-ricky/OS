import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import * as zod from "zod";
import * as rules from "../lib/edu-questions.ts";

// 교육 질문답변 (개발 요청 2026-12-22): EDU public questions → summaries in 회사 문서, never the learner's words or names.
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const item = (id, extra = {}) => ({ id, updatedAt: "2026-12-02T00:00:00+00:00", askedAt: "2026-12-01T20:00:00Z", lecture: "3주차 상세페이지", cohort: "7기", title: "첫 주문이 안 들어와요", hasImage: false,
  question: "스마트스토어를 연 지 세 달이 됐는데 아직 첫 주문이 하나도 안 들어와서 너무 답답합니다", thread: [{ from: "mentor", text: "상품 사진부터 바꿔 보세요" }], ...extra });
const summary = (extra = {}) => ({ title: "가게를 열고 석 달째 주문이 없을 때 무엇부터 볼까", situation: "온라인으로 물건을 파는 수강생이 몇 달째 판매가 없다.", asked: "무엇을 먼저 고칠지 물었다.", answer: "사진을 먼저 바꾼다.", names: [], ...extra });

test("name-like words and contacts are covered and the document asks for one look; a clean one does not", () => {
  const out = rules.coverNames(summary({ situation: "달빛공방을 하는 김민지 님이 hello@moon.kr 과 010-1234-5678로 문의를 받는다. 고객님과 마음씨 이야기.", names: ["달빛공방"] }));
  assert.equal(out.situation, "(가림)을 하는 (가림) 님이 (가림) 과 (가림)로 문의를 받는다. 고객님과 마음씨 이야기.");
  assert.equal(out.covered, true);
  const doc = rules.questionDocument(item("q1"), out);
  assert.ok(doc.tags.includes(rules.NAME_CHECK_TAG));
  assert.match(doc.content, /이름 확인 필요/);
  assert.doesNotMatch(rules.withNamesChecked(doc.content), /이름 확인 필요/);
  const clean = rules.questionDocument(item("q1"), rules.coverNames(summary({ names: ["달빛공방"] })));
  assert.deepEqual(clean.tags, ["교육 질문답변"]);
  assert.match(clean.content, /질문한 날: 2026-12-02/, "KST day");
  assert.equal(rules.documentChangedAt(clean.content), item("q1").updatedAt);
});

test("our own lesson tools stay readable, and the cohort is written once", () => {
  const out = rules.coverNames(summary({ answer: "어사이드에서 크롬 연동을 다시 누르고 코워크로 진행한다.", names: ["어사이드", "코워크", "aside"] }));
  assert.equal(out.answer, "어사이드에서 크롬 연동을 다시 누르고 코워크로 진행한다.");
  assert.equal(out.covered, false);
  const line = (lecture) => rules.questionDocument(item("q", { lecture }), out).content.match(/- 강의: (.*)/)[1];
  assert.equal(line("챌린지 · 7기 · 1주차"), "챌린지 · 7기 · 1주차");
  assert.equal(line("챌린지 · 1주차"), "챌린지 · 1주차 · 7기");
});

test("a summary that keeps the learner's sentence is refused; the mentor's words are ours", () => {
  assert.equal(rules.copiesLearner(item("q"), summary()), false);
  assert.equal(rules.copiesLearner(item("q"), summary({ situation: "스마트스토어를 연 지 세 달이 됐는데, 아직 첫 주문이 하나도 안 들어와서 답답하다." })), true);
  assert.equal(rules.copiesLearner(item("q", { question: "짧은 질문", thread: [{ from: "mentor", text: "상품 사진부터 바꾸고 상세페이지 첫 화면에 후기를 올려 두면 좋겠습니다" }] }),
    summary({ asked: "상품 사진부터 바꾸고 상세페이지 첫 화면에 후기를 올려 두면 좋겠습니다" })), false);
});

test("a run makes what is new or changed, trashes what is gone, and does not believe a list that collapsed", () => {
  const kept = [{ id: "d1", questionId: "q1", archived: false, changedAt: "2026-12-02T00:00:00+00:00" }, { id: "d2", questionId: "q2", archived: false, changedAt: "2026-12-01T00:00:00Z" },
    { id: "d3", questionId: "q3", archived: false, changedAt: "x" }, { id: "d4", questionId: "q4", archived: true, changedAt: "2026-01-01T00:00:00Z" }];
  const index = [{ id: "q1", updatedAt: "2026-12-02T00:00:00Z" }, { id: "q2", updatedAt: "2026-12-05T00:00:00Z" }, { id: "q4", updatedAt: "2026-12-05T00:00:00Z" }, { id: "q5", updatedAt: "2026-12-05T00:00:00Z" }];
  assert.deepEqual(rules.planImport(index, kept), { make: ["q2", "q5"], trash: ["d3"], doubtful: false });
  const many = Array.from({ length: 10 }, (_, n) => ({ id: `d${n}`, questionId: `q${n}`, archived: false, changedAt: "2026-12-05T00:00:00Z" }));
  assert.deepEqual(rules.planImport([], many), { make: [], trash: [], doubtful: true });
});

test("two days without a good run is told once a day, never before the first run", () => {
  const now = Date.parse("2026-12-22T00:00:00Z"), ago = (h) => new Date(now - h * 3_600_000).toISOString();
  assert.equal(rules.staleImport({}, now), false);
  assert.equal(rules.staleImport({ okAt: ago(40) }, now), false);
  assert.equal(rules.staleImport({ okAt: ago(50) }, now), true);
  assert.equal(rules.staleImport({ okAt: ago(90), warnedAt: ago(5) }, now), false);
});

// The server run, with EDU, the AI and the database stood in for.
class ApiError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }
function server({ questions, ai = () => summary(), docs = [], state } ) {
  const tables = { os_documents: docs, os_records: state ? [{ id: "a7c4e9d0-0000-4000-8000-000000000003", metadata: { state } }] : [], os_profiles: [{ id: "admin", is_active: true, role: "admin" }] };
  const told = [], trashed = [], prompts = [];
  const from = (table) => {
    let rows = tables[table], op = "select", payload;
    const run = () => {
      if (op === "insert") { const row = { id: `new-${tables[table].length}`, current_version: 1, ...payload }; tables[table].push(row); return { data: [row], error: null }; }
      if (op === "update") rows.forEach((row) => Object.assign(row, payload, { current_version: (row.current_version ?? 0) + 1 }));
      return { data: rows, error: null };
    };
    const one = () => { const { data, error } = run(); return Promise.resolve({ data: data[0] ? { ...data[0] } : null, error }); };
    const b = { select: () => b, order: () => b, limit: () => b, range: (a, z) => (rows = rows.slice(a, z + 1), b), eq: (k, v) => (rows = rows.filter((row) => row[k] === v), b), neq: (k, v) => (rows = rows.filter((row) => row[k] !== v), b),
      insert: (row) => (op = "insert", payload = row, b), update: (row) => (op = "update", payload = row, b), maybeSingle: one, then: (ok, no) => Promise.resolve(run()).then(ok, no) };
    return b;
  };
  const service = { from, rpc: async (name, args) => { assert.equal(name, "os_trash_edu_question"); trashed.push(args.p_document_id); tables.os_documents.find((doc) => doc.id === args.p_document_id).status = "archived"; return { error: null }; } };
  const modules = { zod, "@/lib/http": { ApiError }, "@/lib/config": { CLAUDE_SMART_MODEL: "claude-test" }, "@/lib/supabase/server": { createServiceSupabase: () => service }, "@/lib/edu-questions": rules,
    "./content-model": { generateContentText: async (input) => { prompts.push(input.prompt); return JSON.stringify(ai(input.prompt)); } }, "./content-locations": { contentLocations: async () => ({ folders: { eduQuestions: { path: "02_Wiki/인사이트/교육_질문답변" } } }) },
    "./development-comment-telegram": { sendToRooms: async (_token, rooms, text) => { told.push([rooms, text]); return 1; } } };
  const fetch = async (url) => {
    if (!questions) return { ok: false, status: 503, json: async () => ({ message: "x" }) };
    const ids = new URL(url).searchParams.get("ids")?.split(",");
    return { ok: true, status: 200, json: async () => ({ data: { items: ids ? questions.filter((row) => ids.includes(row.id)) : questions.map(({ id, updatedAt }) => ({ id, updatedAt })) } }) };
  };
  const exports = {};
  new Function("exports", "require", "process", "fetch", ts.transpileModule(read("lib/server/edu-questions.ts"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(
    exports, (name) => modules[name] ?? assert.fail(name), { env: { EDU_API_BASE: "https://edu.example", EDU_OS_LINKS_SECRET: "s".repeat(40), TELEGRAM_BOT_TOKEN: "t" } }, fetch);
  return { ...exports, tables, told, trashed, prompts };
}

test("new questions come in once, a later answer updates the same document, a deleted one goes to the trash", async () => {
  const questions = [item("q1"), item("q2")];
  const os = server({ questions });
  assert.deepEqual({ ...(await os.runDailyEduQuestions()), okAt: 0 }, { okAt: 0, added: 2, updated: 0, removed: 0, left: 0, skipped: {} });
  assert.ok(os.tables.os_documents.every((doc) => doc.status === "team" && doc.folder === "02_Wiki/인사이트/교육_질문답변" && doc.source === "edu_question"));
  assert.doesNotMatch(JSON.stringify(os.tables), /답답합니다/, "the learner's sentence is saved nowhere");
  assert.equal((await os.importEduQuestions("me")).added, 0);
  assert.equal(os.prompts.length, 2, "unchanged questions cost nothing");
  questions[0].updatedAt = "2026-12-09T00:00:00Z"; questions.pop();
  const again = await os.importEduQuestions("me");
  assert.deepEqual([again.added, again.updated, again.removed], [0, 1, 1]);
  assert.equal(os.tables.os_documents.length, 2);
  assert.equal((await os.eduQuestionStatus()).total, 1);
  assert.deepEqual(os.told, []);
});

test("a question with nothing in it is left out once, and documents made by older rules are made again", async () => {
  const questions = [item("q1"), item("q2", { title: "안 돼요", question: "안 돼요" })], old = (id) => ({ id: `d-${id}`, title: "x", source: "edu_question", source_ref: id, status: "team", current_version: 1, tags: [],
    content_md: `- 에듀에서 마지막으로 바뀐 시각: ${item(id).updatedAt}\n` });
  const os = server({ questions, docs: [old("q1"), old("q2")], ai: (prompt) => prompt.includes('"question":"안 돼요"') ? summary({ empty: true }) : summary({ empty: false }) });
  const first = await os.importEduQuestions("me");
  assert.deepEqual([first.added, first.updated, first.removed, first.left], [0, 1, 1, 0]);
  assert.deepEqual(os.trashed, ["d-q2"]);
  const status = await os.eduQuestionStatus();
  assert.deepEqual([status.total, status.empty, "skipped" in status], [1, 1, false]);
  await os.importEduQuestions("me");
  assert.equal(os.prompts.length, 2, "neither is read again");
  const fresh = server({ questions: [questions[1]], ai: () => summary({ empty: true }) });
  await fresh.importEduQuestions("me"); await fresh.importEduQuestions("me");
  assert.deepEqual([fresh.tables.os_documents.length, fresh.prompts.length], [0, 1]);
});

test("a failed run is told to the 업무방, keeps the last good time, and saves nothing copied", async () => {
  const down = server({ state: { okAt: "2026-12-20T00:00:00Z", added: 3 } });
  await assert.rejects(down.runDailyEduQuestions(), (error) => error.code === "EDU_503");
  assert.deepEqual(down.told[0][0], ["myin"]);
  const status = await down.eduQuestionStatus();
  assert.deepEqual([status.okAt, status.added, status.running], ["2026-12-20T00:00:00Z", 3, false]);
  assert.match(status.error, /에듀에서 질문을 읽지 못했어요/);

  const copied = server({ questions: [item("q1"), item("q2", { question: "다른 질문", title: "다른 제목" })], ai: () => summary({ situation: item("q").question }) });
  await assert.rejects(copied.importEduQuestions("me"), (error) => error.code === "EDU_QUESTIONS_PARTIAL" && /1건/.test(error.message));
  assert.deepEqual(copied.tables.os_documents.map((doc) => doc.source_ref), ["q2"]);
  assert.equal(copied.prompts.length, 3, "one more try for the copied one");
});

test("one run at a time; the daily run, the hourly look and the work orders are wired", async () => {
  await assert.rejects(server({ questions: [], state: { startedAt: new Date().toISOString() } }).importEduQuestions("me"), (error) => error.status === 409);
  const vercel = JSON.parse(read("vercel.json"));
  assert.ok(vercel.crons.some((row) => row.path === "/api/v1/content/edu-questions" && row.schedule === "30 19 * * *"));
  assert.equal(vercel.functions["app/api/v1/content/edu-questions/route.ts"].maxDuration, 300);
  assert.match(read("app/api/v1/content/channel-sync/route.ts"), /INVALID_CRON_SECRET[\s\S]*warnStaleEduQuestions\(\)[\s\S]*CHANNEL_SYNC_ENABLED/);
  assert.match(read("lib/server/youtube-stage-docs.ts"), /「02_Wiki\/인사이트\/교육_질문답변」 폴더에서 찾습니다.*되살려 쓰지 않고/);
});
