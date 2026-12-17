import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { applyScriptNote, applyScriptNotes, bundleScriptNotes, noteSpot, notesOverlap, passageBusy, quoteFromSelection, samePassage, withNotePatch } from "../lib/youtube-process/stages.ts";

const md = "## 도입\n\n친구가 **진짜** 원하는 걸 물었어요.\n\n저는 답을 못 했어요. 그래서 적어 봤어요.\n\n저는 답을 못 했어요. 두 번째예요.";
const note = (over) => ({ id: "n1", text: "더 구체적으로", v: 3, by: "PD", at: "t", state: "open", ...over });

test("a drag across paragraphs and bold text maps to the exact markdown, taking whole mark pairs", () => {
  const found = quoteFromSelection(md, "진짜 원하는 걸 물었어요.저는 답을", "친구가 ");
  assert.equal(found.quote, "**진짜** 원하는 걸 물었어요.\n\n저는 답을");
  assert.equal(found.before, "## 도입\n\n친구가 ");
});

test("repeated words are told apart by the text before them, or refused", () => {
  const second = quoteFromSelection(md, "저는 답을 못 했어요.", "그래서 적어 봤어요.");
  assert.equal(noteSpot(md, second).at, md.lastIndexOf("저는 답을 못 했어요."));
  assert.match(quoteFromSelection(md, "저는 답을 못 했어요.", "엉뚱한 앞글").problem, /여러 번/);
  assert.match(quoteFromSelection(md, "원고에 없는 글", "").problem, /맞출 수 없어요/);
});

test("「반영」 replaces only the passage, keeps a version, and refuses when the passage moved or is ambiguous", () => {
  const spot = quoteFromSelection(md, "그래서 적어 봤어요.", "저는 답을 못 했어요. ");
  const proposal = { text: "그래서 종이에 한 줄씩 적어 봤어요.", why: "장면을 구체적으로", by: "AI", model: "m", at: "t", jobId: "j" };
  const outline = { spec: {}, script: md, versions: [], notes: [note({ ...spot, state: "proposed", proposal })] };
  const next = applyScriptNote(outline, "n1", "PD", "now");
  assert.equal(next.script, md.replace("그래서 적어 봤어요.", proposal.text));
  assert.equal(next.versions.at(-1).why, "ai");
  assert.equal(next.notes[0].state, "applied");
  assert.throws(() => applyScriptNote(next, "n1", "PD", "now"), /수정안이 온 의견만/);
  const moved = { ...outline, script: md.replace("그래서 적어 봤어요.", "다르게 고친 문장") };
  assert.throws(() => applyScriptNote(moved, "n1", "PD", "now"), /찾지 못했어요/);
  assert.throws(() => applyScriptNote({ ...outline, notes: [note({ ...spot, state: "open" })] }, "n1", "PD", "now"), /수정안이 온 의견만/);
});

test("overlapping passages are caught before they go to 내 AI together", () => {
  const a = note({ id: "a", ...quoteFromSelection(md, "원하는 걸 물었어요.", "친구가 진짜 ") });
  const b = note({ id: "b", ...quoteFromSelection(md, "물었어요.저는", "원하는 걸 ") });
  const c = note({ id: "c", ...quoteFromSelection(md, "두 번째예요.", "저는 답을 못 했어요. ") });
  assert.equal(notesOverlap(md, [a, b]), true);
  assert.equal(notesOverlap(md, [a, c]), false);
});

test("a 수정안 is saved beside its note and never written into the 원고; the screen sends the 원고 with every note change", () => {
  const save = readFileSync("lib/server/youtube-script-notes.ts", "utf8");
  const body = save.slice(save.indexOf("export async function saveScriptNotes"));
  assert.match(body, /\{ \.\.\.stages\.outline\.data, notes \}/);
  assert.doesNotMatch(body, /script:/);
  const screen = readFileSync("components/youtube-process-outline.tsx", "utf8");
  assert.match(screen, /save\(\{ spec: form\.spec, script: form\.script, \.\.\.patch \}, form\)/);
  // U is a letter while typing: inputs, textareas and the editor keep it.
  assert.match(screen, /closest\("input, textarea, select, \[contenteditable='true'\], \[contenteditable=''\]"\)/);
  assert.match(screen, /event\.isComposing \|\| event\.keyCode === 229/);
});

test("the note box opens under the dragged passage without moving the page, and a passage with notes is marked and opens them on a click", () => {
  const screen = readFileSync("components/youtube-process-outline.tsx", "utf8");
  // 직원 요청 11-13: the box at the top took the cursor (autoFocus) and scrolled a long 원고 back up.
  assert.doesNotMatch(screen, /autoFocus/);
  assert.match(screen, /noteInput\.current\?\.focus\(\{ preventScroll: true \}\)/);
  assert.match(screen, /<form className="yp-snote-pop yp-snote-new" ref=\{placeAt\(pick\)\}/);
  // Live notes are marked with a CSS highlight (the editor's text is untouched); a plain click inside one opens its notes.
  assert.match(screen, /CSS\.highlights\.set\("yp-notes", new Highlight\(/);
  // The editor fills in after the page opens: the marks follow its text, not one pass on load.
  assert.match(screen, /new MutationObserver\(mark\)/);
  assert.match(screen, /range\.isPointInRange\(startContainer, startOffset\)/);
  assert.match(readFileSync("components/youtube-process.css", "utf8"), /::highlight\(yp-notes\)\{/);
});

// 직원 요청 2026-12-17: the same sentence got a new 수정안 job each time it was adopted again after 다시 검수 (new ids, same words).
const para = "첫 문단이에요. 두 번째 문장이에요.\n\n둘째 문단의 앞 문장. 둘째 문단의 뒷 문장.\n\n셋째 문단.";
const at = (quote, over) => note({ quote, before: para.slice(Math.max(0, para.indexOf(quote) - 40), para.indexOf(quote)), after: para.slice(para.indexOf(quote) + quote.length, para.indexOf(quote) + quote.length + 40), ...over });
const proposal = (text, when = "t1") => ({ text, why: "이유", by: "AI", model: "m", at: when, jobId: "j" });

test("같은 문장 is judged by its words and place: a waiting job or an arrived 수정안 takes no new job unless 새로 받기", () => {
  const a = at("두 번째 문장이에요.", { id: "a" });
  const b = at("두 번째 문장이에요.", { id: "b", state: "proposed", proposal: proposal("고친 문장이에요.") });
  const c = at("셋째 문단.", { id: "c" });
  const notes = [a, b, c];
  assert.equal(passageBusy(para, notes, "a", []).proposal.id, "b");
  assert.equal(passageBusy(para, notes, "a", [], true), null);
  assert.deepEqual(passageBusy(para, notes, "a", ["b"], true), { job: true });
  assert.equal(passageBusy(para, notes, "c", []), null);
  assert.equal(samePassage(para, a, b), true);
  assert.equal(samePassage(para, a, c), false);
  // The same 지적 adopted again is refused as a second note.
  const outline = { spec: {}, script: para, versions: [], notes };
  assert.throws(() => withNotePatch(outline, { note: { quote: a.quote, before: a.before, after: a.after, text: a.text } }, "PD", "now", "z"), /같은 의견이 이미/);
});

test("「전부 반영」 is one version; a note left on a replaced passage folds away as 지난 안", () => {
  const b = at("두 번째 문장이에요.", { id: "b", state: "proposed", proposal: proposal("고친 문장이에요.") });
  const old = at("두 번째 문장이에요.", { id: "old", state: "proposed", proposal: proposal("예전 수정안.", "t0") });
  const c = at("셋째 문단.", { id: "c", state: "proposed", proposal: proposal("셋째를 고쳤어요.") });
  const outline = { spec: {}, script: para, versions: [], notes: [b, old, c] };
  const next = withNotePatch(outline, { applyNotes: ["b", "c"] }, "PD", "now", "z");
  assert.equal(next.script, para.replace("두 번째 문장이에요.", "고친 문장이에요.").replace("셋째 문단.", "셋째를 고쳤어요."));
  assert.equal(next.versions.length, 1);
  assert.deepEqual(next.notes.map(n => [n.id, n.state, n.past]), [["b", "applied", undefined], ["old", "dismissed", "b"], ["c", "applied", undefined]]);
  assert.throws(() => applyScriptNotes(outline, ["b", "old"], "PD", "now"), /겹치는 수정안/);
});

test("채택한 지적 한 번에: notes on one paragraph go as one passage with every 갈래 · 이유 · 제안, the rest one by one", () => {
  const x = at("둘째 문단의 앞 문장.", { id: "x", text: "더 짧게", decision: { key: "k", issue: "i1", action: "adopt", gate: 7, reason: "글말이에요" } });
  const y = at("둘째 문단의 뒷 문장.", { id: "y", text: "입말로", decision: { key: "k", issue: "i2", action: "adopt", gate: 8, reason: "AI 꼴" } });
  const z = at("셋째 문단.", { id: "z" });
  const outline = { spec: {}, script: para, versions: [], notes: [x, y, z] };
  const done = bundleScriptNotes(outline, [x, y, z], false, () => "m1", "PD", "now", gate => ({ 7: "입말", 8: "AI식 문어 꼴" })[gate] ?? "");
  assert.deepEqual(done.ids, ["m1", "z"]);
  const merged = done.outline.notes.find(n => n.id === "m1");
  assert.equal(merged.quote, "둘째 문단의 앞 문장. 둘째 문단의 뒷 문장.");
  assert.deepEqual(merged.members, ["x", "y"]);
  assert.match(merged.text, /\[입말\] “둘째 문단의 앞 문장\.”: 글말이에요 → 더 짧게/);
  assert.match(merged.text, /\[AI식 문어 꼴\]/);
  assert.equal(noteSpot(para, merged).at, para.indexOf("둘째 문단"));
  assert.deepEqual(done.outline.notes.filter(n => n.past).map(n => [n.id, n.past]), [["x", "m1"], ["y", "m1"]]);
  // 새로 받기 folds the 수정안 already on that passage.
  const had = { ...outline, notes: [{ ...z, id: "w", state: "proposed", proposal: proposal("앞 안") }, z] };
  assert.deepEqual(bundleScriptNotes(had, [z], true, () => "m2", "PD", "now", () => "").outline.notes.map(n => [n.id, n.state, n.past]), [["w", "dismissed", "z"], ["z", "open", undefined]]);
  // 새로 받기 on the note that has the 수정안: a fresh copy is sent and the 수정안 stays readable as 지난 안.
  const again = bundleScriptNotes(had, [had.notes[0]], true, () => "m3", "PD", "now", () => "");
  assert.deepEqual(again.ids, ["m3"]);
  assert.deepEqual(again.outline.notes.map(n => [n.id, n.state, n.past, Boolean(n.proposal)]), [["w", "dismissed", "m3", true], ["z", "open", undefined, false], ["m3", "open", undefined, false]]);
});

test("the review card sends adopted 지적 as one job and shows a passage that already has a 수정안 instead of a new rewrite", () => {
  const card = readFileSync("components/youtube-process-review2.tsx", "utf8");
  assert.match(card, /채택한 지적 한 번에 다시 쓰기/);
  assert.match(card, /이 문장은 이미 수정안이 있어요/);
  assert.match(card, /onRewrite\(\[note\.id\], true\)/);
  // 채택 no longer opens the send box by itself: several are adopted, then sent once.
  assert.doesNotMatch(card, /setQueued/);
  const jobs = readFileSync("lib/server/youtube-ai-jobs.ts", "utf8");
  assert.match(jobs, /if \(input\.task === "script-notes"\) continue;/);
  assert.match(jobs, /assertScriptNotesInputs\(state, \[\.\.\.new Set\(input\.notes\)\], inJob, input\.fresh === true\)/);
});
