import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (file) => readFile(new URL(`../${file}`, import.meta.url), "utf8");

// 대표 2026-12-21 「추천대로 진행」: a B-roll 에세이형 원고 is written and judged from 「[공통] 집필 — 관점 전달형」 (role
// youtube.writing-broll, first named 「B-roll 에세이」); 관점형 only where that document's 9절 points. Every other 원고 keeps 관점형 as its one canon.
test("the second review judges a B-roll script on its own canon, with 관점형 as the pointed-to sections", async () => {
  const { review2Prompt } = await import("../lib/youtube-script-review2.ts");
  const video = { title: "t", thumbCopy: "c", script: "# t\n\n첫 문단이에요.\n\n둘째 문단이에요." };
  const view = review2Prompt({ review: "", tone: "" }, video, undefined, "VIEW-BODY").prefix;
  assert.match(view, /=== \[공통\] 집필 — 관점형 ===\nVIEW-BODY/);
  assert.doesNotMatch(view, /B-roll/);
  const broll = review2Prompt({ review: "", tone: "" }, video, undefined, "VIEW-BODY", "키풀링 콘텐츠", "BROLL-BODY").prefix;
  assert.match(broll, /=== \[공통\] 집필 — 관점 전달형 ===\nBROLL-BODY\n\n=== \[공통\] 집필 — 관점형 \(관점 전달형 정본 9절에 적은 번호만\) ===\nVIEW-BODY/);
  assert.match(broll, /관문 9 점검표: 관점 전달형 정본 8절 점검표에서 걸리는 곳\. 「3,500자 이상」 줄은 OS가 제출 때 세므로 이 관문에서 보지 않습니다\./, "length is gate 1's (OS counts it)");
  assert.match(broll, /관점 전달형 정본 4절\(말투\)에 비춰.*판정 자리의 센 낱말 · 「~습니다」 말끝, 자문자답 · 짧은 조각 문장\(4절\)은 걸지 않습니다\./, "1.1판 4절: verdict words and endings, fragments stay");
  assert.doesNotMatch(broll, /B-roll 에세이 ===|1절에 적은 번호|감정 낱말로 터뜨리|쓴 뒤에/, "nothing points at the 6판 sections");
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
  assert.match(jobs, /view: \{ page, list: view\.list, broll: view\.broll, pair: viewpoint\?\.pair, keyForm: /);
  assert.match(await read("components/canon-feedback.tsx"), /broll: "관점 전달형"/);
  assert.doesNotMatch(viewpoint, /B-roll 에세이」|1절에 적은 번호|클립 창고에 있을지/, "the cards name the 7판 title and sections");
  assert.match(viewpoint, /「\[공통\] 집필 — 관점 전달형」 4절 말투 · 8절 점검표/);
  const job = await read("lib/server/youtube-script-job.ts");
  assert.match(job, /broll && card\.view \? `길이는 공백 빼고 \$\{BROLL_MIN_CHARS\.toLocaleString\(\)\}자 이상입니다\(「\[공통\] 집필 — 관점 전달형」 0절\)\. 그보다 짧으면 OS가 제출을 돌려보냅니다\. 상한은 없습니다\.`/, "the card states the floor, not 「길이는 반려 사유가 아닙니다」");
  assert.match(viewpoint, /숫자 2와 「네」 읽기\$\{broll \? ` · 공백 빼고/, "the 기계 점검 line names the floor");
  assert.match(viewpoint, /const pageParts = \(broll: boolean\) => \["약속", "명제", "논점", "재료", broll \? "세태" : "감정", "맺음", "확인 범위"\];/, "관점 전달형's 5th box is 세태 (대표 12-21)");
  assert.match(viewpoint, /5\. \$\{broll \? "세태 — 요즘 유행하는 말 · 현상 하나와 그에 대한 화자의 판정 한 문장/);
});

// 대표 2026-12-21 「둘 다 추천대로」: 관점 전달형 is refused under 3,500 non-space characters, with no upper bound; every other format keeps 10-26.
test("관점 전달형 needs 3,500 characters without spaces; other formats are not held to it", async () => {
  const { checkScriptBody, BROLL_MIN_CHARS } = await import("../lib/youtube-script-check.ts");
  assert.equal(BROLL_MIN_CHARS, 3500);
  const para = (n) => "가".repeat(n);
  const short = checkScriptBody([para(1000), para(2499)], null, null, "", "broll", false, true);
  assert.equal(short.chars, 3499);
  assert.ok(short.issues.some(issue => issue.includes("공백 빼고 3,499자") && issue.includes("3,500자 이상")), short.issues.join(" / "));
  assert.deepEqual(checkScriptBody([para(1000), "가 ".repeat(2500)], null, null, "", "broll", false, true).issues, [], "spaces are not counted; 3,500 passes");
  assert.deepEqual(checkScriptBody([para(20000)], 10, null, "", "broll", false, true).issues, [], "no upper bound");
  assert.deepEqual(checkScriptBody([para(1000)], null, null, "", true, false, true).issues, [], "풀링 관점형 has no floor");
});
