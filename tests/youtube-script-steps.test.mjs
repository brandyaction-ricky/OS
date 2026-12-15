import assert from "node:assert/strict";
import test from "node:test";
import { parseScriptSteps } from "../lib/youtube-script-steps.ts";

test("reads the 순서 table rows and their marks, nothing else", () => {
  const md = `# 지도\n\n| # | 단계 | 여는 문서 | 하는 일 | 남기는 것 | 누가 |\n|---|---|---|---|---|---|
| 7 ▲ | 쓰기 전에 읽기 | [관점형](/knowledge?document=x) 0절 | 읽는다 | 읽은 절 목록 | 작업 세션 |
| 11 ●▲ | 대표 확인 ③ | 원고 | 듣는다 | 확정 원고 | 대표 |\n\n| 단계 | 새는 곳 | 근거 |\n|---|---|---|\n| 7 | 많다 | 11% |`;
  const steps = parseScriptSteps(md);
  assert.deepEqual(steps.map((s) => [s.n, s.owner, s.leak, s.name, s.who]), [[7, false, true, "쓰기 전에 읽기", "작업 세션"], [11, true, true, "대표 확인 ③", "대표"]]);
  assert.equal(steps[0].open, "[관점형](/knowledge?document=x) 0절");
});
