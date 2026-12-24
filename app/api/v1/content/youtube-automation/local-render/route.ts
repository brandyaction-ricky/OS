import { NextResponse } from "next/server";
import { imageMacActions, imageMacWork, isImageMacAction } from "@/lib/server/image-mac-render";
import { z, ZodError } from "zod";
import { ApiError, apiErrorResponse, parseJson } from "@/lib/http";
import { authenticateRequest } from "@/lib/server/auth";
import { MYIN_VOICE_PARTS, claimMyinClips, claimMyinFinal, claimMyinPrep, claimMyinRedraw, claimMyinWords, completeMyinWords, failMyinWords, completeMyinClips, completeMyinFinal, completeMyinPrep, completeMyinRedraw, failMyinPrep, failMyinRedraw, failMyinStage, myinStillsUpload, redrawResultSchema, stillFiles, stills } from "@/lib/server/myin-run";
import { assertLocalEngine, renderPcEngine, renderPcSignalSchema, saveLocalRenderSignal } from "@/lib/server/youtube-render-pc";
import { currentEngineDownload } from "@/lib/server/render-engine";
import { canUseYoutubeAutomationPilot } from "@/lib/youtube-automation-gate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// A staff PC's calls are short; 800 so the 화면 자동 검사 that a finished preparation starts (after the response) can finish.
export const maxDuration = 800;

const lease = { runId: z.string().uuid(), lease: z.string().uuid() };
const engine = z.string().regex(/^[a-f0-9]{16,64}$/);
const inputSchema = z.discriminatedUnion("action", [
  ...imageMacActions,
  renderPcSignalSchema,
  // The installer asks which engine the render PC runs and where its bundle is.
  z.object({ action: z.literal("engine"), split: z.literal(true).optional() }).strict(),
  z.object({ action: z.literal("myin_prep_claim"), engine, music: z.literal(true).optional() }).strict(),
  z.object({ action: z.literal("myin_prep_complete"), ...lease }).strict(),
  z.object({ action: z.literal("myin_prep_fail"), ...lease, code: z.string().max(80) }).strict(),
  // 바뀐 장면만 다시 그리기 (직원 요청 11-13): the sheets of a video this computer made ③ for.
  z.object({ action: z.literal("myin_redraw_claim"), engine }).strict(),
  z.object({ action: z.literal("myin_redraw_complete"), ...lease, ...redrawResultSchema }).strict(),
  z.object({ action: z.literal("myin_redraw_fail"), ...lease, code: z.string().max(80) }).strict(),
  z.object({ action: z.literal("myin_clips_claim"), engine, stills: z.literal(true).optional() }).strict(),
  z.object({ action: z.literal("myin_stills_upload"), ...lease, files: stillFiles }).strict(),
  z.object({ action: z.literal("myin_clips_complete"), ...lease, names: z.array(z.string().max(40)).max(201).optional(), stills }).strict(),
  // ④ on this computer (2026-11-03): the full video, from the folder its own preparation filled.
  z.object({ action: z.literal("myin_final_claim"), engine }).strict(),
  z.object({ action: z.literal("myin_final_complete"), ...lease, bytes: z.number().int().positive(), durationSeconds: z.number().positive().max(14_400),
    lufs: z.number().min(-70).max(0), peak: z.number().min(-70).max(6), sizes: z.boolean().optional() }).strict(),
  z.object({ action: z.literal("myin_stage_fail"), ...lease, code: z.string().max(80) }).strict(),
  // 음성도 내 컴퓨터에서 (로건 요청 11-16): stage 1 of a video its member gave to this computer — the render PC's own actions and results.
  z.object({ action: z.literal("myin_claim"), engine }).strict(),
  z.object({ action: z.literal("myin_complete"), ...lease,
    voice: z.object({ parts: z.number().int().min(1).max(MYIN_VOICE_PARTS), bytes: z.number().int().positive(), sha256: z.string().regex(/^[a-f0-9]{64}$/) }).strict().optional(),
    preview: z.object({ bytes: z.number().int().positive() }).strict().optional() }).strict(),
  z.object({ action: z.literal("myin_fail"), ...lease, code: z.string().max(80) }).strict(),
]);

/**
 * 내 컴퓨터로 시안 (owner decision 2026-10-27): a member's own Mac runs the render PC's worker with --local and their
 * 「내 컴퓨터 렌더」 key (never the render PC's secret). It only ever gets the steps that member sent to their own computer — the ③
 * drafts and, from 2026-11-03, ④ with the full video — and only while its engine fingerprint equals the render PC's.
 */
export async function POST(request: Request) {
  try {
    if (!canUseYoutubeAutomationPilot(process.env)) throw new ApiError(404, "AUTOMATION_PILOT_DISABLED", "영상 자동화 파일럿이 아직 연결되지 않았습니다.");
    const actor = await authenticateRequest(request, { allowAgent: true, requiredAgentScope: "records.write" });
    if (actor.type !== "agent") throw new ApiError(403, "LOCAL_RENDER_KEY_REQUIRED", "「내 컴퓨터 연결」 키로만 쓸 수 있어요.");
    const input = inputSchema.parse(await parseJson(request, 32_000));
    if (input.action === "myin_prep_claim" || input.action === "myin_clips_claim" || input.action === "myin_final_claim" || input.action === "myin_redraw_claim" || input.action === "myin_claim") await assertLocalEngine(input.engine);
    const result = isImageMacAction(input) ? await imageMacWork({target:"local",ownerId:actor.ownerId},input)
      : input.action === "heartbeat" ? await saveLocalRenderSignal(actor.ownerId, input)
      : input.action === "engine" ? await currentEngineDownload(await renderPcEngine(), Boolean(input.split))
      : input.action === "myin_prep_claim" ? await claimMyinPrep(undefined, actor.ownerId, false, undefined, false, false, false, false, Boolean(input.music))
      : input.action === "myin_prep_complete" ? await completeMyinPrep(input)
      : input.action === "myin_prep_fail" ? await failMyinPrep(input)
      : input.action === "myin_redraw_claim" ? await claimMyinRedraw(undefined, actor.ownerId)
      : input.action === "myin_redraw_complete" ? await completeMyinRedraw(input)
      : input.action === "myin_redraw_fail" ? await failMyinRedraw(input)
      : input.action === "myin_clips_claim" ? await claimMyinClips(undefined, actor.ownerId, false, undefined, Boolean(input.stills))
      : input.action === "myin_stills_upload" ? await myinStillsUpload(input)
      : input.action === "myin_clips_complete" ? await completeMyinClips(input)
      : input.action === "myin_final_claim" ? await claimMyinFinal(undefined, false, actor.ownerId)
      : input.action === "myin_final_complete" ? await completeMyinFinal(input)
      : input.action === "myin_claim" ? await claimMyinWords(undefined, false, undefined, actor.ownerId)
      : input.action === "myin_complete" ? await completeMyinWords(input)
      : input.action === "myin_fail" ? await failMyinWords(input)
      : await failMyinStage(input);
    return NextResponse.json(result, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (error instanceof ZodError) return apiErrorResponse(new ApiError(400, "INVALID_LOCAL_RENDER_REQUEST", "내 컴퓨터 작업 요청을 확인해 주세요."));
    return apiErrorResponse(error);
  }
}
