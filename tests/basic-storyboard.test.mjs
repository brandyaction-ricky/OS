import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { checkBasic } from "../lib/basic-storyboard.ts";
import { BASIC_DIAGRAMS } from "../lib/basic-diagrams.ts";
import { settingsPlace } from "../lib/myin-local.ts";

const said = "마케팅을 처음부터 다시 배우면요, 물건 하나 가지고 광고를 꼭 두 번씩 써볼 거예요. 누구한테 쓴 거예요? 이건 광고부터 써놓고 사람을 뒤에다 붙인 거예요. 인스타에서 봤는데 네이버에서 샀어요.";
const words = said.split(" ").map((w, i) => [i * 0.6, i * 0.6 + 0.5, w]);
const duration = words.length * 0.6;
const good = { scenes: [
  { at: "마케팅을 처음부터", part: "S01", lines: ["마케팅을 처음부터 다시 배우면요,"] },
  { at: "물건 하나", part: "S03", pose: "point", lines: ["같은 물건으로", "광고를 *두 번*"], reveal: "광고를 꼭" },
  { at: "누구한테 쓴", part: "S10", pose: "worry", bubble: "누구한테 쓴 거예요?", lines: ["광고부터 써놓고", "*나중에* 정한 타깃"] },
  { at: "인스타에서 봤는데", part: "D05", labels: ["광고", "주문"], lines: ["인스타에서 봤다", "*네이버에서* 샀다"], reveal: "네이버에서 샀어요" },
] };

test("베마이 장면표: phrases become seconds, reveal falls inside its scene, the renderer gets the parts it draws", () => {
  const { issues, story } = checkBasic(good, { words, durationSeconds: duration });
  assert.deepEqual(issues, []);
  assert.equal(story.renderer, "basic");
  assert.deepEqual(story.scenes.map((s) => [s.part, s.from]), [["S01", 0], ["S03", 2.4], ["S10", 7.8], ["D05", 13.8]]);
  assert.equal(story.scenes[1].reveal, 4.2);
  assert.equal(story.scenes[3].to, duration);
  assert.deepEqual(story.scenes[3].labels, ["광고", "주문"]);
  assert.equal(story.scenes[2].pose, "worry");
  assert.equal(story.scenes[0].pose, undefined, "S01 has no character");
});

test("베마이 장면표: what the renderer cannot draw comes back to the staff AI", () => {
  const bad = { scenes: [
    { at: "물건 하나", part: "S03", lines: ["첫 장면이 S01이 아님"] },
    { at: "누구한테 쓴", part: "S10", pose: "angry", lines: ["말풍선이 없고 *별표가 하나"] },
    { at: "인스타에서 봤는데", part: "D05", lines: ["한 줄뿐"], reveal: "물건 하나" },
    { at: "네이버에서", part: "S11", bubble: "열네 글자가 넘는 말풍선이에요", lines: ["간판"] },
  ] };
  const text = checkBasic(bad, { words, durationSeconds: duration }).issues.join("\n");
  assert.match(text, /\[장면 1\] 첫 장면은 S01/);
  assert.match(text, /\[장면 2\] 말풍선\(bubble\)은 1~13자/);
  assert.match(text, /\[장면 2\] pose는 talk · think · point · worry 중 하나/);
  assert.match(text, /\[장면 2\] 1번째 줄의 강조 별표/);
  assert.match(text, /\[장면 3\] D05는 lines 2줄/);
  assert.match(text, /\[장면 3\] reveal 문구가 이 장면 안에 없어요|\[장면 3\] reveal 문구 못 찾음/);
  assert.match(text, /\[장면 4\] S11는 간판이 뜨는 말\(reveal\)이 필요해요/);
  assert.match(text, /\[장면 4\] 말풍선\(bubble\)은 1~13자예요\(지금 16자\)/);
  assert.match(text, /\[장면 3\] 1\.2초뿐이에요/);
});

test("베마이 화면 스타일 r11: the guide's numbers, a background by role, the person on a light background in a guide pose, no accent on red; a v6 run is unchanged", () => {
  const r11 = { scenes: [
    { at: "마케팅을 처음부터", part: "S03", bg: "black", lines: ["마케팅을 다시 배우면"] },
    { at: "물건 하나", part: "C01", bg: "gray", pose: "flag", lines: ["같은 물건으로", "광고를 *두 번*"], reveal: "광고를 꼭" },
    { at: "누구한테 쓴", part: "S04", bg: "white", lines: ["누구한테 쓴 거예요?", "광고부터 써 놓은 것"], reveal: "이건 광고부터" },
    { at: "인스타에서 봤는데", part: "S02", bg: "gray", lines: ["인스타에서 봤는데", "*네이버에서* 샀다"] },
  ] };
  const ok = checkBasic(r11, { words, durationSeconds: duration, look: "r11" });
  assert.deepEqual(ok.issues, []);
  assert.equal(ok.story.look, "r11");
  assert.deepEqual(ok.story.scenes.map((s) => [s.part, s.bg]), [["S03", "black"], ["C01", "gray"], ["S04", "white"], ["S02", "gray"]]);
  assert.equal(ok.story.scenes[1].pose, "flag");
  assert.equal(ok.story.scenes[2].reveal, 9.6);
  assert.equal(checkBasic(good, { words, durationSeconds: duration }).story.look, undefined, "v6 stays v6");
  const bad = { scenes: [
    { at: "마케팅을 처음부터", part: "S01", lines: ["마케팅을 처음부터"] },
    { at: "물건 하나", part: "C01", bg: "black", pose: "point", lines: ["같은 물건으로", "광고를 *두 번*"] },
    { at: "누구한테 쓴", part: "S08", bg: "red", lines: ["*장 전환*"] },
    { at: "인스타에서 봤는데", part: "S04", bg: "gray", lines: ["열다섯 글자를 넘는 핵심 한 줄입니다", "답"] },
  ] };
  const text = checkBasic(bad, { words, durationSeconds: duration, look: "r11" }).issues.join("\n");
  assert.match(text, /\[장면 1\] part는 S02 · S03 · S04 · S08 · C01 · C02 · C03 · A01 · A02 · S48 · D01/);
  assert.match(text, /\[장면 2\] C01의 bg\(배경\)는 white · gray 중 하나/);
  assert.match(text, /\[장면 2\] pose는 ok · flag · hips · news · walk 중 하나/);
  assert.match(text, /\[장면 3\] 메인 레드 바탕에는 강조/);
  assert.match(text, /\[장면 4\] 1번째 줄은 15자까지/);
  assert.match(text, /\[장면 4\] S04는 답으로 바뀌는 말\(reveal\)이 필요해요/);
});

test("베마이 r11 도식: items in the type's order, each group on its own phrase, the 강조 only after the last group", () => {
  const scene = (extra) => ({ scenes: [
    { at: "마케팅을 처음부터", part: "S03", bg: "black", lines: ["마케팅을 다시 배우면"] },
    { at: "물건 하나", part: "D07", bg: "gray", title: "이사 전에 더 급한 일은?", items: ["제값 받기", "먼저 수거"], reveal: ["광고를 꼭"], ...extra },
    { at: "인스타에서 봤는데", part: "S02", bg: "gray", lines: ["*네이버에서* 샀다"] },
  ] });
  const ok = checkBasic(scene({ focus: 1, highlight: "두 번씩" }), { words, durationSeconds: duration, look: "r11" });
  assert.deepEqual(ok.issues, []);
  assert.deepEqual(ok.story.scenes[1].appear, [2.4, 4.2]);
  assert.equal(ok.story.scenes[1].highlight, 5.4);
  assert.equal(ok.story.scenes[1].focus, 1);
  const text = checkBasic(scene({ bg: "black", items: ["여섯 글자가 넘는 말"], reveal: [], focus: 2 }), { words, durationSeconds: duration, look: "r11" }).issues.join("\n");
  assert.match(text, /D07의 bg\(배경\)는 gray · white 중 하나예요/);
  assert.match(text, /D07 균형형의 items는 2개예요/);
  assert.match(text, /D07 1번째 항목\(왼쪽 일\)은 6자까지예요/);
  assert.match(text, /D07는 reveal 문구가 1개예요/);
  assert.match(text, /D07의 focus\(강조할 항목 번호, 0부터\)는 0 · 1 중 하나예요/);
  const early = checkBasic(scene({ focus: 0, highlight: "물건 하나" }), { words, durationSeconds: duration, look: "r11" }).issues.join("\n");
  assert.match(early, /highlight 문구 못 찾음|highlight 문구가 이 장면 안에 없어요|highlight는 마지막 항목이 뜬 뒤의 말이에요/);
});

test("베마이 r11 도식: the OS table and the renderer's SPEC are the same, every type is drawn", () => {
  const dir = new URL("../tools/basic/", import.meta.url);
  const spec = {};
  for (const name of readdirSync(dir).filter((f) => /^d_.*\.py$/.test(f))) {
    const src = readFileSync(new URL(name, dir), "utf8");
    const m = src.match(/^SPEC = (\{[\s\S]*?\n\})/m);
    if (m) Object.assign(spec, JSON.parse(m[1].replace(/#[^\n]*/g, "").replace(/,(\s*[\]}])/g, "$1")));
    for (const code of src.matchAll(/@kind\("(D\d\d)"\)/g)) assert.ok(spec[code[1]] || src.includes(`"${code[1]}"`), `${code[1]} has a SPEC entry`);
  }
  const os = Object.fromEntries(Object.entries(BASIC_DIAGRAMS).map(([k, d]) => [k, { items: d.items, groups: d.groups, focus: d.focus, chars: d.chars }]));
  assert.deepEqual(os, spec);
  for (const [k, d] of Object.entries(BASIC_DIAGRAMS)) {
    assert.deepEqual(d.groups.flat().sort((a, b) => a - b), d.items.map((_, i) => i), `${k}: every item in exactly one group`);
    assert.equal(d.chars.length, d.items.length, `${k}: a letter limit per item`);
    assert.ok(d.focus.every((i) => i < d.items.length), `${k}: focus is an item`);
  }
});

test("베마이: drawn only on a render PC with its art — routing, voice and the my-computer place", () => {
  const run = readFileSync(new URL("../lib/server/myin-run.ts", import.meta.url), "utf8");
  assert.match(run, /\(basic \|\| run\.renderer !== "basic"\)/, "draws() and the voice claim skip 베마이 runs on a PC without BASIC_ASSETS");
  assert.equal((run.match(/draws\(short, broll, basic, r16\)\(run\)/g) ?? []).length, 4, "prep, redraw, clips and final");
  assert.match(run, /if \(run\.renderer !== "broll" && run\.renderer !== "basic"\) return renderStory\(story\);/, "a 베마이 story carries stage 1's subtitles");
  assert.equal(settingsPlace({ place: "local" }, { renderer: "basic", words: { voice: {} } }), "pc");
  assert.equal(settingsPlace({ place: "local" }, { words: { voice: {} } }), "local");
  const route = readFileSync(new URL("../app/api/v1/content/youtube-automation/media/route.ts", import.meta.url), "utf8");
  assert.equal((route.match(/Boolean\(input\.basic\), Boolean\(input\.r16\)\)/g) ?? []).length, 5);
  const worker = readFileSync(new URL("../tools/youtube-media-worker.mjs", import.meta.url), "utf8");
  assert.match(worker, /const basicClaim = basicRoot && existsSync\(path\.join\(basicRoot, "host", "poses\.json"\)\) \? \{ basic: true \} : \{\};/);
  assert.equal((worker.match(/\.\.\.basicClaim, \.\.\.r16Claim, \.\.\.pcField/g) ?? []).length, 5);
  assert.match(worker, /const shift = job\.renderer === "basic" \? BASIC_OPENING_SECONDS : 0;/, "YouTube subtitles move past the 1.3 s opening");
  const ai = readFileSync(new URL("../lib/server/youtube-process-ai.ts", import.meta.url), "utf8");
  assert.match(ai, /ypPullStyle\(stages\.plan\.data\) === "basic" \? \{ renderer: "basic" as const \} : \{\}/);
});

test("베마이 r11 원화 · 엔드 화면: A01 picture alone, A02 picture beside short lines, S48 only last, light backgrounds, no subtitle-free misuse", () => {
  const ok = checkBasic({ scenes: [
    { at: "마케팅을 처음부터", part: "S03", bg: "black", lines: ["마케팅을 다시 배우면"] },
    { at: "물건 하나", part: "A01", bg: "white", art: "M01" },
    { at: "누구한테 쓴", part: "A02", bg: "gray", art: "B02", lines: ["누구한테 쓴 거예요?", "직접 *물어보기*"], reveal: "이건 광고부터" },
    { at: "인스타에서 봤는데", part: "S48", bg: "white", lines: ["마케팅은", "한 사람부터"] },
  ] }, { words, durationSeconds: duration, look: "r11" });
  assert.deepEqual(ok.issues, []);
  assert.deepEqual(ok.story.scenes.map((s) => [s.part, s.art ?? null]), [["S03", null], ["A01", "M01"], ["A02", "B02"], ["S48", null]]);
  assert.equal(ok.story.scenes[2].reveal, 9.6);
  const text = checkBasic({ scenes: [
    { at: "마케팅을 처음부터", part: "S48", bg: "white", lines: ["*강조한* 엔드"] },
    { at: "물건 하나", part: "A01", bg: "black", art: "Z99", lines: ["글자"] },
    { at: "누구한테 쓴", part: "A02", bg: "white", art: "M05", lines: ["아홉 글자가 넘는 핵심"] },
    { at: "인스타에서 봤는데", part: "S02", bg: "gray", lines: ["인스타에서 봤는데", "*네이버에서* 샀다"] },
  ] }, { words, durationSeconds: duration, look: "r11" }).issues.join("\n");
  assert.match(text, /\[장면 1\] 엔드 화면\(S48\)은 맨 마지막 장면에만/);
  assert.match(text, /\[장면 1\] 엔드 화면 문장은 전부 메인 레드라 강조/);
  assert.match(text, /\[장면 2\] A01의 bg\(배경\)는 white · gray 중 하나/);
  assert.match(text, /\[장면 2\] A01의 art\(원화\)는 M01 · M02/);
  assert.match(text, /\[장면 2\] A01은 글자 없이/);
  assert.match(text, /\[장면 3\] 1번째 줄은 8자까지/);
});

test("베마이 r11 원화: the OS art list and the renderer agree, the end screen drops the subtitle", () => {
  const look = readFileSync(new URL("../tools/basic/look_r11.py", import.meta.url), "utf8");
  assert.match(look, /ASSETS \/ "art" \/ f"\{key\}\.png"/);
  assert.match(look, /sub and scene\["part"\] != "S48"/);
  assert.match(look, /if scene\["part"\] in \("A01", "A02"\):\s+place_art/);
  assert.match(look, /ASSETS \/ "pose" \/ f"\{key\}\.png"/);
});
