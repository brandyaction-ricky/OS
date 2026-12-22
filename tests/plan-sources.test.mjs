import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { z } from "zod";
import { FIT_WHY_MAX, GIVES_MAX } from "../lib/youtube-process/direction.ts";
import { editWhy, evidence, fillWhy, LEADS, planSources, ratiosText, refsKept, sharedMarks, sourceFrom, SAME_MAX, structureSources, times, WHY_FIELDS, whyOpen, withTheirWhy } from "../lib/youtube-process/sources.ts";

const on = parts => parts.filter(part => part.on).map(part => part.text);
const whole = parts => parts.map(part => part.text).join("");

test("the words of 가져온 구조 light up in both texts, whatever the number and the spacing", () => {
  const original = "바이브코딩 딱 15분만에 전부 알려드립니다", ours = "마케팅이 뭔지 딱 10분 만에 알려드립니다 (마케팅 기초)";
  const marks = sharedMarks("딱 N분 만에 알려드립니다", original, ours);
  assert.deepEqual(on(marks.original), ["딱", "15분", "만에", "알려드립니다"]);
  assert.deepEqual(on(marks.ours), ["딱", "10분", "만에", "알려드립니다"]);
  assert.equal(whole(marks.original), original); assert.equal(whole(marks.ours), ours);
  assert.deepEqual(on(sharedMarks("A, 딱 N분 만에 정리해 드립니다", "분담금, 딱 10분 만에 완벽하게 정리해드립니다", "마케팅 하는 법, 딱 10분 만에 정리해 드립니다").original), ["딱", "10분", "만에", "정리해", "드립니다"]);
});

test("a word only one side has stays plain, slots are not words, and one letter never lights inside a word", () => {
  const marks = sharedMarks("[대상]은 꼭 하세요", "SNS 꼭 하세요", "마케팅 하세요");
  assert.deepEqual(on(marks.original), ["하세요"]);
  assert.deepEqual(on(sharedMarks("딱 하나", "딱딱한 하나", "딱 하나").original), ["하나"]);
  assert.deepEqual(on(sharedMarks("SNS N가지", "SNS 5가지", "SNS 3가지").ours), ["SNS", "3가지"]);
  assert.deepEqual(on(sharedMarks("(.*+?", "a", "b").original), []);
});

test("before 가져온 구조 is written, the words both have light up", () => {
  assert.deepEqual(on(sharedMarks("", "딱 5가지만 하세요 노래방에서", "마케팅 초보라면 딱 3가지만 하세요").ours), ["딱", "3가지만", "하세요"]);
  assert.deepEqual(sharedMarks("", "", "").original, []);
});

test("a source keeps its numbers, and an AI draft leaves the linked videos in the 기획안's list once", () => {
  const ref = { url: "https://www.youtube.com/watch?v=aaaaaaaaaaa", videoId: "aaaaaaaaaaa" };
  const source = sourceFrom(ref, { videoId: "aaaaaaaaaaa", title: "원본", channel: "채널", views: 68_000, subscribers: 10_000, median: null }, "2026-12-22T00:00:00.000Z");
  assert.equal(times(source.views, source.subscribers), 6.8);
  assert.equal(times(100, null), null);
  const plan = { titles: [{ id: "1", text: "우리", source: { ...source, structure: "딱 N가지" } }], thumbs: [{ id: "h", mode: "text", source }], extraRefs: [] };
  assert.deepEqual(refsKept(plan), [{ ...ref, title: "원본 · 채널" }]);
  assert.deepEqual(refsKept({ ...plan, extraRefs: [ref] }), [ref]);
  assert.deepEqual(structureSources(plan).map(row => [row.slot, row.structure]), [["제목 A", "딱 N가지"], ["썸네일 A", ""]]);
  assert.deepEqual(sourceFrom({ ...ref, title: "저장된 제목" }, undefined, ""), { ...ref, title: "저장된 제목" });
});

// 왜 눌렸나 (요청 2026-12-22): the reason a structure source was clicked, its evidence, and whose words are whose.
const video = (letter, views = 68_000, subscribers = 10_000, median = 20_000) => ({ url: `https://www.youtube.com/watch?v=${letter.repeat(11)}`, videoId: letter.repeat(11), title: `영상 ${letter}`, channel: "채널", views, subscribers, median });

test("both ratios stand side by side and an unknown one says so; four videos that pass are thin evidence, five are not", () => {
  assert.equal(ratiosText(video("a")), "구독자 대비 6.8배 · 채널 평소 대비 3.4배");
  assert.equal(ratiosText(video("a", 68_000, null, null)), "구독자 대비 확인 불가 · 채널 평소 대비 확인 불가");
  assert.equal(ratiosText({ url: "u", videoId: "v" }), "구독자 대비 확인 불가 · 채널 평소 대비 확인 불가");
  const four = { ...video("a"), same: ["b", "c", "d"].map(letter => video(letter)) };
  assert.deepEqual(evidence(four), { count: 4, left: 0, thin: true });
  // One that never passed the gate is counted apart, so it does not fill the fifth place.
  assert.deepEqual(evidence({ ...four, same: [...four.same, video("e", 900)] }), { count: 4, left: 1, thin: true });
  assert.deepEqual(evidence({ ...four, same: [...four.same, video("e")] }), { count: 5, left: 0, thin: false });
  const plan = { titles: [{ id: "1", text: "우리", source: four }], thumbs: [], extraRefs: [] };
  assert.equal(planSources(plan).length, 4); assert.equal(refsKept(plan).length, 4);
});

test("the AI fills only what nobody wrote, and a line a person touches is no longer the AI's", () => {
  const mine = editWhy(video("a"), { basis: "내가 본 근거" });
  const filled = fillWhy(mine, { lead: "권위", helped: ["권위", "문구"], basis: "AI의 근거", structure: "딱 N가지", cannot: "출연자의 경력" });
  assert.deepEqual([filled.lead, filled.helped, filled.basis, filled.structure], ["권위", ["문구"], "내가 본 근거", "딱 N가지"]);
  assert.deepEqual(filled.ai, ["lead", "helped", "structure", "cannot"]);
  const edited = editWhy(filled, { lead: "문구", helped: [] });
  assert.deepEqual(edited.ai, ["structure", "cannot"]);
  // Asked again: the person's 문구 stays, the AI's own line is written anew.
  const again = fillWhy(edited, { lead: "주제", structure: "꼭 N가지", cannot: "실제 사건 사진" });
  assert.deepEqual([again.lead, again.structure, again.cannot], ["문구", "꼭 N가지", "실제 사건 사진"]);
  assert.equal("ai" in editWhy(editWhy(edited, { structure: "" }), { cannot: "x" }), false);
  assert.deepEqual(whyOpen({ ...edited, helped: ["주제"] }), ["structure", "cannot", "gives"]);
  const [card] = structureSources({ titles: [{ id: "1", text: "우리", source: filled }], thumbs: [] });
  assert.deepEqual([card.why, card.cannot], [["권위", "문구"], "출연자의 경력"]);
});

test("lines the AI saved while the PD typed are taken in; anyone else's change still asks to reload", () => {
  const base = { titles: [{ id: "1", text: "제목", source: video("a") }], thumbs: [{ id: "h", mode: "text" }], opening: "약속", extraRefs: [] };
  const theirs = { ...base, titles: [{ id: "1", source: Object.fromEntries(Object.entries(fillWhy(video("a"), { lead: "문구", basis: "AI의 근거" })).reverse()), text: "제목" }] };
  const mine = { ...base, opening: "새 약속", titles: [{ id: "1", text: "새 제목", source: editWhy(video("a"), { basis: "치는 중" }) }] };
  const merged = withTheirWhy(mine, theirs, base);
  assert.deepEqual([merged.opening, merged.titles[0].text, merged.titles[0].source.lead, merged.titles[0].source.basis, merged.titles[0].source.ai], ["새 약속", "새 제목", "문구", "치는 중", ["lead"]]);
  assert.equal(withTheirWhy(mine, { ...theirs, opening: "남이 고친 약속" }, base), null);
  assert.equal(withTheirWhy(mine, { ...base, titles: [{ ...base.titles[0], source: editWhy(video("a"), { basis: "남이 적은 근거" }) }] }, base), null);
  // The video was swapped here: the AI's lines were about the other one.
  assert.equal(withTheirWhy({ ...base, titles: [{ id: "1", text: "제목", source: video("b") }] }, theirs, base).titles[0].source.lead, undefined);
});

test("a sentence about the structure still shows what both have by our own words", () => {
  assert.deepEqual(on(sharedMarks("누구에게 하지 말라는 구조", "딱 5가지만 하세요", "딱 3가지만 하세요").ours), ["딱", "3가지만", "하세요"]);
});

test("the server keeps every line of a structure source as it is, and nothing it does not know", () => {
  const server = readFileSync(new URL("../lib/server/youtube-process-stages.ts", import.meta.url), "utf8");
  const code = server.slice(server.indexOf("const sourceVideo ="), server.indexOf("const statSchema ="));
  const schema = new Function("z", "text", "LEADS", "WHY_FIELDS", "SAME_MAX", "GIVES_MAX", "FIT_WHY_MAX", `${code}; return sourceSchema;`)(z, max => z.string().max(max), LEADS, WHY_FIELDS, SAME_MAX, GIVES_MAX, FIT_WHY_MAX);
  const full = { ...fillWhy(video("a"), { lead: "권위", helped: ["문구"], basis: "근거", structure: "딱 N가지", cannot: "경력", gives: "방법 · 순서" }), copy: "글자", at: "2026-12-22T00:00:00.000Z", same: [video("b"), video("c", 1, null, null)] };
  assert.deepEqual(schema.parse(full), full);
  // Before 왜 눌렸나.
  assert.ok(schema.safeParse({ url: full.url, videoId: full.videoId, structure: "딱 N가지" }).success);
  for (const wrong of [{ lead: "클릭률" }, { ctr: 3 }, { basis: "가".repeat(201) }, { same: Array(SAME_MAX + 1).fill(video("b")) }]) assert.equal(schema.safeParse({ ...full, ...wrong }).success, false);
});
