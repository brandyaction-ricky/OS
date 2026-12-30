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

// The database gives an item's keys back in its own order: compared as plain JSON, a saved meeting looked changed for ever and
// was saved again every 2–3 seconds (12/18 마이인 회의: 1,004 times).
const canon = (value: unknown) => JSON.stringify(value, (_, entry) => entry && typeof entry === "object" && !Array.isArray(entry) ? Object.fromEntries(Object.entries(entry).sort(([a], [b]) => a < b ? -1 : 1)) : entry);
export const same = (a: unknown, b: unknown) => canon(a) === canon(b);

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
    const pick = !b ? (m ?? t) : same(m, b) ? t : same(t, b) || same(m, t) ? m
      // One side is a person's own choice, the other the AI's proposal for the same 미결: the person's stays (2026-12-30 요청).
      : t?.resolutionBy === "person" && m?.resolutionBy !== "person" ? t : m?.resolutionBy === "person" && t?.resolutionBy !== "person" ? m : null;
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

// 지난 미결 처리 (2026-12-17 요청): a carried 미결 gets one of 해결 · 업무로 · 다음 회의로 · 보관함. The AI proposes it during 자동 정리
// with a one-line reason; nothing closes until 확정, where the choice is applied to the item.
export type CarriedChoice = NonNullable<MeetingItem["resolution"]>;
export const CARRIED_CHOICE_LABELS: Record<CarriedChoice, string> = { resolved: "해결", task: "업무로", next: "다음 회의로", parked: "보관함" };
const NO_TALK = /이야기 ?없음/;
/** Still open either way: on the next agenda (next) or kept aside (parked). */
export const staysOpen = (choice?: CarriedChoice) => !choice || choice === "next" || choice === "parked";

/** What happens to a 미결 at 확정. A 지난 미결 nobody talked about goes to the 보관함, not to the next meeting (2026-12-22 요청). */
export function carriedChoice(item: MeetingItem): CarriedChoice {
  if (item.resolution && !(item.resolution === "next" && item.resolutionBy !== "person" && NO_TALK.test(item.resolutionNote ?? ""))) return item.resolution;
  return carriedItem(item) ? "parked" : "next";
}

/** 「[할일] 내용 · 이름 · 방 · 링크」: the content, and the names it gives — 「담당 ○○」 in the content first, then the one after it. */
export function readTodoLine(text: string) {
  const line = text.replace(/^-\s*/, "").trim(), found = /^\[할일\]\s*(.+?) · ([^·\s]{1,20})(?: · [^·]+)?(?: · https?:\/\/\S+)?$/.exec(line);
  const content = (found?.[1] ?? line.replace(/^\[할일\]\s*/, "")).trim(), said = /담당(?:자)?\s*[:：]?\s*([가-힣A-Za-z]+)/.exec(content)?.[1];
  return { content, names: [said, found?.[2]].flatMap(name => name ? [name, name.replace(/님$/, "")] : []) };
}
/** A 텔레그램 할일 enters a meeting as 업무 with its person filled in (2026-12-30 요청), until someone or the AI says otherwise. */
export function todoAsWork<T extends { kind?: string; source?: string; state?: string; text?: string; ownerId?: string; resolution?: CarriedChoice }>(item: T, ownerOf: (name: string) => string | undefined): T {
  if (item.source !== "telegram" || item.kind !== "open" || item.state === "discarded" || item.resolution) return item;
  const ownerId = item.ownerId ?? readTodoLine(item.text ?? "").names.map(ownerOf).find(Boolean);
  return { ...item, resolution: "task", ...(ownerId ? { ownerId } : {}) };
}

/** A person's answer for a 지난 미결; the AI's proposal is kept beside it. No choice takes the person's answer back. */
export function chooseCarried(item: MeetingItem, choice?: CarriedChoice): MeetingItem {
  const proposed = item.resolutionBy === "ai" ? item.resolution : item.aiResolution;
  if (choice) return { ...item, resolution: choice, resolutionBy: "person", aiResolution: proposed };
  return { ...item, resolution: proposed ?? (item.source === "telegram" ? "task" : undefined), resolutionBy: proposed ? "ai" : undefined, aiResolution: undefined };
}
/** The line under a 지난 미결: 「AI 제안: 해결 · 근거: …」 while the reason is the AI's, whatever a person chose. */
export function carriedReason(item: MeetingItem) {
  const proposed = item.resolutionBy === "ai" ? item.resolution : item.aiResolution;
  if (!item.resolutionNote) return "";
  return `${proposed ? `AI 제안: ${CARRIED_CHOICE_LABELS[carriedChoice({ ...item, resolution: proposed, resolutionBy: "ai" })]} · ` : ""}근거: ${item.resolutionNote}`;
}
/** The reason for the choice that stands: an AI reason for another answer does not count. */
export const ownNote = (item: MeetingItem) => item.aiResolution && item.aiResolution !== item.resolution ? "" : item.resolutionNote?.trim() ?? "";

/** At 확정: 해결 closes the item (kept with its reason, never carried again), 업무로 becomes a task, the rest stays 미결 with its place. */
export function confirmCarried(item: MeetingItem): MeetingItem {
  if (item.kind !== "open" || item.state === "discarded" && item.resolution !== "resolved") return item;
  const choice = carriedChoice(item);
  if (choice === "resolved") return { ...item, state: "discarded" };
  // A 텔레그램 할일 becomes a task by its content alone; its whole line stays folded in, so an earlier copy counts as settled.
  if (choice === "task") return { ...item, kind: "task", state: "accepted", ...(item.source === "telegram" ? { text: readTodoLine(item.text).content, same: [...(item.same ?? []), { ...item, same: undefined }] } : {}) };
  return { ...item, state: "pending", ...(choice === "parked" ? { resolution: choice } : {}) };
}

/**
 * Every 미결 of these meetings still open: for each text, the latest meeting holding it decides. A 미결 no later meeting took
 * over stays open — before, only the last meeting's 미결 reached the next agenda and older ones dropped silently.
 */
export function unresolvedOpenItems(meetings: HeldMeeting[]) {
  const latest = new Map<string, MeetingItem>();
  for (const meeting of [...meetings].sort((a, b) => when(a).localeCompare(when(b))))
    for (const item of meeting.metadata?.items ?? []) if (item?.text?.trim()) for (const text of openTexts(item)) latest.set(text, item);
  return [...new Set(latest.values())].filter(item => item.kind === "open" && item.state !== "discarded");
}

export const AGENDA_PICKS = 5;
/**
 * The next meeting takes only a few 미결 (2026-12-22 요청): every one a person kept with 다음 회의로, then the newest the AI kept or
 * the last meetings raised, up to AGENDA_PICKS. The rest waits in the 보관함, newest first, until someone takes it out.
 */
export function nextAgenda(meetings: HeldMeeting[]) {
  const open = new Set(unresolvedOpenItems(meetings));
  const line = [...meetings].sort((a, b) => when(b).localeCompare(when(a))).flatMap(meeting => (meeting.metadata?.items ?? []).filter(item => open.has(item)));
  // A 해결 or 업무로 proposed in a meeting nobody confirmed still waits for an answer: it comes along as before (12-21 신고).
  // So does a 텔레그램 할일 nobody answered; it is work, so it takes none of the few places for questions (2026-12-30 요청).
  const always = (item: MeetingItem) => item.source === "telegram" && !item.resolution || item.resolution === "next" && item.resolutionBy === "person" || !staysOpen(item.resolution), kept = line.filter(always);
  const offered = line.filter(item => !always(item) && carriedChoice(item) === "next").slice(0, Math.max(0, AGENDA_PICKS - kept.filter(item => item.source !== "telegram").length));
  const picked = new Set([...kept, ...offered]);
  return { picked: line.filter(item => picked.has(item)), parked: line.filter(item => !picked.has(item)) };
}

export interface HeldMeeting { id?: string; title?: string; starts_at?: string | null; created_at?: string | null; metadata?: { summary?: string; items?: MeetingItem[] } | null }
const when = (meeting: HeldMeeting) => meeting.starts_at ?? meeting.created_at ?? "";
/** The item's own words plus those of the 미결 folded into it. */
export const openTexts = (item: MeetingItem) => [item, ...(item.same ?? [])].map(entry => entry.text.trim()).filter(Boolean);
const shortDay = (value: string) => { const day = value ? new Date(new Date(value).getTime() + 9 * 3600000).toISOString() : ""; return day ? `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}` : ""; };
/** 「12/18 마이인 회의」 */
export const meetingLabel = (meeting: HeldMeeting) => `${shortDay(when(meeting))} ${meeting.title?.trim() || "회의"}`.trim();

// 지난 미결이 쌓이는 문제 (2026-12-22 요청): 정리 후보 after this many meetings in a row without a word about it.
export const STALE_AFTER = 3;
export interface OpenItemHistory { /** the earlier meeting it came from */ from?: HeldMeeting; /** meetings in a row, up to this one, without a word about it */ quiet: number; /** an earlier meeting's 해결, in words */ solved?: string }

/** What this business's earlier meetings say about a 미결. `meetings` holds the same business only. */
export function openItemHistory(item: MeetingItem, at: HeldMeeting, meetings: HeldMeeting[]): OpenItemHistory {
  const texts = new Set(openTexts(item));
  const line = [...meetings.filter(meeting => meeting.id !== at.id && when(meeting) < when(at)).sort((a, b) => when(a).localeCompare(when(b))), at];
  const copies = line.map(meeting => meeting === at ? [item] : (meeting.metadata?.items ?? []).filter(entry => entry?.text && openTexts(entry).some(text => texts.has(text))));
  const start = copies.findIndex(found => found.length);
  let quiet = 0;
  for (let index = line.length - 1; index >= start; index--) {
    // Talked about, turned into work, kept on purpose by a person, or asked anew in other words: the count starts over there.
    if (copies[index].some(copy => copy.kind !== "open" || copy.resolutionBy === "person" || copy.resolutionNote && !NO_TALK.test(copy.resolutionNote))) break;
    if (copies[index].some(copy => !carriedItem(copy) && !copies.slice(start, index).flat().some(earlier => openTexts(earlier).includes(copy.text.trim())))) break;
    if (line[index].metadata?.summary?.trim()) quiet += 1;
  }
  let solved: string | undefined;
  for (let index = line.length - 2; index >= start; index--) {
    const done = copies[index].find(copy => copy.kind === "open" && copy.resolution === "resolved");
    if (done) {
      const note = ownNote(done);
      solved = /^\d+\/\d+ .+에서 해결로 (확정|제안)/.test(note) ? note : `${meetingLabel(line[index])}에서 해결로 ${done.state === "discarded" ? "확정" : "제안"}${note && !NO_TALK.test(note) ? ` · ${note}` : ""}`;
      break;
    }
    if (copies[index].some(copy => copy.kind !== "open" || copy.resolutionBy === "person" || !carriedItem(copy))) break;
  }
  return { from: line[start] === at ? undefined : line[start], quiet, solved };
}

/** An earlier 해결 is shown again instead of being overwritten by 「오늘 이야기 없음」; talk of today that leaves it open wins, with the earlier 해결 kept in the note. */
export function keepEarlierSolved(item: MeetingItem, history: OpenItemHistory): MeetingItem {
  if (!history.solved || item.kind !== "open" || item.state === "discarded" || item.resolutionBy === "person" || !staysOpen(item.resolution)) return item;
  if (!item.resolutionNote || NO_TALK.test(item.resolutionNote)) return { ...item, resolution: "resolved", resolutionBy: "ai", resolutionNote: history.solved };
  return item.resolutionNote.includes(history.solved) ? item : { ...item, resolutionNote: `${item.resolutionNote} · ${history.solved}` };
}

export interface CarriedProposal { id: string; action: CarriedChoice; reason: string; assignee: string; dueDate: string; sameAs?: string }
/** The AI's proposals put on the carried 미결, never over a person's choice, and 미결 asking the same thing folded into one. */
export function applyCarriedReview(items: MeetingItem[], proposals: CarriedProposal[], history: (item: MeetingItem) => OpenItemHistory, ownerOf: (name: string) => string | undefined): MeetingItem[] {
  const byId = new Map(proposals.map(entry => [entry.id, entry]));
  const reviewed = items.map(item => {
    const proposal = byId.get(item.id);
    if (!proposal) return item;
    // A person's choice stands; what the AI found about it is only added as its reason.
    if (item.resolutionBy === "person") return item.resolutionNote || !proposal.reason || NO_TALK.test(proposal.reason) ? item : { ...item, aiResolution: proposal.action, resolutionNote: proposal.reason };
    // Nobody mentioned a 텔레그램 할일: it is still 업무.
    if (item.source === "telegram" && item.resolution === "task" && staysOpen(proposal.action) && NO_TALK.test(proposal.reason)) return item;
    return keepEarlierSolved({ ...item, resolution: proposal.action, resolutionNote: proposal.reason, resolutionBy: "ai",
      ...(proposal.action === "task" ? { ownerId: ownerOf(proposal.assignee) || item.ownerId, dueOn: proposal.dueDate || item.dueOn } : {}) }, history(item));
  });
  const foldable = new Map(reviewed.filter(item => byId.has(item.id) && item.kind === "open" && item.state !== "discarded" && !item.apart && item.resolutionBy !== "person").map(item => [item.id, item]));
  const into = new Map<string, string>(), root = (id: string): string => into.has(id) ? root(into.get(id)!) : id;
  for (const { id, sameAs } of proposals) if (sameAs && foldable.has(id) && foldable.has(sameAs) && root(sameAs) !== root(id)) into.set(root(id), root(sameAs));
  return reviewed.flatMap(item => {
    if (into.has(item.id)) return [];
    const members = reviewed.filter(entry => entry.id !== item.id && into.has(entry.id) && root(entry.id) === item.id);
    if (!members.length) return [item];
    // One answer closes the group: a member's 해결 or 업무로 counts when the kept one has none, and so does 다음 회의로 over 보관함.
    const answered = !staysOpen(item.resolution) ? null : members.find(entry => !staysOpen(entry.resolution)) ?? (carriedChoice(item) === "parked" ? members.find(entry => carriedChoice(entry) === "next") : null);
    return [{ ...item, ...(answered ? { resolution: answered.resolution, resolutionNote: answered.resolutionNote, resolutionBy: answered.resolutionBy, ownerId: answered.ownerId ?? item.ownerId, dueOn: answered.dueOn ?? item.dueOn } : {}),
      same: [...(item.same ?? []), ...members.flatMap(entry => [...(entry.same ?? []), { ...entry, same: undefined }])] }];
  });
}

/** 「따로 보기」: the folded 미결 stand on their own again and are not folded by the next 자동 정리. */
export function unfoldSame(items: MeetingItem[], id: string): MeetingItem[] {
  return items.flatMap(item => item.id === id && item.same?.length ? [{ ...item, same: undefined, apart: true }, ...item.same.map(entry => ({ ...entry, apart: true }))] : [item]);
}

/** One line per 미결 for the AI: where it came from and what an earlier meeting proposed. */
export function carriedContext(history: OpenItemHistory) {
  return [history.from ? `${meetingLabel(history.from)}에서 나옴` : "", history.solved ?? ""].filter(Boolean).join(" · ");
}

/** What this business settled and worked on lately, so an answer given outside today's talk still closes a 미결. */
export function meetingBackground(at: HeldMeeting, meetings: HeldMeeting[], tasks: Array<{ title: string; status: string; updated_at: string; due_date?: string | null }>): string[] {
  const from = new Date(new Date(when(at) || Date.now()).getTime() - 60 * 86400_000).toISOString();
  const decided = meetings.filter(meeting => meeting.id !== at.id && when(meeting) < when(at) && when(meeting) > from).sort((a, b) => when(b).localeCompare(when(a)))
    .flatMap(meeting => (meeting.metadata?.items ?? []).filter(item => item.kind === "decision" && item.state === "accepted").map(item => `결정 ${shortDay(when(meeting))}: ${item.text.trim()}`));
  const worked = tasks.filter(task => task.status !== "cancelled" && task.updated_at > from).sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .map(task => `업무 ${task.status === "done" ? `완료 ${shortDay(task.updated_at)}` : "진행 중"}: ${task.title.trim()}`);
  return [...decided.slice(0, 60), ...worked.slice(0, 60)].map(line => line.slice(0, 200));
}
