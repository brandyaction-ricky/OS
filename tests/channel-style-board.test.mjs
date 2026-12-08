import assert from "node:assert/strict";
import test from "node:test";
import { approveProposal, boardKit, confirmKit, kitForCard, kitScopeOf, nextStyles, pinKit, withFix } from "../lib/youtube-process/channel-style.ts";
import { myinPartsCardSection, partDrawable, stylePartsOf, STYLE_PART_KINDS, VIEW_BUNDLE } from "../lib/myin-parts.ts";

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
  assert.equal(kitScopeOf({ renderer: "web", layout: "short" }, null), null);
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
