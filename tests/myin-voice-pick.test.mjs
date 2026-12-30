import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { stepMinutes } from "../lib/myin-voice-queue.ts";

// 음성 고르기 v2 (2026-11-11) asked for four takes a sentence; since 2026-11-25 the render PC voices a longform paragraph once
// (pkg-staging-20261125-guide), so the price is one pass; shorts keep one take plus a retake where it breaks.
const panel = readFileSync(new URL("../components/myin-v13-panel.tsx", import.meta.url), "utf8");

test("the longform voice price is one pass a paragraph; shorts keep 많게는 2배; 풀링형 has no 구독 대사 in the start confirm", () => {
  assert.match(panel, /amount: estimate\.krw,/);
  assert.match(panel, /문단마다 한 번에 만들어요/);
  assert.doesNotMatch(panel, /문장마다 4번/);
  assert.match(panel, /끊긴 문장은 한 번 더 만들어 많게는 2배/);
  assert.match(panel, /cta = !pulling && !planRenderer, photos = !planRenderer/);
  // 고친 문장만 다시 (11-16): with a changed script the tag counts only the paragraphs the earlier voice lacks.
  assert.match(panel, /voiceEstimate\(run\?\.scriptChanged && run\.voiceReuse \? run\.voiceReuse\.text : voiceText, myinVoice\)\.krw/);
});

test("a longform voice lease grows with the script, so four takes a sentence are not refused as late; the panel's time follows", () => {
  const run = readFileSync(new URL("../lib/server/myin-run.ts", import.meta.url), "utf8");
  assert.match(run, /run\.voiceOn && !run\.layout \? WORDS_LEASE_MS \+ run\.paragraphs\.length \* 3 \* 60_000 : WORDS_LEASE_MS/);
  assert.match(run, /claim\(service, "words_pending", wordsLeaseMs, \(run\) => voices\(\{ short, broll, basic, r16, screen, s3: s3 \|\| Boolean\(owner\) \}\)\(run\) && voiceFilter\(owner\)\(run\)/);
  assert.match(run, /typeof leaseMs === "function" \? leaseMs\(run\) : leaseMs/);
  assert.match(run, /Date\.parse\(run\.lease\.expiresAt\) < Date\.now\(\)/, "a late result is still refused");
  // The minutes shown follow what the last videos took (paragraphs · voice minutes → real minutes, 2026-12), within a fifth.
  for (const [paragraphs, minutes, took] of [[22, 9, 49], [109, 11.8, 37], [50, 14.8, 45], [75, 7.2, 25]]) {
    const said = stepMinutes({ stage: "words_pending", paragraphs, seconds: minutes * 60 });
    assert.ok(Math.abs(said - took) <= took * 0.2, `${paragraphs}문단 ${minutes}분: ${said}분이라고 했는데 ${took}분 걸렸어요`);
  }
  // 풀링 r16: the preview draws the whole video (8.8 minutes took 36 on 2026-12-23) and ④ takes that file; the other screens stay as they were.
  const r16 = (stage) => stepMinutes({ stage, renderer: "r16", paragraphs: 40, seconds: 530 });
  assert.equal(r16("clips_pending"), 36); assert.equal(r16("final_pending"), 4);
  assert.equal(stepMinutes({ stage: "clips_pending", renderer: "broll", paragraphs: 40, seconds: 530 }), 3);
});
