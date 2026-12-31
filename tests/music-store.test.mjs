import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { applyMusicChange, keepMusic, musicChange, musicGap, musicPlaceOf, musicPlaces, ownTracks, pickMusic, placeSummary, placeTracks, songState, songTrack, strayMusic, tracksMusic } from "../lib/music-store.ts";

const id = (n) => `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`;
const CH = id(900), VIEW = `${CH}:view`;
const song = (n, slots = [], more = {}) => ({ id: id(n), title: `곡${n}`, artist: "작가", path: `music/${id(n)}.mp3`, seconds: 110, start: 10, source: "Artlist", memo: "", slots: slots.map((s) => s.includes(":") ? s : `${VIEW}:${s}`), added: { by: "가", at: "2026-12-24T00:00:00Z" }, ...more });
const who = { name: "가", now: "2026-12-24T00:00:00Z", newId: id(1) };
const python = (script) => {
  const run = spawnSync(process.env.MINDMAP_PYTHON || "python3", ["-c", script], { cwd: new URL("..", import.meta.url), encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  return run.stdout.trim().split("\n").map((row) => JSON.parse(row));
};

test("a song waits until someone gives it a place, needs its source for that, and leaves every video's choice once taken out", () => {
  let store = applyMusicChange({ songs: [], moods: {} }, { action: "add", path: `music/${id(1)}.mp3`, title: "새 곡", artist: "", source: "", memo: "", start: 0, seconds: 100 }, who);
  assert.equal(songState(store.songs[0]), "waiting");
  const give = (roles) => applyMusicChange(store, { action: "slots", id: id(1), place: VIEW, roles }, who);
  assert.throws(() => give(["body"]), /출처를 적어야/);
  store = applyMusicChange(store, { action: "edit", id: id(1), title: "새 곡", artist: "", source: "Artlist", memo: "", start: 5 }, who);
  store = give(["opening", "body"]);
  assert.equal(songState(store.songs[0]), "ready");
  assert.deepEqual(placeSummary(store.songs, VIEW), { opening: 1, body: 1, ending: 0, bodySeconds: 95 });
  assert.throws(() => applyMusicChange(store, { action: "edit", id: id(1), title: "새 곡", artist: "", source: "", memo: "", start: 5 }, who), /출처를 비울 수 없어요/);
  store = applyMusicChange(store, { action: "out", id: id(1), reason: "너무 밝음" }, who);
  assert.equal(songState(store.songs[0]), "out");
  assert.equal(pickMusic(store.songs, VIEW, 600, [], who.now), null);
  assert.throws(() => give(["body"]), /다시 쓰기/);
  assert.equal(songState(applyMusicChange(store, { action: "back", id: id(1) }, who).songs[0]), "ready");
  assert.equal(musicChange.safeParse({ action: "add", path: "../secret.mp3", title: "x", artist: "", source: "", memo: "", start: 0, seconds: 100 }).success, false);
});

test("a video gets one 오프닝, one 엔딩 and 본론 songs until it is filled, those rested longest first", () => {
  const songs = [song(1, ["opening"]), song(2, ["body"]), song(3, ["body"]), song(4, ["body"]), song(5, ["ending"]), song(6, []), song(7, [`${CH}:news:body`])];
  const picked = pickMusic(songs, VIEW, 190, [id(2), id(3)], who.now);
  assert.deepEqual(picked.songs.map((s) => [s.key, s.role, s.title]), [["music_101", "opening", "곡1"], ["music_102", "body", "곡4"], ["music_103", "body", "곡3"], ["music_104", "ending", "곡5"]]);
  assert.equal(picked.short, undefined);
  // 본론 songs fill the video by themselves (요청 2026-12-31: 오프닝 · 엔딩 were counted whole and one 본론 song came round again)
  assert.deepEqual(pickMusic(songs, VIEW, 390, [id(2), id(3)], who.now).songs.map((s) => s.title), ["곡1", "곡4", "곡3", "곡2", "곡5"]);
  // made again with too few of them: the ones it had stay in front
  assert.deepEqual(pickMusic(songs, VIEW, 390, [], who.now, [id(1), id(3), id(5)]).songs.map((s) => s.title).slice(0, 2), ["곡1", "곡3"]);
  assert.equal(pickMusic(songs, VIEW, 9_000, [], who.now).short, true);
  assert.equal(pickMusic(songs, `${CH}:basic`, 390, [], who.now), null);
  // made again: the same songs with today's start second; another pick once one of them lost its place
  assert.equal(keepMusic(songs.map((s) => ({ ...s, start: 20 })), picked, VIEW).songs[0].start, 20);
  assert.equal(keepMusic(songs.map((s) => s.id === id(4) ? { ...s, slots: [] } : s), picked, VIEW), null);
});

test("every 롱폼 engine has a place; 숏폼 and 익숙한 화면 have none", () => {
  assert.deepEqual([{}, { news: {} }, { renderer: "r16" }, { renderer: "broll" }, { renderer: "basic" }].map((run) => musicPlaceOf(CH, run)), [VIEW, `${CH}:news`, VIEW, `${CH}:broll`, `${CH}:basic`]);
  assert.deepEqual([{ layout: "short" }, { renderer: "web" }, { renderer: "broll", settings: { look: "screen" } }].map((run) => musicPlaceOf(CH, run)), [null, null, null]);
  const places = musicPlaces([{ id: CH, name: "채널", longform: "basic", formats: ["long"] }, { id: id(901), name: "숏폼 채널", formats: ["short"] }]);
  assert.ok(places.length && places.every((p) => p.key.startsWith(CH)));
});

test("관점 전달형: the staff AI is offered the place's songs and a saved 기획표's songs are found again", () => {
  const songs = [song(1, [`${CH}:broll:body`]), song(2, ["body"]), song(3, [], { out: { reason: "", by: "가", at: who.now } })];
  assert.deepEqual(placeTracks(songs, `${CH}:broll`).map((t) => t.file), [songTrack(songs[0])]);
  assert.deepEqual(tracksMusic(songs, ["calm.mp3", songTrack(songs[0])], `${CH}:broll`, who.now).songs.map((s) => [s.id, s.role]), [[id(1), "body"]]);
  assert.equal(tracksMusic(songs, ["calm.mp3"], `${CH}:broll`, who.now), null);
});

// 직원 문의 2026-12-25: an Artlist plan covers one registered channel, so its songs must not reach another channel's video.
test("a song kept to one channel: no place elsewhere, places elsewhere dropped when it is set, and every pick leaves it out", () => {
  const OTHER = id(901), there = `${OTHER}:view`;
  const set = (store, only) => applyMusicChange(store, { action: "edit", id: id(1), title: "곡1", artist: "작가", source: "Artlist", memo: "", start: 10, ...(only === undefined ? {} : { only }) }, who);
  const slots = (store, place, roles) => applyMusicChange(store, { action: "slots", id: id(1), place, roles }, who);
  let store = set({ songs: [song(1, ["opening", `${there}:body`])], moods: {} }, CH);
  assert.deepEqual(store.songs[0].slots, [`${VIEW}:opening`]);
  assert.throws(() => slots(store, there, ["body"]), /다른 채널에서만 쓰는 곡/);
  store = slots(store, there, []);   // taking it off is always possible
  assert.equal(set(store).songs[0].only, CH, "a screen open since before this keeps the limit");
  assert.equal("only" in set(store, "").songs[0], false);
  // a slot left over from anywhere still plays nothing
  const left = [song(1, [`${there}:body`, `${there}:opening`], { only: CH })];
  assert.equal(pickMusic(left, there, 100, [], who.now), null);
  assert.deepEqual(placeTracks(left, there), []);
  assert.deepEqual(placeSummary(left, there), { opening: 0, body: 0, ending: 0, bodySeconds: 0 });
  assert.equal(applyMusicChange({ songs: [], moods: {} }, { action: "add", path: `music/${id(1)}.mp3`, title: "새 곡", artist: "", source: "", memo: "", start: 0, seconds: 9, only: CH }, who).songs[0].only, CH);
  assert.equal(musicChange.safeParse({ action: "edit", id: id(1), title: "곡1", artist: "", source: "", memo: "", start: 0, only: "브랜디액션" }).success, false);
});

test("a video moved to another channel names its songs that may not follow: the store's and the engine's own five", async () => {
  const songs = [song(1, ["opening"], { only: CH }), song(2, ["body"])], both = [id(1), id(2)];
  assert.deepEqual(strayMusic(songs, both, [], id(901), false), ["곡1 · 작가"]);
  assert.deepEqual(strayMusic(songs, both, [], CH, true), []);
  assert.deepEqual(strayMusic(songs, [], [songTrack(songs[0]), "broll_hey.mp3", "bgm_main.mp3"], id(901), false), ["곡1 · 작가", "Hey · Ziv Moran"]);
  assert.deepEqual(strayMusic(songs, [], ["broll_hey.mp3"], CH, true), []);
  assert.deepEqual(ownTracks(true).length - ownTracks(false).length, 5);
  assert.ok(ownTracks(false).every((track) => !track.file.startsWith("broll_")) && ownTracks(false).length === 8);
  const { checkBroll } = await import("../lib/broll-storyboard.ts");
  const words = Array.from({ length: 30 }, (_, i) => [i, i + 0.8, `말${i}`]), clips = ["a", "b"].map((c) => `${c.repeat(12)}-001`);
  const issues = (track, tracks) => checkBroll({ scenes: clips.map((clip, i) => ({ at: `말${i * 15}`, clip })), music: [{ at: "", track }] },
    { words, durationSeconds: 30, clips: new Map(clips.map((clip) => [clip, { file: `${clip}.mov`, start: 0, end: 40, place: clip, excluded: false, reason: "" }])), tracks }).issues;
  assert.deepEqual(issues("broll_hey.mp3", ownTracks(true)), []);
  assert.match(issues("broll_hey.mp3", ownTracks(false)).join(), /목록에 없는 곡: broll_hey/);
  // asked again at the preview and right before the upload
  assert.match(readFileSync("lib/server/music-store.ts", "utf8"), /known: \[\.\.\.own, \.\.\.decided\]/);
  const upload = readFileSync("lib/server/youtube-process-upload.ts", "utf8");
  assert.ok(upload.indexOf("MUSIC_CHANNEL_ONLY") > 0 && upload.indexOf("MUSIC_CHANNEL_ONLY") < upload.indexOf("openUploadSession(ownerId, connectedChannel, input"));
});

const worker = await import(`../tools/youtube-media-worker.mjs?music=${Date.now()}`);
const run = (songs) => songs.map(([role, n], i) => ({ key: `music_${101 + i}`, id: id(n), role, title: `곡${n}`, artist: "작가", source: "Artlist", seconds: 110, start: i }));

test("the render PC fetches a video's songs once and drops the list when the video has none", async (t) => {
  const work = mkdtempSync(path.join(os.tmpdir(), "music-work-"));
  let fetched = 0;
  t.mock.method(globalThis, "fetch", async () => { fetched += 1; return new Response("song"); });
  const job = { music: { short: true, songs: run([["opening", 1], ["body", 2]]).map((s) => ({ ...s, ext: "mp3", url: "https://example.test/a?token=x" })) } };
  await worker.takeSongs(job, work);
  const songs = await worker.takeSongs(job, work);
  assert.equal(fetched, 2);
  assert.ok(songs.every((s) => existsSync(s.file) && !s.url));
  assert.deepEqual(worker.songsOf(work), songs);
  assert.ok(!readFileSync(path.join(work, "music", "songs.json"), "utf8").includes("token"));
  await worker.takeSongs({}, work);
  assert.deepEqual(worker.songsOf(work), []);
  // the full video of a 풀링 run with its scenes changed never sees a new ③: its songs are topped up there, and a job with no list keeps those of ③
  const final = readFileSync("tools/youtube-media-worker.mjs", "utf8").split("export async function processMyinFinal")[1];
  assert.ok(final.indexOf("if (job.music) await takeSongs(job, work);") > 0 && final.indexOf("if (job.music) await takeSongs(job, work);") < final.indexOf("await drawerOf(job)(job"));
  assert.match(readFileSync("lib/server/myin-run.ts", "utf8").split("export async function claimMyinFinal")[1], /run\.renderer === "r16" && run\.music \? await musicForRun/);
});

test("기본 화면: the store's songs play in the parts the engine's match cut, its own song stays where none was decided", () => {
  const scene = (why, key) => ({ type: "bars", music: { key, start: 4, why } });
  const story = { scenes: [scene("오프닝 · 밝음", "music_01"), { type: "bars" }, scene("1 사례 · 밝음", "music_02"), scene("5 연구 · 중간", "music_03"), scene("6 방법 · 밝음", "music_04"), scene("엔딩 · 밝음", "music_05")] };
  const report = ["| 곡 키 | 시각 |", ...story.scenes.filter((s) => s.music).map((s) => `| ${s.music.key} | 0:00 | 40초 | ${s.music.why.split(" · ")[0]} | 밝음 | 옛 곡 · 옛 작가 (4초) | 이유 |`)].join("\n");
  const laid = worker.storeMusic(story, report, run([["opening", 1], ["body", 2], ["body", 3]]));
  assert.deepEqual(laid.story.scenes.map((s) => s.music?.key), ["music_101", undefined, "music_102", "music_102", "music_103", "music_05"]);
  assert.equal(laid.story.scenes[4].music.start, 2);
  const rows = laid.report.split("\n");
  assert.equal(rows[1], "| music_101 | 0:00 | 40초 | 오프닝 | 밝음 | 곡1 · 작가 (0초) | 이유 |");
  assert.match(rows[5], /music_05 .*옛 곡/);
  assert.equal(story.scenes[0].music.key, "music_01");
});

test("관점 전달형: a store song in the 기획표 becomes its file, the engine's own songs stay", () => {
  const songs = run([["body", 1]]).map((s) => ({ ...s, file: "/w/music/a.mp3" }));
  const story = { music: [{ track: songTrack(songs[0]), start: 1 }, { track: "calm.mp3", start: 0 }] };
  assert.deepEqual(worker.storeTracks(story, songs).music.map((m) => m.track), ["/w/music/a.mp3", "calm.mp3"]);
  const [played] = python(`
import json, sys, types; sys.path.insert(0, "tools/broll")
from render import music_tracks
print(json.dumps([str(f) for _, f, _ in music_tracks({"music": [{"track": "/w/music/a.mp3", "from": 0}, {"track": "calm.mp3", "from": 9}]}, types.SimpleNamespace(music_dir="/pkg/bgm", music=None))]))
`);
  assert.deepEqual(played, ["/w/music/a.mp3", "/pkg/bgm/calm.mp3"]);
});

test("r16: only the store's songs play, never this PC's own; none means no music, and a new choice is timed again", () => {
  const work = mkdtempSync(path.join(os.tmpdir(), "music-r16-")), pc = mkdtempSync(path.join(os.tmpdir(), "music-pc-"));
  mkdirSync(path.join(work, "music")); mkdirSync(path.join(work, "r16", "build"), { recursive: true });
  writeFileSync(path.join(pc, "음악목록.json"), JSON.stringify([{ file: "o.mp3", role: "opening", start: 0 }, { file: "b.mp3", role: "body", start: 0 }, { file: "e.mp3", role: "ending", start: 0 }]));
  const list = (short) => writeFileSync(path.join(work, "music", "songs.json"), JSON.stringify({ songs: run([["opening", 1], ["body", 2]]).map((s) => ({ ...s, file: `/w/${s.key}.mp3` })), ...(short ? { short } : {}) }));
  const ask = () => python(`
import json, os, sys; os.environ["MUSIC_DIRS"] = ${JSON.stringify(pc)}; sys.path.insert(0, "tools/r16")
import r16
text = r16.store_songs(${JSON.stringify(work)}); ep = ${JSON.stringify(path.join(work, "r16"))}
print(json.dumps([[os.path.basename(r["file"]), r["role"], r["src"]] for r in json.loads(text)] if text else None)); print(json.dumps(r16.new_songs(ep, text)))
open(ep + "/build/store_songs.json", "w").write(text); print(json.dumps(r16.new_songs(ep, text))); print(json.dumps(os.environ["MUSIC_DIRS"]))
`);
  const own = path.join(work, "music", "r16");
  // an episode timed before says nothing of its songs: they may be this PC's, so it is timed again without them
  assert.deepEqual(ask(), [[], true, false, own]);
  list(false);
  assert.deepEqual(ask(), [[["music_101.mp3", "opening", "list"], ["music_102.mp3", "body", "list"]], true, false, own]);
  list(true);
  assert.deepEqual(ask()[0].map(([file]) => file), ["music_101.mp3", "music_102.mp3"]);
});

test("the slots of a place with no song are named before a video is made; a full place is not", () => {
  const place = { key: VIEW, channel: "채널", look: "관점형" };
  assert.deepEqual(musicGap([], place), { place: "채널 · 관점형", empty: ["오프닝", "본론", "엔딩"] });
  assert.deepEqual(musicGap([song(1, ["opening"]), song(2, ["body"]), song(3, ["ending"], { out: { reason: "", by: "가", at: who.now } })], place), { place: "채널 · 관점형", empty: ["엔딩"] });
  assert.equal(musicGap([song(1, ["opening", "body", "ending"])], place), null);
  assert.equal(musicGap([], undefined), null);
});

test("베마이: 오프닝 first, 엔딩 last, 본론 between, changing where a scene starts and covering the whole video", () => {
  const [all, one, edges] = python(`
import json, sys; sys.path.insert(0, "tools/basic")
from render import song_plan
S = lambda *roles: [{"role": r, "n": i} for i, r in enumerate(roles)]
starts = [i * 7.0 for i in range(60)]
for songs in (S("opening", "body", "body", "ending"), S("body"), S("opening", "ending")): print(json.dumps([[s["n"], a, b] for s, a, b in song_plan(songs, 400, starts)]))
`);
  assert.deepEqual(all.map(([n]) => n), [0, 1, 2, 3]);
  assert.ok(all.every(([, a, b], i) => a % 7 === 0 && b > a && (i === 3 ? b === 400 : b === all[i + 1][1])));
  assert.deepEqual(one, [[0, 0, 400]]);
  assert.deepEqual([edges[0][1], edges[0][2] === edges[1][1], edges[1][2]], [0, true, 400]);
});

test("each company setting has a record of its own: the store once shared 콘텐츠 저장 위치's and wrote over it", () => {
  const owners = new Map();
  for (const file of readdirSync("lib/server", { recursive: true }).filter((name) => String(name).endsWith(".ts"))) {
    for (const [, id] of readFileSync(path.join("lib/server", String(file)), "utf8").matchAll(/const (?:RECORD|STORE)_ID = "([0-9a-f-]{36})"/g)) owners.set(id, [...(owners.get(id) ?? []), String(file)]);
  }
  assert.ok(owners.size >= 4);
  assert.deepEqual([...owners.values()].filter((files) => files.length > 1), []);
  const server = readFileSync("lib/server/music-store.ts", "utf8");
  assert.match(server, /\.update\(\{ metadata, updated_by: actor\.id \}\)\.eq\("id", RECORD_ID\)\.eq\("metadata->>kind", KIND\)/);
});
