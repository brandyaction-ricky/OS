import test from "node:test";
import assert from "node:assert/strict";
import { parseTitleRules, titleHits, titleRuleText } from "../lib/youtube-process/title-rules.ts";

// Made-up lines in the 정본's shapes (the company's own text stays out of git).
const DOC = `## 앞 절
### 제목 금지
- 겁주는 말: 무너진다, 망한다, 굶는다, 쓴맛 본다
- 꾸준히 + 부정 조합
- 눈물 키워드 직접 사용
- 보물 찾기/보물 있다는 소문/비밀 상자 N개
- 돈이 모이는 부자 습관/말투
- 별자리 권위 (점성가가 아님 — 약속이 어긋남)
- "~해야 하는 까닭" 이유형 (어느 분야에서 안 됨)
- "~하는 요령/법" 답 프레임 (우리 말투가 아님)
  - ※ **예외**: 정리하는 순서는 괜찮다
- 읽을 수 없는 줄 [((

### 조합별 전멸 패턴 (데이터 확인)
- 보물 + 찾는 지도 조합
- 여행 + 돈 직접 연결 — 옛 데이터 기록. 이제 쓰지 않는다
- 좋아하는 색 vs 어울리는 색 대립 조합
- 가게 이름/간판 + 요령/까닭형
- 이사 + 날짜/방향/낌새 조합

---
## 뒤 절
- 이 줄은 규칙이 아니다: 사과, 배
`;
const rules = parseTitleRules(titleRuleText(DOC));
const words = title => titleHits(rules, title).map(hit => hit.word);

test("only the two sections are read, without lines the 정본 says it no longer uses", () => {
  assert.equal(rules.length, 13);
  assert.ok(!rules.some(rule => /여행|사과/.test(rule.line)));
  assert.deepEqual(rules.filter(rule => rule.exception).map(rule => rule.line), ['"~하는 요령/법" 답 프레임 (우리 말투가 아님)']);
});

test("a banned verb is found in the forms a title uses it in, not inside another word and not when it is denied", () => {
  for (const [title, word] of [["이러면 망한다", "망한"], ["그러다 망합니다", "망합"], ["결국 망했다", "망했"], ["이대로 가면 망해요", "망해"], ["나만 무너지는 기분", "무너지"], ["무너졌다고 느낄 때", "무너졌"], ["지금 안 하면 굶습니다", "굶습"], ["이미 굶었어요", "굶었"], ["쓴맛을 봤다면", "쓴맛을 봤"], ["쓴맛 보는 사람", "쓴맛 보"]])
    assert.ok(words(title).some(found => found.includes(word)), `${title} → ${words(title)}`);
  for (const title of ["희망한다는 것", "실망한 당신에게", "망하지 않는 가게", "안 망하는 가게", "하지 마세요", "굶은 고양이를 만난 날", "굶지 않았어요", "쓴맛 보지 않는 선택"])
    assert.deepEqual(words(title), [], title);
});

test("lists, slashes, pairs and forms of the 정본's lines", () => {
  const hits = [["꾸준히 해도 안 되는 날", 1], ["꾸준히 사는 사람", 0], ["눈물이 많은 당신", 1], ["보물을 찾기 전에", 1], ["아무도 모르는 비밀 상자 3개", 1], ["돈이 모이는 부자의 말투", 1], ["말투만 알면 됩니다", 0],
    ["지금 떠나야 하는 까닭", 1], ["힘을 빼고 걸어야 하는 진짜 까닭", 1], ["떠나는 까닭", 0], ["좋아하는 색과 어울리는 색", 1], ["좋아하는 색", 0], ["가게 간판 고칠 요령", 1], ["이사할 날짜", 1], ["이사할 집", 0]];
  for (const [title, count] of hits) assert.equal(titleHits(rules, title).length, count, `${title} → ${JSON.stringify(titleHits(rules, title))}`);
});

test("a rule with an exception says so; a line that cannot be checked is still in the list", () => {
  assert.deepEqual(titleHits(rules, "사진 고르는 법, 이대로면 망한다").map(hit => [hit.word, hit.exception]), [["망한다", false], ["고르는 법", true]]);
  assert.equal(titleHits(rules, "사진 정리하는 법칙").length, 0);
  assert.ok(rules.some(rule => rule.line.startsWith("읽을 수 없는 줄")));
  assert.deepEqual(parseTitleRules(titleRuleText("# 규칙이 없는 문서\n- 글")), []);
});
