// 숏폼 포맷 (대표 2026-12-08 「OS에서 포맷별로 선택 · 포맷 그대로」): the 대본 step picks a format, the storyboard check holds its rules,
// the renderer draws its frame (story.look) from theme.looks.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkWebShort, WEB_SHORT_FORMATS, webShortSceneList } from "../lib/web-short-storyboard.ts";
import { checkShortScript } from "../lib/youtube-process/short-script.ts";

const dir = new URL("../tools/web-short/", import.meta.url);
const engine = readFileSync(new URL("engine.js", dir), "utf8");
const theme = JSON.parse(readFileSync(new URL("theme.json", dir), "utf8"));

test("every format has its scenes in the renderer, its frame values in the theme and an example storyboard", () => {
  for (const [key, f] of Object.entries(WEB_SHORT_FORMATS)) {
    for (const type of f.scenes) assert.match(engine, new RegExp(`\\n    ${type}\\(s\\) \\{`), `${key}: no template for ${type}`);
    if (key === "classic") continue;
    assert.ok(theme.looks[key]?.safe && theme.looks[key]?.music?.file, `theme.looks.${key}`);
    const story = JSON.parse(readFileSync(new URL(`examples/format-${key}.json`, dir), "utf8"));
    assert.equal(story.look, key);
    for (const s of story.scenes) assert.ok(f.scenes.includes(s.type) || s.type === "more", `${key} example uses ${s.type}`);   // more: the ending card the check adds
  }
  // the card lists only the chosen format's scenes (and the ad endcard)
  const listed = [...webShortSceneList("quiz").matchAll(/^- (\w+) \(/gm)].map((m) => m[1]);
  assert.deepEqual(listed, ["question", "result", "comment", "endcard"]);
});

test("design values the format frames read are in theme.looks", () => {
  for (const [, key] of engine.matchAll(/\bL\.(\w+)/g)) assert.ok(Object.values(theme.looks).some((l) => key in l), `looks.*.${key}`);
});

// a personality test said in 14 words (0.5 s each)
const said = "주말 하루가 생긴다면 어디로 갈까요 지금 하나만 고르세요 1번은 회복형 2번은 연결형 댓글에 번호를";
const words = said.split(" ").map((w, i) => [i * 0.5, i * 0.5 + 0.45, w]);
const quiz = () => ({
  title: { lines: ["주말 하루가 생긴다면"] },
  scenes: [
    { type: "question", at: "주말 하루가", options: [{ label: "조용한 카페" }, { label: "친구들과 수다" }], cue_timer: "지금 하나만 고르세요", timer: 5 },
    { type: "result", at: "1번은", pick: 0, head: "회복형", desc: "혼자 있어야 채워져요" },
    { type: "result", at: "2번은", pick: 1, head: "연결형" },
    { type: "comment", at: "댓글에", text: "댓글에 내 번호 남기기" },
  ],
  subtitles: ["주말 하루가 생긴다면", "*어디로* 갈까요", "지금 하나만 고르세요", "1번은 회복형", "2번은 연결형", "댓글에 번호를"],
});
const input = { words, script: said, headCopy: "주말 하루가 생긴다면", durationSeconds: 7, ad: false, format: "quiz" };

test("a personality test: the voice stops after the pick line for the timer, everything after it moves later", () => {
  const r = checkWebShort(quiz(), input);
  assert.deepEqual(r.issues, []);
  assert.equal(r.story.look, "quiz");
  const [q, r1, r2, c] = r.story.scenes;
  // 「고르세요」 ends at 3.95 s and 「1번은」 starts at 4.0 → the 5 s timer starts right before 「1번은」, never inside a word
  assert.deepEqual([q.timerAt, q.timer], [4, 5]);
  assert.deepEqual(r.story.silences, [[4, 5]]);
  // the comment scene is the ending: no second card after it (the script ends on the comment ask)
  assert.deepEqual([r1.from, r2.from, c.from, c.to, r.story.duration], [9, 10, 11, 12, 12]);
  assert.equal(checkWebShort({ ...quiz(), ending: { kind: "video" } }, input).story.scenes.at(-1).type, "more", "…unless the storyboard asks for the long video");
  // the pick line stays on screen through the timer; later lines move by 5 s; *별표* marks the accent and leaves the line
  assert.deepEqual(r.story.subtitles[1], [1.5, 2.48, "어디로 갈까요", "어디로"]);
  assert.deepEqual(r.story.subtitles[2].slice(0, 2), [2.5, 8.98]);
  assert.equal(r.story.subtitles[3][0], 9);
});

test("a personality test: the timer is 3 s unless set, and a tease line takes the header while it runs", () => {
  const b = quiz(); delete b.scenes[0].timer; b.scenes[0].tease = "*마지막 번호*가 가장 의외예요";
  const r = checkWebShort(b, input);
  assert.deepEqual(r.issues, []);
  assert.deepEqual([r.story.scenes[0].timerAt, r.story.scenes[0].timer], [4, 3]);
  assert.deepEqual(r.story.subtitles[2].slice(0, 2), [2.5, 4]);
  assert.deepEqual(r.story.subtitles[3], [4, 7, "마지막 번호가 가장 의외예요", "마지막 번호"]);
  assert.equal(r.story.subtitles[4][0], 7);
});

test("each format keeps its own rules: its scenes only, results in option order, a two-line letterbox title", () => {
  const order = quiz(); order.scenes[1].pick = 1; order.scenes[2].pick = 0;
  assert.match(checkWebShort(order, input).issues.join("\n"), /보기 순서대로/);
  const classic = quiz(); classic.scenes[1] = { type: "photo", at: "1번은", photo: "a.jpg" };
  assert.match(checkWebShort(classic, input).issues.join("\n"), /성향 테스트 포맷의 장면이 아니에요/);
  const box = { title: { lines: ["주말 하루가 생긴다면"] }, scenes: [{ type: "panel", at: "주말 하루가", photo: "a.jpg" }, { type: "panel", at: "지금 하나만", photo: "b.jpg" }, { type: "panel", at: "1번은", photo: "c.jpg" }], subtitles: quiz().subtitles };
  assert.match(checkWebShort(box, { ...input, format: "letterbox" }).issues.join("\n"), /제목은 꼭 두 줄/);
  // the explainer draws without photos; the classic look still needs them
  // explainer subtitles pop one meaning unit at a time: ≤ 8 letters a line (CEO 12-09), so the longer quiz lines are cut in two here
  assert.match(checkWebShort({ ...quiz(), scenes: [] }, { ...input, format: "explainer" }).issues.join("\n"), /8자 이하로 끊어요/);
  const cut = quiz().subtitles.flatMap((l) => ({ "주말 하루가 생긴다면": ["주말 하루가", "생긴다면"], "지금 하나만 고르세요": ["지금 하나만", "고르세요"] })[l] ?? [l]);
  const plain = { title: { lines: ["주말 하루가 생긴다면"] }, subtitles: cut, scenes: [
    { type: "versus", at: "주말 하루가", top: { label: "멈춘 사람", cue_quit: "어디로" }, bottom: { label: "계속한 사람" } },
    { type: "counter", at: "지금 하나만", value: 66, suffix: "일", cue: "고르세요" },
    { type: "list", at: "1번은", items: [{ text: "회복형", cue: "1번은" }, { text: "연결형", cue: "2번은" }] } ] };
  const ex = checkWebShort(plain, { ...input, format: "explainer" });
  assert.deepEqual(ex.issues, []);
  assert.equal(ex.story.scenes[0].top.quitAt, 1.5);
  assert.equal(ex.story.scenes[1].at, 3.5);
});

test("a format's script has the references' length (kinetic 8–15 s is short, the classic look would refuse it)", () => {
  const kinetic = "남들보다 늦어도 괜찮다\n비교는 남의 기준이다\n내 강점은 내 속도로 자란다\n멈추지만 않으면 된다";
  assert.equal(checkShortScript(kinetic, { format: "kinetic" }).problems.filter((p) => p.startsWith("전체")).length, 0);
  assert.match(checkShortScript(kinetic).problems.join("\n"), /250자 이상/);
});

// music-only formats (F2-A, F3-A, F4-B): the read voice only times the script; the video drops it and keeps the references' grid
const read = (lines) => { const ws = lines.join(" ").split(" "); return { words: ws.map((w, i) => [i * 0.4, i * 0.4 + 0.35, w]), script: lines.join(" ") }; };
test("rules: title 1.8 s, a rule every 2.8 s, the last 3.6 s on the drop, no voice and no subtitles", () => {
  const lines = ["강해지는 세 가지 규칙", "남과 비교하지 마라", "매일 조금씩 쌓아라", "끝까지 너를 믿어라"];
  const r = checkWebShort({ title: { lines: ["강해지는 3가지 규칙"] }, scenes: [
    { type: "rule", at: "강해지는", title: true, text: "강해지는 3가지 규칙", photo: "a.jpg" },
    { type: "rule", at: "남과", text: "남과 비교하지 마라", photo: "b.jpg", cut: "whip" },
    { type: "rule", at: "매일", text: "매일 조금씩 쌓아라", photo: "c.jpg" },
    { type: "rule", at: "끝까지", text: "끝까지 너를 믿어라", photo: "d.jpg", cut: "zoom" }], subtitles: lines },
    { ...read(lines), headCopy: "강해지는 3가지 규칙", durationSeconds: 6, ad: false, format: "rules" });
  assert.deepEqual(r.issues, []);
  assert.equal(r.story.mute, true);
  assert.deepEqual(r.story.subtitles, []);
  assert.deepEqual(r.story.scenes.map((s) => [s.from, s.to, s.n ?? 0]), [[0, 1.8, 0], [1.8, 4.6, 1], [4.6, 7.4, 2], [7.4, 11, 3], [11, 13.4, 0]]);
  assert.equal(r.story.scenes.at(-1).type, "more", "직원 QA 12-09: every format ends on the card that sends the viewer to the long video");
  assert.equal(r.story.drop, 7.4);
  assert.equal(r.story.scenes.at(-2).payoff, true);
});
test("listloop: one static sheet, 4–11.5 s, muted", () => {
  const lines = ["지치기 전에 알아야 할 세 가지", "쉬는 것도 실력이다", "거절은 나를 지키는 일이다", "비교는 남의 기준일 뿐이다"];
  const r = checkWebShort({ title: { lines: ["지치기 전에", "알아야 할 3가지"] }, scenes: [{ type: "sheet", at: "지치기", title: "알아야 할 3가지", ground: "dark", items: [
    { text: "쉬는 것도 실력이다", cue: "쉬는" }, { text: "거절은 나를 지키는 일", cue: "거절은" }, { text: "비교는 남의 기준", cue: "비교는" }] }], subtitles: ["지치기 전에 알아야 할", "세 가지", "쉬는 것도 실력이다", "거절은 나를 지키는", "일이다", "비교는 남의 기준일", "뿐이다"] },
    { ...read(lines), headCopy: "지치기 전에 알아야 할 3가지", durationSeconds: 6, ad: false, format: "listloop" });
  assert.deepEqual(r.issues, []);
  assert.deepEqual([r.story.mute, r.story.duration, r.story.scenes[0].static, r.story.scenes[0].to], [true, 4, true, 4]);
});

// 직원 QA 12-09: 6번 「메인 카피부터 나오고 1~2초 뒤에 대사 시작」 · 3번 「8가지에서 5가지 정도로」 · 공통 엔딩은 반복 재생되는 한 장 목록에는 붙지 않음
test("kinetic: the hook stands alone 1.3 s before the voice; the one-sheet list takes at most six items and no ending card", () => {
  const lines = ["늦어도 괜찮다", "멈추지만 않으면 된다"];
  const k = checkWebShort({ title: { lines: ["늦었다고", "느껴질 때"] }, scenes: [
    { type: "shot", at: "늦어도", photo: "a.jpg" }, { type: "shot", at: "멈추지만", photo: "b.jpg", cut: "zoom" }], subtitles: lines },
    { ...read(lines), headCopy: "늦었다고 느껴질 때", durationSeconds: 5, ad: false, format: "kinetic" });
  assert.deepEqual(k.issues, []);
  assert.deepEqual(k.story.silences, [[0, 1.3]]);
  assert.equal(k.story.scenes[0].from, 0);
  assert.ok(k.story.subtitles[0][0] >= 1.3, "the first line waits for the hook");
  assert.equal(k.story.drop, k.story.scenes.at(-2).from, "the drop stays on the last cut, not on the ending card");
  const items = (n) => Array.from({ length: n }, (_, i) => ({ text: `항목 ${"가나다라마바사아"[i]}`, cue: "항목" }));
  const loop = (n) => checkWebShort({ title: { lines: ["알아야 할 것"] }, scenes: [{ type: "sheet", at: "알아야", title: "알아야 할 것", items: items(n) }], subtitles: ["알아야 할 것", "항목"] },
    { ...read(["알아야 할 것", "항목"]), headCopy: "알아야 할 것", durationSeconds: 3, ad: false, format: "listloop" });
  assert.match(loop(8).issues.join("\n"), /4~6가지/);
  assert.ok(!loop(5).issues.some((x) => /가지/.test(x)));
  assert.ok(!loop(5).story?.scenes.some((sc) => sc.type === "more"));
});

test("the ending card asks for the long video or for a comment; a warehouse diagram runs on its own clock", () => {
  const diagrams = JSON.parse(readFileSync(new URL("../lib/shortform-diagram-catalog.json", import.meta.url), "utf8"));
  const lines = ["잘하는 일과 채워지는 일은 달라요", "잘하는 일은 남이 알아주는 일이고", "채워지는 일은 내가 원하는 일이죠"];
  const board = (extra = {}, slots = { left: { text: "잘하는 일", cap: "남이 알아줌", cue: "잘하는 일은 남이" }, right: { text: "채워지는 일", cue: "채워지는 일은 내가" } }) => checkWebShort(
    { title: { lines: ["잘하는데", "왜 지칠까"] }, scenes: [{ type: "panel", at: "잘하는 일과", photo: "a.jpg" }, { type: "diagram", at: "잘하는 일은 남이", lib: "lib_two_cards", slots }], subtitles: lines.map((l) => l.slice(0, 11)).concat(lines.map((l) => l.slice(11))).filter(Boolean).sort((a, b) => lines.join("").indexOf(a) - lines.join("").indexOf(b)), ...extra },
    { ...read(lines), headCopy: "잘하는데 왜 지칠까", durationSeconds: 6, ad: false, format: "letterbox", diagrams });
  const r = board();
  assert.deepEqual(r.issues, []);
  const [, d, more] = r.story.scenes;
  assert.deepEqual([d.job.t0, d.job.left.t, d.job.left.cue], [0, 0, undefined], "cue → seconds from the scene's start");
  assert.ok(d.job.right.t > 1 && d.job.right.t < d.to - d.from);
  assert.deepEqual([more.type, more.kind], ["more", "video"]);
  assert.deepEqual((({ kind, line }) => [kind, line])(board({ ending: { kind: "comment", line: "댓글로 남겨 주세요" } }).story.scenes.at(-1)), ["comment", "댓글로 남겨 주세요"]);
  assert.match(board({ ending: { kind: "share" } }).issues.join("\n"), /ending.kind/);
  assert.match(board({}, { left: { text: "잘하는 일을 계속하는 사람" }, right: { text: "채워지는 일" } }).issues.join("\n"), /8자 이하/);
  assert.match(checkWebShort({ title: { lines: ["잘하는데", "왜 지칠까"] }, scenes: [{ type: "diagram", at: "잘하는 일과", lib: "lib_none", slots: {} }], subtitles: ["x"] },
    { ...read(lines), headCopy: "잘하는데 왜 지칠까", durationSeconds: 6, ad: false, format: "letterbox", diagrams }).issues.join("\n"), /시그니처 도식 목록에 없어요/);
  assert.match(engine, /\n    diagram\(s\) \{/);
  assert.ok(theme.more.comment.button && theme.looks.letterbox.diagram && theme.looks.explainer.diagram);
});
