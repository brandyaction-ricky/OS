import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { cutSubtitles } from "../lib/basic-storyboard-r11.ts";
import { applySubtitleEdits, joinQuotes, quoteBreaks, subtitleEditsFor, subtitleIssues, subtitleLines, subtitleNotes, subtitleTextProblem, voicedSubtitleEdits } from "../lib/myin-subtitles.ts";

// 유쓰 요청 1/8 (2026-11-02): typos fixed across the subtitles change only words; the video's subtitles and the SRT follow the same file.
const ASS = ["[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  "Dialogue: 0,0:00:00.00,0:00:01.16,Default,,0,0,0,,마이안을 소개해요,", "Dialogue: 0,0:00:01.16,0:00:03.44,Default,,0,0,0,,이건 고쳐서 없앨 게 아니에요",
  "Dialogue: 0,0:00:03.44,0:00:04.68,Default,,0,0,0,,마이안 강점"].join("\r\n");

test("lines keep their numbers and times; only the chosen words change", () => {
  const lines = subtitleLines(ASS);
  assert.deepEqual(lines.map(line => [line.i, line.start, line.end]), [[0, "0:00:00.00", "0:00:01.16"], [1, "0:00:01.16", "0:00:03.44"], [2, "0:00:03.44", "0:00:04.68"]]);
  assert.equal(lines[0].text, "마이안을 소개해요,", "commas inside the words stay words");
  const { ass, applied, conflicts } = applySubtitleEdits(ASS, [{ i: 2, from: "마이안 강점", to: "마이인 강점" }]);
  assert.equal(applied, 1); assert.deepEqual(conflicts, []);
  assert.deepEqual(subtitleLines(ass).map(line => line.text), ["마이안을 소개해요,", "이건 고쳐서 없앨 게 아니에요", "마이인 강점"], "line 0 was not picked, so it stays");
  assert.deepEqual(subtitleLines(ass).map(line => line.start), lines.map(line => line.start));
});

test("after a re-made voice, an edit whose line reads otherwise is 확인 필요, not forced in", () => {
  const remade = ASS.replace("마이안 강점", "마이안의 강점");
  const { applied, conflicts } = applySubtitleEdits(remade, [{ i: 2, from: "마이안 강점", to: "마이인 강점" }, { i: 9, from: "x", to: "y" }]);
  assert.equal(applied, 0); assert.deepEqual(conflicts.sort(), [2, 9]);
});

test("words only, and Logan's 자막 검수 lines by number", () => {
  assert.ok(subtitleTextProblem("{\\b1}굵게"));
  assert.ok(subtitleTextProblem("두 줄\n자막"));
  assert.ok(subtitleTextProblem("  "));
  assert.equal(subtitleTextProblem("마이인"), "");
  assert.deepEqual(subtitleIssues("- 규칙 검사: 2건\n\n  - 2: 짧은 꼬리 줄 '옮길 거예요'\n  - 217: 표시 0.78초 '아니죠'\n"), [{ i: 2, note: "짧은 꼬리 줄 '옮길 거예요'" }, { i: 217, note: "표시 0.78초 '아니죠'" }]);
});

test("the render PC writes the sent subtitles before it draws, and the OS sends them to every drawing step", async () => {
  const worker = await import(`../tools/youtube-media-worker.mjs?subs=${Date.now()}`);
  const dir = mkdtempSync(path.join(os.tmpdir(), "myin-subs-"));
  writeFileSync(path.join(dir, "subs_myin.ass"), "original");
  worker.writeSubtitles(dir, undefined);
  assert.equal(readFileSync(path.join(dir, "subs_myin.ass"), "utf8"), "original", "an OS without edits sends none");
  worker.writeSubtitles(dir, ASS);
  assert.equal(readFileSync(path.join(dir, "subs_myin.ass"), "utf8"), ASS);
  const source = await readFile(new URL("../tools/youtube-media-worker.mjs", import.meta.url), "utf8");
  assert.equal(source.match(/writeSubtitles\(videoDir, job\.subtitlesAss\)/g)?.length, 4, "prep, sheets drawn again, clips and the full video");
  const run = await readFile(new URL("../lib/server/myin-run.ts", import.meta.url), "utf8");
  assert.equal(run.match(/\.\.\.await subtitlesFor\(service, run\)/g)?.length, 6, "the three claims, the sheets drawn again, the scene pictures and the downloads");
  assert.match(run, /"final_pending"\]\.includes\(record\.stage/, "no edits while the full video is drawn");
});

// 장면별 자막 표 (수정 요청 2026-12-30): one line is one subtitle, so 줄바꿈 alone splits and joins; the times follow the voice.
const at = (t) => `0:00:${t.toFixed(2).padStart(5, "0")}`;
const assOf = (rows) => ["[Events]", ...rows.map(([a, b, text]) => `Dialogue: 0,${at(a)},${at(b)},Default,,0,0,0,,${text}`)].join("\n");
const CAT = assOf([[0.97, 3, "길 가던 고양이가 '야옹,"], [3, 5, "여기 생선이 있네' 하고 울어요"], [5, 6.2, "그래서 하나 줬죠"]]);
const SAID = [[1, 1.2, "길"], [1.3, 1.6, "가던"], [1.7, 2.2, "고양이가"], [2.4, 2.9, "'야옹,"], [3.03, 3.3, "여기"], [3.4, 3.8, "생선이"], [3.9, 4.1, "있네'"], [4.3, 4.5, "하고"], [4.6, 4.9, "울어요."],
  [5.03, 5.3, "그래서"], [5.4, 5.6, "하나"], [5.7, 6, "줬죠."]];
const shown = (ass, edits, ...rest) => applySubtitleEdits(ass, edits, ...rest).rows.map(({ start, end, text }) => [start, end, text]);

test("a line cut in two or joined to the one above: the words stay, and each new subtitle starts just before its first word", () => {
  const next = ["길 가던 고양이가", "'야옹, 여기 생선이 있네'", "하고 울어요", "그래서 하나 줬죠"];
  const { edits } = subtitleEditsFor(CAT, next, [], SAID);
  assert.deepEqual(edits, [{ i: 0, n: 2, from: "길 가던 고양이가 '야옹,\n여기 생선이 있네' 하고 울어요", to: "길 가던 고양이가\n'야옹, 여기 생선이 있네'\n하고 울어요" }], "the untouched line has no edit");
  assert.deepEqual(shown(CAT, edits, SAID), [[0.97, 2.37, next[0]], [2.37, 4.27, next[1]], [4.27, 5, next[2]], [5, 6.2, next[3]]]);
  // The video, the SRT and the table read one file: the ASS has the same lines and times as the rows.
  const { ass, rows } = applySubtitleEdits(CAT, edits, SAID);
  assert.deepEqual(subtitleLines(ass).map((line) => [line.start, line.text]), rows.map((row) => [at(row.start), row.text]));
  assert.deepEqual(subtitleEditsFor(CAT, subtitleLines(CAT).map((line) => line.text), edits, SAID).edits, [], "undone: nothing is left of it");
  assert.equal(subtitleEditsFor(CAT, [...next, "없던 말"], [], SAID).wrong, "없던 말", "words nobody says have no time");
  // A typo fixed beside an earlier edit keeps that edit as it is.
  const typo = subtitleEditsFor(CAT, [...next.slice(0, 3), "그래서 하나 줬지"], edits, SAID).edits;
  assert.equal(typo[0], edits[0]); assert.deepEqual(typo[1], { i: 2, from: "그래서 하나 줬죠", to: "그래서 하나 줬지" });
});

test("quoted words stay in one subtitle; too long for one, they part at a comma or a sentence's end only", () => {
  const lines = (ass) => subtitleLines(ass).map((line) => line.text);
  assert.deepEqual(quoteBreaks(lines(CAT)), [0]);
  assert.deepEqual(joinQuotes(lines(CAT)), ["길 가던 고양이가", "'야옹, 여기 생선이 있네'", "하고 울어요", "그래서 하나 줬죠"]);
  const long = ["그가 \"오늘은 정말 비가 많이 오니까, 우산을", "꼭 챙겨서 나가야 해\" 하고 말했어요"];
  assert.deepEqual(quoteBreaks(long), [0]);
  const parted = joinQuotes(long);
  assert.deepEqual(parted, ["그가 \"오늘은 정말 비가 많이 오니까,", "우산을 꼭 챙겨서 나가야 해\"", "하고 말했어요"]);
  assert.deepEqual(quoteBreaks(parted), [], "a comma inside a long quote is a place to part it");
  for (const fine of [["it's 좋아요", "그건 don't"], ["'하나'", "'둘'"], ["90's 음악", "듣고 싶죠"]]) assert.deepEqual(quoteBreaks(fine), [], fine.join(" / "));
});

test("a new voice: people's edits move to its lines, broken quotes are put together, a place a person parted stays theirs", () => {
  const joined = voicedSubtitleEdits(CAT, SAID, [], true);
  assert.equal(joined.length, 1); assert.equal(joined[0].auto, true);
  assert.deepEqual(quoteBreaks(applySubtitleEdits(CAT, joined, SAID).rows.map((row) => row.text)), []);
  assert.deepEqual(voicedSubtitleEdits(CAT, SAID, [], false), [], "숏폼 · 풀링 are left as they were");
  // Put back by hand: the two lines are held as they are, so the next voice does not join them again.
  const back = subtitleEditsFor(CAT, subtitleLines(CAT).map((line) => line.text), joined, SAID).edits;
  assert.deepEqual(back.map((edit) => [edit.i, edit.from === edit.to, edit.auto]), [[0, true, undefined], [1, true, undefined]]);
  assert.deepEqual(voicedSubtitleEdits(CAT, SAID, back, true), back);
  const moved = CAT.replace("[Events]\n", "[Events]\nDialogue: 0,0:00:00.00,0:00:00.90,Default,,0,0,0,,안녕하세요\n");
  const typo = { i: 2, from: "그래서 하나 줬죠", to: "그래서 하나 줬지" }, gone = { i: 1, from: "없어진 줄", to: "없어진 말" };
  assert.deepEqual(voicedSubtitleEdits(moved, SAID, [typo], true).map((edit) => [edit.i, edit.auto ?? false]), [[1, true], [3, false]]);
  assert.ok(voicedSubtitleEdits(moved, SAID, [gone], false).includes(gone), "what no longer fits waits as 확인 필요");
});

test("베마이: the picture's own cut never breaks a quote, and a line a person joined is not cut again", () => {
  const ass = assOf([[0.97, 4, "그가 말했죠 '야옹, 여기 생선'"], [4, 6, "앞말이 길고 답은 여기예요"]]);
  const words = [[1, 1.3, "그가"], [1.4, 1.9, "말했죠"], [2, 2.5, "'야옹,"], [2.6, 3, "여기"], [3.1, 3.6, "생선'"], [4.03, 4.3, "앞말이"], [4.4, 4.7, "길고"], [4.9, 5.2, "답은"], [5.3, 5.8, "여기예요."]];
  const cut = (row) => cutSubtitles([row], words, [{ from: 0 }, { from: 2.6 }, { from: 4.9 }]);
  assert.deepEqual(shown(ass, [], words, cut).map((row) => row[2]), ["그가 말했죠 '야옹, 여기 생선'", "앞말이 길고", "답은 여기예요"]);
  const { edits } = subtitleEditsFor(ass, ["그가 말했죠 '야옹, 여기 생선'", "앞말이 길고 답은 여기예요"], [], words, cut);
  assert.equal(edits.length, 1);
  assert.deepEqual(shown(ass, edits, words, cut).map((row) => row[2]), ["그가 말했죠 '야옹, 여기 생선'", "앞말이 길고 답은 여기예요"]);
});

test("each subtitle is still checked for its length, time and speed", () => {
  assert.deepEqual(subtitleNotes({ start: 0, end: 2, text: "딱 알맞은 자막이에요" }), []);
  assert.equal(subtitleNotes({ start: 0, end: 0.5, text: "짧게" })[0], "0.5초만 떠요");
  assert.equal(subtitleNotes({ start: 0, end: 4, text: "스무 글자가 훌쩍 넘어가는 아주 길고 긴 자막입니다" })[0], "21자예요. 한 줄에 길어요");
});
