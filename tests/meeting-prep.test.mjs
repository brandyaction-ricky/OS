import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import ts from "typescript";

// lib/server/meeting-prep.ts uses "@/..." path aliases that Node's native ESM
// loader can't resolve directly (same constraint as the webhook route tests),
// so we transpile + eval with a small mocked require, mirroring
// tests/telegram-request-flow.test.mjs's setup() pattern.
async function loadPrepareMeetingBrief(revenue, rounds = []) {
  const source = await readFile(new URL("../lib/server/meeting-prep.ts", import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const modules = {
    "@/lib/http": { ApiError: class ApiError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } } },
    "@/lib/meeting-business": await import("../lib/meeting-business.ts"),
    "@/lib/performance-signals": await import("../lib/performance-signals.ts"),
    "@/lib/kpi": await import("../lib/kpi.ts"),
    "@/lib/kpi-runs": await import("../lib/kpi-runs.ts"),
    "@/lib/team/meeting-merge": await import("../lib/team/meeting-merge.ts"),
    // No KPI-tab rows in these fixtures, so revenue is never read.
    "@/lib/server/kpi": { monthRevenue: async () => { if (!revenue) throw new Error("monthRevenue should not be called"); return revenue; },
      eduRounds: async () => rounds },
  };
  const exports = {};
  runInNewContext(code, { exports, require: (id) => { if (!(id in modules)) throw Error(id); return modules[id]; }, console });
  return exports.prepareMeetingBrief;
}

function fakeSupabase({ meetings = [], tasks = [], kpis = [], documents = [] }) {
  return {
    from(table) {
      const state = { filters: [] };
      const chain = {
        select() { return chain; },
        eq(column, value) { state.filters.push([column, value]); return chain; },
        like(column, pattern) { state.filters.push([column, pattern]); return chain; },
        is() { return chain; },
        in() { return chain; },
        neq() { return chain; },
        order() { return chain; },
        limit() { return chain; },
        async maybeSingle() {
          if (table !== "os_documents") return { data: null, error: null };
          const folderFilter = state.filters.find(([column]) => column === "folder")?.[1] ?? "";
          const prefix = folderFilter.replace(/%$/, "");
          const match = documents.find((doc) => doc.folder.startsWith(prefix));
          return { data: match ?? null, error: null };
        },
        then(resolve) {
          if (table !== "os_records") return resolve({ data: [], error: null });
          const recordType = state.filters.find(([column]) => column === "record_type")?.[1];
          const data = recordType === "meeting" ? meetings : recordType === "task" ? tasks : recordType === "kpi" ? kpis : [];
          return resolve({ data, error: null });
        },
      };
      return chain;
    },
  };
}

test("prepareMeetingBrief uses the os_records meeting summary when one exists", async () => {
  const prepareMeetingBrief = await loadPrepareMeetingBrief();
  const supabase = fakeSupabase({ meetings: [{ id: "m1", title: "마이인 회의", status: "done", starts_at: "2026-09-01", metadata: { summary: "구조화된 요약", pending: [] } }] });
  const result = await prepareMeetingBrief(supabase, { brand: "마이인" });
  assert.equal(result.latestMeeting.summary, "구조화된 요약");
  assert.equal(result.latestMeeting.id, "m1");
});

test("prepareMeetingBrief falls back to the knowledge-folder weekly summary when no os_records meeting exists", async () => {
  const prepareMeetingBrief = await loadPrepareMeetingBrief();
  const supabase = fakeSupabase({
    meetings: [],
    documents: [{
      title: "주간 회의 요약 (자영업 교육) — 2026-08-07",
      folder: "02_Wiki/브랜디에듀/운영/주간회의요약/2026-08",
      updated_at: "2026-08-07T00:00:00Z",
      content_md: "# 주간 회의 요약 (자영업 교육) — 2026-08-07\n\n## 핵심 요약\n- 썸네일 회의 일정 잡기\n- KPI 테이블 세팅\n\n## 결정사항\n- (없음)\n\n## 미결사항\n- (없음)",
    }],
  });
  const result = await prepareMeetingBrief(supabase, { brand: "브랜디액션 에듀" });
  assert.ok(result.latestMeeting, "expected a document-derived latestMeeting fallback");
  assert.match(result.latestMeeting.summary, /썸네일 회의 일정 잡기/);
  assert.doesNotMatch(result.latestMeeting.summary, /결정사항/);
  assert.equal(result.latestMeeting.id, "");
  assert.equal(result.latestMeeting.title, "주간 회의 요약 (자영업 교육) — 2026-08-07");
  assert.equal(result.pending.length, 0); // "(없음)" 절은 빈 목록으로 취급
});

test("prepareMeetingBrief also falls back to the document's 미결사항 section for pending items", async () => {
  const prepareMeetingBrief = await loadPrepareMeetingBrief();
  const supabase = fakeSupabase({
    meetings: [],
    documents: [{
      title: "주간 회의 요약 (마이인(진단)) — 2026-09-01",
      folder: "02_Wiki/마이인/운영/주간회의요약/2026-09",
      updated_at: "2026-09-01T00:00:00Z",
      content_md: "# 주간 회의 요약 (마이인(진단)) — 2026-09-01\n\n## 핵심 요약\n- 광고 예산 유지\n\n## 결정사항\n- (없음)\n\n## 미결사항\n- 네이버 유입 원인 미확정\n- 상세페이지 문구 확정 대기",
    }],
  });
  const result = await prepareMeetingBrief(supabase, { brand: "마이인" });
  // runInNewContext gives arrays from a separate VM realm, so compare content
  // via JSON rather than assert.deepEqual (which checks realm-bound identity).
  assert.equal(JSON.stringify(result.pending), JSON.stringify(["네이버 유입 원인 미확정", "상세페이지 문구 확정 대기"]));
  assert.equal(JSON.stringify(result.latestMeeting.pending), JSON.stringify(result.pending));
});

test("prepareMeetingBrief stays empty when neither os_records nor the knowledge folder has anything", async () => {
  const prepareMeetingBrief = await loadPrepareMeetingBrief();
  const supabase = fakeSupabase({ meetings: [], documents: [] });
  const result = await prepareMeetingBrief(supabase, { brand: "마이인" });
  assert.equal(result.latestMeeting, null);
});

test("prepareMeetingBrief shows this month's KPI tab values with Toss revenue against target", async () => {
  const prepareMeetingBrief = await loadPrepareMeetingBrief({ myin: { net: 486900 }, edu: { net: 0 } });
  const month = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" }).slice(0, 7);
  const kpi = (id, title, metric, target, current, unit) => ({ id, title, brand: "마이인", metric_target: target, metric_current: current, metric_unit: unit,
    metadata: { workspace: "kpi", business: "myin", periodMonth: month, metric } });
  const supabase = fakeSupabase({ kpis: [kpi("k1", "순매출", "revenue", 15000000, null, "원"), kpi("k2", "정밀 진단 판매", "manual", 225, 12, "건"),
    { id: "old", title: "예전 KPI", brand: "마이인", metric_target: 1, metric_current: 1, metric_unit: "%", metadata: {} }] });
  const brief = await prepareMeetingBrief(supabase, { brand: "마이인" });
  assert.deepEqual(brief.kpis.map(item => [item.title, item.signal]), [
    ["순매출", "486,900원 / 목표 15,000,000원 (3.2%)"],
    ["정밀 진단 판매", "12건 / 목표 225건 (5.3%)"],
  ]);
});

test("prepareMeetingBrief shows 브랜디에듀 KPIs of the sales rounds still selling or running, with round sales", async () => {
  const round = (id, label, from, to, courseTo, net) => ({ key: `p::${from}`, product: "AI 문샷 챌린지", from, to, net, label, courseTo, settings: { id, name: label, courseFrom: null, courseTo, version: 1 } });
  const prepareMeetingBrief = await loadPrepareMeetingBrief(null, [round("s-now", "AI 문샷 챌린지 2기", "2026-09-28", "2026-10-04", "2099-11-30", 120000000), round("s-old", "1기", "2026-01-01", "2026-01-10", "2026-02-28", 1)]);
  const kpi = (id, cohortId, title, metric, target, current, unit) => ({ id, title, brand: "브랜디액션 에듀", metric_target: target, metric_current: current, metric_unit: unit,
    metadata: { workspace: "kpi", business: "edu", cohortId, metric } });
  const supabase = fakeSupabase({ kpis: [kpi("k1", "s-now", "회차 매출", "revenue", 200000000, null, "원"), kpi("k2", "s-now", "수강생", "manual", 150, 90, "명"), kpi("k3", "s-old", "수강생", "manual", 100, 100, "명")] });
  const brief = await prepareMeetingBrief(supabase, { brand: "브랜디액션 에듀" });
  assert.deepEqual(brief.kpis.map(item => [item.title, item.signal]), [
    ["AI 문샷 챌린지 2기 · 회차 매출", "120,000,000원 / 목표 200,000,000원 (60%)"],
    ["AI 문샷 챌린지 2기 · 수강생", "90명 / 목표 150명 (60%)"],
  ]);
});

test("prepareMeetingBrief picks the newest meeting with content, reading the business from the title when it is blank", async () => {
  const prepareMeetingBrief = await loadPrepareMeetingBrief();
  const supabase = fakeSupabase({ meetings: [
    { id: "empty", title: "261012 주간회의", brand: "", status: "planned", starts_at: "2026-10-12", metadata: {} },
    { id: "edu", title: "10월 8일 회의 (마케팅 교육)", brand: "브랜디에듀", status: "done", starts_at: "2026-10-08", metadata: { summary: "에듀 요약" } },
    { id: "oct", title: "10월 6일 회의 (마이인)", brand: "", status: "active", starts_at: "2026-10-06", metadata: { summary: "10월 요약" } },
    { id: "sep", title: "마이인 회의 · 9월 23일", brand: "마이인", status: "done", starts_at: "2026-09-23", metadata: { summary: "9월 요약" } },
  ] });
  assert.equal((await prepareMeetingBrief(supabase, { brand: "마이인" })).latestMeeting.id, "oct");
  assert.equal((await prepareMeetingBrief(supabase, { brand: "브랜디에듀" })).latestMeeting.id, "edu");
});

test("prepareMeetingBrief takes the newest held meeting even before its AI summary, and skips planned ones", async () => {
  const prepareMeetingBrief = await loadPrepareMeetingBrief();
  const meetings = [
    { id: "planned", status: "planned", title: "마이인 회의", brand: "마이인", starts_at: "2026-11-12T01:00:00Z", description: "", metadata: { agenda: "- 확인할 안건: 옛 안건" } },
    { id: "nov11", status: "active", title: "마이인 회의", brand: "마이인", starts_at: "2026-11-11T01:00:00Z", description: "11일 회의 메모", metadata: { items: [{ kind: "open", text: "11일 미결", state: "pending" }] } },
    { id: "oct30", status: "done", title: "마이인 회의", brand: "마이인", starts_at: "2026-10-30T01:00:00Z", description: "", metadata: { summary: "10-30 요약", items: [{ kind: "open", text: "10-30 미결", state: "pending" }] } },
  ];
  const result = await prepareMeetingBrief(fakeSupabase({ meetings }), { brand: "마이인" });
  assert.equal(result.latestMeeting?.id, "nov11");
  assert.equal(JSON.stringify(result.pending), JSON.stringify(["11일 미결"]));
  assert.equal(result.latestMeeting?.summary, "11일 회의 메모");
});

test("prepareMeetingBrief lists unfinished tasks from recent meetings and keeps decision candidates out of open questions", async () => {
  const prepareMeetingBrief = await loadPrepareMeetingBrief();
  const now = new Date().toISOString();
  const meetings = [
    { id: "m2", status: "active", title: "마이인 회의", brand: "마이인", starts_at: now, description: "메모", metadata: { items: [{ kind: "open", text: "열린 질문", state: "pending" }] } },
    { id: "r1", status: "review", title: "마이인 회의", brand: "마이인", starts_at: now, description: "메모", metadata: { workspace: "knowledge", items: [{ kind: "decision", text: "광고비로만 쓰기로 했다", state: "pending" }] } },
  ];
  const tasks = [
    { id: "t1", parent_id: "r1", status: "todo", title: "남은 할 일", brand: "마이인" },
    { id: "t2", parent_id: "r1", status: "done", title: "끝난 할 일", brand: "마이인" },
    { id: "t3", parent_id: "other", status: "todo", title: "다른 일", brand: "마이인" },
  ];
  const result = await prepareMeetingBrief(fakeSupabase({ meetings, tasks }), { brand: "마이인" });
  assert.equal(JSON.stringify(result.pending), JSON.stringify(["열린 질문"]));
  assert.equal(JSON.stringify(result.followUps.map(task => task.id)), JSON.stringify(["t1"]));
});

test("follow-ups come from every dated, current-system meeting however old, overdue first", async () => {
  const prepareMeetingBrief = await loadPrepareMeetingBrief();
  const meetings = [
    { id: "new", status: "active", title: "마이인 회의", brand: "마이인", starts_at: new Date().toISOString(), description: "메모", metadata: { workspace: "knowledge" } },
    { id: "old", status: "done", title: "마이인 회의", brand: "마이인", starts_at: "2026-09-23T01:00:00Z", description: "메모", metadata: { workspace: "knowledge", summary: "9월" } },
    { id: "imported", status: "done", title: "마이인 회의", brand: "마이인", starts_at: new Date().toISOString(), description: "옛 기록", metadata: { summary: "옛 봇" } },
    { id: "undated", status: "done", title: "마이인 회의", brand: "마이인", starts_at: null, updated_at: new Date().toISOString(), description: "메모", metadata: {} },
    { id: "edu", status: "done", title: "에듀 회의", brand: "브랜디액션 에듀", starts_at: "2026-09-23T01:00:00Z", description: "메모", metadata: { workspace: "knowledge" } },
  ];
  const tasks = ["new", "old", "undated", "imported", "edu"].map(parent => ({ id: `t-${parent}`, parent_id: parent, status: "todo", title: parent, brand: "마이인" }));
  tasks.push({ id: "t-late", parent_id: "new", status: "todo", title: "기한 지남", brand: "마이인", due_date: "2026-01-02" });
  tasks.push({ id: "t-cancelled", parent_id: "old", status: "cancelled", title: "취소", brand: "마이인" });
  tasks.push(...Array.from({ length: 20 }, (_, index) => ({ id: `t-many${index}`, parent_id: "old", status: "todo", title: `많음 ${index}`, brand: "마이인" })));
  const result = await prepareMeetingBrief(fakeSupabase({ meetings, tasks }), { brand: "마이인" });
  const ids = result.followUps.map(task => task.id);
  assert.equal(ids[0], "t-late");
  assert.ok(ids.includes("t-old") && ids.includes("t-new"));
  assert.ok(ids.indexOf("t-old") < ids.indexOf("t-new"), "older meeting first among tasks without a due date");
  for (const absent of ["t-imported", "t-undated", "t-edu", "t-cancelled"]) assert.ok(!ids.includes(absent), absent);
  assert.equal(ids.length, 23, "no silent cap at 15");
  assert.equal(result.followUps.find(task => task.id === "t-old").meetingDate, "2026-09-23");
});

test("followUpLate says how far behind a task is", async () => {
  const { followUpLate } = await import("../lib/meeting-business.ts");
  assert.equal(followUpLate({ due_date: "2026-12-01" }, "2026-12-10"), "기한 9일 지남");
  assert.equal(followUpLate({ due_date: "2026-12-20", meetingDate: "2026-11-01" }, "2026-12-10"), "");
  assert.equal(followUpLate({ meetingDate: "2026-10-31" }, "2026-12-10"), "회의 후 40일 지남");
  assert.equal(followUpLate({}, "2026-12-10"), "");
});
