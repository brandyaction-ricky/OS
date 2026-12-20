import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { scriptTooShort } from "../lib/youtube-script-check.ts";
import { review2For, review2Missing } from "../lib/youtube-script-steps.ts";

test("원고가 러닝타임의 절반도 안 되면 제작으로 못 간다 (대표 12-20)", () => {
  const lines = (n) => Array.from({ length: n }, () => "가".repeat(100));
  assert.match(scriptTooShort(lines(16), 8), /절반도 안 돼요/, "1,600자 / 8분(4,360자)");
  assert.equal(scriptTooShort(lines(22), 8), "", "2,200자 is over half");
  assert.equal(scriptTooShort(lines(1), null), "", "no 러닝타임, no check");
});

test("두 번째 검수를 통과한 지금 원고만 제작으로 간다 (대표 12-20)", () => {
  const fail = { key: "k", pass: false, gates: [{ pass: false, items: [{ grade: "상" }, { grade: "하" }] }] };
  assert.match(review2Missing(undefined), /두 번째 검수가 없어요/);
  assert.match(review2Missing(fail), /걸린 곳 1개/);
  assert.equal(review2Missing({ ...fail, pass: true }), "");
  assert.equal(review2For({ state: "done", ...fail, key: "old", history: [{ ...fail, pass: true }] }, "k").pass, true, "an earlier judgement of the same 원고 counts");
  assert.equal(review2For({ state: "done", ...fail, key: "old" }, "k"), undefined, "a judgement of another 원고 does not");
});

test("자동 영상 원고 칸은 기획안 글로 채우지 않고, 제작 관문이 길이와 두 번째 검수를 본다", async () => {
  const stages = await readFile(new URL("../lib/server/youtube-process-stages.ts", import.meta.url), "utf8");
  assert.match(stages, /stages\.plan\.data\.opening && project\.yp\.topic\.type !== "anim"\) stages\.outline\.data = \{ \.\.\.stages\.outline\.data, script: scriptFromPlan/);
  assert.match(stages, /const judged = review2Missing\(review2For\(review, key\)\);\n\s+need\(!judged, judged\);/);
  const canon = await readFile(new URL("../lib/server/youtube-script-canon.ts", import.meta.url), "utf8");
  assert.match(canon, /const short = news \? "" : scriptTooShort\(spoken, targetMinutes\);\n\s+if \(short\) throw new ApiError\(422, "SCRIPT_TOO_SHORT", short\);/);
});
