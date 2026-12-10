import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/http";
import { meetingBusinessOf } from "@/lib/meeting-business";

// 텔레그램 「할일」 → 회의 안건 (2026-12-10 대표 결정). The line goes to the soonest meeting not held yet (예정 · 진행 중) of the business.
// With none, it waits as a queued company_setting row, one per to-do, and joins the next meeting of that business once one is made
// or its meeting prep is opened. Runs with the service client: os_meeting_agenda_append is granted to the service role only.

export interface MeetingTodo { brand: string; line: string; key: string; actor: string }
type Meeting = { id: string; title: string; starts_at: string | null; metadata: { agenda?: unknown } | null };
export type MeetingTodoResult = { state: "added" | "duplicate"; meeting: Meeting } | { state: "queued" };

const QUEUE_KIND = "meeting_todo_queued";

/** Midnight today in Korea, as an instant: meetings from then on are upcoming. */
export const kstTodayStart = (now = new Date()) => new Date(`${now.toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" })}T00:00:00+09:00`).toISOString();

/**
 * The soonest meeting not held yet whose business (its brand, or its title when the brand is empty) is the one asked for.
 * Only today onward: meetings of past days left 「진행 중」 (2026-11 had several) are not upcoming, and a line there would never be read.
 */
async function nextMeeting(supabase: SupabaseClient, brand: string): Promise<Meeting | null> {
  const { data, error } = await supabase.from("os_records").select("id,title,brand,starts_at,metadata")
    .eq("record_type", "meeting").eq("metadata->>workspace", "knowledge").in("status", ["planned", "active"]).is("archived_at", null)
    .gte("starts_at", kstTodayStart()).order("starts_at", { ascending: true }).limit(50);
  if (error) throw new ApiError(500, "MEETING_TODO_READ_FAILED", "다가오는 회의를 읽지 못했어요.");
  return (data ?? []).find(row => meetingBusinessOf(String(row.brand ?? ""), String(row.title ?? ""))?.recordBrand === brand) as Meeting | undefined ?? null;
}

async function append(supabase: SupabaseClient, meeting: Meeting, todo: MeetingTodo): Promise<MeetingTodoResult> {
  if (String(meeting.metadata?.agenda ?? "").includes(todo.key)) return { state: "duplicate", meeting };
  const { data, error } = await supabase.rpc("os_meeting_agenda_append", { p_meeting_id: meeting.id, p_line: todo.line, p_actor: todo.actor });
  if (error) {
    if (["PGRST202", "42883"].includes(error.code ?? "")) throw new ApiError(503, "MEETING_TODO_SCHEMA_REQUIRED", "회의 안건 붙이기용 DB 변경이 아직 적용되지 않았어요.");
    if (/OS_MEETING_LOCKED/.test(error.message ?? "")) throw new ApiError(409, "MEETING_TODO_LOCKED", "회의가 방금 끝났어요. 다시 보내 주세요.");
    throw new ApiError(502, "MEETING_TODO_SAVE_FAILED", "회의 안건에 올리지 못했어요.");
  }
  return { state: (data as { added?: boolean } | null)?.added === false ? "duplicate" : "added", meeting };
}

/** One to-do onto the business's next meeting, or into the queue when there is none. */
export async function addMeetingTodo(supabase: SupabaseClient, todo: MeetingTodo): Promise<MeetingTodoResult> {
  const meeting = await nextMeeting(supabase, todo.brand);
  if (meeting) return append(supabase, meeting, todo);
  const { data: waiting } = await supabase.from("os_records").select("id").eq("record_type", "company_setting").eq("metadata->>kind", QUEUE_KIND)
    .eq("metadata->>key", todo.key).eq("brand", todo.brand).is("archived_at", null).limit(1);
  if (waiting?.length) return { state: "queued" };
  const { error } = await supabase.from("os_records").insert({ record_type: "company_setting", title: "회의 안건 대기 할일", description: todo.line, status: "active",
    priority: "normal", brand: todo.brand, team: "", tags: [], owner_id: todo.actor, created_by: todo.actor, updated_by: todo.actor,
    metadata: { kind: QUEUE_KIND, line: todo.line, key: todo.key } });
  if (error) throw new ApiError(500, "MEETING_TODO_QUEUE_FAILED", "대기 할일을 저장하지 못했어요.");
  return { state: "queued" };
}

/** Queued to-dos of that business join its next meeting, oldest first; each joined one leaves the queue. Returns how many joined. */
export async function flushMeetingTodos(supabase: SupabaseClient, brand: string) {
  const { data: queued } = await supabase.from("os_records").select("id,owner_id,metadata").eq("record_type", "company_setting")
    .eq("metadata->>kind", QUEUE_KIND).eq("brand", brand).is("archived_at", null).order("created_at", { ascending: true }).limit(50);
  if (!queued?.length) return 0;
  let joined = 0;
  for (const row of queued) {
    const meeting = await nextMeeting(supabase, brand);
    if (!meeting) break;
    await append(supabase, meeting, { brand, line: String(row.metadata?.line ?? ""), key: String(row.metadata?.key ?? ""), actor: String(row.owner_id) });
    await supabase.from("os_records").update({ archived_at: new Date().toISOString(), metadata: { ...row.metadata, joinedMeetingId: meeting.id } }).eq("id", row.id);
    joined += 1;
  }
  return joined;
}
