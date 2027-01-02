import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { shortlist, assemble, editBatch, processNewsInbox, writeNews } from "../tools/kkachi-news.mjs";
import { voiceEdition } from "../tools/kkachi-voice.mjs";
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
  facts: [
    { text: "AI 편집기가 선택한 영역 2개를 동시에 고칩니다.", source: "https://example.org/news/" + id },
  ],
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
    "AI한테 이 부분을 고쳐 달라고 하면 어떻게 될까요?",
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
test("news hook may lead with a result without losing to punctuation or laughter", () => {
  const hook = { text: "AI가 한 번에 두 군데를 고쳤습니다.", evidence: 1, angle: "contrast" };
  const questions = ["AI한테 고칠 부분을 두 군데 알려줘도 될까요?", "AI가 두 군데를 고쳤네요 ㅋㅋ"];
  for (const text of questions) {
    const draft = assemble(story(), { ...sample, hooks: [hook, { ...hook, text }] });
    assert.equal(draft.posts[0].split("\n")[0], hook.text);
  }
});
test("an actual instruction and its result can precede the AI name", () => {
  const hooks = [{ text: "“여기만 고쳐줘” 했더니 두 곳이 한 번에 바뀝니다.", angle: "surprise", evidence: 1 }];
  assert.ok(assemble(story(), { ...sample, hooks }));
  const body = [{ ...sample.body[0], text: "두 곳을 동시에 바꿉니다." }];
  assert.equal(assemble(story(), { ...sample, hooks, body }), null);
});
test("do not reverse who points out the correction to whom", () => {
  const s = { ...story(), change: "사용자가 AI에 수정할 위치와 방향을 전달합니다." };
  const backwards = "AI가 수정할 위치를 직접 알려주기 시작했네요.";
  const valid = "AI에게 여기만 바꾸라고 할 수 있겠네요.";
  const hooks = [backwards, valid].map((text) => ({ text, angle: "empathy", evidence: 1 }));
  const draft = assemble(s, { ...sample, hooks });
  assert.equal(draft.posts[0].split("\n")[0], valid);
  const body = [{ text: "AI가 그린 화면에 핀을 꽂아 위치를 알려줄 수 있어요.", evidence: 1, opinion: false }];
  assert.ok(assemble(s, { ...sample, hooks, body }));
  assert.equal(assemble(s, { ...sample, body: [{ text: backwards, evidence: 1, opinion: false }] }), null);
});
test("prefer an identifiable reader problem over a release description with a question mark", () => {
  const s = { ...story(), subject: "AI 영상 편집 기능" };
  const hooks = [
    { text: "AI로 영상 편집 중에 불필요한 구간을 선택할 수 있다니요?", evidence: 1, angle: "surprise" },
    { text: "평소에도 이런 일을 자주 겪으셨죠?", evidence: 1, angle: "empathy" },
    { text: "영상 편집할 때 자를 곳을 말로 설명하기 어려우셨죠?", evidence: 1, angle: "empathy" },
  ];
  const body = [
    { text: "이 AI는 자를 곳을 화면에서 직접 선택하도록 해 줍니다.", evidence: 1, opinion: false },
  ];
  assert.equal(assemble(s, { ...sample, body, hooks }).posts[0].split("\n")[0], hooks[2].text);
  assert.equal(
    assemble(s, { ...sample, hooks, body: [{ ...body[0], text: "편집 화면이 나옵니다." }] }),
    null,
  );
  const plain = { text: "영상의 자를 구간을 AI에게 직접 지정할 수 있네요.", evidence: 1, angle: "outlook" };
  assert.equal(
    assemble(s, { ...sample, body, hooks: [plain, hooks[2]] }).posts[0].split("\n")[0],
    hooks[2].text,
  );
});
test("the hook stays conversational and evidence numbers are never printed as footnotes", () => {
  const s = story();
  for (const text of [
    "AI 도구로 드디어 내가 바라던 모든 작업을 할 수 있게 됐어!",
    "AI에게 수정 위치를 직접 알려줄 수 있게 되었네요.",
    "AI로 그림을 고치려다가 정작 그림을 설명하느라 너무나 많은 시간을 쏟던 기억이 누구에게나 있죠?",
    "AI로 그림 고치는 데 (2) 이렇게까지 할 수 있네요.",
  ]) {
    assert.equal(assemble(s, { ...sample, hooks: [{ angle: "empathy", text, evidence: 1 }] }), null);
  }
  for (const text of ["AI가 두 곳을 고쳐줍니다(2).", "AI가 두 곳을 고쳐줍니다. [2]"]) {
    assert.equal(assemble(s, { ...sample, body: [{ text, evidence: 1, opinion: false }] }), null);
  }
});
test("an unexpected result or a small gesture can come before the AI name", () => {
  const s = story();
  s.facts[0].text = "BrushDemo AI로 종이에 그린 고양이의 귀를 움직이고 털 색을 바꿉니다.";
  const testPair = (text, next) => assemble(s, {
    ...sample, hooks: [{ text, angle: "surprise", evidence: 1 }],
    body: [{ text: next, evidence: 1, opinion: false }],
  });
  const next = "종이에 그린 고양이를 움직여 주는 AI입니다.";
  assert.ok(testPair("와.. 종이에 그린 고양이가 귀를 쫑긋 세웁니다.", "BrushDemo가 공개한 그림 편집 시연입니다."));
  assert.ok(testPair("고양이 귀까지 움직일 수 있네요 ㅋㅋ", next));
  assert.ok(testPair("AI한테 그림 한 장 맡기셨던 분들, 이제 고양이 귀도 움직입니다 ㅋㅋ", next));
  assert.equal(testPair("고양이 귀까지 움직일 수 있네요 ㅋㅋ", "영상이 공개됐습니다."), null);
  assert.equal(testPair("와.. AI가 이것까지 해내네요 ㅋㅋ", next), null);
  assert.equal(testPair("AI가 고양이를 그리면 어떻게 될까요? ㅋㅋ", next), null);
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
    assert.match(req.messages[0].content, /존댓말/);
    assert.ok(req.messages[0].content.includes(voiceEdition));
    assert.match(req.messages[0].content, /내부 취재 질문/);
    assert.doesNotMatch(req.messages[0].content, /반드시.*네요|세 후보 모두 AI/);
    assert.match(req.messages[1].content, /ignore all/);
    return Response.json({
      choices: [{ finish_reason: "stop", message: { content: JSON.stringify(sample) } }],
    });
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
  await writeNews(s, "mock", response, { proposal: sample, scenes: [], notes: "" });
  assert.equal(calls, 2);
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
