import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/http";
import { authenticateRequest } from "@/lib/server/auth";
import { prepareMeetingBrief } from "@/lib/server/meeting-prep";
import { flushMeetingTodos } from "@/lib/server/meeting-todo";
import { resolveMeetingBusiness } from "@/lib/meeting-business";
import { createServiceSupabase } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const actor = await authenticateRequest(request);
    const url = new URL(request.url);
    const brand = url.searchParams.get("brand")?.trim() || "";
    const team = url.searchParams.get("team")?.trim() || "";
    // Telegram 「할일」 left waiting for want of a meeting join the business's next one when its prep is opened.
    const business = brand ? resolveMeetingBusiness(brand) : null;
    if (business) await flushMeetingTodos(createServiceSupabase(), business.recordBrand).catch(cause => console.warn("[meeting-todo] flush", cause));
    return NextResponse.json(await prepareMeetingBrief(actor.supabase, { brand, team }));
  } catch (error) { return apiErrorResponse(error); }
}
