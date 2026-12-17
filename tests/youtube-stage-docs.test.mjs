import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import * as registry from "../lib/knowledge/registry.ts";
import * as channelStyle from "../lib/youtube-process/channel-style.ts";

// 단계별 문서 (대표 2026-12-17): a card's 「먼저 끝까지 열 문서」 come from the role table by role, then the project's own 채널 정본.
class ApiError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }
const source = await readFile(new URL("../lib/server/youtube-stage-docs.ts", import.meta.url), "utf8");
const compiled = { exports: {} };
let card = { name: "베이직한 생각" };
runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
  module: compiled, exports: compiled.exports,
  require: (name) => ({ "@/lib/http": { ApiError }, "@/lib/knowledge/registry": registry, "@/lib/youtube-process/channel-style": channelStyle,
    "./channel-canon": { projectCard: async () => ({ card, isDefault: false }) } })[name],
});
const { stageDocLines } = compiled.exports;

const id = (n) => `${String(n).repeat(8)}-0000-4000-8000-000000000000`;
const table = ["youtube.planning", "content.entry-language", "youtube.metrics", "youtube.packaging"].map((key, n) => `| \`${key}\` | \`${id(n + 1)}\` | 범위 | |`).join("\n");
const docs = [[1, "기획_절차"], [2, "입구 언어 사전"], [3, "현재기준"], [4, "패키징_절차"], [5, "베이직한 생각 — 채널 정본"]].map(([n, title]) => ({ id: id(n), title }));
// A query chain that answers the registry read, the documents by id, and the 채널 정본 by title.
const supabase = (rows = docs) => ({ from: () => ({ select: (cols) => {
  const chain = { in: (_col, ids) => cols === "id,content_md" ? Promise.resolve({ data: [{ id: registry.ROUTING_DOCUMENT, content_md: table }], error: null })
    : Object.assign(Promise.resolve({ data: rows.filter(row => ids.includes(row.id)), error: null }), { neq: () => Promise.resolve({ data: rows.filter(row => ids.includes(row.id)), error: null }) }),
    eq: (_col, title) => ({ neq: () => ({ order: () => ({ limit: async () => ({ data: rows.filter(row => row.title === title), error: null }) }) }) }) };
  return chain;
} }) });

test("the plan opens the four role documents with their parts, then the project's own 채널 정본", async () => {
  const lines = (await stageDocLines(supabase(), "plan", "project")).split("\n");
  assert.equal(lines.length, 5);
  assert.match(lines[0], /^- 기획_절차 \(doc_id: 11111111-.*\) — 본문을 읽습니다/);
  assert.match(lines[1], /입구 언어 사전 .* 1절\(제1원리\) · 4절\(검증된 제목 구조\) · 5절\(금지 목록\)만/);
  assert.match(lines[2], /현재기준 .* 1 · 3 · 4 · 6절만/);
  assert.match(lines[3], /패키징_절차 .* 처음부터 끝까지/);
  assert.match(lines[4], /^- 베이직한 생각 — 채널 정본 \(doc_id: 55555555-/);
});

test("다시 뽑기 opens 패키징_절차 and the channel's 정본; a channel without its 정본 yet opens the rest", async () => {
  assert.deepEqual((await stageDocLines(supabase(), "retitle", "project")).split("\n").map(line => line.split(" (")[0]), ["- 패키징_절차", "- 베이직한 생각 — 채널 정본"]);
  card = { name: "새 채널" };
  assert.equal((await stageDocLines(supabase(), "retitle", "project")).split("\n").length, 1);
  card = { name: "베이직한 생각" };
});

test("a role whose document is gone stops the card instead of leaving the rule out", async () => {
  await assert.rejects(stageDocLines(supabase(docs.filter(doc => doc.title !== "현재기준")), "plan", "project"), (error) => error.code === "STAGE_DOC_MISSING" && /youtube\.metrics/.test(error.message));
});
