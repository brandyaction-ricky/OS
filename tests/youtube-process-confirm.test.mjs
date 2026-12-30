import assert from "node:assert/strict";
import test from "node:test";
import { newProjectMeta } from "../lib/youtube-process/project.ts";
import { applyGateAction, canReopen, confirmLog, reopenWhy, dueReminders, editableFields, firstRemindAt, nextRemindAt, quietHours } from "../lib/youtube-process/confirm.ts";

const kst = (date, time) => new Date(`${date}T${time}:00+09:00`).toISOString();
const project = (id = "p1") => ({ id, yp: newProjectMeta({ type: "live", target: "타겟", note: "", refs: [] }, kst("2026-10-17", "09:00")).yp });
const act = (p, action, input = {}, gate = "topic") => ({ ...p, yp: applyGateAction(p, gate, action, { actor: "pd", now: kst("2026-10-17", "10:00"), ...input }) });

test("request → OK opens the 기획안 step; the round counts requests", () => {
  const waiting = act(project(), "request");
  assert.equal(waiting.yp.gates.topic.state, "wait");
  assert.equal(waiting.yp.gates.topic.round, 1);
  const ok = act(waiting, "ok", { actor: "ceo" });
  assert.equal(ok.yp.gates.topic.state, "ok");
  assert.equal(ok.yp.stage, "draft");
  assert.equal(ok.yp.gates.topic.decidedBy, "ceo");
});

test("컨펌 요청 (owner request 2026-11-02): the PD picks an approver; the request waits and the PD may still confirm", () => {
  const waiting = act(project(), "request", { to: "ceo" });
  assert.deepEqual([waiting.yp.gates.topic.state, waiting.yp.gates.topic.requestedTo, waiting.yp.gates.topic.requestedBy], ["wait", "ceo", "pd"]);
  assert.equal(act(project(), "request").yp.gates.topic.requestedTo, undefined);
  assert.equal(act(waiting, "confirm").yp.stage, "draft");
  assert.equal(act(waiting, "cancel").yp.gates.topic.state, "none");
});

test("수정 요청 needs ticked fields and a memo; every field stays open until the step is confirmed (staff feedback 2026-10-26)", () => {
  const waiting = act(project(), "request");
  assert.throws(() => act(waiting, "changes", { fields: [], memo: "x" }), /고칠 칸/);
  assert.throws(() => act(waiting, "changes", { fields: ["topic.title"], memo: " " }), /메모/);
  assert.throws(() => act(waiting, "changes", { fields: ["nope"], memo: "x" }), /고칠 칸/);
  const changes = act(waiting, "changes", { actor: "ceo", fields: ["topic.title", "topic.target"], memo: "타겟을 좁혀 주세요" });
  assert.equal(editableFields(changes, "topic"), "all");
  assert.equal(editableFields(waiting, "topic"), "all");
  assert.equal(editableFields(project(), "topic"), "all");
  assert.deepEqual(editableFields(act(waiting, "ok", { actor: "ceo" }), "topic"), []);
});

test("PD 컨펌 (owner decision 2026-10-26): the PD confirms and the next step opens; the 대표 reads it in 컨펌 기록 and may send it back", () => {
  const ok = act(project(), "confirm");
  assert.deepEqual([ok.yp.gates.topic.state, ok.yp.gates.topic.self, ok.yp.gates.topic.decidedBy, ok.yp.stage], ["ok", true, "pd", "draft"]);
  assert.throws(() => act(ok, "confirm"), /컨펌할 수 없어요/);
  // From a 수정 요청, a 보류 or a request still waiting from before, too.
  const changes = act(act(project(), "request"), "changes", { actor: "ceo", fields: ["topic.title"], memo: "제목" });
  assert.equal(act(changes, "confirm").yp.stage, "draft");
  assert.equal(act(act(project(), "request"), "confirm").yp.gates.topic.state, "ok");
  const short = { ...project(), yp: { ...project().yp, topic: { ...project().yp.topic, type: "short" } } };
  // A 숏폼's 주제 confirm opens its 대본 (2026-10-28), and the 대본 확정 opens 제작.
  assert.equal(act(short, "confirm").yp.stage, "draft");
  assert.equal(applyGateAction(act(short, "confirm"), "draft", "confirm", { actor: "pd", now: "2026-10-28T00:00:00Z" }).stage, "make");
  assert.deepEqual(confirmLog([ok, project("p2")], Date.parse(kst("2026-10-18", "10:00"))).fresh.map(row => [row.project.id, row.steps[0].gate, row.steps[0].self]), [["p1", "topic", true]]);
  // 되돌리기 sends it back to the PD as a 수정 요청 (every field open, no reminder to the 대표); the next confirm returns to where it was.
  const later = { ...ok, yp: { ...ok.yp, stage: "outline" } };
  const back = act(later, "revert", { actor: "ceo", memo: "타겟을 다시 봐요" });
  assert.deepEqual([back.yp.stage, back.yp.gates.topic.state, back.yp.gates.topic.memo, back.yp.gates.topic.fields], ["topic", "changes", "타겟을 다시 봐요", []]);
  assert.equal(editableFields(back, "topic"), "all");
  assert.deepEqual(dueReminders([back], kst("2026-10-30", "10:00")), []);
  assert.equal(act(back, "confirm").yp.stage, "outline");
  assert.equal(act(later, "revert", { actor: "ceo" }).yp.gates.topic.memo, "대표가 이 단계로 되돌렸어요.");
});

test("re-requesting without editing anything after 수정 요청 needs a one-line reason (수용 6)", () => {
  const changes = act(act(project(), "request"), "changes", { actor: "ceo", fields: ["topic.title"], memo: "제목", now: kst("2026-10-17", "11:00") });
  assert.throws(() => act(changes, "request", { now: kst("2026-10-17", "12:00") }), (error) => error.code === "REPLY_REQUIRED");
  const replied = act(changes, "request", { now: kst("2026-10-17", "12:00"), reply: "지금 제목이 맞다고 봐요" });
  assert.equal(replied.yp.gates.topic.pdReply, "지금 제목이 맞다고 봐요");
  const edited = { ...changes, yp: { ...changes.yp, contentUpdatedAt: kst("2026-10-17", "11:30") } };
  assert.equal(act(edited, "request", { now: kst("2026-10-17", "12:00") }).yp.gates.topic.state, "wait");
});

test("cancel restores what was there before the request; hold needs a reason", () => {
  const changes = act(act(project(), "request"), "changes", { actor: "ceo", fields: ["topic.note"], memo: "메모" });
  const again = act({ ...changes, yp: { ...changes.yp, contentUpdatedAt: kst("2026-10-18", "09:00") } }, "request", { now: kst("2026-10-18", "10:00") });
  const cancelled = act(again, "cancel");
  assert.equal(cancelled.yp.gates.topic.state, "changes");
  assert.deepEqual(cancelled.yp.gates.topic.fields, ["topic.note"]);
  assert.throws(() => act(act(project(), "request"), "hold", { reason: "" }), /보류 사유/);
  assert.equal(act(act(project(), "request"), "hold", { reason: "다음 달에" }).yp.gates.topic.state, "hold");
});

test("an approver can take back an OK; confirming again returns to where the project was", () => {
  const ok = act(act(project(), "request"), "ok", { actor: "ceo" });
  const outlineStage = { ...ok, yp: { ...ok.yp, stage: "outline" } };
  const reverted = act(outlineStage, "revert", { actor: "ceo" });
  assert.equal(reverted.yp.stage, "topic");
  assert.equal(reverted.yp.gates.topic.state, "wait");
  assert.throws(() => act(reverted, "cancel"), /취소할 수 없어요/);
  assert.equal(act(reverted, "ok", { actor: "ceo" }).yp.stage, "outline");
  assert.throws(() => act(project(), "revert"), /되돌릴 수 없어요/);
});

test("수정 요청 and 보류 pressed by mistake go back to the same waiting request, until the video moves on", () => {
  const asked = act(project(), "request");
  for (const [action, extra] of [["changes", { fields: ["topic.title"], memo: "제목" }], ["hold", { reason: "겹쳐요" }]]) {
    const decided = act(asked, action, { actor: "ceo", ...extra }), back = act(decided, "revert", { actor: "ceo" }).yp.gates.topic;
    assert.deepEqual([back.state, back.round, back.requestedAt, back.requestedBy, back.requestedTo, back.memo], ["wait", asked.yp.gates.topic.round, asked.yp.gates.topic.requestedAt, asked.yp.gates.topic.requestedBy, "ceo", undefined]);
  }
  const moved = act(asked, "hold", { actor: "ceo", reason: "겹쳐요" });
  assert.throws(() => act({ ...moved, yp: { ...moved.yp, stage: "make" } }, "revert", { actor: "ceo" }), /되돌릴 수 없어요/);
});

test("reminders: 6 hours later, but never 22:00–08:00 KST (수용 7)", () => {
  assert.equal(quietHours(kst("2026-10-17", "22:30")), true);
  assert.equal(quietHours(kst("2026-10-17", "08:00")), false);
  // A 22:30 request is first announced at 08:00 the next morning.
  assert.equal(firstRemindAt(kst("2026-10-17", "22:30")), kst("2026-10-18", "08:00"));
  assert.equal(firstRemindAt(kst("2026-10-18", "03:00")), kst("2026-10-18", "08:00"));
  assert.equal(nextRemindAt(kst("2026-10-17", "10:00")), kst("2026-10-17", "16:00"));
  assert.equal(nextRemindAt(kst("2026-10-17", "17:00")), kst("2026-10-18", "08:00"));
  // Requests made overnight all fall due together at 08:00 → one batch notification.
  const a = act(project("a"), "request", { now: kst("2026-10-17", "22:30") });
  const b = act(project("b"), "request", { now: kst("2026-10-18", "01:10") });
  assert.equal(dueReminders([a, b], kst("2026-10-18", "07:45")).length, 0);
  assert.equal(dueReminders([a, b], kst("2026-10-18", "08:45")).length, 2);
});

test("컨펌 기록: one row per video newest first; a week later it tidies itself away, a hold stays until it is settled", () => {
  const now = Date.parse(kst("2026-10-20", "09:00"));
  const waits = act(project("a"), "request", { now: kst("2026-10-19", "09:00") });
  const old = act(act(project("b"), "request", { now: kst("2026-10-01", "09:00") }), "ok", { actor: "ceo", now: kst("2026-10-02", "09:00") });
  const edge = act(act(project("c"), "request", { now: kst("2026-10-01", "09:00") }), "ok", { actor: "ceo", now: kst("2026-10-13", "09:01") });
  const held = act(act(project("d"), "request", { now: kst("2026-10-01", "09:00") }), "hold", { actor: "ceo", reason: "보류", now: kst("2026-10-01", "10:00") });
  const two = structuredClone(old); two.id = "e";
  two.yp.gates.draft = { ...two.yp.gates.topic, self: true, decidedAt: kst("2026-10-19", "20:00") };
  const test = structuredClone(edge); test.yp.isTest = true;
  const log = confirmLog([waits, old, edge, held, two, test], now);
  assert.deepEqual(log.fresh.map(row => row.project.id), ["d", "e", "c"]);
  assert.deepEqual(log.fresh[1].steps.map(step => [step.gate, step.self]), [["draft", true], ["topic", false]]);
  assert.deepEqual(log.past.map(row => row.project.id), ["b"]);
});

// 로건 QA 10/30: a typo in a confirmed step needed someone else; the PD reopens their own 컨펌 from the very next step.
test("다시 열기: the PD reopens their own 컨펌 from the next step only, and confirming again comes back there", () => {
  const ok = act(project(), "confirm");
  assert.equal(canReopen(ok, "topic"), true);
  const open = act(ok, "reopen");
  assert.deepEqual([open.yp.stage, open.yp.gates.topic.state, editableFields(open, "topic")], ["topic", "none", "all"]);
  assert.equal(act(open, "confirm").yp.stage, "draft");
  // Not from further on (the 대표's 되돌리기), not a 대표 OK, not a step still open.
  const later = { ...ok, yp: { ...ok.yp, stage: "outline" } };
  assert.equal(canReopen(later, "topic"), false);
  assert.throws(() => act(later, "reopen"), /다시 열 수 있어요/);
  assert.throws(() => act(act(act(project(), "request"), "ok", { actor: "ceo" }), "reopen"), /다시 열 수 있어요/);
  assert.throws(() => act(project(), "reopen"), /다시 열 수 있어요/);
});

// 로건 수정 요청 11-02 (e1afec79 · eaf19dee): the browser dialog never showed (nothing reopened), and a step that cannot reopen said nothing.
test("다시 열기 asks on the page, and a step that cannot reopen says why", async () => {
  const ok = act(project(), "confirm");
  assert.equal(reopenWhy(ok, "topic"), "");
  assert.match(reopenWhy({ ...ok, yp: { ...ok.yp, stage: "outline" } }, "topic"), /대표에게 되돌리기/);
  assert.match(reopenWhy(act(act(project(), "request"), "ok", { actor: "ceo" }), "topic"), /대표가 컨펌한 단계/);
  assert.equal(reopenWhy(project(), "topic"), "");
  const { readFile } = await import("node:fs/promises");
  const frame = await readFile(new URL("../components/youtube-process-frame.tsx", import.meta.url), "utf8");
  const button = frame.slice(frame.indexOf("export function ReopenButton"), frame.indexOf("export function GateNotes"));
  assert.doesNotMatch(button, /window\.confirm/);
  assert.match(button, /setAsking\(true\)/);
});
