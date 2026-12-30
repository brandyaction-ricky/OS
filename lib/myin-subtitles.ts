// 자막 한꺼번에 고치기 (유쓰 요청 1/8, 2026-11-02). Logan's engine draws the video's subtitles and writes the YouTube SRT from the same
// subs_myin.ass (render_myin.py load → M.load_subs · write_srt), so changing its Dialogue lines changes both alike and leaves the script and
// the voice as they are. An edit keeps the lines it replaced: on a re-made voice, lines that no longer read that way are not changed and are
// shown as 확인 필요.
// 메모장처럼 나누고 합치기 (수정 요청 2026-12-30): one line of `to` is one subtitle, so an edit can also cut a subtitle in two or join `n` of
// them. The time a new subtitle starts is when its first word is said.
import { matchingBlocks, myinNorm } from "./myin-storyboard.ts";

export interface SubtitleEdit { i: number; /** how many of stage 1's lines it replaces (none = one) */ n?: number; from: string; to: string; /** made by the OS (따옴표 안의 말), not by a person */ auto?: true }
export interface SubtitleLine { i: number; start: string; end: string; text: string }
/** A subtitle as the video shows it. `i`: the first of stage 1's lines it comes from; `stop`: a sentence ends here (its period is not shown). */
export interface SubtitleRow { i: number; start: number; end: number; text: string; edited?: true; auto?: true; stop?: true }
type Words = [number, number, string][];
/** The most letters one edit holds, and what the check list says of a broken quote. */
export const SUBTITLE_GROUP = 4000;
export const SUBTITLE_BREAK = "따옴표 안에서 끊겼어요";

const DIALOGUE = /^(Dialogue: (?:[^,\n]*,){9})(.*)$/;
/** The Dialogue lines in order (their number is what Logan's 자막 검수 calls them by). */
export function subtitleLines(ass: string): SubtitleLine[] {
  const lines: SubtitleLine[] = [];
  for (const row of ass.replace(/\r/g, "").split("\n")) {
    const match = row.match(DIALOGUE);
    if (!match) continue;
    const [, start = "", end = ""] = match[1].split(",");
    lines.push({ i: lines.length, start, end, text: match[2] });
  }
  return lines;
}
const cents = (at: number) => Math.round(at * 100) / 100;
const seconds = (at: string) => { const [h = "0", m = "0", s = "0"] = at.trim().split(":"); return cents(Number(h) * 3600 + Number(m) * 60 + Number(s)); };
const stamp = (at: number) => { const cs = Math.round(at * 100); return `${Math.floor(cs / 360_000)}:${String(Math.floor(cs / 6000) % 60).padStart(2, "0")}:${String(Math.floor(cs / 100) % 60).padStart(2, "0")}.${String(cs % 100).padStart(2, "0")}`; };
const solid = (text: string) => text.replace(/\s+/g, "");
const startsOf = (texts: string[]) => { let at = 0; return texts.map((text) => { const here = at; at += solid(text).length; return here; }); };
/** The words said while a line is on screen: up to when the next line starts. */
const saidIn = (lines: SubtitleLine[], k: number, words: Words) => {
  const from = seconds(lines[k].start) - 0.02, to = lines[k + 1] ? seconds(lines[k + 1].start) - 0.02 : Infinity;
  return words.filter(([at]) => at >= from && at < to);
};

/** Where each new line starts in the letters of the old ones (spaces aside): moved lines keep their letters, a changed letter its place. */
function placed(old: string[], next: string[]) {
  const A = old.map(solid).join(""), B = next.map(solid).join(""), lines = startsOf(old), most = Math.min(A.length, B.length);
  // The letters that read alike from both ends are left out of the match: a cut or a joining changes none, so it costs nothing.
  let head = 0, tail = 0;
  while (head < most && A[head] === B[head]) head++;
  while (tail < most - head && A.at(-1 - tail) === B.at(-1 - tail)) tail++;
  const blocks = [[0, 0, head], ...matchingBlocks(A.slice(head, A.length - tail), B.slice(head, B.length - tail)).map(([x, y, n]) => [x + head, y + head, n]),
    [A.length - tail, B.length - tail, tail]].filter(([, , n]) => n);
  return startsOf(next).map((at, j) => {
    if (!j) return 0;
    const same = blocks.find(([, y, n]) => y <= at && at < y + n);
    if (same) return same[0] + at - same[1];
    const before = blocks.filter(([, y, n]) => y + n <= at).at(-1), after = blocks.find(([, y]) => y > at);
    const lo = before ? before[0] + before[2] : 0, hi = after ? after[0] : A.length;
    return lines.find((start) => start >= lo && start <= hi) ?? lo;
  });
}
/** When letter `c` of line `k` is said, as early before its word as the line itself starts before its first one. */
function saidAt(lines: SubtitleLine[], k: number, c: number, words: Words) {
  const from = seconds(lines[k].start), to = seconds(lines[k].end), said = saidIn(lines, k, words);
  const text = myinNorm(lines[k].text), at = myinNorm(solid(lines[k].text).slice(0, c)).length, spoken = said.map((word) => myinNorm(word[2]));
  let time = from + (to - from) * at / Math.max(1, text.length);
  if (spoken.join("") && text) {
    const blocks = matchingBlocks(text, spoken.join("")), hit = blocks.find(([x, , n]) => x <= at && at < x + n), before = blocks.filter(([x, , n]) => x + n <= at).at(-1);
    let s = hit ? hit[1] + at - hit[0] : before ? before[1] + before[2] : 0, w = 0;
    while (w < spoken.length - 1 && s >= spoken[w].length) s -= spoken[w++].length;
    const [a, b] = said[w];
    time = a + (b - a) * s / Math.max(1, spoken[w].length) - Math.min(0.1, Math.max(0, said[0][0] - from));
  }
  return cents(Math.min(Math.max(time, from + 0.05), Math.max(from + 0.05, to - 0.05)));
}

/** How the drawing itself parts a line nobody edited (베마이 r11, at a scene change). */
export type SubtitleCut = (row: [number, number, string]) => [number, number, string][];
/** The ASS with the edits whose lines still read `from`, and the subtitles as the video shows them; the rest are conflicts. */
export function applySubtitleEdits(ass: string, edits: SubtitleEdit[], words: Words = [], cut: SubtitleCut = (row) => [row]) {
  const lines = subtitleLines(ass), byLine = new Map(edits.map((edit) => [edit.i, edit])), used = new Set<number>();
  const rows: SubtitleRow[] = [], out: string[] = [];
  const stop = (k: number) => /[.?!]["'”’)]*$/.test(saidIn(lines, k, words).at(-1)?.[2] ?? "") ? { stop: true as const } : {};
  const show = (row: SubtitleRow) => { const parts = row.edited && !row.auto ? [[row.start, row.end, row.text] as const] : cut([row.start, row.end, row.text]);
    parts.forEach(([start, end, text], j) => { const { stop: ends, ...rest } = row; rows.push({ ...rest, start, end, text, ...(ends && j === parts.length - 1 ? { stop: ends } : {}) }); }); };
  let i = -1, over = 0;
  for (const row of ass.replace(/\r/g, "").split("\n")) {
    const match = row.match(DIALOGUE);
    if (!match) { out.push(row); continue; }
    i++;
    if (over) { over--; continue; }
    const edit = byLine.get(i), n = edit?.n ?? 1, old = lines.slice(i, i + n);
    if (!edit || old.map((line) => line.text).join("\n") !== edit.from) {
      out.push(row);
      show({ i, start: seconds(lines[i].start), end: seconds(lines[i].end), text: match[2], ...stop(i) });
      continue;
    }
    const texts = edit.to.split("\n"), before = old.map((line) => line.text), starts = startsOf(before);
    const where = placed(before, texts).map((q) => { const k = starts.findLastIndex((start) => start <= q); return { k: i + k, c: q - starts[k] }; });
    const from = where.map(({ k, c }) => c ? saidAt(lines, k, c, words) : seconds(lines[k].start));
    texts.forEach((text, j) => {
      const next = where[j + 1], end = !next ? seconds(old[n - 1].end) : next.c ? from[j + 1] : seconds(lines[next.k - 1].end);
      show({ i, start: from[j], end, text, edited: true, ...(edit.auto ? { auto: true as const } : {}), ...(!next ? stop(i + n - 1) : next.c ? {} : stop(next.k - 1)) });
      const fields = match[1].split(",");
      out.push([fields[0], stamp(from[j]), stamp(end), ...fields.slice(3)].join(",") + text);
    });
    used.add(i); over = n - 1;
  }
  return { ass: out.join("\n"), rows, applied: used.size, conflicts: edits.filter((edit) => !used.has(edit.i)).map((edit) => edit.i) };
}

const within = (edit: SubtitleEdit, i: number, end: number) => edit.i < end && edit.i + (edit.n ?? 1) > i;
/**
 * The subtitles as they should read, one a line, as edits of stage 1's lines — as few lines as possible each, and what already reads so keeps
 * its edit (or has none). `wrong`: a line with no word of the voice, so there is no time for it. `auto`: the OS's own, which leaves alone every
 * place a person edited.
 */
export function subtitleEditsFor(ass: string, next: string[], was: SubtitleEdit[] = [], words: Words = [], cut?: SubtitleCut, auto = false): { edits: SubtitleEdit[]; wrong?: string } {
  const texts = subtitleLines(ass).map((line) => line.text), at = placed(texts, next), starts = startsOf(texts), all = solid(texts.join("")).length;
  const bad = at.findIndex((q, j) => q >= all || (j > 0 && q <= at[j - 1]));
  if (!next.length || bad >= 0) return { edits: [], wrong: next[bad] ?? "" };
  const now = applySubtitleEdits(ass, was, words, cut), plain = applySubtitleEdits(ass, [], words, cut).rows;
  const good = was.filter((edit) => !now.conflicts.includes(edit.i)), edits = new Set<SubtitleEdit>();
  const reads = (rows: SubtitleRow[], i: number, end: number) => rows.filter((row) => row.i >= i && row.i < end).map((row) => row.text).join("\n");
  const joints = [...at.flatMap((q, j) => { const k = starts.lastIndexOf(q); return k < 0 ? [] : [[k, j]]; }), [texts.length, next.length]];
  joints.slice(0, -1).forEach(([i, j], x) => {
    const [end, last] = joints[x + 1], to = next.slice(j, last).join("\n"), here = good.filter((edit) => within(edit, i, end));
    if (to === reads(now.rows, i, end) || (auto && here.length)) return here.forEach((edit) => edits.add(edit));
    // Put back as stage 1 had it: no edit, unless the OS had joined it (a voice made again would join it again).
    if (to === reads(plain, i, end) && !here.some((edit) => edit.auto)) return;
    edits.add({ i, ...(end - i > 1 ? { n: end - i } : {}), from: texts.slice(i, end).join("\n"), to, ...(auto ? { auto: true as const } : {}) });
  });
  const done = [...edits];
  return { edits: [...done, ...was.filter((edit) => now.conflicts.includes(edit.i) && !done.some((one) => within(one, edit.i, edit.i + 1)))].sort((a, b) => a.i - b.i) };
}

/** Edits on the lines of a voice made again: each goes to the nearest place that still reads what it replaced; the rest are `lost`. */
export function carrySubtitleEdits(ass: string, edits: SubtitleEdit[]) {
  const texts = subtitleLines(ass).map((line) => line.text), taken = new Set<number>(), kept: SubtitleEdit[] = [], lost: SubtitleEdit[] = [];
  for (const edit of edits) {
    const n = edit.n ?? 1, span = (i: number) => Array.from({ length: n }, (_, x) => i + x);
    const i = texts.map((_, k) => k).filter((k) => texts.slice(k, k + n).join("\n") === edit.from && !span(k).some((x) => taken.has(x)))
      .sort((a, b) => Math.abs(a - edit.i) - Math.abs(b - edit.i))[0];
    if (i === undefined) lost.push(edit); else { kept.push({ ...edit, i }); span(i).forEach((x) => taken.add(x)); }
  }
  return { kept: kept.sort((a, b) => a.i - b.i), lost };
}

// ── 따옴표 안의 말은 한 자막에 (수정 요청 2026-12-30) ──
/** 자막 규칙 myin-v3 (subtitle_rules_myin.json): one line, the shortest time and the fastest reading. */
const LONGEST = 18, SHORTEST = 0.83, FASTEST = 12;
/** Letters as the subtitle rule counts them: 한글 · 숫자 1, other marks 0.5, spaces 0. */
export const subtitleLength = (text: string) => [...text].reduce((sum, ch) => sum + (/[가-힣0-9]/.test(ch) ? 1 : /\s/.test(ch) ? 0 : 0.5), 0);
/** Where quoted words start and end; a mark that never closes is not a quote. */
function quoteSpans(text: string) {
  const spans: [number, number][] = [];
  let open = -1, close = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i], before = text[i - 1] ?? " ", after = text[i + 1] ?? " ", opens = /[\s([{<「『]/.test(before) && /\S/.test(after);
    if (open < 0) {
      if (ch === "“" || ch === "‘") { open = i; close = ch === "“" ? "”" : "’"; }
      else if ((ch === "\"" || ch === "'") && opens) { open = i; close = ch; }
    } else if (ch === close && !(/["']/.test(ch) && opens)) { spans.push([open, i + 1]); open = -1; }
    else if (i - open > 200) { i = open; open = -1; }
  }
  return spans;
}
const clauseEnds = (text: string) => /[,.?!…]["'”’)]*$/.test(text);
/** The lines after which a quote is broken: it fits one subtitle, or the break is not at a comma or a sentence's end. */
export function quoteBreaks(texts: string[], stops: (boolean | undefined)[] = []) {
  const all = texts.join("\n"), broken = new Set<number>();
  for (const [a, b] of quoteSpans(all)) {
    const fits = subtitleLength(all.slice(a, b)) <= LONGEST;
    for (let at = all.indexOf("\n", a); at >= 0 && at < b; at = all.indexOf("\n", at + 1)) {
      const k = all.slice(0, at).split("\n").length - 1;
      if (fits || !(clauseEnds(texts[k]) || stops[k])) broken.add(k);
    }
  }
  return [...broken].sort((x, y) => x - y);
}
/** The same words with each broken quote put in one subtitle (one too long for a line: at its commas and sentence ends only). */
export function joinQuotes(texts: string[], stops: (boolean | undefined)[] = []) {
  if (!quoteBreaks(texts, stops).length) return texts;
  const words = texts.flatMap((text, k) => { const all = text.split(/\s+/).filter(Boolean); return all.map((word, j) => ({ word, cut: j === all.length - 1, stop: j === all.length - 1 && Boolean(stops[k]) })); });
  const text = (from: number, to: number) => words.slice(from, to).map(({ word, stop }, j, on) => stop && j < on.length - 1 && !clauseEnds(word) ? `${word}.` : word).join(" ");
  const all = words.map(({ word }) => word).join(" ");
  let at = 0;
  const places = words.map(({ word }) => { const here = at; at += word.length + 1; return here; });
  for (const [a, b] of quoteSpans(all)) {
    const first = places.findLastIndex((place) => place <= a), end = places.findLastIndex((place) => place < b) + 1;
    if (!words.slice(first, end - 1).some(({ cut }) => cut)) continue;
    // The clauses of a quote too long for one line, packed into as few lines as they need.
    const cuts: number[] = [];
    if (subtitleLength(text(first, end)) > LONGEST) {
      let from = first, last = first;
      for (let w = first; w < end; w++) {
        if (w < end - 1 && !clauseEnds(words[w].word) && !words[w].stop) continue;
        if (subtitleLength(text(from, w + 1)) > LONGEST && last > from) { cuts.push(last); from = last; }
        last = w + 1;
        if (subtitleLength(text(from, last)) > LONGEST) { cuts.length = 0; from = -1; break; }
      }
      if (from < 0) continue;   // one clause longer than a line: left as it was, for a person
    }
    for (let w = first; w < end - 1; w++) words[w].cut = cuts.includes(w + 1);
    if (first) words[first - 1].cut = true;
    words[end - 1].cut = true;
    // A word or two left alone beside it stays with it where the line has room.
    const before = words.slice(0, Math.max(0, first - 1)).findLastIndex(({ cut }) => cut) + 1, head = cuts[0] ?? end, tail = cuts.at(-1) ?? first;
    if (first > before && subtitleLength(text(before, first)) <= 5 && subtitleLength(text(before, head)) <= LONGEST) words[first - 1].cut = false;
    const after = end + words.slice(end).findIndex(({ cut }) => cut) + 1, from = head === end && first && !words[first - 1].cut ? before : tail;
    if (after > end && subtitleLength(text(end, after)) <= 4 && subtitleLength(text(from, after)) <= LONGEST) words[end - 1].cut = false;
  }
  const out: string[] = [];
  for (let w = 0, from = 0; w < words.length; w++) if (words[w].cut) { out.push(text(from, w + 1)); from = w + 1; }
  return out;
}
/** The edits a new voice starts with: what people changed before, on its lines (what no longer fits stays, as 확인 필요), and quotes put together. */
export function voicedSubtitleEdits(ass: string, words: Words, was: SubtitleEdit[], join: boolean) {
  const { kept, lost } = carrySubtitleEdits(ass, was.filter((edit) => !edit.auto)), { rows } = applySubtitleEdits(ass, kept, words);
  const edits = join ? subtitleEditsFor(ass, joinQuotes(rows.map((row) => row.text), rows.map((row) => row.stop)), kept, words, undefined, true).edits : kept;
  return [...edits, ...lost.filter((edit) => !edits.some((one) => within(one, edit.i, edit.i + 1)))].sort((a, b) => a.i - b.i).slice(0, 600);
}
/** What the subtitle rule says of one subtitle: too long, gone too soon, too fast to read. */
export function subtitleNotes({ start, end, text }: Pick<SubtitleRow, "start" | "end" | "text">) {
  const length = subtitleLength(text), time = end - start;
  return [length > LONGEST + 1.5 ? `${Math.ceil(length)}자예요. 한 줄에 길어요` : "", time < SHORTEST - 0.005 ? `${time.toFixed(1)}초만 떠요` : "",
    length / Math.max(time, 0.01) > FASTEST ? `1초에 ${Math.round(length / Math.max(time, 0.01))}자라 읽기 빨라요` : ""].filter(Boolean);
}

/** Words only: no line breaks or ASS override braces (the engine would draw them), not empty. */
export const subtitleTextProblem = (text: string) => !text.trim() ? "빈 자막은 둘 수 없어요." : /[\n\r{}]/.test(text) ? "줄바꿈과 { } 는 쓸 수 없어요." : text.length > 80 ? "한 줄은 80자까지예요." : "";

/** Logan's 자막 검수 (subs_qc.md) rule lines — 「  - 99: 짧은 꼬리 줄 '맞아요'」 — by line number. */
export function subtitleIssues(qc: string) {
  return [...qc.matchAll(/^\s*-\s*(\d+):\s*(.+)$/gm)].map((match) => ({ i: Number(match[1]), note: match[2].trim().slice(0, 120) }));
}
