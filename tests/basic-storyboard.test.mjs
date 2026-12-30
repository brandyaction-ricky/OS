import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { checkBasic } from "../lib/basic-storyboard.ts";
import { BASIC_DIAGRAMS, BASIC_FORMS, BASIC_SCREENS, BASIC_SHAPES, basicShape } from "../lib/basic-diagrams.ts";
import { BASIC_OBJECTS } from "../lib/basic-objects.ts";
import { basicIntroAt, cutSubtitles } from "../lib/basic-storyboard-r11.ts";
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
    { at: "물건 하나", part: "C04", bg: "gray", pose: "flag" },
    { at: "누구한테 쓴", part: "S04", bg: "white", lines: ["누구한테 쓴 거예요?", "광고부터 써 놓은 것"], reveal: "이건 광고부터" },
    { at: "인스타에서 봤는데", part: "S02", bg: "gray", lines: ["인스타에서 봤는데", "*네이버에서* 샀다"] },
  ] };
  const ok = checkBasic(r11, { words, durationSeconds: duration, look: "r11" });
  assert.deepEqual(ok.issues, []);
  assert.equal(ok.story.look, "r11");
  assert.deepEqual(ok.story.scenes.map((s) => [s.part, s.bg]), [["S03", "black"], ["C04", "gray"], ["S04", "white"], ["S02", "gray"]]);
  assert.equal(ok.story.scenes[1].pose, "flag");
  assert.equal(ok.story.scenes[2].reveal, 9.6);
  assert.equal(checkBasic(good, { words, durationSeconds: duration }).story.look, undefined, "v6 stays v6");
  const bad = { scenes: [
    { at: "마케팅을 처음부터", part: "S01", lines: ["마케팅을 처음부터"] },
    { at: "물건 하나", part: "C04", bg: "black", pose: "point", caption: "예시", lines: ["같은 물건으로", "광고를 *두 번*"] },
    { at: "누구한테 쓴", part: "S08", bg: "red", lines: ["*장 전환*"] },
    { at: "인스타에서 봤는데", part: "S04", bg: "gray", lines: ["열다섯 글자를 넘는 핵심 한 줄입니다", "답"] },
  ] };
  const text = checkBasic(bad, { words, durationSeconds: duration, look: "r11" }).issues.join("\n");
  assert.match(text, /\[장면 1\] part는 S02 · S03 · S04 · S08 · C04 · A01 · A02 · S48 · D01/);
  assert.match(text, /\[장면 2\] C04의 bg\(배경\)는 white · gray 중 하나/);
  assert.match(text, /\[장면 2\] C04는 글자 없이 인물만/);
  assert.match(text, /\[장면 2\] C04에는 캡션\(caption\)을 쓰지 않아요/);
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
  for (const [k, kind] of Object.entries(BASIC_SHAPES)) for (const d of [kind, ...(kind.more ?? [])]) {
    assert.deepEqual(d.groups.flat().sort((a, b) => a - b), d.items.map((_, i) => i), `${k}: every item in exactly one group`);
    assert.equal(d.chars.length, d.items.length, `${k}: a letter limit per item`);
    assert.ok(k === "O01" || d.focus.every((i) => i < d.items.length), `${k}: focus is an item`);
    assert.equal(basicShape(k, d.items.length), d, `${k}: one shape per item count`);
  }
});

test("베마이: drawn only on a render PC with its art — routing, voice and the my-computer place", () => {
  const run = readFileSync(new URL("../lib/server/myin-run.ts", import.meta.url), "utf8");
  assert.match(run, /\(basic \|\| run\.renderer !== "basic"\)/, "draws() and the voice claim skip 베마이 runs on a PC without BASIC_ASSETS");
  assert.equal((run.match(/draws\(short, broll, basic, r16, screen, inserts\)\(run\)/g) ?? []).length, 4, "prep, redraw, clips and final");
  assert.match(run, /if \(run\.renderer !== "broll" && run\.renderer !== "basic"\) return renderStory\(story\);/, "a 베마이 story carries stage 1's subtitles");
  assert.equal(settingsPlace({ place: "local" }, { renderer: "basic", words: { voice: {} } }), "pc");
  assert.equal(settingsPlace({ place: "local" }, { words: { voice: {} } }), "local");
  const route = readFileSync(new URL("../app/api/v1/content/youtube-automation/media/route.ts", import.meta.url), "utf8");
  assert.equal((route.match(/Boolean\(input\.basic\), Boolean\(input\.r16\), Boolean\(input\.screen\)[,)]/g) ?? []).length, 5);
  const worker = readFileSync(new URL("../tools/youtube-media-worker.mjs", import.meta.url), "utf8");
  assert.match(worker, /const basicClaim = basicRoot && existsSync\(path\.join\(basicRoot, "host", "poses\.json"\)\) \? \{ basic: true \} : \{\};/);
  assert.equal((worker.match(/\.\.\.basicClaim, \.\.\.r16Claim, \.\.\.screenClaim, (\.\.\.insertClaim, )?(\.\.\.s3Claim\(\), )?\.\.\.pcField/g) ?? []).length, 5);
  assert.match(worker, /if \(job\.renderer === "r16" \|\| job\.renderer === "basic"\) renameSync\(video\.replace\(\/\\\.mp4\$\/, "\.srt"\), path\.join\(videoDir, "subs_youtube\.srt"\)\);/, "YouTube subtitles come from the renderer, which knows where the intro is");
  const ai = readFileSync(new URL("../lib/server/youtube-process-ai.ts", import.meta.url), "utf8");
  assert.match(ai, /ypPullStyle\(stages\.plan\.data\) === "basic" \? \{ renderer: "basic" as const \} : \{\}/);
});

test("베마이 r11 원화 · 엔드 화면: A01 picture alone, A02 picture with one short name, S48 only last, light backgrounds, no subtitle-free misuse", () => {
  const ok = checkBasic({ scenes: [
    { at: "마케팅을 처음부터", part: "S03", bg: "black", lines: ["마케팅을 다시 배우면"] },
    { at: "물건 하나", part: "A01", bg: "white", art: "M01" },
    { at: "누구한테 쓴", part: "A02", bg: "gray", art: "B02", lines: ["고객 *인터뷰*"] },
    { at: "인스타에서 봤는데", part: "S48", bg: "white", lines: ["마케팅은", "한 사람부터"] },
  ] }, { words, durationSeconds: duration, look: "r11" });
  assert.deepEqual(ok.issues, []);
  assert.deepEqual(ok.story.scenes.map((s) => [s.part, s.art ?? null]), [["S03", null], ["A01", "M01"], ["A02", "B02"], ["S48", null]]);
  assert.deepEqual(ok.story.scenes[2].lines, ["고객 *인터뷰*"]);
  const text = checkBasic({ scenes: [
    { at: "마케팅을 처음부터", part: "S48", bg: "white", lines: ["*강조한* 엔드"] },
    { at: "물건 하나", part: "A01", bg: "black", art: "Z99", lines: ["글자"] },
    { at: "누구한테 쓴", part: "A02", bg: "white", art: "M05", lines: ["지금 이 영상도", "아홉 글자가 넘는 핵심"] },
    { at: "인스타에서 봤는데", part: "S02", bg: "gray", lines: ["인스타에서 봤는데", "*네이버에서* 샀다"] },
  ] }, { words, durationSeconds: duration, look: "r11" }).issues.join("\n");
  assert.match(text, /\[장면 1\] 엔드 화면\(S48\)은 맨 마지막 장면에만/);
  assert.match(text, /\[장면 1\] 엔드 화면 문장은 전부 메인 레드라 강조/);
  assert.match(text, /\[장면 2\] A01의 bg\(배경\)는 white · gray 중 하나/);
  assert.match(text, /\[장면 2\] A01의 art\(원화\)는 M01 · M02/);
  assert.match(text, /\[장면 2\] A01은 글자 없이/);
  assert.match(text, /\[장면 3\] A02는 lines 1줄이에요\(지금 2줄\)\. 그림에는 짧은 이름 하나만/, "a sentence beside the character is a screen of its own");
  assert.match(text, /\[장면 3\] 2번째 줄은 8자까지/);
});

test("베마이 r11 원화: the OS art list and the renderer agree, the end screen drops the subtitle", () => {
  const look = readFileSync(new URL("../tools/basic/look_r11.py", import.meta.url), "utf8");
  assert.match(look, /ASSETS \/ "art" \/ f"\{key\}\.png"/);
  assert.match(look, /sub and scene\["part"\] != "S48"/);
  assert.match(look, /if scene\["part"\] in \("A01", "A02"\):\s+place_art/);
  assert.match(look, /ASSETS \/ "pose" \/ f"\{key\}\.png"/);
});

// 디자이너 전후 비교 (2026-12-22): the re-edited video's screens the renderer could not take, and the four things the check now refuses.
const one = (scene, look = "r11") => checkBasic({ scenes: [
  { at: "마케팅을 처음부터", part: "S03", bg: "black", lines: ["마케팅을 다시 배우면"] },
  { at: "물건 하나", ...scene },
  { at: "인스타에서 봤는데", part: "S02", bg: "gray", lines: ["*네이버에서* 샀다"] },
] }, { words, durationSeconds: duration, look });

test("베마이 r11 구성 화면 · 사물: the forms take their words like diagrams, some in several sizes, things by name", () => {
  const four = one({ part: "D09", bg: "gray", title: "브랜드를 만드는 순서", items: ["던질 한마디", "다른 점", "한 문장", "로고"], reveal: ["가지고 광고를", "두 번씩", "누구한테 쓴"] });
  assert.deepEqual(four.issues, []);
  assert.deepEqual(four.story.scenes[1].appear, [2.4, 3.6, 5.4, 7.8]);
  const bottle = one({ part: "O01", bg: "gray", title: "무엇이 눈에 들어왔을까요?", objects: ["diffuser"], focus: 3, items: ["비슷한 디퓨저들", "노란 병"], reveal: ["광고를 꼭"], caption: "검색 장면 예시" });
  assert.deepEqual(bottle.issues, []);
  assert.deepEqual([bottle.story.scenes[1].objects, bottle.story.scenes[1].focus, bottle.story.scenes[1].caption], [["diffuser"], 3, "검색 장면 예시"]);
  assert.deepEqual(one({ part: "S39", bg: "gray", items: ["디퓨저를 검색했을 때", "184만 개", "당시 검색 결과에 대한 화자의 설명"], reveal: ["광고를 꼭"] }).issues, []);
  assert.deepEqual(one({ part: "S42", bg: "black", items: ["고객의 성공이 우리의 성공", "저희 회사 슬로건"], reveal: ["광고를 꼭"] }).issues, []);
  const text = [one({ part: "O02", bg: "gray", title: "제목", objects: ["없는것", "tag"], items: ["하나", "둘"], reveal: ["광고를 꼭"] }), one({ part: "S38", bg: "gray", title: "제목", items: ["묶음", "가", "나", "다", "설명"], reveal: ["광고를 꼭"] }),
    one({ part: "S39", bg: "gray", title: "제목", items: ["무엇", "3개"], reveal: ["광고를 꼭"] }), one({ part: "D07", bg: "gray", title: "제목", objects: ["tag"], items: ["*하나*", "둘"], reveal: ["광고를 꼭"] }),
    one({ part: "D09", bg: "gray", title: "제목", items: ["띄어쓰기없는말", "둘", "셋", "넷", "다섯"], reveal: ["가지고", "광고를", "두 번씩", "누구한테"] })].flatMap((r) => r.issues).join("\n");
  assert.match(text, /O02의 objects\(사물 그림 이름\)는 2개이고 목록에 있는 이름이어야 해요\(지금 없는것 · tag\)/);
  assert.match(text, /S38는 focus\(확대할 항목 번호\)가 꼭 필요해요: 1 · 2 · 3 중 하나/);
  assert.match(text, /S39 숫자 강조 — 제목\(title\) 없이/);
  assert.match(text, /S39 숫자 강조의 items는 3개예요/);
  assert.match(text, /D07에는 objects를 쓰지 않아요/);
  assert.match(text, /D07 1번째 항목의 별표\(\*\)를 확인해요 — 도식 글자에는/);
  assert.match(text, /D09 1번째 항목은 띄어쓰기 없는 낱말이 5자까지/);
});

test("베마이 r11: no small line alone for long, 1.5 s to read what appeared last, no bubble, no words beside the person (정본 2026-12-29)", () => {
  const text = [one({ part: "S02", bg: "gray", lines: ["같은 물건으로", "광고를 *두 번*"], reveal: "누구한테 쓴" }), one({ part: "S04", bg: "black", lines: ["몇 번 쓸까?", "두 번"], reveal: "붙인 거예요" }),
    one({ part: "S02", bg: "white", bubble: "누구한테?", lines: ["나중에 정한 타깃"] }), one({ part: "C02", bg: "white", lines: ["나중에 정한 타깃"] })].flatMap((r) => r.issues).join("\n");
  assert.match(text, /작은 상황 줄만 5\.4초 떠 있어요\(2초까지\) — 질문과 답이면 S04로/);
  assert.match(text, /답이 뜬 뒤 1\.2초 만에 장면이 끝나요 — 마지막 것이 뜨고 1\.5초는/);
  assert.match(text, /말풍선\(bubble\)은 쓰지 않아요/);
  assert.match(text, /\[장면 2\] C02\(인물 옆 문장\)은 이제 쓰지 않아요 — 인물이 필요하면 글자 없이 C04/);
  assert.equal(one({ part: "C04", bg: "white" }).story.scenes[1].pose, "ok", "the default pose, no words");
  const look = readFileSync(new URL("../tools/basic/look_r11.py", import.meta.url), "utf8");
  assert.match(look, /if scene\["part"\] == "C04":[^\n]*\n\s+layer\.alpha_composite\(img, \(960 - img\.width \/\/ 2/, "drawn in the middle");
  assert.match(look, /in \("C01", "C02", "C03", "C04"\)/, "a list made before still draws");
});

test("베마이 r11: a subtitle stops where the picture answers, whatever way its numbers are spelled", () => {
  const w = [[0, 0.4, "만드는"], [0.4, 0.9, "순서에서"], [1, 1.3, "맨"], [1.3, 1.6, "뒤에"], [1.6, 2, "나와요."], [2, 2.5, "상품이"], [2.6, 3.2, "백팔십사만"], [3.2, 3.6, "개가"], [3.6, 4.2, "나와요"], [4.3, 4.5, "뭘"], [4.6, 5, "할까요?"]];
  const cut = (subtitles, scenes) => cutSubtitles(subtitles, w, scenes);
  assert.deepEqual(cut([[0, 2, "만드는 순서에서 맨 뒤에 나와요"]], [{ from: 0, reveal: 1 }]), [[0, 1, "만드는 순서에서"], [1, 2, "맨 뒤에 나와요"]]);
  assert.deepEqual(cut([[2, 4.2, "상품이 184만개가 나와요"]], [{ from: 0 }, { from: 2.6 }]), [[2, 2.6, "상품이"], [2.6, 4.2, "184만개가 나와요"]], "the words before the cut match, so the rest goes after it");
  assert.deepEqual(cut([[4.3, 5, "뭘 할까요?"]], [{ from: 0, reveal: 4.6 }]), [[4.3, 5, "뭘 할까요?"]], "a piece under 0.4 s is not made");
  assert.deepEqual(cut([[0, 2, "전혀 다른 표기"]], [{ from: 0, reveal: 1 }]), [[0, 2, "전혀 다른 표기"]]);
  assert.match(readFileSync(new URL("../lib/server/myin-run.ts", import.meta.url), "utf8"), /r11 = run\.renderer === "basic" && run\.basicLook === "r11";[\s\S]*?cutSubtitles\(\[row\], words, scenes\)\);\n[^\n]*applySubtitleEdits\(ass, edits, words, cut\)/, "the video, the YouTube subtitles and the table get the cut ones");
});

test("베마이 r11 구성 화면 · 사물: every form has its drawing, every thing its picture", () => {
  const src = readFileSync(new URL("../tools/basic/s_forms.py", import.meta.url), "utf8");
  assert.deepEqual([...src.matchAll(/@kind\("([SO]\d\d)"\)/g)].map((m) => m[1]).sort(), Object.keys(BASIC_FORMS).sort());
  const files = readdirSync(new URL("../tools/basic/objects/", import.meta.url)).filter((f) => f.endsWith(".png")).map((f) => f.slice(0, -4)).sort();
  assert.deepEqual(files, Object.keys(BASIC_OBJECTS).sort(), "run node tools/basic/objects/build.mjs after changing the list");
});

// 실제 화면 S10 · S12 (대표 확정 견본 2026-12-30): the screen alone, large, always marked as made
test("베마이 r11 실제 화면: 휴대폰 · 상세페이지 · 후기 are checked like the other shapes and always say 화면 예시", () => {
  const post = one({ part: "S12", bg: "gray", objects: ["croissant"], items: ["동네 빵집", "소금빵 나왔어요"] });
  assert.deepEqual(post.issues, []);
  assert.deepEqual([post.story.scenes[1].caption, post.story.scenes[1].objects, post.story.scenes[1].appear], ["화면 예시", ["croissant"], [2.4, 2.4]]);
  const pair = one({ part: "S12", bg: "white", objects: ["croissant"], items: ["동네 빵집", "갓 구운 소금빵", "주문하러 가기", "소금빵 나왔어요"], reveal: ["광고를 꼭"], caption: "실제 화면" });
  assert.deepEqual(pair.issues, []);
  assert.equal(pair.story.scenes[1].caption, "화면 예시", "a made screen is never called a real one");
  assert.deepEqual(pair.story.scenes[1].appear, [2.4, 2.4, 2.4, 4.2]);
  assert.deepEqual(one({ part: "S10", bg: "gray", objects: ["shirt"], items: ["여름 티셔츠", "사이즈표"], reveal: ["광고를 꼭"] }).issues, []);
  assert.deepEqual(one({ part: "S10R", bg: "gray", objects: ["croissant"], items: ["소금빵"] }).issues, []);
  const text = [one({ part: "S12", bg: "red", objects: ["croissant"], items: ["동네 빵집", "소금빵 나왔어요"] }), one({ part: "S10R", bg: "gray", title: "후기", items: ["소금빵"] })].flatMap((r) => r.issues).join("\n");
  assert.match(text, /S12의 bg\(배경\)는 gray · white 중 하나/, "never on red or black");
  assert.match(text, /S10R 후기 화면 — 제목\(title\) 없이/); assert.match(text, /S10R의 objects\(사물 그림 이름\)는 1개/);
  const src = readFileSync(new URL("../tools/basic/s_screens.py", import.meta.url), "utf8");
  assert.deepEqual([...src.matchAll(/@kind\("([^"]+)"\)/g)].map((m) => m[1]).sort(), Object.keys(BASIC_SCREENS).sort());
  const job = readFileSync(new URL("../lib/server/basic-storyboard-job.ts", import.meta.url), "utf8");
  assert.match(job, /\n10\. 실제 화면\(S12 휴대폰 · S10 상세페이지 · S10R 후기\)은 두 때만/);
});

test("베마이 r11 실제 화면: drawn above the caption and the subtitle, with the photo or the drawing in its place", { skip: spawnSync("python3", ["-c", "import PIL"]).status !== 0 || !existsSync(path.join(process.env.BASIC_ASSETS ?? "", "fonts", "Paperlogy-7Bold.ttf")) ? "needs Pillow and BASIC_ASSETS" : false }, () => {
  const run = spawnSync("python3", ["-c", `
import os, sys, tempfile
sys.dont_write_bytecode = True; sys.path.insert(0, "tools/basic")
from PIL import Image
import look_r11 as L
photo = os.path.join(tempfile.mkdtemp(), "p.png"); Image.new("RGBA", (300, 200), (0, 90, 255, 255)).save(photo)
blue = lambda im: im.convert("RGB").getpixel((960, 420)) == (0, 90, 255)
def scene(part, items, **k): return dict({"part": part, "bg": "gray", "items": items, "objects": ["shirt"], "start": 0, "end": 90, "caption": "화면 예시", "appear_frames": [0] * (len(items) - 1) + [40 if part == "S10" and len(items) == 2 or len(items) == 4 else 0]}, **k)
for part, items in (("S12", ["여덟글자가게이름", "열두 글자까지 한 줄이에요"]), ("S12", ["가게", "한 줄", "열 글자 버튼이에요"]), ("S12", ["가게", "광고 한 줄", "버튼", "게시물 한 줄"]), ("S10", ["열 글자까지 상품명"]), ("S10", ["상품", "사이즈표"]), ("S10R", ["소금빵"])):
    sc = scene(part, items); box = L.body(sc, 89).getbbox()
    assert box[0] >= 160 and box[1] >= 20 and box[3] <= 866, (part, items, box)
    im = L.render_frame(sc, None, None, 89); clear = im.crop((0, 912, 1920, 1080)); assert len(clear.getcolors(9999)) == 1, (part, "nothing at the subtitle")
    if len(items) != 4 and part == "S12": assert not blue(im) and blue(L.render_frame(dict(sc, photo=photo), None, None, 89)), part
early, late = (L.body(scene("S10", ["상품", "사이즈표"]), f) for f in (39, 89))
assert early.tobytes() != late.tobytes() and early.crop((360, 70, 900, 830)).tobytes() == late.crop((360, 70, 900, 830)).tobytes(), "what is missing comes with its word, the rest stays"
`], { cwd: new URL("..", import.meta.url), encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
});

// 인트로는 첫 문장 뒤 (채널 정본 2026-12-30)
test("베마이 인트로: the first sentence ends where the 원고 says, though the words carry no full stop", () => {
  const spoken = (text) => text.split(" ").map((w, i) => [i * 0.5, i * 0.5 + 0.5, w]);
  const w = spoken("오늘은 가게를 딱 10분 만에 정리해 드릴게요 골목에 가게가 하나 생겼다고 해보죠");
  assert.equal(basicIntroAt(["오늘은 가게를 딱 십 분 만에 정리해 드릴게요. 골목에 가게가 하나 생겼다고 해 보죠."], w), 3.5, "a number read as words and other spacing");
  assert.equal(basicIntroAt(["오늘은 가게를 딱 10분 만에 정리해 드릴게요", "골목에 가게가 하나 생겼다고 해 보죠."], w), 3.5, "a paragraph's end is a sentence's end");
  const q = spoken("얼마예요? 하고 물으면 다들 웃어요 그럼 다시 물어요");
  assert.equal(basicIntroAt(["\"얼마예요?\" 하고 물으면 다들 웃어요. 그럼 다시 물어요."], q), 2.5, "never inside the sentence, after a quoted question");
  assert.equal(basicIntroAt(["오늘은 가게를 딱 십 분 만에 정리해 드릴게요."], w), undefined, "one sentence: the intro stays first");
  assert.equal(basicIntroAt(["전혀 다른 문장입니다. 이것도 아닙니다."], spoken("하나 둘 셋 넷")), undefined);
  const job = readFileSync(new URL("../lib/server/basic-storyboard-job.ts", import.meta.url), "utf8");
  assert.match(job, /const introAt = input\.look === "r11" \? basicIntroAt\(input\.spoken \?\? \[\], input\.words\) : undefined;/);
  assert.match(readFileSync(new URL("../lib/server/youtube-ai-jobs.ts", import.meta.url), "utf8"), /look: myin\.run\.basicLook, spoken: myinCleanScript\(myin\.markdown\)\.spoken \}\)/);
  assert.match(readFileSync(new URL("../lib/server/myin-run.ts", import.meta.url), "utf8"), /introAt === undefined \? \[\] : \[\{ from: introAt \}\]/, "a subtitle does not run over the intro");
  // the guide the AI reads (정본 7절 8 · 9번)
  assert.match(job, /1\.3초 인트로는 첫 문장이 끝난 뒤 한 번 저절로/);
  assert.match(job, /\n8\. 큰 글자\(lines · title\)가 그때 들리는 말을 되풀이하지 않습니다/);
  assert.match(job, /\n9\. 용어는 뜻풀이 카드보다 장면으로 먼저/);
});

const python = ["python3", "python"].find((name) => spawnSync(name, ["-c", "import wave"]).status === 0);
test("베마이 인트로: cut in the silence after the first sentence, everything after it 39 frames later; a story without the place as before", { skip: !python && "needs python" }, () => {
  const run = spawnSync(python, ["-c", `
import array, math, os, sys, tempfile, wave
sys.dont_write_bytecode = True; sys.path.insert(0, "tools/basic")
import render as r
voice = os.path.join(tempfile.mkdtemp(), "voice.wav")
pcm = array.array("h")
for i in range(8 * 16000):   # talks to 3.42 s (a short breath at 3.18), silent to 3.58, talks on; the words say 3.3
    t = i / 16000
    pcm.append(0 if 3.18 <= t < 3.24 or 3.42 <= t < 3.58 else int(9000 * math.sin(t * 1400)))
with wave.open(voice, "wb") as w: w.setparams((1, 2, 16000, 0, "NONE", "")); w.writeframes(pcm.tobytes())
sc = lambda a, b, **k: dict({"from": a, "to": b, "part": "S03", "lines": ["가"]}, **k)
subs = [[0, 2.4, "하나"], [2.4, 3.29, "둘"], [3.29, 5, "셋"], [5, 6.9, "넷"]]
story = {"duration": 7, "introAt": 3.3, "subtitles": subs, "scenes": [sc(0, 3.3), sc(3.3, 5, reveal=4), sc(5, 7)]}
cut = r.Cut(story, voice)
assert (cut.at, cut.on) == (105, 144), (cut.at, cut.on)   # 3.5 s, the middle of the real silence
assert [(x["start"], x["end"]) for x in cut.rows] == [(0, 105), (144, 188), (188, cut.n)] and cut.n == 39 + 228
assert cut.rows[1]["reveal_frame"] == 39 + 119
assert [(s["start"], s["end"]) for s in cut.subs][:3] == [(0, 71), (71, 105), (144, 188)], cut.subs
assert not [t for t in cut.ticks() if 105 < t < 144] and {0, 105, 144} <= set(cut.ticks())
lines = r.srt(story, cut.clock).split("\\n")
assert lines[5] == "00:00:02,400 --> 00:00:03,290" and lines[9] == "00:00:04,800 --> 00:00:06,300" and lines[13] == "00:00:06,300 --> 00:00:08,200", lines
# one scene over both sentences: it goes on after the intro
wide = r.Cut(dict(story, scenes=[sc(0, 5), sc(5, 7)]), voice)
assert [(x["start"], x["end"]) for x in wide.rows] == [(0, 188), (188, wide.n)]
# a list made before: the intro first, all of it as it was
old = r.Cut({k: v for k, v in story.items() if k != "introAt"}, voice)
assert (old.at, old.on, old.n) == (0, 39, 267) and [x["start"] for x in old.rows] == [39, 39 + 98, 39 + 149] and min(old.ticks()) == 39
assert r.srt({"subtitles": subs}, old.clock).split("\\n")[1] == "00:00:01,300 --> 00:00:03,700"
# the voice and the picture are parted at the same moment, the effect 0.4 s into the intro, the music from its end
got = []; r.subprocess.run = lambda cmd, **kw: got.append(cmd[cmd.index("-filter_complex") + 1])
from pathlib import Path
r.encode(cut, "T", voice, Path("/A"), "O", False); r.encode(old, "T", voice, Path("/A"), "O", False)
for piece in ("tpad=stop=2:stop_mode=clone,trim=end_frame=39", "trim=end_frame=105", "trim=start_frame=105:end_frame=228", "[head][logo][body]concat=n=3", f"atrim=end_sample={105 * 1600}", f"adelay={144 * 1600}S", f"adelay={105 * 1600 + 19200}S[fx]", "adelay=4800,afade"): assert piece in got[0], (piece, got[0])
assert "tpad" not in got[1] and "[logo][body]concat=n=2" in got[1] and "adelay=1300,volume=2dB[voice]" in got[1] and "adelay=19200S[fx]" in got[1]
`], { cwd: new URL("..", import.meta.url), encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
});
