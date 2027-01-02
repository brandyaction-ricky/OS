import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, apiErrorResponse, parseJson } from "@/lib/http";
import { authenticateRequest } from "@/lib/server/auth";
import { assertSameOrigin, assertHumanOwner, getPersonalRecord } from "@/lib/server/content-automation-v07";
import { getSlot, changeSlot, command } from "@/lib/server/kkachi-schedule";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
async function handle(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const write = req.method === "POST";
    if (write) assertSameOrigin(req);
    const actor = await authenticateRequest(req, { verifySession: true });
    if (assertHumanOwner(actor) !== process.env.KKACHI_OWNER_ID)
      throw new ApiError(403, "KKACHI_OWNER_REQUIRED", "본인만 확인할 수 있어요.");
    const id = z
      .string()
      .uuid()
      .safeParse((await ctx.params).id);
    if (!id.success) throw new ApiError(404, "KKACHI_NOT_FOUND", "원고를 찾지 못했어요.");
    const item = await getPersonalRecord(actor, id.data, "content_publish");
    const result = write
      ? await changeSlot(item, command.parse(await parseJson(req, 2000)))
      : await getSlot(item);
    return NextResponse.json(result, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    return apiErrorResponse(
      e instanceof z.ZodError
        ? new ApiError(422, "KKACHI_INVALID", "발행 시각과 원고를 다시 확인해 주세요.")
        : e,
    );
  }
}
export const GET = handle;
export const POST = handle;
