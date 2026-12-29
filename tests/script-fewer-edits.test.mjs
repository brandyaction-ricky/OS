import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import ts from "typescript";
import { actingLines, myinCleanScript, skippedLines, skippedMissing, skippedSentences } from "../lib/myin-script.ts";
import { addPlaces, pairWords, placeOf, placesMissing, thumbWords, wordsNotIn } from "../lib/youtube-page-places.ts";
import { ypScriptLocked } from "../lib/youtube-process/stages.ts";

// 원고 수정 횟수 줄이기 (요청 2026-12-28).
const root = fileURLToPath(new URL("..", import.meta.url)), require = createRequire(import.meta.url);
const read = (file) => readFileSync(path.join(root, file), "utf8");
/** The real server module over the real shared rules; only what reaches the network is a stand-in. */
function loader(stubs) {
  const cache = {};
  const load = (file) => {
    if (cache[file]) return cache[file].exports;
    if (file.endsWith(".json")) return { default: JSON.parse(readFileSync(file, "utf8")) };
    const compiled = cache[file] = { exports: {} };
    vm.runInThisContext(`(function(module, exports, require){${ts.transpileModule(readFileSync(file, "utf8"), { fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText}\n})`)(compiled, compiled.exports, (name) => {
      if (stubs[name]) return stubs[name];
      if (!name.startsWith("@/") && !name.startsWith(".")) return require(name);
      const base = name.startsWith("@/") ? path.join(root, name.slice(2)) : path.resolve(path.dirname(file), name);
      return load([base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`].find(item => /\.(tsx?|json)$/.test(item) && existsSync(item)));
    });
    return compiled.exports;
  };
  return (file) => load(path.join(root, file));
}

const PAGE = "## 1. 약속\n가\n\n## 3. 논점 차례\n1. 하나\n\n## 4. 재료 장부\n나";
const FULL = "## 1. 약속\n- 썸네일 낱말: 인지(2번) · 구매(4번) · ?\n\n## 3. 논점 차례\n- 끌고 갈 예시: 동네 꽃집\n- 비유: 이사\n\n## 4. 재료 장부\n- 근거 문서:\n  - 1번 강의 가\n  - 2번 없음";
/** saveYoutubeStage on one project whose 구성안 is `outline`; answers what was written, or the refusal's code. */
function outlineSaver({ outline, plan = { format: "pulling", pullStyle: "basic" }, stage = "outline", type = "anim" }) {
  const project = { id: "p", title: "제목", version: 1, yp: { stage, topic: { type, refs: [], role: "유입형" }, contentUpdatedAt: new Date().toISOString(), gates: { draft: { state: "ok" }, review: { state: "none" } } } };
  const rows = [{ id: "o", version: 1, record_type: "content_script", metadata: { youtubeProcess: "outline", yp: outline } }, { id: "k", version: 1, record_type: "content_package", metadata: { yp: { ...plan, confirmed: {} } } }];
  let written = null;
  const chain = (result) => { const node = new Proxy({}, { get: (_, key) => key === "then" ? (ok) => Promise.resolve(result()).then(ok) : (value) => { if (key === "update") written = value; return node; } }); return node; };
  const supabase = { from: () => chain(() => ({ data: written ? { id: "o", version: 2 } : rows, error: null })) };
  const { ApiError } = loader({})("lib/http.ts");
  const real = loader({
    "@/lib/http": { ApiError }, "next/dist/server/image-optimizer": {}, "@/lib/supabase/server": { createServiceSupabase: () => supabase },
    "./youtube-script-canon": {}, "./myin-articles": {}, "./channel-canon": {}, "./youtube-channel-styles": { readChannelStyles: async () => ({ styles: [] }) },
    "./youtube-process": { getYoutubeProject: async () => project, saveProject: async () => project, readFailed: () => new Error("read"), conflict: () => new ApiError(409, "RECORD_VERSION_CONFLICT", "") , confirmActionSchema: {}, gateActionSchema: {} },
  });
  const server = real("lib/server/youtube-process-stages.ts"), { STAGE_RECORD } = real("lib/youtube-process/stages.ts");
  for (const [row, kind] of [[rows[0], "outline"], [rows[1], "plan"]]) row.metadata[STAGE_RECORD[kind].key] = STAGE_RECORD[kind].value;
  return (patch) => server.saveYoutubeStage({ supabase, id: "me", name: "담당", team: "", role: "member" }, "p", "outline", { expectedVersion: 1, patch })
    .then(result => result.stage.data, error => { if (!error.code) throw error; return error.code; });
}

const base = { spec: { runtimeMin: 9, res: "", fps: "", ratio: "" }, script: "첫 문장이에요.", versions: [{ v: 1, at: "2026-12-27T00:00:00Z", by: "담당", md: "옛 원고예요.", why: "manual" }], notes: [{ id: "n1", quote: "첫 문장", before: "", after: "이에요.", text: "고쳐요", by: "담당", at: "2026-12-27T00:00:00Z", v: 1, state: "proposed", proposal: { text: "처음 문장", why: "", by: "AI", at: "2026-12-27T00:00:00Z" } }] };
const page = { md: FULL, by: "담당", at: "2026-12-28T00:00:00Z", role: "유입형", pair: "결제 ↔ 단계" };

test("the 원고 칸 waits for the 관점 한 장: typed, put back or changed by a 수정안 is refused; everything else still saves", async () => {
  const save = outlineSaver({ outline: { ...base, viewpoint: page } });
  assert.equal(await save({ script: "새 원고예요." }), "SCRIPT_LOCKED");
  assert.equal(await save({ restore: 1 }), "SCRIPT_LOCKED");
  assert.equal(await save({ applyNote: "n1" }), "SCRIPT_LOCKED");
  const same = await outlineSaver({ outline: { ...base, viewpoint: page } })({ script: base.script, spec: { ...base.spec, runtimeMin: 12 } });
  assert.equal(same.spec.runtimeMin, 12, "the autosave sends the 원고 along; the same 원고 is no change");
  assert.equal(await outlineSaver({ outline: base })({ script: "새 원고예요." }), "SCRIPT_LOCKED", "no page yet is locked too");
  const arrows = "인지 -> 관심 → 구매예요.", old = (patch) => outlineSaver({ outline: { ...base, script: arrows, viewpoint: page } })(patch);
  for (const patch of [{ script: arrows }, { spec: { ...base.spec, runtimeMin: 12 } }]) assert.equal(typeof await old(patch), "object", "an old 원고 whose arrows are rewritten on save is no change either");
});

test("확인 opens the 원고; after 제작 has begun, on 실사 and on the old 강의형 it is not locked", async () => {
  const confirmed = { ...page, confirmedAt: "2026-12-28T01:00:00Z" };
  assert.equal((await outlineSaver({ outline: { ...base, viewpoint: confirmed } })({ script: "새 원고예요." })).script, "새 원고예요.");
  // The page changed right after typing goes out in one save: the typed 원고 is kept, and the next change waits.
  const both = await outlineSaver({ outline: { ...base, viewpoint: confirmed } })({ script: "방금 쓴 원고예요.", viewpoint: { md: `${FULL}\n고침`, confirm: false } });
  assert.deepEqual([both.script, both.viewpoint.confirmedAt], ["방금 쓴 원고예요.", undefined]);
  assert.equal((await outlineSaver({ outline: base, stage: "make" })({ script: "새 원고예요." })).script, "새 원고예요.");
  assert.equal(ypScriptLocked("outline", "live", { format: "pulling" }, {}), false);
  assert.equal(ypScriptLocked("outline", "anim", { format: "pulling", pullStyle: "lecture" }, {}), false);
  for (const plan of [{ format: "pulling" }, { format: "broll" }, { format: "key" }, { format: "pulling", pullStyle: "news" }]) assert.equal(ypScriptLocked("outline", "anim", plan, {}), true, JSON.stringify(plan));
});

test("베마이: 확인 needs the four lines on the page; another 형식 does not", async () => {
  const typed = { viewpoint: { md: PAGE, confirm: true, pair: "결제 ↔ 단계" } };
  assert.equal(await outlineSaver({ outline: base })(typed), "VIEWPOINT_PLACES");
  assert.ok((await outlineSaver({ outline: base })({ viewpoint: { ...typed.viewpoint, confirm: false } })).viewpoint, "an unfinished page is still kept");
  assert.ok((await outlineSaver({ outline: base })({ viewpoint: { md: FULL, confirm: true, pair: "결제 ↔ 단계" } })).viewpoint.confirmedAt);
  assert.ok((await outlineSaver({ outline: base, plan: { format: "pulling", pullStyle: "view" } })(typed)).viewpoint.confirmedAt);
});

test("the four lines are read from the page, filled in where they belong, and the words are held against the 원고", () => {
  assert.deepEqual(placesMissing(PAGE), ["썸네일 낱말", "끌고 갈 예시", "비유", "근거 문서"]);
  assert.deepEqual(placesMissing(FULL), []);
  assert.equal(placeOf(FULL, "근거 문서"), "1번 강의 가 / 2번 없음");
  const filled = addPlaces(PAGE, "손님이 오는 길\n5분 만에 한눈에");
  assert.match(filled, /## 1\. 약속\n가\n- 썸네일 낱말: 손님이 오는 길 · 5분 만에 한눈에\n\n## 3/);
  assert.deepEqual(placesMissing(filled), ["끌고 갈 예시", "비유", "근거 문서"]);
  assert.equal(addPlaces(filled), filled, "pressed twice, nothing is added twice");
  assert.equal((addPlaces("").match(/^## /gm) ?? []).length, 7);
  assert.deepEqual(thumbWords(FULL, "문구"), ["인지", "구매", "?"]);
  assert.deepEqual(wordsNotIn(["인지", "구매", "?", "5분 만에"], "# 구매까지 5분 만에\n인지부터 봐요.\n오 분 만에요.\n↳ 자막: 5분 만에요."), ["구매"], "the title is not spoken; a sign alone is not asked");
  assert.deepEqual(pairWords("가격 ↔ 가치 (말을 미루는 사람 ↔ 나를 지우는 사람)"), ["가격", "가치"]);
  assert.deepEqual(pairWords("순위 vs 조합"), ["순위", "조합"]);
});

test("a sentence that begins like a note is said on screen and stopped; the notes and what is spoken stay as they were", () => {
  const md = "# 제목\n[1. 도입]\n썸네일에 있던 네 낱말이 이거예요.\n\n썸네일: 네 낱말이 이거예요.\n썸네일 A 문구\n아까 썸네일에 있던 거예요.\n구조 구분이 중요해요\n[확인] 메모예요.\n↳ 자막: 메모";
  assert.deepEqual(skippedSentences(md), ["썸네일에 있던 네 낱말이 이거예요.", "구조 구분이 중요해요"]);
  assert.match(skippedMissing(md), /2줄.*「썸네일에 있던 네 낱말이 이거예요\.」/);
  assert.equal(skippedMissing("아까 썸네일에 있던 거예요."), "");
  assert.deepEqual(skippedLines(md), ["썸네일에 있던 네 낱말이 이거예요.", "썸네일: 네 낱말이 이거예요.", "썸네일 A 문구", "구조 구분이 중요해요", "[확인] 메모예요."]);
  assert.deepEqual(myinCleanScript(md).spoken, ["아까 썸네일에 있던 거예요."], "still what Logan's package speaks, line for line");
  assert.equal(actingLines(myinCleanScript(md).spoken).length, 0);
  assert.match(read("lib/server/youtube-script-canon.ts"), /const skipped = skippedMissing\(news \? newsSpoken\(markdown\) : markdown\);\s*if \(skipped\) throw/);
});

test("the 베마이 job cards ask for the four lines and make the 원고 follow them; other cards stay as before", () => {
  const { viewpointCard, viewScriptTask } = loader({ "@/lib/http": {}, "./canon-roles": {}, "./channel-canon": {}, "./youtube-process-ai": {}, "./youtube-process-stages": {}, "./youtube-script-canon": {}, "./youtube-stage-docs": { INSIGHT_FIRST: "" } })("lib/server/youtube-viewpoint.ts");
  const card = (basic) => viewpointCard({}, () => "", 60, "유입형", false, "", undefined, basic);
  for (const label of ["썸네일 낱말", "끌고 갈 예시", "비유", "근거 문서"]) assert.ok(card({ thumb: null }).includes(`「${label}: …」`), label);
  assert.match(card({ thumb: "https://example.com/a.png" }), /완성 썸네일 그림.*https:\/\/example\.com\/a\.png/);
  assert.doesNotMatch(card(null), /끌고 갈 예시/);
  assert.match(viewScriptTask(FULL, () => "", false, "", true), /관점 한 장의 네 줄을 그대로 따릅니다/);
  assert.doesNotMatch(viewScriptTask(FULL, () => "", false, ""), /네 줄을 그대로/);
  assert.doesNotMatch(viewScriptTask(PAGE, () => "", false, "", true), /네 줄을 그대로/, "a page confirmed before this has no such lines");
});
