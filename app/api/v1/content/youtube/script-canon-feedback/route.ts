import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { ApiError, apiErrorResponse, parseJson } from "@/lib/http";
import { youtubeActor } from "@/lib/server/youtube-process";
import { proposeScriptFeedback, scriptFeedbackSchema, scriptFeedbackTargets } from "@/lib/server/script-canon-feedback";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "cache-control": "private, no-store" };

/** 원고 피드백 → 정본 (대표 2026-12-07): the 정본 a feedback may go to (GET) and the 정본 검토 proposal that adds it (POST). */
export async function GET(request: Request) {
  try {
    await youtubeActor(request);
    return NextResponse.json({ targets: await scriptFeedbackTargets() }, { headers });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await youtubeActor(request);
    return NextResponse.json(await proposeScriptFeedback(actor, scriptFeedbackSchema.parse(await parseJson(request, 10_000))), { status: 201, headers });
  } catch (error) {
    if (error instanceof ZodError) return apiErrorResponse(new ApiError(400, "FEEDBACK_INPUT_INVALID", "정본과 넣을 규칙(2~600자)을 확인해 주세요."));
    return apiErrorResponse(error);
  }
}
