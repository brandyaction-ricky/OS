// 영상 흐름 (요청 2026-12-24): the 기획안's 목차, kept as the markdown the PD writes (### 서론: … / - …) and shown as headings and lists.
// It is where the 논점 차례 starts from; the confirmed 관점 한 장 still settles the order (정본 위계).
export type FlowPart = "서론" | "본론" | "결론" | "";
/** title null = lines written before the first heading. */
export interface FlowSection { part: FlowPart; title: string | null; items: string[] }
export const FLOW_MAX = 6000;

/** Every line of the text stays: a line that is no heading and no bullet becomes a list line. Trailing spaces stay too, so typing is not cut. */
export function readFlow(md: string): FlowSection[] {
  const sections: FlowSection[] = [];
  for (const line of md.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const head = /^\s*#{1,6}(?:\s(.*))?$/.exec(line);
    if (head) {
      const named = /^\s*(서론|본론|결론)\s*\d*\s*(?:[::]\s?(.*))?$/.exec(head[1] ?? "");
      sections.push(named ? { part: named[1] as FlowPart, title: named[2] ?? "", items: [] } : { part: "", title: head[1] ?? "", items: [] });
      continue;
    }
    if (!sections.length) sections.push({ part: "", title: null, items: [] });
    sections.at(-1)!.items.push(/^\s*[-*·](?:\s(.*))?$/.exec(line) ? /^\s*[-*·](?:\s(.*))?$/.exec(line)![1] ?? "" : line);
  }
  return sections;
}
/** 서론 · 본론 1 · 본론 2 · 결론: 본론 is numbered by where it stands, so a moved one takes its new number. */
export const flowNames = (sections: FlowSection[]) => { let n = 0; return sections.map(({ part }) => part === "본론" ? `본론 ${++n}` : part); };
export function writeFlow(sections: FlowSection[]) {
  const names = flowNames(sections);
  return sections.map(({ title, items }, index) => [...(title === null ? [] : [`### ${names[index] ? `${names[index]}: ` : ""}${title}`]), ...items.map(item => `- ${item}`)].join("\n")).join("\n\n");
}
/** What readers and the AI get: no blank lines or empty parts; "" = no 목차 yet (an untouched 서론 · 본론 · 결론 frame counts as none). */
export const filledFlow = (md: string | undefined) => readFlow(md ?? "").map(section => ({ ...section, title: section.title?.trim() || null, items: section.items.map(item => item.trim()).filter(Boolean) })).filter(({ title, items }) => title || items.length);
/** The same as markdown; a part with lines but no title yet keeps its name. */
export const flowText = (md: string | undefined) => writeFlow(filledFlow(md).map(section => section.part && section.title === null ? { ...section, title: "" } : section));

export const FLOW_FRAME: FlowSection[] = [{ part: "서론", title: "", items: [""] }, { part: "본론", title: "", items: [""] }, { part: "결론", title: "", items: [""] }];
/** Typing or pasting in one line: a line break makes the rest new list lines under it (item -1 = the heading). */
export function setFlowLine(sections: FlowSection[], at: number, item: number, value: string): FlowSection[] {
  const [first, ...rest] = value.split(/\r?\n/).map((line, index) => index ? line.replace(/^\s*[-*·]\s+/, "") : line);
  return sections.map((section, index) => index !== at ? section : item < 0 ? { ...section, title: first, items: [...rest, ...section.items] }
    : { ...section, items: section.items.flatMap((old, row) => row === item ? [first, ...rest] : [old]) });
}
/** A list line one step up or down; past the end of its part it goes into the next part. null = nowhere to go. */
export function moveFlowLine(sections: FlowSection[], at: number, item: number, step: -1 | 1): { sections: FlowSection[]; at: number; item: number } | null {
  const next = sections.map(section => ({ ...section, items: [...section.items] })), [line] = next[at].items.splice(item, 1), row = item + step;
  if (row >= 0 && row <= next[at].items.length) { next[at].items.splice(row, 0, line); return { sections: next, at, item: row }; }
  const other = next[at + step];
  if (!other) return null;
  const place = step < 0 ? other.items.length : 0;
  other.items.splice(place, 0, line);
  return { sections: next, at: at + step, item: place };
}
/** 서론 stays first and 결론 last; the parts between them change places. */
export const canMoveFlowPart = (sections: FlowSection[], at: number, step: -1 | 1) => [sections[at], sections[at + step]].every(section => section && section.title !== null && section.part !== "서론" && section.part !== "결론");
export function moveFlowPart(sections: FlowSection[], at: number, step: -1 | 1) {
  if (!canMoveFlowPart(sections, at, step)) return sections;
  const next = [...sections];
  [next[at], next[at + step]] = [next[at + step], next[at]];
  return next;
}
/** A new 본론 goes in before the 결론. */
export function addFlowPart(sections: FlowSection[]) {
  const end = sections.findLastIndex(section => section.part === "결론"), at = end < 0 ? sections.length : end;
  return { sections: [...sections.slice(0, at), { part: "본론" as const, title: "", items: [""] }, ...sections.slice(at)], at };
}
/** What the staff AI's 목차 must have; "" = fine. */
export function flowProblem(md: string) {
  const sections = readFlow(md), blank = sections.findIndex(({ title, items }) => !title?.trim() || !items.some(item => item.trim()));
  if (sections[0]?.part !== "서론" || sections.at(-1)?.part !== "결론" || sections.length < 3 || sections.slice(1, -1).some(({ part }) => part !== "본론")) return "「### 서론: 제목」으로 시작해 「### 본론 1: 제목」을 하나 이상 두고 「### 결론: 제목」으로 끝나야 합니다.";
  return blank >= 0 ? `${flowNames(sections)[blank]}에 제목과 「- 」 줄이 하나 이상 있어야 합니다.` : "";
}
