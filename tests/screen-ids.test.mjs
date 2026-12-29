import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { SCREEN_PARTS, SCREEN_ROWS } from "../lib/screen-storyboard.ts";

// A label, box, cursor or zoom points at a thing by its id. The check lets an id stand on every row and part, so every one of them has to
// carry it onto the screen: a `tiles` row did not, and two scenes stopped a whole preview (2026-12-29).
const items = (...more) => ["가", "나"].map((text, i) => ({ text, ...more[0], id: `i${i}` })), typed = [{ at: 1, text: "글", for: 0.5 }];
export const ROWS = {
  text: { text: "글" }, hr: {}, post: { who: "민지", text: "글" }, bubble: { text: "글" }, input: { text: "글" }, button: { text: "글" }, choice: { items: items() }, chips: { items: items() }, tags: { items: items() },
  stars: { stars: 4 }, bar: { text: "글", value: 40, fillAt: 1 }, num: { from: 1, to: 5, runAt: 1 }, photo: { image: "gukbap.jpg" }, tiles: { items: items({ icon: "📗" }) },
};
const rows = [{ row: "text", text: "글" }];
export const PARTS = {
  chat: { title: "방", messages: [{ who: "민지", text: "글", id: "m0" }] }, window: { title: "창", rows }, phone: { title: "폰", rows }, paper: { rows }, card: { title: "카드", rows }, say: { text: "글" }, sign: { text: "글" }, tag: { text: "글" },
  photo: { image: "gukbap.jpg" }, clip: { clip: "x", count: 10 }, web: { url: "https://a.b/c", image: "gukbap.jpg", crop: { x: 0, y: 0, w: 100, iw: 100 } }, search: { typed }, num: { from: 1, to: 5, runAt: 1 }, bubbles: { items: items({ at: 0 }) },
  notices: { items: items({ who: "민지", at: 0 }) }, grid: { images: ["gukbap.jpg", "gukbap.jpg"] }, bars: { title: "막대", items: items({ value: 3, fillAt: 1 }) }, lines: { title: "선", items: items({ points: [1, 2, 3] }) },
  table: { title: "표", heads: ["가", "나"], rows: [{ cells: ["1", "2"], id: "r0" }, { cells: ["3", "4"], id: "r1" }] }, head: { text: "글" }, map: { places: [{ id: "p0", text: "집", x: 40, y: 40 }] }, calendar: { title: "달력", on: [3] },
};
/** One scene for each kind, its id `x`, and a row of buttons besides the single one. */
export const EVERY = [...Object.entries({ ...ROWS, "button 여러 개": { row: "button", items: items() } }).map(([row, r]) => [`줄 ${row}`, { kind: "window", title: "창", rows: [{ row, ...r, id: "x" }] }]), ...Object.entries(PARTS).map(([kind, p]) => [`부품 ${kind}`, { kind, ...p, id: "x" }])];

test("익숙한 화면: every row and part keeps its id on the screen, so what points at it finds it", () => {
  assert.deepEqual([Object.keys(ROWS).sort(), Object.keys(PARTS).sort()], [Object.keys(SCREEN_ROWS).sort(), Object.keys(SCREEN_PARTS).sort()], "a new kind needs its sample here");
  const drawn = [];
  // The engine's own pieces are kept outside the repository; here each only hands back the words and the id it was given.
  const piece = (...a) => a.flat(9).map((x) => x && typeof x === "object" ? Object.entries(x).map(([k, v]) => k === "id" && v ? `id="${v}"` : String(v)).join(" ") : String(x)).join(" ");
  const box = { console, window: { SCREEN: { scenes: EVERY.map(([, part], k) => ({ from: k * 3, to: k * 3 + 3, cols: [[part]] })) } }, storyErrors: [], I: {}, build() {}, scene: (from, to, html) => drawn.push(html),
    document: { head: { insertAdjacentHTML() {} }, createElement: () => ({ innerHTML: "", content: { querySelector: () => null } }) } };
  for (const name of ["hx", "typing", "G", "C", "col", "row", "win", "ph", "paper", "chat", "msg", "bub", "av", "av2", "sign", "tag", "sr", "sg", "sw", "ic", "shot", "head", "post", "stars", "check", "cb"]) box[name] = piece;
  vm.runInNewContext(readFileSync(new URL("../tools/screen/blocks.js", import.meta.url), "utf8").replace("window.storyErrors = [];", ""), box);
  assert.deepEqual(box.storyErrors, []);
  assert.deepEqual(EVERY.filter((_, k) => drawn[k].split('id="x"').length !== 2).map(([name]) => name), [], "each carries its id once");
});
