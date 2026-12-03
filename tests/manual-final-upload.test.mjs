// 긴급 요청 2026-12-02: a directly made video becomes the final even while the automatic production is stuck midway.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { myinStop } from '../lib/myin-stop.ts';

const stages = readFileSync(new URL('../lib/server/youtube-process-stages.ts', import.meta.url), 'utf8');
const make = readFileSync(new URL('../components/youtube-process-make.tsx', import.meta.url), 'utf8');

test('a step record made by another account is written for its project owner, assignee or admin only when the version still matches', () => {
  assert.match(stages, /writeStage\(actor\.supabase, [^\n]*\)\.catch\(error => othersStepRecord\(/);
  const fallback = stages.slice(stages.indexOf('async function othersStepRecord'), stages.indexOf('async function endRunsForUpload'));
  assert.match(fallback, /error\.code === "RECORD_VERSION_CONFLICT"/);
  assert.match(fallback, /mayTrash\(project, actor\.id, actor\.role === "admin"\)/);
  assert.match(fallback, /row\?\.version !== current\.version\) throw error/);
});

test('an uploaded final ends a waiting or working automatic production, never a finished one', () => {
  assert.match(stages, /if \(kind === "make" && \(input\.patch as Patch<"make">\)\.addFinal\) await endRunsForUpload\(project\.id\)/);
  const end = stages.slice(stages.indexOf('async function endRunsForUpload'));
  assert.match(end, /\.not\("status", "in", "\(done,blocked,cancelled\)"\)/);
  assert.match(end, /status: "blocked", metadata: \{ \.\.\.run, lastError: \{ code: "MYIN_MANUAL_FINAL", at \} \}/);
  assert.match(myinStop('MYIN_MANUAL_FINAL').why, /직접 올린 영상이 최종본/);
  assert.match(myinStop('MYIN_MANUAL_FINAL').next, /최종 검토/);
});

test('a version clash after the upload saves the same file again with the fresh 제작 version', () => {
  assert.match(make, /code !== "RECORD_VERSION_CONFLICT"\) throw reason/);
  assert.match(make, /const fresh = await page\.client!\.bundle\(project\.id\);\s*return put\(fresh\.stages\.make\.version\)/);
});
