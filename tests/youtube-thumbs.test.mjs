import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { draftMissing } from "../lib/youtube-process/stages.ts";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import { createElement } from "react";
import ts from "typescript";
import * as thumbStyle from "../lib/youtube-process/thumb-style.ts";
import { THUMB_COLLAGE, THUMB_STYLES, cleanThumbEdit, thumbAccentParts, thumbLayout, thumbLines, thumbStyleFor } from "../lib/youtube-process/thumb-style.ts";
import { thumbSavedEditSchema } from "../lib/youtube-process/thumb-edit.ts";

// 롱폼 애니메이션 썸네일 자동 제작 1단계 (요청 2026-11-09).
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const style = THUMB_STYLES.anim;

test("the 썸네일 스타일 is kept apart and only the 롱폼 애니메이션 format has one", () => {
  assert.equal(thumbStyleFor("anim")?.id, "anim");
  assert.equal(thumbStyleFor("live"), null);
  assert.equal(style.title.ink, "#1E1D1D");
  assert.equal(style.title.accent, "#212CB0");
  assert.equal(style.title.bottomPx, 50);
});

test("the frame puts the title at 120–170 px in at most two lines, 50 px above the bottom, readable on a phone feed", () => {
  for (const text of ["일요일 밤 우울", "퇴근하면 아무것도 못 해요", "점심 메뉴도\n못 고르겠다면"]) {
    const layout = thumbLayout({ text }, style);
    assert.ok(layout.size >= 120 && layout.size <= 170, `${text}: ${layout.size}px`);
    assert.ok(layout.lines.length <= 2);
    assert.ok(layout.checks.every((check) => check.ok), `${text}: ${layout.checks.filter((c) => !c.ok).map((c) => c.text)}`);
    assert.ok(layout.subjectBox.height > 0 && layout.subjectBox.top + layout.subjectBox.height <= layout.titleTop);
  }
  assert.deepEqual(thumbLines("점심 메뉴도\n못 고르겠다면", style), ["점심 메뉴도", "못 고르겠다면"]);
  const long = thumbLayout({ text: "이건 한 줄로 쓰기에는 너무나도 길어서 줄을 바꿔도 다 들어가지 않는 문구예요" }, style);
  assert.ok(long.checks.some((check) => !check.ok), "a copy that cannot fit is flagged, not shrunk under 120 px");
  assert.deepEqual(thumbAccentParts("못 고르겠다면", "고르겠다면").map((p) => p.accent), [false, true]);
});

test("a 롱폼 애니메이션 기획안 is confirmed with pictures in A and B; other formats keep 글 후보", () => {
  const plan = { titles: [{ id: "a", text: "제목 A" }, { id: "b", text: "제목 B" }], thumbs: [{ id: "1", mode: "text", copy: "문구" }, { id: "2", mode: "text", copy: "문구 2" }],
    opening: "o", body: "b", closing: "c", note: "", extraRefs: [] };
  assert.equal(draftMissing(plan, "live"), "");
  assert.equal(draftMissing(plan, "anim"), "썸네일 A를 후보에서 골라 넣어 주세요");
  // 풀링형 3편 (대표 2026-11-24): a copy too long for the frame says so beside the button.
  const long = { ...plan, thumbs: [{ id: "1", mode: "text", copy: "다괜찮아보이는데왜못고를까요" }, plan.thumbs[1]] };
  assert.match(draftMissing(long, "anim"), /^썸네일 A 문구가 기본형 틀에 안 들어가요\(.*\) — 줄을 나누거나 줄이거나, 인물형 틀로 골라요$/);
  const picked = { ...plan, thumbs: plan.thumbs.map((t, i) => ({ ...t, mode: "img", path: `youtube/p/plan_thumb/${i}.png` })) };
  assert.equal(draftMissing(picked, "anim"), "");
});

test("the AI hands each picture in while it holds the job, and a confirm carries the picks into 제작", () => {
  const jobs = read("lib/server/youtube-ai-jobs.ts");
  assert.match(jobs, /z\.object\(\{ action: z\.literal\("upload"\), jobId: z\.string\(\)\.uuid\(\), lease: z\.string\(\)\.uuid\(\), mimeType: z\.enum\(\["image\/png", "image\/jpeg"\]\)/);
  assert.match(jobs, /if \(m\.task !== "thumbs"\) throw new ApiError\(400, "STAFF_AI_JOB_ACTION"/);
  assert.match(jobs, /"THUMB_JOB_OPEN", "후보를 만드는 중이에요\. 끝나면 더 만들 수 있어요\."/);
  assert.match(jobs, /if \(!made\) await keepIssues\(job, m, \(\) => \{ throw new ApiError\(422, "THUMB_NONE_ADDED"/);
  assert.match(read("lib/server/mcp.ts"), /action:z\.enum\(\["claim","complete","fail","upload","add","search"\]\)/);
  assert.match(read("app/api/v1/content/youtube-automation/ai-jobs/route.ts"), /"image-creative", "thumbs"\] as const/);
  assert.match(read("app/api/v1/content/youtube-automation/ai-jobs/worker/route.ts"), /input\.action === "upload" \|\| input\.action === "add" \? await thumbJobStep\(actor, input\)/);
  const thumbs = read("lib/server/youtube-thumbs.ts");
  assert.match(thumbs, /THUMB_NOT_UPLOADED/);
  assert.match(thumbs, /new ImageResponse\(createElement\(ThumbFrame, \{ style: withChannelAccent\(style, card\?\.thumbAccent\), image, card: cardImage, copy, edit: input\.edit, subject, collageAssets: assets \}\)/);
  const stages = read("lib/server/youtube-process-stages.ts");
  assert.match(stages, /if \(project\.yp\.topic\.type === "anim"\) await pickedThumbsToMake\(service, actor, project, stages\.make, plan, now\);/);
  assert.match(stages, /draftMissing\(stages\.plan\.data, project\.yp\.topic\.type\)/);
  // a reopened 기획안 confirmed again replaces the slots that still hold its own copy; slots 제작 filled itself stay
  assert.match(stages, /if \(\(thumbs\[slot\] && thumbs\[slot\]!\.name !== `기획안 \$\{slot\}`\) \|\| picked\?\.mode !== "img"/);
  assert.match(stages, /if \(SLOTS\.some\(slot => thumbs\[slot\] !== make\.data\.thumbs\[slot\]\)\)/);
  assert.match(read("next.config.ts"), /"\/api\/v1\/content\/youtube\/projects\/\[id\]\/thumbs": \["\.\/lib\/cardnews\/fonts\/Pretendard-800\.otf", "\.\/lib\/cardnews\/fonts\/Pretendard-900\.otf", /);
});

test("the picker keeps a picture's first link, and 제작 picks again from the 기획안 without 공식대로 다시 뽑기", () => {
  const picker = read("components/youtube-thumb-picker.tsx");
  assert.match(picker, /if \(c\.url && !urls\.current\.has\(c\.path\)\) urls\.current\.set\(c\.path, c\.url\)/);
  assert.match(picker, /kind: onMake \? "plan_thumb" : "thumb"/);
  const make = read("components/youtube-process-make.tsx");
  assert.match(make, /onRedo=\{project\.yp\.topic\.type === "anim" \? undefined :/);
  assert.match(make, /기획안에서 다시 고르기/);
});

// 2단계: 제작 「최종 썸네일」 다듬기 + 후보 보관함.
test("an edit stays inside the style: size 120–170, photo limits, at most four added lines that must sit inside the frame", () => {
  const clean = cleanThumbEdit({ size: 400, photo: { scale: 9, x: 5000, y: -5000, brightness: 0 },
    extras: Array.from({ length: 6 }, (_, i) => ({ id: `${i}`, text: "실화", color: "red", size: 300, x: 10, y: 10 })) }, style);
  assert.equal(clean.size, 170);
  assert.deepEqual(clean.photo, { scale: 1.6, x: 640, y: -360, brightness: 0.6 });
  assert.equal(clean.extras.length, 4);
  assert.ok(clean.extras.every((x) => x.size === 140));
  assert.deepEqual(cleanThumbEdit(undefined, style), {});
  const copy = { text: "점심 메뉴도\n못 고르겠다면", accent: "고르겠다면" };
  assert.equal(thumbLayout(copy, style, { size: 130 }).size, 130, "a size the PD set is used");
  assert.ok(thumbLayout(copy, style, { size: 400 }).size <= 170, "and never above the style's top");
  const inside = thumbLayout(copy, style, { extras: [{ id: "a", text: "직장인 70%", color: "red", size: 64, x: 60, y: 40 }] });
  assert.ok(inside.checks.find((c) => c.id === "extras").ok);
  const out = thumbLayout(copy, style, { extras: [{ id: "a", text: "직장인 70%", color: "red", size: 64, x: 1200, y: 640 }] });
  assert.equal(out.checks.find((c) => c.id === "extras").ok, false);
  assert.ok(thumbSavedEditSchema.safeParse({ candidate: "6f1c3c1e-8a7b-4b8e-9a51-2f3c4d5e6f70", copy, size: 140, extras: [] }).success);
  assert.equal(thumbSavedEditSchema.safeParse({ copy, accentStyle: "marker" }).success, false, "형광펜 · 밑줄 were dropped: the accent is a 글자색 only");
});

test("제작 keeps the frame edit with each slot: a hand-put finished thumbnail marks it full, and the editor saves through the same frame", () => {
  const stages = read("lib/server/youtube-process-stages.ts");
  assert.match(stages, /thumb: z\.object\(\{ slot: z\.enum\(SLOTS\), path: text\(300\), name: text\(240\), edit: thumbSavedEditSchema\.optional\(\) \}\)/);
  assert.match(stages, /const edit = patch\.thumb\.edit \? \{ \.\.\.patch\.thumb\.edit, full: undefined \} : before \? \{ \.\.\.before, full: true \} : undefined;/);
  assert.match(stages, /edit: \{ candidate: picked\.pick\.candidate, copy: \{ text: picked\.copy, accent: picked\.pick\.accent \?\? "" \}, \.\.\.pickFrame\(picked\.pick\) \}/);
  const thumbs = read("lib/server/youtube-thumbs.ts");
  assert.match(thumbs, /plan_thumb\/\[0-9a-f-\]\{36\}\\\\\.\(png\|jpg\)\$/);
  const make = read("components/youtube-process-make.tsx");
  assert.match(make, />다듬기<\/button>/);
  assert.match(make, /우리 틀로 돌아가기/);
  assert.match(read("components/youtube-thumb-editor.tsx"), /kind: "thumb"/);
  assert.match(read("components/youtube-thumb-picker.tsx"), /고른 것만/);
});

// 피사체 자리: the frame put the whole picture in the room above the title, so a subject on a wide white picture came out small.
test("the AI's subject box puts the subject as tall as the room above the title, centred and sitting on the title", () => {
  const copy = { text: "일요일 밤 11시..", accent: "11시.." };
  const subject = { box: [576, 87, 840, 675], size: [1210, 675] };
  const layout = thumbLayout(copy, style, undefined, subject);
  const k = layout.photoBox.width / 1210;
  const top = layout.photoBox.top + 87 * k, bottom = layout.photoBox.top + 675 * k, middle = layout.photoBox.left + (576 + 840) / 2 * k;
  assert.ok(Math.abs(bottom - layout.clipBottom) <= 1, "it sits on the title");
  assert.ok(Math.abs(top - style.subject.topPx) <= 1, "and fills the room up to the top margin");
  assert.ok(Math.abs(middle - 640) <= 1, "centred");
  const old = thumbLayout(copy, style);
  assert.ok(bottom - top > old.subjectBox.height * 0.6 * 1.2, "much bigger than the whole picture fitted into the room");
  const atTop = thumbLayout(copy, style, undefined, { box: [400, 0, 900, 500], size: [1280, 720] });
  assert.equal(Math.round(atTop.photoBox.top), 0, "a subject cut by the picture's top edge stays on the frame's top edge");
  const zoomed = thumbLayout(copy, style, { photo: { scale: 1.5, x: 0, y: 0, brightness: 1 } }, subject);
  const zk = zoomed.photoBox.width / 1210;
  assert.ok(Math.abs(zoomed.photoBox.left + (576 + 840) / 2 * zk - 640) <= 1, "사진 크기 grows around the subject");
  const server = read("lib/server/youtube-thumbs.ts");
  assert.match(server, /subject: z\.object\(\{ box: z\.tuple\(\[px, px, px, px\]\), size: z\.tuple\(\[px, px\]\) \}\)\.strict\(\)/);
  assert.match(server, /createElement\(ThumbFrame, \{ style: withChannelAccent\(style, card\?\.thumbAccent\), image, card: cardImage, copy, edit: input\.edit, subject, collageAssets: assets \}\)/);
  assert.match(read("components/youtube-thumb-picker.tsx"), /subject=\{current\.subject\}/);
});

test("인물형 틀 (대표 확정 2026-11-24): photo over the frame, band · blue box · black box from the bottom-left, as on the local tool", () => {
  const layout = thumbLayout({ text: "직무 고민 중이라면\n“다 괜찮아 보이는데..?”\n맞는 직무는 이름에 없습니다" }, style, { frame: "person", flip: true });
  assert.ok(layout.person);
  assert.equal(layout.person.band.text, "직무 고민 중이라면");
  assert.deepEqual(layout.person.boxes.map((b) => [b.text, b.bg, b.top, b.height]), [["“다 괜찮아 보이는데..?”", "#315FFA", 390, 106], ["맞는 직무는 이름에 없습니다", "#000000", 500, 106]]);
  assert.equal(layout.person.band.top, 330);
  assert.deepEqual(layout.photoBox, { left: 0, top: 0, width: 1280, height: 720 });
  assert.ok(layout.checks.every((c) => c.ok), layout.checks.filter((c) => !c.ok).map((c) => c.text).join());
  const slashed = thumbLayout({ text: "직무 고민 중이라면 / “다 괜찮아 보이는데..?” / 맞는 직무는 이름에 없습니다" }, style, { frame: "person" });
  assert.equal(slashed.person.band.text, "직무 고민 중이라면");
  assert.ok(slashed.checks.every((c) => c.ok), slashed.checks.filter((c) => !c.ok).map((c) => c.text).join());
  const two = thumbLayout({ text: "5년 동안 뭐 했지?\n물경력은 역할에서 생깁니다" }, style, { frame: "person" });
  assert.equal(two.person.band, null);
  assert.ok(thumbLayout({ text: "가\n나\n다\n라" }, style, { frame: "person" }).checks.some((c) => !c.ok), "four lines do not fit the 인물형");
  assert.ok(thumbLayout({ text: "아주아주아주아주아주아주아주아주아주아주아주아주 긴 문구" }, style, { frame: "person" }).checks.some((c) => !c.ok));
  assert.deepEqual(cleanThumbEdit({ frame: "person", flip: true, size: 40 }, style), { frame: "person", flip: true, size: 56 });
  assert.ok(thumbSavedEditSchema.safeParse({ frame: "person", flip: true, copy: { text: "a\nb\nc" } }).success);
  const jobs = read("lib/server/youtube-ai-jobs.ts"), thumbs = read("lib/server/youtube-thumbs.ts");
  assert.match(jobs, /frame: z\.enum\(THUMB_FRAMES\)\.optional\(\), look: z\.lazy\(\(\) => thumbLookSchema\)\.optional\(\), query:/);
  assert.match(thumbs, /if \(frame === "person"\) return personThumbsCard\(/);
  assert.match(thumbs, /!ok && !\(frame && key === "white"\)/);
  // A job sent without the frame (an older screen) still takes person candidates: the AI marks them itself.
  assert.match(thumbs, /frame: z\.enum\(THUMB_FRAMES\)\.optional\(\), flip: z\.boolean\(\)\.optional\(\),/);
  assert.match(thumbs, /const frame = jobFrame \?\? input\.frame, look = frame === "collage" \? jobLook : undefined;/);
  assert.match(thumbs, /candidate에 "frame": "person"을 넣고/);
  assert.match(read("components/youtube-thumb-picker.tsx"), /setFrame\(current\?\.frame \?\? ""\); setFlip\(Boolean\(current\?\.flip\)\);/);
});

test("콜라주형 틀 (2026-12-06 기준 D안): photo, noise, fade and two outlined lines at D안's numbers — no silhouette", async () => {
  const layout = thumbLayout({ text: "퇴사를 고민하고 있다면\n회사만 바꾸면 될까?", accent: "회사만" }, style, { frame: "collage" });
  assert.deepEqual(layout.collage, { kicker: null, sub: { text: "퇴사를 고민하고 있다면", size: 106, top: 379 }, main: { text: "회사만 바꾸면 될까?", top: 487, size: 163 } });
  assert.equal(720 - layout.collage.main.top - Math.round(163 * THUMB_COLLAGE.lineHeight), 65, "the heavy line ends 65 px above the bottom, as in D안");
  assert.equal(THUMB_COLLAGE.left, 51);
  assert.deepEqual(THUMB_COLLAGE.lineDefault.main, { width: 0.91, endGap: 14 }, "D안's heavy line: 91 % wide, 14 px before 「?」");
  // Read at Pretendard's real Hangul width: a 10-letter line with three spaces fits (it was refused at 1 em a letter).
  assert.ok(thumbLayout({ text: "두 경험을 나란히 보세요" }, style, { frame: "collage" }).checks.every((c) => c.ok));
  assert.deepEqual(layout.photoBox, { left: 0, top: 0, width: 1280, height: 720 });
  assert.ok(layout.checks.every((c) => c.ok), layout.checks.filter((c) => !c.ok).map((c) => c.text).join());
  assert.equal(thumbLayout({ text: "그만둘지 고민될 때 / 회사 탓? 일 탓?" }, style, { frame: "collage" }).collage.main.size, 163, "short lines stop at D안's 163 px");
  assert.equal(thumbLayout({ text: "회사만 바꾸면 될까?" }, style, { frame: "collage" }).collage.sub, null);
  assert.ok(thumbLayout({ text: "가\n나\n다\n라" }, style, { frame: "collage" }).checks.some((c) => !c.ok), "four lines do not fit the 콜라주형");
  assert.ok(thumbLayout({ text: "아주아주아주아주아주아주아주아주 긴 둘째 줄입니다 정말로" }, style, { frame: "collage" }).checks.some((c) => !c.ok));
  assert.deepEqual(cleanThumbEdit({ frame: "collage", flip: true, size: 300 }, style), { frame: "collage", size: 163 });
  assert.ok(thumbSavedEditSchema.safeParse({ frame: "collage", copy: { text: "a\nb" } }).success);
  const thumbs = read("lib/server/youtube-thumbs.ts");
  assert.match(thumbs, /if \(frame === "collage"\) return collageThumbsCard\(/);
  assert.match(thumbs, /if \(actor\.role !== "admin"\) throw new ApiError\(403, "THUMB_REF_ADMIN"/);
  assert.match(read("next.config.ts"), /"\.\/lib\/cardnews\/fonts\/Pretendard-\*\.woff", "\.\/public\/thumb-collage\/\*\.png"/);
  // The PNG is drawn by next/og from the same component the screen shows (noise tile, mask, stroke and all).
  const require = createRequire(import.meta.url);
  const { ImageResponse } = require("next/og");
  const view = { exports: {} };
  const frameSource = await readFile(new URL("../lib/youtube-process/thumb-frame.tsx", import.meta.url), "utf8");
  runInNewContext(ts.transpileModule(frameSource, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText, {
    module: view, exports: view.exports, require: (name) => name === "./thumb-style.ts" ? thumbStyle : require(name),
  });
  const file = async (path) => readFile(new URL(`../${path}`, import.meta.url));
  const data = async (path) => `data:image/png;base64,${(await file(path)).toString("base64")}`;
  const fonts = [{ name: "Pretendard", weight: 900, style: "normal", data: await file("lib/cardnews/fonts/Pretendard-900.otf") },
    { name: "Pretendard", weight: 300, style: "normal", data: await file("lib/cardnews/fonts/Pretendard-300.woff") }];
  const assets = { noise: await data("public/thumb-collage/noise.png") };
  const png = Buffer.from(await new ImageResponse(createElement(view.exports.ThumbFrame, { style, image: assets.noise, copy: { text: "퇴사를 고민하고 있다면\n회사만 바꾸면 될까?", accent: "회사만" },
    edit: { frame: "collage" }, collageAssets: assets }), { width: 1280, height: 720, fonts }).arrayBuffer());
  assert.equal(png.toString("ascii", 1, 4), "PNG");
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1280, 720]);
});

test("콜라주형 다듬기: the photo tab says the lower and lower-left part is the copy's dark zone, so the subject goes up or right", () => {
  const editor = readFileSync(new URL("../components/youtube-thumb-editor.tsx", import.meta.url), "utf8");
  assert.match(editor, /\{collage \? " 콜라주형은 아래쪽과 왼쪽 아래가 글자 자리라 어둡게 덮여요\. 사진 속 사람 · 물건은 위나 오른쪽으로 옮겨 주세요\." : red \?/);
});

test("콜라주형 속마음 (대표 2026-11-29 → 2026-12-06 D안): a third line first is the 속마음, white; the AI's 이름표 become movable tags", async () => {
  const layout = thumbLayout({ text: "저만 이런가요?\n퇴사를 고민하고 있다면\n회사만 바꾸면 될까?", accent: "회사만" }, style, { frame: "collage" });
  assert.ok(layout.checks.every((c) => c.ok), JSON.stringify(layout.checks));
  assert.deepEqual(layout.collage.kicker, { text: "저만 이런가요?", size: 53, top: 320 }, "without a spot it sits right above the thin line");
  assert.equal(layout.collage.sub.top, 379, "the two lines stay where D안 put them");
  assert.deepEqual([THUMB_COLLAGE.kicker.color, THUMB_COLLAGE.kicker.weight], ["#FFFFFF", 600], "D안's 속마음: white SemiBold");
  assert.ok(thumbLayout({ text: `${"아주".repeat(20)} 긴 한마디\n가\n나` }, style, { frame: "collage" }).checks.some((c) => !c.ok));
  // 이름표: % of the frame → px, kept inside the frame and out of the copy's dark zone; at most two.
  const tags = thumbStyle.collageLabelExtras([{ text: "사옥 키캡", x: 30, y: 12 }, { text: "식은 커피", x: 99, y: 95 }, { text: "셋째", x: 1, y: 1 }], style);
  assert.equal(tags.length, 2);
  assert.deepEqual(tags[0], { id: "label-1", text: "사옥 키캡", color: "tag", size: 36, x: 384, y: 86 });
  assert.ok(tags[1].x + thumbStyle.thumbLineEm(tags[1].text, style.title.tracking) * 36 <= 1280 && tags[1].y <= Math.round(720 * 0.58), JSON.stringify(tags[1]));
  assert.ok(thumbLayout({ text: "가\n나" }, style, { frame: "collage", extras: tags }).checks.every((c) => c.ok));
  assert.ok(thumbSavedEditSchema.safeParse({ frame: "collage", copy: { text: "a" }, extras: tags }).success, "the tag colour is a saved edit");
  // They go with the pick into 제작 (pickFrame), only for a collage.
  const { pickFrame } = await import("../lib/youtube-process/stages.ts");
  assert.deepEqual(pickFrame({ candidate: "c", frame: "collage", extras: tags }), { frame: "collage", extras: tags });
  assert.deepEqual(pickFrame({ candidate: "c", frame: "person", extras: tags }), { frame: "person" });
  const thumbs = read("lib/server/youtube-thumbs.ts");
  assert.match(thumbs, /labels: z\.array\(z\.object\(\{ text: z\.string\(\)\.trim\(\)\.min\(1\)\.max\(12\), x: z\.number\(\)\.min\(0\)\.max\(100\), y: z\.number\(\)\.min\(0\)\.max\(100\) \}\)\.strict\(\)\)\.max\(2\)\.optional\(\)/);
  assert.match(thumbs, /labels: frame === "collage" && input\.labels\?\.length \? input\.labels : undefined/);
  // 대표 2026-11-29: a tag never just names what the picture shows; it says what the thing is in this worry (D안 has none: 0 by default).
  assert.match(thumbs, /이름표\(labels\): 기준 썸네일에는 없습니다\. 넣지 않는 게 기본[\s\S]*?물건 이름을 그대로 쓰지 않습니다[\s\S]*?상황 낱말\(사옥 키캡 옆 「회사」\)/);
  assert.doesNotMatch(thumbs, /「사옥 키캡」 · 「퇴사 버튼」처럼/);
  const picker = read("components/youtube-thumb-picker.tsx");
  assert.match(picker, /const tags = frame === "collage" && style \? collageLabelExtras\(current\?\.labels, style\) : \[\];/);
  assert.match(picker, /\.\.\.\(look\.extras \? \{ extras: look\.extras \} : \{\}\)/, "the pick keeps the tags");
  assert.match(read("lib/server/youtube-process-stages.ts"), /flip: z\.boolean\(\)\.optional\(\), extras: thumbEditSchema\.shape\.extras, kickerAt/);
});

test("콜라주형 다듬기 (썸네일 요청 2026-12-01): the two lines move and scale together, the 한마디 sits apart, each line is tuned, the PNG matches", async () => {
  const copy = { text: "다 괜찮아 보이는데..\n직무 고민하느라\n공고만 보는 사람?", accent: "공고만" };
  // D안's 재현값 (lines 51 px from the left and 65 px up, thin 106 px, heavy 163 px at 91 % width, the 속마음 SemiBold 53 px beside the
  // head) are the frame's own look since 2026-12-06: only the 속마음's spot comes with the candidate.
  const own = thumbLayout(copy, style, { frame: "collage", kickerAt: { x: 735, y: 105 } });
  assert.deepEqual(own.collage, { kicker: { text: "다 괜찮아 보이는데..", size: 53, top: 105, left: 735 }, sub: { text: "직무 고민하느라", size: 106, top: 379 }, main: { text: "공고만 보는 사람?", top: 487, size: 163 } });
  assert.ok(own.checks.every((c) => c.ok), JSON.stringify(own.checks));
  // 다듬기 still moves and tunes everything.
  const edit = { frame: "collage", block: { x: 8, y: -34, scale: 1 }, kickerAt: { x: 735, y: 105 },
    tune: { sub: { size: 106 }, main: { size: 163, width: 0.91, endGap: 14 }, kicker: { size: 53, weight: 600 } } };
  const clean = cleanThumbEdit(edit, style);
  assert.deepEqual(clean, edit, "in range: kept as is");
  const layout = thumbLayout(copy, style, clean);
  assert.equal(layout.collage.left, 59);
  assert.equal(720 - layout.collage.main.top - Math.round(163 * THUMB_COLLAGE.lineHeight), 99, "moved 34 px up");
  assert.ok(layout.checks.every((c) => c.ok), JSON.stringify(layout.checks));
  // Moved off the frame: one clear line, and the save button stays off (it needs every check).
  const off = thumbLayout(copy, style, { ...clean, kickerAt: { x: 1200, y: 105 } }).checks.find((c) => c.id === "inside");
  assert.match(off?.text ?? "", /화면 밖으로 나가는 줄: 속마음 한마디 — 옮기거나 줄여 주세요/);
  // Out of range values come back inside; a weight the PNG has no font for and empty settings are left out.
  assert.deepEqual(cleanThumbEdit({ frame: "collage", block: { x: 9999, y: 0.4, scale: 3 }, tune: { main: { size: 500, weight: 700, tracking: -1, width: 2, endGap: 0 }, sub: {} } }, style),
    { frame: "collage", block: { x: 1280, y: 0, scale: 1.5 }, tune: { main: { size: 240, tracking: -0.12, width: 1.1 } } });
  assert.deepEqual(cleanThumbEdit({ block: { x: 5, y: 5, scale: 1 }, tune: { main: { size: 150 } } }, style), {}, "기본형 · 인물형 keep none of it");
  assert.ok(thumbSavedEditSchema.safeParse({ ...edit, copy }).success);
  assert.ok(!thumbSavedEditSchema.safeParse({ ...edit, copy, tune: { main: { weight: 700 } } }).success);
  assert.deepEqual(thumbStyle.thumbEndMark("공고만 보는 사람?"), ["공고만 보는 사람", "?"]);
  assert.deepEqual(thumbStyle.thumbEndMark("다 괜찮아 보이는데.."), ["다 괜찮아 보이는데", ".."]);
  // The PNG: next/og draws the same frame with all five weights 다듬기 offers.
  assert.match(read("lib/server/youtube-thumbs.ts"), /\(\[900, 300, 400, 500, 600\] as const\)\.map\(async \(weight\) =>/);
  const require = createRequire(import.meta.url);
  const { ImageResponse } = require("next/og");
  const view = { exports: {} };
  const frameSource = await readFile(new URL("../lib/youtube-process/thumb-frame.tsx", import.meta.url), "utf8");
  runInNewContext(ts.transpileModule(frameSource, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText, {
    module: view, exports: view.exports, require: (name) => name === "./thumb-style.ts" ? thumbStyle : require(name),
  });
  const file = async (path) => readFile(new URL(`../${path}`, import.meta.url));
  const data = async (path) => `data:image/png;base64,${(await file(path)).toString("base64")}`;
  const fonts = await Promise.all([900, 300, 400, 500, 600].map(async (weight) => ({ name: "Pretendard", weight, style: "normal",
    data: await file(`lib/cardnews/fonts/Pretendard-${weight}.${weight === 900 ? "otf" : "woff"}`) })));
  const assets = { noise: await data("public/thumb-collage/noise.png") };
  const png = Buffer.from(await new ImageResponse(createElement(view.exports.ThumbFrame, { style, image: assets.noise, copy, edit, collageAssets: assets }),
    { width: 1280, height: 720, fonts }).arrayBuffer());
  assert.deepEqual([png.toString("ascii", 1, 4), png.readUInt32BE(16), png.readUInt32BE(20)], ["PNG", 1280, 720]);
  if (process.env.THUMB_PNG_OUT) await import("node:fs/promises").then((fs) => fs.writeFile(process.env.THUMB_PNG_OUT, png));
  // 다듬기: drag targets for the two lines and the 한마디, the per-line controls, and the two feed widths with the duration badge.
  const editor = read("components/youtube-thumb-editor.tsx");
  assert.match(editor, /const FEED_WIDTHS = \[168, 276\] as const;/);
  assert.match(editor, /재생시간 배지는 미리보기에만 얹고 PNG에는 없어요/);
  assert.match(editor, /else if \(target === "block"\)[\s\S]*?else if \(target === "kicker"\)/);
  assert.match(editor, /끝 부호 「\{thumbEndMark/);
  // The previews are grid items holding a 1280 px frame: without min-width 0 they drew at full size (production check 2026-12-01).
  const css = read("components/youtube-process.css");
  assert.match(css, /\.yp-te-stage\{cursor:grab;touch-action:none;user-select:none;min-width:0\}/);
  assert.match(css, /\.yp-te-feedpic\{position:relative;min-width:0\}/);
});

test("역할별 배치 (썸네일 요청 2026-12-01, 대표 2026-12-06 D안 기준): the AI picks the 속마음's spot in its picture; it is kept inside and goes with the pick", async () => {
  const copy = { text: "'다 괜찮아 보이는데..'\n직무 고민하느라\n공고만 보는 사람?", accent: "공고만" };
  // D안's spot (57 %, 15 %) lands beside the head where Yuth set it by hand (735, 105).
  assert.deepEqual(thumbStyle.collageKickerAt({ x: 57, y: 15 }, copy, style), { x: 730, y: 108 });
  // Too far right or down: moved left until the whole line is inside, and up out of the copy's dark zone (top 55 %).
  const edge = thumbStyle.collageKickerAt({ x: 95, y: 90 }, copy, style);
  assert.equal(edge.y, Math.round(720 * 0.55));
  assert.ok(thumbLayout(copy, style, { frame: "collage", kickerAt: edge }).checks.every((c) => c.ok), "the clamped line is inside the frame");
  assert.equal(thumbStyle.collageKickerAt({ x: 57, y: 15 }, { text: "직무 고민하느라\n공고만 보는 사람?" }, style), null, "a copy without a 속마음 has nothing to place");
  assert.equal(thumbStyle.collageKickerAt(undefined, copy, style), null, "older candidates: the 속마음 sits above the two lines");
  // The AI hands the spot in; the OS keeps it with a collage candidate only.
  const thumbs = read("lib/server/youtube-thumbs.ts");
  assert.match(thumbs, /kicker: z\.object\(\{ x: z\.number\(\)\.min\(0\)\.max\(100\), y: z\.number\(\)\.min\(0\)\.max\(100\) \}\)\.strict\(\)\.optional\(\),/);
  assert.match(thumbs, /kicker: frame === "collage" \|\| isSpecFrame\(frame\) \? input\.kicker : undefined/);
  assert.match(thumbs, /각 문구는 세 줄 "속마음\\\\n첫 줄\\\\n둘째 줄"[\s\S]*?속마음 자리\(kicker\)[\s\S]*?기준 썸네일은 \{ "x": 57, "y": 15 \}/);
  assert.doesNotMatch(thumbs, /사람은 넣지 않습니다/, "the person is in the photo now");
  assert.doesNotMatch(read("lib/youtube-process/thumb-frame.tsx"), /silhouette/, "no OS silhouette over the photo");
  // The picker sets it on the shown candidate and the pick carries it into 제작's 다듬기.
  const picker = read("components/youtube-thumb-picker.tsx");
  assert.match(picker, /const voice = frame === "collage" && style && aiSpot \? collageKickerAt\(current\?\.kicker, copy, style\)\s*: isRedFrame\(frame\) \? redKickerAt\([^\n]*?, copy\) : isSpecFrame\(frame\) && style \? specKickerAt\(current\?\.kicker, copy, style\) : null;/);
  assert.match(picker, /\.\.\.\(look\.kickerAt \? \{ kickerAt: look\.kickerAt \} : \{\}\)/);
  const { pickFrame } = await import("../lib/youtube-process/stages.ts");
  assert.deepEqual(pickFrame({ candidate: "c", frame: "collage", kickerAt: { x: 730, y: 108 } }), { frame: "collage", kickerAt: { x: 730, y: 108 } });
  assert.deepEqual(pickFrame({ candidate: "c", frame: "person", kickerAt: { x: 730, y: 108 } }), { frame: "person" });
  assert.match(read("lib/server/youtube-process-stages.ts"), /extras: thumbEditSchema\.shape\.extras, kickerAt: thumbEditSchema\.shape\.kickerAt, look: thumbEditSchema\.shape\.look, label: thumbEditSchema\.shape\.label, kickerInk: thumbEditSchema\.shape\.kickerInk \}\)\.strict\(\)\.optional\(\)/);
});

// 콜라주형 조립 설정 (대표 2026-12-17 2안 「하나의 틀로 고정하지 말고, 유도리 있게」): channel default, this video only, and 다듬기.
test("조립 설정: no look is D안 exactly; corner 속마음, letter limit and colours follow the look", async () => {
  const { collageLook } = thumbStyle;
  const three = { text: "'다 괜찮아 보이는데..'\n퇴사를 고민하고 있다면\n회사만 바꾸면 될까?", accent: "회사만" };
  assert.deepEqual(thumbLayout(three, style, { frame: "collage", look: {} }), thumbLayout(three, style, { frame: "collage" }), "an empty look changes nothing");
  const corner = thumbLayout(three, style, { frame: "collage", look: { kicker: "corner" } }).collage;
  assert.equal(corner.kicker.top, THUMB_COLLAGE.kicker.cornerTop);
  assert.ok(corner.kicker.left > 640 && corner.kicker.left < 1280 - THUMB_COLLAGE.right, "the 혼잣말 ends at the right margin");
  assert.deepEqual(corner.sub, thumbLayout(three, style, { frame: "collage" }).collage.sub, "the two lines stay where D안 put them");
  assert.equal(thumbLayout(three, style, { frame: "collage", look: { kicker: "corner" }, kickerAt: { x: 100, y: 90 } }).collage.kicker.left, 100, "a spot moved in 다듬기 wins");
  const limited = thumbLayout(three, style, { frame: "collage", look: { maxChars: 11 } }).checks;
  assert.ok(limited.some((c) => c.id === "limit" && !c.ok && c.text.includes("퇴사를 고민하고 있다면")), "12 letters over an 11 limit is refused");
  assert.ok(thumbLayout(three, style, { frame: "collage", look: { maxChars: 12 } }).checks.every((c) => c.ok), "the 속마음 is not counted");
  assert.deepEqual(cleanThumbEdit({ frame: "collage", look: { picture: "none" } }, style).look, { picture: "none" });
  assert.equal(cleanThumbEdit({ frame: "spec", look: { picture: "none" } }, style).look, undefined, "only the 콜라주형 has a look");
  assert.ok(thumbSavedEditSchema.safeParse({ frame: "collage", copy: { text: "a" }, look: { picture: "none", kicker: "above", colors: { kicker: "yellow" }, tone: "cool", maxChars: 11 } }).success);
  assert.ok(!thumbSavedEditSchema.safeParse({ frame: "collage", copy: { text: "a" }, look: { colors: { kicker: "blue" } } }).success);
  assert.equal(thumbStyle.thumbLookColor(style, "yellow", "#000"), THUMB_COLLAGE.main.accent);
  assert.equal(thumbStyle.thumbLookColor({ ...style, channelAccent: "#123456" }, "yellow", "#000"), "#123456", "노랑 = the channel's accent");
  assert.equal(thumbStyle.thumbLookColor(style, undefined, "#ABCDEF"), "#ABCDEF");
  // The AI card: D안 word for word without a look; 사람 없음 takes the person out of the prompt the AI pastes into its image tool.
  assert.equal(collageLook().prompt, THUMB_COLLAGE.prompt);
  assert.equal(collageLook({ kicker: "spot", picture: "back" }).prompt, THUMB_COLLAGE.prompt);
  const none = collageLook({ picture: "none", kicker: "above", colors: { kicker: "yellow" } });
  assert.doesNotMatch(none.prompt, /뒤통수|머리를 짚은|사람과 물건이/);
  assert.match(none.prompt, /사람은 넣지 않는다/);
  assert.equal(none.spot, false);
  assert.equal(none.kicker, "OS가 노랑 글자로 두 줄 바로 위에 얹어요.");
  assert.match(collageLook({ kicker: "corner" }).prompt, /화면 오른쪽 위에는 짧은 한 줄/);
  // 대표 2026-12-17: a face may show, never the channel's presenter — every picture's words keep the presenter out.
  for (const picture of [undefined, "back", "face", "none", "hands"]) {
    const words = collageLook(picture ? { picture } : undefined);
    assert.match(words.prompt, /이 채널 출연자/, picture ?? "D안");
    assert.match(words.ban, /이 채널 출연자/, picture ?? "D안");
  }
  const face = collageLook({ picture: "face" });
  assert.match(face.prompt, /얼굴이 비스듬히 보여/);
  assert.match(face.prompt, /참고 그림 속 인물의 얼굴은 따라 그리지 않는다/);
  assert.doesNotMatch(face.prompt, /얼굴은 보이지 않고|정면 얼굴/);
  assert.doesNotMatch(face.ban, /정면 얼굴/);
  assert.equal(face.head, true);
  assert.equal(face.where, "머리 옆");
  assert.match(face.scene, /새 얼굴/);
  assert.equal(collageLook({ picture: "none" }).head, false);
  assert.match(collageLook({ maxChars: 11 }).limit, /11자까지/);
  const { channelStyleInput } = await import("../lib/youtube-process/channel-style.ts");
  const card = { id: crypto.randomUUID(), name: "a", channel: "", tone: null, ending: "talk", logo: false };
  assert.deepEqual(channelStyleInput.parse({ ...card, thumbLook: { picture: "none" } }).thumbLook, { picture: "none" });
  assert.equal(channelStyleInput.parse(card).thumbLook, undefined);
  const { pickFrame } = await import("../lib/youtube-process/stages.ts");
  assert.deepEqual(pickFrame({ candidate: "x", frame: "collage", look: { tone: "cool" } }).look, { tone: "cool" });
  assert.equal(pickFrame({ candidate: "x", frame: "spec", look: { tone: "cool" } }).look, undefined);
});

test("조립 설정 reaches the job, the candidate, the picker, 다듬기 and the channel card", () => {
  const jobs = read("lib/server/youtube-ai-jobs.ts"), thumbs = read("lib/server/youtube-thumbs.ts"), picker = read("components/youtube-thumb-picker.tsx");
  assert.match(jobs, /frame: z\.enum\(THUMB_FRAMES\)\.optional\(\), look: z\.lazy\(\(\) => thumbLookSchema\)\.optional\(\)/);
  assert.match(jobs, /input\.frame === "collage" && input\.look \? \{ thumbLook: input\.look \}/);
  assert.match(jobs, /v1ThumbsCard\(state, minutes, thumbTool\(m\), m\.targetMinutes \?\? 6, m\.market, thumbFrame\(m\), thumbLook\(m\)\)/);
  assert.match(jobs, /input\.candidate, thumbFrame\(m\), thumbLook\(m\)\);/);
  assert.match(thumbs, /thumbLayout\(copy, style, frame \? \{ frame, \.\.\.\(look \? \{ look \} : \{\}\), \.\.\.\(input\.label \? \{ label: input\.label \} : \{\}\) \} : undefined\)/, "the AI's copies are checked against the look's letter limit");
  assert.match(thumbs, /\.\.\.\(look \? \{ look \} : \{\}\),\n[^\n]+\n\s+n: Math\.max/);
  assert.match(thumbs, /- 공통 블록: \$\{L\.prompt\}/);
  assert.match(picker, /onMake\(tool, count, makeFrame \|\| undefined, makeFrame === "collage" \? thumbLook : undefined\)/);
  assert.match(picker, /\.\.\.\(look\.look \? \{ look: look\.look \} : \{\}\)/);
  assert.match(picker, /const voice = frame === "collage" && style && aiSpot \?/, "the AI's spot is used only when the look leaves the 속마음 to it");
  assert.match(read("components/youtube-thumb-editor.tsx"), /"tune", "look"\] as const/);
  assert.match(read("components/youtube-channel-styles.tsx"), /\.\.\.\(thumbLook \? \{ thumbLook \} : \{\}\)/);
  assert.match(read("lib/server/youtube-process-stages.ts"), /kickerAt: thumbEditSchema\.shape\.kickerAt, look: thumbEditSchema\.shape\.look, label: thumbEditSchema\.shape\.label,/);
});
