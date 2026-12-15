// Keep labels, explicit public channel IDs and validated format targets. Never pass through raw document text or staff fields.
export type ChannelPlan = { name: string; publicChannelId?: string; classroom?: boolean; daily?: number; from?: string };

export const compact = (name: string) => name.normalize("NFC").replace(/\s/g, "").toLowerCase();

// The map owns membership, independently of the target policy. For roles without
// the personal map, use only the names of channels already visible to that role.
export function classroomName(name: string, directory: ChannelPlan[]) {
  const key = compact(name);
  const plan = directory.find(c => compact(c.name) === key);
  return plan ? !!plan.classroom : !directory.some(c => c.classroom) && /(?:언어|경제)교실$/.test(key);
}

export function scopedProjects<T extends { yp: { topic: { channel?: string; type: string | null; purpose?: string | null } } }>(
  projects: T[], cards: { id: string; name: string; youtube?: string }[],
  registry: { channelId: string; title: string }[], directory: ChannelPlan[], classroom: boolean,
) {
  const registered = new Map(registry.map(c => [c.channelId, c.title]));
  const mapped = new Set(directory.flatMap(c => c.classroom && c.publicChannelId ? [c.publicChannelId] : []));
  const ids = new Set(cards.filter(c => classroomName(c.name, directory) ||
    (c.youtube && mapped.has(c.youtube)) ||
    classroomName(registered.get(c.youtube ?? "") ?? "", directory)).map(c => c.id));
  return projects.filter(({ yp: { topic } }) => {
    const isVideo = topic.type !== "card" && topic.purpose !== "ad";
    return (isVideo && ids.has(topic.channel || cards[0]?.id)) === classroom;
  });
}

const cells = (line: string) => line.trim().split("|").slice(1, -1).map(value => value.trim());

export function instagramHandle(value: string) {
  const handle = value.trim().replace(/^@/, "").toLowerCase();
  return /^(?!\.)(?!.*\.\.)[a-z0-9_.]{1,30}$/.test(handle) && !handle.endsWith(".") ? "@" + handle : "";
}

// Only the active rows in this table count. Never infer account ownership
// from editorial assignments, staff names or proposed accounts elsewhere.
export function parseInstagramAccounts(markdown: string) {
  const section = markdown.split(/^## /m).find(s => s.startsWith("대시보드 계정\n") || s.startsWith("대시보드 계정\r\n"));
  const lines = section?.split(/\r?\n/).map(line => line.trim()).filter(Boolean) ?? [];
  if (cells(lines[1] ?? "").join("|") !== "계정|인스타그램 핸들|운영 상태" || !/^\|[\s:|-]+\|$/.test(lines[2] ?? "")) return [];
  const accounts = new Set<string>();
  for (const line of lines.slice(3)) {
    if (!line.startsWith("|") || accounts.size >= 50) break;
    const row = cells(line);
    if (row.length !== 3 || row[2] !== "운영 중" || !row[1].startsWith("@")) continue;
    const handle = instagramHandle(row[1]);
    if (handle) accounts.add(handle);
  }
  return [...accounts];
}

/** Read the channel table only. Other tables in the same document contain responsibilities and examples. */
export function parsePublishingMap(map: string, policy: string): ChannelPlan[] {
  const lines = map.split(/\r?\n/);
  const header = lines.findIndex(line => cells(line)[0] === "채널" && cells(line)[2] === "주 포맷");
  if (header < 0 || !/^\s*\|[\s:-]+\|/.test(lines[header + 1] ?? "")) return [];
  const source = cells(lines[header]).indexOf("채널 정본");
  const list: ChannelPlan[] = [];
  const series: ChannelPlan[] = [];
  for (const line of lines.slice(header + 2)) {
    if (!line.trim().startsWith("|") || list.length >= 50) break;
    const row = cells(line);
    const [label, , format] = row;
    const name = label?.replace(/\s+\([^()]*\)$/, "").trim();
    if (!name || name.length > 60 || !format || list.some(c => c.name === name)) continue;
    const plan: ChannelPlan = { name };
    // Read only the explicit directory field. Never fetch a user-provided URL.
    const links = row[source]?.matchAll(/(?:^|\s)공개 채널 \[@[^\s[\]]{1,60}\]\(https:\/\/www\.youtube\.com\/channel\/(UC[A-Za-z0-9_-]{22})\)/gu);
    const ids = Array.from(links ?? [], match => match[1]);
    if (ids.length === 1) plan.publicChannelId = ids[0];
    list.push(plan);
    if (format === "교실 포맷") {
      plan.classroom = true;
      series.push(plan);
    }
  }

  const bound = list.map(c => c.publicChannelId);
  for (const c of list) {
    if (c.publicChannelId && bound.indexOf(c.publicChannelId) !== bound.lastIndexOf(c.publicChannelId)) delete c.publicChannelId;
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
