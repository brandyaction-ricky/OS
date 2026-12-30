import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import { askedPhotos, checkScreen, SCREEN_EXAMPLE, SCREEN_PARTS, SCREEN_ROWS, screenFields, webSource } from "../lib/screen-storyboard.ts";
import { SCREEN_MOMENTS, SCREEN_PHOTOS, screenLicenseOk } from "../lib/screen-stock.ts";
import { checkBroll } from "../lib/broll-storyboard.ts";
import { myinCreditsBlock, myinPhotoCreditLines, myinPhotoFetchUrl, myinPhotoFolders, myinPrepPhotos } from "../lib/myin-storyboard.ts";

const spoken = (text, step = 0.7) => { const list = text.split(" "); return { words: list.map((w, i) => [i * step, i * step + step * 0.8, w]), durationSeconds: list.length * step }; };
const input = spoken("친구가 또 예약을 부탁했어요 거절했더니 바로 서운하다고 해요 알고 보니 나를 메뉴판으로 보고 있었어요 이제 부탁은 물어보고 받기로 했어요 끝", 0.8);
const start = (word) => Math.round(input.words.find((w) => w[2] === word)[0] * 1000) / 1000;
const good = () => ({ scenes: [
  { at: "친구가 또", cols: [[{ kind: "chat", id: "c", title: "대학 친구들", members: 5, messages: [{ who: "서연", text: "이번에도 예약 부탁!" }, { who: "me", text: "미안 이번엔 못 하겠어", at: "거절했더니" }, { who: "서연", text: "와 좀 **서운하다**", at: "서운하다고", id: "m" }] }]], labels: [{ at: "서운하다고", text: "바로 날아옴", on: "m>서운하다", tone: "red" }] },
  { at: "알고 보니", cols: [[{ kind: "window", title: "나", rows: [{ text: "예약", right: "0원" }, { text: "정산", right: "0원", at: "메뉴판으로" }, { text: "운전", at: "메뉴판으로" }] }], [{ kind: "photo", photo: "국밥" }]] },
  { at: "이제 부탁은", cols: [[{ kind: "sign", text: "부탁" }], [{ kind: "phone", title: "나", rows: [{ text: "부탁", right: { text: "다 됨", change: [{ at: "물어보고", text: "물어봄" }] }, id: "r" }, { text: "거절", switch: { on: false, at: "받기로" } }] }]], boxes: [{ at: "물어보고", on: "r" }] }] });
const issues = (change) => { const board = good(); change(board.scenes, board); return checkScreen(board, input).issues.join(" / "); };

test("익숙한 화면: phrases become seconds inside their scene, keys become files, scenes follow each other to the end", () => {
  const { story, issues, assets } = checkScreen(good(), input);
  assert.deepEqual(issues, []);
  assert.deepEqual([story.renderer, story.look, story.subtitles.length], ["broll", "screen", 0]);
  assert.deepEqual(story.scenes.map((s) => s.from), [0, start("알고"), start("이제")]); assert.deepEqual(story.scenes.map((s) => s.to), [start("알고"), start("이제"), 16]);
  assert.equal(story.scenes[0].cols[0][0].messages[1].at, start("거절했더니"));
  assert.equal(story.scenes[2].cols[1][0].rows[0].right.change[0].at, start("물어보고"));
  const [, second, third] = story.scenes[1].cols[0][0].rows;
  assert.equal(second.at, start("메뉴판으로")); assert.equal(third.at, Math.round((second.at + 0.35) * 1000) / 1000, "two lines on one phrase come up one after the other");
  assert.equal(story.scenes[1].cols[1][0].stock, "gukbap.jpg");
  assert.equal(story.scenes[1].source, "사진 LWY, CC BY 2.0", "a photo that asks for credit is named on the screen");
  assert.deepEqual(assets.map((a) => [a.file, a.use]), [["사진:국밥", "장면 2"]]);
  assert.deepEqual(checkScreen(story.asked, input).story, story, "a 수정 요청 hands the list back as it was written");
});

test("익숙한 화면: what the check sends back", () => {
  const chat = (s) => s[0].cols[0][0];
  for (const [change, says] of [
    [(s) => { chat(s).messages[1].at = 3.2; }, "초가 아니라"],
    [(s) => { chat(s).messages[1].at = "물어보고"; }, "이 장면 안에 없어요"],
    [(s) => { delete chat(s).messages[2].at; }, "윗줄보다 먼저 떠요"],
    [(s) => { chat(s).messages[0].who = "유재석"; }, "who는"],
    [(s) => { s[0].labels[0].text = "바로 날아옴."; }, "마침표"],
    [(s) => { s[0].labels[0].on = "x"; }, "이 장면에 적은 id"],
    [(s) => { s[0].labels[0].on = "m>반갑다"; }, "낱말 「반갑다」"],
    [(s) => { s[0].labels[0].text = "열일곱 글자가 넘어가는 아주 긴 라벨입니다"; }, "17자까지"],
    [(s) => { chat(s).messages[2].text = "와 좀 **서운하다"; }, "짝이 안 맞아요"],
    [(s) => { s[1].color = "red"; }, "없는 칸"],
    [(s) => { s[1].cols[0][0].color = "red"; }, "없는 칸이에요: color"],
    [(s) => { s[1].cols[0][0].rows[0].row = "menu"; }, "row는"],
    [(s) => { s[1].cols[1][0] = { kind: "photo", photo: "a.jpg" }; }, "「a.jpg」이 없어요"],
    [(s) => { s[1].cols[1][0] = { kind: "clip", clip: "웃는-고양이" }; }, "창고에 없어요"],
    [(s) => { s[1].cols[1][0] = { kind: "web", url: "http://a.com/x", find: [{ id: "w", text: "abc" }] }; }, "https로"],
    [(s) => { s[1].cols[1][0] = { kind: "web", url: "https://hbr.org/a", find: [{ id: "w", text: "What Is" }] }; }, "source에 매체"],
    [(s) => { s.splice(1, 2); }, "하나뿐"],
    [(s) => { s[1].cols = [[{ kind: "say", text: "가만히" }]]; delete s[2].cols[1][0].rows[0].right; delete s[2].cols[1][0].rows[1].switch; delete s[2].boxes; s.splice(2, 1); }, "화면이 그대로예요"],
  ]) assert.ok(issues(change).includes(says), `${says} ← ${issues(change)}`);
  assert.ok(checkScreen({ scenes: [{ at: "친구가", clip: "a" }, { at: "알고", clip: "b" }] }, input).issues[0].includes("list부터 다시"), "a B-roll table on this look asks for the new card");
  assert.ok(checkBroll(good(), { ...input, clips: new Map() }).issues[0].includes("list부터 다시"), "and the other way round");
});

test("익숙한 화면: the card's example passes its own check, and the card names every field from the same table", () => {
  const said = spoken("운동 앱을 지웠다가 다시 깔고 알림도 꺼 놨어요 주말마다 같은 말을 해요 쉬고 싶다고 하루 종일 누워 있어요 의지가 아니라 순서 문제예요 정말로요 습관이라는 말은 원래 되풀이하는 행동이에요 진짜로요 그래서 신발부터 꺼내 둬요 첫 번째 순서예요 자");
  const photo = { kind: "situations", file: "shoes.jpg", url: "https://images.unsplash.com/a", source: "Photo by A (https://unsplash.com/@a) on Unsplash", license: "Unsplash 라이선스", use: "" };
  const { story, issues, assets } = checkScreen(SCREEN_EXAMPLE, { ...said, assets: [photo] });
  assert.deepEqual(issues, []);
  assert.equal(story.scenes[3].source, "Wikipedia “Habit”, CC BY-SA 4.0");
  assert.equal(story.scenes[4].source, undefined, "Unsplash asks for no line on the screen");
  assert.deepEqual(assets.map((a) => a.file), ["움짤:Speech:-Stage-Fright-and-What-to-Do-About-It-(1949)", "캡처:en.wikipedia.org/wiki/Habit", "shoes.jpg"]);
  assert.ok(checkScreen(SCREEN_EXAMPLE, said).issues.join().includes("shoes.jpg"), "a photo nobody found is sent back");
  for (const x of [...Object.values(SCREEN_PARTS), ...Object.values(SCREEN_ROWS)]) assert.ok(x.about && screenFields(x.of));
  assert.match(readFileSync("lib/server/screen-storyboard-job.ts", "utf8"), /stop\(\[\.\.\.asked\.issues, .*\n[\s\S]*await myinUnsplashPhoto\(/, "photos are looked up only when nothing else is wrong");
});

test("익숙한 화면: photos and sources — the AI writes no address, and every source reaches the description", () => {
  assert.deepEqual(askedPhotos([{ file: "a.jpg", query: "old shoes", use: "신발" }]).issues, []);
  for (const [item, says] of [[{ file: "../a.jpg", query: "x" }, "file은"], [{ file: "a.jpg", query: "x", url: "https://x" }, "url는 적지"], [{ file: "a.jpg" }, "하나만"], [{ file: "a.jpg", query: "x", commons: "y" }, "하나만"]])
    assert.ok(askedPhotos([item]).issues.join().includes(says), says);
  assert.ok(["CC0", "Public domain", "CC BY 2.0", "CC BY-SA 4.0", "퍼블릭 도메인"].every(screenLicenseOk) && !["CC BY-NC 2.0", "CC BY-ND 4.0", "CC BY-NC-SA 4.0", "GFDL", "사용 조건 확인 필요"].some(screenLicenseOk));
  assert.ok(Object.values(SCREEN_PHOTOS).every((p) => screenLicenseOk(p.license)) && Object.values(SCREEN_MOMENTS).every((m) => m.count >= 24 && m.about));
  assert.equal(webSource("https://en.wiktionary.org/wiki/secure").name, "Wiktionary “secure”"); assert.equal(webSource("https://hbr.org/1996/11/what-is-strategy"), null);
  const listed = [{ kind: "situations", file: "shoes.jpg", url: "https://thumb.wikimedia.org/a.jpg", source: "A", license: "CC0", use: "" }, { kind: "situations", file: "사진:국밥", url: "https://commons.wikimedia.org/wiki/File:Gukbap.jpg", source: "LWY", license: "CC BY 2.0", use: "장면 2" }];
  const story = checkScreen({ ...good(), assets: [] }, input).story; story.scenes[1].cols[1][0] = { kind: "photo", image: "shoes.jpg" };
  assert.deepEqual([...myinPhotoFolders(story)], [["shoes.jpg", ["situations"]]]);
  assert.deepEqual(myinPrepPhotos(myinPhotoFolders(story), listed, () => true, {}).map((p) => p.file), ["shoes.jpg"], "a source line is not a file to bring");
  assert.ok(myinPhotoFetchUrl(listed[0].url));
  const lines = myinPhotoCreditLines({ renderer: "broll", storyboard: { assets: listed }, assets: { "shoes.jpg": { decision: "approved" } } });
  assert.match(myinCreditsBlock(lines), /- A · CC0 · https[^\n]+\n- LWY · CC BY 2\.0 · https/);
});

test("익숙한 화면: the renderer takes a clip's own stretch, a listed photo and a stock one", () => {
  const py = spawnSync("python3", ["-c", `
import sys, tempfile, pathlib, types
pil = types.ModuleType("PIL"); pil.Image = pil.ImageOps = pil.ImageDraw = None; sys.modules["PIL"] = pil
sys.path.insert(0, "tools/screen"); import render
d = pathlib.Path(tempfile.mkdtemp()); page, stock = d / "page", d / "stock"; page.mkdir(); (stock / "a").mkdir(parents=True); (stock / "m").mkdir()
for i in range(60): (stock / "m" / f"s_q_{i}.jpg").touch()
made = []; render.gray = lambda f: made.append(f.name)
class Bad:
    def __getattr__(self, n): raise OSError()
pil.Image = Bad(); pil.ImageOps = Bad()
story = {"scenes": [{"from": 0, "to": 3, "cols": [[{"kind": "clip", "clip": "s_q", "start": 10, "count": 20}], [{"kind": "photo", "image": "x.jpg"}, {"kind": "photo", "stock": "kjj.jpg"}]]}, {"from": 3, "to": 5, "cols": [[{"kind": "clip", "clip": "s_q", "start": 50, "count": 20}]]}]}
lines = render.materials(story, page, stock, d / "photos", d / "cap")
a, b = story["scenes"][0]["cols"], story["scenes"][1]["cols"]
assert a[0][0]["count"] == 20 and b[0][0]["count"] == 10, story
assert [p["image"] for p in a[1]] == ["p1.jpg", "p2.jpg"] and made == ["p1.jpg", "p2.jpg"], made
assert [l.split("] ")[1] for l in lines] == ["사진 자리: x.jpg", "사진 자리: kjj.jpg"], lines`], { encoding: "utf8" });
  assert.equal(py.status, 0, py.stderr);
  assert.equal(spawnSync("python3", ["tools/screen/capture.py"], { encoding: "utf8" }).stdout.trim(), "ok", "only public https pages are opened");
});

test("익숙한 화면: only a PC with the engine takes it, from the voice to the full video", () => {
  const run = readFileSync("lib/server/myin-run.ts", "utf8"), media = readFileSync("app/api/v1/content/youtube-automation/media/route.ts", "utf8"), worker = readFileSync("tools/youtube-media-worker.mjs", "utf8");
  assert.match(run, /\(can\.screen \|\| !onScreens\(run\)\) && \(can\.s3 \|\| run\.voiceModel === DRAMA\);/); assert.match(run, /voices\(\{ short, broll, basic, r16, screen, s3: s3 \|\| Boolean\(owner\) \}\)\(run\) && voiceFilter/);
  assert.equal((run.match(/draws\(short, broll, basic, r16, screen, inserts\)\(run\)/g) ?? []).length, 4);
  assert.equal((media.match(/Boolean\(input\.screen\)[,)]/g) ?? []).length, 5);
  assert.match(worker, /job\.storyboard\?\.look === "screen" \? screen : broll/);
  assert.match(worker, /"--photos", path\.join\(work, "assets", "situations"\), "--captures"/); assert.equal((worker.match(/hasPhotos\(job\)/g) ?? []).length, 2);
  assert.match(readFileSync("lib/server/youtube-process-upload.ts", "utf8"), /storyboardLook === "screen" \? `\\n\\n\$\{screenNotice\}`/);
});
