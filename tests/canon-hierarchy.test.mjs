import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PLAN_FIELD, purposeName, draftMissing } from "../lib/youtube-process/stages.ts";

const read = (file) => readFile(new URL(file, import.meta.url), "utf8");

test("기획안 decides only 약속 · 재료와 논점 후보 · 남길 한 문장; the 원고 rules stay with the 원고 정본", async () => {
  assert.deepEqual(PLAN_FIELD, { opening: "약속", body: "재료 · 논점 후보", closing: "남길 한 문장" });
  assert.equal(draftMissing({ titles: [{ id: "a", text: "A" }, { id: "b", text: "B" }], thumbs: [{ id: "x", mode: "text", copy: "가" }, { id: "y", mode: "text", copy: "나" }], opening: "", body: "", closing: "" }), "약속을 써 주세요");
  const ai = await read("../lib/server/youtube-process-ai.ts");
  assert.doesNotMatch(ai, /1\. 결핍: … – \[볼거리\]|총정리 · 반전 뒤 이어서 볼 영상/, "no numbered body or summary close in the 기획안 card");
  assert.match(ai, /번호를 매기거나 몇 가지로 나눌지 정하지 않습니다/);
  assert.match(ai, /링크를 찾지 못하면 그 줄 끝에 「\(출처 미확인\)」을 붙입니다/);
  assert.match(ai, /「\(출처 미확인\)」이 붙은 사람 · 연구 · 책은 사실로 쓰지 않습니다/);
  assert.match(ai, /packaging: \{ titleAndCopy:/, "the 원고 and 관점 한 장 inputs carry the confirm state (관점형 정본 0절 1번)");
});

test("영상 목적 shows the 12-14 names; stored values stay", () => {
  assert.equal(purposeName("유입형"), "풀링 콘텐츠");
  assert.equal(purposeName("전환형"), "키풀링 콘텐츠");
  assert.equal(purposeName("판매형"), "키콘텐츠");
});

test("관점형 원고 cards drop the old format notes and 원고 고치기 opens the 관점형 정본", async () => {
  const [job, notes, jobs] = await Promise.all([read("../lib/server/youtube-script-job.ts"), read("../lib/server/youtube-script-notes.ts"), read("../lib/server/youtube-ai-jobs.ts")]);
  assert.match(job, /v1\.planNote \+ \(card\.view \? "" : v1\.formatNote\)/);
  assert.match(notes, /\$\{viewDocs \?\? \(ids\.length/);
  assert.match(jobs, /scriptNotesCard\(state, notes, minutes, view\?\.list\(/);
});

test("관점형: the 관점 한 장 and the 원고 open only after the title, copy and finished thumbnail are confirmed (0절 1번)", async () => {
  const [view, jobs] = await Promise.all([read("../lib/server/youtube-viewpoint.ts"), read("../lib/server/youtube-ai-jobs.ts")]);
  assert.match(view, /return Boolean\(thumb\?\.mode === "img" && thumb\.path\);/);
  assert.match(view, /assertV1ScriptInputs\(state\);\n  assertFinishedThumb\(state\);/);
  assert.match(jobs, /else if \(view\) assertFinishedThumb\(state\);/);
});
