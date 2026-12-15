import assert from "node:assert/strict";
import test from "node:test";
import { checkScriptStyle, parseStyleRules } from "../lib/youtube-script-style.ts";

const RULES = `# 원고 말투 기계 검사 규칙
설명 줄은 규칙이 아니다.
- 정본 문체 오염: /가운데|낱말|쯤 |그림(?!자)/
- 미리 막는 말: 조심하긴 | 그 말은 맞아요
- 숫자 읽기 — 토박이 수 + 단위: /(스물|서른|열|다섯)[가-힣]{0,2} ?(퍼센트|년|개월)/
- 아라비아 숫자: /[0-9]/
- 「A가 아니에요, B」 3번 이상: 「아니에요, 」
- 깨진 꼴: /(/ | 깨진꼴
`;

test("the rules document reads as rules, with plain words, patterns and a whole-script count", () => {
  const rules = parseStyleRules(RULES);
  assert.deepEqual(rules.map(rule => rule.name), ["정본 문체 오염", "미리 막는 말", "숫자 읽기 — 토박이 수 + 단위", "아라비아 숫자", "「A가 아니에요, B」 3번 이상", "깨진 꼴"]);
  assert.equal(rules[4].atLeast, 3);
  assert.equal(rules[5].patterns.length, 1, "a pattern that does not compile is left out, the rest of the rule counts");
});

test("only the 「## 규칙」 section is read when the document has one", () => {
  const rules = parseStyleRules(`# 규칙 문서\n- 출처: 설명이다\n\n## 규칙\n- 정본 작업 낱말: 대목 | 판정\n\n## 고친 기록\n- 12-15: 처음 만듦`);
  assert.deepEqual(rules.map(rule => rule.name), ["정본 작업 낱말"]);
});

test("a pattern written as code (as the OS editor keeps it) reads the same as a bare one", () => {
  const [rule] = parseStyleRules("## 규칙\n- 숫자 읽기: `/(스물|열)[가-힣]{0,2} ?(퍼센트|년)/`");
  assert.deepEqual(checkScriptStyle(["신입이 스물일곱 퍼센트였어요.", "신입이 이십칠 퍼센트였어요."], [rule]).map(hit => hit.found), [["스물일곱 퍼센트"]]);
});

test("each caught 낭독 line is listed once with every rule it breaks; kept lines are not caught", () => {
  const rules = parseStyleRules(RULES);
  const spoken = [
    "그 회사가 새로 뽑는 기술직 가운데 신입이 스물일곱 퍼센트였는데요.",
    "그 회사가 새로 뽑는 기술직 중에 신입이 이십칠 퍼센트였는데요.",
    "그림자처럼 따라붙는 말이 있어요.",
    "보고서도 조심하긴 해요.",
    "셋쯤 됐었는데, 지금은 한 명이 안 돼요.",
  ];
  const hits = checkScriptStyle(spoken, rules);
  assert.deepEqual(hits.map(hit => hit.line), [spoken[0], spoken[3], spoken[4]]);
  assert.deepEqual(hits[0].rules, ["정본 문체 오염", "숫자 읽기 — 토박이 수 + 단위"]);
  assert.deepEqual(hits[0].found, ["가운데", "스물일곱 퍼센트"]);
  assert.deepEqual(checkScriptStyle(spoken, rules, [{ line: spoken[3] }]).map(hit => hit.line), [spoken[0], spoken[4]]);
});

test("a whole-script rule catches its lines only from its count up", () => {
  const rules = parseStyleRules(RULES);
  const two = ["신입이 아니에요, 일이에요.", "사람이 아니에요, 자리예요."];
  assert.equal(checkScriptStyle(two, rules).length, 0);
  assert.equal(checkScriptStyle([...two, "말이 아니에요, 기준이에요."], rules).length, 3);
});
