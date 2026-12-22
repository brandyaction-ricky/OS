import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { pauseFixes, planVoiceFix } from "../lib/myin-voice-plan.ts";
import { keepParagraphSounds, restoreParagraphs, worseParagraphs } from "../tools/youtube-media-worker.mjs";

// 영상 QA 음성 (2026-12-22): a paragraph voice was read again a paragraph per caught place — 20 readings on the first six paragraphs, the
// last sentence's leap never reached — and 「읽는 글」 for one sentence would have dropped the rest of its paragraph.
const sentences = [
  { at: 9, p: 1, text: "둘째 문단이에요." }, { at: 0, p: 0, text: "첫 문장이에요." }, { at: 4, p: 0, text: "근데 왜 그럴까요?" },
  { at: 530, p: 2, text: "댓글로 적어주셔도 좋아요." },
];

test("the round reads each caught paragraph once, the ones whose pitch leaps first", () => {
  const rows = [...Array.from({ length: 25 }, (_, i) => ({ p: 0, at: 0.1 * i, kind: "띄워 읽음", gap: 0.2, text: "첫 ‖ 문장이에요" })),
    { p: 1, at: 9.4, kind: "띄워 읽음", gap: 0.2, text: "둘째 ‖ 문단" }, { p: 2, at: 531.2, kind: "음이탈", gap: 0.1, text: "‖ 적어주셔도 ‖ 98→193Hz" }];
  const fixes = pauseFixes(rows, sentences, true);
  assert.deepEqual(fixes.map((fix) => fix.memo), ["8:51.2 댓글로 적어주셔도 좋아요. (쉼 점검: 음이탈 0.1초)", "0:00.0 첫 문장이에요. (쉼 점검: 띄워 읽음 0.2초)", "0:09.4 둘째 문단이에요. (쉼 점검: 띄워 읽음 0.2초)"]);
  assert.equal(pauseFixes(rows.slice(-2), sentences, false).length, 2, "a voice read by sentence keeps one per sentence");
});

test("memos in one paragraph are one reading, and 「읽는 글」 keeps the paragraph's other sentences", () => {
  const plan = planVoiceFix([{ memo: "00:00 첫 문장이에요", p: 0 }, { memo: "00:05 끝이 이상해요", say: "근데, 왜 그럴까요?" }], sentences, true);
  assert.equal(plan.fixes.length, 1);
  assert.equal(plan.fixes[0].say, "첫 문장이에요. 근데, 왜 그럴까요?");
  assert.equal(plan.targets[0].text, "첫 문장이에요. 근데, 왜 그럴까요?", "the price counts the whole paragraph");
  assert.equal(plan.keep, 2);
  assert.equal("p" in plan.fixes[0], false);
  assert.deepEqual(planVoiceFix([{ memo: "00:01 a", read: "가=나" }, { memo: "00:05 b", read: "다=라" }], sentences, true).fixes.map((fix) => fix.read), ["가=나", "다=라"]);
  assert.equal(planVoiceFix([{ memo: "00:01 a", say: "가" }, { memo: "00:02 b", say: "나" }], sentences, true).conflicts.length, 1);
  assert.equal(planVoiceFix([{ memo: "00:05 튐" }], sentences).targets[0].text, "근데 왜 그럴까요?", "a time is placed by the spoken order, not the check's worst-first list");
});

test("a new reading that checks worse gives way to the sound before it", () => {
  const leap = (p) => ({ p, kind: "음이탈" }), gap = (p) => ({ p, kind: "띄워 읽음" });
  const before = { pauses: [gap(0), gap(0), leap(1), gap(3)], misreads: [] };
  assert.deepEqual(worseParagraphs(before, { pauses: [leap(0), gap(1), gap(3)], misreads: [] }), [0], "a leap is worse than two pauses; 1 got better, 3 is the same");
  assert.deepEqual(worseParagraphs(before, { pauses: [], misreads: [{ p: 2 }] }), [2], "a word misread that was not");
  assert.deepEqual(worseParagraphs({ pauses: null, misreads: null }, { pauses: [leap(0)], misreads: [] }), [], "nothing to compare with: the new one stays");
});

test("the sound and its take table come back together, the other paragraphs stay new", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "voice-reread-")), file = (name) => path.join(dir, name);
  const names = ["p00_t.wav", "p00_문장.json", "p01_t.wav", "p01_문장.json"];
  for (const name of [...names, "timings.json", "pauses.json"]) writeFileSync(file(name), "old");
  keepParagraphSounds(dir);
  for (const name of names) writeFileSync(file(name), "new");
  restoreParagraphs(dir, [1]);
  assert.deepEqual(names.map((name) => readFileSync(file(name), "utf8")), ["new", "new", "old", "old"]);
  assert.equal(readFileSync(file("patch-before/pauses.json"), "utf8"), "old", "what the checks said before is kept to compare with");
});

test("the button on the card shows the sentences: the finished step unfolds, the last round's log stays folded", () => {
  const panel = readFileSync(new URL("../components/myin-v13-panel.tsx", import.meta.url), "utf8"), box = readFileSync(new URL("../components/myin-voice-check.tsx", import.meta.url), "utf8");
  assert.match(panel, /const openStep = [\s\S]{0,260}\.yt-step-fold[\s\S]{0,60}fold\.open = true/);
  assert.match(box, /<details className="yt-details" open=\{data\.fixes\.some\(\(fix\) => !fix\.ok\)\}><summary>지난번에 다시 읽은 곳/);
});
