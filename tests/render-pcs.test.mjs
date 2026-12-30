import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as zod from "zod";
import * as myinLocal from "../lib/myin-local.ts";
import { placeInLine } from "../lib/myin-voice-queue.ts";

const { movePinned, pinnedElsewhere } = myinLocal;

// 렌더 PC 여러 대 (owner decision 2026-10-27, set up 2026-11-08): the OS gives each video to one render PC by itself, the video stays
// with the PC holding its work folder, and a PC that went away hands its videos on.
test("a video waits for its render PC and moves on only when that PC has been off and its voice is in the OS", () => {
  assert.equal(pinnedElsewhere({}, "mini-2"), false, "a video no PC holds yet goes to any PC");
  assert.equal(pinnedElsewhere({ pc: "mini-2" }, "mini-2"), false);
  assert.equal(pinnedElsewhere({ pc: "mini-2" }, "air-1"), true);
  assert.equal(pinnedElsewhere({ pc: "mini-2" }, undefined), true, "a worker without a name takes only videos no PC holds");
  const voiced = { words: { voice: { path: "x" } } };
  for (const stage of ["words_pending", "cta_pending", "prep_pending", "clips_pending", "final_pending"]) assert.equal(movePinned(stage, voiced, false), "wait", stage);
  assert.equal(movePinned("prep_pending", voiced, true), "take", "the next PC rebuilds stage 1 from the OS and prepares");
  assert.equal(movePinned("cta_pending", voiced, true), "take");
  assert.equal(movePinned("clips_pending", voiced, true), "prepare_again", "drafts need the ④ files the gone PC made");
  assert.equal(movePinned("final_pending", voiced, true), "prepare_again");
  assert.equal(movePinned("prep_pending", { words: {} }, true), "wait", "no voice in the OS: nothing to rebuild from");
  assert.equal(movePinned("words_pending", {}, true), "take", "the voice stage starts from the script");
});

async function loadRenderPc(objects) {
  const compiled = { exports: {} };
  const source = await readFile(new URL("../lib/server/youtube-render-pc.ts", import.meta.url), "utf8");
  const storage = {
    async upload(path, blob) { objects.set(path, JSON.parse(await blob.text())); return { error: null }; },
    async download(path) { return objects.has(path) ? { data: new Blob([JSON.stringify(objects.get(path))]), error: null } : { data: null, error: { message: "missing" } }; },
    async list(prefix) { return { data: [...objects.keys()].filter((key) => key.startsWith(`${prefix}/`)).map((key) => ({ name: key.slice(prefix.length + 1) })), error: null }; },
  };
  const query = { select: () => query, eq: () => query, in: () => query, is: () => query, order: () => query, limit: () => query, then: (resolve) => resolve({ data: [] }) };
  const modules = { zod, "@/lib/http": { ApiError: class extends Error {} }, "@/lib/supabase/server": { createServiceSupabase: () => ({ storage: { from: () => storage }, from: () => query }) },
    "./render-engine": { engineBundleSaved: async () => true }, "./youtube-render-run": { YOUTUBE_RENDER_RUN_KIND: "render" },
    "./youtube-voice-run": { YOUTUBE_VOICE_RUN_KIND: "voice", YOUTUBE_VOICE_TIMING_BUCKET: "timing" } };
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { module: compiled, exports: compiled.exports, Blob, require: (name) => { assert.ok(name in modules, name); return modules[name]; } });
  return compiled.exports;
}
const beat = (pc, engine) => ({ action: "heartbeat", diskFreeGb: 200, memUsedGb: 4, memTotalGb: 16, job: null, engine, ...(pc ? { pc } : {}) });
const signal = (engine, minutesAgo) => ({ diskFreeGb: 200, memUsedGb: 4, memTotalGb: 16, job: null, engine, at: new Date(Date.now() - minutesAgo * 60_000).toISOString() });

test("each render PC reports in its own file, and a PC with another engine takes no work", async () => {
  const objects = new Map([["render-pc/status.json", signal("c".repeat(16), 0)]]);
  const pc = await loadRenderPc(objects);
  const a = "a".repeat(16), b = "b".repeat(16);
  assert.equal(await pc.renderPcEngine(), "c".repeat(16), "one PC without a name keeps working as before");
  assert.deepEqual({ ...await pc.saveRenderPcSignal(beat("mini-office", a)) }, { ok: true, acceptsWork: true, engineBundle: true });
  assert.equal(await pc.renderPcEngine(), a, "once a PC reports a name, the old single file is no longer read");
  await pc.saveRenderPcSignal(beat("mini-2", a));
  const odd = await pc.saveRenderPcSignal(beat("air-1", b));
  assert.equal(odd.acceptsWork, false);
  assert.equal(odd.engineHeld, true);
  assert.equal(await pc.renderPcEngine(), a, "staff PCs match the engine most render PCs run");
  // A PC that joins on another engine never holds the one already at work, even one to one (whatever the hashes' order).
  const longAgo = new Date(Date.now() - 3 * 86_400_000).toISOString();
  const joins = new Map([["render-pc/pcs/mini-office.json", { ...signal(b, 0), since: longAgo }]]);
  const fresh = await loadRenderPc(joins);
  assert.equal((await fresh.saveRenderPcSignal(beat("air-2", a))).engineHeld, true, "the newcomer waits, though its hash sorts first");
  assert.equal((await fresh.saveRenderPcSignal(beat("mini-office", b))).acceptsWork, true);
  assert.equal(joins.get("render-pc/pcs/mini-office.json").since, longAgo, "kept while the engine stays");
  objects.set("render-pc/pcs/mini-2.json", signal(a, 31));
  assert.equal(await pc.renderPcGone("mini-2"), true, "off for more than half an hour");
  assert.equal(await pc.renderPcGone("mini-office"), false);
  assert.equal(await pc.renderPcGone("never-seen"), true);
  const status = await pc.readRenderPcStatus();
  assert.equal(status.state, "online");
  assert.deepEqual(JSON.parse(JSON.stringify(status.pcs.map(({ name, state, engineDifferent }) => [name, state, engineDifferent]))),
    [["air-1", "online", true], ["mini-2", "offline", false], ["mini-office", "online", false]]);
  assert.equal(pc.renderPcSignalSchema.safeParse(beat("../status", a)).success, false, "a name is never a path");
  // 진행률 (요청 2026-12-29): what is really finished and the voices the PC takes come with the heartbeat; a PC gone quiet tells nothing.
  const job = { runId: "11111111-1111-4111-8111-111111111111", step: "narration", unit: "문단", done: 12, total: 34, left: 8.5 }, can = { broll: true };
  assert.equal(pc.renderPcSignalSchema.safeParse({ ...beat("mini-office", a), job, can }).success, true);
  await pc.saveRenderPcSignal({ ...beat("mini-office", a), job, can });
  const plain = (value) => JSON.parse(JSON.stringify(value));
  assert.deepEqual(plain(await pc.computerJob({ pc: "mini-office" })), job);
  assert.deepEqual(plain((await pc.renderPcJobs()).find((one) => one.name === "mini-office").can), can);
  assert.equal(await pc.computerJob({ pc: "mini-2" }), null, "off");
  await pc.saveRenderPcSignal(beat("mini-office", a));
  const idle = objects.get("render-pc/pcs/mini-office.json"); assert.equal(idle.idleSince, idle.at, "it has just finished");
  objects.set("render-pc/pcs/mini-office.json", { ...idle, idleSince: longAgo }); await pc.saveRenderPcSignal(beat("mini-office", a));
  assert.equal(objects.get("render-pc/pcs/mini-office.json").idleSince, longAgo, "idle all along");
  assert.equal(await pc.computerJob({ pc: "../status" }), null, "a name is never a path");
});

test("claims carry the PC's name, the run keeps it, and a PC without the folder prepares again", async () => {
  const read = (file) => readFile(new URL(`../${file}`, import.meta.url), "utf8");
  const [run, media, worker, panel] = await Promise.all([read("lib/server/myin-run.ts"), read("app/api/v1/content/youtube-automation/media/route.ts"),
    read("tools/youtube-media-worker.mjs"), read("components/myin-v13-panel.tsx")]);
  const section = (from, to) => { const start = run.indexOf(from); assert.ok(start >= 0, from); return run.slice(start, run.indexOf(to, start)); };
  assert.match(section("async function claim(", "async function prepareAgain"), /if \(pc\) \{ if \(pc\.name\) next\.pc = pc\.name; else delete next\.pc; \}/);
  for (const [fn, end] of [["claimMyinWords", "async function leased"], ["claimMyinCta", "export async function completeMyinCta"]])
    assert.match(section(`export async function ${fn}`, end), /\{ name: pc \}\)/, fn);
  for (const [fn, end] of [["claimMyinPrep", "/** Render PC: the preview ran."], ["claimMyinClips", "export async function completeMyinClips"], ["claimMyinFinal", "export async function completeMyinFinal"]])
    assert.match(section(`export async function ${fn}`, end), /owner \? undefined : \{ name: pc \}\)/, `${fn}: a member's own computer is never pinned`);
  assert.match(section("export async function claimMyinPrep", "/** Render PC: the preview ran."), /owner \? \{ seed: await localSeed\(service, run\) \} : await seedFor\(service, run\)/);
  assert.match(section("export async function claimMyinCta", "export async function completeMyinCta"), /\.\.\.await seedFor\(service, run\)/);
  assert.doesNotMatch(section("export async function claimMyinClips", "export async function completeMyinClips"), /seedFor/, "drafts are never drawn from a rebuilt folder without ④ files");
  assert.match(section("async function prepareAgain", "async function failed"), /delete next\.pc;/);
  assert.match(run, /run\.layout \|\| run\.resumeFinal \? "final_pending" : "prep_ready";\n  delete next\.resumeFinal;/, "a full video already asked for starts after ④ on the next PC");
  assert.match(section("export async function failMyinStage", "/**"), /input\.code === "MYIN_WORK_MISSING" && !localOwner\(run\) && run\.words\?\.voice/);
  assert.equal((media.match(/short: z\.literal\(true\)\.optional\(\), (broll: z\.literal\(true\)\.optional\(\), )?(basic: z\.literal\(true\)\.optional\(\), )?(r16: z\.literal\(true\)\.optional\(\), )?(screen: z\.literal\(true\)\.optional\(\), )?(inserts: z\.literal\(true\)\.optional\(\), )?pc(, stills: z\.literal\(true\)\.optional\(\))? \}\)\.strict\(\)/g) ?? []).length, 6, "every v13 render-PC claim takes the name");
  assert.equal((worker.match(/\.\.\.shortClaim, (\.\.\.broll(Voice)?Claim, )?(\.\.\.basicClaim, )?(\.\.\.r16Claim, )?(\.\.\.screenClaim, )?(\.\.\.insertClaim, )?(\.\.\.s3Claim\(\), )?\.\.\.pcField/g) ?? []).length, 6, "the worker sends its name on every v13 claim");
  // B-roll 에세이형: voice and drawing claims say `broll` from a PC with the clip warehouse; the 구독 대사 claim does not (no CTA).
  assert.equal((media.match(/broll: z\.literal\(true\)\.optional\(\)/g) ?? []).length, 5);
  assert.equal((worker.match(/\.\.\.brollClaim/g) ?? []).length, 4);
  assert.match(worker, /action: "myin_claim", .*\.\.\.brollVoiceClaim, \.\.\.basicClaim, \.\.\.r16Claim, \.\.\.screenClaim, \.\.\.s3Claim\(\), \.\.\.pcField/, "voicing a B-roll run also needs its own voice id");
  assert.match(worker, /\.\.\.\(engine\(\) \? \{ engine: engine\(\) \} : \{\}\), \.\.\.pcField, \.\.\.\(local \? \{ voice: localVoice\(\) \} : \{ cancels: true, can: \{ \.\.\.shortClaim, \.\.\.brollVoiceClaim, \.\.\.basicClaim, \.\.\.r16Claim, \.\.\.screenClaim, \.\.\.s3Claim\(\) \} \}\) \}\)/, "and on its heartbeat");
  assert.match(worker, /const worked = held \? false : await/, "a held PC takes no work");
  assert.match(worker, /export async function processMyinCta\(\) \{[\s\S]*?if \(job\.seed\) await myinRebuild\(job\.runId, job\.seed, job\.layout\);[\s\S]*?myinDirs\(job\.runId\)/);
  assert.match(worker, /copyEngine\(layout === "short" \? myinPkgShort : myinPkg, work\)/, "a moved 숏폼 is rebuilt from the vertical engine");
  assert.match(panel, /run\.pc \? `영상 만드는 컴퓨터\(\$\{run\.pc\}\)`/, "the screen says which PC has the video");
});

// 빠른 PC 먼저 (대표 2026-11-28): a video no PC holds yet waits a little for a faster render PC that is on and idle.
test("a slower PC gives a new video to a faster idle PC, but never waits for one that is busy, away or held", async () => {
  const a = "a".repeat(16), order = ["fast", "mid", "slow"];
  const at = (seconds) => new Date(Date.now() - seconds * 1000).toISOString();
  const pcs = (fast) => new Map([["render-pc/pcs/fast.json", { ...signal(a, 0), ...fast }], ["render-pc/pcs/mid.json", signal(a, 0)], ["render-pc/pcs/slow.json", signal(a, 0)]]);
  const idle = await loadRenderPc(pcs({}));
  assert.equal(await idle.fasterPcIdle("slow", order), true);
  assert.equal(await idle.fasterPcIdle("mid", order), true);
  assert.equal(await idle.fasterPcIdle("fast", order), false, "the fastest PC never waits");
  assert.equal(await idle.fasterPcIdle("other", order), false, "a PC not in the order takes work as before");
  assert.equal(await idle.fasterPcIdle("slow", []), false, "no order set: nothing changes");
  assert.equal(await (await loadRenderPc(pcs({ job: { step: "drawing" } }))).fasterPcIdle("mid", order), false, "busy");
  assert.equal(await (await loadRenderPc(pcs({ at: at(120) }))).fasterPcIdle("mid", order), false, "not heard from for two minutes");
  assert.equal(await (await loadRenderPc(pcs({ diskFreeGb: 10 }))).fasterPcIdle("mid", order), false, "low disk takes no work");
  const held = new Map([...pcs({ engine: "b".repeat(16) })]);
  assert.equal(await (await loadRenderPc(held)).fasterPcIdle("mid", order), false, "a PC on another engine takes no work");
  const run = await readFile(new URL("../lib/server/myin-run.ts", import.meta.url), "utf8");
  assert.match(run, /if \(pc\?\.name && !run\.pc && Date\.now\(\) - Date\.parse\(candidate\.updated_at\) < FASTER_PC_WAIT_MS && await \(faster \?\?= fasterPcIdle\(pc\.name\)\)\) continue;/);
});

// ── 노는 컴퓨터가 대신 (대표 2026-12-30) ──
const VOICED = { words: { voice: { path: "x" }, folder: true } };

test("a busy PC's video goes to an idle one only where the next PC can make the folder and little is lost", () => {
  const moves = (stage, run = VOICED) => movePinned(stage, run, false, true);
  assert.equal(moves("cta_pending"), "take");
  assert.equal(moves("prep_pending"), "take");
  assert.equal(moves("clips_pending"), "prepare_again");
  assert.equal(moves("words_pending"), "wait", "a voice is paid and its sentences stay on its PC");
  assert.equal(moves("final_pending"), "wait");
  assert.equal(moves("prep_pending", { words: { voice: { path: "x" } } }), "wait", "stage 1 left no folder files (an older worker)");
  assert.equal(moves("prep_pending", { words: { folder: true } }), "wait", "no voice in the OS");
  assert.equal(moves("prep_pending", { ...VOICED, renderer: "r16" }), "take");
  assert.equal(moves("prep_pending", { ...VOICED, renderer: "r16", clipsReview: {} }), "wait", "④ takes the video its PC already drew");
  assert.equal(moves("prep_pending", { ...VOICED, renderer: "broll", clipsReview: {} }), "take");
  assert.equal(moves("clips_pending", { ...VOICED, prepared: { misses: ["못 찾음"] } }), "wait", "a person let these lines through once");
});

/** The OS's own claim and queue card, run on made-up videos and PCs. */
async function loadClaims({ rows, pcs, gone = false }) {
  const source = await readFile(new URL("../lib/server/myin-run.ts", import.meta.url), "utf8");
  const part = (from, to) => { const start = source.indexOf(from); assert.ok(start >= 0, from); return source.slice(start, source.indexOf(to, start)); };
  const code = [part("/** The steps a render PC makes", "/** The step at work:"), part("/** A render PC's claim (`pc`", "/** ④'s 우리 이미지"), part("const fits = ", "/** 음성도 내 컴퓨터에서: a longform's voice")].join("\n");
  const service = { from: () => {
    const want = []; const q = { select: () => q, order: () => q, limit: () => q, is: () => q, maybeSingle: async () => ({ data: { title: "다른 영상" } }),
      eq: (key, value) => { want.push((row) => ({ stage: row.stage, status: row.status, "metadata->>pc": row.metadata.pc })[key] === value || !["stage", "status", "metadata->>pc"].includes(key)); return q; },
      in: (key, values) => { want.push((row) => values.includes(row[key])); return q; },
      then: (resolve) => resolve({ data: rows.filter((row) => want.every((ok) => ok(row))) }) };
    return q;
  } };
  const context = { ...myinLocal, placeInLine, exports: {}, randomUUID: () => "11111111-1111-4111-8111-111111111111", MYIN_RUN_KIND: "run", console, Date, Map, Boolean, Promise, Math, JSON,
    parse: (row) => structuredClone(row.metadata), renderPcGone: async () => gone, fasterPcIdle: async () => false, renderPcJobs: async () => pcs, leftOf: async () => ({ left: 30, passed: 5 }), stageMinutes: async () => 3,
    save: async (_, row, status, stage, metadata) => Object.assign(row, { status, stage, metadata }) };
  runInNewContext(`${ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText}\nexports.claim = claim; exports.voiceQueue = voiceQueue; exports.draws = draws;`, context);
  return { service, ...context.exports };
}
const ALL = { short: true, broll: true, basic: true, r16: true, screen: true, s3: true };
const ago = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString();
const video = (id, stage, run = {}, waited = 3) => ({ id, stage, status: "backlog", created_at: ago(60), updated_at: ago(waited), metadata: { sourceId: `${id}-source`, attempts: 0, pc: "a", ...VOICED, ...run } });
const fleet = (own = {}) => [{ name: "a", job: { runId: "other", step: "drawing" }, can: ALL }, { name: "b", job: null, can: ALL, idleSince: ago(10), ...own }];
const ask = async (rows, stage, { pcs = fleet(), gone } = {}) => { const os = await loadClaims({ rows, pcs, gone }); return os.claim(os.service, stage, 1_000, () => true, undefined, undefined, { name: "b" }); };

test("an idle PC takes a busy PC's waiting video, and the voice's own PC is remembered", async () => {
  const row = video("v", "prep_pending");
  const got = await ask([row], "prep_pending");
  assert.deepEqual([got?.run.pc, got?.run.voicePc], ["b", "a"]);
  const clips = video("v", "clips_pending");
  assert.equal(await ask([clips], "clips_pending"), null, "prepared on this PC first");
  assert.deepEqual([clips.stage, clips.status, clips.metadata.pc, clips.metadata.voicePc], ["prep_pending", "backlog", undefined, "a"]);
  const back = { ...clips }; back.metadata = { ...clips.metadata };
  const again = await loadClaims({ rows: [back], pcs: fleet() });
  assert.equal((await again.claim(again.service, "prep_pending", 1_000, () => true, undefined, undefined, { name: "a" })).run.voicePc, undefined, "back with the PC that voiced it");
});

test("it stays when its PC may soon be free, is not on another video, or the asking PC has its own work or cannot make it", async () => {
  const stays = async (why, row, more) => assert.equal(await ask([row, ...(more?.rows ?? [])], row.stage, more), null, why);
  await stays("waited under two minutes", video("v", "prep_pending", {}, 1));
  await stays("its PC is idle", video("v", "prep_pending"), { pcs: [{ name: "a", job: null, can: ALL }, fleet()[1]] });
  await stays("its PC still reports this very video", video("v", "prep_pending"), { pcs: [{ name: "a", job: { runId: "v", step: "upload" }, can: ALL }, fleet()[1]] });
  await stays("the asking PC's own full video waits", video("v", "prep_pending"), { rows: [video("mine", "final_pending", { pc: "b" })] });
  await stays("this PC has no r16", video("v", "prep_pending", { renderer: "r16" }), { pcs: fleet({ can: { short: true } }) });
  await stays("구독 대사 in a voice this PC does not have", video("v", "prep_pending", { voiceStyle: "m2", clipsReview: {}, cta: [{ index: 0 }] }), { pcs: fleet({ can: { short: true } }) });
  const drafts = await ask([video("v", "prep_pending", { voiceStyle: "m2" })], "prep_pending", { pcs: fleet({ can: { short: true } }) });
  assert.equal(drafts?.run.pc, "b", "without 구독 대사 to read, any PC draws it");
  const row = video("v", "words_pending");
  assert.equal(await ask([row], "words_pending"), null); assert.equal(row.metadata.pc, "a");
});

test("a voice fix goes to the PC with the sentences, and the video is prepared there before anything is drawn from it", async () => {
  const run = await readFile(new URL("../lib/server/myin-run.ts", import.meta.url), "utf8");
  assert.match(run, /\.\.\.\(patch && !run\.voicePc \? \{ voicePatch: true as const \} : \{\}\), \.\.\.\(run\.voicePc \? \{ pc: run\.voicePc \} : \{\}\)/);
  assert.equal((run.match(/const pc = (run|latest)\?\.(run\.)?voicePc \?\? (run|latest)\?\.(run\.)?pc;/g) ?? []).length, 2, "a 숏폼 cut from its voice");
  const full = video("v", "final_pending", { pc: "b", prepared: { misses: [], pc: "a" } });
  assert.equal(await ask([full], "final_pending"), null);
  assert.deepEqual([full.stage, full.metadata.pc, full.metadata.resumeFinal], ["prep_pending", "b", true]);
  assert.equal((await ask([video("v", "final_pending", { pc: "b", prepared: { misses: [], pc: "b" } })], "final_pending")).run.pc, "b");
});

test("the queue card counts the idle PC that will take the video, and only then", async () => {
  const card = async (row, pcs = fleet()) => { const other = { ...video("other", "clips_pending"), status: "in_progress" }, os = await loadClaims({ rows: [row, other], pcs }); return JSON.parse(JSON.stringify(await os.voiceQueue(os.service, row))); };
  assert.deepEqual(await card(video("v", "prep_pending", {}, 0.5)), { pcOn: true, ahead: 0, minutes: 2, now: null }, "after its two minutes, not after the other video");
  const busy = (await card(video("v", "final_pending", {}, 0.5)));
  assert.deepEqual([busy.ahead, busy.now?.stage], [1, "clips_pending"], "a full video waits for its own PC");
  assert.equal((await card(video("v", "prep_pending", { renderer: "r16" }, 0.5), fleet({ can: { short: true } }))).ahead, 1, "a PC that cannot make it is not counted");
  assert.equal((await card(video("v", "prep_pending", {}, 6))).ahead, 1, "the idle PC let it wait past its turn: it is not promised");
});

/** 앞 음성이 있는 컴퓨터가 맡기: the OS's own choice of the PC for a remade video's voice, on made-up earlier voices. */
async function voiceHomeOf(donors, run = {}, pcs = [{ name: "a", takes: true, can: ALL }, { name: "b", takes: true, can: ALL }]) {
  const source = await readFile(new URL("../lib/server/myin-run.ts", import.meta.url), "utf8");
  const part = (from, to) => { const start = source.indexOf(from); assert.ok(start >= 0, from); return source.slice(start, source.indexOf(to, start)); };
  const code = [part("const voicePcOf = ", "/** A voice that waited this long"), part("const fits = ", "/** 음성도 내 컴퓨터에서: a longform's voice")].join("\n");
  const context = { exports: {}, Boolean, Set, Date, DRAMA: "drama-3", renderPcJobs: async () => pcs, runTempo: async () => "1.1", voiceDonors: async () => donors.map((metadata) => ({ metadata })) };
  runInNewContext(`${ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText}\nexports.home = voiceHomePc;`, context);
  return context.exports.home({}, { sourceId: "v", paragraphs: said("one", "two"), ...run });
}
const said = (...texts) => texts.map((textHash) => ({ textHash }));

test("a remade video's voice goes to the PC that holds its earlier voice, so only changed paragraphs are made and paid for", async () => {
  const earlier = { pc: "a", paragraphs: said("one", "old") };
  assert.equal(await voiceHomeOf([earlier]), "a");
  assert.equal(await voiceHomeOf([{ ...earlier, pc: "b", voicePc: "a" }]), "a", "drawn elsewhere, its sentences stayed where it was voiced");
  assert.equal(await voiceHomeOf([{ pc: "b", paragraphs: said("else") }, earlier]), "a", "the newest shares no paragraph");
  assert.equal(await voiceHomeOf([]), undefined, "a first voice goes to any PC");
  assert.equal(await voiceHomeOf([earlier], {}, [{ name: "b", takes: true, can: ALL }]), undefined, "that PC is off: another one makes it now");
  assert.equal(await voiceHomeOf([earlier], {}, [{ name: "a", takes: false, can: ALL }]), undefined, "low on disk, it takes no work");
  assert.equal(await voiceHomeOf([earlier], { renderer: "r16" }, [{ name: "a", takes: true, can: { short: true } }]), undefined, "it cannot voice this format");
  assert.equal(await voiceHomeOf([earlier], { voiceModel: "s3-pro" }, [{ name: "a", takes: true, can: { ...ALL, s3: false } }]), undefined, "its worker cannot name S3 Pro to Fish");
  assert.equal(await voiceHomeOf([{ ...earlier, localVoice: { by: "m" } }]), undefined, "voiced on a member's own computer");
  assert.equal(await voiceHomeOf([earlier], { localVoice: { by: "m" } }), undefined, "this one is voiced there");
  // Pinned before anyone takes it: an idle PC leaves it alone while that PC is on, and takes it once that PC has been gone.
  const waiting = () => video("v", "words_pending", { words: undefined, voiceOn: undefined });
  assert.equal(await ask([waiting()], "words_pending"), null);
  assert.equal((await ask([waiting()], "words_pending", { gone: true }))?.run.pc, "b");
  const os = await loadClaims({ rows: [waiting()], pcs: fleet() });
  assert.equal((await os.voiceQueue(os.service, waiting())).kept, true, "the card says why it waits while another PC is idle");
  const run = await readFile(new URL("../lib/server/myin-run.ts", import.meta.url), "utf8");
  assert.match(run, /if \(homePc\) run\.pc = homePc;\n  const \{ data, error \} = await actor\.supabase\.from\("os_records"\)\.insert/);
});
