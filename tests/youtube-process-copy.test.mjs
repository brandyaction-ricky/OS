import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import * as copyRules from "../lib/youtube-process/copy.ts";
import { COPIED_STAGES, copiedMake, copiedMeta, heldThumbs, thumbFiles, withFiles } from "../lib/youtube-process/copy.ts";
import { emptyGates, newProjectMeta } from "../lib/youtube-process/project.ts";
import { emptyStage } from "../lib/youtube-process/stages.ts";

// 영상 복제 (owner decision 2026-10-28, 「같은 단계 그대로」).
test("a copy keeps its step up to 제작, the 주제 · 기획안 컨펌, and leaves everything after the video", () => {
  const yp = newProjectMeta({ type: "anim", target: "t", note: "", refs: [] }, "2026-10-20T00:00:00Z").yp;
  const ok = { state: "ok", round: 1, at: "2026-10-21T00:00:00Z", by: "u1" };
  const before = { ...yp, stage: "outline", gates: { ...emptyGates(), topic: ok, draft: ok } };
  const copy = copiedMeta(before, "2026-10-28T00:00:00Z");
  assert.equal(copy.stage, "outline", "the same step");
  assert.deepEqual([copy.gates.topic, copy.gates.draft], [ok, ok], "주제 · 기획안 컨펌 come along");
  assert.equal(copy.contentUpdatedAt, "2026-10-28T00:00:00Z");
  for (const stage of ["review", "upload", "shorts", "done"]) {
    const later = copiedMeta({ ...before, stage, gates: { ...before.gates, review: ok, shorts: ok }, shortsLog: [{ at: "x" }], shortsConfirmed: { at: "x", by: "u", clips: {} } }, "2026-10-28T00:00:00Z");
    assert.equal(later.stage, "make", `${stage}: the video is made again, so the copy starts at 제작`);
    assert.deepEqual([later.gates.review, later.gates.shorts], [emptyGates().review, emptyGates().shorts], "최종 검토 · 쇼츠 컨펌 start over");
    assert.equal("shortsLog" in later || "shortsConfirmed" in later, false);
  }
  assert.deepEqual([...COPIED_STAGES], ["plan", "outline", "make", "shortScript"]);
});

test("a copy's 제작 keeps the schedule and thumbnails, not the uploaded video or its production status", () => {
  const make = { ...emptyStage("make", "anim"), editDue: "2026-11-01", status: "done", statusAt: { done: "x" }, log: [{ at: "x", by: "u", from: "a", to: "b", why: "" }],
    finals: [{ v: 1 }], thumbs: { A: { path: "p", at: "x", name: "a.png" } } };
  const copy = copiedMake(make);
  assert.deepEqual([copy.status, copy.statusAt, copy.log, copy.finals], ["prep", {}, [], []]);
  assert.equal(copy.editDue, "2026-11-01");
  assert.deepEqual(copy.thumbs, make.thumbs);
});

// 복사본 썸네일 (대표 2026-12-23): a copied video showed no thumbnail, because its records named the original's files.
const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222", C = "33333333-3333-4333-8333-333333333333";
const file = (owner, kind, n, ext = "png") => `youtube/${owner}/${kind}/${String(n).repeat(8)}-0000-4000-8000-000000000000.${ext}`;

test("a copy takes its thumbnail files along: the slots, their edits and the candidates name the copied files", () => {
  const plan = { thumbs: [{ id: "a", mode: "img", path: file(A, "plan_thumb", 1) }, { id: "b", mode: "text" }], note: `다른 영상 ${file(C, "thumb", 9)}` };
  const make = { thumbs: { A: { path: file(A, "thumb", 2, "jpg"), at: "x", name: "A", edit: { candidate: "c1", image: file(A, "plan_thumb", 3) } } } };
  const lab = { candidates: [{ id: "c1", path: file(A, "thumb_cand", 4) }], feed: [] };
  const files = thumbFiles(A, heldThumbs(plan, make), [plan, make, lab]);
  assert.deepEqual(files, [file(A, "plan_thumb", 1), file(A, "thumb", 2, "jpg"), file(A, "plan_thumb", 3), file(A, "thumb_cand", 4)], "another video's file named in a note is not taken");
  const moved = new Map(files.map(path => [path, path.replace(A, B)]));
  assert.deepEqual(heldThumbs(withFiles(plan, moved), withFiles(make, moved)), [file(B, "plan_thumb", 1), file(B, "thumb", 2, "jpg")]);
  assert.equal(withFiles(make, moved).thumbs.A.edit.image, file(B, "plan_thumb", 3));
  assert.equal(withFiles(lab, moved).candidates[0].path, file(B, "thumb_cand", 4));
  assert.equal(make.thumbs.A.path, file(A, "thumb", 2, "jpg"), "the original is not touched");
});

test("a copy of an older copy takes the first original's files, and a file that could not be copied keeps its address", () => {
  const plan = { thumbs: [{ id: "a", mode: "img", path: file(A, "plan_thumb", 1) }] }, make = { thumbs: { A: { path: file(A, "thumb", 2), at: "x", name: "A" } } };
  assert.deepEqual(thumbFiles(B, heldThumbs(plan, make), [plan, make]), [file(A, "plan_thumb", 1), file(A, "thumb", 2)]);
  assert.deepEqual(heldThumbs(withFiles(plan, new Map([[file(A, "plan_thumb", 1), file(C, "plan_thumb", 1)]])), withFiles(make, new Map())), [file(C, "plan_thumb", 1), file(A, "thumb", 2)]);
});

test("an older copy opens and saves the thumbnails it already holds, and no other video's", async () => {
  const stages = await readFile(new URL("../lib/server/youtube-process-stages.ts", import.meta.url), "utf8");
  assert.match(stages, /heldThumbs\(plan\.data, make\.data\)\.includes\(path\)\) throw/, "opening");
  assert.match(stages, /!current\.thumbs\.some\(held => held\.path === thumb\.path\)\) throw/, "saving the 기획안");
});

test("영상 복제 copies the files first, then writes records that name them; one that fails keeps the original's file", async () => {
  const source = await readFile(new URL("../lib/server/youtube-process-copy.ts", import.meta.url), "utf8"), copied = [], written = {}, labs = [];
  const thumbs = { A: { path: file(A, "thumb", 2), at: "x", name: "A" }, B: { path: file(A, "thumb", 5), at: "x", name: "B" } };
  const lab = { candidates: [{ id: "c1", path: file(A, "thumb_cand", 4) }], feed: [] };
  const stage = data => ({ id: "row", version: 1, data });
  const parts = {
    "node:crypto": { randomUUID: () => `copy-${copied.length}` },
    "@/lib/youtube-process/copy": copyRules,
    "@/lib/youtube-process/project": { projectName: project => project.title },
    "@/lib/supabase/server": { createServiceSupabase: () => ({ storage: { from: () => ({ copy: async (from, to) => { copied.push([from, to]); return { error: from === thumbs.B.path ? new Error("gone") : null }; } }) } }) },
    "./youtube-process": { getYoutubeProject: async () => ({ id: A, title: "영상", assigneeId: null, yp: { stage: "make", gates: { topic: {}, draft: {} } } }), insertProject: async (_actor, title, _pd, meta) => ({ id: B, title, ownerId: "u", yp: meta.yp }) },
    "./youtube-process-stages": { readStages: async () => ({ plan: stage({ thumbs: [{ id: "a", mode: "img", path: file(A, "plan_thumb", 1) }] }), outline: stage({ script: "원고" }), make: stage({ thumbs, finals: [{ v: 1 }] }), shortScript: { id: null } }),
      writeStage: async (_db, _id, _team, copy, kind, _at, data) => { written[kind] = { id: copy.id, data }; } },
    "./youtube-thumbs": { readLab: async () => ({ lab }), changeLab: async (_db, project, change) => { labs.push([project.id, change({ candidates: [], feed: [] })]); } },
  };
  const made = { exports: {} };
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports: made.exports, module: made, require: name => parts[name], console: { error() {} }, Map, Promise });
  const copy = await made.exports.copyYoutubeProject({ id: "u", team: "", supabase: {} }, A);
  assert.equal(copy.title, "영상 (복사본)");
  assert.equal(copied.length, 4);
  assert.ok(copied.every(([from, to]) => from.startsWith(`youtube/${A}/`) && to.startsWith(`youtube/${B}/`) && from.split("/")[2] === to.split("/")[2] && to.endsWith(".png")));
  const to = from => copied.find(row => row[0] === from)[1];
  assert.equal(written.plan.data.thumbs[0].path, to(file(A, "plan_thumb", 1)));
  assert.deepEqual([written.make.data.thumbs.A.path, written.make.data.thumbs.B.path], [to(thumbs.A.path), thumbs.B.path]);
  assert.equal(written.make.data.finals.length, 0);
  assert.equal(written.outline.data.script, "원고");
  assert.deepEqual([labs[0][0], labs[0][1].candidates[0].path], [B, to(file(A, "thumb_cand", 4))]);
});
