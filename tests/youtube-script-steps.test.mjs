import assert from "node:assert/strict";
import test from "node:test";
import { mdSection, parseScriptSteps, stepNotesMissing } from "../lib/youtube-script-steps.ts";

const MAP = `# 원고 쓰는 순서 — 세 채널 한 장 지도

## 1. 한 편이 나오는 순서

| # | 단계 | 여는 문서 | 하는 일 | 남기는 것 | 누가 |
|---|---|---|---|---|---|
| 1 | 채널·목적 정하기 | 유튜브 채널 지도 | 채널을 가른다 | 채널·목적 한 줄 | 작업 세션 |
| 5 ● | 대표 컨펌 ① | 2~4단계 산출물 | 함께 본다 | 확정 제목 | 대표 |
| 7 ▲ | 쓰기 전에 읽기 | [관점형 정본](/knowledge?document=x) 0절 | 끝까지 읽는다 | 읽은 절 목록 | 작업 세션 |

## 2. 채널별로 다른 곳

| | 브랜디액션 | 베이직한 생각 |
|---|---|---|
| 화자 | 안저 | 베이직 |
| 원고 정본 | 관점형 v0.4 | 관점형 v0.4 \\| 붙임 |
| 6단계 한 장 | 관점형 4절 | 채널 정본 5절 |

## 3. 원고 품질이 새는 곳

| 단계 | 새는 곳 |
|---|---|
| 7 | 일부만 읽는다 |
`;

test("the map document's step table and channel table become the step bar", () => {
  const { steps, channels, byChannel } = parseScriptSteps(MAP);
  assert.deepEqual(steps.map(step => [step.n, step.title, step.owner, step.leak]), [[1, "채널·목적 정하기", false, false], [5, "대표 컨펌 ①", true, false], [7, "쓰기 전에 읽기", false, true]]);
  assert.equal(steps[2].open, "[관점형 정본](/knowledge?document=x) 0절");
  assert.deepEqual(channels, ["브랜디액션", "베이직한 생각"]);
  assert.equal(byChannel.find(row => row.label === "원고 정본").cells["베이직한 생각"], "관점형 v0.4 | 붙임");
  assert.equal(byChannel.find(row => row.label === "6단계 한 장").cells["브랜디액션"], "관점형 4절");
});

test("a section runs to the next heading of its level, deeper headings included", () => {
  const md = "## 9. 낱말\n### 9-3. 고급\na\n### 9-4. AI식 꼴\nb\n#### 표\nc\n### 9-5. 업계\nd\n## 12. 점검표\ne\n### 12-1. 귀\nf\n## 13. 수치\ng";
  assert.equal(mdSection(md, "### 9-4."), "### 9-4. AI식 꼴\nb\n#### 표\nc");
  assert.equal(mdSection(md, "## 12."), "## 12. 점검표\ne\n### 12-1. 귀\nf");
  assert.equal(mdSection(md, "## 99."), "");
});

test("7단계 읽은 절 and 10단계 따로 검사 are both needed before 제작", () => {
  assert.match(stepNotesMissing(undefined), /7단계/);
  assert.match(stepNotesMissing({ read: "0절·1절", review: " " }), /10단계/);
  assert.equal(stepNotesMissing({ read: "0절·1절", review: "지적 3곳 · 고친 곳 3곳" }), "");
});
