import assert from "node:assert/strict";
import test from "node:test";
import { emptyInbox, applyInboxChange } from "../lib/youtube-process/inbox.ts";
import { errorRows, resultInbox } from "../lib/youtube-process/result-inbox.ts";
import { overviewRows, overviewCounts } from "../lib/youtube-process/overview.ts";
import { newProjectMeta } from "../lib/youtube-process/project.ts";

const now = Date.parse("2026-06-01T05:00:00Z");
const ago = minutes => new Date(now - minutes * 60_000).toISOString();
const { yp } = newProjectMeta({ type: "anim", target: "직장인", note: "", refs: [] }, ago(900));
yp.stage = "make";
const project = { id: "film", title: "영상", assigneeId: "editor", ownerId: "writer", yp };
const job = Object.freeze({ sourceId: "film", id: "first", ownerId: "writer", task: "기획표", taskKey: "storyboard",
  requestedAt: ago(60), status: "done", doneAt: ago(50), report: { conclusion: "검토" } });
const board = (id = "writer", jobs = [job], threads = []) =>
  overviewRows([project], jobs, { id, canConfirm: true }, now, threads).rows;
const auto = { ...emptyInbox(), automatic: true };
const archived = applyInboxChange(emptyInbox(), { version: 0, hide: [job.id] });
const proof = { reasons: { first: "기획표 확정" }, errors: {} };

test("personal dismissal keeps the report available to its editor without touching the job", () => {
  const original = board(), before = structuredClone(original);
  const { rows, archive } = resultInbox(original, { inbox: archived });
  assert.equal(overviewCounts(rows).result, 0);
  assert.equal(archive[0].row.job.id, job.id);
  assert.equal(rows[0].pastJobs[0].id, job.id);
  assert.deepEqual(original, before);
  assert.equal(overviewCounts(resultInbox(board("editor"), { inbox: emptyInbox() }).rows).result, 1);
  assert.deepEqual(resultInbox(board("other"), { inbox: archived }).archive, []);
});

test("automatic cleanup requires exact evidence, preference and current ownership, with a restore exception", () => {
  for (const view of [{ inbox: auto }, { inbox: auto, progress: null }, { inbox: null, progress: proof },
    { inbox: emptyInbox(), progress: proof }, { inbox: auto, progress: { reasons: {}, errors: {} } }])
    assert.equal(overviewCounts(resultInbox(board(), view).rows).result, 1);
  assert.equal(resultInbox(board(), { inbox: auto, progress: proof }).archive[0].reason, "기획표 확정");
  const restored = applyInboxChange(auto, { version: 0, restore: [job.id] });
  assert.equal(overviewCounts(resultInbox(board(), { inbox: restored, progress: proof }).rows).result, 1);
});

test("a personal receipt cannot swallow a newer report, a draft or a pending decision", () => {
  const newer = { ...job, id: "second", requestedAt: ago(20), doneAt: ago(10) };
  const threads = ["arrived", "review"].map(status => ({ id: status, ownerId: "writer", title: "글", status, updatedAt: ago(5) }));
  const { rows, archive } = resultInbox(board("writer", [job, newer], threads), { inbox: { ...archived, automatic: true }, progress: proof });
  assert.equal(archive.length, 0);
  assert.equal(overviewCounts(rows).result, 2);
  assert.equal(overviewCounts(rows).decide, 1);
  assert.equal(rows.find(r => r.id === "film").job.id, newer.id);
});

test("work errors remain visible separately with an active, archived or absent result", () => {
  const progress = { ...proof, errors: { film: "영상 제작 오류" } };
  const failed = { ...job, id: "failed", task: "장면", taskKey: "scene-notes", status: "blocked", requestedAt: ago(70) };
  for (const inbox of [emptyInbox(), archived, auto]) {
    const { rows } = resultInbox(board("writer", [job, failed]), { inbox, progress });
    assert.deepEqual(errorRows(rows)[0].failures, ["장면", "영상 제작 오류"]);
    assert.equal(overviewCounts(rows).result, inbox === archived || inbox === auto ? 0 : 1);
    if (rows[0].state === "blocked") assert.equal(rows[0].job, undefined);
    assert.equal(errorRows(resultInbox(board("writer", []), { inbox, progress }).rows).length, 1);
  }
});
