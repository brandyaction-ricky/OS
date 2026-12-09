// 원고 미리 듣기: what the browser voice reads, and where the button sits.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";

const source = readFileSync("components/youtube-script-listen.tsx", "utf8");
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
const mod = { exports: {} };
new Function("module", "exports", "require", js)(mod, mod.exports, (id) => id.startsWith("react") || id === "lucide-react" ? {} : createRequire(import.meta.url)(id));
const { listenText, listenSentences, LISTEN_RATES } = mod.exports;

test("미리 듣기: markdown marks are not read", () => {
  assert.equal(listenText("**중요한** 말이에요"), "중요한 말이에요");
  assert.equal(listenText("- 첫째, \\[참고] 보세요"), "첫째, [참고] 보세요");
  assert.equal(listenText("![사진](https://x/y.png)사진 뒤 말"), "사진 뒤 말");
  assert.equal(listenText("[링크 글](https://x) 읽어요"), "링크 글 읽어요");
  assert.equal(listenText("1~2배 빠르게"), "1~2배 빠르게");
});

test("미리 듣기: a paragraph is read sentence by sentence", () => {
  assert.deepEqual(listenSentences("첫 문장이에요. 둘째죠? 셋째!  넷째"), ["첫 문장이에요.", "둘째죠?", "셋째!", "넷째"]);
  assert.deepEqual(listenSentences("**"), []);
});

test("미리 듣기: speeds 1 to 2.5, button above the 원고 for everyone who can see it", () => {
  assert.deepEqual([...LISTEN_RATES], [1, 1.25, 1.5, 1.75, 2, 2.5]);
  const outline = readFileSync("components/youtube-process-outline.tsx", "utf8");
  const section = outline.slice(outline.indexOf('title="원고" need extra='), outline.indexOf("<JobLine"));
  assert.match(section, /미리 듣기<\/button>/);
  assert.match(section, /<ScriptListen texts=\{paragraphs\.map/);
  assert.ok(section.indexOf("미리 듣기</button>") < section.indexOf("editable && !viewing"), "listen is not behind the edit check");
});
