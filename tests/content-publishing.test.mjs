import test from "node:test";
import assert from "node:assert/strict";
import { parsePublishingMap } from "../lib/youtube-process/publishing-map.ts";
import { buildChannels, cell, day, EMPTY_FEED, incompleteDay, late, sevenDays, socialProblem, socialStatus } from "../lib/youtube-process/publishing.ts";
import { overviewRows } from "../lib/youtube-process/overview.ts";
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

test("checks, published records and directory aliases match by platform and normalized handle", () => {
  const instagram = { platform: "instagram", account: "Studio", at };
  const thread = { platform: "threads", account: "@STUDIO", at };
  const story = { id: "post", platform: "instagram", account: " @STUDIO ", state: "published",
    url: "https://www.instagram.com/reel/clip1/", provider: true, href: "", at };
  const message = { ...story, platform: "threads", account: "studio", url: "https://www.threads.com/@studio/post/sample1" };
  const list = groups({}, {
    instagram: ["@studio", "studio.b"],
    socialChecks: [instagram, thread, { ...thread, account: "studio.c" }],
    social: [story, message, { ...message, id: "copy", url: "https://threads.net/@studio/post/sample1/?ref=share" }],
  });
  const account = key => list.find(g => g.key === key);
  assert.equal(list.filter(g => g.platform === "instagram").length, 2);
  assert.equal(list.filter(g => g.platform === "threads").length, 2);
  assert.equal(account("instagram:@studio").socialCheck.account, "@studio");
  assert.equal(account("instagram:@studio").items[0].source, "인스타그램 직접 조회");
  assert.equal(account("threads:@studio").items[0].source, "Threads 직접 조회");
  assert.equal(account("threads:@studio").items.length, 1);
  assert.equal(account("threads:@studio.c").items.length, 0);
  assert.equal(cell(account("threads:@studio.c"), today, today).status, "empty");
  assert.equal(cell(account("instagram:@studio.b"), today, today).status, "unknown");
  assert.equal(account("instagram:@studio.b").socialCheck.reason, "disconnected");
  assert.match(socialStatus(account("instagram:@studio").socialCheck), /2026-12-15 00:00.*50건/);
});

test("live missing accounts stay unverified, empty demo rows keep their existing behavior", () => {
  const demo = groups().find(g => g.platform === "instagram");
  assert.equal(demo.socialCheck, undefined);
  assert.equal(cell(demo, today, today).status, "empty");
  const live = groups({}, { socialChecks: [] }).find(g => g.platform === "instagram");
  assert.equal(cell(live, today, today).status, "unknown");
  assert.equal(incompleteDay(live, today, today), true);
  assert.equal(incompleteDay(live, "2026-12-16", today), false);
  const unknown = groups({}, { socialChecks: [], socialAccountsIncomplete: true, instagram: ["@sample"] }).find(g => g.platform === "instagram");
  assert.equal(unknown.socialCheck.reason, "unverified");
  const blank = groups({}, { socialChecks: [{ platform: "threads", account: "", at }] }).find(g => g.platform === "threads");
  assert.equal(blank.socialCheck.reason, "unverified");
  assert.equal(cell(blank, today, today).status, "unknown");
});

test("failed account lookups keep verified OS posts without claiming a complete day or losing upcoming work", () => {
  const item = { id: "receipt", platform: "instagram", account: "studio", state: "published", at, url: "https://www.instagram.com/p/one/" };
  for (const reason of ["failed", "unverified", "expired", "disconnected"]) {
    const check = { account: "@studio", platform: "instagram", at, reason };
    const account = groups({}, { socialChecks: [check], social: [item, { ...item, id: "plan", state: "scheduled", url: undefined, due: "2026-12-16" }] })
      .find(g => g.platform === "instagram");
    assert.equal(cell(account, yesterday, today).status, "unknown");
    assert.equal(cell(account, today, today).count, 1);
    assert.equal(cell(account, today, today).incomplete, true);
    assert.equal(cell(account, "2026-12-16", today).status, "planned");
    assert.ok(socialProblem(account.socialCheck));
    assert.match(socialStatus(account.socialCheck), /OS 기록만/);
    assert.equal(account.items[0].source, "소셜 발행 기록");
  }
});

test("a directly checked Instagram post supersedes an OS card link without adding a phantom unassigned row", () => {
  const card = { ...project, yp: { ...project.yp, topic: { type: "card" },
    cardPublication: { status: "published", urls: ["https://www.instagram.com/p/reused/"], at } } };
  const event = { platform: "instagram", account: "@studio", at };
  const post = { ...event, id: "one", state: "published", provider: true, url: "https://instagram.com/reel/reused/" };
  const rows = groups({}, { socialChecks: [event], social: [post] }, [card]).filter(g => g.platform === "instagram");
  assert.deepEqual(rows.map(g => [g.name, g.items.length]), [["@studio", 1]]);
  assert.equal(rows[0].items[0].source, "인스타그램 직접 조회");
});

test("inactive operation periods mute missed days and deadlines only, with no retroactive debt on restart", async () => {
  const { attention, workError, upcoming } = await import("../lib/youtube-process/publishing.ts");
  const { channelDetail } = await import("../lib/youtube-process/channel-detail.ts");
  const social = ["scheduled", "blocked", "review", "published"].map((state,index) => ({
    id: String(index), platform:"youtube", format:"본편", state, account:name, at, due:upload.at, title:state, href:"",
  }));
  for (const status of ["improving","paused","preparing","active","unknown"]) {
    const operations = { ["youtube:"+name]: { status, since: at, version: 2 } };
    const scope = status === "unknown" ? { operationsUnavailable: true } : { operations };
    const row = groups({videos:[video]}, {social,...scope}).find(g => g.name === name);
    const detail = channelDetail(row,yesterday,[yesterday,today],now);
    assert.equal(detail.selected.target,0);
    assert.notEqual(detail.selected.status,"missed");
    assert.equal(detail.week[1].target,status === "active" ? 1 : 0);
    assert.equal(detail.week[1].count,1);
    assert.deepEqual(detail.errors.map(p=>p.title),["blocked"]);
    const task = detail.pending.find(p=>p.state==="scheduled");
    assert.equal(late(task,now),false);
    assert.equal(upcoming(task,now),false);
    assert.equal(attention(task,now),false);
    assert.equal(workError({...detail.errors[0],revision:true}),false);
    assert.equal(detail.notices.some(p=>p.state==="review"),true);
  }
});

test("an arrived AI result still asks for review in the publishing dashboard", () => {
  const job = { id:"job", sourceId:"p", task:"원고", ownerId:"me", report:{ conclusion:"완료" },
    status:"done", requestedAt:at, doneAt:"2026-12-14T16:01:00Z" };
  const rows = overviewRows([project], [job], {id:"me",canConfirm:false}, now).rows;
  assert.equal(rows[0].state, "result");
  const [record] = items({}, {}, [project], rows);
  assert.equal(record.state, "review");
  assert.match(record.stage, /AI 결과 도착/);
});

test("a post-publication failure stays visible as work without duplicating the release or its deadline", () => {
  const failed = { id:"f", sourceId:"p", task:"기사", status:"blocked", requestedAt:at };
  const done = { id:"ok", sourceId:"p", task:"설명", ownerId:"me", report:{ conclusion:"완료" },
    status:"done", requestedAt:"2026-12-14T16:00:00Z", doneAt:"2026-12-14T16:01:00Z" };
  const view = jobs => overviewRows([project], jobs, {id:"me",canConfirm:false}, now).rows;
  const rows = view([failed,done]);
  assert.equal(rows[0].state, "result");
  assert.deepEqual(rows[0].failures, ["기사"]);
  assert.equal(view([failed, {...done,task:"기사"}])[0].failures, undefined);
  const row = groups({ uploads:[upload], videos:[video] }, {plans:[{id:"p",video:video.id,date:yesterday}]}, [project], rows).find(g => g.name === name);
  assert.equal(cell(row,today,today).count,1);
  assert.equal(row.items.filter(i=>i.state==="blocked").length,1);
  assert.equal(row.items.find(i=>i.state==="blocked").due,undefined);
  assert.match(row.items.find(i=>i.state==="blocked").stage,/기사/);
});
