import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Readable } from "node:stream";
import { json } from "node:stream/consumers";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { instagramHandle } from "../lib/youtube-process/publishing-map.ts";

const code = ts.transpileModule(readFileSync(new URL("../lib/server/instagram-unified.ts", import.meta.url), "utf8"), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
const callback = "https://os.example.invalid/api/v1/meta/callback";
const one = { id: "101", username: "sample.one" };
const two = { id: "102", username: "sample_two" };
const business = { client_business_id: "201", id: "202" };
const bearer = { access_token: "test-bearer" };
const config = {
  META_INSTAGRAM_UNIFIED_APP_ID: "301", META_INSTAGRAM_UNIFIED_APP_SECRET: "test-secret",
  META_INSTAGRAM_UNIFIED_CONFIG_ID: "302", META_INSTAGRAM_UNIFIED_HANDLES: "sample.one,@sample_two",
};

class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    Object.assign(this, { status, code, details });
  }
}

function setup(replies = [], overrides = {}) {
  const calls = [];
  function get(url, options, send) {
    calls.push({ url: new URL(url), headers: options.headers });
    const reply = replies.shift();
    if (reply instanceof Error) throw reply;
    const stream = Readable.from([reply?.raw ?? JSON.stringify(reply)]);
    stream.statusCode = reply?.status ?? 200;
    send(stream);
    return stream;
  }
  const modules = {
    "node:https": { get }, "node:stream/consumers": { json },
    "@/lib/http": { ApiError }, "../youtube-process/publishing-map.ts": { instagramHandle },
  };
  const exports = {};
  runInNewContext(code, {
    exports, URL, URLSearchParams, AbortSignal, require: name => modules[name],
    process: { env: { ...config, ...overrides } },
  });
  return { ...exports, calls, exchange: () => exports.exchangeUnifiedCode("test-code", callback) };
}

test("the dialog uses only the dedicated configuration and never forwards the app secret or a scope override", () => {
  const api = setup();
  assert.equal(api.unifiedEnabled(), true);
  assert.equal(api.unifiedReady(callback), true);
  const url = new URL(api.unifiedAuthorizationUrl("test-state", callback));
  assert.equal(url.origin + url.pathname, "https://www.facebook.com/dialog/oauth");
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    client_id: "301", config_id: "302", display: "popup", override_default_response_type: "true",
    redirect_uri: callback, response_type: "code", prompt: "login", state: "test-state",
  });
  assert.throws(() => api.unifiedAuthorizationUrl("", callback), { code: "META_STATE_INVALID" });
  assert.throws(() => api.unifiedAuthorizationUrl("state", "http://example.invalid"), { code: "META_NOT_CONFIGURED" });
  assert.equal(api.calls.length, 0);
});

test("partial configuration blocks legacy login and remains unavailable until settings and callback are valid", async () => {
  const unset = Object.fromEntries(Object.keys(config).map(key => [key, undefined]));
  const disabled = setup([], unset);
  assert.equal(disabled.unifiedEnabled(), false);
  assert.equal(disabled.unifiedReady(callback), false);
  for (const [key, value] of Object.entries(config)) {
    const partial = setup([], { ...unset, [key]: value });
    assert.equal(partial.unifiedEnabled(), true);
    assert.equal(partial.unifiedReady(callback), false);
    await assert.rejects(partial.readUnifiedMedia(bearer.access_token, one), { code: "META_NOT_CONFIGURED" });
    assert.equal(partial.calls.length, 0);
  }
  for (const url of ["", "http://os.example.invalid", "https:example.invalid", "https://user@os.example.invalid",
    callback + "?params", callback + "#test", callback + " "]) {
    assert.equal(setup().unifiedReady(url), false);
  }
});

test("missing settings, invalid IDs and ambiguous handle lists fail before any credential is sent", async () => {
  for (const override of [
    ...Object.keys(config).map(key => ({ [key]: "" })),
    { META_INSTAGRAM_UNIFIED_CONFIG_ID: "wrong" }, { META_INSTAGRAM_UNIFIED_APP_ID: "123/extra" },
    ...[" ", "one,", ",two", "one,,two", "one, two", "@One,one", "a..b", "a.", ".a", "a-b", "a".repeat(31)]
      .map(value => ({ META_INSTAGRAM_UNIFIED_HANDLES: value })),
  ]) {
    const api = setup([], override);
    assert.equal(api.unifiedEnabled(), true);
    assert.equal(api.unifiedReady(callback), false);
    assert.throws(() => api.unifiedAuthorizationUrl("state", callback), { code: "META_NOT_CONFIGURED" });
    await assert.rejects(api.exchange(), { code: "META_NOT_CONFIGURED" });
    assert.equal(api.calls.length, 0);
  }
});

test("the exchange resolves the system user's business and selected accounts, preserving decimal string IDs", async () => {
  const id = "9007199254740993";
  const api = setup([bearer, business, { data: [one, { id, username: "Sample_Two", extra: "private" }], paging: { cursors: { after: "end" } } }]);
  const { expiresAt, ...result } = await api.exchange();
  assert.ok(Number.isFinite(Date.parse(expiresAt)));
  assert.deepEqual(structuredClone(result), {
    token: bearer.access_token,
    accounts: [one, { ...two, id }], businessId: business.client_business_id,
  });
  assert.deepEqual(api.calls.map(({ url }) => url.pathname), [
    "/v27.0/oauth/access_token", "/v27.0/me", "/v27.0/me/assigned_instagram_accounts",
  ]);
  assert.ok(api.calls.every(({ url }) => url.origin === "https://graph.facebook.com"));
  assert.deepEqual(Object.fromEntries(api.calls[0].url.searchParams), {
    client_id: "301", client_secret: "test-secret", redirect_uri: callback, code: "test-code",
  });
  assert.deepEqual(api.calls.slice(1).map(({ url }) => Object.fromEntries(url.searchParams)),
    [{ fields: "client_business_id" }, { fields: "id,username" }]);
  assert.ok(api.calls.slice(1).every(call => call.headers.authorization === "Bearer test-bearer"));
});

test("a single approved account is sufficient and finite lifetimes remain finite", async () => {
  const before = Date.now();
  const result = await setup([{ ...bearer, expires_in: 3600 }, business, { data: [two] }]).exchange();
  assert.deepEqual(structuredClone(result.accounts), [two]);
  const issued = Date.parse(result.expiresAt) - 3600_000;
  assert.ok(before <= issued && issued <= Date.now());
  for (const expires_in of [-1, "3600", null, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    const api = setup([{ ...bearer, expires_in }]);
    await assert.rejects(api.exchange(), { code: "META_TOKEN_MISSING" });
    assert.equal(api.calls.length, 1);
  }
});

test("missing, zero and excessive token lifetimes are capped at the configured 60 days", async () => {
  const limit = 60 * 86_400;
  for (const grant of [bearer, { ...bearer, expires_in: 0 }, { ...bearer, expires_in: limit + 1 }, { ...bearer, expires_in: 1e15 }]) {
    const before = Date.now();
    const result = await setup([grant, business, { data: [one] }]).exchange();
    const issued = Date.parse(result.expiresAt) - limit * 1000;
    assert.ok(before <= issued && issued <= Date.now());
  }
});

test("unknown assets, duplicate IDs or handles, malformed accounts and incomplete selections fail as a whole", async () => {
  for (const page of [
    {}, { data: [] }, { data: [one, null] }, { data: [one, { ...two, username: "other" }] },
    { data: [one, { ...two, id: one.id }] }, { data: [one, { ...two, username: "Sample.One" }] },
    { data: [{ ...one, id: 101 }] }, { data: [{ ...one, id: "../me" }] }, { data: [{ ...one, username: "sample.one " }] },
    { data: [one], paging: { next: "https://example.invalid/?access_token=private" } }, { data: [one], paging: [] },
    { data: [one], paging: { previous: "private" } }, { data: [one], summary: { total_count: 2 } },
  ]) {
    const api = setup([bearer, business, page]);
    await assert.rejects(api.exchange(), { code: "META_ACCOUNT_TYPE" });
    assert.equal(api.calls.length, 3);
  }
  await assert.rejects(setup([bearer, { id: "201" }]).exchange(), { code: "META_ACCOUNT_TYPE" });
});

test("read requests are limited to the selected account's first 50 media and cannot expose paging credentials", async () => {
  const item = { id: "401", username: one.username, caption: "caption", media_type: "VIDEO",
    media_product_type: "REELS", timestamp: "2026-01-01T00:00:00Z", permalink: "https://www.instagram.com/reel/demo/" };
  const api = setup([{ data: Array(51).fill({ ...item, extra: "private" }), paging: { next: "https://example.invalid/?token=private" } }]);
  const result = await api.readUnifiedMedia(bearer.access_token, one);
  assert.equal(result.data.length, 50);
  assert.deepEqual(structuredClone(result.data[0]), item);
  assert.ok(result.paging.next);
  assert.doesNotMatch(JSON.stringify(result), /private|test-bearer/);
  assert.equal(api.calls.length, 1);
  const [{ url, headers }] = api.calls;
  assert.equal(url.origin + url.pathname, "https://graph.facebook.com/v27.0/101/media");
  assert.equal(headers.authorization, "Bearer test-bearer");
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    fields: "id,username,caption,media_type,media_product_type,timestamp,permalink", limit: "50",
  });
});

test("disablement and account validation run before media access, including on a later allowlist change", async () => {
  for (const [account, overrides] of [
    [{ ...one, id: "101/other" }], [{ ...one, username: "other" }],
    [one, { META_INSTAGRAM_UNIFIED_HANDLES: two.username }], [one, { META_INSTAGRAM_UNIFIED_CONFIG_ID: "" }],
  ]) {
    const api = setup([], overrides);
    await assert.rejects(api.readUnifiedMedia(bearer.access_token, account), ApiError);
    assert.equal(api.calls.length, 0);
  }
  await assert.rejects(setup([{ data: [two] }]).readUnifiedMedia(bearer.access_token, one), { code: "META_ACCOUNT_TYPE" });
  await assert.rejects(setup().readUnifiedMedia(undefined, one), { code: "META_ACCOUNT_TYPE" });
});

test("provider, redirect, invalid JSON and transport errors reveal no credential, URL or provider message", async () => {
  for (const reply of [new Error("private"), { raw: "private" }, { status: 302, location: "private" }, { error: { message: "private" } }]) {
    const api = setup([reply]);
    await assert.rejects(api.exchange(), error => {
      assert.equal(error.code, "META_CONNECTION_FAILED");
      assert.equal(error.details.stage, "short_token");
      assert.doesNotMatch(error.message + JSON.stringify(error), /private|test-secret|test-code|https:/);
      return true;
    });
    assert.equal(api.calls.length, 1);
  }
});
