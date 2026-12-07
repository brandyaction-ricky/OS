// 콘텐츠 일정 › 일정 추가 (2026-12-07 owner): an upload put on the calendar without opening a video project, like a Notion row —
// a date, a title, what it is, who does it. The rows live in one company setting, so this needs no new table.
export const SCHEDULE_ENTRY_KINDS = ["롱폼", "쇼츠", "카드뉴스", "스레드", "칼럼", "광고", "기타"] as const;
export type ScheduleEntryKind = (typeof SCHEDULE_ENTRY_KINDS)[number];
export interface ScheduleEntry { id: string; date: string; title: string; kind: ScheduleEntryKind; assigneeId: string | null; memo: string; by: string; at: string }
export type ScheduleEntryInput = Pick<ScheduleEntry, "date" | "title" | "kind" | "assigneeId" | "memo">;
export type ScheduleEntryChange = { action: "add"; entry: ScheduleEntryInput } | { action: "update"; id: string; entry: ScheduleEntryInput } | { action: "remove"; id: string };
export const MAX_SCHEDULE_ENTRIES = 1000;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** What is wrong with an entry as typed, or "" when it can be saved. */
export function scheduleEntryProblem(entry: ScheduleEntryInput) {
  if (!DATE.test(entry.date) || Number.isNaN(Date.parse(`${entry.date}T00:00:00Z`))) return "날짜를 골라 주세요.";
  if (!entry.title.trim()) return "무엇이 올라가는지 제목을 써 주세요.";
  if (entry.title.trim().length > 120) return "제목은 120자 안으로 써 주세요.";
  if (!SCHEDULE_ENTRY_KINDS.includes(entry.kind)) return "종류를 골라 주세요.";
  if (entry.memo.length > 500) return "메모는 500자 안으로 써 주세요.";
  return "";
}

/** The list after one change; throws Error(problem) for a change that cannot apply. */
export function applyScheduleEntryChange(list: ScheduleEntry[], change: ScheduleEntryChange, who: { name: string; now: string; newId: string }) {
  if (change.action === "remove") {
    if (!list.some(row => row.id === change.id)) throw new Error("이미 지워진 일정이에요.");
    return list.filter(row => row.id !== change.id);
  }
  const problem = scheduleEntryProblem(change.entry);
  if (problem) throw new Error(problem);
  const clean = { date: change.entry.date, title: change.entry.title.trim(), kind: change.entry.kind, assigneeId: change.entry.assigneeId || null, memo: change.entry.memo.trim() };
  if (change.action === "add") {
    if (list.length >= MAX_SCHEDULE_ENTRIES) throw new Error("일정이 너무 많아요. 지난 일정을 지운 뒤 다시 추가해 주세요.");
    return [...list, { id: who.newId, ...clean, by: who.name, at: who.now }];
  }
  if (!list.some(row => row.id === change.id)) throw new Error("이미 지워진 일정이에요.");
  return list.map(row => row.id === change.id ? { ...row, ...clean } : row);
}
