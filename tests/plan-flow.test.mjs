import assert from "node:assert/strict";
import test from "node:test";
import { addFlowPart, canMoveFlowPart, filledFlow, FLOW_FRAME, flowProblem, flowText, moveFlowLine, moveFlowPart, readFlow, setFlowLine, writeFlow } from "../lib/youtube-process/flow.ts";
import { draftMissing, PLAN_FIELD_KEY } from "../lib/youtube-process/stages.ts";
import { GATE_FIELDS } from "../lib/youtube-process/confirm.ts";

// 영상 흐름 목차 (요청 2026-12-24): markdown in, headings and lists out, nothing written ever lost.
const md = `### 서론: 마케팅이 어려운 이유
- 열심히 홍보해도 안 팔리는 이유
- 마케팅의 뜻

### 본론 1: 고객이 구매하기까지의 4단계
- 인지 → 관심 → 고려 → 구매의 뜻

### 본론 2: 가장 중요한 단계, 재구매
- 구매한 고객이 다시 사게 하는 방법

### 결론: 내 사업에 적용하는 방법
- 내 고객이 멈춘 단계 찾기`;

test("the 목차 reads and writes back the same, also while a line is being typed", () => {
  assert.equal(writeFlow(readFlow(md)), md);
  const typing = "### 서론: 마케팅 \n- 뜻 \n- ";
  assert.equal(writeFlow(readFlow(typing)), typing);
  assert.equal(writeFlow(readFlow("### 서론:")), "### 서론: ");
});

test("words that are no heading and no bullet stay as lines", () => {
  assert.deepEqual(readFlow("먼저 적은 말\n### 그냥 제목\n이어 쓴 줄\n-5도에서"), [{ part: "", title: null, items: ["먼저 적은 말"] }, { part: "", title: "그냥 제목", items: ["이어 쓴 줄", "-5도에서"] }]);
  assert.match(writeFlow(readFlow("먼저 적은 말\n### 그냥 제목")), /^- 먼저 적은 말\n\n### 그냥 제목$/);
});

test("본론 takes the number of where it stands; 서론 and 결론 keep their ends", () => {
  const parts = readFlow(md);
  assert.match(writeFlow(moveFlowPart(parts, 2, -1)), /### 본론 1: 가장 중요한 단계, 재구매[\s\S]*### 본론 2: 고객이 구매하기까지의 4단계/);
  assert.equal(canMoveFlowPart(parts, 1, -1), false);
  assert.equal(canMoveFlowPart(parts, 2, 1), false);
  assert.equal(canMoveFlowPart(parts, 0, 1), false);
  const added = addFlowPart(parts);
  assert.equal(added.at, 3);
  assert.match(writeFlow(added.sections), /### 본론 3: \n- \n\n### 결론/);
});

test("a line moves inside its part and on into the next one; Enter and paste make new lines", () => {
  const parts = readFlow(md), down = moveFlowLine(parts, 0, 1, 1);
  assert.deepEqual([down.at, down.item, down.sections[1].items[0], down.sections[0].items.length], [1, 0, "마케팅의 뜻", 1]);
  assert.equal(moveFlowLine(parts, 0, 0, -1), null);
  assert.deepEqual(moveFlowLine(parts, 0, 1, -1).sections[0].items, ["마케팅의 뜻", "열심히 홍보해도 안 팔리는 이유"]);
  assert.deepEqual(setFlowLine(parts, 0, 0, "가\n- 나").at(0).items, ["가", "나", "마케팅의 뜻"]);
  assert.deepEqual(setFlowLine(parts, 0, -1, "제목\n새 줄").at(0), { part: "서론", title: "제목", items: ["새 줄", "열심히 홍보해도 안 팔리는 이유", "마케팅의 뜻"] });
});

test("an untouched frame is no 목차, and an empty 목차 never stops the 컨펌", () => {
  assert.deepEqual(filledFlow(writeFlow(FLOW_FRAME)), []);
  assert.equal(flowText(undefined), "");
  assert.equal(flowText("### 서론: \n- 뜻\n- \n\n### 본론 1: "), "### 서론: \n- 뜻");
  const plan = { titles: [{ id: "a", text: "A" }, { id: "b", text: "B" }], thumbs: [{ id: "x", mode: "text", copy: "가" }, { id: "y", mode: "text", copy: "나" }], opening: "약속", body: "재료", closing: "한 문장" };
  assert.equal(draftMissing(plan), "");
  assert.ok(GATE_FIELDS.draft[PLAN_FIELD_KEY.flow]);
});

test("the AI's 목차 has 서론, 본론 and 결론, each with a title and lines", () => {
  assert.equal(flowProblem(md), "");
  assert.match(flowProblem(md.replace("### 결론", "### 끝")), /결론/);
  assert.match(flowProblem(md.replace("\n- 구매한 고객이 다시 사게 하는 방법", "")), /^본론 2에/);
});
