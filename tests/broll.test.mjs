import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { brollExcludeReason, brollTagText, rankBrollClips } from "../lib/broll.ts";

const tags = (over = {}) => ({ summary: "밤 물가 난간을 따라 걷는 뒷모습", place: "물가", action: "걷기", time: "밤", mood: "차분함", people: "뒷모습",
  otherFaces: false, sign: false, plate: false, screen: false, shaky: false, ...over });

test("B-roll: what the canon keeps off screen is 빼 둠 with its reason", () => {
  assert.equal(brollExcludeReason(tags()), "");
  assert.equal(brollExcludeReason(tags({ people: "얼굴 정면" })), "얼굴 정면");
  assert.equal(brollExcludeReason(tags({ otherFaces: true, plate: true })), "다른 사람 얼굴 · 번호판");
  assert.equal(brollExcludeReason(tags({ sign: true, screen: true })), "간판 · 상호 · 읽히는 화면 글자");
  // shaky is a tag the search can read, not a reason to keep it off screen
  assert.equal(brollExcludeReason(tags({ shaky: true })), "");
  assert.equal(brollTagText(tags({ shaky: true })), "밤 물가 난간을 따라 걷는 뒷모습 · 물가 · 걷기 · 밤 · 차분함 · 뒷모습 · 흔들림");
});

test("B-roll: search ranks by tag words, landscape first, last three videos' clips last, skips clips on the storyboard", () => {
  const row = (id, tag_text, used = [], w = 1920, h = 1080) => ({ id, tag_text, used, width: w, height: h, start_s: 0, end_s: 5.04 });
  const rows = [
    row("000000000001-001", "카페 창가에 앉은 손 · 카페 · 앉아 있음 · 낮"),
    row("000000000002-001", "밤 물가를 걷는 뒷모습 · 물가 · 걷기 · 밤", [], 720, 1280),
    row("000000000003-001", "밤 물가를 걷는 뒷모습 · 물가 · 걷기 · 밤"),
    row("000000000004-001", "밤 물가 난간 · 물가 · 풍경만 · 밤", [{ runId: "r4", at: "2026-11-28T00:00:00Z" }]),
    row("000000000005-001", "밤 물가 벤치 · 물가 · 앉아 있음 · 밤", [{ runId: "r1", at: "2026-11-01T00:00:00Z" }]),
    row("000000000006-001", "x", [{ runId: "r2", at: "2026-11-10T00:00:00Z" }]),
    row("000000000007-001", "x", [{ runId: "r3", at: "2026-11-20T00:00:00Z" }]),
  ];
  const got = rankBrollClips(rows, "밤 물가 걷기");
  assert.deepEqual(got.map((c) => c.id), ["000000000003-001", "000000000002-001", "000000000005-001", "000000000004-001"]);
  assert.equal(got[1].portrait, true);
  assert.equal(got[3].recent, true, "r4 is one of the last three videos (r4 · r3 · r2); r1 is not");
  assert.equal(got[2].recent, false);
  assert.equal(got[0].seconds, 5);
  assert.deepEqual(rankBrollClips(rows, "밤 물가 걷기", { skip: ["000000000003-001"], limit: 1 }).map((c) => c.id), ["000000000002-001"]);
  assert.equal(rankBrollClips(rows, "잔디밭").length, 0);
});

test("B-roll: clip rows reach the table only through the server; staff read it", () => {
  const sql = readFileSync(new URL("../supabase/migrations/20261129150000_broll_clips.sql", import.meta.url), "utf8");
  assert.match(sql, /for select to authenticated using \(public\.os_is_staff\(\)\)/);
  assert.doesNotMatch(sql, /grant (insert|update|delete)/i);
  assert.doesNotMatch(sql, /drop table|alter table public\.os_broll_clips drop/i);
});
