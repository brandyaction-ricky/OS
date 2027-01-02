import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, writeFile, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { z } from "zod";
import * as crypto from "node:crypto";
import * as rules from "../lib/threads-video.ts";
import { render, captions, glossaryFor, subtitleFile, processOne } from "../tools/threads-video-worker.mjs";

const yt = "https://www.youtube.com/watch?v=a1234567890&t=441s";
const li = "https://www.linkedin.com/posts/fixture_activity-12345678901234-test";
const x = "https://x.com/test/status/123456789";
const entry = {
  source: yt,
  title: "가상 인터뷰",
  path: "licensed/fixture.mp4",
  start: 441,
  end: 495,
  korean: true,
  rights: "검수 전용 영상",
  translate: true,
  repost: true,
};
test("exact licensed source, no arbitrary URLs or ambiguous interviews", () => {
  assert.deepEqual(
    rules
      .videoSources([{ source: yt }, { source: "https://youtu.be/a1234567890" }, { source: li }, { source: x }])
      .map((v) => v.platform),
    ["YouTube", "LinkedIn", "X"],
  );
  assert.equal(rules.videoSources([{ source: yt }])[0].start, 441);
  assert.equal(rules.matchLibrary([{ source: yt }], "", [entry]), entry);
  assert.equal(rules.matchLibrary([{ source: li }], "", [entry]), null);
  assert.equal(rules.matchLibrary([{ source: yt }, { source: x }], "", [entry]), null);
  assert.equal(rules.sourceLink(yt.replace("youtube.com", "youtube.com.example.com")), null);
  for (const change of [{ path: "../../secret.mp4" }, { repost: false }, { translate: false }, { end: 800 }])
    assert.equal(rules.libraryEntry.safeParse({ ...entry, ...change }).success, false);
});
const sample = [
  { start: 0.1, end: 1.75, original: "This is a test clip.", ko: "한글 자막을 확인하는 테스트 영상입니다." },
  { start: 1.8, end: 3.8, original: "Check the numbers.", ko: "수치와 고유명사를 확인하세요." },
];
const pairs = Object.fromEntries(sample.map(({ original, ko }, i) => ["s" + i, { original, ko }]));
async function mockCaptions(lines, glossary = []) {
  const calls = [];
  const get = async (url, init) => {
    calls.push(url);
    if (url.endsWith("transcriptions")) {
      assert.equal(init.body.get("timestamp_granularities[]"), "segment");
      assert.equal(init.body.get("prompt"), glossary.map((g) => g.original).join(", ") || null);
      return Response.json({ segments: sample.map((c) => ({ ...c, text: c.original })) });
    }
    const { response_format, messages } = JSON.parse(init.body);
    assert.equal(response_format.type, "json_schema");
    assert.ok(response_format.json_schema.strict);
    assert.deepEqual(response_format.json_schema.schema.required, ["s0", "s1"]);
    assert.deepEqual(JSON.parse(messages[1].content).glossary, glossary);
    return Response.json({ choices: [{ message: { content: JSON.stringify(lines) } }] });
  };
  const result = await captions(Buffer.from("test"), 4, "fixture", get, glossary);
  assert.equal(calls.length, 2);
  return result;
}
test("proper noun hints only apply to the requested draft", async () => {
  const names = [{ original: "Test Name", ko: "테스트 이름" }];
  const settings = JSON.stringify({ draft: names });
  assert.deepEqual(glossaryFor("other", settings), []);
  assert.deepEqual(glossaryFor("draft", settings), names);
  assert.throws(() => glossaryFor("draft", '{"draft":[{"original":"Name"}]}'));
  assert.deepEqual(await mockCaptions(pairs, glossaryFor("draft", settings)), sample);
});
test("keyed translations preserve order and reject dropped, added or mismatched segments", async () => {
  assert.deepEqual(await mockCaptions({ s1: pairs.s1, s0: pairs.s0 }), sample);
  await assert.rejects(mockCaptions({ s0: pairs.s0 }), /translation/);
  await assert.rejects(mockCaptions({ ...pairs, s2: pairs.s1 }), /translation/);
  await assert.rejects(mockCaptions({ s1: pairs.s0, s0: pairs.s1 }), /translation/);
  await assert.rejects(mockCaptions({ ...pairs, s0: { ...pairs.s0, ko: " " } }), /translation/);
  assert.match(subtitleFile(sample), /00:00:00,100 --> 00:00:01,750/);
  assert.throws(() => subtitleFile(sample.slice().reverse()));
});
test(
  "real H.264/AAC encode burns in readable subtitle pixels without an AI call on correction",
  { skip: !process.env.KKACHI_FFMPEG },
  async () => {
    const cwd = await mkdtemp(join(tmpdir(), "kkachi-qa-"));
    const ff = (args) => execFileSync(process.env.KKACHI_FFMPEG, ["-loglevel", "error", ...args], { cwd });
    try {
      ff([
        "-f",
        "lavfi",
        "-i",
        "color=c=0x172a42:s=960x540:r=30:d=5",
        "-f",
        "lavfi",
        "-i",
        "anullsrc=cl=stereo:r=48000",
        "-t",
        "5",
        "-c:v",
        "libx264",
        "-c:a",
        "aac",
        "input.mp4",
      ]);
      const job = { start: 1, end: 5, korean: true, cues: [] };
      const result = await render(cwd, job, async (buffer) => {
        assert.ok(buffer.length > 100);
        return mockCaptions(pairs);
      });
      assert.ok(result.bytes.length > 10000);
      assert.ok(Math.abs(result.duration - 4) < 0.1);
      const whites = (t) =>
        ff([
          "-ss",
          String(t),
          "-i",
          "output.mp4",
          "-frames:v",
          "1",
          "-vf",
          "crop=960:200:0:340",
          "-pix_fmt",
          "gray",
          "-f",
          "rawvideo",
          "-",
        ]).filter((p) => p > 200).length;
      assert.ok(whites(1) > 200);
      assert.equal(whites(0), 0);
      if (process.env.KKACHI_FIXTURE) await writeFile(process.env.KKACHI_FIXTURE, result.bytes);
      const corrected = await render(
        cwd,
        { ...job, cues: sample.map((c) => ({ ...c, ko: "직접 고친 한글 자막입니다." })) },
        () => assert.fail("must not transcribe twice"),
      );
      assert.notEqual(corrected.digest, result.digest);
      const calls = [];
      let received;
      const api = async (cmd) => {
        calls.push(cmd);
        return {
          job: {
            ...job,
            id: "job",
            version: 2,
            input: "https://mock.invalid/input",
            upload: "https://mock.invalid/upload",
          },
        };
      };
      const storage = async (url, init) => {
        if (url === "https://mock.invalid/input") return new Response(await readFile(join(cwd, "input.mp4")));
        assert.equal(url, "https://mock.invalid/upload");
        assert.equal(init.method, "PUT");
        assert.equal(init.headers["x-upsert"], "false");
        received = init.body;
        return new Response("ok");
      };
      await processOne(api, storage, async () => sample);
      assert.deepEqual(
        calls.map((c) => c.action),
        ["claim", "finish"],
      );
      assert.equal(calls[1].digest, crypto.createHash("sha256").update(received).digest("hex"));
      assert.deepEqual(calls[1].cues, sample);
      calls.length = 0;
      await processOne(api, async () => new Response(null, { status: 403 }));
      assert.deepEqual(
        calls.map((c) => c.action),
        ["claim", "fail"],
      );
      assert.equal(calls[1].error, "storage");
    } finally {
      await rm(cwd, { recursive: true, force: true });
    }
  },
);
test("owner, target, source, versions, edit locks and stored MP4 must all match", async () => {
  const owner = "00000000-0000-4000-8000-000000000001",
    item = {
      id: "fixture",
      owner_id: owner,
      title: "[AI까치] 검수",
      status: "draft",
      version: 1,
      metadata: { channel: "threads", space: "personal", posts: ["첫 글"], claims: [{ source: yt }] },
    };
  const env = { KKACHI_OWNER_ID: owner, KKACHI_THREADS_ID: "fixture", KKACHI_VIDEO_LIBRARY: JSON.stringify([entry]) };
  let row = null,
    objectVersion = "1";
  const db = {
    from() {
      let write;
      return {
        select() {
          return this;
        },
        eq() {
          return this;
        },
        insert(v) {
          write = v;
          return this;
        },
        update(v) {
          write = v;
          return this;
        },
        maybeSingle() {
          if (write) row = { ...row, ...write };
          return { data: row };
        },
      };
    },
    storage: {
      from: () => ({
        info: () => ({ data: { version: objectVersion, size: 500, contentType: "video/mp4" } }),
        createSignedUrl: () => ({ data: { signedUrl: "https://media.test/review.mp4" } }),
      }),
    },
  };
  const deps = {
    "node:crypto": crypto,
    zod: { z },
    "@/lib/http": { ApiError: class extends Error {} },
    "@/lib/supabase/server": { createServiceSupabase: () => db },
    "@/lib/threads-video": rules,
  };
  const m = { exports: {} };
  const src = await readFile("lib/server/threads-video.ts", "utf8");
  runInNewContext(
    "(function(require,module,exports){" +
      ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } })
        .outputText +
      "})",
    { process: { env }, Date, JSON },
  )((n) => deps[n], m, m.exports);
  const api = m.exports;
  assert.throws(() => api.checkOwner({ ...item, owner_id: "other" }));
  assert.throws(() => api.checkOwner({ ...item, metadata: { ...item.metadata, shared: "team" } }));
  const target = { account_name: "ai.kkachi", owner_id: owner, external_account_id: "fixture" };
  assert.ok(api.checkAccount(item, target));
  assert.ok(!api.checkAccount(item, { ...target, external_account_id: "other" }));
  const change = (action, revision = 0) => api.changeVideo(item, { version: 1, revision, input: { action } });
  await assert.rejects(change("text"));
  await change("library");
  assert.equal(row.payload.stage, "queued");
  await assert.rejects(change("library"));
  await assert.rejects(api.reviewedMedia(item, "not-reviewed"));
  row.payload = {
    ...row.payload,
    stage: "ready",
    output: "kkachi/fixture/review-file.mp4",
    objectVersion: "1",
    digest: "a".repeat(64),
    duration: 4,
    cues: sample,
  };
  const { proof } = await api.videoPreview(item);
  assert.equal(await api.reviewedMedia(item, proof), "https://media.test/review.mp4");
  await assert.rejects(api.reviewedMedia({ ...item, version: 2 }, proof));
  await assert.rejects(api.reviewedMedia({ ...item, title: "[AI까치] 수정" }, proof));
  objectVersion = "2";
  await assert.rejects(api.reviewedMedia(item, proof));
  objectVersion = "1";
  env.KKACHI_VIDEO_LIBRARY = "[]";
  await assert.rejects(api.reviewedMedia(item, proof));
  env.KKACHI_VIDEO_LIBRARY = JSON.stringify([entry]);
  item.status = "review";
  await assert.rejects(change("library", 1));
  item.status = "draft";
  await api.changeVideo(item, {
    version: 1,
    revision: 1,
    input: { action: "correct", lines: ["첫 자막 수정", "다음 자막"] },
  });
  assert.equal(row.payload.cues[0].ko, "첫 자막 수정");
  assert.equal(row.payload.output, undefined);
  await assert.rejects(api.reviewedMedia(item, proof));
});
