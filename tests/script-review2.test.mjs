import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import { numberedScript, parseReview2, review2Prompt, review2Schema, REVIEW2_SALE_GATES, REVIEW2_SCHEMA, REVIEW2_VIEW_GATES } from "../lib/youtube-script-review2.ts";
import { scriptKey } from "../lib/youtube-process/stages.ts";
import { tokenEstimate, modelName } from "../lib/cost.ts";

const script = "# 제목 줄\n\n## 도입\n첫 문단이에요.\n\n둘째 문단이에요.\n\n## 본론\n셋째 문단이에요.\n\n## 출처\n- 문서 하나\n";

test("the judge sees the spoken paragraphs numbered from 1, with the section headings", () => {
  const { text, paragraphs } = numberedScript(script);
  assert.equal(paragraphs, 3);
  assert.equal(text, "## 도입\n\n[1] 첫 문단이에요.\n\n[2] 둘째 문단이에요.\n\n## 본론\n\n[3] 셋째 문단이에요.");
});

// 공정 정본 §12-3: the 별도 판정 gets the 원고 and the judging canons only — nothing from the writing (notes, design, earlier verdicts).
test("the request is the rules and two canons first, then only the title, thumbnail copy and 원고", () => {
  const { prefix, prompt, paragraphs } = review2Prompt({ review: "검수 정본 본문", tone: "말투 정본 본문" }, { title: "제목 A", thumbCopy: "카피 A", script });
  assert.equal(paragraphs, 3);
  assert.ok(prefix.includes("별도 판정") && prefix.includes("=== [기록] 원고 검수 정본 ===\n검수 정본 본문") && prefix.includes("=== [기록] 원고 말투 정본 ===\n말투 정본 본문"));
  // 2026-10-30: a PD caught two job examples (개발 5년 차, 7년 차 디자이너) only after the render — gate 5 now judges them from the 원고.
  assert.ok(prefix.includes("관문 5 직무 장면"));
  assert.ok(prompt.startsWith("=== 이 영상 ===\n제목: 제목 A\n썸네일 카피: 카피 A"));
  assert.ok(prompt.includes("[3] 셋째 문단이에요.") && !prompt.includes("문서 하나"), "the 출처 section is not spoken");
  assert.deepEqual(REVIEW2_SCHEMA.properties.gates.items.properties.gate.enum, [2, 3, 4, 5, 6]);
});

const gate = (n, pass, items = []) => ({ gate: n, pass, items });
const item = (paragraph, grade = "상") => ({ paragraph, quote: "원문", grade, reason: "장면이 없어요", fix: "한 문장" });

test("a judgement counts only with every gate 2~6 once; its result passes only when every gate does", () => {
  const ok = parseReview2(JSON.stringify({ gates: [gate(2, true), gate(3, true), gate(4, true), gate(5, true), gate(6, true, [item(1, "하")])], doubts: ["틀렸을 만한 것"] }), 3);
  assert.equal(ok.pass, true);
  assert.equal(ok.gates.length, 5);
  const bad = parseReview2(JSON.stringify({ gates: [gate(6, false, [item(2), item(9)]), gate(2, true), gate(3, true), gate(4, true), gate(5, true)], doubts: [] }), 3);
  assert.equal(bad.pass, false);
  assert.deepEqual(bad.gates.map((row) => row.gate), [2, 3, 4, 5, 6], "kept in gate order");
  assert.deepEqual(bad.gates[4].items.map((row) => row.paragraph), [2], "a paragraph the 원고 does not have is dropped");
  assert.equal(parseReview2(JSON.stringify({ gates: [gate(2, true), gate(3, true), gate(4, true), gate(5, true)], doubts: [] }), 3), null, "a missing gate");
  assert.equal(parseReview2(JSON.stringify({ gates: [gate(2, true), gate(2, true), gate(3, true), gate(4, true), gate(5, true), gate(6, true)], doubts: [] }), 3), null, "a gate twice");
  assert.equal(parseReview2("not json", 3), null);
  // calibration 2026-10-29: GPT-6 Astra wrote 14 doubts on the owner's lecture — kept as the first five, not thrown away
  const many = parseReview2(JSON.stringify({ gates: [gate(2, true), gate(3, true), gate(4, true), gate(5, true), gate(6, true)], doubts: Array.from({ length: 14 }, (_, i) => `의문 ${i}`) }), 3);
  assert.deepEqual(many.doubts, ["의문 0", "의문 1", "의문 2", "의문 3", "의문 4"]);
});

test("the 원고 fingerprint ignores line endings and outer blanks and changes with the text", () => {
  assert.equal(scriptKey("가나다\r\n라"), scriptKey("  가나다\n라\n"));
  assert.notEqual(scriptKey("가나다"), scriptKey("가나라"));
  assert.match(scriptKey(""), /^[0-9a-f]{8}$/);
});

// developers.openai.com/api/docs/models/gpt-6-astra (checked 2026-10-29): $10 in / $50 out per 1M tokens.
test("the [다시 검수] popup prices GPT-6 Astra", () => {
  assert.equal(tokenEstimate("gpt-6-astra", 1_000_000, 0), 10 * 1400);
  assert.equal(tokenEstimate("gpt-6-astra", 0, 1_000_000), 50 * 1400);
  assert.equal(modelName("gpt-6-astra"), "GPT-6 Astra");
  // developers.openai.com/api/docs/models/gpt-6.1-sol (checked 2026-10-29): $2 / $10 — the 절약 choice.
  assert.equal(tokenEstimate("gpt-6.1-sol", 1_000_000, 1_000_000), 12 * 1400);
  assert.equal(modelName("gpt-6.1-sol"), "GPT-6.1 Sol");
});

test("관점형 family is judged on 관점형 정본's own three gates (입말 · 9-4 · 12절)", () => {
  const { prefix } = review2Prompt({ review: "검수 정본 본문", tone: "말투 정본 본문" }, { title: "제목", thumbCopy: "", script: "첫 문단이에요." },
    { text: "채널 줄", title: "베마이 집필 정본", content: "채널 정본 본문" }, "관점형 정본 본문");
  assert.ok(prefix.includes("=== [공통] 집필 — 관점형 ===\n관점형 정본 본문") && prefix.includes("관문 8 AI식 문어 꼴"));
  assert.ok(!prefix.includes("검수 정본 본문") && prefix.includes("채널 정본 본문"), "the 키풀링 검수 정본 is not sent; the channel canon still is");
  assert.deepEqual(review2Schema(REVIEW2_VIEW_GATES).properties.gates.items.properties.gate.enum, [7, 8, 9]);
  const ok = parseReview2(JSON.stringify({ gates: [gate(7, true), gate(8, false, [item(1)]), gate(9, true)], doubts: [] }), 2, REVIEW2_VIEW_GATES);
  assert.deepEqual(ok.gates.map(row => row.gate), [7, 8, 9]);
  assert.equal(ok.pass, false);
  assert.equal(parseReview2(JSON.stringify({ gates: [gate(2, true), gate(3, true), gate(4, true), gate(5, true), gate(6, true)], doubts: [] }), 2, REVIEW2_VIEW_GATES), null);
});

test("키풀링 · 키 콘텐츠 (판매가 들어가는 편, 2026-12-17) add 관문 10: 정본 3절's 지키는 선 1~11", () => {
  const args = [{ review: "", tone: "" }, { title: "제목", thumbCopy: "", script: "첫 문단이에요." }, undefined, "관점형 정본 본문"];
  assert.ok(!review2Prompt(...args).prefix.includes("관문 10"), "a 풀링 콘텐츠 has no 판매 선");
  const { prefix } = review2Prompt(...args, { purpose: "키콘텐츠" });
  assert.match(prefix, /관문 10 판매 선: 이 영상의 목적은 키콘텐츠입니다\. 판매가 들어가는 편입니다\. 정본 3절 「목적별 차이」[^\n]*지키는 선」 1~11/);
  assert.match(prefix, /가격·할인·환불\(4번\)[^\n]*〔권유〕 초안 자리 밖에서 확정된 말로 쓴 권유 문장\(10번\)은 상입니다/);
  assert.deepEqual(review2Schema(REVIEW2_SALE_GATES).properties.gates.items.properties.gate.enum, [7, 8, 9, 10]);
  assert.equal(parseReview2(JSON.stringify({ gates: [gate(7, true), gate(8, true), gate(9, true)], doubts: [] }), 2, REVIEW2_SALE_GATES), null, "a judgement without 관문 10 is not taken");
  const server = readFileSync(new URL("../lib/server/youtube-script-review2.ts", import.meta.url), "utf8");
  assert.match(server, /const purpose = ypPurpose\(project\.yp\.topic\.role, stages\.plan\.data, outline\.viewpoint\), sale = view && purpose !== "유입형";/, "the 목적 the 원고 was written for");
  assert.match(server, /want\.every\(gate => current\.data\.gates\.some\(row => row\.gate === gate\)\)/, "an old 7~9 judgement is not reused for a 판매 편");
});

test("검수에 담당자가 확인한 관점 한 장이 함께 가고, 교정안은 뜻을 바꾸지 않는다 (영상 QA 1/7)", () => {
  const args = [{ review: "검수", tone: "말투" }, { title: "제목", thumbCopy: "", script: "첫 문단이에요." }, undefined, "관점형 정본"];
  const { prefix, prompt } = review2Prompt(...args, undefined, undefined, "명제: 로고보다 한마디가 먼저\n개념어 쌍: 정체성 / 연출");
  assert.match(prompt, /=== 담당자가 확인한 관점 한 장 ===\n명제: 로고보다 한마디가 먼저/);
  assert.ok(prompt.indexOf("관점 한 장") < prompt.indexOf("=== 원고 ("), "before the 원고, so a 다시 검수 of changed paragraphs keeps it");
  assert.match(prefix, /그 말을 바꾸거나 빼라는 지적과 교정안을 내지 않습니다/);
  assert.match(prefix, /새 주장·새 사례·새 숫자를 넣으라고 하지 않습니다/);
  assert.doesNotMatch(review2Prompt(...args).prompt, /관점 한 장 ===/, "no confirmed 관점 한 장, no block");
});
