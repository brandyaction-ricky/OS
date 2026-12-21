import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import * as registry from "../lib/knowledge/registry.ts";

// 정본은 역할로 찾는다 (대표 2026-12-17): canons come from the role table by role, a channel's own 채널 정본 by the id on its card, and
// anything missing stops the card. lib/server/canon-roles.ts is run as written; only the database is a stand-in.
class ApiError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }
const load = async (file, modules) => {
  const compiled = { exports: {} };
  const source = await readFile(new URL(file, import.meta.url), "utf8");
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { module: compiled, exports: compiled.exports, require: (name) => modules[name] });
  return compiled.exports;
};
const roles = await load("../lib/server/canon-roles.ts", { "@/lib/http": { ApiError }, "@/lib/knowledge/registry": registry });
let card = { name: "베이직한 생각", canonId: "" };
const { stageDocLines } = await load("../lib/server/youtube-stage-docs.ts", { "./canon-roles": roles, "./channel-canon": { projectCard: async () => ({ card, isDefault: false }) } });

const id = (n) => `${String(n).repeat(8)}-0000-4000-8000-000000000000`;
const row = (key, n) => `| \`${key}\` | \`${id(n)}\` | 범위 | |`;
const table = [...["youtube.planning", "content.entry-language", "youtube.metrics", "youtube.packaging"].map((key, n) => row(key, n + 1)), row("script.materials", 7)].join("\n");
const docs = [[1, "기획_절차"], [2, "입구 언어 사전"], [3, "현재기준"], [4, "[공통] 제목·썸네일"], [5, "[채널] 베이직한 생각"], [6, "옛 기획"], [7, "재료 은행"]].map(([n, title]) => ({ id: id(n), title, status: "team" }));
card.canonId = id(5);
/** Answers the registry read (each registry document's table), the documents by id, and one document by id. Archived rows are never returned. */
const supabase = (rows = docs, tables = { [registry.ROUTING_DOCUMENT]: table }) => ({ from: () => ({ select: (cols) => ({
  in: (_col, ids) => {
    if (cols === "id,content_md") return Promise.resolve({ data: Object.entries(tables).reverse().map(([doc, content_md]) => ({ id: doc, content_md })), error: null });
    return { neq: async () => ({ data: rows.filter(doc => ids.includes(doc.id) && doc.status !== "archived"), error: null }) };
  },
  eq: (_col, value) => ({ neq: () => ({ maybeSingle: async () => ({ data: rows.find(doc => doc.id === value && doc.status !== "archived") ?? null, error: null }) }) }),
}) }) });

test("the plan opens the four role documents and the 재료 은행 with their parts, then the project's own 채널 정본", async () => {
  const lines = (await stageDocLines(supabase(), "plan", "project")).split("\n");
  assert.equal(lines.length, 6);
  assert.match(lines[0], /^- 기획_절차 \(doc_id: 11111111-.*\) — 본문을 읽습니다/);
  assert.match(lines[1], /입구 언어 사전 .* 1절\(제1원리\) · 4절\(검증된 제목 구조\) · 5절\(금지 목록\)만/);
  assert.match(lines[2], /현재기준 .* 1 · 3 · 4 · 6절만/);
  assert.match(lines[3], /\[공통\] 제목·썸네일 .* 처음부터 끝까지/);
  assert.match(lines[4], /^- 재료 은행 \(doc_id: 77777777-.*\) — 재료 후보를 고르는 창고/, "영상 QA 4/7: by its role");
  assert.match(lines[5], /^- \[채널\] 베이직한 생각 \(doc_id: 55555555-/);
});

test("다시 뽑기 opens the packaging canon and the channel's 정본; a renamed document is listed under its new title", async () => {
  assert.deepEqual((await stageDocLines(supabase(), "retitle", "project")).split("\n").map(line => line.split(" (")[0]), ["- [공통] 제목·썸네일", "- [채널] 베이직한 생각"]);
  const renamed = docs.map(doc => doc.id === id(4) ? { ...doc, title: "제목 정본 새 이름" } : doc);
  assert.match(await stageDocLines(supabase(renamed), "retitle", "project"), /^- 제목 정본 새 이름 \(doc_id: 44444444-/);
});

test("a role whose document is gone, or that the table does not name, stops the card instead of leaving the rule out", async () => {
  const archived = docs.map(doc => doc.title === "현재기준" ? { ...doc, status: "archived" } : doc);
  await assert.rejects(stageDocLines(supabase(archived), "plan", "project"), (error) => error.code === "ROLE_DOC_MISSING" && /youtube\.metrics/.test(error.message));
  const noMetrics = table.split("\n").filter(line => !line.includes("youtube.metrics")).join("\n");
  await assert.rejects(stageDocLines(supabase(docs, { [registry.ROUTING_DOCUMENT]: noMetrics }), "plan", "project"), (error) => error.code === "ROLE_DOC_MISSING" && /youtube\.metrics/.test(error.message));
});

test("the first registry naming a role wins, as the canon list reads it", async () => {
  const old = row("youtube.planning", 6);
  const [first] = await roles.roleDocs(supabase(docs, { [registry.ROUTING_DOCUMENT]: table, [registry.REGISTRY_DOCUMENTS[1]]: old }), ["youtube.planning"]);
  assert.equal(first.title, "기획_절차");
});

test("a channel card with no 채널 정본 picked, or one whose 정본 is in the trash, stops its cards", async () => {
  card = { name: "새 채널", canonId: "" };
  await assert.rejects(stageDocLines(supabase(), "retitle", "project"), (error) => error.code === "CHANNEL_CANON_UNSET" && /새 채널/.test(error.message));
  card = { name: "베이직한 생각", canonId: id(5) };
  await assert.rejects(stageDocLines(supabase(docs.map(doc => doc.id === id(5) ? { ...doc, status: "archived" } : doc)), "retitle", "project"), (error) => error.code === "CHANNEL_CANON_MISSING");
});

test("no canon in the YouTube cards is looked up by title any more", async () => {
  const files = ["lib/server/youtube-stage-docs.ts", "lib/server/youtube-viewpoint.ts", "lib/server/youtube-script-canon.ts", "lib/server/youtube-script-job.ts", "lib/server/script-canon-feedback.ts",
    "lib/server/channel-canon.ts", "lib/server/archive-topics.ts", "lib/server/broll-storyboard-job.ts", "lib/server/youtube-kit-job.ts", "lib/server/youtube-voice-dirs.ts"];
  for (const file of files) {
    const text = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
    assert.doesNotMatch(text, /channelCanonTitle|FORMAT_CANON_PREFIX|SPEAKER_DOC_PREFIX|BASIC_CANON_PREFIX|VIEW_CANON_PREFIX|"원고 공정 정본"\)|발행\\s\?키트/, file);
  }
});
