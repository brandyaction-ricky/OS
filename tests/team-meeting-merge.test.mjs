import assert from "node:assert/strict";
import test from "node:test";
import { meetingHasOwnWork, mergeMeetingFields, pendingReview } from "../lib/team/meeting-merge.ts";
import { withMeetingTerms } from "../lib/meeting-review.ts";

const base = { title: "주간 회의", startsAt: "2026-12-16T10:00", content: "1. 시작", agenda: "- 안건", summary: "", items: [{ id: "a", kind: "open", text: "미결", state: "pending" }],
  visibility: "team", attendees: ["u1", "u2"], brand: "myin", projectId: "" };

test("different fields changed on two screens both survive", () => {
  const mine = { ...base, agenda: "- 안건\n- 내 안건" }, theirs = { ...base, title: "주간 회의 (변경)", attendees: ["u1", "u2", "u3"] };
  const { merged, conflicts } = mergeMeetingFields(base, mine, theirs);
  assert.deepEqual(conflicts, []);
  assert.equal(merged.title, "주간 회의 (변경)"); assert.equal(merged.agenda, "- 안건\n- 내 안건"); assert.deepEqual(merged.attendees, ["u1", "u2", "u3"]);
});

test("notes both people only added to keep both additions", () => {
  const { merged, conflicts } = mergeMeetingFields(base, { ...base, content: "1. 시작\n2. 내 메모" }, { ...base, content: "1. 시작\n3. 녹음 받아쓴 글" });
  assert.deepEqual(conflicts, []);
  assert.equal(merged.content, "1. 시작\n3. 녹음 받아쓴 글\n\n2. 내 메모");
});

test("the same field rewritten differently on both sides asks", () => {
  const { conflicts } = mergeMeetingFields(base, { ...base, content: "다시 씀 A" }, { ...base, content: "다시 씀 B" });
  assert.deepEqual(conflicts, ["content"]);
});

test("items merge by id; one item changed differently on both sides asks", () => {
  const added = { id: "b", kind: "decision", text: "내가 추가", state: "pending" }, theirsAdded = { id: "c", kind: "task", text: "남이 추가", state: "pending" };
  const ok = mergeMeetingFields(base, { ...base, items: [...base.items, added] }, { ...base, items: [...base.items, theirsAdded] });
  assert.deepEqual(ok.merged.items.map(item => item.id), ["a", "c", "b"]);
  const clash = mergeMeetingFields(base, { ...base, items: [{ ...base.items[0], state: "accepted" }] }, { ...base, items: [{ ...base.items[0], state: "discarded" }] });
  assert.deepEqual(clash.conflicts, ["items"]);
});

test("a meeting holding only carried items is empty and has nothing to review", () => {
  const carried = { description: "", metadata: { summary: "", items: [{ id: "x", kind: "open", text: "지난 미결", state: "pending", source: "ai", carried: true }, { id: "y", kind: "task", text: "할 일", state: "pending" }] } };
  assert.equal(meetingHasOwnWork(carried), false);
  assert.equal(pendingReview(carried), 1, "an unmarked old item still counts");
  const written = { ...carried, description: "메모", metadata: { ...carried.metadata, items: [...carried.metadata.items, { id: "z", kind: "decision", text: "새 결정", state: "pending", source: "ai" }] } };
  assert.equal(meetingHasOwnWork(written), true);
  assert.equal(pendingReview(written), 2);
});

test("the company term dictionary rewrites every AI line", () => {
  const out = withMeetingTerms({ summary: "- 마인 광고", decisions: ["브액 채널은 유지하기로 했다"], pending: [], todos: [{ title: "브액 원고를 쓴다", assignee: "", dueDate: "", dueLabel: "" }] }, [{ from: "브액", to: "브랜디액션" }]);
  assert.equal(out.summary, "- 마이인 광고");
  assert.equal(out.decisions[0], "브랜디액션 채널은 유지하기로 했다");
  assert.equal(out.todos[0].title, "브랜디액션 원고를 쓴다");
});
