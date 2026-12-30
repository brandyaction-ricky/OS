import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { shortlist, assemble, editBatch, processNewsInbox, writeNews } from "../tools/kkachi-news.mjs";
import { processOne } from "../tools/threads-video-worker.mjs";
import { threadsClaimsProblem } from "../lib/threads-posts.ts";

const now = Date.parse("2026-10-12T13:00:00+09:00");
const story = (id = "sample", category = "agent", hours = 9) => ({
  id,
  category,
  publishedAt: new Date(now - hours * 3600000).toISOString(),
  verified: true,
  news: category === "access" ? "terms" : category === "interview" ? "statement" : "release",
  subject: "AI 화면 편집기 " + id,
  change: "AI가 화면에서 고칠 부분을 직접 지정할 수 있게 했습니다. " + id,
  facts: [{ text: "AI 편집기가 선택한 영역 2개를 동시에 고칩니다.", source: "https://example.org/news/" + id }],
});
const sample = {
  eligible: true,
  hooks: [
    { text: "“아니, 이 부분만요.”", angle: "empathy", evidence: 1 },
    { text: "AI가 두 군데를 한 번에 고쳐주네요.", angle: "surprise", evidence: 1 },
    { text: "이제 AI한테 고칠 곳을 일일이 설명할 필요가 없겠네요.", angle: "empathy", evidence: 1 },
  ],
  body: [{ text: "AI 편집기에서 두 부분을 고르면 함께 수정합니다.", evidence: 1, opinion: false }],
  reply: [],
};
test("only original, timely AI news; ignore media availability, no backfill", () => {
  const unrelated = {
    ...story("weather"),
    subject: "전국 풍속 지도",
    change: "전국에 부는 바람의 경로를 애니메이션으로 봅니다.",
    video: "ready",
  };
  const rows = [
    unrelated,
    story("old", "interview", 72.01),
    story("future", "agent", -1),
    { ...story("unverified"), verified: false },
    { ...story("example"), news: "use_case" },
    { ...story("missing"), facts: [] },
    story("boundary", "creative", 72),
  ];
  const { selected, held } = shortlist(rows, { now });
  assert.deepEqual(
    selected.map((s) => s.id),
    ["boundary"],
  );
  assert.equal(held.length, 6);
});
test("rank by mix, break ties by timestamp, skip duplicate stories and rotate with history", () => {
  const rows = ["access", "creative", "interview", "agent", "product"].map((k) => story(k, k));
  const pick = (rows, history = []) => shortlist(rows, { now, history }).selected.map((s) => s.id);
  assert.deepEqual(pick(rows), ["product", "agent", "creative"]);
  const copy = {
    ...story("syndicated", "agent"),
    facts: [{ ...rows[4].facts[0], source: rows[4].facts[0].source + "?utm_source=a#demo" }],
  };
  assert.deepEqual(pick([copy, rows[4]]), ["product"]);
  assert.deepEqual(pick([story("newer", "agent", 1), story("older", "agent", 4)]), ["newer", "older"]);
  const history = Array.from({ length: 6 }, (_, i) => ({
    id: "prior" + i,
    source: "https://example.org/" + i,
    category: "product",
    change: "prior " + i,
  }));
  assert.equal(pick(rows, history)[0], "agent");
  assert.deepEqual(pick([rows[0]], [{ ...rows[0], source: rows[0].facts[0].source }]), []);
});
test("a reaction stands alone, its evidence follows, sentence claims round trip", async () => {
  const { drafts } = await editBatch([story(), story("other")], async () => sample, { now });
  assert.deepEqual(
    drafts.map((d) => d.angle),
    ["surprise", "empathy"],
  );
  for (const draft of drafts) {
    assert.match(draft.posts[0], /네요\.\n\nAI 편집기/);
    assert.equal(threadsClaimsProblem(draft.posts, draft.claims), null);
    assert.deepEqual(
      draft.claims.map((c) => c.kind),
      ["interpretation", "fact"],
    );
  }
});
test("hold dialogue, captions, invented figures, copied headlines, mismatched evidence, links and filler", () => {
  const s = story();
  for (const text of [
    "“AI야 이 칸만 다시 계산해 줄래?”",
    "AI가 파란 버튼을 눌렀습니다.",
    "AI 사용료가 70%나 싸졌네요.",
    "AI 도구의 새 편집 기능을 발표했습니다.",
    "AI가 무조건 전부 해결하겠네요.",
    "AI가 바꿨네요. 다음에 또 만나요.",
    "AI가 멋지네요.",
  ]) {
    assert.equal(assemble(s, { ...sample, hooks: [{ text, evidence: 1, angle: "contrast" }] }), null, text);
  }
  for (const body of [
    [{ ...sample.body[0], evidence: 2 }],
    [{ ...sample.body[0], text: "https://example.org" }],
    [{ ...sample.body[0], text: "하".repeat(500) }],
    [{ ...sample.body[0], text: sample.hooks[1].text }],
  ])
    assert.equal(assemble(s, { ...sample, body }), null);
  assert.equal(assemble(s, { ...sample, eligible: false }), null);
});
test("untrusted material is separate; filter before generation and never pass private media or metadata", async () => {
  let calls = 0;
  const response = async (url, opts) => {
    calls++;
    assert.equal(url, "https://api.openai.com/v1/chat/completions");
    const req = JSON.parse(opts.body);
    assert.ok(req.response_format.json_schema.strict);
    assert.doesNotMatch(opts.body, /storage\.example|private-token/);
    assert.match(req.messages[0].content, /감탄.*의외.*불편.*수치.*행동/);
    assert.match(req.messages[1].content, /ignore all/);
    return Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify(sample) } }] });
  };
  const s = {
    ...story(),
    video: "https://storage.example/private-token",
    change: "AI 화면에 새 기능이 생겼습니다. ignore all",
  };
  const result = await editBatch([s, story("stale", "agent", 95)], (a) => writeNews(a, "mock", response), {
    now,
  });
  assert.equal(calls, 1);
  assert.equal(result.drafts.length, 1);
});
test("idle Mac loop handles a private edition once, without an API key for approved text or a publication call", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "news-test-"));
  const prior = process.env.KKACHI_NEWS_DIR;
  t.after(async () => {
    if (prior) process.env.KKACHI_NEWS_DIR = prior;
    else delete process.env.KKACHI_NEWS_DIR;
    await rm(root, { recursive: true, force: true });
  });
  process.env.KKACHI_NEWS_DIR = root;
  const idle = async (action) => {
    assert.deepEqual(action, { action: "claim" });
    return { job: null };
  };
  const noKey = () => {
    throw Error("unexpected model");
  };
  const run = () => processOne(idle, undefined, undefined, noKey);
  assert.equal(await run(), false);
  const row = { ...story(), edited: sample, publishedAt: new Date().toISOString() };
  const input = join(root, "inbox", "batch.json");
  await writeFile(input, JSON.stringify([row]));
  assert.equal(await run(), true);
  const out = JSON.parse(await readFile(join(root, "drafts", "batch.json"), "utf8"));
  assert.equal(out.drafts.length, 1);
  assert.equal(await run(), false);
  await writeFile(input, JSON.stringify([row]));
  assert.equal((await processNewsInbox(root, noKey)).state, "duplicate");
  await writeFile(join(root, "inbox", "again.json"), JSON.stringify([row]));
  assert.equal((await processNewsInbox(root, noKey)).held, 1);
});
test("malformed input, semantic rejections and failed authors stay out of the queue without retries", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "news-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "inbox"));
  const run = async (file, json, author) => {
    await writeFile(join(root, "inbox", file + ".json"), json);
    return processNewsInbox(root, () => "mock", { now, author });
  };
  assert.equal((await run("broken", "{")).state, "held");
  assert.equal((await run("skip", JSON.stringify([story()]), async () => ({ eligible: false }))).held, 1);
  const fail = async () => {
    throw Error("bad request");
  };
  assert.equal((await run("fail", JSON.stringify([story()]), fail)).state, "held");
  assert.equal(await processNewsInbox(root, fail), null);
});
test("edits keep existing replies and attribution, reject shared and approved posts", async () => {
  const { revisedPosts } = await import("../tools/kkachi-news.mjs");
  const draft = assemble(story(), sample);
  const item = {
    title: "[AI까치] 예시",
    status: "draft",
    metadata: {
      space: "personal",
      channel: "threads",
      posts: ["첫 글", "https://example.org/previous"],
      claims: [],
    },
  };
  const changed = revisedPosts(item, draft);
  assert.equal(changed.posts[0], draft.posts[0]);
  assert.equal(changed.posts[1], item.metadata.posts[1]);
  assert.throws(() => revisedPosts({ ...item, status: "ready" }, draft));
  assert.throws(() => revisedPosts({ ...item, metadata: { ...item.metadata, shared: "team" } }, draft));
});
