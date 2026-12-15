import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as daily from "../lib/youtube-channel-daily.ts";
import { ytFormat } from "../lib/youtube-channel-analytics.ts";

const company = "UC" + "a".repeat(22), personal = "UC" + "b".repeat(22), other = "UC" + "c".repeat(22);
const companyDoc = `| 일반 | ${company} | 회사 |\n| 비공유 | ${personal} | 개인 |`;
const at = "2026-01-02T00:00:00Z", id = "A1234567890";
class ApiError extends Error { constructor(status, code, message) { super(message); this.code = code; } }
function load(file, modules, env, fetch) {
  const source = readFileSync(new URL(`../lib/server/${file}.ts`, import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  runInNewContext(code, { exports, require: name => modules[name], fetch, URLSearchParams, AbortSignal, process: { env } });
  return exports;
}
const reply = (items, status = 200) => ({ ok: status < 400, status, json: async () => ({ items }) });
function setup({ cards = [], doc = companyDoc, records = [], configured = true, fetch } = {}) {
  const modules = { "@/lib/http": { ApiError }, "@/lib/html-entities": { decodeHtmlEntities: value => value },
    "@/lib/youtube-channel-daily": daily, "@/lib/youtube-channel-analytics": { ytFormat },
    "./youtube-channel-styles": { readChannelStyles: async () => ({ styles: cards }) },
    "next/cache": { unstable_cache: (read, _, options) => { assert.ok(options.revalidate >= 900); return read; } } };
  const env = configured ? { YOUTUBE_API_KEY: "dummy" } : {};
  modules["./youtube-observation"] = load("youtube-observation", modules, env, fetch);
  const { overviewYoutube } = load("overview-youtube", modules, env);
  const supabase = { from(table) {
    const query = { select() { return query; }, in() { return query; }, eq() { return query; }, is() { return query; }, neq() { return query; },
      not() { return query; }, order() { return query; }, limit() {
        if (table === "os_documents" && doc === null) return { data: null, error: new Error("read failed") };
        return { data: table === "os_documents" ? (doc ? [{ content_md: doc }] : []) : records };
      } };
    return query;
  } };
  return (role = "member", type = "user") => overviewYoutube({ supabase, ownerId: "me", role, type });
}

test("only checked public videos count, the latest 50 window and clips survive deduplication", async () => {
  const variants = ["public", "private", "unlisted", "live", "upcoming", "future", "other", "processing", "short", "another"];
  const videos = variants.map((kind, i) => ({ id: i ? String(i).padStart(11, "0") : id,
    snippet: { title: kind, channelId: kind === "other" ? other : company, publishedAt: kind === "future" ? "2099-01-01T00:00:00Z" : at,
      liveBroadcastContent: ["live", "upcoming"].includes(kind) ? kind : "none" },
    status: { privacyStatus: ["private", "unlisted"].includes(kind) ? kind : "public", uploadStatus: kind === "processing" ? "uploaded" : "processed" },
    contentDetails: { duration: kind === "another" ? "PT5M" : "PT30S" } }));
  let calls = 0;
  const feed = setup({ cards: [{ id: "card-1", name: "일반", youtube: company }], records: [
    { parent_id: "project", title: "원본", video: id, channel: company, privacy: "public", uploaded: at },
    { parent_id: "project", title: "클립", video: "00000000008", channel: company, privacy: "public", uploaded: at, clip: "clip" },
  ], fetch: async (url, { signal }) => {
    calls++;
    assert.ok(signal);
    if (url.includes("/channels?")) return reply([{ id: company, contentDetails: { relatedPlaylists: { uploads: "list" } } }]);
    if (url.includes("/playlistItems?")) return reply(Array.from({ length: 50 }, (_, i) => ({ contentDetails: { videoId: videos[i % videos.length].id } })));
    assert.match(url, /status/);
    return reply([...videos, videos[0]]);
  } });
  const result = await feed();
  assert.equal(calls, 3);
  assert.equal(result.checks.length, 1);
  assert.ok(result.checks[0].at);
  assert.equal(result.checks[0].truncated, true);
  assert.equal(result.checks[0].oldest, at);
  assert.equal(result.uploads.length, 2);
  assert.equal(result.uploads[1].clip, true);
  assert.deepEqual(Array.from(result.videos, item => [item.title, item.short]), [["public", false], ["short", true], ["another", false]]);
});

test("registry permissions, private spaces and unverified uploads remain separate", async () => {
  const upload = { parent_id: "project", video: id, channel: company, privacy: "private", uploaded: at, owner_id: "me" };
  const feed = setup({ configured: false, records: [upload, upload,
    { ...upload, video: "B1234567890", space: "personal", owner_id: "someone" },
    { ...upload, video: "C1234567890", channel: personal }, { ...upload, video: "D1234567890", test: "true" }],
    cards: [{ id: "a", name: "일반", youtube: company, voice: "not returned" }, { id: "b", name: "제품", youtube: other }, { id: "c", name: "비공유", youtube: personal }] });
  const result = await feed();
  assert.deepEqual(Array.from(result.checks, check => check.channelId), [company]);
  assert.equal(result.checks[0].at, null);
  assert.equal(result.uploads.length, 1);
  assert.equal(result.uploads[0].privacy, "private");
  assert.equal(result.videos.length, 0);
  assert.ok(result.warnings.length);
  assert.ok(!JSON.stringify(result).includes("not returned"));
  assert.ok(!JSON.stringify(result).includes("비공유"));
  const admin = await feed("admin");
  assert.equal(admin.checks.length, 3);
  assert.equal(admin.uploads.length, 2);
  await assert.rejects(feed("admin", "agent"), { code: "USER_REQUIRED" });
  assert.equal((await setup({ doc: "", configured: false })("admin")).checks.length, 0);
});

test("quota failure and missing channel or playlist are not counted as confirmed empty channels", async () => {
  const feed = setup({ cards: [{ id: "a", name: "기타", youtube: other }], fetch: async url => {
    if (url.includes(company)) return reply([], 403);
    if (url.includes(other)) return reply([]);
    if (url.includes(personal)) return reply([{ id: personal, contentDetails: { relatedPlaylists: { uploads: "empty" } } }]);
    return reply([], 404);
  } });
  const result = await feed("admin");
  assert.equal(result.checks[0].at, null);
  assert.equal(result.checks[1].at, null);
  assert.equal(result.checks[2].at, null);
  assert.equal(result.videos.length, 0);
  assert.ok(result.warnings.length);
});


test("channel requests are bounded and a timeout does not hide other uploads", async () => {
  const cards = Array.from({ length: 17 }, (_, i) => ({ id: String(i), name: "기획", youtube: "UC" + String(i).padStart(22, "0") }));
  let calls = 0;
  const feed = setup({ cards, records: [{ video: id, title: "업로드", channel: company, uploaded: at, privacy: "unlisted" }],
    fetch: async () => { calls++; throw new Error("timeout"); } });
  const [one, two] = await Promise.all([feed("admin"), feed("admin")]);
  assert.equal(calls, 12);
  assert.equal(one.checks.length, cards.length + 2);
  assert.ok(one.checks.every(check => check.at === null));
  assert.equal(two.uploads[0].privacy, "unlisted");
  assert.equal(two.videos.length, 0);
});

test("an absent, inaccessible or ambiguous registry cannot grant access through cards or receipts", async () => {
  const cards = [{ id: "card", name: "secret channel", youtube: personal }, { id: "unlinked", name: "secret unlinked" }];
  const records = [{ video: id, channel: personal, title: "private upload", uploaded: at, owner_id: "me", privacy: "private" }];
  for (const doc of [null, "", `| unknown | ${personal} | |`, `| private | ${personal} | 개인 |\n| conflict | ${personal} | 회사 |`]) {
    let calls = 0;
    const feed = setup({ doc, cards, records, fetch: async () => { calls++; return reply([]); } });
    const reader = await feed();
    assert.equal(calls, 0);
    for (const key of ["channels", "uploads", "checks", "videos"]) assert.equal(reader[key].length, 0);
    if (!doc) assert.ok(reader.warnings.length);
    const admin = await feed("admin");
    assert.equal(admin.channels.length, 2);
    assert.equal(admin.uploads.length, 1);
    assert.equal(admin.checks[0].channelId, personal);
  }
});

test("an explicit company row permits shared cards and public work, never a colleague's private upload", async () => {
  const base = { channel: company, uploaded: at, owner_id: "someone", privacy: "public" };
  const feed = setup({ configured: false, cards: [
    { id: "shared", name: "회사", youtube: company }, { id: "private", name: "개인", youtube: personal }, { id: "unknown", name: "미등록", youtube: other },
  ], records: [
    { ...base, video: id }, { ...base, video: "B1234567890", privacy: "private" },
    { ...base, video: "C1234567890", privacy: "unlisted" }, { ...base, video: "D1234567890", channel: other },
    { ...base, video: "E1234567890", channel: personal }, { ...base, video: "F1234567890", space: "personal" },
  ] });
  const reader = await feed();
  assert.deepEqual(Array.from(reader.channels, card => card.id), ["shared"]);
  assert.deepEqual(Array.from(reader.uploads, upload => upload.id), [id]);
  const admin = await feed("admin");
  assert.equal(admin.channels.length, 3);
  assert.equal(admin.uploads.length, 5);
});
