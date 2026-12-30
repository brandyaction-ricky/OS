// 최신정보형 (대표 2026-12-14, 「최신정보형 정본」 §5 · 본보기 원고 「읽는 법」): the 원고 is one sentence a line, and between the 낭독 lines
// sit lines nobody reads aloud — [클립 n] · [글 n] · [쪽지] with their 원문 / 번역 (「> 」 lines), 「↳ 자막:」 under a 낭독 line, 「//」 between
// 대목, and the 자료 표 · 근거 표 at the end. Checks and length count only what 안저 reads.
import { actingOnly, myinSpokenLine } from "../myin-script.ts";

/**
 * A 원고 saved by the editor escapes markdown marks (「\\[클립 1]」, 「\\>」): read each line without them. Pasting can also drop the 「>」 of a
 * 원문 · 자막 · 화면 번역 · 출처 line (버핏 편, 2026-12-24); it is still that line, not something 안저 reads aloud. r16.py engine_markup does the same.
 */
const plain = (raw: string) => raw.trim().replace(/\\([\\`*_{}[\]()#+\-.!>|])/g, "$1").replace(/^(?=(?:원문|자막|화면 번역|출처)\s*[:：])/, "> ");
/** Sections that carry no 낭독: the reading key at the top and the tables at the end. */
const QUIET_SECTION = /^(읽는 법|자료 표|원고에 쓴 숫자|근거)|출처/;
/** Lines that are shown or noted, never read. */
const QUIET_LINE = /^(?:\*\*\[|\[(?:클립|글|쪽지|낭독)|>|↳|\/\/|---|\||- )/;

/** The 원고 as 안저 reads it: section titles and 낭독 lines only (each line its own paragraph). */
export function newsSpoken(md: string) {
  const out: string[] = [];
  let quiet = false;
  for (const raw of md.replace(/\r/g, "").split("\n")) {
    const line = plain(raw);
    if (line.startsWith("## ")) { quiet = QUIET_SECTION.test(line.slice(3).trim()); if (!quiet) out.push(line); continue; }
    if (!line || quiet || line.startsWith("# ") || QUIET_LINE.test(line)) continue;
    out.push(line);
  }
  return out.join("\n\n");
}

/** The script file the render PC reads for a 최신정보형 원고: 낭독 lines (one a paragraph) with their 「↳ 자막:」 lines kept under them. */
export function newsVoiceMarkdown(md: string) {
  const out: string[] = [];
  let quiet = false;
  for (const raw of md.replace(/\r/g, "").split("\n")) {
    const line = plain(raw);
    if (line.startsWith("## ")) { quiet = QUIET_SECTION.test(line.slice(3).trim()); if (!quiet) out.push(line); continue; }
    if (!line || quiet || line.startsWith("# ")) continue;
    if (line.startsWith("↳")) { if (out.length && !out.at(-1)!.startsWith("## ")) out.push(line); continue; }
    if (QUIET_LINE.test(line) || !myinSpokenLine(line)) continue;
    out.push(line);
  }
  return out.join("\n") + "\n";
}

/** What the screen shows between 낭독 lines: a clip (원어 음성 + 번역 자막), a 글 화면, or a 쪽지 낱말. */
export interface NewsInsert {
  kind: "clip" | "text" | "note";
  /** [클립 n] / [글 n] number; 0 for a 쪽지. */
  n: number;
  /** Shown after this 낭독 paragraph (0-based, as the run counts them); -1 = before the first. */
  after: number;
  /** The line after the tag: 「NBC 뉴스 「Top Story」 · 2026년 1월 27일 · 약 6초」, or the 쪽지 낱말. */
  head: string;
  original: string[];
  /** 번역 자막 (클립) or 화면 번역 (글). */
  text: string[];
}

const TAG = /^(?:\*\*)?\[(클립|글|쪽지)\s*(\d*)\](?:\*\*)?\s*(.*)$/;
const QUOTE = /^>\s*(원문|자막|화면 번역)\s*[:：]\s*(.*)$/;

/** Every [클립 n] · [글 n] · [쪽지] of a 최신정보형 원고, placed by the 낭독 paragraph it follows. */
export function newsInserts(md: string): NewsInsert[] {
  const out: NewsInsert[] = [];
  let quiet = false, spoken = 0, open: NewsInsert | null = null;
  for (const raw of md.replace(/\r/g, "").split("\n")) {
    const line = plain(raw);
    if (line.startsWith("## ")) { quiet = QUIET_SECTION.test(line.slice(3).trim()); open = null; continue; }
    if (!line || quiet || line.startsWith("# ")) continue;
    const tag = TAG.exec(line);
    if (tag) {
      const kind = tag[1] === "클립" ? "clip" : tag[1] === "글" ? "text" : "note";
      out.push(open = { kind, n: Number(tag[2] || 0), after: spoken - 1, head: tag[3].trim(), original: [], text: [] });
      continue;
    }
    const quote = QUOTE.exec(line);
    if (quote && open) { (quote[1] === "원문" ? open.original : open.text).push(quote[2].replace(/^"|"$/g, "").trim()); continue; }
    if (QUIET_LINE.test(line) || !myinSpokenLine(line) || actingOnly(line)) continue;
    open = null; spoken += 1;
  }
  return out;
}

/**
 * 클립 준비 (대표 2026-12-14, 정본 3-1절): per [클립 n], where to take it — the address and the part (원본 기준 초) — and how the
 * screen names the source. Only these are kept; the render PC takes that part when it makes the video and deletes it after.
 */
export interface NewsClip { n: number; url: string; start: number; end: number; label: string; /** It has music of its own: ours is silent while it plays (직원 QA 2026-12-30). */ ownMusic?: true }
export const NEWS_CLIP_MAX_SEC = 60;
/** "1:05" or "65" or "65.5" → seconds; null when it is not a time. */
export function clipSeconds(value: string): number | null {
  const parts = value.trim().split(":");
  if (!parts[0] || parts.length > 3 || parts.some(part => !/^\d+(?:\.\d+)?$/.test(part))) return null;
  return parts.reduce((sum, part) => sum * 60 + Number(part), 0);
}
export const clipTime = (sec: number) => { const t = Math.round(sec * 10); return `${Math.floor(t / 600)}:${String(Math.floor(t / 10) % 60).padStart(2, "0")}${t % 10 ? `.${t % 10}` : ""}`; };

/** What still stops a 최신정보형 원고 at 클립 준비: every [클립 n] needs an address and a part of 0.5–60 seconds. */
export function newsClipsMissing(script: string, clips: NewsClip[] | undefined) {
  const wanted = [...new Set(newsInserts(script).filter(item => item.kind === "clip").map(item => item.n))].sort((a, b) => a - b);
  const bad = wanted.filter(n => { const clip = clips?.find(row => row.n === n); return !clip || !/^https?:\/\//.test(clip.url) || !(clip.end - clip.start >= 0.5 && clip.end - clip.start <= NEWS_CLIP_MAX_SEC); });
  return bad.length ? `클립 준비에서 클립 ${bad.join(" · ")}번의 영상 주소와 구간을 넣어 주세요` : "";
}

/** What the render PC splices into a 최신정보형 video: each [클립] · [글] · [쪽지] after its 낭독 line, a clip with where to take it. */
export function newsJobInserts(script: string, clips: NewsClip[] | undefined) {
  return newsInserts(script).map(item => {
    if (item.kind !== "clip") return item;
    const clip = clips?.find(row => row.n === item.n);
    return { ...item, url: clip?.url ?? "", start: clip?.start ?? 0, end: clip?.end ?? 0, label: clip?.label || item.head.split("·").slice(0, 2).join("·").trim(), ...(clip?.ownMusic ? { ownMusic: true as const } : {}) };
  });
}

/**
 * 클립 원문 대조 (대표 2026-12-24, 요청 74b81a89): before anything is paid for, a render PC takes the sound of each part a person confirmed,
 * writes down what is said in it, and 제작 waits until every 「> 원문:」 is what was heard. One check per part (address · start · end), so a
 * changed link or time asks for the 확인 again, while a changed 원문 is compared with what was already heard.
 */
export interface NewsClipCheck {
  url: string; start: number; end: number;
  /** Who confirmed the link and part, and when. */
  by: string; name: string; at: string;
  state: "waiting" | "heard" | "failed";
  /** What each listening model wrote down; a word counts as different only when every model heard it differently. */
  heard: string[];
  /** 「들어서 확인함」: the 원문 a person passed after listening, by whom and when. */
  passes?: { original: string; by: string; name: string; at: string }[];
}
type JobInsert = ReturnType<typeof newsJobInserts>[number];
export interface HeardWord { text: string; ok: boolean }

const FILLERS = /\b(?:u+h+|u+m+|e+r+m?|a+h+|h+m+|m+h*m+|you know)\b/gi;
/** Words of Latin and other spaced scripts; Hangul, Kana and Han by the letter (their spacing differs by who writes it down). */
const HEARD_WORD = /[\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]|[\p{L}\p{N}']+/gu;
const heardWords = (text: string) => text.replace(/[‘’`]/g, "'").replace(/%/g, " percent ").replace(FILLERS, value => " ".repeat(value.length)).toLowerCase().match(HEARD_WORD) ?? [];
/** A part may cut into the word before or after the quote. */
const EDGE_WORDS = 2;

/** The words of `a` that `b` has in the same order (longest common subsequence), and how many words of `b` sit between them. */
function align(a: string[], b: string[]) {
  const table = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
  const said = a.map(() => false), extra = Array.from({ length: a.length + 1 }, () => 0), used = b.map(() => false);
  let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { said[i++] = true; used[j++] = true; }
    else if (j >= b.length || i < a.length && table[i + 1][j] >= table[i][j + 1]) i += 1;
    else { extra[i] += 1; j += 1; }
  }
  return { said, extra, used };
}

/** The 원고's 원문 against what was heard: same = nothing missing, nothing else said inside it, at most a cut word at either end. */
export function compareHeard(original: string, heard: string[]) {
  const words = heardWords(original), runs = heard.map(text => align(words, heardWords(text)));
  const ok = words.map((_, index) => runs.some(run => run.said[index]));
  const inside = words.some((_, index) => index > 0 && runs.length > 0 && runs.every(run => run.extra[index] > 0));
  const edge = runs.length > 0 && [0, words.length].some(index => runs.every(run => run.extra[index] > EDGE_WORDS));
  // The last model is the larger one: its words are the ones shown.
  const shown = heardWords(heard.at(-1) ?? ""), used = runs.at(-1)?.used ?? [];
  return { same: words.length > 0 && runs.length > 0 && ok.every(Boolean) && !inside && !edge,
    original: words.map((text, index) => ({ text, ok: ok[index] })), heard: shown.map((text, index) => ({ text, ok: used[index] ?? false })) };
}

const unfilled = (item: { head: string; original: string[]; text: string[] }) => !item.original.join("").trim() || [item.head, ...item.original, ...item.text].some(line => line.includes("〔"));
export type NewsClipState = "fill" | "part" | "confirm" | "waiting" | "failed" | "different" | "same" | "passed";
export interface NewsClipRow { n: number; place: number; original: string; url: string; start: number; end: number; state: NewsClipState; check: NewsClipCheck | null; compared: ReturnType<typeof compareHeard> | null; pass: { name: string; at: string } | null }

/** Every [클립 n] of the 원고 in order, with where its 대조 stands. The same number twice is two rows: one part, two 원문. */
export function newsClipRows(inserts: JobInsert[], checks: NewsClipCheck[]): NewsClipRow[] {
  return inserts.filter(item => item.kind === "clip").map((item, place) => {
    const { url = "", start = 0, end = 0 } = item as { url?: string; start?: number; end?: number };
    const original = item.original.join(" ").trim(), check = checks.find(row => row.url === url && row.start === start && row.end === end) ?? null;
    const compared = check?.state === "heard" ? compareHeard(original, check.heard) : null;
    const passed = check?.passes?.find(row => row.original === original) ?? null;
    const state: NewsClipState = unfilled(item) ? "fill" : !/^https?:\/\//.test(url) || !(end - start >= 0.5 && end - start <= NEWS_CLIP_MAX_SEC) ? "part" : !check ? "confirm"
      : check.state === "waiting" ? "waiting" : check.state === "failed" ? "failed" : compared?.same ? "same" : passed ? "passed" : "different";
    return { n: item.n, place, original, url, start, end, state, check, compared, pass: state === "passed" && passed ? { name: passed.name, at: passed.at } : null };
  });
}

/** What still stops 제작 at the 원문: an empty or 〔 〕 원문 (클립 · 글), a part nobody confirmed, one not heard yet, or other words than the 원고's. */
export function newsClipCheckMissing(inserts: JobInsert[], checks: NewsClipCheck[]) {
  const empty = [...new Set(inserts.filter(item => item.kind !== "note" && unfilled(item)).map(item => `${item.kind === "clip" ? "클립" : "글"} ${item.n}`))];
  if (empty.length) return `원고의 ${empty.join(" · ")}번을 채워 주세요 (원문이 비었거나 〔 〕가 남아 있어요)`;
  const rows = newsClipRows(inserts, checks), of = (state: NewsClipState) => [...new Set(rows.filter(row => row.state === state).map(row => row.n))].join(" · ");
  return of("part") ? `클립 준비에서 클립 ${of("part")}번의 영상 주소와 구간을 넣어 주세요`
    : of("different") ? `클립 ${of("different")}번은 원고 원문과 들린 말이 달라요. 클립 준비에서 확인해 주세요`
    : of("failed") ? `클립 ${of("failed")}번은 그 주소에서 소리를 받지 못했어요. 클립 준비에서 주소와 구간을 확인해 주세요`
    : of("confirm") ? `클립 준비에서 클립 ${of("confirm")}번의 링크와 구간을 확인하고 [확인]을 눌러 주세요`
    : of("waiting") ? `클립 ${of("waiting")}번의 소리를 원문과 맞춰 보는 중이에요` : "";
}
