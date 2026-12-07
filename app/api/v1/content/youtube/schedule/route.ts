import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, apiErrorResponse, parseJson } from "@/lib/http";
import { changeScheduleEntries, scheduleEntries } from "@/lib/server/content-schedule-entries";
import { youtubeActor } from "@/lib/server/youtube-process";
import { youtubeSchedule } from "@/lib/server/youtube-process-stages";
import { SCHEDULE_ENTRY_KINDS } from "@/lib/youtube-process/schedule-entries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** S9 스케줄: every project's 편집 완료 · 업로드 (예상) · 컨펌 대기, and the uploads added by hand. */
export async function GET(request: Request) {
  try {
    const actor = await youtubeActor(request);
    const [items, entries] = await Promise.all([youtubeSchedule(actor), scheduleEntries()]);
    return NextResponse.json({ items, entries }, { headers: { "cache-control": "private, no-store" } });
  } catch (error) { return apiErrorResponse(error); }
}

const entry = z.object({ date: z.string(), title: z.string().max(200), kind: z.enum(SCHEDULE_ENTRY_KINDS), assigneeId: z.string().uuid().nullable(), memo: z.string().max(600) }).strict();
const changeSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("add"), entry }).strict(),
  z.object({ action: z.literal("update"), id: z.string().uuid(), entry }).strict(),
  z.object({ action: z.literal("remove"), id: z.string().uuid() }).strict(),
]);

/** 일정 추가 · 고치기 · 지우기 (2026-12-07): anyone who uses the calendar. */
export async function POST(request: Request) {
  try {
    const actor = await youtubeActor(request);
    const change = changeSchema.safeParse(await parseJson(request, 8_000));
    if (!change.success) throw new ApiError(400, "SCHEDULE_ENTRY_INVALID", "일정 내용을 다시 확인해 주세요.");
    const entries = await changeScheduleEntries(actor, change.data);
    return NextResponse.json({ entries });
  } catch (error) { return apiErrorResponse(error); }
}
