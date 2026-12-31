import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as channelStyle from "../lib/youtube-process/channel-style.ts";
import * as direction from "../lib/youtube-process/direction.ts";
import * as thumbEdit from "../lib/youtube-process/thumb-edit.ts";
import * as thumbStyle from "../lib/youtube-process/thumb-style.ts";
import * as stages from "../lib/youtube-process/stages.ts";
import { roleMissing, roleMovable } from "../lib/youtube-process/project.ts";
import { review2Prompt } from "../lib/youtube-script-review2.ts";

// 영상 목적 하나 (대표 2026-12-22): 풀링 · 키풀링 · 키 is picked once on 주제, the 기획안 picks only the look, and every AI step reads that one purpose.
const { KEY_FORMS, keyFormLine, LOOK_LINE, LOOK_NAME, lookMissing, lookPlan, pageMismatch, PURPOSE_LINE, purposeClash, startLook, ypLook, ypLooks, ypPurpose, ypPurposeNow } = stages;
const ROLES = ["유입형", "전환형", "판매형"];
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const require = createRequire(import.meta.url);
/** A server module with its own code running and its server imports empty: only the card text is under test. */
function load(file, libs = {}) {
  const compiled = { exports: {} };
  const empty = new Proxy({}, { get: () => () => undefined });
  runInNewContext(ts.transpileModule(read(file), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { module: compiled, exports: compiled.exports, process, require: (name) => libs[name] ?? (name.startsWith("@/") || name.startsWith(".") ? empty : require(name)) });
  return compiled.exports;
}

test("형식 buttons by channel and purpose: 최신정보형 on the 기본 채널, 관점 전달형 on its own channel, 키콘텐츠 in 관점형 only", () => {
  assert.deepEqual(ypLooks("", true, "유입형"), ["view", "news"]);
  assert.deepEqual(ypLooks("", true, "전환형"), ["view", "news"]);
  assert.deepEqual(ypLooks("", true, "판매형"), ["view"]);
  assert.deepEqual(ypLooks("broll", false, "유입형"), ["view", "broll"]);
  assert.deepEqual(ypLooks("broll", false, "판매형"), ["view"]);
  for (const role of ROLES) assert.deepEqual(ypLooks("basic", false, role), ["basic"]);
  assert.deepEqual(ypLooks("", false, "유입형"), ["view"], "another channel has 관점형");
  for (const look of ["view", "news", "broll", "basic"]) { assert.ok(LOOK_LINE[look]); assert.equal(ypLook(lookPlan(look)), look, LOOK_NAME[look]); }
});

test("a new 기획안 starts on the channel's look for 풀링, on 관점형 for 키풀링 · 키; an old 키풀링형 · 키형 names no look", () => {
  assert.equal(startLook("broll", "유입형"), "broll");
  assert.equal(startLook("broll", "전환형"), "view");
  assert.equal(startLook("broll", "판매형"), "view");
  assert.equal(startLook("", "유입형"), "view");
  assert.equal(startLook("", null), null, "no purpose yet: the 담당자 picks both");
  for (const role of [null, ...ROLES]) assert.equal(startLook("basic", role), "basic");
  assert.equal(ypLook({}), null);
  assert.equal(ypLook({ format: "key" }), null);
  assert.equal(ypLook({ format: "pulling", pullStyle: "lecture" }), "lecture");
});

test("a 관점형 video of the 기본 채널 starts on the red engine; the PD's own pick stays, another channel never has it", () => {
  const { startEngine } = stages, view = lookPlan("view");
  for (const role of ROLES) assert.equal(startEngine(view, role, true), "r16", role);
  for (const role of [null, undefined]) assert.equal(startEngine(view, role, true), undefined, String(role));
  for (const look of ["news", "broll", "basic"]) assert.equal(startEngine(lookPlan(look), "유입형", true), undefined, look);
  assert.equal(startEngine({}, "유입형", true), undefined, "no look yet");
  for (const engine of ["base", "r16"]) assert.equal(startEngine({ ...view, engine }, "유입형", true), engine);
  assert.equal(startEngine(view, "유입형", false), undefined);
  assert.equal(startEngine({ ...view, engine: "r16" }, "유입형", false), undefined, "moved to another channel before the 컨펌");
});

test("the 기획안 as the server hands it out: a new 브랜디액션 풀링 stands on r16, a confirmed one keeps what it was confirmed with", async () => {
  const { readStages } = load("lib/server/youtube-process-stages.ts", { "@/lib/youtube-process/stages": stages, "@/lib/youtube-process/thumb-style": thumbStyle, "@/lib/youtube-process/thumb-edit": thumbEdit, "@/lib/youtube-process/direction": direction, "@/lib/youtube-process/channel-style": channelStyle,
    "./youtube-channel-styles": { readChannelStyles: async () => ({ styles: [{ id: "home" }, { id: "other" }] }) } });
  const engine = async (channel, plan) => {
    const { recordType, key, value } = stages.STAGE_RECORD.plan;
    const rows = plan ? [{ id: "p", version: 1, record_type: recordType, metadata: { [key]: value, yp: plan } }] : [];
    return (await readStages(null, { id: "v", yp: { topic: { type: "anim", role: "유입형", channel } } }, Promise.resolve(rows))).plan.data.engine;
  };
  for (const channel of [undefined, "home"]) assert.equal(await engine(channel), "r16", String(channel));
  assert.equal(await engine("other"), undefined);
  assert.equal(await engine("other", { ...lookPlan("view"), engine: "r16" }), undefined, "moved before the 컨펌");
  assert.equal(await engine("home", { ...lookPlan("view"), engine: "base" }), "base");
  assert.equal(await engine("home", { ...lookPlan("view"), confirmed: { at: "2026-12-01" } }), undefined, "made in blue, stays in blue");
});

test("주제 asks for the purpose, 기획안 컨펌 for the purpose and a look that fits it; a 숏폼 · 카드뉴스 is never asked", () => {
  for (const type of ["live", "anim"]) { assert.match(roleMissing({ type, role: null }), /영상 목적/); assert.equal(roleMissing({ type, role: "유입형" }), ""); }
  for (const type of ["short", "card", null]) { assert.equal(roleMissing({ type }), ""); assert.equal(lookMissing(type, null, {}), ""); }
  assert.match(lookMissing("anim", null, lookPlan("view")), /주제에서 영상 목적/);
  assert.match(lookMissing("anim", "전환형", { format: "key" }), /영상 형식을 골라/);
  for (const look of ["news", "broll"]) assert.match(lookMissing("anim", "판매형", lookPlan(look)), /관점형으로만/);
  for (const look of ["view", "basic"]) assert.equal(lookMissing("anim", "판매형", lookPlan(look)), "");
  for (const look of ["view", "news", "broll", "basic"]) assert.equal(lookMissing("anim", "전환형", lookPlan(look)), "");
  assert.equal(lookMissing("live", "판매형", {}), "", "실사 촬영 has no 형식");
  const at = (stage, state) => ({ yp: { stage, gates: { draft: { state } } } });
  assert.equal(roleMovable(at("draft", "none")), true);
  assert.equal(roleMovable(at("draft", "changes")), true);
  assert.equal(roleMovable(at("draft", "wait")), false);
  assert.equal(roleMovable(at("outline", "ok")), false);
});

test("one purpose for every step; a confirmed 관점 한 장 and a video from before keep theirs", () => {
  for (const role of ROLES) for (const look of ["view", "news", "broll", "basic"]) assert.equal(ypPurpose(role, lookPlan(look), { role: "유입형" }), role, `${role} · ${look}`);
  assert.equal(ypPurpose("판매형", lookPlan("view"), { role: "유입형", confirmedAt: "2026-12-01" }), "유입형");
  assert.equal(ypPurposeNow("판매형", lookPlan("view"), { role: "유입형", confirmedAt: "2026-12-01" }), "판매형", "a page made again is for the purpose picked now");
  assert.equal(ypPurpose(undefined, { format: "key" }), "판매형");
  assert.equal(ypPurpose(undefined, {}), "전환형");
  assert.equal(ypPurpose(undefined, lookPlan("broll"), { role: "전환형" }), "전환형");
  assert.equal(purposeClash(null, { format: "key" }), "", "a video from before is not asked");
  assert.match(purposeClash("유입형", { format: "key" }), /풀링 콘텐츠.*키콘텐츠/);
  assert.equal(purposeClash("판매형", { format: "key" }), "");
  assert.match(purposeClash("판매형", lookPlan("broll")), /관점 전달형/);
  assert.equal(purposeClash("전환형", lookPlan("news")), "");
});

test("권유 follows the purpose: the notice, the 관점 한 장 card, the 원고 card, the 검수 and the 기획표 say the same one", () => {
  assert.match(PURPOSE_LINE.유입형, /권하지 않아요/);
  assert.match(PURPOSE_LINE.전환형, /맨 끝에서.*한 번/);
  assert.match(PURPOSE_LINE.판매형, /이미 가진 문제에서 시작해.*두 번까지/);
  const libs = { "@/lib/youtube-process/stages": stages };
  const { viewpointCard } = load("lib/server/youtube-viewpoint.ts", libs);
  const { myinStoryboardCard } = load("lib/server/myin-storyboard-job.ts", { "@/lib/diagram-catalog": require("../lib/diagram-catalog.ts"), "@/lib/myin-storyboard": require("../lib/myin-storyboard.ts"),
    "@/lib/myin-short-storyboard": require("../lib/myin-short-storyboard.ts"), "@/lib/web-short-storyboard": require("../lib/web-short-storyboard.ts"), "@/lib/myin-front-back": require("../lib/myin-front-back.ts"), "@/lib/myin-parts": require("../lib/myin-parts.ts") });
  const board = (purpose) => myinStoryboardCard({ title: "t", markdown: "m", words: [], durationSeconds: 60, leaseMinutes: 30, pulling: "view", purpose });
  assert.match(board("유입형"), /말로 구독 · 진단 · 가격을 권하지 않고/);
  assert.equal(board(undefined), board("유입형"));
  assert.match(board("전환형"), /키풀링 콘텐츠라 승인된 원고에 채널 상품을 말로 권하는 문장이 맨 끝에 한 번/);
  assert.match(board("판매형"), /키콘텐츠라 승인된 원고에 채널 상품을 말로 권하는 문장이 두 번까지/);
  for (const role of ROLES) {
    const name = stages.purposeName(role), card = viewpointCard({}, () => "", 60, role, false, "", "cause");
    assert.match(card, /개념어 쌍 보기 — 담당자가 고를 수 있게/, "the 담당자 picks the pair (대표 2026-12-31)");
    assert.doesNotMatch(card, /대표가 (이 한 장|바로 고쳐)/);
    assert.ok(card.includes(`영상 목적은 주제에서 고른 ${name}입니다`), name);
    assert.equal(card.includes("키 세 포맷"), role === "판매형", "풀링 · 키풀링 cards stay as before");
    const { prefix } = review2Prompt({ review: "", tone: "" }, { title: "", thumbCopy: "", script: "첫 문단." }, undefined, "정본", role === "유입형" ? undefined : { purpose: name });
    assert.equal(prefix.includes(`이 영상의 목적은 ${name}입니다`), role !== "유입형");
    assert.ok(!prefix.includes("키 세 포맷"));
  }
  const review = read("lib/server/youtube-script-review2.ts"), jobs = read("lib/server/youtube-ai-jobs.ts");
  assert.match(review, /ypPurpose\(project\.yp\.topic\.role, stages\.plan\.data, outline\.viewpoint\)/);
  assert.match(jobs, /input\.task === "viewpoint" \? viewpointPurpose\(state\) : scriptPurpose\(state\)/, "the server reads the purpose itself, not the sender's");
  assert.doesNotMatch(read("components/youtube-process-ai.tsx"), /<select[^>]*value=\{role\}/, "no second place to pick it");
  assert.doesNotMatch(read("components/youtube-process-draft.tsx"), /말로 (구독|권하는)|\["keypulling", "키풀링형"\]|\["key", "키형"\]/, "the 기획안's 형식 says nothing about 권유");
});

test("키 세 포맷: each form reaches the cards and the review; unpicked reads as 방법형; the 짜임 itself stays in the 정본", () => {
  const libs = { "@/lib/youtube-process/stages": stages }, { viewpointCard } = load("lib/server/youtube-viewpoint.ts", libs);
  for (const form of ["method", "cause", "compare"]) {
    const { name } = KEY_FORMS[form];
    assert.ok(viewpointCard({}, () => "", 60, "판매형", false, "", form).includes(`이 편은 ${name}입니다. 「[공통] 집필 — 관점형」 3절 「키 세 포맷 짜임」의 그 순서로 씁니다.`), name);
    const { prefix } = review2Prompt({ review: "", tone: "" }, { title: "", thumbCopy: "", script: "첫 문단." }, undefined, "정본", { purpose: "키콘텐츠", form: name });
    assert.match(prefix, new RegExp(`이 편은 ${name}입니다\\. 정본 3절 「키 세 포맷 짜임」의 ${name} 순서대로 흘러가는지, 첫 권유가 진단이 필요한 까닭이 나온 바로 뒤에 있는지, 두 번째 권유가 맺음에 있는지`));
  }
  assert.match(keyFormLine("판매형", undefined), /방법형입니다\(담당자가 아직 고르지 않아 기본인 방법형으로 봅니다\)/);
  assert.equal(keyFormLine("전환형", "cause"), "");
  assert.match(read("lib/server/youtube-script-job.ts"), /keyFormLine\(role, card\.view\.keyForm\)/);
  assert.equal(pageMismatch("판매형", undefined, { role: "판매형", keyForm: "method" }), "");
  assert.match(pageMismatch("판매형", "cause", { role: "판매형" }), /방법형으로 만들었는데.*원인형/);
  assert.match(pageMismatch("판매형", "method", { role: "유입형" }), /풀링 콘텐츠로 만들었는데.*키콘텐츠/);
  assert.equal(pageMismatch("유입형", undefined, { md: "x" }), "", "a page typed before this has no purpose to compare");
  const server = read("lib/server/youtube-process-stages.ts");
  assert.match(server, /if \(outline\.viewpoint\?\.confirmedAt\) throw new ApiError\(409, "FIELD_LOCKED"/, "locked once the page is confirmed");
  assert.doesNotMatch(server + read("lib/youtube-process/stages.ts"), /keyStyle|키 소개형/, "the old 키형 갈래 is gone and its 소개형 is not carried over");
});

test("the 관점 한 장 starts its 논점 차례 from the 기획안 목차; a video without one gets the same card as before (요청 2026-12-24)", () => {
  const { viewpointCard } = load("lib/server/youtube-viewpoint.ts", { "@/lib/youtube-process/stages": stages });
  const card = (plan) => viewpointCard({ plan }, () => "", 60, "유입형");
  assert.match(card({ body: "재료", flow: "### 서론: 이유" }), /plan\.flow는 담당 PD가 기획안에 적은 목차입니다\. 3번 칸의 논점 차례는 이 차례에서 시작합니다/);
  assert.doesNotMatch(card({ body: "재료" }), /목차/);
});
