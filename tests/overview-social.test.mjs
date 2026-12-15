import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { overviewSocial } from "../lib/server/overview-social.ts";

const at = "2026-01-01T16:20:00Z";
const updated = "2026-01-02T04:00:00Z";
const post = (id, props) => ({ id, title: "여행에서 쓰는 말", owner_id: "myself", status: "draft", channel: "threads",
  updated_at: updated, space: "personal", ...props });
const receipt = (id, props) => ({ publish_record_id: id, status: "published", at, platform: "threads",
  account_handle: "writer", permalink: "https://www.threads.net/@writer/post/demo_ID?ref=share", ...props });

// Exercise the actual PostgREST query builder with a local response, no credentials or network.
function actor(posts, receipts = [], jobs = []) {
  const supabase = createClient("https://demo.invalid", "local", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (url, init) => {
      assert.equal(init.method, "GET");
      const { pathname, searchParams: query } = new URL(url);
      const log = pathname.endsWith("/os_publication_log_v");
      const job = query.get("record_type") === "eq.ai_job";
      assert.ok(!query.get("select").includes("*"));
      if (log || job) assert.equal(query.get("owner_id"), "eq.myself");
      if (!log) assert.equal(query.get("archived_at"), "is.null");
      if (!log && !job) {
        assert.equal(query.get("metadata->>youtubeVideoId"), "is.null");
        assert.equal(query.get("metadata->>ypProjectId"), "is.null");
      }
      const data = log ? receipts : job ? jobs : posts;
      return data === null ? Response.json({ message: "private error" }, { status: 403 }) : Response.json(data);
    } },
  });
  return { type: "user", ownerId: "myself", supabase };
}

test("a deleted post never reappears from its draft and a cross-post has one result per destination", async () => {
  const { items, warnings } = await overviewSocial(actor([
    post("one", { status: "published" }),
    post("two", { channel: "shorts", status: "published" }),
    post("three", { status: "published", publishedAt: at, permalink: "https://threads.com/@writer/post/deleted" }),
  ], [
    receipt("one"),
    receipt("two", { platform: "instagram", account_handle: "", permalink: "https://www.instagram.com/reel/abc/?ref=share", method: "manual" }),
    receipt("two", { platform: "youtube", account_handle: "", permalink: "https://youtu.be/abcdefghijk?utm=x" }),
    receipt("three", { status: "deleted" }),
  ]));
  assert.deepEqual(warnings, []);
  assert.deepEqual(items.map(row => [row.platform, row.state, row.at, row.url, row.account]), [
    ["threads", "published", at, "https://www.threads.net/@writer/post/demo_ID", "writer"],
    ["instagram", "published", at, "https://www.instagram.com/reel/abc/", ""],
    ["youtube", "published", at, "https://www.youtube.com/watch?v=abcdefghijk", ""],
  ]);
  assert.equal(items[1].format, "릴스");
  assert.equal(new Set(items.map(row => row.id)).size, 3);
});

test("failed, missing, wrong-platform and credential-bearing URLs cannot be counted as confirmed", async () => {
  const invalid = ["http://threads.net/@a/post/b", "https://threads.net.evil.org/@a/post/b", "https://u:p@threads.com/@a/post/b",
    "https://www.instagram.com/p/A/", "https://threads.net/@a", "https://threads.net:445/@a/post/b"];
  const posts = [post("failed"), post("no-url"), ...invalid.map((_, index) => post(String(index)))];
  const { items } = await overviewSocial(actor(posts, [
    receipt("failed", { status: "failed" }), receipt("no-url", { status: "nourl", permalink: null }),
    ...invalid.map((permalink, index) => receipt(String(index), { permalink })),
  ]));
  assert.equal(items.length, posts.length);
  assert.equal(items[0].state, "blocked");
  assert.ok(items.slice(1).every(row => row.state === "unverified" && !row.url));
});

test("own and explicitly shared posts only, excluding mock, QA and reference content", async () => {
  const { items } = await overviewSocial(actor([
    post("private", { owner_id: "teammate" }), post("team", { owner_id: "teammate", shared: "team" }),
    post("mock", { mock: "true" }), post("market", { origin: "market" }),
    post("test", { isTest: "true" }), post("qa", { title: "[DEV QA] 제목" }),
    post("soon", { status: "scheduled", starts_at: updated }), post("ready", { status: "ready" }),
    post("review", { status: "review" }), post("short", { channel: "shorts" }),
  ], [receipt("mock")]));
  assert.deepEqual(items.map(row => row.state), ["work", "scheduled", "planned", "review", "work"]);
  assert.equal(items[0].href, "/automation/threads?scope=team&sel=team");
  assert.equal(items[1].due, updated);
  assert.equal(items[1].href, "/automation/calendar?tab=schedule&pub=soon");
  assert.equal(items[3].href, "/automation/review?sel=review");
  assert.equal(items[4].platform, "other");
  assert.equal(items[4].format, "쇼츠");
});

test("general posts need a credible publication timestamp and link, not a draft update or a scheduled time", async () => {
  const common = { space: null, status: "published", publishedAt: at, accountPlatform: "instagram",
    source_url: "https://www.instagram.com/p/real/", platformFormat: "ig_carousel", generatedBy: "claude" };
  const { items } = await overviewSocial(actor([
    post("real", common),
    post("only-update", { ...common, publishedAt: null, starts_at: at }),
    post("pending", { ...common, status: "ready", errorCode: "PUBLISH_RESULT_UNCERTAIN" }),
    post("x", { space: null, status: "published", platform: "x", publishedAt: at, permalink: "https://x.com/demo/status/1234567?t=1" }),
  ]));
  assert.deepEqual(items.map(row => row.state), ["published", "unverified", "unverified", "published"]);
  assert.equal(items[0].at, at);
  assert.equal(items[0].author, "Claude");
  assert.equal(items[3].url, "https://x.com/demo/status/1234567");
});

test("current AI work is distinguished from old, expired and closed jobs", async () => {
  const targets = ["running", "expired", "completed", "adopted", "old", "approved"];
  const jobs = targets.map(target => ({ target, stage: ["completed", "adopted"].includes(target) ? target : "running",
    expires: target === "expired" ? at : null, updated_at: target === "old" ? at : updated }));
  const { items } = await overviewSocial(actor(targets.map(id => post(id, id === "approved" ? { status: "ready" } : {})), [], jobs));
  assert.deepEqual(items.map(row => row.state), ["ai", "blocked", "review", "work", "work", "planned"]);
});

test("unavailable personal publication history is visible as a partial result, no raw errors or false confirmations", async () => {
  const { items, warnings } = await overviewSocial(actor([
    post("one", { status: "published", publishedAt: at, permalink: "https://threads.net/@writer/post/saved" }),
    post("two", { status: "review" }),
  ], null));
  assert.deepEqual(warnings, ["내 게시 이력 조회 실패"]);
  assert.deepEqual(items.map(row => row.state), ["unverified", "review"]);
  assert.equal((await overviewSocial({ type: "agent" })).items.length, 0);
});

test("one Threads link entered against two drafts counts once across domain variants", async () => {
  const { items } = await overviewSocial(actor([post("a"), post("b")], [
    receipt("a"), receipt("b", { permalink: "https://threads.com/@writer/post/demo_ID/?utm=test" }),
  ]));
  assert.equal(items.length, 1);
  assert.equal(items[0].state, "published");
});

test("destination keys match only the authorized owner and platform, never the first connected account", async () => {
  const account = { accountPlatform: "instagram", accountOwner: "owner", accountKey: "key" };
  const { items } = await overviewSocial(actor([
    post("exact", account), post("absent", { ...account, accountKey: null }),
    post("foreign", { ...account, accountOwner: "someone" }), post("other", { ...account, accountPlatform: "threads" }),
  ]), [
    { owner: "owner", platform: "instagram", key: "different", handle: "@alpha" },
    { owner: "owner", platform: "instagram", key: "key", handle: "@beta" },
  ]);
  assert.deepEqual(items.map(i => i.account), ["beta", "", "", ""]);
  assert.doesNotMatch(JSON.stringify(items), /accountKey|accountOwner/);
});
