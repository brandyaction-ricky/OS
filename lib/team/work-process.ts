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

function shortDate(day: string) {
  return day.slice(5).replace("-", "/");
}

function milestoneText(item: Milestone, today: string) {
  const distance = (Date.parse(item.day) - Date.parse(today)) / 86400000;
  return shortDate(item.day) + " " + item.label + (distance === 0 ? " D-day" : distance > 0 ? " D-" + distance : "");
}

// Registration needs every detail in the original order. Only the daily post is condensed.
export function processSummary(plan: ProcessPlan, today: string, preview = false) {
  if (!preview) return dailyProcessMessage(plan, today).text;
  const rows = [
    "등록 전 확인 · " + plan.cohort + " · " + plan.lines.length + "건",
    ...plan.milestones.map((item) => milestoneText(item, today)),
  ];
  let group = "";
  for (const line of plan.lines) {
    if (line.group !== group) {
      group = line.group;
      rows.push("", "━━ " + group + " ━━");
    }
    rows.push(
      "#" + line.number + " " + line.person + " : " + line.title + " → " +
      (line.due ? shortDate(line.due) : "기한 미정") +
      (line.review ? " (첫 날짜·확인 필요)" : "") +
      (line.next ? " → " + line.next : ""),
    );
    if (line.note) rows.push(...line.note.split("\n").map((n) => "ㄴ " + n));
  }
  if (!plan.lines.length) rows.push("남은 업무가 없습니다.");
  if (plan.agenda.length) rows.push("", "━━ 다음 회의로 ━━", ...plan.agenda.map((a) => "- " + a));
  return rows.join("\n");
}

export type ProcessEntity =
  | { type: "bold"; offset: number; length: number }
  | { type: "text_link"; offset: number; length: number; url: string };

export function processBoardUrl(cohort?: string) {
  const board = "https://brandyaction-os.vercel.app/organization/tasks?view=process";
  return cohort ? board + "&cohort=" + encodeURIComponent(cohort) : board;
}

function dailyTask(line: WorkLine, today: string) {
  const date = line.due ? shortDate(line.due) : "기한 미정";
  const late = line.due && line.due < today
    ? " (" + (Date.parse(today) - Date.parse(line.due)) / 86400000 + "일 지남)"
    : "";
  const heading = "#" + line.number + " " + line.person + "  ·  " + date + late +
    (line.review ? " · 날짜 확인 필요" : "");
  // A hand-written trailing action can repeat the date in the heading.
  // Keep other dates, times and any date that no longer matches the current deadline.
  const title = line.title.replace(/\s+/g, " ").trim().replace(
    /\s*→\s*(\d{1,2})\/(\d{1,2})(?:\([월화수목금토일]\))?\s+(공유|제출|완료|마감)$/,
    (match, month, day, verb) =>
      date === month.padStart(2, "0") + "/" + day.padStart(2, "0") ? " " + verb : match,
  );
  return { heading, title };
}

export function dailyProcessMessage(plan: ProcessPlan, today: string) {
  const overdue: WorkLine[] = [], dueToday: WorkLine[] = [], remaining: WorkLine[] = [];
  for (const line of plan.lines) {
    if (line.due && line.due < today) overdue.push(line);
    else if (line.due === today) dueToday.push(line);
    else remaining.push(line);
  }
  overdue.sort((a, b) => a.due!.localeCompare(b.due!));

  const entities: ProcessEntity[] = [];
  let text = "";
  // Telegram offsets use UTF-16, just like String.length. Keep user content plain.
  function bold(value: string) {
    if (entities.length < 90) entities.push({ type: "bold", offset: text.length, length: value.length });
    text += value;
  }
  bold(plan.cohort + " 업무 공정  ·  " + shortDate(today));
  text += plan.lines.length ? "\n미완료 " + plan.lines.length + "건" : "\n남은 업무가 없습니다.";

  // Keep the link and reply help in the same message. Never cut a task or an entity in half.
  let shown = 0;
  function section(heading: string, lines: WorkLine[]) {
    for (const [index, line] of lines.entries()) {
      const task = dailyTask(line, today);
      const label = index === 0 ? heading : "";
      if (text.length + label.length + task.heading.length + task.title.length + 5 > 3600) return false;
      text += "\n\n";
      if (label) {
        bold(label);
        text += "\n";
      }
      bold(task.heading);
      text += "\n" + task.title;
      shown++;
    }
    return true;
  }
  const prioritiesFit =
    section("🚨 기한 초과 업무 · " + overdue.length + "건", overdue) &&
    section("📌 오늘 마감 업무 · " + dueToday.length + "건", dueToday);
  if (prioritiesFit) {
    const groups = new Map<string, WorkLine[]>();
    for (const line of remaining) {
      const group = groups.get(line.group);
      if (group) group.push(line);
      else groups.set(line.group, [line]);
    }
    for (const [group, lines] of groups) {
      if (!section("━━ " + group + " ━━", lines)) break;
    }
  }
  if (shown < plan.lines.length) {
    text += "\n\n나머지 " + (plan.lines.length - shown) + "건은 공정판에서 확인하세요.";
  } else {
    const dates = plan.milestones.filter((m) => m.day >= today).map((m) => milestoneText(m, today)).join("\n");
    if (dates && text.length + dates.length < 3700) {
      text += "\n\n";
      bold("📅 주요 일정");
      text += "\n" + dates;
    }
  }
  if (plan.agenda.length) text += "\n\n다음 회의 안건 " + plan.agenda.length + "건";
  return { text, entities };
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
