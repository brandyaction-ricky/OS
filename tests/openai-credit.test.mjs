import assert from "node:assert/strict";
import test from "node:test";
import { creditCycle, creditForecast, dailyCosts, sumCosts } from "../lib/openai-credit.ts";

const iso = ({ start, end }) => [start.toISOString().slice(0, 10), end.toISOString().slice(0, 10)];

test("the credit cycle runs from the last renewal day to the next one", () => {
  assert.deepEqual(iso(creditCycle(new Date("2026-10-29T06:00:00Z"), 15)), ["2026-10-15", "2026-11-15"]);
  assert.deepEqual(iso(creditCycle(new Date("2026-10-10T06:00:00Z"), 15)), ["2026-09-15", "2026-10-15"]);
  assert.deepEqual(iso(creditCycle(new Date("2026-01-05T00:00:00Z"), 20)), ["2025-12-20", "2026-01-20"]);
  // a renewal on the 31st falls on the month's last day in shorter months
  assert.deepEqual(iso(creditCycle(new Date("2026-02-28T12:00:00Z"), 31)), ["2026-02-28", "2026-03-31"]);
  assert.deepEqual(iso(creditCycle(new Date("2026-03-01T12:00:00Z"), 1)), ["2026-03-01", "2026-04-01"]);
});

test("spent is the sum of every USD amount in the Costs API page", () => {
  const page = { data: [
    { results: [{ amount: { value: 0.13, currency: "usd" } }, { amount: { value: 1.2, currency: "usd" } }] },
    { results: [] },
    { results: [{ amount: { value: 2, currency: "usd" } }] },
  ], next_page: null };
  assert.equal(Math.round(sumCosts(page) * 100) / 100, 3.33);
  assert.equal(sumCosts({}), 0);
  assert.equal(sumCosts(null), 0);
});

test("daily costs keep each bucket's UTC day", () => {
  const page = { data: [
    { start_time: Date.UTC(2026, 10, 1) / 1000, results: [{ amount: { value: 1.5, currency: "usd" } }] },
    { start_time: Date.UTC(2026, 10, 2) / 1000, results: [] },
  ] };
  assert.deepEqual(dailyCosts(page), [{ day: "2026-11-01", usd: 1.5 }, { day: "2026-11-02", usd: 0 }]);
  assert.deepEqual(dailyCosts(null), []);
});

test("the forecast uses the last 7 days' pace and only counts days inside the cycle", () => {
  const daily = [{ day: "2026-11-01", usd: 10 }, { day: "2026-11-02", usd: 4 }];
  // two days into a cycle that began on 11-01: 14 dollars over 2 days = 7 a day; 70 left lasts 10 days
  const early = creditForecast({ remaining: 70, start: "2026-11-01T00:00:00.000Z", end: "2026-12-01T00:00:00.000Z", daily, now: new Date("2026-11-02T12:00:00Z") });
  assert.deepEqual(early.days.slice(-2), ["2026-11-01", "2026-11-02"]);
  assert.equal(early.weekUsd, 14);
  assert.equal(early.perDay, 7);
  assert.equal(early.runOutAt, "2026-11-12T12:00:00.000Z");
  // plenty left: it lasts past the renewal, so no run-out date
  // a day before the cycle began is not part of this cycle's pace
  assert.equal(creditForecast({ remaining: 70, start: "2026-11-01T00:00:00.000Z", end: "2026-12-01T00:00:00.000Z", daily: [...daily, { day: "2026-10-31", usd: 50 }], now: new Date("2026-11-02T12:00:00Z") }).weekUsd, 14);
  assert.equal(creditForecast({ remaining: 400, start: "2026-11-01T00:00:00.000Z", end: "2026-12-01T00:00:00.000Z", daily, now: new Date("2026-11-02T12:00:00Z") }).runOutAt, null);
  // nothing spent this week
  const idle = creditForecast({ remaining: 50, start: "2026-10-01T00:00:00.000Z", end: "2026-11-01T00:00:00.000Z", daily: [], now: new Date("2026-10-20T00:00:00Z") });
  assert.equal(idle.perDay, 0);
  assert.equal(idle.runOutAt, null);
});

// 2026-11-02: every GPT job asked OpenAI for the credit and the 작동 상태 panel got 429 — one read per 5 minutes, last good on failure.
test("the credit is read from OpenAI at most once per 15 minutes; a failed read shows the last good one from the past hour", async () => {
  const { readFile } = await import("node:fs/promises");
  const { runInNewContext } = await import("node:vm");
  const ts = (await import("typescript")).default;
  const lib = await import("../lib/openai-credit.ts");
  class ApiError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }
  const source = await readFile(new URL("../lib/server/openai-credit.ts", import.meta.url), "utf8");
  let clock = Date.UTC(2026, 10, 2, 8), calls = 0, failures = 0, waits = 0;
  const shared = [];
  class FakeDate extends Date { constructor(...args) { super(...(args.length ? args : [clock])); } static now() { return clock; } }
  const fetch = async () => { calls++; return failures-- > 0 ? { ok: false, status: 429, json: async () => ({ error: { code: "rate_limit_exceeded" } }) }
    : { ok: true, json: async () => ({ data: [{ start_time: Date.UTC(2026, 10, 1) / 1000, results: [{ amount: { value: calls, currency: "usd" } }] }], next_page: null }) }; };
  const compiled = { exports: {} };
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
    module: compiled, exports: compiled.exports, console: { error: () => undefined }, Date: FakeDate, setTimeout: (done) => { waits++; done(); }, fetch, URL, URLSearchParams, AbortSignal, Math, Number, String, Promise,
    process: { env: { OPENAI_ADMIN_KEY: "test-admin-key" } },
    require: (name) => ({ "@/lib/http": { ApiError }, "@/lib/openai-credit": lib, "@/lib/youtube-process/gpt-draft": { GPT_SAVING_BELOW_USD: 20 },
      "next/cache": { unstable_cache: (fn, keys, options) => { shared.push([keys[0], options.revalidate]); return fn; } } })[name],
  });
  const { readOpenAiCredit } = compiled.exports;
  assert.deepEqual(shared, [["openai-credit", 900]], "kept in Next's data cache, shared by every server instance, for 15 minutes");
  const [a, b] = await Promise.all([readOpenAiCredit(), readOpenAiCredit()]);
  assert.equal(calls, 1, "calls made at once share one read");
  assert.equal(a.spent, 1); assert.equal(b.spent, 1);
  clock += 14 * 60_000;
  assert.equal((await readOpenAiCredit()).spent, 1);
  assert.equal(calls, 1, "still fresh after 14 minutes");
  clock += 2 * 60_000; failures = 1;
  assert.equal((await readOpenAiCredit()).spent, 3, "one 429 (instances asking in the same second): wait and ask again");
  assert.deepEqual([calls, waits], [3, 1]);
  clock += 16 * 60_000; failures = 3;
  assert.equal((await readOpenAiCredit()).spent, 3, "OpenAI kept saying 429: the last good read");
  assert.deepEqual([calls, waits], [6, 3], "asks three times in all, never more");
  clock += 61 * 60_000; failures = 3;
  await assert.rejects(readOpenAiCredit(), /429/, "over an hour old: the error shows");
  assert.equal((await readOpenAiCredit()).spent, 10, "a failed read is not kept: the next call asks again");
});

test("Claude's cost analytics: one total row, cents as a decimal string with six places, in dollars", async () => {
  const { anthropicTotal } = await import("../lib/anthropic-cost.ts");
  const page = { data: [{ starting_at: "2026-11-01T00:00:00Z", ending_at: "2026-11-02T11:00:00Z", group: {}, cost: { currency: "USD", amount: "41280.000000", list_amount: "51600.000000", requests: 12 } }],
    has_more: false, next_page: null, data_refreshed_at: "2026-11-02T10:12:00Z" };
  assert.equal(anthropicTotal(page), 412.8);
  assert.equal(anthropicTotal({ data: [] }), 0);
  assert.equal(anthropicTotal(null), 0);
});

test("every signed-in member sees the AI spend, so staff can pace their own use (owner 2026-11-13)", async () => {
  const { readFile } = await import("node:fs/promises");
  for (const route of ["openai-credit", "anthropic-cost"]) {
    const source = await readFile(new URL(`../app/api/v1/connections/${route}/route.ts`, import.meta.url), "utf8");
    assert.match(source, /await authenticateRequest\(request\);/);
    assert.doesNotMatch(source, /ADMIN_REQUIRED|role !== "admin"/);
  }
  const chips = await readFile(new URL("../components/api-credit-chips.tsx", import.meta.url), "utf8");
  assert.match(chips, /const shown = demo \|\| Boolean\(profile\);/);
});
