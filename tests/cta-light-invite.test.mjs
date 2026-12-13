import assert from "node:assert/strict";
import test from "node:test";
import { checkScriptBody } from "../lib/youtube-script-check.ts";

const pad = (text) => `${text} ${"이 문단은 길이를 맞추려고 덧붙인 설명 문장이고 검사와 상관없는 평범한 이야기입니다.".repeat(2)}`;
const issues = (...paragraphs) => checkScriptBody(paragraphs.map(pad), null).issues;

test("one light ask passes; a comment invitation is not counted", () => {
  assert.deepEqual(issues("요즘 고민인 거 있으면 댓글로 남겨 주세요. 저도 같이 고민해 보고 다음 영상으로 만들어 볼게요."), []);
  assert.deepEqual(issues("도움이 됐다면 구독해 주세요."), []);
});

test("a second subscribe ask is refused (1회까지)", () => {
  assert.ok(issues("도움이 됐다면 구독해 주세요.", "다음 편도 구독하고 보세요.").some((line) => line.startsWith("구독 요청이 2회")));
});

test("구독자 (the audience) is not an ask", () => {
  assert.deepEqual(issues("구독자 수가 적은 채널도 이렇게 해요.", "구독자 백 명일 때와 만 명일 때는 달라요."), []);
});

test("begging is refused even once", () => {
  for (const text of ["구독 좋아요 꼭 눌러 주세요.", "꼭 구독해 주세요.", "알림 설정 부탁드려요."])
    assert.ok(issues(text).some((line) => line.includes("조르는 요청")), text);
});
