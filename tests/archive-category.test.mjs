import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import * as zod from "zod";
import * as category from "../lib/archive-category.ts";
import * as grade from "../lib/archive-grade.ts";
import * as archive from "../lib/telegram-archive.ts";

// 아카이브 채널별 카테고리 (개발 요청 2026-12-30). Made-up channels and cards.
const { cardPlace, editCategories, NO_PLACE, titleLabel, withSeen } = category;
const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222";
const channels = (saved = {}) => [{ id: A, name: "채널 하나", categories: saved[A] ?? [] }, { id: B, name: "채널 둘", categories: saved[B] ?? [] }];
const place = (title, label, list) => { const { ourChannel, category: name } = cardPlace(title, label, list); return [ourChannel, name]; };

test("a card starts where its title says; a person's choice wins; other brackets are no channel", () => {
  const titles = ["[채널 하나·공부·습관] 복습표", "[채널 하나 ㆍ 공부 ㆍ 습관] 필기", "[채널 하나·첫출근] 인사", "[채널 하나·첫 출근] 메일", "[인스타·공부] x", "[AI] y", "z"];
  const list = withSeen(channels(), titles.map(titleLabel));
  assert.deepEqual(list[0].categories, [{ name: "공부·습관" }, { name: "첫출근" }], "spacing and the kind of middle dot do not split a category");
  assert.deepEqual(list[1].categories, []);
  assert.deepEqual(titles.map((title) => place(title, "", list)), [[A, "공부·습관"], [A, "공부·습관"], [A, "첫출근"], [A, "첫출근"], ["", ""], ["", ""], ["", ""]]);
  assert.deepEqual(place(titles[0], "채널 하나·첫 출근", list), [A, "첫출근"]);
  assert.deepEqual(place(titles[0], NO_PLACE, list), ["", ""], "taken out of every channel");
  assert.equal(cardPlace(titles[0], "", list).title, titles[0]);
  assert.equal(cardPlace(titles[0], "채널 하나·첫 출근", list).title, "복습표", "a title label that is no longer true is not shown");
  assert.equal(cardPlace("[AI] y", "채널 하나·첫출근", list).title, "[AI] y");
});

test("renaming a category carries its cards: the ones moved there and the ones only their title puts there", () => {
  const titles = ["[채널 하나·공부] 가", "[채널 하나·출근] 나"], seen = (rows) => withSeen(channels({ [A]: rows }), titles.map(titleLabel));
  let rows = editCategories(seen([])[0].categories, "배움", "공부");
  assert.deepEqual(rows, [{ name: "배움", was: ["공부"] }, { name: "출근" }]);
  for (const [title, label] of [[titles[0], ""], ["다", "채널 하나·공부"], ["라", "채널 하나·배움"]]) assert.deepEqual(place(title, label, seen(rows)), [A, "배움"]);
  rows = editCategories(rows, "성장", "배움");
  assert.deepEqual(place(titles[0], "", seen(rows)), [A, "성장"], "renamed twice");
  assert.deepEqual(place("다", "채널 하나·배움", seen(rows)), [A, "성장"]);
  assert.throws(() => editCategories(rows, "출근", "성장"), /이미 있어요/);
  assert.throws(() => editCategories(rows, "공 부"), /예전 이름/, "an old name would take its cards back");
  assert.throws(() => editCategories(rows, "새것", "배움"), /없는 카테고리/);
  assert.deepEqual(editCategories(rows, "공부", "성장")[0], { name: "공부", was: ["배움", "성장"] }, "back to its first name");
});

test("the choice is one header line, written down with who made it; every other line stays", () => {
  const card = "---\n링크: https://example.com/a\n채널: @someone\n분류: 게시물\n상태: 검토함\n---\n\n# 가\n";
  const moved = archive.withArchiveChange(card, { label: "채널 하나·$1 특가" }, "직원A", "2026-12-30T01:02:00.000Z"), read = archive.readArchive(moved);
  assert.deepEqual([read.label, read.channel, read.state, read.link], ["채널 하나·$1 특가", "@someone", "검토함", "https://example.com/a"]);
  assert.match(moved, /## 바꾼 기록\n- 2026-12-30 01:02 · 직원A · 채널 카테고리 → 채널 하나·\$1 특가/);
  assert.equal(archive.readArchive(archive.withArchiveChange(moved, { label: NO_PLACE }, "직원A", "2026-12-30T01:03:00.000Z")).label, NO_PLACE);
  assert.equal(archive.readArchive(archive.withArchiveChange("머리말 없는 글", { label: "채널 하나·공부" }, "직원A", "2026-12-30T01:03:00.000Z")).label, "채널 하나·공부");
});

// The server's part, with the database stood in for.
class ApiError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }
function server(docs, hidden = []) {
  const tables = { os_documents: docs, os_records: [] };
  const db = (mine) => ({ from: (table) => {
    let rows = tables[table].filter((row) => !mine || !hidden.includes(row.id)), op = "select", payload;
    const run = () => {
      if (op === "insert") { const row = { version: 1, ...payload }; tables[table].push(row); return { data: [row], error: null }; }
      if (op === "update") for (const row of rows) Object.assign(row, payload, table === "os_records" ? { version: row.version + 1 } : { current_version: row.current_version + 1 });
      return { data: rows.map((row) => ({ ...row })), error: null };
    };
    const b = { select: () => b, or: () => b, order: () => b, limit: () => b, neq: () => b, eq: (k, v) => (rows = rows.filter((row) => row[k] === v), b), in: (k, v) => (rows = rows.filter((row) => v.includes(row[k])), b),
      insert: (row) => (op = "insert", payload = row, b), update: (row) => (op = "update", payload = row, b),
      maybeSingle: async () => { const { data, error } = run(); return { data: data[0] ?? null, error }; }, then: (ok, no) => Promise.resolve(run()).then(ok, no) };
    return b;
  } });
  const modules = { zod, "node:crypto": {}, "@/lib/http": { ApiError }, "@/lib/supabase/server": { createServiceSupabase: () => db(false) }, "@/lib/archive-grade": grade, "@/lib/archive-category": category,
    "@/lib/telegram-archive": archive, "@/lib/server/content-locations": { archiveRoots: async () => ["r"], folderUnder: () => "", archiveFolder: async () => "r" },
    "./youtube-channel-styles": { readChannelStyles: async () => ({ styles: channels() }) },
    "./auth": { requireAgentScope: (actor, scope) => { if (actor.type === "agent" && !actor.scopes.includes(scope)) throw new ApiError(403, "AGENT_SCOPE_REQUIRED", scope); } } };
  const exports = {}, code = ts.transpileModule(readFileSync("lib/server/content-archive.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function("exports", "require", code)(exports, (name) => modules[name] ?? {});
  return { ...exports, tables, actor: { type: "user", role: "member", name: "직원A", ownerId: "me", supabase: db(true) } };
}
const id = (n) => `33333333-3333-4333-8333-33333333333${n}`;
const doc = (n, title) => ({ id: id(n), title, status: "team", current_version: 1, content_md: `---\n상태: 새로 들어옴\n---\n\n# ${title}\n` });
const labels = (os) => os.tables.os_documents.map((row) => archive.readArchive(row.content_md).label);

test("many cards at once: the ones changed meanwhile or out of the member's sight stay, and are named", async () => {
  const os = server([doc(1, "[채널 하나·공부] 가"), doc(2, "나"), doc(3, "다"), doc(4, "라")], [id(4)]);
  os.tables.os_documents[2].current_version = 5;
  const cards = [1, 2, 3, 4].map((n) => ({ id: id(n), version: 1 }));
  assert.deepEqual(await os.categorizeArchive(os.actor, { place: { channel: A, category: "공부" }, cards }), { changed: 2, failed: [id(3), id(4)] });
  assert.deepEqual(labels(os), ["채널 하나·공부", "채널 하나·공부", "", ""]);
  assert.deepEqual(os.tables.os_records[0].metadata.channels, { [A]: [{ name: "공부" }] }, "a category only a title named is in the list from its first use");
  await assert.rejects(os.categorizeArchive(os.actor, { place: { channel: A, category: "없는 것" }, cards }), /없는 카테고리/);
  await assert.rejects(os.categorizeArchive(os.actor, { place: { channel: id(9), category: "공부" }, cards }), /채널은 지금 없어요/);
  await assert.rejects(os.categorizeArchive({ ...os.actor, type: "agent", scopes: ["knowledge.read"] }, { place: null, cards }), (error) => error.status === 403);
  await os.saveArchiveCategory(os.actor, { category: { channel: A, name: "배움", from: "공부" } });
  // a screen that still shows the old name puts the card where that category went
  assert.deepEqual(await os.categorizeArchive(os.actor, { place: { channel: A, category: "공부" }, cards: [{ id: id(3), version: 5 }] }), { changed: 1, failed: [] });
  assert.equal(labels(os)[2], "채널 하나·배움");
  assert.equal(os.archiveCategorizeSchema.safeParse({ place: null, cards: Array.from({ length: 101 }, () => cards[0]) }).success, false);
  for (const name of ["", " ", "가[나]", "가|나", "가".repeat(21)]) assert.equal(os.archiveCategorySchema.safeParse({ category: { channel: A, name } }).success, false, name);
});
