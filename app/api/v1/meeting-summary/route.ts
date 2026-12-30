import { NextResponse } from "next/server";
import { ApiError, apiErrorResponse, parseJson } from "@/lib/http";
import { authenticateRequest } from "@/lib/server/auth";
import { loadMeetingTerms, summarizeMeetingText } from "@/lib/server/meeting-summary";
import { createServiceSupabase } from "@/lib/supabase/server";
import { teamBusiness } from "@/lib/team/business";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(request: Request) {
  try {
    await authenticateRequest(request);
    const body = await parseJson(request) as { transcript?: unknown; meetingDate?: unknown; business?: unknown; carried?: unknown; background?: unknown };
    const transcript = typeof body.transcript === "string" ? body.transcript.trim() : "";
    if (transcript.length < 20 || transcript.length > 200_000) throw new ApiError(400, "INVALID_TRANSCRIPT", "회의 원문은 20자 이상 20만자 이하로 입력해 주세요.");
    const meetingDate = typeof body.meetingDate === "string" ? body.meetingDate : undefined;
    const business = typeof body.business === "string" ? teamBusiness(body.business)?.label : undefined;
    // 지난 미결 (2026-12-17): the AI proposes 해결 · 업무로 · 다음 회의로 for each; at most the 100 a meeting holds.
    const carried = (Array.isArray(body.carried) ? body.carried : []).flatMap(item => {
      const row = item && typeof item === "object" ? item as { id?: unknown; text?: unknown; context?: unknown; decided?: unknown } : {};
      return typeof row.id === "string" && typeof row.text === "string" && row.text.trim() ? [{ id: row.id.slice(0, 64), text: row.text.trim().slice(0, 500), context: typeof row.context === "string" ? row.context.slice(0, 400) : "", decided: row.decided === true }] : [];
    }).slice(0, 100);
    // Recent decisions and tasks this person can see: an answer given outside today's talk still closes a 미결 (2026-12-22).
    const background = carried.length && Array.isArray(body.background) ? body.background.filter((line): line is string => typeof line === "string").slice(0, 120).map(line => line.slice(0, 200)) : [];
    // Names let the AI fill an assignee only with someone who actually works here.
    const service = createServiceSupabase();
    const [{ data: people }, terms] = await Promise.all([
      service.from("os_profiles").select("display_name").eq("is_active", true).eq("member_kind", "staff").limit(100),
      loadMeetingTerms(service).catch(() => []),
    ]);
    return NextResponse.json(await summarizeMeetingText(transcript, meetingDate, { business, people: (people ?? []).map(row => String(row.display_name ?? "")).filter(Boolean), terms, carried, background, strict: true }));
  } catch (error) { return apiErrorResponse(error); }
}
