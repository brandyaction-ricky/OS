import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";

// Fish 동시 요청 (대표 2026-12-30): several render PCs voice at once on one account; a refused request waits on the PC instead of stopping the voice.
const { fishRelay, myinVoiceEnv } = await import("../tools/youtube-media-worker.mjs");
const listen = (answer) => new Promise((resolve) => {
  const seen = [], server = createServer(async (request, response) => {
    const chunks = []; for await (const chunk of request) chunks.push(chunk);
    seen.push({ key: request.headers.authorization, model: request.headers.model, body: Buffer.concat(chunks).toString() });
    answer(seen.length, response);
  });
  server.listen(0, "127.0.0.1", () => resolve({ seen, url: `http://127.0.0.1:${server.address().port}`, close: () => { server.closeAllConnections(); server.close(); } }));
});
const ask = (url, signal) => fetch(url, { method: "POST", headers: { authorization: "Bearer k", model: "drama-3", "content-type": "application/json" }, body: JSON.stringify({ text: "안녕" }), signal });
const refuse = (response) => { response.writeHead(429, { "ratelimit-limit-concurrency": "5" }); response.end("{}"); };

test("a refused request waits and asks again with the same words; the sound comes back as Fish made it", async () => {
  const sound = Buffer.from([82, 73, 70, 70, 0, 255]);
  const fish = await listen((n, response) => { if (n < 3) return refuse(response); response.writeHead(200, { "content-type": "audio/wav" }); response.end(sound); });
  try {
    const answer = await ask(await fishRelay(fish.url, { pause: () => 5 }));
    assert.equal(answer.status, 200); assert.equal(answer.headers.get("content-type"), "audio/wav");
    assert.deepEqual(Buffer.from(await answer.arrayBuffer()), sound);
    assert.equal(fish.seen.length, 3);
    assert.deepEqual(new Set(fish.seen.map((one) => JSON.stringify(one))).size, 1);
    assert.deepEqual(fish.seen[0], { key: "Bearer k", model: "drama-3", body: "{\"text\":\"안녕\"}" });
  } finally { fish.close(); }
});

test("only a refusal is asked again: other answers pass, patience ends, and a voice that stopped sends nothing more", async () => {
  const broken = await listen((n, response) => { response.writeHead(402); response.end("{}"); }), full = await listen((n, response) => refuse(response));
  try {
    assert.equal((await ask(await fishRelay(broken.url, { pause: () => 5 }))).status, 402); assert.equal(broken.seen.length, 1);
    assert.equal((await ask(await fishRelay(full.url, { pause: () => 5, patience: 30 }))).status, 429, "the engine then waits and asks itself");
    const stop = new AbortController(), url = await fishRelay(full.url, { pause: () => 60 }), asked = full.seen.length;
    const waiting = ask(url, stop.signal).catch(() => "stopped");
    while (full.seen.length === asked) await new Promise((resolve) => setTimeout(resolve, 5));
    stop.abort(); assert.equal(await waiting, "stopped");
    const then = full.seen.length; await new Promise((resolve) => setTimeout(resolve, 200));
    assert.equal(full.seen.length, then);
    assert.equal((await ask(await fishRelay("http://127.0.0.1:1", { pause: () => 5 }))).status, 502);
  } finally { broken.close(); full.close(); }
});

test("without a relay the engine asks Fish itself, as before", () => {
  assert.equal("FISH_TTS_URL" in myinVoiceEnv({ paragraphs: [{}], fishVoice: { referenceId: "v" } }, { PATH: "/usr/bin", FISH_API_KEY: "k" }).env, false);
});
