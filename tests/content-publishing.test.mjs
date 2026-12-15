import test from "node:test";
import assert from "node:assert/strict";
import { parsePublishingMap } from "../lib/youtube-process/publishing-map.ts";
import { buildChannels, cell, day, EMPTY_FEED, late, sevenDays } from "../lib/youtube-process/publishing.ts";
import { newProjectMeta } from "../lib/youtube-process/project.ts";

const now = Date.parse("2026-12-15T01:00:00Z"), today = day(now), yesterday = "2026-12-14";
const at = "2026-12-14T15:00:00Z", name = "생활경제교실", channelId = "class";
const check = { channelId, name, at };
const video = { id: "abcdefghij1", channelId, channelName: name, title: "본편", publishedAt: at, short: false };
const upload = { id: video.id, channelId, projectId: "p", title: "이전 제목", at: "2026-12-14T14:59:00Z", privacy: "public", short: false, clip: false };
const project = { id: "p", title: "경제", updatedAt: at, ...newProjectMeta({ type: "longform", target: "", refs: [], note: "" }, at) };
function groups(youtube = {}, extras = {}, projects = [], rows = []) {
  return buildChannels({ ...EMPTY_FEED, directory: [{ name, daily: 1, from: yesterday }], ...extras, youtube: { ...EMPTY_FEED.youtube, checks: [check], ...youtube } }, projects, rows, new Map(), now);
}
const items = (...args) => groups(...args).flatMap(g => g.items);
const classroom = youtube => groups(youtube).find(g => g.name === name);

test("the day rolls over at midnight KST and a week includes both endpoints", () => {
  assert.equal(day(upload.at), yesterday);
  assert.equal(day(at), today);
  assert.equal(sevenDays(today)[0], "2026-12-09");
  assert.equal(sevenDays(today).at(-1), today);
});

test("a public video, a project and a matching receipt count once at publication time, a distinct clip counts separately", () => {
  const clip = { ...video, id: "abcdefghij2", short: true };
  const list = groups({ uploads: [upload, { ...upload, id: clip.id, clip: true, short: true }], videos: [video, video, clip] }, {}, [project]);
  const row = list.find(g => g.name === name);
  assert.equal(list.flatMap(g => g.items).length, 2);
  assert.equal(row.items[0].title, video.title);
  assert.match(row.items[0].image, /i.ytimg.com/);
  assert.equal(cell(row, yesterday, today).count, 0);
  assert.equal(cell(row, today, today).status, "met");
});

test("an upload preference or a social receipt alone cannot mark a video public", () => {
  for (const privacy of ["private", "unlisted", "public"]) {
    const [record] = items({ uploads: [{ ...upload, privacy }] }, {}, [project]);
    assert.equal(record.state, "unverified");
    assert.equal(record.url, undefined);
    assert.equal(record.image, undefined);
  }
  const [social] = items({}, { social: [{ ...video, account: name, state: "published", at, platform: "youtube", url: "https://www.youtube.com/watch?v=" + video.id }] });
  assert.equal(social.state, "unverified");
  assert.equal(items({ uploads: [{ ...upload, channelId: "unknown" }] })[0].account, "채널 미확인");
});

test("only an elapsed confirmed reservation is late during the day, not a plan or an all-day entry", () => {
  const [reserved] = items({ uploads: [upload] }, { plans: [{ id: "p", video: video.id, sent: at }] }, [project]);
  assert.equal(reserved.state, "scheduled");
  assert.equal(late(reserved, now), true);
  const [manual] = items({}, { entries: [{ kind: "쇼츠", title: "편집", date: today, id: "e" }] });
  assert.equal(late(manual, now), false);
  assert.equal(late({ ...manual, due: yesterday }, now), true);
  assert.equal(late({ ...manual, due: at }, now), false);
});

test("two shorts do not replace a main video, and incomplete checks do not produce a missed day", () => {
  const row = classroom({ videos: [{ ...video, short: true }, { ...video, short: true, id: "abcdefghij2" }] });
  assert.equal(cell(row, today, today).status, "pending");
  assert.equal(cell(row, yesterday, today).status, "missed");
  assert.equal(cell(row, "2026-12-13", today).target, 0);
  for (const detail of [{ at: null }, { at: upload.at }, { truncated: true }, { truncated: true, oldest: upload.at }]) {
    assert.equal(cell(classroom({ checks: [{ ...check, ...detail }] }), yesterday, today).status, "unknown");
  }
  assert.equal(cell(row, "2026-12-16", today).status, "empty");
});

test("exclude tests and invalid posts, preserve production steps and distinguish the engine from the job executor", () => {
  const fake = { ...project, yp: { ...project.yp, isTest: true } };
  assert.equal(items({ uploads: [upload], videos: [video] }, {}, [fake]).length, 0);
  const card = { ...project, yp: { ...project.yp, topic: { type: "card" }, cardPublication: { status: "published", urls: ["https://example.com/p/a/"], at } } };
  assert.equal(items({}, {}, [card])[0].state, "unverified");
  const [work] = items({}, {}, [project], [{ id: "p", stage: "2/5 · 작성", now: "작업", state: "ai", job: { engine: "claude" } }]);
  assert.equal(work.state, "ai");
  assert.match(work.author, /Claude/);
  assert.match(work.stage, /작성/);
});

test("distinct channel IDs with the same display name do not share a daily quota", () => {
  const list = groups({ checks: [check, { ...check, channelId: "second" }],
    videos: [video, { ...video, id: "abcdefghij2", channelId: "second", short: true }] });
  assert.equal(list.some(g => cell(g, today, today).status === "met"), false);
  assert.equal(list.filter(g => g.items.length).length, 2);
});

test("only the channel table and a matching, dated pair policy determine targets", () => {
  const source = ["| 채널 | 설명 | 주 포맷 |", "|---|---|---|", "| 메인 (기본) | 보조 정보 | 에세이 |",
    ...["가", "나", "다", "라"].map(channel => "| " + channel + " | 안내 | 교실 포맷 |"),
    "", "## 다른 표", "| 다른 이름 | 별도 | 교실 포맷 |"].join("\n");
  const policy = "## 채널 편성 기준 · 2026. 6. 3.\n다 수학·미술 각 한 쌍, 나머지 세 채널 각 한 쌍. 하루 총 본편 5편과 쇼츠 5편.";
  const map = parsePublishingMap(source, policy);
  assert.deepEqual(map.map(c => c.name), ["메인", "가", "나", "다", "라"]);
  assert.deepEqual(map.map(c => c.daily), [undefined, 1, 1, 2, 1]);
  assert.equal(map[2].from, "2026-06-03");
  assert.equal(parsePublishingMap(source, policy.replace("쇼츠 5", "쇼츠 4")).some(c => c.daily), false);
  assert.equal(parsePublishingMap(source, "").some(c => c.daily), false);
  assert.deepEqual(parsePublishingMap("", policy), []);
});
