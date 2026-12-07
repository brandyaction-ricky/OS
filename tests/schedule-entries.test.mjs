import assert from "node:assert/strict";
import test from "node:test";
import { applyScheduleEntryChange, scheduleEntryProblem } from "../lib/youtube-process/schedule-entries.ts";

// 콘텐츠 일정 › 일정 추가: rows added by hand without a video project.
const who = (newId = "e1") => ({ name: "리키", now: "2026-12-07T01:00:00.000Z", newId });
const row = { date: "2026-12-10", title: " 평생직업 쇼츠 ", kind: "쇼츠", assigneeId: null, memo: "" };

test("an entry needs a real date, a title and a known kind", () => {
  assert.equal(scheduleEntryProblem(row), "");
  assert.equal(scheduleEntryProblem({ ...row, date: "" }), "날짜를 골라 주세요.");
  assert.equal(scheduleEntryProblem({ ...row, date: "2026-13-40" }), "날짜를 골라 주세요.");
  assert.equal(scheduleEntryProblem({ ...row, title: "  " }), "무엇이 올라가는지 제목을 써 주세요.");
  assert.equal(scheduleEntryProblem({ ...row, kind: "블로그" }), "종류를 골라 주세요.");
});

test("add, move, remove; a removed entry cannot be changed again", () => {
  let list = applyScheduleEntryChange([], { action: "add", entry: row }, who());
  assert.deepEqual(list, [{ id: "e1", date: "2026-12-10", title: "평생직업 쇼츠", kind: "쇼츠", assigneeId: null, memo: "", by: "리키", at: "2026-12-07T01:00:00.000Z" }]);
  list = applyScheduleEntryChange(list, { action: "update", id: "e1", entry: { ...row, date: "2026-12-12" } }, who("x"));
  assert.equal(list[0].date, "2026-12-12"); assert.equal(list[0].id, "e1"); assert.equal(list[0].by, "리키");
  list = applyScheduleEntryChange(list, { action: "remove", id: "e1" }, who());
  assert.deepEqual(list, []);
  assert.throws(() => applyScheduleEntryChange(list, { action: "remove", id: "e1" }, who()), /이미 지워진/);
  assert.throws(() => applyScheduleEntryChange([], { action: "add", entry: { ...row, title: "" } }, who()), /제목/);
});
