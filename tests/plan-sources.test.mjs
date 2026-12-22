import assert from "node:assert/strict";
import test from "node:test";
import { refsKept, sharedMarks, sourceFrom, structureSources, times } from "../lib/youtube-process/sources.ts";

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
