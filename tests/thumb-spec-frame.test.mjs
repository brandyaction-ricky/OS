import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { THUMB_SPEC, THUMB_STYLES, specKickerAt, thumbLayout } from "../lib/youtube-process/thumb-style.ts";

// 규격형 (정본 「[MYIN] 유튜브 썸네일 글자 규격 정본 v1」 2026-12-08, 대표: 새 기본 기준): the canon's sizes, baselines and limits.
const style = THUMB_STYLES.anim, spec = { frame: "spec" };
const at = (text, accent = "") => thumbLayout({ text, accent }, style, spec);

test("2줄형: 윗줄 85 at baseline 516, 아랫줄 140 at baseline 665, the 소문구 right-aligned on top", () => {
  const look = at("다 괜찮아 보이는데...\n직무 고민하느라\n공고만 보는 사람?");
  assert.equal(look.spec.kind, "two");
  assert.equal(look.spec.main.size, 140);
  assert.equal(look.spec.sub.size, 85);
  assert.equal(Math.round(look.spec.main.top + THUMB_SPEC.baselineK * 140), 665);
  assert.equal(Math.round(look.spec.sub.top + THUMB_SPEC.baselineK * 85), 516);
  assert.deepEqual([look.spec.kicker.top, look.spec.kicker.left], [125, undefined]);
  assert.ok(look.checks.every((check) => check.ok), JSON.stringify(look.checks));
});

test("1줄형: one centred line with the blue word; 10 letters are 127, from 11 the copy is refused", () => {
  const one = at("나는 왜 제자리일까", "제자리");
  assert.equal(one.spec.kind, "one");
  assert.equal(one.spec.main.size, 140);
  assert.equal(at("직무 고민하느라\n사실 천직은 따로 있어요").spec.main.size, 127);
  const long = at("내가 뭘 원하는지 모를 때는");
  assert.equal(long.checks.find((check) => check.id === "chars").ok, false);
  assert.match(long.checks.find((check) => check.id === "chars").text, /11자부터 크기를 줄이지 않고 글자를 줄여요/);
});

test("the AI's 소문구 spot stays inside the frame and in its top 55 %", () => {
  const copy = { text: "다 괜찮아 보이는데...\n직무 고민하느라\n공고만 보는 사람?", accent: "" };
  assert.deepEqual(specKickerAt({ x: 99, y: 90 }, copy, style).y, Math.round(720 * 0.55));
  assert.equal(specKickerAt({ x: 10, y: 10 }, { text: "직무 고민하느라\n공고만 보는 사람?", accent: "" }, style), null);
});

test("규격형 is the picker's default, draws in Paperlogy and keeps 부크크 명조 out of the repo", () => {
  const picker = readFileSync(new URL("../components/youtube-thumb-picker.tsx", import.meta.url), "utf8");
  // 채널별 기본 틀 (2026-12-14): the channel card's frame, 규격형 when it has none.
  assert.match(picker, /useState<FrameKey>\("spec"\)/);
  assert.match(picker, /setMakeFrame\(channel\.thumbFrame \?\? "spec"\)/);
  const server = readFileSync(new URL("../lib/server/youtube-thumbs.ts", import.meta.url), "utf8");
  assert.match(server, /public\/thumb-spec\/Paperlogy-\$\{name\}\.ttf/);
  assert.match(server, /youtube\/_style\/fonts\/BookkMyungjo-Bold\.ttf/);
  assert.match(readFileSync(new URL("../next.config.ts", import.meta.url), "utf8"), /\.\/public\/thumb-spec\/\*\.ttf/);
});
