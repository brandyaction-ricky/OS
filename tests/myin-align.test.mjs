import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("대본 맞춤: words the model gives no time get the gap around them, and script words keep the script's spelling", { skip: spawnSync("python3", ["-V"]).status !== 0 }, () => {
  assert.equal(execFileSync("python3", [fileURLToPath(new URL("../tools/myin_align.py", import.meta.url)), "--demo"], { encoding: "utf8" }).trim(), "ok");
});

test("a run is aligned from its first words on and keeps its kind; a run heard before stays heard (its cues are spelled as heard)", async () => {
  const { alignsWords, WORDS_KIND } = await import(`../tools/youtube-media-worker.mjs?align=${Math.random()}`);
  const dir = mkdtempSync(path.join(tmpdir(), "align-"));
  try {
    assert.equal(alignsWords(dir, ""), false);                       // no aligner on this PC: heard as before
    assert.equal(alignsWords(dir, "/aligner"), true);                // fresh run
    writeFileSync(path.join(dir, "words.json"), "[]");
    assert.equal(alignsWords(dir, "/aligner"), false);               // heard before 대본 맞춤
    writeFileSync(path.join(dir, WORDS_KIND), "script\n");
    assert.equal(alignsWords(dir, "/aligner"), true);                // aligned run, fixed sentence
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("the worker aligns before hearing, falls back to his stage_words, and asks the package for one-frame subtitles only when aligned", () => {
  const worker = read("tools/youtube-media-worker.mjs");
  assert.match(worker, /const aligned = alignsWords\(out\) && \(await runOut\(path\.join\(alignRoot, "python", "bin", "python3"\), \[alignScript, voiceDir, out\]/);
  assert.match(worker, /if \(!aligned && !heard\) await runAsync\(myinPython, \["stage_words\.py", voiceJob, videoJob\]/);
  assert.match(worker, /env: aligned \? \{ \.\.\.env, MYIN_WORDS: "script" \} : env/);
  assert.match(worker, /wordsKind: aligned \? "script" : "heard"/);
});
