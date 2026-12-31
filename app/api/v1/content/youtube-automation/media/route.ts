import { DIAGRAM_TYPES } from "@/lib/shortform-diagram-catalog";
import { after, NextResponse } from "next/server";
import { imageMacActions, imageMacWork, isImageMacAction } from "@/lib/server/image-mac-render";
import { z, ZodError } from "zod";
import { ApiError, apiErrorResponse, parseJson } from "@/lib/http";
import { safeSecretMatch } from "@/lib/server/auth";
import { buildYoutubeRenderBrief, claimYoutubeRender, completeYoutubeRender, failYoutubeRender } from "@/lib/server/youtube-render-run";
import { MYIN_VOICE_PARTS, myinPatchedSchema, myinRunReplaced, claimMyinTakes, completeMyinTakes, failMyinTakes, myinTakeFile, myinTakesUpload, claimMyinBreath, claimMyinClips, claimMyinCta, claimMyinFinal, claimMyinPrep, claimMyinWords, completeMyinBreath, completeMyinClips, completeMyinCta, completeMyinFinal, completeMyinPrep, myinSupersededFolders, completeMyinVoiceBackfill, completeMyinWords, failMyinPrep, failMyinStage, failMyinWords, claimMyinRedraw, completeMyinRedraw, failMyinRedraw, redrawResultSchema, myinStillsUpload, myinVoiceBackfill, stillFiles, stills } from "@/lib/server/myin-run";
import { RENDER_PC_NAME, renderPcSignalSchema, saveRenderPcSignal } from "@/lib/server/youtube-render-pc";
import { assetsReadySchema, assetsUploadSchema, assetsUploadUrls, engineReadySchema, engineUploadSchema, engineUploadUrls, saveAssetsManifest, saveEngineManifest } from "@/lib/server/render-engine";
import { canUseYoutubeAutomationPilot } from "@/lib/youtube-automation-gate";
import { claimShortformRender,shortformVoice,completeShortformRender,failShortformRender } from "@/lib/server/shortform-render";
import { claimNewsClips, completeNewsClips, failNewsClips, newsClipsCompleteSchema, newsClipsFailSchema } from "@/lib/server/youtube-news-clips";
import { claimShortRefs, completeShortRefs, failShortRefs, shortRefsCompleteSchema, shortRefsFailSchema } from "@/lib/server/youtube-process-short-refs";
import { claimSay, completeSay, failSay, sayWorkerSchemas } from "@/lib/server/myin-say";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// 180 s for the render PC's own calls; 800 so the 화면 자동 검사 that a finished preparation starts (after the response) can finish.
export const maxDuration = 800;

const lease = { renderId: z.string().uuid(), lease: z.string().uuid() };
// 렌더 PC 여러 대 (2026-11-08): the PC's name, so a video stays with the PC that holds its work folder.
const pc = z.string().regex(RENDER_PC_NAME).optional();
/** What the renderer's check caught, or the last line its program said, with a failure (2026-12-29). */
const stopLines = z.array(z.string().max(300)).max(20).optional();
const inputSchema = z.discriminatedUnion("action", [
  ...imageMacActions,
  z.object({action:z.literal("shorts_claim"),layoutVersion:z.union([z.literal(2),z.literal(3),z.literal(4),z.literal(5),z.literal(6),z.literal(7),z.literal(8)]),renderId:z.string().uuid().optional(),diagramTypes:z.array(z.enum(DIAGRAM_TYPES)).max(70).optional()}).strict(),
  z.object({action:z.literal("shorts_voice"),...lease,index:z.number().int().min(0).max(19)}).strict(),
  z.object({action:z.literal("shorts_complete"),...lease,bytes:z.number().int().positive().max(50_000_000),
    sha256:z.string().regex(/^[a-f0-9]{64}$/),duration:z.number().positive().max(61)}).strict(),
  z.object({action:z.literal("shorts_fail"),...lease,code:z.string().max(80)}).strict(),
  z.object({ action: z.literal("claim"), voiceRunId: z.string().uuid().optional() }).strict(),
  z.object({ action: z.literal("brief"), ...lease, segmentDurations: z.array(z.number().positive().max(3_600)).min(1).max(80), durationSeconds: z.number().positive().max(14_400) }).strict(),
  z.object({ action: z.literal("complete"), ...lease, videoBytes: z.number().int().positive(), videoSha256: z.string().regex(/^[a-f0-9]{64}$/) }).strict(),
  z.object({ action: z.literal("fail"), ...lease, code: z.string().max(80) }).strict(),
  // 마이인 v13 stage 1: breath commas for Fish (로건 호흡·타이밍), then voice post-processing, words.json and subtitles on the render PC.
  engineUploadSchema, engineReadySchema, assetsUploadSchema, assetsReadySchema,
  z.object({ action: z.literal("myin_breath_claim") }).strict(),
  z.object({ action: z.literal("myin_breath_complete"), runId: z.string().uuid(), lease: z.string().uuid(),
    breaths: z.array(z.object({ index: z.number().int().min(0).max(149), after: z.array(z.number().int().min(0).max(400)).max(80) }).strict()).max(150) }).strict(),
  z.object({ action: z.literal("myin_claim"), s3: z.literal(true).optional(), short: z.literal(true).optional(), broll: z.literal(true).optional(), basic: z.literal(true).optional(), r16: z.literal(true).optional(), screen: z.literal(true).optional(), pc }).strict(),
  z.object({ action: z.literal("myin_complete"), runId: z.string().uuid(), lease: z.string().uuid(),
    voice: z.object({ parts: z.number().int().min(1).max(MYIN_VOICE_PARTS), bytes: z.number().int().positive(), sha256: z.string().regex(/^[a-f0-9]{64}$/) }).strict().optional(),
    preview: z.object({ bytes: z.number().int().positive() }).strict().optional(), patched: myinPatchedSchema.optional() }).strict(),
  z.object({ action: z.literal("myin_fail"), runId: z.string().uuid(), lease: z.string().uuid(), code: z.string().max(80), lines: stopLines }).strict(),
  // 지난 영상 음성 (2026-10-28): stage-1 voice.wav for runs made before the render PC kept it in the OS (tools/myin-voice-backfill.mjs).
  z.object({ action: z.literal("myin_voice_backfill"), runId: z.string().uuid().optional() }).strict(),
  z.object({ action: z.literal("myin_voice_backfill_complete"), runId: z.string().uuid(), parts: z.number().int().min(1).max(MYIN_VOICE_PARTS),
    bytes: z.number().int().positive(), sha256: z.string().regex(/^[a-f0-9]{64}$/) }).strict(),
  // Stage 3: approved photos and music, CTA voice, Logan's preview check.
  // 내 컴퓨터로 ④ (2026-11-03): the 구독 대사 lines a member's own computer cannot make.
  z.object({ action: z.literal("myin_cta_claim"), short: z.literal(true).optional(), pc }).strict(),
  z.object({ action: z.literal("myin_cta_complete"), runId: z.string().uuid(), lease: z.string().uuid() }).strict(),
  z.object({ action: z.literal("myin_prep_claim"), music: z.literal(true).optional(), short: z.literal(true).optional(), broll: z.literal(true).optional(), basic: z.literal(true).optional(), r16: z.literal(true).optional(), screen: z.literal(true).optional(), inserts: z.literal(true).optional(), pc }).strict(),
  z.object({ action: z.literal("myin_prep_complete"), runId: z.string().uuid(), lease: z.string().uuid() }).strict(),
  z.object({ action: z.literal("myin_prep_fail"), runId: z.string().uuid(), lease: z.string().uuid(), code: z.string().max(80), lines: stopLines }).strict(),
  // 바뀐 장면만 다시 그리기 (직원 요청 11-13): the ③ sheets again after a 장면 수정안, on the PC holding the video's folder.
  z.object({ action: z.literal("myin_redraw_claim"), short: z.literal(true).optional(), broll: z.literal(true).optional(), basic: z.literal(true).optional(), r16: z.literal(true).optional(), screen: z.literal(true).optional(), inserts: z.literal(true).optional(), pc }).strict(),
  z.object({ action: z.literal("myin_redraw_complete"), runId: z.string().uuid(), lease: z.string().uuid(), ...redrawResultSchema }).strict(),
  z.object({ action: z.literal("myin_redraw_fail"), runId: z.string().uuid(), lease: z.string().uuid(), code: z.string().max(80) }).strict(),
  // 테이크 고르기 (요청 2번, 2026-11-17): the render PC that made a voice puts one sentence's takes up to listen to.
  z.object({ action: z.literal("myin_takes_claim"), pc }).strict(),
  z.object({ action: z.literal("myin_takes_upload"), runId: z.string().uuid(), lease: z.string().uuid(), files: z.array(myinTakeFile).min(1).max(12) }).strict(),
  z.object({ action: z.literal("myin_takes_complete"), runId: z.string().uuid(), lease: z.string().uuid(),
    takes: z.array(z.object({ name: z.string().regex(/^p\d{2}_s\d{2}_\d{1,3}_t\.wav$/), file: myinTakeFile, current: z.boolean() }).strict()).min(1).max(12) }).strict(),
  z.object({ action: z.literal("myin_takes_fail"), runId: z.string().uuid(), lease: z.string().uuid(), code: z.string().max(80) }).strict(),
  // Stage 4: Logan's clips, then the full render, mix and handouts.
  // stills: this worker's engine draws a longform's scene pictures (장면 그림 v0, 2026-11-09) in place of the clips.
  z.object({ action: z.literal("myin_clips_claim"), short: z.literal(true).optional(), broll: z.literal(true).optional(), basic: z.literal(true).optional(), r16: z.literal(true).optional(), screen: z.literal(true).optional(), inserts: z.literal(true).optional(), pc, stills: z.literal(true).optional() }).strict(),
  z.object({ action: z.literal("myin_stills_upload"), runId: z.string().uuid(), lease: z.string().uuid(), files: stillFiles }).strict(),
  // One clip per metaphor scene plus the opening; a storyboard has at most 200 scenes, and stage diagrams make most of them metaphors.
  z.object({ action: z.literal("myin_clips_complete"), runId: z.string().uuid(), lease: z.string().uuid(), names: z.array(z.string().max(40)).max(201).optional(), stills }).strict(),
  z.object({ action: z.literal("myin_superseded"), have: z.array(z.string().uuid()).max(200) }).strict(),
  z.object({ action: z.literal("myin_final_claim"), music: z.literal(true).optional(), short: z.literal(true).optional(), broll: z.literal(true).optional(), basic: z.literal(true).optional(), r16: z.literal(true).optional(), screen: z.literal(true).optional(), inserts: z.literal(true).optional(), pc }).strict(),
  z.object({ action: z.literal("myin_final_complete"), runId: z.string().uuid(), lease: z.string().uuid(), bytes: z.number().int().positive(),
    durationSeconds: z.number().positive().max(14_400), lufs: z.number().min(-70).max(0), peak: z.number().min(-70).max(6), sizes: z.boolean().optional() }).strict(),
  z.object({ action: z.literal("myin_stage_fail"), runId: z.string().uuid(), lease: z.string().uuid(), code: z.string().max(80), lines: stopLines }).strict(),
  // 숏폼 레퍼런스 받기 (2026-10-28): thumbnails, the first three seconds and the words of the 대본 step's references.
  z.object({ action: z.literal("short_refs_claim") }).strict(), shortRefsCompleteSchema, shortRefsFailSchema,
  // 클립 원문 대조 (2026-12-24): what is said in each confirmed part of a 최신정보형 원고's clips.
  z.object({ action: z.literal("news_clips_claim") }).strict(), newsClipsCompleteSchema, newsClipsFailSchema,
  // 문장 테이크 (영상 편집기, 로건 개발 문서 v3 7.2-1): sentences read again in a video's own voice for the editor.
  ...sayWorkerSchemas,
  renderPcSignalSchema,
]);

/** The media worker (Mac during development, Vercel Sandbox later) holds only this dedicated secret. */
export async function POST(request: Request) {
  try {
    if (!canUseYoutubeAutomationPilot(process.env)) throw new ApiError(404, "AUTOMATION_PILOT_DISABLED", "영상 자동화 파일럿이 아직 연결되지 않았습니다.");
    const expected = process.env.YOUTUBE_MEDIA_WORKER_SECRET ?? "";
    const received = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
    if (expected.length < 32 || !safeSecretMatch(received, expected)) throw new ApiError(401, "INVALID_WORKER_SECRET", "미디어 워커 인증에 실패했습니다.");
    // A 레퍼런스 받기 result carries up to ten transcripts.
    const input = inputSchema.parse(await parseJson(request, 120_000));
    // 생산성 3번 (2026-12-07): a heartbeat also hands storyboards no AI took in 10 minutes to the company GPT, after it is answered.
    if (input.action === "heartbeat") after(() => import("@/lib/server/youtube-ai-jobs").then((jobs) => jobs.handOffStaleStoryboards()).then(() => undefined, (error) => console.error(`storyboard handoff failed: ${error instanceof Error ? error.message : error}`)));
    const result = isImageMacAction(input) ? await imageMacWork({target:"render-pc"},input)
      // stopRun: the render PC is working on a run a newer one replaced or a person cancelled; it stops it (and the run stops as stale).
      : input.action === "heartbeat" ? { ...await saveRenderPcSignal(input), ...(input.job?.runId && await myinRunReplaced(input.job.runId, input.cancels) ? { stopRun: input.job.runId } : {}) }
      : input.action === "engine_upload" ? await engineUploadUrls(input)
      : input.action === "engine_ready" ? await saveEngineManifest(input)
      : input.action === "assets_upload" ? await assetsUploadUrls(input)
      : input.action === "assets_ready" ? await saveAssetsManifest(input)
      : input.action === "shorts_claim" ? await claimShortformRender(undefined, input.layoutVersion,input.diagramTypes,input.renderId)
      : input.action === "shorts_voice" ? await shortformVoice(input)
      : input.action === "shorts_complete" ? await completeShortformRender(input)
      : input.action === "shorts_fail" ? await failShortformRender(input)
      : input.action === "claim" ? await claimYoutubeRender(undefined, input.voiceRunId)
      : input.action === "brief" ? await buildYoutubeRenderBrief(input)
      : input.action === "complete" ? await completeYoutubeRender(input)
      : input.action === "myin_breath_claim" ? await claimMyinBreath()
      : input.action === "myin_breath_complete" ? await completeMyinBreath(input)
      : input.action === "myin_claim" ? await claimMyinWords(undefined, Boolean(input.short), input.pc, undefined, Boolean(input.broll), Boolean(input.basic), Boolean(input.r16), Boolean(input.screen), Boolean(input.s3))
      : input.action === "myin_complete" ? await completeMyinWords(input)
      : input.action === "myin_fail" ? await failMyinWords(input)
      : input.action === "myin_voice_backfill" ? await myinVoiceBackfill(input)
      : input.action === "myin_voice_backfill_complete" ? await completeMyinVoiceBackfill(input)
      : input.action === "myin_cta_claim" ? await claimMyinCta(undefined, Boolean(input.short), input.pc)
      : input.action === "myin_cta_complete" ? await completeMyinCta(input)
      : input.action === "myin_prep_claim" ? await claimMyinPrep(undefined, undefined, Boolean(input.short), input.pc, Boolean(input.broll), Boolean(input.basic), Boolean(input.r16), Boolean(input.screen), Boolean(input.music), Boolean(input.inserts))
      : input.action === "myin_prep_complete" ? await completeMyinPrep(input)
      : input.action === "myin_prep_fail" ? await failMyinPrep(input)
      : input.action === "myin_redraw_claim" ? await claimMyinRedraw(undefined, undefined, Boolean(input.short), input.pc, Boolean(input.broll), Boolean(input.basic), Boolean(input.r16), Boolean(input.screen), Boolean(input.inserts))
      : input.action === "myin_redraw_complete" ? await completeMyinRedraw(input)
      : input.action === "myin_redraw_fail" ? await failMyinRedraw(input)
      : input.action === "myin_takes_claim" ? await claimMyinTakes(undefined, input.pc)
      : input.action === "myin_takes_upload" ? await myinTakesUpload(input)
      : input.action === "myin_takes_complete" ? await completeMyinTakes(input)
      : input.action === "myin_takes_fail" ? await failMyinTakes(input)
      : input.action === "myin_clips_claim" ? await claimMyinClips(undefined, undefined, Boolean(input.short), input.pc, Boolean(input.stills), Boolean(input.broll), Boolean(input.basic), Boolean(input.r16), Boolean(input.screen), Boolean(input.inserts))
      : input.action === "myin_stills_upload" ? await myinStillsUpload(input)
      : input.action === "myin_clips_complete" ? await completeMyinClips(input)
      : input.action === "myin_final_claim" ? await claimMyinFinal(undefined, Boolean(input.short), undefined, input.pc, Boolean(input.broll), Boolean(input.basic), Boolean(input.r16), Boolean(input.screen), Boolean(input.inserts), Boolean(input.music))
      : input.action === "myin_final_complete" ? await completeMyinFinal(input)
      : input.action === "myin_superseded" ? await myinSupersededFolders(input.have)
      : input.action === "myin_stage_fail" ? await failMyinStage(input)
      : input.action === "short_refs_claim" ? await claimShortRefs()
      : input.action === "short_refs_complete" ? await completeShortRefs(input)
      : input.action === "short_refs_fail" ? await failShortRefs(input)
      : input.action === "news_clips_claim" ? await claimNewsClips()
      : input.action === "news_clips_complete" ? await completeNewsClips(input)
      : input.action === "news_clips_fail" ? await failNewsClips(input)
      : input.action === "myin_say_claim" ? await claimSay()
      : input.action === "myin_say_complete" ? await completeSay(input)
      : input.action === "myin_say_fail" ? await failSay(input)
      : await failYoutubeRender(input);
    return NextResponse.json(result, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (error instanceof ZodError) return apiErrorResponse(new ApiError(400, "INVALID_WORKER_INPUT", "미디어 워커 요청을 확인해 주세요."));
    return apiErrorResponse(error);
  }
}
