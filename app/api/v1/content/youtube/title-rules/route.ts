import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/http";
import { titleRuleText } from "@/lib/youtube-process/title-rules";
import { roleDoc } from "@/lib/server/canon-roles";
import { youtubeActor } from "@/lib/server/youtube-process";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 제목 금지 표현 (요청 2026-12-22): the 제목·썸네일 정본's own lines as they stand now, so a changed 정본 changes the notice at once. */
export async function GET(request: Request) {
  try {
    const actor = await youtubeActor(request);
    const doc = await roleDoc(actor.supabase, "youtube.packaging", true);
    return NextResponse.json({ document: { id: doc.id, title: doc.title, version: Number(doc.current_version) }, text: titleRuleText(doc.content_md ?? "") }, { headers: { "cache-control": "private, no-store" } });
  } catch (error) { return apiErrorResponse(error); }
}
