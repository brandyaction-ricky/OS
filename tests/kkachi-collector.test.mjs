import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { captions } from "../tools/threads-video-worker.mjs";
import {
  audioPolicy,
  readerInterest,
  candidates,
  selectMedia,
  licenseCheck,
  readPublic,
  isRecent,
} from "../tools/kkachi-sources.mjs";
import { priorities, runCollection, deliver, intake, productionInbox } from "../tools/kkachi-collector.mjs";
import { assess, auditBound, standard } from "../tools/kkachi-standard.mjs";
import { voiceEdition, verifyExamples } from "../tools/kkachi-voice.mjs";
import {
  prepareCopy,
  inspectDemo,
  audible,
  finishClip,
  normalize,
  authorCopy,
  checkEvidence,
} from "../tools/kkachi-media.mjs";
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
      Array.from({ length: size }, (_, i) => ({
        name: "org/" + i,
        description: "AI turns documents into slides",
        category: "agent",
        stars: 1,
        source,
      })),
    resolve: async (r) => ({ ...r, publishedAt: ts, root: base, context: "AI improves a document." }),
    judge: async () => okReview,
    download: async () => original,
    prepare: async (_, r, _key, _prior, _save, _now, _input, start) => {
      await start();
      return {
        before: ["하나", "둘", "셋"],
        at: 1,
        story: { question: "무엇을 할 수 있나요?", payoff: "문서를 읽습니다.", change: r.name, id: r.name },
        copy: { angle: "contrast" },
      };
    },
    render: async (d) => {
      await writeFile(join(d, "input-notice.mp4"), original);
      await writeFile(join(d, "output-notice.mp4"), review);
      return {
        ...clip,
        payload: {
          ...clip.payload,
          posts: ["첫 문장입니다\n\n답변입니다", "답글"],
          claims: [
            { ...clip.payload.claims[0], text: "첫 문장입니다" },
            ...clip.payload.claims.slice(1),
            { ...clip.payload.claims[0], sentence: 1, text: "답변입니다" },
          ],
        },
      };
    },
    send: async () => ({ id: "test", state: "draft" }),
  };
  return opts;
}
test("a silent first file can use one verified sibling, never retry a paid or editorial rejection", async (t) => {
  for (const mode of ["sound", "ordinary", "audio rights", "paid"]) {
    const opts = await setup(t, 1),
      resolve = opts.resolve,
      prepare = opts.prepare;
    const visited = [];
    opts.resolve = async (row) => ({
      ...(await resolve(row)),
      nextMovie: () => resolve({ ...row, second: true }),
    });
    opts.prepare = async (...args) => {
      if (!args[1].second) {
        if (mode === "paid") await args[7]();
        throw Error(mode === "paid" ? "sound" : mode);
      }
      return prepare(...args);
    };
    opts.api = async ({ action }) => {
      visited.push(action);
      return { state: "new" };
    };
    const result = await runCollection(opts);
    assert.equal(result.scanned, 1);
    assert.equal(result.added, Number(mode === "sound"));
    assert.equal(result.attempts, Number(["sound", "paid"].includes(mode)));
    assert.equal(result.alternateFiles || 0, Number(mode === "sound"));
    assert.deepEqual(visited, mode === "sound" ? ["check", "check"] : ["check"]);
  }
});
test("a dropped DEV duplicate check retries once without replaying a write or a paid step", async (t) => {
  const opts = await setup(t, 1);
  let checks = 0;
  opts.api = async ({ action }) => {
    assert.equal(action, "check");
    if (++checks === 1) throw new TypeError("connection reset");
    return { state: "new" };
  };
  const result = await runCollection(opts);
  assert.equal(checks, 2);
  assert.equal(result.attempts, 1);
  assert.equal(result.added, 1);
  const refused = await setup(t, 1);
  let calls = 0;
  refused.api = async () => {
    calls++;
    throw Error("inbox 403");
  };
  await assert.rejects(runCollection(refused), /inbox 403/);
  assert.equal(calls, 1);
});
test("three drafts per Korean day, respects daily reset, does not pay twice", async (t) => {
  const opts = await setup(t, 6);
  assert.equal((await runCollection(opts)).added, 3);
  assert.equal((await runCollection(opts)).attempts, 3);
  const next = await runCollection({ ...opts, now: Date.parse("2026-12-30T15:05:00Z") });
  assert.equal(next.added, 3);
});
test("DEV retest reserves the slots that the preceding pass already registered", async (t) => {
  const opts = await setup(t, 7);
  const previousReviews = [{ id: "prior", category: "agent" }];
  assert.equal((await runCollection({ ...opts, previousReviews })).added, 2);
  assert.equal((await runCollection({ ...opts, previousReviews })).attempts, 2);
});
test("DEV retest does not spend another attempt on unresolved source or audio holds", async (t) => {
  const opts = await setup(t, 3);
  const previousHolds = (await opts.discover()).map((r) => r.name + "@" + (r.tag || "initial"));
  const log = await runCollection({ ...opts, previousHolds });
  assert.equal(log.attempts, 0);
  assert.equal(log.added, 0);
});
test("failed copy limited to five candidates, and already registered clips cost zero", async (t) => {
  const opts = await setup(t, 8);
  assert.equal((await runCollection({ ...opts, api: async () => ({ state: "exists" }) })).attempts, 0);
  const second = await setup(t, 8);
  const log = await runCollection({
    ...second,
    prepare: async (...args) => {
      await args.at(-1)();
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

test("audience first: model internals and pure popularity cannot trigger media acquisition", async (t) => {
  const internal = {
    name: "org/analysis",
    description: "AI agent shows attention heads behind a word on screen",
    stars: 10000,
    category: "agent",
  };
  const obvious = { ...internal, name: "org/easy", description: "AI removes people from photos" };
  const reader = {
    ...internal,
    name: "org/new",
    description: "Gemini translates a live video in real time",
    stars: 1,
  };
  assert.equal(readerInterest(internal), 0);
  assert.equal(readerInterest({ ...internal, description: "AI agent for AI developers" }), 0);
  assert.deepEqual(priorities([internal, obvious, reader], []), [reader, obvious]);
  const opts = await setup(t, 1);
  const log = await runCollection({
    ...opts,
    discover: async () => [internal],
    resolve: async () => assert.fail(),
  });
  assert.equal(log.shortlisted, 0);
  assert.equal(log.attempts, 0);
});
test("skip GIF and undeclared soundtrack rights, preserve original sound and speeches", async () => {
  assert.equal(selectMedia("[motion](demo.gif) [recording](preview.mov)"), "preview.mov");
  assert.equal(selectMedia("[motion](demo.gif)"), undefined);
  assert.equal(audioPolicy("Demo with sound effects only"), "ambient");
  assert.equal(audioPolicy("BGM: CC0\nNo speech"), "ambient");
  assert.equal(audioPolicy("public domain background music\nInterview"), "speech");
  assert.equal(audioPolicy("screen capture, no narration"), "detect");
  assert.throws(() => audioPolicy("project: CC0\nbackground music by third party"), /audio rights/);
  assert.throws(() => audioPolicy("BGM: copyrighted"), /audio rights/);
  await assert.rejects(normalize(".", { path: "demo.gif" }, original), /format/);
});
test("speech detection can fall back to screen captions only after a valid response", async () => {
  const asr = (obj) => async (url) => {
    assert.match(url, /audio\/transcriptions$/);
    return Response.json(obj);
  };
  for (const segments of [[], [{ text: "[Music]" }], [{ text: "Um", no_speech_prob: 0.89 }]]) {
    assert.equal(
      await captions(original, 5, "fixture", asr({ segments }), [], { allowNoSpeech: true }),
      null,
    );
  }
  await assert.rejects(
    captions(original, 5, "fixture", asr({ segments: [{ text: "[Music]" }] }), [], {
      allowNoSpeech: true,
      blockUnverifiedMusic: true,
    }),
    /audio rights/,
  );
  await assert.rejects(captions(original, 5, "fixture", asr({ segments: [] })), /speech/);
  await assert.rejects(captions(original, 5, "fixture", asr({}), [], { allowNoSpeech: true }), /speech/);
});
test("reject uninteresting or unverifiable hooks even for new, safe, audible AI demos", async () => {
  const sample = {
    safe: true,
    news: true,
    sample: false,
    audience: true,
    changesUse: true,
    angle: "gesture",
    expected: "사람을 지우면 빈 공간만 남겠죠.",
    difference: "벽의 무늬와 그림자까지 이어집니다.",
    title: "AI 사진 편집",
    question: "사진에서 낯선 사람을 지우면 배경은 어떻게 될까요?",
    payoff: "사진에서 사람을 지운 자리에 자연스럽게 벽이 이어집니다.",
    evidenceFrame: 1,
    change: "AI가 사진에서 행인을 지우고 벽을 채워요.",
    facts: ["새 사진 편집 기능", "배경을 채워요."],
    frames: [{ original: "Preview", ko: "미리보기" }],
  };
  const inspect = (patch) =>
    inspectDemo({ name: "org/editor" }, { frames: [{ at: 1, image: "test" }] }, "fixture", async () =>
      Response.json({
        choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ ...sample, ...patch }) } }],
      }),
    );
  for (const patch of [
    { audience: false },
    { changesUse: false },
    { evidenceFrame: 0 },
    { evidenceFrame: 2 },
  ])
    await assert.rejects(inspect(patch), /audience/);
  await assert.rejects(inspect({ question: "왜?" }));
  assert.equal((await inspect({})).question, sample.question);
});
test("prior pending work cannot silently bypass the new gate", async (t) => {
  const opts = await setup(t, 0);
  await mkdir(join(opts.root, "pending"));
  await writeFile(join(opts.root, "pending", "ready.json"), JSON.stringify({ payload }));
  const log = await runCollection({ ...opts, send: async () => assert.fail() });
  assert.equal(log.holds["prior rules"], 1);
  assert.equal(log.added, 0);
});
test(
  "real PCM gate drops absent, blank, very quiet and brief sounds before billing, later checks the captioned mix",
  { skip: !process.env.KKACHI_FFMPEG },
  async (t) => {
    const opts = await setup(t, 1);
    const fixture = (audio, size = "480x270") =>
      execFileSync(process.env.KKACHI_FFMPEG, [
        "-nostdin",
        "-loglevel",
        "error",
        "-f",
        "lavfi",
        "-i",
        "color=s=" + size + ":r=12:d=4",
        ...(audio ? ["-f", "lavfi", "-i", audio, "-c:a", "aac"] : []),
        "-t",
        "4",
        "-c:v",
        "libx264",
        "-movflags",
        "frag_keyframe+empty_moov",
        "-f",
        "mp4",
        "pipe:1",
      ]);
    const s = {
      name: "org/tool",
      path: "demo.mp4",
      description: "AI edits video in real time",
      context: "sound effects only",
      publishedAt: ts,
      root: base,
      licensePath: "LICENSE",
      license: "MIT",
      rights: { type: "MIT" },
      source,
    };
    for (const audio of [null, "anullsrc", "anoisesrc=amplitude=0.0001", "anoisesrc=duration=0.12"]) {
      const bytes = fixture(audio);
      await assert.rejects(
        prepareCopy(
          opts.root,
          s,
          "unit",
          [],
          async () => {},
          now,
          bytes,
          () => assert.fail("billed"),
        ),
        /sound/,
      );
    }
    const good = fixture("anoisesrc=amplitude=0.10");
    const info = await normalize(opts.root, s, good);
    assert.equal(info.mode, "ambient");
    const { payload: out } = await finishClip(opts.root, s, {
      copy: payload,
      cues: [...payload.cues],
      voice: false,
    });
    assert.match(out.rights, /원음 유지/);
    assert.ok((await audible(opts.root, "output-notice.mp4", out.duration)) > 3);
    const portrait = await setup(t, 1);
    await normalize(portrait.root, s, fixture("anoisesrc=amplitude=0.10", "360x640"));
    await finishClip(portrait.root, s, {
      copy: payload,
      cues: [{ ...payload.cues[0], ko: "먼저 대성당 전망대에 올라가세요." }],
      voice: true,
    });
    const pixels = execFileSync(process.env.KKACHI_FFMPEG, [
      "-loglevel",
      "error",
      "-ss",
      "1",
      "-i",
      join(portrait.root, "output-notice.mp4"),
      "-vf",
      "scale=180:416,format=gray",
      "-frames:v",
      "1",
      "-f",
      "rawvideo",
      "pipe:1",
    ]);
    // The top 1000 of 1306 pixels belong to the unmodified source.
    assert.ok(!pixels.subarray(0, 318 * 180).some((x) => x > 120));
    assert.ok(pixels.subarray(320 * 180).some((x) => x > 120));
  },
);

const okReview = {
  standout: true,
  specific: true,
  advance: true,
  expected: "편집할 부분을 찾아 직접 지워야 합니다.",
  difference: "그림자를 당기자 사진 속 조명이 옮겨집니다.",
  nextQuote: "답변입니다",
  news: true,
  opening: true,
  tone: true,
  answer: true,
  scope: true,
  evidence: true,
  reading: true,
  captions: true,
  answerLine: 2,
  reader: "대상",
  scene: "장면",
  condition: "조건",
  decision: "판단",
  voiceReason: "구체적인 동작에서 출발해 본문에서 그 이유를 설명한다.",
  leadQuote: "첫 문장입니다",
  bodyQuote: "답변입니다",
  issue: "",
};
test("a screened clip reaches only the owner inbox with the exact screened text, never a publish call", async () => {
  const ref = "z".repeat(20), id = "a".repeat(36), calls = [];
  const post = "첫 문장입니다\n\n답변입니다";
  const data = { ...payload, posts: [post, "답글만의 내용"],
    claims: payload.claims.map(({ text, post, sentence, kind, source }) => ({ text, post, sentence, kind, source })) };
  const audit = { pass: true, version: standard, checks: okReview, digest: hash(JSON.stringify(data)) };
  const { send } = productionInbox("b".repeat(50), ref, async (url, options) => {
    assert.equal(url, "https://brandyaction-os.vercel.app/api/v1/content/automation/threads-video/intake");
    const { screening, ...body } = JSON.parse(options.body);
    calls.push(body.action);
    if (body.action === "prepare") return Response.json({ id, state: "upload", original: null, review: null });
    assert.deepEqual(body, data);
    assert.equal(hash(JSON.stringify(body)), screening.digest);
    assert.equal(screening.rule, standard);
    assert.equal(screening.originalAudio, true);
    return Response.json({ id, state: "draft" });
  });
  await assert.rejects(send({ ...clip, payload: { ...data, title: "changed" }, audit }), /standard/);
  assert.equal((await send({ ...clip, payload: data, audit })).state, "draft");
  assert.deepEqual(calls, ["prepare", "store"]);
});
test("AI까치 checks the actual opening and prose against the same approved edition", async () => {
  assert.throws(() => verifyExamples([["foreign text"]]), /unverified/);
  await assess({}, "mock", async (_, options) => {
    const req = JSON.parse(options.body);
    assert.ok(req.messages[0].content.includes(voiceEdition));
    assert.match(req.messages[0].content, /말끝이나 감탄사만/);
    assert.ok(req.response_format.json_schema.schema.required.includes("voiceReason"));
    return Response.json({ choices: [{ message: { content: JSON.stringify(okReview) } }] });
  });
  const payload = { posts: ["첫 문장입니다\n\n답변입니다", "답글만의 내용"] };
  const audit = {
    pass: true,
    version: standard,
    checks: okReview,
    digest: createHash("sha256").update(JSON.stringify(payload)).digest("hex"),
  };
  assert.ok(auditBound(audit, payload));
  assert.equal(auditBound({ ...audit, version: "threads-v23-tone-3" }, payload), false);
  for (const bad of [
    { voiceReason: "" },
    { leadQuote: "답변입니다" },
    { bodyQuote: "답글만의 내용" },
    { nextQuote: "답글만의 내용" },
    { difference: okReview.expected },
    { specific: false },
    { advance: false },
    { standout: false },
  ]) {
    assert.equal(auditBound({ ...audit, checks: { ...okReview, ...bad } }, payload), false);
  }
});
test("no draft when any final editorial criterion fails", async (t) => {
  const opts = await setup(t, 1);
  let sent = 0;
  opts.send = async () => {
    sent++;
    return { state: "draft", id: "bad" };
  };
  for (const flag of [
    "news",
    "opening",
    "tone",
    "answer",
    "scope",
    "evidence",
    "reading",
    "captions",
    "standout",
    "specific",
    "advance",
  ]) {
    const o = await setup(t, 1);
    const r = await runCollection({
      ...o,
      send: opts.send,
      judge: async () => ({ ...okReview, [flag]: false }),
    });
    const code =
      flag === "standout" ? "ordinary" : ["specific", "advance"].includes(flag) ? "opening" : "standard";
    assert.equal(r.holds[code], 1);
  }
  assert.equal(sent, 0);
});

test("a quote from later in the paragraph cannot rescue a weak second sentence", () => {
  const payload = { posts: ["첫 문장입니다.\n\n이어지는 말입니다. 답변입니다.", "답글"] };
  assert.equal(
    auditBound(
      {
        pass: true,
        version: standard,
        checks: okReview,
        digest: createHash("sha256").update(JSON.stringify(payload)).digest("hex"),
      },
      payload,
    ),
    false,
  );
});
test("even if all topics are ordinary zero drafts are sent or forced into corrections", async (t) => {
  const opts = await setup(t, 6);
  const r = await runCollection({
    ...opts,
    judge: async () => ({ ...okReview, standout: false, issue: "흔한 제품 설명입니다." }),
    send: async () => assert.fail(),
  });
  assert.equal(r.holds.ordinary, 5);
  assert.equal(r.added, 0);
});
test("cached audit cannot be reused for modified posts", async (t) => {
  const opts = await setup(t, 1);
  await assert.rejects(
    runCollection({
      ...opts,
      send: async () => {
        throw Error("offline");
      },
    }),
  );
  const { readFile } = await import("node:fs/promises");
  const p = join(opts.root, "pending", "ready.json");
  const pending = JSON.parse(await readFile(p, "utf8"));
  pending.payload.posts[0] = "새로 수정한 본문";
  await writeFile(p, JSON.stringify(pending));
  const r = await runCollection(opts);
  assert.equal(r.holds["prior rules"], 1);
  assert.equal(r.added, 0);
});
