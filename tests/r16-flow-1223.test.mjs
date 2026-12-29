import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { rankBrollClips } from "../lib/broll.ts";
import { r16PlainNotes, r16WordIssues } from "../lib/r16-plan.ts";
import { checkScriptStyle } from "../lib/youtube-script-style.ts";
import { myinCleanScript } from "../lib/myin-script.ts";
import { myinStop } from "../lib/myin-stop.ts";
import { placeName, renderPcName } from "../lib/myin-local.ts";
import { paragraphKeysOf, review2Prompt } from "../lib/youtube-script-review2.ts";
import { reviewOf, viewStepsMissing } from "../lib/youtube-script-steps.ts";
import { emptyStage, keepReplaced, scriptKey, withScriptVersion } from "../lib/youtube-process/stages.ts";

// 제작 QA 12-22~23 「r16 제작 흐름」: one check per item.
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const at = "2026-12-23T00:00:00.000Z";
const outline = (script, versions = []) => ({ ...emptyStage("outline", "anim"), script, versions });
const text = (word, n = 6) => Array.from({ length: n }, (_, i) => `${word} ${i + 1}번째 문장이에요.`).join("\n\n");

test("7: the second review reads the 화자 설정집 with the rule for confirmed experiences; without one nothing changes", () => {
  const args = [{ review: "", tone: "" }, { title: "", thumbCopy: "", script: "첫 문단." }, undefined, "정본"];
  assert.doesNotMatch(review2Prompt(...args).prefix, /화자 설정집/);
  const { prefix } = review2Prompt(...args, undefined, undefined, undefined, { title: "[재료] 화자 설정집", content: "- [실제] 회사를 세 번 옮겼다" });
  assert.match(prefix, /=== \[\[재료\] 화자 설정집\] ===[\s\S]*이미 확인된 것[\s\S]*\[실제\] 회사를 세 번 옮겼다$/);
});

test("8: 대목 이름 lines, also saved with the editor's escapes, never reach the 말투 검사", () => {
  const spoken = myinCleanScript("\\[1. 어중간하게 잘하는 거] 〈연기: 빠르게〉\n첫 줄이에요.\n\n\\[9. 맺으며]\n끝 줄이에요.").paras.filter((line) => !line.startsWith("#SECTION "));
  assert.deepEqual(spoken, ["첫 줄이에요.", "끝 줄이에요."]);
  assert.deepEqual(checkScriptStyle(spoken, []), []);
});

test("9: a 원고 mended after its review stays reviewed once every 지적 is settled, and the lock names the older 판 otherwise", () => {
  const before = text("원래"), after = before.replace("원래 1번째", "고친 1번째"), item = { paragraph: 1, quote: "원래 1번째 문장이에요.", reason: "r", fix: "", grade: "상" };
  const review = { state: "done", key: scriptKey(before), gates: [{ gate: 7, pass: false, items: [item] }], paragraphKeys: paragraphKeysOf(before) };
  assert.equal(reviewOf(review, scriptKey(before), [], before), "this");
  assert.equal(reviewOf({ ...review, gates: [{ gate: 7, pass: true, items: [] }] }, scriptKey(after), [], after), "this");
  assert.equal(reviewOf({ ...review, gates: [{ gate: 7, pass: true, items: [] }] }, scriptKey(text("딴")), [], text("딴")), "older", "a 원고 written anew is judged again");
  assert.equal(reviewOf(review, scriptKey(before + "\n\n더한 문단이에요."), [], before + "\n\n더한 문단이에요."), "older", "a 지적 is left");
  assert.equal(reviewOf(undefined, "k"), "none");
  const confirmed = { viewpoint: { confirmedAt: at } };
  assert.match(viewStepsMissing(confirmed, false, true), /고치기 전 판/);
  assert.match(viewStepsMissing(confirmed, false, false), /기록이 없어요/);
});

test("10: decisions are saved one after another, never dropped while another is saving", () => {
  const screen = read("components/youtube-process-outline.tsx");
  assert.match(screen, /noteTurn\.current\.then\(async \(\) => \{\s*while \(saving\.current\)/);
  assert.match(screen, /const now = latestForm\.current;/);
  assert.match(read("components/youtube-process-review2.tsx"), /표시만/);
});

test("11: a pasted 원고 keeps the one before it; a small edit makes no version; 되돌리기 keeps unsaved edits", () => {
  const old = text("옛"), fresh = text("새");
  const pasted = keepReplaced(outline(fresh), old, "담당자", at);
  assert.deepEqual(pasted.versions.map((v) => [v.v, v.why, v.md]), [[1, "kept", old], [2, "manual", fresh]]);
  assert.equal(pasted.script, fresh);
  const kept = outline(fresh, [{ v: 1, at, by: "담당자", md: old, why: "manual" }]);
  assert.deepEqual(keepReplaced(kept, old, "담당자", at).versions.map((v) => v.md), [old, fresh], "the old one is not kept twice");
  assert.equal(keepReplaced(outline(old.replace("옛 1번째", "고친 1번째")), old, "담당자", at).versions.length, 0);
  const cleared = keepReplaced(outline(""), old, "담당자", at);
  assert.equal(cleared.script, ""); assert.deepEqual(cleared.versions.map((v) => v.md), [old]);
  assert.equal(keepReplaced(outline(fresh), "", "담당자", at).versions.length, 0, "the first 원고 of a video");
  const edited = withScriptVersion({ ...kept, script: "손으로 고친 글" }, old, "담당자", at, "restore");
  assert.deepEqual(edited.versions.map((v) => v.md), [old, "손으로 고친 글", old]);
});

test("13: a cancelled run says so in plain words, and the worker forgets a stop when its work ends", () => {
  assert.match(myinStop("MYIN_CANCELLED").why, /취소했어요/);
  const run = read("lib/server/myin-run.ts");
  assert.match(run, /if \(cancels && !run\.lease && run\.stop === CANCELLED\) return true;/);
  assert.match(run, /export async function cancelMyinRun[\s\S]{0,500}delete next\.lease;/);
  const worker = read("tools/youtube-media-worker.mjs");
  assert.match(worker, /return false; \}\);\n    stopping = null;/);
  assert.match(worker, /: \{ cancels: true, can: \{/);
});

test("14: the place shown is the computer that has the video, not the one picked in the settings", () => {
  const picked = { place: "local", name: "담당자" };
  assert.equal(placeName(picked, { renderer: "r16", localReady: false, pc: "render-macmini" }), "영상 만드는 컴퓨터(render-macmini)");
  assert.equal(placeName(picked, { localReady: true }), "담당자님 컴퓨터");
  assert.equal(renderPcName(null), "영상 만드는 컴퓨터");
  assert.match(read("components/myin-make-settings.tsx"), /음성 \$\{run\.localVoice \?/);
});

test("15: the 제작 card counts five steps like the step cards under it", () => {
  const panel = read("components/myin-v13-panel.tsx");
  assert.doesNotMatch(panel, /[1-4]\/4 /);
  for (const n of [2, 3, 4]) assert.match(panel, new RegExp(`${n}/5 `));
  assert.match(read("lib/myin-voice-queue.ts"), /`\$\{f\.stepNo\}\/5 /, "while a computer works (진행 카드, 2026-12-29)");
});

// 1~6: the scene plan of 풀링 (stock first, and what the engine would draw wrong goes back before it is drawn)
test("1: stock and our own footage are told apart, and the scene plan looks in stock first", () => {
  const row = (id, file) => ({ id, file, tag_text: "밤 창가", used: [], width: 1920, height: 1080, start_s: 0, end_s: 5 });
  const rows = [row("aaaaaaaaaaaa-001", "stock/night.mp4"), row("bbbbbbbbbbbb-001", "icloud/a.mov"), row("cccccccccccc-001", undefined)];
  assert.deepEqual(rankBrollClips(rows, "창가").map((c) => c.kind).sort(), ["스톡", "직접 촬영", "직접 촬영"]);
  assert.deepEqual(rankBrollClips(rows, "창가", { kind: "stock" }).map((c) => c.id), ["aaaaaaaaaaaa-001"]);
  assert.equal(rankBrollClips(rows, "창가", { kind: "own" }).length, 2);
  assert.match(read("lib/server/r16-storyboard-job.ts"), /스톡을 먼저 씁니다/);
  assert.match(read("lib/server/broll-clips.ts"), /select\("id,file,tag_text/, "the search reads where each clip comes from");
});

test("2 · 3 · 5: a frame without a picture, a small line in the other shape and handwriting in the wrong place go back with the scene and why", () => {
  const issue = (s) => r16WordIssues({ scenes: [{ id: "s012", ...s }] }).join(" / ");
  const lines = [["p1s9", "연말이면", 88]];
  assert.match(issue({ type: "frameq", q: ["p1s9", "왜"] }), /^s012: 틀 「frameq」는 그림 위에/);
  assert.match(issue({ type: "card", lines: [["p1s9", "왜", "md"]] }), /그림 위에/);
  assert.match(issue({ type: "vtext", eb: ["p1s9", "제가"], lines }), /시각 글자가 화면에/);
  assert.match(issue({ type: "say", eb: ["p1s9", "제가"], lines }), /시각 글자가 화면에/);
  assert.match(issue({ type: "vtext", eb: "제가", lines, broll: "a" }), /\["시각", "글"\]로 적습니다/);
  assert.match(issue({ type: "card", broll: "a", lines: [["p1s9", "왜", "md"]], ink: ["p1s9", "셋이"] }), /ink 칸을 그리지 않습니다/);
  assert.match(issue({ type: "card", broll: "a", lines: [["p1s9", "왜", 110]] }), /sm · md · big · ink/);
  assert.match(issue({ type: "say", lines: [["p1s9", "왜", "ink"]] }), /글자 크기\(숫자\)/);
  assert.match(issue({ type: "vtext" }), /빈 화면/);
  assert.deepEqual(r16WordIssues({ scenes: [
    { id: "s1", type: "vtext", broll: "a", eb: ["p1s9", "제가"], lines }, { id: "s2", type: "vtext", eb: "제가", lines }, { id: "s3", type: "vtext", broll: "b" },
    { id: "s4", type: "card", broll: "c", lines: [["p1s9", "왜", "md"], ["p1s9", "적어", "ink"], ["p1s9", "봐요"]] }, { id: "s5", type: "say", eb: "이름", ink: ["p1s9", "셋이", 90], lines: [["p1s9", "왜"]] },
    { id: "s6", type: "frameq", broll: "d", q: ["p1s9", "왜"] }, { id: "s7", type: "end" }] }), []);
  assert.deepEqual(r16WordIssues(null), []);
});

test("6: words on the plain page where a video was meant are told, not refused", () => {
  assert.deepEqual(r16PlainNotes({ scenes: [{ id: "s1", type: "vtext", lines: [["a", "b"]] }, { id: "s2", type: "vtext", broll: "a" }, { id: "s3", type: "say" }] }), ["배경 영상 없이 흰 바탕 글로 나오는 장면 1개: s1"]);
  assert.deepEqual(r16PlainNotes({ scenes: [] }), []);
});

test("3 on the render PC: a clip left out turns the small line into words alone; a clip put in gives it its moment", () => {
  const run = spawnSync(process.env.MINDMAP_PYTHON || "python3", ["-c", `
import sys; sys.path.insert(0, "tools/r16")
from r16 import place_broll
clips = {"aa-001": {"file": "a.mp4", "start": 0, "end": 5}}
scenes = lambda eb: {"scenes": [{"id": "s1", "type": "vtext", "from": "p1s9", "broll": "aa-001", "eb": eb}], "broll_clips": dict(clips)}
eb = lambda plan, without=(): place_broll(plan, lambda *a: "/x", without)[0]["scenes"][0]["eb"]
assert eb(scenes(["p1s9", "제가"]), ["s1"]) == "제가"
assert eb(scenes("제가")) == ["p1s9", "제가"]
assert eb(scenes(["p1s9", "제가"])) == ["p1s9", "제가"]
assert eb(scenes("제가"), ["s1"]) == "제가"
`], { cwd: new URL("..", import.meta.url), encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
});
