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
    assert.ok(theme.looks[key]?.safe && (theme.looks[key]?.music?.file || key === "table" || key === "venn" || key === "checklist"), `theme.looks.${key}`);   // table · venn · checklist: silent like the finished ads
    const story = JSON.parse(readFileSync(new URL(`examples/format-${key}.json`, dir), "utf8"));
    assert.equal(story.look, key);
    for (const s of story.scenes) assert.ok(f.scenes.includes(s.type) || s.type === "more", `${key} example uses ${s.type}`);   // more: the ending card the check adds
  }
  // the card lists only the chosen format's scenes (a format's ad gets its action card from the OS)
  const listed = [...webShortSceneList("quiz").matchAll(/^- (\w+) \(/gm)].map((m) => m[1]);
  assert.deepEqual(listed, ["question", "result", "comment"]);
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

test("toon: two-line title, panels may pan, a subtitle starred whole is the red conclusion line", () => {
  const board = { title: { lines: ["주말 하루가", "생긴다면"] }, subtitles: ["주말 하루가 생긴다면", "어디로 갈까요", "*지금 하나만 고르세요*", "1번은 회복형", "2번은 연결형", "댓글에 번호를"],
    scenes: [{ type: "panel", at: "주말 하루가", photo: "toon_01.png", enter: "blur" }, { type: "panel", at: "지금 하나만", photo: "toon_02.png", pan: "right" }, { type: "panel", at: "1번은", photo: "toon_03.png", pan: "up" }] };
  const bad = checkWebShort(board, { ...input, format: "toon" });
  assert.match(bad.issues.join("\n"), /pan/);
  board.scenes[2].pan = "left";
  const ok = checkWebShort(board, { ...input, format: "toon" });
  assert.deepEqual(ok.issues, []);
  assert.equal(ok.story.look, "toon");
  assert.equal(ok.story.scenes[1].pan, "right");
  const punch = ok.story.subtitles.find((l) => l[2] === "지금 하나만 고르세요");
  assert.equal(punch[3], punch[2]);   // all accent → the renderer draws it red (theme.looks.toon.punch)
  assert.ok(theme.looks.toon.punch.color && theme.fonts.serif);
  assert.match(checkWebShort({ ...board, title: { lines: ["주말 하루가 생긴다면"] } }, { ...input, format: "toon" }).issues.join("\n"), /제목은 꼭 두 줄/);
});

// 광고에도 포맷 (대표 12-09): a format's ad is the same storyboard; the OS adds the action card where a 숏폼 gets the long-video card
test("an ad in a format: no endcard scene from the AI, the OS adds the action card (the product, ending.line, the button)", () => {
  const board = { title: { lines: ["주말 하루가", "생긴다면"] }, ending: { line: "원하는 일을 찾는 30분" }, subtitles: ["주말 하루가 생긴다면", "어디로 갈까요", "*지금 하나만 고르세요*", "1번은 회복형", "2번은 연결형", "댓글에 번호를"],
    scenes: [{ type: "panel", at: "주말 하루가", photo: "toon_01.png" }, { type: "panel", at: "지금 하나만", photo: "toon_02.png" }] };
  const ad = { ...input, format: "toon", ad: true, adCard: { name: "마이인 강점 진단", line: "브리프의 구매 이유" } };
  const ok = checkWebShort(board, ad);
  assert.deepEqual(ok.issues, []);
  const card = ok.story.scenes.at(-1);
  assert.deepEqual([card.type, card.kind, card.lines, card.button], ["more", "ad", ["마이인 강점 진단", "원하는 일을 찾는 30분"], "자세히 보기"]);
  assert.equal(card.to, ok.story.duration); assert.equal(Math.round((card.to - card.from) * 10) / 10, 3);
  // without ending.line the brief's 구매 이유 is the line
  assert.equal(checkWebShort({ ...board, ending: undefined }, ad).story.scenes.at(-1).lines[1], "브리프의 구매 이유");
  const withCard = { ...board, scenes: [...board.scenes, { type: "endcard", at: "댓글에", photo: "toon_03.png", name: "마이인", button: "보기" }] };
  assert.match(checkWebShort(withCard, ad).issues.join("\n"), /endcard를 쓰지 않아요/);
});

// 포맷도 피드 크기 (대표 12-09 「포맷 광고도 1:1 · 4:5」): a look that fills the vertical frame fits its whole content band into 1:1 · 4:5
test("a format fits the feed frames, and an ad in a format comes in them from its first video", () => {
  for (const key of ["listcard", "listloop", "explainer", "parable", "quiz"]) {
    const f = theme.looks[key].fit, safe = theme.looks[key].safe;
    assert.ok(f.top < safe.top && f.bottom > safe.bottom, `${key}: the fit band holds everything the vertical frame shows`);
  }
  for (const key of ["letterbox", "toon"]) assert.equal(theme.looks[key].fit, undefined, `${key} keeps its own frame's fit`);
  // 대표 12-10 「비율대로 줄여야 … 잘려서 나왔어」: a boxed look comes whole and smaller in 1:1, its picture band is never made shorter
  assert.doesNotMatch(engine, /L\.band = \{/);
  // a photo format: the photo fills the frame, the band only puts the text block in the frame's middle (대표 12-09 「중앙 정렬」)
  assert.equal((theme.looks.rules.fit.top + theme.looks.rules.fit.bottom) / 2, theme.looks.rules.rule.cy);
  assert.equal((theme.looks.kinetic.fit.top + theme.looks.kinetic.fit.bottom) / 2, theme.frame.h / 2);
  assert.match(engine, /whole = !vertical && L\.fit/);
  const run = readFileSync(new URL("../lib/server/myin-run.ts", import.meta.url), "utf8");
  assert.doesNotMatch(run, /MYIN_SIZES_CLASSIC_ONLY/, "feed sizes are open to every format");
  assert.match(run, /formatAd \? \{ feedSizes: true as const \}/);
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

// 광고 포맷 10 (대표 12-10): one still table that loops in 3.6 s, silent, closing on its own button — in a short and in an ad
test("table: one still table, 3.6 s, muted, no ending card, the marked word keeps its place in the line", () => {
  const lines = ["단점이라고 생각했던 것들", "사실 내 천직이 따로 있었다면?", "단점 강점 천직", "예민하다 꼼꼼함 품질 관리자", "말이 많다 전달력 컨설턴트", "생각이 많다 창의성 기획자", "지금 나에게 딱 맞는 천직 검사 해보기"];
  const rows = [{ left: "예민하다", mid: "꼼꼼함", right: "품질 관리자", face: "worry" }, { left: "말이 많다", mid: "전달력", right: "컨설턴트", face: "happy" }, { left: "생각이 많다", mid: "창의성", right: "기획자" }];
  const board = (over = {}) => ({ title: { lines: lines.slice(0, 2), accent: "천직" }, scenes: [{ type: "table", at: "단점이라고", heads: ["단점", "강점", "천직"], rows, cta: lines.at(-1), ...over }],
    subtitles: ["단점이라고 생각했던 것들", "사실 내 천직이", "따로 있었다면?", "단점 강점 천직", "예민하다 꼼꼼함 품질 관리자", "말이 많다 전달력 컨설턴트", "생각이 많다 창의성 기획자", "지금 나에게 딱 맞는", "천직 검사 해보기"] });
  for (const ad of [false, true]) {
    const r = checkWebShort(board(), { ...read(lines), headCopy: lines.slice(0, 2).join(" "), durationSeconds: 14, ad, adCard: { name: "마이인", line: "" }, format: "table" });
    assert.deepEqual(r.issues, []);
    assert.deepEqual([r.story.look, r.story.mute, r.story.duration, r.story.scenes.length, r.story.scenes[0].to, r.story.subtitles.length], ["table", true, 3.6, 1, 3.6, 0]);
    assert.deepEqual(r.story.title.lines[1].map((p) => p.text), ["사실 내 ", "천직", "이 따로 있었다면?"]);
  }
  const bad = checkWebShort(board({ rows: [...rows.slice(0, 2), { left: "가만히 있지 못하는 편이다", mid: "실행력", right: "창업가", face: "grin" }] }),
    { ...read(lines), headCopy: lines.slice(0, 2).join(" "), durationSeconds: 14, ad: true, format: "table" });
  assert.match(bad.issues.join("\n"), /rows\.2\.left .*8자 이하/); assert.match(bad.issues.join("\n"), /rows\.2\.face/);
});

// 광고 포맷 11 (대표 12-11): three circles that overlap, 6 s, silent, closing on its own button — in a short and in an ad
test("venn: one still picture, 6 s, muted, no ending card, the marked word keeps its place in the line", () => {
  const lines = ["뭐해 먹고 살지 모를 때", "내 평생직업 찾는 방법", "돈이 되는 일 / 잘하는 일 / 좋아하는 일", "지겨움 / 불안함 / 배고픔", "평생직업", "지금 평생직업 찾는 검사 해보기"];
  const board = (over = {}) => ({ title: { lines: lines.slice(0, 2), accent: "평생직업" },
    scenes: [{ type: "venn", at: "뭐해 먹고", circles: ["돈이 되는 일", "잘하는 일", "좋아하는 일"], overlaps: ["지겨움", "불안함", "배고픔"], center: "평생직업", cta: lines.at(-1), ...over }],
    subtitles: ["뭐해 먹고 살지 모를 때", "내 평생직업 찾는 방법", "돈이 되는 일 / 잘하는 일", "/ 좋아하는 일", "지겨움 / 불안함 / 배고픔", "평생직업", "지금 평생직업 찾는", "검사 해보기"] });
  for (const ad of [false, true]) {
    const r = checkWebShort(board(), { ...read(lines), headCopy: lines.slice(0, 2).join(" "), durationSeconds: 12, ad, adCard: { name: "마이인", line: "" }, format: "venn" });
    assert.deepEqual(r.issues, []);
    assert.deepEqual([r.story.look, r.story.mute, r.story.duration, r.story.scenes.length, r.story.scenes[0].to, r.story.subtitles.length], ["venn", true, 6, 1, 6, 0]);
    assert.deepEqual(r.story.title.lines[1].map((p) => p.text), ["내 ", "평생직업", " 찾는 방법"]);
  }
  const bad = checkWebShort(board({ circles: ["돈이 되는 일", "잘하는 일"], overlaps: ["지겨움", "불안해서 못 견딤", "배고픔"] }),
    { ...read(lines), headCopy: lines.slice(0, 2).join(" "), durationSeconds: 12, ad: true, format: "venn" });
  assert.match(bad.issues.join("\n"), /circles/); assert.match(bad.issues.join("\n"), /overlaps\.1 .*4자 이하/);
});

// 광고 포맷 12 (대표 12-12): a numbered list in black bands over a photo, 10 s, silent, closing on its own button — in a short and in an ad
test("checklist: one still over a photo, 10 s, muted, no ending card, a one-line title", () => {
  const items = ["경력은 쌓이는데 불안하다.", "업무를 시작할 때 에너지를 많이 쓴다.", "이 일을 언제까지 할지 확신이 없다.", "남들과 비교했을 때 뒤처지는 것 같다.", "조건이 아무리 좋아도 오래 못 할 것 같다."];
  const head = "나와 안 맞는 일을 하고 있다는 신호 10", cta = "지금 나랑 딱 맞는 일 찾는 검사 해보기", lines = [head, ...items, cta];
  const board = (over = {}, title = [head]) => ({ title: { lines: title }, scenes: [{ type: "checklist", at: "나와 안 맞는", photo: "desk_night.jpg", items, cta, ...over }], subtitles: lines.flatMap((l) => l.split(" ").reduce((all, w) => { const last = all.at(-1) ?? "";
      if (last && (last + w).replace(/\s/g, "").length <= 14) all[all.length - 1] = `${last} ${w}`; else all.push(w); return all; }, [])) });
  for (const ad of [false, true]) {
    const r = checkWebShort(board(), { ...read(lines), headCopy: head, durationSeconds: 30, ad, adCard: { name: "마이인", line: "" }, format: "checklist" });
    assert.deepEqual(r.issues, []);
    assert.deepEqual([r.story.look, r.story.mute, r.story.duration, r.story.scenes.length, r.story.scenes[0].to, r.story.subtitles.length], ["checklist", true, 10, 1, 10, 0]);
    assert.equal(r.story.scenes[0].photo, "desk_night.jpg");
  }
  const bad = checkWebShort(board({ items: [...items.slice(0, 4), "조건이 아무리 좋아도 정말 오래 못 할 것만 같다."] }, ["나와 안 맞는 일을", "하고 있다는 신호 10"]),
    { ...read(lines), headCopy: head, durationSeconds: 30, ad: true, format: "checklist" });
  assert.match(bad.issues.join("\n"), /제목은 한 줄/); assert.match(bad.issues.join("\n"), /items\.4 .*17자 이하/);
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

test("vlog: the first cut is the head copy's, our screen comes once and never first, the ad ends in its own cut", () => {
  const lines = ["이력서만 100개 넘게 쓴", "취뽀생의 팁", "이력서만 광탈하다가", "*드디어!*", "그러던 중", "알게 됐고", "그 이후", "*해피엔딩*"];
  const cuts = [["이력서만 100개", {}], ["이력서만 광탈하다가", {}], ["그러던 중", { screen: true }], ["그 이후", {}]];
  const board = (edit = (c) => c) => checkWebShort({ title: { lines: ["이력서만 100개 넘게 쓴", "취뽀생의 팁"], accent: "취뽀생" },
    scenes: edit(cuts.map(([at, more], n) => ({ type: "daily", at, photo: `${n}.jpg`, ...(n ? {} : { tag: "무스펙 ㅠㅠ" }), ...more }))), subtitles: lines },
    { ...read(lines.map((l) => l.replaceAll("*", ""))), headCopy: "이력서만 100개 넘게 쓴 취뽀생의 팁", durationSeconds: 12, ad: true, adCard: { name: "마이인", line: "강점부터" }, format: "vlog" });
  const ok = board();
  assert.deepEqual(ok.issues, []);
  assert.equal(ok.story.scenes[1].from, ok.story.subtitles[2][0], "the second cut opens on the line after the head copy");
  assert.deepEqual(ok.story.subtitles[3].slice(2), ["드디어!", "드디어!"], "a line that is all accent is the big word");
  assert.deepEqual((({ type, kind }) => [type, kind])(ok.story.scenes.at(-1)), ["more", "ad"]);
  assert.match(engine, /if \(look === "vlog"\) \{   \/\/ ends on its last cut/);
  // its own voice goes with the run (the run's voice is what the render PC, the OS lines and the staff-PC relay read in)
  assert.match(WEB_SHORT_FORMATS.vlog.voice, /^[A-Za-z0-9_-]{1,64}$/);
  assert.match(readFileSync(new URL("../lib/server/myin-run.ts", import.meta.url), "utf8"), /const channelVoice = \(input\.shortFormat && \(WEB_SHORT_FORMATS\[input\.shortFormat\] as \{ voice\?: string \}\)\.voice\) \|\| channel\?\.voice/);
  assert.match(board((c) => c.slice(0, 3)).issues.join("\n"), /컷 4~8개/);
  assert.match(board((c) => c.map((x, n) => ({ ...x, screen: n < 2 ? true : undefined }))).issues.join("\n"), /첫 컷이 아닌 컷 하나에만/);
  assert.match(board((c) => c.map((x) => ({ ...x, tag: "꼬리표" }))).issues.join("\n"), /첫 컷에만/);
});

test("the ending card asks for the long video or, when the script's last line asks for one, for a comment", () => {
  const board = (lines, extra = {}) => checkWebShort({ title: { lines: ["늦었다고", "느껴질 때"] }, scenes: [{ type: "shot", at: lines[0].split(" ")[0], photo: "a.jpg" }], subtitles: lines, ...extra },
    { ...read(lines), headCopy: "늦었다고 느껴질 때", durationSeconds: 5, ad: false, format: "kinetic" }).story?.scenes.at(-1);
  assert.deepEqual((({ type, kind }) => [type, kind])(board(["늦어도 괜찮다", "멈추지만 않으면 된다"])), ["more", "video"]);
  assert.equal(board(["늦어도 괜찮다", "댓글로 남겨 주세요"]).kind, "comment");
  assert.deepEqual((({ kind, line }) => [kind, line])(board(["늦어도 괜찮다", "멈추지만 않으면 된다"], { ending: { kind: "comment", line: "나의 한 줄을 댓글로" } })), ["comment", "나의 한 줄을 댓글로"]);
  assert.ok(theme.more.comment.button);
});

test("the worker hands a format short its music and effects folders (운영 반영 전 점검 12-10: without them every format came out silent)", () => {
  const worker = readFileSync(new URL("../tools/youtube-media-worker.mjs", import.meta.url), "utf8");
  assert.match(worker, /render\.py"\), story, path\.join\(work, "voice", "os_voice", "voice\.wav"\), out,[\s\S]{0,400}"--music-dir", path\.join\(myinPkg, "assets", "bgm"\), "--sfx-dir", path\.join\(myinPkg, "assets", "sfx"\)/);
});
