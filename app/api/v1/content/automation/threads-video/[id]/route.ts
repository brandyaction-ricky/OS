import { NextResponse } from "next/server";
import { z, ZodError } from "zod";
import { ApiError, apiErrorResponse, parseJson } from "@/lib/http";
import { authenticateRequest } from "@/lib/server/auth";
import { getPersonalRecord, assertSameOrigin } from "@/lib/server/content-automation-v07";
import { videoCommand } from "@/lib/threads-video";
import { changeVideo, videoPreview } from "@/lib/server/threads-video";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
async function requestVideo(req: Request, ctx: Context) {
  try {
    const write = req.method === "POST";
    if (write) assertSameOrigin(req);
    const actor = await authenticateRequest(req, { verifySession: true });
    const item = await getPersonalRecord(
      actor,
      z
        .string()
        .uuid()
        .parse((await ctx.params).id),
      "content_publish",
    );
    const result = write
      ? await changeVideo(item, videoCommand.parse(await parseJson(req, 400000)))
      : await videoPreview(item);
    return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    return apiErrorResponse(
      e instanceof ZodError ? new ApiError(422, "VIDEO_INPUT", "출처 주소와 영상 구간, 자막을 확인해 주세요.") : e,
    );
  }
}
export const GET = requestVideo;
export const POST = requestVideo;
