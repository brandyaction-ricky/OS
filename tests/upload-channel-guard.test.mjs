import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { channelMovable } from "../lib/youtube-process/project.ts";

const video = (stage) => ({ ownerId: "maker", assigneeId: "pd", yp: { stage } });
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("채널 옮기기: the maker, the PD or an admin moves a video to another channel at any step until it is uploaded", () => {
  for (const stage of ["topic", "draft", "make", "review", "upload"]) assert.equal(channelMovable(video(stage), "pd", false), true, stage);
  assert.equal(channelMovable(video("review"), "maker", false), true);
  assert.equal(channelMovable(video("review"), "someone", false), false);
  assert.equal(channelMovable(video("review"), "someone", true), true);
  for (const stage of ["shorts", "done"]) assert.equal(channelMovable(video(stage), "pd", true), false, stage);
  assert.match(read("lib/server/youtube-process.ts"), /key === "channel" && channelMovable\(project, actor\.ownerId/);
  // past 주제 the topic screen sends the channel on its own, so the other locked fields are not sent with it
  assert.match(read("components/youtube-process-plan.tsx"), /\{ assigneeId: next\.assigneeId, \.\.\.\(moved \? \{ channel: next\.channel \} : \{\}\), \.\.\.\(roleMovable\(base\)/);
});

test("업로드 안전장치: a video of another channel never goes up on the first connection", () => {
  const hook = read("components/youtube-channel-styles.tsx");
  assert.match(hook, /\?\? \(home \? rows\[0\] : undefined\)/);
  assert.match(hook, /const home = !channel \|\| \(cards\.length > 0 && card\?\.id === cards\[0\]\.id\)/);
  assert.match(read("lib/server/youtube-process-upload.ts"), /if \(project\.yp\.topic\.channel && !input\.connectionChannelId\) throw new ApiError\(409, "UPLOAD_CHANNEL_REQUIRED"/);
  assert.match(read("components/youtube-process-upload.tsx"), /!chosen && !page\.demo \? "올릴 유튜브 채널을 골라 주세요"/);
});
