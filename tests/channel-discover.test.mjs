import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { categoryQuery, DISCOVER_CATEGORIES, discoverCategoriesOf, matchesDiscoverScope, parseDiscoverCategories } from "../lib/youtube-process/discover.ts";

test("a channel card's 분류 lines become lettered categories", () => {
  const list = parseDiscoverCategories("관계: 인간관계, 관계 고민\n\n태도\nAI 활용：AI 활용, 챗GPT 업무");
  assert.deepEqual(list, [["A", "관계", ["인간관계", "관계 고민"]], ["B", "태도", ["태도"]], ["C", "AI 활용", ["AI 활용", "챗GPT 업무"]]]);
  assert.equal(categoryQuery("A", list), '인간관계|"관계 고민"');
  assert.ok(matchesDiscoverScope("인간관계가 힘든 이유", "A", list));
  assert.ok(!matchesDiscoverScope("주식 투자 입문", "all", list));
});

test("the 기본 채널 keeps A~L; another channel without lines has none", () => {
  assert.equal(discoverCategoriesOf({ discover: "" }, true), DISCOVER_CATEGORIES);
  assert.deepEqual(discoverCategoriesOf({ discover: "" }, false), []);
  assert.equal(discoverCategoriesOf({ discover: "관계" }, true).length, 1);
  assert.equal(categoryQuery("A"), categoryQuery("A", DISCOVER_CATEGORIES));
});

test("search, cache, 틈새 and screen follow the chosen channel", () => {
  const server = readFileSync(new URL("../lib/server/youtube-discover.ts", import.meta.url), "utf8");
  assert.match(server, /channel: z\.string\(\)\.uuid\(\)\.optional\(\)/);
  assert.match(server, /\.\.\.\(channel \? \[channel, input\.q \? "" : categories\] : \[\]\)/);
  assert.match(server, /await keepFoundBreakouts\(service, actor, .*, channel\);/);
  const niche = readFileSync(new URL("../lib/server/youtube-niche.ts", import.meta.url), "utf8");
  assert.match(niche, /if \(!inNichePool\(m, channel, watchers\)\) continue;/);
  assert.match(niche, /ypUuid\(`yp-niche-board:\$\{channel\}`\)/);
  const screen = readFileSync(new URL("../components/youtube-process-discover.tsx", import.meta.url), "utf8");
  assert.match(screen, /aria-label="주제 찾기 채널"/);
  assert.match(screen, /pick\.category\), team, ypChannel\)/);
  const card = readFileSync(new URL("../lib/youtube-process/channel-style.ts", import.meta.url), "utf8");
  assert.match(card, /discover: z\.string\(\)\.max\(1500\)\.default\(""\)/);
});

test("채널별 틈새: each channel groups only its own 재료; the 기본 채널 keeps the old ones", async () => {
  const { inNichePool } = await import("../lib/youtube-process/discover.ts");
  const watchers = new Map([["UC-home", new Set([undefined])], ["UC-bm", new Set(["bm"])], ["UC-both", new Set([undefined, "bm"])]]);
  // Kept by hand: the channel it was kept under.
  assert.equal(inNichePool({ discoverySource: "keyword" }, undefined, watchers), true);
  assert.equal(inNichePool({ discoverySource: "keyword" }, "bm", watchers), false);
  assert.equal(inNichePool({ discoverySource: "keyword", ypChannel: "bm" }, "bm", watchers), true);
  assert.equal(inNichePool({ discoverySource: "keyword", ypChannel: "bm" }, undefined, watchers), false);
  // From the hourly check: whoever watches that YouTube channel.
  assert.equal(inNichePool({ discoverySource: "tracked_channel", channelId: "UC-bm" }, "bm", watchers), true);
  assert.equal(inNichePool({ discoverySource: "tracked_channel", channelId: "UC-bm" }, undefined, watchers), false);
  assert.equal(inNichePool({ discoverySource: "tracked_channel", channelId: "UC-both" }, undefined, watchers), true);
  assert.equal(inNichePool({ discoverySource: "tracked_channel", channelId: "UC-both" }, "bm", watchers), true);
  // Watched by no card any more: stays the 기본 채널's, as before.
  assert.equal(inNichePool({ discoverySource: "tracked_channel", channelId: "UC-gone" }, undefined, watchers), true);
  assert.equal(inNichePool({ discoverySource: "tracked_channel", channelId: "UC-gone" }, "bm", watchers), false);
});
