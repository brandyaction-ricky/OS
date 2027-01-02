import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdtempSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import sharp from "sharp";
import ts from "typescript";
import { carryInserts, insertScene, putInsert, sceneKey, withInserts } from "../lib/myin-scene-inserts.ts";
import { fitFilter, takeInserts } from "../tools/scene-inserts.mjs";

// 장면에 그림 · 영상 넣기 (개발 요청 2026-12-30): any scene takes a PD's own picture or clip in place of what it draws. Only that scene changes;
// a 기획표 written again keeps it on the scene that starts with the same words, and says so when there is none.
const has = (cmd, ...args) => spawnSync(cmd, args).status === 0;
const python = ["python3", "python"].find((name) => has(name, "-c", "import PIL"));
const ffmpeg = has("ffmpeg", "-version") && has("ffprobe", "-version");
const at = "2026-12-30T00:00:00.000Z";
const file = (n, key, over = {}) => ({ n, key, storyboardAt: at, path: `f/our-images/scene-${n}.png`, bytes: 1, by: "u", name: "PD", at, ...over });

test("a file stays on the scene that starts with the same words; a scene that is gone is null", () => {
  const scenes = [{ at: "가" }, { at: "나" }, { at: "다" }], later = "2026-12-31T00:00:00.000Z";
  assert.equal(insertScene(file(3, "다"), scenes, at), 3);
  assert.equal(insertScene(file(3, "다"), [{ at: "가" }, { at: "새 장면" }, { at: "나" }, { at: "다" }], later), 4, "a scene came in before it");
  assert.equal(insertScene(file(3, "다"), scenes.slice(0, 2), later), null);
  assert.equal(sceneKey({ from: "p3s1", to: "p3s2" }), "p3s1", "an r16 scene is known by its sentence");
  assert.equal(sceneKey({ from: 3.2, to: 4 }), "", "seconds are no name");
  const list = putInsert([file(2, "나"), file(3, "다")], file(3, "다", { path: "f/new.mp4" }), scenes, at);
  assert.deepEqual(list.map((x) => x.path), ["f/our-images/scene-2.png", "f/new.mp4"], "one file a scene");
  assert.equal(insertScene(carryInserts([file(3, "p3s1")], true)[0], [{ from: "p1s1" }, { from: "p2s1" }, { from: "p3s1" }], later), null, "a changed 원고 numbers an r16 plan's sentences anew: asked again");
});

test("the job carries the file on its scene only", () => {
  const story = { end: 9, scenes: [{ at: "가", type: "text" }, { at: "나", type: "photo" }] };
  const out = withInserts(story, at, [{ ...file(2, "나"), url: "https://x/y?token=1" }, { ...file(5, "없는"), storyboardAt: "", url: "https://x/z" }]);
  assert.deepEqual(out.scenes, [story.scenes[0], { ...story.scenes[1], insert: { url: "https://x/y?token=1", file: "scene-2.png" } }]);
  assert.deepEqual(story.scenes[1], { at: "나", type: "photo" }, "the saved 기획표 is not changed");
});

test("a photo goes inside a phone or shop page only; the thumbnail stays on the first scene", () => {
  const later = "2026-12-31T00:00:00.000Z", scenes = [{ at: "가", part: "S02", bg: "black" }, { at: "나", part: "S12" }], photo = file(2, "나", { photo: true }), thumb = file(1, "가", { thumb: "t/a.png", bg: "white" });
  assert.equal(insertScene(photo, scenes, at), 2);
  assert.equal(insertScene(photo, [scenes[0], { at: "나", part: "S02" }], later), null, "the scene has no picture place any more: asked again");
  assert.equal(insertScene(thumb, [{ at: "첫 말이 바뀜" }], later), 1);
  const out = withInserts({ scenes }, at, [{ ...photo, url: "https://x/p" }, { ...thumb, url: "https://x/t" }]).scenes;
  assert.deepEqual(out, [{ ...scenes[0], bg: "white", insert: { url: "https://x/t", file: "scene-1.png" } }, { ...scenes[1], photo: { url: "https://x/p", file: "scene-2.png" } }]);
  assert.deepEqual(putInsert([thumb, photo], file(1, "가", { path: "f/own.png" }), scenes, at).map((x) => x.path), [photo.path, "f/own.png"], "a file of the PD's own takes the thumbnail's place");
});

test("the worker makes every file one 1920×1080 picture or silent clip, once", { skip: !ffmpeg && "needs ffmpeg" }, async () => {
  assert.match(fitFilter(1280, 720, false), /crop=1920:1080,setsar=1$/, "16:9 fills the screen");
  assert.match(fitFilter(1080, 1350, false), /overlay=\(W-w\)\/2:465-h\/2/, "a tall one is shown whole, above the subtitles");
  const dir = mkdtempSync(path.join(os.tmpdir(), "inserts-")), make = (name, ...args) => assert.ok(has("ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", ...args, path.join(dir, name)), name);
  make("a.png", "color=red:s=200x300", "-frames:v", "1");
  make("b.mov", "testsrc=s=320x180:r=24:d=0.5", "-pix_fmt", "yuv420p");
  let fetched = 0;
  const get = async (url, to) => { fetched++; copyFileSync(path.join(dir, url), to); };
  const story = () => ({ scenes: [{}, { insert: { url: "a.png", file: "a.png" } }, { insert: { url: "b.mov", file: "b.mov" } }] });
  const first = story(); await takeInserts(first, dir, get);
  assert.deepEqual(first.scenes.map((s) => s.insert && path.basename(s.insert)), [undefined, "a.fit.png", "b.fit.mp4"]);
  await takeInserts(story(), dir, get); assert.equal(fetched, 2, "the preview's file is the full video's");
  const probe = (f) => spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,width,height", "-of", "csv=p=0", f], { encoding: "utf8" }).stdout.trim();
  assert.deepEqual(first.scenes.slice(1).map((s) => probe(s.insert)), ["video,1920,1080", "video,1920,1080"], "no sound of its own");
  const inside = { scenes: [{ part: "S12", photo: { url: "a.png", file: "a.png" } }] }; await takeInserts(inside, dir, get);
  assert.equal(path.basename(inside.scenes[0].photo), "a.photo.png"); assert.equal(probe(inside.scenes[0].photo), "video,200,300", "a photo keeps its shape: the renderer cuts it to the phone");
  await assert.rejects(takeInserts({ scenes: [{ insert: { url: "none.png", file: "none.png" } }] }, dir, get), (e) => e.code === "SCENE_INSERT_FAILED" && /^1번 장면/.test(e.lines[0]));

  if (!python) return;
  // the renderers: the file's own picture in that scene, everything else as it was
  const run = spawnSync(python, ["-c", `
import importlib.util, os, sys
sys.dont_write_bytecode = True
png, mp4 = sys.argv[1:3]
def load(name, f):
    sys.path.insert(0, os.path.dirname(f)); spec = importlib.util.spec_from_file_location(name, f); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m
from PIL import Image
basic = load("basic_render", "tools/basic/render.py"); import look_r11
sc = lambda i, **k: dict({"from": i, "to": i + 1, "part": "S02", "lines": ["가"], "bg": "white"}, **k)
plain = basic.Cut({"look": "r11", "duration": 3, "subtitles": [[0.1, 2.9, "자막"]], "scenes": [sc(0), sc(1), sc(2)]})
cut = basic.Cut({"look": "r11", "duration": 3, "subtitles": [[0.1, 2.9, "자막"]], "scenes": [sc(0), sc(1, insert=png), sc(2, insert=mp4)]})
assert cut.subs == plain.subs and [(r["start"], r["end"]) for r in cut.rows] == [(r["start"], r["end"]) for r in plain.rows] and cut.rows[0] == plain.rows[0]
assert look_r11.still_frame(cut.rows[1], cut.rows[1]["start"]).convert("RGB").tobytes() == Image.open(png).convert("RGB").tobytes()
video = cut.rows[2]; assert len(video["frames"]) == 15, len(video["frames"])
assert set(range(video["start"], video["start"] + 15)) <= set(cut.ticks()), "a clip moves"
assert basic.insert_at(video, video["end"] - 1) == video["frames"][-1], "a short one stays on its last picture"
broll = load("broll_render", "tools/broll/render.py")
story = {"hand": [{"from": 0.5, "to": 1.5, "text": "손"}], "scenes": [{"from": 0, "to": 1, "clip": "a"}, {"from": 1, "to": 2, "black": "1. 장", "insert": png}]}
out = broll.with_inserts(story); assert out["scenes"][0] is story["scenes"][0] and "black" not in out["scenes"][1] and out["scenes"][1]["clip"] == png and [(h["from"], h["to"]) for h in out["hand"]] == [(0.5, 1)]
assert broll.with_inserts({"scenes": story["scenes"][:1], "hand": story["hand"]})["hand"] == story["hand"]
r16 = load("r16", "tools/r16/r16.py")
plan = {"scenes": [{"id": "s1", "type": "say", "from": "start", "to": "p1s1"}, {"id": "s2", "type": "clip", "from": "p1s1", "to": "p1s2", "subs": [["a", "b", "c"]], "need": "x", "broll": "q", "insert": png}, {"id": "s3", "type": "end", "from": "p1s2", "to": "END", "insert": mp4}]}
pics, stock = r16.with_inserts(plan); a, b, c = plan["scenes"]
assert a == {"id": "s1", "type": "say", "from": "start", "to": "p1s1"} and pics == [{"file": png}] and stock == [{"key": "in_b_fit", "file": mp4}]
assert (b["type"], b["img"], b["subs"], b["from"], b["to"], b["insert"]) == ("photo", "media/a.fit.png", [["a", "b", "c"]], "p1s1", "p1s2", True) and "need" not in b and "broll" not in b
assert (c["type"], c["video"]) == ("vtext", "in_b_fit") and not r16.empty_pictures(plan)
`, first.scenes[1].insert, first.scenes[2].insert], { cwd: new URL("..", import.meta.url), encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
});

// ── the OS side, run for real on an in-memory os_records and storage ──
const root = path.resolve(".");
function loadServer(db) {
  globalThis.__sceneInsertsDb = db;
  registerHooks({
    resolve(spec, context, next) {
      if (spec === "@/lib/supabase/server") return { url: "stub:supabase", shortCircuit: true };
      if (spec === "server-only") return { url: "stub:empty", shortCircuit: true };
      if (/^next\/[\w/-]+$/.test(spec) && !context.parentURL?.includes("node_modules")) return next(`${spec}.js`, context);
      const base = spec.startsWith("@/") ? path.join(root, spec.slice(2)) : spec.startsWith(".") && context.parentURL?.startsWith("file:") && !context.parentURL.includes("node_modules") ? path.resolve(path.dirname(new URL(context.parentURL).pathname.replace(/%[0-9A-F]{2}(?:%[0-9A-F]{2})*/gi, decodeURIComponent)), spec) : null;
      const hit = base && [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`].find((f) => existsSync(f) && /\.\w+$/.test(f));
      return hit ? { url: pathToFileURL(hit).href, shortCircuit: true } : next(spec, context);
    },
    load(url, context, next) {
      if (url === "stub:supabase") return { format: "module", shortCircuit: true, source: "export const createServiceSupabase = () => globalThis.__sceneInsertsDb; export const createUserSupabase = createServiceSupabase;" };
      if (url === "stub:empty") return { format: "module", shortCircuit: true, source: "" };
      if (url.endsWith(".json") && !url.includes("node_modules")) return { format: "module", shortCircuit: true, source: `export default ${readFileSync(new URL(url), "utf8")}` };
      if (!/\.tsx?$/.test(url)) return next(url, context);
      return { format: "module", shortCircuit: true, source: ts.transpileModule(readFileSync(new URL(url), "utf8"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX }, fileName: path.basename(url) }).outputText };
    },
  });
  return import("../lib/server/myin-run.ts");
}
function memory(rows, files) {
  const get = (row, key) => key.split(/->>?/).reduce((v, k) => v?.[k], row);
  const from = () => {
    const tests = []; let patch, order, cap = Infinity;
    const run = () => {
      let hit = rows.filter((row) => tests.every((t) => t(row)));
      if (order) hit = [...hit].sort((a, b) => String(a[order[0]]).localeCompare(String(b[order[0]])) * (order[1] ? 1 : -1));
      hit = hit.slice(0, cap);
      if (patch) for (const row of hit) Object.assign(row, structuredClone(patch), { version: row.version + 1, updated_at: new Date().toISOString() });
      return structuredClone(hit);
    };
    const q = { select: () => q, update: (v) => { patch = v; return q; }, eq: (k, v) => { tests.push((r) => get(r, k) === v); return q; }, is: (k) => { tests.push((r) => get(r, k) == null); return q; },
      not: (k) => { tests.push((r) => get(r, k) != null); return q; }, in: (k, list) => { tests.push((r) => list.includes(get(r, k))); return q; }, lt: (k, v) => { tests.push((r) => get(r, k) < v); return q; },
      order: (k, o) => { order = [k, o?.ascending !== false]; return q; }, limit: (n) => { cap = n; return q; },
      maybeSingle: async () => ({ data: run()[0] ?? null, error: null }), then: (ok, no) => Promise.resolve({ data: run(), error: null }).then(ok, no) };
    return q;
  };
  return { from, storage: { from: (bucket) => ({
    createSignedUrl: async (p) => ({ data: { signedUrl: `https://files/${bucket}/${p}` } }), createSignedUploadUrl: async (p) => ({ data: { signedUrl: `https://up/${bucket}/${p}` } }),
    list: async (folder) => ({ data: Object.keys(files).filter((f) => f.startsWith(`${folder}/`)).map((f) => ({ name: f.slice(folder.length + 1), metadata: { size: files[f].length } })) }),
    download: async (p) => ({ data: files[p] ? { text: async () => files[p], arrayBuffer: async () => files[p] } : null }), upload: async (p, body) => { files[p] = body; return { error: null }; }, remove: async (list) => { for (const p of list) delete files[p]; return {}; },
  }) } };
}

test("put in a finished video: only that scene is handed out changed, 전체 영상 만들기 opens again, 「원래대로」 gives the finished video back", async () => {
  const id = "11111111-1111-4111-8111-111111111111", who = "22222222-2222-4222-8222-222222222222", source = "33333333-3333-4333-8333-333333333333";
  const story = { renderer: "basic", look: "r11", duration: 6, scenes: [0, 1, 2].map((i) => ({ from: i * 2, to: i * 2 + 2, at: `${i}번 문구`, part: "S02", lines: ["글"] })) };
  const words = { words: [[0, 1, "가"]], subtitlesAss: "[Events]\nDialogue: 0,0:00:00.00,0:00:02.00,Sub,,0,0,0,,자막", subtitleQc: "", speech: "s", durationSeconds: 6 };
  const files = { "sb.json": JSON.stringify(story), "words.json": JSON.stringify(words) };
  const row = { id, owner_id: who, created_by: who, parent_id: source, record_type: "ai_job", version: 1, status: "done", stage: "final_ready", archived_at: null, created_at: at, updated_at: at, metadata: null };
  const rows = [row], db = memory(rows, files), my = await loadServer(db), actor = { id: who, name: "PD", supabase: db };
  const hex = "a".repeat(64);
  row.metadata = {
    kind: "youtube_myin_v13", runKey: hex, sourceId: source, inputKey: hex, script: { id: source, version: 1 }, scriptMarkdownHash: hex, voiceModel: "s3-pro", voiceReferenceFingerprint: hex, attempts: 0, renderer: "basic", basicLook: "r11",
    paragraphs: [{ index: 0, textHash: hex, status: "ready", path: "v" }], words: { path: "words.json", words: 1, subtitleLines: 1, durationSeconds: 6, at },
    storyboard: { path: "sb.json", at, model: "m", scenes: 3, metaphors: [], cta: [], summary: null, reasons: { metaphors: "", cta: "", summary: "" }, assets: [], fuzzy: [], notes: [] },
    prepared: { path: "p", misses: [], sheets: ["s/1.png"], credits: [], at, cells: [1, 2, 3], storyAt: at }, clipsReview: { by: who, name: "PD", note: "", at },
  };
  const keep = my.presentMyinRun(structuredClone(row));   // the shape is right
  assert.equal(keep.inserts, 0);
  const before = structuredClone(row.metadata);
  row.metadata.final = { video: "v.mp4", srt: "s.srt", bytes: 1, durationSeconds: 6, lufs: -14, peak: -1.5, at, used: { voice: "words.json", storyboard: at, sound: "", subtitles: "", ours: createHash("sha256").update("[]").digest("hex").slice(0, 16), style: "" } };

  const { path: up, uploadUrl } = await my.myinInsertUpload(actor, id, "image/png");
  assert.match(uploadUrl, /our-images\/scene-[0-9a-f-]+\.png$/); files[up] = "png";
  await assert.rejects(my.saveMyinInsert(actor, id, 9, at, up), /찾지 못했어요/);
  await assert.rejects(my.saveMyinInsert(actor, id, 3, at, "other/our-images/scene-x.png"), /다시 올려/);
  await my.saveMyinInsert(actor, id, 3, at, up);
  assert.equal(row.stage, "prep_ready"); assert.equal(row.metadata.prepared.redraw.state, "pending"); assert.ok(row.metadata.final, "the finished video stays");
  const seen = await my.myinInserts(actor, id);
  assert.deepEqual(seen.items.map(({ n, sheet, video, by }) => ({ n, sheet, video, by })), [{ n: 3, sheet: 3, video: false, by: "PD" }]);

  // a render PC from before this does not take it; one that can gets the sheets to draw, with the file on #3 alone
  assert.ok((await my.claimMyinRedraw(db, undefined, true, "pc", true, true, true, true)).idle);
  const job = await my.claimMyinRedraw(db, undefined, true, "pc", true, true, true, true, true);
  assert.deepEqual(job.storyboard.scenes.slice(0, 2), story.scenes.slice(0, 2));
  assert.ok(job.storyboard.scenes[2].insert.url.endsWith(`/${up}`));
  assert.deepEqual({ ...job.storyboard.scenes[2], insert: undefined }, { ...story.scenes[2], insert: undefined }, "its time and words stay");
  // another file while the sheets are being drawn: that drawing is dropped and they are drawn again
  const second = (await my.myinInsertUpload(actor, id, "video/mp4")).path; files[second] = "mp4";
  await my.saveMyinInsert(actor, id, 3, at, second);
  await assert.rejects(my.completeMyinRedraw({ runId: id, lease: job.lease, sheets: 1, cells: [1, 2, 3], drawn: [1, 2, 3], lines: [] }, db));
  assert.deepEqual(row.metadata.inserts.map((x) => x.path), [second]);
  const again = await my.claimMyinRedraw(db, undefined, true, "pc", true, true, true, true, true);
  await my.completeMyinRedraw({ runId: id, lease: again.lease, sheets: 1, cells: [1, 2, 3], drawn: [1, 2, 3], lines: [] }, db);
  assert.equal(row.metadata.prepared.redraw, undefined);

  // the 기획표 written again: found by its first words; gone: said, and kept
  const later = "2026-12-31T00:00:00.000Z";
  files["sb2.json"] = JSON.stringify({ ...story, scenes: [story.scenes[0], { ...story.scenes[1], at: "새 장면" }, story.scenes[1], story.scenes[2]] });
  row.metadata.storyboard = { ...row.metadata.storyboard, path: "sb2.json", at: later };
  assert.equal((await my.myinInserts(actor, id)).items[0].n, 4);
  files["sb2.json"] = JSON.stringify({ ...story, scenes: story.scenes.slice(0, 2) });
  assert.equal((await my.myinInserts(actor, id)).items[0].n, null);
  await my.saveMyinInsert(actor, id, 2, later, second);
  assert.deepEqual(row.metadata.inserts.map((x) => [x.n, x.key]), [[2, "1번 문구"]], "put in another scene, once");

  Object.assign(row.metadata, { storyboard: before.storyboard });
  await my.dropMyinInsert(actor, id, second);
  assert.equal(row.metadata.inserts, undefined); assert.equal(row.stage, "final_ready", "nothing differs from the finished video");
  // 첫 화면에 썸네일 그대로: the confirmed A whole on its own colour in the first scene; a changed thumbnail is said; off gives the finished video back
  assert.deepEqual((await my.myinInserts(actor, id)).thumb, { ready: false, changed: false });
  await assert.rejects(my.putMyinThumb(actor, id), /A 최종 썸네일을 먼저/);
  const png = (color, w = 1280, h = 720) => sharp({ create: { width: w, height: h, channels: 3, background: color } }).composite([{ input: { create: { width: 200, height: 200, channels: 3, background: "#ff0000" } }, left: 540, top: 260 }]).png().toBuffer();
  files["t/a.png"] = await png("#fafafa"); files["t/b.png"] = await png("#101010");
  const make = { id: "44444444-4444-4444-8444-444444444444", parent_id: source, record_type: "content_package", archived_at: null, created_at: at, metadata: { packageKind: "yp_make", yp: { thumbs: { A: { path: "t/a.png", name: "A" } } } } };
  rows.push(make);
  assert.ok(my.presentMyinRun(structuredClone(row)).thumbFirst);
  await my.putMyinThumb(actor, id);
  const [first] = row.metadata.inserts, still = files[first.path];
  assert.deepEqual([first.n, first.thumb, first.bg, row.stage], [1, "t/a.png", "white", "prep_ready"]);
  const { data, info } = await sharp(still).removeAlpha().raw().toBuffer({ resolveWithObject: true }), pixel = (x, y) => [...data.subarray((y * info.width + x) * 3, (y * info.width + x) * 3 + 3)];
  assert.deepEqual([info.width, info.height, pixel(5, 5), pixel(960, 440), pixel(960, 1000)], [1920, 1080, [250, 250, 250], [255, 0, 0], [250, 250, 250]]);
  const shown = await my.claimMyinRedraw(db, undefined, true, "pc", true, true, true, true, true);
  assert.deepEqual([shown.storyboard.scenes[0].bg, shown.storyboard.scenes[0].lines, Boolean(shown.storyboard.scenes[0].insert), Boolean(shown.storyboard.scenes[1].insert)], ["white", ["글"], true, false]);
  make.metadata.yp.thumbs.A.path = "t/b.png";
  assert.deepEqual((await my.myinInserts(actor, id)).thumb, { ready: true, changed: true });
  await my.putMyinThumb(actor, id);
  assert.deepEqual(row.metadata.inserts.map((x) => [x.thumb, x.bg]), [["t/b.png", "black"]], "one thumbnail, the subtitle bar that reads on a dark one");
  // a photo needs a phone or shop page
  const pic = (await my.myinInsertUpload(actor, id, "image/png")).path; files[pic] = "png";
  await assert.rejects(my.saveMyinInsert(actor, id, 2, at, pic, true), /휴대폰 · 상세페이지 · 후기 장면에/);
  files["sb.json"] = JSON.stringify({ ...story, scenes: [story.scenes[0], { ...story.scenes[1], part: "S12", items: ["가", "나"], objects: ["shirt"] }, story.scenes[2]] });
  await my.saveMyinInsert(actor, id, 2, at, pic, true);
  assert.deepEqual((await my.myinInserts(actor, id)).items.map((x) => [x.n, x.photo, x.thumb]), [[1, false, true], [2, true, false]]);
  await my.dropMyinInsert(actor, id, pic); await my.dropMyinInsert(actor, id, row.metadata.inserts[0].path);
  assert.equal(row.stage, "final_ready", "off again: nothing differs from the finished video");

  row.stage = "final_pending"; row.status = "backlog";
  await assert.rejects(my.myinInsertUpload(actor, id, "image/png"), /만드는 중/); await assert.rejects(my.putMyinThumb(actor, id), /만드는 중/);
});

test("the button is only where the renderer can show it, and the four render steps ask for a computer that can", () => {
  const read = (name) => readFileSync(name, "utf8"), media = read("app/api/v1/content/youtube-automation/media/route.ts"), worker = read("tools/youtube-media-worker.mjs");
  assert.match(read("components/myin-v13-panel.tsx"), /inserts=\{run\.inserts \?\? null\}/);
  for (const step of ["prep", "redraw", "clips", "final"]) {
    assert.match(media, new RegExp(`z\\.literal\\("myin_${step}_claim"\\)[^\\n]*inserts: z\\.literal\\(true\\)\\.optional\\(\\)`));
    assert.match(worker, new RegExp(`action: "myin_${step}_claim"[^\\n]*\\.\\.\\.insertClaim`));
  }
  assert.match(read("components/myin-scene-notes.tsx"), /drawn\?\.scenes\.includes\(n\) && sheets\.drawn\.scenes\.length < cells\.length \?/, "「다시 그린 장면」 only where some were kept");
  assert.match(read("tools/r16/engine/2026-12-30-insert.patch"), /\+    const red = sc\.filter\(o => o\.x\.insert \|\|/);
});
