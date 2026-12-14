// 최신정보형 (대표 2026-12-14, 「최신정보형 정본」 §5 · 본보기 원고 「읽는 법」): the 원고 is one sentence a line, and between the 낭독 lines
// sit lines nobody reads aloud — [클립 n] · [글 n] · [쪽지] with their 원문 / 번역 (「> 」 lines), 「↳ 자막:」 under a 낭독 line, 「//」 between
// 대목, and the 자료 표 · 근거 표 at the end. Checks and length count only what 안저 reads.

/** Sections that carry no 낭독: the reading key at the top and the tables at the end. */
const QUIET_SECTION = /^(읽는 법|자료 표|원고에 쓴 숫자|근거)/;
/** Lines that are shown or noted, never read. */
const QUIET_LINE = /^(?:\*\*\[|\[(?:클립|글|쪽지|낭독)|>|↳|\/\/|---|\||- )/;

/** The 원고 as 안저 reads it: section titles and 낭독 lines only (each line its own paragraph). */
export function newsSpoken(md: string) {
  const out: string[] = [];
  let quiet = false;
  for (const raw of md.replace(/\r/g, "").split("\n")) {
    const line = raw.trim();
    if (line.startsWith("## ")) { quiet = QUIET_SECTION.test(line.slice(3).trim()); if (!quiet) out.push(line); continue; }
    if (!line || quiet || line.startsWith("# ") || QUIET_LINE.test(line)) continue;
    out.push(line);
  }
  return out.join("\n\n");
}

/** Until the render PC shows clips (TV 틀 · 번역 자막) and skips the quiet lines, a 최신정보형 원고 stops at 구성안. */
export const NEWS_MAKE_WAIT = "최신정보형은 아직 영상으로 만들 수 없어요 — 클립 화면과 낭독 줄 고르기가 준비되면 제작으로 넘어가요";
