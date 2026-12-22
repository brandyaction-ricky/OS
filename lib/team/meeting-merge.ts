import type { MeetingItem } from "../knowledge/model";

// 회의 동시 저장 (2026-12-16 요청): two people keep the same meeting open. When a save hits a newer version, the
// change made here and the change saved elsewhere are merged field by field against the version this screen started
// from. Only a field both sides changed differently is a conflict the person chooses.

export interface MeetingFields {
  title: string; startsAt: string; content: string; agenda: string; summary: string; items: MeetingItem[];
  visibility: "team" | "attendees"; attendees: string[]; brand: string; projectId: string;
}
export type MeetingField = keyof MeetingFields;
export const MEETING_FIELD_LABELS: Record<MeetingField, string> = {
  title: "제목", startsAt: "예정 일시", content: "회의 메모", agenda: "안건", summary: "정리", items: "결정·업무·미결 항목",
  visibility: "공유", attendees: "참석자", brand: "사업", projectId: "프로젝트",
};

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Text: one side unchanged takes the other; both only added after the same start keeps both additions. */
function mergeText(base: string, mine: string, theirs: string): string | null {
  if (mine === base || mine === theirs) return theirs;
  if (theirs === base) return mine;
  if (mine.startsWith(base) && theirs.startsWith(base)) {
    const added = mine.slice(base.length).replace(/^\n+/, "");
    return `${theirs}${theirs.endsWith("\n") || !theirs ? "" : "\n\n"}${added}`;
  }
  return null;
}

/** Items by id: added on either side stay, removed on one side unchanged on the other go; one item changed differently on both sides is a conflict. */
function mergeItems(base: MeetingItem[], mine: MeetingItem[], theirs: MeetingItem[]): MeetingItem[] | null {
  const baseOf = new Map(base.map(item => [item.id, item])), mineOf = new Map(mine.map(item => [item.id, item])), theirsOf = new Map(theirs.map(item => [item.id, item]));
  const out: MeetingItem[] = [];
  for (const id of new Set([...theirs.map(item => item.id), ...mine.map(item => item.id)])) {
    const b = baseOf.get(id), m = mineOf.get(id), t = theirsOf.get(id);
    const pick = !b ? (m ?? t) : same(m, b) ? t : same(t, b) || same(m, t) ? m : null;
    if (pick === null) return null;
    if (pick) out.push(pick);
  }
  return out;
}

/** Ids: additions and removals from either side both apply. */
function mergeIds(base: string[], mine: string[], theirs: string[]) {
  const removed = new Set([...base.filter(id => !mine.includes(id)), ...base.filter(id => !theirs.includes(id))]);
  return [...new Set([...base, ...theirs, ...mine])].filter(id => !removed.has(id));
}

export function mergeMeetingFields(base: MeetingFields, mine: MeetingFields, theirs: MeetingFields) {
  const merged = { ...mine } as MeetingFields, conflicts: MeetingField[] = [];
  for (const key of Object.keys(MEETING_FIELD_LABELS) as MeetingField[]) {
    const value = key === "items" ? mergeItems(base.items, mine.items, theirs.items)
      : key === "attendees" ? mergeIds(base.attendees, mine.attendees, theirs.attendees)
      : ["content", "agenda", "summary"].includes(key) ? mergeText(base[key] as string, mine[key] as string, theirs[key] as string)
      : same(mine[key], base[key]) ? theirs[key] : same(theirs[key], base[key]) || same(mine[key], theirs[key]) ? mine[key] : null;
    if (value === null) conflicts.push(key);
    else (merged as unknown as Record<string, unknown>)[key] = value;
  }
  return { merged, conflicts };
}

/** 검토 · 저장 · 확정: any attendee, and an admin (요청 2026-12-22). The database checks the same. */
export function canConfirmMeeting(meeting: { attendees: string[] }, userId: string | undefined, admin: boolean) { return admin || meeting.attendees.includes(userId ?? ""); }

/** Items a meeting brought over from earlier ones (지난 미결 · 안 끝난 할 일 · 텔레그램 할일), not written in it. */
export function carriedItem(item: MeetingItem) { return Boolean(item.carried) || item.source === "telegram"; }

/** A meeting nothing was written in yet: no notes, no summary, and only carried items. Old meetings have no carried
 *  mark, so an item without notes counts as carried unless someone typed it here. */
export function meetingHasOwnWork(meeting: { description: string; metadata: { summary?: string; items: MeetingItem[] } }) {
  if (meeting.description.trim() || meeting.metadata.summary?.trim()) return true;
  return meeting.metadata.items.some(item => !carriedItem(item) && item.source === "manual" && item.state !== "discarded");
}

/** Items still to review in an unconfirmed meeting, carried ones left out. */
export function pendingReview(meeting: { metadata: { items: MeetingItem[] } }) {
  return meeting.metadata.items.filter(item => item.state === "pending" && !carriedItem(item)).length;
}

// 지난 미결 처리 (2026-12-17 요청): a carried 미결 gets one of 해결 · 업무로 · 다음 회의로. The AI proposes it during 자동 정리
// with a one-line reason; nothing closes until 확정, where the choice is applied to the item.
export type CarriedChoice = NonNullable<MeetingItem["resolution"]>;
export const CARRIED_CHOICE_LABELS: Record<CarriedChoice, string> = { resolved: "해결", task: "업무로", next: "다음 회의로" };

/** At 확정: 해결 closes the item (kept with its reason, never carried again), 업무로 becomes a task, the rest stays 미결. */
export function confirmCarried(item: MeetingItem): MeetingItem {
  if (item.kind !== "open" || item.state === "discarded" && item.resolution !== "resolved") return item;
  if (item.resolution === "resolved") return { ...item, state: "discarded" };
  if (item.resolution === "task") return { ...item, kind: "task", state: "accepted" };
  return { ...item, state: "pending" };
}

/**
 * Every 미결 of these meetings still open: for each text, the latest meeting holding it decides. A 미결 no later meeting took
 * over stays open — before, only the last meeting's 미결 reached the next agenda and older ones dropped silently.
 */
export function unresolvedOpenItems(meetings: Array<{ starts_at?: string | null; created_at?: string | null; metadata?: { items?: MeetingItem[] } | null }>) {
  const latest = new Map<string, MeetingItem>();
  const when = (meeting: { starts_at?: string | null; created_at?: string | null }) => meeting.starts_at ?? meeting.created_at ?? "";
  for (const meeting of [...meetings].sort((a, b) => when(a).localeCompare(when(b))))
    for (const item of meeting.metadata?.items ?? []) if (item?.text?.trim()) latest.set(item.text.trim(), item);
  return [...latest.values()].filter(item => item.kind === "open" && item.state !== "discarded");
}
