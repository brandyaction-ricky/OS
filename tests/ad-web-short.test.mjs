import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { adLookTitle, adWebStory, adWebTheme } from "../lib/ad-web-short.mjs";

// 광고 영상 → 웹 숏폼 (12-02): scene images fill the frame, captions follow the ad's reading beats, the last 3 s become the action card.
test("ad scenes become photo scenes, timed captions and an action card at the end of the last scene", () => {
  const story = adWebStory({ name: "정밀보고서", line: "이유", scenes: [
    { seconds: 10, text: "5년 차 직장인,\n아침마다 출근하기 싫다", photo: "image-0" },
    { seconds: 2, text: "끝", photo: "image-1" },
  ] });
  assert.equal(story.duration, 12);
  assert.deepEqual(story.scenes.map(s => [s.type, s.from, s.to, s.photo]), [["photo", 0, 10, "image-0"], ["endcard", 10, 12, "image-1"]]);
  assert.equal(story.scenes[1].button, "자세히 보기");
  assert.deepEqual(story.subtitles.map(s => s[2]), ["5년 차 직장인,", "아침마다 출근하기 싫다", "끝"]);
  assert.equal(story.subtitles[1][1], 10); assert.equal(story.subtitles[2][0], 10);
  const long = adWebStory({ name: "x", scenes: [{ seconds: 8, text: "a", photo: "p" }] });
  assert.deepEqual(long.scenes.map(s => [s.type, s.from, s.to]), [["photo", 0, 5], ["endcard", 5, 8]]);
  assert.equal("line" in long.scenes[1], false);
});

// 광고 화면 틀 (대표 12-09): the same scenes in a short format's frame.
test("an ad in a frame: panels under a two-line title, short even caption lines, the action card inside the frame instead of the caption", () => {
  const story = adWebStory({ look: "toon", title: "잘하는 걸 하는데 왜 자꾸 지칠까", name: "마이인", line: "이유", scenes: [
    { seconds: 4, text: "잘하는 걸 하는데 왜 자꾸 지칠까요?", photo: "a" }, { seconds: 5, text: "나를 채우는 일은\n무엇인가요?", photo: "b" } ] });
  assert.equal(story.look, "toon"); assert.equal(story.grade, "none");
  assert.deepEqual(story.title.lines.map(l => l[0].text), ["잘하는 걸 하는데", "왜 자꾸 지칠까"]);
  assert.deepEqual(story.scenes.map(s => [s.type, s.from, s.to]), [["panel", 0, 4], ["panel", 4, 6], ["more", 6, 9]]);
  assert.deepEqual([story.scenes[2].kind, story.scenes[2].lines, story.scenes[2].button], ["ad", ["마이인", "이유"], "자세히 보기"]);
  // 「왜」 leads the second line; nothing is captioned under the card
  assert.deepEqual(story.subtitles.map(s => s[2]), ["잘하는 걸 하는데", "왜 자꾸 지칠까요?", "나를 채우는 일은"]);
  assert.ok(story.subtitles.every(s => s[1] <= 6));
  assert.deepEqual(adLookTitle("첫 줄\n둘째 줄\n셋째"), ["첫 줄", "둘째 줄"]);
});

test("the ad theme keeps the web short design and only moves the caption up and drops the veil", () => {
  const base = JSON.parse(readFileSync(new URL("../tools/web-short/theme.json", import.meta.url), "utf8"));
  const ad = adWebTheme(base);
  assert.equal(ad.subtitle.bottom, base.frame.h - 290);
  assert.equal(ad.photo.veil, "rgba(0,0,0,0)");
  assert.deepEqual(ad.formats, base.formats); assert.equal(ad.subtitle.bg, base.subtitle.bg);
});
