import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { sheetCrop } from "../lib/myin-scene-notes.ts";
import { screenPrompt } from "../lib/youtube-screen-check.ts";
import { scriptKey, withNotePatch } from "../lib/youtube-process/stages.ts";

// 영상 QA 4단계 (2026-12-22): what the 제작 screen said and what really happened differed.
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("a sheet is cut by its own columns: 3 × 4 from the longform engine, 4 × 3 from ours, a web short's last sheet only as tall as it needs", () => {
  assert.deepEqual(sheetCrop(4, 3, 12), { width: "300%", height: "400%", left: "-100%", top: "-100%" });
  assert.deepEqual(sheetCrop(4, 4, 12), { width: "400%", height: "300%", left: "0%", top: "-100%" }, "#5 is the first of the second row");
  assert.deepEqual(sheetCrop(5, 4, 6), { width: "400%", height: "200%", left: "-100%", top: "-100%" });
  assert.match(read("components/myin-v13-panel.tsx"), /columns=\{run\.renderer \? 4 : 3\}/);
  for (const [file, grid] of [["tools/basic/render.py", /\(4 \* 480, 3 \* 270\)/], ["tools/r16/r16.py", /\(4 \* 480, 3 \* 270\)/], ["tools/broll/theme.json", /"cols": 4, "rows": 3/], ["tools/web-short/render.py", /cw, cols = 270, 4/]])
    assert.match(read(file), grid, `${file} lays four columns`);
  assert.match(screenPrompt("", false, 4), /4열\(가로로 4칸씩\)으로 들어 있고, 칸마다 왼쪽 위 숫자가 장면 번호/);
  assert.match(screenPrompt("", false), /3열 × 4행으로 들어 있고, 칸마다 왼쪽 아래 빨간 「#번호」가 장면 번호/);
});

test("a 지적 set to 「무시」 can be decided again; one already sent to the 원고 cannot", () => {
  const outline = { script: "문단", versions: [] }, decision = { key: scriptKey("문단"), issue: "12345678", action: "ignore", reason: "개선" };
  const note = { quote: "문단", before: "", after: "", text: "일부러 둔 표현", decision };
  const ignored = withNotePatch(outline, { note }, "담당자", "t1", "one");
  const adopted = withNotePatch(ignored, { note: { ...note, text: "고친 문장", decision: { ...decision, action: "adopt" } } }, "담당자", "t2", "two");
  assert.deepEqual(adopted.notes.map((row) => [row.id, row.state]), [["two", "open"]], "the new decision takes the old one's place");
  assert.throws(() => withNotePatch(adopted, { note }, "담당자", "t3", "three"), /이미 결정/);
  // 다시 검수 gave the 지적 another id: the carried-over 무시 is replaced too, not left beside the new decision.
  const carried = withNotePatch(ignored, { note: { ...note, text: "다른 이유", decision: { ...decision, issue: "87654321" } } }, "담당자", "t4", "four");
  assert.deepEqual(carried.notes.map((row) => row.id), ["four"]);
});

test("no screen or work order names one channel's people, and the texts follow what draws the video", () => {
  const panel = read("components/myin-v13-panel.tsx"), settings = read("components/myin-make-settings.tsx");
  for (const file of ["components/myin-v13-panel.tsx", "components/myin-make-settings.tsx", "lib/server/youtube-ai-jobs.ts", "lib/server/myin-storyboard-job.ts", "lib/server/broll-storyboard-job.ts", "lib/page-guides.ts"])
    assert.doesNotMatch(read(file), /로건(, |·| · )유쓰/, file);
  assert.match(panel, /const pictures = !short && !engine;/);
  assert.match(settings, /이렇게 두 번은 사람이 눌러요/);
  assert.match(panel, /onClick=\{\(\) => void makeFinal\(run\)\}>\{busy === "final" \? "시작하는 중…" : "전체 영상 만들기"\}<\/button>\n\s+<button type="button" className="secondary-button" onClick=\{\(\) => openStep\(4\)\}/, "the last button is on the card, not inside step 4");
  assert.match(panel, /board\?\.cta\.length && !run\.paidOk && !await askVoice\(/, "what was paid for at the start is not asked again");
  assert.match(panel, /if \(busy === "start" && run && run\.id !== startedFrom\.current\) setBusy\(""\)/, "the screen moves on once the run is there");
});
