// 최신정보형 (대표 2026-12-14, 「최신정보형 정본」 §5 · 본보기 원고 「읽는 법」): the 원고 is one sentence a line, and between the 낭독 lines
// sit lines nobody reads aloud — [클립 n] · [글 n] · [쪽지] with their 원문 / 번역 (「> 」 lines), 「↳ 자막:」 under a 낭독 line, 「//」 between
// 대목, and the 자료 표 · 근거 표 at the end. Checks and length count only what 안저 reads.
import { actingOnly, myinSpokenLine } from "../myin-script.ts";

/** A 원고 saved by the editor escapes markdown marks (「\\[클립 1]」, 「\\>」): read each line without them. */
const plain = (raw: string) => raw.trim().replace(/\\([\\`*_{}[\]()#+\-.!>|])/g, "$1");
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
export interface NewsClip { n: number; url: string; start: number; end: number; label: string }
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
    return { ...item, url: clip?.url ?? "", start: clip?.start ?? 0, end: clip?.end ?? 0, label: clip?.label || item.head.split("·").slice(0, 2).join("·").trim() };
  });
}
