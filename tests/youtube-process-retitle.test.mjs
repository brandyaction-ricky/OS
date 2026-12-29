import assert from "node:assert/strict";
import crypto from "node:crypto";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import * as zod from "zod";
import * as scriptCheck from "../lib/youtube-script-check.ts";
import * as narration from "../lib/youtube-narration-document.ts";
import * as project from "../lib/youtube-process/project.ts";
import * as stages from "../lib/youtube-process/stages.ts";
import * as confirm from "../lib/youtube-process/confirm.ts";
import * as sources from "../lib/youtube-process/sources.ts";
import * as direction from "../lib/youtube-process/direction.ts";
import * as flow from "../lib/youtube-process/flow.ts";
import * as seoColumn from "../lib/seo-column.ts";
import * as short from "../lib/youtube-process/short.ts";
import * as discover from "../lib/youtube-process/discover.ts";
import * as myinScript from "../lib/myin-script.ts";
import * as pagePlaces from "../lib/youtube-page-places.ts";
import * as refGate from "../lib/youtube-process/ref-gate.ts";

// 최종 썸네일 [고치기] · [공식대로 다시 뽑기] (owner request 2026-10-25): a slot's title and copy change on purpose,
// the staff AI's candidates follow the 패키징 정본 and wait beside the slot, and every later screen reads the same pair.
class ApiError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }
const source = await readFile(new URL("../lib/server/youtube-process-ai.ts", import.meta.url), "utf8");
const compiled = { exports: {} };
let written = null;
const modules = { "node:crypto": crypto, zod, "@/lib/myin-script": myinScript, "@/lib/youtube-page-places": pagePlaces, "@/lib/youtube-script-style": {},
  "./youtube-script-canon": { styleRulesText: async () => { throw new Error("형식 검사 통과"); } }, "@/lib/http": { ApiError }, "@/lib/youtube-script-check": scriptCheck, "@/lib/youtube-narration-document": narration,
  "@/lib/youtube-process/project": project, "@/lib/youtube-process/stages": stages, "@/lib/youtube-process/sources": sources, "@/lib/youtube-process/direction": direction, "@/lib/youtube-process/flow": flow, "@/lib/youtube-process/confirm": confirm, "@/lib/seo-column": seoColumn, "@/lib/youtube-process/short": short, "@/lib/youtube-process/ref-gate": refGate,
  // Ten 기획 documents come back for 소구점 and 기획; the 패키징 정본 is the oldest of the 제목 · 썸네일 ones.
  "./content-generation": { procedureRefs: async (_supabase, action) => action === "title_package" ? [{ id: "thumblog", title: "썸네일 결정 로그" }, { id: "1399076c", title: "패키징_절차" }]
    : Array.from({ length: 10 }, (_, index) => ({ id: `${action}-${index}`, title: `기획 문서 ${index}` })) },
  "./youtube-finder-titles": { structuresForAi: async () => ({}) },
  "./youtube-stage-docs": { stageDocLines: async (_supabase, stage) => stage === "retitle" ? "- 패키징_절차 (doc_id: 1399076c) — 처음부터 끝까지 읽습니다."
    : "- 기획_절차 (doc_id: ab3923df) — 본문을 읽습니다.\n- 패키징_절차 (doc_id: 1399076c) — 처음부터 끝까지 읽습니다." },
  "./youtube-process-stages": { assertColumnOpen: () => undefined, writeStage: async (_supabase, _actor, _team, _project, kind, current, data) => { written = { kind, current, data }; return { id: "make", version: current.version + 1 }; } } };
runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
  { module: compiled, exports: compiled.exports, require: (name) => modules[name] });
const ai = compiled.exports;
const plain = (value) => JSON.parse(JSON.stringify(value));

const now = "2026-10-25T00:00:00Z";
const confirmed = { at: now, A: { title: "퇴사 전에 이것부터", thumb: { id: "a", mode: "text", copy: "회사야, 일이야?", screen: "책상" } }, B: { title: "싫은 건 역할이었다", thumb: { id: "b", mode: "text", copy: "역할이 싫었다" } } };
const record = (id, extra) => ({ id, version: 1, archived_at: null, created_at: now, owner_id: "owner", metadata: {}, ...extra });
const state = (stage, make = {}) => ({
  source: record("project", { title: "퇴사 전 순서", team: "콘텐츠", metadata: { workflow: "youtube_v1", yp: { ...project.newProjectMeta({ type: "anim", target: "퇴사를 고민하는 직장인", note: "제목 공식: [대상]이 몰랐던 [결과]",
    refs: [{ url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", videoId: "dQw4w9WgXcQ", title: "회사가 싫은 게 아니었다" }] }, now).yp, stage } } }),
  records: [
    record("plan", { record_type: "content_package", metadata: { packageKind: "yp_plan", yp: { ...stages.emptyStage("plan", "anim"), confirmed } } }),
    record("outline", { record_type: "content_script", metadata: { scriptKind: "yp_outline", yp: { ...stages.emptyStage("outline", "anim"), script: "## 오프닝\n\n싫은 게 회사인지 일인지부터 나눠 봐요.\n" } } }),
    record("make", { record_type: "content_package", metadata: { packageKind: "yp_make", yp: { ...stages.emptyStage("make", "anim"), ...make } } }),
  ],
});
const supabase = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { display_name: "리키" } }) }) }) }) };
const author = { model: "claude-opus-5-5", jobId: "job", name: "키 이름" };
const item = (hook, text = "싫은 건 회사가 아니었다", pattern = 1) => ({ text, hook, pattern, why: "[조건 호명] 슬롯을 「끝까지 남는 칸이 환경」으로 · 6요소 21점" });

test("the go-out pair: confirmed by default, an edit wins, empty fields keep the confirmed one, the old A title still reads", () => {
  const make = stages.emptyStage("make", "anim");
  assert.deepEqual(plain(stages.finalPair({ confirmed }, make, "A")), { title: "퇴사 전에 이것부터", copy: "회사야, 일이야?", thumb: confirmed.A.thumb, changed: false, reason: "" });
  assert.equal(stages.finalPair({ confirmed }, make, "C"), null);
  const copyOnly = stages.finalPair({ confirmed }, { ...make, edits: { B: { title: "", copy: "역할이 문제였다", reason: "더 짧게", at: now, by: "리키" } } }, "B");
  assert.equal(copyOnly.title, "싫은 건 역할이었다");
  assert.equal(copyOnly.thumb.copy, "역할이 문제였다");
  assert.equal(copyOnly.changed, true);
  assert.equal(copyOnly.reason, "더 짧게");
  // 'A 제목 바꿔 보기' saved before 2026-10-25.
  const legacy = stages.finalPair({ confirmed }, { ...make, aTitle: "회사가 싫은 걸까", aReason: "질문형" }, "A");
  assert.equal(legacy.title, "회사가 싫은 걸까");
  assert.equal(legacy.copy, "회사야, 일이야?");
  assert.equal(legacy.reason, "질문형");
});

test("다시 뽑기 opens in 제작 · 최종 검토 for a confirmed slot; the key follows the slot and the reason only", () => {
  assert.throws(() => ai.assertV1RetitleInputs(state("outline"), "A"), (error) => error.status === 409);
  assert.throws(() => ai.assertV1RetitleInputs(state("make"), "C"), (error) => error.code === "SLOT_EMPTY");
  assert.doesNotThrow(() => ai.assertV1RetitleInputs(state("review"), "B"));
  assert.equal(ai.v1RetitleInputKey(state("make"), "A", ""), ai.v1RetitleInputKey(state("make", { edits: { A: { title: "x", copy: "", reason: "y", at: now, by: "리키" } } }), "A", ""));
  assert.notEqual(ai.v1RetitleInputKey(state("make"), "A", ""), ai.v1RetitleInputKey(state("make"), "B", ""));
  assert.notEqual(ai.v1RetitleInputKey(state("make"), "A", ""), ai.v1RetitleInputKey(state("make"), "A", "너무 길어요"));
});

// The 기획실 search for 「퇴사 고민」 (2026-10-25): 34 kept of 50, shorts and longform counted apart.
const realTitles = ["이런 경우엔 빨리 퇴사하세요! 퇴사징조, 퇴사시그널 3가지", "이런 증상이 있다면 빨리 퇴사하세요", "회사 때문에 인생 망치기 전에 빨리 퇴사하세요"];
const market = { query: "퇴사 고민", at: now, refs: discover.rankPackagingRefs(Array.from({ length: 24 }, (_, index) => ({
  id: `vid${String(index).padStart(8, "0")}`, title: realTitles[index] ?? `퇴사 레퍼런스 ${index}`, channel: "채널", views: 60_000 + index, subscribers: 1000 * (index + 1), seconds: 600, live: false }))) };
const patterns = { titlePatterns: [{ skeleton: "[조건 호명: 이런 ~면] + 빨리 퇴사하세요", count: "20편 중 3편", examples: ["이런 증상이 있다면 빨리 퇴사하세요", "인생 망치기 전에 빨리 퇴사하세요"] }],
  copyPatterns: { main: [{ skeleton: "퇴사 + [명사]", count: "8장 중 4장", thumbs: [3, 4] }], sub: [{ skeleton: "[~일까요?]", count: "8장 중 2장", thumbs: [3, 7] }] } };

test("the market search keeps 50,000+ views, drops live, ranks by views ÷ subscribers with hidden ones last, and counts shorts apart", () => {
  const video = (id, views, subscribers, seconds = 600, live = false) => ({ id, title: id, channel: "c", views, subscribers, seconds, live });
  const ranked = discover.rankPackagingRefs([video("low", 49_999, 10), video("live", 900_000, 10, 600, true), video("hidden", 5_000_000, null),
    video("big", 1_282_882, 197), video("mid", 179_425, 1340), video("short", 1_049_659, 480, 45)]);
  assert.deepEqual(plain(ranked.map(ref => [ref.id, ref.ratio, ref.short])), [["big", 6512.1, false], ["short", 2186.8, true], ["mid", 133.9, false], ["hidden", null, false]]);
  assert.equal(ranked[0].thumbnail, "https://i.ytimg.com/vi/big/hqdefault.jpg");
  assert.equal(discover.rankPackagingRefs(Array.from({ length: 60 }, (_, index) => video(`v${index}`, 60_000, 1000))).length, 40);
  assert.deepEqual(plain(discover.packagingPick(ranked, false).map(ref => ref.id)), ["big", "mid", "hidden"]);
  assert.equal(discover.packagingPick(ranked, true).length, 4);
});

test("the formula is the 정본's: repeated words in order with [slots], main and sub copy apart, counts and real examples, the 기획실 hooks and rules", () => {
  for (const line of ["market.rows 상위 20개 제목에서 여러 제목에 글자 그대로 반복된 단어 · 구절과 그 순서", "바뀌는 자리만 [슬롯]", "형태소 단위(조사 · 어미 · 품사)",
    "뜻으로 뭉뚱그린 요약", "1~3개", "OS가 검색 결과와 대조합니다", "큰 메인 카피(main)와 작은 서브 카피(sub)는 공식을 따로", "thumbs(그 썸네일의 rows 번호 n)", "관문 1(아웃라이어)", "이 관문은 어느 단계에서도 풀지 않습니다", "action=search, stage=1", "문장 구조만 가져옵니다", "우리 채널에서 클릭률 · 시청 유지가 좋았던 영상", "참고 영상 부족", 'pull("image" 또는 "copy")',
    "논조도 우리 내용이 정합니다", "패턴마다 후보가 하나 이상", "숫자·리스트 / 금기·경고 / 질문 / 대비·반전 / 정체 폭로 / 손해·후회 / 방법 제시", "공통 패턴 약함",
    "공포를 과장하지 않습니다", "소거 약속", "제목은 대략 15~40자, 썸네일 문구는 보통 2~7단어", "「[공통] 제목·썸네일」 정본"])
    assert.ok(ai.PACKAGING_FORMULA.includes(line), line);
});

test("pattern evidence must be real: examples are (parts of) searched titles, thumbnail numbers are ones the card showed", () => {
  assert.deepEqual(plain(ai.patternProblems(patterns, market, [])), []);
  const made = { ...patterns, titlePatterns: [{ ...patterns.titlePatterns[0], examples: ["지어낸 제목은 빨리 퇴사하세요"] }] };
  assert.match(ai.patternProblems(made, market, [])[0], /제목 패턴 1의 예시 「지어낸 제목은 빨리 퇴사하세요」가 검색 결과 제목에 없어요/);
  // A title the PD added counts as a reference.
  assert.deepEqual(plain(ai.patternProblems(made, market, ["지어낸 제목은 빨리 퇴사하세요"])), []);
  // 로건 피드백 10/26-5: a comma, quote or space changed in a listed title still counts; an empty example does not.
  assert.deepEqual(plain(ai.patternProblems(made, market, ["「지어낸 제목은, 빨리 퇴사하세요!」 · 채널"])), []);
  assert.equal(ai.patternProblems({ ...patterns, titlePatterns: [{ ...patterns.titlePatterns[0], examples: ["…"] }] }, market, []).length, 1);
  const tooFar = { ...patterns, copyPatterns: { ...patterns.copyPatterns, sub: [{ skeleton: "x", count: "1장", thumbs: [8, 8] }] } };
  assert.deepEqual(plain(ai.patternProblems(tooFar, { ...market, refs: market.refs.slice(0, 5) }, [])
    .filter(problem => /썸네일/.test(problem))), ["서브 패턴 1의 썸네일 8번은 없어요 — 1~5번 중에서 적어요", "서브 패턴 1의 썸네일 8번은 없어요 — 1~5번 중에서 적어요"]);
  // No search (it failed): nothing to check against.
  assert.deepEqual(plain(ai.patternProblems(made, { query: "q", at: now, refs: [] }, [])), []);
});

test("the 다시 뽑기 card carries the search (thumbnails on the top 8 only), the 원고, the reason and the pattern shape", async () => {
  const card = await ai.v1RetitleCard({}, state("make"), 30, "B", "너무 길어요", market);
  assert.match(card, /패키징_절차 \(doc_id: 1399076c\)/);
  assert.match(card, /최종 썸네일 B의 제목 · 썸네일 문구/);
  assert.match(card, /제목 후보 8개와 썸네일 문구 후보 8개를 따로/);
  assert.match(card, /"titlePatterns": \[\{ "skeleton"/);
  assert.match(card, /"copyPatterns": \{ "main"/);
  assert.match(card, /"pattern": 1/);
  assert.ok(card.includes(ai.PACKAGING_FORMULA));
  assert.match(card, /"query": "퇴사 고민"/);
  const inputs = JSON.parse(card.slice(card.indexOf("{\n", card.indexOf("## 이 영상의 입력")), card.indexOf("\n\n## 제출")));
  assert.equal(inputs.market.rows.length, 20);
  assert.equal(inputs.market.rows.filter(row => row.thumbnail).length, 8);
  assert.equal(inputs.market.rows[0].title, realTitles[0]);
  assert.match(card, /https:\/\/i\.ytimg\.com\/vi\/dQw4w9WgXcQ\/hqdefault\.jpg/);
  assert.match(card, /싫은 게 회사인지 일인지부터 나눠 봐요/);
  assert.match(card, /"reason": "너무 길어요"/);
  assert.match(card, /reason은 PD가/);
  assert.doesNotMatch(await ai.v1RetitleCard({}, state("make"), 30, "A", ""), /reason은 PD가/);
  // A failed search still goes out, saying so, and the AI looks for itself.
  assert.match(await ai.v1RetitleCard({}, state("make"), 30, "A", "", { query: "퇴사 고민", at: now, refs: [], error: "유튜브 검색을 하지 못했어요." }), /"error": "유튜브 검색을 하지 못했어요\."/);
});

test("the 기획안's first titles follow the same formula and search, return the patterns, list the stage documents as given, with no fixed 12 letters", async () => {
  const card = await ai.v1PlanCard({}, state("draft"), 45, market);
  assert.ok(card.includes(ai.PACKAGING_FORMULA));
  assert.doesNotMatch(card, /12자/);
  assert.match(card, /먼저 끝까지 열 문서 \(doc_id로 엽니다\)\n- 기획_절차 \(doc_id: ab3923df\) — 본문을 읽습니다\.\n- 패키징_절차 \(doc_id: 1399076c\)/);
  assert.match(card, /"query": "퇴사 고민"/);
  assert.match(card, /https:\/\/i\.ytimg\.com\/vi\/dQw4w9WgXcQ\/hqdefault\.jpg/);
  assert.match(card, /"titlePatterns": \[\{ "skeleton"/);
  const plan = { titles: ["이런 경우엔 퇴사 말고 자리부터 바꾸세요", "퇴사가 고민될 때 판단하는 순서", "퇴사하고 싶다면 이거 보고 결정하세요"], thumbs: [{ screen: "s", copy: "퇴사 전 네 칸" }, { screen: "s", copy: "회사만 바꾸지 마세요" }],
    opening: "o", body: "b", closing: "c", note: "", ...patterns };
  await assert.rejects(ai.saveV1Plan(supabase, "owner", state("draft"), { ...plan, titlePatterns: [{ ...patterns.titlePatterns[0], examples: ["없는 제목"] }] }, author, market),
    (error) => error.code === "PLAN_PATTERNS_UNSUPPORTED");
  // 구조를 가져온 영상 (요청 2026-12-22): the AI reads what each candidate took, and its first draft never loses a linked video.
  assert.doesNotMatch(card, /structureSources/);
  const linked = state("draft"), kept = linked.records.find((row) => row.metadata.packageKind === "yp_plan").metadata.yp;
  kept.titles[0].source = { url: "https://www.youtube.com/watch?v=aaaaaaaaaaa", videoId: "aaaaaaaaaaa", title: "딱 5가지만 하세요", structure: "딱 N가지만 하세요" };
  const linkedCard = await ai.v1PlanCard({}, linked, 45, market);
  assert.match(linkedCard, /"slot": "제목 A"[\s\S]*딱 N가지만 하세요/);
  assert.match(linkedCard, /structureSources는 PD가/);
  const { titlePatterns, ...noPatterns } = plan;
  await assert.rejects(ai.saveV1Plan(supabase, "owner", state("draft"), noPatterns, author, market), (error) => error.code === "PLAN_RESULT_INVALID" && titlePatterns.length === 1);
  await ai.saveV1Plan(supabase, "owner", state("draft"), plan, author, market);
  assert.equal(written.kind, "plan");
  assert.equal(written.data.ai.patterns.titlePatterns[0].skeleton, "[조건 호명: 이런 ~면] + 빨리 퇴사하세요");
  assert.deepEqual(plain(written.data.ai.patterns.market), { query: "퇴사 고민", count: 24 });
});

test("candidates fill the patterns and wait beside the slot without changing the pair", async () => {
  const four = [item("질문"), item("반전"), item("정체 폭로"), item("방법 제시")];
  const result = (titles, copies = four) => ({ ...patterns, titles, copies });
  await assert.rejects(ai.saveV1Retitle(supabase, "owner", state("make"), result([item("질문"), item("반전"), item("폭로")]), author, "A"), (error) => error.status === 422);
  await assert.rejects(ai.saveV1Retitle(supabase, "owner", state("make"), { ...result(four), copyPatterns: undefined }, author, "A"), (error) => error.status === 422);
  await assert.rejects(ai.saveV1Retitle(supabase, "owner", state("make"), result(four, [item("질문"), item("질문"), item("반전"), item("반전")]), author, "A"),
    (error) => error.code === "RETITLE_HOOKS_SAME" && /썸네일 문구/.test(error.message));
  // A candidate pointing at a pattern that isn't there, or a pattern nobody filled, goes back.
  await assert.rejects(ai.saveV1Retitle(supabase, "owner", state("make"), result([...four.slice(1), item("질문", "x", 2)]), author, "A", market),
    (error) => error.code === "RETITLE_PATTERNS_UNSUPPORTED" && /pattern은 1~1/.test(error.message));
  const twoPatterns = { ...patterns, titlePatterns: [...patterns.titlePatterns, { skeleton: "[N]가지", count: "20편 중 3편", examples: ["퇴사징조, 퇴사시그널 3가지"] }] };
  await assert.rejects(ai.saveV1Retitle(supabase, "owner", state("make"), { ...twoPatterns, titles: four, copies: four }, author, "A", market),
    (error) => /제목 패턴 2을 채운 후보가 없어요/.test(error.message));
  // A copy longer than a thumbnail holds (40 letters) goes back.
  await assert.rejects(ai.saveV1Retitle(supabase, "owner", state("make"), result(four, [...four.slice(1), item("질문", "가".repeat(41))]), author, "A"), (error) => error.status === 422);
  const saved = await ai.saveV1Retitle(supabase, "owner", state("make", { edits: { B: { title: "남은 칸", copy: "", reason: "r", at: now, by: "리키" } } }),
    result([...four, item("손해·후회"), item("숫자·리스트"), item("금기·경고"), item("대비·반전")], [{ ...item("질문", "퇴사 전 네 칸"), sub: "버티는 게 답일까요?" }, ...four.slice(1)]), author, "A", market);
  assert.deepEqual(plain(saved), { slot: "A", titles: 8, copies: 4 });
  assert.equal(written.kind, "make");
  assert.equal(written.data.redo.A.by, "리키");
  assert.equal(written.data.redo.A.copyPatterns.sub[0].skeleton, "[~일까요?]");
  assert.deepEqual(plain(written.data.redo.A.market), { query: "퇴사 고민", count: 24 });
  assert.equal(written.data.redo.A.titles.length, 8);
  assert.equal(written.data.redo.A.copies[0].sub, "버티는 게 답일까요?");
  assert.equal(written.data.redo.A.copies[1].sub, "");
  assert.equal(written.data.edits.B.title, "남은 칸");
  assert.equal(written.data.edits.A, undefined);
});

test("the video goes out with the edited A title and copy", () => {
  const edited = state("make", { edits: { A: { title: "회사가 싫은 걸까", copy: "일이 싫은 걸까", reason: "질문형", at: now, by: "리키" } } });
  assert.equal(ai.v1Title(ai.v1Stages(edited)), "회사가 싫은 걸까");
  assert.equal(ai.v1KitCardInputs(edited).thumbnailCopy, "일이 싫은 걸까");
  assert.equal(ai.v1Title(ai.v1Stages(state("make"))), "퇴사 전에 이것부터");
});

// 대표 결정 2026-11-01: the 기획안 asks the staff AI for KOSIS figures; the ones the PD keeps reach the 원고 and the 설명란 출처.
test("the 기획안 asks for up to three KOSIS figures with their table link and hands the kept ones to the 원고 and the 설명란", async () => {
  const card = await ai.v1PlanCard({}, state("draft"), 45, market);
  assert.match(card, /query_statistics로 정밀 타겟/);
  assert.match(card, /"stats": \[\{ "fact"/);
  const stat = { fact: "청년층 첫 일자리 평균 근속기간은 1년 6개월이다", value: "18", unit: "개월", period: "2025", table: "첫 일자리 근속기간", organization: "국가데이터처",
    sourceUrl: "https://kosis.kr/statHtml/statHtml.do?orgId=101&tblId=DT_1" };
  const plan = { titles: ["이런 경우엔 퇴사 말고 자리부터 바꾸세요", "퇴사가 고민될 때 판단하는 순서", "퇴사하고 싶다면 이거 보고 결정하세요"], thumbs: [{ screen: "s", copy: "퇴사 전 네 칸" }, { screen: "s", copy: "회사만 바꾸지 마세요" }],
    opening: "o", body: "b", closing: "c", note: "", ...patterns };
  await assert.rejects(ai.saveV1Plan(supabase, "owner", state("draft"), { ...plan, stats: [{ ...stat, sourceUrl: "https://example.com/stat" }] }, author, market),
    (error) => error.code === "PLAN_RESULT_INVALID");
  await assert.rejects(ai.saveV1Plan(supabase, "owner", state("draft"), { ...plan, stats: [stat, stat, stat, stat] }, author, market), (error) => error.code === "PLAN_RESULT_INVALID");
  await ai.saveV1Plan(supabase, "owner", state("draft"), plan, author, market);
  assert.deepEqual(plain(written.data.stats), [], "no figure found is an empty list, not a failure");
  await ai.saveV1Plan(supabase, "owner", state("draft"), { ...plan, stats: [stat] }, author, market);
  assert.equal(written.data.stats[0].sourceUrl, stat.sourceUrl);
  const kept = state("make");
  kept.records.find(row => row.id === "plan").metadata.yp.stats = [stat];
  assert.equal(ai.v1ScriptCardInputs(kept, { targetMinutes: 10, role: "r", targetChars: 3500 }).inputs.officialStats[0].fact, stat.fact);
  assert.notEqual(ai.v1ScriptInputKey(kept), ai.v1ScriptInputKey(state("make")), "a kept or removed figure is a new 원고 input");
  assert.match(ai.v1KitCardInputs(kept).rules, /국가데이터처 · 「첫 일자리 근속기간」\(2025\)/);
  assert.doesNotMatch(ai.v1KitCardInputs(state("make")).rules, /기획안 공식 통계/);
});

// 참고 영상 관문 (패키징_절차 2026-12-16): the OS keeps outliers only, the AI judges the worry, and a result must stand on its stage.
test("a gated 기획안 names its stage, stands on five same-worry outliers, keeps that set for the 썸네일 job, and says 참고 영상 부족 only after every stage", async () => {
  const gated = { ...market, gate: 1, short: false, tried: [1], searches: 1, refs: refGate.gateRefs(market.refs, false, 1, "퇴사 고민") };
  assert.ok(gated.refs.length >= 5 && gated.refs.every(ref => ref.ratio >= 3 && ref.views >= 50_000));
  const card = await ai.v1PlanCard({}, state("draft"), 45, gated);
  const inputs = JSON.parse(card.slice(card.indexOf("{\n", card.indexOf("## 이 영상의 입력")), card.indexOf("\n\n## 제출")));
  assert.deepEqual(plain(inputs.market.rows.slice(0, 2).map(row => [row.n, row.stage, Boolean(row.thumbnail)])), [[1, 1, true], [2, 1, true]]);
  assert.equal(inputs.market.searchesLeft, 9);
  assert.match(card, /"lack": "어디까지 찾았고 왜 모자란지"/);
  const numbers = (titles) => titles.map(title => gated.refs.findIndex(ref => ref.title === title) + 1);
  const used = numbers(realTitles);
  assert.ok(used.every(n => n > 0), "the fixture titles pass the gate");
  const others = gated.refs.map((_, index) => index + 1).filter(n => !used.includes(n)).slice(0, 2);
  const verdicts = [...used, ...others].map(n => ({ n, same: true, reason: "퇴사를 망설이는 같은 고민" }));
  const plan = { titles: ["이런 경우엔 퇴사 말고 자리부터 바꾸세요", "퇴사가 고민될 때 판단하는 순서", "퇴사하고 싶다면 이거 보고 결정하세요"], thumbs: [{ screen: "s", copy: "퇴사 전 네 칸" }, { screen: "s", copy: "회사만 바꾸지 마세요" }],
    opening: "o", body: "b", closing: "c", note: "", ...patterns, copyPatterns: { main: [{ skeleton: "퇴사 + [명사]", count: "5장 중 2장", thumbs: [used[0], used[1]] }], sub: [] } };
  await assert.rejects(ai.saveV1Plan(supabase, "owner", state("draft"), plan, author, gated), (error) => error.code === "PLAN_PATTERNS_UNSUPPORTED" && /refStage/.test(error.message));
  await assert.rejects(ai.saveV1Plan(supabase, "owner", state("draft"), { ...plan, refStage: 1, verdicts: verdicts.slice(0, 4) }, author, gated), (error) => /1단계 근거가 4편이에요/.test(error.message));
  await assert.rejects(ai.saveV1Plan(supabase, "owner", state("draft"), { ...plan, refStage: 2, verdicts }, author, gated), (error) => /2단계\(넓힌 고민\)를 action=search로 찾지 않았어요/.test(error.message));
  await assert.rejects(ai.saveV1Plan(supabase, "owner", state("draft"), { ...plan, refStage: 1, verdicts: verdicts.map(v => v.n === used[1] ? { ...v, same: false } : v).concat({ n: gated.refs.length, same: true, reason: "r" }) }, author, gated),
    (error) => /근거 영상\(same=true\) 제목에 없어요/.test(error.message) && /근거 영상\(same=true\)이 아니에요/.test(error.message));
  // The label is the deepest stage a backing video came from, not the stage the AI named.
  await ai.saveV1Plan(supabase, "owner", state("draft"), { ...plan, refStage: 2, verdicts }, author, { ...gated, tried: [1, 2] });
  assert.equal(written.data.ai.patterns.stage, 1);
  const wider = { ...gated, tried: [1, 2], refs: gated.refs.map(ref => others.includes(gated.refs.indexOf(ref) + 1) ? { ...ref, stage: 2 } : ref) };
  await ai.saveV1Plan(supabase, "owner", state("draft"), { ...plan, refStage: 3, verdicts }, author, { ...wider, tried: [1, 2, 3] });
  assert.equal(written.data.ai.patterns.stage, 2);
  await ai.saveV1Plan(supabase, "owner", state("draft"), { ...plan, refStage: 1, verdicts: verdicts.map((v, index) => index ? v : { ...v, pull: "copy" }) }, author, gated);
  const kept = written.data.ai.patterns;
  assert.equal(kept.refs.length, 5);
  // Thumbnail numbers are the ones the screen's 공식 근거 list shows, not the card's row numbers.
  assert.deepEqual(plain(kept.copyPatterns.main[0].thumbs), [used[0], used[1]].map(n => kept.refs.findIndex(ref => ref.id === gated.refs[n - 1].id) + 1));
  assert.deepEqual(plain(kept.refs.find(ref => ref.pull)), { ...plain(kept.refs.find(ref => ref.pull)), stage: 1, reason: "퇴사를 망설이는 같은 고민", pull: "copy" });
  // The 썸네일 · 다시 뽑기 jobs read the same set, already judged, with no new search.
  const shared = ai.sharedMarket(kept, false, now);
  assert.deepEqual(plain([shared.gate, shared.shared, shared.searches, shared.refs.length, shared.refs.every(ref => ref.same)]), [1, 1, 0, 5, true]);
  assert.match(await ai.v1RetitleCard({}, state("make"), 30, "A", "", shared), /같은 묶음 · 같은 공식을 씁니다/);
  assert.equal(ai.sharedMarket({ ...kept, refs: [] }, false, now), undefined);
  // 참고 영상 부족: refused until stages 2~4 were searched, then kept with no title made.
  await assert.rejects(ai.saveV1Plan(supabase, "owner", state("draft"), { lack: "1단계 2편뿐", verdicts: [] }, author, gated), (error) => error.code === "PLAN_LACK_EARLY");
  const saved = await ai.saveV1Plan(supabase, "owner", state("draft"), { lack: "4단계까지 찾았지만 같은 고민 영상이 2편뿐이에요.", verdicts: [] }, author, { ...gated, tried: [1, 2, 3, 4] });
  assert.equal(saved.lack, true);
  assert.equal(written.data.ai.lack, "4단계까지 찾았지만 같은 고민 영상이 2편뿐이에요.");
  assert.equal(written.data.ai.patterns, undefined);
});

test("왜 눌렸나: the AI is asked about each linked video with the 16 things to look at, never 클릭률, and fills only the open lines", async () => {
  const asked = state("draft"), row = asked.records.find((item) => item.metadata.packageKind === "yp_plan"), plan = row.metadata.yp;
  assert.throws(() => ai.assertSourceWhyInputs(asked), (error) => error.code === "SOURCE_REQUIRED");
  plan.titles[0].source = { url: "https://www.youtube.com/watch?v=aaaaaaaaaaa", videoId: "aaaaaaaaaaa", title: "딱 5가지만 하세요", views: 68000, subscribers: 10000, median: 20000, basis: "내가 본 근거" };
  plan.thumbs[0].source = { url: "https://www.youtube.com/watch?v=bbbbbbbbbbb", videoId: "bbbbbbbbbbb", title: "다른 영상", copy: "딱 하나" };
  const key = ai.sourceWhyInputKey(asked), card = ai.sourceWhyCard(asked, 30), ids = [plan.titles[0].id, plan.thumbs[0].id];
  assert.match(card, /피드에서 튀는 이유/); assert.match(card, /"subscriberRatio": 6\.8,\s+"channelNormalRatio": 3\.4/);
  assert.match(card, /"written": \{\s+"basis": "내가 본 근거"/); assert.match(card, /aaaaaaaaaaa\/hqdefault\.jpg/);
  const line = (id, extra = {}) => ({ id, lead: "문구", helped: ["주제"], basis: "제목의 숫자", structure: "딱 N가지만 하세요", cannot: "출연자의 경력", gives: "방법 · 순서", ...extra });
  await assert.rejects(ai.saveSourceWhy({}, "owner", asked, { items: [line(ids[0], { basis: "클릭률이 높다" }), line(ids[1])] }, key), (error) => error.code === "SOURCE_WHY_INVALID" && /클릭률/.test(error.message));
  await assert.rejects(ai.saveSourceWhy({}, "owner", asked, { items: [line(ids[0])] }, key), (error) => error.code === "SOURCE_WHY_MISSING");
  await ai.saveSourceWhy({}, "owner", asked, { items: [line(ids[0]), line(ids[1])] }, key);
  assert.equal(written.kind, "plan");
  assert.deepEqual([written.data.titles[0].source.basis, written.data.titles[0].source.lead, plain(written.data.titles[0].source.ai)], ["내가 본 근거", "문구", ["lead", "helped", "structure", "cannot", "gives"]]);
  assert.equal(written.data.thumbs[0].source.copy, "딱 하나"); assert.equal(written.data.titles[0].text, plan.titles[0].text);
  // What the PD types while the job waits does not close it; a video taken away is skipped, one added is not asked back.
  plan.titles[0].source.structure = "꼭 N가지";
  assert.equal(ai.sourceWhyInputKey(asked), key);
  delete plan.thumbs[0].source;
  await ai.saveSourceWhy({}, "owner", asked, { items: [line(ids[0]), line(ids[1])] }, key);
  assert.equal(written.data.titles[0].source.structure, "꼭 N가지"); assert.equal(written.data.thumbs[0].source, undefined);
  assert.throws(() => ai.assertSourceWhyInputs(state("make")), (error) => error.code === "STAGE_LOCKED");
});

test("영상 방향: every AI that writes titles gets it, judges each one, and the PD's own AI judges the rest without touching the words", async () => {
  const asked = state("draft"), topic = asked.source.metadata.yp.topic, plan = asked.records.find((item) => item.metadata.packageKind === "yp_plan").metadata.yp;
  plan.titles[0].text = "마케팅이 뭔지 10분 만에 정리"; plan.thumbs[0].copy = "딱 3가지만 하세요";
  assert.throws(() => ai.assertDirectionInputs(asked), (error) => error.code === "DIRECTION_REQUIRED");
  assert.doesNotMatch(await ai.v1PlanCard({}, asked, 45, market), /## 영상 방향/);
  const planKey = ai.v1PlanInputKey(asked);
  topic.direction = { gives: "개념 이해", promise: "마케팅이 무엇인지 한 문장으로 말한다" };
  assert.equal(ai.v1PlanInputKey(asked), planKey);
  // 1. The draft fill reads it and answers with a judgement per candidate; the 약속 stays the PD's.
  const card = await ai.v1PlanCard({}, asked, 45, market);
  assert.match(card, /"해 주는 일": "개념 이해"/); assert.match(card, /"fits": \{ "titles"/);
  assert.match(await ai.v1RetitleCard({}, { ...state("make"), source: { ...asked.source, metadata: { ...asked.source.metadata, yp: { ...asked.source.metadata.yp, stage: "make" } } } }, 30, "A", "", market), /"약속": "마케팅이 무엇인지 한 문장으로 말한다"/);
  const result = { titles: ["이런 경우엔 퇴사 말고 자리부터 바꾸세요", "퇴사가 고민될 때 판단하는 순서", "퇴사하고 싶다면 이거 보고 결정하세요"], thumbs: [{ screen: "s", copy: "퇴사 전 네 칸" }, { screen: "s", copy: "회사만 바꾸지 마세요" }],
    opening: "AI의 약속", body: "b", closing: "c", note: "", ...patterns };
  const yes = { on: true, why: "맞음" }, no = { on: false, why: "할 일을 약속함" }, blank = state("draft"); blank.source.metadata.yp.topic.direction = topic.direction;
  await assert.rejects(ai.saveV1Plan(supabase, "owner", blank, result, author, market, topic.direction), (error) => error.code === "PLAN_FITS_MISSING");
  await ai.saveV1Plan(supabase, "owner", blank, { ...result, fits: { titles: [yes, no, yes], thumbs: [yes, no] } }, author, market, topic.direction);
  const dir = direction.directionKey(topic, "");
  assert.equal(written.data.opening, topic.direction.promise);
  assert.deepEqual(plain(written.data.titles[1].fit), { dir, text: result.titles[1], on: false, why: "할 일을 약속함", ai: true });
  // A job taken before this release has no direction and still saves.
  await ai.saveV1Plan(supabase, "owner", state("draft"), result, author, market);
  assert.equal(written.data.opening, "AI의 약속"); assert.equal(written.data.titles[0].fit.on, undefined);
  // 2. The check of what is already written: only the open ones are asked, a missing or changed one is said, a person's stays.
  const key = ai.directionInputKey(asked), taken = plain(ai.directionNow(asked)), ids = [plan.titles[0].id, plan.thumbs[0].id];
  assert.match(ai.directionCard(asked, 30), /"text": "딱 3가지만 하세요"/);
  const answer = (id, text, on, why = "이유") => ({ id, text, on, why });
  await assert.rejects(ai.saveDirection({}, "owner", asked, { items: [answer(ids[0], plan.titles[0].text, true)] }, key, taken), (error) => error.code === "DIRECTION_MISSING" && /썸네일 A/.test(error.message));
  const items = [answer(ids[0], plan.titles[0].text, true), answer(ids[1], "딱 3가지만 하세요", false, "개념 이해 영상인데 할 일을 약속함")];
  assert.deepEqual(plain(await ai.saveDirection({}, "owner", asked, { items }, key, taken)), { judged: 2, off: 1 });
  assert.deepEqual([written.data.thumbs[0].copy, written.data.thumbs[0].fit.on, written.data.thumbs[0].fit.dir], ["딱 3가지만 하세요", false, dir]);
  // The PD rewrote one and judged the other meanwhile: neither is overwritten.
  plan.titles[0].text = "고쳐 쓴 제목"; plan.thumbs[0].fit = { dir, text: "딱 3가지만 하세요", on: true, why: "내 판단" };
  assert.deepEqual(plain(await ai.saveDirection({}, "owner", asked, { items }, key, taken)), { judged: 0, off: 0 });
  assert.equal(written.data.titles[0].fit, undefined); assert.equal(written.data.thumbs[0].fit.why, "내 판단");
  assert.throws(() => ai.assertDirectionInputs(state("make")), (error) => error.code === "STAGE_LOCKED");
});

test("영상 흐름: the PD's own AI turns the written 재료 · 논점 후보 into a 목차, only into an empty one, and the text itself stays", async () => {
  const asked = state("draft"), plan = asked.records.find((item) => item.metadata.packageKind === "yp_plan").metadata.yp;
  assert.throws(() => ai.assertFlowInputs(asked), (error) => error.code === "FLOW_NO_BODY");
  plan.body = "1. 소개팅 첫날\n2. 네 걸음";
  const key = ai.flowInputKey(asked), md = "### 서론: 안 팔리는 이유\n- 처음 본 사람의 마음\n\n### 본론 1: 구매까지의 단계\n- 단계의 뜻\n\n### 결론: 적용하는 방법\n- 멈춘 단계 찾기";
  assert.match(ai.flowCard(asked, 20), /"body": "1\. 소개팅 첫날\\n2\. 네 걸음"/);
  await assert.rejects(ai.saveFlow({}, "owner", asked, { flow: "### 서론: 하나\n- 줄" }), (error) => error.code === "FLOW_INVALID");
  assert.deepEqual(plain(await ai.saveFlow({}, "owner", asked, { flow: md })), { parts: 3 });
  assert.deepEqual([written.kind, written.data.flow, written.data.body], ["plan", md, plan.body]);
  // A frame nobody filled in is still empty; one written line is a person's, and it also closes the job (another key).
  plan.flow = "### 서론: \n- "; ai.assertFlowInputs(asked); assert.equal(ai.flowInputKey(asked), key);
  plan.flow = "### 서론: 내가 쓴 제목"; assert.throws(() => ai.assertFlowInputs(asked), (error) => error.code === "FLOW_WRITTEN"); assert.notEqual(ai.flowInputKey(asked), key);
  assert.throws(() => ai.assertFlowInputs(state("outline")), (error) => error.code === "STAGE_LOCKED");
  // The 원고 inputs carry it, and are the same as before for a video without one.
  const outline = state("outline"), same = ai.v1ScriptInputKey(outline);
  assert.equal(ai.v1ScriptCardInputs(outline, { targetMinutes: 8, role: "유입형" }).inputs.plan.flow, undefined);
  outline.records.find((item) => item.metadata.packageKind === "yp_plan").metadata.yp.flow = md;
  assert.equal(ai.v1ScriptCardInputs(outline, { targetMinutes: 8, role: "유입형" }).inputs.plan.flow, md); assert.notEqual(ai.v1ScriptInputKey(outline), same);
});

test("a 관점형 on r16 (대표 2026-12-29): the 원고 card asks for 장 제목, and an AI 원고 without one goes back to the AI, not to the 담당자", async () => {
  const on = (engine) => { const s = state("outline"); s.records[0].metadata.yp = { ...s.records[0].metadata.yp, ...stages.lookPlan("view"), engine }; return s; };
  const note = (engine) => ai.v1ScriptCardInputs(on(engine), { targetMinutes: 8, role: "유입형" }).planNote;
  assert.match(note("r16"), /「\[1\. 짧은 제목\]」/);
  for (const engine of ["base", undefined]) assert.doesNotMatch(note(engine), /장 제목/);
  const words = Array.from({ length: 12 }, (_, i) => `회사가 싫은 건지 일이 싫은 건지 ${"가나다라마바사아자차카타"[i]}부터 천천히 나눠서 이야기해 볼게요.`).join("\n\n");
  const why = (engine, body, jobId = "job") => ai.saveV1Script({ supabase, id: "owner" }, on(engine), { manuscript: `# 퇴사 전에 이것부터\n\n${body}\n`, materials: "", axis: "", design: "", review: "", canonBundle: "", suggestions: [] }, { ...author, jobId, targetMinutes: 8 }, "").then(() => "", (error) => error.message);
  assert.match(await why("r16", words), /장 제목이 없어요/);
  assert.equal(await why("r16", `[1. 시작]\n\n${words}`), "형식 검사 통과");
  assert.equal(await why("base", words), "형식 검사 통과");
  assert.equal(await why("r16", words, null), "형식 검사 통과", "a pasted 원고 is told at 제작");
});
