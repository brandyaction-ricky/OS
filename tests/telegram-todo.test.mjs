import assert from "node:assert/strict";
import test from "node:test";
import { parseTodoCommand, telegramMessageLink, todoAgendaKey, todoAgendaLine } from "../lib/telegram-todo.ts";

test("parseTodoCommand takes 할일 · 할 일 · /할일@봇 and nothing else", () => {
  assert.equal(parseTodoCommand("할일 랜딩 문구 점검"), "랜딩 문구 점검");
  assert.equal(parseTodoCommand("할 일   랜딩\n문구"), "랜딩 문구");
  assert.equal(parseTodoCommand("/할일@brandyOS_Bot 촬영 준비"), "촬영 준비");
  assert.equal(parseTodoCommand("할일"), "");
  assert.equal(parseTodoCommand("할일들 정리해 줘"), null);
  assert.equal(parseTodoCommand("오늘 할일 뭐야"), null);
});

test("message links and the agenda line", () => {
  assert.equal(telegramMessageLink({ id: -1001234567890 }, 7), "https://t.me/c/1234567890/7");
  assert.equal(telegramMessageLink({ id: -1001, username: "team_room" }, 7), "https://t.me/team_room/7");
  assert.equal(telegramMessageLink({ id: 40 }, 7), "");
  const line = todoAgendaLine({ content: "랜딩  문구 점검", who: "직원A", room: "액션팀 업무 소통방", link: "" });
  assert.equal(line, "- [할일] 랜딩 문구 점검 · 직원A · 액션팀 업무 소통방");
  assert.ok(line.startsWith(todoAgendaKey("랜딩 문구 점검")));
});
