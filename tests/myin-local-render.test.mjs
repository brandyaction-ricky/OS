import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import { localBlocker, localOwner, placeFilter } from "../lib/myin-local.ts";

// 내 컴퓨터로 시안 (owner decision 2026-10-27): ③ drafts sent to a member's own Mac are only theirs; the render PC keeps the rest.
// 직원 요청 2026-11-03: ④ with the full video is placed on its own (localFinish), once the drafts are confirmed.
test("the render PC skips steps sent to a member's computer, and a computer takes only its owner's", () => {
  const mine = { local: { by: "u1" } }, theirs = { local: { by: "u2" } }, pc = {}, confirmed = { local: { by: "u1" }, clipsReview: { by: "x" } };
  const finishMine = { local: { by: "u2" }, localFinish: { by: "u1" }, clipsReview: { by: "x" } };
  assert.equal(localOwner(mine), "u1");
  assert.equal(localOwner(confirmed), undefined, "the ③ place does not carry over to ④");
  assert.equal(localOwner(finishMine), "u1");
  const renderPc = placeFilter(), myMac = placeFilter("u1");
  assert.deepEqual([mine, theirs, pc, confirmed, finishMine].map(renderPc), [false, false, true, true, false]);
  assert.deepEqual([mine, theirs, pc, confirmed, finishMine].map(myMac), [true, false, false, false, true]);
});

// The member's computer has no Fish key or Logan's voice tools: the render PC makes the 구독 대사 lines first, and the computer takes
// ④ only when each line is a file; the full video goes to the same computer, which prepared the folder it is drawn from.
test("④ on a member's computer: the render PC makes the 구독 대사 first, then the computer prepares and makes the video", async () => {
  const run = readFileSync("lib/server/myin-run.ts", "utf8");
  const section = (from, to) => run.slice(run.indexOf(from), run.indexOf(to));
  const begin = section("async function beginPrep", "/** [자료 준비 다시 하기]");
  assert.match(begin, /kept && \(kept\.path \|\| !run\.localFinish\)/, "a line without a file is made again for a member's computer");
  assert.match(begin, /run\.voiceOn && !run\.localFinish \? "ready" as const : "pending" as const/);
  assert.match(run, /claim\(service, "cta_pending", 240_000, \(run\) => !run\.voiceOn\)/,
    "the server's plain Fish request never makes a render-PC voice run's lines");
  assert.match(section("export async function claimMyinCta", "export async function completeMyinCta"), /claim\(service, "cta_pending", WORDS_LEASE_MS, \(run\) => Boolean\(run\.voiceOn\)/);
  const prep = section("export async function claimMyinPrep", "/** Render PC: the preview ran.");
  assert.match(prep, /\(!owner \|\| !run\.clipsReview \|\| \(run\.cta \?\? \[\]\)\.every\(\(c\) => c\.path\)\)/);
  assert.match(prep, /c\.pc \? \{ made: true \}/);
  assert.match(section("export async function claimMyinFinal", "export async function completeMyinFinal"), /placeFilter\(owner\)\(run\) && draws\(short, broll, basic, r16, screen, inserts\)\(run\)/);
  const worker = readFileSync("tools/youtube-media-worker.mjs", "utf8");
  assert.match(worker, /if \(cta\.made\) \{ await fetchTo\(cta\.url, path\.join\(ctaDir, `cta_\$\{k\}\.wav`\)\)/, "a finished line is not tightened again");
  assert.match(worker, /processMyinPrep\(\)\)\.then\(\(done\) => done \|\| processMyinClips\(\)\)\.then\(\(done\) => done \|\| processMyinFinal\(\)\)/, "the member's computer also makes the full video");
  assert.match(worker, /rendered \|\| processMyinCta\(\)\)\.then\(\(rendered\) => rendered \|\| processMyinRedraw\(\)\)\.then\(\(rendered\) => rendered \|\| processMyinPrep\(\)\)/, "the render PC makes the lines");
  assert.match(worker, /action: "myin_final_claim", \.\.\.\(local \? \{ engine: engine\(\) \} : \{ music: true, \.\.\.shortClaim, \.\.\.brollClaim, \.\.\.basicClaim, \.\.\.r16Claim, \.\.\.screenClaim, \.\.\.insertClaim, \.\.\.pcField \}\)/);
  const route = readFileSync("app/api/v1/content/youtube-automation/local-render/route.ts", "utf8");
  assert.match(route, /input\.action === "myin_final_claim" \|\| input\.action === "myin_redraw_claim" \|\| input\.action === "myin_claim"\) await assertLocalEngine/, "only on the render PC's engine");
});

test("내 컴퓨터 can take drafts only while on and on the render PC's engine", () => {
  const on = { state: "online", ageSeconds: 20, engine: "same", job: null };
  assert.equal(localBlocker(on), null);
  assert.match(localBlocker(null), /연결/);
  assert.match(localBlocker({ ...on, state: "offline" }), /꺼져/);
  assert.match(localBlocker({ ...on, engine: "different" }), /엔진/);
  assert.match(localBlocker({ ...on, engine: "unknown" }), /확인/);
});

const tone = "톤앤매너.json";
const fakePackage = (code, form = "NFC") => {
  const pkg = mkdtempSync(path.join(os.tmpdir(), "myin-engine-"));
  mkdirSync(path.join(pkg, "tools", "myin_pipeline", "__pycache__"), { recursive: true });
  mkdirSync(path.join(pkg, "assets", "fonts"), { recursive: true });
  writeFileSync(path.join(pkg, "tools", "myin_pipeline", "render_myin.py"), code);
  writeFileSync(path.join(pkg, "tools", "myin_pipeline", "__pycache__", "render_myin.cpython-312.pyc"), String(Math.random()));
  writeFileSync(path.join(pkg, "assets", "fonts", "font.ttf"), "0123456789");
  writeFileSync(path.join(pkg, "tools", "myin_pipeline", tone.normalize(form)), "{}");
  return pkg;
};
const engineOf = async (pkg) => {
  Object.assign(process.env, { MYIN_PKG: pkg, MYIN_PYTHON: "python3", MYIN_LIBRARY: path.join(pkg, "no-library") });
  delete process.env.MYIN_DIAGRAM_DIR; delete process.env.MYIN_FONT_DIR;
  const worker = await import(`../tools/youtube-media-worker.mjs?engine=${Math.random()}`);
  return worker.engine();
};

test("the engine fingerprint follows the engine's content, not where it is installed or its caches", { skip: spawnSync("python3", ["-V"]).status !== 0 }, async () => {
  const a = await engineOf(fakePackage("print('v1')\n")), b = await engineOf(fakePackage("print('v1')\n")), c = await engineOf(fakePackage("print('v2')\n"));
  assert.match(a, /^[a-f0-9]{32}$/);
  assert.equal(a, b, "the same engine in another folder (a staff Mac) gives the same fingerprint; caches are ignored");
  assert.notEqual(a, c, "a changed engine file changes the fingerprint");
  assert.equal(await engineOf(fakePackage("print('v1')\n", "NFD")), a, "a Korean name stored decomposed (a Mac's tar) is the same engine");
});

// A release that changes only the worker must still refresh the staff bundle: the worker's files count as part of the engine.
test("the engine fingerprint follows the worker's own files, wherever the release folder is", { skip: spawnSync("python3", ["-V"]).status !== 0 }, async () => {
  const release = (extra, captionChange = "") => {
    const root = mkdtempSync(path.join(os.tmpdir(), "myin-release-"));
    mkdirSync(path.join(root, "tools")); mkdirSync(path.join(root, "lib"));
    for (const name of ["youtube-media-worker.mjs", "myin-split.mjs", "scene-inserts.mjs", "shortform-diagrams.mjs", "shortform-renderer.mjs", "image-ad-renderer.mjs"]) copyFileSync(path.join("tools", name), path.join(root, "tools", name));
    copyFileSync(path.join("lib", "shortform-diagram-catalog.json"), path.join(root, "lib", "shortform-diagram-catalog.json"));
    writeFileSync(path.join(root,"lib","ad-video-editing.mjs"),readFileSync(path.join("lib","ad-video-editing.mjs"),"utf8")+captionChange);
    copyFileSync(path.join("lib", "ad-web-short.mjs"), path.join(root, "lib", "ad-web-short.mjs"));
    if (extra) writeFileSync(path.join(root, "tools", "extra.mjs"), extra);
    return root;
  };
  const pkg = fakePackage("print('v1')\n");
  const of = async (root) => {
    Object.assign(process.env, { MYIN_PKG: pkg, MYIN_PYTHON: "python3", MYIN_LIBRARY: path.join(pkg, "no-library") });
    return (await import(`${pathToFileURL(path.join(root, "tools", "youtube-media-worker.mjs")).href}?fp=${Math.random()}`)).engine();
  };
  const a = await of(release()), b = await of(release()), c = await of(release("export const x = 1;\n"));
  const d = await of(release(undefined,"\n// changed caption planning\n"));
  assert.notEqual(a,d,"shared caption planner changes must refresh the staff bundle too");
  assert.equal(a, b, "the same release in another folder (a staff PC's bundle) gives the same fingerprint");
  assert.notEqual(a, c, "a changed worker file makes a new engine, so staff PCs take the new bundle");
});

// A staff Mac never had stage 1's work folder: it is rebuilt from the OS — the render PC's processed voice.wav byte for byte
// (his sentence gaps are a seeded random draw, so recomputing could shift every cue) and the frozen transcription and subtitles.
test("a staff Mac rebuilds the run's work folder from the render PC's own voice and words", async () => {
  const pkg = fakePackage("print('v1')\n"), work = mkdtempSync(path.join(os.tmpdir(), "myin-work-"));
  const voice = Buffer.from(Array.from({ length: 25 }, (_, i) => i)), half = [voice.subarray(0, 13), voice.subarray(13)];
  const words = { words: [[0, 0.2, "안녕"]], subtitlesAss: "[Script Info]\nDialogue: 0,0:00:00.00,0:00:00.20,Default,,0,0,0,,안녕\n", subtitleQc: "# QC\n", speech: "안녕\n", durationSeconds: 0.2, folder: { "voice/os_voice/script.md": "원고", "voice/os_voice/voice_tempo.txt": "1.1\n", "else.txt": "no" } };
  const server = createServer((request, response) => {
    const part = request.url.match(/^\/part(\d)$/);
    if (part) { response.writeHead(200, { "content-type": "audio/wav" }); response.end(half[Number(part[1])]); }
    else { response.writeHead(200, { "content-type": "application/json" }); response.end(JSON.stringify(words)); }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    Object.assign(process.env, { MYIN_PKG: pkg, MYIN_PYTHON: "python3", MYIN_WORK: work });
    const worker = await import(`../tools/youtube-media-worker.mjs?rebuild=${Math.random()}`);
    const sha256 = (await import("node:crypto")).createHash("sha256").update(voice).digest("hex");
    const seed = { voice: { urls: [`${base}/part0`, `${base}/part1`], bytes: voice.length, sha256 }, wordsUrl: `${base}/words` };
    await worker.myinRebuild("run-1", seed);
    const voiceDir = path.join(work, "run-1", "voice", "os_voice"), videoDir = path.join(work, "run-1", "voice", "os_myin");
    assert.deepEqual(readFileSync(path.join(voiceDir, "voice.wav")), voice, "the parts join into the render PC's exact voice.wav");
    assert.deepEqual(JSON.parse(readFileSync(path.join(videoDir, "words.json"), "utf8")), words.words);
    assert.equal(readFileSync(path.join(videoDir, "subs_myin.ass"), "utf8"), words.subtitlesAss);
    assert.ok(existsSync(path.join(work, "run-1", "tools", "myin_pipeline", "render_myin.py")), "the run has its own copy of the engine");
    // 노는 컴퓨터가 대신 (2026-12-30): the voice folder's small files come too, only the listed ones, and the folder lends no sentences.
    assert.equal(worker.voiceTempoOf(voiceDir), "1.1");
    assert.equal(readFileSync(path.join(voiceDir, "script.md"), "utf8"), "원고");
    assert.equal(existsSync(path.join(work, "run-1", "else.txt")), false);
    assert.deepEqual(worker.folderFiles(path.join(work, "run-1")), { "voice/os_voice/script.md": "원고", "voice/os_voice/voice_tempo.txt": "1.1\n" }, "what the next stage 1 would send up");
    assert.equal(worker.voiceDonor([path.join(work, "run-1")], "1.1"), undefined);
    // The clips after the preparation reuse the folder.
    writeFileSync(path.join(videoDir, "words.json"), "[]");
    await worker.myinRebuild("run-1", { ...seed, wordsUrl: `${base}/never` });
    assert.equal(readFileSync(path.join(videoDir, "words.json"), "utf8"), "[]");
    // A voice fixed since (최종 검토 피드백 → the render PC voiced it again): this computer's copy differs, so it is taken again with its words.
    writeFileSync(path.join(voiceDir, "voice.wav"), "the voice before the fix");
    await worker.myinRebuild("run-1", seed);
    assert.deepEqual(readFileSync(path.join(voiceDir, "voice.wav")), voice);
    assert.deepEqual(JSON.parse(readFileSync(path.join(videoDir, "words.json"), "utf8")), words.words);
    await assert.rejects(worker.myinRebuild("run-2", { ...seed, voice: { ...seed.voice, sha256: "0".repeat(64) } }), { code: "MYIN_VOICE_MISMATCH" });
    assert.equal(existsSync(path.join(work, "run-2", "voice", "os_myin", "words.json")), false, "a voice that does not match is never used");
  } finally { server.close(); }
});

test("the render PC's voice.wav leaves stage 1 in parts the voice bucket accepts", { skip: spawnSync("python3", ["-V"]).status !== 0 }, async () => {
  const received = [];
  const server = createServer((request, response) => { const chunks = []; request.on("data", (c) => chunks.push(c)); request.on("end", () => { received.push([request.url, request.headers["content-type"], Buffer.concat(chunks)]); response.end("{}"); }); });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const worker = await import(`../tools/youtube-media-worker.mjs?parts=${Math.random()}`);
    const file = path.join(mkdtempSync(path.join(os.tmpdir(), "myin-voice-")), "voice.wav");
    writeFileSync(file, Buffer.alloc(25_000_001, 7));
    const info = await worker.uploadVoiceParts(file, Array.from({ length: 18 }, (_, i) => `${base}/u${i}`));
    assert.deepEqual([info.parts, info.bytes], [3, 25_000_001]);
    assert.deepEqual(received.map(([url, type, body]) => [url, type, body.length]), [["/u0", "audio/wav", 10_000_000], ["/u1", "audio/wav", 10_000_000], ["/u2", "audio/wav", 5_000_001]]);
    assert.equal(await worker.uploadVoiceParts(file, [`${base}/only`]), null, "a voice longer than the parts allow stays on the render PC");
  } finally { server.close(); }
});

// The staff PC runner (public/myin-local): the render PC's bundle, checked part by part, becomes this PC's engine.
test("a staff PC installs the render PC's engine bundle only when every part matches", { skip: spawnSync("python3", ["-V"]).status !== 0 }, async () => {
  const { createHash } = await import("node:crypto");
  const src = mkdtempSync(path.join(os.tmpdir(), "myin-bundle-"));
  mkdirSync(path.join(src, "engine", "pkg", "tools", "myin_pipeline"), { recursive: true }); mkdirSync(path.join(src, "tools"), { recursive: true });
  writeFileSync(path.join(src, "engine", "pkg", "tools", "myin_pipeline", "render_myin.py"), "print(1)\n");
  writeFileSync(path.join(src, "engine", "pkg", "tools", "myin_pipeline", tone.normalize("NFD")), "{}");
  writeFileSync(path.join(src, "tools", "youtube-media-worker.mjs"), "process.exit(0)\n");
  writeFileSync(path.join(src, "requirements.lock"), ""); writeFileSync(path.join(src, "python-version"), "3.9");
  const fingerprint = "a".repeat(32); writeFileSync(path.join(src, "FINGERPRINT"), `${fingerprint}\n`);
  const tarball = path.join(mkdtempSync(path.join(os.tmpdir(), "myin-tar-")), "bundle.tar.gz");
  assert.equal(spawnSync("tar", ["-czf", tarball, "-C", src, "."]).status, 0);
  const bytes = readFileSync(tarball), parts = [bytes.subarray(0, 100), bytes.subarray(100)];
  const server = createServer((request, response) => { response.end(parts[Number(request.url.slice(1))]); });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    process.env.MYIN_LOCAL_PYTHON = "python3";
    const runner = await import(`../public/myin-local/myin-local.mjs?install=${Math.random()}`);
    const home = mkdtempSync(path.join(os.tmpdir(), "myin-home-"));
    const info = { fingerprint, python: "3.9", parts: parts.map((part, n) => ({ url: `${base}/${n}`, bytes: part.length, sha256: createHash("sha256").update(part).digest("hex") })) };
    await assert.rejects(runner.installEngine({ ...info, parts: [{ ...info.parts[0], sha256: "0".repeat(64) }, info.parts[1]] }, home), /손상/);
    assert.equal(existsSync(path.join(home, `engine-${fingerprint}`)), false, "a damaged bundle is never installed");
    const engine = await runner.installEngine(info, home);
    assert.ok(existsSync(path.join(engine.dir, "tools", "youtube-media-worker.mjs")) && existsSync(path.join(engine.dir, ".ready")));
    assert.ok(existsSync(engine.python), "a Python environment for the engine's packages");
    assert.ok(readdirSync(path.join(engine.dir, "engine", "pkg", "tools", "myin_pipeline")).includes(tone.normalize("NFC")),
      "Korean names come back composed, as on the render PC (Windows finds 톤앤매너.json only by that spelling)");
    const env = runner.workerEnv(engine, home, "bos_pat_x");
    assert.equal(env.MYIN_PKG, path.join(engine.dir, "engine", "pkg"));
    assert.equal("MYIN_DIAGRAM_DIR" in env, false, "a folder the render PC did not have is not set, so both fingerprints agree");
    assert.equal(env.MYIN_LOCAL_KEY, "bos_pat_x");
  } finally { server.close(); delete process.env.MYIN_LOCAL_PYTHON; }
});

// 2026-11-03 유쓰: on a Mac the 인용문 scene stopped the preview — Logan's engine reads Georgia by its Windows names from WIN_FONT_DIR.
// The fix rides in the worker, so a staff Mac gets it with the engine bundle (no install step).
test("a Mac gets Georgia under the names Logan's engine reads", async () => {
  const worker = await import(`../tools/youtube-media-worker.mjs?georgia=${Math.random()}`);
  const fonts = mkdtempSync(path.join(os.tmpdir(), "mac-fonts-")), dir = path.join(mkdtempSync(path.join(os.tmpdir(), "myin-home-")), "fonts-win");
  for (const [file, body] of [["Georgia.ttf", "regular"], ["Georgia Bold.ttf", "bold"], ["Georgia Italic.ttf", "italic"]]) writeFileSync(path.join(fonts, file), body);
  assert.equal(worker.macGeorgia(dir, fonts), dir);
  assert.deepEqual(["georgia.ttf", "georgiab.ttf", "georgiai.ttf"].map((name) => readFileSync(path.join(dir, name), "utf8")), ["regular", "bold", "italic"]);
  assert.equal(worker.macGeorgia(dir, fonts), dir, "a second start keeps the same links");
  assert.equal(worker.macGeorgia(dir, path.join(fonts, "none")), undefined, "no Georgia: the engine's own default stays");
  assert.match(readFileSync("tools/youtube-media-worker.mjs", "utf8"), /const georgia = env\.WIN_FONT_DIR \|\| macGeorgia\(\);/, "the render PC's own folder wins");
});

test("the Mac launcher takes the OS's latest runner each time and keeps the last one offline", async () => {
  const install = readFileSync("public/myin-local/install.sh", "utf8");
  assert.match(install, /curl -fsSL "\$OS_URL\/myin-local\/myin-local\.mjs" -o "\\\$HOME\/myin-local\/myin-local\.mjs\.new" && mv /);
  assert.match(install, /exec node "\\\$HOME\/myin-local\/myin-local\.mjs"\nLAUNCH/);
});
