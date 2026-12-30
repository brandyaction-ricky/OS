import { test } from "node:test";
import assert from "node:assert/strict";
import { storyId, intakeEnabled, intakeSchema } from "../lib/kkachi-intake.ts";
const ref = "x".repeat(20),
  url = "https://github.com/org/project/blob/" + "e".repeat(40) + "/demo.gif";
test("only the named preview database and a no-publish environment can use intake", () => {
  const env = {
    OS_ENVIRONMENT: "development",
    VERCEL_ENV: "preview",
    KKACHI_AUTO_PREPARE: "true",
    KKACHI_INTAKE_DEV_REF: ref,
    NEXT_PUBLIC_SUPABASE_URL: "https://" + ref + ".supabase.co",
    KKACHI_LIVE_PUBLISH_ENABLED: "false",
    THREADS_AUTOMATION_PUBLISH_ENABLED: "false",
    META_LIVE_PUBLISH_ENABLED: "false",
  };
  assert.ok(intakeEnabled(env));
  for (const key of Object.keys(env)) assert.equal(intakeEnabled({ ...env, [key]: undefined }), false);
  for (const [key, value] of Object.entries({
    OS_ENVIRONMENT: "production",
    VERCEL_ENV: "production",
    KKACHI_LIVE_PUBLISH_ENABLED: "true",
    NEXT_PUBLIC_SUPABASE_URL: "https://other.supabase.co",
  }))
    assert.equal(intakeEnabled({ ...env, [key]: value }), false);
});
test("only pinned official project files can be staged; no user, scheduled time or publishing actions", () => {
  const ok = { source: url, action: "check" };
  assert.ok(intakeSchema.safeParse(ok).success);
  for (const v of [
    { action: "publish" },
    { action: "approve" },
    { status: "ready" },
    { owner: "any" },
    { source: url.replace("github.com", "github.com.example.org") },
    { source: url + "?v=x" },
    { source: url.replace("e".repeat(40), "main") },
    { source: url.replace("gif", "js") },
    { source: "http://localhost/" },
  ])
    assert.equal(intakeSchema.safeParse({ ...ok, ...v }).success, false);
});
test("stable owner-bound inbox id on repeats, README updates and case changes", () => {
  const one = storyId("a", url);
  assert.equal(one, storyId("a", url.replace("org/", "ORG/").replace("e".repeat(40), "f".repeat(40))));
  assert.notEqual(one, storyId("b", url));
  assert.notEqual(one, storyId("a", url.replace("demo", "intro")));
});
