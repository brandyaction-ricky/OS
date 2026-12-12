import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import ts from "typescript";

class ApiError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }

async function load(fetch) {
  const source = await readFile(new URL("../lib/server/youtube-observation.ts", import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const modules = { "@/lib/http": { ApiError }, "@/lib/html-entities": { decodeHtmlEntities: (v) => v }, "@/lib/supabase/server": {}, "@/lib/youtube-outliers": {} };
  const exports = {};
  runInNewContext(code, { exports, require: (id) => modules[id], fetch, URLSearchParams, AbortSignal, process: { env: { YOUTUBE_API_KEY: "test" } } });
  return exports;
}

const reply = (status, body) => ({ ok: status < 400, status, json: async () => body });

test("a channel with no public video has no uploads playlist: it is empty, not a failure", async () => {
  const { channelVideos } = await load(async (url) => String(url).includes("/channels?")
    ? reply(200, { items: [{ contentDetails: { relatedPlaylists: { uploads: "UUempty" } } }] })
    : reply(404, { error: { message: "playlistNotFound" } }));
  assert.equal((await channelVideos({ channelId: "UCempty" })).length, 0);
});

test("other YouTube errors still fail the channel", async () => {
  const { channelVideos } = await load(async () => reply(404, { error: { message: "not found" } }));
  await assert.rejects(channelVideos({ channelId: "UCx" }), (error) => error.code === "YOUTUBE_OBSERVATION_FAILED");
  const quota = await load(async (url) => String(url).includes("/channels?")
    ? reply(200, { items: [{ contentDetails: { relatedPlaylists: { uploads: "UU1" } } }] })
    : reply(403, { error: { message: "quotaExceeded" } }));
  await assert.rejects(quota.channelVideos({ channelId: "UC1" }), (error) => error.code === "YOUTUBE_OBSERVATION_FAILED");
});
