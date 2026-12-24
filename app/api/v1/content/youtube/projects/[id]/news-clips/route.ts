import { NextResponse } from "next/server";
import { z, ZodError } from "zod";
import { ApiError, apiErrorResponse, parseJson } from "@/lib/http";
import { changeNewsClip, newsClipActionSchema, readNewsClips } from "@/lib/server/youtube-news-clips";
import { youtubeActor } from "@/lib/server/youtube-process";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "cache-control": "private, no-store" };
const id = async (params: Promise<{ id: string }>) => z.string().uuid().parse((await params).id);
const failed = (error: unknown) => apiErrorResponse(error instanceof ZodError ? new ApiError(400, "INVALID_NEWS_CLIP", "클립 확인 요청을 확인해 주세요.") : error);

/** 클립 준비: what was heard in each confirmed part of a 최신정보형 원고's clips. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try { return NextResponse.json(await readNewsClips(await youtubeActor(request), await id(params)), { headers }); } catch (error) { return failed(error); }
}
/** [확인] a clip's link and part, or 「들어서 확인함」 where the machine heard it wrong. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = await youtubeActor(request);
    return NextResponse.json(await changeNewsClip(actor, await id(params), newsClipActionSchema.parse(await parseJson(request, 20_000))), { headers });
  } catch (error) { return failed(error); }
}
