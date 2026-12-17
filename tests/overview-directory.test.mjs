import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { overviewDirectory } from "../lib/server/overview-directory.ts";
import { pinCandidate } from "../lib/content-locations.ts";
import { parseInstagramAccounts, parsePublishingMap, scopedProjects } from "../lib/youtube-process/publishing-map.ts";
import { buildChannels, EMPTY_FEED } from "../lib/youtube-process/publishing.ts";

const instagram = [
  "## 대시보드 계정", "", "| 계정 | 인스타그램 핸들 | 운영 상태 |", "|---|---|---|",
  "| A | @studio | 운영 중 |", "| B | @studio_j | 운영 중 |", "| C | @STUDIO | 운영 중 |", "| D | @later | 개설 예정 |",
  "| E | @bad/link | 운영 중 |", "| F | — | 운영 중 |", "", "## 제목", "| 보충 | @someone | 운영 중 |",
].join("\r\n");
const youtube = ["| 채널 | 설명 | 주 포맷 |", "|---|---|---|", "| 메인 | 설명 | 영상 |", "| 생활경제교실 | 설명 | 교실 포맷 |"].join("\n");
const directory = parsePublishingMap(youtube, "");
const feed = (extras, projects = []) => buildChannels({ ...EMPTY_FEED, directory, ...extras }, projects, [], new Map(), Date.now());

test("a missing card never moves classroom work or its unknown upload into the main space", () => {
  const video = { id: "work", title: "video", yp: { stage: "topic", topic: { channel: "lesson", type: "live" } } };
  const upload = { id: "a1234567890", channelId: "unknown", projectId: video.id, title: "upload" };
  for (const uploads of [[], [upload]]) {
    const groups = feed({ youtube: { ...EMPTY_FEED.youtube, uploads } }, [video]);
    assert.equal(groups.flatMap(g => g.items).length, 0);
  }
  const map = [{ name: "생활경제교실", classroom: true, publicChannelId: "public" }];
  const channels = [{ id: "lesson", youtube: "public", name: "old name" }];
  const groups = feed({ directory: map, youtube: { ...EMPTY_FEED.youtube, channels } }, [video]);
  assert.deepEqual(groups.filter(g => g.items.length).map(g => g.classroom), [true]);
  assert.deepEqual(scopedProjects([video], channels, [], map, false), []);
  assert.deepEqual(scopedProjects([video], channels, [], map, true), [video]);
});

test("only the two active handles seed account rows, with or without posts", () => {
  const accounts = parseInstagramAccounts(instagram);
  assert.deepEqual(accounts, ["@studio", "@studio_j"]);
  assert.deepEqual(parseInstagramAccounts(instagram.replace("대시보드 계정", "예시")), []);
  const social = ["@STUDIO", "studio", "", "studio"].map((account,i) => ({
    account, id: String(i), platform: i === 3 ? "threads" : "instagram", state: "work",
  }));
  const list = feed({ instagram: accounts, social });
  assert.deepEqual(list.filter(g => g.platform === "instagram").map(g => [g.name, g.items.length]),
    [["@studio", 2], ["@studio_j", 0], ["계정 미지정", 1]]);
  assert.equal(list.find(g => g.platform === "threads").items.length, 1);
});

test("the channel maps are read by their pinned ids through the admin's own scope; a missing one says why, never a same-named one", async () => {
  const docs = [{ id: "ig", content_md: instagram }, { id: "yt", content_md: youtube }];
  let calls = 0;
  const supabase = createClient("https://demo.invalid", "local", { auth: { persistSession: false },
    global: { fetch: async (url, init) => {
      calls++;
      assert.equal(init.method, "GET");
      const q = new URL(url).searchParams;
      assert.equal(q.get("archived_at"), "is.null");
      assert.equal(q.get("status"), "neq.archived");
      assert.equal(q.get("select"), "id,content_md");
      assert.equal(q.get("title"), null);
      const ids = q.get("id").slice(4, -1).split(",");
      return Response.json(docs.filter(doc => ids.includes(doc.id)));
    } },
  });
  const admin = { type: "user", role: "admin", supabase };
  const ids = { youtubeMap: "yt", instagramMap: "ig" };
  for (const user of [{ ...admin, role: "member" }, { ...admin, type: "agent" }]) {
    assert.deepEqual(await overviewDirectory(user, ids), { map: [], instagram: [], problems: [] });
  }
  assert.equal(calls, 0);
  assert.deepEqual(await overviewDirectory(admin, ids), { map: directory, instagram: ["@studio", "@studio_j"], problems: [] });
  docs.shift();
  assert.deepEqual(await overviewDirectory(admin, ids, async () => "휴지통에 있어요"),
    { map: directory, instagram: [], problems: ["인스타그램 계정 지도: 휴지통에 있어요"] });
});

test("a fixed document is pinned once only when one document clearly matches", () => {
  const row = (id, folder, title = "인스타그램 계정 지도") => ({ id, folder, title });
  const known = "02_Wiki/콘텐츠/채널운영/인스타그램";
  assert.equal(pinCandidate("instagramMap", [row("a", known), row("b", "다른 곳")]), "a");
  assert.equal(pinCandidate("instagramMap", [row("a", known), row("b", known)]), null);
  assert.equal(pinCandidate("instagramMap", [row("b", "옮긴 곳")]), "b");
  assert.equal(pinCandidate("instagramMap", [row("b", "옮긴 곳"), row("c", "또 다른 곳")]), null);
  assert.equal(pinCandidate("instagramMap", [row("a", known, "유튜브 채널 지도")]), null);
});

test("without a daily policy, registry aliases, uploads and jobs stay in the same space", () => {
  const cards = [{id:"default", name:"메인"}, {id:"class", name:"생활 경제 교실", youtube:"id"}];
  const registry = [{channelId:"id", title:"이전 이름"}];
  const project = (id, channel, type = "live") => ({id, title:id, yp:{stage:"topic", topic:{channel, type}}});
  const projects = [project("legacy"), project("video","class"), project("card","class","card")];
  for(const map of [directory, []]){
    const list = feed({directory:map, youtube:{...EMPTY_FEED.youtube, channels:cards, checks:[{channelId:"id",name:"이전 이름",at:null}],
      uploads:[{ id:"a1234567890", channelId:"id", projectId:"old", at:"2026-12-01", title:"예약" }] }},projects);
    const classrooms = list.filter(g => g.classroom);
    assert.equal(classrooms.length, 1);
    assert.equal(classrooms[0].target, 0);
    assert.equal(classrooms[0].items.length, 2);
    assert.deepEqual(scopedProjects(projects,cards,registry,map,false).map(p=>p.id), ["legacy","card"]);
    assert.deepEqual(scopedProjects(projects,cards,registry,map,true).map(p=>p.id), ["video"]);
  }
  const alias = feed({youtube:{...EMPTY_FEED.youtube, checks:["a","b"].map(channelId=>({channelId,name:"생활경제교실",at:null}))}});
  assert.equal(alias.filter(g=>g.check && !g.classroom).length,0);
  assert.equal(feed({social:[{platform:"threads", account:"생활경제교실",state:"work",id:"t"}]}).find(g=>g.platform==="threads").classroom,false);
});

test("only explicit official public links in the directory source field can bind a channel", () => {
  const id = "UC" + "a".repeat(22);
  const link = "공개 채널 [@example](https://www.youtube.com/channel/" + id + ")";
  const source = (field, extra = "") => [
    "| 채널 | 설명 | 주 포맷 | 목소리 | 채널 정본 |", "|---|---|---|---|---|",
    "| 영상 (부제) | " + link + " | 본편 | 해설 | " + field + " |", extra,
  ].join("\n");
  const record = parsePublishingMap(source(link + " · 안내"), "");
  assert.deepEqual(record, [{ name: "영상", publicChannelId: id }]);
  for (const field of [link.replace("공개 채널 ", ""), link.replace("www.youtube.com", "www.youtube.com.example.org"),
    link.replace("https:", "http:"), link.replace(id, id + "?test=1"), link + " " + link, ""]) {
    assert.deepEqual(parsePublishingMap(source(field), ""), [{ name: "영상" }]);
  }
  const repeated = parsePublishingMap(source(link, "| 다른 이름 | 설명 | 본편 | 해설 | " + link + " |"), "");
  assert.ok(repeated.every(c => !c.publicChannelId));
});
