import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { r16ClipIds, r16LengthIssues, r16Moment, r16Notes, r16PictureIssues, r16PlanIssues, r16SourceIssues } from "../lib/r16-plan.ts";

const T = ["say", "split", "end"];
const good = { format: "view", vtone: "bw", scenes: [
  { id: "s001", type: "say", from: "start", to: "p0s2" },
  { id: "s002", type: "split", from: "p0s2", to: "end" },
  { id: "s003", type: "end", from: "end", to: "END" }] };

test("r16 plan: a chained plan of known templates passes", () => assert.deepEqual(r16PlanIssues(good, T), []));

test("r16 plan: gaps, unknown templates, the skeleton marker and a missing end are caught", () => {
  const bad = { draft: true, scenes: [{ id: "s001", type: "say", from: "p0s0", to: "p0s2" }, { id: "s002", type: "clip", from: "p0s3", to: "END" }] };
  const issues = r16PlanIssues(bad, T).join(" / ");
  for (const part of ["draft", "엔진에 없는 틀 「clip」", "≠ 다음 장면 from", "첫 장면 from은 start", "마지막 장면은 end 틀"]) assert.ok(issues.includes(part), part);
  assert.deepEqual(r16PlanIssues({}, T), ["scenes가 비었습니다"]);
});

test("r16 voice: heard words line up with the 원고 sentences, a changed 원고 is named", () => {
  const script = `
import sys; sys.path.insert(0, "tools/r16")
from r16 import voice_items
st = {"blocks": [{"type": "par", "chapter": "도입", "sents": [{"id": "p0s0", "text": "커피 한 잔 마시기도 전에 초안이 나와요."}, {"id": "p0s1", "text": "신나서 팀장님한테 보냅니다."}]}]}
words = [[0, .3, "커피"], [.3, .5, "한"], [.5, .7, "잔"], [.7, 1.2, "마시기도"], [1.2, 1.5, "전에"], [1.5, 1.9, "초환이"], [1.9, 2.3, "나와요"], [2.6, 3, "신나서"], [3, 3.6, "팀장님한테"], [3.6, 4.2, "보냅니다"]]
rows = voice_items(st, words)
assert [r[0]["id"] for r in rows] == ["p0s0", "p0s1"]
assert rows[0][1][-1][2] == "나와요" and rows[1][1][0][2] == "신나서", rows
st["blocks"][0]["sents"][1]["text"] = "전혀 다른 문장이 여기 들어왔습니다."
try: voice_items(st, words); raise SystemExit("no error")
except ValueError as e: assert "p0s1" in str(e)
`;
  const run = spawnSync(process.env.MINDMAP_PYTHON || "python3", ["-c", script], { cwd: new URL("..", import.meta.url), encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
});

// 말끝이 끊겨요 (요청 2026-12-23) · 문장 사이가 길어요 (직원 QA 2026-12-30): a sentence ends where its sound does, up to 0.35 s past its last word.
test("r16 voice: a sentence keeps its last sound, never the next one's first; the subtitles keep where the words are said", () => {
  const script = `
import array, json, os, sys, tempfile, wave; sys.path.insert(0, "tools/r16")
import r16
from types import SimpleNamespace
par = lambda n, chapter, *texts: {"type": "par", "chapter": chapter, "sents": [{"id": f"p{n}s{i}", "text": t} for i, t in enumerate(texts)]}
st = {"blocks": [par(0, "하나", "가나다", "라마바", "사아자"), par(1, "하나", "차카타"), par(2, "둘", "파하", "거너")]}
words = [[1, 2, "가나다"], [2.5, 3, "라마바"], [3.1, 4, "사아자"], [4.1, 5, "차카타"], [7, 8, "파하"], [9.6, 10, "거너"]]
loud = [(1, 2.2), (2.5, 5.5), (7, 8), (9.6, 10.1)]   # 거너 dies away in 0.1 s, 가나다 in 0.2; from 라마바 to past 차카타 it never does
cuts = []
r16.subprocess = SimpleNamespace(run=lambda cmd, **k: cuts.append((cmd[-1], float(cmd[5]), float(cmd[7]))))
work = tempfile.mkdtemp(); ep = os.path.join(work, "r16")
for d in ("r16/voice", "r16/build", "voice/os_myin", "voice/os_voice"): os.makedirs(os.path.join(work, d))
with wave.open(os.path.join(work, "voice", "os_voice", "voice.wav"), "wb") as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(1000)
    w.writeframes(array.array("h", [3000 if any(a <= i / 1000 < b for a, b in loud) else 3 for i in range(12000)]).tobytes())
json.dump(st, open(os.path.join(ep, "structure.json"), "w")); json.dump(words, open(os.path.join(work, "voice", "os_myin", "words.json"), "w"))
r16.cut_voice(work, ep)
near = lambda a, b: len(a) == len(b) and all(abs(x - y) < 0.021 for x, y in zip(a, b))
# one file per paragraph with the engine's own margin around it, inside its chapter; the chapter's last one keeps its whole sound
assert [os.path.basename(f) for f, _, _ in cuts] == ["par000.wav", "par001.wav", "par002.wav"]
assert near([v for _, a, b in cuts for v in (a, b)], [.95, 4.4, 3.7, 5.35, 6.95, 10.15]), cuts
items = json.load(open(os.path.join(ep, "voice", "voice.json")))["items"]
start = dict((os.path.basename(f), a) for f, a, _ in cuts)
real = lambda key: [i[key] + start[i["file"]] for i in items]
assert near(real("start"), [1, 2.5, 3.1, 4.1, 7, 9.6]) and near(real("said"), [2, 3, 4, 5, 8, 10]), items
# a next sentence 0.1 s away is not entered, in the same paragraph (3.1) or the next (4.1); a sound that never dies is looked for 0.35 s
assert near(real("end"), [2.2, 3.06, 4.06, 5.35, 8, 10.1]), real("end")
assert not r16.cut_before(ep)
for i in items: del i["said"]
json.dump({"items": items}, open(os.path.join(ep, "voice", "voice.json"), "w")); assert r16.cut_before(ep), "an episode cut before is cut again"
`;
  const run = spawnSync(process.env.MINDMAP_PYTHON || "python3", ["-c", script], { cwd: new URL("..", import.meta.url), encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
});

// 근거 대목이 원문 캡처 대신 글 장면 (직원 QA 2026-12-30)
test("r16 원문 캡처: each [글]'s own address, its 원문 in pieces, and a cut that takes whole lines", () => {
  const script = `
import sys; sys.path.insert(0, "tools/r16")
import r16
from r16 import crop_box, engine_markup, public, quote_parts, source_urls
md = "\\\\[글 1] 편지\\n\\\\> 원문: 가\\n\\\\> 출처: [주주 편지](https://a.example/1989.html) · 3쪽\\n\\\\[낭독]\\n말 https://b.example/x\\n\\\\[글 2] 앞과 같은 글\\n> 원문: 나\\n\\\\[클립 1] 영상\\n> 출처: https://c.example/v\\n\\\\[글 3] 기사\\n> 출처: 신문 https://d.example/n?a=1&amp;b=2)"
assert source_urls(engine_markup(md)) == {"g1": "https://a.example/1989.html", "g3": "https://d.example/n?a=1&b=2"}, source_urls(engine_markup(md))
assert quote_parts("An assistant that helps ... explained the whole of it") == ["An assistant that helps", "explained the whole of it"]
assert quote_parts("Buy … low") == ["Buy … low"]
assert not public("http://127.0.0.1/a") and not public("http://192.168.0.7/") and not public("file:///etc/hosts")
line = lambda n, x=0, w=400: [x, n * 30, w, 20]
rows = [line(n) for n in (0, 1, 2, 3, 4, 5, 6)] + [line(9), line(10)]
# two lines before and after, each whole; the words around the marked ones on its line are in
assert crop_box(rows, [line(3, 120, 90)]) == [0, 26, 400, 174]
# the paragraph ends one line after: the next one, 40 px down, stays out
assert crop_box(rows, [line(6, 50, 60)]) == [0, 116, 400, 204]
# 짧은 원문 하나는 가운데로, 자리를 정해 둔 것 · 둘 · 긴 것은 그대로
caps = {"g1a": {"h": 168.5}, "g2a": {"h": 700}}
at = lambda s: (r16.lower_source(s, caps), s["docs"][0].get("y"))[1]
art = lambda *docs: {"type": "article", "docs": [dict(d) for d in docs]}
assert at(art({"key": "g1a", "s": 1.4})) == 310 and at(art({"key": "g2a", "s": 1.4})) == 110
assert at(art({"key": "g1a", "y": 200})) == 200 and at(art({"key": "g1a"}, {"key": "g2a"})) is None and at(art({"key": "g9a"})) is None
`;
  const run = spawnSync(process.env.MINDMAP_PYTHON || "python3", ["-c", script], { cwd: new URL("..", import.meta.url), encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  const plan = { scenes: [{ id: "s001", type: "say" }, { id: "s002", type: "article", docs: [{ key: "g1a", also: [{ key: "g1b" }] }, { key: "g9a" }] }] };
  assert.deepEqual(r16SourceIssues(plan, ["g1a", "g1b", "g2a"]).map((line) => line.slice(0, 15)), ["원문 캡처 「g2a」를 보여", "s002: docs의 key"]);
  assert.deepEqual(r16SourceIssues({ scenes: [{ id: "s001", type: "say" }] }, undefined), []);
  const told = ["원문 캡처 글 2: 출처 페이지를 열지 못했어요. 그 대목은 글 화면으로 나와요"];
  assert.deepEqual(r16Notes(told.map((line) => `그리기 오류 ${line}`)), { misses: [], notes: told });
});

// 최신정보형 on r16 (대표 2026-12-21 「정보형도 바로 진행」): the OS editor's 「\[클립 1]」 marks reach the engine as 「**[클립 1]**」.
test("r16 정보형: the OS 원고's escaped marks become the engine's markup; 낭독 lines and quotes are untouched", () => {
  const script = `
import sys; sys.path.insert(0, "tools/r16")
from r16 import engine_markup
md = "## 도입\\n\\n\\\\[클립 1] NBC · 약 6초\\n\\n\\\\> 원문: \\"So\\"\\n\\n> 자막: 신입 수준입니다.\\n\\n\\\\[낭독]\\n\\n방금 이 말을 한 사람은 사장입니다.\\n\\n↳ 자막: 27%\\n\\n\\\\[글 2] 보고서\\n\\n\\\\[쪽지] 첫 계단\\n\\n//"
out = engine_markup(md).split("\\n")
assert out[2] == "**[클립 1]** NBC · 약 6초", out
assert out[4] == '> 원문: "So"' and out[6] == "> 자막: 신입 수준입니다." and out[8] == "**[낭독]**", out
assert out[10] == "방금 이 말을 한 사람은 사장입니다." and out[12] == "↳ 자막: 27%", out
assert out[14] == "**[글 2]** 보고서" and out[16] == "**[쪽지]** 첫 계단" and out[18] == "//", out
`;
  const run = spawnSync(process.env.MINDMAP_PYTHON || "python3", ["-c", script], { cwd: new URL("..", import.meta.url), encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
});

test("r16 정보형: the plan offers the engine for 최신정보형 too; the voice claim brings the whole 원고 and its clips", async () => {
  const { ypR16 } = await import("../lib/youtube-process/stages.ts");
  assert.equal(ypR16({ format: "pulling", pullStyle: "news", engine: "r16" }), true);
  assert.equal(ypR16({ format: "pulling", pullStyle: "view", engine: "r16" }), true);
  assert.equal(ypR16({ format: "pulling", pullStyle: "lecture", engine: "r16" }), false);
  assert.equal(ypR16({ format: "pulling", pullStyle: "news" }), false);
  const { readFile } = await import("node:fs/promises");
  const run = await readFile(new URL("../lib/server/myin-run.ts", import.meta.url), "utf8");
  assert.match(run, /if \(run\.renderer !== "r16" \|\| !run\.news\) return \{\};/);
  assert.match(run, /\.\.\.await r16NewsFor\(service, run\),/, "words claim");
  const worker = await readFile(new URL("../tools/youtube-media-worker.mjs", import.meta.url), "utf8");
  assert.match(worker, /r16Prepare\(work, job\.r16News\)/);
  assert.match(worker, /news \? "info" : "view"/);
  assert.match(worker, /code > 40 && code <= 90 \? `NEWS_CLIP_FAILED_\$\{code - 40\}`/, "a clip that cannot be taken stops with the 기본 화면's clip message");
});

// 배경 그림 (2026-12-22): the engine draws no video while a scene waits for a picture, and nobody fills one after the plan.
test("r16 pictures: an empty place, an unknown, 세로 or excluded clip, and the same 촬영본 twice go back to the AI", () => {
  const clips = new Map([["aaaaaaaaaaaa-001", { excluded: false }], ["aaaaaaaaaaaa-002", { excluded: false }], ["bbbbbbbbbbbb-001", { excluded: false, portrait: true }], ["cccccccccccc-001", { excluded: true }]]);
  const issues = (scenes) => r16PictureIssues({ scenes }, clips);
  assert.deepEqual(issues([{ id: "s001", type: "vtext", need: "밤 창가", broll: "aaaaaaaaaaaa-001" }, { id: "s002", type: "say" }, { id: "s003", type: "frameq", need: "x", img: "need/a.jpg" }]), []);
  assert.match(issues([{ id: "s001", need: "밤 창가" }])[0], /^s001: 그림 자리\(need\)가 비어 있습니다/);
  assert.match(issues([{ id: "s001", broll: "dddddddddddd-001" }])[0], /쓸 수 없는/);
  assert.match(issues([{ id: "s001", broll: "cccccccccccc-001" }])[0], /쓸 수 없는/);
  assert.match(issues([{ id: "s001", broll: "bbbbbbbbbbbb-001" }])[0], /세로 영상/);
  assert.match(issues([{ id: "s001", broll: "aaaaaaaaaaaa-001" }, { id: "s002", broll: "aaaaaaaaaaaa-002" }])[0], /^s002: .*s001와 같은 촬영본/);
  // a template that shows no video: the clip would be thrown away
  const templates = { say: { takes: "lines" }, vtext: { takes: "video(스톡 키) · lines" } };
  assert.deepEqual(r16PictureIssues({ scenes: [{ id: "s001", type: "vtext", need: "밤", broll: "aaaaaaaaaaaa-001" }, { id: "s002", type: "say" }] }, clips, templates), []);
  assert.match(r16PictureIssues({ scenes: [{ id: "s001", type: "say", need: "밤", broll: "aaaaaaaaaaaa-001" }] }, clips, templates)[0], /틀 「say」는 배경 영상을 보여 주지 않습니다/);
  assert.match(r16PictureIssues({ scenes: [{ id: "s001", type: "say", need: "밤" }] }, clips, templates)[0], /틀 「say」/);
  assert.deepEqual(r16PictureIssues(null, clips), []);
  assert.deepEqual(r16ClipIds({ scenes: [{ broll: "a" }, {}, { broll: "" }] }), ["a"]);
});

test("r16 pictures: the render PC puts each cut clip behind its scene; one it could not cut stays empty and is named", () => {
  const script = `
import sys; sys.path.insert(0, "tools/r16")
from r16 import place_broll, empty_pictures, covered, left_out, unmark, PLAIN
plan = {"scenes": [{"id": "s001", "type": "vtext", "need": "밤", "broll": "aa-001"}, {"id": "s002", "type": "say", "need": "길", "broll": "bb-001"}, {"id": "s003", "type": "say"}, {"id": "s004", "type": "frameq", "need": "책"}], "broll_clips": {"aa-001": {"file": "a.mp4", "start": 1, "end": 4}, "bb-001": {"file": "b.mp4", "start": 0, "end": 3}}}
out, stock = place_broll(plan, lambda cid, clip: "/x/" + clip["file"] if cid == "aa-001" else None)
assert "broll_clips" not in out
assert out["scenes"][0] == {"id": "s001", "type": "vtext", "broll": "aa-001", "video": "br_aa_001"}, out
assert stock == [{"key": "br_aa_001", "file": "/x/a.mp4", "broll": "aa-001"}]
assert empty_pictures(out) == ["s002", "s004"], empty_pictures(out)
# letters over a face: only a vtext can lose its clip, and then it is plain words with nothing left to fill
scenes = [{"id": "s001", "type": "say"}, {"id": "s002", "type": "vtext", "broll": "aa-001", "need": "밤"}, {"id": "s003", "type": "frameq", "broll": "bb-001"}]
rows = [{"i": 1, "t": 3, "probs": [{"kind": "얼굴 가림", "text": "내년엔"}]}, {"i": 2, "t": 5, "probs": [{"kind": "얼굴 가림", "text": "왜"}]}, {"i": 0, "t": 1, "probs": [{"kind": "대비", "text": "x"}]}]
assert covered({"scenes": scenes}, rows) == {"s002": "aa-001"}
# told only while the plan still asks for that clip: a scene the AI has changed since is not brought up again
assert left_out({"scenes": scenes}, {"s002": "aa-001"}) == ["s002"]
assert left_out({"scenes": [{"id": "s002", "type": "say"}]}, {"s002": "aa-001"}) == [] and left_out({"scenes": [{"id": "s002", "type": "vtext", "broll": "cc-001"}]}, {"s002": "aa-001"}) == []
bare, stock = place_broll({"scenes": scenes[1:2], "broll_clips": {"aa-001": {"file": "a.mp4", "start": 0, "end": 1}}}, lambda *a: "/x", ["s002"])
assert bare["scenes"] == [{"id": "s002", "type": "vtext"}] and stock == [] and empty_pictures(bare) == []
# a template that cannot draw the emphasis marks would show them
assert "twocol" in PLAIN and "say" not in PLAIN
assert unmark({"cols": [{"word": "[[업]]"}, {"word": "그 [[일@p1s1:일]]"}], "items": [["p1s1", "직함"]]}) == {"cols": [{"word": "업"}, {"word": "그 일"}], "items": [["p1s1", "직함"]]}
assert place_broll({"scenes": [{"id": "s001"}]}, None) == ({"scenes": [{"id": "s001"}]}, [])
`;
  const run = spawnSync(process.env.MINDMAP_PYTHON || "python3", ["-c", script], { cwd: new URL("..", import.meta.url), encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
});

test("r16 pictures: only a PC with the clip warehouse takes an r16 video, and an empty place stops with its own reason", async () => {
  const { readFile } = await import("node:fs/promises");
  const worker = await readFile(new URL("../tools/youtube-media-worker.mjs", import.meta.url), "utf8");
  assert.match(worker, /const r16Claim = r16Root && brollRoot && /);
  assert.match(worker, /code === 4 \? "R16_PICTURES_MISSING" : code === 5 \? "R16_CHECKS_CAUGHT"/);
  const { myinStop } = await import("../lib/myin-stop.ts");
  for (const code of ["R16_PICTURES_MISSING", "R16_CHECKS_CAUGHT"]) assert.match(myinStop(code).next, /수정 요청/);
});

test("r16 pictures: a clip the engine already left out is told, not counted — it neither sends the storyboard back nor holds the full video", async () => {
  const { readFile } = await import("node:fs/promises");
  // the line exactly as tools/r16/r16.py writes it and the worker sends it
  const r16 = await readFile(new URL("../tools/r16/r16.py", import.meta.url), "utf8");
  const words = r16.match(/f"\{i\}: (글자가 클립 속 얼굴을 가려서[^"]*)"/)[1];
  assert.deepEqual(r16Notes([`그리기 오류 s016: ${words}`, "그리기 오류 0:12.0 「업」 글자가 칸을 넘쳐요", "그리기 오류 s004: 그림 자리가 비어 있어요. 이대로는 영상을 만들지 않아요"]),
    { misses: ["그리기 오류 0:12.0 「업」 글자가 칸을 넘쳐요", "그리기 오류 s004: 그림 자리가 비어 있어요. 이대로는 영상을 만들지 않아요"], notes: [`s016: ${words}`] });
  const run = await readFile(new URL("../lib/server/myin-run.ts", import.meta.url), "utf8");
  const prep = run.slice(run.indexOf("export async function completeMyinPrep"), run.indexOf("export async function failMyinPrep"));
  assert.ok(prep.indexOf("bundle.misses = misses;") > 0 && prep.indexOf("bundle.misses = misses;") < prep.indexOf("const gate ="), "taken out before the 렌더 전 관문 and the stage");
});

// The engine has one quality, so ③ already draws the whole 1080p video (36 minutes for 8.8, 2026-12-23): ④ checks again and takes it.
test("r16 full video: taken from the preview when nothing it is drawn from changed; one changed file, or a check that catches something, is never skipped", () => {
  const script = `
import json, os, sys, tempfile; sys.path.insert(0, "tools/r16")
import r16
work = tempfile.mkdtemp(); ep = os.path.join(work, "r16"); build = os.path.join(ep, "build"); out = os.path.join(work, "out.mp4"); plan = os.path.join(work, "plan.json")
put = lambda name, text: (os.makedirs(os.path.dirname(os.path.join(build, name)), exist_ok=True), open(os.path.join(build, name), "w").write(text))
for f in ("index.html", "scenes.js", "tpl.js", "render.js", "media/mix.mp3", "media/stills/s001.jpg", "fonts/a.woff2"): put(f, f)
put("timeline.js", 'const TL={"subs": [{"s": 0, "e": 1, "t": "가"}]};'); put("plan.json", '{"scenes": []}'); put("check.json", '{"bad": []}')
json.dump({"scenes": []}, open(plan, "w"))
ran = []
def engine(ep, *steps):
    ran.append(steps)
    if "mp4" in steps: put("r16.mp4", "drawn %d" % len(ran))
    return 0
r16.engine, r16.put_plan = engine, lambda work, plan_file: (ep, [])
r16.subprocess.run = lambda cmd, **k: open(cmd[-1], "w").write("new sound" if "0:v:0" in cmd else "small")
draws = lambda: sum("mp4" in s for s in ran)
r16.video(work, plan, out, "--small"); assert draws() == 1 and open(out).read() == "small"
r16.video(work, plan, out, "--small"); assert draws() == 1, "the same preview again"
first = open(os.path.join(build, "r16.mp4")).read()
r16.video(work, plan, out); assert draws() == 1 and open(out).read() == first, "the full video is the preview's own file"
assert [s for s in ran if "check" in s and "look" in s].__len__() == 3, "every check ran each time"
r16.video(work, plan, out); assert draws() == 1 and open(out).read() == first, "made again: the drawn file is still there"
put("media/mix.mp3", "other sound"); put("timeline.js", 'const TL={"subs": [{"s": 0, "e": 1, "t": "가"}], "sound": {"lufs": -14}};')
r16.video(work, plan, out); assert draws() == 1 and open(out).read() == "new sound", "only the sound is made again"
# 최신정보형: its clips go when the video is in the OS and come back as other bytes of the same part
news = lambda end: json.dump({"clips": [{"n": 1, "url": "u", "start": 1, "end": end}]}, open(os.path.join(work, "r16-news.json"), "w"))
news(5); put("media/c1.webm", "part"); r16.video(work, plan, out); assert draws() == 2
put("media/c1.webm", "the same part again"); put("media/mix.mp3", "quieter"); r16.video(work, plan, out); assert draws() == 2 and open(out).read() == "new sound"
news(6); r16.video(work, plan, out); assert draws() == 3, "another part of the clip is drawn"
put("timeline.js", 'const TL={"subs": [{"s": 0, "e": 2, "t": "가"}]};')
r16.video(work, plan, out); assert draws() == 4, "a changed subtitle is drawn"
put("media/stills/s001.jpg", "other picture")
r16.video(work, plan, out); assert draws() == 5, "a changed still picture is drawn"
put("check.json", '{"bad": [["자막", "넘침"]]}')
try: r16.video(work, plan, out); raise SystemExit("no stop")
except SystemExit as e: assert e.code == 5, e.code
assert draws() == 5
`;
  const run = spawnSync(process.env.MINDMAP_PYTHON || "python3", ["-c", script], { cwd: new URL("..", import.meta.url), encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
});

test("r16 lengths: seconds come from the plan input; scenes past 6 s are counted, a scene of only video keeps 2–4 s", () => {
  const sents = Array.from({ length: 12 }, (_, i) => ({ id: `p0s${i}`, t: [i * 5, i * 5 + 4], words: [["가게", i * 5], ["가게를", i * 5 + 2]] }));
  const input = { dur: 63, blocks: [{ type: "par", id: "p0", sents }, { type: "clip", id: "c1", t: 60 }] };
  for (const [at, sec] of [["start", 0], ["p0s2", 10], ["p0s2$", 14], ["p0s2:가게#2", 12], ["p0s2*0.5+0.3", 12.3], ["c1", 60], ["end", 60], ["END", 63], ["p0s2@1", null], ["p9s0", null]]) assert.equal(r16Moment(input, at), sec, at);
  const chain = (cuts, extra = {}) => ({ scenes: cuts.slice(1).map((to, i) => ({ id: `s${i}`, type: "say", from: cuts[i], to, ...extra[i] })) });
  const even = [...sents.map((s) => s.id), "end"];
  assert.deepEqual(r16LengthIssues(chain(even), input), []);
  const long = ["p0s0", "p0s2", "p0s4", "p0s6", "p0s7", "p0s8", "p0s9", "p0s10", "p0s11", "end"];
  assert.match(r16LengthIssues(chain(long), input).join(), /6\.7초입니다.*9개 중 3개입니다\. 4분의 1\(2개\).*s0 10\.0초/);
  assert.match(r16LengthIssues(chain(even, { 1: { type: "vtext", broll: "a" } }), input).join(), /s1: 배경 영상만 나오는 장면이 5\.0초/);
  assert.deepEqual(r16LengthIssues(chain(even, { 1: { type: "vtext", broll: "a", lines: [["p0s1", "가게"]] } }), input), []);
});

test("r16 clips: pictures are drawn in between only where the clip repeats or runs out before its scene", () => {
  const script = `
import sys; sys.path.insert(0, "tools/r16")
from r16 import moment, motion
assert motion(30, 180, 180, 6, 5) == "fps=30" and motion(59.94, 360, 358, 6, 6) == "fps=30"
for rate, frames, kept, need in ((25, 150, 150, 5), (23.98, 144, 144, 5), (30, 180, 144, 5), (30, 180, 180, 8)): assert "minterpolate=fps=30" in motion(rate, frames, kept, 6, need), (rate, need)
assert "setpts=1.0000*PTS" in motion(25, 150, 150, 6, 5) and "setpts=1.3667*PTS" in motion(30, 180, 180, 6, 8)
tl = {"iv": {"dur": 9, "marks": {"start": 0, "p0s1": 2, "p0s1$": 6, "p0s1@1": 3}}, "words": {"p0s1": [["가게", 2], ["가게를", 4]]}}
assert [moment(tl, a) for a in ("start", "p0s1", "p0s1$", "p0s1@1", "p0s1:가게#2", "p0s1*0.5+0.5", "END", "p0s1:없음", "p9")] == [0, 2, 6, 3, 4, 4.5, 9, None, None]
`;
  const run = spawnSync(process.env.MINDMAP_PYTHON || "python3", ["-c", script], { cwd: new URL("..", import.meta.url), encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
});

// 배경음악이 하나도 안 들어가요 (요청 2026-12-23): the engine found no song folder and made the video without a word.
test("r16 music: the PD is told each song and its terms, or that there is none; neither holds the video", () => {
  const script = `
import json, os, sys, tempfile; sys.path.insert(0, "tools/r16")
from r16 import music
ep = tempfile.mkdtemp(); os.makedirs(ep + "/build"); songs = tempfile.mkdtemp()
json.dump([{"file": "music_06_a.mp3", "role": "opening", "start": 0, "note": "Last Sunrise · 작가 (표기 불필요)"}], open(songs + "/음악목록.json", "w"))
os.environ["MUSIC_DIRS"] = songs
head = "| 구간 | 시간 | 역할 | 곡 | 곡 길이 |\\n|---|---|---|---|---|\\n"
put = lambda rows: open(ep + "/build/음악_배치표.md", "w", encoding="utf-8").write(head + rows)
print(json.dumps(music(ep)))
put("곡이 없습니다 — MUSIC_DIRS 를 주세요\\n\\n[]"); print(json.dumps(music(ep)))
put("| 도입 · 본론 | 0:00.1~2:30.9 | opening | list · music_06_a.mp3 | 3:26.8 |\\n| 끝 | 12:30.9~13:32.3 | body | os · 2_본론_긴 이름.mp3 | 3:07.1 |\\n"); print(json.dumps(music(ep)))
`;
  const run = spawnSync(process.env.MINDMAP_PYTHON || "python3", ["-c", script], { cwd: new URL("..", import.meta.url), encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  const [unmade, none, laid] = run.stdout.trim().split("\n").map((line) => JSON.parse(line));
  assert.match(none[0], /^배경음악이 없어요/); assert.deepEqual(unmade, none);
  assert.deepEqual(laid, ["배경음악 0:00~2:30 Last Sunrise · 작가 (표기 불필요)", "배경음악 12:30~13:32 2_본론_긴 이름.mp3 · 출처 기록 없음"]);
  // as the worker sends them
  assert.deepEqual(r16Notes([...none, ...laid].map((line) => `그리기 오류 ${line}`)), { misses: [], notes: [...none, ...laid] });
});
