import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { finalSceneMarks, myinPart, myinPartsCardSection, voiceCues } from "../lib/myin-parts.ts";
import { checkMyinStoryboard, myinStillNotes } from "../lib/myin-storyboard.ts";

// 「영상 편집 반복 방식 v0.1」 (대표 2026-12-08) ④ 장면마다 r5 부품 번호 · ⑤ 형식별 기본 부품 묶음 · ⑥ 12초 넘게 그대로인 화면.
test("④ each scene reads as the r5 part it is drawn as", () => {
  assert.equal(myinPart({ type: "statement", lines: [["질문?", "a"]] }), "S02");
  assert.equal(myinPart({ type: "statement", bg: "dark", lines: [["한 줄", "a"]] }), "S03");
  assert.equal(myinPart({ type: "statement", bg: "dark", lines: [["보조", "a", "light"], ["반전", "b", "accent"]] }), "S04");
  assert.equal(myinPart({ type: "quote", bg: "dark" }), "S42");
  assert.equal(myinPart({ type: "quote" }), "S41");
  assert.equal(myinPart({ type: "situation" }), "S01");
  assert.equal(myinPart({ type: "lib_r5_iceberg" }), "D33");
  assert.equal(myinPart({ type: "lib_r5_focus" }), "S18→S19");
  assert.equal(myinPart({ type: "lib_stage_rooms" }), "", "the engine's stage diagrams have no r5 number");
});

test("⑤ 관점형 starts from its 15 parts, before the whole warehouse; parts the render PC cannot draw are left out", async () => {
  const all = ["lib_r5_reasons", "lib_r5_combine3", "lib_r5_intersect", "lib_r5_contrast", "lib_r5_before_after", "lib_r5_steps", "lib_r5_cycle", "lib_r5_iceberg"];
  const card = myinPartsCardSection("view", all);
  assert.match(card, /기본 부품 묶음 — 관점형 15개/);
  for (const part of ["S01", "S02", "S03", "S04", "S22", "S24", "S33", "S41", "S46", "D01", "D05", "D06", "D09", "D13", "D33"]) assert.match(card, new RegExp(`- ${part} `));
  assert.match(myinPartsCardSection("view", all.slice(1)), /관점형 14개/, "no lib_r5_reasons on the render PC: S22 is not offered");
  assert.equal(myinPartsCardSection("lecture", all), "", "강의형 has no bundle yet");
  assert.equal(myinPartsCardSection(null, all), "");
  const job = await readFile(new URL("../lib/server/myin-storyboard-job.ts", import.meta.url), "utf8");
  assert.match(job, /\n\$\{myinPartsCardSection\(input\.pulling, diagramCatalogTypes\(input\.catalog \?\? null\), input\.kit\)\}\n\$\{input\.catalog \? `\\n\$\{diagramCatalogCardSection/, "the bundle comes right before the warehouse");
});

test("④ a scene's voice start is carried into the finished video by the subtitle lines both have", () => {
  const voice = voiceCues([{ start: "0:00:00.00", end: "0:00:02.00", text: "첫 문장{\\b1}이에요" }, { start: "0:00:02.50", end: "0:00:04.00", text: "둘째\\N문장" },
    { start: "0:00:04.50", end: "0:00:06.00", text: "셋째 문장" }]);
  // the finished video stops 3 s for a subscribe card after the first line
  const final = [{ start: 1, end: 3, text: "첫 문장이에요" }, { start: 6.5, end: 8, text: "둘째 문장" }, { start: 8.5, end: 10, text: "셋째 문장" }];
  const marks = finalSceneMarks([{ n: 1, voiceStart: 0, type: "situation" }, { n: 2, voiceStart: 2.5, type: "lib_r5_steps" }, { n: 3, voiceStart: null, type: "statement" }], voice, final, 12);
  assert.deepEqual(marks, [{ n: 1, start: 1, part: "S01" }, { n: 2, start: 6.5, part: "D09" }]);
  assert.deepEqual(finalSceneMarks([{ n: 1, voiceStart: 0 }], voice, [{ start: 0, end: 1, text: "전혀 다른 영상" }], 5), [], "no shared line: nothing shown");
});

test("⑥ a screen still for more than 12 s is a note, never an issue; a cue in between, a photo or a summary is fine", () => {
  const words = [[0, 1, "하나"], [1, 2, "둘"], [10, 11, "셋"], [20, 21, "넷"], [21, 22, "다섯"], [40, 41, "끝"]];
  const still = myinStillNotes([{ type: "statement", at: "하나" }, { type: "statement", at: "넷" }], words, 42);
  assert.equal(still.length, 2);
  assert.match(still[0], /^1번 장면 \(0:00\) · 0:00부터 20\.0초 동안 화면이 그대로예요/);
  assert.deepEqual(myinStillNotes([{ type: "statement", at: "하나", lines: [["둘째 줄", "셋"]] }, { type: "statement", at: "넷", lines: [["x", "다섯"]] }], words, 30), [],
    "a line at 10 s splits 20 s into 10 + 10; the next scene runs 9 s after its second line");
  assert.deepEqual(myinStillNotes([{ type: "situation", at: "하나" }, { type: "lib_x", at: "넷", photo: { file: "a.jpg" } }, { type: "summary", at_time: 30 }], words, 60), []);
  const checked = checkMyinStoryboard({ end: 42, cta: [], scenes: [{ type: "statement", at: "하나" }, { type: "statement", at: "셋" }, { type: "outro", at: "끝" },
    { type: "summary", at_time: 41 }, { type: "endscreen", at_time: 41.5 }] }, words);
  assert.ok(checked.reading.some((line) => line.startsWith("2번 장면 (0:10) · 0:10부터 30.0초 동안 화면이 그대로예요")), "beside the reading notes");
  assert.ok(!checked.issues.some((issue) => issue.includes("그대로")), "never sent back to the AI as an issue");
});
