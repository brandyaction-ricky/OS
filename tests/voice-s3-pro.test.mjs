import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

// 전부 S3 Pro (대표 2026-12-30, blind samples): new voices are read on s3-pro; a video begun on drama-3 stays on it, and the two never mix.
process.env.MYIN_PKG ||= "/tmp/none";
const { asksRelay, fishRelay, myinVoiceEnv } = await import("../tools/youtube-media-worker.mjs");
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("the relay asks Fish on the video's model in place of the one written in the engine", async () => {
  const seen = [], fish = createServer((request, response) => { seen.push(request.headers.model); request.resume(); response.end("wav"); });
  await new Promise((resolve) => fish.listen(0, "127.0.0.1", resolve));
  try {
    const relay = await fishRelay(`http://127.0.0.1:${fish.address().port}`);
    const ask = (url) => fetch(url, { method: "POST", headers: { model: "drama-3", authorization: "Bearer k" }, body: "{}" });
    for (const url of [`${relay}/?model=s3-pro`, relay]) assert.equal((await ask(url)).status, 200);
    assert.deepEqual(seen, ["s3-pro", "drama-3"]);
  } finally { fish.closeAllConnections(); fish.close(); }
});

test("without the relay an S3 Pro video is refused, never read on the engine's own model; a drama-3 one goes on", () => {
  const job = (model) => ({ paragraphs: [{ index: 0, text: "가" }], fishVoice: { referenceId: "v", model } }), base = { PATH: "/usr/bin", FISH_API_KEY: "k" };
  assert.throws(() => myinVoiceEnv(job("s3-pro"), base), { code: "MYIN_VOICE_KEY_MISSING" });
  assert.equal(myinVoiceEnv(job("drama-3"), base).env.FISH_VOICE_ID, "v");
});

test("a package says whether its voice script asks through the relay", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "s3-")), at = path.join(dir, "tools", "mindmap_pipeline");
  try {
    assert.equal(asksRelay(dir), false);
    mkdirSync(at, { recursive: true }); writeFileSync(path.join(at, "stage_voice.py"), 'URL = os.environ.get("FISH_TTS_URL")');
    assert.equal(asksRelay(dir), true);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("the OS starts new voices on s3-pro, and every later request of a run uses the run's own model", () => {
  const run = read("lib/server/myin-run.ts");
  assert.match(run, /export const MYIN_VOICE_MODEL = "s3-pro";/);
  assert.match(run, /voiceModel: z\.enum\(\[MYIN_VOICE_MODEL, DRAMA\]\)/, "older runs still open");
  assert.equal(run.match(/model: run\.voiceModel \}/g)?.length, 3, "a member's computer, a paragraph and a CTA line");
  assert.doesNotMatch(run, /model: MYIN_VOICE_MODEL \}/);
  assert.match(run, /model: run\?\.voiceModel \?\? MYIN_VOICE_MODEL/);
  assert.match(run, /voiceModel = onDrama \? DRAMA : MYIN_VOICE_MODEL, runKey = onDrama \? dramaKey : keyOf\(markdownHash\)/, "the same 원고 on drama-3 goes on");
  assert.match(run, /next = \{ ...run, voiceStyle, voiceModel: MYIN_VOICE_MODEL \} as const;[\s\S]{0,420}voiceHome\(donors, next\)/, "the start confirm counts no drama-3 paragraph as kept");
  assert.match(run, /\(can\.s3 \|\| run\.voiceModel === DRAMA\)/, "a worker that cannot name the model never takes an S3 Pro voice");
  assert.match(read("app/api/v1/content/youtube-automation/media/route.ts"), /literal\("myin_claim"\), s3: [\s\S]*Boolean\(input\.screen\), Boolean\(input\.s3\)\)/);
  assert.match(read("lib/server/myin-say.ts"), /voiceModel: target\.voiceModel/);
});

test("the cost popup names S3 Pro at its price", async () => {
  const { DEFAULT_COST_MODELS, fishUsdPerMillion, modelName } = await import("../lib/cost.ts");
  assert.equal(DEFAULT_COST_MODELS.myinVoice, "s3-pro"); assert.equal(fishUsdPerMillion("s3-pro"), 15); assert.equal(modelName("s3-pro"), "Fish Audio s3-pro");
});
