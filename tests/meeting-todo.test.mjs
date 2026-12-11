import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import ts from "typescript";

async function load() {
  const source = await readFile(new URL("../lib/server/meeting-todo.ts", import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const modules = {
    "@/lib/http": { ApiError: class ApiError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } } },
  };
  const exports = {};
  runInNewContext(code, { exports, require: (id) => modules[id], console, Date, crypto });
  return exports;
}

/** A tiny os_records store: queued rows and one meeting; rpc is meeting.save. */
function fakeDb({ queued = [], meeting = { id: "new", version: 1, metadata: { items: [] } }, failSave = false } = {}) {
  const rpcs = [], inserts = [], updates = [];
  const db = {
    rpcs, inserts, updates, queued, meeting,
    rpc: async (name, args) => {
      rpcs.push({ name, args });
      if (failSave) return { data: null, error: { code: "PT409" } };
      meeting.metadata.items = args.p.items; meeting.version += 1;
      return { data: { id: meeting.id, version: meeting.version }, error: null };
    },
    from() {
      const filters = {}; let op = "select"; let payload;
      const chain = {
        select: () => chain, order: () => chain, limit: () => chain, is: () => chain,
        eq: (k, v) => { filters[k] = v; return chain; },
        insert: (row) => { op = "insert"; payload = row; return chain; },
        update: (row) => { op = "update"; payload = row; return chain; },
        maybeSingle: () => Promise.resolve({ data: { metadata: meeting.metadata }, error: null }),
        then(resolve) {
          if (op === "insert") { inserts.push(payload); queued.push({ id: `q${queued.length}`, brand: payload.brand, metadata: payload.metadata }); return resolve({ error: null }); }
          if (op === "update") { updates.push({ id: filters.id, payload }); const row = queued.find((q) => q.id === filters.id); if (row) row.archived = true; return resolve({ error: null }); }
          const rows = queued.filter((q) => !q.archived && q.brand === filters.brand && (!filters["metadata->>key"] || q.metadata.key === filters["metadata->>key"]));
          return resolve({ data: rows, error: null });
        },
      };
      return chain;
    },
  };
  return db;
}

const todo = (content, brand = "마이인") => ({ brand, line: `- [할일] ${content} · 직원A`, key: `- [할일] ${content} ·`, actor: "p1" });

test("a to-do always waits, once, never onto an existing meeting", async () => {
  const { addMeetingTodo } = await load();
  const db = fakeDb();
  assert.equal((await addMeetingTodo(db, todo("촬영 준비"))).state, "queued");
  assert.equal((await addMeetingTodo(db, { ...todo("촬영 준비"), line: "- [할일] 촬영 준비 · 직원B" })).state, "duplicate");
  assert.equal(db.inserts.length, 1);
  assert.equal(db.rpcs.length, 0);
});

test("a new meeting takes its business's waiting to-dos as 미결 items, and they leave the queue", async () => {
  const { addMeetingTodo, joinMeetingTodos } = await load();
  const meeting = { id: "new", version: 1, metadata: { items: [{ id: "o1", kind: "open", text: "지난 미결", state: "pending" }] } };
  const db = fakeDb({ meeting });
  await addMeetingTodo(db, todo("촬영 준비"));
  await addMeetingTodo(db, todo("웨비나 자료", "브랜디액션 에듀"));
  assert.equal(await joinMeetingTodos(db, db, { id: "new", version: 1 }, "마이인"), 2);
  assert.equal(JSON.stringify(meeting.metadata.items.map((item) => [item.kind, item.text, item.state])), JSON.stringify([["open", "지난 미결", "pending"], ["open", "[할일] 촬영 준비 · 직원A", "pending"]]));
  assert.equal(db.rpcs[0].args.p.expectedVersion, 1);
  assert.equal(db.updates[0].payload.metadata.joinedMeetingId, "new");
  assert.equal(db.queued.find((q) => q.brand === "브랜디액션 에듀").archived, undefined, "the other business keeps waiting");
  assert.equal(await joinMeetingTodos(db, db, { id: "new2", version: 7 }, "마이인"), 7, "nothing waiting: version unchanged");
});

test("a failed save keeps the to-dos waiting", async () => {
  const { addMeetingTodo, joinMeetingTodos } = await load();
  const db = fakeDb({ failSave: true });
  await addMeetingTodo(db, todo("촬영 준비"));
  await assert.rejects(joinMeetingTodos(db, db, { id: "new", version: 1 }, "마이인"));
  assert.equal(db.updates.length, 0);
});
