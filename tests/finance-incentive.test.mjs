import assert from "node:assert/strict";
import test from "node:test";
import { calculateIncentive, combineIncentive, incentiveConfigProblem, incentiveTotal, MAN, shiftMonth } from "../lib/finance/incentive.ts";

// Synthetic names and rates only: the real list lives in the database.
const people = [{ name: "가", rate: 35 }, { name: "나", rate: 35 }, { name: "다", rate: 30 }];

test("공통 구간표 matches the canonical examples", () => {
  assert.deepEqual(incentiveTotal(1_000 * MAN), { base: 3_000 * MAN, total: 0 });
  assert.deepEqual(incentiveTotal(3_000 * MAN), { base: 3_000 * MAN, total: 0 });
  assert.equal(incentiveTotal(8_000 * MAN).total, 500 * MAN);
  assert.equal(incentiveTotal(10_000 * MAN).total, 700 * MAN);
  assert.deepEqual(incentiveTotal(12_000 * MAN), { base: 4_200 * MAN, total: 780 * MAN });
  assert.equal(incentiveTotal(15_000 * MAN).total, 900 * MAN);
  assert.equal(incentiveTotal(15_000 * MAN + 1), null);
  assert.equal(incentiveTotal(-1), null);
});

test("20% team share and 80% personal share", () => {
  const result = calculateIncentive(8_000 * MAN, people, 6);
  assert.equal(result.total, 500 * MAN);
  assert.equal(result.team, 100 * MAN);
  assert.equal(result.teamEach, 166_666);
  assert.deepEqual(result.people.map(row => row.amount), [140 * MAN, 140 * MAN, 120 * MAN]);
  assert.equal(result.companyLeft, 7_500 * MAN + 4);
  assert.equal(result.remainder, 4);
});

test("rounding leftovers stay with the company", () => {
  const result = calculateIncentive(3_000 * MAN + 70_001, people, 7);
  assert.equal(result.total, 7_000);
  assert.ok(result.remainder >= 0);
  assert.equal(result.teamEach * 7 + result.people.reduce((s, r) => s + r.amount, 0) + result.remainder, result.total);
});

test("settings check", () => {
  assert.equal(incentiveConfigProblem({ edu: people, myin: [], team: ["가"] }), "");
  assert.match(incentiveConfigProblem({ edu: [{ name: "가", rate: 50 }], myin: [], team: [] }), /100%/);
  assert.match(incentiveConfigProblem({ edu: [{ name: " ", rate: 100 }], myin: [], team: [] }), /이름/);
});

test("한 달 사람별 합계 adds each business's personal share and one team share", () => {
  const team = ["가", "나", "라"];
  const edu = calculateIncentive(12_000 * MAN, people, team.length);
  const myin = calculateIncentive(8_000 * MAN, [{ name: "가", rate: 50 }, { name: "라", rate: 50 }], team.length);
  const rows = combineIncentive({ edu, myin }, team);
  assert.deepEqual(rows.map(row => row.name), ["가", "나", "다", "라"]);
  assert.deepEqual(rows.find(row => row.name === "가"), { name: "가", edu: 2_184_000 + 520_000, myin: 2_000_000 + 333_333, total: 5_037_333 });
  assert.deepEqual(rows.find(row => row.name === "다"), { name: "다", edu: 1_872_000, myin: 0, total: 1_872_000 });
  assert.deepEqual(rows.find(row => row.name === "라"), { name: "라", edu: 520_000, myin: 2_333_333, total: 2_853_333 });
  const paid = rows.reduce((sum, row) => sum + row.total, 0);
  assert.equal(paid, edu.total - edu.remainder + myin.total - myin.remainder);
  // 에듀 정산이 없는 달은 마이인만 더한다.
  assert.deepEqual(combineIncentive({ edu: null, myin }, team).map(row => row.edu), [0, 0, 0]);
});

test("급여 달에서 계산할 달 구하기 (지급 월 기준)", () => {
  assert.equal(shiftMonth("2027-01", -1), "2026-12");
  assert.equal(shiftMonth("2026-12", -1), "2026-11");
  assert.equal(shiftMonth("2026-12", 1), "2027-01");
  assert.equal(shiftMonth("2026-03", -14), "2025-01");
});
