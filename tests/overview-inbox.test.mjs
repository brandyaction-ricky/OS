import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { createClient } from "@supabase/supabase-js";
import ts from "typescript";
import { z } from "zod";
import * as inbox from "../lib/youtube-process/inbox.ts";

const uuid = n => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const job = uuid(1);
const first = { version: 0, automatic: true, hide: [job] };
class ApiError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }
const modules = {
  zod: { z }, "@/lib/http": { ApiError }, "@/lib/youtube-process/inbox": inbox,
  "./youtube-process-stages": { ypUuid: seed => createHash("sha256").update(seed).digest("hex") },
};
const source = readFileSync(new URL("../lib/server/overview-inbox.ts", import.meta.url), "utf8");
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const service = {};
runInNewContext(code, { exports: service, require: name => modules[name] });
const { readOverviewInbox: read, saveOverviewInbox: save } = service;

function setup() {
  const rows = new Map(), writes = [], flags = {};
  const supabase = createClient("https://demo.invalid", "local", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (url, { method, body }) => {
      const { pathname, searchParams: params } = new URL(url);
      assert.ok(pathname.endsWith("/os_records"));
      const id = params.get("id")?.slice(3);
      const row = rows.get(id);
      if (method === "GET") {
        if (flags.fail) return Response.json({ message: "unavailable" }, { status: 403 });
        assert.equal(params.get("archived_at"), "is.null");
        assert.ok(params.get("owner_id")?.startsWith("eq."));
        // Even a malformed or mismatched response must never reach the caller.
        return Response.json(row ? [row] : []);
      }
      writes.push(method);
      const data = JSON.parse(body);
      if (method === "POST") {
        if (flags.race || rows.has(data.id)) return Response.json({ code: "23505" }, { status: 409 });
        rows.set(data.id, { ...data, version: 1 });
        return Response.json(rows.get(data.id));
      }
      assert.equal(method, "PATCH");
      assert.equal(params.get("archived_at"), "is.null");
      assert.equal(params.get("owner_id"), "eq." + row.owner_id);
      assert.equal(params.get("record_type"), "eq.company_setting");
      assert.equal(params.get("metadata->>space"), "eq.personal");
      assert.equal(params.get("metadata->>kind"), "eq." + row.metadata.kind);
      if (flags.race || params.get("version") !== "eq." + row.version) return Response.json([]);
      rows.set(id, { ...row, ...data, version: row.version + 1 });
      return Response.json(rows.get(id));
    } },
  });
  const actor = id => ({ type: "user", role: "member", id, ownerId: id, supabase });
  return { rows, flags, writes, me: actor(uuid(10)), peer: actor(uuid(11)) };
}

test("manual overrides are immutable, per job and reversible even across automatic mode changes", () => {
  const initial = inbox.emptyInbox();
  const hidden = inbox.applyInboxChange(initial, { ...first, hide: [job, job] });
  assert.deepEqual(initial, { version: 0, automatic: false, hidden: [], kept: [] });
  assert.deepEqual(hidden.hidden, [job]);
  assert.equal(inbox.applyInboxChange(hidden, { ...first, version: 1 }), hidden);
  const restored = inbox.applyInboxChange(hidden, { version: 1, restore: [job, uuid(2)] });
  assert.deepEqual(restored, { version: 2, automatic: true, hidden: [], kept: [job, uuid(2)] });
  const off = inbox.applyInboxChange(restored, { version: 2, automatic: false, hide: [job] });
  assert.deepEqual(off, { version: 3, automatic: false, hidden: [job], kept: [uuid(2)] });
  assert.throws(() => inbox.applyInboxChange(off, first), /VERSION_CONFLICT/);
  assert.throws(() => inbox.applyInboxChange(initial, { ...first, restore: [job] }), /CONFLICTING/);
});

test("members see only their own settings and an unchanged save does not touch records", async () => {
  const { me, peer, rows, writes } = setup();
  assert.deepEqual(await read(me), inbox.emptyInbox());
  const saved = await save(me, first);
  const [row] = rows.values();
  assert.equal(row.record_type, "company_setting");
  assert.equal(row.metadata.space, "personal");
  for (const key of ["owner_id", "created_by", "updated_by"]) assert.equal(row[key], me.id);
  assert.deepEqual(await read(peer), inbox.emptyInbox());
  assert.deepEqual(await save(me, { ...first, version: 1 }), saved);
  assert.deepEqual(writes, ["POST"]);
  await save(peer, first);
  const restored = await save(me, { version: 1, restore: [job] });
  assert.deepEqual(structuredClone(restored), { version: 2, automatic: true, hidden: [], kept: [job] });
  assert.deepEqual(await read(peer), saved);
  assert.equal(rows.size, 2);
  assert.deepEqual(writes, ["POST", "POST", "PATCH"]);
});

test("rejects agents, mismatched owners, injected fields and contradictory changes", async () => {
  const { me, peer, writes } = setup();
  for (const other of [{ ...me, type: "agent" }, { ...me, ownerId: peer.id }]) {
    await assert.rejects(read(other), { status: 403 });
    await assert.rejects(save(other, first), { status: 403 });
  }
  for (const fields of [{ ownerId: peer.id }, { hide: ["all"] }, { version: -1 }, { restore: [job] }])
    await assert.rejects(save(me, { ...first, ...fields }), { status: 400 });
  assert.equal(writes.length, 0);
});

test("concurrent insert, stale request and update race cannot overwrite newer settings", async () => {
  const { me, flags } = setup();
  flags.race = true;
  await assert.rejects(save(me, first), { status: 409 });
  flags.race = false;
  const saved = await save(me, first);
  await assert.rejects(save(me, first), { status: 409 });
  flags.race = true;
  await assert.rejects(save(me, { version: 1, restore: [job] }), { status: 409 });
  assert.deepEqual(await read(me), saved);
});

test("failed reads or invalid stored state never reset personal settings", async () => {
  const { me, peer, rows, flags, writes } = setup();
  flags.fail = true;
  await assert.rejects(save(me, first), { status: 503 });
  flags.fail = false;
  await save(me, first);
  const [row] = rows.values();
  for (const fields of [
    { owner_id: peer.id }, { record_type: "ai_job" }, { id: peer.id },
    ...[{ kind: "other" }, { space: "team" }, { kept: [job] }, { hidden: ["all"] }]
      .map(extra => ({ metadata: { ...row.metadata, ...extra } })),
  ]) {
    rows.set(row.id, { ...row, ...fields });
    await assert.rejects(save(me, { version: 1, restore: [job] }), { status: 503 });
  }
  assert.deepEqual(writes, ["POST"]);
});
