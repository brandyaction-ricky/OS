import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("문장별 연기 지시: the canon list, sentence split and no three in a row", async () => {
  const { allowedDirections, splitSentences, noThreeInRow } = await import("../lib/youtube-voice-dirs.ts");
  const canon = "- **문장별 연기 지시**\n  - 허용 목록(문장의 역할별):\n    - 묻기·끌어들이기: 진짜로 묻듯이 · 궁금해하며\n    - 판정·주장: 단호하게 · 힘주어\n  - 같은 지시를 세 문장 연속으로 쓰지 않는다.\n- 다른: 무시";
  assert.deepEqual(allowedDirections(canon), ["진짜로 묻듯이", "궁금해하며", "단호하게", "힘주어"]);
  assert.deepEqual(splitSentences("정말 그럴까요? 아니에요. 그건 «……» 끝이 없는 말"), ["정말 그럴까요?", "아니에요.", "그건 «……»", "끝이 없는 말"]);
  assert.deepEqual(splitSentences("“이게 뭐야?” 그가 말했다."), ["“이게 뭐야?”", "그가 말했다."]);
  assert.deepEqual(noThreeInRow(["a", "a", "a", "b", "a"]), ["a", "a", "", "b", "a"]);
});

test("문장별 연기 지시: the start switch reaches the run, the render PC job and the engine file", async () => {
  const run = await readFile(new URL("../lib/server/myin-run.ts", import.meta.url), "utf8");
  assert.match(run, /dirsOn \? \["sentence-dirs"\] : \[\]/, "on and off are two runs");
  assert.match(run, /const dirsOn = Boolean\(settings\?\.voiceDirs\) && [^;]*!input\.voiceStyle\?\.startsWith\("plain"\) && input\.renderer !== "broll";/, "담백판 never (owner 2026-12-21 · 12-23)");
  assert.match(await readFile(new URL("../components/myin-make-settings.tsx", import.meta.url), "utf8"), /\{fresh && !short && !plainVoice \? <label className="yt-check"><input type="checkbox" checked=\{Boolean\(value\.voiceDirs\)\}/, "and the box is not shown");
  assert.match(run, /run\.voiceDirs \? \{ sentDirs: run\.voiceDirs\.rows \}/);
  assert.match(run, /Boolean\(m\.voiceDirs\) === Boolean\(like\.voiceDirs\)/, "a voice lends paragraphs only to one made the same way");
  const worker = await readFile(new URL("../tools/youtube-media-worker.mjs", import.meta.url), "utf8");
  assert.match(worker, /speaker\.env\.VOICE_SENT_DIRS = sentDirs/);
});
