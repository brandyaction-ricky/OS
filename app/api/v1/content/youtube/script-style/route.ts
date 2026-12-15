import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/http";
import { youtubeActor } from "@/lib/server/youtube-process";
import { styleRulesText } from "@/lib/server/youtube-script-canon";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 원고 말투 기계 검사 규칙 (대표 2026-12-15): the 구성안 screen checks the 낭독 lines as they are typed, by the same document the OS gate reads. */
export async function GET(request: Request) {
  try {
    await youtubeActor(request);
    return NextResponse.json({ rules: await styleRulesText() }, { headers: { "cache-control": "private, no-store" } });
  } catch (error) { return apiErrorResponse(error); }
}
