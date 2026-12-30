/**
 * Narrated-video media worker. Runs on the owner's Mac during development and in
 * Vercel Sandbox later; either way it holds only OS_URL and YOUTUBE_MEDIA_WORKER_SECRET.
 * The OS verifies every input; this process stitches audio, draws the video with Logan's mind-map
 * package (kept outside Git: code, fonts and sounds from his reproduction zip) and uploads it.
 *
 * OS_URL=https://<preview> YOUTUBE_MEDIA_WORKER_SECRET=... MINDMAP_DIR=<unzipped package> MINDMAP_PYTHON=<python with numpy, Pillow>
 * MINDMAP_FFMPEG=<ffmpeg with libass> HAN_BATANG=<serif font for quote decks> node tools/youtube-media-worker.mjs [--once] [--run <voice run id>]
 * --run limits both the voice steps and the render claim to one voice run, so older queued runs are left alone.
 * Once a minute it reports disk, memory and the current step to the OS (렌더 PC 상태); with under 60 GB free it takes no new render.
 *
 * 내 컴퓨터로 시안 (owner decision 2026-10-27): on a member's own Mac, `--local` with OS_URL, MYIN_LOCAL_KEY (their 「내 컴퓨터 렌더」
 * key, never the render PC's secret) and the same MYIN_PKG / MYIN_DIAGRAM_DIR / MYIN_PYTHON as the render PC makes only the ③ drafts
 * that member sent to their computer. It rebuilds each run's work folder from the OS (stage 1's Fish paragraphs and frozen words), and
 * the OS hands it work only while its engine fingerprint equals the render PC's.
 */
import { createHash } from "node:crypto";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { constants as fsConstants, appendFileSync,closeSync,copyFileSync, cpSync, existsSync, openSync, readSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statfsSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { adRuntimeDigest, processAdRender } from "./image-ad-renderer.mjs";
import { shortformDiagramCapabilities } from "./shortform-diagrams.mjs";
import { checkShortformRuntime,probeShortform,renderShortform } from "./shortform-renderer.mjs";
import { adWebStory,adWebTheme } from "../lib/ad-web-short.mjs";
import { parseHelpers, splitPieces } from "./myin-split.mjs";
import { takeInserts } from "./scene-inserts.mjs";

const osUrl = (process.env.OS_URL ?? "").replace(/\/$/, "");
const local = process.argv.includes("--local");
const secret = (local ? process.env.MYIN_LOCAL_KEY : process.env.YOUTUBE_MEDIA_WORKER_SECRET) ?? "";
const mediaRoute = local ? "local-render" : "media";
const runArg = process.argv.indexOf("--run");
const runId = runArg > 0 ? process.argv[runArg + 1] : undefined;
const mindmapDir = process.env.MINDMAP_DIR ?? "";
const GAP = 0.45; // Logan's pause between paragraphs; his timings and renderer assume it.
const MIN_DISK_GB = 60; // one render decodes about 45 GB of deck frames under MINDMAP_DIR
let current = null; // { renderId?, runId?, step, count? } while working, for the heartbeat
/**
 * 진행률 (요청 2026-12-29): what of the step at work is really finished — paragraphs, seconds of picture, scenes, pieces — for the bar on the
 * 제작 screen, never the time that passed. `done` counts when the heartbeat asks; what was there at the start says nothing about the pace.
 */
const counting = (unit, total, done) => { if (current) current.count = { step: current.step, unit, total, done, kept: done(), from: Date.now() }; };
/** The job as the heartbeat sends it: with the count while its own step goes on, and the minutes left at the pace so far. */
export function jobNow(job = current, now = Date.now()) {
  if (!job) return null;
  const { count, ...rest } = job;
  if (!count || count.step !== rest.step || !(count.total > 0)) return rest;
  let done; try { done = Math.min(count.total, count.done()); } catch { return rest; }
  const fresh = done - count.kept;
  return { ...rest, unit: count.unit, total: count.total, done, ...(fresh > 0 ? { left: Math.round((now - count.from) / 6_000 * (count.total - done) / fresh) / 10 } : {}) };
}
/** A renderer kept beside this worker says how far its picture is: 「r16 180초 / 545초 …」 (the engine), 「broll 12장면 / 90장면」 (tools/broll). */
const COUNTED = /^(?:r16|broll) (\d+)(초|장면) \/ (\d+)\2/;
export function countLine(line) {
  const [, done, unit, total] = line.match(COUNTED) ?? [];
  if (!done || !current) return;
  if (current.count?.step === current.step && current.count.said) { current.count.said.done = Number(done); return; }
  const said = { done: Number(done) };
  counting(unit, Number(total), () => said.done);
  current.count.said = said;
}
/** The paragraph sounds this narration has written (the engine leaves pNN_t.wav as each one ends), and the ones kept from an earlier voice. */
export const narrated = (voiceDir, from) => readdirSync(voiceDir).filter((name) => /^p\d+_t\.wav$/.test(name)
  && (existsSync(path.join(voiceDir, name.replace("_t.wav", REUSE_MARK))) || statSync(path.join(voiceDir, name)).mtimeMs >= from)).length;
// 원고를 고쳐 다시 누른 영상 (2026-11-16): the heartbeat answers stopRun when a newer run of the video being worked on exists. Its
// processes are stopped and the run fails as MYIN_RUN_STALE (the OS stops it there), so the new run starts within a minute.
let stopping = null;
const children = new Set();
const isStopping = () => Boolean(stopping) && current?.runId === stopping;
const staleError = () => Object.assign(new Error("a newer run of this video was started"), { code: "MYIN_RUN_STALE" });
/** A process and everything it started (his voice runs two paragraph workers), children first. */
export function killTree(pid) {
  const rows = execFileSync("ps", ["-axo", "pid=,ppid="], { encoding: "utf8" }).trim().split("\n").map((line) => line.trim().split(/\s+/).map(Number));
  const kill = (target) => { for (const [child, parent] of rows) if (parent === target) kill(child); try { process.kill(target, "SIGTERM"); } catch { /* gone */ } };
  kill(pid);
}
// 렌더 PC 여러 대 (2026-11-08): this PC's name on every claim and heartbeat, so a video stays with the PC holding its work folder.
// RENDER_PC_NAME names it on the screen; without one, the computer's own name.
const pcName = local ? "" : ((process.env.RENDER_PC_NAME || os.hostname()).replace(/\.local$/, "").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[^A-Za-z0-9]+/, "").slice(0, 40) || "render-pc");
const pcField = pcName ? { pc: pcName } : {};
// 음성도 내 컴퓨터에서 (로건 요청 11-16): a staff computer makes the voices its member gives it only when it has the voice tools —
// MYIN_LOCAL_VOICE=on, the voice Python, and an engine whose voice script can ask Fish through the OS (FISH_TTS_URL; no Fish key on the
// computer) — and says so on every heartbeat, so the screen offers it only then.
let localVoiceReady;
const localVoice = () => localVoiceReady ??= local && process.env.MYIN_LOCAL_VOICE === "on" && existsSync(process.env.MYIN_VOICE_PYTHON || "/nonexistent")
  && readText(path.join(myinPkg, "tools", "mindmap_pipeline", "stage_voice.py")).includes("FISH_TTS_URL");
const readText = (file) => { try { return readFileSync(file, "utf8"); } catch { return ""; } };
const workerRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
let adEngine;
const adFingerprint = () => adEngine ??= adRuntimeDigest(workerRoot);
const processImageAds = () => adFingerprint() ? processAdRender(call, workerRoot, step => { current = step ? { step } : null; }) : false;
let held = false; // the OS says this PC's engine differs from the other render PCs': it takes no work until they match

const gb = (bytes) => Math.round(bytes / 1e8) / 10;
const diskFreeGb = () => { const { bavail, bsize } = statfsSync(mindmapDir || os.tmpdir()); return gb(bavail * bsize); };
/** Once a minute, and every 20 seconds while something is being counted. */
const heartbeats = () => { setInterval(() => void heartbeat(), 60_000).unref(); setInterval(() => { if (jobNow()?.total) void heartbeat(); }, 20_000).unref(); };
/** 렌더 PC 상태: never stops the worker if the OS is unreachable or older. */
export async function heartbeat() {
  const answer = await call({ action: "heartbeat", diskFreeGb: diskFreeGb(), memUsedGb: gb(os.totalmem() - os.freemem()), memTotalGb: gb(os.totalmem()), job: jobNow(),
    packageName: (process.env.MINDMAP_PACKAGE_NAME || path.basename(path.resolve(local ? myinPkg : mindmapDir, ".."))).slice(0, 80),
    ...(engine() ? { engine: engine() } : {}), ...pcField, ...(local ? { voice: localVoice() } : { cancels: true, can: { ...shortClaim, ...brollVoiceClaim, ...basicClaim, ...r16Claim, ...screenClaim, ...s3Claim() } }) }).catch((error) => { console.error(`heartbeat: ${error.message}`); return null; });
  if (answer?.stopRun && answer.stopRun === current?.runId && stopping !== answer.stopRun) {
    stopping = answer.stopRun;
    console.error(`cancelled, or a newer run of this video: stopping ${stopping}`);
    for (const child of children) { try { killTree(child.pid); } catch (error) { console.error(`stop: ${error.message}`); } }
  }
  if (answer && Boolean(answer.engineHeld) !== held) {
    held = Boolean(answer.engineHeld);
    console.error(held ? "engine differs from the other render PCs: taking no work" : "engine matches the other render PCs again");
  }
  // The OS has no bundle of this engine for staff PCs yet: pack and upload it while nothing renders (render PC only).
  if (!local && !held && answer?.engineBundle === false && !current && !enginePublish && Date.now() >= enginePublishAfter)
    enginePublish = publishEngine().catch((error) => { console.error(`engine bundle: ${error.message}`); enginePublishAfter = Date.now() + 60 * 60_000; })
      .finally(() => { enginePublish = null; });
}

// 내 컴퓨터로 시안: the engine bundle for staff PCs, packed by tools/myin-engine-pack.sh and uploaded in parts. A failure waits
// an hour before the next try, so a missing bucket or a full disk never repacks every minute.
const ENGINE_PART_BYTES = 45_000_000;
let enginePublish = null, enginePublishAfter = 0;
export async function publishEngine() {
  const pack = path.join(path.dirname(fileURLToPath(import.meta.url)), "myin-engine-pack.sh");
  if (!existsSync(pack) || !engine()) return;
  const out = await runCapture("nice", ["-n", "19", "zsh", pack], { env: { ...process.env, MYIN_LIBRARY: myinLibrary, WORKER_PATH: fileURLToPath(import.meta.url) } });
  const file = out.match(/^BUNDLE=(.+)$/m)?.[1], python = out.match(/^PYTHON=(\d+\.\d+)$/m)?.[1];
  if (!file || !python || !path.basename(file).includes(engine())) throw new Error("the pack script did not make this engine's bundle");
  // 엔진 · 자료 분리 (2026-11-04): the assets bundle goes up once per its own fingerprint; the code bundle names it.
  const assets = out.match(/^ASSETS=([a-f0-9]{64})$/m)?.[1], assetsFile = out.match(/^ASSETS_BUNDLE=(.+)$/m)?.[1];
  if (assets && assetsFile) {
    const count = Math.ceil(statSync(assetsFile).size / ENGINE_PART_BYTES);
    const answer = await call({ action: "assets_upload", fingerprint: assets, parts: count });
    if (!answer.have) await call({ action: "assets_ready", fingerprint: assets, parts: await uploadParts(assetsFile, answer.urls) });
  }
  const bytes = statSync(file).size, count = Math.ceil(bytes / ENGINE_PART_BYTES);
  const { urls } = await call({ action: "engine_upload", fingerprint: engine(), parts: count });
  const parts = await uploadParts(file, urls);
  await call({ action: "engine_ready", fingerprint: engine(), python, parts, ...(assets && assetsFile ? { assets } : {}) });
  console.log(`engine bundle for staff PCs: ${engine()} (${count} parts, ${gb(bytes)} GB${assets ? `, assets ${assets.slice(0, 8)}` : ""})`);
}

/** A bundle in ≤45 MB parts to the addresses given, each with its size and hash. */
async function uploadParts(file, urls) {
  const bytes = statSync(file).size, count = Math.ceil(bytes / ENGINE_PART_BYTES);
  const parts = [], dir = mkdtempSync(path.join(os.tmpdir(), "myin-engine-")), fd = openSync(file, "r");
  try {
    for (let n = 0; n < count; n++) {
      const chunk = Buffer.alloc(Math.min(ENGINE_PART_BYTES, bytes - n * ENGINE_PART_BYTES));
      readSync(fd, chunk, 0, chunk.length, n * ENGINE_PART_BYTES);
      const part = path.join(dir, `part${n}.bin`);
      writeFileSync(part, chunk);
      await upload(urls[n], part, "application/octet-stream");
      rmSync(part);
      parts.push({ bytes: chunk.length, sha256: createHash("sha256").update(chunk).digest("hex") });
    }
  } finally { closeSync(fd); rmSync(dir, { recursive: true, force: true }); }
  return parts;
}

async function call(body, route = mediaRoute) {
  const response = await fetch(`${osUrl}/api/v1/content/youtube-automation/${route}`, {
    method: "POST", headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" }, body: JSON.stringify(body),
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(json.error?.message ?? `OS ${response.status}`), { code: json.error?.code ?? `HTTP_${response.status}` });
  return json;
}

async function fetchTo(url, file) {
  const response = await fetch(url);
  if (!response.ok) throw Object.assign(new Error(`download ${response.status}`), { code: "WORKER_DOWNLOAD_FAILED" });
  writeFileSync(file, Buffer.from(await response.arrayBuffer()));
}

// P01 (10 min, ~40 MB) rendered fine twice and lost both attempts to a dropped PUT ("fetch failed"). A network blip or a 5xx
// is retried here instead of costing a 13-minute re-render. ponytail: one whole-file PUT; resumable upload if videos outgrow it.
async function upload(url, file, contentType) {
  const body = readFileSync(file);
  for (const wait of [0, 10_000, 30_000]) {
    await new Promise((resolve) => setTimeout(resolve, wait));
    let response;
    try { response = await fetch(url, { method: "PUT", headers: { "content-type": contentType, "x-upsert": "true" }, body }); }
    catch (error) {
      console.error(`upload ${path.basename(file)} (${gb(body.length)} GB): ${error.message}${error.cause ? ` · ${error.cause.code ?? error.cause.message}` : ""}`);
      if (wait === 30_000) throw Object.assign(new Error(`upload: ${error.message}`), { code: "WORKER_UPLOAD_NETWORK" });
      continue;
    }
    if (response.ok) return;
    if ((response.status < 500 && ![408, 429].includes(response.status)) || wait === 30_000)
      throw Object.assign(new Error(`upload ${response.status}: ${(await response.text()).slice(0, 200)}`), { code: response.status === 413 ? "WORKER_UPLOAD_TOO_LARGE" : "WORKER_UPLOAD_FAILED" });
    console.error(`upload ${path.basename(file)}: HTTP ${response.status}, retrying`);
  }
}

const seconds = (file) => Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", file], { encoding: "utf8" }));

/** Process one render job; returns false when the queue is empty. */
export async function processOne() {
  if (diskFreeGb() < MIN_DISK_GB) { console.error(`disk low (${diskFreeGb()} GB free): not taking a render`); return false; }
  const job = await call({ action: "claim", ...(runId && { voiceRunId: runId }) });
  if (job.idle) return false;
  current = { renderId: job.renderId, step: "download" };
  void heartbeat();
  const dir = mkdtempSync(path.join(os.tmpdir(), "brandyaction-render-"));
  const lease = { renderId: job.renderId, lease: job.lease };
  try {
    const parts = [];
    for (const segment of job.segments) {
      const file = path.join(dir, `segment-${String(segment.index).padStart(3, "0")}.mp3`);
      await fetchTo(segment.url, file);
      parts.push(file);
    }
    current.step = "narration";
    writeFileSync(path.join(dir, "parts.txt"), parts.map((file) => `file '${file}'`).join("\n"));
    const narration = path.join(dir, "narration.mp3");
    execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", path.join(dir, "parts.txt"), "-c", "copy", narration]);
    await upload(job.audioUploadUrl, narration, "audio/mpeg");
    const render = await call({ action: "brief", ...lease, segmentDurations: parts.map(seconds), durationSeconds: seconds(narration) });
    current.step = "drawing";
    const video = await drawMindmap(render.brief, parts, job.renderId);
    current.step = "upload";
    await upload(render.videoUploadUrl, video, "video/mp4");
    const bytes = readFileSync(video);
    const done = { action: "complete", ...lease, videoBytes: bytes.length, videoSha256: createHash("sha256").update(bytes).digest("hex") };
    // The video is already up; a dropped "complete" must not throw the render away.
    await call(done).catch((error) => error.code?.startsWith("HTTP_4") || error.code?.startsWith("RENDER_") ? Promise.reject(error)
      : new Promise((resolve) => setTimeout(resolve, 10_000)).then(() => call(done)));
    console.log(`render ready: ${job.renderId}`);
  } catch (error) {
    console.error(`render failed: ${job.renderId}: ${error.message}${error.cause ? ` · cause: ${error.cause.code ?? error.cause.message}` : ""}`);
    await call({ action: "fail", ...lease, code: String(error.code ?? "WORKER_RENDER_FAILED") }).catch(() => {});
  } finally {
    current = null;
    rmSync(dir, { recursive: true, force: true });
    rmSync(path.join(mindmapDir, "voice", job.renderId), { recursive: true, force: true }); // ~45 GB of decoded deck frames
  }
  return true;
}

/**
 * Lay out Logan's work folder (voice.wav, timings, plan with the OS's decks and sections, items) and run
 * his stages 2, 5a, 4a, 4b, 5b and 6 exactly as his manual does. Returns the finished MP4's path.
 */
export async function drawMindmap(brief, parts, name) {
  const work = path.join(mindmapDir, "voice", name);
  mkdirSync(work, { recursive: true });
  const wavs = parts.map((file, index) => {
    const wav = path.join(work, `p${String(index).padStart(2, "0")}.wav`);
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", file, "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", wav]);
    return wav;
  });
  const silence = path.join(work, "sil.wav");
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "anullsrc=r=48000:cl=mono", "-t", String(GAP), "-c:a", "pcm_s16le", silence]);
  writeFileSync(path.join(work, "list.txt"), wavs.map((wav) => `file '${wav}'\nfile '${silence}'`).join("\n"));
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", path.join(work, "list.txt"), "-c:a", "pcm_s16le", path.join(work, "voice.wav")]);
  let start = 0;
  const paragraphs = brief.beats.map((beat, i) => {
    const dur = seconds(wavs[i]);
    const paragraph = { i, start: Number(start.toFixed(2)), dur: Number(dur.toFixed(2)), text: beat.text };
    start += dur + GAP;
    return paragraph;
  });
  writeFileSync(path.join(work, "timings.json"), JSON.stringify({ sections: brief.sections, paragraphs, total: Number(start.toFixed(2)) }));
  const stages = path.join(mindmapDir, "tools", "mindmap_pipeline");
  // ponytail: Logan's code is Windows-first (finds ffprobe by renaming "ffmpeg.exe", subtitle fonts in voice/fonts); shim both instead of forking it.
  const shim = mkdtempSync(path.join(os.tmpdir(), "mindmap-bin-"));
  symlinkSync(process.env.MINDMAP_FFMPEG || execFileSync("which", ["ffmpeg"], { encoding: "utf8" }).trim(), path.join(shim, "ffmpeg.exe"));
  symlinkSync(execFileSync("which", ["ffprobe"], { encoding: "utf8" }).trim(), path.join(shim, "ffprobe.exe"));
  const fonts = path.join(mindmapDir, "voice", "fonts");
  if (!existsSync(fonts)) symlinkSync(path.join(mindmapDir, "assets", "repro", "fonts"), fonts);
  // Stages run without blocking so the once-a-minute heartbeat keeps going: a 10-minute video renders for ~13 minutes, and a
  // blocking call left 렌더 PC showing "연결 끊김" the whole time.
  const stage = (script, env = {}) => new Promise((resolve, reject) => {
    const child = spawn(process.env.MINDMAP_PYTHON || "python3", [script, name],
      { cwd: stages, stdio: "inherit", env: { ...process.env, FFMPEG: path.join(shim, "ffmpeg.exe"), ...env } });
    child.on("error", reject);
    child.on("exit", (code) => code === 0 ? resolve() : reject(Object.assign(new Error(`${script} exited with ${code}`), { code: "WORKER_STAGE_FAILED" })));
  });
  try {
    await stage("stage_plan.py");
    // Logan's stage 2 builds the mind-map tree; the decks and sections are the OS design, not his defaults.
    const plan = JSON.parse(readFileSync(path.join(work, "plan.json"), "utf8"));
    plan.sections = brief.sections;
    plan.beats.forEach((beat, i) => Object.assign(beat, { deck: brief.beats[i].deck, section: brief.beats[i].section }));
    writeFileSync(path.join(work, "plan.json"), JSON.stringify(plan));
    writeFileSync(path.join(work, "items.json"), JSON.stringify(Object.fromEntries(plan.beats.map((beat, i) =>
      [beat.id, beat.deck === "35" ? brief.beats[i].items[0] : brief.beats[i].items]))));
    await stage("stage_subs.py");
    await stage("stage_decks.py");
    await stage("stage_render.py", { RES: "720", PARALLEL: "3", OFF: "3" });
    await stage("stage_audio.py", { NO_BGM: "1", OFF: "3" });
    const video = path.join(work, "final.mp4");
    await stage("stage_final.py", { NO_AD: "1", OFF: "3", VIDEO: path.join(work, "mindmap_video.mp4"), OUT: video });
    return video;
  } finally {
    rmSync(shim, { recursive: true, force: true });
  }
}

// 마이인 v13 stage 1 (design https://claude.ai/artifact/NCJ5qjYNeBYgfwjCnm1JgQ): Logan's package runs unchanged in a per-video APFS
// clone (his scripts write inside the package, and SRC defaults to an old video). The OS made each paragraph's wav exactly as his
// stage_voice would; placed as pNN.wav they make stage_voice skip Fish and only tighten and join, then words.json and subtitles.
const myinPkg = process.env.MYIN_PKG ?? "";
// 숏폼 (2026-10-28): a 9:16 copy of the same engine (Logan's code with the portrait patches, render PC only). With it set, this worker
// tells the OS it can take 숏폼 runs; their clone comes from it, and its V diagrams from MYIN_PORTRAIT_V_DIR (whose code finds the
// fonts only through MYIN_FONT_DIR: without it a diagram scene stopped the 2026-10-28 test with "cannot open resource").
const myinPkgShort = local ? "" : process.env.MYIN_PKG_SHORT ?? "";
const shortClaim = myinPkgShort ? { short: true } : {};
const layoutEnv = (env, layout) => layout === "short" ? { ...env, NO_HOLD: "1", MYIN_FONT_DIR: env.MYIN_FONT_DIR || path.join(myinPkgShort, "assets", "fonts"),
  ...(process.env.MYIN_PORTRAIT_V_DIR ? { PORTRAIT_V_DIR: process.env.MYIN_PORTRAIT_V_DIR } : {}) } : env;
// Logan's engine imports his diagrams (myin_dia, lib_*) only through PYTHONPATH: every Python step gets MYIN_DIAGRAM_DIR first, the
// folder the fingerprint hashes (2026-10-28 로건: a staff PC had it only for the catalog and stopped at the showreel cards).
if (process.env.MYIN_DIAGRAM_DIR) process.env.PYTHONPATH = [process.env.MYIN_DIAGRAM_DIR, process.env.PYTHONPATH].filter(Boolean).join(path.delimiter);
// 내 컴퓨터로 시안 runs on staff Macs and on Logan's Windows PC too: Homebrew's folder only on a Mac, and the engine copy is an
// APFS clone on a Mac (instant, no extra disk) and a plain copy elsewhere.
const copyEngine = (from, to) => process.platform === "darwin" ? execFileSync("cp", ["-c", "-R", from, to]) : cpSync(from, to, { recursive: true });
const myinWork = process.env.MYIN_WORK || path.join(os.homedir(), "myin", "work");
/**
 * Logan's engine reads Georgia by its Windows names (georgia.ttf · georgiab.ttf · georgiai.ttf) from WIN_FONT_DIR, else C:/Windows/Fonts.
 * The render PC's env names a folder of links to the Mac's own Georgia; a staff Mac without one gets the same folder next to its work
 * folder (2026-11-03 유쓰: the 인용문 scene stopped the preview on a Mac). It comes with the engine bundle, so nobody installs anything.
 */
export function macGeorgia(dir = path.join(path.dirname(myinWork), "fonts-win"), fonts = "/System/Library/Fonts/Supplemental") {
  if (!existsSync(path.join(fonts, "Georgia.ttf"))) return undefined;
  mkdirSync(dir, { recursive: true });
  for (const [name, file] of [["georgia.ttf", "Georgia.ttf"], ["georgiab.ttf", "Georgia Bold.ttf"], ["georgiai.ttf", "Georgia Italic.ttf"], ["georgiaz.ttf", "Georgia Bold Italic.ttf"]]) {
    const link = path.join(dir, name);
    if (!existsSync(link) && existsSync(path.join(fonts, file))) symlinkSync(path.join(fonts, file), link);
  }
  return dir;
}
const withTools = (env) => {
  if (process.platform !== "darwin") return env;
  const georgia = env.WIN_FONT_DIR || macGeorgia();
  return { ...env, PATH: `/opt/homebrew/bin${path.delimiter}${env.PATH ?? ""}`, ...(georgia ? { WIN_FONT_DIR: georgia } : {}) };
};
const myinPython = process.env.MYIN_PYTHON || "python3";
// 음악 창고 (owner decision 2026-10-19): tracks beyond the package's own assets/bgm live here and are copied into each run.
const myinLibrary = process.env.MYIN_LIBRARY || path.join(os.homedir(), "myin", "library");
/**
 * The v13 engine as a hash: Logan's package (code by content, fonts, sounds and images by name and size), the diagram package,
 * the font folder, the music library and the Python packages. A staff Mac with the same hash draws the same drafts as the
 * render PC. Computed once; an engine swap restarts the worker.
 */
let engineHash = null;
export function engine() {
  if (engineHash !== null || !myinPkg) return engineHash || "";
  const h = createHash("sha256");
  const code = /\.(py|json|md|txt|ass|svg|html|js|css|ya?ml)$/i;
  const walk = (root, dir = "") => {
    const here = path.join(root, dir);
    if (!existsSync(here)) return;
    // Korean names count the same whether a folder stores them composed (NFC) or decomposed (NFD, as a Mac's tar writes them).
    const names = readdirSync(here).map((name) => [name.normalize("NFC"), name]).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    for (const [, name] of names) {
      if (name === "__pycache__" || name.startsWith(".")) continue;
      const rel = path.join(dir, name), full = path.join(root, rel), stat = statSync(full);
      if (stat.isDirectory()) walk(root, rel);
      else h.update(`${rel.split(path.sep).join("/").normalize("NFC")}\0${code.test(name) ? createHash("sha256").update(readFileSync(full)).digest("hex") : stat.size}\n`);
    }
  };
  for (const part of ["tools", "assets"]) { h.update(`#pkg/${part}\n`); walk(path.join(myinPkg, part)); }
  for (const [label, dir] of [["diagrams", process.env.MYIN_DIAGRAM_DIR], ["fonts", process.env.MYIN_FONT_DIR], ["library", myinLibrary]]) {
    h.update(`#${label}\n`);
    if (dir) walk(dir);
  }
  // This worker's own files go into the staff bundle too (myin-engine-pack.sh copies tools/*.mjs · *.py and the ../lib catalog),
  // so a release that changes only them still makes the render PC upload a new bundle and staff PCs take it (owner 2026-10-28).
  const tools = path.dirname(fileURLToPath(import.meta.url));
  h.update("#worker\n");
  for (const name of readdirSync(tools).filter((name) => /\.(mjs|py)$/.test(name)).sort()) h.update(`${name}\0${createHash("sha256").update(readFileSync(path.join(tools, name))).digest("hex")}\n`);
  h.update("#image-renderer\n" + adFingerprint());
  for(const name of ["shortform-diagram-catalog.json", "ad-video-editing.mjs", "ad-web-short.mjs"]){
    const dependency = path.join(tools, "..", "lib", name);
    if (existsSync(dependency)) h.update(`lib/${name}\0${createHash("sha256").update(readFileSync(dependency)).digest("hex")}\n`);
  }
  // The packages his code imports, not pip itself (a fresh venv's pip differs and draws nothing), and the Python minor version.
  // -s: packages under the user's home are not the engine's (a venv never sees them, a bare python3 would).
  const pip = spawnSync(myinPython, ["-s", "-c", "import sys, subprocess; print('%d.%d' % sys.version_info[:2]); sys.stdout.flush(); subprocess.run([sys.executable, '-s', '-m', 'pip', 'freeze'])"],
    { encoding: "utf8", timeout: 60_000 });
  // Packages pip adds only on one system (colorama for click/tqdm on Windows, appnope on a Mac) draw nothing.
  const platformOnly = /^(colorama|pywin32|pywin32-ctypes|appnope|pyobjc[a-z0-9-]*)==/i;
  h.update(`#python\n${(pip.stdout ?? "").split(/\r?\n/).filter((line) => line && !platformOnly.test(line)).sort().join("\n")}`);
  engineHash = h.digest("hex").slice(0, 32);
  return engineHash;
}

// 도식 창고 목록 (owner decision 2026-10-22): what the installed v13 engine can draw, sent to the OS when it changes, so the
// storyboard staff AI picks only diagrams this PC renders. The script sits next to this file, like shortform-caption.py.
const catalogScript = path.join(path.dirname(fileURLToPath(import.meta.url)), "myin-diagram-catalog.py");
let catalogSent = "";
export async function reportDiagramCatalog() {
  if (!myinPkg || !existsSync(catalogScript)) return;
  try {
    const result = spawnSync(myinPython, [catalogScript], { cwd: path.join(myinPkg, "tools", "myin_pipeline"), encoding: "utf8", maxBuffer: 8e6, timeout: 120_000,
      env: { ...process.env, PYTHONIOENCODING: "utf-8" } });
    if (result.status !== 0) throw new Error(`catalog script exited with ${result.status}: ${String(result.stderr).slice(-300)}`);
    const hash = createHash("sha256").update(result.stdout).digest("hex");
    if (hash === catalogSent) return;
    const saved = await call(JSON.parse(result.stdout), "catalog");
    catalogSent = hash;
    console.log(`diagram catalog: ${saved.items} types`);
  } catch (error) { console.error(`diagram catalog: ${error.message}`); } // never stops the worker
}
const runAsync = (command, args, options) => new Promise((resolve, reject) => {
  if (isStopping()) return reject(staleError());
  const child = spawn(command, args, { stdio: "inherit", ...options });
  children.add(child);
  child.on("error", reject);
  child.on("exit", (code) => { children.delete(child);
    code === 0 ? resolve() : reject(isStopping() ? staleError() : Object.assign(new Error(`${args[0]} exited with ${code}`), { code: "WORKER_STAGE_FAILED" })); });
});

// 로건 호흡·타이밍 (2026-10-27): his breath model picks where 안저님 breathes mid-sentence; Fish (on the OS) reads those commas.
// Only word positions go back. A package without tools/voice_timing, or VOICE_TIMING=off, sends none and the voice is as before.
const BREATH_PY = `import sys, json, os
sys.path.insert(0, os.path.join(sys.argv[1], "tools", "voice_timing"))
import voice_timing as VT
out = []
for p in json.load(sys.stdin):
    a = p["text"].split(); b = VT.prepare_text(p["text"]).split()
    out.append({"index": p["index"], "after": [k for k, (x, y) in enumerate(zip(a, b)) if y == x + ","] if len(a) == len(b) else []})
print(json.dumps(out))`;
export function myinBreaths(paragraphs) {
  const none = paragraphs.map((p) => ({ index: p.index, after: [] }));
  if (process.env.VOICE_TIMING === "off" || !existsSync(path.join(myinPkg, "tools", "voice_timing", "voice_timing.py"))) return none;
  const result = spawnSync(myinPython, ["-c", BREATH_PY, myinPkg], { input: JSON.stringify(paragraphs), encoding: "utf8", maxBuffer: 8e6, timeout: 300_000,
    env: { ...process.env, PYTHONIOENCODING: "utf-8" } });
  if (result.status !== 0) throw Object.assign(new Error(`breath model exited with ${result.status}: ${String(result.stderr).slice(-300)}`), { code: "WORKER_BREATH_FAILED" });
  return JSON.parse(result.stdout.trim().split("\n").pop());
}

/** Process one v13 breath job; an OS without this step (older deploy) answers 400, which counts as no job. */
export async function processMyinBreath() {
  if (!myinPkg) return false;
  const job = await call({ action: "myin_breath_claim" }).catch(() => ({ idle: true }));
  if (job.idle) return false;
  const lease = { runId: job.runId, lease: job.lease };
  current = { step: "breath" };
  try {
    const breaths = myinBreaths(job.paragraphs);
    const saved = await call({ action: "myin_breath_complete", ...lease, breaths });
    console.log(`myin breath ready: ${job.runId} (${saved.commas} commas)`);
  } catch (error) {
    console.error(`myin breath failed: ${job.runId}: ${error.message}`);
    await call({ action: "myin_fail", ...lease, code: String(error.code ?? "WORKER_BREATH_FAILED") }).catch(() => {});
  } finally {
    current = null;
  }
  return true;
}

// 숏폼 레퍼런스 받기 (owner direction 2026-10-28: "썸네일 카피, 화면 첫 부분 헤드 카피가 가장 중요해"): each reference's thumbnail, a sheet
// of its first three seconds (two frames a second) and its words (faster-whisper small, as stage_words), then the video is deleted.
// Only the hosts the OS allows reach yt-dlp, after "--" so no link can pass as an option. Render PC only (staff PCs have no yt-dlp).
const REF_HOSTS = ["youtube.com", "youtu.be", "instagram.com", "facebook.com", "tiktok.com"];
const refHostOk = (link) => { try { const url = new URL(link); return url.protocol === "https:" && REF_HOSTS.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`)); } catch { return false; } };
const REF_WORDS_PY = `import json, sys
from faster_whisper import WhisperModel
m = WhisperModel("small", device="cpu", compute_type="int8")
out = {}
for path in sys.argv[1:]:
    segs, _ = m.transcribe(path, language="ko", vad_filter=True)
    out[path] = "\\n".join(f"{s.start:.1f} {s.text.strip()}" for s in segs)
print(json.dumps(out, ensure_ascii=False))`;
export async function processShortRefs() {
  const job = await call({ action: "short_refs_claim" }).catch(() => ({ idle: true }));
  if (job.idle) return false;
  const lease = { jobId: job.jobId, lease: job.lease };
  current = { step: "short_refs" };
  const dir = mkdtempSync(path.join(os.tmpdir(), "short-refs-"));
  const env = withTools(process.env);
  try {
    const results = [], wavs = new Map();
    for (const item of job.items) {
      const result = { index: item.index, ok: false, title: "", durationSeconds: null, transcript: "", thumb: false, sheet: false, error: "", views: null, likes: null, followers: null };
      results.push(result);
      if (!refHostOk(item.url)) { result.error = "받을 수 없는 주소예요"; continue; }
      const base = path.join(dir, `r${item.index}`);
      try {
        // The page's counts too (반응도 기준, 2026-10-28): yt-dlp prints NA for what a platform hides.
        // Only the allowed sites' own extractors (no generic or redirect pages), 2026-10-28 review.
        const printed = await runCapture("yt-dlp", ["--no-warnings", "--no-playlist", "--quiet", "--use-extractors", "youtube.*,instagram.*,tiktok.*,facebook.*", "--print", "after_move:%(title)s\t%(duration)s\t%(view_count)s\t%(like_count)s\t%(channel_follower_count)s", "--max-filesize", "150M",
          "--match-filter", "duration <= 600", "-f", "worst[height>=360]/worst", "--write-thumbnail", "--convert-thumbnails", "jpg", "-o", `${base}.%(ext)s`, "--", item.url], { env });
        // From the right: a tab inside a title must not shift the counts.
        const fields = printed.trim().split("\n").pop().split("\t");
        const [duration = "", views = "", likes = "", followers = ""] = fields.splice(-4);
        const title = fields.join(" ");
        const count = (value) => /^\d+$/.test(value) ? Number(value) : null;
        Object.assign(result, { title: title.slice(0, 300), durationSeconds: Number(duration) || null, views: count(views), likes: count(likes), followers: count(followers) });
        const video = readdirSync(dir).map((name) => path.join(dir, name)).find((file) => path.basename(file).startsWith(`r${item.index}.`) && !file.endsWith(".jpg"));
        if (!video) throw new Error("no video file");
        const sheet = `${base}-sheet.jpg`, wav = `${base}.wav`;
        spawnSync("ffmpeg", ["-v", "error", "-y", "-t", "3", "-i", video, "-vf", "fps=2,scale=360:-2,tile=3x2", "-frames:v", "1", sheet], { env });
        if (spawnSync("ffmpeg", ["-v", "error", "-y", "-t", "180", "-i", video, "-vn", "-ac", "1", "-ar", "16000", wav], { env }).status === 0) wavs.set(item.index, wav);
        rmSync(video, { force: true });
        if (existsSync(`${base}.jpg`)) { await upload(item.thumb, `${base}.jpg`, "image/jpeg"); result.thumb = true; }
        if (existsSync(sheet)) { await upload(item.sheet, sheet, "image/jpeg"); result.sheet = true; }
        result.ok = result.thumb || result.sheet;
        if (!result.ok) result.error = "화면을 뽑지 못했어요";
      } catch (error) {
        result.error = `영상을 받지 못했어요 (${String(error.message).slice(0, 120)})`;
      }
    }
    if (wavs.size) {
      const words = spawnSync(myinPython, ["-c", REF_WORDS_PY, ...wavs.values()], { encoding: "utf8", maxBuffer: 8e6, timeout: 900_000, env: { ...env, PYTHONIOENCODING: "utf-8" } });
      const said = words.status === 0 ? JSON.parse(words.stdout.trim().split("\n").pop()) : {};
      if (words.status !== 0) console.error(`short refs words: ${String(words.stderr).slice(-300)}`);
      for (const [index, wav] of wavs) { const result = results.find((row) => row.index === index); if (result) result.transcript = String(said[wav] ?? "").slice(0, 6000); }
    }
    const saved = await call({ action: "short_refs_complete", ...lease, results });
    console.log(`short refs ready: ${job.jobId} (${saved.ok}/${saved.of})`);
  } catch (error) {
    console.error(`short refs failed: ${job.jobId}: ${error.message}`);
    await call({ action: "short_refs_fail", ...lease, code: String(error.code ?? "WORKER_SHORT_REFS_FAILED") }).catch(() => {});
  } finally {
    rmSync(dir, { recursive: true, force: true });
    current = null;
  }
  return true;
}

/** 클립 원문 대조 (대표 2026-12-24): what is said in each part a person confirmed in 클립 준비 (tools/news/hear.py takes the sound and deletes
 *  it); the OS compares it with the 원고's 원문 before 제작. Render PC only, as 레퍼런스 받기. */
export async function processNewsClips() {
  const job = await call({ action: "news_clips_claim" }).catch(() => ({ idle: true }));
  if (job.idle) return false;
  const lease = { jobId: job.jobId, lease: job.lease };
  current = { step: "news_clips" };
  const dir = mkdtempSync(path.join(os.tmpdir(), "news-clips-"));
  try {
    const clips = path.join(dir, "clips.json"), out = path.join(dir, "heard.json");
    writeFileSync(clips, JSON.stringify(job.clips));
    const code = await runCode(myinPython, [path.join(newsDir, "hear.py"), clips, out], { env: { ...withTools(process.env), PYTHONIOENCODING: "utf-8" } });
    if (code !== 0) throw Object.assign(new Error(`hear.py exited with ${code}`), { code: "WORKER_NEWS_CLIPS_FAILED" });
    const saved = await call({ action: "news_clips_complete", ...lease, results: JSON.parse(readFileSync(out, "utf8")) });
    console.log(`news clips heard: ${job.jobId} (${saved.ok}/${saved.of})`);
  } catch (error) {
    console.error(`news clips failed: ${job.jobId}: ${error.message}`);
    await call({ action: "news_clips_fail", ...lease, code: String(error.code ?? "WORKER_NEWS_CLIPS_FAILED") }).catch(() => {});
  } finally {
    rmSync(dir, { recursive: true, force: true });
    current = null;
  }
  return true;
}

// 내 컴퓨터로 시안: his processed voice leaves the render PC byte for byte in parts under the voice bucket's 12 MB limit.
const VOICE_PART_BYTES = 10_000_000;
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
export async function uploadVoiceParts(file, urls) {
  const bytes = readFileSync(file), parts = Math.ceil(bytes.length / VOICE_PART_BYTES);
  if (parts > urls.length) { console.error(`myin voice: ${parts} parts is more than ${urls.length}; this video's drafts stay on the render PC`); return null; }
  const dir = mkdtempSync(path.join(os.tmpdir(), "myin-voice-"));
  try {
    for (let i = 0; i < parts; i++) {
      const part = path.join(dir, `part${i}.wav`);
      writeFileSync(part, bytes.subarray(i * VOICE_PART_BYTES, (i + 1) * VOICE_PART_BYTES));
      await upload(urls[i], part, "audio/wav");
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
  return { parts, bytes: bytes.length, sha256: sha256(bytes) };
}

/** 노는 컴퓨터가 대신 (2026-12-30): what stage 1 leaves besides the voice and words, sent up in the words bundle so another render PC's folder has it
 *  too — the 원고 and clips the r16 episode is made from, the timings 최신정보형 is cut by, the pace and style its 구독 대사 is read in. */
export const FOLDER_FILES = ["voice/os_voice/script.md", "voice/os_voice/timings.json", "voice/os_voice/voice_tempo.txt", "voice/os_voice/voice_style.txt", "r16-news.json"];
export const folderFiles = (work) => Object.fromEntries(FOLDER_FILES.filter((name) => existsSync(path.join(work, name))).map((name) => [name, readFileSync(path.join(work, name), "utf8")]));
const REBUILT = "rebuilt";
/**
 * 내 컴퓨터로 시안: the run's work folder as the render PC left it after stage 1 — a copy of the engine, its processed voice.wav
 * (downloaded, never recomputed: his sentence gaps come from a seeded random draw, so another run could shift every cue) and the
 * frozen transcription and subtitles.
 */
export async function myinRebuild(runId, seed, layout) {
  const work = path.join(myinWork, runId), voiceDir = path.join(work, "voice", "os_voice"), videoDir = path.join(work, "voice", "os_myin");
  // A voice fixed since this computer last took the run (최종 검토 피드백 → the render PC voiced it again) is taken again with its words.
  if (existsSync(path.join(videoDir, "words.json")) && existsSync(path.join(voiceDir, "voice.wav")) && sha256(readFileSync(path.join(voiceDir, "voice.wav"))) === seed.voice.sha256) return;
  if (!existsSync(work)) { mkdirSync(myinWork, { recursive: true }); copyEngine(layout === "short" ? myinPkgShort : myinPkg, work); }
  mkdirSync(voiceDir, { recursive: true }); mkdirSync(videoDir, { recursive: true });
  const parts = [];
  for (const url of seed.voice.urls) {
    const response = await fetch(url);
    if (!response.ok) throw Object.assign(new Error(`voice part ${response.status}`), { code: "WORKER_DOWNLOAD_FAILED" });
    parts.push(Buffer.from(await response.arrayBuffer()));
  }
  const voice = Buffer.concat(parts);
  if (voice.length !== seed.voice.bytes || sha256(voice) !== seed.voice.sha256)
    throw Object.assign(new Error("voice.wav differs from the render PC's"), { code: "MYIN_VOICE_MISMATCH" });
  const response = await fetch(seed.wordsUrl);
  if (!response.ok) throw Object.assign(new Error(`words bundle ${response.status}`), { code: "WORKER_DOWNLOAD_FAILED" });
  const bundle = await response.json();
  writeFileSync(path.join(voiceDir, "voice.wav"), voice);
  writeFileSync(path.join(voiceDir, "speech.txt"), bundle.speech);
  writeFileSync(path.join(videoDir, "subs_myin.ass"), bundle.subtitlesAss);
  writeFileSync(path.join(videoDir, "subs_qc.md"), bundle.subtitleQc ?? "");
  writeFileSync(path.join(videoDir, "words.json"), JSON.stringify(bundle.words));
  for (const name of ["r16", "r16-prepare.json"]) rmSync(path.join(work, name), { recursive: true, force: true });   // an episode of another voice (r16Episode makes it again)
  for (const name of FOLDER_FILES) if (typeof bundle.folder?.[name] === "string") writeFileSync(path.join(work, name), bundle.folder[name]);
  writeFileSync(path.join(voiceDir, "voice_tag.txt"), REBUILT);   // it has no sentence files to lend (voiceDonor)
  console.log(`myin work folder rebuilt from the OS: ${runId}`);
}

/**
 * Fish 동시 요청 (대표 2026-12-30): the render PCs voice with one Fish account, which takes only so many requests at a time over all of them, and
 * the engine gives a refused one (429) up after 14 seconds. Its requests go through this small relay on the PC itself (FISH_TTS_URL, which the
 * engine already reads): a refused request waits here and asks again, so voices made at once get slower, not stopped. What is sent stays the
 * same and is sent again only after a refusal, never once the engine has gone away. The rest (answers, 5xx) passes as it is.
 */
export const fishRelay = (upstream = "https://api.fish.audio/v1/tts", { patience = 200_000, pause = (n) => 1_000 * Math.min(10, 2 ** n) * (0.5 + Math.random()) } = {}) => new Promise((resolve, reject) => {
  let limit = "";
  const server = createServer(async (request, response) => {
    const gone = new AbortController();
    response.on("close", () => gone.abort());
    try {
      const chunks = []; for await (const chunk of request) chunks.push(chunk);
      // The engine pins its own model name; the video's (?model=, myinVoiceEnv) goes in its place (S3 Pro, 대표 2026-12-30).
      const model = new URL(request.url, "http://relay").searchParams.get("model") || request.headers.model || "";
      const { authorization = "", "content-type": type = "application/json" } = request.headers, until = Date.now() + patience;
      for (let n = 1; ; n += 1) {
        const answer = await fetch(upstream, { method: "POST", headers: { authorization, model, "content-type": type }, body: Buffer.concat(chunks), signal: gone.signal });
        const allowed = answer.headers.get("ratelimit-limit-concurrency") ?? "";
        if (allowed && allowed !== limit) console.log(`fish: ${limit = allowed} requests at a time on this plan`);
        const sound = Buffer.from(await answer.arrayBuffer());
        // The engine waits 300 s for an answer: before that it is told, and asks again itself.
        if (answer.status !== 429 || Date.now() >= until) { response.writeHead(answer.status, { "content-type": answer.headers.get("content-type") ?? "audio/wav" }); return response.end(sound); }
        await sleep(pause(n), undefined, { signal: gone.signal });
      }
    } catch { if (!response.headersSent) response.writeHead(502); response.end(); }
  });
  server.on("error", reject);
  server.listen(0, "127.0.0.1", () => { server.unref(); resolve(`http://127.0.0.1:${server.address().port}`); });
});
let fishUrl = "";   // this PC's relay, once the render PC's worker started it
/** The voice script in a package or work folder asks Fish through the relay, so on the model the OS names. */
export const asksRelay = (dir) => readText(path.join(dir, "tools", "mindmap_pipeline", "stage_voice.py")).includes("FISH_TTS_URL");
const s3Claim = () => fishUrl && asksRelay(myinPkg) ? { s3: true } : {};

/**
 * 로건 사람 말투 음성 (2026-10-29, OS 문서 A안): a run started with the OS's 「맥미니가 음성 만들기」 brings no voice files, and his patched
 * stage_voice asks Fish here sentence by sentence (two takes where the first breaks) with this PC's key (worker env FISH_API_KEY) and
 * the voice the OS sends. It no longer reuses the OS's paragraph files either, so an older run is voiced again the same way. Its
 * pause check needs torch · librosa · transformers, kept out of the render venv in MYIN_VOICE_PYTHON.
 */
export function myinVoiceEnv(job, base = process.env) {
  const onPc = job.paragraphs.every((paragraph) => !paragraph.url);
  // 키 없이 Fish (로건 요청 11-16 · 2단계): a staff computer asks Fish through the OS for the voice it leased, with its own staff key.
  const proxy = local && job.runId && job.lease ? `${osUrl}/api/v1/content/youtube-automation/local-render/fish?run=${job.runId}&lease=${job.lease}` : "";
  const key = proxy ? secret : base.FISH_API_KEY?.trim() ?? "", voice = job.fishVoice?.referenceId?.trim() || base.FISH_VOICE_ID?.trim() || "";
  if (onPc && (!key || !voice)) throw Object.assign(new Error("this render PC has no Fish key or voice to make the voice"), { code: "MYIN_VOICE_KEY_MISSING" });
  const model = job.fishVoice?.model ?? "";
  if (onPc && !proxy && !fishUrl && model && model !== "drama-3") throw Object.assign(new Error(`no relay to ask Fish for ${model}`), { code: "MYIN_VOICE_KEY_MISSING" });   // never read on the engine's own model
  const relay = fishUrl && model ? `${fishUrl}/?model=${encodeURIComponent(model)}` : fishUrl;
  // Without a key, his older stage_voice still only joins the OS files: placeholder keys pass its "keys present" check.
  return { onPc, python: base.MYIN_VOICE_PYTHON || myinPython,
    env: { ...base, PATH: ["/opt/homebrew/bin", base.PATH ?? ""].join(path.delimiter), PYTHONIOENCODING: "utf-8", FISH_API_KEY: key || "unused", FISH_VOICE_ID: voice || "unused", ...(proxy || relay ? { FISH_TTS_URL: proxy || relay } : {}) } };
}

/** Like runAsync, but never throws: what the process printed (stdout and stderr) and whether it ended well. */
const runOut = (command, args, options) => new Promise((resolve) => {
  if (isStopping()) return resolve({ ok: false, out: "" });
  const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"], ...options });
  children.add(child);
  child.on("exit", () => children.delete(child));
  let out = "";
  child.stdout.on("data", (chunk) => { out += chunk; process.stdout.write(chunk); });
  child.stderr.on("data", (chunk) => { out += chunk; process.stderr.write(chunk); });
  child.on("error", (error) => resolve({ ok: false, out: error.message }));
  child.on("exit", (code) => resolve({ ok: code === 0, out }));
});
/** His Korean report lines (「찾은 문장: …」 · 「목소리 업데이트: …」 or why not), without the model-loading noise. */
export const fixReport = (out) => String(out).replace(/\r/g, "").split("\n").map((line) => line.trim())
  .filter((line) => /[가-힣]/.test(line) && !/Loading weights|Redirects are currently/.test(line)).slice(-4).join("\n").slice(0, 600);

/**
 * 음성 사전 (로건 OS 요청 2026-10-30): voice_fix adds to the run's own copy of his dictionaries (읽기사전 · 어색문장모음). Until the OS keeps
 * them, the new lines go back into the package so the next video reads them; lines already there win, nothing is removed.
 */
export function mergeVoiceDictionaries(fromDir, toDir) {
  const read = (file) => { try { return JSON.parse(readFileSync(file, "utf8")); } catch { return null; } };
  const write = (file, value) => { const tmp = `${file}.tmp-${process.pid}`; writeFileSync(tmp, `${JSON.stringify(value, null, 1)}\n`); renameSync(tmp, file); };
  const readings = read(path.join(fromDir, "읽기사전.json")), liveReadings = read(path.join(toDir, "읽기사전.json"));
  const newReadings = readings && liveReadings ? Object.keys(readings).filter((key) => !(key in liveReadings)) : [];
  if (newReadings.length) write(path.join(toDir, "읽기사전.json"), { ...liveReadings, ...Object.fromEntries(newReadings.map((key) => [key, readings[key]])) });
  const tests = read(path.join(fromDir, "어색문장모음.json")), liveTests = read(path.join(toDir, "어색문장모음.json"));
  const ids = new Set((liveTests?.items ?? []).map((item) => item.id));
  const newTests = Array.isArray(tests?.items) && Array.isArray(liveTests?.items) ? tests.items.filter((item) => !ids.has(item.id)) : [];
  if (newTests.length) write(path.join(toDir, "어색문장모음.json"), { ...liveTests, items: [...liveTests.items, ...newTests] });
  return { readings: newReadings.length, tests: newTests.length };
}

/** 음성 사전 (phase ④): the run's copy reads what the OS keeps; his notes (keys starting with _, the file's 설명) stay. */
export function writeVoiceDictionaries(dir, dictionary) {
  const read = (file) => { try { return JSON.parse(readFileSync(file, "utf8")); } catch { return {}; } };
  const readings = read(path.join(dir, "읽기사전.json")), tests = read(path.join(dir, "어색문장모음.json"));
  const notes = Object.fromEntries(Object.entries(readings).filter(([key]) => key.startsWith("_")));
  writeFileSync(path.join(dir, "읽기사전.json"), `${JSON.stringify({ ...notes, ...dictionary.readings }, null, 1)}\n`);
  writeFileSync(path.join(dir, "어색문장모음.json"), `${JSON.stringify({ ...tests, items: dictionary.tests }, null, 1)}\n`);
}
/** The run's dictionaries after the voice, as the OS keeps them (notes left out), so lines voice_fix added reach the OS. */
export function readVoiceDictionaries(dir) {
  const read = (file) => { try { return JSON.parse(readFileSync(file, "utf8")); } catch { return null; } };
  const readings = read(path.join(dir, "읽기사전.json")), tests = read(path.join(dir, "어색문장모음.json"));
  if (!readings && !tests) return null;
  return { readings: Object.fromEntries(Object.entries(readings ?? {}).filter(([key, value]) => !key.startsWith("_") && typeof value === "string")),
    tests: Array.isArray(tests?.items) ? tests.items : [] };
}

/**
 * 자막 한꺼번에 고치기 (유쓰 요청 1/8): the OS sends stage 1's subtitles with the words people changed (same lines, same times). His
 * renderer draws the video's subtitles and writes subs_youtube.srt from this one file, so both follow it. An OS without edits sends none.
 */
export function writeSubtitles(videoDir, ass) {
  if (typeof ass === "string" && ass.includes("Dialogue:")) writeFileSync(path.join(videoDir, "subs_myin.ass"), ass);
}

/**
 * 채널 모양 (유쓰 요청 5/8): the video's pinned style laid over a copy of the storyboard, used only for drawing — the storyboard file
 * (and what goes back to the OS after the music match) stays as written. A tone goes into this run's own 톤앤매너.json as "os_channel"
 * for the diagram scenes that name none (only where the package has his tone tool); ending and logo where the storyboard says nothing.
 * Returns the storyboard file name for STORY.
 */
export const STYLE_THEME = "os_channel";
export function styleStoryboard(videoDir, myinDir, style, file = "myin_storyboard.json") {
  if (!style) return file;
  const story = JSON.parse(readFileSync(path.join(videoDir, file), "utf8"));
  if (style.tone && existsSync(path.join(myinDir, "myin_tone.py"))) {
    const toneFile = path.join(myinDir, "톤앤매너.json");
    let tones = {};
    try { tones = JSON.parse(readFileSync(toneFile, "utf8")); } catch { tones = {}; }
    writeFileSync(toneFile, `${JSON.stringify({ ...tones, [STYLE_THEME]: style.tone }, null, 1)}\n`);
    for (const scene of story.scenes ?? []) if (String(scene.type ?? "").startsWith("lib_") && !scene.theme) scene.theme = STYLE_THEME;
  }
  if (style.ending && story.ending === undefined) story.ending = style.ending;
  if (typeof style.logo === "boolean" && story.logo === undefined) story.logo = style.logo ? "on" : "off";
  const styled = file.replace(/\.json$/, "_styled.json");
  writeFileSync(path.join(videoDir, styled), JSON.stringify(story, null, 1));
  return styled;
}

/**
 * 고친 문장만 다시 (2026-11-16): a changed script used to be voiced from the first paragraph again (about an hour, every
 * paragraph paid). Each paragraph whose text an earlier voice of this video on this PC already has is copied in under its new number
 * (files cloned, its lists and sentence file pointed at the new folder) with a 「pNN_이전음성.txt」 note of the text; his stage_voice
 * keeps a paragraph whose note matches and makes only the rest. A reading added or changed since that voice (읽기사전) makes the
 * paragraphs with it again. Returns how many paragraphs were taken.
 */
export const REUSE_MARK = "_이전음성.txt";
/** The tempo a voice folder was made at (풀링형 낭독 D writes voice_tempo.txt; older voices are 1). */
export const voiceTempoOf = (voiceDir) => { try { return readFileSync(path.join(voiceDir, "voice_tempo.txt"), "utf8").trim() || "1"; } catch { return "1"; } };
/** The B-roll voice model a voice folder was made in (voice_tag.txt, 2026-11-30); "" = the voice the OS sends. */
export const voiceTagOf = (voiceDir) => { try { return readFileSync(path.join(voiceDir, "voice_tag.txt"), "utf8").trim(); } catch { return ""; } };
/** The earlier run whose voice a fresh voice may reuse: same tempo, so a sped-up voice never takes a paragraph at the old pace, and the same
 * voice (2026-11-30: the OS sees one voice, but a B-roll PC speaks in its own model — 1편 was voiced in the old one before that switch). */
export const voiceDonor = (donorWorks, tempo = "1", tag = "") => donorWorks.find((dir) => existsSync(path.join(dir, "voice", "os_voice", "speech.txt"))
  && voiceTempoOf(path.join(dir, "voice", "os_voice")) === tempo && voiceTagOf(path.join(dir, "voice", "os_voice")) === tag);
export function reuseEarlierVoice(work, texts, donorWorks, tempo = "1", voiceTag = "") {
  const voiceDir = path.join(work, "voice", "os_voice");
  const donor = voiceDonor(donorWorks, tempo, voiceTag);
  if (!donor) return 0;
  const from = path.join(donor, "voice", "os_voice");
  const json = (file) => { try { return JSON.parse(readFileSync(file, "utf8")); } catch { return {}; } };
  const readings = (dir) => json(path.join(dir, "tools", "voice_timing", "읽기사전.json"));
  const now = readings(work), then = readings(donor);
  const changed = [...new Set([...Object.keys(now), ...Object.keys(then)])].filter((key) => !key.startsWith("_") && now[key] !== then[key]);
  const old = readFileSync(path.join(from, "speech.txt"), "utf8").replace(/\r/g, "").split("\n").filter((line) => line.trim() && !line.startsWith("#SECTION"));
  const tag = (n) => `p${String(n).padStart(2, "0")}_`;
  const names = readdirSync(from), fixes = json(path.join(from, "고친문장.json")), carried = {};
  mkdirSync(voiceDir, { recursive: true });
  let taken = 0;
  texts.forEach((text, i) => {
    const k = old.findIndex((line, n) => line === text && existsSync(path.join(from, `${tag(n)}t.wav`)) && existsSync(path.join(from, `${tag(n)}문장.json`)));
    if (k < 0 || changed.some((key) => text.includes(key))) return;
    const a = tag(k), b = tag(i);
    for (const name of names) {
      if (!name.startsWith(a) || name.endsWith(REUSE_MARK)) continue;
      const target = path.join(voiceDir, b + name.slice(a.length));
      if (/\.(txt|json)$/.test(name)) writeFileSync(target, readFileSync(path.join(from, name), "utf8").split(from).join(voiceDir).split(a).join(b));
      else copyFileSync(path.join(from, name), target, fsConstants.COPYFILE_FICLONE);
    }
    for (const [key, value] of Object.entries(fixes)) if (key.startsWith(a)) carried[b + key.slice(a.length)] = value;
    writeFileSync(path.join(voiceDir, b.slice(0, -1) + REUSE_MARK), text);
    taken += 1;
  });
  if (Object.keys(carried).length) writeFileSync(path.join(voiceDir, "고친문장.json"), JSON.stringify(carried, null, 1));
  return taken;
}

/** Process one v13 words job; returns false when there is none (or this PC has no v13 package). */
// 롱폼에서 나온 숏폼 (「롱폼 재활용 숏폼 정본」 §1~§2): no new voice. The longform run's voice on this PC is cut at the OS's voice times,
// each moved into the silence nearby (−40 dB, ≥ 0.1 s, within 0.5 s; 0.2 s kept after the last word), joined and sped 1.25× (pitch kept).
/** silences: [start, end][] from ffmpeg silencedetect; cuts: the transcript's [start, end] per part. */
export function snapCuts(cuts, silences, near = 0.5) {
  const closest = (list, t, key) => list.filter((x) => Math.abs(x[key] - t) <= near).sort((x, y) => Math.abs(x[key] - t) - Math.abs(y[key] - t))[0];
  return cuts.map(([s, e]) => {
    const before = closest(silences, s, 1), after = closest(silences, e, 0);
    const start = before ? Math.max(before[0], before[1] - 0.1) : Math.max(0, s - 0.05);
    const end = after ? Math.min(after[1], after[0] + 0.2) : e + 0.1;
    return [Math.round(start * 1000) / 1000, Math.round(Math.max(end, start + 0.2) * 1000) / 1000];
  });
}
export function recycleVoice(job, voiceDir) {
  const src = path.join(myinWork, job.recycle.from, "voice", "os_voice", "voice.wav");
  if (!existsSync(src)) throw Object.assign(new Error("the longform's voice is not on this render PC"), { code: "MYIN_RECYCLE_NO_VOICE" });
  const report = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", src, "-af", "silencedetect=n=-40dB:d=0.1", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }).stderr ?? "";
  const starts = [...report.matchAll(/silence_start: (-?[\d.]+)/g)].map((m) => Number(m[1])), ends = [...report.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]));
  const cuts = snapCuts(job.recycle.cuts, starts.map((a, i) => [a, ends[i] ?? a + 0.1]));
  const parts = cuts.map(([a, b], i) => `[0:a]atrim=${a}:${b},asetpts=PTS-STARTPTS[p${i}]`).join(";");
  const join = `${cuts.map((_, i) => `[p${i}]`).join("")}concat=n=${cuts.length}:v=0:a=1,atempo=1.25[out]`;
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", src, "-filter_complex", `${parts};${join}`, "-map", "[out]", "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", path.join(voiceDir, "voice.wav")]);
  writeFileSync(path.join(voiceDir, "speech.txt"), `${job.paragraphs.map((p) => p.text).join("\n")}\n`);
  // 대본 맞춤도 롱폼에서 나온 숏폼에: the cut voice is its one paragraph (p00_t.wav = the voice itself, already 1.25×), so the aligner
  // times the script's own words in it; a run of several paragraphs has no known joins and is heard as before.
  for (const file of ["timings.json", "p00_t.wav"]) rmSync(path.join(voiceDir, file), { force: true });
  if (job.paragraphs.length === 1) {
    copyFileSync(path.join(voiceDir, "voice.wav"), path.join(voiceDir, "p00_t.wav"));
    const dur = seconds(path.join(voiceDir, "voice.wav"));
    writeFileSync(path.join(voiceDir, "timings.json"), JSON.stringify({ sections: [], paragraphs: [{ i: 0, start: 0, dur, text: job.paragraphs[0].text }], total: dur }));
  }
  console.log(`myin voice recycled from ${job.recycle.from}: ${cuts.map(([a, b]) => `${a}–${b}`).join(", ")} s`);
}

// B-roll 에세이형 (대표 2026-11-30, sample S4 + longer sentence pauses): the owner's own pitch, calm 「읊조리듯 독백하듯」 — a direction the
// engine puts only in the Fish request (stage_voice VOICE_DIRECTION; words, checks and subtitles never see it), less expressive takes,
// longer pauses between sentences (SENT_GAP_MIN counts the whole non-speech span) and paragraphs, no 1.1×.
// Its own voice (대표 2026-11-30, sample 「공명맞춤」): a Fish model cloned from the owner's narration on the reference videos' mic. The id
// sits only in the B-roll PC's worker.local.env (BROLL_FISH_VOICE_ID); VOICE_REF=1 keeps the second voice id out. The engine's EQ (it cuts
// 8.5–11 kHz, that mic's brightness) is replaced by BROLL_VOICE_EQ from the same env — an ffmpeg -af chain matching the real recording's
// low resonance and top (the owner's pick) — or off when it is not set. A PC without the id takes no B-roll voice, so a B-roll video never
// comes out in the other voice.
const brollFishVoice = process.env.BROLL_FISH_VOICE_ID?.trim() ?? "";
const brollVoiceTag = brollFishVoice ? createHash("sha256").update(brollFishVoice).digest("hex").slice(0, 12) : "";   // voice_tag.txt (voiceDonor)
const BROLL_MODEL = brollFishVoice ? { FISH_VOICE_ID: brollFishVoice, VOICE_REF: "1", VOICE_EQ: process.env.BROLL_VOICE_EQ?.trim() || "off" } : {};
// 영상 목소리 「밝은 B-roll 목소리」 (대표 2026-12-07, 시안 C, every longform format): the same model and EQ read brightly — a livelier
// direction and takes (temperature 0.6) — at the format's own timing: a 낭독 D longform keeps 1.1×, its paragraph gap and the usual sentence
// gaps; B-roll 에세이형 keeps 1.0 and its long pauses ("broll-bright").
const BROLL_PAUSES = { SENT_GAP_MIN: "0.8", VOICE_PARA_GAP: "0.6" };
const BRIGHT_TONE = { VOICE_DIRECTION: "[밝고 또렷하게, 친근하게 설명하듯, 적당히 힘 있게]", VOICE_TEMP: "0.6" };
// 숏폼 포맷 목소리 (대표 2026-12-09 「B-roll 차분한 스타일이 너무 차분하다」): the references read at 5.5–7 syllables a second with almost no
// pauses (F1 · F2 · F3 · F5) — Fish 1.12 with a lively direction and freer takes is 6.2 (the calm one 5.0), sentence gaps cut to the
// edited profile with no 0.35 s floor; the kinetic one reads low and weighty like its references (133–189 wpm, long pauses).
const SHORT_PACE = { VOICE_TIMING_PROFILE: "edited", SENT_GAP_MIN: "0.12", VOICE_PARA_GAP: "0.2", VOICE_PAUSE_TO: "0.3" };
const SHORT_LIVELY = { VOICE_SPEED: "1.12", VOICE_TEMP: "0.75", VOICE_TOP_P: "0.75", ...SHORT_PACE, ...BROLL_MODEL };
// 통일판 (대표 2026-12-13 「이 버전으로 음성 통일하자」「B-roll도 통일」): one direction for every longform voice, at M2's speed and pauses.
const COMMON_VOICE = { VOICE_DIRECTION: "[확신에 차서 단호하게, 힘 있고 또렷하게, 상대를 설득하려고 밀어붙이듯, 자신 있게 말하듯]", VOICE_TEMP: "0.3", VOICE_TOP_P: "0.45",
  VOICE_TEMPO: "1", VOICE_PAUSE_TO: "99", ...BROLL_MODEL };
const PLAIN_DIRECTION = "[할 말은 하는 사람처럼 담백하고 또렷하게, 화내지 않고]";
export const VOICE_STYLES = {
  broll: { VOICE_DIRECTION: "[감정을 가라앉히고, 낮고 조용하게, 담담하게 혼잣말하듯]", VOICE_TEMP: "0.3", ...BROLL_PAUSES, ...BROLL_MODEL },
  bright: { ...BRIGHT_TONE, ...BROLL_MODEL },
  "broll-bright": { ...BRIGHT_TONE, ...BROLL_PAUSES, ...BROLL_MODEL },
  // 직원 QA 12-09 「1번 속도감이 더 있어야 · 2번 훨씬 빠르게 · 6번 지금보다 빨라야」: these three read faster than the other short voices
  "short-letterbox": { VOICE_DIRECTION: "[흥미로운 이야기를 들려주듯 생생하게, 억양을 살려서, 빠르고 힘 있게]", ...SHORT_LIVELY, VOICE_SPEED: "1.2", SENT_GAP_MIN: "0.06" },
  "short-toon": { VOICE_DIRECTION: "[친구에게 털어놓듯 담담하고 또렷하게, 짧게 끊어서 빠르게]", ...SHORT_LIVELY, VOICE_SPEED: "1.2", SENT_GAP_MIN: "0.06" },
  // 13번 브이로그 자막 (대표 2026-12-17): the person it happened to, telling it to a friend
  // 브이로그 자막 reads in the format's own Fish voice (the OS sends it as the run's voice): not the B-roll model, and no EQ made for that mic.
  "short-vlog": { VOICE_DIRECTION: "[친구에게 내 얘기를 들려주듯 편안하고 밝게, 또렷하게, 가볍게 웃으며 말하듯]", VOICE_SPEED: "1.15", VOICE_TEMP: "0.75", VOICE_TOP_P: "0.75",
    ...SHORT_PACE, SENT_GAP_MIN: "0.08", VOICE_REF: "1", VOICE_EQ: "off" },
  "short-listcard": { VOICE_DIRECTION: "[또렷하고 힘 있게, 하나씩 짚어 주듯 빠른 호흡으로]", ...SHORT_LIVELY, VOICE_SPEED: "1.25", SENT_GAP_MIN: "0.08" },
  "short-explainer": { VOICE_DIRECTION: "[신기한 걸 알려 주듯 생기 있게, 빠르고 또렷하게]", ...SHORT_LIVELY },
  "short-quiz": { VOICE_DIRECTION: "[퀴즈를 내듯 밝고 생기 있게, 빠르고 또렷하게, 듣는 사람에게 말을 걸듯]", ...SHORT_LIVELY },
  "short-kinetic": { VOICE_DIRECTION: "[낮고 묵직하게, 단호하게, 한 마디 한 마디 힘주어]", VOICE_SPEED: "1.12", VOICE_TEMP: "0.6", VOICE_TOP_P: "0.7",
    VOICE_TIMING_PROFILE: "mid", SENT_GAP_MIN: "0.2", VOICE_PARA_GAP: "0.3", ...BROLL_MODEL },
  // 유튜브 공통 음성 로직 정본 (대표 2026-12-12): the engine reads a paragraph whole (VOICE_LOGIC, voice_timing/voice_logic.py) in takes
  // picked by transcript, never stretched or sped up (no 낭독 D); L2 keeps the AI's pauses, M2 refits them to heard lengths.
  m2: { ...COMMON_VOICE, VOICE_LOGIC: "M2", VOICE_SPEED: "1.04", VOICE_PARA_GAP: "0.6,0.75" },
  l2: { ...COMMON_VOICE, VOICE_LOGIC: "L2", VOICE_SPEED: "0.96", VOICE_PARA_GAP: "1.1,1.2" },
  // 차분판 (대표 2026-12-21, 음성 정본 v17): B-roll 에세이형 on the 통일판 path and pauses, read calmly at 1.0.
  calm: { ...COMMON_VOICE, VOICE_LOGIC: "M2", VOICE_DIRECTION: "[담담하게, 혼잣말하듯, 낮고 차분하게]", VOICE_SPEED: "1.0", VOICE_PARA_GAP: "0.6,0.75" },
  // 담백판 (대표 2026-12-21 「음성이 너무 차분한 것 같애」 → sample B 「B안으로 하되 속도는 지금 차분판 속도 그대로」): 차분판's path, pauses and
  // 1.0 with a plainer, clearer direction. New B-roll voices read in it; calm stays for voices already made in it (voice_style.txt).
  plain: { ...COMMON_VOICE, VOICE_LOGIC: "M2", VOICE_DIRECTION: PLAIN_DIRECTION, VOICE_SPEED: "1.0", VOICE_PARA_GAP: "0.6,0.75" },
  // 담백판 at 1.05 (대표 2026-12-23 「담백판 1.05배로 하자」): 관점형 longforms. Its own name, so the two speeds never lend each other paragraphs.
  plain105: { ...COMMON_VOICE, VOICE_LOGIC: "M2", VOICE_DIRECTION: PLAIN_DIRECTION, VOICE_SPEED: "1.05", VOICE_PARA_GAP: "0.6,0.75" },
  // 숏폼 담백판 (대표 2026-12-24 「담백판 1.2로」, sample 2_담백판_1.2_짧은쉼): 1.2 with every sentence gap 0.10–0.14 s, and no 1.25× after it.
  plain12: { ...COMMON_VOICE, VOICE_LOGIC: "M2", VOICE_DIRECTION: PLAIN_DIRECTION, VOICE_SPEED: "1.2", VOICE_PARA_GAP: "0.6,0.75", VOICE_SENT_GAP: "0.10,0.14" },
};
/** 숏폼 담백판: the short package's own stage_voice cannot read a paragraph whole (VOICE_LOGIC). The longform's, carried beside it
 *  (tools/plain_voice), takes its place in this one video's folder, so the other short voices keep the engine they were tuned on. */
export function plainShortVoice(work) {
  const tools = path.join(work, "tools"), from = path.join(tools, "plain_voice");
  if (!existsSync(path.join(from, "stage_voice.py"))) throw Object.assign(new Error("this short package has no tools/plain_voice"), { code: "MYIN_SHORT_VOICE_MISSING" });
  rmSync(path.join(tools, "voice_timing"), { recursive: true, force: true });
  cpSync(path.join(from, "voice_timing"), path.join(tools, "voice_timing"), { recursive: true });
  cpSync(path.join(from, "stage_voice.py"), path.join(tools, "mindmap_pipeline", "stage_voice.py"));
}
const D_TEMPO = "1.1", D_PARA_GAP = "0.27";   // 낭독 D: 0.3 s between paragraphs before the 1.1× (the sample the owner chose)
/** The CTA lines of a run are voiced at its narration's pace (stage_cta → the same make_paragraph). */
// A voice folder made in a style says which (voice_style.txt), so a later 「이 문장 다시」 take, a CTA line or a voice fix speaks in the same
// style, and a voice made before it is never re-voiced in it. "" = the OS's voice.
export const voiceStyleOf = (voiceDir) => { try { const style = readFileSync(path.join(voiceDir, "voice_style.txt"), "utf8").trim(); return Object.hasOwn(VOICE_STYLES, style) ? style : ""; } catch { return ""; } };
/** The style a fresh voice is made in: the OS's own style (m2 · l2 · calm · plain · plain105, 숏폼 plain12), else B-roll 에세이형 calm unless its 영상 목소리 is bright, else the run's 영상 목소리. */
export const jobVoiceStyle = (job) => ["m2", "l2", "calm", "plain", "plain105", "plain12"].includes(job.voiceStyle) ? job.voiceStyle
  : job.renderer === "broll" ? job.voiceStyle === "bright" ? "broll-bright" : "broll"
  : Object.hasOwn(VOICE_STYLES, `short-${job.shortFormat}`) ? `short-${job.shortFormat}` : job.voiceStyle === "bright" ? "bright" : "";
/** voice_tag.txt (voiceDonor): the model, and the style when it is not the first B-roll one, so a bright voice never lends to a calm one. */
const styleTag = (style) => !style || !brollVoiceTag ? "" : style === "broll" ? brollVoiceTag : `${brollVoiceTag}-${style}`;
const ctaAtVoicePace = (speaker, work) => {
  const voiceDir = path.join(work, "voice", "os_voice"), tempo = voiceTempoOf(voiceDir), style = voiceStyleOf(voiceDir);
  if (tempo !== "1") speaker.env.VOICE_TEMPO = tempo;
  if (style) Object.assign(speaker.env, VOICE_STYLES[style]);
  return speaker;
};

export async function processMyinWords() {
  if (!myinPkg || (local && !localVoice())) return false;
  const job = await call({ action: "myin_claim", ...(local ? { engine: engine() } : { ...shortClaim, ...brollVoiceClaim, ...basicClaim, ...r16Claim, ...screenClaim, ...s3Claim(), ...pcField }) });
  if (job.idle) return false;
  current = { step: "download", runId: job.runId };
  const lease = { runId: job.runId, lease: job.lease };
  try {
    const work = path.join(myinWork, job.runId);
    if (!existsSync(work)) { mkdirSync(myinWork, { recursive: true }); execFileSync("cp", ["-c", "-R", job.layout === "short" ? myinPkgShort : myinPkg, work]); }
    const voiceJob = "os_voice", videoJob = "os_myin"; // fixed names: the clone belongs to this one video
    const voiceDir = path.join(work, "voice", voiceJob);
    mkdirSync(voiceDir, { recursive: true });
    const speaker = myinVoiceEnv(job);
    // 낭독 D (대표 2026-11-25: 풀링형, then every longform): Fish 0.94 as always, then each paragraph sound 1.1× (pitch kept) and 0.3 s
    // between paragraphs before that speed-up — the engine does it where it writes pNN_t.wav, so the words, subtitles, checks and
    // re-voiced paragraphs all use the faster sound. The OS says the run's pace; a voice that already exists keeps the pace it was made at.
    const made = existsSync(path.join(voiceDir, "voice.wav"));
    const style = made ? voiceStyleOf(voiceDir) : jobVoiceStyle(job);
    const tempo = made ? voiceTempoOf(voiceDir) : VOICE_STYLES[style]?.VOICE_TEMPO ?? (job.renderer === "broll" ? "1" : job.voiceTempo === D_TEMPO || job.pulling ? D_TEMPO : "1");
    if (tempo !== "1") Object.assign(speaker.env, { VOICE_TEMPO: tempo, VOICE_PARA_GAP: D_PARA_GAP });
    if (style) Object.assign(speaker.env, VOICE_STYLES[style]);
    if (!made && style === "plain12") plainShortVoice(work);
    // An older package (a 숏폼's own) would ask Fish on the model written in it: stop instead of a voice on another model.
    if (speaker.onPc && !job.recycle && !local && !["", "drama-3"].includes(job.fishVoice?.model ?? "") && !asksRelay(work)) throw Object.assign(new Error("this package's voice script cannot take the video's Fish model"), { code: "MYIN_VOICE_KEY_MISSING" });
    // 문장별 연기 지시 (대표 2026-12-16): the OS's [지시, 문장] rows for this voice; the engine puts 「[지시] 」 before each sentence it
    // sends to Fish and drops takes where a direction was read aloud. A voice keeps the rows it was made with (fixes, CTA lines).
    const sentDirs = path.join(voiceDir, "sent_dirs.json");
    if (!made && job.sentDirs) writeFileSync(sentDirs, JSON.stringify(job.sentDirs));
    if (existsSync(sentDirs)) speaker.env.VOICE_SENT_DIRS = sentDirs;
    for (const paragraph of speaker.onPc || job.recycle ? [] : job.paragraphs) {
      const n = String(paragraph.index).padStart(2, "0");
      const raw = path.join(voiceDir, `p${n}_raw.wav`), pcm = path.join(voiceDir, `p${n}.wav`);
      if (existsSync(pcm)) continue;
      await fetchTo(paragraph.url, raw);
      execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", raw, "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", pcm]); // his exact conversion
    }
    const script = path.join(voiceDir, "script.md");
    writeFileSync(script, job.scriptMarkdown);
    const { env } = speaker;
    // 음성 확인·수정 (로건 OS 요청 2026-10-30): memos redo only their sentences in this video's voice (his voice_fix); the rest stays.
    // A 최종 검토 memo (video) carries the video's time, which his time map from the last full render turns into the voice's.
    const fixes = Array.isArray(job.fixes) ? job.fixes : [];
    const timing = path.join(work, "tools", "voice_timing");
    const fixed = [];
    let patch = false, auto = false;
    const hasVoice = existsSync(path.join(voiceDir, "voice.wav")), hasTool = existsSync(path.join(timing, "voice_fix.py"));
    if (job.dictionary && existsSync(timing)) writeVoiceDictionaries(timing, job.dictionary);
    // 바뀐 문단만 다시 듣기 (요청 3번의 5): what the voice before this one was heard as, per paragraph sound — the words and the voice
    // check keep it for the paragraphs whose sound stays the same (tools/myin_words.py).
    const out = path.join(work, "voice", videoJob), before = path.join(voiceDir, "before.json");
    rmSync(before, { force: true });
    if (job.recycle) {
      current.step = "voice cut";
      recycleVoice(job, voiceDir);
    } else if (fixes.length && hasVoice && hasTool) {
      current.step = "voice fix";
      await runOut(myinPython, [wordsScript, "snap", voiceDir, out, before]);
      const defer = readFileSync(path.join(timing, "voice_fix.py"), "utf8").includes("--assemble");   // packages from 2026-11-25 on
      let deferred = false;
      // 한 문장 고치기 ② (대표 2026-11-26): a fix asked on the finished video keeps every time — the paragraphs voiced again are fitted to
      // the sound they replace — so only the sound is mixed again over the picture already drawn. A pause edit moves times by design.
      patch = Boolean(job.patch) && defer && !fixes.some((fix) => fix.pause) && existsSync(path.join(out, PATCH_RAW));
      auto = Boolean(job.autoFix) && defer;
      if (patch || auto) keepParagraphSounds(voiceDir);
      counting("문장", fixes.length, () => fixed.length);
      for (const fix of fixes) {
        // 테이크 바꾸기 · 앞뒤 쉼 (요청 2번, 2026-11-17): our script with the engine's own joins — another take the voice made, or more pause; no Fish.
        if (fix.take || fix.pause) {
          const args = fix.take ? ["take", String(fix.take.p), fix.take.text, fix.take.name] : ["pause", String(fix.pause.p), fix.pause.text, String(fix.pause.before), String(fix.pause.after)];
          const result = await runOut(speaker.python, [voiceEditScript, voiceJob, ...args], { cwd: path.join(work, "tools", "mindmap_pipeline"), env });
          fixed.push({ memo: fix.memo, ok: result.ok, report: fixReport(result.out) });
          continue;
        }
        const result = await runOut(speaker.python, ["voice_fix.py", voiceJob, "--memo", fix.memo, ...(fix.say ? ["--say", fix.say] : []), ...(fix.read ? ["--read", fix.read] : []),
          ...(fix.video ? ["--video", "--video_work", videoJob] : [])], { cwd: timing, env: defer ? { ...env, VOICE_FIX_DEFER: "1" } : env });
        fixed.push({ memo: fix.memo, ok: result.ok, report: fixReport(result.out) });
        deferred ||= defer;
      }
      // voice.wav once for the round (2026-11-25: 18 fixes rebuilt the 68 MB voice 18 times); a take or pause edit in between already joins the new sounds.
      if (patch) patch = await fitParagraphSounds(speaker, voiceDir, env);
      // A fitted paragraph is joined in again even after take edits only (they join by themselves, before the fit).
      if (deferred || patch) await runAsync(speaker.python, ["voice_fix.py", voiceJob, "--assemble"], { cwd: timing, env });
      if (patch) patch = sameTimes(readJson(path.join(voiceDir, PATCH_KEPT, "timings.json")), readJson(path.join(voiceDir, "timings.json")));
      if (job.patch) console.log(`myin voice fix: ${patch ? "times kept — the sound goes over the drawn video" : "times moved — back to ④ for the full video"}`);
      // Without the OS's dictionary (an older OS) new lines go back into the package instead.
      if (fixed.some((fix) => fix.ok) && !job.dictionary) mergeVoiceDictionaries(timing, path.join(job.layout === "short" ? myinPkgShort : myinPkg, "tools", "voice_timing"));
    } else if (fixes.length) {
      // Never voice a whole video again for a memo: it stays as it was and the screen says why.
      const why = !hasTool ? "이 영상은 문장만 다시 만드는 도구가 없는 패키지로 시작했어요." : "영상 만드는 컴퓨터에 이 영상의 음성 작업 폴더가 없어요.";
      for (const fix of fixes) fixed.push({ memo: fix.memo, ok: false, report: why });
      if (!hasVoice) throw Object.assign(new Error("the voice to fix is gone from this render PC"), { code: "MYIN_VOICE_FIX_NO_VOICE" });
    } else {
      const earlier = (Array.isArray(job.earlier) ? job.earlier : []).filter((id) => /^[0-9a-f-]{36}$/.test(id)).map((id) => path.join(myinWork, id));
      const tag = styleTag(style);
      const reused = earlier.length && !existsSync(path.join(voiceDir, "voice.wav")) ? reuseEarlierVoice(work, job.paragraphs.map((p) => p.text), earlier, tempo, tag) : 0;
      if (reused) console.log(`myin voice: ${reused}/${job.paragraphs.length} paragraphs kept from an earlier voice of this video`);
      const donor = reused ? voiceDonor(earlier, tempo, tag) : null;   // as reuseEarlierVoice picks it
      if (donor) await runOut(myinPython, [wordsScript, "snap", path.join(donor, "voice", "os_voice"), path.join(donor, "voice", "os_myin"), before]);
      current.step = "narration";
      const from = Date.now();
      counting("문단", job.paragraphs.length, () => narrated(voiceDir, from));
      try { await runAsync(speaker.python, ["stage_voice.py", script, voiceJob], { cwd: path.join(work, "tools", "mindmap_pipeline"), env }); }
      finally { for (const name of readdirSync(voiceDir)) if (name.endsWith(REUSE_MARK)) rmSync(path.join(voiceDir, name), { force: true }); }
      if (tempo !== "1") writeFileSync(path.join(voiceDir, "voice_tempo.txt"), tempo);
      if (style) writeFileSync(path.join(voiceDir, "voice_style.txt"), style);
      if (tag) writeFileSync(path.join(voiceDir, "voice_tag.txt"), tag);
    }
    // 들어 볼 문장 (his voice_audit): every sentence scored for breaks and long runs, worst first; stage 1 lists the ones worth a listen.
    // It runs beside the read check and the pause check (2026-11-25: 12 of the first pass's 17 minutes were these three one after another).
    const voiceAudit = async () => {
      if (!(speaker.onPc && !job.recycle && existsSync(path.join(timing, "voice_audit.py")))) return null;
      const file = path.join(voiceDir, "audit.json");
      const some = existsSync(before) && (await runOut(speaker.python, [wordsScript, "audit", voiceDir, before, file], { cwd: timing, env })).ok;
      const result = some ? { ok: true } : await runOut(speaker.python, ["voice_audit.py", voiceDir, file], { cwd: timing, env });
      try { return result.ok ? JSON.parse(readFileSync(file, "utf8")) : null; } catch { return null; }
    };
    // 발음 확인 (대표 요청 2026-11-22): words both faster-whisper small and medium heard differently from the script (tools/myin_read_check.py).
    // Only paragraph sounds that changed are heard again. MYIN_READ_CHECK=off skips it; a failure only leaves the list out.
    const readCheck = async () => {
      if (!(speaker.onPc && !job.recycle && process.env.MYIN_READ_CHECK !== "off" && existsSync(path.join(voiceDir, "timings.json")))) return null;
      const file = path.join(voiceDir, "misreads.json");
      rmSync(file, { force: true });
      if (!(await runOut(myinPython, [readCheckScript, voiceDir, file])).ok) return null;
      try { return JSON.parse(readFileSync(file, "utf8")); } catch { return null; }
    };
    // 쉼 검사 (로건 11-24, 대표 낭독 규칙): 띄워 읽음 · 덩어리 끊김 · 붙여 읽음 · 낱말 안 끊김, by the engine's own script when the run's
    // package carries it (tools/voice_timing/pause_check_myin.py). MYIN_PAUSE_CHECK=off skips it; a failure only leaves the list out.
    // It runs after the read check, which leaves its small-model words in pause_check_cache.json, so whisper small is not run twice.
    const pauseScript = path.join(timing, "pause_check_myin.py");
    const pauseCheck = async () => {
      if (!(speaker.onPc && !job.recycle && process.env.MYIN_PAUSE_CHECK !== "off" && existsSync(pauseScript) && existsSync(path.join(voiceDir, "timings.json")))) return null;
      const file = path.join(voiceDir, "pauses.json");
      rmSync(file, { force: true });
      if (!(await runOut(myinPython, [pauseScript, voiceDir, file], { cwd: timing })).ok) return null;
      // 음이탈 · 높아진 채 이어짐 (한 문장 고치기 ③, 대표 귀로 맞춘 기준): added to the same list, so those paragraphs are voiced again too.
      if (process.env.MYIN_CRACK_CHECK !== "off") await runOut(myinPython, [crackScript, voiceDir, file]);
      try { return JSON.parse(readFileSync(file, "utf8")); } catch { return null; }
    };
    current.step = "voice check";
    const checks = () => Promise.all([voiceAudit(), readCheck().then(async (found) => [found, await pauseCheck()])]);
    let [audit, [misreads, pauses]] = await checks();
    // 영상 QA 음성 (2026-12-22): the round nobody asked for keeps the earlier sound of a paragraph whose new reading checks worse — two of
    // one video's four odd places were readings of this round.
    const worse = auto && pauses ? worseParagraphs(keptChecks(voiceDir), { pauses, misreads }) : [];
    if (worse.length) {
      restoreParagraphs(voiceDir, worse);
      await runAsync(speaker.python, ["voice_fix.py", voiceJob, "--assemble"], { cwd: timing, env });
      [audit, [misreads, pauses]] = await checks();
      console.log(`myin voice fix: ${worse.length} paragraphs kept as they were (the new reading checked worse)`);
    }
    const speech = readFileSync(path.join(voiceDir, "speech.txt"), "utf8");
    const spoken = speech.replace(/\r/g, "").split("\n").filter((line) => line.trim() && !line.startsWith("#SECTION"));
    if (spoken.length !== job.paragraphs.length || spoken.some((text, i) => text !== job.paragraphs[i].text))
      throw Object.assign(new Error("speech.txt differs from the OS paragraphs"), { code: "MYIN_PARAGRAPHS_MISMATCH" });
    current.step = "drawing";
    const myinDir = path.join(work, "tools", "myin_pipeline");
    // 대본 맞춤: the script's words timed in the sound; a run heard before (or a PC without the aligner) is heard as before.
    const aligned = alignsWords(out) && (await runOut(path.join(alignRoot, "python", "bin", "python3"), [alignScript, voiceDir, out], { env: { ...env, MYIN_ALIGN: alignRoot } })).ok;
    if (aligned) writeFileSync(path.join(out, WORDS_KIND), "script\n"); else rmSync(path.join(out, WORDS_KIND), { force: true });
    const heard = !aligned && existsSync(before) && (await runOut(myinPython, [wordsScript, "words", voiceDir, out, before], { cwd: myinDir, env })).ok;
    if (!aligned && !heard) await runAsync(myinPython, ["stage_words.py", voiceJob, videoJob], { cwd: myinDir, env });
    // 자막 1프레임 앞 (요청 ②): with the script's words the package's subtitles start one frame before the word (MYIN_WORDS=script).
    // 「↳ 자막:」 (관점형 정본 v0.4): the subtitles take their letters from the OS's subtitle copy (「27%」) where the voice read 「스물일곱 퍼센트」.
    const subtitleScript = job.subtitleMarkdown ? path.join(voiceDir, "subtitles.md") : script;
    if (job.subtitleMarkdown) writeFileSync(subtitleScript, job.subtitleMarkdown);
    await runAsync(myinPython, ["stage_subs_myin.py", voiceJob, videoJob, subtitleScript], { cwd: myinDir, env: aligned ? { ...env, MYIN_WORDS: "script" } : env });
    const r16Part = job.renderer === "r16" ? await r16Prepare(work, job.r16News) : null;
    const bundle = path.join(out, "myin-words.json");
    writeFileSync(bundle, JSON.stringify({ ...(r16Part ? { r16: r16Part } : {}), folder: folderFiles(work), words: JSON.parse(readFileSync(path.join(out, "words.json"), "utf8")),
      subtitlesAss: readFileSync(path.join(out, "subs_myin.ass"), "utf8"), subtitleQc: readFileSync(path.join(out, "subs_qc.md"), "utf8"),
      speech, durationSeconds: seconds(path.join(voiceDir, "voice.wav")), wordsKind: aligned ? "script" : "heard", ...(Array.isArray(audit) ? { audit } : {}), ...(Array.isArray(misreads) ? { misreads } : {}), ...(Array.isArray(pauses) ? { pauses } : {}), ...(fixed.length ? { fixes: fixed } : {}),
      ...(readVoiceDictionaries(timing) ? { dictionary: readVoiceDictionaries(timing) } : {}) }));
    current.step = "upload";
    await upload(job.bundleUploadUrl, bundle, "application/json");
    // A staff Mac's ③ drafts need this exact voice; without it (older OS, too long, upload trouble) they stay on the render PC.
    const voice = job.voiceUploadUrls ? await uploadVoiceParts(path.join(voiceDir, "voice.wav"), job.voiceUploadUrls).catch((error) => {
      console.error(`myin voice upload skipped: ${job.runId}: ${error.message}`); return null; }) : null;
    // 음성 확인: a 64 kbps MP3 of the same voice to listen to on the screen (sent only to an OS that asked for it).
    let preview = null;
    if (job.previewUploadUrl) {
      const mp3 = path.join(voiceDir, "preview.mp3");
      try {
        execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", path.join(voiceDir, "voice.wav"), "-ac", "1", "-c:a", "libmp3lame", "-b:a", "64k", mp3]);
        await upload(job.previewUploadUrl, mp3, "audio/mpeg");
        preview = { bytes: statSync(mp3).size };
      } catch (error) { console.error(`myin voice preview skipped: ${job.runId}: ${error.message}`); }
    }
    const patched = patch ? await patchFinal(job, work, out).catch((error) => { console.error(`myin sound-only final skipped: ${job.runId}: ${error.message}`); return null; }) : null;
    await call({ action: "myin_complete", ...lease, ...(voice ? { voice } : {}), ...(preview ? { preview } : {}), ...(patched ? { patched } : {}) });
    console.log(`myin words ready: ${job.runId}${fixed.length ? ` (${fixed.filter((fix) => fix.ok).length}/${fixed.length} sentences fixed)` : ""}`);
  } catch (error) {
    console.error(`myin words failed: ${job.runId}: ${error.message}${error.cause ? ` · cause: ${error.cause.code ?? error.cause.message}` : ""}`);
    await call({ action: "myin_fail", ...lease, ...stopOf(error, "WORKER_MYIN_FAILED") }).catch(() => {});
  } finally {
    current = null;
  }
  return true;
}

/** Like runAsync, and also returns what the process printed (Logan's scripts report "문구 못 찾음" only on stdout). */
const runCapture = (command, args, options) => new Promise((resolve, reject) => {
  const child = spawn(command, args, { stdio: ["ignore", "pipe", "inherit"], ...options });
  let out = "";
  child.stdout.on("data", (chunk) => { out += chunk; process.stdout.write(chunk); });
  child.on("error", reject);
  child.on("exit", (code) => code === 0 ? resolve(out) : reject(Object.assign(new Error(`${args[0]} exited with ${code}`), { code: "WORKER_STAGE_FAILED" })));
});

// ③ 시안 (2026-10-27 대표): the drafts use the storyboard's photos; a gray 「사진 자리」 stands in only for one the render PC could not fetch
// (his engine stops on a missing file). The ④ preparation fetches the photo again under the same name over it.
const PLACEHOLDER_PY = `import os, sys
from PIL import Image, ImageDraw, ImageFont
out, name, fonts = sys.argv[1:4]
im = Image.new("RGB", (1600, 1000), (214, 214, 220)); d = ImageDraw.Draw(im)
def font(size):
    for n in ("Pretendard-Bold.otf", "Pretendard-SemiBold.otf", "Pretendard-Black.otf"):
        if os.path.exists(os.path.join(fonts, n)): return ImageFont.truetype(os.path.join(fonts, n), size)
    return ImageFont.load_default()
for text, size, y in (("사진 자리", 120, 360), (name, 48, 540), ("사진을 받지 못했어요 · 4단계 자료 준비에서 다시 받아요", 40, 620)):
    f = font(size); d.text(((1600 - d.textlength(text, font=f)) / 2, y), text, font=f, fill=(96, 96, 104))
im.save(out, quality=90)`;

// 사운드 창고 목록 (로건 2026-10-27): the music, effect and ambience keys this PC's package can play, sent like the diagram list so the
// ④ editor offers only sounds the render PC has. Keys as his storyboard writes them: music_09 · stamp_press · amb_cafe.
export function soundCatalog(pkg) {
  const read = (file) => existsSync(file) ? readFileSync(file, "utf8") : "";
  const table = (file) => new Map(read(file).split("\n").filter((line) => line.startsWith("| ") && !line.startsWith("| 파일"))
    .map((line) => line.split("|").map((cell) => cell.trim())).map((cells) => [cells[1], cells.slice(2)]));
  const items = [];
  try {
    for (const song of JSON.parse(read(path.join(pkg, "assets", "bgm", "catalog.json")) || "[]")) {
      const key = String(song.file ?? "").match(/^(music_\d+)/)?.[1];
      const note = [song.slot, song.bright].filter(Boolean).join(" · ");
      if (key) items.push({ kind: "music", key, title: `${song.title ?? key}${song.artist ? ` · ${song.artist}` : ""}`.slice(0, 200), ...(note ? { note: note.slice(0, 200) } : {}) });
    }
  } catch { /* no song list: no music keys */ }
  for (const [kind, pattern] of [["sfx", /^sfx_(.+)_1\.(mp3|wav)$/], ["amb", /^(amb_.+)_1\.(mp3|wav)$/]]) {
    const folder = path.join(pkg, "assets", kind);
    if (!existsSync(folder)) continue;
    const credits = table(path.join(folder, "CREDITS.md"));
    for (const name of readdirSync(folder).sort()) {
      const key = name.match(pattern)?.[1];
      if (!key) continue;
      const [original = "", cell = ""] = credits.get(name) ?? [];
      const use = /mixkit/i.test(cell) ? "" : cell;   // Mixkit rows carry the source in the 쓰임 column
      items.push({ kind, key, title: (use || original || key).slice(0, 200), ...(use && original ? { note: original.slice(0, 200) } : {}) });
    }
  }
  return { items: items.slice(0, 600) };
}
let soundsSent = "";
export async function reportSoundCatalog() {
  if (!myinPkg) return;
  try {
    const catalog = soundCatalog(myinPkg);
    const hash = createHash("sha256").update(JSON.stringify(catalog)).digest("hex");
    if (!catalog.items.length || hash === soundsSent) return;
    const saved = await call(catalog, "sounds");
    soundsSent = hash;
    console.log(`sound catalog: ${saved.items} sounds`);
  } catch (error) { console.error(`sound catalog: ${error.message}`); } // never stops the worker (an older OS answers 404)
}

// 재작업 정리 (대표 2026-12-08): once a video made again has its full video in the OS, the older run folders of that video go from every
// render PC. The OS decides which (a later full video, nothing at work, no short still cutting its voice); this PC only deletes run
// folders it named itself, never the one it is working on.
const RUN_FOLDER = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export async function dropSupersededFolders(work = myinWork, ask = (body) => call(body)) {
  try {
    const have = existsSync(work) ? readdirSync(work).filter((name) => RUN_FOLDER.test(name)).sort().slice(0, 200) : [];
    if (!have.length) return [];
    const { drop } = await ask({ action: "myin_superseded", have });
    const gone = (Array.isArray(drop) ? drop : []).filter((id) => have.includes(id) && id !== current?.runId);
    for (const id of gone) {
      rmSync(path.join(work, id), { recursive: true, force: true });
      console.log(`myin cleanup: removed work folder ${id} (a newer full video of the same video is in the OS)`);
    }
    return gone;
  } catch (error) { console.error(`myin cleanup: ${error.message}`); return []; } // never stops the worker (an older OS answers 400)
}

// 웹 숏폼 (2026-11-19, 광고용부터): a 숏폼 whose run is marked renderer "web" is drawn by tools/web-short — scene templates on colour
// photos in the 「롱폼 재활용 숏폼 정본」 editing style — instead of the vertical engine: ③ sheets with the page's own layout check, the
// preview, and ④ the video with the voice. Photos land where the engine's would (assets/situations); fonts come from the short package.
const webShortDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "web-short");
/** said: takes the last of what the program wrote to its error output (still shown in the log), for a stop to say why. onLine: each line it says. */
const runCode = (command, args, options, said, onLine) => new Promise((resolve) => {
  const child = spawn(command, args, { stdio: ["ignore", onLine ? "pipe" : "inherit", said ? "pipe" : "inherit"], ...options });
  let rest = "";
  child.stdout?.setEncoding("utf8").on("data", (data) => { process.stdout.write(data); const lines = (rest + data).split("\n"); rest = lines.pop(); lines.forEach(onLine); });
  children.add(child);
  child.stderr?.on("data", (data) => { process.stderr.write(data); said.last = (said.last + data).slice(-4000); });
  child.on("error", (error) => { if (said) said.last = error.message; resolve(-1); });
  // Its last words come just after it ends; a browser it left behind may hold them open, so no longer than two seconds.
  child.on("exit", (code) => { children.delete(child); if (!said) return resolve(code); child.once("close", () => resolve(code)); setTimeout(() => resolve(code), 2000); });
});
/**
 * One run of a renderer kept beside this worker: its check's lines (`qa`, a JSON { lines }) come back. Exit 2 = made, with lines; anything else
 * stopped it, and the error carries what the check caught and, unless its code already names the reason, the last line it said (2026-12-29: the OS
 * showed only a code). No home folder and no signed address leaves this computer.
 */
export async function drawWith(command, args, env, qa, codeOf) {
  rmSync(qa, { force: true });
  const said = { last: "" }, code = await runCode(command, args, { env }, said, args.some((arg) => arg === "sheets" || arg === "--sheets") ? undefined : countLine);
  let lines = null;
  try { lines = JSON.parse(readFileSync(qa, "utf8")).lines ?? []; } catch { /* it stopped before its check */ }
  if (code === 0 || (code === 2 && lines)) return lines ?? [];   // Python itself says 2 for a script it cannot open
  const last = said.last.split("\n").map((line) => line.trim()).filter(Boolean).at(-1)?.replaceAll(os.homedir(), "~").replace(/(https?:\/\/[^\s?]+)\?\S*/g, "$1");
  const why = codeOf(code);
  throw Object.assign(new Error(`${path.basename(String(args[0]))} exited with ${code}`), { code: why, lines: last && why.startsWith("WORKER_") ? [...lines ?? [], `프로그램 기록: ${last}`] : lines ?? [] });
}
const qaOf = (out) => out.replace(/\.[^.]+$/, ".qa.json");
/** What a failed step tells the OS: its code, and the lines the check caught when there are any. */
export const stopOf = (error, code) => ({ code: String(error.code ?? code), ...(error.lines?.length ? { lines: error.lines.slice(0, 20).map((line) => String(line).slice(0, 300)) } : {}) });
/** mode: [] for the video, ["--sheets", dir] for the sheets. The check's lines come back; exit 2 = made, with lines; anything else stopped it. */
export async function webShort(job, work, videoDir, out, mode = []) {
  const story = path.join(videoDir, "web_storyboard.json");
  writeFileSync(story, JSON.stringify(job.storyboard));
  return drawWith(myinPython, [path.join(webShortDir, "render.py"), story, path.join(work, "voice", "os_voice", "voice.wav"), out,
    "--fonts", path.join(myinPkgShort, "assets", "fonts"), "--photos", path.join(work, "assets", "situations"),
    // a format's music and effects (theme looks.*.music / sfx) are files of the engine package; a story without a format has neither
    "--music-dir", path.join(myinPkg, "assets", "bgm"), "--sfx-dir", path.join(myinPkg, "assets", "sfx"), ...webTheme(job, videoDir), ...mode], myinEnv(), qaOf(out), () => "WORKER_WEB_SHORT_FAILED");
}
/** Design values over theme.json, one place: a run that carries `webTheme` (later the channel's kit, 「채널 스타일 보드」 §4 3단계) gets those
 * keys merged in, group by group; without it the canon values in theme.json. */
export const mergeTheme = (base, over) => Object.fromEntries([...new Set([...Object.keys(base), ...Object.keys(over ?? {})])].map((k) =>
  [k, base[k] && typeof base[k] === "object" && !Array.isArray(base[k]) && over?.[k] && typeof over[k] === "object" ? mergeTheme(base[k], over[k]) : over?.[k] ?? base[k]]));
function webTheme(job, videoDir) {
  if (!job.webTheme || typeof job.webTheme !== "object") return [];
  const file = path.join(videoDir, "web_theme.json");
  writeFileSync(file, JSON.stringify(mergeTheme(JSON.parse(readFileSync(path.join(webShortDir, "theme.json"), "utf8")), job.webTheme)));
  return ["--theme", file];
}
/** ③ sheets of a web short: one still per scene (cells = scene numbers), uploaded; its check's lines as 그리기 오류 (they go back to the staff AI). */
async function webShortSheets(job, work, videoDir) {
  const dir = path.join(videoDir, "web-sheets");
  rmSync(dir, { recursive: true, force: true });
  const lines = await drawerOf(job)(job, work, videoDir, path.join(dir, "check.mp4"), ["--sheets", dir]);
  const { sheets, cells } = JSON.parse(readFileSync(path.join(dir, "sheets.json"), "utf8"));
  const sent = sheets.slice(0, job.sheetUploadUrls.length);
  current.step = "upload";
  for (const [i, name] of sent.entries()) await upload(job.sheetUploadUrls[i], path.join(dir, name), "image/png");
  return { sheets: sent.length, cells, lines: lines.map((line) => `그리기 오류 ${line}`.slice(0, 300)) };
}
/**
 * 음악 창고 (대표 2026-12-24 「각 포맷별 엔진이 그 음악창고를 읽을 수 있게」): the songs the OS picked for a video, fetched into its work folder
 * once (at ③ and again at ④) with their list, music/songs.json. Every engine reads that one list and lays the songs its own way: r16.py by
 * itself, 기본 화면 through storeMusic, 관점 전달형 through storeTracks, 베마이 through render.py --music. No list = the engine's own songs.
 */
const songList = (work) => path.join(work, "music", "songs.json");
export const songsOf = (work) => { try { return JSON.parse(readFileSync(songList(work), "utf8")).songs; } catch { return []; } };
export async function takeSongs(job, work) {
  if (!job.music) { rmSync(songList(work), { force: true }); return []; }
  mkdirSync(path.dirname(songList(work)), { recursive: true });
  const songs = [];
  for (const { url, ext, ...song } of job.music.songs) {
    const file = path.join(work, "music", `${song.key}_${song.id.slice(0, 8)}.${ext}`);
    if (!existsSync(file)) { await fetchTo(url, `${file}.part`); renameSync(`${file}.part`, file); }
    songs.push({ ...song, file });
  }
  writeFileSync(songList(work), JSON.stringify({ songs, ...(job.music.short ? { short: true } : {}) }));
  return songs;
}
/**
 * 기본 화면: the engine's match decides where the song changes (its 구간), the store's songs play there — 오프닝 · 엔딩 in theirs, the 본론 songs spread
 * over the parts between (fewer songs than parts: neighbours share one, which bgm_mix plays on without starting over). A slot with no store song keeps the match's pick.
 * Returns the storyboard and the match's report with the songs that play.
 */
export function storeMusic(story, report, songs) {
  const roleOf = (sc) => /^오프닝/.test(sc.music.why ?? "") ? "opening" : /^엔딩/.test(sc.music.why ?? "") ? "ending" : "body";
  const turns = story.scenes.filter((sc) => sc.music && typeof sc.music === "object"), of = (role) => songs.filter((song) => song.role === role);
  const picked = new Map(["opening", "body", "ending"].flatMap((role) => {
    const at = turns.filter((sc) => roleOf(sc) === role), pool = of(role);
    return pool.length ? at.map((sc, i) => [sc, pool[at.length > pool.length ? Math.floor(i * pool.length / at.length) : i]]) : [];
  }));
  let row = -1;
  return {
    story: { ...story, scenes: story.scenes.map((sc) => picked.has(sc) ? { ...sc, music: { ...sc.music, key: picked.get(sc).key, start: picked.get(sc).start } } : sc) },
    report: report.split("\n").map((line) => {
      if (!/^\| music_\d+ \|/.test(line)) return line;
      const song = picked.get(turns[row += 1]);
      if (!song) return line;
      const cells = line.split("|");
      cells[1] = ` ${song.key} `; cells[6] = ` ${[song.title, song.artist].filter(Boolean).join(" · ").replaceAll("|", "/")} (${song.start}초) `;
      return cells.join("|");
    }).join("\n"),
  };
}
/** The store's songs beside the engine's own, in its list, so its mix finds them by key (bgm_mix keyed_cues) here and at the full video. */
export function addToBgm(work, songs) {
  const dir = path.join(work, "assets", "bgm"), list = path.join(dir, "catalog.json");
  const own = JSON.parse(existsSync(list) ? readFileSync(list, "utf8") : "[]").filter((song) => !song.store);
  for (const song of songs) copyFileSync(song.file, path.join(dir, path.basename(song.file)), fsConstants.COPYFILE_FICLONE);
  writeFileSync(list, JSON.stringify([...own, ...songs.map((song) => ({ no: Number(song.key.split("_")[1]), file: path.basename(song.file), title: song.title, artist: song.artist, slot: { opening: "오프닝", ending: "엔딩" }[song.role] ?? "9 홀드",
    kind: "B", bright: "중간", sec: song.seconds, start: song.start, peak: song.start, quiet: null, mood: [], store: true }))]));
}
/** 관점 전달형: the 기획표 names a store song `song_<id>`; render.py takes a file's whole path as it is. */
export const storeTracks = (story, songs) => story.music?.length && songs.length ? { ...story, music: story.music.map((m) => ({ ...m, track: songs.find((song) => m.track === `song_${song.id.slice(0, 8)}`)?.file ?? m.track })) } : story;

// B-roll 에세이형 (2026-11-29): a longform drawn by tools/broll from the owner's own clips — only on a render PC whose BROLL_ROOT holds the
// clip warehouse (it says `broll` when it claims; the OS sends such runs nowhere else). Fonts: the engine package's (Pretendard) plus
// BROLL_FONTS (a stable folder with Nanum Pen Script); music: the package bgm closest to the reference videos (2026-11-30: a quiet, dark
// low-register pad, no highs — bgm_alt_dreamscape; bgm_main is a brighter mid-register melody), or BROLL_MUSIC = file names or paths,
// the same for a run every time. Package paths are read from MYIN_PKG at run time, since its folder name changes at each engine switch.
const brollRoot = local ? "" : process.env.BROLL_ROOT ?? "";
const brollClaim = brollRoot ? { broll: true } : {};
const brollVoiceClaim = brollRoot && brollFishVoice ? brollClaim : {};   // a B-roll-model voice (VOICE_STYLES above: B-roll runs, 밝은 B-roll 목소리)
const brollDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "broll");
function brollMusic(runId) {
  const files = (process.env.BROLL_MUSIC || "bgm_alt_dreamscape.mp3").split(",").map((f) => f.trim()).filter(Boolean)
    .map((f) => path.isAbsolute(f) ? f : path.join(myinPkg, "assets", "bgm", f)).filter((f) => existsSync(f));
  return files.length ? ["--music", files[[...runId].reduce((a, c) => a + c.charCodeAt(0), 0) % files.length]] : [];
}
/** mode: [] for the video, ["--preview"] for a quick half-size one, ["--sheets", dir] for the sheets. Same exit codes as webShort. */
export async function broll(job, work, videoDir, out, mode = []) {
  const story = path.join(videoDir, "broll_storyboard.json");
  writeFileSync(story, JSON.stringify(storeTracks(job.storyboard, songsOf(work))));
  return drawWith(myinPython, [path.join(brollDir, "render.py"), story, path.join(work, "voice", "os_voice", "voice.wav"), out, "--clips", brollRoot,
    "--fonts", path.join(myinPkg, "assets", "fonts"), ...(process.env.BROLL_FONTS ? ["--fonts", process.env.BROLL_FONTS] : []), ...(mode[0] === "--sheets" ? [] : ["--music-dir", path.join(myinPkg, "assets", "bgm"), ...brollMusic(job.runId)]),
    // the full video keeps each scene's finished stretch: made again with one clip changed (장면 클립 바꾸기) it makes two stretches and glues,
    // with only its sound changed none. ponytail: about the final video's size again stays in its work folder, like the rest of the folder; clear old folders if the disk fills.
    ...(mode.length ? [] : ["--cache", path.join(videoDir, "broll_cache")]), ...mode],
  { ...myinEnv(), FFMPEG: process.env.MINDMAP_FFMPEG || "ffmpeg" }, qaOf(out), () => "WORKER_BROLL_FAILED");
}
// 베마이 관점형 (2026-12-14): a longform of 베이직한 마케팅 이야기 drawn by tools/basic (GPT 인계본) — only on a render PC whose BASIC_ASSETS
// folder holds its fonts, character poses, opening clip and sounds (company art, never in git); it says `basic` when it claims, voice too,
// since the drawing happens in the folder the voice was made in.
const basicRoot = local ? "" : process.env.BASIC_ASSETS ?? "";
const basicClaim = basicRoot && existsSync(path.join(basicRoot, "host", "poses.json")) ? { basic: true } : {};
const basicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "basic");
/** mode: [] for the video, ["--preview"] for a quick 960×540 one, ["--sheets", dir] for the sheets. Same exit codes as webShort. */
export async function basic(job, work, videoDir, out, mode = []) {
  const story = path.join(videoDir, "basic_storyboard.json");
  writeFileSync(story, JSON.stringify(job.storyboard));
  return drawWith(myinPython, [path.join(basicDir, "render.py"), story, path.join(work, "voice", "os_voice", "voice.wav"), out, "--assets", basicRoot,
    ...(songsOf(work).length ? ["--music", songList(work)] : []), ...mode],
    { ...myinEnv(), FFMPEG: process.env.MINDMAP_FFMPEG || "ffmpeg" }, qaOf(out), () => "WORKER_BASIC_FAILED");
}
// 풀링 r16 HTML 엔진 (2026-12-21, helper render PCs first): a 관점형 longform drawn by the r16 HTML engine
// (tools/r16/r16.py) — only on a render PC whose R16_ENGINE folder holds it (fonts · sounds · media, never in git); it says `r16` when it
// claims, voice too, since the engine's episode (work/r16) is made from the voice in that folder.
const r16Root = local ? "" : process.env.R16_ENGINE ?? "";
// Its background videos come from the B-roll warehouse (2026-12-22), so the PC must hold that too.
const r16Claim = r16Root && brollRoot && existsSync(path.join(r16Root, "tools", "run.py")) ? { r16: true } : {};
const r16Python = process.env.R16_PYTHON || path.join(r16Root, ".venv", "bin", "python3");
const r16Script = path.join(path.dirname(fileURLToPath(import.meta.url)), "r16", "r16.py");
const r16Code = (code) => code === 3 ? "R16_VOICE_MISMATCH" : code === 4 ? "R16_PICTURES_MISSING" : code === 5 ? "R16_CHECKS_CAUGHT" : code > 40 && code <= 90 ? `NEWS_CLIP_FAILED_${code - 40}` : "WORKER_R16_FAILED";
/** After the voice: the engine's episode from the 원고 and the OS voice; its plan input and rules go up in the words bundle for the AI. */
/** news: 최신정보형 — the whole 원고 and its clips (address · part), taken into the episode before it is timed. */
async function r16Prepare(work, news) {
  const file = path.join(work, "r16-prepare.json"), newsFile = path.join(work, "r16-news.json");
  if (news) writeFileSync(newsFile, JSON.stringify(news));
  await drawWith(r16Python, [r16Script, "prepare", work, news ? "info" : "view", file, ...(news ? [newsFile] : [])], process.env, path.join(work, "no-check.json"), r16Code);   // it has no check of its own: only its last words
  return JSON.parse(readFileSync(file, "utf8"));
}
/** A folder rebuilt on this PC has no episode yet: made here from the same 원고, voice and words (its clips are taken again). */
async function r16Episode(work) {
  if (existsSync(path.join(work, "r16-prepare.json"))) return;   // written last
  const news = path.join(work, "r16-news.json");
  await r16Prepare(work, existsSync(news) ? readJson(news) : null);
}
/** 최신정보형: once the video is in the OS, the parts taken for it go (대표 2026-12-24); r16.py takes them again when it is drawn again. */
export function dropR16Clips(work) {
  const ep = path.join(work, "r16"), media = path.join(ep, "build", "media");
  rmSync(path.join(ep, "media", "src"), { recursive: true, force: true });
  for (const name of existsSync(media) ? readdirSync(media) : []) if (/^c\d+(\.webm|\.webm\.json|_start\.jpg|_end\.jpg)$/.test(name)) rmSync(path.join(media, name), { force: true });
}
/** mode: [] for the video, ["--preview"] for the ③ clip at 960×540, ["--sheets", dir] for the sheets; the plan is job.storyboard.
 *  The engine draws a video only when its checks all pass; what they caught comes back as lines either way. */
export async function r16(job, work, videoDir, out, mode = []) {
  const plan = path.join(videoDir, "r16_plan.json");
  writeFileSync(plan, JSON.stringify(job.storyboard));
  const args = mode[0] === "--sheets" ? ["sheets", work, plan, mode[1]] : ["video", work, plan, out, ...(mode[0] === "--preview" ? ["--small"] : [])];
  return drawWith(r16Python, [r16Script, ...args], process.env, mode[0] === "--sheets" ? path.join(mode[1], "check.qa.json") : qaOf(out), r16Code);
}
/**
 * 최신정보형 (요청 2026-12-14): the 원고's clips · quotes · 쪽지 go into his finished video after their 낭독 lines (tools/news/splice.py).
 * Only the part of each clip is taken from its address and deleted after; a clip that cannot be taken stops here and says which.
 */
const newsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "news");
export async function newsSplice(job, work, videoDir, video) {
  if (!basicRoot) throw Object.assign(new Error("news needs BASIC_ASSETS fonts"), { code: "WORKER_NEWS_FAILED" });
  const plan = path.join(videoDir, "news_plan.json"), out = path.join(videoDir, "final_news.mp4"), result = path.join(videoDir, "news_result.json");
  rmSync(result, { force: true });
  const serif = process.env.MYIN_FONT_DIR ? path.join(process.env.MYIN_FONT_DIR, "NotoSerifKR-VF.ttf") : "";
  writeFileSync(plan, JSON.stringify({ video, out, srt: path.join(videoDir, "subs_youtube.srt"), timings: path.join(work, "voice", "os_voice", "timings.json"),
    timemap: path.join(videoDir, "시간대응.json"), fonts: path.join(basicRoot, "fonts"), serif, inserts: job.news }));
  const code = await runCode(myinPython, [path.join(newsDir, "splice.py"), plan], { env: { ...myinEnv(), FFMPEG: process.env.MINDMAP_FFMPEG || "ffmpeg" } });
  if (code === 3) {
    const n = (() => { try { return JSON.parse(readFileSync(result, "utf8")).failedClip; } catch { return "?"; } })();
    throw Object.assign(new Error(`news clip ${n} could not be taken`), { code: `NEWS_CLIP_FAILED_${n}` });
  }
  if (code !== 0) throw Object.assign(new Error(`news splice exited with ${code}`), { code: "WORKER_NEWS_FAILED" });
  renameSync(out, video);
}
// 관점 전달형 「익숙한 화면」 (2026-12-23): a B-roll run drawn as a chat, phone settings, a receipt … by the 베이직한 생각 화면 엔진, kept outside
// the repository like r16's; tools/screen/render.py calls it. Only a render PC whose SCREEN_ENGINE folder holds it says `screen` when it claims.
const screenRoot = local ? "" : process.env.SCREEN_ENGINE ?? "";
const screenClaim = screenRoot && existsSync(path.join(screenRoot, "engine", "render.py")) ? { screen: true } : {};
const screenScript = path.join(path.dirname(fileURLToPath(import.meta.url)), "screen", "render.py");
/** mode: [] for the video, ["--preview"] for a 960×540 one, ["--sheets", dir] for the sheets. Same exit codes as webShort. */
export async function screen(job, work, videoDir, out, mode = []) {
  const story = path.join(videoDir, "screen_storyboard.json");
  writeFileSync(story, JSON.stringify(job.storyboard));
  return drawWith(myinPython, [screenScript, story, path.join(work, "voice", "os_voice", "voice.wav"), out, "--engine", screenRoot,
    "--photos", path.join(work, "assets", "situations"), "--captures", path.join(videoDir, "captures"), ...mode],
    { ...myinEnv(), FFMPEG: process.env.MINDMAP_FFMPEG || "ffmpeg" }, qaOf(out), () => "WORKER_SCREEN_FAILED");
}
/** The 1.3 s opening clip comes before the voice in a 베마이 video: its YouTube subtitles move by as much. */
export const BASIC_OPENING_SECONDS = 1.3;
const drawerOf = (job) => {
  const draw = job.renderer === "basic" ? basic : job.renderer === "broll" ? (job.storyboard?.look === "screen" ? screen : broll) : job.renderer === "r16" ? r16 : webShort;
  return async (...args) => { await takeInserts(job.storyboard, args[1], fetchTo); return draw(...args); };   // 장면에 넣은 그림 · 영상
};
/** Says this PC's renderers show the files put in scenes; the OS keeps a video that has them for such a PC. */
const insertClaim = { inserts: true };
const ownRenderer = (job) => job.renderer === "web" || job.renderer === "broll" || job.renderer === "basic" || job.renderer === "r16";
const hasPhotos = (job) => job.renderer === "web" || job.storyboard?.look === "screen";
const srtTime = (s) => { const ms = Math.round(s * 1000); return `${String(Math.floor(ms / 3_600_000)).padStart(2, "0")}:${String(Math.floor(ms / 60_000) % 60).padStart(2, "0")}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")},${String(ms % 1000).padStart(3, "0")}`; };
export const webShortSrt = (subtitles) => subtitles.map(([a, b, text], i) => `${i + 1}\n${srtTime(a)} --> ${srtTime(b)}\n${text}\n`).join("\n");

/**
 * v13 stage 3 in the same clone: the confirmed storyboard, approved photos and music, the CTA lines (his ffmpeg line, his
 * tighten(), his md5 tag so stage_cta would say "그대로"), the site capture when a site_ad scene exists, then his preview,
 * whose "문구 못 찾음" lines and sheets go back to the OS.
 */
export async function processMyinPrep() {
  if (!myinPkg) return false;
  const job = await call({ action: "myin_prep_claim", music: true, ...(local ? { engine: engine() } : { ...shortClaim, ...brollClaim, ...basicClaim, ...r16Claim, ...screenClaim, ...insertClaim, ...pcField }) });
  if (job.idle) return false;
  current = { step: "download", runId: job.runId };
  const lease = { runId: job.runId, lease: job.lease };
  try {
    const work = path.join(myinWork, job.runId);
    if (job.seed) await myinRebuild(job.runId, job.seed, job.layout);
    if (!existsSync(work)) throw Object.assign(new Error("no work folder for this run on this PC"), { code: "MYIN_WORK_MISSING" });
    const videoDir = path.join(work, "voice", "os_myin");
    const myinDir = path.join(work, "tools", "myin_pipeline");
    const env = layoutEnv(myinEnv(), job.layout);
    const songs = await takeSongs(job, work);
    if (job.renderer === "r16") await r16Episode(work);
    if (ownRenderer(job)) {
      const missingPhotos = hasPhotos(job) ? await fetchPhotos(job, work, videoDir, env) : [];
      current.step = "drawing";
      const { sheets, cells, lines } = await webShortSheets(job, work, videoDir);
      const bundle = path.join(videoDir, "myin-prep.json");
      writeFileSync(bundle, JSON.stringify({ misses: lines, sheets, cells, musicCredits: [], log: "", ...(missingPhotos.length ? { missingPhotos } : {}) }));
      await upload(job.bundleUploadUrl, bundle, "application/json");
      await call({ action: "myin_prep_complete", ...lease });
      console.log(`myin prep ready (${job.renderer}): ${job.runId} (그리기 오류 ${lines.length})`);
      return true;
    }
    const storyFile = path.join(videoDir, "myin_storyboard.json");
    writeFileSync(storyFile, JSON.stringify(job.storyboard, null, 1));
    writeSubtitles(videoDir, job.subtitlesAss);
    // ③: Logan's music match writes 곡·앰비언스 keys into the storyboard; it and his report go back for the ④ editor. A package without
    // it (older run copies) or a failed match keeps the storyboard's own music. A 숏폼 has no music (pilots A1–A3: the voice alone).
    let soundReport;
    if (job.draft && job.layout !== "short" && existsSync(path.join(myinDir, "music_match.py"))) {
      try {
        await runAsync(myinPython, ["music_match.py", "os_myin", "--write"], { cwd: myinDir, env });
        soundReport = existsSync(path.join(videoDir, "음악매칭.md")) ? readFileSync(path.join(videoDir, "음악매칭.md"), "utf8") : "";
        if (songs.length) {
          const laid = storeMusic(JSON.parse(readFileSync(storyFile, "utf8")), soundReport, songs);
          soundReport = laid.report;
          writeFileSync(storyFile, JSON.stringify(laid.story, null, 1));
        }
      } catch (error) {
        console.error(`myin music match failed: ${job.runId}: ${error.message}`);
        writeFileSync(storyFile, JSON.stringify(job.storyboard, null, 1));
      }
    }
    const missingPhotos = await fetchPhotos(job, work, videoDir, env);
    const bgmDir = path.join(work, "assets", "bgm");
    mkdirSync(bgmDir, { recursive: true });
    if (existsSync(path.join(myinLibrary, "bgm"))) for (const name of readdirSync(path.join(myinLibrary, "bgm")).filter((n) => n.endsWith(".mp3")))
      copyFileSync(path.join(myinLibrary, "bgm", name), path.join(bgmDir, name), fsConstants.COPYFILE_FICLONE);
    if (songs.length) addToBgm(work, songs);
    const music = [...Object.values(job.storyboard.music_cues ?? {}).map((cue) => cue.file), ...(job.storyboard.bgm ?? []).map((b) => b.file)].filter(Boolean);
    const missingMusic = [...new Set(music)].filter((file) => !existsSync(path.join(bgmDir, file))).map((file) => `음악 파일 없음(음악 창고에 없는 곡): ${file}`);
    const ctaDir = path.join(videoDir, "cta");
    mkdirSync(ctaDir, { recursive: true });
    for (const cta of job.cta.filter((line) => line.url)) {
      const k = String(cta.index).padStart(2, "0");
      // Made by the render PC's stage_cta for a member's own computer (2026-11-03): already the finished line, used as it is.
      if (cta.made) { await fetchTo(cta.url, path.join(ctaDir, `cta_${k}.wav`)); writeFileSync(path.join(ctaDir, `cta_${k}.txt`), cta.tag); continue; }
      const raw = path.join(ctaDir, `cta_${k}_raw.wav`), pcm = path.join(ctaDir, `cta_${k}_48k.wav`);
      await fetchTo(cta.url, raw);
      execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", raw, "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", pcm]);
      await runAsync(myinPython, ["-c", "import sys, stage_voice as SV; SV.tighten(sys.argv[1], sys.argv[2])", pcm, path.join(ctaDir, `cta_${k}.wav`)],
        { cwd: path.join(work, "tools", "mindmap_pipeline"), env });
      writeFileSync(path.join(ctaDir, `cta_${k}.txt`), cta.tag);
    }
    // A render-PC voice run brings the lines without files: his stage_cta makes them like the narration (2026-10-29 로건).
    if (job.cta.some((line) => !line.url)) {
      const speaker = ctaAtVoicePace(myinVoiceEnv({ paragraphs: [], fishVoice: job.fishVoice }, env), work);
      await runAsync(speaker.python, ["stage_cta.py", "os_myin"], { cwd: myinDir, env: speaker.env });
    }
    if (job.siteCapture) await runAsync(myinPython, ["capture_site.py"], { cwd: myinDir, env });
    current.step = "drawing";
    const previewEnv = { ...env, STORY: styleStoryboard(videoDir, myinDir, job.style) };
    // 바뀐 장면만 (요청 3번, 2026-11-17): with the sheets this video had before (the storyboard they show, their check's lines), only the
    // scenes that resolve otherwise now are drawn and checked for blank screens; any trouble with them and all of it is drawn as before.
    const old = job.previous ? await oldSheets(job.previous, videoDir, myinDir, job.style).catch((error) => { console.error(`myin sheets before: ${error.message}`); return null; }) : null;
    // ④ 이어 쓰기 (2026-11-17): photos whose source changed since those sheets, or that were a 「사진 자리」 then — their scenes are drawn again.
    if (old && job.previous.redraw?.length) { const files = path.join(videoDir, "redraw-files.json"); writeFileSync(files, JSON.stringify(job.previous.redraw)); old.push(files); }
    const { log, cells, sheets, kept, keep } = old ? await drawSheets(myinDir, videoDir, previewEnv, job.sheetUploadUrls.length, old)
      .catch(() => drawSheets(myinDir, videoDir, previewEnv, job.sheetUploadUrls.length)) : await drawSheets(myinDir, videoDir, previewEnv, job.sheetUploadUrls.length);
    const carry = keep ? [path.join(videoDir, "redraw.json"), path.join(videoDir, "lines-before.json")] : [];
    if (keep) writeFileSync(carry[1], JSON.stringify(job.previous.lines ?? []));
    const misses = [...missingMusic, ...log.split("\n").filter((line) => line.includes("못 찾음")), ...await blankScenes(myinDir, videoDir, previewEnv, carry)];
    current.step = "upload";
    for (const [i, name] of sheets.entries()) await upload(job.sheetUploadUrls[i], path.join(videoDir, name), "image/png");
    const bundle = path.join(videoDir, "myin-prep.json");
    // Credits for the music actually used, from the CREDITS.md lines kept next to the tracks (package and library).
    const creditLines = [path.join(bgmDir, "CREDITS.md"), path.join(myinLibrary, "bgm", "CREDITS.md")].filter(existsSync)
      .flatMap((file) => readFileSync(file, "utf8").split("\n")).map((line) => line.replace(/^-\s*/, "").trim());
    const musicCredits = [...new Set(music)].map((file) => creditLines.find((line) => line.startsWith(`${file} `)) ?? `${file} — 출처 기록 없음`);
    writeFileSync(bundle, JSON.stringify({ misses, sheets: sheets.length, cells, musicCredits, log: log.slice(-20_000), ...(kept?.length ? { kept } : {}),
      ...(missingPhotos.length ? { missingPhotos } : {}),
      ...(soundReport !== undefined ? { storyboard: JSON.parse(readFileSync(storyFile, "utf8")), soundReport } : {}) }));
    await upload(job.bundleUploadUrl, bundle, "application/json");
    await call({ action: "myin_prep_complete", ...lease });
    console.log(`myin prep ready: ${job.runId} (문구 못 찾음 ${misses.length})`);
  } catch (error) {
    console.error(`myin prep failed: ${job.runId}: ${error.message}${error.cause ? ` · cause: ${error.cause.code ?? error.cause.message}` : ""}`);
    await call({ action: "myin_prep_fail", ...lease, ...stopOf(error, "WORKER_MYIN_FAILED") }).catch(() => {});
  } finally {
    current = null;
  }
  return true;
}

/** The photos a ③/④ job names: 「사진 자리」 where none can be fetched (③), then each photo — what this computer already fetched from the same
 *  place is not fetched again (11-09 request; a signed address without its token: a new upload is a new path). */
async function fetchPhotos(job, work, videoDir, env) {
  for (const spot of job.placeholders ?? []) {
    const file = path.join(work, "assets", spot.kind, spot.file);
    if (existsSync(file)) continue;
    mkdirSync(path.dirname(file), { recursive: true });
    execFileSync(myinPython, ["-c", PLACEHOLDER_PY, file, spot.file, path.join(work, "assets", "fonts")], { env });
  }
  const fetchedFile = path.join(videoDir, "photos-fetched.json");
  let fetched = {};
  try { fetched = JSON.parse(readFileSync(fetchedFile, "utf8")); } catch { fetched = {}; }
  for (const asset of job.assets) {
    const file = path.join(work, "assets", asset.kind, asset.file), from = String(asset.url).split("?")[0];
    mkdirSync(path.dirname(file), { recursive: true });
    if (fetched[`${asset.kind}/${asset.file}`] === from && existsSync(file)) continue;
    try { await fetchTo(asset.url, file); fetched[`${asset.kind}/${asset.file}`] = from; }
    catch (error) { if (job.draft === false) throw error; console.error(`myin draft photo kept as 사진 자리: ${asset.file}: ${error.message}`); }   // ③ goes on
  }
  writeFileSync(fetchedFile, JSON.stringify(fetched));
  // The files left as 「사진 자리」 (never fetched here): the OS keeps them so a later preparation draws their scenes again.
  return [...new Set((job.placeholders ?? []).filter((spot) => !fetched[`${spot.kind}/${spot.file}`]).map((spot) => spot.file))];
}

/**
 * 점검 시트 (직원 요청 2026-11-13): drawn by tools/myin_redraw.py with his engine — each cell on the video's clock, numbered by the storyboard
 * (his preview() showed an earlier scene past the 구독 대사 holds and numbered his own scenes). For a redraw, `old` = the storyboard file and
 * sheets folder of the sheets now (["-", "-"]: draw all). At the preparation, where our drawing fails his preview() draws them as before.
 */
const redrawScript = path.join(path.dirname(fileURLToPath(import.meta.url)), "myin_redraw.py");
export async function drawSheets(myinDir, out, env, most, old) {
  mkdirSync(out, { recursive: true });
  for (const name of readdirSync(out).filter((n) => /^preview_\d+\.png$/.test(n))) rmSync(path.join(out, name));
  try {
    const [oldStory, oldDir, redrawFiles] = old ?? ["-", "-"];
    const log = await runCapture(myinPython, [redrawScript, "os_myin", oldStory, oldDir, out, ...(redrawFiles ? [redrawFiles] : [])], { cwd: myinDir, env });
    const report = JSON.parse(readFileSync(path.join(out, "redraw.json"), "utf8"));
    const sheets = Array.from({ length: Math.min(most, Math.ceil(report.scenes / 12)) }, (_, i) => `preview_${String(i + 1).padStart(2, "0")}.png`);
    return { log, cells: report.cells ?? null, drawn: report.drawn ?? [], errors: report.errors ?? [], sheets, kept: report.kept ?? [], keep: Object.keys(report.keep ?? {}).length > 0 };
  } catch (error) {
    if (old) throw error;   // a redraw: the sheets stay as they are
    console.error(`myin sheets: our drawing failed, his preview draws them: ${error.message}`);
    const log = await runCapture(myinPython, ["render_myin.py", "os_myin", "preview"], { cwd: myinDir, env });
    return { log, cells: null, drawn: [], errors: [], sheets: readdirSync(out).filter((name) => /^preview_\d+\.png$/.test(name)).sort().slice(0, most) };
  }
}

/** The sheets drawn before and the storyboard they show, in the video's folder, as drawSheets takes them. */
async function oldSheets(previous, videoDir, myinDir, style) {
  const dir = path.join(videoDir, "sheets-old");
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  for (const [i, url] of previous.sheets.entries()) await fetchTo(url, path.join(dir, `preview_${String(i + 1).padStart(2, "0")}.png`));
  writeFileSync(path.join(videoDir, "myin_storyboard_sheets.json"), JSON.stringify(previous.storyboard, null, 1));
  return [styleStoryboard(videoDir, myinDir, style, "myin_storyboard_sheets.json"), dir];
}

/**
 * 바뀐 장면만 다시 그리기 (직원 요청 2026-11-13): after a 장면 수정안 is applied at ③, this video's sheets again in the folder ③ was made in —
 * only the changed scenes when the sheets are ours (they have cells), all of them once for sheets his preview() drew.
 */
export async function processMyinRedraw() {
  if (!myinPkg || !existsSync(redrawScript)) return false;
  // An OS without this step (or one that fails to answer) never holds up the preparation after it; a changed engine still stops here.
  const job = await call({ action: "myin_redraw_claim", ...(local ? { engine: engine() } : { ...shortClaim, ...brollClaim, ...basicClaim, ...r16Claim, ...screenClaim, ...insertClaim, ...pcField }) })
    .catch((error) => { if (error.code === "MYIN_ENGINE_DIFFERENT") throw error; console.error(`myin sheets redraw claim: ${error.message}`); return { idle: true }; });
  if (job.idle) return false;
  current = { step: "drawing", runId: job.runId };
  const lease = { runId: job.runId, lease: job.lease };
  try {
    const { work, videoDir, myinDir } = myinDirs(job.runId);
    const env = layoutEnv(myinEnv(), job.layout);
    if (ownRenderer(job)) {
      if (hasPhotos(job)) await fetchPhotos(job, work, videoDir, env);
      const { sheets, cells, lines } = await webShortSheets(job, work, videoDir);
      await call({ action: "myin_redraw_complete", ...lease, sheets, cells, drawn: cells, lines: lines.slice(0, 60) });
      console.log(`myin sheets drawn again (${job.renderer}): ${job.runId}`);
      return true;
    }
    writeFileSync(path.join(videoDir, "myin_storyboard.json"), JSON.stringify(job.storyboard, null, 1));
    writeSubtitles(videoDir, job.subtitlesAss);
    await fetchPhotos(job, work, videoDir, env);
    const old = job.previous ? await oldSheets({ storyboard: job.previous, sheets: job.sheets }, videoDir, myinDir, job.style) : ["-", "-"];
    const out = path.join(videoDir, "sheets-new");
    const drawEnv = { ...env, STORY: styleStoryboard(videoDir, myinDir, job.style) };
    const { log, cells, drawn, errors, sheets } = await drawSheets(myinDir, out, drawEnv, job.sheetUploadUrls.length, old);
    current.step = "upload";
    for (const [i, name] of sheets.entries()) await upload(job.sheetUploadUrls[i], path.join(out, name), "image/png");
    const lines = [...log.split("\n").filter((line) => line.includes("못 찾음")), ...errors].map((line) => line.slice(0, 300)).slice(0, 60);
    await call({ action: "myin_redraw_complete", ...lease, sheets: sheets.length, cells, drawn, lines });
    console.log(`myin sheets drawn again: ${job.runId} (${drawn.length} scenes)`);
  } catch (error) {
    console.error(`myin sheets redraw failed: ${job.runId}: ${error.message}`);
    await call({ action: "myin_redraw_fail", ...lease, code: String(error.code ?? "WORKER_MYIN_FAILED") }).catch(() => {});
  } finally {
    current = null;
  }
  return true;
}

/**
 * 렌더 전 관문 · 빈 화면 (로건 개발 문서 v3 7.2-3): every scene drawn at five moments by his engine; a scene that is one flat colour
 * above the subtitles at most of them is listed like a 「문구 못 찾음」 (so the run stops before any video is drawn). The check never
 * stops a run by failing itself.
 */
async function blankScenes(myinDir, videoDir, env, carry = []) {
  const script = path.join(path.dirname(fileURLToPath(import.meta.url)), "myin_frame_check.py");
  if (!existsSync(script)) return [];
  const out = path.join(videoDir, "frame-check.json");
  const result = await runOut(myinPython, [script, "os_myin", out, "5", ...carry], { cwd: myinDir, env });
  try { return result.ok ? JSON.parse(readFileSync(out, "utf8")).lines ?? [] : []; }
  catch { return []; }
}

/**
 * 내 컴퓨터로 ④ (2026-11-03): the 구독 대사 lines of a run whose ④ goes to a member's own computer, which has neither the Fish key nor
 * his voice tools. His stage_cta makes them here in the run's stage-1 folder, like the narration, and the files go to the OS.
 */
export async function processMyinCta() {
  if (!myinPkg || local) return false;
  const job = await call({ action: "myin_cta_claim", ...shortClaim, ...pcField });
  if (job.idle) return false;
  current = { step: "voice" };
  const lease = { runId: job.runId, lease: job.lease };
  try {
    if (job.seed) await myinRebuild(job.runId, job.seed, job.layout);
    const { work, videoDir, myinDir } = myinDirs(job.runId);
    const env = layoutEnv(myinEnv(), job.layout);
    writeFileSync(path.join(videoDir, "myin_storyboard.json"), JSON.stringify(job.storyboard, null, 1));
    const speaker = ctaAtVoicePace(myinVoiceEnv({ paragraphs: [], fishVoice: job.fishVoice }, env), work);
    await runAsync(speaker.python, ["stage_cta.py", "os_myin"], { cwd: myinDir, env: speaker.env });
    current.step = "upload";
    for (const line of job.lines) await upload(line.uploadUrl, path.join(videoDir, "cta", `cta_${String(line.index).padStart(2, "0")}.wav`), "audio/wav");
    await call({ action: "myin_cta_complete", ...lease });
    console.log(`myin cta ready: ${job.runId} (${job.lines.length})`);
  } catch (error) {
    console.error(`myin cta failed: ${job.runId}: ${error.message}`);
    await call({ action: "myin_stage_fail", ...lease, ...stopOf(error, "WORKER_MYIN_FAILED") }).catch(() => {});
  } finally {
    current = null;
  }
  return true;
}

const myinEnv = () => withTools({ ...process.env, PYTHONIOENCODING: "utf-8", PYTHONUNBUFFERED: "1", SRC: "os_voice", STORY: "myin_storyboard.json" });
const myinDirs = (runId) => {
  const work = path.join(myinWork, runId);
  if (!existsSync(work)) throw Object.assign(new Error("no work folder for this run on this PC"), { code: "MYIN_WORK_MISSING" });
  return { work, videoDir: path.join(work, "voice", "os_myin"), myinDir: path.join(work, "tools", "myin_pipeline") };
};
// Scene times exactly as his renderer resolves them (source seconds, before holds): the clip ranges come from these.
const RESOLVE_PY = `import json, myin_engine as M
st = json.load(open("../../voice/os_myin/myin_storyboard.json", encoding="utf-8"))
w = json.load(open("../../voice/os_myin/words.json", encoding="utf-8"))
print("TIMES " + json.dumps([[s["t0"], s["t1"]] for s in M.resolve(st, w)]))`;

// 문장 하나 고치기 (요청 2번, 2026-11-17): our script next to this file, run in the voice's engine folder — takes to listen to, a take swapped, a pause added.
const voiceEditScript = path.join(path.dirname(fileURLToPath(import.meta.url)), "myin_voice_edit.py");
const wordsScript = path.join(path.dirname(fileURLToPath(import.meta.url)), "myin_words.py");
const readCheckScript = path.join(path.dirname(fileURLToPath(import.meta.url)), "myin_read_check.py");
const crackScript = path.join(path.dirname(fileURLToPath(import.meta.url)), "myin_crack_check.py");
// 대본 맞춤 (영상 편집 반복 방식 v0.1 E, 대표 2026-12-08): the script's own words timed in the sound (tools/myin_align.py), run by the
// aligner folder's own Python (WhisperX + the Korean wav2vec2 model, synced to every render PC like the engine). Unset = heard as before.
const alignScript = path.join(path.dirname(fileURLToPath(import.meta.url)), "myin_align.py");
const alignRoot = process.env.MYIN_ALIGN?.trim() ?? "";
/** A run's words are the script's (aligned) or heard: chosen once, at its first words, and kept for every later voice fix of the run,
 * because its storyboard cues are written in that spelling (heard: 「브라우는」 for 브라우니는). A run without words yet is aligned. */
export const alignsWords = (videoDir, root = alignRoot) => Boolean(root) && (!existsSync(path.join(videoDir, "words.json")) || readText(path.join(videoDir, WORDS_KIND)).trim() === "script");
export const WORDS_KIND = "words_kind.txt";

/** 테이크 고르기: one sentence's takes from a voice this PC made, up to the OS to listen to (nothing paid). */
export async function processMyinTakes() {
  if (!myinPkg || local || !existsSync(voiceEditScript)) return false;
  const job = await call({ action: "myin_takes_claim", ...pcField });
  if (job.idle) return false;
  current = { step: "takes", runId: job.runId };
  const lease = { runId: job.runId, lease: job.lease };
  try {
    const work = path.join(myinWork, job.runId), out = path.join(work, "voice", "takes-out");
    if (!existsSync(path.join(work, "voice", "os_voice", "voice.wav"))) throw Object.assign(new Error("no voice of this run on this PC"), { code: "MYIN_TAKES_NO_VOICE" });
    rmSync(out, { recursive: true, force: true });
    const speaker = myinVoiceEnv({ paragraphs: [], fishVoice: job.fishVoice });   // the voice comes with the job: this PC has no FISH_VOICE_ID of its own
    const style = voiceStyleOf(path.join(work, "voice", "os_voice"));
    if (style) Object.assign(speaker.env, VOICE_STYLES[style]);
    const result = await runOut(speaker.python, [voiceEditScript, "os_voice", "takes", String(job.p), job.text, out], { cwd: path.join(work, "tools", "mindmap_pipeline"), env: speaker.env });
    if (!result.ok) throw Object.assign(new Error(fixReport(result.out) || "takes failed"), { code: /테이크 바꾸기/.test(result.out) ? "MYIN_TAKES_UNAVAILABLE" : "MYIN_TAKES_FAILED" });
    const listed = JSON.parse(readFileSync(path.join(out, "takes.json"), "utf8")).takes;
    if (!listed.length) throw Object.assign(new Error("no takes of that sentence"), { code: "MYIN_TAKES_NONE" });
    const { uploads } = await call({ action: "myin_takes_upload", ...lease, files: listed.map((take) => take.file) });
    for (const item of uploads) await upload(item.url, path.join(out, item.name), "audio/mpeg");
    await call({ action: "myin_takes_complete", ...lease, takes: listed.map(({ name, file, current: now }) => ({ name, file, current: now })) });
    console.log(`myin takes ready: ${job.runId} (${listed.length})`);
  } catch (error) {
    console.error(`myin takes failed: ${job.runId} ${error.message}`);
    await call({ action: "myin_takes_fail", ...lease, code: error.code ?? "MYIN_TAKES_FAILED" }).catch(() => undefined);
  }
  return true;
}

// 장면 그림 v0 (편집기 3차 요청, 2026-11-09): our script next to this file, run inside the engine with the editor's own functions, which the engine
// carries from that release on (tools/editor/engine_common.py). Only a computer with both asks for scene pictures instead of clips.
const v0Script = path.join(path.dirname(fileURLToPath(import.meta.url)), "myin_v0.py");
export const stillsReady = (pkg = myinPkg) => Boolean(pkg) && existsSync(v0Script) && existsSync(path.join(pkg, "tools", "editor", "engine_common.py"));

/** v0's files as the editor screen takes them: the version, the edit video, pictures and sound lines (flat names). */
export const stillFileList = (dir) => readdirSync(dir).filter((name) => /^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}\.(json|srt|mp4|m4a|jpg)$/.test(name)).sort()
  .map((name) => ({ name, bytes: statSync(path.join(dir, name)).size })).filter((file) => file.bytes > 0);

/** 장면 그림 v0: every scene's finished look and the laid timeline, up to the editor screen; no clip is drawn. */
async function drawStills(job, lease, { videoDir, myinDir }, drawEnv) {
  const out = path.join(videoDir, "v0"), editor = path.join(myinDir, "..", "editor");
  // A run folder copied from the engine before it carried the editor functions takes them from the engine now.
  if (!existsSync(path.join(editor, "engine_common.py"))) cpSync(path.join(myinPkg, "tools", "editor"), editor, { recursive: true });
  await runAsync(myinPython, [v0Script, out], { cwd: myinDir, env: drawEnv });
  const files = stillFileList(out);
  current.step = "upload";
  const { uploads } = await call({ action: "myin_stills_upload", ...lease, files });
  for (const item of uploads) await upload(item.url, path.join(out, item.name), item.type);
  await call({ action: "myin_clips_complete", ...lease, stills: { files: files.length } });
  console.log(`myin scene pictures ready: ${job.runId} (${files.length} files)`);
}

/** v13 stage 4a: his 720p clips of the opening with its reel and of each metaphor scene, for Logan to check before the full render. */
export async function processMyinClips() {
  if (!myinPkg) return false;
  const stills = stillsReady() ? { stills: true } : {};
  const job = await call({ action: "myin_clips_claim", ...(local ? { engine: engine() } : { ...shortClaim, ...brollClaim, ...basicClaim, ...r16Claim, ...screenClaim, ...insertClaim, ...pcField }), ...stills });
  if (job.idle) return false;
  current = { step: "drawing", runId: job.runId };
  const lease = { runId: job.runId, lease: job.lease };
  try {
    if (job.seed) await myinRebuild(job.runId, job.seed, job.layout);
    const { work, videoDir, myinDir } = myinDirs(job.runId);
    const env = layoutEnv(myinEnv(), job.layout);
    if (ownRenderer(job)) {
      const names = [];
      for (const clip of job.clips) {
        const file = path.join(videoDir, `${clip.name}.mp4`);
        // 빠른 미리보기 (「영상 편집 반복 방식 v0.1」 ③): the preview at half size (540×960); ④ always draws the 1080p video anew.
        await drawerOf(job)(job, work, videoDir, file, ["--preview"]);
        current.step = "upload";
        await upload(clip.uploadUrl, file, "video/mp4");
        current.step = "drawing";
        names.push(clip.name);
      }
      await call({ action: "myin_clips_complete", ...lease, names });
      console.log(`myin clips ready (${job.renderer}): ${job.runId}`);
      return true;
    }
    writeSubtitles(videoDir, job.subtitlesAss);
    const drawEnv = { ...env, STORY: styleStoryboard(videoDir, myinDir, job.style) };
    if (job.stills) { await drawStills(job, lease, { videoDir, myinDir }, drawEnv); return true; }
    const out = await runCapture(myinPython, ["-c", RESOLVE_PY], { cwd: myinDir, env });
    const times = JSON.parse(out.split("\n").find((line) => line.startsWith("TIMES ")).slice(6));
    const names = [];
    counting("장면", job.clips.length, () => names.length);
    for (const clip of job.clips) {
      const [t0, t1] = times[clip.scene - 1];
      const [a, b] = clip.name === "clip_short" ? [0, times.at(-1)[1] + 0.3] : clip.name === "clip_opening" ? [0, times[1][0] + 0.3] : [Math.max(0, t0 - 0.5), t1 + 0.3];
      await runAsync(myinPython, ["render_myin.py", "os_myin", "clip", a.toFixed(2), b.toFixed(2), clip.name, "4"], { cwd: myinDir, env: drawEnv });
      current.step = "upload";
      await upload(clip.uploadUrl, path.join(videoDir, `${clip.name}.mp4`), "video/mp4");
      current.step = "drawing";
      names.push(clip.name);
    }
    await call({ action: "myin_clips_complete", ...lease, names });
    console.log(`myin clips ready: ${job.runId} (${names.length})`);
  } catch (error) {
    console.error(`myin clips failed: ${job.runId}: ${error.message}${error.cause ? ` · cause: ${error.cause.code ?? error.cause.message}` : ""}`);
    await call({ action: "myin_stage_fail", ...lease, ...stopOf(error, "WORKER_MYIN_FAILED") }).catch(() => {});
  } finally {
    current = null;
  }
  return true;
}

// 전체 영상 그리기 일꾼 수 (2026-11-25): 4 drew 13.9 frames a second on the 8-core Mac mini; MYIN_RENDER_PROCS sets it per PC.
const renderProcs = () => String(Math.max(1, Math.min(16, Math.floor(Number(process.env.MYIN_RENDER_PROCS)) || 4)));
// The full render prints no times of its own; these four lines show where its hour goes.
const stamp = (what, runId) => console.log(`${new Date().toISOString()} myin final ${what}: ${runId}`);

/** v13 stage 4b: his full render, mix and handouts; the OS gets the video, 한장정리.png, 덱_전체.pdf, subs_youtube.srt and a loudness check. */
/** The finished video's loudness (LUFS, true peak), as the OS shows it. */
function loudness(video, env) {
  // Per-frame lines go to the verbose log: a 12-minute video printed 1.2 MB of them and overflowed spawnSync's buffer before the summary.
  const report = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", video, "-vn", "-af", "ebur128=peak=true:framelog=verbose", "-f", "null", "-"], { encoding: "utf8", env, maxBuffer: 16 * 1024 * 1024 }).stderr ?? "";
  const last = (pattern) => Number([...report.matchAll(pattern)].at(-1)?.[1]);
  const lufs = last(/\bI:\s+(-?\d+(?:\.\d+)?) LUFS/g), peak = last(/Peak:\s+(-?\d+(?:\.\d+)?) dBFS/g);
  if (!Number.isFinite(lufs) || !Number.isFinite(peak)) throw Object.assign(new Error("loudness check did not run"), { code: "MYIN_LOUDNESS_UNKNOWN" });
  return { lufs, peak };
}

// ── 한 문장 고치기 ② (대표 2026-11-26 「딱 해당 구간만 다시 뽑고 이어 붙이기」) ──
const PATCH_RAW = "myin_video_final_myin_v1_raw.mp4", PATCH_KEPT = "patch-before";
const voiceFitScript = path.join(path.dirname(fileURLToPath(import.meta.url)), "myin_voice_fit.py");
const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
/** Each paragraph sound with its tables, the timings and what the checks said, as they are before the fix (clones on APFS). */
export function keepParagraphSounds(voiceDir) {
  const kept = path.join(voiceDir, PATCH_KEPT);
  rmSync(kept, { recursive: true, force: true });
  mkdirSync(kept);
  for (const name of readdirSync(voiceDir)) if (/^p\d{2,3}_(t\.wav|(?!s\d).*\.json)$/.test(name) || ["timings.json", "pauses.json", "misreads.json"].includes(name)) copyFileSync(path.join(voiceDir, name), path.join(kept, name), fsConstants.COPYFILE_FICLONE);
}
const keptChecks = (voiceDir) => {
  const read = (name) => { try { return readJson(path.join(voiceDir, PATCH_KEPT, name)); } catch { return null; } };
  return { pauses: read("pauses.json"), misreads: read("misreads.json") };
};
/** The paragraphs that check worse than before: more pitch leaps and misread words, or as many of those and more odd pauses. */
export function worseParagraphs(before, after) {
  if (!Array.isArray(before.pauses)) return [];
  const score = (checks, p) => {
    const rows = (checks.pauses ?? []).filter((row) => row.p === p), leaps = rows.filter((row) => row.kind === "음이탈").length;
    return [leaps + (before.misreads && after.misreads ? checks.misreads.filter((row) => row.p === p).length : 0), rows.length - leaps];
  };
  return [...new Set([...after.pauses, ...(after.misreads ?? [])].map((row) => row.p))].sort((a, b) => a - b)
    .filter((p) => { const [a, b] = score(before, p), [c, d] = score(after, p); return c > a || (c === a && d > b); });
}
/** Those paragraphs' sounds and tables back from before the round. */
export function restoreParagraphs(voiceDir, paragraphs) {
  const kept = path.join(voiceDir, PATCH_KEPT), names = paragraphs.map((p) => `p${String(p).padStart(2, "0")}_`);
  for (const name of readdirSync(kept)) if (names.some((start) => name.startsWith(start))) copyFileSync(path.join(kept, name), path.join(voiceDir, name), fsConstants.COPYFILE_FICLONE);
}
/** The paragraph sounds voice_fix made again, fitted to the ones they replace; false when one is too different to fit. */
async function fitParagraphSounds(speaker, voiceDir, env) {
  const kept = path.join(voiceDir, PATCH_KEPT);
  for (const name of readdirSync(kept).filter((name) => name.endsWith("_t.wav"))) {
    const now = path.join(voiceDir, name);
    if (!existsSync(now) || readFileSync(now).equals(readFileSync(path.join(kept, name)))) continue;
    if (!(await runOut(speaker.python, [voiceFitScript, path.join(kept, name), now], { env })).ok) return false;
  }
  return true;
}
/** His joined timings before and after the fix put every paragraph at the same place (±40 ms, his timings are rounded to 10 ms). */
export function sameTimes(before, after) {
  const a = before?.paragraphs ?? [], b = after?.paragraphs ?? [];
  return a.length > 0 && a.length === b.length && Math.abs(before.total - after.total) <= 0.04 && a.every((p, i) => Math.abs(p.start - b[i].start) <= 0.04 && Math.abs(p.dur - b[i].dur) <= 0.04);
}
/** The finished video again with the new voice: his remix over the picture the last final drew (1–2 minutes), its loudness, and up. */
async function patchFinal(job, work, videoDir) {
  current.step = "mixing";
  const myinDir = path.join(work, "tools", "myin_pipeline");
  const story = existsSync(path.join(videoDir, "myin_storyboard_styled.json")) ? "myin_storyboard_styled.json" : "myin_storyboard.json";
  const drawEnv = { ...layoutEnv(myinEnv(), job.layout), STORY: story };
  // His remix trims the YouTube subtitles again when the intro is off: the ones the OS already has stay, so the file here does too.
  const srt = path.join(videoDir, "subs_youtube.srt"), srtKept = `${srt}.patch`;
  if (existsSync(srt)) copyFileSync(srt, srtKept);
  try { await runAsync(myinPython, ["render_myin.py", "os_myin", "remix", `../../voice/os_myin/${PATCH_RAW}`, "final_myin_v1.mp4"], { cwd: myinDir, env: drawEnv }); }
  finally { if (existsSync(srtKept)) renameSync(srtKept, srt); }
  const video = path.join(videoDir, "final_myin_v1.mp4");
  const { lufs, peak } = loudness(video, drawEnv);
  current.step = "upload";
  await upload(job.patch.videoUploadUrl, video, "video/mp4");
  console.log(`myin final sound-only: ${job.runId} (${lufs} LUFS, peak ${peak})`);
  return { bytes: statSync(video).size, durationSeconds: seconds(video), lufs, peak };
}

export async function processMyinFinal() {
  if (!myinPkg) return false;
  const job = await call({ action: "myin_final_claim", ...(local ? { engine: engine() } : { ...shortClaim, ...brollClaim, ...basicClaim, ...r16Claim, ...screenClaim, ...insertClaim, ...pcField }) });
  if (job.idle) return false;
  stamp("claimed", job.runId);
  current = { step: "drawing", runId: job.runId };
  const lease = { runId: job.runId, lease: job.lease };
  try {
    if (job.seed) await myinRebuild(job.runId, job.seed, job.layout);
    const { work, videoDir, myinDir } = myinDirs(job.runId);
    const env = layoutEnv(myinEnv(), job.layout);
    // ④ sound edits made after the preparation reach the render in the storyboard the OS hands out with the job.
    if (job.storyboard) writeFileSync(path.join(videoDir, "myin_storyboard.json"), JSON.stringify(job.storyboard, null, 1));
    writeSubtitles(videoDir, job.subtitlesAss);
    // 빠른 미리보기 (「영상 편집 반복 방식 v0.1」 ③, 대표 2026-12-08): Logan's engine draws 10 frames a second (the split helpers get the
    // same MYIN_FINAL_FPS), the finished video goes up at 960×540 and the handouts wait for the 1080p video after it.
    const drawEnv = { ...env, STORY: styleStoryboard(videoDir, myinDir, job.style), ...(job.quick ? { MYIN_FINAL_FPS: "10" } : {}) };
    const video = path.join(videoDir, "final_myin_v1.mp4");
    if (ownRenderer(job)) {
      // the picture and the voice (brought to −14 LUFS) in one pass; its subtitles are drawn in and also go to YouTube as SRT
      await drawerOf(job)(job, work, videoDir, video);
      const shift = job.renderer === "basic" ? BASIC_OPENING_SECONDS : 0;
      // r16: the engine's own subtitle timing (it joins the chapters with its own gap), written next to the video
      if (job.renderer === "r16") renameSync(video.replace(/\.mp4$/, ".srt"), path.join(videoDir, "subs_youtube.srt"));
      else writeFileSync(path.join(videoDir, "subs_youtube.srt"), webShortSrt((job.storyboard.subtitles ?? []).map(([a, b, text]) => [a + shift, b + shift, text])));
      // 피드용 1:1 · 4:5 (asked for on the OS): the same story drawn in each frame, with the same voice
      for (const size of Object.keys(job.sizeUploadUrls ?? {})) await webShort(job, work, videoDir, path.join(videoDir, `final_${size.replace(":", "x")}.mp4`), ["--format", size]);
    } else if (job.layout === "short") {
      await runAsync(myinPython, ["render_myin.py", "os_myin", "render", renderProcs()], { cwd: myinDir, env: { ...drawEnv, OUTNAME: "final_myin_v1_raw.mp4", MYIN_VIDEO_ONLY: "1" } });
      stamp("drawn", job.runId);
      // 숏폼: his picture with the voice alone, as the pilots A1–A3 (no music, no effects), brought to the longform's −14 LUFS
      // (the A1 pilot measured −16 LUFS, peak −0.5 dB); no handouts.
      const end = Number(job.storyboard?.end);
      execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", path.join(videoDir, "myin_video_final_myin_v1_raw.mp4"), "-i", path.join(work, "voice", "os_voice", "voice.wav"),
        "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-af", "pan=stereo|c0=c0|c1=c0,loudnorm=I=-14:TP=-1.5:LRA=11", "-ar", "48000", "-c:a", "aac", "-b:a", "192k", ...(end > 0 ? ["-t", String(end)] : []), video], { env });
    } else {
      // 나눠 그리기: idle render PCs on the office network draw pieces too; the render below then only fills what is missing.
      const split = local ? { used: false } : await splitPieces({ runId: job.runId, work, myinDir, env: drawEnv, python: myinPython, procs: Number(renderProcs()), helpers: parseHelpers(process.env.MYIN_HELPERS),
        onStart: (total, done) => counting("조각", total, done) })
        .catch((error) => { console.error(`split skipped: ${error.message}`); return { used: false }; });
      if (split.used) console.log(`${new Date().toISOString()} myin final split: ${job.runId} ${split.done}/${split.pieces} pieces in ${split.seconds} s · ${Object.entries(split.by).map(([k, v]) => `${k} ${v}`).join(" · ")}`);
      await runAsync(myinPython, ["render_myin.py", "os_myin", "render", renderProcs()], { cwd: myinDir, env: { ...drawEnv, OUTNAME: "final_myin_v1_raw.mp4", MYIN_VIDEO_ONLY: "1", ...(split.used ? { MYIN_REUSE_PIECES: "1" } : {}) } });
      stamp("drawn", job.runId);
      await runAsync(myinPython, ["render_myin.py", "os_myin", "remix", "../../voice/os_myin/myin_video_final_myin_v1_raw.mp4", "final_myin_v1.mp4"], { cwd: myinDir, env: drawEnv });
      stamp("mixed", job.runId);
      if (job.news?.length) { await newsSplice(job, work, videoDir, video); stamp("spliced", job.runId); }
      if (job.quick) {
        const small = path.join(videoDir, "final_quick.mp4");
        await runAsync("ffmpeg", ["-y", "-loglevel", "error", "-i", video, "-vf", "scale=960:540", "-c:v", "libx264", "-preset", "veryfast", "-crf", "26", "-pix_fmt", "yuv420p",
          "-c:a", "copy", "-movflags", "+faststart", small], { env });
        renameSync(small, video);
      } else await runAsync(myinPython, ["render_myin.py", "os_myin", "handouts"], { cwd: myinDir, env: drawEnv });
    }
    const { lufs, peak } = loudness(video, env);
    current.step = "upload";
    await upload(job.videoUploadUrl, video, "video/mp4");
    if (job.summaryUploadUrl) await upload(job.summaryUploadUrl, path.join(videoDir, "handouts", "한장정리.png"), "image/png");
    if (job.deckUploadUrl) await upload(job.deckUploadUrl, path.join(videoDir, "handouts", "덱_전체.pdf"), "application/pdf");
    await upload(job.srtUploadUrl, path.join(videoDir, "subs_youtube.srt"), "application/x-subrip");
    const sizes = Object.entries(job.renderer === "web" ? job.sizeUploadUrls ?? {} : {});
    for (const [size, url] of sizes) await upload(url, path.join(videoDir, `final_${size.replace(":", "x")}.mp4`), "video/mp4");
    stamp("uploaded", job.runId);
    await call({ action: "myin_final_complete", ...lease, bytes: readFileSync(video).length, durationSeconds: seconds(video), lufs, peak, ...(sizes.length ? { sizes: true } : {}) });
    console.log(`myin final ready: ${job.runId} (${lufs} LUFS, peak ${peak})`);
    if (job.renderer === "r16") dropR16Clips(work);
    if (!local) void dropSupersededFolders();   // this render PC at once; the others within the hour (staff computers keep theirs)
  } catch (error) {
    console.error(`myin final failed: ${job.runId}: ${error.message}${error.cause ? ` · cause: ${error.cause.code ?? error.cause.message}` : ""}`);
    await call({ action: "myin_stage_fail", ...lease, ...stopOf(error, "WORKER_MYIN_FAILED") }).catch(() => {});
  } finally {
    current = null;
  }
  return true;
}

export async function processShortform(){
  if(runId||diskFreeGb()<2)return false;
  checkShortformRuntime();
  // Version 6 also supports the dynamic ad motion/caption contract. Older workers skip these jobs.
  const diagramTypes=shortformDiagramCapabilities();
  const onlyRenderId=process.env.SHORTFORM_RENDER_ID;
  // 7 = also the ads drawn by the web short renderer; it needs the short package's fonts (MYIN_PKG_SHORT).
  const job=await call({action:"shorts_claim",layoutVersion:adWebReady()?8:6,...(onlyRenderId?{renderId:onlyRenderId}:{}),...(diagramTypes.length?{diagramTypes}:{})});
  if(job.idle)return false;
  const dir=mkdtempSync(path.join(os.tmpdir(),"brandyaction-shorts-")),lease={renderId:job.renderId,lease:job.lease};
  current={renderId:job.renderId,step:"drawing"};void heartbeat();
  try{
    const sourceFile=job.mode==="reuse"?path.join(dir,"source.mp4"):undefined;
    if(sourceFile)await fetchShortformTo(job.sourceUrl,sourceFile,1_000_000_000);
    const scenes=[];
    for(const [index,scene] of job.scenes.entries()){
      const input={...scene};
      if(scene.imageUrl){input.imageFile=path.join(dir,`image-${index}`);await fetchShortformTo(scene.imageUrl,input.imageFile,25_000_000);}
      if(job.mode==="direct"&&scene.hasVoice){
        const audio=await call({action:"shorts_voice",...lease,index});
        input.audioFile=path.join(dir,`voice-${index}.mp3`);await fetchShortformTo(audio.url,input.audioFile,12*1024*1024);
      }
      scenes.push(input);
    }
    const result=job.renderer==="web"?await renderAdWeb(job,scenes,dir):await renderShortform({mode:job.mode,scenes,sourceFile,dir,ad1080:job.ad1080===true,adEditing:job.adEditing,aspect:job.aspect??"9:16"});
    await upload(job.uploadUrl,result.file,"video/mp4");
    const bytes=readFileSync(result.file);
    await call({action:"shorts_complete",...lease,bytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex"),duration:result.duration});
    console.log(`shortform ready: ${job.renderId}`);
  }catch(error){
    const code=String(error.code??"SHORTFORM_RENDER_FAILED");
    console.error(`shortform failed: ${job.renderId}: ${code}`);
    await call({action:"shorts_fail",...lease,code}).catch(()=>{});
  }finally{current=null;rmSync(dir,{recursive:true,force:true});}
  return true;
}
const adWebReady=()=>Boolean(myinPkgShort&&existsSync(path.join(myinPkgShort,"assets","fonts")));
/** 광고 영상 (2026-12-02): the scenes' Fish lines joined at their scene times into one voice, the scenes into the web short's story. */
async function renderAdWeb(job,scenes,dir){
  const ffmpeg=process.env.SHORTFORM_FFMPEG||"ffmpeg",fail=(code)=>Object.assign(new Error(code),{code});
  for(const scene of scenes){
    if(!scene.audioFile)throw fail("SHORTFORM_VOICE_MISSING");
    if(probeShortform(scene.audioFile).duration>scene.end-scene.start+0.1)throw fail("SHORTFORM_VOICE_TOO_LONG");
  }
  const voice=path.join(dir,"voice.wav"),story=path.join(dir,"story.json"),theme=path.join(dir,"theme.json"),out=path.join(dir,"ad.mp4");
  const join=scenes.map((s,i)=>`[${i}:a]aresample=48000,aformat=channel_layouts=mono,apad=whole_dur=${s.end-s.start},atrim=0:${s.end-s.start}[a${i}]`).join(";")
    +";"+scenes.map((_,i)=>`[a${i}]`).join("")+`concat=n=${scenes.length}:v=0:a=1[v]`;
  if(await runCode(ffmpeg,["-v","error","-y",...scenes.flatMap(s=>["-i",s.audioFile]),"-filter_complex",join,"-map","[v]",voice])!==0)throw fail("SHORTFORM_RENDER_FAILED");
  writeFileSync(story,JSON.stringify(adWebStory({scenes:scenes.map(s=>({seconds:s.end-s.start,text:s.text,photo:path.basename(s.imageFile)})),...job.endcard,look:job.look,title:job.title})));
  // a format frame (광고 화면 틀) keeps that format's own caption; the plain ad moves the caption to the top
  const base=JSON.parse(readFileSync(path.join(webShortDir,"theme.json"),"utf8"));
  writeFileSync(theme,JSON.stringify(job.look?base:adWebTheme(base)));
  current.step="drawing";
  const code=await runCode(myinPython,[path.join(webShortDir,"render.py"),story,voice,out,"--fonts",path.join(myinPkgShort,"assets","fonts"),"--photos",dir,
    "--theme",theme,"--format",job.aspect??"9:16"],{env:myinEnv()});
  if(code!==0&&code!==2)throw fail("SHORTFORM_RENDER_FAILED");
  // ponytail: render.py writes crf 17; a long ad past the OS's 50 MB is encoded once more, smaller
  if(statSync(out).size>45_000_000){
    const small=path.join(dir,"ad-small.mp4");
    if(await runCode(ffmpeg,["-v","error","-y","-i",out,"-c:v","libx264","-crf","23","-preset","medium","-pix_fmt","yuv420p","-c:a","copy","-movflags","+faststart",small])!==0)throw fail("SHORTFORM_RENDER_FAILED");
    return {file:small,duration:probeShortform(small).duration};
  }
  return {file:out,duration:probeShortform(out).duration};
}
async function fetchShortformTo(url,file,max){
  const response=await fetch(url,{signal:AbortSignal.timeout(180_000)});
  if(!response.ok||!response.body||Number(response.headers.get("content-length"))>max)
    throw Object.assign(new Error("download rejected"),{code:"SHORTFORM_DOWNLOAD_FAILED"});
  const reader=response.body.getReader();let size=0;writeFileSync(file,"");
  try{
    for(;;){const {value,done}=await reader.read();if(done)break;
      size+=value.length;if(size>max)throw Object.assign(new Error("download too large"),{code:"SHORTFORM_DOWNLOAD_TOO_LARGE"});
      appendFileSync(file,value);
    }
  }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}

/** A member's own computer: only the steps they sent to it (③ drafts, ④ with the full video), one at a time; nothing of the render PC's queue or catalogs. */
async function runLocal() {
  if (!osUrl.startsWith("https://") || !secret.startsWith("bos_pat_")) throw new Error("OS_URL (https) and MYIN_LOCAL_KEY (내 컴퓨터 렌더 키) are required");
  if (!existsSync(path.join(myinPkg, "tools", "myin_pipeline", "render_myin.py"))) throw new Error("MYIN_PKG must point at the same v13 engine as the render PC");
  console.log(`내 컴퓨터 렌더: engine ${engine()}`);
  void heartbeat();
  heartbeats();
  do {
    const worked = await processMyinWords().then((done) => done || processMyinRedraw()).then((done) => done || processMyinPrep()).then((done) => done || processMyinClips()).then((done) => done || processMyinFinal()).then((done) => done || processImageAds()).catch((error) => {
      // The render PC moved to another engine: exit 3 between jobs, so the runner (public/myin-local) installs it and starts again.
      if (error.code === "MYIN_ENGINE_DIFFERENT") { console.error(`${error.message} (engine ${engine()})`); process.exit(3); }
      console.error(error.message);
      return false;
    });
    if (process.argv.includes("--once")) break;
    if (!worked) await new Promise((resolve) => setTimeout(resolve, 30_000));
  } while (true);
}

/**
 * 문장 테이크 (영상 편집기 · 로건 개발 문서 v3 7.2-1): sentences an editor asked to have read again in the video's voice. His voice
 * tools and the Fish key are only here; myin_say.py makes k takes per sentence like the narration and measures each ending.
 */
export async function processMyinSay() {
  if (!myinPkg || local) return false;
  const job = await call({ action: "myin_say_claim" });
  if (job.idle) return false;
  current = { step: "voice" };
  const lease = { sayId: job.sayId, lease: job.lease };
  const dir = mkdtempSync(path.join(os.tmpdir(), "myin-say-"));
  try {
    const speaker = myinVoiceEnv({ paragraphs: [], fishVoice: job.fishVoice }, myinEnv());
    const script = path.join(path.dirname(fileURLToPath(import.meta.url)), "myin_say.py");
    const takes = [];
    for (const [i, sentence] of job.sentences.entries()) {
      const out = path.join(dir, `s${i}`);
      const result = await runOut(speaker.python, [script, path.join(myinPkg, "tools"), out, String(job.takes), sentence], { cwd: path.join(myinPkg, "tools", "mindmap_pipeline"), env: speaker.env });
      const line = result.out.trim().split("\n").reverse().find((row) => row.startsWith("{\"takes\""));
      if (!result.ok || !line) throw Object.assign(new Error(`sentence ${i} was not made`), { code: "MYIN_SAY_VOICE_FAILED" });
      current.step = "upload";
      for (const take of JSON.parse(line).takes) {
        await upload(job.uploads[i][take.k], path.join(out, `t${take.k}.wav`), "audio/wav");
        takes.push({ i, ...take });
      }
    }
    await call({ action: "myin_say_complete", ...lease, takes });
    console.log(`myin say ready: ${job.sayId} (${takes.length} takes)`);
  } catch (error) {
    console.error(`myin say failed: ${job.sayId}: ${error.message}`);
    await call({ action: "myin_say_fail", ...lease, code: String(error.code ?? "WORKER_MYIN_FAILED") }).catch(() => {});
  } finally {
    rmSync(dir, { recursive: true, force: true });
    current = null;
  }
  return true;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && local) await runLocal();
else if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!osUrl.startsWith("https://") || secret.length < 32) throw new Error("OS_URL (https) and YOUTUBE_MEDIA_WORKER_SECRET are required");
  const shortsOnly=process.argv.includes("--shorts-only");
  if (!shortsOnly&&!existsSync(path.join(mindmapDir, "tools", "mindmap_pipeline", "stage_render.py"))) throw new Error("MINDMAP_DIR must point at Logan's unzipped mind-map package");
  console.log(`render PC name: ${pcName}`);
  // 나눠 그리기: the other render PCs call this PC's helper script over SSH; each release keeps its own copy current.
  try { const helper = path.join(os.homedir(), "render", "myin_help_pieces.sh"); copyFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "myin_help_pieces.sh"), helper); execFileSync("chmod", ["755", helper]); }
  catch (error) { console.error(`split helper not installed: ${error.message}`); }
  fishUrl = await fishRelay().catch(() => "");   // without it the engine asks Fish itself, as before
  await heartbeat(); // knows whether this PC's engine is held before it claims anything
  heartbeats();
  void reportDiagramCatalog();
  setInterval(() => void reportDiagramCatalog(), 60 * 60_000).unref();
  void reportSoundCatalog();
  setInterval(() => void reportSoundCatalog(), 60 * 60_000).unref();
  void dropSupersededFolders();
  setInterval(() => void dropSupersededFolders(), 60 * 60_000).unref();
  do {
    // No render ready? Advance the voice queue one step (review or one paragraph) so no separate scheduler is needed.
    const worked = held ? false : await (shortsOnly?processShortform():processOne().then((rendered) => rendered || processMyinBreath()).then((rendered) => rendered || processShortRefs()).then((rendered) => rendered || processNewsClips()).then((rendered) => rendered || processMyinWords()).then((rendered) => rendered || processMyinTakes()).then((rendered) => rendered || processMyinSay()).then((rendered) => rendered || processMyinCta()).then((rendered) => rendered || processMyinRedraw()).then((rendered) => rendered || processMyinPrep())
      .then((rendered) => rendered || processMyinClips()).then((rendered) => rendered || processMyinFinal()).then((rendered) => rendered || (current = { step: "voice" }, call(runId ? { runId } : {}, "worker")).then((step) => {
      if (step.processed) console.log(`voice step: ${JSON.stringify(step).slice(0, 300)}`);
      return step.processed;
    }).finally(() => { current = null; })).then(rendered=>rendered||processShortform()).then(rendered=>rendered||processImageAds()))
      .catch((error) => { console.error(error.message); return false; });
    stopping = null; // a cancelled run that is started again is new work
    if (process.argv.includes("--once")) break;
    if (!worked) await new Promise((resolve) => setTimeout(resolve, 30_000));
  } while (true);
}
