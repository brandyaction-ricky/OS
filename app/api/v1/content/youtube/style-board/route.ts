import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { ApiError, apiErrorResponse, parseJson } from "@/lib/http";
import { youtubeActor } from "@/lib/server/youtube-process";
import { applyWebFix, decideProposal, fixLogSchema, fixPreviewSchema, kitSaveSchema, logFix, previewFix, previewWebFix, proposalSchema, readStyleBoard, saveKit, webFixApplySchema, webFixPreviewSchema, webFixState } from "@/lib/server/channel-style-board";
import { z } from "zod";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "cache-control": "private, no-store" };

/** 채널 스타일 보드 (설계 v0.1 1단계): the 창고 and each channel's bundles. */
export async function GET(request: Request) {
  try {
    return NextResponse.json(await readStyleBoard(await youtubeActor(request)), { headers });
  } catch (error) { return apiErrorResponse(error); }
}

/** 묶음 저장 (초안) · 확정 (대표). */
export async function PUT(request: Request) {
  try {
    const actor = await youtubeActor(request);
    const saved = await saveKit(actor, kitSaveSchema.parse(await parseJson(request, 40_000)));
    return NextResponse.json({ ...await readStyleBoard(actor), kit: saved.kit }, { headers });
  } catch (error) {
    if (error instanceof ZodError) return apiErrorResponse(new ApiError(400, "KIT_INVALID", "묶음을 확인해 주세요. 부품은 40개, 메모는 120자까지예요."));
    return apiErrorResponse(error);
  }
}

/** 말로 고치기 (preview · log) and 같은 지적 두 번 제안의 승인 (proposal). */
export async function POST(request: Request) {
  try {
    const actor = await youtubeActor(request);
    const body = await parseJson(request, 20_000) as { action?: string };
    const { action, ...rest } = body;
    if (action === "preview") return NextResponse.json(await previewFix(actor, fixPreviewSchema.parse(rest)), { headers });
    if (action === "log") return NextResponse.json(await logFix(actor, fixLogSchema.parse(rest)), { headers });
    // 숏폼 포맷 값: what a web short's 고치기 panel shows, its words as values, and the values kept (this video · the channel's format bundle)
    if (action === "web-state") return NextResponse.json(await webFixState(actor, z.object({ runId: z.string().uuid() }).strict().parse(rest).runId), { headers });
    if (action === "web-preview") return NextResponse.json(await previewWebFix(actor, webFixPreviewSchema.parse(rest)), { headers });
    if (action === "web-apply") return NextResponse.json(await applyWebFix(actor, webFixApplySchema.parse(rest)), { headers });
    if (action === "proposal") { await decideProposal(actor, proposalSchema.parse(rest)); return NextResponse.json(await readStyleBoard(actor), { headers }); }
    throw new ApiError(400, "STYLE_BOARD_ACTION", "할 일을 확인해 주세요.");
  } catch (error) {
    if (error instanceof ZodError) return apiErrorResponse(new ApiError(400, "STYLE_BOARD_INVALID", "보낸 내용을 확인해 주세요."));
    return apiErrorResponse(error);
  }
}
