/**
 * 작업 지도 (대표 2026-12-30): which canon each step of a job opens. The table lives in the documents below, so changing a row there
 * changes the screen: `| 1. 단계 | 채널(· 로 여럿, 모두) | [정본](…document=<id>) | 반드시·필요할 때·확인 | 여는 곳 |`.
 * A 「확인」 row has no document: it says who checks what once the step is done.
 */
export const WORK_MAPS = [
  { key: "video", label: "유튜브 영상", source: "996dea30-10c1-4536-ad94-4ec5b1bab6cf", sourceTitle: "유튜브 롱폼 문서 지도", channels: ["브랜디액션", "베이직한 생각", "베이직한 마케팅 이야기"] },
  { key: "ad", label: "광고", source: "e4871ce5-7323-488f-9a5f-61e139c972df", sourceTitle: "광고 운영 정본", channels: [] },
] as const;

export type WorkMapKind = "must" | "maybe" | "confirm";
export interface WorkMapRow { step: string; channels: string[]; kind: WorkMapKind; id: string; label: string; where: string }
export interface WorkMapTable { key: string; rows: Array<WorkMapRow & { issue: string | null }>; unread: number }
const KINDS: Record<string, WorkMapKind> = { "반드시": "must", "필요할 때": "maybe", "확인": "confirm" };
const ALL = "모두";

/** `unread` counts step rows that could not be read, so a slip in the table is shown instead of a document quietly missing. */
export function parseWorkMap(markdown: string, channels: readonly string[]): { rows: WorkMapRow[]; unread: number } {
  const rows: WorkMapRow[] = [];
  let unread = 0, inTable = false;
  for (const line of markdown.split("\n")) {
    const cells = line.trim().startsWith("|") ? line.trim().replace(/^\||\|$/g, "").split("|").map(cell => cell.trim()) : [];
    if (!cells.length) { inTable = false; continue; }
    if (cells[0] === "단계" && cells[3] === "언제") { inTable = true; continue; }
    if (!inTable || /^:?-+:?$/.test(cells[0])) continue;
    const kind = KINDS[cells[3]], id = cells[2]?.match(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/i)?.[0].toLowerCase() ?? "";
    const named = cells[1] === ALL ? [] : (cells[1] ?? "").split("·").map(name => name.trim());
    if (cells.length !== 5 || !/^\d+\.\s*\S/.test(cells[0]) || !kind || (kind !== "confirm" && !id) || named.some(name => !channels.includes(name))) { unread++; continue; }
    rows.push({ step: cells[0].replace(/^\d+\.\s*/, ""), channels: named, kind, id, label: cells[2].match(/^\[(.+)\]\(/)?.[1] ?? "", where: cells[4] });
  }
  return { rows, unread };
}

/** The steps of one channel in table order; `varies` marks a step whose documents differ between channels. */
export function workMapSteps<Row extends WorkMapRow>(rows: Row[], channel: string) {
  return [...new Set(rows.map(row => row.step))].map(name => {
    const all = rows.filter(row => row.step === name), mine = all.filter(row => !row.channels.length || row.channels.includes(channel));
    return { name, varies: all.some(row => row.channels.length > 0), must: mine.filter(row => row.kind === "must"), maybe: mine.filter(row => row.kind === "maybe"), confirm: mine.filter(row => row.kind === "confirm") };
  });
}
