import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { renderPcOnly } from "../lib/myin-local.ts";
import { myinStop } from "../lib/myin-stop.ts";
import { R16_VOICE_LINES, r16Passed, r16VoiceLine } from "../lib/r16-plan.ts";
import { drawWith, stopOf } from "../tools/youtube-media-worker.mjs";

// 막힌 미리보기 두 건 (직원 요청 2026-12-28): why it stopped reaches the OS, and nobody is sent round a loop that cannot help.
const dir = mkdtempSync(path.join(os.tmpdir(), "stops-")), qa = path.join(dir, "out.qa.json");
const draw = (code, codeOf = () => "WORKER_SCREEN_FAILED") => { const file = path.join(dir, "draw.py"); writeFileSync(file, `import json, sys\nqa = ${JSON.stringify(qa)}\n${code}\n`);
  return drawWith("python3", [file], process.env, qa, codeOf); };

test("a renderer that stops hands over its check's lines, or the last thing it said — never an older check, a home folder or a signed address", async () => {
  assert.deepEqual(await draw(`json.dump({"lines": ["[장면 1] 사진 자리"]}, open(qa, "w")); sys.exit(2)`), ["[장면 1] 사진 자리"]);
  await assert.rejects(draw(`sys.exit("열지 못함 ${os.homedir()}/a.png https://x.test/f.png?token=abc 끝")`), (error) => {
    assert.deepEqual(stopOf(error, "X"), { code: "WORKER_SCREEN_FAILED", lines: ["프로그램 기록: 열지 못함 ~/a.png https://x.test/f.png 끝"] });
    return true;
  });
  await assert.rejects(draw(`json.dump({"lines": ["소주제 쉼 p1 → p2 4.7초"]}, open(qa, "w")); print("엔진 로그", file=sys.stderr); sys.exit(5)`, () => "R16_CHECKS_CAUGHT"),
    (error) => { assert.deepEqual(stopOf(error, "X"), { code: "R16_CHECKS_CAUGHT", lines: ["소주제 쉼 p1 → p2 4.7초"] }); return true; });
  await assert.rejects(drawWith("python3", [path.join(dir, "no-such.py")], process.env, qa, () => "WORKER_SCREEN_FAILED"), /exited with 2/, "Python's own exit 2 is no finished sheet");
  assert.deepEqual(stopOf(new Error("x"), "WORKER_MYIN_FAILED"), { code: "WORKER_MYIN_FAILED" });
});

test("what the voice or the engine's timing made is told to a person, not to the storyboard AI", () => {
  for (const line of ["소주제 쉼 b3 → p1s0 4.5초", "그리기 오류 말 끊김 p1s0 끝 → p1s1 시작 1.40초", "그리기 오류 자막 빠짐 p2s1"]) assert.ok(r16VoiceLine(line), line);
  for (const line of ["그리기 오류 장면 길이 s004 9.8초", "[장면 3] 그리기 오류", "말 끊김없이"]) assert.ok(!r16VoiceLine(line), line);
  assert.equal(myinStop("R16_CHECKS_CAUGHT", ["소주제 쉼 b3 → p1s0 4.5초"]).next, R16_VOICE_LINES);
  assert.match(myinStop("R16_CHECKS_CAUGHT", ["소주제 쉼 b3 → p1s0 4.5초", "장면 길이 s004 9.8초"]).next, /수정 요청/);
  assert.match(readFileSync("lib/server/myin-run.ts", "utf8"), /글자 겹침\/\.test\(line\) && !r16VoiceLine\(line\)\)/);
});

test("a finished r16 preview clears what the check before it caught; a check after it does not", () => {
  const at = (h) => ({ at: `2026-12-29T0${h}:00:00.000Z` });
  assert.ok(r16Passed({ renderer: "r16", prepared: at(5), clips: at(7) }));
  assert.ok(!r16Passed({ renderer: "r16", prepared: at(8), clips: at(7) }), "④ checked again after the ③ preview");
  assert.ok(!r16Passed({ renderer: "r16", prepared: at(5) }), "no preview yet");
  assert.ok(!r16Passed({ renderer: "basic", prepared: at(5), clips: at(7) }), "the other renderers draw with lines left");
  assert.match(readFileSync("lib/server/myin-run.ts", "utf8"), /misses: r16Passed\(run\) \? \[\] : run\.prepared\.misses/);
});

test("every renderer's stop is named, and a scene that cannot be drawn says pressing again will not help", () => {
  for (const code of ["SCREEN", "BROLL", "BASIC", "WEB_SHORT", "R16"]) assert.doesNotMatch(myinStop(`WORKER_${code}_FAILED`).why, /확인 필요/, code);
  assert.match(myinStop("WORKER_SCREEN_FAILED", ["[장면 4] 장면 오류: x"]).next, /같은 장면에서 멈춰요/);
});

test("「내 컴퓨터로 만들기」 goes by the same rule the OS refuses with", () => {
  for (const kind of [{ renderer: "broll" }, { renderer: "r16" }, { news: true }, { layout: "short" }]) assert.ok(renderPcOnly(kind));
  assert.ok(!renderPcOnly({}));
  assert.match(readFileSync("components/myin-v13-panel.tsx", "utf8"), /!renderPcOnly\(target\) && !localBlocker\(/);
  assert.match(readFileSync("lib/server/myin-run.ts", "utf8"), /place === "local" && !run\.layout && renderPcOnly\(run\)/);
});

test("익숙한 화면: the engine's error is said in words", () => {
  const py = spawnSync("python3", ["-c", `
import sys, types
pil = types.ModuleType("PIL"); pil.Image = pil.ImageOps = pil.ImageDraw = None; sys.modules["PIL"] = pil
sys.path.insert(0, "tools/screen"); import render
print(render.told("Error: no #card @12.3")); print(render.told("Error: no #card_w41 @12.3")); print(render.told("TypeError: x"))`], { encoding: "utf8" });
  assert.equal(py.status, 0, py.stderr);
  const [thing, word, other] = py.stdout.trim().split("\n");
  assert.match(thing, /「card」 자리가 /); assert.match(word, /「card」 속 낱말이 /); assert.equal(other, "장면 오류: TypeError: x");
});
