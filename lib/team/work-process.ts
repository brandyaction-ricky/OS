import type { OsRecord } from "../record-types";

export type Milestone = { day: string; label: string };
export type WorkLine = {
  number: number;
  group: string;
  person: string;
  title: string;
  due: string | null;
  note: string;
  next: string;
  review: boolean;
};
export type ProcessPlan = {
  cohort: string;
  milestones: Milestone[];
  agenda: string[];
  lines: WorkLine[];
};
export const personName = (name: string) => name.replace(/^브랜디액션\s+/, "").trim();
export const koreaDay = (date = new Date()) => new Date(date.getTime() + 9 * 3600000).toISOString().slice(0, 10);
const datePattern = /(?<![0-9/])(\d{1,2})\/(\d{1,2})(?![0-9/])/g;
const who = /^([^:：\s]{1,16}|브랜디액션\s+\S{1,16})\s*[:：]\s*(.+)$/u;

// A winter campaign can start in December and finish the following January.
export function processDate(value: string, today: string) {
  const match = /^(\d{1,2})\/(\d{1,2})$/.exec(value);
  if (!match) throw new Error("기한은 월/일로 써 주세요.");
  const month = Number(match[1]),
    day = Number(match[2]);
  const delta = month - Number(today.slice(5, 7));
  const year = Number(today.slice(0, 4)) + (delta < -6 ? 1 : delta > 6 ? -1 : 0);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day)
    throw new Error("달력에 없는 날짜입니다. " + value);
  return date.toISOString().slice(0, 10);
}

export function parseProcess(text: string, today: string): ProcessPlan {
  const lines: WorkLine[] = [],
    milestones: Milestone[] = [],
    agenda: string[] = [];
  const header: string[] = [];
  let group = "",
    inAgenda = false,
    last: WorkLine | undefined;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const heading = /^━{2,}\s*(?:\d+[.)]\s*)?(.+?)\s*━{2,}$/.exec(line);
    if (heading) {
      group = heading[1].trim();
      inAgenda = group === "다음 회의로";
      last = undefined;
      continue;
    }
    if (inAgenda) {
      agenda.push(line.replace(/^[-•]\s*/, ""));
      continue;
    }
    if (!group) {
      header.push(line);
      if (/업무\s*공정/.test(line)) continue;
      for (const part of line.split("→")) {
        const match = /^(?:ㄴ\s*)?(\d{1,2}\/\d{1,2})(?:\([월화수목금토일]\))?\s*(.+)$/.exec(part.trim());
        if (match)
          milestones.push({
            day: processDate(match[1], today),
            label: match[2].replace(/\s*\*?D[-+]\d+$/i, "").trim(),
          });
      }
      continue;
    }
    if (/^(예산|노션|참고|링크)\s*[:：]|^https?:\/\//.test(line)) {
      last = undefined;
      continue;
    }
    if (/^ㄴ/.test(line) && last) {
      last.note += (last.note ? "\n" : "") + line.slice(1).trim();
      continue;
    }
    const person = who.exec(line);
    if (!person || /^\d+$/.test(person[1])) throw new Error("담당자와 콜론을 확인해 주세요. " + line.slice(0, 38));
    const parts = person[2].split(/\s*→\s*/);
    const handover = parts.findIndex(
      (part) => /^[가-힣a-zA-Z]+(?:\s+[가-힣a-zA-Z]+)?\s*[:：]/.test(part) && !/^https?:/.test(part),
    );
    const own = (handover < 0 ? parts : parts.slice(0, handover)).join(" → ");
    const next = handover < 0 ? "" : parts.slice(handover).join(" → ");
    const dates = [...own.matchAll(datePattern)].map((m) => processDate(m[0], today));
    const due = own.includes("오늘") ? today : dates.length ? dates[0] : null;
    const title = own
      .replace(/\s*→\s*\d{1,2}\/\d{1,2}(?:\([월화수목금토일]\))?\s*(완성|완료)?$/, "")
      .replace(/^\d{1,2}\/\d{1,2}(?:\([월화수목금토일]\))?\s+(?=\S)/, "")
      .trim();
    if (!title || title.length > 240) throw new Error("업무 내용을 1~240자로 작성해 주세요.");
    last = {
      number: lines.length + 1,
      person: personName(person[1]),
      title,
      group,
      due,
      note: "",
      next,
      review: dates.length > 1 || /제안|미정/.test(own),
    };
    lines.push(last);
  }
  const cohorts = new Set(header.join(" ").match(/\d+기/g));
  if (cohorts.size !== 1 || !lines.length || !milestones.length)
    throw new Error("상단에 기수 한 개와 기준 날짜, 묶음 아래에 ‘담당자 : 업무 → 월/일’을 적어 주세요.");
  return { cohort: [...cohorts][0], milestones, agenda, lines };
}

export type ProcessChange = { number: number; status?: "done" | "active"; due?: string; person?: string };
export function processChange(text: string, today: string): ProcessChange | null {
  const match =
    /^(?:공정\s+)?#?(\d{1,3})번?\s+(완료|진행|기한\s+\d{1,2}\/\d{1,2}|담당\s+(?:브랜디액션\s+)?[^\s:：]{1,16})$/.exec(
      text.trim(),
    );
  if (!match) return null;
  const number = Number(match[1]),
    op = match[2];
  if (op.startsWith("기한")) return { number, due: processDate(op.split(/\s+/)[1], today) };
  if (op.startsWith("담당")) return { number, person: personName(op.slice(2).trim()) };
  return { number, status: op === "완료" ? "done" : "active" };
}

type Member = { id: string; display_name: string };
export function uniqueMember(name: string, members: Member[]) {
  const hits = members.filter((m) => personName(m.display_name) === name);
  return hits.length === 1 ? hits[0].id : null;
}
export const isProcess = (t: OsRecord) => t.metadata?.source === "telegram_process";
export function lineFromTask(task: OsRecord, members: Member[]): WorkLine {
  const m = task.metadata;
  const named = members.find((person) => person.id === task.assignee_id);
  return {
    number: Number(m.processNumber),
    title: task.title,
    due: task.due_date,
    group: String(m.processGroup),
    person: named ? personName(named.display_name) : String(m.processPerson || "미정"),
    note: task.description,
    next: String(m.processNext || ""),
    review: m.processReview === true,
  };
}
function taskText(line: WorkLine, today: string, priority = false) {
  const date = line.due?.slice(5).replace("-", "/") || "기한 미정";
  const late = priority && line.due && line.due < today
    ? " (" + (Date.parse(today) - Date.parse(line.due)) / 86400000 + "일 지남)"
    : "";
  return (
    "#" + line.number + " " + line.person + " : " +
    (priority ? "[" + line.group + "] " : "") + line.title + " → " + date + late +
    (line.review ? " (첫 날짜·확인 필요)" : "") +
    (line.next ? " → " + line.next : "") +
    (line.note ? "\nㄴ " + line.note.replaceAll("\n", "\nㄴ ") : "")
  );
}

export function processSummary(plan: ProcessPlan, today: string, preview = false) {
  const rows = [
    preview
      ? "등록 전 확인 · " + plan.cohort + " · " + plan.lines.length + "건"
      : "[" + today.slice(5).replace("-", "/") + " " + plan.cohort + " 업무 공정]",
  ];
  // Keep the approval preview in the author's order. Daily posts and copies use live due dates.
  const overdue: WorkLine[] = [], dueToday: WorkLine[] = [], remaining: WorkLine[] = [];
  for (const line of plan.lines) {
    if (!preview && line.due && line.due < today) overdue.push(line);
    else if (!preview && line.due === today) dueToday.push(line);
    else remaining.push(line);
  }
  overdue.sort((a, b) => a.due!.localeCompare(b.due!));
  function prioritySection(title: string, lines: WorkLine[]) {
    if (!lines.length) return;
    rows.push("", title + " · " + lines.length + "건");
    for (const line of lines) rows.push(taskText(line, today, true));
  }
  prioritySection("🚨 기한 초과 업무", overdue);
  prioritySection("📌 오늘 마감 업무", dueToday);
  if ((overdue.length || dueToday.length) && plan.milestones.some((item) => item.day >= today))
    rows.push("", "📅 주요 일정");
  for (const item of plan.milestones) {
    const distance = (Date.parse(item.day) - Date.parse(today)) / 86400000;
    if (preview || distance >= 0)
      rows.push(
        item.day.slice(5).replace("-", "/") +
          " " +
          item.label +
          (distance === 0 ? " D-day" : distance > 0 ? " D-" + distance : ""),
      );
  }
  let group = "";
  for (const line of remaining) {
    if (line.group !== group) {
      group = line.group;
      rows.push("", "━━ " + group + " ━━");
    }
    rows.push(taskText(line, today));
  }
  if (!plan.lines.length) rows.push("남은 업무가 없습니다.");
  if (plan.agenda.length) rows.push("", "━━ 다음 회의로 ━━", ...plan.agenda.map((a) => "- " + a));
  return rows.join("\n");
}

export function processView(tasks: OsRecord[], members: Member[]): ProcessPlan {
  const meta = tasks[0]?.metadata || {};
  return {
    cohort: String(meta.processCohort || ""),
    milestones: Array.isArray(meta.processDates)
      ? meta.processDates.filter((d) => d && typeof d.day === "string" && typeof d.label === "string")
      : [],
    agenda: Array.isArray(meta.processAgenda) ? meta.processAgenda.filter((v) => typeof v === "string") : [],
    lines: tasks
      .filter((t) => !t.archived_at && !["done", "cancelled", "archived"].includes(t.status))
      .map((t) => lineFromTask(t, members))
      .sort((a, b) => a.number - b.number),
  };
}
