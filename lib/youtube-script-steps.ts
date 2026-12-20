// 원고 쓰는 12단계 (대표 2026-12-15): the steps, what each opens and leaves come from the OS document 「원고 쓰는 순서 — 세 채널 한 장
// 지도」 (its 1절 table, and the 2절 table for what differs per channel), so the screen follows the document when it changes.

export interface ScriptStep { n: number; title: string; owner: boolean; leak: boolean; open: string; task: string; leave: string; who: string }
export interface ScriptStepNotes { read?: string; review?: string }

type Judgement = { key: string; pass?: boolean; gates: { pass: boolean; items: { grade: string }[] }[] };
/** The GPT 두 번째 검수 of this very 원고 (its key): the current judgement, else the latest kept one with that key. */
export function review2For(review: (Judgement & { state: string; history?: Judgement[] }) | undefined, key: string) {
  return review?.state === "done" && review.key === key ? review : (review?.history ?? []).filter(item => item.key === key).at(-1);
}
/** 두 번째 검수 통과 (대표 2026-12-20): the 원고 that goes to 제작 is one GPT judged and passed; 하 items never fail a judgement. */
export function review2Missing(judged: Judgement | undefined) {
  if (!judged) return "지금 원고로 받은 두 번째 검수가 없어요. 「GPT 검수 받기」나 「다시 검수」를 눌러 주세요";
  if (judged.pass) return "";
  const n = judged.gates.flatMap(gate => gate.pass ? [] : gate.items.filter(item => item.grade !== "하")).length;
  return `두 번째 검수를 통과하지 못했어요. ${n ? `걸린 곳 ${n}개를 ` : ""}고치고 「다시 검수」를 눌러 주세요`;
}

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

/** 7단계 읽은 절 · 8단계 따로 검사 (원고 쓰는 순서 판 2): both written before the 원고 goes to its 확인 (다음: 제작). */
export const stepNotesMissing = (notes: ScriptStepNotes | undefined) =>
  !notes?.read?.trim() ? "7단계 「읽은 절」을 적어 주세요" : !notes.review?.trim() ? "8단계 「따로 검사 지적 n곳·고친 곳 n곳」을 적어 주세요" : "";

/** 〔 〕 잠금 (관점형 정본 0절 「원고 쓰는 순서」 4, 대표 2026-12-16): a 낭독 line with 〔 〕 left is a guess nobody has settled yet,
 *  so it never goes on to 제작 or the voice. */
export const bracketLines = (spoken: string[]) => spoken.filter(line => /[〔〕]/.test(line));
export const bracketMissing = (lines: string[]) => lines.length ? `〔 〕가 남은 낭독 줄 ${lines.length}개를 확정 문장으로 바꿔 주세요` : "";

/** 관점형 원고 (대표 2026-12-16): 6단계 관점 한 장 confirmed (by the 담당자) and 8단계 따로 검사 on record (the writing AI's own
 *  separate check, or the GPT 두 번째 검수 of this 원고) — a note typed in a box no longer opens 다음: 제작. */
export function viewStepsMissing(outline: { viewpoint?: { confirmedAt?: string }; ai?: { review?: string } }, reviewed: boolean) {
  if (!outline.viewpoint?.confirmedAt) return "6단계 관점 한 장을 담당자가 확인해야 해요";
  if (!reviewed && !outline.ai?.review?.trim()) return "8단계 따로 검사 기록이 없어요. 내 AI로 원고를 쓰거나 두 번째 검수를 돌려 주세요";
  return "";
}
