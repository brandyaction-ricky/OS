import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createTranscriptInbox, hasTranscriptGap, placeTranscript, segmentGap, segmentRetried } from "../lib/meeting-transcript-inbox.ts";

// 리키님 #177 이어받기 (2026-10-31): a meeting keeps recording in other menus; its transcripts wait and land on return.
test("transcripts wait per meeting and land in order on return; refused ones stay", () => {
  const inbox = createTranscriptInbox();
  inbox.push("m1", "첫 구간"); inbox.push("m2", "다른 회의"); inbox.push("m1", "둘째 구간");
  assert.equal(inbox.count("m1"), 2);
  const notes = [];
  assert.equal(inbox.flush("m1", text => { notes.push(text); return notes.length < 2; }), 1, "the notes refused the second segment");
  assert.deepEqual(notes, ["첫 구간", "둘째 구간"]);
  assert.equal(inbox.flush("m1", text => { notes.push(text); return true; }), 0);
  assert.deepEqual(notes.slice(-1), ["둘째 구간"]);
  assert.equal(inbox.count("m2"), 1, "another meeting's transcript never lands here");
  inbox.clear();
  assert.equal(inbox.count("m2"), 0);
});

test("both meeting screens use the one app-wide recorder, mounted around the whole app", async () => {
  const read = path => readFile(new URL(`../${path}`, import.meta.url), "utf8");
  const [layout, knowledge, team, recorder] = await Promise.all([read("app/(os)/layout.tsx"), read("components/knowledge/meeting-capture.tsx"), read("components/team/meeting-actions.tsx"), read("components/meeting-recorder.tsx")]);
  assert.match(layout, /<MeetingRecordingProvider>[\s\S]*<AppShell[\s\S]*<\/MeetingRecordingProvider>/);
  for (const screen of [knowledge, team]) {
    assert.match(screen, /useMeetingRecording\(\)/);
    assert.doesNotMatch(screen, /useSegmentedRecorder\(/, "a screen-owned recorder would stop when the screen closes");
  }
  assert.doesNotMatch(recorder, /이 화면을 닫지 마세요/);
});

test("a segment that failed keeps its place; 다시 시도 fills it and nothing around it is cut", () => {
  let notes = placeTranscript(placeTranscript("", "첫 구간"), segmentGap(2, 300));
  notes = placeTranscript(notes, "셋째 구간");
  assert.ok(hasTranscriptGap(notes));
  assert.match(notes, /첫 구간\n\n\[2구간 받아쓰기 실패 · 약 5분 분량이 빠져 있음\]\n\n셋째 구간/);
  notes = placeTranscript(notes, segmentRetried(2, "둘째 $& 구간"));
  assert.equal(notes, "첫 구간\n\n둘째 $& 구간\n\n셋째 구간");
  assert.equal(hasTranscriptGap(notes), false);
  // Someone removed the line: the text still lands, at the end.
  assert.match(placeTranscript("메모", segmentRetried(4, "늦은 글")), /^메모\n\n\[4구간 다시 받아씀\]\n늦은 글$/);
});
