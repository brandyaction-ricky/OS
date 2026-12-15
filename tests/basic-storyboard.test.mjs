import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { checkBasic } from "../lib/basic-storyboard.ts";
import { settingsPlace } from "../lib/myin-local.ts";

const said = "마케팅을 처음부터 다시 배우면요, 물건 하나 가지고 광고를 꼭 두 번씩 써볼 거예요. 누구한테 쓴 거예요? 이건 광고부터 써놓고 사람을 뒤에다 붙인 거예요. 인스타에서 봤는데 네이버에서 샀어요.";
const words = said.split(" ").map((w, i) => [i * 0.6, i * 0.6 + 0.5, w]);
const duration = words.length * 0.6;
const good = { scenes: [
  { at: "마케팅을 처음부터", part: "S01", lines: ["마케팅을 처음부터 다시 배우면요,"] },
  { at: "물건 하나", part: "S03", pose: "point", lines: ["같은 물건으로", "광고를 *두 번*"], reveal: "광고를 꼭" },
  { at: "누구한테 쓴", part: "S10", pose: "worry", bubble: "누구한테 쓴 거예요?", lines: ["광고부터 써놓고", "*나중에* 정한 타깃"] },
  { at: "인스타에서 봤는데", part: "D05", labels: ["광고", "주문"], lines: ["인스타에서 봤다", "*네이버에서* 샀다"], reveal: "네이버에서 샀어요" },
] };

test("베마이 장면표: phrases become seconds, reveal falls inside its scene, the renderer gets the parts it draws", () => {
  const { issues, story } = checkBasic(good, { words, durationSeconds: duration });
  assert.deepEqual(issues, []);
  assert.equal(story.renderer, "basic");
  assert.deepEqual(story.scenes.map((s) => [s.part, s.from]), [["S01", 0], ["S03", 2.4], ["S10", 7.8], ["D05", 13.8]]);
  assert.equal(story.scenes[1].reveal, 4.2);
  assert.equal(story.scenes[3].to, duration);
  assert.deepEqual(story.scenes[3].labels, ["광고", "주문"]);
  assert.equal(story.scenes[2].pose, "worry");
  assert.equal(story.scenes[0].pose, undefined, "S01 has no character");
});

test("베마이 장면표: what the renderer cannot draw comes back to the staff AI", () => {
  const bad = { scenes: [
    { at: "물건 하나", part: "S03", lines: ["첫 장면이 S01이 아님"] },
    { at: "누구한테 쓴", part: "S10", pose: "angry", lines: ["말풍선이 없고 *별표가 하나"] },
    { at: "인스타에서 봤는데", part: "D05", lines: ["한 줄뿐"], reveal: "물건 하나" },
    { at: "네이버에서", part: "S11", bubble: "열네 글자가 넘는 말풍선이에요", lines: ["간판"] },
  ] };
  const text = checkBasic(bad, { words, durationSeconds: duration }).issues.join("\n");
  assert.match(text, /\[장면 1\] 첫 장면은 S01/);
  assert.match(text, /\[장면 2\] 말풍선\(bubble\)은 1~13자/);
  assert.match(text, /\[장면 2\] pose는 talk · think · point · worry 중 하나/);
  assert.match(text, /\[장면 2\] 1번째 줄의 강조 별표/);
  assert.match(text, /\[장면 3\] D05는 lines 2줄/);
  assert.match(text, /\[장면 3\] reveal 문구가 이 장면 안에 없어요|\[장면 3\] reveal 문구 못 찾음/);
  assert.match(text, /\[장면 4\] S11는 간판이 뜨는 말\(reveal\)이 필요해요/);
  assert.match(text, /\[장면 4\] 말풍선\(bubble\)은 1~13자예요\(지금 16자\)/);
  assert.match(text, /\[장면 3\] 1\.2초뿐이에요/);
});

test("베마이 화면 스타일 r11: every scene names its background; characters stay on black; no accent on red; a v6 run is unchanged", () => {
  const r11 = { scenes: good.scenes.map((sc, n) => ({ ...sc, ...(n ? {} : { lines: ["마케팅을 다시 배우면"] }), bg: sc.part === "D05" ? "gray" : "black" })) };
  const ok = checkBasic(r11, { words, durationSeconds: duration, look: "r11" });
  assert.deepEqual(ok.issues, []);
  assert.equal(ok.story.look, "r11");
  assert.deepEqual(ok.story.scenes.map((s) => s.bg), ["black", "black", "black", "gray"]);
  assert.equal(checkBasic(good, { words, durationSeconds: duration }).story.look, undefined, "v6 stays v6");
  const bad = { scenes: [
    { at: "마케팅을 처음부터", part: "S01", lines: ["마케팅을 처음부터"] },
    { at: "물건 하나", part: "S03", bg: "white", pose: "point", lines: ["같은 물건으로", "광고를 *두 번*"] },
    { at: "누구한테 쓴", part: "S02", bg: "red", lines: ["*장 전환*"] },
    { at: "인스타에서 봤는데", part: "S02", bg: "gray", lines: ["열다섯 글자를 넘는 핵심 한 줄입니다"] },
  ] };
  const text = checkBasic(bad, { words, durationSeconds: duration, look: "r11" }).issues.join("\n");
  assert.match(text, /\[장면 1\] bg\(배경\)는 black · red · white · gray/);
  assert.match(text, /\[장면 2\] 인물이 나오는 S03는 지금 검정 바탕만/);
  assert.match(text, /\[장면 3\] 메인 레드 바탕에는 강조/);
  assert.match(text, /\[장면 4\] 1번째 줄은 15자까지/);
});

test("베마이: drawn only on a render PC with its art — routing, voice and the my-computer place", () => {
  const run = readFileSync(new URL("../lib/server/myin-run.ts", import.meta.url), "utf8");
  assert.match(run, /\(basic \|\| run\.renderer !== "basic"\)/, "draws() and the voice claim skip 베마이 runs on a PC without BASIC_ASSETS");
  assert.equal((run.match(/draws\(short, broll, basic\)\(run\)/g) ?? []).length, 4, "prep, redraw, clips and final");
  assert.match(run, /if \(run\.renderer !== "broll" && run\.renderer !== "basic"\) return renderStory\(story\);/, "a 베마이 story carries stage 1's subtitles");
  assert.equal(settingsPlace({ place: "local" }, { renderer: "basic", words: { voice: {} } }), "pc");
  assert.equal(settingsPlace({ place: "local" }, { words: { voice: {} } }), "local");
  const route = readFileSync(new URL("../app/api/v1/content/youtube-automation/media/route.ts", import.meta.url), "utf8");
  assert.equal((route.match(/Boolean\(input\.basic\)\)/g) ?? []).length, 5);
  const worker = readFileSync(new URL("../tools/youtube-media-worker.mjs", import.meta.url), "utf8");
  assert.match(worker, /const basicClaim = basicRoot && existsSync\(path\.join\(basicRoot, "host", "poses\.json"\)\) \? \{ basic: true \} : \{\};/);
  assert.equal((worker.match(/\.\.\.basicClaim, \.\.\.pcField/g) ?? []).length, 5);
  assert.match(worker, /const shift = job\.renderer === "basic" \? BASIC_OPENING_SECONDS : 0;/, "YouTube subtitles move past the 1.3 s opening");
  const ai = readFileSync(new URL("../lib/server/youtube-process-ai.ts", import.meta.url), "utf8");
  assert.match(ai, /ypPullStyle\(stages\.plan\.data\) === "basic" \? \{ renderer: "basic" as const \} : \{\}/);
});
