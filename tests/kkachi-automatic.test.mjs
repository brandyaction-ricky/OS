import test from "node:test";
import assert from "node:assert/strict";
import {
  alignTrack,
  parseTrack,
  speechUnits,
  splitSpeech,
  translatedCues,
  translateAligned,
  validSubtitle,
} from "../tools/kkachi-captions.mjs";
import {
  fromCreator,
  selectMedia,
  mediaChoices,
  originalFor,
  licenseCheck,
  newDemonstrations,
  captionTrack,
} from "../tools/kkachi-sources.mjs";
import { assemble, echoesLead, weakLead } from "../tools/kkachi-news.mjs";
import { discoverySignal } from "../tools/kkachi-selection.mjs";
import { excerptAround, inspectDemo } from "../tools/kkachi-media.mjs";
import { captions } from "../tools/threads-video-worker.mjs";

const date = "2026-12-31T09:13:00Z";
test("ordinary demo headlines do not survive merely by adding speed, AI or laughter", () => {
  for (const line of [
    "와.. 말을 하자마자 입력창에 바로 글자가 찍히네요 ㅋㅋ",
    "지출 내역을 적자마자 AI가 상점, 금액, 날짜를 한 번에 분류해 보여줍니다.",
    "AI가 세 장면짜리 수직 애니메이션 영상을 혼자서 만듭니다.",
    "영수증을 한 번에 정리해 줍니다.",
    "차트 이미지를 직접 만들지 않아도 데이터만 올리면 영상이 완성됩니다.",
    "와, 편집 대신 자료만 넣으면 보고서가 뚝딱 나옵니다 ㅋㅋ",
    "10년 만기 국채 수익률 데이터를 넣으니 영상에 똑같은 수치가 나타납니다.",
    "AI가 차트 수치를 하나도 틀리지 않고 영상에 그대로 읽어 줍니다.",
  ])
    assert.equal(weakLead(line), true, line);
  for (const line of [
    "손으로 그림자를 옮겼더니 사진 속 해도 움직이네요.",
    "한 장만 찍었는데 문 뒤에 있던 강아지까지 나왔습니다.",
    "그림 한 장만 올렸더니 종이 밖으로 도망간 강아지가 돌아오네요.",
  ])
    assert.equal(weakLead(line), false, line);
  assert(
    discoverySignal({ description: "AI lets people use eye gaze to control video" }) >
      discoverySignal({ description: "AI meeting notes" }),
  );
});
test("a repeated first clause cannot hide behind a longer explanation", () => {
  assert.ok(
    echoesLead(
      "차트 이미지를 직접 만들지 않아도 데이터만 올리면 영상이 완성됩니다.",
      "차트 이미지를 직접 만들지 않아도 데이터 파일만 올리면 AI가 입력한 수치와 레이블을 영상에 정확히 반영해 줍니다.",
    ),
  );
});
const now = Date.parse(date) + 20000;
const repo = "example/reader";
const sample = { full_name: repo, created_at: date, description: "Try it", license: { spdx_id: "MIT" } };
test("vision retries format issues once and preserves sample disclosure without retrying refusals", async () => {
  const good = {
    news: true,
    audience: true,
    changesUse: true,
    angle: "gesture",
    expected: "손글씨는 종이에 그대로 남을 겁니다.",
    difference: "글씨를 지우자 문서에서도 사라집니다.",
    safe: true,
    evidenceFrame: 1,
    question: "어떤 낱말을 읽을 수 있나요?",
    payoff: "첫 줄부터 끝까지 한 번에 읽습니다.",
    sample: false,
    title: "한국어 인식",
    change: "AI가 손글씨를 바로 읽습니다.",
    facts: ["손글씨를 읽습니다.", "한 줄씩 출력합니다."],
    frames: [{ original: "Text", ko: "손글씨 인식" }],
  };
  for (const kind of ["format", "unsafe", "audience", "invalid", "ordinary", "identical"]) {
    let calls = 0;
    const run = () =>
      inspectDemo(
        { name: repo, context: "" },
        { frames: [{ at: 1, image: "" }] },
        "mock",
        async (url, init) => {
          calls++;
          if (calls === 2) assert.match(JSON.parse(init.body).messages[0].content, /question/);
          const body =
            kind === "format" && calls === 2
              ? good
              : {
                  ...good,
                  angle: kind === "ordinary" ? "ordinary" : good.angle,
                  difference: kind === "identical" ? good.expected : good.difference,
                  question: "?",
                  sample: true,
                  safe: kind !== "unsafe",
                  audience: kind !== "audience",
                };
          return Response.json({
            choices: [{ finish_reason: "stop", message: { content: JSON.stringify(body) } }],
          });
        },
      );
    if (kind === "format") assert.equal((await run()).sample, true);
    else await assert.rejects(run);
    assert.equal(calls, ["format", "invalid"].includes(kind) ? 2 : 1);
  }
});
const doc =
  "AI can translate a scanned document into speech. [demo](docs/demo.mp4)\n[transcript](docs/demo.en.vtt)";
const license =
  "MIT License\nCopyright 2026 Example\nassociated documentation files\nuse, copy, modify, merge, publish, distribute\nTHE SOFTWARE IS PROVIDED";
test("creator evidence can qualify a new app with a terse description, not a plan or a repost", () => {
  const r = fromCreator(sample, doc, now);
  assert.equal(r.creatorDemo, true);
  assert.equal(r.name, repo);
  for (const prefix of ["## Roadmap", "## 향후 계획", "## 后续计划"])
    assert.equal(fromCreator(sample, prefix + "\n" + doc, now), undefined);
  assert.equal(fromCreator(sample, doc, now + 73 * 3600000), undefined);
  assert.equal(fromCreator({ ...sample, fork: true }, doc, now), undefined);
  assert.equal(fromCreator(sample, doc + " Includes a licensed soundtrack", now), undefined);
  assert.equal(fromCreator(sample, doc + " security assessment", now), undefined);
});
test("absolute links are only repinned for the actual maker, companion captions must match", () => {
  assert.equal(
    selectMedia("[demo](https://github.com/example/reader/blob/main/docs/demo.mp4)", repo),
    "docs/demo.mp4",
  );
  for (const src of [
    "https://github.com/another/reader/blob/main/docs/demo.mp4",
    "../demo.mp4",
    "vendor/demo.mp4",
    "reference-videos/demo.mp4",
    "https://cdn.invalid/demo.mp4",
  ])
    assert.equal(selectMedia("[demo](" + src + ")", repo), undefined);
  assert.equal(captionTrack(doc, "docs/demo.mp4"), "docs/demo.en.vtt");
  assert.equal(captionTrack(doc, "docs/other.mp4"), undefined);
  assert.throws(() => licenseCheck("demo.mp4", license, "MIT does not cover recordings"), /rights/);
});
test("first party demos include related files, prefer captions and cannot cross the owner's boundary", () => {
  const markdown = [
    "[camera](docs/videos/front.mp4?raw=1)",
    "[view](demo-silent.mp4)",
    "[voice](https://raw.githubusercontent.com/example/reader/main/videos/hand-spoken.webm)",
    "[long](https://github.com/example/reader/blob/main/demo-long.mp4)",
    "[track](demo-long.en.vtt)",
    "<video src='./docs/videos/front.mp4'>",
  ].join("\n");
  assert.deepEqual(mediaChoices(markdown, repo), [
    "demo-long.mp4",
    "videos/hand-spoken.webm",
    "docs/videos/front.mp4",
  ]);
  for (const url of [
    "https://github.com/example/reader/blob/other/videos/view.mp4",
    "../videos/ok.mp4",
    "docs/videos/../demo.mp4",
    "//vendor/demo.mp4",
    "https://evil.com/videos/ok.mp4",
    "videos/fixture.mp4",
    "videos/stock-footage.mp4",
    "videos/dance.mp4?url=https://else",
  ]) {
    assert.deepEqual(mediaChoices("[see](" + url + ")", repo), []);
  }
});
test("fallback checks the sibling history and its own notices at the same revision", async () => {
  const sha = "a".repeat(40);
  const r = {
    name: repo,
    description: "AI can translate a scanned document into speech",
    license: "MIT",
    publishedAt: date,
  };
  const links = "[first](docs/demo.mp4) [second](videos/hand.mp4)";
  const commits = [];
  const get = (parent) => async (url) => {
    if (url.includes("commits/HEAD")) return Response.json({ sha, commit: { committer: { date } } });
    if (url.includes("commits?path=")) {
      commits.push(new URL(url).searchParams.get("path"));
      return Response.json([{ commit: { committer: { date }, author: { date } } }]);
    }
    assert.ok(url.includes("/" + sha + "/"));
    return new Response(
      url.endsWith("/LICENSE")
        ? license
        : url.endsWith("videos/README.md")
          ? parent
          : url.endsWith("docs/README.md")
            ? "Demo recordings"
            : links,
    );
  };
  const first = await originalFor(r, now, get("[original](hand.en.vtt)"));
  assert.equal(first.path, "docs/demo.mp4");
  const second = await first.nextMovie();
  assert.equal(second.track, "videos/hand.en.vtt");
  assert.equal(second.source, first.root + "videos/hand.mp4");
  assert.deepEqual(commits, ["docs/demo.mp4", "videos/hand.mp4"]);
  await assert.rejects((await originalFor(r, now, get("code only"))).nextMovie(), /rights/);
  await assert.rejects(
    originalFor({ ...r, demoOnly: true, demoPath: "unrelated.mp4" }, now, get("")),
    /no official demo/,
  );
});
test("freshness for older apps is tied to first addition of the clip, never a later edit", async () => {
  const stamp = { date };
  const revision = { commit: { author: stamp, committer: stamp } };
  const get = (history) => async (url) => {
    if (url.includes("/search/commits"))
      return Response.json({
        items: [
          {
            repository: { full_name: repo, private: false },
            commit: { committer: stamp, message: "new demo" },
          },
        ],
      });
    if (url.endsWith("README.md")) return new Response(doc);
    if (url.endsWith("LICENSE")) return new Response(license);
    return Response.json(history);
  };
  const items = await newDemonstrations(now, [], get([revision]));
  assert.equal(items.length, 1);
  assert.equal(items[0].demoOnly, true);
  assert.deepEqual(await newDemonstrations(now, [], get([revision, revision])), []);
  assert.deepEqual(
    await newDemonstrations(now, [], get([{ commit: { author: { date: "2024-01-01" }, committer: stamp } }])),
    [],
  );
});
test("the editor receives the failed sentence and number without weakening evidence checks", () => {
  const story = {
    change: "AI가 계산서를 정리합니다.",
    facts: [{ text: "AI parses a receipt", source: "https://example.org/demo" }],
  };
  const proposal = {
    eligible: true,
    hooks: [{ angle: "surprise", text: "AI가 구겨진 영수증까지 읽어내네요.", evidence: 1 }],
    body: [{ text: "AI에 42장을 한 번에 넣었습니다.", evidence: 1, opinion: false }],
    reply: [],
  };
  let issue;
  assert.equal(
    assemble(story, proposal, [], (message) => {
      issue = message;
    }),
    null,
  );
  assert.match(issue, /body\[0\].*42/);
  assert.equal(assemble(story, proposal), null);
});
test("avoid echoing the hook with new punctuation or a different ending", () => {
  assert(
    echoesLead(
      "15개 우편물을 한 번에 처리합니다.",
      "메일 AI에서 15개 우편물을 확인합니다. 첨부 파일도 읽습니다.",
    ),
  );
  assert(echoesLead("음성이 곧장 화면에 뜹니다.", "AI가 음성을 글로 받아 적는 장면이 공개됐습니다."));
  assert(echoesLead("와.. 한마디에 회의록이 사진으로 바뀝니다!", "한마디에 회의록이 사진으로 바뀝니다."));
  assert(!echoesLead("한마디에 회의록이 사진으로 바뀝니다!", "Gemini에 마인드맵을 그려 달라고 했는데요."));
});
const a = { start: 0, end: 1, original: "click" };
const b = { start: 1, end: 2, original: "your document" };
const srt = "1\n00:00:00,000 --> 00:00:01,000\nclick\n\n2\n00:00:01,000 --> 00:00:02,000\nyour document";
test("SRT and VTT cross-check against timed speech, reject conflicting or overlapping tracks", () => {
  assert.deepEqual(parseTrack(srt, 2), [a, b]);
  assert.deepEqual(parseTrack("WEBVTT\n\n" + srt.replaceAll(",", "."), 2), [a, b]);
  assert.deepEqual(alignTrack([a, b], [a, b]), [a, b]);
  assert.throws(() => alignTrack([a, b], [{ ...a, original: "unrelated" }]), /alignment/);
  assert.throws(() => parseTrack(srt.replace("01,000 -->", "00,500 -->"), 2), /alignment/);
  assert.throws(() => parseTrack(srt.replace("click", "[music]"), 2), /audio rights/);
});
test("reflow uses word times only when the transcript matches and never spans a pause", () => {
  const words = "a b c d e f".split(" ").map((word, start) => ({ start, end: start + 1, word }));
  const x = { start: 0, end: 6, original: "a b c d e f" };
  assert.deepEqual(
    splitSpeech([x], words).map((c) => c.end),
    [3, 6],
  );
  assert.deepEqual(splitSpeech([x], words.slice(0, 4)), [x]);
  assert.deepEqual(speechUnits([a, b]), [{ start: 0, end: 2, original: "click your document" }]);
  assert.equal(speechUnits([a, { ...b, start: 1.8 }]).length, 2);
});
test("translation cannot skip, duplicate, move or insert a cue", () => {
  const row = { startIndex: 0, endIndex: 0, ko: "누르세요" };
  const translate = (rows) => translatedCues([a, b], { consistent: true, music: false, rows });
  for (const rows of [[row], [row, row], [{ ...row, startIndex: 1, endIndex: 1 }], [{ ...row, endIndex: 2 }]])
    assert.throws(() => translate(rows), /alignment/);
  assert(!validSubtitle({ ...a, ko: "앞".repeat(25) }));
  assert(!validSubtitle({ ...a, ko: "<b>안녕</b>" }));
  assert(!validSubtitle({ ...a, ko: "잘 돼. 좋" }));
  assert(!validSubtitle({ ...a, ko: "잘 됐어." }));
  assert.throws(() => translatedCues([a], { consistent: false, rows: [row] }), /language mismatch/);
});
test("ignore encoder padding entirely beyond the video but keep the speech confidence gate inside it", async () => {
  const recognize = (start) =>
    captions(
      Buffer.from("audio"),
      60,
      "test",
      async () =>
        Response.json({
          segments: [
            { start: 0, end: 1, text: "hello" },
            { start, end: 60.06, no_speech_prob: 0.9, text: "noise" },
          ],
          words: [],
        }),
      [],
      { translateTimed: async ({ lines }) => lines },
    );
  assert.equal((await recognize(60)).length, 1);
  await assert.rejects(recognize(59.99), /uncertain speech/);
});
test("too long translations get exact lines to fix and go through the same gate again", async () => {
  let n = 0;
  const output = await translateAligned(
    { lines: [a], notes: "", project: repo },
    "test",
    async (url, { body }) => {
      const data = JSON.parse(JSON.parse(body).messages[1].content);
      if (n++) assert.equal(data.fix[0].i, 0);
      const rows = [{ startIndex: 0, endIndex: 0, ko: n === 1 ? "길".repeat(40) : "누르세요" }];
      const dataOut =
        n === 1 ? { rows } : { corrections: { s0: ["이것을 눌러보시면 됩니다.", "됐어요. 좋", "누르세요"] } };
      return Response.json({
        choices: [{ message: { content: JSON.stringify({ consistent: true, music: false, ...dataOut }) } }],
      });
    },
  );
  assert.deepEqual(output, [{ ...a, ko: "누르세요" }]);
  assert.equal(n, 2);
});
test("long video excerpt includes the evidence and complete captions", () => {
  const cues = Array.from({ length: 80 }, (_, i) => ({ start: i * 2, end: i * 2 + 2 }));
  const r = excerptAround(cues, 150, 160);
  assert(r.start <= 150 && r.end > 150 && r.end - r.start <= 100);
  assert.equal(cues[r.i].start, r.start);
  assert.equal(cues[r.j].end, r.end);
  assert.throws(() => excerptAround([a], 150, 160), /alignment/);
});
test("clips stop on a complete spoken sentence even when the final cue fits", () => {
  const lines = Array.from({ length: 16 }, (_, i) => ({
    start: i * 10,
    end: i * 10 + 10,
    original: "Done.",
    ko: "다 했어요.",
  }));
  lines[9].original = "starting from";
  lines[8].ko = "입력한 다음에는";
  assert.deepEqual(excerptAround(lines, 4, 160), { start: 0, end: 80, i: 0, j: 7 });
  assert.throws(
    () =>
      excerptAround(
        lines.map((c) => ({ ...c, ko: "확인한 뒤" })),
        4,
        160,
      ),
    /alignment/,
  );
});
test("a translator cannot invent a won amount when the speaker gives only a number", () => {
  const cue = { start: 0, end: 3, original: "spent fifty", ko: "50원 썼어요." };
  assert.equal(validSubtitle(cue), false);
  assert.equal(validSubtitle({ ...cue, original: "spent 50 KRW" }), true);
  assert.equal(validSubtitle({ ...cue, ko: "50을 썼어요." }), true);
});
