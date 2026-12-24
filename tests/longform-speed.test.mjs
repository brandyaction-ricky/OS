import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { myinIssueKind, myinIssueScene } from "../lib/myin-storyboard.ts";
import { sceneHints, screenPrompt, withoutRests } from "../lib/youtube-screen-check.ts";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("생산성 1번: a check problem names its scene (the middle of a come-back), and the same whole-storyboard problem compares equal across an edit", () => {
  assert.equal(myinIssueScene("[장면 7] 시작 문구 못 찾음: 그래서"), 7);
  assert.equal(myinIssueScene("[장면 3] 퍼즐: word 「조건들」는 4자 이하로 줄여 주세요."), 3);
  assert.equal(myinIssueScene("[장면 6 → 7 → 8] 같은 화면이 한 장면 건너 되돌아와요 — 가운데 장면을 그 화면 위에 더하거나 순서를 바꿔 주세요."), 7);
  assert.equal(myinIssueScene("[구독] 구독 자리(2:10)가 너무 앞이에요"), 0);
  assert.equal(myinIssueScene("\"lib_stage_phone\" 무대를 3번 썼어요. 같은 무대는 영상당 2번까지예요(같은 기준 판을 되부르는 건 한 번으로 세요)."), 0);
  assert.equal(myinIssueKind("[구독] 구독 자리(2:10)가 너무 앞이에요 — 3:05 뒤"), myinIssueKind("[구독] 구독 자리(2:14.5)가 너무 앞이에요 — 3:09 뒤"));
  assert.notEqual(myinIssueKind("[구독] 구독 자리(2:10)가 너무 앞이에요"), myinIssueKind("[쇼릴] 쇼릴 자리(2:10)가 1:00~3:00 밖이에요"));
});

test("생산성 1번: the storyboard loan keeps going past problems the earlier storyboard already had, and says why when it stops", () => {
  const run = read("lib/server/myin-run.ts");
  const loan = run.slice(run.indexOf("async function earlierLoan"), run.indexOf("async function lendStoryboard"));
  assert.match(loan, /const before = new Set\(checkMyinStory\(structuredClone\(story\), earlier\.words, types, earlier\.speech \?\? ""\)\.issues\.map\(myinIssueKind\)\);/, "the earlier storyboard against its own voice");
  assert.match(loan, /if \(!n\) \{ if \(before\.has\(myinIssueKind\(issue\)\)\) continue; skip\(`issue \$\{issue\}`\);/);
  assert.match(loan, /issue\.replace\(MYIN_ISSUE_SCENE, ""\)/);
  assert.equal((loan.match(/skip\(/g) ?? []).length, 5, "every stop is logged");
  assert.match(loan, /event: "myin_storyboard_loan_skipped"/);
});

test("생산성 2번: a B-roll pause (black, subtitle only) is not a screen-check problem; a real one still is", () => {
  const scenes = [{ at: "아침에", clip: "a-001", id: "a-001" }, { at: "그날", black: "" }, { at: "첫째", black: "1. 먼저 쉰다" }];
  const hints = sceneHints(scenes);
  assert.match(hints, /#2 검은 화면 · 자막만 두는 쉼\(일부러 비움\)/);
  assert.match(hints, /#3 검은 화면 글자: .*1\. 먼저 쉰다/);
  assert.match(screenPrompt(hints, false), /「자막만 두는 쉼\(일부러 비움\)」으로 적힌 검은 화면은 일부러 비운 장면이라 빈 화면으로 적지 않습니다/);
  const result = withoutRests({ note: "", scenes: [
    { scene: 1, kind: "잘림", issue: "얼굴이 잘려요", fix: "" },
    { scene: 2, kind: "빈 화면", issue: "자막만 남은 검은 화면이에요", fix: "" },
    { scene: 2, kind: "기타", issue: "검은 화면에 자막만 있어요", fix: "" },
    { scene: 2, kind: "겹침", issue: "자막이 두 줄로 겹쳐요", fix: "" },
    { scene: 3, kind: "빈 화면", issue: "검은 화면이에요", fix: "" },
  ] }, scenes);
  assert.deepEqual(result.scenes.map((item) => `${item.scene} ${item.kind}`), ["1 잘림", "2 겹침", "3 빈 화면"]);
  const check = read("lib/server/myin-screen-check.ts");
  assert.match(check, /if \(result\) result\.scenes = withoutRests\(result, source\.scenes\)\.scenes;\n\s+data = result/, "after the carried results join, before it is saved");
});

test("생산성 3번: a storyboard no AI took in 10 minutes goes to the company GPT (not a B-roll one), and back to the person's AI next time", () => {
  const jobs = read("lib/server/youtube-ai-jobs.ts");
  const handoff = jobs.slice(jobs.indexOf("export async function handOffStaleStoryboards"));
  assert.match(jobs, /export const STORYBOARD_HANDOFF_MINUTES = 10;/);
  assert.match(handoff, /\.eq\("status", "backlog"\)[\s\S]*\.lt\("created_at", new Date\(now - STORYBOARD_HANDOFF_MINUTES \* 60_000\)/);
  assert.match(handoff, /if \(m\.executor \|\| !job\.owner_id \|\| !job\.parent_id \|\| !m\.myinRunId\) continue;/);
  assert.match(handoff, /if \(run\?\.stage !== "words_ready" \|\| run\.renderer === "broll" \|\| run\.renderer === "basic" \|\| run\.renderer === "r16"\) continue;/, "B-roll clips need broll_search");
  assert.match(handoff, /const closed = await saveJob\(job, \{ status: "cancelled"[\s\S]*\.catch\(\(\) => null\);\n\s+if \(!closed\) continue;/, "a job an AI took meanwhile stays with it");
  assert.match(handoff, /requestGptStoryboard\(job\.parent_id, job\.owner_id, true\)/);
  assert.match(jobs, /if \(!last\?\.owner_id \|\| \(meta\(last\)\.executor && !meta\(last\)\.handoff\)\) return null;/);
  assert.match(read("lib/server/youtube-gpt-jobs.ts"), /\{ tier, handoff \}\);/);
  assert.match(read("app/api/v1/content/youtube-automation/media/route.ts"), /if \(input\.action === "heartbeat"\) after\(\(\) => import\("@\/lib\/server\/youtube-ai-jobs"\)\.then\(\(jobs\) => jobs\.handOffStaleStoryboards\(\)\)/);
  assert.match(read("components/myin-v13-panel.tsx"), /const handoff = recycled \|\| \["broll", "basic", "r16"\]\.includes\(run\?\.renderer \?\? ""\) \? undefined : 10;/);
  // Another member's waiting job follows the same rule (2026-12-23: an r16 video promised a GPT takeover that never comes).
  assert.match(read("components/myin-v13-panel.tsx"), /가져가기를 기다리는 중\$\{handoff \? /);
  assert.match(read("components/youtube-production-steps.tsx"), /분 넘게 안 가져가면 회사 GPT가 대신 써요/);
});

test("생산성 4번: an OS final of a longform in 제작 with both thumbnails moves it to 최종 검토 by itself", () => {
  const stages = read("lib/server/youtube-process-stages.ts");
  const move = stages.slice(stages.indexOf("export async function finalToReview"), stages.indexOf("// ── Confirms on 기획안"));
  assert.match(move, /project\.yp\.stage !== "make" \|\| project\.yp\.topic\.type !== "anim"\) return null;/);
  assert.match(move, /if \(thumbsMissing\(make\) \|\| !\(await readFinals\(actor\.supabase, project\.id, make, "anim"\)\)\.length\) return null;/, "the same checks as 「다음: 최종 검토」");
  assert.match(move, /stage: "review", stageEnteredAt: now, contentUpdatedAt: now/);
  assert.match(stages, /if \(!\["outline", "make", "review"\]\.includes\(stage\)\)/, "the 원고 can still be edited in 최종 검토");
  const run = read("lib/server/myin-run.ts");
  const complete = run.slice(run.indexOf("export async function completeMyinFinal"), run.indexOf("async function syncDraftVersion"));
  assert.match(complete, /if \(!run\.layout\) await import\("\.\/youtube-process-stages"\)\.then\(\(stages\) => stages\.finalToReview\(run\.sourceId,[\s\S]*\.catch\(/, "never stops the final");
});
