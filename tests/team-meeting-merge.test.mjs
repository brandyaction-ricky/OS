import assert from "node:assert/strict";
import test from "node:test";
import { AGENDA_PICKS, applyCarriedReview, carriedChoice, carriedContext, carriedReason, chooseCarried, confirmCarried, keepEarlierSolved, meetingBackground, meetingHasOwnWork, mergeMeetingFields, nextAgenda, openItemHistory, ownNote, pendingReview, readTodoLine, same, STALE_AFTER, todoAsWork, unfoldSame, unresolvedOpenItems } from "../lib/team/meeting-merge.ts";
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
  assert.match(source, /참석자나 관리자가 확정할 수 있어요/);
  assert.match(source, /검토하고 확정하기/);
});

// 2026-12-22 요청: 지난 미결이 계속 쌓이는 문제.
const QUIET = "오늘 회의에서 이야기 없음";
const meet = (day, items, extra = {}) => ({ id: day, title: "마이인 회의", starts_at: `2026-12-${day}T01:00:00Z`, metadata: { summary: "정리", items, ...extra } });
const open = (id, text, extra = {}) => ({ id, kind: "open", text, state: "pending", ...extra });

test("an earlier 해결 is not overwritten by 「이야기 없음」, even when that meeting was confirmed later; talk of today wins", () => {
  const meetings = [meet("16", [open("a", "QA 담당")]), meet("18", [open("b", "QA 담당", { carried: true, state: "discarded", resolution: "resolved", resolutionBy: "ai", resolutionNote: "각자 맡은 것을 본다" })])];
  const at = meet("21", []), item = open("c", "QA 담당", { carried: true });
  const history = openItemHistory(item, at, meetings);
  assert.equal(history.from.id, "16");
  const review = reason => applyCarriedReview([item], [{ id: "c", action: "next", reason, assignee: "", dueDate: "" }], () => history, () => undefined)[0];
  assert.deepEqual([review(QUIET).resolution, review(QUIET).resolutionNote], ["resolved", "12/18 마이인 회의에서 해결로 확정 · 각자 맡은 것을 본다"]);
  assert.deepEqual([review("다시 정하기로 함").resolution, review("다시 정하기로 함").resolutionNote], ["next", "다시 정하기로 함 · 12/18 마이인 회의에서 해결로 확정 · 각자 맡은 것을 본다"]);
  assert.match(carriedContext(history), /12\/16 마이인 회의에서 나옴 · 12\/18 마이인 회의에서 해결로 확정/);
  // The proposal, still unconfirmed, reaches the next meeting in the same words.
  const next = openItemHistory(open("d", "QA 담당", { carried: true }), meet("23", []), [...meetings, meet("21", [review(QUIET)])]);
  assert.equal(next.solved, "12/18 마이인 회의에서 해결로 확정 · 각자 맡은 것을 본다");
  // A person who chose 다음 회의로 after seeing it is not asked again.
  const kept = openItemHistory(open("d", "QA 담당", { carried: true }), meet("23", []), [...meetings, meet("21", [open("c", "QA 담당", { carried: true, resolution: "next", resolutionBy: "person" })])]);
  assert.equal(kept.solved, undefined);
  assert.equal(keepEarlierSolved({ ...item, resolution: "next", resolutionBy: "person" }, history).resolution, "next");
});

test("three meetings in a row without a word make a 정리 후보; talk, a new question or a person's 계속 두기 starts over", () => {
  const quiet = id => open(id, "재고 처리", { carried: true, resolution: "next", resolutionBy: "ai", resolutionNote: QUIET });
  const line = [meet("07", [open("a", "재고 처리")]), meet("14", []), meet("18", [quiet("b")])];
  assert.equal(openItemHistory(quiet("c"), meet("21", []), line).quiet, STALE_AFTER, "14일(안 나옴) · 18일 · 21일");
  assert.equal(openItemHistory(quiet("c"), meet("21", [], { summary: "" }), line).quiet, 2, "a meeting not organised yet does not count");
  assert.equal(openItemHistory(quiet("c"), meet("21", []), [...line.slice(0, 2), meet("18", [open("b", "재고 처리", { carried: true, resolution: "next", resolutionBy: "ai", resolutionNote: "업체에 물어보는 중" })])]).quiet, 1);
  assert.equal(openItemHistory(quiet("c"), meet("21", []), [...line.slice(0, 2), meet("18", [open("b", "재고 처리", { carried: true, resolution: "next", resolutionBy: "person" })])]).quiet, 1);
  assert.equal(openItemHistory(open("n", "새 질문"), meet("21", []), line).quiet, 0);
});

test("미결 asking the same thing fold into one, close together, and can be taken apart for good", () => {
  const items = [open("a", "반영됐는지 자세히 확인", { carried: true }), open("b", "반영됐는지 확인", { carried: true }), open("c", "다른 일", { carried: true }), open("p", "사람이 고른 것", { carried: true, resolution: "next", resolutionBy: "person" })];
  const propose = (id, sameAs = "", action = "next") => ({ id, action, reason: action === "next" ? QUIET : "끝남", assignee: "", dueDate: "", sameAs });
  const run = (list, proposals) => applyCarriedReview(list, proposals, () => ({ quiet: 0 }), () => undefined);
  const [first, ...rest] = run(items, [propose("a", "b"), propose("b", "a", "resolved"), propose("c"), propose("p", "a")]);
  assert.deepEqual([first, ...rest].map(item => item.id), ["b", "c", "p"], "a pair pointing at each other keeps one; a person's choice is never folded");
  assert.deepEqual([first.resolution, first.same.map(item => item.text)], ["resolved", ["반영됐는지 자세히 확인"]]);
  // Closing the group closes every one of them, in older meetings too.
  assert.deepEqual(unresolvedOpenItems([meet("14", items.slice(0, 2)), meet("21", [confirmCarried(first)])]), []);
  assert.equal(unresolvedOpenItems([meet("14", items.slice(0, 2)), meet("21", [{ ...first, resolution: "next" }])]).length, 1);
  const apart = unfoldSame([first], "b");
  assert.deepEqual(apart.map(item => [item.id, item.same]), [["b", undefined], ["a", undefined]]);
  assert.equal(run(apart.map(item => ({ ...item, resolutionBy: undefined })), [propose("a", "b"), propose("b")]).length, 2);
  // Folded again by a later meeting: nothing is lost on the way.
  const [again] = run([{ ...first, resolutionBy: "ai" }, items[2]], [propose("b", "c"), propose("c")]);
  assert.deepEqual(again.same.map(item => item.id).sort(), ["a", "b"]);
});

test("the AI also gets what was settled and worked on since, newest first, never the meeting's own", () => {
  const decision = (text, state = "accepted") => ({ id: text, kind: "decision", text, state });
  const lines = meetingBackground(meet("21", [decision("오늘 결정")]), [meet("14", [decision("옛 결정")]), meet("18", [decision("새 결정"), decision("버림", "discarded")]), meet("21", [decision("오늘 결정")])],
    [{ title: "끝난 일", status: "done", updated_at: "2026-12-19T01:00:00Z" }, { title: "하는 일", status: "todo", updated_at: "2026-12-20T01:00:00Z" }, { title: "취소", status: "cancelled", updated_at: "2026-12-20T01:00:00Z" }]);
  assert.deepEqual(lines, ["결정 12/18: 새 결정", "결정 12/14: 옛 결정", "업무 진행 중: 하는 일", "업무 완료 12/19: 끝난 일"]);
});

test("a 지난 미결 nobody talked about goes to the 보관함 at 확정; talk, a new question or a person's choice stays for the next meeting (2026-12-22)", () => {
  const carried = (id, extra = {}) => open(id, `미결 ${id}`, { carried: true, ...extra });
  const ai = (resolution, resolutionNote) => ({ resolution, resolutionBy: "ai", resolutionNote });
  assert.deepEqual([carried("a"), carried("b", ai("next", QUIET)), carried("c", ai("parked", "업무 「가」 진행 중")), carried("d", ai("next", "업체 답을 기다림")), carried("e", { resolution: "next", resolutionBy: "person", resolutionNote: QUIET }), open("f", "새 질문"), open("g", "[할일] 가", { source: "telegram" })]
    .map(item => [carriedChoice(item), confirmCarried(item).state, confirmCarried(item).resolution]), [
    ["parked", "pending", "parked"], ["parked", "pending", "parked"], ["parked", "pending", "parked"], ["next", "pending", "next"], ["next", "pending", "next"], ["next", "pending", undefined], ["parked", "pending", "parked"]]);
  // An earlier 해결 still shows over 보관함, and a folded group goes on when one of it was talked about.
  const solved = { quiet: 1, solved: "12/18 마이인 회의에서 해결로 확정" };
  assert.equal(applyCarriedReview([carried("a")], [{ id: "a", action: "parked", reason: QUIET, assignee: "", dueDate: "" }], () => solved, () => undefined)[0].resolution, "resolved");
  const [group] = applyCarriedReview([carried("a"), carried("b")], [{ id: "a", action: "parked", reason: QUIET, assignee: "", dueDate: "" }, { id: "b", action: "next", reason: "내일까지 답", assignee: "", dueDate: "", sameAs: "a" }], () => ({ quiet: 0 }), () => undefined);
  assert.deepEqual([group.id, group.resolution, group.resolutionNote], ["a", "next", "내일까지 답"]);
});

test("the next agenda takes everything a person kept, then the newest up to the limit; nothing is lost from the 보관함", () => {
  const meetings = [meet("14", [open("o", "옛 질문"), open("z", "닫힌 것")]), meet("18", [open("w", "확정 안 된 해결 제안", { carried: true, resolution: "resolved", resolutionBy: "ai" })]),
    meet("21", [open("z2", "닫힌 것", { carried: true, state: "discarded", resolution: "resolved" }), open("p", "이야기 없던 것", { carried: true, resolution: "parked" }), open("k", "사람이 남긴 것", { carried: true, resolution: "next", resolutionBy: "person" }), open("n", "새 질문")])];
  const texts = list => list.map(item => item.text), first = nextAgenda(meetings);
  assert.deepEqual(texts(first.picked), ["사람이 남긴 것", "새 질문", "확정 안 된 해결 제안", "옛 질문"]);
  assert.deepEqual(texts(first.parked), ["이야기 없던 것"]);
  const kept = Array.from({ length: 7 }, (_, n) => open(`k${n}`, `남긴 것 ${n}`, { carried: true, resolution: "next", resolutionBy: "person" }));
  const many = nextAgenda([meet("21", [...kept, open("n", "새 질문")])]);
  assert.deepEqual([many.picked.length, texts(many.parked)], [7, ["새 질문"]], "a person's choice is never cut");
  assert.equal(nextAgenda([meet("21", Array.from({ length: 9 }, (_, n) => open(`n${n}`, `새 질문 ${n}`)))]).picked.length, AGENDA_PICKS);
  // Taken out of the 보관함 into a newer meeting, or closed there: that meeting decides from then on.
  assert.deepEqual(texts(nextAgenda([...meetings, meet("23", [open("p2", "이야기 없던 것", { carried: true, state: "discarded", resolution: "resolved", resolutionBy: "person" })])]).parked), []);
});

// 2026-12-30 요청 -----------------------------------------------------------------------------------------------------------
test("an item the database gives back with its keys in another order is the same item", () => {
  assert.ok(same([{ id: "a", text: "x", source: "ai", topic: undefined }], [{ source: "ai", text: "x", id: "a" }]));
  assert.ok(!same([{ id: "a" }, { id: "b" }], [{ id: "b" }, { id: "a" }]));
});

test("됐음 pressed in the meeting stays 해결 after 자동 정리 and at 확정", () => {
  const item = { id: "a", kind: "open", text: "장소", state: "pending", carried: true };
  const pressed = chooseCarried(item, "resolved");
  const [after] = applyCarriedReview([pressed], [{ id: "a", action: "next", reason: "다시 이야기함", assignee: "", dueDate: "" }], () => ({ quiet: 0 }));
  assert.deepEqual([after.resolution, after.resolutionBy], ["resolved", "person"]);
  assert.equal(carriedReason(after), "AI 제안: 다음 회의로 · 근거: 다시 이야기함");
  assert.equal(ownNote(after), "", "the AI's reason for another answer is not the person's");
  assert.deepEqual([confirmCarried(after).state, confirmCarried(after).resolution], ["discarded", "resolved"]);
  assert.equal(chooseCarried(pressed).resolutionBy, undefined, "pressed again: back to no answer");
});

test("a person who changes the AI's answer sees which was whose", () => {
  const ai = { id: "a", kind: "open", text: "장소", state: "pending", carried: true, resolution: "resolved", resolutionBy: "ai", resolutionNote: "「됐고」" };
  assert.equal(carriedReason(ai), "AI 제안: 해결 · 근거: 「됐고」");
  const changed = chooseCarried(chooseCarried(ai, "next"), "task");
  assert.deepEqual([changed.resolution, changed.aiResolution, carriedReason(changed)], ["task", "resolved", "AI 제안: 해결 · 근거: 「됐고」"]);
  assert.equal(ownNote(chooseCarried(changed, "resolved")), "「됐고」");
});

test("a person's choice wins over the AI's answer saved from another screen", () => {
  const was = { id: "a", kind: "open", text: "장소", state: "pending", carried: true };
  const mine = chooseCarried(was, "resolved"), theirs = { ...was, resolution: "parked", resolutionBy: "ai", resolutionNote: "오늘 회의에서 이야기 없음" };
  for (const [a, b] of [[mine, theirs], [theirs, mine]]) {
    const { merged, conflicts } = mergeMeetingFields({ ...base, items: [was] }, { ...base, items: [a] }, { ...base, items: [b] });
    assert.deepEqual([conflicts, merged.items[0].resolutionBy], [[], "person"]);
  }
});

test("a 텔레그램 할일 is 업무 with its person; silence keeps it 업무; it becomes a task by its content", () => {
  assert.deepEqual(readTodoLine("- [할일] 자료 · 표 올리기 · 직원A · 업무 소통방 · https://t.me/c/1/2"), { content: "자료 · 표 올리기", names: ["직원A", "직원A"] });
  assert.equal(readTodoLine("[할일] 표 정리 담당 직원B · 직원A · 방").names[0], "직원B");
  assert.deepEqual(readTodoLine("[할일] 촬영 준비"), { content: "촬영 준비", names: [] });
  const todo = todoAsWork({ id: "a", kind: "open", source: "telegram", carried: true, text: "[할일] 자료 올리기 · 직원A · 방", state: "pending" }, name => name === "직원A" ? "p1" : undefined);
  assert.deepEqual([todo.resolution, todo.ownerId], ["task", "p1"]);
  const [quiet] = applyCarriedReview([todo], [{ id: "a", action: "parked", reason: "오늘 회의에서 이야기 없음", assignee: "", dueDate: "" }], () => ({ quiet: 0 }));
  assert.equal(quiet.resolution, "task");
  const [done] = applyCarriedReview([todo], [{ id: "a", action: "resolved", reason: "「올렸고」", assignee: "", dueDate: "" }], () => ({ quiet: 0 }));
  assert.equal(done.resolution, "resolved");
  const task = confirmCarried(todo);
  assert.deepEqual([task.kind, task.state, task.text, task.ownerId], ["task", "accepted", "자료 올리기", "p1"]);
});
