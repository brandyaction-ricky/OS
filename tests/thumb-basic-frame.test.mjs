import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { createRequire } from "node:module";
import { createElement } from "react";
import test from "node:test";
import ts from "typescript";
import * as thumbStyle from "../lib/youtube-process/thumb-style.ts";
import { channelStyleInput } from "../lib/youtube-process/channel-style.ts";

// 베마이형 (베이직한 마케팅 이야기 첫 편 A안, GPT 인계 2026-12-14 §7 · canvas.js): the lines are fitted to their boxes as canvas.js does.
const { THUMB_STYLES, thumbLayout, cleanThumbEdit } = thumbStyle;
const style = THUMB_STYLES.anim, at = (text, accent = "") => thumbLayout({ text, accent }, style, { frame: "basic" });

test("A안 「마케팅 왕초보 / 이것부터 보세요」 gets canvas.js's sizes, narrowing and the turned band", () => {
  const look = at("마케팅 왕초보\n이것부터 보세요", "이것부터");
  const [top, bottom] = look.basic.lines;
  // canvas.js: W = 6·83.2 + 20 + 3.2 → p = min(159, 648·100/(W·0.69)) = 159, width 648/W of 100 px over height 1.59
  assert.deepEqual([top.size, top.scaleX, top.outline, top.onBand], [159, 0.78, 0, true]);
  assert.deepEqual([bottom.size, bottom.scaleX, bottom.outline, bottom.onBand], [172.5, 0.69, 10.4, false]);
  assert.deepEqual(look.basic.band, { left: 51, top: 166, width: 692, height: 170 });
  assert.ok(look.checks.every((check) => check.ok), JSON.stringify(look.checks));
});

test("two lines of at most 11 letters (spaces counted); the frame survives cleanThumbEdit and channel cards", () => {
  assert.equal(at("마케팅 왕초보").checks.find((check) => check.id === "lines").ok, false);
  const long = at("마케팅 왕초보\n이것부터 꼭 먼저 보세요");
  assert.match(long.checks.find((check) => check.id === "chars").text, /13자 — 한 줄은 공백 포함 11자까지/);
  assert.deepEqual(cleanThumbEdit({ frame: "basic", size: 140 }, style), { frame: "basic" });
  assert.equal(channelStyleInput.shape.thumbFrame.parse("basic"), "basic");
});

test("the PNG renderer (next/og) draws the frame with the red word", async () => {
  const require = createRequire(import.meta.url);
  const { ImageResponse } = require("next/og");
  const view = { exports: {} };
  const source = await readFile(new URL("../lib/youtube-process/thumb-frame.tsx", import.meta.url), "utf8");
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText,
    { module: view, exports: view.exports, require: (name) => name === "./thumb-style.ts" ? thumbStyle : require(name) });
  const fonts = [{ name: "Pretendard", weight: 900, style: "normal", data: await readFile(new URL("../lib/cardnews/fonts/Pretendard-900.otf", import.meta.url)) }];
  const png = Buffer.from(await new ImageResponse(createElement(view.exports.ThumbFrame, { style, copy: { text: "마케팅 왕초보\n이것부터 보세요", accent: "이것부터" }, edit: { frame: "basic" } }),
    { width: 1280, height: 720, fonts }).arrayBuffer());
  assert.equal(png.subarray(1, 4).toString(), "PNG");
  assert.ok(png.length > 20000, `${png.length} bytes`);
});
