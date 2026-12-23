import assert from "node:assert/strict";
import test from "node:test";
import { directionForAi, directionKey, directionOpen, fitOpen, fitState, nextDirection, promiseOf, sameFirst, stampFits, withPromise } from "../lib/youtube-process/direction.ts";
import { newProjectMeta } from "../lib/youtube-process/project.ts";
import { withTheirWhy } from "../lib/youtube-process/sources.ts";

// 영상 방향 (요청 2026-12-22): 누가 · 해 주는 일 · 약속, one place for the 약속, and a judgement for each title and thumbnail that never blocks.
const now = "2026-12-22T00:00:00.000Z";
const topic = (direction, type = "anim") => ({ type, target: "마케팅이 처음인 사람", ...(direction ? { direction } : {}) });
const at = (stage, extra = {}, type = "anim") => ({ id: "p", version: 1, title: "t", assigneeId: null, ownerId: "o", updatedAt: now,
  yp: { ...newProjectMeta({ ...topic(undefined, type), note: "", refs: [], ...extra }, now).yp, stage } });

test("the 약속 has one place: an older 기획안 keeps its own until somebody writes on the 주제, and it never disappears", () => {
  const plan = { opening: "기획안에 적어 둔 약속" };
  assert.equal(promiseOf(topic(), plan.opening), "기획안에 적어 둔 약속");
  assert.equal(withPromise(plan, topic({ gives: "개념 이해" })), plan);
  assert.equal(withPromise(plan, topic({ promise: "새 약속" })).opening, "새 약속");
  assert.equal(withPromise(plan, topic({ promise: "새 약속" }, "short")), plan);
  assert.deepEqual(nextDirection({ gives: "개념 이해", promise: "약속" }, { gives: " " }), { promise: "약속" });
  assert.deepEqual(nextDirection(undefined, { gives: "직접 쓴 일" }), { gives: "직접 쓴 일" });
  assert.equal(nextDirection({ gives: "개념 이해" }, { gives: "" }), undefined);
});

test("both parts are open until the 기획안 is confirmed; later a longform may still fill an empty 해 주는 일", () => {
  assert.deepEqual(directionOpen(at("topic")), ["gives", "promise"]);
  assert.deepEqual(directionOpen(at("draft")), ["gives", "promise"]);
  assert.deepEqual(directionOpen(at("outline")), ["gives"]);
  assert.deepEqual(directionOpen(at("review", { direction: { gives: "개념 이해" } })), []);
  assert.deepEqual(directionOpen(at("make", {}, "short")), []);
});

test("words are judged under one direction: changing it says 다시 확인, rewriting them says 확인 전, and nothing is said without one", () => {
  const key = directionKey(topic({ gives: "개념 이해" }), "약속"), other = directionKey(topic({ gives: "방법 · 순서" }), "약속");
  assert.notEqual(key, other); assert.ok(key.length <= 20);
  assert.equal(directionKey(topic(), ""), ""); assert.equal(directionKey(topic({ gives: "개념 이해" }, "short"), ""), "");
  const off = { dir: key, text: "딱 3가지만 하세요", on: false, why: "개념 이해 영상인데 할 일을 약속함", ai: true };
  assert.equal(fitState("딱  3가지만 하세요", off, key), "off");
  assert.equal(fitState("딱 3가지만 하세요", off, other), "again");
  assert.equal(fitState("마케팅이 뭔지 10분 만에 정리", off, key), "open");
  assert.equal(fitState("옛 제목", undefined, key), "again");
  assert.equal(fitState("", off, key), null); assert.equal(fitState("제목", off, ""), null);
  // Typing stamps the words with the direction of now; the ones nobody touched keep theirs.
  const before = [{ id: "1", text: "옛 제목" }, { id: "2", text: "" }];
  assert.deepEqual(stampFits(before, [{ id: "1", text: "옛 제목" }, { id: "2", text: "새 제목" }], key), [{ id: "1", text: "옛 제목" }, { id: "2", text: "새 제목", fit: { dir: key } }]);
  // The AI may judge what is open or its own, never a person's.
  assert.equal(fitOpen({ id: "1", copy: "딱 3가지만 하세요", fit: off }, key), true);
  assert.equal(fitOpen({ id: "1", copy: "딱 3가지만 하세요", fit: { ...off, ai: undefined } }, key), false);
  assert.equal(fitOpen({ id: "1", copy: "딱 3가지만 하세요", fit: { ...off, ai: undefined } }, other), true);
});

test("the same 해 주는 일 comes first and the rest keep their order; an AI reads what is not decided as not decided", () => {
  const rows = [{ n: 1, gives: "방법 · 순서" }, { n: 2 }, { n: 3, gives: "개념 이해" }, { n: 4, gives: "개념 이해" }];
  assert.deepEqual(sameFirst(rows, "개념 이해").map(row => row.n), [3, 4, 1, 2]);
  assert.equal(sameFirst(rows, undefined), rows);
  assert.equal(directionForAi(topic(), ""), null);
  assert.deepEqual(directionForAi(topic({ gives: "개념 이해" }), ""), { 누가: "마케팅이 처음인 사람", "해 주는 일": "개념 이해", 약속: "(아직 안 적음)" });
});

test("judgements the AI saved while the PD typed are taken in, and the PD's own stay", () => {
  const ai = { dir: "k", text: "제목", on: false, why: "AI의 이유", ai: true }, base = { titles: [{ id: "1", text: "제목" }, { id: "2", text: "둘째" }], thumbs: [{ id: "h", mode: "text", copy: "문구" }], opening: "", extraRefs: [] };
  const theirs = { ...base, titles: [{ id: "1", text: "제목", fit: ai }, { id: "2", text: "둘째", fit: { ...ai, text: "둘째" } }] };
  const mine = { ...base, body: "치는 중", titles: [base.titles[0], { id: "2", text: "둘째", fit: { dir: "k", text: "둘째", on: true } }] };
  const merged = withTheirWhy(mine, theirs, base);
  assert.deepEqual([merged.titles[0].fit, merged.titles[1].fit.on, merged.body], [ai, true, "치는 중"]);
  assert.equal(withTheirWhy(mine, { ...theirs, titles: [{ ...theirs.titles[0], text: "남이 고친 제목" }, theirs.titles[1]] }, base), null);
});
