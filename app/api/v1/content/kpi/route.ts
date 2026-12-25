import { NextResponse } from "next/server";
import { ApiError, apiErrorResponse, parseJson } from "@/lib/http";
import { authenticateRequest } from "@/lib/server/auth";
import { changeKpi, kpiBoard } from "@/lib/server/content-kpi";
import type { KpiChange } from "@/lib/youtube-process/kpi";

// 채널 KPI: every employee reads it, 협업 담당자 do not; who may change what is decided by applyKpiChange.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try { return NextResponse.json(await kpiBoard(await authenticateRequest(request))); }
  catch (error) { return apiErrorResponse(error); }
}

export async function POST(request: Request) {
  try {
    const actor = await authenticateRequest(request), change = await parseJson(request, 20_000) as KpiChange;
    if (!change || typeof change !== "object" || typeof change.action !== "string") throw new ApiError(400, "CONTENT_KPI_INVALID", "무엇을 바꿀지 확인해 주세요.");
    return NextResponse.json(await changeKpi(actor, change));
  } catch (error) { return apiErrorResponse(error); }
}
