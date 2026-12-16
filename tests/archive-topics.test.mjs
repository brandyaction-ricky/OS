import assert from "node:assert/strict";
import test from "node:test";
import { evidenceNote, readCandidates, topicCards } from "../lib/archive-topics.ts";

// 아카이브에서 뽑은 주제 후보 (개발 요청 2026-12-15).
const now = Date.parse("2026-12-16T00:00:00Z");
const card = (id, room, extra = {}) => ({ id, room, at: "2026-12-14T00:00:00Z", state: "새로 들어옴", platform: "YouTube", format: "롱폼", ...extra });

test("three rooms, the period, not used, 기여도 Good+ (1.5×) — saved posts without numbers too", () => {
  const cards = [
    card("good", "매일 리서치", { views: "30000", avgViews: "20000" }),        // 1.5× → Good
    card("normal", "매일 리서치", { views: "20000", avgViews: "20000" }),      // 1× → Normal
    card("saved", "인스타 저장함", { platform: "Instagram", format: "숏폼" }),  // no numbers, still in
    card("other", "AI방", { views: "900000", avgViews: "1000" }),
    card("old", "매일 리서치", { views: "90000", avgViews: "1000", at: "2026-11-01T00:00:00Z" }),
    card("used", "매일 리서치", { views: "90000", avgViews: "1000", state: "사용함" }),
  ];
  assert.deepEqual(topicCards(cards, { days: 7, bar: "Good 이상", now }).map(({ card }) => card.id), ["good", "saved"]);
  assert.deepEqual(topicCards(cards, { days: 7, bar: "Normal 이상", now }).map(({ card }) => card.id), ["good", "normal", "saved"]);
  assert.ok(topicCards(cards, { days: 60, bar: "Great만", now }).some(({ card }) => card.id === "old"));
});

test("the AI's answer keeps only the cards it was given", () => {
  const given = new Map([["a", { id: "a", title: "카드 A", link: "https://youtu.be/x", room: "매일 리서치", perf: "Good", contrib: "Great" }]]);
  let n = 0;
  const out = readCandidates({ candidates: [
    { title: "왜 좋아하던 일이 버거워질까?", evidence: ["a", "zzz"], format: "card", verdict: "추천", reader: "3년 차" },
    { title: "근거 없는 후보", evidence: ["zzz"] },
    { title: "", evidence: ["a"] },
  ] }, given, () => `id${n++}`);
  assert.equal(out.length, 1);
  assert.deepEqual(out[0].evidence.map((e) => e.id), ["a"]);
  assert.equal(out[0].format, "card");
  assert.deepEqual(readCandidates({ candidates: [{ title: "형식 없음", evidence: ["a"], verdict: "몰라" }] }, given, () => "x")[0].verdict, "보완");
  assert.match(evidenceNote(out[0]), /doc_id: a/);
});
