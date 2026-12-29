import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { BROLL_AMBIENCE, brollAllPages, brollExcludeReason, brollTagText, rankBrollClips, restingOrigins } from "../lib/broll.ts";

const tags = (over = {}) => ({ summary: "밤 물가 난간을 따라 걷는 뒷모습", place: "물가", action: "걷기", time: "밤", mood: "차분함", people: "뒷모습",
  otherFaces: false, sign: false, plate: false, screen: false, shaky: false, ...over });

test("B-roll: what the canon keeps off screen is 빼 둠 with its reason", () => {
  assert.equal(brollExcludeReason(tags()), "");
  assert.equal(brollExcludeReason(tags({ people: "얼굴 정면" })), "얼굴 정면");
  // 대표 2026-12-07: a group seen together, or a small face, may show; only one face in focus goes (clips tagged with faceFocus)
  assert.equal(brollExcludeReason(tags({ people: "얼굴 정면", otherFaces: true, faceFocus: false })), "", "a meeting or lecture seen whole is fine");
  assert.equal(brollExcludeReason(tags({ people: "옆모습", faceFocus: true })), "한 사람 얼굴 클로즈업");
  assert.equal(brollExcludeReason(tags({ otherFaces: true, plate: true })), "다른 사람 얼굴 · 번호판");
  assert.equal(brollExcludeReason(tags({ people: "옆모습" })), "옆모습 얼굴", "a face from the side goes too, anywhere (대표 2026-11-30 「옆모습도 그냥 빼는게 나을 듯」)");
  assert.equal(brollExcludeReason(tags({ graphic: true })), "실사 아님(슬라이드 · 화면)", "slides and screen recordings are not B-roll (대표 2026-11-29)");
  assert.equal(brollExcludeReason(tags(), { w: 848, h: 464 }), "화질 낮음", "a short side under 720 is too blurry (대표 2026-11-29)");
  assert.equal(brollExcludeReason(tags(), { w: 720, h: 1280 }), "", "720p portrait is fine");
  assert.equal(brollExcludeReason(tags({ place: "강연장", people: "뒷모습" })), "", "a talk seen from behind is fine");
  assert.equal(brollExcludeReason(tags({ people: "손·몸 일부" })), "", "hands are fine");
  assert.equal(brollExcludeReason(tags({ sign: true, screen: true })), "간판 · 상호 · 민감한 화면 · 글씨", "a screen, board or paper whose readable content is sensitive (대표 2026-11-30)");
  // shaky is a tag the search can read, not a reason to keep it off screen
  assert.equal(brollExcludeReason(tags({ shaky: true })), "");
  assert.equal(brollTagText(tags({ shaky: true })), "밤 물가 난간을 따라 걷는 뒷모습 · 물가 · 걷기 · 밤 · 차분함 · 뒷모습 · 흔들림");
});

test("B-roll: search goes by 촬영본 — resting shoots hidden, fresh first, at most three per shoot, skip fills a shoot at two", () => {
  const row = (id, tag_text, used = [], w = 1920, h = 1080) => ({ id, tag_text, used, width: w, height: h, start_s: 0, end_s: 5.04 });
  const use = (n, day) => [{ runId: `r${n}`, at: `2026-11-${String(day).padStart(2, "0")}T00:00:00Z` }];
  const rows = [
    row("000000000001-001", "카페 창가에 앉은 손 · 카페 · 앉아 있음 · 낮"),
    row("000000000002-001", "밤 물가를 걷는 뒷모습 · 물가 · 걷기 · 밤", [], 720, 1280),
    row("000000000003-001", "밤 물가를 걷는 뒷모습 · 물가 · 걷기 · 밤"),
    row("000000000004-001", "밤 물가 난간 · 물가 · 풍경만 · 밤", use(7, 28)),
    row("000000000004-002", "밤 물가 걷기 · 물가 · 걷기 · 밤"),
    row("000000000005-001", "밤 물가 벤치 · 물가 · 앉아 있음 · 밤", use(1, 1)),
    ...[2, 3, 4, 5, 6].map((n) => row(`00000000009${n}-001`, "x", use(n, n + 5))),
    ...[1, 2, 3, 4].map((n) => row(`000000000008-00${n}`, "밤 물가 걷기 · 물가 · 걷기 · 밤")),
  ];
  const got = rankBrollClips(rows, "밤에 물가를 걷기");
  const ids = got.map((c) => c.id);
  assert.ok(!ids.some((id) => id.startsWith("000000000004")), "a piece of a shoot used in the last five videos is hidden, even an unused piece");
  assert.ok(ids.includes("000000000005-001"), "r1 is six videos back: its shoot is rested and comes back");
  assert.equal(got.find((c) => c.id === "000000000005-001").fresh, false);
  assert.ok(ids.indexOf("000000000003-001") < ids.indexOf("000000000005-001"), "fresh before used, at the same words");
  assert.equal(ids.filter((id) => id.startsWith("000000000008")).length, 3, "one shoot fills at most three places");
  assert.equal(got.find((c) => c.id === "000000000002-001").portrait, true);
  assert.equal(got[0].seconds, 5);
  const skipTwo = rankBrollClips(rows, "밤 물가 걷기", { skip: ["000000000008-001", "000000000008-002"] }).map((c) => c.id);
  assert.ok(!skipTwo.some((id) => id.startsWith("000000000008")), "two scenes of a shoot on the storyboard: the shoot is full");
  assert.ok(rankBrollClips(rows, "밤 물가 걷기", { skip: ["000000000008-001"] }).some((c) => c.id.startsWith("000000000008")), "one scene: one more may come");
  assert.equal(rankBrollClips(rows, "잔디밭").length, 0);
  assert.deepEqual([...restingOrigins(rows, "r7")].sort(), ["000000000092", "000000000093", "000000000094", "000000000095", "000000000096"], "a plan made again does not rest on itself");
  // 2편 2026-12-12: a new run from an edited 원고 is the same video — its earlier run neither rests its clips nor takes one of the five places.
  const v = (run, video, day) => ({ runId: run, video, at: `2026-12-${String(day).padStart(2, "0")}T00:00:00Z` });
  const byVideo = [
    row("00000000a001-001", "x", [v("old2", "p2", 12)]),
    ...[1, 3, 4, 5, 6].map((n) => row(`00000000a00${n + 1}-001`, "x", [v(`run${n}`, `p${n}`, n)])),
    row("00000000a009-001", "x", [v("old2b", "p2", 11)]),
  ];
  assert.ok(!restingOrigins(byVideo, "p2").has("00000000a001"), "the video's own earlier run does not rest its clips");
  assert.equal(restingOrigins(byVideo, "p2").size, 5, "the other five videos rest");
  assert.equal(restingOrigins(byVideo).size, 6, "two runs of one video take one place: p2 plus four others, p1 back");
  assert.ok(!restingOrigins(byVideo).has("00000000a002"), "the sixth video back (p1) comes back");
  assert.ok(restingOrigins([row("00000000b001-001", "x", [{ runId: "r9", at: "2026-12-01T00:00:00Z" }])]).has("00000000b001"), "an old use without a video counts by its run");
  const clipsSrc = readFileSync(new URL("../lib/server/broll-clips.ts", import.meta.url), "utf8");
  assert.match(clipsSrc, /from\("os_records"\)\.select\("id,parent_id"\)/, "a run's video is its record's parent");
  assert.match(readFileSync(new URL("../lib/server/broll-storyboard-job.ts", import.meta.url), "utf8"), /restingOrigins\(await usableBrollRows\(\), except\)/);
});

test("B-roll import: a group or a small face may go to the OS, one face in focus or an unread clip stays (대표 2026-12-07)", () => {
  const src = readFileSync(new URL("../tools/broll/import.py", import.meta.url), "utf8");
  assert.match(src, /return r\.get\("faces", -1\) == 0 or \(r\.get\("faces", -1\) > 0 and r\.get\("face_max", 1\.0\) < FACE_FOCUS\)/);
  assert.match(src, /todo = \[r for r in rows if r\["id"\] not in sent and sendable\(r\)\]/);
  assert.match(readFileSync(new URL("../tools/broll/faces.swift", import.meta.url), "utf8"), /boundingBox\.height/);
});

test("B-roll: clip rows reach the table only through the server; staff read it", () => {
  const sql = readFileSync(new URL("../supabase/migrations/20261129150000_broll_clips.sql", import.meta.url), "utf8");
  assert.match(sql, /for select to authenticated using \(public\.os_is_staff\(\)\)/);
  assert.doesNotMatch(sql, /grant (insert|update|delete)/i);
  assert.doesNotMatch(sql, /drop table|alter table public\.os_broll_clips drop/i);
});

test("B-roll 기획표: phrases become seconds, clips become file + start, and what would not work goes back", async () => {
  const { checkBroll, brollClipIds } = await import("../lib/broll-storyboard.ts");
  // one word per second: 그때는 몰랐어요 축하하는 마음도 속 쓰린 마음도 둘 다 진짜였어요 그래서 오늘은
  const words = "그때는 몰랐어요 축하하는 마음도 속 쓰린 마음도 둘 다 진짜였어요 그래서 오늘은 그 이야기를 해요".split(" ").map((w, i) => [i, i + 1, w]);
  const clip = (file, start, end, place, excluded = false) => ({ file, start, end, place, excluded, reason: excluded ? "얼굴 정면" : "" });
  const clips = new Map([["aaaaaaaaaaaa-001", clip("a.mov", 10, 16, "물가")], ["bbbbbbbbbbbb-001", clip("b.mov", 0, 8, "카페")],
    ["cccccccccccc-001", clip("c.mov", 2, 3, "길")], ["dddddddddddd-001", clip("d.mov", 0, 9, "물가", true)]]);
  const good = { scenes: [{ at: "그때는", black: "1. 그때는 몰랐던 것" }, { at: "축하하는", clip: "aaaaaaaaaaaa-001", in: 0.5 }, { at: "둘 다", clip: "bbbbbbbbbbbb-001" }],
    hand: [{ at: "진짜였어요", text: "둘 다 진짜였어요" }] };
  const ok = checkBroll(good, { words, durationSeconds: 15, clips });
  assert.deepEqual(ok.issues, []);
  assert.deepEqual(ok.story.scenes.map((s) => [s.from, s.to, s.clip ?? s.black, s.in ?? null]),
    [[0, 2, "1. 그때는 몰랐던 것", null], [2, 7, "a.mov", 10.5], [7, 15, "b.mov", 0]]);
  assert.deepEqual(ok.story.hand, [{ from: 9, to: 13, at: "진짜였어요", text: "둘 다 진짜였어요" }]);
  assert.deepEqual(brollClipIds(good), ["aaaaaaaaaaaa-001", "aaaaaaaaaaaa-002", "aaaaaaaaaaaa-003", "aaaaaaaaaaaa-004", "bbbbbbbbbbbb-001", "bbbbbbbbbbbb-002", "bbbbbbbbbbbb-003", "bbbbbbbbbbbb-004"]);

  const bad = { scenes: [{ at: "그때는", clip: "dddddddddddd-001" }, { at: "축하하는", clip: "cccccccccccc-001" }, { at: "둘 다", clip: "zzzzzzzzzzzz-001" }, { at: "그래서", clip: "dddddddddddd-001" }],
    hand: [{ at: "몰랐어요", text: "이 손글씨 문장은 스물두 글자를 훌쩍 넘어 버려요" }] };
  const no = checkBroll(bad, { words, durationSeconds: 15, clips });
  assert.equal(no.story, null);
  const text = no.issues.join("\n");
  assert.match(text, /\[장면 1\] dddddddddddd-001는 빼 둔 클립이에요\(얼굴 정면\)/);
  assert.match(text, /\[장면 2\] cccccccccccc-001는 이어지는 조각까지 1초라 5초 장면을 못 채워요/);
  assert.match(text, /\[장면 3\] 창고에 없는 클립: zzzzzzzzzzzz-001/);
  assert.match(text, /\[장면 4\] dddddddddddd-001는 1번 장면에서 이미 썼어요/);
  assert.match(text, /\[손글씨 1\] 손글씨 문장은 1~22자로/);

  const places = { scenes: [{ at: "그때는", clip: "aaaaaaaaaaaa-001" }, { at: "축하하는", clip: "eeeeeeeeeeee-001" }, { at: "둘 다", clip: "ffffffffffff-001" }] };
  const same = new Map([["aaaaaaaaaaaa-001", clip("a.mov", 0, 9, "물가")], ["eeeeeeeeeeee-001", clip("e.mov", 0, 9, "물가")], ["ffffffffffff-001", clip("f.mov", 0, 9, "물가")]]);
  assert.match(checkBroll(places, { words, durationSeconds: 15, clips: same }).issues.join("\n"), /같은 장소\(물가\)가 세 번 이어져요/);

  // 대표 2026-12-07: one 촬영본 in two scenes at most; a 촬영본 resting from the last videos is sent back
  const shoot = new Map(["001", "005", "009"].map((n, i) => [`gggggggggggg-${n}`, clip("g.mov", i * 20, i * 20 + 9, ["물가", "카페", "길"][i])]));
  const thrice = { scenes: [{ at: "그때는", clip: "gggggggggggg-001" }, { at: "축하하는", clip: "gggggggggggg-005" }, { at: "둘 다", clip: "gggggggggggg-009" }] };
  const t = checkBroll(thrice, { words, durationSeconds: 15, clips: shoot }).issues.join("\n");
  assert.match(t, /\[장면 3\] 촬영본 gggggggggggg을 3번째 써요/);
  assert.doesNotMatch(t, /\[장면 2\]/);
  assert.match(checkBroll(good, { words, durationSeconds: 15, clips, resting: new Set(["bbbbbbbbbbbb"]) }).issues.join("\n"), /\[장면 3\] bbbbbbbbbbbb-001의 촬영본은 최근 5편 안에 썼어요/);
});

test("B-roll 기획표: a scene longer than its piece runs on into the next pieces of the same file, never past a missing, kept-out or used one", async () => {
  const { checkBroll } = await import("../lib/broll-storyboard.ts");
  const words = Array.from({ length: 40 }, (_, i) => [i, i + 1, `말${i}`]);
  const piece = (start, end, more = {}) => ({ file: "x.mov", start, end, place: "길", excluded: false, reason: "", tagged: true, ...more });
  const clips = new Map([["xxxxxxxxxxxx-001", piece(0, 5)], ["xxxxxxxxxxxx-002", piece(5, 10)], ["xxxxxxxxxxxx-003", piece(10, 15)],
    ["yyyyyyyyyyyy-001", piece(0, 5, { file: "y.mov" })], ["yyyyyyyyyyyy-002", piece(5, 10, { file: "y.mov", excluded: true, reason: "간판" })]]);
  const board = (a, b) => ({ scenes: [{ at: "말0", clip: a }, { at: "말14", black: "" }, { at: "말20", clip: b }] });
  const ok = checkBroll(board("xxxxxxxxxxxx-001", "yyyyyyyyyyyy-001"), { words, durationSeconds: 24, clips });
  assert.deepEqual(ok.issues, []);
  assert.deepEqual(ok.story.scenes[0], { from: 0, to: 14, at: "말0", id: "xxxxxxxxxxxx-001", clip: "x.mov", in: 0, place: "길" });
  const kept = checkBroll({ scenes: [{ at: "말0", clip: "yyyyyyyyyyyy-001" }, { at: "말8", black: "" }] }, { words, durationSeconds: 12, clips });
  assert.match(kept.issues.join("\n"), /yyyyyyyyyyyy-001는 이어지는 조각까지 5초라 8초 장면을/);
  const reused = checkBroll(board("xxxxxxxxxxxx-001", "xxxxxxxxxxxx-003"), { words, durationSeconds: 24, clips });
  assert.match(reused.issues.join("\n"), /\[장면 3\] xxxxxxxxxxxx-003는 1번 장면에서 이미 썼어요/);
});

test("B-roll: stage 1's subtitles become [start, end, text] with ASS tags dropped", async () => {
  const { brollSubtitles } = await import("../lib/broll-storyboard.ts");
  const ass = ["[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    "Dialogue: 0,0:00:01.20,0:00:03.05,Default,,0,0,0,,{\\fad(100,100)}그때는 몰랐어요",
    "Dialogue: 0,0:01:02.00,0:01:04.50,Default,,0,0,0,,축하하는 마음도\\N속 쓰린 마음도",
    "Dialogue: 0,0:01:05.00,0:01:05.00,Default,,0,0,0,,빈 줄"].join("\n");
  assert.deepEqual(brollSubtitles(ass), [[1.2, 3.05, "그때는 몰랐어요"], [62, 64.5, "축하하는 마음도\n속 쓰린 마음도"]]);
});

test("B-roll tagging: a batch cut off at the token limit is retried clip by clip and can never block the queue", () => {
  const src = readFileSync(new URL("../lib/server/broll-clips.ts", import.meta.url), "utf8");
  assert.match(src, /maxTokens: 600 \* ids\.length \+ 400/);
  assert.match(src, /reason\.code === "CLAUDE_OUTPUT_TRUNCATED"/, "only a cut-off answer (or broken JSON) splits; an outage still fails the call");
  assert.match(src, /exclude_reason: "AI 태그 실패", tagged_at: at/, "a clip that still cannot be described leaves the untagged queue");
  assert.match(src, /Promise\.allSettled\(batches\.map/, "one failing batch keeps the others' saves");
});

test("B-roll tagging keeps a person's 빼 둠: tagging a clip someone already kept out never brings it back", () => {
  const src = readFileSync(new URL("../lib/server/broll-clips.ts", import.meta.url), "utf8");
  assert.match(src, /select\("id,thumb_path,width,height,excluded,exclude_reason"\)\.is\("tagged_at", null\)/);
  assert.match(src, /excluded && exclude_reason\?\.endsWith\(" 빼 둠"\) \? exclude_reason : brollExcludeReason/);
  assert.match(src, /exclude_reason: excluded \? `\$\{who\} 빼 둠`/, "the person's reason is the one the tagging check recognises");
});

test("B-roll stock footage: Pixabay and Mixkit next to Pexels; Mixkit only under its Free License and only landscape; keys never printed", () => {
  const src = readFileSync(new URL("../tools/broll/stock.py", import.meta.url), "utf8");
  assert.match(src, /SOURCES = \{"pixabay": pixabay, "pexels": pexels, "mixkit": mixkit\}/);
  assert.match(src, /endswith\("#videoFree"\)/);
  assert.match(src, /ok = \[f for f in files if f\[1\] >= 1080 and f\[0\] >= f\[1\]/);
  assert.doesNotMatch(src, /print\([^)]*\bk\b[^)]*\)/);
});

test("B-roll green screen (대표 2026-12-08): stock clips titled or tagged green screen / chroma are skipped before download; the tagger calls chroma-key footage graphic", async () => {
  const { spawnSync } = await import("node:child_process");
  const script = `
import sys; sys.path.insert(0, "tools/broll"); import stock
hit = ["https://www.pexels.com/video/woman-talking-on-green-screen-1234/", "greenscreen, phone, mockup", "Chroma key monitor", "green_screen laptop"]
miss = ["night, city, green, trees", "https://www.pexels.com/video/green-field-at-sunset-55/", "screen, laptop, typing"]
print([bool(stock.CHROMA.search(t)) for t in hit + miss])`;
  const run = spawnSync(process.env.MINDMAP_PYTHON || "python3", ["-c", script], { encoding: "utf8" });
  assert.equal(run.stdout.trim(), "[True, True, True, True, False, False, False]", run.stderr);
  const src = readFileSync(new URL("../tools/broll/stock.py", import.meta.url), "utf8");
  assert.match(src, /if CHROMA\.search\(v\.get\("words", ""\)\): print\(f"건너뜀 \{v\['id'\]\}: 초록 화면"\); continue\n\s+w, h, link = v\["file"\]/, "checked before the download starts");
  assert.match(readFileSync(new URL("../lib/server/broll-clips.ts", import.meta.url), "utf8"), /- graphic: [^\n]*크로마키 촬영본도 true — 배경 전체가 초록 · 파란 단색이거나, 휴대폰 · 모니터 · 노트북 화면 부분만/);
});

test("B-roll storyboard saves: the ③ summary of a broll storyboard never reads a scene type (B-roll scenes have none)", () => {
  const src = readFileSync(new URL("../lib/server/myin-run.ts", import.meta.url), "utf8");
  assert.match(src, /const drawn = storyboard\.renderer === "broll" \|\| storyboard\.renderer === "basic" \|\| storyboard\.renderer === "r16" \? \(\) => false/);
});

test("B-roll storyboard: black \"\" is a black screen with only the bottom subtitle; a card line still stops at 40 letters", async () => {
  const { checkBroll } = await import("../lib/broll-storyboard.ts");
  const words = [[0, 0.5, "그때는"], [0.5, 1, "몰랐어요"], [5, 5.5, "축하하는"], [5.5, 6, "마음도"], [10, 10.5, "둘"], [10.5, 11, "다"], [14, 14.5, "진짜였어요"]];
  const clips = new Map([["aaaaaaaaaaaa-001", { file: "a.mov", start: 0, end: 9, place: "물가", excluded: false, reason: "" }], ["bbbbbbbbbbbb-001", { file: "b.mov", start: 0, end: 9, place: "카페", excluded: false, reason: "" }]]);
  const ok = checkBroll({ scenes: [{ at: "그때는", clip: "aaaaaaaaaaaa-001" }, { at: "축하하는", black: "" }, { at: "둘 다", clip: "bbbbbbbbbbbb-001" }] }, { words, durationSeconds: 15, clips });
  assert.deepEqual(ok.issues, []);
  assert.equal(ok.story.scenes[1].black, "");
  const long = checkBroll({ scenes: [{ at: "그때는", clip: "aaaaaaaaaaaa-001" }, { at: "축하하는", black: "가".repeat(41) }, { at: "둘 다", clip: "bbbbbbbbbbbb-001" }] }, { words, durationSeconds: 15, clips });
  assert.match(long.issues.join("\n"), /40자까지예요/);
});

test("B-roll voice: calm and never 1.1× (owner 2026-11-30, sample S4 + longer sentence pauses)", () => {
  const worker = readFileSync(new URL("../tools/youtube-media-worker.mjs", import.meta.url), "utf8");
  const run = readFileSync(new URL("../lib/server/myin-run.ts", import.meta.url), "utf8");
  assert.match(worker, /broll: \{ VOICE_DIRECTION: "\[감정을 가라앉히고, 낮고 조용하게, 담담하게 혼잣말하듯\]", VOICE_TEMP: "0\.3", \.\.\.BROLL_PAUSES,/);
  assert.match(worker, /const BROLL_PAUSES = \{ SENT_GAP_MIN: "0\.8", VOICE_PARA_GAP: "0\.6" \};/);
  assert.match(worker, /: VOICE_STYLES\[style\]\?\.VOICE_TEMPO \?\? \(job\.renderer === "broll" \? "1" : job\.voiceTempo === D_TEMPO/, "a fresh B-roll voice is made at 1.0 (a 공통 음성 style at its own)");
  assert.match(worker, /const style = made \? voiceStyleOf\(voiceDir\) : jobVoiceStyle\(job\);/, "an existing voice keeps the style it was made in");
  assert.match(worker, /if \(style\) writeFileSync\(path\.join\(voiceDir, "voice_style\.txt"\), style\);/);
  assert.equal((worker.match(/if \(style\) Object\.assign\(speaker\.env, VOICE_STYLES\[style\]\);/g) ?? []).length, 3, "the voice, CTA lines and 「이 문장 다시」 takes speak in the same style");
  assert.match(run, /if \(run\.renderer === "broll"\) return "1";/);
  assert.match(run, /&& input\.renderer !== "broll" \? \{ voiceTempo: LONGFORM_TEMPO \}/);
});

test("B-roll matches the reference videos (measured 2026-11-30): calm reading pace, a dark quiet pad by default, a slightly richer grade", async () => {
  const { BROLL_CHARS_PER_MINUTE, checkScriptBody } = await import("../lib/youtube-script-check.ts");
  assert.equal(BROLL_CHARS_PER_MINUTE, 340);
  const para = "가".repeat(340 * 18);
  assert.deepEqual(checkScriptBody([para], 18, null, "", "broll").notes ?? [], [], "18 minutes of B-roll is 340 letters a minute");
  assert.match(checkScriptBody([para], 18, null, "", true).notes.join("\n"), /15% 넘게 다릅니다/, "the same text is too short for 풀링형 낭독 D");
  const worker = readFileSync(new URL("../tools/youtube-media-worker.mjs", import.meta.url), "utf8");
  assert.match(worker, /process\.env\.BROLL_MUSIC \|\| "bgm_alt_dreamscape\.mp3"/);
  const theme = JSON.parse(readFileSync(new URL("../tools/broll/theme.json", import.meta.url), "utf8"));
  assert.match(theme.look, /contrast=1\.1:saturation=0\.9/);
});

test("B-roll music plan: tracks change as the story turns — first from the start, later ones at their phrase, from the list, a minute apart", async () => {
  const { checkBroll } = await import("../lib/broll-storyboard.ts");
  const words = []; for (let i = 0; i < 200; i++) words.push([i, i + 0.8, `말${i}`]);
  const clip = (n) => `${String(n).padStart(12, "a")}-001`;
  const clips = new Map(Array.from({ length: 30 }, (_, n) => [clip(n), { file: `${n}.mov`, start: 0, end: 10, place: `p${n}`, excluded: false, reason: "" }]));
  const scenes = Array.from({ length: 25 }, (_, n) => ({ at: `말${n * 8}`, clip: clip(n) }));
  const ok = checkBroll({ scenes, music: [{ at: "", track: "bgm_alt_dreamscape.mp3" }, { at: "말120", track: "music_05_B_mid_ending_daydreamer.mp3" }] }, { words, durationSeconds: 200, clips });
  assert.deepEqual(ok.issues, []);
  assert.deepEqual(ok.story.music.map((m) => [m.from, m.track]), [[0, "bgm_alt_dreamscape.mp3"], [120, "music_05_B_mid_ending_daydreamer.mp3"]]);
  const bad = checkBroll({ scenes, music: [{ at: "", track: "bgm_alt_dreamscape.mp3" }, { at: "말30", track: "bgm_main.mp3" }, { at: "말150", track: "nope.mp3" }] }, { words, durationSeconds: 200, clips });
  assert.match(bad.issues.join("\n"), /60초 넘게 두고 바꿔요/);
  assert.match(bad.issues.join("\n"), /목록에 없는 곡: nope\.mp3/);
  const none = checkBroll({ scenes }, { words, durationSeconds: 200, clips });
  assert.deepEqual(none.story.music, [], "no plan: the render PC's default track for the whole video");
  const render = readFileSync(new URL("../tools/broll/render.py", import.meta.url), "utf8");
  assert.match(render, /def music_bed\(tracks, duration, lufs, gap=0\.4\)/);
  assert.match(render, /db = min\(30\.0, lufs - \(loudness\(f, length, start\) or -12\.5\)\)/, "each song is brought to one loudness over the part it plays");
  const theme = JSON.parse(readFileSync(new URL("../tools/broll/theme.json", import.meta.url), "utf8"));
  assert.match(render, /acompressor=threshold=\{c\['threshold'\]\}dB:ratio=\{c\['ratio'\]\}:attack=\{c\['attack'\]\}:release=\{c\['release'\]\}\" if c else \"\"/);
  assert.match(render, /music_bed\(tracks, float\(story\['duration'\]\), m\['lufs'\]\)\}\{comp\}\[mu\]/, "the song is held down before the voice ducks it");
  assert.deepEqual(theme.music, { lufs: -34.5, comp: { threshold: -36, ratio: 4, attack: 200, release: 1500 }, duck: { threshold: 0.03, ratio: 8, attack: 30, release: 1000 } },
    "owner 12-08 「뒤로갈수록 bgm이 너무 시끄러워서」: about 5 dB under the old fixed −17 dB, ducked deeper and held through short pauses");
  assert.match(readFileSync(new URL("../tools/youtube-media-worker.mjs", import.meta.url), "utf8"), /"--music-dir", path\.join\(myinPkg, "assets", "bgm"\)/);
});

test("B-roll renderer finds ffprobe when FFMPEG is a bundled build with none beside it (the render PCs' imageio-ffmpeg)", () => {
  const src = readFileSync(new URL("../tools/broll/render.py", import.meta.url), "utf8");
  assert.match(src, /FP = os\.environ\.get\("FFPROBE"\) or \(str\(_beside\) if _beside and _beside\.exists\(\) else shutil\.which\("ffprobe"\) or "\/opt\/homebrew\/bin\/ffprobe"\)/);
});

test("B-roll ③ draft: a run with its own renderer is never handed Logan's scene-picture (stills) job", () => {
  const src = readFileSync(new URL("../lib/server/myin-run.ts", import.meta.url), "utf8");
  assert.match(src, /if \(stills && !run\.layout && !run\.renderer && !run\.final && !run\.finals\?\.length\) return/);
  assert.match(src, /if \(input\.stills && !run\.layout && !run\.renderer && !run\.final/);
});

test("B-roll voice is its own Fish model (owner 2026-11-30, C1): id only from the B-roll PC's env, engine EQ off unless that env gives a chain, no B-roll voice without it", () => {
  const worker = readFileSync(new URL("../tools/youtube-media-worker.mjs", import.meta.url), "utf8");
  assert.match(worker, /const brollFishVoice = process\.env\.BROLL_FISH_VOICE_ID\?\.trim\(\) \?\? "";/);
  assert.match(worker, /const BROLL_MODEL = brollFishVoice \? \{ FISH_VOICE_ID: brollFishVoice, VOICE_REF: "1", VOICE_EQ: process\.env\.BROLL_VOICE_EQ\?\.trim\(\) \|\| "off" \} : \{\};/);
  assert.match(worker, /const brollVoiceClaim = brollRoot && brollFishVoice \? brollClaim : \{\};/);
});

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("B-roll 11-30 feedback: side faces and any screen or writing stay out; kept clips can be tagged again under the new rules", () => {
  const prompt = read("lib/server/broll-clips.ts");
  assert.match(prompt, /옆에서라도 얼굴\(눈 · 코 · 입 · 볼\)이 보이면 「옆모습」/);
  // 대표 11-30 later the same day: 「내용에서 민감한 정보가 있는 경우만 제외」 — a screen or board is fine unless what it shows is sensitive
  assert.match(prompt, /화이트보드 · 메모 · 노트 · 서류에서 민감한 정보가 읽히면 true/);
  assert.match(prompt, /읽히지 않을 만큼 작거나 흐린 글자, 일반 웹페이지 · 코드 · 그림 · 디자인 작업 화면, 꺼진 화면은 false/);
  assert.match(prompt, /reason \? reset\.eq\("excluded", true\)\.ilike\("exclude_reason", `%\$\{reason\.replace\(\/\[%_\]\/g, ""\)\}%`\)\.not\("exclude_reason", "ilike", "% 빼 둠"\)/, "a looser rule re-tags only the AI's exclusions for it, never a person's 빼 둠");
  // retag: only kept, tagged clips go back to untagged (a clip left out stays out; a person's 빼 둠 survives the new tags)
  assert.match(prompt, /update\(\{ tagged_at: null \}, \{ count: "exact" \}\)\.not\("tagged_at", "is", null\)/);
  assert.match(prompt, /: reset\.eq\("excluded", false\)\)/);
  assert.match(read("app/api/v1/content/youtube-automation/broll/route.ts"), /input\.action === "retag" \? await retagBrollClips\(input\.reason\)/);
  const imp = read("tools/broll/import.py");
  assert.match(imp, /if sys\.argv\[1\] == "--retag":/);
  assert.match(imp, /body = \{"action": "retag", \*\*\(\{"reason": sys\.argv\[2\]\} if len\(sys\.argv\) > 2 else \{\}\)\}/);
  assert.match(read("lib/server/broll-storyboard-job.ts"), /한 사람 얼굴이 크게 잡힌 클립\(여러 사람이 함께 잡힌 장면은 나옴\), 화면 · 화이트보드 · 메모에 민감한 정보/);
});

test("B-roll place sound and pen stroke (대표 2026-11-30): a scene may carry a listed place sound; the renderer levels each sound and puts a pen stroke under each handwritten line", async () => {
  const { checkBroll } = await import("../lib/broll-storyboard.ts");
  const words = [[0, 0.4, "밤늦게"], [0.4, 0.9, "집"], [0.9, 1.3, "앞에"], [3, 3.4, "차를"], [3.4, 3.9, "대고"], [6, 6.4, "한참"], [6.4, 7, "앉아"]];
  const clips = new Map([["aaaaaaaaaaaa-001", { file: "a.mp4", start: 0, end: 10, place: "차 안", excluded: false, reason: "" }]]);
  const board = (sound) => ({ scenes: [{ at: "밤늦게 집", black: "", sound: "amb_rain_window_1.mp3" }, { at: "차를 대고", clip: "aaaaaaaaaaaa-001", in: 0, ...(sound ? { sound } : {}) }] });
  const ok = checkBroll(board("amb_rain_window_1.mp3"), { words, durationSeconds: 7, clips });
  assert.deepEqual(ok.issues, []);
  assert.equal(ok.story.scenes[0].sound, "amb_rain_window_1.mp3");
  assert.equal(ok.story.scenes[1].sound, "amb_rain_window_1.mp3");
  assert.equal(checkBroll(board(), { words, durationSeconds: 7, clips }).story.scenes[1].sound, undefined, "no sound, no field");
  assert.match(checkBroll(board("rain.mp3"), { words, durationSeconds: 7, clips }).issues.join(" "), /\[장면 2\] 목록에 없는 장소 소리: rain\.mp3/);
  assert.ok(BROLL_AMBIENCE.every((s) => /^amb_[a-z_]+_\d\.mp3$/.test(s.file) && s.place));
  const render = read("tools/broll/render.py"), theme = JSON.parse(read("tools/broll/theme.json"));
  assert.match(render, /base, amb, pen = Path\(a\.music_dir\)\.parent, theme\["ambience"\], theme\["pen"\]/, "sounds sit next to the music in the engine package (assets/amb, assets/sfx)");
  assert.match(render, /if runs and runs\[-1\]\[2\] == f: runs\[-1\]\[1\] = sc\["to"\]/, "a run of the same sound is one bed");
  assert.match(render, /min\(30\.0, amb\["lufs"\] - level\)/, "each place sound is brought to one loudness (the package's run from −17 to −62 LUFS)");
  assert.match(render, /\(under if ducked else over\)\.append/, "place sounds duck with the music; the pen stroke does not");
  assert.equal(theme.ambience.lufs, -38);
  assert.equal(theme.pen.lufs, -38, "the pen sits with the place sounds, well under the voice (owner 12-05: the 사각사각 was too loud)");
  assert.equal(theme.pen.file, "pencil_short.mp3", "the owner's pick of five pencil takes (11-30); the package's pen loop was 6 dB over its own hiss");
  assert.match(render, /Path\(a\.clips\) \/ "_sounds" \/ pen\["file"\], base \/ "sfx" \/ pen\["file"\]/, "the B-roll PC's warehouse folder first, then the package");
  assert.match(read("lib/server/broll-storyboard-job.ts"), /번호 카드\(「1\. …」 「2\. …」\)가 뜰 때 연필로 쓰는 소리가 저절로 납니다/);
});

test("B-roll pen stroke marks only the numbered part cards (대표 2026-12-01), not each handwritten line", () => {
  const render = read("tools/broll/render.py");
  assert.match(render, /cards = \[\(sc\["from"\], sc\["black"\]\) for sc in story\["scenes"\] if isinstance\(sc\.get\("black"\), str\) and re\.match\(r"\^\\s\*\\d\+\\\.", sc\["black"\]\)\]/);
  assert.doesNotMatch(render, /for h in story\["hand"\]:\n\s+beds\.append/);
});

test("B-roll final asks for no handouts (11-30 1편): only Logan's engine draws 한장정리 · 덱, so the render PC is never sent their upload addresses", () => {
  assert.match(read("lib/server/myin-run.ts"), /const finalFiles = [^\n]+\n  \.\.\.\(run\.layout \|\| run\.renderer(?: \|\| run\.quickFinal)? \? \{\} : \{ summary:/);
});

test("B-roll 스톡 위 도식 (대표 2026-12-07): a clip scene may carry a diagram whose items are timed by their phrases; what would not read goes back", async () => {
  const { checkBroll } = await import("../lib/broll-storyboard.ts");
  const words = "그때는 몰랐어요 축하하는 마음도 속 쓰린 마음도 둘 다 진짜였어요 그래서 오늘은 그 이야기를 해요".split(" ").map((w, i) => [i, i + 1, w]);
  const clip = (file, end) => ({ file, start: 0, end, place: file, excluded: false, reason: "" });
  const clips = new Map([["aaaaaaaaaaaa-001", clip("a.mov", 6)], ["bbbbbbbbbbbb-001", clip("b.mov", 8)], ["cccccccccccc-001", clip("c.mov", 9)]]);
  const board = (s2, s3 = {}, s1 = { clip: "aaaaaaaaaaaa-001" }, hand = []) => ({ scenes: [{ at: "그때는", ...s1 }, { at: "축하하는", clip: "bbbbbbbbbbbb-001", ...s2 }, { at: "둘 다", clip: "cccccccccccc-001", ...s3 }], hand });
  const issues = (b) => checkBroll(b, { words, durationSeconds: 15, clips }).issues.join("\n");

  const ok = checkBroll(board({ diagram: { kind: "compare", items: [{ at: "축하하는", text: "축하하는 마음" }, { at: "쓰린", text: "속 쓰린 마음" }] } }), { words, durationSeconds: 15, clips });
  assert.deepEqual(ok.issues, []);
  assert.deepEqual(ok.story.scenes[1].diagram, { kind: "compare", items: [{ from: 2, at: "축하하는", text: "축하하는 마음" }, { from: 5, at: "쓰린", text: "속 쓰린 마음" }] });
  assert.equal("diagram" in ok.story.scenes[0], false);

  assert.match(issues(board({}, {}, { black: "", diagram: { kind: "define", items: [] } })), /\[장면 1\] 검은 화면 장면에는 도식을 얹지 않아요/);
  assert.match(issues(board({ diagram: { kind: "pie", items: [] } })), /\[장면 2\] 도식 kind는 define · list · compare · flow 중 하나예요\(지금 pie\)/);
  assert.match(issues(board({}, { diagram: { kind: "list", items: ["둘 다", "진짜였어요", "그래서", "오늘은"].map((at) => ({ at, text: at })) } })), /\[장면 3\] 도식 list는 항목 2~3개예요\(지금 4개\)/);
  assert.match(issues(board({ diagram: { kind: "define", items: [{ at: "축하하는", text: "열세 글자를 넘는 도식 항목" }, { at: "쓰린", text: "속" }] } })), /\[장면 2\] 도식 항목 1은 1~12자로 써요\(지금 15자\)/);
  assert.match(issues(board({ diagram: { kind: "define", items: [{ at: "축하하는", text: "축하" }, { at: "진짜였어요", text: "진짜" }] } })), /\[장면 2\] 도식 항목 2 문구를 이 장면 안에서 못 찾음: 진짜였어요/);
  assert.match(issues(board({}, { diagram: { kind: "define", items: [{ at: "둘 다", text: "둘 다" }, { at: "해요", text: "진짜" }] } })), /\[장면 3\] 도식 마지막 항목이 장면 끝 1초 전에 나와 읽을 틈이 없어요/);
  assert.match(issues(board({}, {}, { clip: "aaaaaaaaaaaa-001", diagram: { kind: "define", items: [{ at: "그때는", text: "그때" }, { at: "몰랐어요", text: "몰랐다" }] } })), /\[장면 1\] 도식 장면은 4~8초예요\(지금 2초\)/);
  assert.match(issues(board({}, { diagram: { kind: "define", items: [{ at: "둘 다", text: "둘" }, { at: "진짜였어요", text: "진짜" }] } }, undefined, [{ at: "진짜였어요", text: "둘 다 진짜" }])), /\[손글씨 1\] 「진짜였어요」는 도식 장면이라 손글씨를 얹지 않아요/);

  // 대표 2026-12-08 (정본 v0.13 §2): about one a minute (16 at most), 20 s apart, never the same kind twice in a row.
  const { brollDiagramMost } = await import("../lib/broll-storyboard.ts");
  assert.deepEqual([15, 681.5, 3600].map(brollDiagramMost), [1, 14, 16]);
  const rhythm = issues(board({ diagram: { kind: "define", items: [{ at: "축하하는", text: "축하" }, { at: "쓰린", text: "쓰림" }] } }, { diagram: { kind: "define", items: [{ at: "둘 다", text: "둘" }, { at: "진짜였어요", text: "진짜" }] } }));
  assert.match(rhythm, /\[도식\] 도식은 이 영상\([^)]*분\)에 1곳까지예요\(지금 2곳\)/);
  assert.match(rhythm, /\[장면 2 · 3\] 도식 사이가 0초예요 — 20초 이상 띄워요/);
  assert.match(rhythm, /\[장면 2 · 3\] 같은 종류 도식\(define\)이 연달아 나와요/);

  const card = read("lib/server/broll-storyboard-job.ts");
  assert.match(card, /"diagram": \{"kind": "define", "items": \[\{"at": "항목이 그려지는 말"/);
  assert.match(card, /define = 정의 「A = B」\(항목 2개\) · list = 목록 1·2·3\(항목 2~3개, 번호는 저절로\) · compare = 비교 왼쪽 \| 오른쪽\(항목 2개\) · flow = 흐름 → 화살표\(항목 2~4개\)/);
});

test("B-roll renderer draws each diagram over a dimmed clip: the veil and items before the subtitles, each item swept in from its phrase, all inside the frame above the subtitles", async () => {
  const { spawnSync } = await import("node:child_process");
  const python = process.env.MINDMAP_PYTHON || "python3";
  const script = `
import json, sys
sys.path.insert(0, "tools/broll"); import render
theme = json.load(open("tools/broll/theme.json"))
kinds = {"define": ["믿음", "중요한 걸 맡기는 것"], "list": ["말한 대로 한다", "못 하면 못 한다", "같은 행동 반복"], "compare": ["가끔 맞는 체중계", "매번 맞는 체중계"], "flow": ["약속", "금요일 어려움", "월요일 됨", "열두 글자를 꽉 채운다"]}
scenes = [{"from": i * 6.0, "to": i * 6.0 + 6, "clip": "a.mp4", "diagram": {"kind": k, "items": [{"from": i * 6.0 + 0.5 + j, "text": t} for j, t in enumerate(v)]}} for i, (k, v) in enumerate(kinds.items())]
story = {"scenes": scenes, "hand": [], "subtitles": [[0, 24, "자막"]]}
parts = {sc["diagram"]["kind"]: [[x0, x1, [[x, y, size, text] for x, y, size, _, text in texts]] for _, x0, x1, texts, _ in render.diagram_parts(sc, theme, 1920, 1080)] for sc in scenes}
print(json.dumps({"ass": render.build_ass(story, theme, 1920, 1080), "parts": parts}))`;
  const run = spawnSync(python, ["-c", script], { cwd: new URL("..", import.meta.url), encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  const { ass, parts } = JSON.parse(run.stdout);
  const events = ass.split("\n").filter((l) => l.startsWith("Dialogue:"));
  const firstSub = events.findIndex((l) => l.includes(",Sub,"));
  assert.ok(events.slice(0, firstSub).filter((l) => l.includes(",Diagram,")).length >= 4 + 11, "veils and items come before the subtitles");
  const veils = events.filter((l) => l.includes("\\1a&H66&"));
  assert.equal(veils.length, 4);
  assert.match(veils[0], /\\fad\(400,400\)\\p1\}m 0 0 l 1920 0 1920 1080 0 1080/);
  assert.match(events.find((l) => l.includes("1. 말한 대로 한다")), /\\clip\(\d+,0,\d+,1080\)\\t\(0,700,\\clip\(\d+,0,\d+,1080\)\)\\fad\(0,400\)/);
  assert.ok(events.some((l) => l.includes("3. 같은 행동 반복")));
  for (const [kind, items] of Object.entries(parts)) for (const [x0, x1, texts] of items) {
    assert.ok(x0 >= 0 && x1 <= 1920 && x0 < x1, `${kind}: sweep inside the frame`);
    for (const [x, y, size, text] of texts) assert.ok(x >= 0 && x <= 1920 && y + size < 1080 - 64 - 88 && size >= 40, `${kind} ${text}: above the subtitles, readable`);
  }
  assert.deepEqual(parts.flow.map(([, , [[x]]]) => x), [...parts.flow.map(([, , [[x]]]) => x)].sort((a, b) => a - b), "a flow reads left to right");
  assert.match(read("tools/broll/render.py"), /if sc\.get\("diagram"\): t = max\(sc\["from"\], sc\["to"\] - 0\.5\)/, "the ③ sheet shows the diagram with every item drawn");
});

test("B-roll search reads every usable clip, 1,000 at a time (2026-12-12: past 20,000 the newest stock never came up)", async () => {
  const table = Array.from({ length: 2_345 }, (_, i) => ({ id: String(i) }));
  const asked = [];
  const read = async (from, to, count) => { asked.push([from, to, count]); return { data: table.slice(from, Math.min(to + 1, from + 1000)), error: null, count: count ? table.length : null }; };
  const { rows, error } = await brollAllPages(read);
  assert.equal(error, null);
  assert.deepEqual(rows.map((r) => r.id), table.map((r) => r.id));
  assert.deepEqual(asked, [[0, 999, true], [1000, 1999, false], [2000, 2999, false]]);
  const broken = await brollAllPages(async (from) => ({ data: from ? null : table.slice(0, 1000), error: from ? { message: "down" } : null, count: table.length }));
  assert.deepEqual(broken.error, { message: "down" });
  assert.match(readFileSync(new URL("../lib/server/broll-clips.ts", import.meta.url), "utf8"), /usableBrollRows[\s\S]{0,200}brollAllPages/);
});

test("B-roll 감성 유지판 (대표 2026-12-12): quote cards, yellow keywords and the enumeration check only in that look; 기본 stays as it was", async () => {
  const { checkBroll, brollMarkSubtitles } = await import("../lib/broll-storyboard.ts");
  const words = "그런 말 많이 듣잖아요 적을 만들지 말라든지 둥글게 살라든지 이런 좋은 사람 되는 법들 미국의 테사 웨스트는 이렇게 말해요 모두의 영웅이 되려고 하면 누구의 영웅도 될 수 없다 저는 그 말이 정확하다고 생각했어요"
    .split(" ").map((w, i) => [i, i + 1, w]);
  const clip = (file) => ({ file, start: 0, end: 20, place: file, excluded: false, reason: "" });
  const clips = new Map(["a", "b", "c", "d"].map((x) => [`${x.repeat(12)}-001`, clip(`${x}.mov`)]));
  const quote = { at: "모두의 영웅이", quote: { lines: ["모두의 영웅이 되려고 하면,", "누구의 영웅도 될 수 없다."], source: "배런 라이언" } };
  const scenes = [{ at: "그런 말", clip: "aaaaaaaaaaaa-001" }, { at: "적을 만들지", clip: "bbbbbbbbbbbb-001" }, { at: "둥글게 살라든지", clip: "cccccccccccc-001" }, quote, { at: "저는 그 말이", clip: "dddddddddddd-001" }];
  const hl = [{ at: "테사 웨스트는", word: "테사웨스트" }, { at: "말이 정확하다고", word: "정확" }];
  const input = { words, durationSeconds: 32, clips };

  const ok = checkBroll({ scenes, hl }, { ...input, look: "gamsung" });
  assert.deepEqual(ok.issues, []);
  assert.equal(ok.story.look, "gamsung");
  assert.deepEqual(ok.story.scenes[3], { from: 19, to: 28, at: "모두의 영웅이", quote: quote.quote });
  assert.deepEqual(ok.story.hl, [{ from: 15, at: "테사 웨스트는", word: "테사웨스트" }, { from: 31, at: "말이 정확하다고", word: "정확" }]);

  const basic = checkBroll({ scenes, hl }, input);
  assert.match(basic.issues.join("\n"), /\[장면 4\] 인용 카드\(quote\)는 감성 유지판에서만/);
  assert.match(basic.issues.join("\n"), /\[핵심어\] hl\(노랑 핵심어\)은 감성 유지판에서만/);
  const plain = checkBroll({ scenes: scenes.map((sc) => sc.quote ? { at: sc.at, clip: "dddddddddddd-001" } : sc).slice(0, 4) }, input);
  assert.deepEqual(plain.issues, []);
  assert.equal(plain.story.look, undefined, "기본 stories carry no look");
  assert.equal(plain.story.hl, undefined);

  const bad = checkBroll({ scenes: [scenes[0], { ...scenes[1] }, { at: "모두의 영웅이", quote: { lines: ["한 줄", "두 줄", "세 줄"], source: "" }, clip: "cccccccccccc-001" }, scenes[4]],
    hand: [{ at: "누구의 영웅도", text: "손글씨" }], hl: [{ at: "테사 웨스트는", word: "라이언" }] }, { ...input, look: "gamsung" }).issues.join("\n");
  assert.match(bad, /\[장면 3\] 인용 카드는 검은 바탕 카드라 클립 · 도식을 함께 두지 않아요/);
  assert.match(bad, /\[장면 3\] 인용 카드 lines는 2줄까지/);
  assert.match(bad, /\[장면 3\] 인용 카드 source/);
  assert.match(bad, /「누구의 영웅도」는 인용 카드 장면이라 손글씨를 얹지 않아요/);
  assert.match(bad, /\[장면 2\] 나열하는 말\(말라든지 · 살라든지\)이 장면 하나에 \d+초 이어져요/, "two 「라든지」 held on one clip go back");
  assert.match(bad, /\[핵심어 1\] word 「라이언」가 at 「테사 웨스트는」 안에 없어요/);

  const subs = [[15, 17.5, "미국의 테사 웨스트는"], [17.5, 20, "이렇게 말해요"], [29, 32, "저는 그 말이 정확하다고"]];
  assert.deepEqual(brollMarkSubtitles(subs, ok.story.hl), [[15, 17.5, "미국의 테사 웨스트는", "테사 웨스트"], [17.5, 20, "이렇게 말해요"], [29, 32, "저는 그 말이 정확하다고", "정확"]],
    "the word as the subtitle spells it, on the subtitle shown when it is said");
  const card = read("lib/server/broll-storyboard-job.ts");
  assert.match(card, /\$\{input\.look === "gamsung" \? gamsungRules\(\) : ""\}/, "only a 감성 유지판 video's card asks for quote and hl");
  assert.match(read("lib/server/youtube-ai-jobs.ts"), /look: myin\.run\.settings\?\.look,\s+tracks: \(await brollTracks\(service\(\), myin\.run\)\)\.offer \}\) \};/);
  assert.match(read("lib/server/myin-run.ts"), /brollMarkSubtitles\(subtitles, \(story as \{ hl\?: BrollStory\["hl"\] \}\)\.hl\)/);
  assert.match(read("lib/server/youtube-process-ai.ts"), /const voiceKey = \(style\?: string\) => digest\(\["yp-v1-voice", stages\.project\.id, digest\(markdown\), \.\.\.\(style \? \[style\] : \[\]\), \.\.\.\(r16 \? \["r16"\] : \[\]\)\]\)/,
    "the look lives in the run's 제작 설정, no part of the voice's input key: choosing it never makes a new voice");
});

test("B-roll renderer 감성 유지판: big subtitles on a dark band with the keyword yellow, Myeongjo number and quote cards, no subtitle under a quote; 기본 unchanged", async () => {
  const { spawnSync } = await import("node:child_process");
  const python = process.env.MINDMAP_PYTHON || "python3";
  const script = `
import json, sys
sys.path.insert(0, "tools/broll"); import render
base = json.load(open("tools/broll/theme.json"))
story = {"look": "gamsung", "duration": 20, "scenes": [{"from": 0, "to": 4, "black": "2. 다 좋다는 말에는 쓸 게 없다"}, {"from": 4, "to": 9, "clip": "a.mp4"},
  {"from": 9, "to": 14, "quote": {"lines": ["모두의 영웅이 되려고 하면,", "누구의 영웅도 될 수 없다."], "source": "배런 라이언"}}, {"from": 14, "to": 20, "clip": "b.mp4"}],
  "hand": [], "subtitles": [[4, 6, "미국의 테사 웨스트는", "테사 웨스트"], [8, 11, "모두의 영웅이 되려고 하면,"], [11, 14, "누구의 영웅도 될 수 없다"], [15, 17, "저는 그 말이"]]}
theme = render.with_look(base, "gamsung")
plain = dict(story); plain.pop("look")
print(json.dumps({"ass": render.build_ass(story, theme, 1920, 1080), "plain": render.build_ass(plain, render.with_look(base, None), 1920, 1080), "theme": theme}))`;
  const run = spawnSync(python, ["-c", script], { cwd: new URL("..", import.meta.url), encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  const { ass, plain, theme } = JSON.parse(run.stdout);
  assert.equal(theme.sub.font, "Gmarket Sans TTF Bold");
  assert.equal(theme.pen.file, "page_turn.mp3", "a page turn, not the pencil, under the number cards");
  assert.equal(theme.pen.lufs, -32, "6 dB over the first −38, which the voice covered in the first real preview (owner 12-12)");
  assert.equal(theme.hand.font, "Nanum Pen Script", "handwritten lines stay");
  assert.match(ass, /Style: Sub,Gmarket Sans TTF Bold,54,&H00FFFFFF,&H00FFFFFF,&H00000000,&H69000000,0,0,0,0,100,100,0,0,1,5\.0,4\.0,2,60,60,95,1/);
  assert.match(ass, /Style: Card,Nanum Myeongjo,44,/);
  const events = ass.split("\n").filter((l) => l.startsWith("Dialogue:"));
  assert.ok(events.filter((l) => /\\1a&H[0-9A-F]{2}&\\p1\}m 0 (8[6-9]\d|9\d\d|10\d\d) l 1920/.test(l)).length >= 20, "the band runs from y 860 to the bottom");
  assert.match(events.find((l) => l.includes("번째")), /\\an8\\pos\(960,470\)\\fs28\\1c&H969696&\\fad\(400,400\)\}두 번째$/);
  assert.match(events.find((l) => l.includes("다 좋다는 말에는")), /\\an8\\pos\(960,520\)\\1c&HF0F0F0&\\fad\(400,400\)\}다 좋다는 말에는 쓸 게 없다$/);
  assert.match(events.find((l) => l.includes("배런 라이언")), /\\pos\(960,625\)\\fs26\\1c&H969696&/);
  assert.match(events.find((l) => l.includes(",Sub,") && l.includes("테사")), /미국의 \{\\1c&H45C9F6&\}테사 웨스트\{\\1c&HFFFFFF&\}는$/);
  const subs = events.filter((l) => l.includes(",Sub,"));
  assert.deepEqual(subs.map((l) => l.split(",").slice(1, 3).join("-")), ["0:00:04.00-0:00:06.00", "0:00:08.00-0:00:09.00", "0:00:15.00-0:00:17.00"], "subtitles hidden under the quote card");
  assert.doesNotMatch(plain, /번째|Gmarket|Myeongjo|45C9F6|\\an8/, "기본 draws as before");
  assert.match(plain, /,Card,,0,0,0,,\{\\fad\(300,300\)\}2\.\\N다 좋다는 말에는 쓸 게 없다/);
});

test("B-roll 장면 클립 바꾸기 (대표 2026-12-14): only the named scenes' clips change; a swap is refused for what it newly breaks, never for what was already there", async () => {
  const { checkBroll, swapBrollClips } = await import("../lib/broll-storyboard.ts");
  const words = "그때는 몰랐어요 축하하는 마음도 속 쓰린 마음도 둘 다 진짜였어요 그래서 오늘은 그 이야기를 해요".split(" ").map((w, i) => [i, i + 1, w]);
  const clip = (file, start, end, place, more = {}) => ({ file, start, end, place, excluded: false, reason: "", tagged: true, ...more });
  const clips = new Map([["aaaaaaaaaaaa-001", clip("a.mov", 10, 16, "물가")], ["bbbbbbbbbbbb-001", clip("b.mov", 0, 8, "카페")],
    ["cccccccccccc-001", clip("c.mov", 2, 3, "길")], ["eeeeeeeeeeee-001", clip("e.mov", 30, 40, "길")]]);
  const { story } = checkBroll({ scenes: [{ at: "그때는", black: "1. 그때는 몰랐던 것" }, { at: "축하하는", clip: "aaaaaaaaaaaa-001", in: 0.5 }, { at: "둘 다", clip: "bbbbbbbbbbbb-001" }],
    hand: [{ at: "진짜였어요", text: "둘 다 진짜였어요" }] }, { words, durationSeconds: 15, clips });

  const ok = swapBrollClips(story, [{ n: 3, clip: "eeeeeeeeeeee-001", in: 1 }], { words, clips });
  assert.deepEqual(ok.issues, []);
  assert.deepEqual(ok.story.scenes[2], { from: 7, to: 15, at: "둘 다", id: "eeeeeeeeeeee-001", clip: "e.mov", in: 31, place: "길" });
  assert.deepEqual([ok.story.scenes[0], ok.story.scenes[1], ok.story.hand, ok.story.duration], [story.scenes[0], story.scenes[1], story.hand, story.duration], "nothing else moves");

  const issues = (swaps, more = {}) => swapBrollClips(story, swaps, { words, clips, ...more }).issues.join("\n");
  assert.match(issues([{ n: 1, clip: "eeeeeeeeeeee-001" }]), /\[장면 1\] 클립 장면이 아니에요/);
  assert.match(issues([{ n: 3, clip: "aaaaaaaaaaaa-001" }]), /\[장면 3\] aaaaaaaaaaaa-001는 2번 장면에서 이미 썼어요/);
  assert.match(issues([{ n: 3, clip: "cccccccccccc-001" }]), /cccccccccccc-001는 이어지는 조각까지 1초라 8초 장면을 못 채워요/);
  assert.match(issues([{ n: 3, clip: "zzzzzzzzzzzz-001" }]), /\[장면 3\] 창고에 없는 클립/);
  assert.match(issues([{ n: 3, clip: "eeeeeeeeeeee-001" }], { resting: new Set(["eeeeeeeeeeee"]) }), /최근 5편 안에 썼어요/);

  // a clip kept off screen after the video was planned (the one being replaced, or another scene's) never blocks the swap
  const later = new Map(clips).set("aaaaaaaaaaaa-001", clip("a.mov", 10, 16, "물가", { excluded: true, reason: "얼굴 정면" }));
  assert.deepEqual(swapBrollClips(story, [{ n: 3, clip: "eeeeeeeeeeee-001" }], { words, clips: later }).issues, []);
  assert.deepEqual(swapBrollClips(story, [{ n: 2, clip: "eeeeeeeeeeee-001" }], { words, clips: later }).story.scenes[1].clip, "e.mov");
});

test("B-roll 장면 클립 바꾸기: the video is made a scene at a time and glued, so the one made again makes only what changed (render.py --cache)", async () => {
  const { spawnSync } = await import("node:child_process");
  const render = read("tools/broll/render.py"), worker = read("tools/youtube-media-worker.mjs");
  // the worker keeps them for the full video only: a preview and the ③ sheets are another size
  assert.match(worker, /\.\.\.\(mode\.length \? \[\] : \["--cache", path\.join\(videoDir, "broll_cache"\)\]\), \.\.\.mode\]/);
  // a scene is known by every ffmpeg argument that draws it and its clip file's size and date
  assert.match(render, /return args, Cache\.key\(args, st\.st_size, int\(st\.st_mtime\)\)/);
  // 대표 2026-12-14 「딱 해당부분만 작업하게」: a scene's stretch is known by its own piece and the one it fades in from, its place, its frames,
  // the subtitle file and the encode; a stretch found is not made again, and the stretches are glued with no encode (video copied, only sound mixed)
  assert.match(render, /key = Cache\.key\("part", pieces\[i - 1\]\[1\] if i else None, pieces\[i\]\[1\], xf, lead, sc\["from"\], frames, subs, enc\)\n[^\n]*\n\s+if cache\.take\(key, p\): continue/);
  assert.match(render, /cut = \[round\(sc\["from"\] \* fps\) for sc in scenes\] \+ \[round\(scenes\[-1\]\["to"\] \* fps\)\]/, "whole frames: the stretches add up to the voice");
  assert.match(render, /file '\{p\}'\\nduration \{\(cut\[i \+ 1\] - cut\[i\]\) \/ fps:\.6f\}/, "each stretch's length is said, or the next starts a frame early");
  assert.match(render, /ff\(\*video, \*audio, "-t", f"\{float\(story\['duration'\]\):\.3f\}", "-c:v", "copy", "-c:a", "aac"/);
  assert.doesNotMatch(render, /joined\.mp4|def xjoin/, "no pass over the whole video is left");
  assert.match(render, /cache\.prune\(\)/, "what the video no longer uses is removed");
  // the Cache itself, run: a miss, a keep, a hit as a link from another folder, a half-written file never taken, a prune of what was not used
  const check = `
import importlib.util, os, sys, tempfile
from pathlib import Path
spec = importlib.util.spec_from_file_location("render", os.path.abspath(sys.argv[1])); render = importlib.util.module_from_spec(spec); spec.loader.exec_module(render)
with tempfile.TemporaryDirectory() as tmp:
    tmp = Path(tmp).resolve(); os.chdir(tmp); cache = render.Cache("cache"); out = tmp / "work" / "c.mp4"; out.parent.mkdir()   # a folder given from where the render runs
    a, b = render.Cache.key("join", ["k1", "k2"], 0.4, False), render.Cache.key("join", ["k1", "k3"], 0.4, False)
    assert a != b and a == render.Cache.key("join", ["k1", "k2"], 0.4, False)
    assert not cache.take(a, out); out.write_bytes(b"group"); cache.keep(a, out); out.unlink()
    again = render.Cache("cache"); (tmp / "cache" / "old.mp4").write_bytes(b"old"); (tmp / "cache" / f"{b}.mp4").write_bytes(b"")
    assert again.take(a, out) and out.is_symlink() and out.read_bytes() == b"group"
    assert not again.has(b) and not again.take(b, out), "an empty file is not kept work"
    again.prune(); left = sorted(f.name for f in (tmp / "cache").iterdir())
    assert left == sorted([f"{a}.mp4", f"{b}.mp4"]), left
    off = render.Cache(None); assert not off.has(a) and not off.take(a, out); off.keep(a, out); off.prune()
print("ok")`;
  const run = spawnSync(process.env.MINDMAP_PYTHON || "python3", ["-c", check, "tools/broll/render.py"], { cwd: new URL("..", import.meta.url), encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
});
