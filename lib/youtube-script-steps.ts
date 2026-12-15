// 원고 쓰는 순서 (대표 2026-12-15): the steps live in one OS document's 「## 1.」 table, not here, so the map and the screen never disagree.
// A row is | # | 단계 | 여는 문서 | 하는 일 | 남기는 것 | 누가 |, its # carrying ● (대표 확인) and ▲ (원고가 자주 새는 곳).
export const SCRIPT_STEPS_TITLE = "원고 쓰는 순서 — 세 채널 한 장 지도";

export interface ScriptStep { n: number; owner: boolean; leak: boolean; name: string; open: string; work: string; leave: string; who: string }

export function parseScriptSteps(md: string): ScriptStep[] {
  return md.replace(/\r/g, "").split("\n").flatMap((line) => {
    const cells = line.trim().replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim().replace(/\\([\[\]*_])/g, "$1"));
    const head = /^(\d{1,2})\s*([●▲\s]*)$/.exec(cells[0] ?? "");
    if (!head || cells.length < 6) return [];
    return [{ n: Number(head[1]), owner: head[2].includes("●"), leak: head[2].includes("▲"), name: cells[1], open: cells[2], work: cells[3], leave: cells[4], who: cells[5] }];
  });
}
