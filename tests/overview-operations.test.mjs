import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { createClient } from "@supabase/supabase-js";
import ts from "typescript";
import { z } from "zod";
import * as operationTypes from "../lib/youtube-process/operations.ts";
import * as publishing from "../lib/youtube-process/publishing.ts";
import * as map from "../lib/youtube-process/publishing-map.ts";

const admin = { role: "admin", type: "user", id: "editor" };
const member = { ...admin, role: "member" };
const channelId = "UC" + "A".repeat(22);
const directory = [{ name: "Test Channel" }, { name: "New Channel" }, { name: "가상교실", classroom: true }];
const instagram = ["@sample.one"];
const socialChecks = [{ platform: "threads", account: "@sample.one", at: null }];
const checks = [{ channelId, name: "Test Channel", at: null }];
const feed = (extra = {}) => ({ ...publishing.EMPTY_FEED, directory, instagram, socialChecks,
  youtube: { ...publishing.EMPTY_FEED.youtube, checks }, warnings: [], ...extra });
const update = { key: "youtube:testchannel", status: "improving", version: 0 };

class ApiError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }
function load(path, modules) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  runInNewContext(code, { exports, require: name => modules[name] });
  return exports;
}

function setup() {
  const rows = new Map(), requests = [], flags = {};
  const db = createClient("https://demo.invalid", "local", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (url, { method, body }) => {
      const { pathname, searchParams: params } = new URL(url);
      requests.push({ method, params });
      assert.ok(pathname.endsWith("/os_records"));
      if (method === "GET") {
        if (flags.fail) return Response.json({ message: "private error" }, { status: 403 });
        const ids = params.get("or").split("id.in.(")[1].split(")")[0].split(",");
        return Response.json([...rows.values()].filter(row => ids.includes(row.id) || ids.includes(row.metadata.binding)));
      }
      const row = JSON.parse(body);
      if (method === "POST") {
        if (flags.race || rows.has(row.id)) return Response.json({ code: "23505" }, { status: 409 });
        rows.set(row.id, { ...row, version: 1 });
        return Response.json(rows.get(row.id));
      }
      assert.equal(method, "PATCH");
      const id = params.get("id").slice(3);
      const current = rows.get(id);
      if (flags.race || params.get("version") !== "eq." + current.version) return Response.json([]);
      rows.set(id, { ...current, ...row, version: current.version + 1 });
      return Response.json([rows.get(id)]);
    } },
  });
  const modules = {
    "next/server": { NextResponse: Response }, zod: { z },
    "@/lib/http": { ApiError, parseJson: req => req.json(), apiErrorResponse: err => Response.json({ code: err.code }, { status: err.status }) },
    "@/lib/supabase/server": { createServiceSupabase: () => db },
    "@/lib/youtube-process/operations": operationTypes, "@/lib/youtube-process/publishing": publishing,
    "@/lib/youtube-process/publishing-map": map,
    "./youtube-process-stages": { ypUuid: seed => createHash("sha256").update(seed).digest("hex") },
    "./content-locations": { contentLocations: async () => ({ docs: {} }) },
    "./overview-directory": { overviewDirectory: async () => ({ map: flags.map ?? directory, instagram }) },
    "./overview-meta": { overviewMetaCatalog: async () => socialChecks },
    "./overview-youtube": { overviewYoutubeCatalog: async () => ({ channels: [], targets: flags.targets ?? new Map([[channelId, "Test Channel"]]), warnings: flags.incomplete ? ["missing"] : [] }) },
    "@/lib/server/youtube-process": { youtubeActor: async req => req.actor },
  };
  const service = load("../lib/server/overview-operations.ts", modules);
  modules["@/lib/server/overview-operations"] = service;
  const { PUT } = load("../app/api/v1/content/youtube/overview/operations/route.ts", modules);
  return { rows, requests, flags, read: service.attachChannelOperations, put: (body, actor = admin) => PUT({ actor, json: () => body }) };
}

test("channel operation PUT accepts admins and exact catalog keys only", async () => {
  const { put, requests } = setup();
  for (const actor of [member, { ...admin, type: "agent" }]) assert.equal((await put(update, actor)).status, 403);
  for (const extra of [{ status: "published" }, { version: -1 }, { version: 1.1 }, { key: "" }, { role: "admin" }, { since: "tomorrow" }])
    assert.equal((await put({ ...update, ...extra })).status, 400);
  for (const key of ["youtube:unknown", "instagram:계정미지정", "other:기타콘텐츠", "threads:@other", "__proto__"])
    assert.equal((await put({ ...update, key })).status, 404);
  assert.equal(requests.length, 0);
});

test("per-channel writes survive reload, use stable YouTube IDs and disclose only visible keys", async () => {
  const { read, put, rows, requests } = setup();
  const first = feed({ social: [{ platform: "instagram", account: "@untrusted" }] });
  await read(admin, first);
  assert.equal(first.canManageOperations, true);
  assert.deepEqual(Object.keys(first.operations).sort(), ["instagram:@sample.one", "threads:@sample.one", "youtube:newchannel", "youtube:testchannel", "youtube:가상교실"]);
  assert.equal(first.operations[update.key].version, 0);
  for (const [key, status] of [[update.key, "improving"], ["instagram:@sample.one", "paused"], ["youtube:가상교실", "preparing"]]) {
    const response = await put({ key, status, version: 0 });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    const { operation } = await response.json();
    assert.equal(operation.status, status);
    assert.equal(operation.version, 1);
    assert.ok(Date.parse(operation.since));
  }
  const second = feed();
  await read(admin, second);
  assert.equal(second.operations["instagram:@sample.one"].status, "paused");
  assert.equal(second.operations["threads:@sample.one"].status, "active");
  assert.equal(second.operations["youtube:가상교실"].status, "preparing");
  assert.equal(second.operations["youtube:newchannel"].status, "active");
  const scoped = feed({ directory: [], instagram: [], socialChecks: [], youtube: { ...publishing.EMPTY_FEED.youtube,
    checks: [{ channelId, name: "Alias", at: null }, { channelId: "other-id", name: "Test Channel", at: null }] } });
  await read(member, scoped);
  assert.equal(scoped.canManageOperations, false);
  assert.deepEqual(Object.keys(scoped.operations).sort(), ["youtube:alias", "youtube:testchannel"]);
  assert.equal(scoped.operations["youtube:alias"].status, "improving");
  assert.equal(scoped.operations[update.key].status, "active");
  for (const value of rows.values()) {
    assert.equal(value.owner_id, null);
    assert.equal(value.metadata.space, "personal");
    assert.equal(value.record_type, "company_setting");
    assert.doesNotMatch(JSON.stringify(value), /sample\.one|testchannel|가상교실|UC[A-Z]{22}/);
  }
  for (const { params } of requests.filter(r => r.method === "GET")) {
    assert.equal(params.get("owner_id"), "is.null");
    assert.equal(params.get("metadata->>space"), "eq.personal");
  }
});

test("concurrent first write, stale revision and update race return 409 without overwriting another choice", async () => {
  const { flags, put, rows } = setup();
  flags.race = true;
  assert.equal((await put(update)).status, 409);
  flags.race = false;
  assert.equal((await put(update)).status, 200);
  assert.equal((await put({ ...update, status: "active" })).status, 409);
  const resume = { ...update, status: "active", version: 1 };
  flags.race = true;
  assert.equal((await put(resume)).status, 409);
  assert.equal([...rows.values()][0].metadata.status, "improving");
  flags.race = false;
  const { operation } = await (await put(resume)).json();
  assert.equal(operation.version, 2);
  assert.deepEqual((await (await put({ ...resume, version: 2 })).json()).operation, operation);
});

test("settings failure preserves the feed, disables editing and flags uncertain deadlines", async () => {
  const { flags, put, read } = setup();
  flags.fail = true;
  const data = feed();
  await read(admin, data);
  assert.equal(data.operationsUnavailable, true);
  assert.equal(data.canManageOperations, false);
  assert.equal(data.youtube.checks.length, 1);
  assert.match(data.warnings[0], /운영 상태/);
  assert.doesNotMatch(JSON.stringify(data), /private error/);
  assert.equal((await put(update)).status, 503);
});

test("an unambiguous map binding preserves pre-launch history and versions through a later rename", async () => {
  const { flags, put, read, rows } = setup();
  const key = "youtube:newchannel", id = "UC" + "B".repeat(22);
  assert.equal((await put({ key, version: 0, status: "preparing" })).status, 200);
  const linked = [{ channelId: id, name: "New Channel", at: null }];
  const linkedFeed = (map, list = linked) => feed({ directory: map, youtube: { ...publishing.EMPTY_FEED.youtube, checks: list } });
  const unrelated = linkedFeed(directory);
  await read(admin, unrelated);
  assert.equal(unrelated.operations[key].status, "active", "title-only connection does not inherit private map status");
  flags.map = [{ name: "New Channel", publicChannelId: id }];
  flags.targets = new Map([[id, "New Channel"]]);
  const opened = linkedFeed(flags.map);
  await read(admin, opened);
  assert.equal(opened.operations[key].status, "preparing");
  assert.equal(opened.operations[key].version, 1);
  assert.equal((await put({ key, version: 0, status: "active" })).status, 409);
  const changed = await (await put({ key, version: 1, status: "improving" })).json();
  assert.equal(changed.operation.version, 2);
  assert.equal((await put({ key, version: 1, status: "active" })).status, 409);
  assert.equal(rows.size, 1);
  const renamed = linkedFeed([], [{ channelId: id, name: "Renamed", at: null }]);
  await read(member, renamed);
  assert.equal(renamed.operations["youtube:renamed"].status, "improving");
  const reused = linkedFeed([{ name: "New Channel", publicChannelId: channelId }], checks.map(c => ({ ...c, name: "New Channel" })));
  await read(admin, reused);
  assert.equal(reused.operations[key].status, "active");
});

test("an ID-specific operation wins, ambiguous names and incomplete catalogs cannot update a detached map row", async () => {
  const { flags, read, put } = setup();
  const key = "youtube:newchannel";
  await put({ key, version: 0, status: "preparing" });
  await put(update);
  const selected = feed({ directory: [{ name: "New Channel", publicChannelId: channelId }],
    youtube: { ...publishing.EMPTY_FEED.youtube, checks: [{ ...checks[0], name: "New Channel" }] } });
  await read(admin, selected);
  assert.equal(selected.operations[key].status, "improving");
  const ambiguous = feed({ youtube: { ...publishing.EMPTY_FEED.youtube, checks: [channelId, "other-id"].map(id => ({ channelId: id, name: "New Channel", at: null })) } });
  await read(admin, ambiguous);
  assert.equal(ambiguous.operations[key], undefined);
  assert.equal(Object.values(ambiguous.operations).some(s => s.status === "preparing"), false);
  const partial = feed();
  await read(admin, partial, true);
  assert.equal(partial.operationsUnavailable, true);
  flags.incomplete = true;
  assert.equal((await put({ key, version: 1, status: "active" })).status, 503);
});
