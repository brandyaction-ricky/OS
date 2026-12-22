import { NextResponse } from "next/server";
import { ApiError, apiErrorResponse, parseJson } from "@/lib/http";
import { safeSecretMatch } from "@/lib/server/auth";
import { confirmEduQuestion, eduQuestionCheckSchema, eduQuestionStatus, importEduQuestions, runDailyEduQuestions } from "@/lib/server/edu-questions";
import { youtubeActor } from "@/lib/server/youtube-process";

// 교육 질문답변 (개발 요청 2026-12-22): how the last import went (GET), the daily run (GET with the cron secret, vercel.json),
// 「지금 가져오기」 (POST {}) and 「확인했어요」 on a document whose names were covered (POST { checked }).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;
const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  try {
    const expected = process.env.CRON_SECRET ?? "";
    const received = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
    if (expected && safeSecretMatch(received, expected)) return NextResponse.json(await runDailyEduQuestions(), { headers });
    await youtubeActor(request);
    return NextResponse.json(await eduQuestionStatus(), { headers });
  } catch (error) { return apiErrorResponse(error); }
}

export async function POST(request: Request) {
  try {
    const actor = await youtubeActor(request);
    if (actor.type !== "user") throw new ApiError(403, "EDU_QUESTIONS_PERSON_ONLY", "사람이 화면에서 눌러야 해요.");
    const body = await parseJson(request, 500) as Record<string, unknown>;
    if (body && "checked" in body) {
      const input = eduQuestionCheckSchema.safeParse(body);
      if (!input.success) throw new ApiError(400, "INVALID_EDU_QUESTION", "확인할 문서를 다시 골라 주세요.");
      return NextResponse.json(await confirmEduQuestion(actor, input.data.checked), { headers });
    }
    await importEduQuestions(actor.ownerId);
    return NextResponse.json(await eduQuestionStatus(), { headers });
  } catch (error) { return apiErrorResponse(error); }
}
