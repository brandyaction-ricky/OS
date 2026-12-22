import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { teamBusiness } from "../lib/team/business.ts";
import { confirmCarried } from "../lib/team/meeting-merge.ts";

const source = await readFile(new URL("../lib/server/meeting-telegram.ts", import.meta.url), "utf8");
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const mod = { exports: {} };
runInNewContext(`(function(require,module,exports){${code}\n})`)((name) => name === "@/lib/team/business" ? { teamBusiness } : name === "@/lib/team/meeting-merge" ? { confirmCarried } : {}, mod, mod.exports);
const { meetingTelegramMessages } = mod.exports;

const row = { id: "m1", title: "마이인 회의", brand: "마이인", starts_at: "2026-12-21T01:06:00Z", metadata: { summary: "### 안내문\n- 분량", items: [
  { id: "1", kind: "decision", text: "안내문은 열 장에서 두 장으로 줄이기로 했다.", brief: "열 장 → 두 장으로 줄이기", topic: "안내문", state: "accepted" },
  { id: "2", kind: "decision", text: "포스터를 붙인다", topic: "포스터", needsOwner: true, state: "accepted" },
  { id: "3", kind: "decision", text: "반복 내용을 뺀다 <중복>", topic: "안내문", state: "accepted" },
  { id: "4", kind: "decision", text: "손으로 넣은 결정", state: "accepted" },
  { id: "5", kind: "task", text: "안내문 새 판을 올린다", state: "accepted", ownerId: "u1", dueOn: "2026-12-21" },
  { id: "6", kind: "task", text: "의자를 옮긴다", state: "accepted" },
  { id: "7", kind: "open", text: "다음 행사 날짜", state: "pending" },
  { id: "8", kind: "decision", text: "버린 항목", state: "discarded" },
] } };

test("the message reads title, 확인 필요, 업무 on top, then each 안건 with every decision and no 미결; only headings are in a quote box (2026-12-22 요청)", () => {
  const messages = meetingTelegramMessages(row, { u1: "구성원" });
  assert.equal(messages.length, 1);
  assert.equal(messages[0], [
    "<b>📋 마이인 회의 확정 · 12월 21일(월)</b>", "확인 필요: 담당 미정 업무 1개, 담당이 필요한 결정 1개", "",
    "<blockquote><b>업무</b></blockquote>", "", "- <b>구성원</b> 안내문 새 판을 올린다 · 12/21까지", "- 의자를 옮긴다 (담당 미정)", "",
    "<blockquote><b>1. 안내문</b></blockquote>", "", "- 열 장 → 두 장으로 줄이기", "- 반복 내용을 뺀다 &lt;중복&gt;", "",
    "<blockquote><b>2. 포스터</b></blockquote>", "", "- 포스터를 붙인다 (담당 필요)", "",
    "<blockquote><b>3. 그 밖의 결정</b></blockquote>", "", "- 손으로 넣은 결정",
  ].join("\n"));
});

test("nothing to settle: no empty box, no 확인 필요; without 정리 only 「정리 없음」", () => {
  const only = (metadata, title = "앵콜 라이브") => meetingTelegramMessages({ ...row, title, metadata }, {});
  assert.deepEqual([...only({ items: [] })], ["<b>📋 앵콜 라이브 회의 확정 · 12월 21일(월)</b>\n정리 없음"]);
  assert.match(only({ summary: "### 일정\n- 공유\n### 매출\n- 공유", items: [] })[0], /정한 것 없음 · 공유: 일정, 매출$/);
  assert.match(only({ summary: "x", items: [{ id: "1", kind: "decision", text: "옛 결정", state: "accepted" }] })[0], /<blockquote><b>결정<\/b><\/blockquote>\n\n- 옛 결정$/);
});

test("a very long meeting goes out in several messages; no decision is cut and each fits Telegram", () => {
  const items = Array.from({ length: 60 }, (_, index) => ({ id: `d${index}`, kind: "decision", text: `결정 ${index} ${"가".repeat(150)}`, topic: `안건 ${index % 4}`, state: "accepted" }));
  const messages = meetingTelegramMessages({ ...row, metadata: { summary: "", items } }, {});
  assert.ok(messages.length > 1 && messages.every(text => text.length <= 4096));
  for (const item of items) assert.ok(messages.join("\n").includes(item.text), item.id);
  // A heading is said once; lines past the tenth follow without a gap.
  assert.equal(messages.join("\n").split("<b>1. 안건 0</b>").length, 2);
  const short = meetingTelegramMessages({ ...row, metadata: { items: items.slice(0, 12).map(item => ({ ...item, text: item.id, topic: "하나" })) } }, {});
  assert.match(short[0], /\n- d9\n- d10\n- d11$/);
});

test("only a confirmed meeting is shared, never one for attendees only, and a failed send never fails the confirm", async () => {
  assert.match(source, /row\.metadata\.visibility === "attendees"/);
  const route = await readFile(new URL("../app/api/v1/team/command/route.ts", import.meta.url), "utf8");
  assert.match(route, /parsed\.data\.action === "meeting\.review"[^\n]*after\(\(\) => shareConfirmedMeeting\(id, origin\)\.catch/);
  const hook = await readFile(new URL("../app/api/v1/telegram/webhook/route.ts", import.meta.url), "utf8");
  assert.match(hook, /meeting_share_business: business\?\.key \?\? null/);
  assert.match(source, /\.eq\("meeting_share_business", business!\)/);
  // 「내 텔레그램으로 먼저 보기」 reaches only the person's own chat with the bot, never a room.
  assert.match(source, /String\(user\.external_chat_id\) === String\(user\.external_user_id\)/);
  assert.match(route, /parsed\.data\.to === "me"[\s\S]{0,200}shareConfirmedMeeting\(parsed\.data\.id!, new URL\(request\.url\)\.origin, actor\.id\)/);
  assert.match(source, /parse_mode: "HTML"/);
  assert.match(route, /if \(row\.status !== "done"\) throw new ApiError\(409, "MEETING_NOT_CONFIRMED"/);
  assert.match(route, /actor\.role !== "admin" && row\.owner_id !== actor\.id/);
});

test("AI to-dos nobody took on and nobody dated start as 결정; 나중에 이어서 goes back to the meeting", async () => {
  const screen = await readFile(new URL("../components/team/meeting-actions.tsx", import.meta.url), "utf8");
  assert.match(screen, /kind: ownerId \|\| dueOn \? "task" as const : "decision" as const/);
  assert.match(screen, /needsOwner: ownerId \|\| dueOn \? undefined : true/);
  assert.match(screen, /await onChanged\(\); router\.push\(`\/organization\/meetings\?meeting=\$\{encodeURIComponent\(meeting\.id\)\}`\);/);
  assert.match(screen, /kind: "decision", needsOwner: true \} : item\)\)\}[^\n]*담당·기한 없는 업무 \{loose\.length\}개 → 결정으로 \(담당 필요\)/);
});
