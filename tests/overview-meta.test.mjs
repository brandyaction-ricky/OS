import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { createClient } from "@supabase/supabase-js";
import ts from "typescript";
import * as social from "../lib/server/overview-social.ts";
import { instagramHandle } from "../lib/youtube-process/publishing-map.ts";

const at = "2026-01-01T17:00:00+0000";
const connection = (name, platform = "instagram", extra = {}) => ({
  owner_id: "mine", team_shared: false, platform, account_type: "BUSINESS", external_account_id: "private-" + name,
  account_name: name, status: "connected", token_expires_at: "2099-01-01T00:00:00Z", updated_at: at, ...extra,
});
const post = (username, code, extra = {}) => ({
  id: "media-secret", username, caption: "글 제목\n  두 번째 줄", timestamp: at, media_product_type: "REELS",
  permalink: "https://www.instagram.com/" + username + "/reel/" + code + "/?tracking=private", ...extra,
});
const key = row => row.owner_id + "." + row.platform + "." + row.external_account_id;
const actor = { id: "mine", ownerId: "mine", type: "user", role: "admin" };

function setup(rows, graph, records = [], fail = false) {
  const calls = [], permissions = [];
  const db = createClient("https://local.invalid", "demo", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (url, init) => {
      const { pathname, searchParams: q } = new URL(url);
      assert.equal(init.method, "GET");
      if (pathname.endsWith("/os_profiles")) return Response.json(["mine", "team"].map(id => ({ id, is_active: true })));
      assert.ok(pathname.endsWith("/os_meta_connections"));
      assert.equal(q.get("or"), "(owner_id.eq.mine,team_shared.eq.true)");
      assert.doesNotMatch(q.get("select"), /encrypted_access_token|\*/);
      if (fail) return Response.json({ message: "private" }, { status: 403 });
      return Response.json(rows);
    } },
  });
  const modules = {
    "@/lib/supabase/server": { createServiceSupabase: () => db },
    "../youtube-process/publishing-map.ts": { instagramHandle },
    "./channel-access": { canUseConnection: (user, c) => user.type === "user" && (user.id === c.owner_id || c.team_shared === true) },
    "./meta-oauth": { metaMode: () => "live", metaAccountKey: key, authorizeMetaConnection: async (user, owner, platform, action, id) => {
      assert.equal(action, "use");
      permissions.push(id);
      return rows.find(row => row.owner_id === owner && row.platform === platform && key(row) === id);
    } },
    "./meta-collection": { metaRead: async (row, path, params) => {
      calls.push([row.account_name, path, params.limit]);
      return graph(row, params);
    } },
    "./instagram-unified-connections": { readUnifiedHistory: async row => {
      calls.push([row.account_name, "unified"]);
      return graph(row);
    } },
    "./overview-social": { ...social, overviewSocial: async () => ({ items: records, warnings: [] }) },
  };
  const source = readFileSync(new URL("../lib/server/overview-meta.ts", import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  const exports = {};
  runInNewContext(code, { exports, URL, require: name => modules[name] });
  return { read: (user = actor) => exports.overviewPublications(user), calls, permissions };
}

test("unified Instagram history stays separate by account and never falls back to the legacy API", async () => {
  const rows = ["one", "two"].map(name => connection(name, "instagram", { account_type: "INSTAGRAM_UNIFIED_READ" }));
  const { read, calls } = setup(rows, row => ({ data: [post(row.account_name, row.account_name)] }));
  const result = await read();
  assert.deepEqual(calls, [["one", "unified"], ["two", "unified"]]);
  assert.equal(result.checks.length, 2);
  assert.deepEqual(Array.from(result.items, item => item.account).sort(), ["@one", "@two"]);
  for (const item of result.items) assert.ok(item.url.includes("/reel/" + item.account.slice(1)));
});

test("direct history is account-specific, sanitized, and supersedes OS receipts across domain and permalink variants", async () => {
  const records = [
    { id: "one", platform: "instagram", url: "https://www.instagram.com/p/a/", href: "/work/one", title: "old" },
    { id: "two", platform: "threads", url: "https://threads.net/@two/post/b/", href: "/work/two" },
  ];
  const rows = [connection("one"), connection("team.ig"), connection("two", "threads", { owner_id: "team", team_shared: true })];
  const { read, calls } = setup(rows, row => ({
    data: [row.platform === "threads" ? post("two", "b", { text: "새 글", permalink: "https://www.threads.com/@two/post/b?token=private" })
      : post(row.account_name, row.account_name === "one" ? "a" : "c")],
    paging: { next: "https://example.invalid/?token=private" },
  }), records);
  const [first, second] = await Promise.all([read(), read()]);
  assert.equal(first.items.length, 3);
  assert.equal(second.items.length, 3);
  assert.equal(first.checks.length, 3);
  assert.equal(first.items[0].href, "/work/one");
  assert.equal(first.items[0].format, "릴스");
  assert.equal(first.items[0].title, "글 제목 두 번째 줄");
  assert.equal(first.items[0].account, "@one");
  assert.equal(first.items[0].at, "2026-01-01T17:00:00.000Z");
  assert.equal(first.items[1].title, "새 글");
  assert.equal(first.items[1].href, "/work/two");
  assert.equal(first.items[2].account, "@team.ig");
  assert(first.items.every(post => post.provider && post.state === "published"));
  assert(first.checks.every(check => check.truncated && check.at && check.oldest));
  assert.doesNotMatch(JSON.stringify(first), /private|token|tracking|owner_id|media-secret|external_account_id/);
  await read();
  assert.deepEqual(calls, [["one", "me/media", "50"], ["team.ig", "me/media", "50"], ["two", "me/threads", "50"]]);
  rows[2].team_shared = false;
  assert.equal((await read()).checks.length, 2);
});

test("the owner, sharing, activity and connection gates are checked before accessing a credential", async () => {
  const rows = [connection("personal", "instagram", { owner_id: "team" }), connection("shared", "threads", { owner_id: "inactive", team_shared: true }),
    connection("mock", "instagram", { account_type: "MOCK" }), connection("disconnected", "threads", { status: "disconnected" }),
    connection("expired", "instagram", { token_expires_at: at }), connection("reused"), connection("Reused")];
  const { read, permissions } = setup(rows, () => ({ data: [] }));
  const reply = await read();
  assert.equal(reply.checks.length, 4);
  assert.equal(reply.checks[0].reason, "disconnected");
  assert.equal(reply.checks[1].reason, "expired");
  assert.equal(reply.checks[2].reason, "unverified");
  assert.equal((await read({ ...actor, type: "agent" })).checks.length, 0);
  assert.equal(permissions.length, 0);
});

test("failed, empty and partially validated pages remain distinct, and one error never leaks into other accounts", async () => {
  const rows = ["broken", "valid", "empty", "invalid"].map(name => connection(name));
  const { read } = setup(rows, c => {
    if (c.account_name === "broken") throw Error("private");
    if (c.account_name === "empty") return { data: [] };
    if (c.account_name === "invalid") return { error: "private" };
    return { data: [post("valid", "good"), post("other", "bad"), post("valid", "late", { timestamp: "2099-01-01T00:00:00Z" }),
      post("valid", "unsafe", { permalink: "https://www.instagram.com.example.invalid/p/secret" }),
      post("valid", "wrong", { permalink: "https://instagram.com/other/p/secret" })] };
  });
  const reply = await read();
  assert.equal(reply.items.length, 1);
  assert.equal(reply.checks[0].reason, "failed");
  assert.equal(reply.checks[1].truncated, true);
  assert.equal(reply.checks[1].oldest, undefined);
  assert.ok(reply.checks[2].at);
  assert.equal(reply.checks[2].truncated, false);
  assert.equal(reply.checks[3].reason, "failed");
  assert.doesNotMatch(JSON.stringify(reply), /private|secret/);
});

test("the latest page is bounded and connection storage errors do not hide OS records", async () => {
  const posts = Array.from({ length: 55 }, (_, index) => post("many", "p" + index));
  const result = await setup([connection("many")], () => ({ data: posts })).read();
  assert.equal(result.items.length, 50);
  assert.equal(result.checks[0].truncated, true);
  const failed = await setup([], () => ({}), [{ id: "draft", platform: "instagram" }], true).read();
  assert.equal(failed.items.length, 1);
  assert.equal(failed.warnings.length, 1);
  assert.doesNotMatch(JSON.stringify(failed), /private/);
});
