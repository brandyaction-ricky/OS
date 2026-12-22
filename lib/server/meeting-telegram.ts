import { teamBusiness } from "@/lib/team/business";
import { confirmCarried } from "@/lib/team/meeting-merge";
import type { MeetingItem } from "@/lib/knowledge/model";
import { createServiceSupabase } from "@/lib/supabase/server";

// 회의 확정 → 텔레그램 (2026-10-30 대표 요청): the confirmed meeting goes to the chats set for its business
// (/회의공유 마이인 → 액션팀 업무 소통방, /회의공유 에듀 → 마케팅 업무 소통방). A meeting shared only with attendees never leaves the OS.
// 2026-12-22 대표 확인 형식: title, 확인 필요, then 업무 and each 안건: only the heading in a quote box, a blank line, "- " lines. 미결 stays in the OS.
type Row = { id: string; title: string; brand: string | null; starts_at: string | null; metadata: { visibility?: string; summary?: string; items?: MeetingItem[] } };

const html = (text: string) => { const line = text.replace(/\s+/g, " ").trim(); return (line.length > 300 ? `${line.slice(0, 299)}…` : line).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); };

/** The message in Telegram HTML; a very long meeting becomes several, so no decision or task is ever cut. */
export function meetingTelegramMessages(row: Row, names: Record<string, string>): string[] {
  const items = (row.metadata.items ?? []).map(confirmCarried).filter(item => item.state !== "discarded" && item.text.trim());
  const tasks = items.filter(item => item.kind === "task"), decisions = items.filter(item => item.kind === "decision");
  const day = row.starts_at ? new Date(row.starts_at).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", weekday: "short" }).replace(" (", "(") : "";
  const name = row.title.trim() || teamBusiness(row.brand ?? "")?.label || "";
  const unassigned = tasks.filter(item => !item.ownerId).length, needsOwner = decisions.filter(item => item.needsOwner).length;
  const check = [unassigned ? `담당 미정 업무 ${unassigned}개` : "", needsOwner ? `담당이 필요한 결정 ${needsOwner}개` : ""].filter(Boolean).join(", ");
  const head = [`<b>📋 ${html(/회의$/.test(name) ? name : `${name} 회의`)} 확정${day ? ` · ${day}` : ""}</b>`, check ? `확인 필요: ${check}` : ""];

  const topics = new Map<string, MeetingItem[]>();
  for (const item of decisions) topics.set(item.topic?.trim() ?? "", [...(topics.get(item.topic?.trim() ?? "") ?? []), item]);
  // Decisions without an 안건 (typed by hand, or a meeting organised before 12-22) come last.
  const ordered = [...topics].sort(([a], [b]) => Number(!a) - Number(!b));
  const boxes = [
    ...(tasks.length ? [["<b>업무</b>", ...tasks.map(item => `- ${item.ownerId ? `<b>${html(names[item.ownerId] ?? "담당")}</b> ` : ""}${html(item.text)}${item.dueOn ? ` · ${Number(item.dueOn.slice(5, 7))}/${Number(item.dueOn.slice(8, 10))}까지` : ""}${item.ownerId ? "" : " (담당 미정)"}`)]] : []),
    ...ordered.map(([topic, list], index) => [`<b>${ordered.length === 1 && !topic ? "결정" : `${index + 1}. ${html(topic || "그 밖의 결정")}`}</b>`, ...list.map(item => `- ${html(item.brief || item.text)}${item.needsOwner ? " (담당 필요)" : ""}`)]),
  ];
  if (!boxes.length) {
    const shared = [...(row.metadata.summary ?? "").matchAll(/^#+\s*(.+)$/gm)].map(match => html(match[1]));
    head.push(!row.metadata.summary?.trim() ? "정리 없음" : shared.length ? `정한 것 없음 · 공유: ${shared.join(", ")}` : "정한 것 없음");
  }
  // Telegram takes 4096 characters: at most 10 lines at a time are packed into as few messages as fit.
  const parts = [head.filter(Boolean).join("\n"), ...boxes.flatMap(([heading, ...lines]) => Array.from({ length: Math.ceil(lines.length / 10) }, (_, index) => `${index ? "" : `<blockquote>${heading}</blockquote>\n\n`}${lines.slice(index * 10, index * 10 + 10).join("\n")}`))];
  return parts.reduce<string[]>((out, part) => out.length && out[out.length - 1].length + part.length < 3900 ? [...out.slice(0, -1), `${out[out.length - 1]}${part.startsWith("<blockquote>") ? "\n\n" : "\n"}${part}`] : [...out, part], []);
}

/**
 * Returns how many rooms received it (0: no room for this business, attendees-only, or no bot token).
 * onlyTo: 「내 텔레그램으로 먼저 보기」, that person's own chat with the bot instead of the rooms.
 */
export async function shareConfirmedMeeting(id: string, origin: string, onlyTo?: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return 0;
  const supabase = createServiceSupabase();
  const { data: row } = await supabase.from("os_records").select("id,title,brand,starts_at,metadata").eq("id", id).eq("record_type", "meeting").maybeSingle<Row>();
  const business = teamBusiness(row?.brand ?? "")?.key;
  if (!row || !onlyTo && (!business || row.metadata.visibility === "attendees")) return 0;
  // A private chat has the person's own id; a group they wrote in never gets their test.
  const { data: chats } = onlyTo
    ? await supabase.from("os_telegram_users").select("external_chat_id,external_user_id").eq("profile_id", onlyTo).eq("status", "approved").then(({ data }) => ({ data: (data ?? []).filter(user => String(user.external_chat_id) === String(user.external_user_id)) }))
    : await supabase.from("os_telegram_chats").select("external_chat_id").eq("meeting_share_business", business!);
  if (!chats?.length) return 0;
  const owners = [...new Set((row.metadata.items ?? []).flatMap(item => item.ownerId ? [item.ownerId] : []))];
  const { data: people } = owners.length ? await supabase.from("os_profiles").select("id,display_name").in("id", owners) : { data: [] };
  const messages = meetingTelegramMessages(row, Object.fromEntries((people ?? []).map(person => [person.id, person.display_name])));
  const button = { inline_keyboard: [[{ text: "OS에서 보기", url: `${origin}/organization/meetings?meeting=${row.id}` }]] };
  let sent = 0;
  for (const chat of chats) {
    let ok = true;
    for (const [index, text] of messages.entries()) {
      const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: chat.external_chat_id, text, parse_mode: "HTML", link_preview_options: { is_disabled: true }, ...(index === messages.length - 1 ? { reply_markup: button } : {}) }), signal: AbortSignal.timeout(15_000) }).catch(() => null);
      if (!response?.ok) { ok = false; console.warn("[telegram] meeting summary not sent", response?.status ?? "network"); }
    }
    if (ok) sent += 1;
  }
  return sent;
}
