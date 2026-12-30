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
    "@/lib/meeting-review": await import("../lib/meeting-review.ts"),
    "@/lib/team/meeting-merge": await import("../lib/team/meeting-merge.ts"),
  };
  const exports = {};
  runInNewContext(code, { exports, require: (id) => modules[id], console, Date, crypto });
  return exports;
}

const PEOPLE = [{ id: "p1", display_name: "직원A", email: "a@x.test", is_active: true }, { id: "p2", display_name: "직원B", email: "b@x.test", is_active: true }];
/** A tiny os_records store: queued rows and one meeting; rpc is meeting.save. */
function fakeDb({ queued = [], meeting = { id: "new", version: 1, metadata: { items: [] } }, failSave = false, meetings = [] } = {}) {
  const rpcs = [], inserts = [], updates = [];
  const db = {
    rpcs, inserts, updates, queued, meeting,
    rpc: async (name, args) => {
      rpcs.push({ name, args });
      if (failSave) return { data: null, error: { code: "PT409" } };
      meeting.metadata.items = args.p.items; meeting.version += 1;
      return { data: { id: meeting.id, version: meeting.version }, error: null };
    },
    from(table) {
      const filters = {}; let op = "select"; let payload;
      const chain = {
        select: () => chain, order: () => chain, limit: () => chain, is: () => chain, neq: () => chain,
        eq: (k, v) => { filters[k] = v; return chain; },
        insert: (row) => { op = "insert"; payload = row; return chain; },
        update: (row) => { op = "update"; payload = row; return chain; },
        maybeSingle: () => Promise.resolve({ data: { metadata: meeting.metadata }, error: null }),
        then(resolve) {
          if (table === "os_profiles") return resolve({ data: PEOPLE, error: null });
          if (op === "insert") { inserts.push(payload); queued.push({ id: `q${queued.length}`, brand: payload.brand, metadata: payload.metadata }); return resolve({ error: null }); }
          if (op === "update") { updates.push({ id: filters.id, payload }); const row = queued.find((q) => q.id === filters.id); if (row) row.archived = true; return resolve({ error: null }); }
          if (filters.record_type === "meeting") return resolve({ data: meetings, error: null });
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

test("a new meeting takes its business's waiting to-dos as 업무 with their person, and they leave the queue", async () => {
  const { addMeetingTodo, joinMeetingTodos } = await load();
  const meeting = { id: "new", version: 1, metadata: { items: [{ id: "o1", kind: "open", text: "지난 미결", state: "pending" }] } };
  const db = fakeDb({ meeting });
  await addMeetingTodo(db, todo("촬영 준비"));
  await addMeetingTodo(db, todo("웨비나 자료", "브랜디액션 에듀"));
  assert.equal(await joinMeetingTodos(db, db, { id: "new", version: 1 }, "마이인"), 2);
  assert.equal(JSON.stringify(meeting.metadata.items.map((item) => [item.text, item.state, item.resolution ?? null, item.ownerId ?? null])), JSON.stringify([["지난 미결", "pending", null, null], ["[할일] 촬영 준비 · 직원A", "pending", "task", "p1"]]));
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

test("a new meeting also takes older 미결 no meeting took over, marked carried, once (2026-12-17)", async () => {
  const { joinMeetingTodos } = await load();
  const meetings = [
    { id: "m1", brand: "마이인", title: "마이인 회의", starts_at: "2026-12-01T01:00:00Z", metadata: { items: [{ id: "a", kind: "open", text: "옛 미결", state: "pending" }, { id: "b", kind: "open", text: "지난 미결", state: "pending" }] } },
    { id: "m2", brand: "마이인", title: "마이인 회의", starts_at: "2026-12-08T01:00:00Z", metadata: { items: [{ id: "c", kind: "open", text: "지난 미결", state: "pending" }, { id: "d", kind: "open", text: "해결된 미결", state: "discarded", resolution: "resolved" }] } },
    { id: "e1", brand: "브랜디액션 에듀", title: "에듀 회의", starts_at: "2026-12-09T01:00:00Z", metadata: { items: [{ id: "e", kind: "open", text: "다른 사업 미결", state: "pending" }] } },
  ];
  const db = fakeDb({ meetings, meeting: { id: "new", version: 1, metadata: { items: [{ id: "x", kind: "open", text: "지난 미결", state: "pending" }] } } });
  assert.equal(await joinMeetingTodos(db, db, { id: "new", version: 1 }, "마이인"), 2);
  assert.equal(JSON.stringify(db.meeting.metadata.items.map(item => [item.text, item.carried])), JSON.stringify([["지난 미결", true], ["옛 미결", true]]));
});

test("an unconfirmed meeting's 해결 proposal comes along with the carried 미결 (12-21 신고)", async () => {
  const { joinMeetingTodos } = await load();
  const meetings = [
    { id: "m1", brand: "마이인", title: "마이인 회의", starts_at: "2026-12-18T01:00:00Z", metadata: { items: [{ id: "a", kind: "open", text: "AI가 해결이라 본 미결", state: "pending", carried: true, resolution: "resolved", resolutionNote: "결론 남", resolutionBy: "ai" }, { id: "b", kind: "open", text: "그냥 미결", state: "pending" }] } },
  ];
  const db = fakeDb({ meetings, meeting: { id: "new", version: 1, metadata: { items: [] } } });
  await joinMeetingTodos(db, db, { id: "new", version: 1 }, "마이인");
  const byText = Object.fromEntries(db.meeting.metadata.items.map(item => [item.text, item]));
  assert.equal(byText["AI가 해결이라 본 미결"].resolution, "resolved");
  assert.equal(byText["AI가 해결이라 본 미결"].resolutionBy, "ai");
  assert.equal(byText["그냥 미결"].resolution, undefined);
});

test("「다음 회의로」 does not travel: the new meeting judges it again; folded 미결 stay folded (2026-12-22)", async () => {
  const { joinMeetingTodos } = await load();
  const meetings = [{ id: "m1", brand: "마이인", title: "마이인 회의", starts_at: "2026-12-18T01:00:00Z", metadata: { items: [
    { id: "a", kind: "open", text: "묶은 미결", state: "pending", carried: true, resolution: "next", resolutionBy: "ai", resolutionNote: "업체 답을 기다림", same: [{ id: "b", kind: "open", text: "같은 미결", state: "pending" }] }] } },
    { id: "m0", brand: "마이인", title: "마이인 회의", starts_at: "2026-12-14T01:00:00Z", metadata: { items: [{ id: "c", kind: "open", text: "같은 미결", state: "pending" }] } }];
  const db = fakeDb({ meetings, meeting: { id: "new", version: 1, metadata: { items: [{ id: "x", kind: "open", text: "넘어온 미결", state: "pending", resolution: "next", resolutionBy: "person" }] } } });
  await joinMeetingTodos(db, db, { id: "new", version: 1 }, "마이인");
  const items = JSON.parse(JSON.stringify(db.meeting.metadata.items));
  assert.deepEqual(items.map(item => [item.text, item.resolution, item.resolutionBy]), [["넘어온 미결", undefined, undefined], ["묶은 미결", undefined, undefined]].map(row => row.map(value => value)));
  assert.equal(items[1].same[0].text, "같은 미결");
});

test("a new meeting takes only the few for its agenda; the rest stays in the 보관함 (2026-12-22)", async () => {
  const { joinMeetingTodos } = await load();
  const quiet = (n) => ({ id: `q${n}`, kind: "open", text: `이야기 없던 ${n}`, state: "pending", carried: true, resolution: "parked" });
  const last = [...Array.from({ length: 40 }, (_, n) => quiet(n)), { id: "k", kind: "open", text: "사람이 남긴 것", state: "pending", carried: true, resolution: "next", resolutionBy: "person" },
    ...Array.from({ length: 6 }, (_, n) => ({ id: `n${n}`, kind: "open", text: `새 질문 ${n}`, state: "pending" }))];
  const meetings = [{ id: "m1", brand: "마이인", title: "마이인 회의", starts_at: "2026-12-21T01:00:00Z", metadata: { items: last } }];
  // The database copied every one of them; the to-do from Telegram was waiting.
  const db = fakeDb({ meetings, meeting: { id: "new", version: 1, metadata: { items: last.map(item => ({ ...item })) } }, queued: [{ id: "q", brand: "마이인", metadata: { line: "- [할일] 촬영 준비", key: "k" } }] });
  assert.equal(await joinMeetingTodos(db, db, { id: "new", version: 1 }, "마이인"), 2);
  assert.equal(JSON.stringify(db.meeting.metadata.items.map(item => [item.text, item.carried, item.resolution ?? null])), JSON.stringify([
    ["사람이 남긴 것", true, null], ["새 질문 0", true, null], ["새 질문 1", true, null], ["새 질문 2", true, null], ["새 질문 3", true, null], ["[할일] 촬영 준비", true, "task"]]));
  // Nothing for the agenda: the copied ones still leave the new meeting.
  const none = fakeDb({ meetings: [{ ...meetings[0], metadata: { items: last.slice(0, 3) } }], meeting: { id: "new", version: 1, metadata: { items: last.slice(0, 3).map(item => ({ ...item })) } } });
  await joinMeetingTodos(none, none, { id: "new", version: 1 }, "마이인");
  assert.equal(none.meeting.metadata.items.length, 0);
});

test("an unconfirmed 할일 of the last meeting comes along as 업무 too, never twice", async () => {
  const { joinMeetingTodos } = await load();
  const old = { id: "a", kind: "open", source: "telegram", text: "[할일] 자료 올리기 · 직원B · 업무방", state: "pending", carried: true };
  const db = fakeDb({ meetings: [{ id: "m1", brand: "마이인", title: "마이인 회의", starts_at: "2026-12-18T01:00:00Z", metadata: { items: [old] } }], meeting: { id: "new", version: 1, metadata: { items: [{ ...old, id: "x" }] } } });
  await joinMeetingTodos(db, db, { id: "new", version: 1 }, "마이인");
  assert.equal(JSON.stringify(db.meeting.metadata.items.map(item => [item.text, item.resolution, item.ownerId])), JSON.stringify([[old.text, "task", "p2"]]));
});
