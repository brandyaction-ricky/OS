import assert from "node:assert/strict";
import test from "node:test";
import { channelDetail } from "../lib/youtube-process/channel-detail.ts";
import { cell, sevenDays } from "../lib/youtube-process/publishing.ts";

const name = "가상 채널 A", key = "youtube:test";
const today = "2026-12-15", yesterday = "2026-12-14", tomorrow = "2026-12-16";
const at = "2026-12-15T10:00:00+09:00", now = Date.parse(at);
const days = Object.freeze(sevenDays(today));
const check = { channelId: "test", name, at };
const group = (items, extras = {}) => Object.freeze({
  name, key, platform: "youtube", items: Object.freeze(items), target: 2, from: yesterday, check, ...extras,
});
function piece(id, state, extras = {}) {
  return Object.freeze({
    id, state, channel: key, account: name, platform: "youtube", title: id, stage: "", format: "본편", href: "", at, ...extras,
  });
}
const ids = items => items.map(i => i.id);

test("selected and weekly releases use KST publication dates and preserve the supplied day order", () => {
  const row = group([
    piece("midnight", "published", { at: "2026-12-14T15:00:00Z" }),
    piece("older", "published", { at: "2026-12-08T14:59:59Z" }),
    piece("first", "published", { at: "2026-12-08T15:00:00Z" }),
    piece("earlier", "published", { at: "2026-12-15T00:59:59+10:00" }),
    piece("newest", "published", { at: "2026-12-14T18:00:00-06:00", due: yesterday }),
    piece("plan", "planned", { due: today, at: "" }),
  ]);
  const detail = channelDetail(row, today, days, now);
  assert.deepEqual(detail.selected, cell(row, today, today));
  assert.deepEqual(detail.week, days.map(date => ({ date, ...cell(row, date, today) })));
  assert.deepEqual(ids(detail.published), ["newest", "midnight"]);
  assert.deepEqual(ids(detail.weekly), ["newest", "midnight", "earlier", "first"]);
  assert.deepEqual(ids(detail.history), ["newest", "midnight", "earlier", "first", "older"]);
  assert.deepEqual(ids(detail.pending), ["plan"]);
  assert.deepEqual(ids(channelDetail(row, yesterday, days, now).published), ["earlier"]);
});

test("upcoming and overdue work follows the live clock even when viewing a past day", () => {
  const row = group([
    piece("review", "review"),
    piece("later", "scheduled", { due: "2026-12-15T15:00:00Z" }),
    piece("undated", "work"),
    piece("all-day", "planned", { due: today, at: "" }),
    piece("soon", "scheduled", { due: "2026-12-14T20:30:00-05:00" }),
    piece("now", "scheduled", { due: at }),
    piece("expired", "scheduled", { due: "2026-12-15T00:59:59Z" }),
    piece("ordinary", "work", { due: "2026-12-15T08:00:00+09:00" }),
    piece("past", "planned", { due: yesterday }),
    piece("automation", "ai", { at: "2026-12-12T15:00:00Z" }),
    piece("blocked", "blocked"),
    piece("check", "unverified"),
    piece("held", "held", { due: yesterday }),
    piece("published", "published", { due: tomorrow }),
  ]);
  const detail = channelDetail(row, yesterday, days, now);
  assert.deepEqual(ids(detail.scheduled), ["now", "soon", "ordinary", "all-day", "later"]);
  assert.deepEqual(ids(detail.working), ["automation", "ordinary", "undated"]);
  assert.deepEqual(ids(detail.notices), ["blocked", "past", "expired", "check", "review"]);
  assert.deepEqual(ids(detail.held), ["held"]);
  assert.equal(detail.pending.length, row.items.length - 2);
  assert.ok(detail.pending.every(i => !["published", "held"].includes(i.state)));
});

test("confirmed goals are per format, and a surplus never hides missing releases", () => {
  const row = group([
    piece("one", "published"),
    ...[1, 2, 3].map(n => piece(String(n), "published", { format: "쇼츠" })),
    piece("unconfirmed", "unverified", { due: today }),
  ]);
  const current = channelDetail(row, today, days, now);
  assert.equal(current.missingLong, 1);
  assert.equal(current.missingShorts, 0);
  const past = channelDetail(row, yesterday, days, now);
  assert.equal(past.missingLong, 2);
  assert.equal(past.missingShorts, 2);
});

test("no inferred shortfall without a goal and complete verification through the selected day", () => {
  for (const [date, extras] of [
    [tomorrow, { check: { ...check, at: "2026-12-17T00:00:00Z" } }],
    ["2026-12-13", {}],
    [today, { target: 0 }],
    [today, { check: undefined }],
    [today, { check: { ...check, at: null } }],
    [yesterday, { check: { ...check, at: yesterday } }],
    [yesterday, { check: { ...check, truncated: true, oldest: yesterday } }],
  ]) {
    const result = channelDetail(group([], extras), date, days, now);
    assert.equal(result.missingLong, null);
    assert.equal(result.missingShorts, null);
  }
});
