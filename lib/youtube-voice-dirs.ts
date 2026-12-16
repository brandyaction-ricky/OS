// 문장별 연기 지시 (대표 2026-12-16, 유튜브 공통 음성 로직 정본 §2): the voice reads a paragraph whole as before, with a short [지시]
// in front of each sentence. The AI only picks one word from the canon's list per numbered sentence; the code splits and inserts, so
// the 원고 letters never change.

export const VOICE_CANON_ID = "64ef0770-507c-4661-8aee-ffbb28f5202b";

/** The canon's 허용 목록: its `- 역할: 지시 · 지시` lines between 「허용 목록」 and the three-in-a-row rule. */
export function allowedDirections(canon: string) {
  const start = canon.indexOf("허용 목록"), end = canon.indexOf("세 문장 연속", start);
  if (start < 0 || end < 0) return [];
  return [...new Set(canon.slice(start, end).split("\n").flatMap((line) => {
    const match = /^\s*-\s*[^:：]+[:：]\s*(.+)$/.exec(line);
    return match ? match[1].split("·").map((word) => word.trim()).filter(Boolean) : [];
  }))];
}

/** Sentences as the engine reads them: up to . ? ! (and a closing quote or «……»), the rest of the paragraph as its last one. */
export const splitSentences = (paragraph: string) =>
  paragraph.trim().match(/\S.*?(?:[.?!]+|…+)["”’»)]*(?=\s|$)|\S.*$/g)?.map((part) => part.trim()).filter(Boolean) ?? [];

/** 같은 지시를 세 문장 연속으로 쓰지 않는다: the third in a row reads with no direction of its own. */
export function noThreeInRow(dirs: string[]) {
  return dirs.map((dir, i) => i >= 2 && dir && dir === dirs[i - 1] && dir === dirs[i - 2] ? "" : dir);
}

/** Paragraph name as the engine writes it (p00, p01, …) → [지시, 문장] for each sentence; "" = no direction. */
export type VoiceDirRows = Record<string, [string, string][]>;
