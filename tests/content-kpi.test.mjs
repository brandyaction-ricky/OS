import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import { EMPTY_STATE, applyKpiChange, baseText, calculate, canKpi, cardRows, cleanSettings, countTone, currentBase, dueDay, formatKpi, handKey, kpiAgenda, median, mondayOf, parseKpi, reading, seesKpi, stageOf, status, valuesOf, videosFromDays, weekVideos } from "../lib/youtube-process/kpi.ts";
import { addDays } from "../lib/youtube-channel-analytics.ts";

const today = "2026-12-28"; // a Monday
const none = { brandy: [], think: [], marketing: [], ssam: [] };
const video = (id, published, rest = {}) => ({ id, title: id, url: "", published, ctr: 3, avg: 150, reach: 30, hook: 50, views: 1000, ...rest });
const past = Array.from({ length: 12 }, (_, i) => video(`p${i}`, addDays("2026-12-10", -i * 3), { ctr: 2 + i / 10 }));
const videos = { ...none, brandy: [video("a", "2026-12-17", { ctr: 2.7 }), video("b", "2026-12-20", { ctr: 2.9 }), video("c", "2026-12-23", { ctr: 3.2 }), ...past] };
const admin = { id: "r", name: "가", admin: true }, owner = { id: "o", name: "나", admin: false }, staff = { id: "s", name: "다", admin: false };
const at = { iso: "2026-12-28T00:30:00Z", today, id: "h1" };
const change = (state, body, who = admin, feed = videos, now = at) => applyKpiChange(state, body, who, feed, now);
const add = { action: "add", hypothesis: { channel: "brandy", metric: "ctr", change: "제목을 질문형으로", hope: 4, need: 3, keep: "질문형 두 개" } };

test("a week holds the videos whose first three days are final, and the baseline only the ones before", () => {
  assert.deepEqual(weekVideos(videos.brandy, today).map(item => item.id), ["a", "b", "c"]);
  assert.equal(mondayOf("2027-01-03"), today);
  const ctr = reading(EMPTY_STATE, videos, "brandy", "ctr", today);
  assert.equal(ctr.now, 2.9);
  assert.equal(ctr.n, 10);
  assert.ok(Math.abs(ctr.base - 2.45) < 1e-9);
  assert.deepEqual(status(ctr, 5), ["up", "▲ 위"]);
  assert.equal(baseText(ctr, "ctr"), "기준 2.5%");
  // A channel with nothing published yet says so instead of asking for a number.
  const empty = reading(EMPTY_STATE, videos, "ssam", "ctr", today);
  assert.deepEqual(status(empty, 5), ["same", "새 영상 없음"]);
  assert.equal(baseText(empty, "ctr"), "기준 없음");
});

test("the band, the collecting state and a typed zero", () => {
  const value = (now, n = 10) => ({ now, base: 100, n, need: 10, unit: "편" });
  assert.deepEqual([105, 106, 95, 94].map(now => status(value(now), 5)[0]), ["same", "up", "same", "down"]);
  assert.deepEqual(status(value(200, 4), 5), ["same", "모으는 중"]);
  assert.equal(baseText(value(1, 4), "views"), "기준 4/10편");
  assert.deepEqual(status(reading(EMPTY_STATE, videos, "brandy", "inflow", today), 5), ["warn", "적기"]);
  const typed = change(EMPTY_STATE, { action: "number", channel: "brandy", metric: "inflow", week: today, value: 0 });
  assert.equal(reading(typed, videos, "brandy", "inflow", today).now, 0);
  assert.equal(typed.hand[handKey("brandy", "inflow", today)].by, "가");
  assert.deepEqual(change(typed, { action: "number", channel: "brandy", metric: "inflow", week: today, value: null }).hand, {});
  for (const bad of [-1, 1.5, "3"]) assert.throws(() => change(EMPTY_STATE, { action: "number", channel: "brandy", metric: "inflow", week: today, value: bad }));
  assert.throws(() => change(EMPTY_STATE, { action: "number", channel: "brandy", metric: "inflow", week: "2026-12-29", value: 1 }), /주가 아니에요/);
  // A baseline of eight typed weeks.
  let state = EMPTY_STATE;
  for (let i = 1; i <= 8; i++) state = change(state, { action: "number", channel: "brandy", metric: "inflow", week: addDays(today, -7 * i), value: 30 + i });
  assert.equal(baseText(reading(state, videos, "brandy", "inflow", today), "inflow"), "기준 35명");
});

test("formats and what people type", () => {
  assert.deepEqual([formatKpi("avg", 153), formatKpi("ctr", 2.64), formatKpi("reach", 30.6), formatKpi("views", 1420), formatKpi("landing", 32)], ["2:33", "2.6%", "31%", "1,420회", "32명"]);
  assert.deepEqual([parseKpi("avg", "2:40"), parseKpi("ctr", " 3.0% "), parseKpi("views", "1,200회")], [160, 3, 1200]);
  for (const [key, text] of [["avg", "160"], ["avg", "2:75"], ["ctr", "약 3"], ["ctr", ""]]) assert.ok(Number.isNaN(parseKpi(key, text)), text);
  assert.equal(median([]), null);
});

test("one live hypothesis a channel, above the baseline, by an admin or the channel's owner", () => {
  const first = change(EMPTY_STATE, add);
  const [item] = first.hypotheses;
  assert.equal(item.from, today);
  assert.equal(new Date(`${item.due}T00:00:00Z`).getUTCDay(), 1);
  assert.equal(item.base, currentBase(EMPTY_STATE, videos, "brandy", "ctr", today).base);
  assert.throws(() => change(first, add), /진행 중인 가설/);
  assert.throws(() => change(EMPTY_STATE, { ...add, hypothesis: { ...add.hypothesis, hope: 1 } }), /높게/);
  assert.throws(() => change(EMPTY_STATE, { ...add, hypothesis: { ...add.hypothesis, change: " " } }), /바꿀 것/);
  assert.throws(() => change(EMPTY_STATE, { ...add, hypothesis: { ...add.hypothesis, channel: "ssam" } }), /기준선이 없어요/);
  assert.throws(() => change(EMPTY_STATE, add, staff), /담당자와 대표님들만/);
  // 대표 2026-12-25: several 담당자, each on every channel.
  const owned = { ...EMPTY_STATE, settings: cleanSettings({ owners: ["p", "o"] }) };
  assert.equal(change(owned, add, owner).hypotheses.length, 1);
  assert.ok(["number", "hypothesis", "judge"].every(what => canKpi(owned.settings, owner, what) && !canKpi(owned.settings, staff, what)) && !canKpi(owned.settings, owner, "settings"));
  assert.throws(() => change(owned, { action: "settings", settings: cleanSettings({ owners: ["o", "s"] }) }, owner), /대표님들/);
  assert.ok(!canKpi(EMPTY_STATE.settings, { id: "", admin: false }, "number"), "nobody is 담당자 until chosen");
  assert.deepEqual(change(first, { action: "remove", id: "h1" }).hypotheses, []);
});

// The board is stored as JSON, which drops the emptied fields.
const saved = value => JSON.parse(JSON.stringify(value));
test("judging: calculation, 맞음 makes one task, 더 봄 once, and 되돌리기 puts it back", () => {
  const started = change(EMPTY_STATE, add);
  assert.throws(() => change(started, { action: "judge", id: "h1", verdict: "맞음", why: "" }), /모이지 않았어요/);
  const later = { ...videos, brandy: [video("n1", "2026-12-29", { ctr: 3.9 }), video("n2", "2027-01-02", { ctr: 4.1 }), video("n3", "2027-01-05", { ctr: 4.4 }), ...videos.brandy] };
  const now = { iso: "2027-01-11T01:00:00Z", today: "2027-01-11", id: "t1" }, run = (state, body, who = admin) => change(state, body, who, later, now);
  const values = valuesOf(started, later, started.hypotheses[0]);
  assert.deepEqual(values.map(item => item.value), [3.9, 4.1, 4.4]);
  assert.equal(stageOf(started.hypotheses[0], 3, "2027-01-11"), "due");
  assert.equal(stageOf(started.hypotheses[0], 0, "2027-03-01"), "run");
  assert.deepEqual(calculate({ base: 2.5, hope: 4 }, values), { result: 4.1, verdict: "맞음", text: "기대값을 넘음" });
  assert.equal(calculate({ base: 2.5, hope: 5 }, values).text, "기준보다 좋아졌지만 기대값에는 못 미침");
  assert.equal(calculate({ base: 4.1, hope: 5 }, values).text, "기준선도 못 넘음");
  assert.throws(() => run(started, { action: "judge", id: "h1", verdict: "맞음", why: "" }, owner), /담당자와 대표님들/);
  // 대표 2026-12-25: a 담당자 settles a hypothesis, and 대표 can too, any time.
  const owned = { ...started, settings: cleanSettings({ owners: ["o"] }) };
  assert.equal(run(owned, { action: "judge", id: "h1", verdict: "맞음", why: "" }, owner).hypotheses[0].verdict, "맞음");
  assert.equal(run(owned, { action: "judge", id: "h1", verdict: "맞음", why: "" }).hypotheses[0].verdict, "맞음");
  const yes = run(started, { action: "judge", id: "h1", verdict: "맞음", why: "3편 중 2편" });
  assert.equal(yes.hypotheses[0].taskId, "t1");
  assert.equal(yes.hypotheses[0].values.length, 3);
  assert.deepEqual(saved(run(yes, { action: "unjudge", id: "h1" }).hypotheses), started.hypotheses);
  const more = run(started, { action: "judge", id: "h1", verdict: "더 봄", why: "" });
  assert.equal(more.hypotheses[0].need, 5);
  assert.throws(() => run({ ...more, hypotheses: [{ ...more.hypotheses[0], need: 3 }] }, { action: "judge", id: "h1", verdict: "더 봄", why: "" }), /한 번만/);
  assert.deepEqual(saved(run(more, { action: "unjudge", id: "h1" }).hypotheses), started.hypotheses);
  // A judged one cannot come back while the channel tests something new.
  const again = change(yes, { ...add, hypothesis: { ...add.hypothesis, hope: 9 } }, admin, later, { ...now, id: "h2" });
  assert.throws(() => run(again, { action: "unjudge", id: "h1" }), /진행 중/);
});

test("settings keep only what the screen offers, and the preview counts with the new ones", () => {
  const settings = cleanSettings({ rep: { brandy: "views", think: "nope" }, show: ["ctr", "avg", "reach", "hook"], count: 7, band: 3, owners: ["a b", "o", "o", 3] });
  assert.deepEqual([settings.rep.brandy, settings.rep.think, settings.show.length, settings.count, settings.band, settings.owners], ["views", "views", 3, 10, 3, ["o"]]);
  assert.deepEqual(cardRows(EMPTY_STATE.settings, "brandy"), ["reach", "ctr", "avg", "inflow"]);
  assert.throws(() => change(EMPTY_STATE, { action: "settings", settings }, owner), /대표님들/);
  assert.equal(countTone(EMPTY_STATE, videos, today, "up"), 1);
  assert.equal(countTone(EMPTY_STATE, videos, today, "up", { ...EMPTY_STATE.settings, show: ["avg"] }), 0);
  assert.equal(new Date(`${dueDay([], "ctr", 3, "금요일", today)}T00:00:00Z`).getUTCDay(), 5);
});

test("day rows become one line per video: its first three days only, once they are final", () => {
  const row = (day, rest = {}) => ({ day, video: "v", channel: "UCURAgO0jG3i2QN0iC7Dh8nA", title: "제목", source_url: null, published: "2026-12-20T09:00:00Z", views: 100, minutes: 200, impressions: 1000, ctr: 4, ...rest });
  const days = [row("2026-12-20"), row("2026-12-21", { views: "300", ctr: 2, impressions: 3000 }), row("2026-12-22", { ctr: null, impressions: null }), row("2026-12-23", { views: 9999 })];
  const made = videosFromDays(days, { v: { reach: 40, hook: null } }, "2026-12-25", iso => iso.slice(0, 10)).brandy[0];
  assert.deepEqual([made.views, made.avg, made.ctr, made.reach, made.hook], [500, 72, 2.5, 40, null]);
  assert.equal(videosFromDays(days, {}, "2026-12-24", iso => iso.slice(0, 10)).brandy.length, 0);
});

test("the meeting list comes from the board alone", () => {
  const agenda = kpiAgenda({ state: EMPTY_STATE, videos }, "2026-12-30");
  assert.equal(agenda.week, today);
  assert.deepEqual(agenda.missing.map(item => item.channel), ["brandy", "marketing", "ssam"]);
  assert.equal(agenda.idle.length, 4);
});

test("every employee sees the KPI, 협업 담당자 do not: menu and server alike (대표 2026-12-25)", () => {
  assert.ok(seesKpi({ role: "member", affiliation: "브랜디액션" }) && seesKpi({ role: "admin", affiliation: "RS 협업" }) && seesKpi(null));
  assert.ok(!seesKpi({ role: "member", affiliation: "RS 협업" }) && !seesKpi({ role: "member", affiliation: "외부 협업" }));
  const server = readFileSync(new URL("../lib/server/content-kpi.ts", import.meta.url), "utf8");
  for (const name of ["kpiBoard", "changeKpi"]) assert.match(server, new RegExp(`function ${name}\\([^{]*\\{\\n  await kpiReader\\(actor\\);`));
});
