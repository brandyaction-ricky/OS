import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { r16PlanIssues } from "../lib/r16-plan.ts";

const T = ["say", "split", "end"];
const good = { format: "view", vtone: "bw", scenes: [
  { id: "s001", type: "say", from: "start", to: "p0s2" },
  { id: "s002", type: "split", from: "p0s2", to: "end" },
  { id: "s003", type: "end", from: "end", to: "END" }] };

test("r16 plan: a chained plan of known templates passes", () => assert.deepEqual(r16PlanIssues(good, T), []));

test("r16 plan: gaps, unknown templates, the skeleton marker and a missing end are caught", () => {
  const bad = { draft: true, scenes: [{ id: "s001", type: "say", from: "p0s0", to: "p0s2" }, { id: "s002", type: "clip", from: "p0s3", to: "END" }] };
  const issues = r16PlanIssues(bad, T).join(" / ");
  for (const part of ["draft", "엔진에 없는 틀 「clip」", "≠ 다음 장면 from", "첫 장면 from은 start", "마지막 장면은 end 틀"]) assert.ok(issues.includes(part), part);
  assert.deepEqual(r16PlanIssues({}, T), ["scenes가 비었습니다"]);
});

test("r16 voice: heard words line up with the 원고 sentences, a changed 원고 is named", () => {
  const script = `
import sys; sys.path.insert(0, "tools/r16")
from r16 import voice_items
st = {"blocks": [{"type": "par", "chapter": "도입", "sents": [{"id": "p0s0", "text": "커피 한 잔 마시기도 전에 초안이 나와요."}, {"id": "p0s1", "text": "신나서 팀장님한테 보냅니다."}]}]}
words = [[0, .3, "커피"], [.3, .5, "한"], [.5, .7, "잔"], [.7, 1.2, "마시기도"], [1.2, 1.5, "전에"], [1.5, 1.9, "초환이"], [1.9, 2.3, "나와요"], [2.6, 3, "신나서"], [3, 3.6, "팀장님한테"], [3.6, 4.2, "보냅니다"]]
rows = voice_items(st, words)
assert [r[0]["id"] for r in rows] == ["p0s0", "p0s1"]
assert rows[0][1][-1][2] == "나와요" and rows[1][1][0][2] == "신나서", rows
st["blocks"][0]["sents"][1]["text"] = "전혀 다른 문장이 여기 들어왔습니다."
try: voice_items(st, words); raise SystemExit("no error")
except ValueError as e: assert "p0s1" in str(e)
`;
  const run = spawnSync(process.env.MINDMAP_PYTHON || "python3", ["-c", script], { cwd: new URL("..", import.meta.url), encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
});
