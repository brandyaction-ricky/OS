import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { withMeetingTerms } from "../lib/meeting-review.ts";

const source = await readFile(new URL("../lib/server/meeting-summary.ts", import.meta.url), "utf8");
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
function load(answer) {
  const calls = [], exports = {};
  const modules = { "@/lib/config": {}, "@/lib/http": { ApiError: Error }, "@/lib/meeting-review": { withMeetingTerms }, "@/lib/meeting-term-settings": {},
    "@/lib/server/content-model": { hasClaudeKey: () => true, generateContentText: async request => { calls.push(request); const { carried, ...rest } = answer; return JSON.stringify(request.jsonSchema.properties.carried ? { carried } : rest); } } };
  runInNewContext(code, { exports, require: id => modules[id], console, process: { env: {} } });
  return { ...exports, calls };
}
const plain = value => JSON.parse(JSON.stringify(value));

// 2026-12-22 요청: the 안건 of each decision is made in 자동 정리, so sharing never calls the AI again.
test("each decision comes with its 안건, short line and 담당 필요; the terms apply there too", async () => {
  const { summarizeMeetingText, calls } = load({ summary: "s", decisions: [{ text: "마인 안내문을 줄이기로 했다", topic: "마인 안내문", brief: "마인 안내문 두 장", needsOwner: true }, { text: " ", topic: "", brief: "", needsOwner: false }], pending: [], todos: [{ title: "올린다", assignee: "", dueDate: "", dueLabel: "", topic: "광고" }],
    carried: [{ id: "a", action: "next", reason: "없음", assignee: "", dueDate: "", sameAs: "b" }, { id: "b", action: "next", reason: "없음", assignee: "", dueDate: "", sameAs: "모르는 id" }] });
  const result = plain(await summarizeMeetingText("가".repeat(30), "2026-12-21", { carried: [{ id: "a", text: "하나", context: "12/14 회의에서 나옴" }, { id: "b", text: "둘" }], background: ["결정 12/18: 답"] }));
  assert.deepEqual(result.decisions, ["마이인 안내문을 줄이기로 했다"]);
  assert.deepEqual(result.decisionDetails, [{ topic: "마이인 안내문", brief: "마이인 안내문 두 장", needsOwner: true }]);
  assert.equal(result.todos[0].topic, "광고");
  assert.deepEqual(result.carried.map(entry => entry.sameAs), ["b", undefined], "only a 미결 that was sent can be the kept one");
  assert.deepEqual(calls.map(call => call.effort), ["low", "medium"], "지난 미결 is judged on its own, with more thinking (2026-12-30 요청)");
  assert.match(calls[1].prompt, /a: 하나 \(12\/14 회의에서 나옴\)\nb: 둘\n/);
  assert.match(calls[1].prompt, /최근 정한 것과 업무[^\n]*\n결정 12\/18: 답/);
});

test("without 지난 미결 nothing extra is sent", async () => {
  const { summarizeMeetingText, calls } = load({ summary: "s", decisions: [], pending: [], todos: [], carried: [] });
  await summarizeMeetingText("가".repeat(30), "2026-12-21", { background: ["결정 12/18: 답"] });
  assert.equal(calls.length, 1);
  assert.ok(!calls[0].prompt.includes("최근 정한 것과 업무"));
});

test("what repeats a 지난 미결 goes onto it instead of a new entry; a question is never 업무 (2026-12-30 요청)", async () => {
  const none = { assignee: "", dueDate: "", dueLabel: "", topic: "" };
  const { summarizeMeetingText, calls } = load({ summary: "s", decisions: [{ text: "가격은 그대로 두기로 했다", topic: "", brief: "", needsOwner: false, sameAs: "a" }], pending: [{ text: "교육장 후보", sameAs: "b" }, { text: "새 질문", sameAs: "" }],
    todos: [{ title: "순위를 보여 줄지", ...none, sameAs: "" }, { title: "자료를 올린다", ...none, assignee: "직원A", sameAs: "c" }, { title: "안내문을 보낸다", ...none, sameAs: "모르는 id" }],
    carried: [{ id: "a", action: "parked", reason: "오늘 회의에서 이야기 없음", assignee: "", dueDate: "", sameAs: "" }, { id: "b", action: "resolved", reason: "「됐고」", assignee: "", dueDate: "", sameAs: "" }] });
  const result = plain(await summarizeMeetingText("가".repeat(30), "2026-12-24", { carried: [{ id: "a", text: "가격" }, { id: "b", text: "장소" }, { id: "c", text: "자료", decided: true }] }));
  assert.deepEqual([result.decisions, result.pending, result.todos.map(todo => todo.title)], [[], ["새 질문", "순위를 보여 줄지"], ["안내문을 보낸다"]]);
  assert.deepEqual(result.carried.map(entry => [entry.id, entry.action, entry.reason]), [["a", "resolved", "가격은 그대로 두기로 했다"], ["b", "resolved", "「됐고」"], ["c", "task", "자료를 올린다"]]);
  // A person already answered c: the summary pass still knows it, the judging pass is not asked about it.
  assert.match(calls[0].prompt, /\nc: 자료/); assert.doesNotMatch(calls[1].prompt, /\nc: 자료/);
});
