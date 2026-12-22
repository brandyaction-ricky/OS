import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { queueText } from "../lib/myin-voice-queue.ts";

// 대기 순서 (로건 요청 94ba5545, 2026-11-17): a voice waiting for the render PC says what it is on and about when this one starts.
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("the wait names what the render PC is on, how many are ahead and about when this one starts", () => {
  const at = Date.parse("2026-12-22T03:00:00Z");   // 낮 12:00
  assert.equal(queueText({ pcOn: true, ahead: 1, minutes: 58, now: { title: "눈치 많이 보는 사람이 사실 잘하는 일", stage: "words_pending", left: 37 } }, at),
    "영상 만드는 컴퓨터가 지금 「눈치 많이 보는 사람이 사실 잘하는…」 음성을 만드는 중(약 35분 남음) · 앞에 1건 · 약 60분 뒤(오후 12:58쯤) 시작");
  assert.equal(queueText({ pcOn: true, ahead: 0, minutes: 4, now: { title: "", stage: "image_ad", left: 4 } }, at), "영상 만드는 컴퓨터가 지금 다른 작업을 하는 중(약 4분 남음) · 약 4분 뒤(오후 12:04쯤) 시작");
  assert.equal(queueText({ pcOn: true, ahead: 0, minutes: 0, now: null }), "곧 시작");
  assert.equal(queueText({ pcOn: false, ahead: 2, minutes: 0, now: null }), "영상 만드는 컴퓨터가 꺼져 있어요 · 켜지면 앞의 작업 2건 다음에 만들어요");
});

test("every render step says its place in line; a voice counts only paragraphs it must make and keeps its clock through the 쉼 점검", () => {
  const run = read("lib/server/myin-run.ts");
  assert.match(run, /const QUEUE_STAGES = \["breath_pending", "words_pending", "cta_pending", "prep_pending", "clips_pending", "final_pending"\];/);
  assert.match(run, /if \(record\.status !== "backlog" \|\| at < 0\) return null;/);
  assert.match(run, /n < at \|\| \(n === at && row\.created_at < record\.created_at\)/, "earlier steps go first, then the oldest");
  assert.match(run, /run\.paragraphs\.filter\(\(p\) => !kept\.has\(p\.textHash\)\)\.length/, "paragraphs an earlier voice has are kept (#606)");
  assert.match(run, /voiceQueue: await voiceQueue\(createServiceSupabase\(\), record\)\.catch\(\(\) => null\)/, "a failed estimate never breaks the run view");
  assert.match(run, /\.\.\.\(since \? \{ voiceSince: since \} : \{\}\), pauseRounds:/, "the second reading is the same voice");
  assert.match(read("components/myin-v13-panel.tsx"), /run\.voiceQueue \? queueText\(run\.voiceQueue\) : `\$\{maker\(run\)\} 차례를 기다리는 중`/);
});
