import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// 대표 2026-12-08 「③으로 해」: ③ 미리보기 확인 and 「전체 영상 만들기」 ask in the page (the app browser cancels window.confirm),
// and the run keeps who last started the full video.
const panel = readFileSync("components/myin-v13-panel.tsx", "utf8");
const cost = readFileSync("components/cost-notice.tsx", "utf8");
const run = readFileSync("lib/server/myin-run.ts", "utf8");

test("③ confirm and the full-video button ask with the in-page dialog, not window.confirm", () => {
  for (const line of ["1080p 30fps 전체 영상을 만들어요", "4단계 자료 준비를 시작해요"]) {
    const at = panel.indexOf(line);
    assert.ok(at > 0, line);
    const call = panel.slice(panel.lastIndexOf("confirm(", at) - 5, at);
    assert.match(call, /^cost\.confirm\(\{ text: /, line);
  }
});

test("the in-page dialog asks a plain question with no cost rows", () => {
  assert.match(cost, /export interface PlainAsk \{ text: string; ok: string \}/);
  assert.match(cost, /paid \? "비용이 들어요" : "확인해 주세요"/);
});

test("starting the full video records who pressed it and when", () => {
  assert.match(run, /finalStart: z\.object\(\{ by: z\.string\(\)\.uuid\(\), name: z\.string\(\), at: z\.string\(\)\.datetime\(\) \}\)\.strict\(\)\.optional\(\)/);
  const start = run.slice(run.indexOf("export async function startMyinFinal"), run.indexOf("export async function reopenMyinMaterials"));
  assert.match(start, /finalStart: \{ by: actor\.id, name: actor\.name, at: new Date\(\)\.toISOString\(\) \}/);
  assert.match(run, /finalStart: run\.finalStart \?\? null/);
  assert.match(panel, /전체 영상 시작 · \{when\(run\.finalStart\.at\)\}/);
});
