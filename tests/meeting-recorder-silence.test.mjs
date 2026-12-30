import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const source = await readFile(new URL("../components/meeting-recorder.tsx", import.meta.url), "utf8");
const pick = /export const looksInvented=[^\n]*/.exec(source)[0].replace("export ", "").replace(/\(text:string\)/, "(text)");
const looksInvented = new Function(`${ts.transpile(pick)}; return looksInvented;`)();

test("a speech-to-text guess with no Korean in it never reaches the notes", () => {
  assert.equal(looksInvented("Дякую!"), true);
  assert.equal(looksInvented("Thank you."), true);
  assert.equal(looksInvented("네, 다음 안건으로 갈게요."), false);
  assert.equal(looksInvented("CTR 4.7%"), true);
  assert.equal(looksInvented("We reviewed the campaign numbers and agreed to move the launch to Friday."), false);
});

test("the recorder keeps the screen on, rotates by the clock, and skips silent segments", async () => {
  assert.match(source, /navigator\.wakeLock\?\.request\("screen"\)/);
  assert.match(source, /Date\.now\(\)-began>=SEGMENT_MS\)\)rotate\(\)/);
  assert.match(source, /if\(checking&&!ears\.sound\|\|blob\.size<=2000&&seconds>=10\)\{setSegments/);
  assert.match(source, /if\(looksInvented\(result\.transcript\)\)\{mark\(segment\.no,"silent"\);return;\}/);
  assert.match(source, /30초째 소리가 안 들려요/);
  assert.match(source, /track\.onmute=\(\)=>setPaused\(true\)/);
});

test("회의로 가기 opens a running meeting without a second recording prompt; a meeting with no notes can still end", async () => {
  const prep = await readFile(new URL("../components/team/prep-actions.tsx", import.meta.url), "utf8");
  // the button only opens the meeting: no auto start, no recording prompt, and the server list is checked before creating
  assert.doesNotMatch(prep, /record=1|action: "meeting\.start"/);
  assert.equal(prep.match(/const fresh = await freshRunning\(token, business\);\s*if \(fresh\.running\)/g)?.length, 2);
  assert.match(prep, /meeting\.status === "active" \|\| meeting\.status === "planned"/);
  const screen = await readFile(new URL("../components/team/meeting-actions.tsx", import.meta.url), "utf8");
  assert.match(screen, /정리 없이 회의 끝내기/);
});

// 2026-12-30 요청: 자동 정리 started before the last segment came in, and a segment that failed was only a line on the recorder.
test("자동 정리 waits for the last segment, and a failed segment leaves its place in the notes", async () => {
  assert.match(source, /setEnding\(true\);recorder\.current\.stop\(\)/);
  assert.match(source, /deliver\.current\(segmentGap\(segment\.no,segment\.seconds\)\)/);
  const screen = await readFile(new URL("../components/team/meeting-actions.tsx", import.meta.url), "utf8");
  assert.match(screen, /if \(!autoAi \|\| recorder\.recording \|\| recorder\.ending \|\|/);
});
