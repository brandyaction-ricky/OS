import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("영상 목소리 「밝은 B-roll 목소리」 (owner 2026-12-07, draft C): every longform format may pick it, carried into the voice input", async () => {
  const { ypVoiceStyle } = await import("../lib/youtube-process/stages.ts");
  // 통일판 (owner 2026-12-13): every longform format reads in m2, whatever an older 기획안 picked — B-roll in 담백판 (owner 2026-12-21)
  for (const format of ["pulling", "key", "keypulling", "broll"]) for (const voiceStyle of [undefined, "base", "bright", "l2", "m2"]) assert.equal(ypVoiceStyle({ format, voiceStyle }), ({ broll: "plain", pulling: "plain105" })[format] ?? "m2", format);
  assert.equal(ypVoiceStyle(null), "m2");
  // 관점형 in 담백판 at 1.05 (owner 2026-12-23), on either engine; 베마이 관점형 and 최신정보형 with it; the old 강의형 stays in 통일판
  for (const [pullStyle, engine, want] of [["view", undefined, "plain105"], ["view", "r16", "plain105"], ["news", "r16", "plain105"], ["basic", undefined, "plain105"], ["lecture", undefined, "m2"]]) assert.equal(ypVoiceStyle({ format: "pulling", pullStyle, engine }), want, pullStyle);
  // 베이직한 생각 (its card's 롱폼 기본 형식 is broll) stays at 1.0 in 관점형 too (owner 2026-12-23)
  assert.equal(ypVoiceStyle({ format: "pulling", pullStyle: "view" }, "broll"), "plain");
  assert.equal(ypVoiceStyle({ format: "broll" }, "broll"), "plain");
  assert.match(read("lib/server/youtube-automation-input.ts"), /v1AutomationInput\(state, channel \? \(await readChannelStyles\(\)\)/);
  const ai = read("lib/server/youtube-process-ai.ts");
  assert.match(ai, /digest\(\["yp-v1-voice", stages\.project\.id, digest\(markdown\), \.\.\.\(style \? \[style\] : \[\]\), \.\.\.\(r16 \? \["r16"\] : \[\]\)\]\)/, "unset keeps every existing key");
  assert.match(ai, /inputKey: ready \? voiceKey\(voiceStyle\) : null/, "a start after a switch makes a new voice");
});

// 2026-12-24: 관점형 got another voice (담백판 1.05), and every video voiced before it said 「원고가 바뀌었어요」 and could not go on.
test("a voice already made goes on when its format gets another voice; a changed 원고 or another engine still asks for a new one", async () => {
  const { default: ts } = await import("typescript"), vm = await import("node:vm"), { createHash } = await import("node:crypto");
  const { ypVoiceStyle } = await import("../lib/youtube-process/stages.ts"), { myinRunMatchesScript } = await import("../lib/myin-script.ts");
  const cut = (source, from) => { const at = source.indexOf(from); assert.ok(at >= 0, from); return source.slice(at, source.indexOf("\n}\n", at) + 3); };
  const ai = read("lib/server/youtube-process-ai.ts"), run = read("lib/server/myin-run.ts"), sha = (value) => createHash("sha256").update(value).digest("hex");
  class ApiError extends Error { constructor(status, code, message) { super(message); this.code = code; } }
  let video;
  const world = vm.createContext({ ApiError, sha, myinRunMatchesScript, ypVoiceStyle, digest: (value) => sha(JSON.stringify(value)),
    v1Stages: () => ({ project: { id: "v", yp: { topic: { type: "long" }, stage: "review" } }, outline: { id: "o", data: { script: video.script } }, plan: { data: video.plan }, make: {} }),
    v1Title: () => "제목", v1ThumbCopy: () => "", narrationFromMarkdown: (text) => text, newsVoiceMarkdown: (text) => text, newsJobInserts: () => [], ypViewFamily: () => false,
    ypPullStyle: (plan) => plan.pullStyle, ypFormat: (plan) => plan.format, ypR16: (plan) => plan.engine === "r16",
    currentInput: async () => { const { plan, ...input } = world.v1AutomationInput({ records: [{ id: "o", version: 1 }] }); const text = { markdown: video.script, spoken: [video.script], subtitles: "" }; return { ...input, inputKey: plan.inputKey, ...text, asSaved: text }; } });
  vm.runInContext(ts.transpileModule([cut(ai, "export function v1AutomationInput").replace("export ", ""), cut(run, "async function assertCurrent"), cut(run, "async function runNow")].join("\n"),
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText, world);
  const voiced = (voiceStyle, renderer, script = "원고", layout) => ({ sourceId: "v", voiceStyle, renderer, layout, scriptMarkdownHash: sha(script), paragraphs: [{ textHash: sha(script) }],
    inputKey: sha(JSON.stringify(["yp-v1-voice", "v", sha(JSON.stringify(script)), ...(voiceStyle ? [voiceStyle] : []), ...(renderer === "r16" ? ["r16"] : [])])) });
  const now = async (plan, made, script = "원고") => { video = { plan, script }; return JSON.parse(JSON.stringify(await world.runNow(null, made))); };
  const view = { format: "pulling", pullStyle: "view", engine: "r16" }, goesOn = { scriptChanged: false, newVoice: true }, stale = { scriptChanged: true };
  assert.deepEqual(await now(view, voiced("m2", "r16")), goesOn, "voiced in 통일판 before the switch");
  assert.deepEqual(await now(view, voiced("plain105", "r16")), { scriptChanged: false }, "voiced after it: no other voice to offer");
  assert.deepEqual(await now({ format: "pulling", pullStyle: "basic" }, voiced("m2", "basic")), goesOn);
  assert.deepEqual(await now({ format: "broll" }, voiced(undefined, "broll")), goesOn, "made before voices had a name");
  assert.deepEqual(await now(view, voiced("m2", "r16"), "고친 원고"), stale, "a changed 원고");
  assert.deepEqual(await now({ format: "broll" }, voiced("m2", "r16")), stale, "a changed format, drawn by another engine");
  assert.deepEqual(await now({ ...view, engine: undefined }, voiced("m2", "r16")), stale, "the other 관점형 engine");
});

test("the screen offers the new voice as its own button, asks its price first, and keeps the music list after the video is made", () => {
  const panel = read("components/myin-v13-panel.tsx");
  assert.match(panel, /const anew = !run \|\| Boolean\(run\.scriptChanged \|\| run\.newVoice\);/, "a voice stopped before it was made starts again in the new voice, so its price is asked too");
  assert.match(panel, /if \(anew && !\(together \? await askStart/);
  assert.match(panel, /run\?\.newVoice && run\.words && !pending \? [\s\S]{0,600}새 목소리로 다시 만들기[\s\S]{0,120}<CostTag kind="paid" amount=\{startAmount\}/);
  assert.match(panel, /run\.stage === "final_ready" && run\.final\) \{[\s\S]{0,1800}<SettledNotes notes=\{run\.prepared\?\.notes\} \/>/);
});

test("the OS keeps the style on the run, hands it only to a render PC with the B-roll model and never lends a voice across styles", () => {
  const run = read("lib/server/myin-run.ts");
  assert.match(run, /voiceStyle: z\.enum\(\["bright", "m2", "l2", "calm", "plain", "plain105", "plain12"\]\)\.optional\(\),/);
  assert.match(run, /\.\.\.\(input\.voiceStyle \? \{ voiceStyle: input\.voiceStyle \} : \{\}\),/);
  assert.match(run, /const brollModel = \(run: Pick<MyinRun, "renderer" \| "voiceStyle">\) => run\.renderer === "broll" \|\| Boolean\(run\.voiceStyle\);/);
  assert.match(run, /"words_pending", wordsLeaseMs, \(run\) => voices\(\{ short, broll, basic, r16, screen, s3: s3 \|\| Boolean\(owner\) \}\)\(run\) && voiceFilter\(owner\)\(run\)/);
  assert.match(run, /fits\(Boolean\(can\.short\)\)\(run\) && \(can\.broll \|\| !brollModel\(run\)\)\s+&& \(can\.basic \|\| run\.renderer !== "basic"\) && \(can\.r16 \|\| run\.renderer !== "r16"\) && \(can\.screen \|\| !onScreens\(run\)\) && \(can\.s3 \|\| run\.voiceModel === DRAMA\);/);
  assert.match(run, /\.\.\.\(run\.voiceStyle \? \{ voiceStyle: run\.voiceStyle \} : \{\}\), \.\.\.\(dictionary\?\.exists/);
  assert.match(run, /\(m\.voiceStyle \?\? null\) === \(like\.voiceStyle \?\? null\) && Boolean\(m\.voiceDirs\) === Boolean\(like\.voiceDirs\)\);/);
  assert.match(run, /\.\.\.\(!brollModel\(input\) && !input\.renderer && await voiceHere\(/, "never given to a member's computer at the start");
  assert.match(run, /if \(brollModel\(run\) \|\| run\.renderer\) throw new ApiError\(409, "MYIN_LOCAL_VOICE_BROLL"/, "nor moved there later");
});

test("the render PC reads brightly in the B-roll model at the pulling pace, and later takes keep the style", async () => {
  Object.assign(process.env, { BROLL_FISH_VOICE_ID: "test-model", BROLL_VOICE_EQ: "volume=0.8" });
  const worker = await import(`../tools/youtube-media-worker.mjs?voice-style=${Date.now()}`);
  const { bright, broll } = worker.VOICE_STYLES;
  assert.equal(bright.VOICE_DIRECTION, "[밝고 또렷하게, 친근하게 설명하듯, 적당히 힘 있게]");
  assert.equal(bright.VOICE_TEMP, "0.6");
  assert.deepEqual([bright.FISH_VOICE_ID, bright.VOICE_REF, bright.VOICE_EQ], ["test-model", "1", "volume=0.8"]);
  assert.equal(bright.SENT_GAP_MIN, undefined, "pulling sentence gaps");
  assert.equal(bright.VOICE_PARA_GAP, undefined, "낭독 D paragraph gap stays");
  assert.equal(broll.SENT_GAP_MIN, "0.8");
  assert.equal(worker.jobVoiceStyle({ voiceStyle: "bright", voiceTempo: "1.1" }), "bright");
  assert.equal(worker.jobVoiceStyle({ renderer: "broll" }), "broll", "an existing B-roll project keeps its calm voice");
  assert.equal(worker.jobVoiceStyle({ renderer: "broll", voiceStyle: "bright" }), "broll-bright");
  // a short format reads in its own livelier voice (12-09: the B-roll calm read was 5.0 syl/s, the 1M+ references 5.5–7)
  assert.equal(worker.jobVoiceStyle({ renderer: "web", shortFormat: "letterbox" }), "short-letterbox");
  assert.equal(worker.jobVoiceStyle({ renderer: "web", shortFormat: "classic", voiceStyle: "bright" }), "bright", "classic keeps the run's style");
  assert.deepEqual([worker.VOICE_STYLES["short-quiz"].VOICE_SPEED, worker.VOICE_STYLES["short-quiz"].SENT_GAP_MIN], ["1.12", "0.12"]);
  const vlog = worker.VOICE_STYLES["short-vlog"];   // 대표 2026-12-18: a public Fish voice the OS sends with the run, so the PC's B-roll model and its mic EQ stay out
  assert.deepEqual([vlog.FISH_VOICE_ID, vlog.VOICE_REF, vlog.VOICE_EQ, vlog.VOICE_SPEED], [undefined, "1", "off", "1.15"]);
  const brollBright = worker.VOICE_STYLES["broll-bright"];
  assert.deepEqual([brollBright.VOICE_DIRECTION, brollBright.VOICE_TEMP], [bright.VOICE_DIRECTION, bright.VOICE_TEMP], "bright tone");
  assert.deepEqual([brollBright.SENT_GAP_MIN, brollBright.VOICE_PARA_GAP], ["0.8", "0.6"], "B-roll pauses (and 1.0: the tempo stays the run's)");
  assert.deepEqual([brollBright.FISH_VOICE_ID, brollBright.VOICE_EQ], ["test-model", "volume=0.8"]);
  assert.equal(broll.VOICE_DIRECTION, "[감정을 가라앉히고, 낮고 조용하게, 담담하게 혼잣말하듯]", "the calm set is unchanged");
  assert.equal(broll.VOICE_TEMP, "0.3");
  assert.equal(worker.jobVoiceStyle({}), "");
  // 유튜브 공통 음성 로직 (owner 2026-12-12): whole paragraph, picked by transcript, nothing stretched — in the B-roll model, at 1.0
  for (const [style, logic, speed, gap] of [["m2", "M2", "1.04", "0.6,0.75"], ["l2", "L2", "0.96", "1.1,1.2"]]) {
    const v = worker.VOICE_STYLES[style];
    assert.equal(v.VOICE_DIRECTION, "[확신에 차서 단호하게, 힘 있고 또렷하게, 상대를 설득하려고 밀어붙이듯, 자신 있게 말하듯]", "통일판 (owner 2026-12-13)");
    assert.deepEqual([v.VOICE_LOGIC, v.VOICE_SPEED, v.VOICE_PARA_GAP, v.VOICE_TEMPO, v.VOICE_TEMP, v.VOICE_TOP_P], [logic, speed, gap, "1", "0.3", "0.45"], style);
    assert.deepEqual([v.FISH_VOICE_ID, v.VOICE_EQ], ["test-model", "volume=0.8"], style);
    assert.equal(worker.jobVoiceStyle({ voiceStyle: style, voiceTempo: "1.1" }), style);
    assert.equal(worker.jobVoiceStyle({ renderer: "broll", voiceStyle: style }), style, "베이직한 생각: B-roll format, L2 voice");
  }
  // 차분판 (owner 2026-12-21, 음성 정본 v17): the 통일판 path and pauses, a calm direction, 1.0
  const calm = worker.VOICE_STYLES.calm;
  assert.deepEqual([calm.VOICE_DIRECTION, calm.VOICE_LOGIC, calm.VOICE_SPEED, calm.VOICE_PARA_GAP, calm.VOICE_TEMPO, calm.VOICE_TEMP, calm.VOICE_TOP_P],
    ["[담담하게, 혼잣말하듯, 낮고 차분하게]", "M2", "1.0", "0.6,0.75", "1", "0.3", "0.45"]);
  assert.deepEqual([calm.FISH_VOICE_ID, calm.VOICE_EQ], ["test-model", "volume=0.8"], "the B-roll model");
  assert.equal(worker.jobVoiceStyle({ renderer: "broll", voiceStyle: "calm" }), "calm", "a voice made in 차분판 keeps it");
  // 담백판 (owner 2026-12-21, sample B at 차분판's 1.0): only the direction differs from 차분판
  const plain = worker.VOICE_STYLES.plain;
  assert.deepEqual({ ...plain, VOICE_DIRECTION: calm.VOICE_DIRECTION }, calm);
  assert.equal(plain.VOICE_DIRECTION, "[할 말은 하는 사람처럼 담백하고 또렷하게, 화내지 않고]");
  assert.equal(worker.jobVoiceStyle({ renderer: "broll", voiceStyle: "plain" }), "plain");
  // 담백판 1.05 (owner 2026-12-23): only the speed differs
  assert.deepEqual(worker.VOICE_STYLES.plain105, { ...plain, VOICE_SPEED: "1.05" });
  assert.equal(worker.jobVoiceStyle({ renderer: "r16", voiceStyle: "plain105", voiceTempo: "1.1" }), "plain105");
  // 숏폼 담백판 1.2 (owner 2026-12-24): the speed and one short gap for every sentence, never 1.25× on top; the format's own voice gives way
  assert.deepEqual(worker.VOICE_STYLES.plain12, { ...plain, VOICE_SPEED: "1.2", VOICE_SENT_GAP: "0.10,0.14" });
  assert.equal(worker.VOICE_STYLES.plain12.VOICE_TEMPO, "1");
  assert.equal(worker.jobVoiceStyle({ renderer: "web", layout: "short", shortFormat: "letterbox", voiceStyle: "plain12" }), "plain12");
  const work = mkdtempSync(path.join(os.tmpdir(), "voice-short-")), tools = path.join(work, "tools");
  for (const d of ["voice_timing", "mindmap_pipeline", "plain_voice/voice_timing"]) mkdirSync(path.join(tools, d), { recursive: true });
  writeFileSync(path.join(tools, "voice_timing", "old.py"), ""); writeFileSync(path.join(tools, "mindmap_pipeline", "stage_voice.py"), "old");
  assert.throws(() => worker.plainShortVoice(work), { code: "MYIN_SHORT_VOICE_MISSING" }, "a package without it never reads in another voice");
  writeFileSync(path.join(tools, "plain_voice", "voice_timing", "voice_logic.py"), ""); writeFileSync(path.join(tools, "plain_voice", "stage_voice.py"), "new");
  worker.plainShortVoice(work); worker.plainShortVoice(work);
  assert.equal(readFileSync(path.join(tools, "mindmap_pipeline", "stage_voice.py"), "utf8"), "new");
  assert.deepEqual(readdirSync(path.join(tools, "voice_timing")), ["voice_logic.py"]);
  const dir = mkdtempSync(path.join(os.tmpdir(), "voice-style-"));
  assert.equal(worker.voiceStyleOf(dir), "");
  writeFileSync(path.join(dir, "voice_style.txt"), "bright");
  assert.equal(worker.voiceStyleOf(dir), "bright");
  writeFileSync(path.join(dir, "voice_style.txt"), "broll-bright");
  assert.equal(worker.voiceStyleOf(dir), "broll-bright");
  writeFileSync(path.join(dir, "voice_style.txt"), "toString");
  assert.equal(worker.voiceStyleOf(dir), "", "only known styles");
  const src = read("tools/youtube-media-worker.mjs");
  assert.match(src, /const styleTag = \(style\) => !style \|\| !brollVoiceTag \? "" : style === "broll" \? brollVoiceTag : `\$\{brollVoiceTag\}-\$\{style\}`;/, "B-roll tags unchanged; a bright voice lends only to the same bright style");
  const ui = read("components/youtube-process-draft.tsx");
  assert.doesNotMatch(ui, /aria-label="영상 목소리"/, "통일판: nothing to pick");
  assert.match(ui, /look && look !== "lecture" \? "영상 목소리는 담백하고 또렷한 말투예요\."/);
  delete process.env.BROLL_FISH_VOICE_ID; delete process.env.BROLL_VOICE_EQ;
});

test("the narrated short formats read in 담백판 1.2; 브이로그 자막, 어두운 사진 명언 and the music-only ones do not", async () => {
  const { WEB_SHORT_FORMAT_KEYS, isPlainVoiceFormat } = await import("../lib/web-short-formats.ts");
  assert.equal(isPlainVoiceFormat(undefined), true, "unset is 기본");
  assert.deepEqual(WEB_SHORT_FORMAT_KEYS.filter(isPlainVoiceFormat), ["classic", "letterbox", "toon", "listcard", "explainer", "quiz"]);
  const ai = read("lib/server/youtube-process-ai.ts");
  assert.match(ai, /!stages\.project\.yp\.recycle && isPlainVoiceFormat\(confirmed\?\.shortFormat\) \? \{ voiceStyle: "plain12" as const \}/, "one cut from a longform keeps that voice");
  assert.match(ai, /digest\(\["yp-v1-short-voice", stages\.project\.id, digest\(confirmed!\.text\), \.\.\.\(stages\.project\.yp\.recycle/, "a short already voiced is still current");
});
