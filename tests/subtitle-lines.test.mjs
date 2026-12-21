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
