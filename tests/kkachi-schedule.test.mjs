import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { z } from "zod";
import * as rules from "../lib/kkachi-schedule.ts";
import { storyId } from "../lib/kkachi-intake.ts";
import { standard } from "../tools/kkachi-standard.mjs";
import { productionInbox } from "../tools/kkachi-collector.mjs";

const owner = "11111111-1111-4111-8111-111111111111";
const account = "fixture";
const ref = "x".repeat(20);
const proof = "d".repeat(64),
  key = "a".repeat(64);
const when = "2027-01-03T11:00:00.000Z",
  us = Date.parse(when);
const live = {
  KKACHI_OWNER_ID: owner,
  KKACHI_THREADS_ID: account,
  KKACHI_PRODUCTION_REF: ref,
  NEXT_PUBLIC_SUPABASE_URL: "https://" + ref + ".supabase.co",
  VERCEL_ENV: "production",
  OS_ENVIRONMENT: "production",
  META_MODE: "live",
  META_TOKEN_ENCRYPTION_KEY: "fixture",
  CRON_SECRET: "fixture",
  KKACHI_LIVE_PUBLISH_ENABLED: "true",
  META_LIVE_PUBLISH_ENABLED: "true",
  THREADS_AUTOMATION_PUBLISH_ENABLED: "true",
  KKACHI_SCHEDULE_ENABLED: "true",
};
const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    Object.assign(this, { status, code });
  }
}
const compile = (path) =>
  ts.transpileModule(read(path), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
const server = compile("lib/server/kkachi-schedule.ts");
function setup() {
  const env = { ...live };
  const source = "https://github.com/example/test/blob/" + "b".repeat(40) + "/demo.mp4";
  const date = "2027-01-02T07:01:20Z",
    posts = ["본문", "답글"];
  const row = {
    id: storyId(owner, source),
    owner_id: owner,
    record_type: "content_publish",
    version: 1,
    status: "draft",
    metadata: { kkachiNews: source, kkachiDate: date, posts },
  };
  const media = {
    source,
    stage: "ready",
    digest: proof,
    script: "bound",
    rights: "CC BY",
    cues: [{ ko: "화면" }],
    korean: true,
    screening: { rule: standard, digest: key, originalAudio: true, rendered: proof, publishedAt: date },
  };
  const connection = {
    external_account_id: account,
    scopes: ["threads_content_publish"],
    owner_id: owner,
    team_shared: true,
    status: "connected",
    account_type: "THREADS",
    token_expires_at: "2027-02-01T00:00Z",
  };
  const entry = {
    id: owner,
    owner_id: owner,
    publication_id: row.id,
    source_version: 1,
    video_revision: 1,
    account_key: key,
    media_proof: proof,
    due_at: when,
  };
  const state = { slot: null, delivered: [], now: us - 1000, calls: [], row, media, connection, env };
  const db = {
    from(table) {
      const data = { os_kkachi_approvals: state.slot, os_records: row, os_meta_connections: connection }[table];
      return {
        select() {
          return this;
        },
        eq() {
          return this;
        },
        is() {
          return this;
        },
        in() {
          return this;
        },
        maybeSingle() {
          return { data };
        },
      };
    },
    async rpc(name, args) {
      assert.equal(name, "os_kkachi_schedule_command");
      state.calls.push(args.p_action);
      if (args.p_action === "approve") {
        state.slot = entry;
        return { data: { state: "approved", approval: entry.id } };
      }
      if (args.p_action === "cancel") {
        state.slot = null;
        return { data: { state: "cancelled" } };
      }
      assert.equal(args.p_action, "claim");
      if (state.slot !== entry) return { error: {} };
      state.slot = null;
      return {
        data: { mode: "live", publication_id: row.id, owner_id: owner, operation_id: args.p_operation, posts },
      };
    },
  };
  const deps = {
    "node:crypto": { randomUUID: () => "test" },
    zod: { z },
    "@/lib/http": { ApiError },
    "@/lib/supabase/server": { createServiceSupabase: () => db },
    "@/lib/threads-posts": { threadsPostsProblem: () => null, threadsClaimsProblem: () => null },
    "@/lib/kkachi-schedule": rules,
    "@/lib/kkachi-intake": { storyId },
    "./threads-video": {
      checkOwner: (r) => assert.equal(r.owner_id, owner),
      checkAccount: (_, c) => c.external_account_id === account,
      readJob: async () => ({ revision: 1, payload: media }),
      proofFor: () => proof,
      reviewedMedia: async () => "private clip",
      scriptHash: () => "bound",
    },
    "./threads-publication": {
      threadsPublicationAccountKey: () => key,
      deliverClaimedThreads: async (run, c, video) =>
        state.delivered.push([run.posts, c.external_account_id, video]),
    },
    "./meta-oauth": { metaAccessToken: () => "test" },
  };
  const m = { exports: {} };
  runInNewContext("(function(require,exports,module){" + server + "})", {
    process: { env },
    Date: class extends Date {
      static now() {
        return state.now;
      }
    },
  })(
    (k) => {
      if (!deps[k]) throw Error(k);
      return deps[k];
    },
    m.exports,
    m,
  );
  const input = {
    action: "approve",
    version: 1,
    accountKey: key,
    proof,
    due: when,
    consent: "approve-reviewed-video-and-thread-at-20-kst",
  };
  return { state, api: m.exports, input };
}
test("KST 20:00 is explicit, never rolled forward on click or backfilled, with a hard 72h cutoff", () => {
  assert.equal(rules.nextSlot(us - 1), when);
  assert.equal(rules.nextSlot(us), "2027-01-04T11:00:00.000Z");
  assert.equal(rules.currentSlot(us - 1), null);
  assert.equal(rules.currentSlot(us + 59000), when);
  assert.equal(rules.currentSlot(us + 60000), null);
  assert.ok(rules.freshAt("2026-12-31T11:00:00Z", when, us - 1));
  assert.equal(rules.freshAt("2026-12-31T11:00:00Z", when, us + 1), false);
  assert.equal(rules.freshAt("2026-12-31T10:59:59Z", when, us - 1), false);
  assert.equal(rules.freshAt("invalid", when, us), false);
  assert.equal(standard, rules.kkachiRule);
  const crons = JSON.parse(read("vercel.json")).crons.filter((c) => c.path.endsWith("/kkachi-schedule/cron"));
  assert.deepEqual(
    crons.map((c) => c.schedule),
    ["0 11 * * *"],
  );
});
test("preview, missing keys, mixed databases, practice and unknown production targets are disabled", async () => {
  assert.ok(rules.liveScheduleEnabled(live));
  for (const k of Object.keys(live))
    assert.equal(rules.liveScheduleEnabled({ ...live, [k]: undefined }), false, k);
  for (const overrides of [
    { META_MODE: "mock" },
    { NEXT_PUBLIC_DEMO_MODE: "true" },
    { KKACHI_INTAKE_DEV_REF: ref },
    { VERCEL_ENV: "preview" },
    { KKACHI_SCHEDULE_ENABLED: "false" },
  ]) {
    assert.equal(rules.liveScheduleEnabled({ ...live, ...overrides }), false);
  }
  const { api, state, input } = setup();
  state.env.VERCEL_ENV = "preview";
  assert.equal((await api.getSlot(state.row)).state, "off");
  await assert.rejects(api.changeSlot(state.row, input));
  assert.deepEqual(state.calls, []);
});
test("only a human-approved version with the same account, proof and date becomes eligible; one delivery", async () => {
  const { state, api, input } = setup();
  assert.equal((await api.getSlot(state.row)).state, "available");
  for (const k of Object.keys(input))
    assert.equal(api.command.safeParse({ ...input, [k]: undefined }).success, false);
  for (const diff of [{ version: 2 }, { proof: key }, { accountKey: proof }, { due: "2027-01-04T11:00:00Z" }])
    await assert.rejects(api.changeSlot(state.row, { ...input, ...diff }));
  assert.equal((await api.changeSlot(state.row, input)).state, "approved");
  assert.equal((await api.getSlot(state.row)).state, "approved");
  assert.equal(await api.runDue(), "off");
  assert.equal(state.delivered.length, 0);
  state.now = us;
  await Promise.allSettled([api.runDue(), api.runDue()]);
  assert.deepEqual(state.delivered, [[state.row.metadata.posts, account, "private clip"]]);
  assert.equal(await api.runDue(), "empty");
});
test("no approval, cancellation, late cron and old tab after cutoff cannot dispatch", async () => {
  const { state, api, input } = setup();
  state.now = us;
  assert.equal(await api.runDue(), "empty");
  await assert.rejects(api.changeSlot(state.row, input));
  state.now = us - 1;
  const approved = await api.changeSlot(state.row, input);
  await api.changeSlot(state.row, { version: 1, action: "cancel", approval: approved.approval });
  state.now = us;
  assert.equal(await api.runDue(), "empty");
  state.now = us + 60000;
  assert.equal(await api.runDue(), "off");
  assert.equal(state.delivered.length, 0);
});
test("re-check audit, rights, audio, captions, source time, media, account and permission before the provider", async () => {
  for (const change of [
    (s) => (s.media.screening.originalAudio = false),
    (s) => (s.media.rights = ""),
    (s) => (s.media.cues = []),
    (s) => (s.media.script = "edited"),
    (s) => (s.media.digest = "other"),
    (s) => (s.media.screening.rule = "old"),
    (s) => (s.row.metadata.kkachiDate = "2026-01-01T00:00Z"),
    (s) => (s.connection.external_account_id = "other"),
    (s) => (s.connection.scopes = []),
    (s) => (s.connection.owner_id = "another-team-member"),
    (s) => (s.connection.status = "disconnected"),
    (s) => (s.connection.account_type = "MOCK"),
    (s) => (s.connection.token_expires_at = "2026-12-31T00:00Z"),
  ]) {
    const { api, state, input } = setup();
    await api.changeSlot(state.row, input);
    change(state);
    state.now = us;
    await assert.rejects(api.runDue());
    assert.equal(state.delivered.length, 0);
    assert.deepEqual(state.calls, ["approve"]);
  }
});
test("production intake cannot use the DEV destination or send an unscreened clip", async () => {
  const fail = () => assert.fail("unexpected request");
  assert.throws(() => productionInbox(key, "gjmqkrxhoibopmoeiwtd", fail));
  const { send } = productionInbox(key, ref, fail);
  await assert.rejects(send({ payload: {} }), /standard/);
});
