// 원고 수정 횟수 줄이기 (요청 2026-12-28): the 베마이 관점 한 장 settles three more things before the 원고 — 썸네일 낱말, 끌고 갈 예시와
// 비유, 논점별 근거 문서 (「[채널 붙임] 베이직한 마케팅 이야기 — 집필 보충」 §5). They are labelled lines inside its own sections, so the page
// stays the one place they are written; here the screen, the job card and the 확인 read the same lines.

export const PAGE_PLACES = [
  { label: "썸네일 낱말", section: 1, hint: "썸네일에 보이는 낱말과, 낱말마다 나오는 논점", example: "인지(2번) · 관심(2번) · 구매(4번)" },
  { label: "끌고 갈 예시", section: 3, hint: "처음부터 끝까지 쓰는 예시 하나", example: "동네 세탁소 (구매 = 첫 옷을 맡긴다)" },
  { label: "비유", section: 3, hint: "처음부터 끝까지 쓰는 비유 하나", example: "이사 (구매 = 계약서를 쓴다)" },
  { label: "근거 문서", section: 4, hint: "논점마다 바탕이 된 강의 · 칼럼 제목 하나", example: "1번 「강의 제목」 / 2번 「칼럼 제목」 / 3번 없음" },
] as const;
/** The seven sections of the 관점 한 장, for a page typed by hand. */
export const PAGE_SKELETON = "## 1. 약속\n## 2. 명제 한 문장과 개념어 쌍\n## 3. 논점 차례와 판정\n## 4. 재료 장부와 〔 〕\n## 5. 감정 재료 세 물음\n## 6. 맺음\n## 7. 확인 범위";
export type PageLabel = (typeof PAGE_PLACES)[number]["label"];

const strip = (line: string) => line.replace(/\*\*/g, "").replace(/^[\s>]*(?:[-*]\s+)?/, "").trim();
/** What a labelled line says: the rest of its line, and the list under it when the line itself ends at the colon. */
export function placeOf(md: string, label: PageLabel) {
  const lines = md.split("\n"), head = new RegExp(`^${label.replace(/ /g, "\\s*")}\\s*[:：]\\s*(.*)$`);
  const at = lines.findIndex(line => head.test(strip(line)));
  if (at < 0) return "";
  const own = head.exec(strip(lines[at]))![1].trim();
  if (own) return own;
  const under: string[] = [];
  for (const line of lines.slice(at + 1)) {
    if (!line.trim() || /^\s*#/.test(line) || PAGE_PLACES.some(place => strip(line).startsWith(place.label))) break;
    under.push(strip(line));
  }
  return under.join(" / ");
}
/** The places a page still has to fill, in page order. 「없음」 is an answer: the 붙임 asks to write it down when there is none. */
export const placesMissing = (md: string) => PAGE_PLACES.filter(place => !placeOf(md, place.label)).map(place => place.label);
export const placesMissingText = (missing: string[]) => missing.length ? `한 장에 아직 없는 칸: ${missing.join(" · ")}. 「${missing[0]}: …」처럼 한 줄로 적어 주세요` : "";

/** Puts the missing lines into the page where they belong, the 썸네일 낱말 already filled from the confirmed copy. */
export function addPlaces(md: string, copy = "") {
  const lines = (md.trim() ? md.trimStart() : PAGE_SKELETON.replace(/\n/g, "\n\n")).split("\n");
  for (const place of PAGE_PLACES.filter(item => !placeOf(md, item.label))) {
    const value = place.label === "썸네일 낱말" ? thumbWords("", copy).join(" · ") : "";
    const kept = lines.findIndex(line => new RegExp(`^${place.label}\\s*[:：]`).test(strip(line)));   // a label left empty is filled where it stands
    if (kept >= 0) { if (value) lines[kept] = `- ${place.label}: ${value}`; continue; }
    const head = lines.findIndex(line => new RegExp(`^#{1,4}\\s*${place.section}[.)]`).test(line.trim()));
    let end = head < 0 ? lines.length : lines.findIndex((line, i) => i > head && /^#{1,2}\s/.test(line.trim()));
    if (end < 0) end = lines.length;
    while (end > 0 && !lines[end - 1].trim()) end -= 1;
    lines.splice(end, 0, ...(lines[end - 1]?.trim().startsWith("|") ? [""] : []), `- ${place.label}: ${value}`);
  }
  return lines.join("\n");
}

const PARENS = /\([^)]*\)|（[^）]*）/g;
const letters = (text: string) => text.replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
/** The thumbnail's words: the page's own line (words inside the picture are written there), else the lines of the confirmed copy. */
export const thumbWords = (md: string, copy = "") => (placeOf(md, "썸네일 낱말").replace(PARENS, "") || copy).split(/\s*(?:[·,、/|\n]|→|->)\s*/).map(word => word.replace(/^[「『"'“‘]+|[」』"'”’]+$/g, "").trim()).filter(Boolean);
/** 「로고 ↔ 약속」 · 「순위 vs 조합」 → its two sides; what stands in brackets only explains them. */
export const pairWords = (pair = "") => pair.replace(PARENS, "").split(/\s*(?:↔|⇔|<->|\/|\bvs\b\.?)\s*/i).map(word => word.trim()).filter(Boolean);
/** The words the 원고 never says, spacing and marks aside. Its title line does not count; a 「↳ 자막」 line does (십 분 / 10분). */
export function wordsNotIn(words: string[], script: string) {
  const said = letters(script.split("\n").filter(line => !/^\s*#\s/.test(line)).join(""));
  return words.filter(word => letters(word) && !said.includes(letters(word)));
}
