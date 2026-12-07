/**
 * 원고 피드백 → 정본 (대표 2026-12-07: 「원고에 대한 피드백을 남기면 늘 정본에 반영할 수 있게 하자」). A feedback becomes one rule
 * line in its own section at the end of the chosen 원고 정본; nothing else in the document moves, so the 대표 approves one visible line.
 */
export const FEEDBACK_HEADING = "## 원고 피드백에서 온 규칙";
const FEEDBACK_INTRO = "> 원고에 남긴 피드백을 대표가 승인해 넣은 규칙이에요. 원고를 쓸 때 이 문서의 다른 절과 함께 따릅니다.";
/** Marks a proposal this flow made, so a second feedback on the same 정본 joins the open one instead of racing it. */
export const FEEDBACK_NOTE_MARK = "원고 피드백 → 정본";

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

export function feedbackLine(rule: string, source: { title: string; day: string; by: string }) {
  return `- ${oneLine(rule)} — ${source.day} 「${oneLine(source.title)}」 원고 피드백${source.by ? ` · ${oneLine(source.by)}` : ""}`;
}

/** The document with `line` added at the end of the feedback section (made at the very end the first time). */
export function withFeedbackRule(md: string, line: string) {
  const lines = md.replace(/\s+$/, "").split("\n");
  const head = lines.findIndex(text => text.trim() === FEEDBACK_HEADING);
  if (head < 0) return `${lines.join("\n")}\n\n${FEEDBACK_HEADING}\n\n${FEEDBACK_INTRO}\n\n${line}\n`;
  let end = lines.findIndex((text, at) => at > head && /^#{1,2} /.test(text));
  if (end < 0) end = lines.length;
  while (end > head + 1 && !lines[end - 1].trim()) end--;
  lines.splice(end, 0, line);
  return `${lines.join("\n")}\n`;
}
