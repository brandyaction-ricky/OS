import assert from "node:assert/strict";
import test from "node:test";
import { stopViews } from "../lib/stopped-jobs.ts";
import { buildPersonalWork } from "../lib/personal-work.ts";
const gates = { topic: { state: "none", round: 0 }, draft: { state: "none", round: 0 }, review: { state: "none", round: 0 }, shorts: { state: "none", round: 0 } };
const video = (id, stage = "make", fields = {}) => ({ id, title: `영상 ${id}`, archived_at: null, yp: { stage, gates, topic: { type: "longform" }, ...fields } });
const run = (id, fields = {}) => ({ id, parent_id: "v", created_at: "2026-11-30T10:00:00Z", kind: "youtube_myin_v13", task: null, itemId: null, title: `${id} · v13 음성·받아쓰기`,
  stage: "final_pending", requestedAt: null, requestedStage: null, failReason: null, errorCode: "ENOENT", ...fields });
const staff = (id, fields = {}) => run(id, { kind: "youtube_staff_ai_v1", task: "storyboard", stage: "failed", errorCode: null, failReason: "이유", requestedAt: "2026-11-30T10:00:00Z", ...fields });
const one = (job, attempts = [], contents = [video("v")]) => stopViews([job], attempts, contents).get(job.id);

test("a stop that still needs someone says which step, why, and opens that video", () => {
  assert.deepEqual(one(run("a")), { title: "영상 v · 최종 영상 생성", reason: "영상 만드는 컴퓨터가 필요한 파일을 찾지 못했어요.", href: "/content/make?project=v" });
  assert.match(one(staff("b", { failReason: "형식을 맞추지 못했어요: assets.0.url Invalid url" })).reason, /^AI가 결과를 정해진 형식으로/);
  // 쇼츠 · 칼럼 may be asked for while the video is still at 업로드.
  assert.equal(one(staff("c", { task: "column" }), [], [video("v", "upload")]).href, "/content/shorts?project=v");
});
test("the same work asked again is past; other work, another video and an older attempt are not", () => {
  const later = { id: "n", parent_id: "v", created_at: "2026-11-30T12:00:00Z", kind: "youtube_myin_v13", task: null, itemId: null };
  assert.equal(one(run("a"), [later]), null);
  for (const other of [{ kind: "youtube_staff_ai_v1", task: "storyboard" }, { parent_id: "w" }, { created_at: "2026-11-30T09:00:00Z" }]) assert.ok(one(run("a"), [{ ...later, ...other }]));
  // Stopped twice: the newer stop is the one that shows.
  const both = stopViews([run("a"), run("b", { created_at: "2026-11-30T12:00:00Z" })], [], [video("v")]);
  assert.equal(both.get("a"), null); assert.ok(both.get("b"));
});
test("moved-on, trashed, test and person-ended work is past", () => {
  assert.equal(one(staff("a", { task: "plan" })), null, "the video is past its plan");
  assert.equal(one(run("a"), [], [video("v", "done")]), null);
  assert.equal(one(run("a"), [], [{ ...video("v"), archived_at: "2026-12-01" }]), null);
  assert.equal(one(run("a"), [], []), null, "its content is gone");
  assert.equal(one(run("a"), [], [video("v", "make", { isTest: true })]), null);
  assert.equal(one(run("a", { title: "[QA확인] 강점 진단 광고" })), null);
  for (const errorCode of ["MYIN_CANCELLED", "MYIN_MANUAL_FINAL"]) assert.equal(one(run("a", { errorCode })), null);
});
test("a stopped job outside the video steps stays until it is asked again", () => {
  const job = run("a", { parent_id: null, kind: null, title: "카드 만들기", errorCode: null });
  assert.equal(one(job, [], []).title, "카드 만들기");
});
test("홈 counts only what still needs someone, and keeps the past ones in 남긴 요청", () => {
  const record = id => ({ id, record_type: "ai_job", title: id, status: "blocked", metadata: {}, archived_at: null, assignee_id: null, created_by: "me", due_date: null, updated_at: "2026-12-01", description: "" });
  const { requested } = buildPersonalWork([record("a"), record("b"), record("c")], [], "me", false, new Map([["a", null], ["b", { title: "새 제목", reason: "이유", href: "/x" }]]));
  assert.deepEqual(requested.map(x => [x.title, x.status, x.nextAction]), [["a", "지난 일", ""], ["새 제목", "막힘", "이유"], ["c", "막힘", ""]]);
  assert.equal(requested[1].href, "/x");
});
