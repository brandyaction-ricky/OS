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

// 최신정보형 on r16 (대표 2026-12-21 「정보형도 바로 진행」): the OS editor's 「\[클립 1]」 marks reach the engine as 「**[클립 1]**」.
test("r16 정보형: the OS 원고's escaped marks become the engine's markup; 낭독 lines and quotes are untouched", () => {
  const script = `
import sys; sys.path.insert(0, "tools/r16")
from r16 import engine_markup
md = "## 도입\\n\\n\\\\[클립 1] NBC · 약 6초\\n\\n\\\\> 원문: \\"So\\"\\n\\n> 자막: 신입 수준입니다.\\n\\n\\\\[낭독]\\n\\n방금 이 말을 한 사람은 사장입니다.\\n\\n↳ 자막: 27%\\n\\n\\\\[글 2] 보고서\\n\\n\\\\[쪽지] 첫 계단\\n\\n//"
out = engine_markup(md).split("\\n")
assert out[2] == "**[클립 1]** NBC · 약 6초", out
assert out[4] == '> 원문: "So"' and out[6] == "> 자막: 신입 수준입니다." and out[8] == "**[낭독]**", out
assert out[10] == "방금 이 말을 한 사람은 사장입니다." and out[12] == "↳ 자막: 27%", out
assert out[14] == "**[글 2]** 보고서" and out[16] == "**[쪽지]** 첫 계단" and out[18] == "//", out
`;
  const run = spawnSync(process.env.MINDMAP_PYTHON || "python3", ["-c", script], { cwd: new URL("..", import.meta.url), encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
});

test("r16 정보형: the plan offers the engine for 최신정보형 too; the voice claim brings the whole 원고 and its clips", async () => {
  const { ypR16 } = await import("../lib/youtube-process/stages.ts");
  assert.equal(ypR16({ format: "pulling", pullStyle: "news", engine: "r16" }), true);
  assert.equal(ypR16({ format: "pulling", pullStyle: "view", engine: "r16" }), true);
  assert.equal(ypR16({ format: "pulling", pullStyle: "lecture", engine: "r16" }), false);
  assert.equal(ypR16({ format: "pulling", pullStyle: "news" }), false);
  const { readFile } = await import("node:fs/promises");
  const run = await readFile(new URL("../lib/server/myin-run.ts", import.meta.url), "utf8");
  assert.match(run, /if \(run\.renderer !== "r16" \|\| !run\.news\) return \{\};/);
  assert.match(run, /\.\.\.await r16NewsFor\(service, run\),/, "words claim");
  const worker = await readFile(new URL("../tools/youtube-media-worker.mjs", import.meta.url), "utf8");
  assert.match(worker, /r16Prepare\(work, job\.r16News\)/);
  assert.match(worker, /news \? "info" : "view"/);
  assert.match(worker, /code > 40 && code <= 90 \? `NEWS_CLIP_FAILED_\$\{code - 40\}`/, "a clip that cannot be taken stops with the 기본 화면's clip message");
});
