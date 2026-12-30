import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";
import { makeView, minutesLeft, placeInLine, queueText, storyboardMinutes } from "../lib/myin-voice-queue.ts";

// 대기 순서 (로건 요청 94ba5545, 2026-11-17): a voice waiting for the render PC says what it is on and about when this one starts.
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("the wait names what the render PC is on, how many are ahead and about when this one starts", () => {
  const at = Date.parse("2026-12-22T03:00:00Z");   // 낮 12:00
  assert.equal(queueText({ pcOn: true, ahead: 1, minutes: 58, now: { title: "눈치 많이 보는 사람이 사실 잘하는 일", stage: "words_pending", left: 37 } }, at),
    "영상 만드는 컴퓨터가 지금 「눈치 많이 보는 사람이 사실 잘하는…」 음성을 만드는 중(약 35분 남음) · 앞에 1건 · 약 60분 뒤(오후 12:58쯤) 시작");
  assert.equal(queueText({ pcOn: true, ahead: 0, minutes: 4, now: { title: "", stage: "image_ad", left: 4 } }, at), "영상 만드는 컴퓨터가 지금 다른 작업을 하는 중(약 4분 남음) · 약 4분 뒤(오후 12:04쯤) 시작");
  assert.equal(queueText({ pcOn: true, ahead: 0, minutes: 0, now: null }), "곧 시작");
  assert.equal(queueText({ pcOn: false, ahead: 2, minutes: 0, now: null }), "영상 만드는 컴퓨터가 꺼져 있어요 · 켜지면 앞의 작업 2건 다음에 만들어요");
});

test("every render step says its place in line; a voice counts only paragraphs it must make and keeps its clock through the 쉼 점검", () => {
  const run = read("lib/server/myin-run.ts");
  assert.match(run, /const QUEUE_STAGES = \["breath_pending", "words_pending", "cta_pending", "prep_pending", "clips_pending", "final_pending"\];/);
  assert.match(run, /if \(record\.status !== "backlog" \|\| at < 0\) return null;/);
  assert.match(run, /order\(row\) < at \|\| \(order\(row\) === at && row\.created_at < record\.created_at\)/, "earlier steps go first, then the oldest");
  assert.match(run, /run\.paragraphs\.filter\(\(p\) => !kept\.has\(p\.textHash\)\)\.length/, "paragraphs an earlier voice has are kept (#606)");
  assert.match(run, /voiceQueue: await voiceQueue\(createServiceSupabase\(\), record\)\.catch\(\(\) => null\)/, "a failed estimate never breaks the run view");
  assert.match(run, /\.\.\.\(since \? \{ voiceSince: since \} : \{\}\), pauseRounds:/, "the second reading is the same voice");
  assert.match(read("components/myin-v13-panel.tsx"), /run\.voiceQueue \? queueText\(run\.voiceQueue\) : `\$\{maker\(run\)\} 차례를 기다리는 중`/);
});

// ── 진행률 · 남은 시간 · 대기 순서 (요청 2026-12-29) ──
const AT = Date.parse("2026-12-29T09:35:00Z");   // 오후 6:35
const voice = { stage: "words_pending", renderer: "basic", paragraphs: 34, seconds: 480 };
const facts = (more) => ({ stepNo: 1, turn: "work", run: voice, storyboard: false, waiting: false, waited: 0, passed: 9, typical: 26, left: 17, queue: null, count: null, doing: null, took: {}, story: null, who: "담당", maker: "영상 만드는 컴퓨터", ...more });

test("a video waiting behind another says so with its turn, never 「만드는 중」 or 「곧 시작」, though PCs that cannot voice it are idle", () => {
  const pcs = [{ name: "a", busy: true, left: 8 }, { name: "b", busy: false, left: 0 }, { name: "c", busy: false, left: 0 }];
  assert.deepEqual(placeInLine(pcs, [], ["a"]), { name: "a", ahead: 1, minutes: 8 }, "only a has the voice");
  assert.deepEqual(placeInLine(pcs, [], ["a", "b"]), { name: "b", ahead: 0, minutes: 0 }, "an idle PC that has it starts now");
  assert.deepEqual(placeInLine(pcs, [{ on: ["a"], minutes: 30 }, { on: ["b", "c"], minutes: 5 }], ["a"]), { name: "a", ahead: 2, minutes: 38 });
  assert.equal(placeInLine(pcs, [], []), null);
  const view = makeView(facts({ waiting: true, waited: 18, passed: null, left: null, queue: { pcOn: true, ahead: 1, minutes: 8, now: { title: "먼저 만드는 영상", stage: "words_pending", left: 8, passed: 18 } } }), AT);
  assert.equal(view.title, "차례를 기다리는 중 · 앞에 1건");
  assert.equal(view.line, "지금 만드는 영상: 「먼저 만드는 영상」 음성 · 18분째 · 오후 6:43쯤 우리 차례");
  assert.equal(view.rows[0].note, "18분째 대기 · 시작하면 약 26분");
  assert.equal(view.count, null);
  assert.doesNotMatch(JSON.stringify(view), /만드는 중|곧 시작/);
  const kept = makeView(facts({ waiting: true, waited: 3, passed: null, left: null, queue: { pcOn: true, ahead: 1, minutes: 8, kept: true, now: { title: "먼저 만드는 영상", stage: "final_pending", left: 8 } } }), AT);
  assert.match(kept.line, /우리 차례 · 앞에 만든 음성을 다시 쓰려고 그 컴퓨터를 기다려요$/);
  const stuck = makeView(facts({ waiting: true, passed: null, left: null, queue: { pcOn: true, ahead: 0, minutes: 0, stuck: true, now: null } }), AT);
  assert.match(stuck.title, /아직 가져가지 않았어요/); assert.equal(stuck.due, "", "no time is promised while nothing takes it");
});

test("the % is what was counted, never the clock: a step with nothing to count shows only minutes", () => {
  const counted = makeView(facts({ count: { unit: "문단", done: 12, total: 34 }, doing: "narration" }), AT);
  assert.equal(counted.title, "1/5 음성 만드는 중 · 35%");
  assert.equal(counted.line, "34문단 중 12문단 완료 · 9분째 · 17분쯤 남았어요");
  assert.equal(counted.rows[0].note, "12/34문단 · 오후 6:52쯤 끝");
  assert.match(counted.due, /^미리보기 예상 오후 7:/);
  const checking = makeView(facts({ passed: 25, left: 1, doing: "voice check" }), AT);
  assert.doesNotMatch(JSON.stringify(checking), /%/); assert.equal(checking.count, null);
  assert.match(checking.line, /발음 · 쉼을 확인하는 중 · 25분째 · 1분쯤/);
});

test("a late step's time is counted again and said; a finished step keeps its real time; a stop promises none", () => {
  const late = makeView(facts({ passed: 40, left: 6 }), AT);
  assert.equal(late.late, true); assert.match(late.rows[0].note, /오후 6:41쯤 끝/);
  assert.equal(makeView(facts({}), AT).late, false);
  const later = makeView(facts({ stepNo: 3, run: { ...voice, stage: "clips_pending" }, typical: 3, left: 2, passed: 1, took: { words_pending: 1500, storyboard: 400, prep_pending: 60 } }), AT);
  assert.deepEqual(later.rows.map((row) => row.state), ["done", "done", "now", "next", "next"]);
  assert.equal(later.rows[0].note, "25분 걸렸어요"); assert.equal(later.rows[1].note, "7분 걸렸어요");
  const review = makeView(facts({ stepNo: 3, turn: "person", run: { ...voice, stage: "clips_review" }, took: { prep_pending: 60, clips_pending: 120 }, who: "담당자" }), AT);
  assert.equal(review.rows[2].note, "3분 걸렸어요 · 담당자 차례예요"); assert.equal(review.due, "");
  const stopped = makeView(facts({ turn: "stopped" }), AT);
  assert.equal(stopped.rows[0].note, "멈춤"); assert.equal(stopped.due, ""); assert.equal(stopped.line, "");
  assert.ok(makeView(facts({ stepNo: 5, turn: "finished", run: { ...voice, stage: "final_ready" }, took: { final_pending: 95 } }), AT).rows.every((row) => row.state === "done"));
});

test("minutes left: the counted part's own pace and what surely comes after it", () => {
  assert.ok(minutesLeft(voice, 26, 5, { step: "narration", left: 8 }) > 8 + 5, "checks, second reading and subtitles come after the paragraphs");
  assert.equal(minutesLeft({ ...voice, stage: "clips_pending" }, 3, 1), 2);
  assert.equal(minutesLeft({ ...voice, stage: "clips_pending" }, 3, 30), 1, "never zero or less");
  assert.equal(storyboardMinutes({ renderer: "r16" }), 7); assert.equal(storyboardMinutes({ renderer: "r16", storyboard: {} }), 5);
});

test("each step's real time is kept as it ends; a sentence fixed later leaves the voice's own time", () => {
  const source = read("lib/server/myin-run.ts"), from = source.indexOf("function justTook"), body = source.slice(from, source.indexOf("async function save(service"));
  const justTook = new Function("startedAt", `${ts.transpileModule(body, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText}; return justTook;`)((run) => run.voiceSince ?? run.lease?.startedAt ?? null);
  const ago = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString(), row = (stage, metadata, status = "in_progress") => ({ stage, status, metadata });
  assert.deepEqual(justTook(row("clips_pending", { lease: { startedAt: ago(2) } }), "clips_review"), { clips_pending: 120 });
  assert.deepEqual(justTook(row("words_pending", { words: {}, voiceSince: ago(20), lease: { startedAt: ago(4) } }), "words_ready"), { words_pending: 1200 }, "both readings");
  assert.deepEqual(justTook(row("words_pending", { words: {}, lease: { startedAt: ago(4) } }), "clips_review"), {});
  assert.deepEqual(justTook(row("prep_pending", { clipsReview: {}, lease: { startedAt: ago(1) } }), "prep_ready"), { prep_again: 60 });
  assert.deepEqual(justTook(row("clips_pending", { lease: { startedAt: ago(2) } }), "clips_pending"), {}, "a stop or a retry of the same step is not its time");
});

test("the render PC sends how much is really finished, with minutes left at its own pace, only while that step goes on", async () => {
  const { countLine, jobNow } = await import("../tools/youtube-media-worker.mjs");
  const job = { runId: "r", step: "narration", count: { step: "narration", unit: "문단", total: 34, done: () => 12, kept: 2, from: 0 } };
  assert.deepEqual(jobNow(job, 5 * 60_000), { runId: "r", step: "narration", unit: "문단", total: 34, done: 12, left: 11 }, "10 paragraphs in 5 minutes, 22 to go");
  assert.deepEqual(jobNow({ ...job, step: "voice check" }, 0), { runId: "r", step: "voice check" });
  assert.deepEqual(jobNow({ ...job, count: { ...job.count, done: () => 2 } }, 60_000), { runId: "r", step: "narration", unit: "문단", total: 34, done: 2 }, "kept paragraphs say nothing about the pace");
  assert.equal(jobNow(null), null);
  assert.doesNotThrow(() => countLine("r16 180초 / 545초 · 찍은 프레임 5400 · 678s 지남"), "nothing at work");
});
