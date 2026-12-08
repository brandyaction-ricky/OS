import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { uploadFinal } from "../lib/youtube-process/stages.ts";

// 빠른 미리보기 (「영상 편집 반복 방식 v0.1」 ③, 대표 2026-12-08): a longform's whole video at 10 fps, sent at 960×540 to watch and note,
// then 고화질로 만들기 makes the same pictures and sound at 1080p once. The preview never goes to YouTube.
const read = (file) => readFile(new URL(`../${file}`, import.meta.url), "utf8");

test("a quick preview is never the video that goes up", () => {
  const full = { v: 1, at: "2026-12-08T01:00:00.000Z", source: "myin" }, quick = { v: 2, at: "2026-12-08T02:00:00.000Z", source: "myin", quick: true };
  assert.equal(uploadFinal([full, quick], null).v, 1, "the 1080p before it");
  assert.equal(uploadFinal([quick], null), null, "only a preview: nothing to upload");
  assert.equal(uploadFinal([full, quick, { v: 3, at: "2026-12-08T03:00:00.000Z", source: "myin" }], null).v, 3, "the 1080p made after it");
});

test("the run carries the preview from the button to the render PC and onto the final", async () => {
  const run = await read("lib/server/myin-run.ts");
  const start = run.slice(run.indexOf("export async function startMyinFinal"), run.indexOf("export async function reopenMyinMaterials"));
  assert.match(start, /if \(quick && \(run\.layout \|\| run\.renderer\)\) throw/, "Logan's longform only");
  assert.match(start, /const full = !quick && record\.stage === "final_ready" && Boolean\(run\.final\?\.quick/, "고화질로 만들기 opens after a preview");
  assert.match(start, /\.\.\.\(quick \? \{ quickFinal: true as const \} : \{\}\) \};\n  if \(!quick\) delete next\.quickFinal;/);
  assert.match(run, /run\.layout \|\| run\.renderer \|\| run\.quickFinal \? \{\} : \{ summary:/, "no handouts for a preview");
  const claim = run.slice(run.indexOf("export async function claimMyinFinal"), run.indexOf("export async function completeMyinFinal"));
  assert.match(claim, /\.\.\.\(run\.quickFinal \? \{ quick: true as const \} : \{\}\)/);
  const complete = run.slice(run.indexOf("export async function completeMyinFinal"), run.indexOf("async function syncDraftVersion"));
  assert.match(complete, /\.\.\.\(run\.quickFinal \? \{ quick: true as const \} : \{\}\) \} \};/);
  assert.match(complete, /delete next\.quickFinal;/);
  assert.match(complete, /if \(!run\.quickFinal\) await syncDraftVersion/);
  // cleared by a 1080p start, by the landing final, and by the automatic finals (③ confirm with scene pictures, the editor's 완성)
  assert.equal((run.match(/delete next\.quickFinal;/g) ?? []).length, 4);
  const route = await read("app/api/v1/content/youtube-automation/myin/route.ts");
  assert.match(route, /quick: z\.literal\(true\)\.optional\(\)/);
  assert.match(route, /startMyinFinal\(actor, input\.runId, input\.sizes, input\.quick\)/);
});

test("the 최종 검토 confirm waits for the 1080p video", async () => {
  const stages = await read("lib/server/youtube-process-stages.ts");
  assert.match(stages, /finals\.filter\(final => !final\.aspect\)\.at\(-1\)\?\.quick \? "최신 버전이 빠른 미리보기예요/);
  assert.match(stages, /\.\.\.\(final\.quick \? \{ quick: true as const \} : \{\}\)/, "the versions list knows a preview");
});

test("the render PC draws a preview at 10 fps, sends 960×540 and skips the handouts; helpers draw at the same fps", async () => {
  const worker = await read("tools/youtube-media-worker.mjs");
  assert.match(worker, /\.\.\.\(job\.quick \? \{ MYIN_FINAL_FPS: "10" \} : \{\}\)/);
  assert.match(worker, /if \(job\.quick\) \{[\s\S]{0,200}"scale=960:540"[\s\S]{0,300}renameSync\(small, video\);\n      \} else await runAsync\(myinPython, \["render_myin\.py", "os_myin", "handouts"\]/);
  const split = await read("tools/myin-split.mjs");
  assert.match(split, /MYIN_\(FINAL_FPS\|/, "MYIN_FINAL_FPS goes to the helpers");
});

test("the screens name a preview and offer 고화질로 만들기", async () => {
  const panel = await read("components/myin-v13-panel.tsx");
  assert.match(panel, /post\("\/myin", "PATCH", \{ action: "final", runId: run\.id, quick: true \}\)/);
  assert.match(panel, /고화질로 만들기 \(1080p\)/);
  assert.match(panel, /\.\.\.\(run\.quickFinal \? \{ quick: true \} : \{\}\)/, "a stopped preview is retried as a preview");
  for (const file of ["components/youtube-process-final.tsx", "components/youtube-process-make.tsx"]) assert.match(await read(file), /quick \? "빠른 미리보기 540p" : "자동 제작"/);
});
