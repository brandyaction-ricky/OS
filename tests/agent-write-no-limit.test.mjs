// 대표 결정 12-09: AI keys have no write count limit (knowledge docs via the config table, OS records in code).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("AI writes: no count limit on documents or records", () => {
  const sql = readFileSync("supabase/migrations/20261209130000_agent_write_no_limit.sql", "utf8");
  for (const bucket of ["knowledge.create", "knowledge.update", "knowledge.move", "knowledge.delete"]) assert.match(sql, new RegExp(`'${bucket.replace(".", "\\.")}',\\s+2147483647, 2147483647`));
  assert.match(sql, /on conflict \(bucket\) do update/);
  assert.doesNotMatch(sql, /drop |truncate |delete from/i);
  const records = readFileSync("app/api/v1/agent-records/route.ts", "utf8");
  assert.doesNotMatch(records, /rateLimit|AGENT_RATE_LIMITED/);
  assert.match(records, /async function audit\(/, "AI changes are still written to the audit log");
});
