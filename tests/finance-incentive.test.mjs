import assert from "node:assert/strict";
import test from "node:test";
import { calculateIncentive, incentiveConfigProblem, incentiveTotal, MAN } from "../lib/finance/incentive.ts";

// Synthetic names and rates only: the real list lives in the database.
const people = [{ name: "가", rate: 35 }, { name: "나", rate: 35 }, { name: "다", rate: 30 }];

test("공통 구간표 matches the canonical examples", () => {
  assert.deepEqual(incentiveTotal(1_000 * MAN), { base: 5_000 * MAN, total: 0 });
  assert.deepEqual(incentiveTotal(5_000 * MAN), { base: 5_000 * MAN, total: 0 });
  assert.equal(incentiveTotal(8_000 * MAN).total, 300 * MAN);
  assert.equal(incentiveTotal(10_000 * MAN).total, 500 * MAN);
  assert.deepEqual(incentiveTotal(12_000 * MAN), { base: 6_200 * MAN, total: 580 * MAN });
  assert.equal(incentiveTotal(15_000 * MAN).total, 700 * MAN);
  assert.equal(incentiveTotal(15_000 * MAN + 1), null);
  assert.equal(incentiveTotal(-1), null);
});

test("20% team share and 80% personal share", () => {
  const result = calculateIncentive(8_000 * MAN, people, 6);
  assert.equal(result.total, 300 * MAN);
  assert.equal(result.team, 60 * MAN);
  assert.equal(result.teamEach, 100_000);
  assert.deepEqual(result.people.map(row => row.amount), [84 * MAN, 84 * MAN, 72 * MAN]);
  assert.equal(result.companyLeft, 7_700 * MAN);
  assert.equal(result.remainder, 0);
});

test("rounding leftovers stay with the company", () => {
  const result = calculateIncentive(5_000 * MAN + 70_001, people, 7);
  assert.equal(result.total, 7_000);
  assert.ok(result.remainder >= 0);
  assert.equal(result.teamEach * 7 + result.people.reduce((s, r) => s + r.amount, 0) + result.remainder, result.total);
});

test("settings check", () => {
  assert.equal(incentiveConfigProblem({ edu: people, myin: [], team: ["가"] }), "");
  assert.match(incentiveConfigProblem({ edu: [{ name: "가", rate: 50 }], myin: [], team: [] }), /100%/);
  assert.match(incentiveConfigProblem({ edu: [{ name: " ", rate: 100 }], myin: [], team: [] }), /이름/);
});
