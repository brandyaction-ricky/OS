import assert from "node:assert/strict";
import crypto from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import * as zod from "zod";
import * as formats from "../lib/cardnews/formats.ts";
import * as cardRules from "../lib/cardnews/cards.ts";
import * as instagram from "../lib/cardnews/instagram.ts";

// 내보내기 › 인스타에 바로 올리기 (요청 2027-01-01): six cards go up in order at 4:5 with their caption, never without an approval, never twice.
const require = createRequire(import.meta.url);
const { getSharp } = require("next/dist/server/image-optimizer"), sharp = getSharp(undefined);
class ApiError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }
const load = async (path, modules, globals = {}) => {
  const source = await readFile(new URL(`../${path}`, import.meta.url), "utf8"), compiled = { exports: {} };
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { module: compiled, exports: compiled.exports, require: name => modules[name] ?? assert.fail(`unexpected module ${name}`), Buffer, URLSearchParams, AbortSignal, structuredClone, ...globals });
  return compiled.exports;
};
const publishing = await load("lib/channel-publishing.ts", { zod });

const PROJECT = "00000000-0000-4000-8000-0000000000aa", OWNER = "00000000-0000-4000-8000-000000000001", KEY = "a".repeat(24);
const draft = { id: "d1", format: "quote", at: "", by: "", caption: "이유가 보이면 덜 지쳐요.", hashtags: ["#직장인", "커리어"],
  slides: [{ type: "cover", fields: { head: "월요일" } }, ...[1, 2, 3, 4].map(n => ({ type: "line", fields: { text: `${n}번째 줄` } })), { type: "end", fields: { line: "끝", action: "저장" } }] };
const sig = formats.cardSignature(draft), person = { type: "user", id: OWNER, ownerId: OWNER, name: "담당", team: "team" };
const TEXT = "이유가 보이면 덜 지쳐요.\n\n#직장인 #커리어";

/** The service over a stored cards record, a file store and an Instagram that answers from `meta`. */
async function setup({ live = false, stage = "upload", review = "ok", meta = {} } = {}) {
  const state = { stored: { id: "cards", version: 1, data: { source: { kind: "none", title: "", text: "", at: "" }, focus: "", drafts: [structuredClone(draft)], picked: "d1", confirmed: { at: "", draftId: "d1", sig } } },
    files: new Map(), calls: [], opened: [], removed: [] };
  const project = { id: PROJECT, yp: { topic: { type: "card" }, stage, gates: { review: { state: review } } } };
  const account = { owner_id: OWNER, platform: "instagram", external_account_id: "1784", account_name: "myin_official_n6", account_type: "BUSINESS", scopes: ["instagram_business_basic", "instagram_business_content_publish"], token_expires_at: "2099-01-01T00:00:00Z" };
  const fetch = async (url, options = {}) => {
    if (String(url).startsWith("https://files.example/")) { state.opened.push(url); return new Response("", { headers: { "content-type": "image/jpeg" } }); }
    const path = String(url).replace("https://graph.instagram.com/v27.0/", "").split("?")[0], body = Object.fromEntries(options.body ?? []);
    state.calls.push({ path, body });
    const answer = path === "1784/media" ? { id: body.media_type === "CAROUSEL" ? "parent" : `child-${state.calls.length}` } : path === "1784/media_publish" ? { id: "post" } : path === "parent" ? { status_code: "FINISHED" } : { permalink: "https://www.instagram.com/p/ABC_123/" };
    const given = meta[path]?.(body, state);
    if (given instanceof Error) throw given;
    return Response.json(given?.body ?? answer, { status: given?.status ?? 200 });
  };
  const oauth = { metaMode: () => live ? "live" : "mock", metaAccountKey: () => KEY, metaAccessToken: () => "token", assertMetaModeMatches: () => {} };
  const env = live ? { META_LIVE_PUBLISH_ENABLED: "true", CARD_INSTAGRAM_PUBLISH_ENABLED: "true", META_INSTAGRAM_GRAPH_VERSION: "v27.0" } : {};
  const metaPublishing = await load("lib/server/meta-publishing.ts", { "node:crypto": crypto, "@/lib/http": { ApiError }, "@/lib/channel-publishing": publishing, "./meta-oauth": oauth }, { fetch, process: { env } });
  const query = { select: () => query, eq: () => query, then: resolve => Promise.resolve({ data: [account], error: null }).then(resolve) };
  const api = await load("lib/server/card-instagram.ts", {
    "node:crypto": crypto, "next/dist/server/image-optimizer": { getSharp }, zod, "@/lib/http": { ApiError }, "@/lib/channel-publishing": publishing, "@/lib/cardnews/cards": cardRules, "@/lib/cardnews/formats": formats, "@/lib/cardnews/instagram": instagram,
    "@/lib/supabase/server": { createServiceSupabase: () => ({ from: () => query, storage: { from: () => ({
      upload: async (path, body, options) => { assert.equal(options.contentType, "image/jpeg"); state.files.set(path, body); return { error: null }; },
      createSignedUrl: async path => ({ data: { signedUrl: `https://files.example/${path}?token=x` } }), remove: async paths => { state.removed.push(...paths); } }) } }) },
    "./channel-access": { assertActiveChannelOwner: async () => {}, canUseConnection: () => true }, "./meta-oauth": oauth, "./meta-publishing": metaPublishing,
    "./youtube-process": { getYoutubeProject: async () => project },
    // Card n is a flat picture whose red says which card it is.
    "./youtube-process-cards": { cardPng: async (_draft, index) => new Uint8Array(await sharp({ create: { width: 1080, height: 1350, channels: 3, background: { r: 40 * index, g: 0, b: 0 } } }).png().toBuffer()) },
    "./youtube-process-stages": { MEDIA_BUCKET: "media", readStages: async () => ({ cards: structuredClone(state.stored) }),
      writeStage: async (_service, _actor, _team, _project, kind, current, data) => {
        assert.equal(kind, "cards");
        if (current.version !== state.stored.version) throw new ApiError(409, "RECORD_VERSION_CONFLICT", "conflict");
        state.stored = { id: "cards", version: current.version + 1, data: structuredClone(data) };
        return { id: "cards", version: state.stored.version };
      } },
  }, { fetch, process: { env }, console: { error: () => {} }, setTimeout: resolve => resolve() });
  const send = (extra = {}, actor = person) => api.postCardToInstagram(actor, PROJECT, api.cardInstagramSchema.parse({ action: "instagram", episode: 1, sig, confirm: true, ...(live ? { account: { ownerId: OWNER, accountKey: KEY } } : {}), ...extra }));
  return { api, state, send, run: () => state.stored.data.instagram?.[0] };
}

test("a practice makes six 4:5 JPEGs in order, opens them from outside and puts nothing up", async () => {
  const { send, state, run, api } = await setup();
  assert.equal((await api.cardInstagramStatus(person)).mode, "practice");
  await send();
  assert.equal(state.files.size, 6);
  for (const [at, path] of [...state.files.keys()].sort().entries()) {
    assert.equal(path, `youtube/${PROJECT}/card-post/1-0${at + 1}.jpg`);
    const image = sharp(state.files.get(path)), info = await image.metadata(), { data } = await image.raw().toBuffer({ resolveWithObject: true });
    assert.deepEqual([info.format, info.width, info.height, info.space], ["jpeg", 1080, 1350, "srgb"]);
    assert.ok(Math.abs(data[0] - 40 * at) < 6, `card ${at + 1} is in its place`);
  }
  assert.equal(state.opened.length, 6);
  assert.equal(state.calls.length, 0, "Instagram is never called");
  assert.deepEqual([run().state, run().mode, run().by], ["done", "practice", "담당"]);
  assert.equal(state.stored.data.exported, undefined, "no address is made up");
  assert.equal(state.removed.length, 6);
  await send();   // a practice may be repeated
});

test("an approved post goes up once: the cards in order, the caption on the post, and its address kept", async () => {
  const { send, state, run, api } = await setup({ live: true });
  const status = await api.cardInstagramStatus(person);
  assert.equal(JSON.stringify(status), JSON.stringify({ mode: "live", accounts: [{ ownerId: OWNER, accountKey: KEY, name: "myin_official_n6" }] }));
  await send();
  const children = state.calls.slice(0, 6), parent = state.calls[6];
  assert.deepEqual(children.map(call => call.body.image_url.match(/1-(\d\d)\.jpg/)[1]), ["01", "02", "03", "04", "05", "06"]);
  assert.ok(children.every(call => call.body.is_carousel_item === "true" && call.body.caption === undefined));
  assert.equal(parent.body.children, [1, 2, 3, 4, 5, 6].map(n => `child-${n}`).join(","));
  assert.equal(parent.body.caption, TEXT);
  assert.equal(state.calls.filter(call => call.path === "1784/media_publish").length, 1);
  assert.deepEqual([run().state, run().account, run().permalink], ["done", "myin_official_n6", "https://www.instagram.com/p/ABC_123/"]);
  assert.deepEqual(cardRules.cardPublicationProgress(state.stored.data).posts, [{ episode: 1, url: "https://www.instagram.com/p/ABC_123/" }]);
  assert.ok(state.stored.data.exported.postedAt);
  const before = state.calls.length;
  await assert.rejects(send(), { code: "CARD_POST_BLOCKED" });
  assert.equal(state.calls.length, before);
});

test("nothing goes up without a person's approval of these very cards", async () => {
  const { api, send, state } = await setup({ live: true });
  assert.throws(() => api.cardInstagramSchema.parse({ action: "instagram", episode: 1, sig }));
  await assert.rejects(send({}, { ...person, type: "agent" }), { code: "HUMAN_CONFIRMATION_REQUIRED" });
  await assert.rejects(send({ sig: "older" }), { code: "CARD_CHANGED" });
  await assert.rejects(send({ account: { ownerId: OWNER, accountKey: "b".repeat(24) } }), { code: "INSTAGRAM_ACCOUNT_REQUIRED" });
  await assert.rejects(send({ episode: 2 }), { code: "CARD_EPISODE_INVALID" });
  for (const options of [{ stage: "review", review: "wait" }, { review: "changes" }]) await assert.rejects((await setup({ live: true, ...options })).send(), { code: "STAGE_LOCKED" });
  state.stored.data.drafts[0].caption = "확정 뒤에 바뀐 캡션";
  await assert.rejects(send(), { code: "CARD_CHANGED" });
  assert.equal(state.calls.length, 0);
  assert.equal(state.stored.version, 1);
});

test("an unclear answer never posts again by itself; a refusal or a slow picture can be tried again", async () => {
  let answer = new Error("network");
  const { send, state, run } = await setup({ live: true, meta: { "1784/media_publish": () => answer } });
  await send();
  assert.equal(run().state, "uncertain");
  await assert.rejects(send(), { code: "CARD_POST_BLOCKED" });
  answer = { status: 400, body: { error: { code: 1 } } };
  await send({ absent: true });
  assert.equal(run().state, "failed");
  answer = undefined;
  await send();
  assert.equal(run().state, "done");
  assert.equal(state.calls.filter(call => call.path === "1784/media_publish").length, 3);

  const slow = await setup({ live: true, meta: { parent: () => ({ body: { status_code: "IN_PROGRESS" } }) } });
  await slow.send();
  assert.equal(slow.run().state, "failed");
  assert.ok(!slow.state.calls.some(call => call.path === "1784/media_publish"));
});

test("two presses at once: one goes up", async () => {
  const { send, state } = await setup({ live: true });
  const results = await Promise.allSettled([send(), send()]);
  assert.deepEqual(results.map(row => row.status).sort(), ["fulfilled", "rejected"]);
  assert.equal(state.calls.filter(call => call.path === "1784/media_publish").length, 1);
});

test("Instagram's own limits, the 화 of a 웹툰, and a try that was cut off", () => {
  const plan = patch => instagram.cardPost({ ...draft, ...patch }, 1).problem;
  assert.equal(plan({}), "");
  assert.match(plan({ caption: "가".repeat(2200) }), /2,200자/);
  assert.match(plan({ hashtags: Array.from({ length: 31 }, (_, n) => `태그${n}`) }), /30개/);
  assert.match(plan({ slides: draft.slides.slice(0, 1) }), /2~20장/);
  const toon = { ...draft, format: "webtoon", slides: ["toon", "panel", "panel", "toon", "panel"].map(type => ({ type, fields: {} })) };
  assert.deepEqual([1, 2, 3].map(n => { const post = instagram.cardPost(toon, n); return post && [post.from, post.to]; }), [[0, 3], [3, 5], null]);
  const run = { episode: 1, mode: "live", state: "running", at: "2027-01-01T00:00:00Z", checkpoint: { receipts: [] } }, at = Date.parse(run.at);
  const states = (checkpoint, minutes) => instagram.cardInstagramRun({ instagram: [{ ...run, checkpoint }] }, 1, at + minutes * 60_000).state;
  assert.deepEqual([states({ receipts: [] }, 3), states({ receipts: [] }, 11), states({ receipts: [], container: { id: "p", index: 0, phase: "publishing" } }, 11)], ["running", "failed", "uncertain"]);
});

test("a posting account connects beside the read-only login, by an administrator only", async () => {
  const seen = [];
  const oauth = { metaMode: () => "live", createMetaState: (...args) => { seen.push(args.slice(1)); return { nonce: "n", cookie: "c" }; }, metaAuthorizationUrl: platform => `login:${platform}`, metaRedirectUri: () => "", META_COOKIE: "c" };
  let role = "admin";
  const route = await load("app/api/v1/meta/[action]/route.ts", {
    "next/server": { NextResponse: { json: (body, init) => ({ body, init, cookies: { set: () => {} } }) } }, zod, "@/lib/http": { ApiError, parseJson: async request => request.input, apiErrorResponse: error => ({ error: error.code }) },
    "@/lib/server/auth": { authenticateRequest: async () => ({ id: OWNER, type: "user", role }) }, "@/lib/server/instagram-unified": { unifiedEnabled: () => true, unifiedAuthorizationUrl: () => "read-only" },
    "@/lib/server/instagram-unified-connections": {}, "@/lib/supabase/server": {}, "@/lib/server/channel-access": { assertConnectionAccess: () => {} }, "@/lib/server/meta-oauth": oauth,
  });
  const start = async input => route.POST({ input: { platform: "instagram", ...input } }, { params: Promise.resolve({ action: "start" }) });
  assert.equal((await start({})).body.authorizationUrl, "read-only");
  assert.equal((await start({ purpose: "publish" })).body.authorizationUrl, "login:instagram");
  assert.deepEqual(seen, [["instagram", true, false], ["instagram", false, true]]);
  role = "member";
  assert.equal((await start({ purpose: "publish" })).error, "ADMIN_REQUIRED");
  assert.match(await readFile(new URL("../app/api/v1/meta/callback/route.ts", import.meta.url), "utf8"), /unifiedEnabled\(\) && !state\.publish/);
});
