import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { myinSupersededRuns } from "../lib/myin-local.ts";
import { dropSupersededFolders } from "../tools/youtube-media-worker.mjs";

// 재작업 정리 (대표 2026-12-08): a video made again keeps only its newest work folder once that one's full video is in the OS.
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const run = (n, parentId, createdAt, more = {}) => ({ id: id(n), parentId, createdAt, ...more });

test("older runs of a video go once a later run has a full video from the cleanup day on", () => {
  const now = Date.parse("2026-12-10T00:00:00Z");
  const old = run(1, "p", "2026-12-01T00:00:00Z", { fullAt: "2026-12-01T05:00:00Z" });
  const busy = run(2, "p", "2026-12-02T00:00:00Z", { leaseUntil: "2026-12-10T01:00:00Z" });
  const cut = run(3, "p", "2026-12-03T00:00:00Z");
  const other = run(4, "q", "2026-12-01T00:00:00Z");
  const newest = run(5, "p", "2026-12-09T03:00:00Z", { fullAt: "2026-12-09T06:00:00Z" });
  const have = [old, busy, cut, other, newest];
  assert.deepEqual(myinSupersededRuns(have, have, new Set([id(3)]), now), [id(1)], "at work, cut into a short, another video, the newest: kept");
  const before = { ...newest, fullAt: "2026-12-08T06:00:00Z" };
  assert.deepEqual(myinSupersededRuns([old], [old, before], new Set(), now), [], "a full video from before the cleanup day clears nothing");
  assert.deepEqual(myinSupersededRuns([old], [old, { ...newest, fullAt: null }], new Set(), now), [], "a quick preview (no full video) clears nothing");
});

test("the render PC deletes only run folders it named, never the one at work", async () => {
  const work = mkdtempSync(path.join(os.tmpdir(), "myin-work-"));
  for (const n of [1, 2]) mkdirSync(path.join(work, id(n)));
  mkdirSync(path.join(work, "cache"));
  let asked;
  const gone = await dropSupersededFolders(work, async (body) => (asked = body, { drop: [id(1), id(9), "../x"] }));
  assert.deepEqual(asked, { action: "myin_superseded", have: [id(1), id(2)] });
  assert.deepEqual(gone, [id(1)]);
  assert.ok(!existsSync(path.join(work, id(1))) && existsSync(path.join(work, id(2))) && existsSync(path.join(work, "cache")));
  assert.deepEqual(await dropSupersededFolders(work, async () => { throw new Error("400"); }), [], "an older OS never stops the worker");
  const route = readFileSync(new URL("../app/api/v1/content/youtube-automation/media/route.ts", import.meta.url), "utf8");
  assert.match(route, /"myin_superseded" \? await myinSupersededFolders\(input\.have\)/);
});
