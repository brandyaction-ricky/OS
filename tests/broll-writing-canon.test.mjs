import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (file) => readFile(new URL(`../${file}`, import.meta.url), "utf8");

// 대표 2026-12-21 「추천대로 진행」: a B-roll 에세이형 원고 is written and judged from 「[공통] 집필 — B-roll 에세이」 (role
// youtube.writing-broll); 관점형 only where that document's 1절 points. Every other 원고 keeps 관점형 as its one canon.
test("the second review judges a B-roll script on its own canon, with 관점형 as the pointed-to sections", async () => {
  const { review2Prompt } = await import("../lib/youtube-script-review2.ts");
  const video = { title: "t", thumbCopy: "c", script: "# t\n\n첫 문단이에요.\n\n둘째 문단이에요." };
  const view = review2Prompt({ review: "", tone: "" }, video, undefined, "VIEW-BODY").prefix;
  assert.match(view, /=== \[공통\] 집필 — 관점형 ===\nVIEW-BODY/);
  assert.doesNotMatch(view, /B-roll/);
  const broll = review2Prompt({ review: "", tone: "" }, video, undefined, "VIEW-BODY", "키풀링 콘텐츠", "BROLL-BODY").prefix;
  assert.match(broll, /=== \[공통\] 집필 — B-roll 에세이 ===\nBROLL-BODY\n\n=== \[공통\] 집필 — 관점형 \(B-roll 정본 1절에 적은 번호만\) ===\nVIEW-BODY/);
  assert.match(broll, /관문 9 점검표: B-roll 정본 5절/);
  assert.match(broll, /B-roll 정본 4절\(말\) · 8절\(말맛\)/, "입말 includes the measured 말맛 (37a4e188 v2)");
  assert.match(broll, /관점형 정본 3절 「목적별 차이」/, "판매 선 points at 관점형 3절");
  assert.equal(review2Prompt({ review: "R", tone: "T" }, video, undefined, undefined, undefined, "BROLL-BODY").prefix.includes("BROLL-BODY"), false, "no 관점형 family, no B-roll prompt");
});

test("cards, review and feedback find the B-roll writing canon by role", async () => {
  const canon = await read("lib/server/youtube-script-canon.ts");
  assert.match(canon, /export const BROLL_WRITING_ROLE = "youtube\.writing-broll";/);
  const viewpoint = await read("lib/server/youtube-viewpoint.ts");
  assert.match(viewpoint, /const broll = shape === "broll";/);
  assert.match(viewpoint, /broll \? roleDoc\(supabase, BROLL_WRITING_ROLE\) : null\]\);/, "a missing role stops a B-roll card (ROLE_DOC_MISSING), never falls back");
  assert.match(viewpoint, /\.\.\.\(brollDoc \? \[\{ doc: brollDoc, read: "이 원고의 하나뿐인 정본입니다\./);
  assert.match(viewpoint, /return \{ trace, list, broll, drafts:/, "a draft B-roll canon is caught by assertViewDocsOpen like any other");
  const review = await read("lib/server/youtube-script-review2.ts");
  assert.match(review, /view && ypFormat\(stages\.plan\.data\) === "broll" \? await brollWritingText\(\)/);
  const jobs = await read("lib/server/youtube-ai-jobs.ts");
  assert.match(jobs, /viewpointCard\(inputs, refs\.list, minutes, role, refs\.broll, previous/);
  assert.match(jobs, /view: \{ page, list: view\.list, broll: view\.broll \}/);
  assert.match(await read("components/canon-feedback.tsx"), /broll: "B-roll 집필"/);
});
