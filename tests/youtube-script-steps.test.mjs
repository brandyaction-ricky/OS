import assert from "node:assert/strict";
import test from "node:test";
import { bracketLines, bracketMissing, mdSection, parseScriptSteps, stepNotesMissing, viewStepsMissing } from "../lib/youtube-script-steps.ts";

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

test("7단계 읽은 절 and 8단계 따로 검사 are both needed before 제작", () => {
  assert.match(stepNotesMissing(undefined), /7단계/);
  assert.match(stepNotesMissing({ read: "0절·1절", review: " " }), /8단계/);
  assert.equal(stepNotesMissing({ read: "0절·1절", review: "지적 3곳 · 고친 곳 3곳" }), "");
});

test("〔 〕가 남은 낭독 줄은 제작 · 음성을 막는다", () => {
  const spoken = ["그때 저는 〔회사를 그만두고 석 달을 쉬었어요〕.", "이건 회피예요.", "반만 열린 〔 줄"];
  assert.deepEqual(bracketLines(spoken), [spoken[0], spoken[2]]);
  assert.match(bracketMissing(bracketLines(spoken)), /2개/);
  assert.equal(bracketMissing([]), "");
});

test("관점형 원고: 관점 한 장 확인과 따로 검사 기록이 있어야 제작으로 간다", () => {
  assert.match(viewStepsMissing({}, true), /6단계/);
  assert.match(viewStepsMissing({ viewpoint: {} }, true), /6단계/);
  assert.match(viewStepsMissing({ viewpoint: { confirmedAt: "2026-12-16" } }, false), /8단계/);
  assert.match(viewStepsMissing({ viewpoint: { confirmedAt: "2026-12-16" }, ai: { review: "  " } }, false), /8단계/);
  // 영상 QA 5/7: the fixed top lines alone are not a 따로 검사.
  assert.match(viewStepsMissing({ viewpoint: { confirmedAt: "2026-12-16" }, ai: { review: "읽은 절: 2·4·6절" } }, false), /8단계/);
  assert.equal(viewStepsMissing({ viewpoint: { confirmedAt: "2026-12-16" }, ai: { review: "읽은 절: 2·4·6절\n- 3문단 지적, 고침" } }, false), "");
  assert.equal(viewStepsMissing({ viewpoint: { confirmedAt: "2026-12-16" } }, true), "");
});

test("관점 한 장 확인은 구성안을 고칠 수 있는 담당 PD도 한다 (요청 12-18)", async () => {
  const { readFile } = await import("node:fs/promises");
  const server = await readFile(new URL("../lib/server/youtube-process-stages.ts", import.meta.url), "utf8");
  const panel = await readFile(new URL("../components/youtube-viewpoint.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(server, /VIEWPOINT_ADMIN/, "no admin-only check on the 관점 한 장 확인");
  assert.doesNotMatch(panel, /확인은 대표만|owner \?/, "the 확인 button shows for whoever may edit");
});

test("원고 확인과 「이 줄은 그대로 둠」도 채널 담당자가 한다 (대표 12-18)", async () => {
  const { readFile } = await import("node:fs/promises");
  const server = await readFile(new URL("../lib/server/youtube-process-stages.ts", import.meta.url), "utf8");
  const outline = await readFile(new URL("../components/youtube-process-outline.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(server, /STYLE_KEEP_ADMIN/, "no admin-only check on 「이 줄은 그대로 둠」");
  assert.doesNotMatch(outline, /\{owner \?/, "the keep button shows for whoever may edit");
  assert.doesNotMatch(outline, /대표가 읽고 「다음: 제작」/);
});

test("영상 QA 3/7: 내 AI로 다시 쓰기 carries the 원고 and the 지적 still open, and mends instead of writing anew", async () => {
  const { scriptRevisionPart } = await import("../lib/youtube-script-steps.ts");
  const script = "# 제목\n\n로고부터 만들면 안 돼요.\n\n같은 말을 또 해요. 같은 말을 또 해요.";
  const review = { state: "done", key: "k1", pass: false, gates: [{ gate: 3, pass: false, items: [
    { paragraph: 2, grade: "상", quote: "같은 말을 또 해요.", reason: "되풀이", fix: "한 번만" },
    { paragraph: 1, grade: "하", quote: "로고부터", reason: "참고" },
    { paragraph: 1, grade: "중", quote: "로고부터 만들면", reason: "무시함" }] }] };
  const notes = [{ id: "n1", quote: "로고부터 만들면", text: "의도한 말", state: "dismissed", decision: { key: "k1", issue: "x", action: "ignore" } }];
  assert.equal(scriptRevisionPart({ script, notes }, review), "", "no AI 원고 → the first-draft card alone");
  const part = scriptRevisionPart({ ai: { at: "t" }, script, notes }, review);
  assert.match(part, /## 고치는 판/);
  assert.match(part, /1\. 2번 문단 · 상 · “같은 말을 또 해요\.” — 되풀이 → 제안: 한 번만/);
  assert.doesNotMatch(part, /참고/, "하 is advice only");
  assert.ok(part.includes("```text\n" + script + "\n```"), "the 원고 as it stands");
  const none = scriptRevisionPart({ ai: { at: "t" }, script, notes }, { ...review, state: "none" });
  assert.match(none, /남은 지적이 없습니다/);
});
