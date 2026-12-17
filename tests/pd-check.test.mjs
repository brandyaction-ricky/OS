// PD 체크표 (PD 개발요청 2026-12-01): eleven lines on the 원고, a ✗ with its reason, 정본 문제 gathered on 원고 정본 다듬기.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PD_LINES, PD_TESTS, pdCheckProblem, pdCheckSummary } from '../lib/youtube-process/pd-check.ts';
import { pdCanonFixes } from '../lib/canon-grind/grind.ts';

const stages = readFileSync(new URL('../lib/server/youtube-process-stages.ts', import.meta.url), 'utf8');

test('the check lists the eleven lines in order and the five running tests', () => {
  assert.deepEqual(PD_LINES.map(line => line.n), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  assert.doesNotMatch(PD_LINES.map(line => line.fail).join(' '), /반영 대기/, '정본 v3.3 · 풀링형 v1.0 applied');
  assert.match(PD_LINES[3].fail, /풀링 강의형 = 번호 마디 6~9개/);
  assert.equal(PD_TESTS.length, 5);
});

test('a ✗ needs its reason; open lines do not block saving', () => {
  assert.equal(pdCheckProblem({ 1: { mark: 'ok' } }), '');
  assert.match(pdCheckProblem({ 2: { mark: 'bad' }, 5: { mark: 'bad', why: 'script' } }), /2번 줄/);
  assert.deepEqual(pdCheckSummary({ rows: { 1: { mark: 'ok' }, 3: { mark: 'bad', why: 'canon' }, 6: { mark: 'bad', why: 'script' }, 8: { mark: 'na' } } }), { done: 4, bad: 2, canon: 1 });
  assert.match(stages, /row\.mark !== "bad" \|\| row\.why/);
});

test('only ✗ · 정본 문제 lines reach 원고 정본 다듬기, most 원고 first', () => {
  const check = (projectId, rows) => ({ projectId, title: projectId, at: '2026-12-05T00:00:00Z', by: 'PD', bundle: 'v3.2', rows });
  const fixes = pdCanonFixes([
    check('a', { 3: { mark: 'bad', why: 'canon', memo: ' 이르다 ' }, 6: { mark: 'bad', why: 'script' } }),
    check('b', { 3: { mark: 'bad', why: 'canon' }, 9: { mark: 'bad', why: 'canon' }, 1: { mark: 'ok' } }),
  ]);
  assert.deepEqual(fixes.map(row => [row.n, row.scripts]), [[3, 2], [9, 1]]);
  assert.equal(fixes[0].notes[0].memo, '이르다');
});

test('the server stamps the check with the 원고 it was made on and the AI draft\'s 정본 묶음', () => {
  assert.match(stages, /pdCheck: \{ \.\.\.patch\.pdCheck, key: scriptKey\(outline\.script\)/);
  assert.match(stages, /const bundle = processBundle\(ai\?\.trace\) \?\?/);
});

test('the 정본 묶음 is the 공정 정본\'s: the one ref carrying it now, the ref under the old title in a trace saved before', async () => {
  const { processBundle } = await import("../lib/youtube-process/canon-trace.ts");
  assert.equal(processBundle([{ id: "a", title: "[공통] 집필 — 키풀링 ①공정", version: 3, bundle: "v3" }, { id: "b", title: "②구조", version: 1 }]), "v3");
  assert.equal(processBundle([{ id: "b", title: "원고 구조 정본", version: 1, bundle: "s1" }, { id: "a", title: "원고 공정 정본", version: 2, bundle: "p2" }]), "p2");
  assert.equal(processBundle([{ id: "v", title: "관점형", version: 5 }]), undefined);
  assert.equal(processBundle(undefined), undefined);
});
