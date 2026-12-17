import assert from "node:assert/strict";
import test from "node:test";
import { confirmCarried, meetingHasOwnWork, mergeMeetingFields, pendingReview, unresolvedOpenItems } from "../lib/team/meeting-merge.ts";
import { readFileSync } from "node:fs";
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

// 2026-12-17 요청: 지난 미결 해결 · 업무로 · 다음 회의로, applied at 확정; every unresolved 미결 reaches the next meeting.
test("11 carried 미결 with 2 해결 and 1 업무로 leave 8 for the next meeting", () => {
  const open = Array.from({ length: 11 }, (_, index) => ({ id: `o${index}`, kind: "open", text: `미결 ${index}`, state: "pending", carried: true }));
  const chosen = open.map((item, index) => index < 2 ? { ...item, resolution: "resolved", resolutionNote: "결론 남", resolutionBy: "ai" }
    : index === 2 ? { ...item, resolution: "task", ownerId: "u1", dueOn: "2026-12-20" } : index === 3 ? { ...item, resolution: "next" } : item);
  const confirmed = chosen.map(confirmCarried);
  assert.deepEqual(confirmed.slice(0, 2).map(item => item.state), ["discarded", "discarded"]);
  assert.equal(confirmed[0].resolutionNote, "결론 남", "a 해결 keeps its reason in the record");
  assert.deepEqual([confirmed[2].kind, confirmed[2].state, confirmed[2].ownerId], ["task", "accepted", "u1"]);
  const meetings = [{ starts_at: "2026-12-10T01:00:00Z", metadata: { items: open } }, { starts_at: "2026-12-17T01:00:00Z", metadata: { items: confirmed } }];
  assert.equal(unresolvedOpenItems(meetings).length, 8);
});

test("a 미결 no later meeting took over still counts; one a later meeting closed does not", () => {
  const meetings = [
    { starts_at: "2026-12-01T01:00:00Z", metadata: { items: [{ id: "a", kind: "open", text: "옛 미결", state: "pending" }, { id: "b", kind: "open", text: "닫힌 미결", state: "pending" }] } },
    { starts_at: "2026-12-08T01:00:00Z", metadata: { items: [{ id: "c", kind: "open", text: "닫힌 미결", state: "discarded", resolution: "resolved" }, { id: "d", kind: "open", text: "새 미결", state: "pending" }] } },
    { starts_at: "2026-12-15T01:00:00Z", metadata: { items: [{ id: "e", kind: "task", text: "새 미결", state: "accepted" }] } },
  ];
  assert.deepEqual(unresolvedOpenItems(meetings).map(item => item.text), ["옛 미결"]);
});

test("a proposal never closes anything before 확정, and other items pass through", () => {
  const proposed = { id: "p", kind: "open", text: "미결", state: "pending", resolution: "resolved", resolutionBy: "ai" };
  assert.equal(unresolvedOpenItems([{ starts_at: "2026-12-17", metadata: { items: [proposed] } }]).length, 1);
  const decision = { id: "x", kind: "decision", text: "결정", state: "pending" };
  assert.equal(confirmCarried(decision), decision);
});

test("only this meeting's own summary puts the ✓ on 자동 정리; others see who can confirm", () => {
  const source = readFileSync(new URL("../components/team/meeting-actions.tsx", import.meta.url), "utf8");
  assert.match(source, /const hasAi = Boolean\(summary\.trim\(\)\);/);
  assert.match(source, /자동 정리 필요/);
  assert.match(source, /\{ownerName\} 님이 확정할 수 있어요/);
  assert.match(source, /검토하고 확정하기/);
});
