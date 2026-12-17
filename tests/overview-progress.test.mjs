import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { overviewProgress } from "../lib/server/overview-progress.ts";
import { progressForOverview } from "../lib/youtube-process/overview-progress.ts";

const at = n => new Date(1_700_000_000_000 + n * 1000).toISOString();
const project = (id = "p", stage = "make") => ({ id, ownerId: "owner", assigneeId: "editor", yp: { stage, topic: { type: "anim" } } });
const job = { id: "work", sourceId: "p", ownerId: "owner", taskKey: "storyboard", myinRunId: "run", status: "done", report: {}, requestedAt: at(1), doneAt: at(4) };
const run = { id: "run", parent_id: "p", boardAt: at(2), decision: "confirmed", reviewAt: at(3), status: "done", stage: "clips_review" };
const evaluate = (production, item = job, upload, outline) => progressForOverview([project()], [item], {
  runs: new Map([["p", production]]), uploads: new Map([["p", upload]]), outlines: new Map([["p", outline]]),
});

test("an automatic confirmation can precede the report and coexist with a later blocked render", () => {
  const failed = { ...run, stage: "final_pending", status: "blocked", errorCode: "ENOENT" };
  assert.deepEqual(evaluate(failed), { reasons: { work: "기획표 확정" }, errors: { p: "최종 영상 생성 오류 · 파일이나 경로를 찾지 못함 (ENOENT)" } });
  assert.equal(evaluate({ ...failed, errorCode: "private path" }).errors.p, "최종 영상 생성 오류");
  assert.deepEqual(evaluate({ ...failed, status: "backlog" }).errors, {});
  assert.deepEqual(evaluate({ ...run, status: "backlog", stage: "storyboard_review", photos: "failed" }).errors, { p: "AI 사진 생성 오류" });
  assert.deepEqual(evaluate({ ...run, redraw: "failed" }).errors, { p: "장면 다시 그리기 오류" });
});

test("a matching board must postdate the request and still be confirmed or have a full final", () => {
  for (const change of [{ id: "later-run" }, { boardAt: at(0) }, { reviewAt: at(1) }, { decision: "revise" },
    { status: "cancelled" }, { boardAt: null }, { reviewAt: "bad time" }])
    assert.deepEqual(evaluate({ ...run, ...change }).reasons, {});
  const final = { ...run, decision: null, stage: "final_ready", finalAt: at(8) };
  assert.deepEqual(evaluate(final).reasons, { work: "최종 영상 생성 완료" });
  for (const change of [{ quick: "true" }, { finalAt: at(1) }, { decision: "revise" }, { status: "blocked" }])
    assert.deepEqual(evaluate({ ...final, ...change }).reasons, {});
  assert.deepEqual(evaluate({ ...run, boardAt: at(6), reviewAt: at(7) }).reasons, { work: "후속 기획표 확정" });
});

test("notes, new requests and incomplete or closed work are never settled by a previous final", () => {
  const final = { ...run, stage: "final_ready", finalAt: at(8) };
  for (const change of [{ taskKey: "scene-notes" }, { taskKey: "script-notes" }, { taskKey: "thumbs" },
    { myinRunId: null }, { sourceId: "other" }, { requestedAt: at(3) }, { doneAt: null }, { report: null },
    { closedAt: at(9) }, { status: "blocked" }, { status: "active" }])
    assert.deepEqual(evaluate(final, { ...job, ...change }).reasons, {});
});

test("each downstream receipt needs the exact job, output and chronology", () => {
  const upload = { jobId: job.id, status: "done", videoId: "v", at: at(7) };
  const kit = { ...job, taskKey: "kit" };
  assert.deepEqual(evaluate(run, kit, upload).reasons, { work: "유튜브 업로드 완료" });
  for (const change of [{ jobId: "other" }, { at: at(1) }, { status: "failed" }, { videoId: null }])
    assert.deepEqual(evaluate(run, kit, { ...upload, ...change }).reasons, {});
  const outline = { id: "doc", version: 2, scriptJob: job.id, viewpointJob: "view", confirmedAt: at(8) };
  const scripted = { ...run, scriptId: "doc", scriptVersion: "2", wordsAt: at(6) };
  const script = { ...job, taskKey: "script" };
  assert.deepEqual(evaluate(scripted, script, null, outline).reasons, { work: "해당 원고로 자막 생성 완료" });
  assert.deepEqual(evaluate({ ...scripted, scriptVersion: "1" }, script, null, outline).reasons, {});
  assert.deepEqual(evaluate(run, { ...job, taskKey: "viewpoint", id: "view" }, null, outline).reasons, { view: "관점 확인 완료" });
});

function actor(read) {
  return { ownerId: "owner", supabase: createClient("https://demo.invalid", "local", {
    auth: { persistSession: false }, global: { fetch: async (url, init) => {
      assert.equal(init.method, "GET");
      const query = new URL(url).searchParams;
      assert.equal(query.get("archived_at"), "is.null");
      assert.equal(query.get("order"), "created_at.desc,id.asc");
      assert.doesNotMatch(query.get("select"), /\*|(^|,)metadata(,|$)|path|title|files|report/i);
      return read(query, query.get("parent_id").slice(4, -1).split(","));
    } },
  }) };
}

test("reads only visible active projects, returns only my receipts and does not revive historical errors", async () => {
  const calls = [];
  const user = actor((query, ids) => {
    calls.push(ids);
    assert.equal(query.get("metadata->>kind"), "eq.youtube_myin_v13");
    const old = { ...run, id: "old", status: "blocked" };
    if (ids.includes("p")) return Response.json([run, ...Array(Number(query.get("limit")) - 1).fill(old)]);
    return Response.json([{ ...run, parent_id: "q", id: "second-run", status: "blocked" }]);
  });
  const other = { ...job, id: "private", ownerId: "other", sourceId: "q", myinRunId: "second-run" };
  const result = await overviewProgress(user, [project(), project("q"), project("finished", "done")],
    [job, other, { ...job, sourceId: "missing", taskKey: "script" }]);
  assert.deepEqual(calls, [["p", "q"], ["q"]]);
  assert.deepEqual(result, { reasons: { work: "기획표 확정" }, errors: { q: "영상 제작 오류" } });
});

test("batch requests stay bounded, include upload errors and propagate a failed read", async () => {
  const sizes = [];
  const user = actor((query, ids) => {
    if (query.get("record_type") === "eq.content_package") {
      assert.deepEqual(ids, ["upload"]);
      return Response.json([{ parent_id: "upload", status: "failed" }]);
    }
    sizes.push(ids.length);
    return Response.json([]);
  });
  const projects = Array.from({ length: 60 }, (_, i) => project("p" + i));
  const result = await overviewProgress(user, [...projects, project("upload", "upload")], []);
  assert.deepEqual(result.errors, { upload: "유튜브 업로드 오류" });
  assert.deepEqual(sizes, [60, 1]);
  const denied = actor(() => Response.json({ message: "private" }, { status: 403 }));
  await assert.rejects(overviewProgress(denied, [project()], []), /제작 진행 상황/);
});
