import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/http";
import { youtubeActor } from "@/lib/server/youtube-process";
import { scriptStepsText, styleRulesText } from "@/lib/server/youtube-script-canon";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 원고 말투 기계 검사 규칙 (대표 2026-12-15): the 구성안 screen checks the 낭독 lines as they are typed, by the same document the OS gate reads.
 * steps: 원고 쓰는 순서 지도, the 구성안 screen's 12-step bar. */
export async function GET(request: Request) {
  try {
    await youtubeActor(request);
    return NextResponse.json({ rules: await styleRulesText(), steps: await scriptStepsText() }, { headers: { "cache-control": "private, no-store" } });
  } catch (error) { return apiErrorResponse(error); }
}
