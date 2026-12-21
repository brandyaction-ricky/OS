import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as work from "../lib/team/work-process.ts";
import * as telegram from "../lib/telegram-todo.ts";
const today = "2026-12-21";
const sample = `[12/21(월) 업무 공정]
12/31(목) 광고 시작 *D-10
1/19(화) 21시 9기 웨비나 *D-29
ㄴ 1/21(목) 앵콜 → 1/24(일) OT
━━ 1. 준비 ━━
브랜디액션 가온 : 안내글 → 12/29(화) → 나래: 연결
ㄴ 수정 확인
예산: 비공개
━━ 2. 진행 ━━
나래: 오늘 공유
노션: 링크
다온 : 1/3 첫 확인 → 1/6 재검토
━━ 다음 회의로 ━━
- 아이디어
가온: 다음 안건`;

test("groups, notes and handoff stay in one task and agenda never becomes work", () => {
  const p = work.parseProcess(sample, today);
  assert.equal(p.lines.length, 3);
  assert.equal(p.milestones.length, 4);
  assert.deepEqual(p.lines[0], {
    number: 1,
    person: "가온",
    title: "안내글",
    note: "수정 확인",
    due: "2026-12-29",
    next: "나래: 연결",
    group: "준비",
    review: false,
  });
  assert.equal(p.lines[1].due, today);
  assert.equal(p.lines[2].due, "2027-01-03");
  assert.equal(p.lines[2].review, true);
  assert.equal(p.agenda.length, 2);
  assert.doesNotMatch(work.processSummary(p, today), /비공개|노션/);
  assert.match(work.processSummary(p, today), /D-29/);
});

test("reject malformed dates and missing cohort; do not infer identity from duplicate names", () => {
  assert.throws(() => work.parseProcess(sample.replace("9기", ""), today));
  assert.throws(() => work.parseProcess(sample.replace("12/29", "2/30"), today));
  assert.equal(
    work.uniqueMember("가온", [
      { id: 1, display_name: "가온" },
      { id: 2, display_name: "브랜디액션 가온" },
    ]),
    null,
  );
  assert.equal(work.uniqueMember("나래", []), null);
  assert.equal(work.koreaDay(new Date("2026-12-31T15:00Z")), "2027-01-01");
});

test("only explicit numbered operations and no change to existing todo intent", () => {
  assert.equal(work.processChange("완료", today), null);
  assert.equal(work.processChange("자료를 봐 주세요", today), null);
  assert.deepEqual(work.processChange("#2 완료", today), { number: 2, status: "done" });
  assert.deepEqual(work.processChange("1번 기한 1/14", today), { number: 1, due: "2027-01-14" });
  assert.deepEqual(work.processChange("1번 담당 브랜디액션 가온", today), { number: 1, person: "가온" });
  assert.equal(telegram.parseTodoCommand("할일 다음 회의로"), "다음 회의로");
});

const plan = work.parseProcess(sample, today);
const rows = plan.lines.map((l) => ({
  id: String(l.number),
  title: l.title,
  due_date: l.due,
  description: l.note,
  status: "planned",
  version: 1,
  metadata: {
    processNumber: l.number,
    processPerson: l.person,
    processGroup: l.group,
    processCohort: plan.cohort,
    processNext: l.next,
  },
}));
test("daily summary puts oldest overdue first, then today's work, then normal groups without duplicates", () => {
  const view = work.processView([
    ...rows,
    { ...rows[0], due_date: null, metadata: { ...rows[0].metadata, processNumber: 4 } },
  ], []);
  const output = work.processSummary({ ...plan, lines: view.lines }, "2027-01-03");
  assert.ok(output.startsWith("[01/03 9기 업무 공정]\n\n🚨 기한 초과 업무 · 2건\n#2 "));
  assert.match(output, /#1 가온 : \[준비\] 안내글 → 12\/29 \(5일 지남\) → 나래: 연결\nㄴ 수정 확인/);
  assert.match(output, /📌 오늘 마감 업무 · 1건\n#3 [^\n]+ → 01\/03\n\n📅 주요 일정/);
  assert.match(output, /━━ 준비 ━━\n#4 .*기한 미정/);
  assert.deepEqual(output.match(/#\d+/g), ["#2", "#1", "#3", "#4"]);
  assert.doesNotMatch(output, /남은 업무가 없습니다|12\/31 광고 시작/);
});

test("KST midnight moves a task from today to overdue. Empty sections and closed work stay hidden", () => {
  const lines = work.processView([
    { ...rows[0], status: "done" },
    { ...rows[0], status: "cancelled" },
    { ...rows[0], status: "archived" },
    { ...rows[0], archived_at: "2026-12-21T01:00:00Z" },
    rows[1],
  ], []);
  const before = work.processSummary(lines, work.koreaDay(new Date("2026-12-21T14:59:59Z")));
  const after = work.processSummary(lines, work.koreaDay(new Date("2026-12-21T15:00:00Z")));
  assert.match(before, /📌 오늘 마감 업무 · 1건\n#2 /);
  assert.doesNotMatch(before, /기한 초과|#1 |남은 업무가 없습니다/);
  assert.match(after, /🚨 기한 초과 업무 · 1건\n#2 .*1일 지남/);
  assert.doesNotMatch(after, /오늘 마감|#1 |남은 업무가 없습니다/);
  assert.equal(work.processSummary({ ...lines, lines: [] }, today), "[12/21 9기 업무 공정]\n남은 업무가 없습니다.");
});

test("approval keeps input order while the daily post uses the updated deadline", () => {
  const preview = work.processSummary(plan, today, true);
  assert.deepEqual(preview.match(/#\d+/g), ["#1", "#2", "#3"]);
  assert.doesNotMatch(preview, /🚨|📌|📅/);
  const moved = work.processView([{ ...rows[1], due_date: "2026-12-28" }], []);
  const output = work.processSummary(moved, "2026-12-22");
  assert.doesNotMatch(output, /🚨|📌|📅/);
  assert.match(output, /━━ 진행 ━━\n#2 .*12\/28/);
});

function fixture() {
  const exports = {},
    env = { TELEGRAM_PROCESS_CHAT_ID: "room" };
  const code = ts.transpileModule(readFileSync("lib/server/work-process.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  runInNewContext(code, {
    exports,
    process: { env },
    require: (key) => (key.endsWith("telegram-todo") ? telegram : { ...work, koreaDay: () => today }),
  });
  const writes = [],
    claims = new Set();
  const tables = {
    os_telegram_chats: { meeting_share_business: "edu" },
    os_profiles: [{ id: "sender", display_name: "가온" }],
    os_process_plans: [{ id: "plan", task_ids: ["1", "2", "3"], plan, cohort: plan.cohort }],
    os_records: rows,
    os_process_posts: { day: today, os_process_plans: { actor: "sender", task_ids: ["1", "2", "3"] } },
  };
  const db = {
    from(table) {
      let result = tables[table],
        error = null;
      return {
        select() {
          return this;
        },
        eq() {
          return this;
        },
        gte() {
          return this;
        },
        is() {
          return this;
        },
        match() {
          return this;
        },
        in() {
          return this;
        },
        insert(value) {
          writes.push({ table, value });
          result = { id: "draft" };
          if (table === "os_process_posts") {
            if (claims.has(value.day)) error = { code: "23505" };
            claims.add(value.day);
          }
          return this;
        },
        update(value) {
          writes.push({ table, value });
          result = { id: "saved" };
          return this;
        },
        single() {
          return this;
        },
        maybeSingle() {
          return this;
        },
        then(fn) {
          return fn({ data: result, error });
        },
      };
    },
  };
  return { db, writes, env, tables, ...exports };
}

test("draft writes no tasks and a different room cannot import", async () => {
  const f = fixture(),
    sender = { actor: "sender", author: "external", chat: "room" },
    message = { message_id: 1, chat: { id: 1 } };
  await f.processMessage(f.db, { ...sender, chat: "other" }, message, sample);
  assert.equal(f.writes.length, 0);
  const preview = await f.processMessage(f.db, sender, message, sample);
  assert.equal(preview.keyboard.inline_keyboard[0].length, 2);
  assert.deepEqual(
    f.writes.map((w) => w.table),
    ["os_process_plans"],
  );
  assert.equal(f.writes[0].value.plan.lines[0].member, "sender");
  assert.equal(f.writes[0].value.plan.lines[1].member, null);
});
test("reply only edits the referenced process for its responsible user", async () => {
  const f = fixture(),
    sender = { actor: "sender", author: "external", chat: "room" },
    msg = { message_id: 5, reply_to_message: { message_id: 4 } };
  f.tables.os_records = rows[0];
  f.tables.os_profiles.push({ id: "someone", display_name: "다른이" });
  await f.processMessage(f.db, { ...sender, actor: "someone" }, msg, "1번 완료");
  assert.equal(f.writes.length, 0);
  await f.processMessage(f.db, sender, msg, "1번 완료");
  assert.equal(f.writes[0].value.status, "done");
  f.tables.os_process_posts = null;
  assert.equal(await f.processMessage(f.db, sender, msg, "1번 완료"), null);
});
test("KST 9am only, delivery is claimed once even for concurrent execution", async () => {
  const f = fixture(),
    sent = [],
    send = async (chat, text) => {
      sent.push({ chat, text });
      return 42;
    };
  const day = new Date("2026-12-21T00:00:00Z");
  f.tables.os_records = [rows[0], rows[1], { ...rows[2], due_date: "2026-12-19" }];
  assert.equal(await f.publishProcesses(f.db, send, new Date("2026-12-20T23:00Z")), 0);
  await Promise.all([f.publishProcesses(f.db, send, day), f.publishProcesses(f.db, send, day)]);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].chat, "room");
  assert.match(sent[0].text, /🚨 기한 초과 업무 · 1건\n#3 .*2일 지남[\s\S]+📌 오늘 마감 업무 · 1건\n#2 /);
  assert.deepEqual(sent[0].text.match(/#\d+/g), ["#3", "#2", "#1"]);
  assert.match(sent[0].text, /2번 완료[\s\S]+공정판 보기/);
  assert.match(sent[0].text, /다음 회의로/);
  assert.equal(f.writes.filter((w) => w.value.message_id === 42).length, 1);
});

test("no profile, stale message and duplicate registration cannot update a task", async () => {
  const f = fixture(),
    sender = { actor: "sender", author: "external", chat: "room" },
    message = { message_id: 1, chat: { id: 1 } };
  assert.match((await f.processMessage(f.db, { ...sender, actor: "" }, message, sample)).text, /승인된/);
  f.tables.os_process_posts.day = "2026-12-20";
  assert.match(
    (await f.processMessage(f.db, sender, { ...message, reply_to_message: { message_id: 4 } }, "1번 완료")).text,
    /오늘/,
  );
  f.db.rpc = async () => ({ data: null, error: { code: "23505" } });
  assert.match((await f.confirmProcess(f.db, sender, "plan", true)).text, /이미 등록/);
  assert.equal(f.writes.length, 0);
});

test("an ambiguous send leaves a claim and cannot post twice", async () => {
  const f = fixture(),
    day = new Date("2026-12-21T00:00:00Z");
  let attempts = 0;
  const send = async () => {
    attempts++;
    throw new Error("timeout");
  };
  await assert.rejects(f.publishProcesses(f.db, send, day), /timeout/);
  assert.equal(await f.publishProcesses(f.db, send, day), 0);
  assert.equal(attempts, 1);
});

test("a typo or duplicate name never clears the assigned member on reply", async () => {
  const f = fixture(),
    sender = { actor: "sender", author: "external", chat: "room" },
    msg = { message_id: 6, reply_to_message: { message_id: 4 } };
  f.tables.os_records = rows[0];
  f.tables.os_profiles.push({ id: "b", display_name: "나래" }, { id: "c", display_name: "나래" });
  for (const name of ["없는이", "나래"]) {
    const result = await f.processMessage(f.db, sender, msg, "1번 담당 " + name);
    assert.match(result.text, /기존 담당자를 유지/);
  }
  assert.equal(f.writes.length, 0);
  f.tables.os_profiles.pop();
  await f.processMessage(f.db, sender, msg, "1번 담당 나래");
  assert.equal(f.writes[0].value.assignee_id, "b");
});
