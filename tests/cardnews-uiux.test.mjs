import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { createRequire } from "node:module";
import { createElement } from "react";
import test from "node:test";
import ts from "typescript";
import * as zod from "zod";
import * as formats from "../lib/cardnews/formats.ts";
import * as production from "../lib/cardnews/production.ts";
import * as sources from "../lib/cardnews/sources.ts";
import * as cards from "../lib/cardnews/cards.ts";
import * as project from "../lib/youtube-process/project.ts";
import * as stages from "../lib/youtube-process/stages.ts";
import * as confirm from "../lib/youtube-process/confirm.ts";
import { readCardBookmarks, validCardUrl } from "../lib/cardnews/bookmarks.ts";

const draft = () => {
  const d = formats.emptyCardDraft("list", "draft", "QA", "now");
  return { ...d, slides: d.slides.map((slide, i) => ({ ...slide, fields: { ...slide.fields, title: `QA ${i}` } })) };
};
const item = (id, kind = "live", stage = "done") => ({ id, title: `콘텐츠 ${id}`, updatedAt: "2026-10-30", yp: { ...project.newProjectMeta({ type: kind, target: "QA audience", note: "", refs: [] }, "now").yp, stage } });

test("body-card reorder preserves every field and does not mutate the original", () => {
  const before = draft(), snapshot = structuredClone(before);
  const after = formats.moveCardSlide(before, 1, 3);
  assert.deepEqual(after.slides.map(row => row.fields.title), ["QA 0", "QA 2", "QA 3", "QA 1", "QA 4", "QA 5"]);
  assert.deepEqual(before, snapshot);
  for (const [from, to] of [[0, 1], [1, 0], [1, 5], [-1, 2], [1, 99], [1.2, 2], [2, 2]]) assert.equal(formats.moveCardSlide(before, from, to), before);
});

test("all formats keep cover and ending anchored and reject invalid destinations", () => {
  for (const id of formats.CARD_FORMAT_IDS) {
    const before = formats.emptyCardDraft(id, "d", "QA", "t");
    const at = before.slides.findIndex((slide, index) => index > 0 && formats.slideSpec(id, slide.type).max > 1);   // the first body kind with more than one card (웹툰 표지 repeats per 화 but opens the story)
    assert.notEqual(formats.moveCardSlide(before, at, at + 1), before, id);
    assert.equal(formats.moveCardSlide(before, 1, before.slides.length - 1), before, id);
    assert.equal(formats.removeCardSlide(before, 0), before, id);
  }
});

test("hashtag parsing retains Korean characters, strips only separators and avoids duplicates", () => {
  assert.deepEqual(formats.parseCardHashtags("#커리어고민 #직장인,강점 #직장인"), ["커리어고민", "직장인", "강점"]);
  assert.deepEqual(formats.parseCardHashtags("ㄱ"), ["ㄱ"]);
  assert.deepEqual(formats.parseCardHashtags("#"), []);
  assert.equal(formats.parseCardHashtags(Array.from({ length: 35 }, (_, n) => `#태그${n}`).join(" ")).length, 30);
});

/** The card drawing (and the 디자인 카드 drawing it hands those designs to), run the way next/og runs it. */
async function drawingModule(require) {
  const load = async file => {
    const view = { exports: {} };
    runInNewContext(ts.transpileModule(await readFile(new URL(`../lib/cardnews/${file}`, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText, {
      module: view, exports: view.exports, require: name => name === "./formats.ts" ? formats : name === "./deck-slide.tsx" ? deck : require(name),
    });
    return view.exports;
  };
  const deck = await load("deck-slide.tsx");
  return { exports: await load("card-slide.tsx") };
}

test("the shared preview drawing renders explicit Korean newlines into a real 1080x1350 PNG", async () => {
  const require = createRequire(import.meta.url);
  const { ImageResponse } = require("next/og");
  const view = await drawingModule(require);
  const fonts = await Promise.all([400, 500, 600].map(async weight => ({ name: "Pretendard", weight, style: "normal", data: await readFile(new URL(`../lib/cardnews/fonts/Pretendard-${weight}.woff`, import.meta.url)) })));
  const render = async head => {
    const d = draft(); d.slides[0].fields = { head, sub: "서브 첫 줄\n둘째 줄" };
    return Buffer.from(await new ImageResponse(createElement(view.exports.CardSlideView, { draft: d, index: 0 }), { ...formats.CARD_SIZE, fonts }).arrayBuffer());
  };
  const multiline = await render("첫 줄\n둘째 줄"), singleline = await render("첫 줄 둘째 줄"), marked = await render("첫 줄 *둘째* 줄");
  assert.equal(multiline.subarray(1, 4).toString(), "PNG");
  assert.equal(multiline.readUInt32BE(16), 1080); assert.equal(multiline.readUInt32BE(20), 1350);
  assert.notDeepEqual(multiline, singleline, "explicit newlines must affect the exported drawing");
  assert.notDeepEqual(marked, singleline, "a marked phrase is drawn in the accent colour");
  // Every card of every format draws, with a photo where the card takes one (a 1 × 1 PNG standing in for the PD's photo).
  const png = `data:image/png;base64,${Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201a5e5c2a20000000049454e44ae426082", "hex").toString("base64")}`;
  for (const id of formats.CARD_FORMAT_IDS) {
    const d = formats.emptyCardDraft(id, id, "QA", "now");
    d.slides = d.slides.map(slide => ({ ...slide, fields: Object.fromEntries(Object.keys(slide.fields).map(key => [key, `QA ${key}`])),
      ...(formats.slideSpec(id, slide.type)?.photo ? { photo: { path: "p.png", w: 1200, h: 900 } } : {}) }));
    for (let index = 0; index < d.slides.length; index++) {
      const out = Buffer.from(await new ImageResponse(createElement(view.exports.CardSlideView, { draft: d, index, photos: { "p.png": png } }), { ...formats.CARD_SIZE, fonts }).arrayBuffer());
      assert.equal(out.subarray(1, 4).toString(), "PNG", `${id} ${index + 1}`);
    }
  }
});

test("a *marked* phrase is not counted as letters and one per card is the rule", () => {
  assert.equal(formats.plainCardText("연봉이 *덜 지칠* 거라는 **생각**"), "연봉이 덜 지칠 거라는 생각");
  assert.equal(formats.cardLetters("*1234567890123456*"), 16);
  const d = { ...draft(), caption: "캡션", hashtags: [] };
  d.slides[1].fields = { title: "*1234567890123456*", body: "설명" };
  assert.deepEqual(formats.cardProblems(d).blocking.filter(text => text.includes("소제목")), []);
  d.slides[1].fields.body = "*하나* 그리고 *둘*";
  assert.ok(formats.cardProblems(d).warnings.some(text => text.startsWith("2장에 강조가 3곳")));
});

test("the diagram formats start at their fewest cards and a diagram card takes no photo", () => {
  assert.deepEqual(formats.emptyCardDraft("compare", "c", "QA", "t").slides.map(slide => slide.type), ["cover", "compare", "compare", "summary", "end"]);
  assert.deepEqual(formats.emptyCardDraft("steps", "s", "QA", "t").slides.map(slide => slide.type), ["cover", "step", "step", "step", "summary", "end"]);
  assert.deepEqual(formats.emptyCardDraft("structure", "m", "QA", "t").slides.map(slide => slide.type), ["cover", "map", "part", "part", "end"]);
  const d = formats.emptyCardDraft("compare", "c", "QA", "t");
  d.slides[1].photo = { path: "p.png", w: 10, h: 10 };
  assert.ok(formats.cardProblems(d).blocking.some(text => text.startsWith("2장 비교에는 사진을 넣지 않아요")));
  d.slides[1].photo = undefined; d.slides[0].photo = { path: "p.png", w: 10, h: 10 };
  assert.ok(!formats.cardProblems(d).blocking.some(text => text.includes("사진")));
});

test("saved URLs reject executable schemes, credentials and oversized values", () => {
  for (const url of ["javascript:alert(1)", "http://example.com", "https://user:secret@example.com", "https://example.com/" + "x".repeat(501), "not a url"]) assert.equal(validCardUrl(url), false);
  assert.equal(validCardUrl("https://www.instagram.com/p/qa/"), true);
  assert.deepEqual(readCardBookmarks("{broken"), []);
  assert.deepEqual(readCardBookmarks(JSON.stringify([{ id: "bad", label: "bad", url: "javascript:alert(1)" }, { id: "qa", label: "QA", url: "https://example.com/qa" }])), [{ id: "qa", label: "QA", url: "https://example.com/qa" }]);
  assert.equal(readCardBookmarks(JSON.stringify(Array.from({ length: 40 }, (_, n) => ({ id: `${n}`, label: "QA", url: "https://example.com" })))).length, 30);
});

test("only final-reviewed videos and approved visible Threads can be discovered", () => {
  assert.deepEqual(sources.projectCardSources([item("done"), item("upload", "short", "upload"), item("early", "live", "draft"), item("cards", "card"), item("none", null)]).map(row => row.id), ["done", "upload"]);
  const sample = item("trial");
  for (const title of ["[QA테스트] 인터뷰", "[시안] 실험", "기획 (복사본)"]) assert.equal(sources.projectCardSources([{ ...sample, title }]).length, 0);
  assert.equal(sources.projectCardSources([{ ...sample, yp: { ...sample.yp, isTest: true } }]).length, 0);
  assert.equal(sources.isCardTestTitle("시험을 앞둔 사람의 마음"), false);
  const row = { owner_id: "me", status: "ready", metadata: { channel: "threads", posts: ["QA source"] } };
  assert.equal(sources.visibleThreadSource(row, "me"), true);
  assert.equal(sources.visibleThreadSource(row, "other"), false);
  assert.equal(sources.visibleThreadSource({ ...row, metadata: { ...row.metadata, shared: "team" } }, "other"), true);
  for (const status of ["draft", "review", "failed"]) assert.equal(sources.visibleThreadSource({ ...row, status }, "me"), false);
  assert.equal(sources.visibleThreadSource({ ...row, metadata: { channel: "threads", posts: [] } }, "me"), false);
});

class ApiError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }
const code = await readFile(new URL("../lib/server/youtube-process-cards.ts", import.meta.url), "utf8");
const modules = {
  "node:fs/promises": {}, "node:path": {}, react: {}, "next/og": {}, zod,
  "@/lib/http": { ApiError }, "@/lib/supabase/server": { createServiceSupabase: () => { throw new Error("A catalog read must not use service-role access"); } },
  "@/lib/cardnews/production": production, "@/lib/cardnews/card-slide": {}, "@/lib/cardnews/cards": cards, "@/lib/cardnews/formats": formats,
  "@/lib/cardnews/sources": sources, "@/lib/cardnews/zip": {}, "@/lib/youtube-process/confirm": confirm,
  "@/lib/youtube-process/project": project, "@/lib/youtube-process/stages": stages, "@/lib/youtube-narration-document": {},
  "./youtube-process": { listYoutubeProjects: async actor => actor.projects }, "./youtube-process-stages": {},
};
const compiled = { exports: {} };
runInNewContext(ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { module: compiled, exports: compiled.exports, require: name => modules[name] });
const server = compiled.exports;
function actor(projects, rows, error = null) {
  const calls = [];
  const query = { then: resolve => Promise.resolve({ data: rows, error }).then(resolve) };
  for (const method of ["select", "eq", "in", "is", "order", "limit"]) query[method] = (...args) => { calls.push([method, ...args]); return query; };
  return { ownerId: "me", projects, calls, supabase: { from: table => { calls.push(["from", table]); return query; } } };
}
const plain = value => JSON.parse(JSON.stringify(value));
test("source catalog uses the actor client, filters archived/approval state and never returns post bodies", async () => {
  const a = actor([item("video")], [
    { id: "own", title: "인터뷰 발췌", owner_id: "me", status: "ready", metadata: { channel: "threads", posts: ["PRIVATE_BODY_QA"] }, updated_at: "2026-10-30" },
    { id: "hidden", owner_id: "other", status: "ready", metadata: { channel: "threads", posts: ["secret"] }, updated_at: "2026-10-30" },
  ]);
  const result = plain(await server.listCardSources(a));
  assert.deepEqual(result.map(row => row.id).sort(), ["own", "video"]);
  assert.equal(JSON.stringify(result).includes("PRIVATE_BODY_QA"), false);
  assert.ok(a.calls.some(call => call[0] === "is" && call[1] === "archived_at" && call[2] === null));
  assert.ok(a.calls.some(call => call[0] === "in" && call[1] === "status"));
  await assert.rejects(server.listCardSources(actor([], [], { message: "offline" })), error => error.code === "CARD_SOURCE_READ_FAILED");
});

test("cover batch is restricted to visible card parents and shows a reopened draft's new selection", async () => {
  const old = { ...draft(), id: "old" }, edited = { ...draft(), id: "edited" };
  const data = { ...stages.emptyStage("cards", "card"), drafts: [old, edited], picked: "edited", confirmed: { draftId: "old", at: "then", sig: "x" } };
  const rows = [{ parent_id: "visible", metadata: { yp: data } }, { parent_id: "hidden", metadata: { yp: data } }];
  const a = actor([item("visible", "card", "draft"), item("not-card")], rows);
  assert.deepEqual(Object.keys(await server.readCardCovers(a, ["visible", "hidden", "not-card"])), ["visible"]);
  assert.equal((await server.readCardCovers(a, ["visible"])).visible.id, "edited");
  assert.deepEqual(plain(a.calls.find(call => call[0] === "in" && call[1] === "parent_id")[2]), ["visible"]);
  assert.equal((await server.readCardCovers(actor([item("visible", "card", "done")], rows), ["visible"])).visible.id, "old");
  const empty = actor([], []); assert.deepEqual(plain(await server.readCardCovers(empty, ["hidden"])), {}); assert.equal(empty.calls.length, 0);
});

// 웹툰형 (대표 2026-11-02): an AI draft arrives without pictures and passes, but 카드 확정 waits for every picture.
test("a 웹툰 starts at 8 cards and 카드 확정 waits for every picture", () => {
  const d = formats.emptyCardDraft("webtoon", "w", "QA", "t");
  assert.deepEqual(d.slides.map(slide => slide.type), ["toon", "panel", "panel", "panel", "panel", "panel", "summary", "end"]);
  let full = d;
  for (let i = 0; i < 3; i++) full = formats.addCardSlide(full, "panel");
  assert.equal(full.slides.length, 11, "웹툰형 is not held to 10 cards");
  const filled = { ...d, caption: "캡션", hashtags: [], slides: d.slides.map(slide => ({ ...slide, fields: Object.fromEntries(Object.keys(slide.fields).map(key => [key, key === "episode" ? "1화" : `QA ${key}`.slice(0, 6)])) })) };
  assert.deepEqual(formats.cardProblems(filled).blocking, [], "no picture is not a blocking problem (an AI draft has none)");
  const middle = { ...filled, slides: filled.slides.filter(slide => slide.type !== "summary" && slide.type !== "end") };
  assert.deepEqual(formats.cardProblems(middle).blocking, [], "a 웹툰 화 in the middle of a story closes with neither 오늘의 한 줄 nor 마무리");
  assert.ok(formats.cardProblems(filled).warnings.some(text => text === "1장 그림이 아직 없어요 — 「AI로 그리기」로 그려요"));
  const cardsRecord = (draft) => ({ drafts: [draft], picked: draft.id });
  assert.equal(cards.cardsMissing(cardsRecord(filled)), "1장 그림을 그려 주세요");
  const drawn = { ...filled, slides: filled.slides.map((slide, at) => at < 6 ? { ...slide, photo: { path: "p.png", w: 1024, h: 1280 } } : slide) };
  assert.equal(cards.cardsMissing(cardsRecord(drawn)), "");
  assert.equal(formats.toonArtMissing({ ...drawn, format: "list" }), -1, "only 웹툰형 asks for pictures");
});

// 연재 (대표 2026-11-04): the story takes as many 칸 as it needs and each 웹툰 표지 starts the next 화, one Instagram post of 20 cards at most.
test("a 웹툰 story splits into 화 at each 표지 and each 화 goes up as its own post", () => {
  const fill = draft => ({ ...draft, caption: "캡션", hashtags: [], slides: draft.slides.map(slide => ({ ...slide, fields: Object.fromEntries(Object.keys(slide.fields).map(key => [key, slide.fields[key] || `QA ${key}`.slice(0, 6)])) })) });
  let d = formats.addCardSlide(formats.emptyCardDraft("webtoon", "w", "QA", "t"), "toon");
  assert.deepEqual(d.slides.map(slide => slide.type), ["toon", "panel", "panel", "panel", "panel", "panel", "toon", "summary", "end"], "the next 화 starts after the last 칸");
  assert.equal(d.slides[6].fields.episode, "2화");
  assert.ok(formats.cardProblems(fill(d)).blocking.includes("2화에 칸이 없어요"));
  d = formats.addCardSlide(d, "panel");
  assert.deepEqual(formats.toonUploads(d), [{ from: 0, to: 6 }, { from: 6, to: 10 }], "the 오늘의 한 줄 and 마무리 go up with the last 화");
  assert.equal(formats.cardPage(d, 7), "2 / 4", "the corner counts within its 화");
  assert.deepEqual(formats.cardProblems(fill(d)).blocking, []);
  assert.notEqual(formats.moveCardSlide(d, 5, 6), d, "a 칸 can move into the next 화");
  assert.equal(formats.moveCardSlide(d, 1, 0), d, "the story still opens on a 웹툰 표지");
  for (let i = 0; i < 17; i++) d = formats.addCardSlide(d, "panel");
  assert.ok(formats.cardProblems(fill(d)).blocking.includes("2화가 21장이에요 — 한 번에 20장까지 올릴 수 있어요"));
  assert.deepEqual(formats.toonUploads({ format: "list", slides: d.slides }), [{ from: 0, to: d.slides.length }], "other formats go up as one post");
});

// The 웹툰 checks name 화 · 한 줄 정리 with 를, and a field with a 받침 keeps 을 (2026-11-02: 「1장 화을 써 주세요」 on production).
test("card problems put 을/를 and 이/가 after the field name the Korean way", () => {
  const d = { ...formats.emptyCardDraft("webtoon", "w", "QA", "t"), caption: "", hashtags: [] };
  const blocking = formats.cardProblems(d).blocking;
  assert.ok(blocking.includes("1장 화를 써 주세요"));
  assert.ok(blocking.includes("7장 한 줄 정리를 써 주세요"));
  assert.ok(blocking.includes("1장 제목을 써 주세요"));
  d.slides[0].fields = { episode: "1234567", title: "제목" };
  assert.ok(formats.cardProblems(d).blocking.includes("1장 화가 1자 넘쳐요 (6자까지)"));
});

// 말풍선 꼬리 (1화 시안 2026-11-02): the tail points where the PD tapped the speaker, else left / right of the middle band.
test("a 웹툰 bubble tail points at the tapped speaker, else at its side of the picture", () => {
  assert.deepEqual(formats.toonAim({ fields: {} }, "talk"), [28, 40]);
  assert.deepEqual(formats.toonAim({ fields: {} }, "reply"), [64, 40]);
  assert.deepEqual(formats.toonAim({ fields: { talkAt: "12,30" } }, "talk"), [12, 30]);
  assert.deepEqual(formats.toonAim({ fields: { replyAt: "250,9" } }, "reply"), [100, 9], "a tap is kept on the card");
  assert.deepEqual(formats.toonAim({ fields: { talkAt: "왼쪽" } }, "talk"), [28, 40], "anything else falls back");
  assert.deepEqual(formats.toonAim({ fields: { sfxAt: "70,22" } }, "sfx"), [70, 22], "a battery tag is pinned to its character");
});

// 배터리 숫자 (대표 2026-11-09, 프롤로그 21장): only a bare percentage is drawn as a phone battery; other 효과음 stay letters.
test("a 웹툰 효과음 that is only a percentage reads as a battery level", () => {
  assert.equal(formats.toonBattery("2%"), 2);
  assert.equal(formats.toonBattery(" 80 % "), 80);
  assert.equal(formats.toonBattery("150%"), 100);
  assert.equal(formats.toonBattery("휴우"), null);
  assert.equal(formats.toonBattery("2%?"), null);
  assert.equal(formats.toonBattery(undefined), null);
});

test("디자인 카드 3종: each block is typed in one box, checked against its boxes, and every design draws every block", async () => {
  const blocks = {
    flow: "평생 무슨 일을 하고 싶지?\n오늘 무엇에 마음이 갔지?",
    trio: "궁금했던 것 | 자꾸 찾아보게 된 이야기\n뿌듯했던 것 | 끝내고 나서 만족했던 일\n불편했던 것 | 넘기기 어려웠던 순간",
    steps: "하나 고르기 | 궁금한 일을 하나 정하기.\n작게 해보기 | 짧게 경험해 보기.\n기록하기 | 흥미와 피로를 살펴보기.",
    table: "남의 기준 | 인정받는가, 좋아 보이는가, 다들 선택하는가\n내 기준 | 관심이 가는가, 몰입한 순간이 있는가, 내가 중요하게 여기는가",
    bubbles: "안정적이니까...\n부모님이 좋아하시니까\n다들 준비하니까...",
    memo: "장면 | 친구의 고민을 정리해줬다.\n이유 | 복잡한 이야기가 명확해져서 뿌듯했다.",
  };
  for (const [kind, text] of Object.entries(blocks)) assert.equal(formats.deckText(formats.deckFromText(kind, text)), text, kind);
  assert.deepEqual(formats.deckFromText("table", blocks.table).left.lines, ["인정받는가", "좋아 보이는가", "다들 선택하는가"]);
  const draft = design => ({ id: "d", format: "list", caption: "캡션", hashtags: [], at: "", by: "", production: { design }, slides: [
    { type: "cover", fields: { head: "내가 뭘 원하는지\n아직도 모르겠다면?", sub: "큰 꿈을 정하기 전에, 작은 반응부터 살펴보세요." } },
    ...Object.entries(blocks).slice(0, 5).map(([kind, text]) => ({ type: "item", chip: "떠오르는 일 하나와 그 이유를 적어보세요.", deck: formats.deckFromText(kind, text), fields: { title: "답부터 정하려 하면\n더 막막할 수 있어요.", body: "지금 답할 수 있는 질문으로\n범위를 좁혀 보세요." } })),
    { type: "summary", deck: formats.deckFromText("memo", blocks.memo), fields: { line: "장면 옆에 이유를 한 줄" } },
    { type: "end", chip: "저장하고, 내 마음의 단서 모으기", photo: { path: "p.png", w: 10, h: 10 }, fields: { line: "오늘의 질문은\n이 정도면 충분해요.", action: "최근에 다시 해보고 싶었던\n작은 일은 무엇인가요?" } },
  ] });
  // The PDF's own words fit the 디자인 카드 limits (longer than 정리형's) and its picture may sit on any card.
  assert.deepEqual(formats.cardProblems(draft("deck-image")).blocking, []);
  assert.ok(formats.cardProblems({ ...draft("legacy"), production: undefined }).blocking.some(line => line.includes("소제목")), "정리형 keeps its own limits");
  const tooMany = draft("deck-character"); tooMany.slides[2].deck = formats.deckFromText("trio", "하나\n둘");
  assert.ok(formats.cardProblems(tooMany).blocking.includes("3장 셋 나란히는 3줄이에요 (지금 2줄)"));
  const require = createRequire(import.meta.url);
  const { ImageResponse } = require("next/og");
  const view = await drawingModule(require);
  const fonts = await Promise.all([[400, "Pretendard-400.woff"], [600, "Pretendard-600.woff"], [700, "Pretendard-700.woff"], [400, "Cafe24Ssurround.woff", "Cafe24 Ssurround"]].map(async ([weight, file, name = "Pretendard"]) =>
    ({ name, weight, style: "normal", data: await readFile(new URL(`../lib/cardnews/fonts/${file}`, import.meta.url)) })));
  const png = `data:image/png;base64,${Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201a5e5c2a20000000049454e44ae426082", "hex").toString("base64")}`;
  for (const design of ["deck-character", "deck-image", "deck-image-2"]) {
    const d = draft(design), drawn = [];
    for (let index = 0; index < d.slides.length; index++) {
      const out = Buffer.from(await new ImageResponse(createElement(view.exports.CardSlideView, { draft: d, index, photos: { "p.png": png } }), { ...formats.CARD_SIZE, fonts }).arrayBuffer());
      assert.equal(out.subarray(1, 4).toString(), "PNG", `${design} ${index + 1}`);
      drawn.push(out);
    }
    assert.equal(new Set(drawn.map(out => out.toString("base64"))).size, drawn.length, `${design}: every block draws differently`);
  }
});

// 완성 이미지 그대로 쓰기 (요청 2026-12-31): a picture made elsewhere already carries its words, logo and page number.
test("a finished 웹툰 picture goes out alone, and an empty 화 · 제목 no longer holds it back", async () => {
  const base = formats.emptyCardDraft("webtoon", "w", "QA", "t"), photo = { path: "p.png", w: 1080, h: 1350 };
  const off = { ...base, caption: "캡션", slides: base.slides.slice(0, 6).map(slide => ({ ...slide, photo })) };
  const on = { ...off, slides: off.slides.map(slide => ({ ...slide, asIs: true })) };
  const missing = draft => cards.cardsMissing({ drafts: [draft], picked: draft.id });
  assert.equal(missing(off), "1장 화를 써 주세요", "off: as before");
  assert.equal(missing(on), "");
  assert.equal(missing({ ...on, slides: on.slides.map((slide, at) => at === 2 ? { ...slide, photo: undefined } : slide) }), "3장 그림을 그려 주세요", "it still needs its picture");
  const cut = draft => formats.cardProblems(draft).warnings.filter(text => text.includes("완성 이미지의 비율"));
  assert.deepEqual(cut(on), []);
  assert.equal(cut({ ...on, slides: on.slides.map(slide => ({ ...slide, photo: { ...photo, h: 1080 } })) }).length, 6, "a square picture would lose its edges");
  assert.equal(formats.cardAsIs("list", { type: "cover", asIs: true }), false, "only 웹툰 표지 and 칸 take it");
  assert.ok(formats.cardProblems({ ...formats.emptyCardDraft("list", "l", "QA", "t"), slides: formats.emptyCardDraft("list", "l", "QA", "t").slides.map(slide => ({ ...slide, asIs: true })) }).blocking.some(line => line.endsWith("써 주세요")));

  const require = createRequire(import.meta.url);
  const { ImageResponse } = require("next/og");
  const view = await drawingModule(require);
  const fonts = await Promise.all([400, 500, 600].map(async weight => ({ name: "Pretendard", weight, style: "normal", data: await readFile(new URL(`../lib/cardnews/fonts/Pretendard-${weight}.woff`, import.meta.url)) })));
  const og = async element => Buffer.from(await new ImageResponse(element, { ...formats.CARD_SIZE, fonts }).arrayBuffer());
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350"><rect width="1080" height="1350" fill="#2457C5"/><circle cx="200" cy="1200" r="150" fill="#F2B705"/></svg>`;
  const src = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
  const plain = await og(createElement("img", { src, width: 1080, height: 1350 }));
  const words = { episode: "1화", title: "제목", talk: "대사예요", narration: "해설이에요", sfx: "쿵" };
  const drawn = (draft, index) => og(createElement(view.exports.CardSlideView, { draft: { ...draft, slides: draft.slides.map(slide => ({ ...slide, fields: words })) }, index, photos: { "p.png": src } }));
  for (const index of [0, 1]) {
    assert.deepEqual(await drawn(on, index), plain, `${index + 1}장: the picture and nothing else, whatever words it keeps`);
    assert.notDeepEqual(await drawn(off, index), plain, `${index + 1}장 off: words, logo and page number`);
  }
});
