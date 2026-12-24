import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { actingLines, actingMissing, chapterMissing, myinBreathText, myinCleanScript, myinRunMatchesScript, myinScriptMarkdown, myinSubtitleMarkdown } from "../lib/myin-script.ts";

// The render PC runs Logan's stage_voice.py unchanged; the OS must send Fish exactly the paragraphs it speaks.
test("an OS manuscript becomes Logan's script: head comments dropped, title and sections not spoken, 출처 cut", () => {
  const manuscript = ["# 제목은 읽지 않는다", "<!-- 축: 하나 | 역할: 유입형 -->", "<!-- 출처: 2 → 문서 -->", "", "## 도입", "",
    "첫 문단입니다.", "", "[추론] 메모는 읽지 않는다", "", "## 두 번째", "", "둘째 문단, 쉼표도 그대로.", "https://example.com",
    "", "## 출처", "", "출처 아래는 버린다."].join("\n");
  const md = myinScriptMarkdown(manuscript, "");
  assert.ok(!md.includes("<!--"));
  const { spoken, sections, paras } = myinCleanScript(md);
  assert.deepEqual(spoken, ["첫 문단입니다.", "둘째 문단, 쉼표도 그대로."]);
  assert.deepEqual(sections, ["도입", "두 번째"]);
  assert.deepEqual(paras, ["#SECTION 도입", "첫 문단입니다.", "#SECTION 두 번째", "둘째 문단, 쉼표도 그대로."]);
});

test("narration without a manuscript is one paragraph per line", () => {
  const md = myinScriptMarkdown(null, "가 문단\n이어진 줄\n\n나 문단");
  assert.deepEqual(myinCleanScript(md).spoken, ["가 문단 이어진 줄", "나 문단"]);
});

test("a v13 run stops matching once the 원고 changes: key, markdown, or any spoken paragraph", () => {
  const run = { inputKey: "k1", scriptMarkdownHash: "m1", paragraphs: [{ textHash: "a" }, { textHash: "b" }] };
  const now = { inputKey: "k1", markdownHash: "m1", spokenHashes: ["a", "b"] };
  assert.equal(myinRunMatchesScript(run, now), true);
  assert.equal(myinRunMatchesScript(run, { ...now, inputKey: "k2" }), false);
  assert.equal(myinRunMatchesScript(run, { ...now, markdownHash: "m2" }), false);
  assert.equal(myinRunMatchesScript(run, { ...now, spokenHashes: ["a", "c"] }), false);
  assert.equal(myinRunMatchesScript(run, { ...now, spokenHashes: ["a", "b", "c"] }), false);
});

test("a 숏폼 run keeps matching while its confirmed 대본 is the same, even when the spoken copy is joined differently", () => {
  const run = { inputKey: "k1", scriptMarkdownHash: "m1", paragraphs: [{ textHash: "a" }], layout: "short" };
  assert.equal(myinRunMatchesScript(run, { inputKey: "k1", markdownHash: "m2", spokenHashes: ["b"] }), true);
  assert.equal(myinRunMatchesScript(run, { inputKey: "k2", markdownHash: "m1", spokenHashes: ["a"] }), false);
});

// 로건 호흡·타이밍 (2026-10-27): Fish reads a copy with commas after the render PC's word positions; the 원고 stays as it is.
test("myinBreathText puts a comma after the picked words only, never twice", () => {
  assert.equal(myinBreathText("자 그래서 저는 오늘 이 얘기를, 해볼게요.", [0, 2, 4, 9]), "자, 그래서 저는, 오늘 이, 얘기를, 해볼게요.");
  assert.equal(myinBreathText("그대로 둡니다."), "그대로 둡니다.");
});

// 수정 요청 b9152f00 (2026-12-22): the editor saves 「[1. …]」 as 「\[1. …]」, so 대목 이름 and 연기 메모 were read aloud.
const TYPED = ["[1. 어중간하게 잘하는 거]", "", "첫 문단이에요.", "↳ 자막: 나는 ___한 사람을 만나면", "", "〈연기: 낮고 담담하게〉", "둘째 문단이에요.", "",
  "[2. 순위 말고 조합] 〈연기: 확신 있게〉", "", "셋째 문단이에요."].join("\n");
const SAVED = TYPED.replace(/^\[/gm, "\\[").replace("___", "\\_\\_\\_");

test("대목 이름 · 연기 메모 · ↳ lines are never read, typed or as the editor saves them", () => {
  const said = ["첫 문단이에요.", "둘째 문단이에요.", "셋째 문단이에요."];
  for (const md of [TYPED, SAVED]) {
    assert.deepEqual(myinCleanScript(md).spoken, said);
    const file = myinScriptMarkdown(md, "");
    assert.deepEqual(myinCleanScript(file).spoken, said);
    // the render PC's clean_script and the r16 engine read this file as it is: a 대목 이름 stands alone on its line
    assert.ok(!/[\\〈↳]/.test(file) && file.includes("\n[2. 순위 말고 조합]\n"));
  }
  assert.equal(myinScriptMarkdown(SAVED, ""), myinScriptMarkdown(TYPED, ""));
  const subtitles = myinSubtitleMarkdown("나는 어떤 사람을 만나면\n↳ 자막: 나는 \\_\\_\\_한 사람을 만나면", "");
  assert.equal(subtitles, "나는 ___한 사람을 만나면\n");
});

test("a 연기 메모 inside a 낭독 line is named by its line number, not dropped with the words", () => {
  const { spoken } = myinCleanScript("첫 줄이에요.\n〈연기: 낮게〉 둘째 줄이에요.\n〈연기: 닫지 않은 메모\n「연기: 말고」는 그냥 말이에요.");
  assert.deepEqual(actingLines(spoken).map((l) => l.n), [2, 3]);
  assert.match(actingMissing(actingLines(spoken)), /^낭독 2 · 3번째 줄에/);
  assert.equal(actingMissing([]), "");
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  assert.match(read("lib/server/youtube-script-canon.ts"), /if \(acting\.length\) throw new ApiError\(422, "SCRIPT_ACTING_NOTE"/);
  assert.match(read("components/youtube-process-outline.tsx"), /bracketMissing\(brackets\) \|\| acting \|\|/);
});

test("a voice made from the 원고 as it was saved still reads that way, so it stays this 원고's voice", () => {
  const before = myinScriptMarkdown(SAVED, "", true);
  assert.equal(before, SAVED.split("\n").filter((line) => !line.startsWith("↳")).join("\n") + "\n");
  assert.equal(myinCleanScript(before, true).spoken.length, 6);
  const run = readFileSync(new URL("../lib/server/myin-run.ts", import.meta.url), "utf8");
  assert.match(run, /\[input, input\.asSaved\]\.find\(\(text\) => myinRunMatchesScript\(run,/);
  assert.match(run, /markdown: read\.markdown, spoken: read\.spoken, subtitles: read\.subtitles/);
});

// The same shapes were run through the r16 engine's parse_script.py on 2026-12-22: it stops on the ones named here, after the voice is paid for.
test("a 관점형 원고 for the r16 engine without 장 titles is stopped before its voice is made", () => {
  for (const ok of ["[1. 하나]\n첫 줄이에요.", "\\[1. 하나]\n첫 줄이에요.", "[1.하나]\n첫 줄이에요.", "## 하나\n첫 줄이에요.", "# 제목\n〈연기: 낮게〉\n[1. 하나]\n첫 줄이에요."]) assert.equal(chapterMissing(ok), "", ok);
  for (const none of ["", "첫 줄이에요.\n둘째 줄이에요.", "### 1. 하나\n첫 줄이에요.", "[하나]\n첫 줄이에요.", "첫 줄이에요.\n## 출처\n책"]) assert.match(chapterMissing(none), /^장 제목이 없어요/, none);
  assert.match(chapterMissing("첫 줄이에요.\n[1. 하나]\n둘째 줄이에요."), /^첫 장 제목 앞에/);
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  assert.match(read("lib/server/myin-run.ts"), /renderer === "r16" && !news \? chapterMissing\(markdown\)/);
  assert.match(read("lib/server/myin-run.ts"), /if \(input\.noChapter\) throw new ApiError\(422, "SCRIPT_CHAPTERS_MISSING"/);
  assert.match(read("lib/server/youtube-process-stages.ts"), /need\(!chapters, chapters\)/);
  assert.equal((read("components/myin-v13-panel.tsx").match(/disabled=\{Boolean\(busy \|\| cannotStart\)\}/g) ?? []).length, 3);
});
