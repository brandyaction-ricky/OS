import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import * as crypto from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import * as zod from "zod";
import * as format from "../lib/youtube-process/news-format.ts";

const { compareHeard, newsClipCheckMissing, newsClipRows, newsJobInserts } = format;
const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
// 아모데이 편 (4ac2c183): the three 원문 and what faster-whisper small · medium wrote down from the real parts (2026-12-24).
const REAL = [
  ["So it can do entry-level law work. It can do entry-level finance. It can do entry-level consulting.",
    "So it can do entry-level law work, it can do entry-level finance, it can do entry-level consulting.", "So it can do entry-level law work, it can do entry-level finance, it can do entry-level consulting."],
  ["My concern with AI is it's not different in kind, but the disruption is maybe deeper. It's coming at us faster, right?",
    "My concern with AI is it's not different in kind, but the disruption is maybe deeper. It's coming at us faster, right?", "My concern with AI is it's not different in kind, but the disruption is maybe deeper. It's coming at us faster, right?"],
  ["And so my worry is exactly, if you're someone kind of coming up in the world and just starting your career, but I think that we can't deny that it will also eliminate jobs",
    "And so my worry is exactly, if you're someone coming up in the world and just starting your career. But I think that we can't deny that it will also eliminate jobs",
    "And so my worry is exactly, you know, if you're someone kind of coming up in the world and just starting your career, but I think that we can't deny that it will also eliminate jobs"],
];
const [LAW, KIND, WORRY] = REAL;

test("the three real clips pass; a changed sentence, one word, a dropped 'not' or an unwritten sentence stops, with the place shown", () => {
  for (const [original, ...heard] of REAL) assert.equal(compareHeard(original, heard).same, true, original.slice(0, 30));
  const off = (original, heard) => { const result = compareHeard(original, heard); return [result.same, result.original.filter(word => !word.ok).map(word => word.text).join(" "), result.heard.filter(word => !word.ok).map(word => word.text).join(" ")]; };
  assert.deepEqual(off(LAW[0].replace("It can do entry-level finance.", "It will replace every doctor."), LAW.slice(1)), [false, "will replace every doctor", "can do entry level finance"]);
  assert.deepEqual(off(WORRY[0].replace("can't deny", "can deny"), WORRY.slice(1)), [false, "can", "can't"]);
  assert.deepEqual(off(KIND[0].replace("not different", "different"), KIND.slice(1)), [false, "", "not"]);
  assert.equal(off(LAW[0].replace(" It can do entry-level consulting.", ""), LAW.slice(1))[0], false);
  // nothing heard, or nothing written, is never the same
  assert.equal(compareHeard(LAW[0], ["", ""]).same, false); assert.equal(compareHeard("", ["so"]).same, false); assert.equal(compareHeard(LAW[0], []).same, false);
  // case, marks, fillers and a word cut into at either end are the same words; Korean spacing too
  assert.equal(compareHeard("We are, um, CLOSE.", ["and we are close to"]).same, true);
  assert.equal(compareHeard("할 수 있습니다.", ["할수 있습니다"]).same, true);
  assert.equal(compareHeard("fell to 9%", ["fell to 9 percent"]).same, true);
});

const script = (one, two = LAW[0]) => `# 제목\n## 도입\n[클립 1] 어느 방송 · 6초\n> 원문: "${one}"\n> 자막: 번역.\n> 출처: https://youtu.be/x · 0:18~0:24\n첫 문장입니다.\n[글 1] 보고서\n> 원문: "${two}"\n> 화면 번역: 번역.\n둘째 문장입니다.\n`;
const clip = { n: 1, url: "https://youtu.be/x", start: 18, end: 24, label: "" };
const heard = { url: clip.url, start: 18, end: 24, by: "u", name: "로건", at: "2026-12-24T00:00:00Z", state: "heard", heard: LAW.slice(1) };

test("제작 waits for each step: 원문 filled (클립 · 글), part, 확인, heard, same; a changed part asks again and a pass is for that 원문 only", () => {
  const missing = (text, clips, checks) => newsClipCheckMissing(newsJobInserts(text, clips), checks);
  assert.match(missing(script("〔받아 적을 자리〕"), [clip], [heard]), /클립 1번을 채워/);
  assert.match(missing(script(LAW[0], "〔대조 전〕"), [clip], [heard]), /글 1번을 채워/);
  assert.match(missing(script(""), [clip], [heard]), /클립 1번을 채워/);
  assert.match(missing(script(LAW[0]), [], []), /주소와 구간/);
  assert.match(missing(script(LAW[0]), [clip], []), /\[확인\]/);
  assert.match(missing(script(LAW[0]), [{ ...clip, end: 25 }], [heard]), /\[확인\]/);
  assert.match(missing(script(LAW[0]), [clip], [{ ...heard, state: "waiting" }]), /맞춰 보는 중/);
  assert.match(missing(script(LAW[0]), [clip], [{ ...heard, state: "failed" }]), /받지 못했어요/);
  assert.equal(missing(script(LAW[0]), [clip], [heard]), "");
  const passes = [{ original: "Other words.", by: "u", name: "로건", at: heard.at }];
  assert.match(missing(script("Other words."), [clip], [heard]), /달라요/);
  assert.equal(missing(script("Other words."), [clip], [{ ...heard, passes }]), "");
  assert.match(missing(script("Again other words."), [clip], [{ ...heard, passes }]), /달라요/);
  assert.match(missing(script("〔Other words.〕"), [clip], [{ ...heard, passes: [{ ...passes[0], original: "〔Other words.〕" }] }]), /채워/, "a 〔 〕 원문 is never passed");
  // the same number twice with other words (버핏 편): each place is compared with the one part
  const twice = script(LAW[0]) + `[클립 1] 같은 강연\n> 원문: "${KIND[0]}"\n> 자막: 번역.\n`;
  assert.deepEqual(newsClipRows(newsJobInserts(twice, [clip]), [heard]).map(row => row.state), ["same", "different"]);
});

test("원문 · 자막 · 화면 번역 · 출처 lines that lost their 「>」 are still those lines, never read aloud (버핏 편)", () => {
  const whole = script(LAW[0]), bare = whole.replace(/^> /gm, "").replace(/^\[/gm, "\\[");
  assert.match(bare, /^원문: /m);
  for (const read of [format.newsSpoken, format.newsVoiceMarkdown, text => newsJobInserts(text, [clip])]) assert.deepEqual(read(bare), read(whole));
  const run = spawnSync(process.env.MINDMAP_PYTHON || "python3", ["-c", 'import sys, json; sys.path.insert(0, "tools/r16"); import r16; a, b = json.load(sys.stdin); assert r16.engine_markup(a) == r16.engine_markup(b); print("ok")'],
    { cwd: new URL("..", import.meta.url), encoding: "utf8", input: JSON.stringify([bare, whole]) });
  assert.equal(run.stdout.trim(), "ok", run.stderr);
});

class ApiError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }
function server(outline) {
  let row = null, raced = null;
  const from = () => {
    const filters = []; let update, insert, list = false;
    const hit = () => row && filters.every(([key, value]) => key === "metadata->>kind" ? row.metadata.kind === value : Array.isArray(value) ? value.includes(row[key]) : (row[key] ?? null) === value);
    const q = { select: () => q, eq: (k, v) => { filters.push([k, v]); return q; }, is: (k, v) => { filters.push([k, v]); return q; }, in: (k, v) => { filters.push([k, v]); return q; },
      order: () => q, limit: () => { list = true; return q; }, update: value => { update = value; return q; }, insert: value => { insert = value; return q; },
      maybeSingle: async () => {
        if (update && raced) { const change = raced; raced = null; change(row); row.version += 1; }
        if (!hit()) return { data: null, error: null };
        if (update) row = { ...row, ...JSON.parse(JSON.stringify(update)), version: row.version + 1 };
        return { data: structuredClone(row), error: null };
      },
      then: (done) => { if (insert) { if (row) return done({ error: { code: "23505" } }); row = { ...structuredClone(insert), version: 1, archived_at: null }; return done({ error: null }); } return done({ data: list && hit() ? [structuredClone(row)] : [], error: null }); } };
    return q;
  };
  const service = { from }, project = { id: "11111111-1111-4111-8111-111111111111" }, loaded = { exports: {} };
  const mocks = { "node:crypto": crypto, zod, "@/lib/http": { ApiError }, "@/lib/supabase/server": { createServiceSupabase: () => service }, "@/lib/youtube-process/news-format": format,
    "@/lib/youtube-process/project": { projectName: () => "시험" }, "./youtube-process": { getYoutubeProject: async () => project, readFailed: () => new Error("read") },
    "./youtube-process-stages": { readStages: async () => ({ outline: { data: outline } }) }, "./youtube-voice-run": { digestVoiceValue: value => JSON.stringify(value), voiceRunId: () => "22222222-2222-4222-8222-222222222222" } };
  vm.runInNewContext(ts.transpileModule(read("lib/server/youtube-news-clips.ts"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { module: loaded, exports: loaded.exports, require: name => mocks[name] ?? {}, Date, JSON, Promise, console, structuredClone });
  return { api: loaded.exports, project, row: () => row, set: value => { row = { ...row, ...value }; }, race: change => { raced = change; } };
}
const person = { type: "user", id: "u", ownerId: "u", name: "로건", team: "경영", supabase: {} };
const plain = value => JSON.parse(JSON.stringify(value));
const refused = (code) => (error) => error.code === code;

test("the OS: a person confirms, a render PC hears, other words stop 제작 until the 원문 is right or a person passes it by name", async () => {
  const outline = { script: script("Other words."), clips: [clip] }, { api, project, row } = server(outline), inserts = () => newsJobInserts(outline.script, outline.clips);
  await assert.rejects(api.assertNewsClips(project.id, inserts()), refused("NEWS_CLIP_CHECK"));
  assert.deepEqual(plain(await api.claimNewsClips()), { idle: true }, "nothing is taken before a person confirms");
  await assert.rejects(api.changeNewsClip({ ...person, type: "agent" }, project.id, { action: "confirm", n: 1 }), refused("PERSON_ONLY"));
  await api.changeNewsClip(person, project.id, { action: "confirm", n: 1 });
  const job = await api.claimNewsClips();
  assert.deepEqual(plain(job.clips), [{ url: clip.url, start: 18, end: 24 }]);
  assert.deepEqual(plain(await api.claimNewsClips()), { idle: true }, "one PC at a time");
  await assert.rejects(api.changeNewsClip(person, project.id, { action: "pass", n: 1, original: "Other words." }), refused("NEWS_CLIP_NOT_DIFFERENT"));
  await assert.rejects(api.completeNewsClips({ jobId: job.jobId, lease: crypto.randomUUID(), results: [] }), refused("NEWS_CLIPS_LEASE"));
  await api.completeNewsClips({ jobId: job.jobId, lease: job.lease, results: [{ ...job.clips[0], ok: true, heard: LAW.slice(1) }] });
  assert.equal(row().status, "done"); assert.equal(row().metadata.lease, undefined);
  await assert.rejects(api.assertNewsClips(project.id, inserts()), /달라요/);
  await api.changeNewsClip(person, project.id, { action: "pass", n: 1, original: "Other words." });
  assert.equal(row().metadata.checks[0].passes[0].name, "로건"); assert.ok(row().metadata.checks[0].passes[0].at);
  await api.assertNewsClips(project.id, inserts());
  outline.script = script(LAW[0]);                       // the 원문 put right: compared with what was heard, nothing taken again
  await api.assertNewsClips(project.id, inserts());
  assert.deepEqual(plain(await api.claimNewsClips()), { idle: true });
  outline.script = script("〔받아 적을 자리〕");
  await assert.rejects(api.changeNewsClip(person, project.id, { action: "pass", n: 1, original: "〔받아 적을 자리〕" }), refused("NEWS_CLIP_NOT_DIFFERENT"));
  await assert.rejects(api.changeNewsClip(person, project.id, { action: "confirm", n: 1 }), refused("NEWS_CLIP_ORIGINAL"));
});

test("a video that cannot be taken never passes; a PC that stops three times says so; a write at the same moment is kept", async () => {
  const outline = { script: script(LAW[0]), clips: [clip] }, it = server(outline), { api, project } = it;
  await api.changeNewsClip(person, project.id, { action: "confirm", n: 1 });
  let job = await api.claimNewsClips();
  await api.completeNewsClips({ jobId: job.jobId, lease: job.lease, results: [{ ...job.clips[0], ok: false, heard: [] }] });
  await assert.rejects(api.assertNewsClips(project.id, newsJobInserts(outline.script, outline.clips)), /받지 못했어요/);
  await api.changeNewsClip(person, project.id, { action: "confirm", n: 1 });   // pressed again: taken again
  for (let turn = 0; turn < 3; turn++) { job = await api.claimNewsClips(); assert.ok(job.lease, `turn ${turn}`); await api.failNewsClips({ jobId: job.jobId, lease: job.lease }); }
  assert.deepEqual(plain(await api.claimNewsClips()), { idle: true });
  assert.equal(it.row().metadata.checks[0].state, "failed"); assert.equal(it.row().status, "done");
  await api.changeNewsClip(person, project.id, { action: "confirm", n: 1 });
  job = await api.claimNewsClips();
  it.race(row => { row.metadata.checks.push({ ...heard, start: 40, end: 44, state: "waiting", heard: [] }); });   // another clip confirmed while this one is saved
  await api.completeNewsClips({ jobId: job.jobId, lease: job.lease, results: [{ ...job.clips[0], ok: true, heard: LAW.slice(1) }] });
  assert.deepEqual(plain(it.row().metadata.checks.map(check => check.state)), ["heard", "waiting"]);
  assert.equal(it.row().status, "backlog", "the other one is still to be heard");
});

test("the gates sit before 제작 and before the voice is paid for; the worker hears, and what was taken is deleted", async () => {
  assert.match(read("lib/server/youtube-process-stages.ts"), /assertNewsClips\(project\.id, newsJobInserts\(/);
  const run = read("lib/server/myin-run.ts"), start = run.slice(run.indexOf("export async function createMyinRun"));
  assert.ok(start.indexOf("assertNewsClips(sourceId, input.news)") > 0 && start.indexOf("assertNewsClips(") < start.indexOf("FISH_API_KEY"));
  const worker = read("tools/youtube-media-worker.mjs");
  assert.match(worker, /processShortRefs\(\)\)\.then\(\(rendered\) => rendered \|\| processNewsClips\(\)\)/);
  const final = worker.slice(worker.indexOf('action: "myin_final_complete"'));
  assert.match(final.slice(0, 700), /if \(job\.renderer === "r16"\) dropR16Clips\(work\);/, "only once the video is in the OS");
  assert.match(read("tools/news/hear.py"), /finally: shutil\.rmtree\(tmp/);
  const { dropR16Clips } = await import("../tools/youtube-media-worker.mjs");
  const work = mkdtempSync(path.join(os.tmpdir(), "news-drop-")), src = path.join(work, "r16", "media", "src"), media = path.join(work, "r16", "build", "media");
  mkdirSync(src, { recursive: true }); mkdirSync(media, { recursive: true });
  writeFileSync(path.join(src, "clip1.mp4"), ""); for (const name of ["c1.webm", "c1.webm.json", "c1_start.jpg", "c1_end.jpg", "mix.mp3", "catalog.webm"]) writeFileSync(path.join(media, name), "");
  dropR16Clips(work); dropR16Clips(path.join(work, "none"));
  assert.deepEqual(["c1.webm", "c1.webm.json", "c1_start.jpg", "c1_end.jpg", "mix.mp3", "catalog.webm"].filter(name => existsSync(path.join(media, name))), ["mix.mp3", "catalog.webm"]);
  assert.equal(existsSync(src), false);
});

test("an r16 news video drawn again after it was finished takes its parts once more; one that still has them, or has none, does not", () => {
  const script = `import sys, os, json, tempfile
sys.path.insert(0, "tools/r16"); import r16
work = tempfile.mkdtemp(); ep = os.path.join(work, "r16"); os.makedirs(ep); src = os.path.join(ep, "clip1.mp4"); taken = []
def put(name, value, at=ep): json.dump(value, open(os.path.join(at, name), "w"))
put("structure.json", {"blocks": []}); put("r16-news.json", {"clips": [{"n": 1}]}, work); put("assets.json", {})
r16.take_clips = lambda ep, structure, clips: taken.append(clips)
assert r16.take_dropped(work, ep) is False
put("assets.json", {"clips": {"c1": {"src": src}}}); open(src, "w").close()
assert r16.take_dropped(work, ep) is False and not taken
os.remove(src)
assert r16.take_dropped(work, ep) is True and taken == [[{"n": 1}]]
print("ok")`;
  const run = spawnSync(process.env.MINDMAP_PYTHON || "python3", ["-c", script], { cwd: new URL("..", import.meta.url), encoding: "utf8" });
  assert.equal(run.stdout.trim(), "ok", run.stderr);
});

test("a clip YouTube refuses once is asked for again; one refused three times is not taken", () => {
  const run = spawnSync(process.env.MINDMAP_PYTHON || "python3", ["-c", `
import os, subprocess, sys, tempfile; sys.path.insert(0, "tools/news")
from unittest.mock import MagicMock
sys.modules.update({m: MagicMock() for m in ("PIL", "PIL.Image", "PIL.ImageDraw", "PIL.ImageFont")})   # CI has no Pillow; nothing is drawn here
import splice
tmp, asked = tempfile.mkdtemp(), []
splice.time.sleep = lambda s: None
def run(args, **k):
    asked.append(1)
    if len(asked) < refused: open(os.path.join(tmp, "clip3.mp4.part"), "w"); raise subprocess.CalledProcessError(1, args)
    open(os.path.join(tmp, "clip3.mp4"), "w")
splice.subprocess.run = run
item = {"n": 3, "url": "https://youtu.be/a", "start": 1, "end": 2}
refused = 9; assert splice.take_clip(item, tmp) is None and len(asked) == 3
asked.clear(); refused = 3; assert splice.take_clip(item, tmp) == os.path.join(tmp, "clip3.mp4") and len(asked) == 3
`], { cwd: new URL("..", import.meta.url), encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
});
