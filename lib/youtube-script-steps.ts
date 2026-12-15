// 원고 쓰는 12단계 (대표 2026-12-15): the steps, what each opens and leaves come from the OS document 「원고 쓰는 순서 — 세 채널 한 장
// 지도」 (its 1절 table, and the 2절 table for what differs per channel), so the screen follows the document when it changes.

export interface ScriptStep { n: number; title: string; owner: boolean; leak: boolean; open: string; task: string; leave: string; who: string }
export interface ScriptStepNotes { read?: string; review?: string }

/** The text under a heading that starts with `start` (e.g. "## 12.", "### 9-4."), up to the next heading of the same or a higher level. */
export function mdSection(md: string, start: string) {
  const lines = md.split("\n");
  const from = lines.findIndex(line => line.startsWith(start));
  if (from < 0) return "";
  const level = start.match(/^#+/)?.[0].length ?? 2;
  const to = lines.findIndex((line, i) => i > from && /^#+\s/.test(line) && (line.match(/^#+/)?.[0].length ?? 9) <= level);
  return lines.slice(from, to < 0 ? undefined : to).join("\n").trim();
}

const cells = (line: string) => line.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map(cell => cell.replace(/\\\|/g, "|").trim());
const rows = (section: string) => section.split("\n").filter(line => line.trim().startsWith("|") && !/^\|[\s|:-]+\|?$/.test(line.trim())).map(cells);

export function parseScriptSteps(md: string) {
  const steps: ScriptStep[] = rows(mdSection(md, "## 1.")).flatMap(([num = "", title = "", open = "", task = "", leave = "", who = ""]) => {
    const n = Number.parseInt(num, 10);
    return Number.isFinite(n) ? [{ n, title, owner: num.includes("●"), leak: num.includes("▲"), open, task, leave, who }] : [];
  });
  const [head = [], ...body] = rows(mdSection(md, "## 2."));
  /** 2절: per row label (원고 정본, 형식·화면 정본 …), the cell of each channel column by its heading. */
  const channels = head.slice(1).filter(Boolean);
  const byChannel = body.map(([label = "", ...rest]) => ({ label, cells: Object.fromEntries(channels.map((name, i) => [name, rest[i] ?? ""])) }));
  return { steps, channels, byChannel };
}

/** 7단계 읽은 절 · 10단계 따로 검사: both written before the 원고 goes to 대표 확인 (다음: 제작). */
export const stepNotesMissing = (notes: ScriptStepNotes | undefined) =>
  !notes?.read?.trim() ? "7단계 「읽은 절」을 적어 주세요" : !notes.review?.trim() ? "10단계 「따로 검사 지적 n곳·고친 곳 n곳」을 적어 주세요" : "";
