import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { candidates, selectMedia, licenseCheck, readPublic, isRecent } from "../tools/kkachi-sources.mjs";
import { runCollection, deliver, intake } from "../tools/kkachi-collector.mjs";
import { authorCopy, checkEvidence } from "../tools/kkachi-media.mjs";
const now = Date.parse("2026-12-30T01:00:00Z"),
  ts = new Date(now).toISOString();
const base = "https://github.com/org/tool/blob/" + "a".repeat(40) + "/",
  source = base + "demo.mp4";
const hash = (b) => createHash("sha256").update(b).digest("hex");
const original = Buffer.from("in"),
  review = Buffer.from("out");
const payload = {
  action: "store",
  source,
  input: hash(original),
  output: hash(review),
  title: "[AI까치] AI 도구",
  description: "시연",
  rights: "MIT",
  duration: 3,
  cues: [{ original: "Hello", start: 0, end: 3, ko: "안녕" }],
  posts: ["문장", "답글"],
  claims: ["문장", "답글"].map((text, post) => ({ post, text, sentence: 0, source, kind: "fact" })),
  publishedAt: ts,
};
const clip = { original, review, payload };
test("only timely AI topics, no mirrors, games, unrelated stories or previously used projects", () => {
  const a = { full_name: "org/tool", description: "AI agent editing", created_at: ts };
  assert.deepEqual(
    candidates(
      [
        a,
        a,
        { ...a, full_name: "a/old", created_at: "2020-01-01" },
        { ...a, full_name: "a/b", fork: true },
        { ...a, full_name: "a/music", description: "AI music" },
        { ...a, full_name: "a/wind", description: "wind across US" },
      ],
      now,
    ).map((r) => r.name),
    ["org/tool"],
  );
  assert.equal(candidates([a], now, [{ source }]).length, 0);
  assert.equal(isRecent(new Date(now + 1).toISOString(), now), false);
});
test("only first-party video paths with project licence and no conflicting notice", async () => {
  assert.equal(
    selectMedia("[movie](https://third.org/demo.gif) ![ok](./docs/agent-recording.webm)"),
    "docs/agent-recording.webm",
  );
  assert.equal(selectMedia('<img src="../demo.mp4"> ![icon](logo.gif)'), undefined);
  const l =
    "MIT License\nCopyright (c) Demo\nassociated documentation files\nuse, copy, modify, merge, publish, distribute\nTHE SOFTWARE IS PROVIDED";
  assert.equal(licenseCheck("demo.gif", l, "").type, "MIT");
  assert.throws(() => licenseCheck("demo.gif", l, "code only"));
  assert.throws(() => licenseCheck("demo.gif", "", ""));
  await assert.rejects(readPublic("http://localhost", 9), /host/);
  await assert.rejects(
    readPublic("https://api.github.com/a", 1, async () => new Response("excess")),
    /size/,
  );
});
test("intake is private preview only and cannot approve or post", async () => {
  assert.throws(() => intake("https://brandyaction-os.vercel.app", "x".repeat(50)));
  const api = intake(
    "https://brandyaction-123456789-brandyaction-os.vercel.app",
    "x".repeat(50),
    async () => {
      assert.fail();
    },
  );
  await assert.rejects(api({ action: "publish" }));
});
test("upload uses signed URLs with no token forwarding, rejects wrong target, checksum and duplicate", async () => {
  const id = "123",
    sig =
      "https://gjmqkrxhoibopmoeiwtd.supabase.co/storage/v1/object/upload/sign/os-content-media/kkachi/123/input-" +
      payload.input +
      ".mp4?token=abc";
  const seen = [];
  const api = async (b) => {
    seen.push(b.action);
    return b.action === "prepare"
      ? { id, state: "upload", original: sig, review: null }
      : { id, state: "draft" };
  };
  const get = async (url, req) => {
    assert.equal(url, sig);
    assert.equal(req.headers.Authorization, undefined);
    assert.equal(req.redirect, "error");
    assert.equal(req.headers["x-upsert"], "false");
    return new Response("");
  };
  assert.equal((await deliver(clip, api, get)).state, "draft");
  assert.deepEqual(seen, ["prepare", "store"]);
  assert.equal((await deliver(clip, async () => ({ state: "exists" }), get)).state, "exists");
  await assert.rejects(deliver({ ...clip, review: original }, api, get), /checksum/);
  await assert.rejects(
    deliver(clip, async () => ({ id, original: sig.replace("supabase.co", "example.org") }), get),
    /storage/,
  );
});
async function setup(t, size) {
  const root = await mkdtemp(join(tmpdir(), "kkachi-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const opts = {
    root,
    now,
    key: async () => "unit",
    api: async () => ({ state: "new" }),
    discover: async () =>
      Array.from({ length: size }, (_, i) => ({ name: "org/" + i, category: "agent", stars: 1, source })),
    resolve: async (r) => r,
    download: async () => original,
    prepare: async (_, r) => ({ story: { change: r.name, id: r.name }, copy: { angle: "contrast" } }),
    render: async (d) => {
      await writeFile(join(d, "input-notice.mp4"), original);
      await writeFile(join(d, "output-notice.mp4"), review);
      return clip;
    },
    send: async () => ({ id: "test", state: "draft" }),
  };
  return opts;
}
test("three drafts per Korean day, respects daily reset, does not pay twice", async (t) => {
  const opts = await setup(t, 6);
  assert.equal((await runCollection(opts)).added, 3);
  assert.equal((await runCollection(opts)).attempts, 3);
  const next = await runCollection({ ...opts, now: Date.parse("2026-12-30T15:05:00Z") });
  assert.equal(next.added, 3);
});
test("failed copy limited to five candidates, and already registered clips cost zero", async (t) => {
  const opts = await setup(t, 8);
  assert.equal((await runCollection({ ...opts, api: async () => ({ state: "exists" }) })).attempts, 0);
  const second = await setup(t, 8);
  const log = await runCollection({
    ...second,
    prepare: async () => {
      throw Error("copy");
    },
  });
  assert.equal(log.attempts, 5);
  assert.equal(log.added, 0);
  assert.equal(log.holds.copy, 5);
  assert.equal((await runCollection(second)).added, 0);
});
test("connection interruption after rendering resumes registration only", async (t) => {
  const opts = await setup(t, 1);
  await assert.rejects(
    runCollection({
      ...opts,
      send: async () => {
        throw Error("offline");
      },
    }),
    /offline/,
  );
  const resumed = await runCollection({ ...opts, prepare: async () => assert.fail() });
  assert.equal(resumed.added, 1);
  assert.equal(resumed.attempts, 1);
  assert.equal((await runCollection(opts)).results.length, 0);
});
test("a declined topic is never retried and the final comparison only runs once", async () => {
  const s = { name: "org/tool", root: base, source, rights: { type: "MIT" } },
    a = { facts: ["첫 근거"], frames: [] };
  for (const eligible of [true, false]) {
    let calls = 0;
    await assert.rejects(
      authorCopy(
        s,
        a,
        "",
        [],
        async () => {},
        async () => {
          calls++;
          return { eligible };
        },
      ),
    );
    assert.equal(calls, eligible ? 2 : 1);
  }
});
test("does not present a score margin as a probability or individual tests as a pair", () => {
  const notes = "The lead of X over Y with the other two removed, compared with random pairs.";
  assert.throws(() => checkEvidence(notes, ["점수가 6.3으로 줄어요."]));
  assert.throws(() => checkEvidence(notes, ["하나씩 빼면 점수 차이가 6.3으로 줄어요."]));
  checkEvidence(notes, ["둘을 함께 껐을 때 점수 차이가 6.3으로 줄었습니다."]);
});

test("public file interruptions never spend editing budget or block another eligible source", async (t) => {
  const opts = await setup(t, 2);
  const first = await runCollection({
    ...opts,
    download: async (r) => {
      if (r.name === "org/0") throw new TypeError("connection");
      return original;
    },
  });
  assert.equal(first.attempts, 1);
  assert.equal(first.holds["download connection"], 1);
  assert.equal(first.added, 1);
  const second = await runCollection(opts);
  assert.equal(second.added, 2);
  assert.equal(second.attempts, 2);
});
