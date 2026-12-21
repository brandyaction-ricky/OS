import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { scriptTooShort } from "../lib/youtube-script-check.ts";
import { review2For, review2Issue, review2Missing } from "../lib/youtube-script-steps.ts";

test("원고가 러닝타임의 절반도 안 되면 제작으로 못 간다 (대표 12-20)", () => {
  const lines = (n) => Array.from({ length: n }, () => "가".repeat(100));
  assert.match(scriptTooShort(lines(16), 8), /절반도 안 돼요/, "1,600자 / 8분(4,360자)");
  assert.equal(scriptTooShort(lines(22), 8), "", "2,200자 is over half");
  assert.equal(scriptTooShort(lines(1), null), "", "no 러닝타임, no check");
});

test("두 번째 검수: 통과했거나 상·중 지적을 모두 정리한 원고만 제작으로 간다 (대표 12-20 · 12-21)", () => {
  const top = { paragraph: 1, quote: "첫 문장", grade: "상", reason: "약속이 없음", fix: "고친 첫 문장" };
  const low = { paragraph: 2, quote: "둘째 문장", grade: "하", reason: "취향", fix: "" };
  const fail = { state: "done", key: "k", pass: false, gates: [{ gate: 2, pass: false, items: [top, low] }] };
  const script = "첫 문장\n\n둘째 문장";
  const issue = review2Issue(2, 0, top);
  assert.match(review2Missing(undefined, "k"), /두 번째 검수가 없어요/);
  assert.match(review2Missing(fail, "k", [], script), /지적 1곳이 아직 정리되지 않았어요/, "하 never holds 제작");
  assert.equal(review2Missing({ ...fail, pass: true }, "k"), "");
  const ignored = [{ id: "n1", quote: "첫 문장", text: "대표가 고른 말", state: "dismissed", decision: { key: "k", issue, action: "ignore", reason: top.reason } }];
  assert.equal(review2Missing(fail, "k", ignored, script), "", "무시 + 이유 settles a 지적 without another 검수");
  const adopted = [{ id: "n1", quote: "첫 문장", text: top.fix, state: "open", decision: { key: "k", issue, action: "adopt" } }];
  assert.match(review2Missing(fail, "k", adopted, script), /1곳/, "채택 alone is not yet in the 원고");
  assert.equal(review2Missing(fail, "new", [{ ...adopted[0], state: "applied" }], "고친 첫 문장\n\n둘째 문장"), "", "채택 applied: the edited 원고 goes on without a new 검수");
  assert.equal(review2Missing(fail, "new", adopted, "담당자가 새로 쓴 문장\n\n둘째 문장"), "", "the sentence is gone from the 원고");
  assert.equal(review2For({ state: "done", ...fail, key: "old", history: [{ ...fail, pass: true }] }, "k").pass, true, "an earlier judgement of the same 원고 counts");
  assert.equal(review2For({ state: "done", ...fail, key: "old" }, "k"), undefined, "a judgement of another 원고 does not");
  // 다시 검수 moved the 지적 to another place: the 무시 is found by its sentence and reason.
  const moved = { ...fail, key: "k2", gates: [{ gate: 2, pass: false, items: [{ ...top, paragraph: 3 }] }] };
  assert.equal(review2Missing(moved, "k2", ignored, script), "");
});

test("자동 영상 원고 칸은 기획안 글로 채우지 않고, 제작 관문이 길이와 두 번째 검수를 본다", async () => {
  const stages = await readFile(new URL("../lib/server/youtube-process-stages.ts", import.meta.url), "utf8");
  assert.match(stages, /stages\.plan\.data\.opening && project\.yp\.topic\.type !== "anim"\) stages\.outline\.data = \{ \.\.\.stages\.outline\.data, script: scriptFromPlan/);
  assert.match(stages, /const judged = review2Missing\(review, key, outline\.notes, outline\.script\);\n\s+need\(!judged, judged\);/);
  const canon = await readFile(new URL("../lib/server/youtube-script-canon.ts", import.meta.url), "utf8");
  assert.match(canon, /const short = news \? "" : scriptTooShort\(spoken, targetMinutes\);\n\s+if \(short\) throw new ApiError\(422, "SCRIPT_TOO_SHORT", short\);/);
});

test("GPT 검수는 첫 원고만 저절로 돌고, 다시 검수는 바뀐 문단만 보며 관점 한 장을 지킨다 (영상 QA 1/7 · 2/7)", async () => {
  const server = await readFile(new URL("../lib/server/youtube-script-review2.ts", import.meta.url), "utf8");
  assert.match(server, /if \(auto && current\.data\.state !== "none"\) return current;/);
  assert.match(server, /reviewScript\(who, project, tier, undefined, true\)/);
  assert.match(server, /const delta = !sameGates \? null : reviewDelta/);
  assert.match(server, /outline\.viewpoint\?\.confirmedAt \? outline\.viewpoint\.md : undefined/);
  assert.match(server, /data\.tally = \{ \.\.\.tally, runs: tally\.runs \+ 1, won: tally\.won \+ billed \}/);
  const card = await readFile(new URL("../components/youtube-process-review2.tsx", import.meta.url), "utf8");
  assert.match(card, /data\?\.state === "none" && Date\.parse\(outline\.ai\.at\)/, "a later 판 does not wait for a 검수 that will not come");
  assert.match(card, /통과 기준:/);
  assert.doesNotMatch(card, /제작으로 넘어가는 건 막지 않아요/);
});
