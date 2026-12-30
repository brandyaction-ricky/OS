import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as r16Plan from "../lib/r16-plan.ts";
import * as stages from "../lib/youtube-process/stages.ts";

const require = createRequire(import.meta.url), empty = new Proxy({}, { get: () => () => "" });
function load(file, libs) {
  const compiled = { exports: {} };
  runInNewContext(ts.transpileModule(readFileSync(new URL(`../${file}`, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { module: compiled, exports: compiled.exports, process, require: (name) => libs[name] ?? (name.startsWith("@/") || name.startsWith(".") ? empty : require(name)) });
  return compiled.exports;
}
const myin = load("lib/server/myin-storyboard-job.ts", {});
const base = { rules: {}, input: { format: "view", dur: 480, templates: {}, blocks: [] }, checks: [] };

test("키콘텐츠 plan: one report scene of cards 1–5 and one 돌려 볼 장면; report nowhere else", () => {
  const ok = { scenes: [{ id: "s1", type: "flow", rewatch: true }, { id: "s2", type: "article", report: [["p1s0", 1], ["p1s2", 2, true]] }, { id: "s3", type: "end" }] };
  assert.deepEqual(r16Plan.r16KeyIssues(ok, true), []);
  assert.match(r16Plan.r16KeyIssues(ok, false).join(), /키콘텐츠에서만/);
  assert.equal(r16Plan.r16KeyIssues({ scenes: [{ id: "s1", type: "say" }] }, false).length, 0, "any other video is not asked");
  assert.equal(r16Plan.r16KeyIssues({ scenes: [{ id: "s1", type: "say" }] }, true).length, 2);
  for (const report of [[], [["p", 6]], [["p", 0]], [[1, 1]], "p", [["a", 1], ["b", 2], ["c", 3], ["d", 4]]])
    assert.equal(r16Plan.r16KeyIssues({ scenes: [{ id: "s1", type: "article", rewatch: true, report }] }, true).length, 1, JSON.stringify(report));
});

test("the scene card says which screens the 권유 takes, by the purpose and the 키 포맷", () => {
  const { r16StoryboardCard } = load("lib/server/r16-storyboard-job.ts", { "@/lib/r16-plan": r16Plan, "@/lib/youtube-process/stages": stages, "./myin-storyboard-job": myin });
  const card = (purpose, keyForm) => r16StoryboardCard({ r16: base, purpose, keyForm, leaseMinutes: 90 });
  assert.match(card("판매형", "cause"), /이 영상은 키콘텐츠입니다[\s\S]*"report"[\s\S]*원인 그림\(cause\)/);
  assert.match(card("판매형"), /순서 그림/, "방법형 is the default");
  assert.match(card("전환형"), /맨 끝에 한 번/);
  for (const purpose of ["유입형", undefined]) assert.doesNotMatch(card(purpose), /"report"|권유 화면/);
  // 최신정보형 (직원 QA 2026-12-30): the 원문 on the page itself, and no 쪽지 word on the screen; a 관점형 card says nothing of it
  assert.match(r16StoryboardCard({ r16: { ...base, input: { ...base.input, format: "info" } }, leaseMinutes: 90 }), /"docs": \[\{"key": "g1a"[\s\S]*chapnote를 적지 않고/);
  assert.doesNotMatch(card("유입형"), /원문 캡처|쪽지:/);
});

test("제목 · 썸네일 jobs are told the purpose", () => {
  assert.match(stages.purposeInput("판매형").purpose, /^키콘텐츠: /);
  for (const role of [null, undefined, ""]) assert.deepEqual(stages.purposeInput(role), {});
});

test("render PC: report cards sit side by side inside the frame, the end scene gets its two places, other videos are left alone", () => {
  const run = spawnSync(process.env.MINDMAP_PYTHON || "python3", ["-c", `
import sys; sys.path.insert(0, "tools/r16")
import r16
boxes = [{"card": [640 * (i % 3), 540 * (i // 3), 520, 386], "head": [640 * (i % 3) + 60, 540 * (i // 3) + 120, 60, 30]} for i in range(5)]
for rows in ([["a", 1]], [["a", 1], ["b", 2, True]], [["a", 3], ["b", 4], ["c", 5, True]]):
    docs = r16.report_papers(rows, boxes)
    ends = [d["x"] + d["c"][2] * d["s"] + 52 for d in docs]
    assert docs[0]["x"] >= 60 and ends[-1] <= 1860, (docs, ends)
    assert all(b["x"] >= e for b, e in zip(docs[1:], ends)), docs
    assert all(d["y"] >= 100 and d["y"] + d["c"][3] * d["s"] + 44 <= 860 for d in docs), docs
    assert ["mk" in d for d in docs] == [len(r) > 2 for r in rows]
plan = {"scenes": [{"id": "s1", "type": "say"}, {"id": "s2", "type": "end", "from": "end", "to": "END"}]}
assert r16.key_screens("x", plan, 480) == {} and plan["scenes"][-1]["type"] == "end"
plan["key"] = True; plan["scenes"][0]["report"] = [["a", 1]]
r16.report_sheet = lambda ep: None
got = r16.key_screens("x", plan, 480)
assert plan["scenes"][0]["need"] and plan["scenes"][-1]["type"] == "free" and got["endpad"] < 9.5 and "pics" not in got, (plan, got)
`], { cwd: new URL("..", import.meta.url), encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
});
