import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("영상 목소리 「밝은 B-roll 목소리」 (owner 2026-12-07, draft C): only 풀링형 · 키형, carried into the voice input", async () => {
  const { ypVoiceStyle } = await import("../lib/youtube-process/stages.ts");
  assert.equal(ypVoiceStyle({ format: "pulling", voiceStyle: "bright" }), "bright");
  assert.equal(ypVoiceStyle({ format: "key", voiceStyle: "bright" }), "bright");
  assert.equal(ypVoiceStyle({ format: "keypulling", voiceStyle: "bright" }), null, "not offered for 키풀링형");
  assert.equal(ypVoiceStyle({ format: "broll", voiceStyle: "bright" }), null, "B-roll 에세이형 keeps its calm voice");
  assert.equal(ypVoiceStyle({ format: "pulling", voiceStyle: "base" }), null);
  assert.equal(ypVoiceStyle({ format: "pulling" }), null);
  const ai = read("lib/server/youtube-process-ai.ts");
  assert.match(ai, /digest\(\["yp-v1-voice", stages\.project\.id, digest\(markdown\), \.\.\.\(voiceStyle \? \[voiceStyle\] : \[\]\)\]\)/, "unset keeps every existing key; a switch asks for a new voice");
});

test("the OS keeps the style on the run, hands it only to a render PC with the B-roll model and never lends a voice across styles", () => {
  const run = read("lib/server/myin-run.ts");
  assert.match(run, /voiceStyle: z\.literal\("bright"\)\.optional\(\),/);
  assert.match(run, /\.\.\.\(input\.voiceStyle \? \{ voiceStyle: input\.voiceStyle \} : \{\}\),/);
  assert.match(run, /const brollModel = \(run: Pick<MyinRun, "renderer" \| "voiceStyle">\) => run\.renderer === "broll" \|\| run\.voiceStyle === "bright";/);
  assert.match(run, /"words_pending", wordsLeaseMs, \(run\) => fits\(short\)\(run\) && \(broll \|\| !brollModel\(run\)\) && voiceFilter\(owner\)\(run\)/);
  assert.match(run, /\.\.\.\(run\.voiceStyle \? \{ voiceStyle: run\.voiceStyle \} : \{\}\), \.\.\.\(dictionary\?\.exists/);
  assert.match(run, /\(m\.voiceStyle \?\? null\) === \(like\.voiceStyle \?\? null\)\);/);
  assert.match(run, /\.\.\.\(!brollModel\(input\) && await voiceHere\(/, "never given to a member's computer at the start");
  assert.match(run, /if \(brollModel\(run\)\) throw new ApiError\(409, "MYIN_LOCAL_VOICE_BROLL"/, "nor moved there later");
});

test("the render PC reads brightly in the B-roll model at the pulling pace, and later takes keep the style", async () => {
  Object.assign(process.env, { BROLL_FISH_VOICE_ID: "test-model", BROLL_VOICE_EQ: "volume=0.8" });
  const worker = await import(`../tools/youtube-media-worker.mjs?voice-style=${Date.now()}`);
  const { bright, broll } = worker.VOICE_STYLES;
  assert.equal(bright.VOICE_DIRECTION, "[밝고 또렷하게, 친근하게 설명하듯, 적당히 힘 있게]");
  assert.equal(bright.VOICE_TEMP, "0.6");
  assert.deepEqual([bright.FISH_VOICE_ID, bright.VOICE_REF, bright.VOICE_EQ], ["test-model", "1", "volume=0.8"]);
  assert.equal(bright.SENT_GAP_MIN, undefined, "pulling sentence gaps");
  assert.equal(bright.VOICE_PARA_GAP, undefined, "낭독 D paragraph gap stays");
  assert.equal(broll.SENT_GAP_MIN, "0.8");
  assert.equal(worker.jobVoiceStyle({ voiceStyle: "bright", voiceTempo: "1.1" }), "bright");
  assert.equal(worker.jobVoiceStyle({ renderer: "broll", voiceStyle: "bright" }), "broll");
  assert.equal(worker.jobVoiceStyle({}), "");
  const dir = mkdtempSync(path.join(os.tmpdir(), "voice-style-"));
  assert.equal(worker.voiceStyleOf(dir), "");
  writeFileSync(path.join(dir, "voice_style.txt"), "bright");
  assert.equal(worker.voiceStyleOf(dir), "bright");
  writeFileSync(path.join(dir, "voice_style.txt"), "toString");
  assert.equal(worker.voiceStyleOf(dir), "", "only known styles");
  const src = read("tools/youtube-media-worker.mjs");
  assert.match(src, /const styleTag = \(style\) => !style \|\| !brollVoiceTag \? "" : style === "broll" \? brollVoiceTag : `\$\{brollVoiceTag\}-\$\{style\}`;/, "B-roll tags unchanged; bright voices lend only to bright ones");
  delete process.env.BROLL_FISH_VOICE_ID; delete process.env.BROLL_VOICE_EQ;
});
