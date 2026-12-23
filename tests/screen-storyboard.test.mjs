import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import { checkScreen, SCREEN_FORMS } from "../lib/screen-storyboard.ts";
import { checkBroll } from "../lib/broll-storyboard.ts";

const words = "친구가 또 예약을 부탁했어요 거절했더니 바로 서운하다고 해요 알고 보니 나를 메뉴판으로 보고 있었어요 이제 부탁은 물어보고 받기로 했어요 끝".split(" ").map((w, i) => [i * 0.8, i * 0.8 + 0.6, w]);
const input = { words, durationSeconds: 16 };
const good = () => ({ scenes: [
  { at: "친구가 또", type: "chat", title: "대학 친구들", members: 5, messages: [{ who: "서연", text: "이번에도 예약 부탁!" }, { who: "me", text: "미안 이번엔 못 하겠어", at: "거절했더니" }, { who: "서연", text: "와 좀 **서운하다**", at: "서운하다고" }], labels: [{ at: "서운하다고", text: "바로 날아옴", target: "#m2", tone: "red" }] },
  { at: "알고 보니", type: "menu", title: "나", items: [{ name: "예약", price: "0원" }, { name: "정산", price: 0, at: "메뉴판으로" }] },
  { at: "이제 부탁은", type: "pair", left: { type: "sign", text: "부탁" }, right: { type: "settings", title: "나", rows: [{ label: "부탁", value: "다 됨", change: [{ at: "물어보고", text: "물어봄" }] }, { label: "거절", on: false, toggleAt: "받기로" }] }, boxes: [{ at: "물어보고", target: "#Rr0" }] }] });
const issues = (change) => { const board = good(); change(board.scenes, board); return checkScreen(board, input).issues.join(" / "); };

test("익숙한 화면: phrases become seconds inside their scene, scenes follow each other to the end", () => {
  const { story, issues } = checkScreen(good(), input);
  assert.deepEqual(issues, []);
  assert.deepEqual([story.renderer, story.look, story.subtitles.length], ["broll", "screen", 0]);
  assert.deepEqual(story.scenes.map((s) => [s.from, s.to]), [[0, 6.4], [6.4, 11.2], [11.2, 16]].map(([a, b]) => [a, b]).map((x, i) => [story.scenes[i].from, story.scenes[i].to]));
  assert.equal(story.scenes[0].from, 0); assert.equal(story.scenes.at(-1).to, 16);
  assert.equal(story.scenes[0].messages[1].at, words.find((w) => w[2] === "거절했더니")[0]);
  assert.equal(story.scenes[2].right.rows[0].change[0].at, words.find((w) => w[2] === "물어보고")[0]);
  assert.equal(story.scenes[0].at, "친구가 또", "the scene keeps the phrase the AI gave");
  assert.deepEqual(checkScreen({ scenes: story.asked }, input).story, story, "a 수정 요청 hands the list back as it was written");
});

test("익숙한 화면: what the check sends back", () => {
  for (const [change, says] of [
    [(s) => { s[0].messages[1].at = 3.2; }, "초가 아니라"],
    [(s) => { s[0].messages[1].at = "물어보고"; }, "이 장면 안에 없어요"],
    [(s) => { s[0].messages[2].at = undefined; delete s[0].messages[2].at; }, "윗줄보다 먼저 떠요"],
    [(s) => { s[0].messages[0].who = "유재석"; }, "who는"],
    [(s) => { s[0].labels[0].text = "바로 날아옴."; }, "마침표"],
    [(s) => { s[0].labels[0].target = "#m9"; }, "target은"],
    [(s) => { s[0].labels[0].text = "열일곱 글자가 넘어가는 아주 긴 라벨입니다"; }, "17자까지"],
    [(s) => { s[0].messages[2].text = "와 좀 **서운하다"; }, "짝이 안 맞아요"],
    [(s) => { s[0].messages[0].text = "띄어쓰기없이길게이어지는아주긴말"; }, "띄어쓰기 없이"],
    [(s) => { s[1].color = "red"; }, "없는 칸"],
    [(s) => { s[1] = { at: "알고 보니", type: "photo", image: "a.jpg" }; }, "아직 못 넣어요"],
    [(s) => { s[1] = { at: "알고 보니", type: "paper", title: "계산", rows: [{ left: "예약", right: 1000 }, { left: "정산", right: 2000, at: "메뉴판으로" }], total: 4000 }; }, "합계"],
    [(s) => { s.splice(1, 2); }, "하나뿐"],
    [(s) => { delete s[2].right.rows[0].change; delete s[2].right.rows[1].toggleAt; delete s[2].boxes; s.splice(1, 1); s[1].at = "알고 보니"; }, "화면이 그대로예요"],
  ]) assert.ok(issues(change).includes(says), `${says} ← ${issues(change)}`);
  assert.ok(checkScreen({ scenes: [{ at: "친구가", clip: "a" }, { at: "알고", clip: "b" }] }, input).issues[0].includes("list부터 다시"), "a B-roll table on this look asks for the new card");
  assert.ok(checkBroll(good(), { ...input, clips: new Map() }).issues[0].includes("list부터 다시"), "and the other way round");
});

test("익숙한 화면: seven one-line bubbles make the chat window taller, long ones are sent back", () => {
  const chat = (text) => { const b = good(); b.scenes[0].messages = Array.from({ length: 7 }, (_, i) => ({ who: i % 2 ? "me" : "서연", text })); b.scenes[0].messages[5].at = "거절했더니"; b.scenes[0].messages[6].at = "서운하다고"; delete b.scenes[0].labels; return checkScreen(b, input); };
  assert.ok(chat("응 알겠어").story.scenes[0].h > 660);
  assert.ok(chat("응 알겠어 그럼 이번에도 내가 예약해 둘게 걱정 마").issues.join().includes("위쪽이 잘려요"));
});

test("익숙한 화면: the wrapper gives the engine its own names", () => {
  const story = { scenes: [{ from: 0, to: 4, at: "친구가", type: "stat", label: "줄", start: 1, value: 9 }, { from: 4, to: 9, at: "알고", type: "pair", left: { type: "stat", label: "값", value: 3 }, right: { type: "sign", text: "문" } }] };
  const py = spawnSync("python3", ["-c", `
import sys, json; sys.path.insert(0, "tools/screen")
from render import engine_story, named
s = json.loads(sys.argv[1]); a, b = engine_story(s)["scenes"]
assert (a["at"], a["end"], a["from"], a["to"]) == (0, 4, 1, 9), a
assert (b["left"]["from"], b["left"]["to"]) == (3, 3) and "value" not in b["left"], b
assert named("6.2초 화면 밖: 글자", s["scenes"]) == "[장면 2] 6.2초 화면 밖: 글자" and named("소리 없음", s["scenes"]) == "소리 없음"`, JSON.stringify(story)], { encoding: "utf8" });
  assert.equal(py.status, 0, py.stderr);
});

test("익숙한 화면: only a PC with the engine takes it, from the voice to the full video", () => {
  const run = readFileSync("lib/server/myin-run.ts", "utf8"), media = readFileSync("app/api/v1/content/youtube-automation/media/route.ts", "utf8"), worker = readFileSync("tools/youtube-media-worker.mjs", "utf8");
  assert.match(run, /\(screen \|\| !onScreens\(run\)\) && voiceFilter/);
  assert.equal((run.match(/draws\(short, broll, basic, r16, screen\)\(run\)/g) ?? []).length, 4);
  assert.equal((media.match(/Boolean\(input\.screen\)\)/g) ?? []).length, 5);
  assert.match(worker, /job\.storyboard\?\.look === "screen" \? screen : broll/);
  assert.match(readFileSync("lib/server/youtube-process-upload.ts", "utf8"), /storyboardLook === "screen" \? `\\n\\n\$\{screenNotice\}`/);
  assert.ok(Object.values(SCREEN_FORMS).every((f) => f.about));
});
