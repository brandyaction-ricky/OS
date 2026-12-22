import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = file => readFile(new URL(`../components/${file}`, import.meta.url), "utf8");

// 주제 찾기 (요청 2026-12-22): the channel picked in 주제 후보 moves the screen below; the screen below never moves the one above,
// and following a channel only reads kept results.
test("the 주제 후보 channel is handed to the 롱폼 and 카드뉴스 screens below", async () => {
  const [hub, topics, discover, card] = await Promise.all(["topic-hub.tsx", "archive-topics.tsx", "youtube-process-discover.tsx", "youtube-process-card.tsx"].map(read));
  assert.match(topics, /setChannel\(event\.target\.value\); onChannel\?\.\(event\.target\.value\)/);
  assert.match(hub, /<ArchiveTopics onChannel=\{setChannel\} \/>/);
  assert.match(hub, /<YoutubeDiscoverScreen bare channel=\{channel\} \/>/);
  assert.match(hub, /<CardStart [^\n]*channel=\{channel\}/);
  assert.match(discover, /useEffect\(\(\) => \{ if \(channel\) pickChannel\(channel\); \}, \[channel\]\)/);
  assert.match(card, /if \(channel\) setForm\(now => \(\{ \.\.\.now, channel \}\)\); \}, \[channel\]\)/);
  // Only the 「검색」 press (explicit) asks YouTube again; a channel change reads what is kept.
  assert.match(discover, /explicit \? "refresh=1" : "cachedOnly=1"/);
  assert.doesNotMatch(discover.match(/const pickChannel = [^\n]*/)[0], /setRun|startSearch/);
});
