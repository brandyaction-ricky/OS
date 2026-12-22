export type LineChange = { kind: "same" | "added" | "removed"; text: string; oldLine: number | null; newLine: number | null };

// A bounded LCS keeps the common 2,000-line review case exact and fast. Very
// large documents still get a lossless prefix/middle/suffix comparison instead
// of allocating an unbounded quadratic table.
export function diffMarkdownLines(before: string, after: string): LineChange[] {
  const oldLines = before.split("\n");
  const newLines = after.split("\n");
  const n = oldLines.length;
  const m = newLines.length;
  const result: LineChange[] = [];
  const add = (kind: LineChange["kind"], text: string, oldLine: number | null, newLine: number | null) => result.push({ kind, text, oldLine, newLine });
  if (n * m > 4_000_000) {
    let start = 0;
    while (start < Math.min(n, m) && oldLines[start] === newLines[start]) { add("same", oldLines[start], start + 1, start + 1); start += 1; }
    let tail = 0;
    while (tail < Math.min(n - start, m - start) && oldLines[n - 1 - tail] === newLines[m - 1 - tail]) tail += 1;
    for (let i = start; i < n - tail; i += 1) add("removed", oldLines[i], i + 1, null);
    for (let j = start; j < m - tail; j += 1) add("added", newLines[j], null, j + 1);
    for (let i = 0; i < tail; i += 1) add("same", oldLines[n - tail + i], n - tail + i + 1, m - tail + i + 1);
    return result;
  }
  const width = m + 1;
  const table = new Uint16Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      const index = i * width + j;
      table[index] = oldLines[i] === newLines[j]
        ? table[(i + 1) * width + j + 1] + 1
        : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
    }
  }
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && oldLines[i] === newLines[j]) { add("same", oldLines[i], i + 1, j + 1); i += 1; j += 1; }
    else if (i < n && (j === m || table[(i + 1) * width + j] >= table[i * width + j + 1])) { add("removed", oldLines[i], i + 1, null); i += 1; }
    else { add("added", newLines[j], null, j + 1); j += 1; }
  }
  return result;
}

// A table row's cells, or null for any other line. `\|` inside a cell is not a border.
function tableCells(line: string) {
  if (!/^\s*\|.*\|\s*$/.test(line)) return null;
  return line.trim().slice(1, -1).split(/(?<!\\)\|/).map((cell) => cell.trim());
}
const unescape = (cell: string) => cell.replace(/\\([!-/:-@[-`{-~])/g, "$1");
// What a line says, ignoring how the editor spaced or escaped it: one edited cell makes the editor re-pad every row of the
// table and escape `~`, which must not count as the person changing those rows. Nor does a list number: the editor counts every
// list from 1 and moves the numbers below an added item (2026-12-22).
function lineKey(line: string) {
  const cells = tableCells(line);
  return cells ? `|${cells.map((cell) => (/^:?-+:?$/.test(cell) ? "---" : unescape(cell))).join("|")}|` : line.replace(ORDERED, "$1#$3");
}
// The same for the original text beside the editor's rewrite of it: escapes, bullets, indents and rules are style there too.
function styleKey(line: string) {
  if (tableCells(line)) return lineKey(line);
  const text = unescape(line).trim();
  return /^([-*_])(\s*\1){2,}$/.test(text) ? "---" : text.replace(/^(?:(\d+)[.)]|[*+-])\s+/, (_mark, number) => (number ? "# " : "- "));
}
const keyed = (lines: string[], key = lineKey) => lines.map(key).join("\n");
const ORDERED = /^(\s*)(\d+)([.)]\s)/, MARKER = /^(\s*)(?:(\d+)[.)]|[*+-])\s+/;
const numberOf = (line = "") => { const found = line.match(ORDERED); return found ? Number(found[2]) : null; };
/** The line's own list number, moved only as far as the editor's moved (an item added or deleted above it). */
function renumber(line: string, by: number) { return by ? line.replace(ORDERED, (_all, indent, number, mark) => `${indent}${Number(number) + by}${mark}`) : line; }
const moved = (was: string | undefined, is: string | undefined) => (numberOf(is) ?? 0) - (numberOf(was) ?? numberOf(is) ?? 0);
/** An edited line keeps its own list mark, and characters the editor escaped but the original did not stay unescaped. */
function restyle(original: string, normalized: string, edited: string) {
  const own = original.match(MARKER), was = normalized.match(MARKER), now = edited.match(MARKER);
  const same = own && was && now && was[1] === now[1] && Boolean(own[2]) === Boolean(was[2]) && Boolean(was[2]) === Boolean(now[2]);
  let out = same ? renumber(own[0], moved(normalized, edited)) + edited.slice(now[0].length) : edited;
  for (const [mark, char] of normalized.matchAll(/\\([!-/:-@[-`{-~])/g)) if (original.includes(char) && !original.includes(mark)) out = out.replaceAll(mark, char);
  return out;
}
// An edited table row: cells the person did not change keep the original cell text, and no padding is added.
function mergeRow(original: string | undefined, normalized: string, edited: string) {
  const o = original === undefined ? null : tableCells(original), n = tableCells(normalized), e = tableCells(edited);
  if (!e) return original === undefined ? edited : restyle(original, normalized, edited);
  const same = o && n && o.length === e.length && n.length === e.length;
  return `| ${e.map((cell, i) => (same && unescape(cell) === unescape(n![i]) ? o![i] : /^:?-+:?$/.test(cell) ? cell.replace(/-+/, "---") : cell)).join(" | ")} |`;
}

/**
 * 정본 변경 제안 (2026-11-12): the rich editor writes every line back in its own style (escaped `*`, `*` bullets, padded tables,
 * HTML as text) even when one line changed. Given the text the editor was opened with (`original`), what the editor made of it
 * untouched (`normalized`) and what it holds now (`edited`), keep the original wording of every part the person did not change and
 * take the editor's text only where they did. A part the editor rewrote and the person also edited takes the edited text; an
 * edited table row keeps its untouched cells as written and gets no padding, an edited line its list mark and its own escaping.
 */
export function keepOriginalLines(original: string, normalized: string, edited: string) {
  if (normalized === edited) return original;
  const base = normalized.split("\n"), from = original.split("\n"), now = edited.split("\n");
  // Units over the normalized lines: one line the editor left alone, or a run it rewrote, with the original lines behind it.
  // A run rewritten line for line (escapes, bullets, table padding) is split back into single lines, so editing one bullet or one
  // table row keeps the rest of the list or table as it was.
  const units: { from: number; to: number; text: string[] }[] = [];
  let at = 0, run: { from: number; to: number; text: string[] } | null = null;
  const close = () => {
    if (!run) return;
    if (run.to - run.from === run.text.length) run.text.forEach((line, k) => units.push({ from: run!.from + k, to: run!.from + k + 1, text: [line] }));
    else units.push(run);
    run = null;
  };
  for (const change of diffMarkdownLines(keyed(base, styleKey), keyed(from, styleKey))) {
    if (change.kind === "same") { close(); units.push({ from: at, to: at + 1, text: [from[change.newLine! - 1]] }); at += 1; }
    else {
      run ??= { from: at, to: at, text: [] };
      if (change.kind === "removed") { at += 1; run.to = at; } else run.text.push(from[change.newLine! - 1]);
    }
  }
  close();
  // What the person did to each normalized line: kept, replaced (removed lines paired in order with the lines added right after
  // them), or removed; and the lines they added before it (index base.length = the end).
  const kept = new Array<string | undefined>(base.length).fill(undefined); // filled: every() below skips holes
  const replaced = new Array<string | undefined>(base.length);
  const added: string[][] = Array.from({ length: base.length + 1 }, () => []);
  const pending: number[] = [];
  at = 0;
  for (const change of diffMarkdownLines(keyed(base), keyed(now))) {
    const text = now[(change.newLine ?? 1) - 1];
    if (change.kind === "added") { const k = pending.shift(); if (k === undefined) added[at].push(text); else replaced[k] = text; }
    else if (change.kind === "removed") { pending.push(at); at += 1; }
    else { pending.length = 0; kept[at] = text; at += 1; }
  }
  const out: string[] = [];
  // An added list item counts on from the original number of the item above it (or below, at the top of the list).
  const own = new Map(units.flatMap((unit) => (unit.to - unit.from === 1 && unit.text.length === 1 ? [[unit.from, unit.text[0]] as const] : [])));
  const fresh = (k: number) => added[k].splice(0).map((line) => {
    const near = [k - 1, k].find((j) => numberOf(base[j]) !== null && numberOf(own.get(j)) !== null);
    return renumber(mergeRow(undefined, line, line), near === undefined ? 0 : numberOf(own.get(near))! - numberOf(base[near])!);
  });
  for (const unit of units) {
    out.push(...fresh(unit.from));
    const untouched = kept.slice(unit.from, unit.to).every((line) => line !== undefined) && added.slice(unit.from + 1, unit.to).every((lines) => !lines.length);
    if (untouched) { out.push(...unit.text.map((line, k) => renumber(line, unit.text.length === unit.to - unit.from ? moved(base[unit.from + k], kept[unit.from + k]) : 0))); continue; }
    // One edited line: a table row keeps its untouched cells as written.
    if (unit.to - unit.from === 1 && unit.text.length === 1 && replaced[unit.from] !== undefined) {
      out.push(mergeRow(unit.text[0], base[unit.from], replaced[unit.from]!));
      continue;
    }
    for (let k = unit.from; k < unit.to; k += 1) {
      if (k > unit.from) out.push(...fresh(k));
      if (kept[k] !== undefined) out.push(kept[k]!);
      else if (replaced[k] !== undefined) out.push(mergeRow(undefined, replaced[k]!, replaced[k]!));
    }
  }
  out.push(...fresh(base.length));
  return out.join("\n");
}
