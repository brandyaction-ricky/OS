import test from "node:test";
import assert from "node:assert/strict";
import { parseWorkMap, workMapSteps } from "../lib/knowledge/work-map.ts";
import { markdownInlineTokens } from "../lib/knowledge-markdown.ts";

const id = n => `10000000-0000-0000-0000-00000000000${n}`, link = (name, n) => `[${name}](/knowledge?document=${id(n)})`;
const table = rows => `| 단계 | 채널 | 정본 | 언제 | 여는 곳 |\n|---|---|---|---|---|\n${rows.join("\n")}`;

test("a step lists the canon of the chosen channel, in table order, with who confirms after it", () => {
  const { rows, unread } = parseWorkMap(`본문\n\n${table([
    `| 1. 주제 | 모두 | ${link("[공통] 기획", 1)} | 반드시 | 표 |`,
    `| 2. 원고 | 가 · 다 | ${link("관점형", 2)} | 반드시 | 0절 |`,
    `| 2. 원고 | 나 | ${link("전달형", 3)} | 반드시 | 2절 |`,
    `| 2. 원고 | 모두 | ${link("재료", 4)} | 필요할 때 | 사례 |`,
    "| 2. 원고 | 모두 | — | 확인 | 담당자 |",
  ])}\n\n| 다른 표 | 값 |\n|---|---|\n| 1. 무관 | x |`, ["가", "나", "다"]);
  assert.equal(unread, 0, "other tables in the document are not the map");
  const steps = channel => workMapSteps(rows, channel);
  assert.deepEqual(steps("가").map(step => [step.name, step.varies]), [["주제", false], ["원고", true]]);
  assert.equal(steps("가")[0].must[0].label, "[공통] 기획");
  assert.deepEqual(["가", "나", "다"].map(name => steps(name)[1].must.map(row => row.label)), [["관점형"], ["전달형"], ["관점형"]]);
  assert.deepEqual([steps("나")[1].maybe[0].where, steps("나")[1].confirm[0].where], ["사례", "담당자"]);
});

test("a slip in the table is counted, never dropped silently", () => {
  const { rows, unread } = parseWorkMap(table([
    `| 1. 주제 | 모르는 채널 | ${link("가", 1)} | 반드시 | 표 |`, "| 1. 주제 | 모두 | 링크 없음 | 반드시 | 표 |", `| 1. 주제 | 모두 | ${link("가", 1)} | 꼭 | 표 |`, `| 주제 | 모두 | ${link("가", 1)} | 반드시 | 표 |`,
  ]), ["가"]);
  assert.deepEqual([rows.length, unread], [0, 4]);
});

test("a document name in brackets is still a link on the page, and wiki links stay wiki links", () => {
  const read = text => markdownInlineTokens(text).filter(token => token.type !== "text").map(token => [token.type, token.text]);
  assert.deepEqual(read(`${link("[공통] 기획", 1)} · ${link("현재기준", 2)} · [[노트]] · [x] ${link("가", 3)}`), [["link", "[공통] 기획"], ["link", "현재기준"], ["wiki", "노트"], ["link", "가"]]);
});
