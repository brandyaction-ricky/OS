import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { cleanThumbEdit, isRedFrame, isSpecFrame, redKickerAt, specKickerAt, THUMB_RED, THUMB_STYLES, thumbCardStart, thumbLabelWidth, thumbLayout } from "../lib/youtube-process/thumb-style.ts";
import { pickFrame } from "../lib/youtube-process/stages.ts";
import { thumbEditSchema } from "../lib/youtube-process/thumb-edit.ts";
import { channelStyleInput } from "../lib/youtube-process/channel-style.ts";

// 브랜디액션 글자 규격 (정본 「[BRANDYACTION] 유튜브 썸네일 글자 규격 정본 v1.1」 2026-12-23): the request's own numbers.
const style = THUMB_STYLES.anim, read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const at = (frame, text, accent = "") => thumbLayout({ text, accent }, style, { frame });
const M = THUMB_RED.main, U = THUMB_RED.sub;
// where a line's letters end and start, from its box
const mainEnds = (spec) => spec.main.top + (M.baselineK + M.inkBottom) * spec.main.size, subEnds = (spec) => spec.sub.top + (U.baselineK + U.inkBottom) * spec.sub.size;

test("A 레드 박스형: the box is 50 · 670 · 164, the 윗줄 85 ends 29 above it", () => {
  const { spec, checks } = at("redbox", "버핏이 지금\n이걸 왜 팔까?");
  assert.deepEqual([spec.kind, spec.red, spec.main.size, spec.sub.size], ["two", "box", 140, 85]);
  assert.deepEqual([THUMB_RED.box.left, THUMB_RED.bottom, THUMB_RED.box.height, THUMB_RED.box.color], [50, 670, 164, "#E11D2E"]);
  assert.ok(Math.abs(subEnds(spec) - (670 - 164 - 29)) <= 1);
  assert.ok(checks.every((check) => check.ok), JSON.stringify(checks));
});

test("D 레드 글자형: the letters end at y 670 and the lines are 30 apart; one line is the same in both", () => {
  const { spec } = at("redtext", "버핏이 지금\n이걸 왜 팔까?");
  assert.equal(spec.red, "text");
  assert.ok(Math.abs(mainEnds(spec) - 670) <= 1);
  assert.ok(Math.abs(spec.main.top + (M.baselineK - M.inkTop) * 140 - subEnds(spec) - 30) <= 1);
  const [a, d] = ["redbox", "redtext"].map((frame) => at(frame, "나는 왜 제자리일까", "제자리").spec);
  assert.deepEqual(a.main, d.main);
  assert.ok(a.kind === "one" && Math.abs(mainEnds(a) - 670) <= 1);
});

test("9 letters are 140, 10 are 120, 11 are sent back; 9 letters with their spaces still fit", () => {
  for (const frame of ["redbox", "redtext"]) {
    assert.ok(at(frame, "버핏이 지금\n이걸 왜 팔고 있을까요").checks.every((check) => check.ok));
    assert.equal(at(frame, "윗줄\n사실 천직은 따로 있어요").spec.main.size, 120);
    const long = at(frame, "윗줄\n내가 뭘 원하는지 모를 때는").checks.find((check) => check.id === "chars");
    assert.equal(long.ok, false);
    assert.match(long.text, /11자부터 크기를 줄이지 않고 글자를 줄여요/);
  }
});

test("both take a 소문구 and a channel card can make either its 기본 틀; the other frames are not spec frames", () => {
  assert.ok(isRedFrame("redbox") && isSpecFrame("redtext") && isSpecFrame("spec") && !isRedFrame("spec") && !isSpecFrame("collage") && !isSpecFrame(undefined));
  assert.ok(specKickerAt({ x: 10, y: 10 }, { text: "속마음\n윗줄\n아랫줄" }, style));
  assert.equal(at("redbox", "속마음\n윗줄\n아랫줄").spec.kicker.top, 125);
  assert.deepEqual(["redbox", "redtext", undefined].map((frame) => channelStyleInput.shape.thumbFrame.parse(frame)), ["redbox", "redtext", "spec"]);
});

test("red whatever the channel's 강조색 is, the picker · 다듬기 offer both, and the PNG has the fonts", () => {
  const frame = read("lib/youtube-process/thumb-frame.tsx");
  const lines = frame.slice(frame.indexOf("function RedLines"), frame.indexOf("베마이형 (2026-12-14, canvas.js"));
  assert.doesNotMatch(lines, /channelAccent/);
  for (const path of ["components/youtube-thumb-picker.tsx", "components/youtube-thumb-editor.tsx", "components/youtube-channel-styles.tsx"]) assert.match(read(path), /redbox[\s\S]{0,20}레드 박스형[\s\S]*redtext[\s\S]{0,20}레드 글자형/);
  assert.match(read("next.config.ts"), /\.\/public\/thumb-red\/\*\.ttf/);
  assert.match(read("lib/server/youtube-thumbs.ts"), /public\/thumb-red\/GmarketSans-Medium\.ttf/);
  assert.match(read("public/thumb-red/OFL-GmarketSans.txt"), /SIL Open Font License, Version 1\.1/);
});

test("「큰 글자」 shows the line breaks as typed and wraps a line longer than its box", () => {
  assert.match(read("components/youtube-process.css"), /\.yp-thumb \.yp-tl\{[^}]*white-space:pre-line;overflow-wrap:anywhere/);
});

// v1.1 (2026-12-23): the red letters brighter and heavier, the 소문구 in the middle of a half, and the 받쳐주는 라벨.
test("v1.1: red letters are #FF1F2D ExtraBold, the box and its white letters stay as they were", () => {
  assert.deepEqual([THUMB_RED.text.color, THUMB_RED.text.weight, THUMB_RED.main.weight, THUMB_RED.box.color], ["#FF1F2D", 800, 700, "#E11D2E"]);
  assert.doesNotMatch(read("lib/youtube-process/thumb-style.ts"), /#FF3B47/);
  assert.match(read("lib/server/youtube-thumbs.ts"), /Pretendard-800\.otf/);
  assert.match(read("next.config.ts"), /\[id\]\/thumbs": \[[^\]]*Pretendard-800\.otf/);
});

test("C 소문구: quoted, in the middle of the left or right half at y 125, 14 letters, on one line too", () => {
  const copy = { text: "실력은 내가 더 나은데..\n몸값 오르는 사람\n이것이 다릅니다" };
  const [left, right] = ["left", "right"].map((side) => redKickerAt(side, copy));
  assert.deepEqual([right.x - left.x, left.y, right.y], [640, 125, 125]);
  assert.equal(at("redbox", copy.text).spec.kicker.text, "‘실력은 내가 더 나은데..’");
  const one = at("redtext", "'왜 나만 그대로지'\n나는 왜 제자리일까", "제자리");
  assert.ok(one.spec.kind === "one" && one.spec.kicker.text === "‘왜 나만 그대로지’" && one.checks.every((check) => check.ok));
  assert.equal(at("redtext", "버핏이 지금\n이걸 왜 팔까?").spec.kicker, null, "two plain lines stay two lines");
  assert.match(at("redbox", "이렇게까지 길어지면 읽히지 않는 혼잣말이다\n윗줄\n아랫줄").checks.find((check) => !check.ok).text, /소문구 \d+자 — 14자까지/);
});

test("E 라벨: over the card's lower right or at the title's left, one supporting line, a number with its source", () => {
  const two = "몸값 오르는 사람\n이것이 다릅니다", label = { front: "조회수", big: "2039만", source: "보기" };
  const with_ = (frame, text, edit) => thumbLayout({ text, accent: "" }, style, { frame, ...edit });
  const bad = (layout) => layout.checks.filter((check) => !check.ok).map((check) => check.text).join();
  assert.deepEqual([with_("redbox", two, { label }).spec.label, with_("redtext", two, { label }).spec.label].map((x) => [x.top, x.left]), [[232, 50], [262, 78]]);
  const card = thumbCardStart("c", { width: 560, height: 260 });
  assert.equal(with_("redtext", two, { label, card }).spec.label.right, card.x + card.w + 40);
  // 27 to each side of the ink and the 5 px edge, as measured in the drawing: 429 px for 「조회수 2039만」.
  assert.ok(Math.abs(thumbLabelWidth(label) - 429) <= 8, String(thumbLabelWidth(label)));
  assert.equal(bad(with_("redbox", two, { label })), "");
  assert.match(bad(with_("redbox", "속마음\n" + two, { label })), /함께 쓰지 않아요/);
  assert.match(bad(with_("redbox", two, { label: { big: "2039만" } })), /출처/);
  assert.match(bad(with_("redbox", two, { label: { big: "일곱글자입니다", source: "x" } })), /6자까지/);
  assert.match(bad(with_("redbox", two, { label: { ...label, x: 60, y: 330 } })), /너무 붙어요/);
  assert.match(bad(with_("redbox", two, { label: { ...label, x: 1100, y: 200 } })), /화면 밖/);
  // other frames drop the red parts; a pick carries the label and the black letters into 제작
  assert.deepEqual(cleanThumbEdit({ frame: "spec", label, card, kickerInk: "black" }, style), { frame: "spec" });
  assert.deepEqual(pickFrame({ candidate: "c", frame: "redbox", label, kickerInk: "black" }), { frame: "redbox", label, kickerInk: "black" });
  assert.ok(thumbEditSchema.safeParse({ frame: "redbox", label, card, kickerInk: "black" }).success);
});
