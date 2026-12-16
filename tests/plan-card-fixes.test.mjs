import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("pattern examples match a decomposed-Hangul YouTube title", async () => {
  const src = await readFile(new URL("../lib/server/youtube-process-ai.ts", import.meta.url), "utf8");
  assert.match(src, /const sameText = \(text: string\) => text\.normalize\("NFC"\)/);
  const sameText = (text) => text.normalize("NFC").replace(/[^\p{L}\p{N}]+/gu, "");
  const title = "엄마만 모르는 딸이 엄마를 싫어하는 이유".normalize("NFD");
  assert.ok(sameText(title).includes(sameText("엄마만 모르는 딸이 엄마를 싫어하는 이유")));
  // 참고 영상 관문 (2026-12-16): off-topic or thin results go down the stage ladder through the OS search, never the AI's own search.
  assert.match(src, /market에 error가 있으면\(유튜브 검색 실패\) action=search/);
});

test("procedure documents kept only as records are not handed to the AI", async () => {
  const src = await readFile(new URL("../lib/server/content-generation.ts", import.meta.url), "utf8");
  const body = /export const notCurrent = \(title: string, body: string\) =>\n\s*(.+);/.exec(src)?.[1];
  assert.ok(body);
  const notCurrent = new Function("title", "body", `return ${body};`);
  assert.equal(notCurrent("12 행동지표 확정 — 이전 기준 보존", ""), true);
  assert.equal(notCurrent("[4편] — 이전 원문", ""), true);
  assert.equal(notCurrent("04 관계욕구 강의안 (2026-06-24 보존본)", ""), true);
  assert.equal(notCurrent("브랜디액션 유튜브 제목·썸네일 확정 스킬", "# 과거 이관본 안내 — 2026-10-01"), true);
  assert.equal(notCurrent("패키징_절차", "# 패키징 절차"), false);
});

test("a KOSIS refusal carries KOSIS's own reason", async () => {
  const { normalizeKosis } = await import("../lib/kosis.ts");
  assert.throws(() => normalizeKosis({ action: "data" }, { err: "20", errMsg: "필수요청변수값이 누락되었습니다." }), /KOSIS: 20 필수요청변수값이 누락되었습니다/);
});
