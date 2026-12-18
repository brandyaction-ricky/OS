import assert from "node:assert/strict";
import test from "node:test";
import { approveProposal, boardKit, confirmKit, kitForCard, kitScopeOf, nextStyles, pinKit, withFix } from "../lib/youtube-process/channel-style.ts";
import { myinPartsCardSection, partDrawable, stylePartsOf, STYLE_PART_KINDS, VIEW_BUNDLE } from "../lib/myin-parts.ts";
import { readFileSync } from "node:fs";
import { KIT_SCOPES, kitDraftSchema, withTheme } from "../lib/youtube-process/channel-style.ts";
import { cleanThemePatch, KNOB_GROUPS, knobView, nestTheme, themeKnobs, trimThemePatch } from "../lib/web-short-theme.ts";
import { WEB_SHORT_FORMAT_KEYS } from "../lib/web-short-formats.ts";
import { mergeTheme } from "../tools/youtube-media-worker.mjs";

// 채널 스타일 보드 설계 v0.1 1단계 (대표 2026-12-08): 창고 · 채널 묶음 확정 · 기획표 연결 · 같은 지적 두 번 → 제안.
const card = { id: "11111111-1111-4111-8111-111111111111", name: "채널 A", channel: "채널 A", tone: { base: "myin" }, ending: "talk", logo: true };
const fix = (projectId, at, aspect = "크기") => ({ part: "S19", aspect, change: "강조어 크기 1.0 → 1.3배", projectId, at, by: "x" });

test("the 창고 lists every r5 part and every kind, engine-only diagrams added once", () => {
  const parts = stylePartsOf([{ type: "lib_r5_focus", name: "포커스", kind: "diagram" }, { type: "lib_new_thing", name: "새 도식", kind: "diagram" }]);
  assert.equal(parts.filter((part) => part.source === "r5" && part.kind === "S").length, 48);
  assert.equal(parts.filter((part) => part.source === "r5" && part.kind === "D").length, 36);
  assert.deepEqual(parts.filter((part) => part.source === "engine").map((part) => part.id), ["lib_new_thing"]);
  assert.deepEqual(STYLE_PART_KINDS.map(([kind]) => kind), ["S", "D", "T", "M", "X", "B", "A"]);
  const s19 = parts.find((part) => part.id === "S19");
  assert.equal(partDrawable(s19, new Set(["lib_r5_focus"])), true);
  assert.equal(partDrawable(s19, new Set()), false, "a lib_ part the render PC lacks needs development");
});

test("which format's bundle a run takes; a web short takes none", () => {
  assert.equal(kitScopeOf({ renderer: "web", layout: "short" }, null), "web_classic");
  assert.equal(kitScopeOf({ renderer: "web", layout: "short", shortFormat: "listcard" }, null), "web_listcard");
  assert.equal(kitScopeOf({ layout: "short" }, null), "short");
  assert.equal(kitScopeOf({ renderer: "broll" }, null), "broll");
  assert.equal(kitScopeOf({}, "view"), "view");
  assert.equal(kitScopeOf({}, null), "long");
});

test("the 기본 채널 starts 관점형 from the old 관점형 bundle; nothing is pinned before 확정", () => {
  assert.deepEqual(boardKit(card, "view", true).draft.parts, VIEW_BUNDLE);
  assert.deepEqual(boardKit(card, "view", false).draft.parts, []);
  assert.equal(pinKit({ ...card, kits: { view: boardKit(card, "view", true) } }, "view"), null);
});

test("확정 numbers versions; the same content keeps its version; pinning takes the confirmed one", () => {
  const first = confirmKit(boardKit(card, "view", true), "대표", "t1");
  assert.equal(first.confirmed.version, 1);
  assert.equal(confirmKit(first, "대표", "t2"), first);
  const edited = { ...first, draft: { ...first.draft, parts: [...first.draft.parts, { id: "D01", note: "" }] } };
  assert.equal(pinKit({ ...card, kits: { view: edited } }, "view").version, 1, "a later draft does not reach new videos");
  assert.equal(confirmKit(edited, "대표", "t3").confirmed.version, 2);
});

test("same 지적 from two different videos makes one proposal; approval changes the bundle", () => {
  let kit = boardKit(card, "view", true);
  ({ kit } = withFix(kit, fix("p1", "2026-12-08T01:00:00Z"), "a"));
  let result = withFix(kit, fix("p1", "2026-12-08T02:00:00Z"), "b");
  assert.equal(result.proposal, null, "the same video twice is not two videos");
  result = withFix(result.kit, fix("p2", "2026-12-08T03:00:00Z", "색"), "c");
  assert.equal(result.proposal, null, "another aspect is another 지적");
  result = withFix(result.kit, fix("p2", "2026-12-08T04:00:00Z"), "d");
  assert.equal(result.proposal.state, "waiting");
  const again = withFix(result.kit, fix("p3", "2026-12-08T05:00:00Z"), "e");
  assert.equal(again.kit.proposals.length, 1, "a waiting proposal is updated, not repeated");
  assert.equal(again.kit.confirmed, undefined, "nothing changes before approval");
  const approved = approveProposal(again.kit, "d", true, "대표", "2026-12-08T06:00:00Z");
  assert.equal(approved.confirmed.version, 1);
  assert.equal(approved.confirmed.parts.find((row) => row.id === "S19").note, "강조어 크기 1.0 → 1.3배");
  const after = withFix(approved, fix("p4", "2026-12-08T07:00:00Z"), "f");
  assert.equal(after.proposal, null, "a decided 지적 needs two new videos again");
  assert.equal(approveProposal(again.kit, "d", false, "대표", "t").confirmed, undefined);
});

test("the storyboard card reads the channel bundle; no bundle keeps the old 관점형 section", () => {
  const drawable = new Set(["lib_r5_focus"]);
  const kit = kitForCard(pinKit({ ...card, kits: { view: confirmKit({ draft: { parts: [{ id: "S19", note: "강조어 1.3배" }, { id: "D05", note: "" }], defaults: { subtitle: "아래 두 줄", motion: "calm", broll: "", music: "" } } }, "대표", "t") } }, "view"));
  const section = myinPartsCardSection(null, drawable, kit);
  assert.match(section, /채널 묶음 — 「채널 A」 관점형 롱폼 v1/);
  assert.match(section, /S19.*강조어 1\.3배/);
  assert.match(section, /채널 기본값/);
  assert.match(section, /아래 두 줄/);
  assert.equal(myinPartsCardSection("view", drawable), myinPartsCardSection("view", drawable, null));
  assert.equal(myinPartsCardSection(null, drawable), "");
});

test("saving the channel cards keeps their bundles", () => {
  const kits = { view: boardKit(card, "view", true) };
  const first = nextStyles([], [card], "x", "t1").map((row) => ({ ...row, kits }));
  const next = nextStyles(first, [{ ...card, logo: false }], "x", "t2");
  assert.equal(next[0].kits, kits);
});

// 숏폼 포맷 값 (대표 2026-12-10): 말로 고친 값이 그 영상과 채널의 포맷 묶음에 남고, 렌더 PC가 theme.json 위에 얹는다.
const canon = JSON.parse(readFileSync(new URL("../tools/web-short/theme.json", import.meta.url), "utf8"));
const at = (root, path) => path.split(".").reduce((node, key) => node?.[key], root);

test("every format has named values, each one a real value of theme.json with its range around it", () => {
  for (const format of WEB_SHORT_FORMAT_KEYS) {
    const knobs = themeKnobs(format);
    assert.ok(knobs.length >= 3, format);
    assert.ok(KIT_SCOPES.includes(`web_${format}`));
    for (const knob of knobs) {
      assert.equal(at(canon, knob.path), knob.canon, knob.path);
      assert.ok(format === "classic" ? !knob.path.startsWith("looks.") : knob.path.startsWith(`looks.${format}.`) || knob.path.startsWith("more."), knob.path);
      assert.ok(!/\.(safe|fit|band)\./.test(knob.path), `${knob.path}: safe areas and feed-size bands are not a person's to move`);
      if (knob.kind !== "color") assert.ok(knob.min <= knob.canon && knob.canon <= knob.max, knob.path);
    }
  }
});

test("a change keeps only named values of that format, numbers pulled into range, and the worker lays it over theme.json", () => {
  const clean = cleanThemePatch("listcard", { "looks.listcard.itemSize": "200px", "looks.listcard.pill": "#ff0000", "looks.listcard.safe.top": 10,
    "looks.kinetic.accent": "#000000", "looks.listcard.music.gain": -40, "looks.listcard.titleSize": "크게", "frame.w": 500 });
  assert.deepEqual(clean, { "looks.listcard.itemSize": 117.6, "looks.listcard.pill": "#FF0000", "looks.listcard.music.gain": -26 });
  assert.ok(kitDraftSchema.safeParse({ parts: [], defaults: {}, theme: clean }).success);
  const merged = mergeTheme(canon, nestTheme(clean));
  assert.equal(merged.looks.listcard.itemSize, 117.6);
  assert.equal(merged.looks.listcard.titleSize, canon.looks.listcard.titleSize);
  assert.deepEqual(merged.looks.listcard.safe, canon.looks.listcard.safe);
  assert.deepEqual(merged.looks.kinetic, canon.looks.kinetic);
  assert.deepEqual(merged.frame, canon.frame);
});

test("a value put back to what is under it is no longer a change on the video", () => {
  assert.deepEqual(trimThemePatch("listcard", { "looks.listcard.itemSize": 84, "more.size": 100 }), { "more.size": 100 });
  // the channel bundle says 96: 84 on this video is a change, 96 is not
  assert.deepEqual(trimThemePatch("listcard", { "looks.listcard.itemSize": 84 }, { "looks.listcard.itemSize": 96 }), { "looks.listcard.itemSize": 84 });
  assert.deepEqual(trimThemePatch("listcard", { "looks.listcard.itemSize": 96 }, { "looks.listcard.itemSize": 96 }), {});
});

test("포맷 기본값에도: a staff change stays a draft, the 대표's is the next confirmed version a new video pins", () => {
  const webCard = { ...card, kits: {} };
  const kit = boardKit(webCard, "web_listcard", true);
  assert.deepEqual(kit.draft.parts, []);
  const drafted = withTheme(kit, { "looks.listcard.itemSize": 96 }, null);
  assert.equal(drafted.confirmed, undefined);
  assert.equal(pinKit({ ...webCard, kits: { web_listcard: drafted } }, "web_listcard"), null);
  const confirmed = withTheme(drafted, { "looks.listcard.pill": "#111111" }, { by: "대표", at: "2026-12-10T00:00:00.000Z" });
  assert.equal(confirmed.confirmed.version, 1);
  const pinned = pinKit({ ...webCard, kits: { web_listcard: confirmed } }, "web_listcard");
  assert.deepEqual(pinned.theme, { "looks.listcard.itemSize": 96, "looks.listcard.pill": "#111111" });
  assert.equal(withTheme(confirmed, { "looks.listcard.itemSize": 100 }, { by: "대표", at: "2026-12-11T00:00:00.000Z" }).confirmed.version, 2);
});

test("같은 지적 두 번 on a format value: the approved proposal sets the value, not a part note", () => {
  const themeFix = (projectId, at) => ({ part: "looks.listcard.itemSize", aspect: "크기", change: "목록 글자 크기 84 → 96", projectId, at, by: "x", to: 96 });
  const one = withFix(boardKit({ kits: {} }, "web_listcard", false), themeFix("p1", "2026-12-10T01:00:00.000Z"), "id-1");
  assert.equal(one.proposal, null);
  const two = withFix(one.kit, themeFix("p2", "2026-12-10T02:00:00.000Z"), "id-2");
  assert.equal(two.proposal.to, 96);
  const approved = approveProposal(two.kit, "id-2", true, "대표", "2026-12-10T03:00:00.000Z");
  assert.deepEqual(approved.confirmed.theme, { "looks.listcard.itemSize": 96 });
  assert.deepEqual(approved.confirmed.parts, []);
  assert.deepEqual(approved.draft.theme, { "looks.listcard.itemSize": 96 });
});

test("the slider of every value: its ends are inside the range and the first value sits on a step", () => {
  for (const format of ["classic", "letterbox", "listcard", "listloop", "explainer", "parable", "kinetic", "rules", "quiz", "toon", "table", "venn", "checklist", "vlog"]) for (const knob of themeKnobs(format)) {
    const view = knobView(knob);
    assert.ok(KNOB_GROUPS.includes(view.group));
    if (view.color) continue;
    assert.ok(view.min >= knob.min - 1e-9 && view.max <= knob.max + 1e-9 && view.min < view.max, `${format} ${knob.path} ends`);
    const steps = (knob.canon - view.min) / view.step;
    assert.ok(Math.abs(steps - Math.round(steps)) < 1e-6, `${format} ${knob.path}: ${knob.canon} is not on a step of ${view.step} from ${view.min}`);
  }
});
