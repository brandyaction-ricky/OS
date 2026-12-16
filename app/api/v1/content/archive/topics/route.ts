import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { ApiError, apiErrorResponse, parseJson } from "@/lib/http";
import { safeSecretMatch } from "@/lib/server/auth";
import { archiveTopicsRunSchema, archiveTopicsUseSchema, listArchiveTopics, refreshAllArchiveTopics, refreshArchiveTopics, pickArchiveTopic } from "@/lib/server/archive-topics";
import { youtubeActor } from "@/lib/server/youtube-process";

// 아카이브에서 뽑은 주제 후보 (개발 요청 2026-12-15): the lists (GET), the daily run (GET with the cron secret, vercel.json), and
// 「지금 다시 뽑기」 · a picked candidate (POST).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;
const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  try {
    const expected = process.env.CRON_SECRET ?? "";
    const received = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
    if (expected && safeSecretMatch(received, expected)) return NextResponse.json(await refreshAllArchiveTopics(), { headers });
    await youtubeActor(request);
    return NextResponse.json(await listArchiveTopics(), { headers });
  } catch (error) { return apiErrorResponse(error); }
}

export async function POST(request: Request) {
  try {
    const actor = await youtubeActor(request);
    const body = await parseJson(request, 2_000) as Record<string, unknown>;
    if (body && "candidate" in body) return NextResponse.json(await pickArchiveTopic(actor, archiveTopicsUseSchema.parse(body)), { headers });
    return NextResponse.json(await refreshArchiveTopics(actor, archiveTopicsRunSchema.parse(body)), { headers });
  } catch (error) {
    if (error instanceof ZodError) return apiErrorResponse(new ApiError(400, "INVALID_ARCHIVE_TOPICS", error.issues[0]?.message ?? "요청을 확인해 주세요."));
    return apiErrorResponse(error);
  }
}
