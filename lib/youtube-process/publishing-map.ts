// Only the channel labels and validated format targets leave the request. No document text or staff fields.
export type ChannelPlan = { name: string; daily?: number; from?: string };

const cells = (line: string) => line.trim().split("|").slice(1, -1).map(value => value.trim());

/** Read the channel table only. Other tables in the same document contain responsibilities and examples. */
export function parsePublishingMap(map: string, policy: string): ChannelPlan[] {
  const lines = map.split(/\r?\n/);
  const header = lines.findIndex(line => cells(line)[0] === "채널" && cells(line)[2] === "주 포맷");
  if (header < 0 || !/^\s*\|[\s:-]+\|/.test(lines[header + 1] ?? "")) return [];
  const list: ChannelPlan[] = [];
  const series: ChannelPlan[] = [];
  for (const line of lines.slice(header + 2)) {
    if (!line.trim().startsWith("|") || list.length >= 50) break;
    const [label, , format] = cells(line);
    const name = label?.replace(/\s+\([^()]*\)$/, "").trim();
    if (!name || name.length > 60 || !format || list.some(c => c.name === name)) continue;
    const plan: ChannelPlan = { name };
    list.push(plan);
    if (format === "교실 포맷") series.push(plan);
  }

  // Interpret just the approved daily pair rule. If its wording or totals change, keep the list and omit scoring.
  const section = policy.split(/^## /m).find(part => part.startsWith("채널 편성"));
  const since = section?.split("\n")[0].match(/(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\./);
  const rule = section?.split(/\r?\n/).find(line => line.includes("하루 총") && line.includes("각 한 쌍"));
  const totals = rule?.match(/하루 총 본편 (\d+)편과 쇼츠 (\d+)편/);
  const lead = series.find(c => rule?.startsWith(c.name + " "));
  if (!since || !lead || !rule || !totals || !rule.includes("나머지 세 채널 각 한 쌍") || series.length !== 4) return list;
  const subjects = rule.slice(lead.name.length, rule.indexOf("각 한 쌍")).trim().split("·").filter(Boolean);
  if (subjects.length < 2 || Number(totals[1]) !== subjects.length + series.length - 1 || totals[1] !== totals[2]) return list;
  const from = since.slice(1).map(s => s.padStart(2, "0")).join("-");
  if (!Number.isFinite(Date.parse(from))) return list;
  for (const row of series) {
    row.daily = row === lead ? subjects.length : 1;
    row.from = from;
  }
  return list;
}
