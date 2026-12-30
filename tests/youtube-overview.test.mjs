import assert from "node:assert/strict";
import test from "node:test";
import { changedRows, channelDay, channelNext, decisionsToday, homeCounts, mapBranches, overviewCounts, overviewRows } from "../lib/youtube-process/overview.ts";
import { newProjectMeta } from "../lib/youtube-process/project.ts";

const NOW = Date.parse("2026-10-31T03:00:00Z");
const ago = minutes => new Date(NOW - minutes * 60_000).toISOString();
function project(id, kind, stage, extra = {}) {
  const { yp } = newProjectMeta({ type: kind, target: "직장인", note: "", refs: [], ...(extra.purpose ? { purpose: extra.purpose } : {}) }, ago(600));
  yp.stage = stage;
  Object.assign(yp.gates, extra.gates ?? {});
  return { id, version: 1, title: `영상 ${id}`, assigneeId: extra.assigneeId ?? "pd", ownerId: "pd", updatedAt: ago(60), yp };
}
const waiting = gate => ({ [gate]: { state: "wait", round: 1, requestedAt: ago(130) } });

// 한눈에 보기 (리키 관제실 시안 P1, 2026-10-31): one list of open work, grouped by what it needs now.
test("an undirected request is every approver's turn, never a non-approver's; blocked work stays separate", () => {
  const projects = [
    project("a", "live", "topic", { gates: waiting("topic") }),
    project("b", "live", "outline"),
    project("c", "short", "make", { purpose: "ad" }),
    project("d", "card", "review", { gates: waiting("review"), assigneeId: "me" }),
    project("e", "anim", "draft", { gates: { draft: { state: "hold", round: 1, reason: "다음 달로" } } }),
    project("f", "live", "done"),
  ];
  const jobs = [
    { sourceId: "b", task: "원고", status: "active", requestedAt: ago(9), claimedAt: ago(4), failReason: null },
    { sourceId: "c", task: "숏폼 장면", status: "blocked", requestedAt: ago(50), claimedAt: ago(48), failReason: "주소를 열지 못했어요" },
  ];
  const staff = overviewRows(projects, jobs, { id: "me", canConfirm: false }, NOW);
  assert.equal(staff.done, 1);
  assert.deepEqual(staff.rows.map(row => [row.id, row.state]), [["b", "ai"], ["c", "blocked"], ["a", "wait"], ["d", "wait"], ["e", "wait"]]);
  assert.equal(staff.rows.find(row => row.id === "b").now, "원고 · 4분째");
  assert.equal(staff.rows.find(row => row.id === "c").channel, "ad");
  assert.equal(staff.rows.find(row => row.id === "a").now, "주제 컨펌 대기 · 2시간째");
  assert.equal(staff.rows.find(row => row.id === "d").stage, "3/4 · 최종 검토");
  const approver = overviewRows(projects, jobs, { id: "boss", canConfirm: true }, NOW);
  assert.deepEqual(approver.rows.filter(row => row.state === "decide").map(row => row.id), ["a", "d"]);
  assert.deepEqual(overviewCounts(approver.rows), { decide: 2, result: 0, ai: 1, todo: 2, by: { longform: { decide: 1, result: 0, ai: 1 }, card: { decide: 1, result: 0, ai: 0 } } });
  assert.deepEqual(approver.rows.filter(row => row.state === "wait").map(row => row.id), ["e"]);
});

test("the named recipient takes precedence over the PD, creator and other approvers", () => {
  const ask = project("ask", "anim", "topic", { gates: waiting("topic"), assigneeId: "producer" });
  ask.yp.gates.topic.requestedTo = "reviewer";
  ask.yp.gates.topic.requestedAt = ago(30 * 1440);
  const view = (id, canConfirm = true) => overviewRows([ask], [], { id, canConfirm }, NOW).rows;
  assert.equal(view("reviewer")[0].state, "decide");
  assert.equal(view("reviewer")[0].overdue, true);
  for (const id of ["pd", "producer", "another", ""]) assert.equal(view(id)[0].state, "wait");
  assert.equal(view("reviewer", false)[0].state, "wait");
  assert.equal(overviewCounts(view("another")).decide, 0);
  delete ask.yp.gates.topic.requestedTo;
  assert.equal(view("producer", false)[0].state, "wait");
  assert.equal(view("producer")[0].state, "decide");
  assert.equal(view("pd")[0].state, "decide");
  ask.assigneeId = null;
  assert.equal(view("pd", false)[0].state, "wait");
  assert.equal(view("pd")[0].state, "decide");
});

test("only my active Threads decisions count; samples are opt-in and failures stay visible", () => {
  const item = (id, status, extra = {}) => ({ id, ownerId: "me", title: id, status, updatedAt: ago(3), ...extra });
  const threads = [item("own", "review"), item("fresh", "arrived"), item("team", "review", { ownerId: "other" }),
    item("gone", "deleted"), item("paused", "cancelled"), item("sample", "arrived", { title: "[Aside 시범·발행 금지] 샘플" }),
    item("test", "review", { isTest: true }), item("failed", "blocked")];
  const view = include => overviewRows([], [], { id: "me", canConfirm: true }, NOW, threads, include).rows;
  const rows = view(false);
  assert.deepEqual(rows.filter(r => r.state === "decide").map(r => r.id), ["own"]);
  assert.deepEqual(rows.filter(r => r.state === "result").map(r => r.id), ["fresh"]);
  assert.deepEqual(overviewCounts(rows), { decide: 1, result: 1, ai: 0, todo: 3, by: { threads: { decide: 1, result: 1, ai: 0 } } });
  assert.equal(rows.find(r => r.id === "failed").state, "blocked");
  assert.equal(overviewCounts(view(true)).decide, 2);
  assert.equal(overviewCounts(view(true)).result, 2);
  assert.ok(view(true).every(r => !["team", "gone", "paused"].includes(r.id)));
});

test("a shared Threads post waits for a reviewer when its owner cannot approve it", () => {
  const posts = ["review", "arrived"].map(status => ({ id: status, status, title: status, ownerId: "me", updatedAt: ago(30), canReview: false }));
  const view = posts => overviewRows([], [], { id: "me", canConfirm: true }, NOW, posts).rows;
  const rows = view(posts);
  assert.deepEqual(rows.map(r => [r.id, r.state, r.href]), [
    ["arrived", "result", "/automation/threads?sel=arrived"],
    ["review", "wait", "/automation/threads?sel=review"],
  ]);
  assert.equal(overviewCounts(rows).decide, 0);
  assert.equal(view([{ ...posts[0], canReview: true }])[0].state, "decide");
  assert.deepEqual(view([{ ...posts[0], canReview: true, ownerId: "other" }]), []);
});

test("test and copy titles are opt-in for personal results while current failures stay visible", () => {
  const projects = ["[QA] 영상", "[원고 시험] 영상", "영상 (복사본)", "정식 영상", "보고서 없음", "[시험] 실패"].map((title, id) =>
    ({ ...project(String(id), "live", "outline"), title }));
  const jobs = projects.map(p => ({ id: "j" + p.id, sourceId: p.id, task: "원고", requestedAt: ago(7), doneAt: ago(2),
    status: p.id === "5" ? "blocked" : "done", report: p.id === "4" ? null : { conclusion: "확인", did: [], evidence: [] } }));
  const view = include => overviewRows(projects, jobs, { id: "pd", canConfirm: false }, NOW, [], include).rows;
  assert.deepEqual(view(false).filter(r => r.state === "result").map(r => r.id), ["3"]);
  assert.equal(view(false).find(r => r.id === "5").state, "blocked");
  assert.equal(overviewCounts(view(true)).result, 4);
  assert.equal(overviewCounts(view(true)).decide, 0);
});

test("right-hand decision history filters by actual decider, whereas map history stays team-wide", () => {
  const projects = ["me", "other", undefined].map((decidedBy, i) =>
    project(String(i), "live", "draft", { gates: { topic: { state: "ok", decidedBy, decidedAt: ago(10) } } }));
  assert.equal(decisionsToday(projects, NOW).length, 3);
  assert.deepEqual(decisionsToday(projects, NOW, 0, false, "me").map(d => d.title), ["영상 0"]);
  assert.deepEqual(decisionsToday(projects, NOW, 0, false, ""), []);
});

test("people's steps say what comes next, and a 수정 요청 shows the 대표's words", () => {
  const fix = project("g", "live", "draft", { gates: { draft: { state: "changes", round: 1, fields: [], memo: "제목을 짧게" } } });
  const rows = overviewRows([project("h", "live", "make"), fix], [], { id: "me", canConfirm: false }, NOW).rows;
  assert.equal(rows.find(row => row.id === "h").now, "다음: 영상 만들기");
  assert.match(rows.find(row => row.id === "g").now, /대표 수정 요청 · 제목을 짧게/);
  assert.ok(rows.every(row => row.state === "human"));
});

test("Threads posts join the list by status, and published ones only count as done", () => {
  const { rows, done } = overviewRows([], [], { id: "me", canConfirm: false }, NOW, [
    { id: "t1", ownerId: "me", title: "글 하나", status: "review", updatedAt: ago(20) },
    { id: "t2", ownerId: "me", title: "", status: "draft", updatedAt: ago(10) },
    { id: "t3", ownerId: "me", title: "올린 글", status: "published", updatedAt: ago(5) },
  ]);
  assert.equal(done, 1);
  assert.deepEqual(rows.map(row => [row.id, row.state, row.href]), [["t1", "decide", "/automation/review?sel=t1"], ["t2", "human", "/automation/threads?sel=t2"]]);
  assert.equal(rows[1].title, "제목 없는 글");
});

test("오늘 내린 결정 lists today's decisions (Korean day), newest first", () => {
  const today = project("i", "live", "draft", { gates: { topic: { state: "ok", round: 1, decidedAt: ago(30), self: true } } });
  const yesterday = project("j", "live", "draft", { gates: { topic: { state: "ok", round: 1, decidedAt: ago(60 * 20) } } });
  const held = project("k", "short", "topic", { gates: { topic: { state: "hold", round: 1, decidedAt: ago(10), reason: "보류" } } });
  assert.deepEqual(decisionsToday([today, yesterday, held], NOW).map(item => item.what), ["주제 확정 → 보류", "주제 컨펌 → 컨펌 (PD)"]);
});

// 시안 P2 결론 먼저: a result that came with a report waits on whoever sent the job or the PD, until taken or moved past.
test("an AI report is delivered to the sender or PD and drops out once the video moves on", () => {
  const report = { conclusion: "제목 후보 3개, A가 공식에 가장 가까워요", did: ["참고 영상 12개 읽음"], evidence: ["패키징 정본"] };
  const arrived = (sourceId, ownerId, doneAt = ago(30)) => ({ id: `job-${sourceId}`, ownerId, sourceId, task: "기획안", status: "done", requestedAt: ago(60), claimedAt: ago(50), failReason: null, doneAt, report });
  const projects = [
    project("p", "live", "outline", { assigneeId: "pd" }),
    project("q", "live", "outline", { assigneeId: "pd", gates: { topic: { state: "ok", round: 1, decidedAt: ago(10) } } }),
    project("r", "live", "outline", { assigneeId: "pd" }),
  ];
  const jobs = [arrived("p", "me"), arrived("q", "me"), arrived("r", "other"), { sourceId: "r", task: "원고", status: "active", requestedAt: ago(5), claimedAt: ago(3), failReason: null }];
  const mine = overviewRows(projects, jobs, { id: "me", canConfirm: true }, NOW).rows;
  // q's topic was decided after the result came, so it is old news; r's newer open job wins over its older result.
  assert.deepEqual(mine.map(row => [row.id, row.state]), [["p", "result"], ["r", "ai"], ["q", "human"]]);
  assert.deepEqual(overviewCounts(mine), { decide: 0, result: 1, ai: 1, todo: 1, by: { longform: { decide: 0, result: 1, ai: 1 } } });
  assert.equal(mine[0].now, "AI 결과 도착 · 기획안");
  assert.equal(mine[0].job.report.conclusion, report.conclusion);
  const someone = overviewRows([projects[0]], [arrived("p", "other")], { id: "boss", canConfirm: true }, NOW).rows;
  assert.deepEqual(someone.map(row => [row.state, row.now]), [["human", "AI 결과 도착 · 기획안 · 담당자 확인 중"]]);
  assert.equal(overviewRows([projects[0]], [arrived("p", "other")], { id: "pd", canConfirm: false }, NOW).rows[0].state, "result");
  assert.equal(overviewRows([projects[0]], [arrived("p", "me")], { id: "me", canConfirm: false }, NOW + 8 * 86_400_000).rows[0].overdue, true);
});

test("a pending approval wins over an AI report on the same item without double-counting", () => {
  const request = project("ask", "live", "draft", { gates: waiting("draft") });
  request.yp.gates.draft.requestedTo = "me";
  const job = { id: "j1", ownerId: "me", sourceId: request.id, task: "기획안", status: "done", requestedAt: ago(60),
    doneAt: ago(5), report: { conclusion: "완료", did: [], evidence: [] } };
  const view = () => overviewRows([request], [job], { id: "me", canConfirm: true }, NOW).rows;
  const rows = view();
  assert.deepEqual(rows.map(row => row.state), ["decide"]);
  assert.deepEqual(overviewCounts(rows), { decide: 1, result: 0, ai: 0, todo: 1, by: { longform: { decide: 1, result: 0, ai: 0 } } });
  request.yp.gates.draft = { state: "none", round: 1 };
  assert.deepEqual(view().map(row => row.state), ["result"]);
  job.closedAt = ago(2);
  assert.deepEqual(view().map(row => row.state), ["human"]);
});

// 시안 P3 지도 보기 · 채널 확대 · 지켜보기
test("어제 is the same list for the Korean day before, and each decision knows its channel", () => {
  const today = project("i", "live", "draft", { gates: { topic: { state: "ok", round: 1, decidedAt: ago(30) } } });
  const yesterday = project("j", "card", "draft", { gates: { topic: { state: "changes", round: 1, decidedAt: ago(60 * 20) } } });
  assert.deepEqual(decisionsToday([today, yesterday], NOW, 1).map(item => [item.title, item.channel]), [["영상 j", "card"]]);
  assert.equal(decisionsToday([today, yesterday], NOW)[0].channel, "longform");
});

test("the map keeps the 새 일 order and changed rows ignore the ticking minutes", () => {
  const projects = [project("a", "live", "outline"), project("c", "card", "outline")];
  const job = { sourceId: "a", task: "원고", status: "active", requestedAt: ago(9), claimedAt: ago(4), failReason: null };
  const first = overviewRows(projects, [job], { id: "me", canConfirm: false }, NOW).rows;
  assert.deepEqual(mapBranches(first).map(branch => [branch.channel, branch.rows.map(row => row.id)]),
    [["longform", ["a"]], ["short", []], ["ad", []], ["card", ["c"]], ["threads", []]]);
  // ten minutes later nothing changed but the clock
  const later = overviewRows(projects, [job], { id: "me", canConfirm: false }, NOW + 600_000).rows;
  assert.deepEqual(changedRows(first, later), []);
  // the job's result arrives: that leaf lights up
  const arrived = overviewRows(projects, [{ ...job, status: "done", doneAt: ago(1), ownerId: "me" }], { id: "me", canConfirm: false }, NOW).rows;
  assert.deepEqual(changedRows(first, arrived), ["a"]);
});

test("채널 확대 lists that channel's day — decisions and AI job moments — and what comes next", () => {
  const projects = [project("a", "live", "outline", { gates: { topic: { state: "ok", round: 1, decidedAt: ago(90) } } }), project("c", "card", "outline")];
  const job = { sourceId: "a", task: "원고", status: "active", requestedAt: ago(40), claimedAt: ago(20), failReason: null };
  const { rows } = overviewRows(projects, [job], { id: "me", canConfirm: false }, NOW);
  const today = channelDay(rows, decisionsToday(projects, NOW), "longform", NOW);
  assert.deepEqual(today.map(item => item.what), ["원고 · AI가 가져감", "원고 · 맡김", "주제 컨펌 → 컨펌"]);
  assert.deepEqual(channelDay(rows, decisionsToday(projects, NOW, 1), "longform", NOW, 1), []);
  assert.deepEqual(channelNext(rows, "card").map(row => row.id), ["c"]);
});

test("past, superseded and expired jobs stay distinct from current decisions", () => {
  const old = project("old", "live", "review", { gates: waiting("review") });
  const stale = project("stale", "live", "make");
  const stuck = project("stuck", "live", "make");
  const newest = project("newest", "live", "make");
  const alternate = project("alternate", "live", "make");
  const active = id => ({ id, sourceId: id, task: "scene", status: "active", requestedAt: ago(200), claimedAt: ago(100), failReason: null });
  const jobs = [{ ...active("old"), status: "blocked", failReason: "raw error" }, { ...active("stale"), taskKey: "plan", status: "backlog" },
    { ...active("stuck"), leaseLive: false }, { ...active("newest"), status: "blocked" },
    { ...active("newest"), id: "new", status: "done", closedAt: ago(1), requestedAt: ago(20) },
    { ...active("alternate"), status: "blocked", requestedAt: ago(30) },
    { ...active("alternate"), id: "completed", status: "done", requestedAt: ago(90), doneAt: ago(20), closedAt: ago(20) }];
  const { rows } = overviewRows([old, stale, stuck, newest, alternate], jobs, { id: "pd", canConfirm: true }, NOW);
  const row = id => rows.find(item => item.id === id);
  assert.equal(row("old").state, "decide");
  assert.equal(row("old").job, undefined);
  assert.equal(row("old").pastJobs[0].failReason, "raw error");
  assert.equal(row("stale").state, "human");
  assert.equal(row("stuck").state, "blocked");
  assert.match(row("stuck").now, /응답 없음/);
  assert.equal(row("newest").state, "human");
  assert.equal(row("alternate").state, "human");
});
test("only explicit tests are hidden and only cards with publication evidence count as done", () => {
  const marked = project("test", "card", "review"); marked.yp.isTest = true;
  const real = project("qa-title", "card", "review"); real.title = "[QA]"; real.yp.contentUpdatedAt = ago(60 * 24 * 8);
  const legacy = project("legacy", "card", "done");
  const withheld = project("withheld", "card", "done"); withheld.yp.cardPublication = { status: "withheld", at: ago(1), urls: [], reason: "보류" };
  const posted = project("posted", "card", "done"); posted.yp.cardPublication = { status: "published", at: ago(1), urls: ["https://www.instagram.com/p/example/"] };
  const all = [marked, real, legacy, withheld, posted], me = { id: "pd", canConfirm: true };
  const { rows, done } = overviewRows(all, [], me, NOW);
  assert.equal(done, 1);
  assert.equal(rows.find(row => row.id === real.id).overdue, true);
  assert.equal(rows.find(row => row.id === legacy.id).now, "게시 기록 확인");
  assert.equal(rows.some(row => row.id === marked.id), false);
  assert.equal(overviewRows(all, [], me, NOW, [], true).rows.some(row => row.id === marked.id), true);
});

test("unclaimed AI jobs wait, not running; blocked summaries hide internal errors", () => {
  const projects = [project("queue", "live", "outline"), project("failure", "live", "outline")];
  const { rows } = overviewRows(projects, [
    {sourceId:"queue",task:"원고",status:"backlog",requestedAt:ago(60),claimedAt:null,failReason:null},
    {sourceId:"failure",task:"원고",status:"blocked",requestedAt:ago(30),claimedAt:null,failReason:"/private/internal/file token=secret"},
  ], {id:"me",canConfirm:false}, NOW);
  assert.equal(rows.find(row => row.id === "queue").state, "wait");
  assert.equal(overviewCounts(rows).ai, 0);
  assert.doesNotMatch(rows.find(row => row.id === "failure").now, /private|secret/);
});

test("멈춘 일 정리 groups stalled work by person, oldest first, and tags old · copy · test-like titles", async () => {
  const { stalledGroups } = await import("../lib/youtube-process/overview.ts");
  const now = Date.parse("2026-12-17T00:00:00Z");
  const ago = days => new Date(now - days * 86_400_000).toISOString();
  const row = (id, title, assigneeId, days, overdue = true) => ({ id, channel: "longform", title, stage: "", assigneeId, state: "human", now: "", since: ago(days), href: "", overdue });
  const result = stalledGroups([
    row("a", "같은 제목", "p1", 10), row("b", "같은 제목", "p1", 12), row("c", "[QA테스트] 광고", "p2", 48),
    row("d", "새 영상", "p1", 3, false), row("e", "주말 피곤 (복사본)", null, 9),
  ], now);
  assert.equal(result.total, 4);
  assert.deepEqual(result.groups.map(group => [group.assigneeId, group.items.map(item => item.row.id)]), [["p1", ["b", "a"]], ["p2", ["c"]], [null, ["e"]]]);
  assert.deepEqual(result.groups[1].items[0].tags, ["old", "test"]);
  assert.deepEqual([result.old, result.dup, result.test], [1, 2, 2]);
});

test("지금 할 일 lists people waiting first and the oldest wait on top; 홈 takes the first three", () => {
  const row = (id, todo, since) => ({ id, channel: "longform", title: id, state: "human", todo, since });
  const rows = [row("make", "make", "2026-12-01"), row("ok-new", "ok", "2026-12-24"), row("other", undefined, "2026-12-01"), row("result", "result", "2026-12-02"), row("ok-old", "ok", "2026-12-20")];
  const home = homeCounts(rows);
  assert.deepEqual(home.mine, ["ok-old", "ok-new", "result", "make"]);
  assert.deepEqual(home.next.map(item => item.id), ["ok-old", "ok-new", "result"]);
  assert.equal(home.todo, 4);
});
