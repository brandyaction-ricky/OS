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
    for (const s of story.scenes) assert.ok(f.scenes.includes(s.type), `${key} example uses ${s.type}`);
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
  assert.deepEqual([r1.from, r2.from, c.from, c.to, r.story.duration], [9, 10, 11, 12, 12]);
  // the pick line stays on screen through the timer; later lines move by 5 s; *별표* marks the accent and leaves the line
  assert.deepEqual(r.story.subtitles[1], [1.5, 2.48, "어디로 갈까요", "어디로"]);
  assert.deepEqual(r.story.subtitles[2].slice(0, 2), [2.5, 8.98]);
  assert.equal(r.story.subtitles[3][0], 9);
});

test("each format keeps its own rules: its scenes only, results in option order, a two-line letterbox title", () => {
  const order = quiz(); order.scenes[1].pick = 1; order.scenes[2].pick = 0;
  assert.match(checkWebShort(order, input).issues.join("\n"), /보기 순서대로/);
  const classic = quiz(); classic.scenes[1] = { type: "photo", at: "1번은", photo: "a.jpg" };
  assert.match(checkWebShort(classic, input).issues.join("\n"), /성향 테스트 포맷의 장면이 아니에요/);
  const box = { title: { lines: ["주말 하루가 생긴다면"] }, scenes: [{ type: "panel", at: "주말 하루가", photo: "a.jpg" }, { type: "panel", at: "지금 하나만", photo: "b.jpg" }, { type: "panel", at: "1번은", photo: "c.jpg" }], subtitles: quiz().subtitles };
  assert.match(checkWebShort(box, { ...input, format: "letterbox" }).issues.join("\n"), /제목은 꼭 두 줄/);
  // the explainer draws without photos; the classic look still needs them
  const plain = { title: { lines: ["주말 하루가 생긴다면"] }, subtitles: quiz().subtitles, scenes: [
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
