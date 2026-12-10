import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as zod from "zod";
import * as requests from "../lib/development-requests.ts";
import * as dbError from "../lib/development-request-db-error.ts";

const projectId = "80950395-23b2-4b5a-bd0f-c3d8b8b78d92";
const requestId = "28e1749d-92b9-476b-a17c-eb5be59d2822";
const source = await readFile(new URL("../app/api/v1/development-requests/route.ts", import.meta.url), "utf8");
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;

class ApiError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

function createDatabase(rows, profiles = [], insertError = null, rejectInsertReturning = false, readErrorAfterInsert = false) {
  return {
    from(table) {
      assert.ok(["os_records", "os_profiles"].includes(table));
      const records = table === "os_records" ? rows : profiles;
      const conditions = [], ordering = [];
      let action = "read", fields, head = false, range, selected = false;
      const value = (row, key) => key === "metadata->>kind" ? row.metadata?.kind : row[key];
      const execute = () => {
        let matches = records.filter((row) => conditions.every((matchesRow) => matchesRow(row)));
        if (action === "insert" && insertError) return { data: null, count: 0, error: insertError };
        if (action === "insert" && selected && rejectInsertReturning) return { data: null, count: 0, error: { code: "42501", message: "new row violates row-level security policy" } };
        if (action === "read" && readErrorAfterInsert && records.some((row) => row.id === requestId) && conditions.length === 3) return { data: null, count: 0, error: { code: "42501", message: "permission denied" } };
        if (action === "insert") {
          const row = { ...structuredClone(fields), version: 1, archived_at: null, created_at: "2026-09-05T12:00:00Z", updated_at: "2026-09-05T12:00:00Z" };
          records.push(row); matches = [row];
        } else if (action === "update") {
          matches.forEach((row) => Object.assign(row, structuredClone(fields), { version: row.version + 1 }));
        }
        const count = matches.length;
        matches.sort((left, right) => {
          for (const [key, ascending] of ordering) {
            const compared = String(value(left, key) ?? "").localeCompare(String(value(right, key) ?? ""));
            if (compared) return ascending ? compared : -compared;
          }
          return 0;
        });
        if (range) matches = matches.slice(range[0], range[1] + 1);
        return { data: head ? null : structuredClone(matches), count, error: null };
      };
      const builder = {
        select(_columns, options = {}) { selected = true; head = options.head ?? false; return builder; },
        eq(key, expected) { conditions.push((row) => value(row, key) === expected); return builder; },
        neq(key, expected) { conditions.push((row) => value(row, key) !== expected); return builder; },
        is(key, expected) { conditions.push((row) => value(row, key) === expected); return builder; },
        or(expression) { const query = expression.match(/ilike\.%([^%]*)%/)?.[1] ?? ""; conditions.push((row) => `${row.title} ${row.description}`.includes(query)); return builder; },
        order(key, { ascending = true } = {}) { ordering.push([key, ascending]); return builder; },
        range(from, to) { range = [from, to]; return builder; },
        insert(input) { action = "insert"; fields = input; return builder; },
        update(input) { action = "update"; fields = input; return builder; },
        maybeSingle() { const result = execute(); return Promise.resolve({ ...result, data: result.data?.[0] ?? null }); },
        single() { return builder.maybeSingle(); },
        then(resolve, reject) { return Promise.resolve().then(execute).then(resolve, reject); },
      };
      return builder;
    },
  };
}

function setup(rows = [], profiles = [], { insertError = null, rejectInsertReturning = false, readErrorAfterInsert = false, logger = console } = {}) {
  const actor = { id: "reporter", role: "member", team: "콘텐츠", supabase: createDatabase(rows, profiles, insertError, rejectInsertReturning, readErrorAfterInsert) };
  const announced = [];
  const modules = {
    "next/server": { NextResponse: Response, after: (task) => { announced.push(task); } }, zod,
    "@/lib/server/development-comment-telegram": { shareNewRequest: async () => 0 },
    "node:crypto": { randomUUID: () => requestId },
    "@/lib/development-requests": requests,
    "@/lib/development-request-db-error": dbError,
    "@/lib/server/auth": { authenticateRequest: async (request) => {
      if (!request.headers.has("authorization")) throw new ApiError(401, "AUTH_REQUIRED", "로그인이 필요합니다.");
      return actor;
    } },
    "@/lib/supabase/server": { createServiceSupabase: () => actor.supabase },
    "@/lib/http": { ApiError, parseJson: (request) => request.json(), apiErrorResponse: (error) => Response.json({ error: { code: error.code ?? "ERROR", message: error.message } }, { status: error.status ?? 500 }) },
  };
  const commonJsModule = { exports: {} };
  runInNewContext(`(function(require, module, exports) { ${code}\n})`, { URL, Response, console: logger })((key) => {
    if (!(key in modules)) throw new Error(`Unexpected module ${key}`);
    return modules[key];
  }, commonJsModule, commonJsModule.exports);
  return { routes: commonJsModule.exports, actor, rows, announced };
}

function request(method, body, query = "", authenticated = true) {
  return new Request(`https://os.example/api/v1/development-requests${query}`, { method, headers: { ...(authenticated ? { authorization: "Bearer test-session" } : {}), "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
}

const record = (fields = {}) => ({ id: requestId, record_type: "ai_job", metadata: { kind: "development_request", category: "bug" }, title: "저장 오류", description: "저장이 안 됩니다", status: "backlog", created_by: "reporter", owner_id: "reporter", parent_id: projectId, version: 1, archived_at: null, ...fields });

test("request API authenticates before queries and rejects forged management input", async () => {
  const { routes, rows } = setup();
  assert.equal((await routes.POST(request("POST", { title: "요청" }, "", false))).status, 401);
  assert.equal((await routes.POST(request("POST", { title: "요청", status: "done" }))).status, 400);
  assert.equal(rows.length, 0);
});

test("request API creates linked backlog request with server-owned identity and rejects archived projects", async () => {
  const { routes, rows } = setup([{ id: projectId, record_type: "project", archived_at: null }]);
  const response = await routes.POST(request("POST", { title: "저장 오류", parentId: projectId, pageUrl: "/knowledge" }));
  assert.equal(response.status, 201);
  const { record: created } = await response.json();
  assert.equal(created.created_by, "reporter");
  assert.equal(created.owner_id, "reporter");
  assert.equal(created.status, "backlog");
  assert.equal(created.metadata.kind, "development_request");
  assert.equal(created.metadata.pageUrl, "/knowledge");
  rows[0].archived_at = "2026-09-05T13:00:00Z";
  assert.equal((await routes.POST(request("POST", { title: "다른 요청", parentId: projectId }))).status, 404);
  assert.equal(rows.length, 2);
});

test("request API saves and reads in separate statements when INSERT RETURNING is blocked by RLS", async () => {
  const { routes, rows, announced } = setup([{ id: projectId, record_type: "project", archived_at: null }], [], { rejectInsertReturning: true });
  const response = await routes.POST(request("POST", { title: "저장 오류", parentId: projectId }));
  assert.equal(response.status, 201);
  assert.equal((await response.json()).record.id, requestId);
  assert.equal(rows.length, 2);
  assert.equal(announced.length, 1, "a saved request is announced once, after the answer");
});

test("request API distinguishes a saved request from a failed confirmation read", async () => {
  const logged = [];
  const { routes, rows } = setup([{ id: projectId, record_type: "project", archived_at: null }], [], {
    readErrorAfterInsert: true, logger: { error: (...args) => logged.push(args) },
  });
  const response = await routes.POST(request("POST", { title: "저장 오류", parentId: projectId }));
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error.code, "REQUEST_CREATED_READ_FAILED");
  assert.equal(rows.length, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(logged[0][1])), { sqlstate: "42501", signal: "PERMISSION_DENIED" });
});

test("request API reports a database rejection without logging request content", async () => {
  const logged = [];
  const { routes, rows } = setup([{ id: projectId, record_type: "project", archived_at: null }], [], {
    insertError: { code: "42501", message: "new row violates row-level security policy", details: "private request text" },
    logger: { error: (...args) => logged.push(args) },
  });
  const response = await routes.POST(request("POST", { title: "private request text", parentId: projectId }));
  assert.equal(response.status, 500);
  assert.equal((await response.json()).error.code, "REQUEST_CREATE_FAILED");
  assert.equal(rows.length, 1);
  assert.equal(logged[0][0], "development_request_insert_failed");
  assert.deepEqual(JSON.parse(JSON.stringify(logged[0][1])), { sqlstate: "42501", signal: "ROW_LEVEL_SECURITY" });
  assert.equal(JSON.stringify(logged).includes("private request text"), false);
});

test("request API rejects attachment paths uploaded by another member", async () => {
  const { routes, rows } = setup([{ id: projectId, record_type: "project", archived_at: null }]);
  const otherOwnerPath = "requests/00000000-0000-4000-8000-000000000001/2026-09-08/00000000-0000-4000-8000-000000000002.png";
  const response = await routes.POST(request("POST", { title: "첨부 요청", parentId: projectId, attachmentPath: otherOwnerPath, attachmentName: "화면.png", attachmentSize: "1200", attachmentType: "image/png" }));
  assert.equal(response.status, 403);
  assert.equal(rows.length, 1);
});

test("personal request summary includes completed results and excludes other reporters", async () => {
  const { routes } = setup([
    record(), record({ id: "done", status: "done" }), record({ id: "other", created_by: "other", status: "active" }),
    record({ id: "ordinary-job", metadata: {} }), record({ id: "archived", archived_at: "2026-09-04" }),
  ]);
  const response = await routes.GET(request("GET", null, "?summary=1&scope=mine"));
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(body.requests.length, 2);
  assert.equal(body.total, 2);
  assert.ok(body.requests.some((item) => item.status === "done"));
  assert.deepEqual(body.counts, { backlog: 1, active: 0, review: 0, done: 1, blocked: 0 });
  assert.equal(body.canManage, false);
});

test("request summaries page by latest update so old requests with new results remain visible", async () => {
  const olderCompleted = record({ id: "older-completed", status: "done", created_at: "2026-09-01", updated_at: "2026-09-08" });
  const newerOpen = record({ id: "newer-open", created_at: "2026-09-07", updated_at: "2026-09-07" });
  const { routes, actor } = setup([newerOpen, olderCompleted]);
  const personal = await (await routes.GET(request("GET", null, "?summary=1&scope=mine&limit=1"))).json();
  assert.equal(personal.requests[0].id, olderCompleted.id);
  assert.equal(personal.total, 2);
  const inbox = await (await routes.GET(request("GET", null, "?scope=mine&limit=1"))).json();
  assert.equal(inbox.requests[0].id, newerOpen.id);
  actor.role = "admin";
  const managed = await (await routes.GET(request("GET", null, "?summary=1"))).json();
  assert.deepEqual(managed.requests.map((item) => item.id), [newerOpen.id]);
  assert.equal(managed.counts.done, 1);
});

test("deep-linked request ID and ownership scope are honored independently of the inbox", async () => {
  const { routes } = setup([record({ created_by: "other" })]);
  assert.equal((await (await routes.GET(request("GET", null, `?id=${requestId}`))).json()).requests.length, 1);
  assert.equal((await (await routes.GET(request("GET", null, `?id=${requestId}&scope=mine`))).json()).requests.length, 0);
  assert.equal((await routes.GET(request("GET", null, "?id=invalid"))).status, 400);
});

test("API enforces stale versions, reporter ownership and administrator completion results", async () => {
  const { routes, actor, rows } = setup([record()]);
  const edit = (fields) => request("PATCH", { id: requestId, expectedVersion: 1, ...fields });
  assert.equal((await routes.PATCH(edit({ expectedVersion: 99, title: "변경" }))).status, 409);
  actor.id = "other";
  assert.equal((await routes.PATCH(edit({ title: "변경" }))).status, 403);
  actor.role = "admin";
  assert.equal((await routes.PATCH(edit({ status: "done" }))).status, 400);
  const response = await routes.PATCH(edit({ status: "done", resolution: "안내 완료" }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).record.version, 2);
  assert.equal(rows[0].metadata.resolution, "안내 완료");
});

test("administrator assignment accepts active profiles, supports unassignment and rejects inactive profiles", async () => {
  const assigneeId = "00000000-0000-4000-8000-000000000003";
  const { routes, actor, rows } = setup([record()], [{ id: assigneeId, is_active: true }]);
  actor.role = "admin";
  const assign = await routes.PATCH(request("PATCH", { id: requestId, expectedVersion: 1, assigneeId }));
  assert.equal(assign.status, 200);
  assert.equal(rows[0].assignee_id, assigneeId);
  const unassign = await routes.PATCH(request("PATCH", { id: requestId, expectedVersion: 2, assigneeId: null }));
  assert.equal(unassign.status, 200);
  assert.equal(rows[0].assignee_id, null);

  const inactive = setup([record()], [{ id: assigneeId, is_active: false }]);
  inactive.actor.role = "admin";
  const rejected = await inactive.routes.PATCH(request("PATCH", { id: requestId, expectedVersion: 1, assigneeId }));
  assert.equal(rejected.status, 404);
  assert.equal(inactive.rows[0].assignee_id, undefined);

  inactive.rows[0].assignee_id = assigneeId;
  const unchanged = await inactive.routes.PATCH(request("PATCH", { id: requestId, expectedVersion: 1, assigneeId, status: "active" }));
  assert.equal(unchanged.status, 200);
});

test("request deletion is authenticated, versioned and limited to the reporter or administrator", async () => {
  const { routes, actor, rows } = setup([record()]);
  const remove = (version = 1, authenticated = true) => request("DELETE", null, `?id=${requestId}&expectedVersion=${version}`, authenticated);
  assert.equal((await routes.DELETE(remove(1, false))).status, 401);
  assert.equal((await routes.DELETE(remove(99))).status, 409);
  actor.id = "other";
  assert.equal((await routes.DELETE(remove())).status, 403);
  actor.role = "admin";
  const response = await routes.DELETE(remove());
  assert.equal(response.status, 200);
  assert.equal((await response.json()).archived, true);
  assert.ok(rows[0].archived_at);
});
