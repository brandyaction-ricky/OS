import { randomUUID } from "node:crypto";
import { ApiError } from "@/lib/http";
import { createServiceSupabase } from "@/lib/supabase/server";
import { applyScheduleEntryChange, type ScheduleEntry, type ScheduleEntryChange } from "@/lib/youtube-process/schedule-entries";
import type { RequestActor } from "./auth";

// 콘텐츠 일정 › 일정 추가: every row the team added by hand, in one company setting (fixed id).
const RECORD_ID = "c5ced000-0000-4000-8000-000000000001";
const readFailed = () => new ApiError(503, "SCHEDULE_ENTRIES_READ_FAILED", "직접 추가한 일정을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.");

async function readRecord() {
  const { data, error } = await createServiceSupabase().from("os_records").select("version,metadata").eq("id", RECORD_ID).eq("record_type", "company_setting").maybeSingle();
  if (error) throw readFailed();
  return data ? { version: Number(data.version), entries: (Array.isArray(data.metadata?.entries) ? data.metadata.entries : []) as ScheduleEntry[] } : null;
}

export async function scheduleEntries() { return (await readRecord())?.entries ?? []; }

/** One add · change · remove; another person's save in between is read again and the change applied on top (3 tries). */
export async function changeScheduleEntries(actor: RequestActor, change: ScheduleEntryChange) {
  const service = createServiceSupabase();
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const current = await readRecord();
    let entries: ScheduleEntry[];
    try { entries = applyScheduleEntryChange(current?.entries ?? [], change, { name: actor.name, now: new Date().toISOString(), newId: randomUUID() }); }
    catch (error) { throw new ApiError(400, "SCHEDULE_ENTRY_INVALID", (error as Error).message); }
    const metadata = { kind: "content_schedule_entries", schemaVersion: 1, entries };
    const query = current
      ? service.from("os_records").update({ metadata, updated_by: actor.id }).eq("id", RECORD_ID).eq("version", current.version)
      : service.from("os_records").insert({ id: RECORD_ID, record_type: "company_setting", title: "콘텐츠 일정 (직접 추가)", description: "콘텐츠 일정 화면에서 직접 추가한 업로드 일정",
          status: "active", priority: "normal", brand: "브랜디액션", team: "콘텐츠", tags: ["콘텐츠", "일정"], metadata, owner_id: actor.id, created_by: actor.id, updated_by: actor.id });
    const { data, error } = await query.select("id").maybeSingle();
    if (!error && data) return entries;
  }
  throw new ApiError(409, "RECORD_VERSION_CONFLICT", "다른 사람이 일정을 고치는 중이었어요. 새로 불러와 다시 해 주세요.");
}
