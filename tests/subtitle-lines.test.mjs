import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { myinCardMarkdown, myinCleanScript, myinScriptMarkdown, myinSubtitleMarkdown, subtitleSwap } from "../lib/myin-script.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
// 관점형 정본 v0.4 「숫자 표기」: the 낭독 line, then its screen spelling.
const MD = `## 1. 첫 대목
신입이 스물일곱 퍼센트였는데요. 지금은 절반이에요.
↳ 자막: 신입이 27%였는데요. 지금은 절반이에요.

엑스에서 팔백만 번 봤습니다. 그게 시월이었어요. 다들 놀랐죠.
↳ 자막： 그게 10월이었어요.
갈리지 않는 줄은 그대로예요.
`;

test("「↳ 자막:」 lines are never read aloud, checked or timed", () => {
  const voice = myinScriptMarkdown(MD, "");
  assert.ok(!voice.includes("↳") && voice.includes("스물일곱 퍼센트"));
  assert.deepEqual(myinCleanScript(voice).spoken, myinCleanScript(MD).spoken);
  assert.equal(myinCleanScript(MD).spoken.length, 3);
});

test("「↳ 화면:」 notes (관점 전달형 3-2절) stay out of the voice file too", () => {
  const voice = myinScriptMarkdown("# 제목\n\n배달 앱을 열어요.\n↳ 화면: 배달 앱 메뉴판\n\n그게 끝이에요.", "");
  assert.ok(!voice.includes("↳") && !voice.includes("메뉴판") && voice.includes("배달 앱을 열어요."));
});

test("the subtitle file shows each 낭독 line in its 자막 spelling; a shorter 자막 swaps only the sentence it matches", () => {
  const subs = myinSubtitleMarkdown(MD, "");
  assert.ok(subs.includes("신입이 27%였는데요. 지금은 절반이에요."));
  assert.ok(subs.includes("엑스에서 팔백만 번 봤습니다. 그게 10월이었어요. 다들 놀랐죠."));
  assert.ok(!subs.includes("↳") && subs.includes("갈리지 않는 줄은 그대로예요."));
  // same lines as the voice file, so stage_subs pairs them with the same words
  assert.equal(myinCleanScript(subs).spoken.length, myinCleanScript(myinScriptMarkdown(MD, "")).spoken.length);
  assert.equal(myinSubtitleMarkdown("## 제목\n그냥 줄이에요.\n", ""), null);
  assert.equal(subtitleSwap("하나예요. 일 점 오 배예요.", "1.5배예요."), "하나예요. 1.5배예요.");
  assert.equal(myinCardMarkdown("그냥 줄이에요.", ""), "그냥 줄이에요.\n");
  assert.ok(myinCardMarkdown(MD, "").startsWith("(「↳ 자막:」 줄은") && myinCardMarkdown(MD, "").includes("↳ 자막: 신입이 27%"));
});

test("the run sends the subtitle file and the render PC gives it to stage_subs; the storyboard card keeps the 자막 lines", () => {
  const run = read("lib/server/myin-run.ts"), worker = read("tools/youtube-media-worker.mjs");
  assert.match(run, /\.\.\.\(input\.subtitles \? \{ subtitleMarkdown: input\.subtitles \} : \{\}\)/);
  assert.match(run, /return \{ \.\.\.myin, markdown: input\.card,/);
  assert.match(worker, /const subtitleScript = job\.subtitleMarkdown \? path\.join\(voiceDir, "subtitles\.md"\) : script;/);
  assert.match(worker, /"stage_subs_myin\.py", voiceJob, videoJob, subtitleScript\]/);
});

// 베마이 시험 영상 (2026-12-22): 「↳ 자막: 184만 개」 at the end of a paragraph landed in front of another sentence's subtitle.
test("a 자막 that is only the number or the 약자 changes the words read that way, every time, and nothing else", () => {
  const diffuser = "디퓨저를 검색하면 상품이 백팔십사만 개가 나와요. 병이 노란색이었어요. 예쁜 디퓨저는 백팔십사만 개 안에 얼마든지 있거든요. 검색 화면에서 눈에 띄는 건 다른 거예요.";
  assert.equal(subtitleSwap(diffuser, "184만 개"), diffuser.replaceAll("백팔십사만 개", "184만 개"));
  assert.equal(subtitleSwap("캐릭터가 하나 있는데요, 슬로건부터 봤어요. 고객의 성공이 우리의 성공이면 저희는 옆이에요. 엔피시라고 하죠.", "NPC"),
    "캐릭터가 하나 있는데요, 슬로건부터 봤어요. 고객의 성공이 우리의 성공이면 저희는 옆이에요. NPC라고 하죠.");
  assert.equal(subtitleSwap("처음부터 딱 잡히냐, 안 잡혀요. 직원이 다섯 명도 안 됐을 때, 그때가 더 힘들었어요.", "5명"),
    "처음부터 딱 잡히냐, 안 잡혀요. 직원이 5명도 안 됐을 때, 그때가 더 힘들었어요.");
  assert.equal(subtitleSwap("손님이 스물다섯 명이에요. 다섯 명은 단골이에요.", "5명"), "손님이 스물다섯 명이에요. 5명은 단골이에요.");
  assert.equal(subtitleSwap("시월에 만 천이백 원, 삼십 프로 할인이요.", "10월"), "10월에 만 천이백 원, 삼십 프로 할인이요.");
  assert.equal(subtitleSwap("시월에 만 천이백 원, 삼십 프로 할인이요.", "11,200원"), "시월에 11,200원, 삼십 프로 할인이요.");
  for (const lost of ["NPC", "184만 개", "5"]) assert.equal(subtitleSwap("오늘은 그냥 한 줄이에요.", lost), "오늘은 그냥 한 줄이에요.", `${lost} fits nowhere, so the line stays`);
  // a list of numbers instead of a sentence (베마이 첫 영상)
  assert.equal(subtitleSwap("밀크셰이크 열 잔 중에 한 네 잔 정도가 아침에 팔려요. 다들 혼자 왔고요.", "10잔 중 4잔"), "밀크셰이크 10잔 중에 한 4잔 정도가 아침에 팔려요. 다들 혼자 왔고요.");
  assert.equal(subtitleSwap("이제 광고 카피 백 개는 AI가 일 분이면 뽑아 줘요.", "이제 광고 카피 100개는 AI가 1분이면 뽑아 줘요."), "이제 광고 카피 100개는 AI가 1분이면 뽑아 줘요.");
});
