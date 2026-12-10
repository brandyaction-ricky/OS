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
    "@/lib/meeting-business": await import("../lib/meeting-business.ts"),
  };
  const exports = {};
  runInNewContext(code, { exports, require: (id) => modules[id], console, Date });
  return exports;
}

/** A tiny os_records store: meetings and queued rows; rpc appends to the meeting's agenda. */
function fakeDb({ meetings = [], queued = [] }) {
  const rpcs = [], inserts = [], updates = [];
  const db = {
    rpcs, inserts, updates, queued,
    rpc: async (name, args) => {
      rpcs.push({ name, args });
      const meeting = meetings.find((m) => m.id === args.p_meeting_id);
      meeting.metadata.agenda = `${meeting.metadata.agenda ? `${meeting.metadata.agenda}\n` : ""}${args.p_line}`;
      return { data: { added: true }, error: null };
    },
    from() {
      const filters = {}; let op = "select"; let payload;
      const chain = {
        select: () => chain, order: () => chain, limit: () => chain, in: () => chain,
        eq: (k, v) => { filters[k] = v; return chain; },
        is: () => chain, gte: (k, v) => { filters.gte = v; return chain; },
        insert: (row) => { op = "insert"; payload = row; return chain; },
        update: (row) => { op = "update"; payload = row; return chain; },
        then(resolve) {
          if (op === "insert") { inserts.push(payload); queued.push({ id: `q${queued.length}`, owner_id: payload.owner_id, brand: payload.brand, metadata: payload.metadata }); return resolve({ error: null }); }
          if (op === "update") { updates.push({ id: filters.id, payload }); const row = queued.find((q) => q.id === filters.id); if (row) row.archived = true; return resolve({ error: null }); }
          if (filters.record_type === "meeting") return resolve({ data: meetings.filter((m) => !filters.gte || new Date(m.starts_at) >= new Date(filters.gte)), error: null });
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

test("a to-do goes to the soonest meeting of its business, once", async () => {
  const { addMeetingTodo } = await load();
  const meetings = [
    { id: "stale", title: "마이인 회의", brand: "마이인", starts_at: "2026-11-02T01:00:00Z", metadata: { agenda: "" } },
    { id: "edu", title: "에듀 회의", brand: "브랜디액션 에듀", starts_at: "2099-12-11", metadata: { agenda: "" } },
    { id: "myin", title: "주간 회의 (마이인)", brand: "", starts_at: "2099-12-12", metadata: { agenda: "- 기존 안건" } },
  ];
  const db = fakeDb({ meetings });
  const first = await addMeetingTodo(db, todo("랜딩 문구 점검"));
  assert.equal(first.state, "added"); assert.equal(first.meeting.id, "myin");
  assert.equal(meetings[2].metadata.agenda, "- 기존 안건\n- [할일] 랜딩 문구 점검 · 직원A");
  assert.equal(meetings[0].metadata.agenda, "", "a past day's meeting left 진행 중 is not upcoming");
  const again = await addMeetingTodo(db, { ...todo("랜딩 문구 점검"), line: "- [할일] 랜딩 문구 점검 · 직원B" });
  assert.equal(again.state, "duplicate");
  assert.equal(db.rpcs.length, 1);
});

test("with no upcoming meeting the to-do waits once, then joins the next meeting", async () => {
  const { addMeetingTodo, flushMeetingTodos } = await load();
  const meetings = [];
  const db = fakeDb({ meetings });
  assert.equal((await addMeetingTodo(db, todo("촬영 준비"))).state, "queued");
  assert.equal((await addMeetingTodo(db, todo("촬영 준비"))).state, "queued");
  assert.equal(db.inserts.length, 1, "a repeat is not queued twice");
  assert.equal(await flushMeetingTodos(db, "마이인"), 0, "still no meeting: it keeps waiting");
  meetings.push({ id: "new", title: "마이인 회의", brand: "마이인", starts_at: "2099-12-20", metadata: { agenda: "" } });
  assert.equal(await flushMeetingTodos(db, "마이인"), 1);
  assert.equal(meetings[0].metadata.agenda, "- [할일] 촬영 준비 · 직원A");
  assert.equal(db.updates[0].payload.metadata.joinedMeetingId, "new");
  assert.equal(await flushMeetingTodos(db, "마이인"), 0, "a joined one leaves the queue");
});

test("today in Korea starts at 00:00 KST", async () => {
  const { kstTodayStart } = await load();
  assert.equal(kstTodayStart(new Date("2026-12-10T16:30:00Z")), "2026-12-10T15:00:00.000Z");
  assert.equal(kstTodayStart(new Date("2026-12-10T14:59:00Z")), "2026-12-09T15:00:00.000Z");
});
