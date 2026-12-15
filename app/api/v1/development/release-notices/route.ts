import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, apiErrorResponse } from "@/lib/http";
import { authenticateRequest } from "@/lib/server/auth";
import { readReleaseNotices } from "@/lib/server/release-notices";

export async function GET(request: Request) {
  try {
    const actor = await authenticateRequest(request);
    if (actor.role !== "admin") throw new ApiError(403, "ADMIN_ONLY", "관리자만 발송 상태를 확인할 수 있습니다.");
    const project = new URL(request.url).searchParams.get("project");
    if (project !== null && !z.string().uuid().safeParse(project).success) {
      throw new ApiError(400, "INVALID_PROJECT", "프로젝트를 확인해 주세요.");
    }
    const result = await readReleaseNotices(actor.supabase, project ?? undefined);
    return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
