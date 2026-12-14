import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { newsSpoken, NEWS_MAKE_WAIT } from "../lib/youtube-process/news-format.ts";
import { PD_LINES, PD_NEWS_LINES, pdLines } from "../lib/youtube-process/pd-check.ts";
import { ypPullStyle } from "../lib/youtube-process/stages.ts";
import { checkScriptBody } from "../lib/youtube-script-check.ts";
import { myinCleanScript } from "../lib/myin-script.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
// The shape of a 최신정보형 원고 (정본 §5 · 본보기 「읽는 법」), with made-up words.
const SAMPLE = `# 제목
## 읽는 법
| 표시 | 뜻 |
|---|---|
## 도입
**[클립 1]** 어느 방송 · 2026년 1월 · 약 6초
> 원문: "we can do entry-level work."
> 자막: 신입 수준의 일을 할 수 있습니다.
**[낭독]**
방금 이 말을 한 사람이요, 회사 사장이에요.
이 영상을 지난달에 엑스에서만 팔백만 번 가까이 봤습니다.
↳ 자막: 이 영상을 지난달에 X에서만 800만 번 가까이 봤습니다.

//

## 1. 첫 계단
**[쪽지]** 첫 계단
[글 1] 보고서 캡처
그 생각이 바뀐 게 시월이었습니다.
---
## 자료 표
| # | 종류 |
|---|---|
링크
- 원본: https://example.com
`;

test("최신정보형: only 안저's 낭독 lines are checked and timed; clips, 원문, 자막 lines and the tables are not read", () => {
  const spoken = myinCleanScript(newsSpoken(SAMPLE)).spoken;
  assert.deepEqual(spoken, ["방금 이 말을 한 사람이요, 회사 사장이에요.", "이 영상을 지난달에 엑스에서만 팔백만 번 가까이 봤습니다.", "그 생각이 바뀐 게 시월이었습니다."]);
  assert.deepEqual(myinCleanScript(newsSpoken(SAMPLE)).sections, ["도입", "1. 첫 계단"]);
  // one sentence a line: no 80~300자 문단 rule, the other rules stay
  assert.deepEqual(checkScriptBody(spoken, null, null, "", false, true).issues, []);
  assert.ok(checkScriptBody(spoken, null).issues.some(issue => issue.includes("80~300자")));
  assert.ok(checkScriptBody(["여러분 이 말을 들어 보세요."], null, null, "", false, true).issues.some(issue => issue.includes("2인칭")));
});

test("최신정보형 is a 풀링형 갈래: picked on 브랜디액션 only, 강의형 no longer offered, PD 체크표 by its own eleven lines", () => {
  assert.equal(ypPullStyle({ format: "pulling", pullStyle: "news" }), "news");
  assert.equal(ypPullStyle({ format: "key", pullStyle: "news" }), null);
  assert.deepEqual(PD_NEWS_LINES.map(line => line.n), PD_LINES.map(line => line.n));
  assert.equal(pdLines("news"), PD_NEWS_LINES);
  assert.equal(pdLines(undefined), PD_LINES);
  assert.ok(!PD_NEWS_LINES.some(line => /숙제|시청자 장면|번호 마디/.test(line.check)));
  const draft = read("components/youtube-process-draft.tsx");
  assert.match(draft, /\.\.\.\(homeChannel \? \[\["news", "최신정보형"\]\] : \[\]\)/);
  assert.match(draft, /\.\.\.\(form && ypPullStyle\(form\) === "lecture" \? \[\["lecture", "강의형"\]\] : \[\]\)/);
  assert.match(read("lib/server/youtube-process-stages.ts"), /pullStyle: z\.enum\(\["view", "lecture", "basic", "news"\]\)/);
});

test("최신정보형 waits at 구성안: no 제작 until clips can be made, and its 원고 comes from the writing session", () => {
  assert.match(read("lib/server/youtube-process-stages.ts"), /need\(ypPullStyle\(stages\.plan\.data\) !== "news", NEWS_MAKE_WAIT\)/);
  assert.match(read("components/youtube-process-outline.tsx"), /\|\| \(news \? NEWS_MAKE_WAIT : ""\)/);
  assert.match(read("lib/server/youtube-ai-jobs.ts"), /"NEWS_SCRIPT_BY_SESSION"/);
  assert.match(read("lib/server/canon-grind.ts"), /row\.check\.lines !== "news"/);
  assert.ok(NEWS_MAKE_WAIT.includes("최신정보형"));
});
