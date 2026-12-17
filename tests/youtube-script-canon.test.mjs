import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import * as scriptCheck from "../lib/youtube-script-check.ts";
import * as myinScript from "../lib/myin-script.ts";
import * as scriptStyle from "../lib/youtube-script-style.ts";
import * as scriptSteps from "../lib/youtube-script-steps.ts";

// 손으로 고친 원고 (owner request 2026-10-26): the 구성안 → 제작 move and a v13 음성 start count 관문 1 on the 원고 as spoken.
class ApiError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }
const source = await readFile(new URL("../lib/server/youtube-script-canon.ts", import.meta.url), "utf8");
const compiled = { exports: {} };
// 말투 기계 검사 규칙: the OS document the service client reads (none, or the one a test sets).
let styleDoc = null;
const serviceClient = { from: () => ({ select: () => ({ eq: () => ({ neq: () => ({ order: () => ({ limit: async () => ({ data: styleDoc ? [{ content_md: styleDoc }] : [], error: null }) }) }) }) }) }) };
// The four 원고 정본 come by role (lib/server/canon-roles.ts, tested on its own): here the role helper answers with whatever the client holds.
const asked = [];
const canonRoles = { roleDoc: async () => ({ content_md: "" }), roleDocs: async (db, roles) => {
  asked.push([...roles]);
  const { data } = await db.from("os_documents").select().in();
  if (data.length !== roles.length) throw new ApiError(409, "ROLE_DOC_MISSING", "역할 색인 문서를 찾지 못했어요.");
  return data;
} };
const modules = { "@/lib/http": { ApiError }, "./canon-roles": canonRoles, "@/lib/youtube-script-check": scriptCheck, "@/lib/myin-script": myinScript, "@/lib/youtube-script-style": scriptStyle, "@/lib/youtube-script-steps": scriptSteps,
  "@/lib/supabase/server": { createServiceSupabase: () => serviceClient } };
runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
  { module: compiled, exports: compiled.exports, require: (name) => modules[name], process: { env: {} } });
const { assertSpokenScript, SCRIPT_CANON_ROLES } = compiled.exports;

const canon = ["공정", "구조", "말투", "검수"].map((title) => ({ title, content_md: "| ⑫ 정본 예문 흉내 | \"그래도 저는 이 연구가 좋습니다\" |" }));
const supabase = (docs) => ({ from: () => ({ select: () => ({ in: () => { const result = Promise.resolve({ data: docs, error: null }); result.eq = result.neq = () => result; return result; } }) }) });
const paragraph = (seed) => `${seed} 민지는 약속 시간이 밀릴 때마다 괜찮다고 말해요. 그런데 집에 와서는 오늘도 내 시간을 남이 정했다는 생각에 한참 앉아 있어요. 그래서 다음 약속부터는 시간을 바꾸기 전에 자기한테도 물어봐 달라고 먼저 말해 두기로 했어요.`;
const script = (...extras) => ["# 내가 원하는 것", "", "## 도입", "", ...extras.map((extra, i) => `${paragraph(i)} ${extra}`.trim()).flatMap((line) => [line, ""]),
  "## 출처", "", "1 → 짧은 줄", ""].join("\n");

test("a hand-edited 원고 that keeps 관문 1 passes; headings and the 출처 section are not spoken", async () => {
  await assertSpokenScript(supabase(canon), script("", ""), null);
});

test("a hand edit that breaks 관문 1 is refused with the paragraphs to fix", async () => {
  await assert.rejects(assertSpokenScript(supabase(canon), script("", "그래도 저는 이 연구가 좋습니다. 그럴 수도 있죠."), null), (error) => {
    assert.equal(error.status, 422);
    assert.equal(error.code, "SCRIPT_FORMAT_INVALID");
    assert.match(error.message, /2번 문단 정본 겹침 "그래도 저는 이 연구가 좋습니다/);
    assert.match(error.message, /흐림 종결 .*걸린 문단 2번/);
    return true;
  });
});

test("without the four 원고 정본 the count is not made up", async () => {
  await assert.rejects(assertSpokenScript(supabase(canon.slice(1)), script(""), null), (error) => error.code === "ROLE_DOC_MISSING");
});

test("the four 원고 정본 are asked for by role, 공정 · 구조 · 말투 · 검수 (대표 2026-12-17: never by title)", async () => {
  asked.length = 0;
  await assertSpokenScript(supabase(canon), script("", ""), null);
  assert.deepEqual([...SCRIPT_CANON_ROLES], ["youtube.writing", "youtube.structure", "script.voice", "youtube.editing"]);
  assert.deepEqual(asked, [[...SCRIPT_CANON_ROLES]]);
  assert.doesNotMatch(source, /\.in\("title"|\.eq\("title", "원고|관점형 정본 "/);
});

test("말투 기계 검사: a line the rules document catches stops the gate until it is fixed or the owner keeps it", async () => {
  styleDoc = "## 규칙\n- 정본 작업 낱말: 대목 | 판정";
  try {
    const caught = script("", "저는 이 대목을 제일 오래 봤어요.");
    await assert.rejects(assertSpokenScript(supabase(canon), caught, null), (error) => {
      assert.equal(error.status, 422);
      assert.equal(error.code, "SCRIPT_STYLE_INVALID");
      assert.match(error.message, /걸린 줄 1개: .*정본 작업 낱말 \(대목\)/);
      return true;
    });
    const line = myinScript.myinCleanScript(caught).spoken.find((text) => text.includes("대목"));
    await assertSpokenScript(supabase(canon), caught, null, false, [{ line }]);
  } finally { styleDoc = null; }
});

test("〔 〕 잠금: a 낭독 line still holding 〔 〕 stops 제작 and the voice", async () => {
  styleDoc = null;
  await assert.rejects(assertSpokenScript(supabase(canon), script("그때 저는 〔석 달을 쉬었어요〕."), null),
    (error) => error.status === 422 && error.code === "SCRIPT_BRACKETS_OPEN" && /1개/.test(error.message));
});
