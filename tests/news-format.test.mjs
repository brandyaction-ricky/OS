import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { clipSeconds, clipTime, newsClipsMissing, newsInserts, newsJobInserts, newsSpoken, newsVoiceMarkdown } from "../lib/youtube-process/news-format.ts";
import { PD_LINES, PD_NEWS_LINES, pdLines } from "../lib/youtube-process/pd-check.ts";
import { ypLooks, ypPullStyle } from "../lib/youtube-process/stages.ts";
import { checkScriptBody } from "../lib/youtube-script-check.ts";
import { myinCleanScript } from "../lib/myin-script.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
// The shape of a 최신정보형 원고 (정본 §5 · 본보기 「읽는 법」), with made-up words.
const SAMPLE = `# 제목
## 읽는 법
| 표시 | 뜻 |
|---|---|
## 도입
**[클립 1]** 어느 방송 · 2026년 1월 · 약 6초
> 원문: "we can do entry-level work."
> 자막: 신입 수준의 일을 할 수 있습니다.
**[낭독]**
방금 이 말을 한 사람이요, 회사 사장이에요.
이 영상을 지난달에 엑스에서만 팔백만 번 가까이 봤습니다.
↳ 자막: 이 영상을 지난달에 X에서만 800만 번 가까이 봤습니다.

//

## 1. 첫 계단
**[쪽지]** 첫 계단
[글 1] 보고서 캡처
그 생각이 바뀐 게 시월이었습니다.
---
## 자료 표
| # | 종류 |
|---|---|
링크
- 원본: https://example.com
`;

test("최신정보형: only 안저's 낭독 lines are checked and timed; clips, 원문, 자막 lines and the tables are not read", () => {
  const spoken = myinCleanScript(newsSpoken(SAMPLE)).spoken;
  assert.deepEqual(spoken, ["방금 이 말을 한 사람이요, 회사 사장이에요.", "이 영상을 지난달에 엑스에서만 팔백만 번 가까이 봤습니다.", "그 생각이 바뀐 게 시월이었습니다."]);
  assert.deepEqual(myinCleanScript(newsSpoken(SAMPLE)).sections, ["도입", "1. 첫 계단"]);
  // one sentence a line: no 80~300자 문단 rule, the other rules stay
  assert.deepEqual(checkScriptBody(spoken, null, null, "", false, true).issues, []);
  assert.ok(checkScriptBody(spoken, null).issues.some(issue => issue.includes("80~300자")));
  assert.ok(checkScriptBody(["여러분 이 말을 들어 보세요."], null, null, "", false, true).issues.some(issue => issue.includes("2인칭")));
});

test("최신정보형 is a 풀링형 갈래: picked on 브랜디액션 only, 강의형 no longer offered, PD 체크표 by its own eleven lines", () => {
  assert.equal(ypPullStyle({ format: "pulling", pullStyle: "news" }), "news");
  assert.equal(ypPullStyle({ format: "key", pullStyle: "news" }), null);
  assert.deepEqual(PD_NEWS_LINES.map(line => line.n), PD_LINES.map(line => line.n));
  assert.equal(pdLines("news"), PD_NEWS_LINES);
  assert.equal(pdLines(undefined), PD_LINES);
  assert.ok(!PD_NEWS_LINES.some(line => /숙제|시청자 장면|번호 마디/.test(line.check)));
  const draft = read("components/youtube-process-draft.tsx");
  assert.match(draft, /ypLooks\(/);
  assert.ok(ypLooks("", true, "유입형").includes("news"));
  for (const longform of ["broll", "basic", ""]) assert.ok(!ypLooks(longform, false, "유입형").includes("news"), longform);
  assert.ok(!ypLooks("", true, "유입형").includes("lecture"), "강의형 shows only on a video that already has it");
  assert.match(read("lib/server/youtube-process-stages.ts"), /pullStyle: z\.enum\(\["view", "lecture", "basic", "news"\]\)/);
});

test("최신정보형 goes to 제작 once every clip has its address and part; its 원고 comes from the writing session", () => {
  assert.match(read("lib/server/youtube-process-stages.ts"), /newsClipsMissing\(stages\.outline\.data\.script, stages\.outline\.data\.clips\)/);
  assert.match(read("components/youtube-process-outline.tsx"), /\|\| \(news \? newsClipsMissing\(form\.script, form\.clips\) : ""\)/);
  assert.match(read("lib/server/youtube-ai-jobs.ts"), /"NEWS_SCRIPT_BY_SESSION"/);
  assert.match(read("lib/server/canon-grind.ts"), /row\.check\.lines !== "news"/);
  assert.match(newsClipsMissing(SAMPLE, []), /클립 1번/);
  assert.match(newsClipsMissing(SAMPLE, [{ n: 1, url: "https://x.com/a/status/1", start: 18, end: 80, label: "" }]), /클립 1번/);   // over 60 s
  assert.equal(newsClipsMissing(SAMPLE, [{ n: 1, url: "https://x.com/a/status/1", start: 18, end: 24, label: "" }]), "");
  assert.equal(clipSeconds("15:45.0"), 945); assert.equal(clipSeconds("1:02:03"), 3723); assert.equal(clipSeconds("abc"), null); assert.equal(clipSeconds(""), null);
});

test("최신정보형 voice reads 낭독 lines only, and each clip · quote · 쪽지 sits after the 낭독 line before it", () => {
  const voice = newsVoiceMarkdown(SAMPLE);
  const { spoken } = myinCleanScript(voice);
  assert.deepEqual(spoken, ["방금 이 말을 한 사람이요, 회사 사장이에요.", "이 영상을 지난달에 엑스에서만 팔백만 번 가까이 봤습니다.", "그 생각이 바뀐 게 시월이었습니다."]);
  assert.match(voice, /봤습니다\.\n↳ 자막: 이 영상을 지난달에 X에서만 800만 번/);
  const inserts = newsInserts(SAMPLE);
  assert.deepEqual(inserts.map(item => [item.kind, item.n, item.after]), [["clip", 1, -1], ["note", 0, 1], ["text", 1, 1]]);
  assert.deepEqual(inserts[0].original, ["we can do entry-level work."]);
  assert.deepEqual(inserts[0].text, ["신입 수준의 일을 할 수 있습니다."]);
  assert.equal(inserts[1].head, "첫 계단");
  const job = newsJobInserts(SAMPLE, [{ n: 1, url: "https://x.com/a/status/1", start: 18, end: 24, label: "" }]);
  assert.deepEqual([job[0].url, job[0].start, job[0].end, job[0].label], ["https://x.com/a/status/1", 18, 24, "어느 방송 · 2026년 1월"]);
  // 「자체 음악 있음」 (직원 QA 2026-12-30) goes with the clip; unmarked clips say nothing
  assert.equal("ownMusic" in job[0], false);
  assert.equal(newsJobInserts(SAMPLE, [{ n: 1, url: "https://x.com/a/status/1", start: 18, end: 24, label: "", ownMusic: true }])[0].ownMusic, true);
});

test("최신정보형 runs are made on a render PC: the worker splices the inserts into his video, a clip it cannot take names itself", async () => {
  const { myinStop } = await import("../lib/myin-stop.ts");
  const { settingsPlace } = await import("../lib/myin-local.ts");
  assert.equal(settingsPlace({ place: "local" }, { news: true, words: { voice: {} } }), "pc");
  assert.match(myinStop("NEWS_CLIP_FAILED_3").why, /클립 3번/);
  const worker = read("tools/youtube-media-worker.mjs");
  assert.match(worker, /if \(job\.news\?\.length\) \{ await newsSplice\(job, work, videoDir, video\)/);
  assert.match(worker, /code: `NEWS_CLIP_FAILED_\$\{n\}`/);
  const run = read("lib/server/myin-run.ts");
  assert.match(run, /\.\.\.styleFor\(run\), \.\.\.await newsFor\(service, run\) \}/);
  assert.match(run, /const manuscript = saved && news \? newsVoiceMarkdown\(saved\) : saved;/);
  assert.match(read("tools/news/splice.py"), /--download-sections/);
});

test("a 원고 saved by the editor (escaped marks) reads the same: 「\\[클립 1]」 is a clip, not a spoken line", () => {
  const escaped = SAMPLE.replace("**[클립 1]**", "\\[클립 1]").replace("**[쪽지]**", "\\[쪽지]");
  assert.deepEqual(myinCleanScript(newsVoiceMarkdown(escaped)).spoken, myinCleanScript(newsVoiceMarkdown(SAMPLE)).spoken);
  assert.deepEqual(newsInserts(escaped).map(item => [item.kind, item.n, item.after]), [["clip", 1, -1], ["note", 0, 1], ["text", 1, 1]]);
  assert.deepEqual(myinCleanScript(newsSpoken(escaped)).spoken, myinCleanScript(newsSpoken(SAMPLE)).spoken);
});

test("clip times keep tenths and the 제작 / 음성 gates check a news 원고 by its 낭독 lines", async () => {
  assert.deepEqual([951.2, 969.3, 945, 0.95, 59.96].map(clipTime), ["15:51.2", "16:09.3", "15:45", "0:01", "1:00"]);
  assert.equal(clipSeconds(clipTime(951.2)), 951.2);
  const { readFile } = await import("node:fs/promises");
  const canon = await readFile(new URL("../lib/server/youtube-script-canon.ts", import.meta.url), "utf8");
  assert.match(canon, /myinCleanScript\(news \? newsSpoken\(markdown\) : markdown\)\.spoken;\n[^]*?  const \{ issues \} = checkScriptBody\(spoken, targetMinutes, null, view \? "" : await scriptCanonText\(supabase\), false, news, view\)/);
  assert.match(await readFile(new URL("../lib/server/youtube-process-stages.ts", import.meta.url), "utf8"), /assertSpokenScript\([^)]*runtimeMin, ypPullStyle\(stages\.plan\.data\) === "news", stages\.outline\.data\.styleKeeps, ypViewFamily\(stages\.plan\.data\)\)/);
  assert.match(await readFile(new URL("../lib/server/myin-run.ts", import.meta.url), "utf8"), /assertSpokenScript\(actor\.supabase, input\.markdown, null, Boolean\(input\.news\), input\.styleKeeps, input\.view\)/);
});

test("the make screen's voice cost counts a news 원고 by its 낭독 lines, as the run voices it", () => {
  const make = readFileSync(new URL("../components/youtube-process-make.tsx", import.meta.url), "utf8");
  assert.match(make, /ypPullStyle\(bundle\.stages\.plan\.data\) === "news" \? newsVoiceMarkdown\(bundle\.stages\.outline\.data\.script\)/);
  assert.deepEqual(myinCleanScript(newsVoiceMarkdown(SAMPLE)).spoken, myinCleanScript(newsSpoken(SAMPLE)).spoken);
});
