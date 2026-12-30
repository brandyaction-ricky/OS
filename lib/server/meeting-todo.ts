import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/http";
import { meetingBusinessOf } from "@/lib/meeting-business";
import { matchMeetingAssignee } from "@/lib/meeting-review";
import { nextAgenda, openTexts, same, staysOpen, todoAsWork } from "@/lib/team/meeting-merge";
import type { MeetingItem } from "@/lib/knowledge/model";

// 텔레그램 「할일」 → 회의 미결 (2026-12-11 대표 결정). Meetings are not set up ahead, and a meeting already held may still look open,
// so a to-do never goes onto an existing meeting: it waits as a queued company_setting row, one per to-do, and the next meeting made
// for that business takes every waiting one, as 업무 with its person filled in (2026-12-30 요청). Queue rows are read and written with the service client.

export interface MeetingTodo { brand: string; line: string; key: string; actor: string }
export type MeetingTodoResult = { state: "queued" | "duplicate" };
type Item = { id?: string; kind?: string; text?: string; state?: string; carried?: boolean; source?: string } & Partial<Pick<MeetingItem, "ownerId" | "resolution" | "resolutionNote" | "resolutionBy" | "aiResolution" | "same" | "apart">>;
/** 「다음 회의로」 · 「보관함」 was that meeting's answer: the new one starts without it, so its own 자동 정리 can judge again (2026-12-22 요청). */
const fresh = <T extends Item>(item: T): T => item.resolution && staysOpen(item.resolution) ? { ...item, resolution: undefined, resolutionNote: undefined, resolutionBy: undefined, aiResolution: undefined } : item;

const QUEUE_KIND = "meeting_todo_queued";

/** One to-do into the business's queue; the same to-do waiting already is not queued twice. */
export async function addMeetingTodo(supabase: SupabaseClient, todo: MeetingTodo): Promise<MeetingTodoResult> {
  const { data: waiting } = await supabase.from("os_records").select("id").eq("record_type", "company_setting").eq("metadata->>kind", QUEUE_KIND)
    .eq("metadata->>key", todo.key).eq("brand", todo.brand).is("archived_at", null).limit(1);
  if (waiting?.length) return { state: "duplicate" };
  const { error } = await supabase.from("os_records").insert({ record_type: "company_setting", title: "회의 대기 할일", description: todo.line, status: "active",
    priority: "normal", brand: todo.brand, team: "", tags: [], owner_id: todo.actor, created_by: todo.actor, updated_by: todo.actor,
    metadata: { kind: QUEUE_KIND, line: todo.line, key: todo.key } });
  if (error) throw new ApiError(500, "MEETING_TODO_QUEUE_FAILED", "대기 할일을 저장하지 못했어요.");
  return { state: "queued" };
}

/** 「- [할일] 내용 · …」 → the 미결 item text, without the list dash. */
const itemText = (line: string) => line.replace(/^-\s*/, "").trim();

/**
 * A meeting just made takes its business's waiting to-dos as 미결 items, oldest first, saved by the maker (meeting.save keeps the
 * version check), and they leave the queue. Returns the meeting's new version, or the given one when nothing was waiting.
 */
export async function joinMeetingTodos(service: SupabaseClient, actorDb: SupabaseClient, meeting: { id: string; version: number }, brand: string) {
  const { data: queued = [] } = await service.from("os_records").select("id,metadata").eq("record_type", "company_setting")
    .eq("metadata->>kind", QUEUE_KIND).eq("brand", brand).is("archived_at", null).order("created_at", { ascending: true }).limit(50);
  const { data: row } = await actorDb.from("os_records").select("metadata").eq("id", meeting.id).maybeSingle();
  // Whatever a just-made meeting already holds came over from the last meeting (미결 · 안 끝난 할 일): marked carried, so the
  // new meeting still opens at 준비 and counts as empty until something is written in it (2026-12-16 요청).
  const copied: Item[] = (Array.isArray(row?.metadata?.items) ? row.metadata.items as Item[] : []).map(item => ({ ...fresh(item), carried: true }));
  // The database copies every 미결 of the last meeting. Only the few for the next agenda stay, older ones included; the rest
  // waits in the 보관함, which is the earlier meetings themselves (2026-12-17 · 2026-12-22 요청).
  const { data: others } = await actorDb.from("os_records").select("id,brand,title,starts_at,created_at,metadata").eq("record_type", "meeting")
    .eq("metadata->>workspace", "knowledge").is("archived_at", null).neq("id", meeting.id).order("updated_at", { ascending: false }).limit(300);
  const sameBusiness = (others ?? []).filter(other => (meetingBusinessOf(other.brand ?? "", other.title ?? "")?.recordBrand ?? other.brand) === brand);
  const { picked, parked } = nextAgenda(sameBusiness as Array<{ starts_at: string | null; created_at: string | null; metadata: { items?: MeetingItem[] } }>);
  const aside = new Set(parked.flatMap(openTexts)), textsOf = (item: Item) => item.text ? openTexts(item as MeetingItem) : [];
  const items = copied.filter(item => item.kind !== "open" || !textsOf(item).some(text => aside.has(text)));
  const have = new Set(items.flatMap(textsOf));
  const older = picked.filter(item => !openTexts(item).some(text => have.has(text))).slice(0, Math.max(0, 100 - items.length))
    .map(item => ({ id: crypto.randomUUID(), kind: "open", text: item.text.trim(), state: "pending", source: item.source ?? "manual", carried: true,
      // A choice made in a meeting nobody confirmed (12-18: AI 해결 제안) comes along as a proposal instead of vanishing (12-21 신고).
      ...(!staysOpen(item.resolution) ? { resolution: item.resolution, resolutionNote: item.resolutionNote, resolutionBy: item.resolutionBy, ...(item.aiResolution ? { aiResolution: item.aiResolution } : {}), ...(item.ownerId ? { ownerId: item.ownerId } : {}) } : {}),
      ...(item.same?.length ? { same: item.same } : {}), ...(item.apart ? { apart: true } : {}) }));
  for (const item of older) { items.push(item as Item); for (const text of openTexts(item as MeetingItem)) have.add(text); }
  // meeting.save takes at most 100 items.
  const joining = (queued ?? []).filter(q => itemText(String(q.metadata?.line ?? ""))).slice(0, Math.max(0, 100 - items.length));
  const added = joining.map(q => itemText(String(q.metadata.line))).filter(text => !have.has(text.trim()))
    .map(text => ({ id: crypto.randomUUID(), kind: "open", text, state: "pending", source: "telegram", carried: true }));
  const { data: people } = await service.from("os_profiles").select("id,display_name,email,is_active").eq("is_active", true).eq("member_kind", "staff");
  const ownerOf = (name: string) => matchMeetingAssignee(name, people ?? []) || undefined;
  const next = [...items, ...added].map(item => todoAsWork<Item>(item, ownerOf));
  let version = meeting.version;
  if (!same(next, row?.metadata?.items ?? [])) {
    const { data, error } = await actorDb.rpc("os_team_command", { p: { action: "meeting.save", id: meeting.id, expectedVersion: meeting.version, items: next } });
    if (error) throw new ApiError(502, "MEETING_TODO_JOIN_FAILED", "대기 할일을 회의에 넣지 못했어요.");
    version = Number((data as { version?: number } | null)?.version ?? version);
  }
  const now = new Date().toISOString();
  for (const q of joining) await service.from("os_records").update({ archived_at: now, metadata: { ...q.metadata, joinedMeetingId: meeting.id } }).eq("id", q.id);
  return version;
}
