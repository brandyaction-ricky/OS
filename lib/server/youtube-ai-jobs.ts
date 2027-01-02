import { adCanonContext } from "./ad-canon-context";
import { createHash, randomUUID } from "node:crypto";
import { canUseYoutubeStaffScript } from "@/lib/youtube-automation-gate";
import { imageRecord, imageMeta, imageInputKey, imageJobPhase, imageJobInstructions, imageJobRequestSchema, importFormatRecommendations, renderTarget, imageError, importImageResults, prepareImageAsset, commitImageAsset } from "./image-creatives";
import { pastAdsForAi } from "@/lib/youtube-process/ad-results";
import { adHistory } from "./youtube-ad-results";
import { z } from "zod";
import { ApiError } from "@/lib/http";
import { notify } from "./youtube-process";
import { createServiceSupabase } from "@/lib/supabase/server";
import type { OsRecord } from "@/lib/record-types";
import type { RequestActor } from "./auth";
import { splitFishNarration } from "./fish-audio";
import { readYoutubeAutomationInput } from "./youtube-automation-input";
import { readPipeline } from "./content-pipeline";
import { productJobFacts } from "./production-canon";
import { assertScriptInputs, previousEpisode, previousMaterialsPart, saveScriptBundle, scriptBundleSchema, scriptInputKey, scriptJobCard, scriptCanonTrace } from "./youtube-script-job";
import { assertFinishedThumb, assertViewDocsOpen, assertViewpointInputs, isViewScript, saveViewpoint, scriptPurpose, viewCanonRefs, viewpointCard, viewpointInputKey, viewpointPurpose } from "./youtube-viewpoint";
import { scriptRevisionPart } from "@/lib/youtube-script-steps";
import { checkScenePlan, SCENE_PLAN_JSON_SCHEMA, scenePlanPrompt, youtubeSceneRuleRefs } from "./youtube-scenes";
import { checkPronunciation, pronunciationPrompt, PRONUNCIATION_JSON_SCHEMA } from "./youtube-voice-worker";
import { YOUTUBE_VISUAL_TEMPLATE_VERSION } from "@/lib/youtube-visual-template";
import { columnMaterials, myinRecyclePhotos, myinRunWithWords, pullingProject, saveMyinStoryboard, storyboardJson } from "./myin-run";
import { myinPhotoForQuery } from "./myin-photo-candidates";
import { NEXT_FALLBACK } from "@/lib/myin-front-back";
import { nextVideoCandidates, thumbOpeningPicture } from "./myin-front-back";
import { checkMyinStoryboardResult, checkShortStoryboardResult, checkWebShortResult, MYIN_CARD_DOCS, MYIN_CARD_REFERENCE_DOCS, myinStoryboardCard, myinStoryboardInputKey, SHORT_CARD_DOCS, shortStoryboardCard, WEB_SHORT_CARD_DOCS, webShortCard, recyclePhotoIssues, type FrontBack, type RecyclePhoto } from "./myin-storyboard-job";
import { myinCleanScript } from "@/lib/myin-script";
import { webShortSpoken } from "@/lib/web-short-storyboard";
import { DIAGRAM_CATALOG } from "@/lib/shortform-diagram-catalog";
import { diagramCatalogTypes } from "@/lib/diagram-catalog";
import { readDiagramCatalog } from "./diagram-catalog";
import { myinPartsCardSection } from "@/lib/myin-parts";
import { kitForCard } from "@/lib/youtube-process/channel-style";
import { assertKitInputs, kitInputKey, kitJobCard, saveStaffKit } from "./youtube-kit-job";
import { assertDirectionInputs, assertFlowInputs, assertSourceWhyInputs, assertV1ColumnInputs, assertV1PlanInputs, assertV1RetitleInputs, assertV1ShortsInputs, directionCard, directionInputKey, directionNow, displayName, flowCard, flowInputKey, saveFlow, isYoutubeV1, saveDirection, saveSourceWhy, saveV1Column, saveV1Plan, saveV1Retitle, saveV1Shorts, sourceWhyCard, sourceWhyInputKey, v1ColumnCard, v1ColumnInputKey, v1PlanCard, v1PlanInputKey, v1RetitleCard, v1RetitleInputKey, v1ShortsCard, v1ShortsInputKey, v1ScriptCardInputs, v1ShortsSource, v1Stages, v1Title } from "./youtube-process-ai";
import { SLOTS, ypPullStyle } from "@/lib/youtube-process/stages";
import { packagingPick } from "@/lib/youtube-process/discover";
import { projectFromRecord, projectName, topicKeywords, type YpProject } from "@/lib/youtube-process/project";
import { overviewRows, type OvJob } from "@/lib/youtube-process/overview";
// A staff AI's result that does not fit its shape is answered in Korean (로건 QA 10/30: six English refusals in a row).
import "@/lib/zod-ko";
import { packagingReferences } from "./youtube-discover";
import { marketRow, sharedMarket, type PackagingMarket } from "./youtube-process-ai";
import { fitRefs, gateRefs, REF_GATE, type GateRef } from "@/lib/youtube-process/ref-gate";
import { KOREAN } from "@/lib/youtube-process/discover";
import { ownChannelBest } from "./youtube-ref-gate";
import { assertShortCopyOpen, assertShortJobOpen, checkShortResult, saveShortCopy, saveShortJob, shortCopyCard, shortCopyInputKey, shortJobCard, shortJobInputKey, shortJobInputs } from "./youtube-process-short";
import { namedProcedures, procedureRefs, SHORTFORM_CANON_TITLE, withNamed } from "./content-generation";
import { checkNicheResult, nicheBoardById, nicheInputKey, nicheJobCard, nichePool, saveNicheBoard } from "./youtube-niche";
import { doneShortRefs } from "./youtube-process-short-refs";
import { assertRecycleInputs, recycleCard, recycleInputKey, recycleSource, saveRecycle } from "./youtube-process-short-recycle";
import { assertShortFormulaInputs, assertShortScriptInputs, assertShortTopicsInputs, saveShortFormula, saveShortScript, saveShortTopics, shortFormulaCard, shortFormulaInputKey, shortScriptCard, shortScriptRefs, shortScriptInputKey, shortScriptQuery, shortTopicsCard, shortTopicsInputKey } from "./youtube-process-short-script";
import { marketOff, refMatchesQuery } from "@/lib/youtube-process/short-script";
import { assertTopicFormulaInputs, saveTopicFormula, topicFormulaCard, topicFormulaInputKey } from "./youtube-process-topic-research";
import type { NicheVideo } from "@/lib/youtube-process/discover";
import type { GptTier } from "@/lib/youtube-process/gpt-draft";
import { MEDIA_BUCKET, readStages } from "./youtube-process-stages";
import { assertScriptNotesInputs, bundleScriptNotesFor, saveScriptNotes, scriptNotesCard, scriptNotesInputKey } from "./youtube-script-notes";
import { markSceneNotesSent, sceneNoteInputs, sceneNotesCard, sceneNotesInputKey, saveSceneNotes } from "./myin-scene-notes";
import { THUMB_FRAMES } from "@/lib/youtube-process/thumb-style";
import { thumbLookSchema } from "@/lib/youtube-process/thumb-edit";
import { brollCanon, brollStoryboardCard, checkBrollResult, markBrollUsed } from "./broll-storyboard-job";
import { brollTracks } from "./music-store";
import { roleDocs } from "./canon-roles";
import { BROLL_WRITING_ROLE, SCRIPT_CANON_ROLES, SPEAKER_ROLE, VIEW_CANON_ROLE } from "./youtube-script-canon";
import { checkR16Result, r16StoryboardCard, type R16Part } from "@/lib/server/r16-storyboard-job";
import { r16ClipIds } from "@/lib/r16-plan";
import { basicStoryboardCard, checkBasicResult } from "./basic-storyboard-job";
import { checkScreenResult, screenCanon, screenStoryboardCard } from "./screen-storyboard-job";
import { addThumbCandidate, assertV1ThumbsInputs, keepThumbFeed, THUMB_TOOLS, thumbsByJob, thumbsMadeCount, thumbUploadUrl, v1ThumbsCard, v1ThumbsInputKey } from "./youtube-thumbs";
import { channelContext } from "./channel-canon";
import { assertCardJobOpen, cardCanon, cardDesignSource, cardRequiredProcedures, cardFormatsSchema, cardInputKey, cardJobCard, cardJobSource, checkCardResult, saveCardDrafts, MYIN_CANON_TITLES, voiceCanon, WEBTOON_CAST_TITLE } from "./youtube-process-card-job";

/** The name a job carries: the adopted title, or a v1 project's confirmed A. */
const jobTitle = (state: Awaited<ReturnType<typeof readPipeline>>) => isYoutubeV1(state.source) ? v1Title(v1Stages(state)) : state.writing.packageTitle || state.source.title;

/** 첫 화면 · 끝 화면 (영상 시스템 피드백 8번): whether thumbnail A's picture is there, and the videos the end card may point to. */
async function frontBack(projectId: string): Promise<FrontBack> {
  const [thumb, next] = await Promise.all([thumbOpeningPicture(service(), projectId).catch(() => null), nextVideoCandidates(service(), projectId).catch(() => NEXT_FALLBACK)]);
  return { thumb: Boolean(thumb), next };
}

// Staff AI jobs (owner decision 2026-10-17, method B): the requester's own Claude or Codex reaches the OS through
// MCP with a personal agent key, takes a job, does the text work on its own plan and submits; the OS only checks and stores.
export const STAFF_AI_JOB_KIND = "youtube_staff_ai_v1";
// ③ 화면 설계 is one pass; ② 원고 runs 축 → 설계 → 초안 → 검수 with separate reviews, so it holds the job longer.
const LEASE_MINUTES = { viewpoint: 60, "scene-notes": 30, thumbs: 60, "scene-plan": 30, script: 120, storyboard: 90, kit: 30, plan: 45, shorts: 30, short: 30, niche: 30, column: 90, "short-copy": 20, retitle: 30, "source-why": 30, direction: 30, flow: 20, "short-topics": 30, "short-recycle": 45, "short-formula": 45, "short-script": 45, "topic-formula": 45, card: 30, "image-creative": 30, "script-notes": 45 } as const;
const TASK_NAME = { viewpoint: "관점 한 장", "scene-notes": "점검 시트 장면 의견 수정안", "script-notes": "원고 구간 의견 수정안", thumbs: "썸네일 후보(그림 · 문구)", "scene-plan": "화면 설계와 발음 검토", script: "원고(축 · 설계 · 초안 · 검수)", storyboard: "마이인 기획표(장면 · 비유 · 자료 후보)",
  kit: "유튜브 발행키트(제목 · 설명 · 태그 · 챕터 · 고정 댓글)", plan: "기획안(제목 · 썸네일 문구 · 이 영상이 말할 것)", shorts: "쇼츠 구간 제안", column: "SEO 칼럼(HTML)", short: "숏폼 장면(구매 이유 · 자막 · 내레이션 · 필요한 이미지)", "short-copy": "숏폼 제목 · 설명", niche: "틈새 묶기(같은 제목 공식)", retitle: "최종 썸네일 제목 · 문구 다시 뽑기", "source-why": "구조를 가져온 영상 — 왜 눌렸나", direction: "제목 · 썸네일 — 영상 방향에 맞나", flow: "영상 흐름 목차(재료 · 논점 후보로)",
  "short-topics": "숏폼 주제 후보(롱폼 원고에서)", "short-recycle": "롱폼에서 나온 숏폼 구간(롱폼 음성 그대로)", "short-formula": "숏폼 공식 · 주제 후보(참고 영상에서)", "topic-formula": "롱폼 제목 공식 · 주제 후보(참고 영상에서)", "short-script": "숏폼 대본(확정한 주제 · 공식으로)", card: "카드뉴스 초안(포맷별 카드 글 · 캡션)", "image-creative": "이미지 광고(포맷 · 소구 · 카피 · 이미지 시험)" } as const;
const versionRef = z.object({ id: z.string(), version: z.number() });
// 리키 관제실 시안 P2 「결론 먼저」: the staff AI tops its result with one line, what it did, its sources and the 정본 check, so
// 한눈에 보기 shows the conclusion before the screen is opened. Optional: an AI whose tool list predates it still completes.
export const jobReportSchema = z.object({
  conclusion: z.string().trim().min(1).max(120), did: z.array(z.string().trim().min(1).max(200)).max(5).default([]),
  evidence: z.array(z.string().trim().min(1).max(200)).max(5).default([]), canon: z.string().trim().max(300).optional(),
}).strict();
export type JobReport = z.infer<typeof jobReportSchema>;
const REPORT_NOTE = `## 결론 먼저 (report)
complete 할 때 result 옆에 report도 보내 주세요. 사람은 「한눈에 보기」에서 이것부터 읽고 고릅니다.
- conclusion: 결론 한 줄(60자 안팎). 무엇이 나왔고 사람이 무엇을 고르면 되는지.
- did: 한 일 1~3개.
- evidence: 근거 · 출처 1~3개. 읽은 정본이나 자료 이름을 적습니다.
- canon: 정본 점검 한 줄. 통과했는지, 걸린 곳이 있으면 어디인지.`;
// 원고 공정 정본 §2 '역할'. ① 기획 has no such field yet, so the staff member picks it when sending ② to their AI.
export const SCRIPT_ROLES = ["유입형", "전환형", "판매형"] as const;
const jobMetaSchema = z.object({
  canonTrace: z.array(z.object({ id: z.string().uuid(), title: z.string(), version: z.number().int(), bundle: z.string().optional(), sections: z.array(z.string()).optional() })).optional(),
  kind: z.literal(STAFF_AI_JOB_KIND), task: z.enum(["thumbs", "scene-plan", "script", "storyboard", "kit", "plan", "shorts", "short", "niche", "column", "short-copy", "retitle", "short-topics", "short-recycle", "short-formula", "short-script", "topic-formula", "card", "image-creative", "script-notes", "scene-notes", "viewpoint", "source-why", "direction", "flow"]), sourceId: z.string().uuid(), inputKey: z.string().length(64), noteIds: z.array(z.string()).optional(),
  // ruleVersions only on jobs made before 2026-10-18; a design no longer depends on script rule versions.
  templateVersion: z.string().optional(), ruleVersions: z.array(versionRef).optional(), targetMinutes: z.number().optional(), role: z.enum(SCRIPT_ROLES).optional(), attachments: z.string().optional(), slot: z.enum(SLOTS).optional(), myinRunId: z.string().uuid().optional(), requestedAt: z.string(),
  requestedStage: z.string().optional(), closedAt: z.string().optional(),
  lease: z.object({ token: z.string().uuid(), expiresAt: z.string() }).optional(), claimedAt: z.string().optional(),
  model: z.string().optional(), issues: z.array(z.string()).optional(), failReason: z.string().optional(), doneAt: z.string().optional(),
  // 기획안 · 다시 뽑기: the market search behind the formulas, frozen when the job was asked for (like a 틈새 job's pool).
  market: z.custom<PackagingMarket>(value => Boolean(value && typeof value === "object")).optional(),
  // GPT 초안 (2026-10-29): the OS itself does the card with the company's GPT credit; no staff AI may take it.
  target: renderTarget.optional(), executor: z.literal("gpt").optional(), tier: z.enum(["precise", "saving"]).optional(),
  imagePhase: z.enum(["appeal-options", "appeals", "concepts", "scene", "formats", "copy"]).optional(),
  // 한눈에 보기: the AI's 결론 먼저 report, and who took the result (채택) so it leaves the list.
  report: jobReportSchema.optional(), adoptedAt: z.string().optional(), adoptedBy: z.string().optional(),
  auto: z.boolean().optional(),
  /** 영상 방향 when the AI took the job: its 방향 맞음 · 벗어남 belong to that one. */
  direction: z.object({ gives: z.string(), promise: z.string() }).partial().optional(),
  /** A storyboard no staff AI took in time, written by the company GPT instead (생산성 3번, 2026-12-07). */
  handoff: z.boolean().optional(),
  /** 롱폼에서 나온 숏폼: the photos found so far by search words, and GPT's (paid) answer when a photo site stopped the job before all were found. */
  kept: z.object({ answer: z.record(z.unknown()).optional(), photos: z.array(z.object({ query: z.string(), url: z.string(), source: z.string(), license: z.string() })) }).optional(),
}).passthrough();
type JobMeta = z.infer<typeof jobMetaSchema>;
type FoundPhoto = NonNullable<JobMeta["kept"]>["photos"][number];

export const staffJobRequestSchema = z.discriminatedUnion("task", [
  z.object({ task: z.literal("image-creative"), sourceId: z.string().uuid(), target: renderTarget.optional(), guided: z.literal(true).optional(), request: imageJobRequestSchema }).strict(),
  z.object({ task: z.literal("scene-plan"), sourceId: z.string().uuid(), inputKey: z.string().length(64) }).strict(),
  // attachments = 원고 공정 정본 §2 "카드 첨부": what the staff member hands the AI with the job (댓글 원문, 직접 고른 재료).
  z.object({ task: z.literal("script"), sourceId: z.string().uuid(), targetMinutes: z.number().int().min(1).max(60).default(10),
    // 영상 목적 (대표 2026-12-22): a v1 project carries its own (주제에서 한 번), so only a video from the old pipeline is asked here.
    role: z.enum(SCRIPT_ROLES).optional(), attachments: z.string().trim().max(20_000).optional() }).strict(),
  // 마이인 v13 ③ 기획표 after the render PC's transcription; a resend after Logan asked for changes carries his note.
  z.object({ task: z.literal("storyboard"), sourceId: z.string().uuid() }).strict(),
  // 6단계 관점 한 장 (관점형 정본 4절, 대표 2026-12-16): the page the PD (or 대표) confirms before the 원고 is written.
  z.object({ task: z.literal("viewpoint"), sourceId: z.string().uuid(), role: z.enum(SCRIPT_ROLES).optional(), attachments: z.string().trim().max(20_000).optional() }).strict(),
  // 구간 의견 → 수정안: the chosen comments on the 원고, one replacement each.
  z.object({ task: z.literal("script-notes"), sourceId: z.string().uuid(), notes: z.array(z.string().min(1).max(40)).min(1).max(20), fresh: z.boolean().optional() }).strict(),
  // ③ 점검 시트 장면 의견 → 수정안: the chosen notes (feedback item ids), one replacement scene each; several such jobs may wait in turn.
  z.object({ task: z.literal("scene-notes"), sourceId: z.string().uuid(), notes: z.array(z.string().uuid()).min(1).max(20) }).strict(),
  // ⑦ 유튜브 관리 발행키트, from the script approved at gate 2 (and the v13 final's subtitles for the chapters).
  z.object({ task: z.literal("kit"), sourceId: z.string().uuid() }).strict(),
  // 유튜브 공정 v1 기획안, before the 기획안 컨펌; query = the 기획실 레퍼런스 검색어 (default: the project's name).
  z.object({ task: z.literal("plan"), sourceId: z.string().uuid(), query: z.string().trim().max(60).optional() }).strict(),
  // 유튜브 공정 v1 쇼츠: clips proposed from the final's subtitles.
  z.object({ task: z.literal("shorts"), sourceId: z.string().uuid(), count: z.number().int().min(1).max(12).default(5) }).strict(),
  // 유튜브 공정 v1 숏폼: 구매 이유 (광고) and the scenes, from the topic and what to make.
  z.object({ task: z.literal("short"), sourceId: z.string().uuid() }).strict(),
  // 주제 찾기 › 틈새: 터진 영상 grouped by title formula; the source is the shared board.
  z.object({ task: z.literal("niche"), sourceId: z.string().uuid() }).strict(),
  // 유튜브 공정 v1 SEO 칼럼: the final 원고 rewritten as the 정본's HTML column.
  z.object({ task: z.literal("column"), sourceId: z.string().uuid(), count: z.number().int().min(1).max(5).default(1) }).strict(),
  // 유튜브 공정 v1 숏폼 내보내기: the YouTube title and description from the final scenes.
  z.object({ task: z.literal("short-copy"), sourceId: z.string().uuid() }).strict(),
  // 유튜브 공정 v1 최종 썸네일: one slot's title and thumbnail copy again, from the 패키징 정본 formula; reason = why the PD wants another.
  z.object({ task: z.literal("retitle"), sourceId: z.string().uuid(), slot: z.enum(SLOTS), reason: z.string().trim().max(300).default(""), query: z.string().trim().max(60).optional() }).strict(),
  // 기획안 › 구조를 가져온 영상 (요청 2026-12-22): why each was clicked, what we take and what we cannot.
  z.object({ task: z.literal("source-why"), sourceId: z.string().uuid() }).strict(),
  // 기획안 › 영상 방향 (요청 2026-12-22): 방향 맞음 · 벗어남 and why, for every 제목 · 썸네일 문구.
  z.object({ task: z.literal("direction"), sourceId: z.string().uuid() }).strict(),
  // 기획안 › 영상 흐름 (요청 2026-12-24): a 목차 from the 재료 · 논점 후보 already written.
  z.object({ task: z.literal("flow"), sourceId: z.string().uuid() }).strict(),
  // 숏폼 대본 정본 입구 A (2026-10-28): 숏폼 주제 후보 from a longform's 원고; then a 숏폼's 대본 from the shorts found by query.
  z.object({ task: z.literal("short-topics"), sourceId: z.string().uuid(), count: z.number().int().min(1).max(5).default(3) }).strict(),
  z.object({ task: z.literal("short-recycle"), sourceId: z.string().uuid(), count: z.number().int().min(1).max(5).default(5) }).strict(),
  // 숏폼 주제 (owner 2026-10-28): the references' formulas and three 주제 후보 come before the topic is fixed.
  z.object({ task: z.literal("short-formula"), sourceId: z.string().uuid() }).strict(),
  z.object({ task: z.literal("short-script"), sourceId: z.string().uuid() }).strict(),
  // 카드뉴스 (설계서 2026-10-30): one draft per format the PD picked (1~3), from the cards record's copy of the source.
  z.object({ task: z.literal("card"), sourceId: z.string().uuid(), formats: cardFormatsSchema }).strict(),
  // 롱폼 주제 (owner 2026-10-30): the same before a longform's topic is fixed; query = the 참고 영상 검색어 (default: the 주제 칸).
  z.object({ task: z.literal("topic-formula"), sourceId: z.string().uuid(), query: z.string().trim().max(60).optional() }).strict(),
  // 롱폼 애니메이션 썸네일 (2026-11-09): pictures made with the PD's own image tool from the 기획안's words; query = the 참고 영상 검색어.
  z.object({ task: z.literal("thumbs"), sourceId: z.string().uuid(), tool: z.enum(THUMB_TOOLS).default("flow"), count: z.number().int().min(1).max(12).default(6),
    frame: z.enum(THUMB_FRAMES).optional(), look: z.lazy(() => thumbLookSchema).optional(), query: z.string().trim().max(60).optional() }).strict(),
]);
export const staffJobWorkerSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("claim"), jobId: z.string().uuid() }).strict(),
  z.object({ action: z.literal("complete"), jobId: z.string().uuid(), lease: z.string().uuid(), model: z.string().trim().min(1).max(100),
    result: z.record(z.unknown()), report: jobReportSchema.optional() }).strict(),
  z.object({ action: z.literal("fail"), jobId: z.string().uuid(), lease: z.string().uuid(), reason: z.string().trim().min(1).max(1000) }).strict(),
  // 썸네일 후보: while the job is held, each picture goes up (upload → PUT) and in (add) one by one, so the PD sees it at once.
  z.object({ action: z.literal("upload"), jobId: z.string().uuid(), lease: z.string().uuid(), mimeType: z.enum(["image/png", "image/jpeg"]), fileSize: z.number().int().positive() }).strict(),
  z.object({ action: z.literal("add"), jobId: z.string().uuid(), lease: z.string().uuid(), candidate: z.record(z.unknown()) }).strict(),
  // 참고 영상 관문: more reference videos for a held 기획안 · 썸네일 후보 · 다시 뽑기 job, stage by stage (4 = our own channel, no queries).
  z.object({ action: z.literal("search"), jobId: z.string().uuid(), lease: z.string().uuid(), stage: z.number().int().min(1).max(4),
    queries: z.array(z.string().trim().min(2).max(80)).max(4).default([]) }).strict(),
]);

const service = () => createServiceSupabase();
// 업로드 뒤 저절로: loaded on use, since the GPT runner itself imports this file.
const gptJobsModule = () => import("./youtube-gpt-jobs");
const followOwner = (agent: RequestActor) => ({ id: agent.ownerId, name: agent.name, team: agent.team });
const dbError = () => new ApiError(503, "STAFF_AI_JOB_UNAVAILABLE", "AI 작업을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.");
const meta = (job: OsRecord) => jobMetaSchema.parse(job.metadata) as JobMeta;
/** A 틈새 job carries the videos it was asked to group, frozen when it was requested. */
const jobPool = (m: JobMeta) => (m.pool ?? []) as NicheVideo[];
const leaseLive = (value?: JobMeta["lease"]) => Boolean(value && Date.parse(value.expiresAt) > Date.now());

/** What the 영상 제작 screen shows for a job: never the lease token. */
export function publicStaffJob(job: OsRecord) {
  const m = meta(job);
  return { id: job.id, status: job.status, task: m.task, stage: job.stage, inputKey: m.inputKey, requestedAt: m.requestedAt, claimedAt: m.claimedAt ?? null,
    model: m.model ?? null, issues: m.issues ?? [], failReason: m.failReason ?? null, doneAt: m.doneAt ?? null, processing: job.status === "active" && leaseLive(m.lease),
    targetMinutes: m.targetMinutes ?? null, role: m.role ?? null, slot: m.slot ?? null, executor: m.executor ?? "staff", tier: m.tier ?? null, notes: m.noteIds ?? null, kept: Boolean(m.kept?.answer) };
}

async function saveJob(job: OsRecord, changes: { status?: string; stage?: string; metadata: JobMeta }) {
  const { data, error } = await service().from("os_records").update({ ...changes, updated_by: job.owner_id })
    .eq("id", job.id).eq("version", job.version).eq("record_type", "ai_job").is("archived_at", null).select("*").maybeSingle();
  if (error) throw dbError();
  if (!data) throw new ApiError(409, "STAFF_AI_JOB_CHANGED", "다른 곳에서 이 작업을 먼저 바꿨어요. 목록을 다시 확인해 주세요.");
  return data as OsRecord;
}

async function openJobs(ownerId: string, sourceId?: string, task?: JobMeta["task"], imageTextOnly = false) {
  let query = service().from("os_records").select("*").eq("record_type", "ai_job").eq("metadata->>kind", STAFF_AI_JOB_KIND)
    .eq("owner_id", ownerId).in("status", ["backlog", "active"]).is("archived_at", null).order("created_at", { ascending: true }).limit(50);
  if (sourceId) query = query.eq("parent_id", sourceId);
  if (task) query = query.eq("metadata->>task", task);
  if (imageTextOnly) query = query.in("metadata->>imagePhase", ["appeal-options", "appeals", "concepts", "scene", "formats", "copy"]);
  const { data, error } = await query;
  if (error) throw dbError();
  return (data ?? []) as OsRecord[];
}

/**
 * [내 AI에 보내기] on ② 원고, ③ 영상 제작 or ⑦ 유튜브 관리. Any member may ask (owner decision 2026-10-20); the job is theirs and their
 * own AI takes it. An open job of the same kind for the same input is reused,
 * and one for older input is cancelled. The job is named after the adopted title so it reads the same as the screen.
 */
/** 롱폼에서 나온 숏폼: assets GPT wrote as search words (query) get the photo the OS finds — first one this 숏폼 already has under the same
 *  file (no search), then Unsplash · 위키미디어. One with nothing found leaves the list (its scene reads 「사진 자리」) and goes back to GPT.
 *  The same words are looked up once (`had`: found before for this job); a site that stopped is `closed`, with the photos found until then. */
async function fillQueryPhotos(value: Record<string, unknown>, known: RecyclePhoto[], had: FoundPhoto[] = []) {
  const assets = Array.isArray(value.assets) ? value.assets as unknown[] : [];
  const found: string[] = [], issues: string[] = [], photos = [...had];
  let closed: unknown;
  const asked = new Map(had.map(({ query, ...photo }) => [query, Promise.resolve<Omit<FoundPhoto, "query"> | null>(photo)]));
  const look = (query: string) => {
    const before = asked.get(query);
    if (before) return before;
    const search = myinPhotoForQuery(query).then((photo) => { if (photo) photos.push({ query, ...photo }); return photo; });
    asked.set(query, search);
    return search;
  };
  const filled = await Promise.all(assets.map(async (item) => {
    const a = item && typeof item === "object" ? item as Record<string, unknown> : null;
    if (!a || typeof a.query !== "string" || (typeof a.url === "string" && a.url)) return item;
    const same = known.find((p) => p.file === a.file);
    const photo = same ? { url: same.url, source: same.source, license: same.license } : await look(a.query).catch((error: unknown) => { closed ??= error; return undefined; });
    if (photo === undefined) return item;
    if (!photo) { issues.push(`사진 ${String(a.file ?? "")}: 「${a.query}」로 사진을 찾지 못했어요 — 다른 검색어로 써요.`); return null; }
    found.push(photo.url);
    const rest = { ...a }; delete rest.query;
    return { kind: "situations", use: String(a.file ?? "장면"), ...rest, ...photo };
  }));
  return { result: { ...value, assets: filled.filter((item) => item !== null) }, found, issues, photos, closed };
}

/** What the last storyboard of the same words left when a photo site stopped it: the next one goes on from there. */
async function keptStoryboard(sourceId: string, inputKey: string) {
  const { data, error } = await service().from("os_records").select("metadata").eq("record_type", "ai_job").eq("metadata->>kind", STAFF_AI_JOB_KIND).eq("parent_id", sourceId)
    .eq("metadata->>task", "storyboard").eq("metadata->>inputKey", inputKey).is("archived_at", null).order("created_at", { ascending: false }).limit(1);
  if (error) throw dbError();
  return data?.[0] ? jobMetaSchema.parse(data[0].metadata).kept : undefined;
}

/** 롱폼에서 나온 숏폼: every photo is its longform's or one the OS found, and every scene's photo is listed (no gray 사진 자리 left for later). */
function recycledWebShort<T extends ReturnType<typeof checkWebShortResult>>(checked: T, photos?: Pick<RecyclePhoto, "url">[], notFound: string[] = []) {
  if (!photos) return checked;
  const issues = [...notFound, ...recyclePhotoIssues(checked.assets, photos), ...checked.notes.filter((line) => line.startsWith("사진 자리:"))];
  if (issues.length) throw new ApiError(422, "MYIN_STORYBOARD_ISSUES", `기획표 검사에서 걸린 곳 ${issues.length}개: ${issues.slice(0, 12).join(" / ")}`);
  return checked;
}

/** auto: started by the OS itself (업로드 뒤 저절로) — its completion goes on to the next step (칼럼 공개 · 숏폼 만들기) without a person. */
export async function requestStaffJob(actor: RequestActor, input: z.infer<typeof staffJobRequestSchema>, gpt?: { tier: GptTier; handoff?: boolean }, auto = false) {
  let source: OsRecord; let title: string; let inputKey: string;
  let role: (typeof SCRIPT_ROLES)[number] | undefined;
  let myinRunId: string | undefined;
  let sceneRows: OsRecord[] = [];
  let noteIds: string[] = [];
  let imagePhase: JobMeta["imagePhase"];
  let imageJobs: OsRecord[] | undefined;
  let taskName: string = TASK_NAME[input.task];
  let note = "";
  let pool: NicheVideo[] | undefined;
  // gate: 참고 영상 관문 (패키징_절차 2026-12-16) for 기획안 · 썸네일 후보 · 다시 뽑기; shared: the plan's kept set, so no new search.
  let marketFor: { query: string; short: boolean; topic?: string; gate?: boolean; shared?: PackagingMarket } | undefined;
  if (input.task === "image-creative") {
    if (gpt && !process.env.OPENAI_API_KEY?.trim()) throw new ApiError(503, "IMAGE_API_UNAVAILABLE", "OS의 회사 GPT 연결을 확인하지 못했어요. 담당자에게 연결 확인을 요청해 주세요.");
    if (!gpt && !canUseYoutubeStaffScript(process.env)) throw new ApiError(409, "IMAGE_WORKER_UNAVAILABLE", "개인 AI 작업 연결이 꺼져 있어요. OS 담당자에게 연결을 요청한 뒤 다시 시도해 주세요.");
    // Take the queue snapshot first: an older project read must never cancel a newer direction's job.
    imageJobs = await openJobs(actor.ownerId,input.sourceId,input.task);
    source = await imageRecord(actor.supabase, actor.ownerId, input.sourceId); title = source.title;
    try { inputKey = imageInputKey(source, input.request); imagePhase = imageJobPhase(source,input.request,gpt ? true : input.guided); } catch (error) { throw imageError(error); }
    if (gpt && !imagePhase) throw new ApiError(409, "IMAGE_API_IMAGE_REQUIRED", "카피에 사용할 이미지를 먼저 선택해 주세요. 새 사진 제작은 이 카피 요청에서 실행하지 않습니다.");
    taskName = imagePhase === "concepts" ? "광고 소구점과 컨셉 제안" : imagePhase === "scene" ? "광고 장면 기획과 포맷 추천" :
      imagePhase === "appeals" || imagePhase === "appeal-options" ? "광고 소구점 제안" : "phase" in input.request ? "광고 포맷 추천" :
      input.guided && !imagePhase ? "광고 사진 원본 제작" : "광고 카피 작성";
  } else if (input.task === "niche") {
    const board = await nicheBoardById(service(), input.sourceId);
    pool = await nichePool(service(), board.channel?.id);
    if (pool.length < 3) throw new ApiError(409, "NICHE_POOL_TOO_SMALL", "터진 영상이 3개 이상 모이면 묶을 수 있어요. 먼저 터진 영상을 찾아 주세요.");
    source = board.record; title = board.channel ? `주제 찾기 · 틈새 · ${board.channel.name}` : "주제 찾기 · 틈새"; inputKey = nicheInputKey(pool);
  } else if (input.task === "storyboard") {
    const myin = await myinRunWithWords(service(), input.sourceId);
    if (myin.record.stage !== "words_ready") throw new ApiError(409, "MYIN_NOT_READY_FOR_STORYBOARD", "받아쓰기가 끝났고 확인 중인 기획표가 없을 때 보낼 수 있습니다.");
    note = myin.run.review?.decision === "revise" ? myin.run.review.note : "";
    const state = await readPipeline(actor, input.sourceId);
    source = state.source; title = jobTitle(state); myinRunId = myin.record.id;
    if (myin.run.layout === "short") taskName = myin.run.renderer === "web" ? "숏폼 기획표(사진 · 장면 틀)" : "숏폼 기획표(세로 큰 글자 · 도식)";
    inputKey = myinStoryboardInputKey(myin.record.id, myin.run.words!.at, note);
  } else if (input.task === "plan") {
    const state = await readPipeline(actor, input.sourceId);
    if (!isYoutubeV1(state.source)) throw new ApiError(409, "NOT_YOUTUBE_PROJECT", "유튜브 공정 프로젝트에서만 보낼 수 있어요.");
    assertV1PlanInputs(state);
    source = state.source; title = jobTitle(state); inputKey = v1PlanInputKey(state);
    const { project } = v1Stages(state); const topic = topicKeywords(projectName(project), project.yp.topic.target); marketFor = { query: input.query || topic, short: project.yp.topic.type === "short", topic, gate: true };
  } else if (input.task === "shorts") {
    const state = await readPipeline(actor, input.sourceId);
    if (!isYoutubeV1(state.source)) throw new ApiError(409, "NOT_YOUTUBE_PROJECT", "유튜브 공정 프로젝트에서만 보낼 수 있어요.");
    assertV1ShortsInputs(state);
    const shortsSource = await v1ShortsSource(service(), state);
    if (!shortsSource.srt) throw new ApiError(409, "SRT_REQUIRED", "자막(SRT)이 있어야 구간을 고를 수 있어요. 업로드 단계에서 SRT를 올려 주세요.");
    source = state.source; title = jobTitle(state); inputKey = v1ShortsInputKey(state, shortsSource);
  } else if (input.task === "column") {
    const state = await readPipeline(actor, input.sourceId);
    if (!isYoutubeV1(state.source)) throw new ApiError(409, "NOT_YOUTUBE_PROJECT", "유튜브 공정 프로젝트에서만 보낼 수 있어요.");
    assertV1ColumnInputs(state);
    source = state.source; title = jobTitle(state); inputKey = v1ColumnInputKey(state);
  } else if (input.task === "thumbs") {
    const state = await readPipeline(actor, input.sourceId);
    if (!isYoutubeV1(state.source)) throw new ApiError(409, "NOT_YOUTUBE_PROJECT", "유튜브 공정 프로젝트에서만 보낼 수 있어요.");
    assertV1ThumbsInputs(state);
    // One at a time: a second request while candidates are being made would cut the first off (the loop below cancels a changed job).
    for (const job of await openJobs(actor.id, input.sourceId, "thumbs"))
      if (job.status === "backlog" || leaseLive(meta(job).lease)) throw new ApiError(409, "THUMB_JOB_OPEN", "후보를 만드는 중이에요. 끝나면 더 만들 수 있어요.");
    source = state.source; title = jobTitle(state); inputKey = v1ThumbsInputKey(state, input.tool, input.count, await thumbsMadeCount(input.sourceId), input.frame, input.look);
    const { project, plan } = v1Stages(state); const topic = topicKeywords(projectName(project), project.yp.topic.target);
    // The plan's reference set and formulas, unless the PD typed another 검색어 (기획안과 썸네일은 같은 묶음 · 같은 공식).
    marketFor = { query: input.query || topic, short: false, topic, gate: true, shared: input.query ? undefined : sharedMarket(plan.data.ai?.patterns, false, new Date().toISOString()) };
  } else if (input.task === "scene-notes") {
    const picked = await sceneNoteInputs(actor.supabase, input.sourceId, [...new Set(input.notes)]);
    sceneRows = picked.notes.map((note) => note.row);
    const state = await readPipeline(actor, input.sourceId);
    source = state.source; title = jobTitle(state); myinRunId = picked.record.id; inputKey = sceneNotesInputKey(picked.record.id, picked.notes);
  } else if (input.task === "script-notes") {
    const state = await readPipeline(actor, input.sourceId);
    if (!isYoutubeV1(state.source)) throw new ApiError(409, "NOT_YOUTUBE_PROJECT", "유튜브 공정 프로젝트에서만 보낼 수 있어요.");
    // 같은 문장 (2026-12-17): a passage a waiting job holds is not sent again; jobs on other passages wait in turn.
    const inJob = (await openJobs(actor.id, input.sourceId, "script-notes")).flatMap(job => meta(job).noteIds ?? []);
    const chosen = assertScriptNotesInputs(state, [...new Set(input.notes)], inJob, input.fresh === true);
    const bundled = await bundleScriptNotesFor(actor.supabase, actor, state, chosen, input.fresh === true, () => randomUUID().slice(0, 8));
    noteIds = bundled.ids;
    source = state.source; title = jobTitle(state); inputKey = scriptNotesInputKey(state, bundled.notes);
  } else if (input.task === "source-why") {
    const state = await readPipeline(actor, input.sourceId);
    if (!isYoutubeV1(state.source)) throw new ApiError(409, "NOT_YOUTUBE_PROJECT", "유튜브 공정 프로젝트에서만 보낼 수 있어요.");
    source = state.source; title = jobTitle(state); inputKey = sourceWhyInputKey(state);
  } else if (input.task === "direction") {
    const state = await readPipeline(actor, input.sourceId);
    if (!isYoutubeV1(state.source)) throw new ApiError(409, "NOT_YOUTUBE_PROJECT", "유튜브 공정 프로젝트에서만 보낼 수 있어요.");
    source = state.source; title = jobTitle(state); inputKey = directionInputKey(state);
  } else if (input.task === "flow") {
    const state = await readPipeline(actor, input.sourceId);
    if (!isYoutubeV1(state.source)) throw new ApiError(409, "NOT_YOUTUBE_PROJECT", "유튜브 공정 프로젝트에서만 보낼 수 있어요.");
    assertFlowInputs(state);
    source = state.source; title = jobTitle(state); inputKey = flowInputKey(state);
  } else if (input.task === "retitle") {
    const state = await readPipeline(actor, input.sourceId);
    if (!isYoutubeV1(state.source)) throw new ApiError(409, "NOT_YOUTUBE_PROJECT", "유튜브 공정 프로젝트에서만 보낼 수 있어요.");
    assertV1RetitleInputs(state, input.slot);
    source = state.source; title = jobTitle(state); inputKey = v1RetitleInputKey(state, input.slot, input.reason);
    const { project, plan } = v1Stages(state); const topic = topicKeywords(projectName(project), project.yp.topic.target); const short = project.yp.topic.type === "short";
    marketFor = { query: input.query || topic, short, topic, gate: true, shared: input.query ? undefined : sharedMarket(plan.data.ai?.patterns, short, new Date().toISOString()) };
  } else if (input.task === "short") {
    const state = await readPipeline(actor, input.sourceId);
    if (!isYoutubeV1(state.source)) throw new ApiError(409, "NOT_YOUTUBE_PROJECT", "유튜브 공정 프로젝트에서만 보낼 수 있어요.");
    const { project } = v1Stages(state);
    assertShortJobOpen(project);
    source = state.source; title = jobTitle(state); inputKey = shortJobInputKey(project, (await shortJobInputs(service(), project)).brief);
  } else if (input.task === "short-copy") {
    const state = await readPipeline(actor, input.sourceId);
    if (!isYoutubeV1(state.source)) throw new ApiError(409, "NOT_YOUTUBE_PROJECT", "유튜브 공정 프로젝트에서만 보낼 수 있어요.");
    const { project, upload } = v1Stages(state);
    assertShortCopyOpen(project, upload.data);
    const { brief, scenes } = await shortJobInputs(service(), project);
    source = state.source; title = jobTitle(state); inputKey = shortCopyInputKey(project, brief, scenes);
  } else if (input.task === "short-topics") {
    const state = await readPipeline(actor, input.sourceId);
    if (!isYoutubeV1(state.source)) throw new ApiError(409, "NOT_YOUTUBE_PROJECT", "유튜브 공정 프로젝트에서만 보낼 수 있어요.");
    assertShortTopicsInputs(state);
    source = state.source; title = jobTitle(state); inputKey = shortTopicsInputKey(state);
  } else if (input.task === "short-recycle") {
    const state = await readPipeline(actor, input.sourceId);
    if (!isYoutubeV1(state.source)) throw new ApiError(409, "NOT_YOUTUBE_PROJECT", "유튜브 공정 프로젝트에서만 보낼 수 있어요.");
    assertRecycleInputs(state);
    source = state.source; title = jobTitle(state); inputKey = recycleInputKey(state, (await recycleSource(service(), state.source.id)).runId);
  } else if (input.task === "short-formula") {
    const state = await readPipeline(actor, input.sourceId);
    if (!isYoutubeV1(state.source)) throw new ApiError(409, "NOT_YOUTUBE_PROJECT", "유튜브 공정 프로젝트에서만 보낼 수 있어요.");
    assertShortFormulaInputs(state);
    source = state.source; title = jobTitle(state); inputKey = shortFormulaInputKey(state);
    if (!(await adCanonContext(actor, v1Stages(state).project)).length && !(await doneShortRefs(service(), state.source.id, 60))) marketFor = { query: shortScriptQuery(state), short: true };
  } else if (input.task === "topic-formula") {
    const state = await readPipeline(actor, input.sourceId);
    if (!isYoutubeV1(state.source)) throw new ApiError(409, "NOT_YOUTUBE_PROJECT", "유튜브 공정 프로젝트에서만 보낼 수 있어요.");
    assertTopicFormulaInputs(state);
    const { project } = v1Stages(state);
    const topic = project.title.trim() ? topicKeywords(projectName(project), project.yp.topic.target) : "", query = input.query || topic;
    if (!query && !project.yp.topic.refs.length) throw new ApiError(409, "TOPIC_FORMULA_EMPTY", "초안 주제를 쓰거나 참고 영상을 넣어 주세요.");
    source = state.source; title = jobTitle(state); inputKey = topicFormulaInputKey(state);
    if (query) marketFor = { query, short: false, ...(topic ? { topic } : {}) };
  } else if (input.task === "short-script") {
    const state = await readPipeline(actor, input.sourceId);
    if (!isYoutubeV1(state.source)) throw new ApiError(409, "NOT_YOUTUBE_PROJECT", "유튜브 공정 프로젝트에서만 보낼 수 있어요.");
    assertShortScriptInputs(state);
    source = state.source; title = jobTitle(state); inputKey = await campaignScriptKey(state);
    // References the render PC already fetched replace the title-only search (and its YouTube quota).
    if (!(await adCanonContext(actor, v1Stages(state).project)).length && !(await doneShortRefs(service(), state.source.id, 60))) marketFor = { query: shortScriptQuery(state), short: true };
  } else if (input.task === "card") {
    const { record, project } = await cardJobSource(actor.supabase, input.sourceId);
    assertCardJobOpen(project);
    const canon = await cardCanon(service());
    if (gpt && !canon) throw new ApiError(409, "CARD_CANON_MISSING", "「카드뉴스 정본」을 찾지 못해 GPT로 만들 수 없어요. 내 AI로 보내거나 정본을 먼저 확인해 주세요.");
    source = record; title = projectName(project);
    inputKey = cardInputKey(project, (await readStages(service(), project)).cards.data, input.formats, canon?.version ?? "");
  } else if (input.task === "kit") {
    const state = await readPipeline(actor, input.sourceId);
    assertKitInputs(state);
    source = state.source; title = jobTitle(state); inputKey = kitInputKey(state);
  } else if (input.task === "scene-plan") {
    const { state, plan, scriptText, title: adopted } = await readYoutubeAutomationInput(actor.supabase, input.sourceId);
    if (!plan.inputKey || plan.inputKey !== input.inputKey || !scriptText) throw new ApiError(409, "AUTOMATION_INPUT_CHANGED", "원고나 승인 상태가 변경됐습니다. 새로 불러와 주세요.");
    source = state.source; title = adopted; inputKey = input.inputKey;
  } else {
    const state = await readPipeline(actor, input.sourceId);
    assertScriptInputs(state);
    // 최신정보형 (대표 2026-12-14): its 원고 — clips, 원문, 자료 표 — is written by the writing session to the 최신정보형 정본 and pasted in.
    if (input.task === "script" && isYoutubeV1(state.source) && ypPullStyle(v1Stages(state).plan.data) === "news")
      throw new ApiError(409, "NEWS_SCRIPT_BY_SESSION", "최신정보형 원고는 작업 세션이 「[형식] 최신정보형」대로 써서 원고 칸에 붙여 넣어요.");
    // 관점형 원고 (대표 2026-12-16): the 관점 한 장 first, and the 원고 only once the owner has confirmed it; both read the 관점형 정본.
    const view = isYoutubeV1(state.source) && isViewScript(state);
    if (input.task === "viewpoint") assertViewpointInputs(state);
    else if (view) assertFinishedThumb(state);
    if (input.task !== "viewpoint" && view && !v1Stages(state).outline.data.viewpoint?.confirmedAt) throw new ApiError(409, "VIEWPOINT_NOT_CONFIRMED", "6단계 관점 한 장을 담당자가 확인한 뒤에 원고를 쓸 수 있어요.");
    if (view) assertViewDocsOpen(await viewCanonRefs(service(), state), actor);
    source = state.source; title = jobTitle(state); inputKey = input.task === "viewpoint" ? viewpointInputKey(state) : scriptInputKey(state);
    role = !isYoutubeV1(state.source) ? input.role ?? "유입형" : input.task === "viewpoint" ? viewpointPurpose(state) : scriptPurpose(state);
  }
  // targetMinutes also carries how many 쇼츠 대본 or 칼럼 the PD asked for.
  if ((input.task === "script" && role !== "유입형") || input.task === "image-creative" || (["short-script", "short"].includes(input.task) && (source.metadata.yp as { topic?: { purpose?: string } } | undefined)?.topic?.purpose === "ad")) await productJobFacts();
  const targetMinutes = input.task === "script" ? input.targetMinutes : input.task === "shorts" || input.task === "column" || input.task === "short-topics" || input.task === "short-recycle" || input.task === "thumbs" ? input.count : undefined;
  const attachments = input.task === "script" || input.task === "viewpoint" ? input.attachments || undefined : input.task === "retitle" ? input.reason || undefined : undefined;
  const slot = input.task === "retitle" ? input.slot : undefined;
  const jobOwner = input.task === "image-creative" ? actor.ownerId : actor.id;
  for (const job of imageJobs ?? await openJobs(jobOwner, input.sourceId, input.task)) {
    // 구간 의견 (checked above) · 장면 의견: jobs wait in turn instead of replacing each other — a note already waiting in one is not sent twice.
    if (input.task === "script-notes") continue;
    if (input.task === "scene-notes") {
      if ((meta(job).noteIds ?? []).some((id) => input.notes.includes(id))) throw new ApiError(409, "SCENE_NOTE_IN_JOB", "이미 내 AI에 보낸 의견이 들어 있어요. 그 수정안이 온 뒤에 다시 보내 주세요.");
      continue;
    }
    const m = meta(job);
    const sameDoer = Boolean(m.executor) === Boolean(gpt);
    if (!sameDoer && job.status === "active" && leaseLive(m.lease))
      throw new ApiError(409, "STAFF_AI_JOB_BUSY", m.executor ? "GPT가 만드는 중이에요. 끝난 뒤에 다시 해 주세요." : "내 AI가 쓰는 중이에요. 끝난 뒤에 다시 해 주세요.");
    if (sameDoer && (input.task !== "image-creative" || m.target === input.target) && m.inputKey === inputKey && m.targetMinutes === targetMinutes && m.role === role && m.attachments === attachments && m.slot === slot && m.market?.query === (marketFor?.shared ?? marketFor)?.query) return publicStaffJob(job);
    if (input.task === "image-creative" && imageMeta(source).appliedJobs[job.id]) continue;
    if (input.task === "image-creative" && (m.imageRequest as {phase?:string} | undefined)?.phase === "formats" &&
        m.inputKey !== inputKey && "phase" in input.request) {
      await saveJob(job, {status:"cancelled", metadata:{...m, lease:undefined, failReason:"광고 기획이 바뀌어 새 포맷을 추천합니다."}});
      continue;
    }
    if (input.task === "image-creative" && job.status === "active" && leaseLive(m.lease)) throw new ApiError(409, "IMAGE_JOB_BUSY", "내 AI가 이 작업을 만드는 중이에요. 완료한 뒤 다음 요청을 보내 주세요.");
    await saveJob(job, { status: "cancelled", metadata: { ...meta(job), failReason: "입력이 바뀌어 새 요청으로 바꿨어요." } });
  }
  const now = new Date().toISOString();
  // ponytail: one search (~102 units) per new job; cache by query like the 주제 찾기 search if the daily quota gets tight.
  const gate = marketFor?.gate ? { gate: 1 as const, short: marketFor.short } : null;
  const market: PackagingMarket | undefined = marketFor?.shared ?? (marketFor ? await packagingReferences(marketFor.query, marketFor.short)
    .then(found => { const fit = gate ? fitRefs(found, marketFor!.query) : null;
      return { dropped: fit?.dropped ?? 0, refs: fit ? gateRefs(fit.kept, marketFor!.short, 1, marketFor!.query) : packagingPick(found, marketFor!.short).filter(ref => !marketFor!.short || refMatchesQuery(marketFor!.query, ref.title)) }; })
    // 로건 QA 10/30: the 롱폼 search shown against the topic's own words, so a PD sees 「검색어를 바꿔 보세요」 instead of 귤 · 아기 videos.
    // The OS's own opening search is not one of the AI's ten sentences (대표 2026-12-17: the card's 10 is the real budget).
    .then(({ refs, dropped }) => ({ query: marketFor!.query, at: now, refs, ...(marketFor!.topic && marketOff(marketFor!.topic, refs.map(ref => ref.title)) ? { off: true } : {}), ...(gate ? { ...gate, tried: [1 as const], searches: 0, ...(dropped ? { dropped } : {}) } : {}) }))
    .catch((error: unknown) => ({ query: marketFor!.query, at: now, refs: [], error: error instanceof ApiError ? error.message : "유튜브 검색을 하지 못했어요.", ...(gate ? { ...gate, tried: [], searches: 0 } : {}) })) : undefined);
  const kept = input.task === "storyboard" && gpt ? await keptStoryboard(input.sourceId, inputKey) : undefined;
  const metadata: JobMeta = { kind: STAFF_AI_JOB_KIND, task: input.task, sourceId: input.sourceId, inputKey, requestedAt: now,
    requestedStage: source.record_type === "content_topic" ? projectFromRecord({ ...source, owner_id: source.owner_id ?? "" })?.yp.stage : undefined, ...(market ? { market } : {}),
    ...(input.task === "scene-plan" ? { templateVersion: YOUTUBE_VISUAL_TEMPLATE_VERSION } : input.task === "storyboard" ? { myinRunId }
      : { targetMinutes, role, ...(attachments ? { attachments } : {}), ...(slot ? { slot } : {}) }), ...(pool ? { pool } : {}),
    ...(input.task === "card" ? { formats: input.formats, formatVersion: 1 } : {}), ...(input.task === "thumbs" ? { thumbTool: input.tool, ...(input.frame ? { thumbFrame: input.frame } : {}), ...(input.frame === "collage" && input.look ? { thumbLook: input.look } : {}) } : {}),
    ...(input.task === "script-notes" ? { noteIds } : input.task === "scene-notes" ? { noteIds: [...new Set(input.notes)] } : {}),
    ...(input.task === "scene-notes" ? { myinRunId } : {}),
    ...(input.task === "image-creative" ? { space: "personal", ...(imagePhase ? {imagePhase} : {}), proc:"image-creative", targetId:input.sourceId, sub:"phase" in input.request ? "formats" : "copy", imageRequest: input.request, ...(input.target ? {target:input.target} : {}) } : {}),
    ...(gpt ? { executor: "gpt" as const, tier: gpt.tier, ...(gpt.handoff ? { handoff: true } : {}) } : {}), ...(auto ? { auto: true } : {}), ...(kept ? { kept } : {}) };
  const writer = input.task === "image-creative" ? service() : actor.supabase;
  const { data, error } = await writer.from("os_records").insert({
    id: randomUUID(), record_type: "ai_job", title: `${title} · ${taskName}`.slice(0, 240),
    description: gpt ? "OS가 회사 GPT 크레딧으로 바로 처리하는 작업입니다." : "요청한 직원의 AI가 OS 연결로 가져가 처리하는 작업입니다.", status: "backlog", stage: "queued", priority: "normal",
    brand: source.brand, team: source.team, owner_id: jobOwner, parent_id: input.sourceId, created_by: jobOwner, updated_by: jobOwner,
    tags: ["유튜브", gpt ? "GPT" : "직원AI"], metadata,
  }).select("*").maybeSingle();
  if (input.task === "image-creative" && error?.code === "23505") {
    const same = (await openJobs(jobOwner,input.sourceId,input.task)).find(job => meta(job).inputKey === inputKey && Boolean(meta(job).executor) === Boolean(gpt) && meta(job).target === input.target);
    if (same) return publicStaffJob(same);
    throw new ApiError(409, "IMAGE_JOB_BUSY", "다른 이미지 작업이 접수됐어요. 현재 진행 상황을 불러와 주세요.");
  }
  if (error || !data) throw new ApiError(400, "STAFF_AI_JOB_CREATE_FAILED", "AI 작업을 만들지 못했습니다.");
  if (sceneRows.length) await markSceneNotesSent(actor.supabase, sceneRows, { at: now, by: actor.id, name: actor.name, jobId: data.id });
  // The picker shows the PD's candidate among the same market videos the AI reads.
  if (input.task === "thumbs") await keepThumbFeed({ id: source.id, team: source.team, ownerId: source.owner_id ?? actor.id }, market).catch(() => undefined);
  return publicStaffJob(data as OsRecord);
}

/** The latest job for one video, and whether the requester's AI has used its key lately (화면 칩 '내 AI'). */
/**
 * A run back at 받아쓰기 끝 needs its storyboard again (new words for an edited 원고 or fixed sentences, or 렌더 전 관문's 수정 요청): it goes
 * to the AI of whoever asked for this video's storyboard last, as their own request (staff test 11-06: the old one closed and waited for a
 * hand). The first storyboard of a video is still sent by hand; a GPT one is not sent again (company credit).
 */
export async function resendStoryboard(sourceId: string) {
  const { data } = await service().from("os_records").select("*").eq("record_type", "ai_job").eq("metadata->>kind", STAFF_AI_JOB_KIND).eq("parent_id", sourceId)
    .eq("metadata->>task", "storyboard").is("archived_at", null).order("created_at", { ascending: false }).limit(1);
  const last = data?.[0] as OsRecord | undefined;
  // A storyboard GPT wrote because no AI took it (handoff) goes back to that person's AI; it is handed on again if it waits as long.
  if (!last?.owner_id || (meta(last).executor && !meta(last).handoff)) return null;
  return requestStaffJob({ id: last.owner_id, supabase: service() } as unknown as RequestActor, { task: "storyboard", sourceId });
}

/** 스토리보드 일감 넘기기 (대표 2026-12-07, 생산성 3번 — 70~104분 기다린 일이 3번): no AI took it in this many minutes → the company GPT. */
export const STORYBOARD_HANDOFF_MINUTES = 10;
let handoffLookedAt = 0;
/**
 * Called on a render PC's heartbeat. A B-roll storyboard stays with the person's AI (its clips are picked with broll_search, which GPT
 * here does not have), and so does a job whose video is no longer waiting for one.
 */
export async function handOffStaleStoryboards(now = Date.now()) {
  // ponytail: one look a minute per server instance (every render PC beats); a scheduled job if the heartbeats ever stop.
  if (now - handoffLookedAt < 60_000 || !process.env.OPENAI_API_KEY?.trim()) return 0;
  handoffLookedAt = now;
  const { data } = await service().from("os_records").select("*").eq("record_type", "ai_job").eq("metadata->>kind", STAFF_AI_JOB_KIND).eq("metadata->>task", "storyboard")
    .eq("status", "backlog").is("archived_at", null).lt("created_at", new Date(now - STORYBOARD_HANDOFF_MINUTES * 60_000).toISOString()).order("created_at", { ascending: false }).limit(20);
  let moved = 0;
  for (const job of (data ?? []) as OsRecord[]) {
    const m = meta(job);
    if (m.executor || !job.owner_id || !job.parent_id || !m.myinRunId) continue;
    const { data: run } = await service().from("os_records").select("stage,renderer:metadata->>renderer").eq("id", m.myinRunId).is("archived_at", null).maybeSingle();
    if (run?.stage !== "words_ready" || run.renderer === "broll" || run.renderer === "basic" || run.renderer === "r16") continue;
    // The version check keeps a job an AI took in the meantime with that AI.
    const closed = await saveJob(job, { status: "cancelled", metadata: { ...m, failReason: `${STORYBOARD_HANDOFF_MINUTES}분 동안 가져간 AI가 없어 회사 GPT가 대신 써요.` } }).catch(() => null);
    if (!closed) continue;
    await (await gptJobsModule()).requestGptStoryboard(job.parent_id, job.owner_id, true).then(() => { moved++; },
      (error) => console.error(JSON.stringify({ event: "storyboard_handoff_failed", jobId: job.id, message: error instanceof Error ? error.message : String(error) })));
  }
  return moved;
}

/** 로건 11-13 자동 흐름: a video's first storyboard, asked of the AI of whoever started it once its words are ready (none yet asked). */
export async function requestFirstStoryboard(sourceId: string, ownerId: string) {
  const { data } = await service().from("os_records").select("id").eq("record_type", "ai_job").eq("metadata->>kind", STAFF_AI_JOB_KIND).eq("parent_id", sourceId)
    .eq("metadata->>task", "storyboard").is("archived_at", null).limit(1);
  if (data?.length) return null;
  return requestStaffJob({ id: ownerId, supabase: service() } as unknown as RequestActor, { task: "storyboard", sourceId });
}

export async function staffJobStatus(actor: RequestActor, sourceId: string, task: JobMeta["task"], limit = 1) {
  const [{ data: jobs, error }, { data: keys, error: keyError }] = await Promise.all([
    service().from("os_records").select("*").eq("record_type", "ai_job").eq("metadata->>kind", STAFF_AI_JOB_KIND).eq("parent_id", sourceId)
      .eq("metadata->>task", task).eq("owner_id", actor.id).is("archived_at", null).order("created_at", { ascending: false }).limit(limit),
    service().from("os_agent_keys").select("id").eq("owner_user_id", actor.id).eq("active", true),
  ]);
  if (error || keyError) throw dbError();
  const lastUsedAt = await queueSeenAt(actor.id);
  return { job: jobs?.[0] ? publicStaffJob(jobs[0] as OsRecord) : null, myAi: { keys: keys?.length ?? 0, lastUsedAt },
    ...(limit > 1 ? { jobs: (jobs ?? []).map((job) => publicStaffJob(job as OsRecord)) } : {}) };
}

/** Completed work also supersedes a failed attempt from the same stage, even after several days. */
export async function openStaffJobsFor(projectIds: Set<string>): Promise<OvJob[]> {
  const ids = [...projectIds];
  const chunks = await Promise.all(Array.from({ length: Math.ceil(ids.length / 60) }, async (_, i) => {
    const jobs: OvJob[] = [];
    const sourceIds = ids.slice(i * 60, i * 60 + 60);
    const pageSize = 250;
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await service().from("os_records")
        .select("id,owner_id,parent_id,status,myinRunId:metadata->>myinRunId,task:metadata->>task,executor:metadata->>executor,model:metadata->>model,closedAt:metadata->>closedAt,doneAt:metadata->>doneAt,requestedAt:metadata->>requestedAt,claimedAt:metadata->>claimedAt,requestedStage:metadata->>requestedStage,expiresAt:metadata->lease->>expiresAt,failReason:metadata->>failReason,adoptedAt:metadata->>adoptedAt,report:metadata->report")
        .eq("record_type", "ai_job").eq("metadata->>kind", STAFF_AI_JOB_KIND).in("parent_id", sourceIds)
        .in("status", ["backlog", "active", "blocked", "done", "cancelled"]).is("archived_at", null)
        .order("created_at", { ascending: false }).order("id").range(offset, offset + pageSize - 1);
      if (error) throw dbError();
      for (const row of data ?? []) {
        const parsed = row.report ? jobReportSchema.safeParse(row.report) : null;
        const report = parsed?.success ? parsed.data : null;
        const closedAt = row.closedAt || (row.status === "done" && (!report || row.adoptedAt) ? row.doneAt ?? row.requestedAt : undefined);
        jobs.push({ id: row.id, ownerId: row.owner_id, sourceId: row.parent_id, myinRunId: row.myinRunId ?? undefined, taskKey: row.task,
          task: TASK_NAME[row.task as JobMeta["task"]] ?? row.task, status: row.status, executor: row.executor ?? undefined,
          engine: /claude|anthropic/i.test(row.model ?? "") ? "claude" : /gpt|codex/i.test(row.model ?? "") ? "gpt" : undefined,
          requestedAt: row.requestedAt, requestedStage: row.requestedStage ?? undefined, leaseLive: Boolean(row.expiresAt && Date.parse(row.expiresAt) > Date.now()),
          claimedAt: row.claimedAt, doneAt: row.doneAt, closedAt, failReason: row.failReason, report });
      }
      if (!data || data.length < pageSize) return jobs;
    }
  }));
  return chunks.flat();
}

/** Transition with the same lease and version used to save the result. A cancellation wins
 * either before this transition or after it, never halfway through publishing the drafts. */
export async function cardJobPhase(agent: RequestActor, id: string, lease: string, stage: "card_writing" | "card_checking") {
  const job = await ownJob(agent, id);
  const m = liveLease(job, lease);
  if (m.task !== "card" || job.stage === "card_committing") throw new ApiError(409, "CARD_JOB_CHANGED", "작업 상태를 다시 확인해 주세요.");
  await saveJob(job, { stage, metadata: m });
}

export async function cancelCardJob(actor: RequestActor, id: string) {
  const job = await ownJob(actor, id);
  const m = meta(job);
  if (m.task !== "card" || m.executor !== "gpt" || !["backlog", "active"].includes(job.status) || job.stage === "card_committing")
    throw new ApiError(409, "CARD_JOB_CHANGED", "초안이 저장 중이거나 이미 끝났어요. 작업 상태를 확인해 주세요.");
  await saveJob(job, { status: "cancelled", stage: "cancelled", metadata: { ...m, lease: undefined, closedAt: new Date().toISOString() } });
}

/** Requeue a stopped staff job, or close it while keeping the failure record. */
export async function resolveStoppedJob(actor: RequestActor, jobId: string, action: "retry" | "close", projects: YpProject[]) {
  const { data, error } = await service().from("os_records").select("*").eq("id", jobId).eq("record_type", "ai_job").eq("metadata->>kind", STAFF_AI_JOB_KIND).is("archived_at", null).maybeSingle();
  if (error) throw dbError();
  const project = projects.find(item => item.id === data?.parent_id);
  if (!data || !project || (data.owner_id !== actor.ownerId && actor.role !== "admin")) throw new ApiError(403, "STAFF_JOB_DENIED", "담당자 또는 관리자만 이 작업을 처리할 수 있어요.");
  const job = data as OsRecord, m = meta(job);
  if (job.status !== "blocked" && !(job.status === "active" && !leaseLive(m.lease))) throw new ApiError(409, "STAFF_JOB_CHANGED", "작업 상태가 바뀌었어요. 다시 불러와 주세요.");
  if (action === "retry" && m.executor) throw new ApiError(409, "GPT_RETRY_IN_EDITOR", "비용과 기획안을 확인한 다음 제작 화면에서 다시 생성해 주세요.");
  if (action === "retry") {
    const siblings = await openStaffJobsFor(new Set([project.id]));
    const { rows } = overviewRows([project], siblings, { id: actor.ownerId, canConfirm: false }, Date.now(), [], true);
    if (!rows.some(row => row.state === "blocked" && row.job?.id === jobId)) throw new ApiError(409, "STAFF_JOB_PAST", "다음 작업이 시작됐어요. 결정함을 새로 확인해 주세요.");
  }
  const now = new Date().toISOString();
  if (action === "close") await saveJob(job, { status: "cancelled", metadata: { ...m, lease: undefined, closedAt: now } });
  else await saveJob(job, { status: "backlog", stage: "queued", metadata: { ...m, lease: undefined, claimedAt: undefined, requestedAt: now,
    ...(m.failReason ? { lastFailReason: m.failReason } : {}), failReason: undefined } });
  return { action };
}

/** 채택 on 한눈에 보기: the result is taken, so it leaves everyone's list. Only on a video this person can see. */
export async function adoptStaffJob(actor: RequestActor, jobId: string, projectIds: Set<string>, undo = false) {
  const { data, error } = await service().from("os_records").select("*").eq("id", jobId).eq("record_type", "ai_job").eq("metadata->>kind", STAFF_AI_JOB_KIND)
    .eq("status", "done").is("archived_at", null).maybeSingle();
  if (error) throw dbError();
  if (!data || !projectIds.has(String(data.parent_id))) throw new ApiError(404, "STAFF_AI_JOB_NOT_FOUND", "이 결과를 찾지 못했어요. 목록을 다시 불러와 주세요.");
  const job = data as OsRecord;
  const m = meta(job);
  // 되돌리기: only the person who took it puts it back.
  if (undo) {
    if (m.adoptedAt && m.adoptedBy === actor.ownerId) await saveJob(job, { metadata: { ...m, adoptedAt: undefined, adoptedBy: undefined } });
    return { adopted: false };
  }
  if (m.adoptedAt) return { adopted: true };
  await saveJob(job, { metadata: { ...m, adoptedAt: new Date().toISOString(), adoptedBy: actor.ownerId } });
  return { adopted: true };
}

// ── The staff AI side (agent key) ──

export async function listStaffJobs(agent: RequestActor, imageTextOnly = false) {
  await markQueueSeen(agent.ownerId);
  const open = (await openJobs(agent.ownerId, undefined, imageTextOnly ? "image-creative" : undefined, imageTextOnly)).filter(job => !meta(job).executor && (job.status === "backlog" || !leaseLive(meta(job).lease)));
  const jobs: OsRecord[] = [];
  for (const job of open) if (!(job.status === "backlog" && await dropStale(job))) jobs.push(job);
  return { jobs: jobs.map(job => ({ jobId: job.id, task: meta(job).task, ...(imageTextOnly ? {imagePhase:meta(job).imagePhase} : {}), title: job.title, requestedAt: meta(job).requestedAt })),
    next: jobs.length ? "process_youtube_ai_job로 action=claim, job_id를 보내 가져가세요." : "지금 처리할 작업이 없어요." };
}

/**
 * 「마지막으로 확인」 (수정 요청 2026-12-15): the last time this person's AI looked at its job list or took a job — not any use of its key,
 * which another chat reading the OS also moves. One small setting row per person.
 */
const queueSeenId = (ownerId: string) => {
  const key = createHash("sha256").update(`staff-ai-queue-seen:${ownerId}`).digest("hex");
  return `${key.slice(0, 8)}-${key.slice(8, 12)}-5${key.slice(13, 16)}-a${key.slice(17, 20)}-${key.slice(20, 32)}`;
};
const queueSeenWritten = new Map<string, number>();
async function markQueueSeen(ownerId: string) {
  // ponytail: one write a minute per person per server instance (the screen counts minutes); a column on the key if this ever grows.
  const now = Date.now();
  if (now - (queueSeenWritten.get(ownerId) ?? 0) < 60_000) return;
  queueSeenWritten.set(ownerId, now);
  // A missed mark only leaves 「마지막으로 확인」 older; it never stops the list or the claim.
  try {
    const { error } = await service().from("os_records").upsert({ id: queueSeenId(ownerId), record_type: "company_setting", title: "내 AI 작업 목록 확인", status: "active",
      priority: "normal", owner_id: ownerId, created_by: ownerId, updated_by: ownerId, metadata: { kind: "staff_ai_queue_seen", seenAt: new Date(now).toISOString() } }, { onConflict: "id" });
    if (error) throw error;
  } catch (error) { console.error(JSON.stringify({ event: "staff_ai_queue_seen_failed", message: error instanceof Error ? error.message : String((error as { message?: unknown })?.message ?? error) })); }
}
async function queueSeenAt(ownerId: string) {
  try {
    const { data } = await service().from("os_records").select("metadata").eq("id", queueSeenId(ownerId)).eq("record_type", "company_setting").maybeSingle();
    const at = (data?.metadata as { seenAt?: unknown } | undefined)?.seenAt;
    return typeof at === "string" ? at : null;
  } catch { return null; }
}

/** 한 달 넘은 대기 작업 (수정 요청 2026-12-15): a job no AI took in a month leaves the queue instead of waiting first in line forever. */
const STALE_JOB_DAYS = 30;
const staleJob = (requestedAt: string | undefined, createdAt: string, now = Date.now()) =>
  now - Date.parse(requestedAt || createdAt) > STALE_JOB_DAYS * 86_400_000;
async function dropStale(job: OsRecord) {
  const m = meta(job);
  if (!staleJob(m.requestedAt, job.created_at)) return false;
  await saveJob(job, { status: "cancelled", metadata: { ...m, failReason: "한 달 넘게 가져간 AI가 없어 대기열에서 정리했어요. 필요하면 화면에서 다시 보내 주세요." } }).catch(() => null);
  return true;
}

async function ownJob(agent: RequestActor, jobId: string) {
  const { data, error } = await service().from("os_records").select("*").eq("id", jobId).eq("record_type", "ai_job")
    .eq("metadata->>kind", STAFF_AI_JOB_KIND).eq("owner_id", agent.ownerId).is("archived_at", null).maybeSingle();
  if (error) throw dbError();
  if (!data) throw new ApiError(404, "STAFF_AI_JOB_NOT_FOUND", "이 키 주인의 작업을 찾지 못했습니다.");
  return data as OsRecord;
}

async function closeStale(job: OsRecord, m: JobMeta): Promise<never> {
  const where = m.task === "image-creative" ? "이미지 광고" : m.task === "card" ? "카드뉴스 › 카드 만들기" : m.task === "script" || m.task === "script-notes" || m.task === "viewpoint" ? "② 원고" : m.task === "scene-notes" ? "③ 점검 시트 장면 의견" : m.task === "kit" ? "⑦ 유튜브 관리" : m.task === "plan" || m.task === "source-why" || m.task === "direction" || m.task === "flow" ? "기획안" : m.task === "shorts" ? "쇼츠" : m.task === "column" ? "쇼츠 · 칼럼 › SEO 칼럼" : m.task === "short" ? "숏폼 제작" : m.task === "short-copy" ? "숏폼 내보내기" : m.task === "retitle" ? "제작 › 최종 썸네일" : m.task === "short-topics" ? "쇼츠 · 칼럼 › 숏폼 주제" : m.task === "short-recycle" ? "쇼츠 · 칼럼 › 롱폼에서 뽑기" : m.task === "short-formula" ? "숏폼 주제" : m.task === "short-script" ? "숏폼 대본" : m.task === "topic-formula" ? "주제" : "③ 영상 제작";
  await saveJob(job, { status: "blocked", metadata: { ...m, lease: undefined, failReason: `기획·제목·원고·영상 기준이 바뀌어 이 요청은 닫았어요. ${where} 화면에서 다시 보내 주세요.` } });
  throw new ApiError(409, "STAFF_AI_JOB_STALE", "입력이 바뀌어 이 작업은 닫혔습니다. 다른 작업을 확인하세요.");
}

/** The current script and approvals; a job whose input moved on is closed instead of producing a stale design. */
async function currentInput(job: OsRecord) {
  const m = meta(job);
  const automation = await readYoutubeAutomationInput(service(), m.sourceId);
  if (automation.plan.inputKey !== m.inputKey || !automation.scriptText || m.templateVersion !== YOUTUBE_VISUAL_TEMPLATE_VERSION) await closeStale(job, m);
  return { automation, segments: splitFishNarration(automation.scriptText!) };
}

/** The v13 run and its frozen transcription for a storyboard job; closed when the run moved on (new voice, or a storyboard already in review). */
/** The r16 run's plan input and rules from its words bundle (a voice made before the render PC had the engine has none: make it again). */
const r16Of = (myin: { r16?: R16Part }) => {
  if (!myin.r16) throw new ApiError(409, "R16_INPUT_MISSING", "이 목소리에는 r16 엔진 설계 입력이 없어요. 목소리를 다시 만들어 주세요.");
  return myin.r16;
};
async function currentStoryboardInput(job: OsRecord) {
  const m = meta(job);
  const myin = await myinRunWithWords(service(), m.sourceId).catch(() => null);
  const note = myin?.run.review?.decision === "revise" ? myin.run.review.note : "";
  if (!myin || myin.record.id !== m.myinRunId || myin.record.stage !== "words_ready" || myinStoryboardInputKey(myin.record.id, myin.run.words!.at, note) !== m.inputKey) return closeStale(job, m);
  return myin;
}

/** A v1 기획안 job: closed when the project left 기획안 or its topic changed. */
async function currentPlanInput(job: OsRecord) {
  const m = meta(job);
  const state = await readPipeline({ supabase: service() }, m.sourceId);
  try { assertV1PlanInputs(state); } catch { await closeStale(job, m); }
  if (v1PlanInputKey(state) !== m.inputKey) await closeStale(job, m);
  return state;
}

/** A v1 쇼츠 job: closed when the project or its subtitles moved on. */
async function currentShortsInput(job: OsRecord) {
  const m = meta(job);
  const state = await readPipeline({ supabase: service() }, m.sourceId);
  try { assertV1ShortsInputs(state); } catch { await closeStale(job, m); }
  if (v1ShortsInputKey(state, await v1ShortsSource(service(), state)) !== m.inputKey) await closeStale(job, m);
  return state;
}

/** A 숏폼 주제 후보 job: closed when the longform's 원고 moved on; a 숏폼 대본 job when its topic, search or references did. */
async function currentShortTopicsInput(job: OsRecord) {
  const m = meta(job);
  const state = await readPipeline({ supabase: service() }, m.sourceId);
  try { assertShortTopicsInputs(state); } catch { await closeStale(job, m); }
  if (shortTopicsInputKey(state) !== m.inputKey) await closeStale(job, m);
  return state;
}
/** A 롱폼에서 나온 숏폼 job: closed when the longform's 원고 or its voice (a newer run) moved on. */
async function currentRecycleInput(job: OsRecord) {
  const m = meta(job);
  const state = await readPipeline({ supabase: service() }, m.sourceId);
  try { assertRecycleInputs(state); if (recycleInputKey(state, (await recycleSource(service(), state.source.id)).runId) !== m.inputKey) throw new Error("stale"); }
  catch { await closeStale(job, m); }
  return state;
}
async function currentShortFormulaInput(job: OsRecord) {
  const m = meta(job);
  const state = await readPipeline({ supabase: service() }, m.sourceId);
  try { assertShortFormulaInputs(state); } catch { await closeStale(job, m); }
  if (shortFormulaInputKey(state) !== m.inputKey) await closeStale(job, m);
  return state;
}
async function currentTopicFormulaInput(job: OsRecord) {
  const m = meta(job);
  const state = await readPipeline({ supabase: service() }, m.sourceId);
  try { assertTopicFormulaInputs(state); } catch { await closeStale(job, m); }
  if (topicFormulaInputKey(state) !== m.inputKey) await closeStale(job, m);
  return state;
}
async function campaignScriptKey(state:Awaited<ReturnType<typeof readPipeline>>) {
  const {project}=v1Stages(state);
  const campaign=project.yp.topic.purpose==="ad" ? (await shortJobInputs(service(),project)).brief : undefined;
  return shortScriptInputKey(state,campaign);
}
async function currentShortScriptInput(job: OsRecord) {
  const m = meta(job);
  const state = await readPipeline({ supabase: service() }, m.sourceId);
  try { assertShortScriptInputs(state); } catch { await closeStale(job, m); }
  if (await campaignScriptKey(state) !== m.inputKey) await closeStale(job, m);
  return state;
}

async function currentImageInput(job: OsRecord, allowSaved = false) {
  const m = meta(job), request = imageJobRequestSchema.safeParse(m.imageRequest);
  if (!request.success) return closeStale(job, m);
  const record = await imageRecord(service(), job.owner_id!, m.sourceId).catch(error => {
    if (error instanceof ApiError && error.status === 404) return closeStale(job, m);
    throw error; // A temporary read failure does not mean the user changed the source.
  });
  if (allowSaved && imageMeta(record).appliedJobs[job.id]) return { record, request: request.data };
  try { if (imageInputKey(record, request.data) !== m.inputKey) return closeStale(job, m); }
  catch (error) { if (error instanceof ApiError && error.code === "STAFF_AI_JOB_STALE") throw error; return closeStale(job, m); }
  return { record, request: request.data };
}

/** A 카드뉴스 초안 job: closed when the cards were confirmed or what they are made from (source, focus, topic, formats, 정본) moved on. */
async function currentCardInput(job: OsRecord) {
  const m = meta(job);
  const formats = cardFormatsSchema.safeParse((m as { formats?: unknown }).formats);
  if (!formats.success) return closeStale(job, m);
  const { record, project } = await cardJobSource(service(), m.sourceId).catch(() => closeStale(job, m));
  try { assertCardJobOpen(project); } catch { await closeStale(job, m); }
  const [stages, canon] = await Promise.all([readStages(service(), project), cardCanon(service())]);
  if (cardInputKey(project, stages.cards.data, formats.data, canon?.version ?? "") !== m.inputKey) await closeStale(job, m);
  return { record, project, cards: stages.cards.data, canon, formats: formats.data };
}

/** A v1 SEO 칼럼 job: closed when the 원고, the title or the uploaded video moved on. */
async function currentColumnInput(job: OsRecord) {
  const m = meta(job);
  const state = await readPipeline({ supabase: service() }, m.sourceId);
  try { assertV1ColumnInputs(state); } catch { await closeStale(job, m); }
  if (v1ColumnInputKey(state) !== m.inputKey) await closeStale(job, m);
  return state;
}

/** A v1 다시 뽑기 job: closed when the project left 제작 · 최종 검수. */
/** A 구간 의견 job: closed when a chosen comment was applied, set aside, or can no longer be found once in the 원고. */
/** The notes still open on the video's run now (or the job closes: a note answered or deleted meanwhile, a new run). */
async function currentSceneNotesInput(job: OsRecord) {
  const m = meta(job);
  const state = await readPipeline({ supabase: service() }, m.sourceId);
  try {
    const picked = await sceneNoteInputs(service(), m.sourceId, m.noteIds ?? []);
    if (picked.record.id !== m.myinRunId) throw new Error("new run");
    return { state, picked };
  } catch { return closeStale(job, m); }
}

async function currentScriptNotesInput(job: OsRecord) {
  const m = meta(job);
  const state = await readPipeline({ supabase: service() }, m.sourceId);
  try { return { state, notes: assertScriptNotesInputs(state, m.noteIds ?? []) }; } catch { return closeStale(job, m); }
}

async function currentSourceWhyInput(job: OsRecord) {
  const m = meta(job);
  const state = await readPipeline({ supabase: service() }, m.sourceId);
  try { assertSourceWhyInputs(state); } catch { await closeStale(job, m); }
  return state;
}

async function currentDirectionInput(job: OsRecord) {
  const m = meta(job);
  const state = await readPipeline({ supabase: service() }, m.sourceId);
  try { assertDirectionInputs(state); } catch { await closeStale(job, m); }
  return state;
}

/** The 목차 is written once from one text: words changed since the request, or a 목차 a person began, close the job. */
async function currentFlowInput(job: OsRecord) {
  const m = meta(job);
  const state = await readPipeline({ supabase: service() }, m.sourceId);
  try { assertFlowInputs(state); } catch { await closeStale(job, m); }
  if (flowInputKey(state) !== m.inputKey) await closeStale(job, m);
  return state;
}

async function currentRetitleInput(job: OsRecord) {
  const m = meta(job);
  const state = await readPipeline({ supabase: service() }, m.sourceId);
  try { assertV1RetitleInputs(state, m.slot ?? "A"); } catch { await closeStale(job, m); }
  return state;
}

/** A v1 숏폼 제목 · 설명 job: closed when the 숏폼 went up, left 내보내기, or its scenes changed. */
async function currentShortCopyInput(job: OsRecord) {
  const m = meta(job);
  const state = await readPipeline({ supabase: service() }, m.sourceId);
  const { project, upload } = v1Stages(state);
  try { assertShortCopyOpen(project, upload.data); } catch { await closeStale(job, m); }
  const { brief, scenes } = await shortJobInputs(service(), project);
  if (shortCopyInputKey(project, brief, scenes) !== m.inputKey) await closeStale(job, m);
  return { state, project, brief, scenes };
}

/** A v1 숏폼 job: closed when the project left 제작 or what to make changed. */
async function currentShortInput(job: OsRecord) {
  const m = meta(job);
  const state = await readPipeline({ supabase: service() }, m.sourceId);
  const { project, shortScript } = v1Stages(state);
  try { assertShortJobOpen(project); } catch { await closeStale(job, m); }
  const { brief } = await shortJobInputs(service(), project);
  if (shortJobInputKey(project, brief) !== m.inputKey) await closeStale(job, m);
  return { project, brief, script: shortScript.data.confirmed?.text ?? "" };
}

/** The approvals behind a ⑦ kit job; closed the same way when they moved on. */
async function currentKitInput(job: OsRecord) {
  const m = meta(job);
  const state = await readPipeline({ supabase: service() }, m.sourceId);
  try { assertKitInputs(state); } catch { await closeStale(job, m); }
  if (kitInputKey(state) !== m.inputKey) await closeStale(job, m);
  return state;
}

/** The confirmed thumbnail for the AI to look at: words drawn in the picture are in no field of the 기획안. */
async function thumbLink(path: string | undefined, minutes: number) {
  if (!path) return null;
  const { data } = await service().storage.from(MEDIA_BUCKET).createSignedUrl(path, (minutes + 30) * 60);
  return data?.signedUrl ?? null;
}

/** The approved plan and adopted title for a ② job; closed the same way when they moved on. */
async function currentViewpointInput(job: OsRecord) {
  const m = meta(job);
  const state = await readPipeline({ supabase: service() }, m.sourceId);
  try { assertViewpointInputs(state); } catch { await closeStale(job, m); }
  if (viewpointInputKey(state) !== m.inputKey) await closeStale(job, m);
  return state;
}

async function currentScriptInput(job: OsRecord) {
  const m = meta(job);
  const state = await readPipeline({ supabase: service() }, m.sourceId);
  try { assertScriptInputs(state); } catch { await closeStale(job, m); }
  if (scriptInputKey(state) !== m.inputKey) await closeStale(job, m);
  return state;
}

/** title → doc_id for the storyboard card's documents; a missing or doubled title just goes without an id. */
/** 웹 숏폼: the spoken script its subtitles cover, and the 광고 브리프 when the 숏폼 is an ad (null otherwise). */
const webShortScript = (markdown: string) => webShortSpoken(myinCleanScript(markdown).spoken);
/** The 영상 목적 of the project a run belongs to: it decides what the 기획표 says about 권유 (대표 2026-12-22). A run of an old project has none. */
const projectPurpose = async (sourceId: string) => { const state = await readPipeline({ supabase: service() }, sourceId); return isYoutubeV1(state.source) ? scriptPurpose(state) : undefined; };
/** The same with the 키콘텐츠's 포맷 (방법형 · 원인형 · 비교형), for the cards that say which screens its 권유 takes. */
const projectSale = async (sourceId: string) => { const state = await readPipeline({ supabase: service() }, sourceId);
  return isYoutubeV1(state.source) ? { purpose: scriptPurpose(state), keyForm: v1Stages(state).outline.data.keyForm } : {}; };

async function adBrief(sourceId: string) {
  const { project } = v1Stages(await readPipeline({ supabase: service() }, sourceId));
  if (project.yp.topic.purpose !== "ad") return null;
  const { brief } = await shortJobInputs(service(), project);
  return { product: brief.product, audience: brief.audience, goal: brief.goal, evidence: brief.evidence, appeal: brief.appeal, hypothesis: brief.hypothesis, successCriterion: brief.successCriterion, budget: brief.budget };
}

async function myinCardDocIds(docs = MYIN_CARD_DOCS) {
  const { data } = await createServiceSupabase().from("os_documents").select("id,title").in("title", docs.map(([title]) => title)).neq("status", "archived");
  const rows = data ?? [];
  return Object.fromEntries(rows.filter(row => rows.filter(other => other.title === row.title).length === 1).map(row => [row.title as string, row.id as string]));
}

/** 유튜브 롱폼 정본 위계 (대표 2026-12-16): the head of every longform AI card, so no step asks for rules another step does not.
 *  Each canon is named by its current title, read by role when the job is taken, so a renamed canon is still named right (대표 2026-12-17). */
async function canonOrderText() {
  const roles = [VIEW_CANON_ROLE, SPEAKER_ROLE, "youtube.voice", ...SCRIPT_CANON_ROLES, "youtube.planning", "youtube.packaging", BROLL_WRITING_ROLE];
  const [view, speaker, voice, process, , , , planning, packaging, broll] = (await roleDocs(service(), roles)).map(doc => `「${doc.title}」`);
  return `## 정본 위계 (유튜브 롱폼 모든 작업 공통 — 문서끼리 부딪히면 위의 것이 이깁니다)
1. 원고(풀링 · 키풀링 · 키 — 어느 형식이든, 옛 풀링형 강의형과 관점 전달형만 빼고)의 말투 · 짜임 · 재료 · 맺음 · 검사 = ${view} 본문과 끝의 붙임. 영상 목적에 따라 달라지는 것은 그 본문 3절 「목적별 차이」뿐입니다.
   관점 전달형 원고의 말투 · 짜임 · 낭독 · 검사 = ${broll}. ${view}는 그 문서 9절에 적은 번호만 따릅니다(대표 2026-12-21).
2. 형식 정본(풀링형 · 관점 전달형 · 최신정보형 등) = 화면 · 소리 · 썸네일만. 「12-16 쓰지 않음」 표시가 붙은 줄은 따르지 않습니다.
3. 채널 정본 = 그 채널의 입구(주제 범위) · 맺음의 권유 · 담당만.
4. ${speaker} = 재료. [설정] 항목은 사실로 쓰지 않고 〔 〕로 둡니다.
5. 음성 = ${voice}.
6. ${process} §8-2 = OS 제출 묶음 형식만. 옛 키풀링 원고 정본 4편과 키형 정본은 [기록]이라 규칙으로 읽지 않습니다.
7. 주제 · 제목 · 썸네일 = ${planning} → ${packaging}. 단, 썸네일 속 사람의 표현(얼굴 · 뒷모습)은 3번 채널 정본의 「제목과 표지」 줄이 ${packaging}보다 앞섭니다.
- 원고 쓰는 순서는 관점 한 장 담당자 확인 → 쓰기 → 검사 → 담당자 확인입니다. 이 작업은 자기 몫만 정하고, 도입 꼴 · 개수 예고 · 번호 카드 · 맺음 요약 · 권유 여부처럼 원고 정본이 정할 것을 따로 정하지 않습니다.
- 영상 목적은 풀링 콘텐츠 / 키풀링 콘텐츠 / 키콘텐츠로 부릅니다(옛 이름 유입형 · 전환형 · 판매형).`;
}
const CANON_ORDER_TASKS = new Set(["topic-formula", "niche", "plan", "thumbs", "retitle", "viewpoint", "script", "script-notes", "kit"]);

export async function claimStaffJob(agent: RequestActor, jobId: string, byGpt = false) {
  // 다채널 3단계: every card of a project on another channel starts with that channel and its 채널 정본 (GPT gets the 정본 pasted in by
  // its doc_id, like any document a card names). Read before the job is taken, so a read failure leaves it waiting.
  const job = await ownJob(agent, jobId);
  const longform = CANON_ORDER_TASKS.has(meta(job).task);
  const [channel, order] = await Promise.all([meta(job).task === "image-creative" ? null : channelContext(job.parent_id, longform, ["plan", "thumbs", "retitle"].includes(meta(job).task)),
    longform ? canonOrderText() : ""]);
  const claimed = await claimJob(agent, jobId, byGpt);
  const head = [channel?.text, order].filter(Boolean).join("\n\n");
  const instructions = head ? `${head}\n\n${claimed.instructions}` : claimed.instructions;
  // GPT answers one strict JSON schema, so only a staff AI gets the report note.
  return byGpt ? { ...claimed, instructions, kept: meta(job).kept?.answer } : { ...claimed, instructions: `${instructions}\n\n${REPORT_NOTE}` };
}

async function claimJob(agent: RequestActor, jobId: string, byGpt: boolean) {
  if (!byGpt) await markQueueSeen(agent.ownerId);
  const job = await ownJob(agent, jobId);
  const m = meta(job);
  if (Boolean(m.executor) !== byGpt) throw new ApiError(409, "STAFF_AI_JOB_TAKEN", m.executor ? "GPT가 만드는 작업이에요." : "직원 AI에게 보낸 작업이에요.");
  if (job.status !== "backlog" && !(job.status === "active" && !leaseLive(m.lease))) throw new ApiError(409, "STAFF_AI_JOB_TAKEN", "이미 처리 중이거나 끝난 작업입니다.");
  const minutes = LEASE_MINUTES[m.task];
  const take = async (canonTrace?: JobMeta["canonTrace"], direction?: JobMeta["direction"]) => {
    const lease = { token: randomUUID(), expiresAt: new Date(Date.now() + minutes * 60_000).toISOString() };
    await saveJob(job, { status: "active", stage: "claimed", metadata: { ...m, ...(canonTrace ? { canonTrace } : {}), direction, lease, claimedAt: new Date().toISOString(), issues: [] } });
    return lease;
  };
  if (m.task === "storyboard") {
    const myin = await currentStoryboardInput(job);
    const lease = await take();
    const note = myin.run.review?.decision === "revise" ? myin.run.review.note : undefined;
    // 점검 시트 장면 의견: the notes in full with the storyboard they were written on, in place of the short 수정 요청 line.
    const scenes = myin.run.review?.decision === "revise" ? myin.run.review.scenes : undefined;
    const sceneNotes = scenes?.length ? { scenes, previous: myin.run.storyboard ? await storyboardJson(service(), myin.run)
      .then((storyboard) => ({ storyboard, assets: myin.run.storyboard!.assets })).catch(() => null) : null } : undefined;
    // B-roll 에세이형: clips from the warehouse (broll_search); a scene note comes as the 수정 요청 line, like a web short.
    // 채널 스타일 보드: the channel bundle the video pinned at its voice (none → each card as before).
    const kit = myin.run.kit && !myin.run.kit.scope.startsWith("web_") ? kitForCard(myin.run.kit) : null;   // a web short format's bundle keeps design values, not parts
    const kitSection = kit ? `${myinPartsCardSection(null, diagramCatalogTypes(await readDiagramCatalog()), kit).trim()}\n\n` : "";
    // 풀링 r16 엔진: the engine's own plan input and rules, made by the render PC with the voice (the words bundle's r16).
    if (myin.run.renderer === "r16") return { jobId, task: m.task, lease: lease.token, leaseExpiresAt: lease.expiresAt,
      instructions: r16StoryboardCard({ r16: r16Of(myin), ...await projectSale(myin.run.sourceId), note: [note, ...(scenes ?? []).map((sc) => `${sc.n}번 장면: ${sc.text}`)].filter(Boolean).join("\n") || undefined, leaseMinutes: minutes }) };
    if (myin.run.renderer === "basic") return { jobId, task: m.task, lease: lease.token, leaseExpiresAt: lease.expiresAt,
      instructions: basicStoryboardCard({ title: myin.title, markdown: myin.markdown, words: myin.words, durationSeconds: myin.run.words!.durationSeconds,
        note: [note, ...(scenes ?? []).map((sc) => `${sc.n}번 장면: ${sc.text}`)].filter(Boolean).join("\n") || undefined, leaseMinutes: minutes, look: myin.run.basicLook, ...await projectSale(myin.run.sourceId) }) };
    if (myin.run.renderer === "broll" && myin.run.settings?.look === "screen") return { jobId, task: m.task, lease: lease.token, leaseExpiresAt: lease.expiresAt,
      instructions: screenStoryboardCard({ title: myin.title, markdown: myin.markdown, words: myin.words, durationSeconds: myin.run.words!.durationSeconds,
        note: [note, ...(scenes ?? []).map((sc) => `${sc.n}번 장면: ${sc.text}`)].filter(Boolean).join("\n") || undefined, leaseMinutes: minutes, canon: await screenCanon(service()),
        previous: myin.run.review?.decision === "revise" && myin.run.storyboardLook === "screen" ? (await storyboardJson(service(), myin.run).catch(() => null))?.asked : undefined }) };
    if (myin.run.renderer === "broll") return { jobId, task: m.task, lease: lease.token, leaseExpiresAt: lease.expiresAt,
      instructions: kitSection + brollStoryboardCard({ title: myin.title, markdown: myin.markdown, words: myin.words, durationSeconds: myin.run.words!.durationSeconds,
        note: [note, ...(scenes ?? []).map((sc) => `${sc.n}번 장면: ${sc.text}`)].filter(Boolean).join("\n") || undefined, leaseMinutes: minutes, canon: await brollCanon(service()), look: myin.run.settings?.look,
        tracks: (await brollTracks(service(), myin.run)).offer }) };
    if (myin.run.renderer === "web") return { jobId, task: m.task, lease: lease.token, leaseExpiresAt: lease.expiresAt,
      instructions: webShortCard({ title: myin.title, headCopy: myin.headCopy, screenScript: myin.screenScript, script: webShortScript(myin.markdown), words: myin.words,
        durationSeconds: myin.run.words!.durationSeconds, ad: await adBrief(myin.run.sourceId), note: sceneNotes ? undefined : note, sceneNotes, leaseMinutes: minutes, docIds: await myinCardDocIds(WEB_SHORT_CARD_DOCS),
        photos: await myinRecyclePhotos(myin.run), format: myin.run.shortFormat }) };
    if (myin.run.layout === "short") return { jobId, task: m.task, lease: lease.token, leaseExpiresAt: lease.expiresAt,
      instructions: kitSection + shortStoryboardCard({ title: myin.title, headCopy: myin.headCopy, screenScript: myin.screenScript, markdown: myin.markdown, words: myin.words,
        durationSeconds: myin.run.words!.durationSeconds, note: sceneNotes ? undefined : note, sceneNotes, leaseMinutes: minutes, diagrams: DIAGRAM_CATALOG, docIds: await myinCardDocIds(SHORT_CARD_DOCS) }) };
    return { jobId, task: m.task, lease: lease.token, leaseExpiresAt: lease.expiresAt,
      instructions: myinStoryboardCard({ title: myin.title, markdown: myin.markdown, words: myin.words, durationSeconds: myin.run.words!.durationSeconds,
        note: sceneNotes ? undefined : note, sceneNotes, leaseMinutes: minutes, catalog: await readDiagramCatalog(), docIds: await myinCardDocIds([...MYIN_CARD_DOCS, ...MYIN_CARD_REFERENCE_DOCS]),
        pulling: await pullingProject(myin.run.sourceId), purpose: await projectPurpose(myin.run.sourceId), front: await frontBack(myin.run.sourceId), kit }) };
  }
  if (m.task === "niche") {
    const lease = await take();
    const { channel } = await nicheBoardById(service(), m.sourceId);
    return { jobId, task: m.task, lease: lease.token, leaseExpiresAt: lease.expiresAt, instructions: nicheJobCard(jobPool(m), minutes, channel) };
  }
  if (m.task === "shorts") {
    const state = await currentShortsInput(job);
    const lease = await take();
    return { jobId, task: m.task, lease: lease.token, leaseExpiresAt: lease.expiresAt, instructions: await v1ShortsCard(service(), state, minutes, m.targetMinutes ?? 5) };
  }
  if (m.task === "short-topics") {
    const state = await currentShortTopicsInput(job);
    const lease = await take();
    return { jobId, task: m.task, lease: lease.token, leaseExpiresAt: lease.expiresAt, instructions: await shortTopicsCard(service(), state, minutes, m.targetMinutes ?? 3) };
  }
  if (m.task === "short-recycle") {
    const state = await currentRecycleInput(job);
    const lease = await take();
    return { jobId, task: m.task, lease: lease.token, leaseExpiresAt: lease.expiresAt, instructions: await recycleCard(service(), state, minutes, m.targetMinutes ?? 5) };
  }
  if (m.task === "short-formula") {
    const state = await currentShortFormulaInput(job);
    const productRefs = await adCanonContext(agent, v1Stages(state).project);
    if (!productRefs.length) {
      const lease = await take();
      return { jobId, task: m.task, lease: lease.token, leaseExpiresAt: lease.expiresAt, instructions: await shortFormulaCard(service(), state, minutes, m.market) };
    }
    const docs = await shortScriptRefs(service(), true, v1Stages(state).project.yp.topic.purpose === "ad");
    const facts = productRefs.length ? await productJobFacts() : null;
    const references = [...new Map([...docs, ...productRefs, ...(facts ? [facts.ref] : [])].map(ref => [ref.id, ref])).values()];
    const lease = await take(references);
    return { jobId, task: m.task, lease: lease.token, leaseExpiresAt: lease.expiresAt, documentRefs: references,
      instructions: (facts ? facts.text + "\n\n" : "") + await shortFormulaCard(service(), state, minutes, m.market, productRefs.length > 0, references) };
  }
  if (m.task === "topic-formula") {
    const state = await currentTopicFormulaInput(job);
    const lease = await take();
    return { jobId, task: m.task, lease: lease.token, leaseExpiresAt: lease.expiresAt, instructions: await topicFormulaCard(service(), state, minutes, m.market) };
  }
  if (m.task === "short-script") {
    const state = await currentShortScriptInput(job);
    // An ad's script follows the 광고 브리프 the PD filled above it on the same step (로건 QA 10/30).
    const { project } = v1Stages(state);
    const brief = project.yp.topic.purpose === "ad" ? (await shortJobInputs(service(), project)).brief : undefined;
    const facts = brief ? await productJobFacts() : null;
    const references = [...await shortScriptRefs(service(), true, project.yp.topic.purpose === "ad"), ...await adCanonContext(agent, project)];
    if (!references.length) throw new ApiError(409, "SHORT_CANON_MISSING", "숏폼 대본 정본을 확인해 주세요.");
    const lease = await take(facts ? [...references, facts.ref] : references);
    return { jobId, task: m.task, lease: lease.token, leaseExpiresAt: lease.expiresAt, ...(byGpt ? { documentRefs: references } : {}), instructions: (facts ? facts.text + "\n\n" : "") + await shortScriptCard(service(), state, minutes, m.market, brief, false, references) };
  }
  if (m.task === "image-creative") {
    const { record, request } = await currentImageInput(job);
    if (byGpt && (!m.imagePhase || imageJobPhase(record, request, true) !== m.imagePhase))
      throw new ApiError(409, "IMAGE_API_IMAGE_REQUIRED", "현재 입력으로 카피를 만들 수 없어요. 사용할 이미지와 기획을 확인해 주세요.");
    const facts = await productJobFacts();
    const { brief, formatRecommendation } = imageMeta(record).state;
    const product = brief.productSource, design = formatRecommendation?.referenceSnapshot;
    const refs = [facts.ref];
    if (product?.source) refs.push({ ...product.source, title: "상품 기획 자료" });
    if (product?.audienceSource) refs.push({ ...product.audienceSource, title: "고객 자료" });
    if (design) refs.push({ id: design.documentId, version: design.version, title: design.name });
    const lease = await take([...new Map(refs.map(ref => [ref.id, ref])).values()]);
    return { jobId, task: m.task, lease: lease.token, leaseExpiresAt: lease.expiresAt, ...(m.imagePhase ? {imagePhase:m.imagePhase} : {}), instructions: facts.text + "\n\n" + imageJobInstructions(record, request, m.imagePhase === "copy", jobId, byGpt ? "company-api" : "subscription") };
  }
  if (m.task === "card") {
    const { project, cards, canon, formats } = await currentCardInput(job);
    // GPT reads the 정본 pasted in from the card's doc_id; without it there is nothing to follow.
    if (!canon) throw new ApiError(409, "CARD_CANON_MISSING", "「카드뉴스 정본」을 찾지 못했어요.");
    const titles = formats.includes("webtoon") ? [WEBTOON_CAST_TITLE] : [];
    if (cards.production?.design?.startsWith("myin-")) titles.push(...MYIN_CANON_TITLES);
    const [voiceDoc, named, design] = await Promise.all([voiceCanon(service()), titles.length ? cardRequiredProcedures(service(), titles) : [], cardDesignSource(service())]);
    const references = [voiceDoc, ...named];
    if (design && !references.some(doc => doc.id === design.id)) references.push(design);
    const voice = [voiceDoc];
    const cast = references.find(doc => doc.title === WEBTOON_CAST_TITLE);
    const lease = await take([{ id: canon.id, title: canon.title, version: canon.docVersion, bundle: canon.version }, ...references]);
    return { jobId, task: m.task, lease: lease.token, leaseExpiresAt: lease.expiresAt,
      ...(byGpt ? { documentRefs: [{ id: canon.id, title: canon.title, version: canon.docVersion }, ...references] } : {}), instructions: cardJobCard({ project, cards, formats, canon, design, voice, cast, brand: references.filter(doc => MYIN_CANON_TITLES.includes(doc.title)), leaseMinutes: minutes }) };
  }
  if (m.task === "column") {
    const state = await currentColumnInput(job);
    const [primary] = await namedProcedures(service(), ["SEO 칼럼 만드는 절차 (정본)"], true);
    const extra = await procedureRefs(service(), "seo_column");
    const references = [primary, ...extra.filter(doc => doc.id !== primary.id)];
    const lease = await take(references);
    return { jobId, task: m.task, lease: lease.token, leaseExpiresAt: lease.expiresAt, ...(byGpt ? { documentRefs: references } : {}), instructions: await v1ColumnCard(service(), state, minutes, m.targetMinutes ?? 1, await columnMaterials(service(), m.sourceId).catch(() => null), references) };
  }
  if (m.task === "short-copy") {
    const { project, brief, scenes } = await currentShortCopyInput(job);
    const lease = await take();
    const docs = withNamed(await namedProcedures(service(), [SHORTFORM_CANON_TITLE]), await procedureRefs(service(), "shorts_proposal").catch(() => []), 4);
    return { jobId, task: m.task, lease: lease.token, leaseExpiresAt: lease.expiresAt, instructions: shortCopyCard(project, brief, scenes, docs, minutes) };
  }
  if (m.task === "short") {
    const { project, brief, script } = await currentShortInput(job);
    const facts = brief.purpose === "ad" ? await productJobFacts() : null;
    const productRefs = await adCanonContext(agent, project);
    const lists = await Promise.all((brief.purpose === "ad" ? ["shorts_proposal", "appeal_candidates"] as const : ["shorts_proposal"] as const).map(action => procedureRefs(service(), action).catch(() => [])));
    const docs = [...new Map([...await namedProcedures(service(), [SHORTFORM_CANON_TITLE], byGpt), ...lists.flat()].map(ref => [ref.id, ref])).values()].slice(0, 8);
    const references = [...new Map([...docs, ...productRefs, ...(facts ? [facts.ref] : [])].map(ref => [ref.id, ref])).values()];
    const lease = await take(references);
    const pastAds = brief.purpose === "ad" ? pastAdsForAi(await adHistory(service(),project.ownerId).catch(() => []),project.yp.adSetup?.path) : null;
    return { jobId, task: m.task, lease: lease.token, leaseExpiresAt: lease.expiresAt, documentRefs: references, instructions: (facts ? facts.text + "\n\n" : "") + shortJobCard(project, brief, references, minutes, script, pastAds) };
  }
  if (m.task === "thumbs") {
    const state = await readPipeline({ supabase: service() }, m.sourceId);
    try { assertV1ThumbsInputs(state); } catch { await closeStale(job, m); }
    const lease = await take(undefined, directionNow(state));
    return { jobId, task: m.task, lease: lease.token, leaseExpiresAt: lease.expiresAt, instructions: await v1ThumbsCard(state, minutes, thumbTool(m), m.targetMinutes ?? 6, m.market, thumbFrame(m), thumbLook(m)) };
  }
  if (m.task === "scene-notes") {
    const { state, picked } = await currentSceneNotesInput(job);
    const lease = await take();
    return { jobId, task: m.task, lease: lease.token, leaseExpiresAt: lease.expiresAt, instructions: sceneNotesCard({ title: jobTitle(state), story: picked.story, notes: picked.notes,
      words: picked.words, catalog: await readDiagramCatalog(), docIds: await myinCardDocIds(MYIN_CARD_DOCS), docs: MYIN_CARD_DOCS, leaseMinutes: minutes }) };
  }
  if (m.task === "script-notes") {
    const { state, notes } = await currentScriptNotesInput(job);
    const view = isYoutubeV1(state.source) && isViewScript(state) ? await viewCanonRefs(service(), state) : null;
    // Read before the job is taken, so a missing document leaves it waiting.
    const list = view ? view.list("1절 · 7~9절 · 12절") : (await roleDocs(service(), SCRIPT_CANON_ROLES)).map(doc => `- ${doc.title} (doc_id: ${doc.id})`).join("\n");
    const lease = await take(view?.trace);
    return { jobId, task: m.task, lease: lease.token, leaseExpiresAt: lease.expiresAt, instructions: scriptNotesCard(state, notes, minutes, { list, view: Boolean(view) }) };
  }
  if (m.task === "source-why") {
    const state = await currentSourceWhyInput(job);
    const lease = await take();
    return { jobId, task: m.task, lease: lease.token, leaseExpiresAt: lease.expiresAt, instructions: sourceWhyCard(state, minutes) };
  }
  if (m.task === "direction") {
    const state = await currentDirectionInput(job);
    const lease = await take(undefined, directionNow(state));
    return { jobId, task: m.task, lease: lease.token, leaseExpiresAt: lease.expiresAt, instructions: directionCard(state, minutes) };
  }
  if (m.task === "flow") {
    const state = await currentFlowInput(job);
    const lease = await take();
    return { jobId, task: m.task, lease: lease.token, leaseExpiresAt: lease.expiresAt, instructions: flowCard(state, minutes) };
  }
  if (m.task === "retitle") {
    const state = await currentRetitleInput(job);
    const lease = await take();
    return { jobId, task: m.task, lease: lease.token, leaseExpiresAt: lease.expiresAt, instructions: await v1RetitleCard(service(), state, minutes, m.slot ?? "A", m.attachments ?? "", m.market) };
  }
  if (m.task === "plan") {
    const state = await currentPlanInput(job);
    const lease = await take(undefined, v1Stages(state).project.yp.topic.direction);
    return { jobId, task: m.task, lease: lease.token, leaseExpiresAt: lease.expiresAt, instructions: await v1PlanCard(service(), state, minutes, m.market) };
  }
  if (m.task === "kit") {
    const state = await currentKitInput(job);
    const lease = await take();
    return { jobId, task: m.task, lease: lease.token, leaseExpiresAt: lease.expiresAt, instructions: await kitJobCard(service(), state, minutes) };
  }
  if (m.task === "viewpoint") {
    const state = await currentViewpointInput(job);
    const refs = await viewCanonRefs(service(), state);
    const lease = await take(refs.trace);
    const role = viewpointPurpose(state), stages = v1Stages(state);
    // 영상 QA 4/7: one length — the 구성안 러닝타임 the 원고 send dialog also starts from (it was 10분 here and 12분 there).
    const { inputs, format, pullStyle } = v1ScriptCardInputs(state, { targetMinutes: stages.outline.data.spec.runtimeMin ?? 10, role, attachments: m.attachments });
    const previous = await previousEpisode(service(), { id: state.source.id, created_at: state.source.created_at, title: state.source.title }, format, pullStyle === "basic").catch(() => null);
    return { jobId, task: m.task, lease: lease.token, leaseExpiresAt: lease.expiresAt, instructions: viewpointCard(inputs, refs.list, minutes, role, refs.broll, previous ? previousMaterialsPart(previous, format) : "", stages.outline.data.keyForm, pullStyle === "basic" ? { thumb: await thumbLink(stages.plan.data.confirmed?.A?.thumb?.path, minutes) } : null) };
  }
  if (m.task === "script") {
    const state = await currentScriptInput(job);
    // 관점형 원고: the 관점형 정본 and its 붙임 in place of the four 원고 정본, with the 관점 한 장 the owner confirmed.
    const viewpoint = isYoutubeV1(state.source) && isViewScript(state) ? v1Stages(state).outline.data.viewpoint : undefined, page = viewpoint?.md ?? "";
    // 영상 QA 4/7: a 풀링 편 (유입형) sells nothing (관점형 정본 3절), so it gets no 상품 사실 표.
    const role = isYoutubeV1(state.source) ? scriptPurpose(state) : m.role ?? "유입형";
    const [view, facts] = await Promise.all([page ? viewCanonRefs(service(), state) : null, role === "유입형" ? null : productJobFacts()]);
    const scriptRefs = view?.trace ?? await scriptCanonTrace(service());
    const trace = facts ? [...scriptRefs, facts.ref] : scriptRefs;
    const lease = await take(trace);
    // 영상 QA 3/7: a 다시 쓰기 mends the 원고 there with the 지적 left, instead of the first-draft card alone.
    const stages = isYoutubeV1(state.source) ? v1Stages(state) : null, fix = stages ? scriptRevisionPart(stages.outline.data, stages.review2.data) : "";
    return { jobId, task: m.task, lease: lease.token, leaseExpiresAt: lease.expiresAt,
      ...(byGpt ? { documentRefs: scriptRefs } : {}), instructions: (facts ? facts.text + "\n\n" : "") + (fix && fix + "\n") + await scriptJobCard(service(), state, { trace: scriptRefs, targetMinutes: m.targetMinutes ?? 10, leaseMinutes: minutes,
        // The 영상 목적 the confirmed 관점 한 장 was made for wins, so 맺음 and 권유 match the page (정본 3절).
        role, attachments: m.attachments, ...(view ? { view: { page, list: view.list, broll: view.broll, pair: viewpoint?.pair, keyForm: v1Stages(state).outline.data.keyForm } } : {}) }) };
  }
  const { automation, segments } = await currentInput(job);
  const lease = await take();
  const scene = scenePlanPrompt({ script: automation.scriptText!, title: automation.title, thumbnailCopy: automation.thumbnailCopy,
    evidence: String(automation.state.source.metadata.evidence ?? ""), rules: await youtubeSceneRuleRefs({ supabase: service() }) }).prompt;
  return {
    jobId, task: m.task, lease: lease.token, leaseExpiresAt: lease.expiresAt,
    instructions: `이 작업 하나만 처리합니다. 승인 · 업로드 · 게시 · 삭제는 하지 않습니다. 아래 두 가지를 만들어 JSON 하나로 제출하세요.\n\n## 1. 화면 설계 (result.plan)\n${scene}\n\n## 2. 발음 검토 (result.pronunciation)\n${pronunciationPrompt(segments, true)}\n\n## 제출\nprocess_youtube_ai_job에 action=complete, job_id, lease, model(지금 쓰는 모델 이름), result={ "plan": …, "pronunciation": … }를 보내세요. 형식이 틀리면 고칠 점이 돌아오니 고쳐서 다시 complete 하세요. ${minutes}분 안에 끝내지 못하거나 처리할 수 없으면 action=fail과 reason(한 줄)을 보내세요.`,
    resultSchema: { type: "object", additionalProperties: false, properties: { plan: SCENE_PLAN_JSON_SCHEMA, pronunciation: PRONUNCIATION_JSON_SCHEMA }, required: ["plan", "pronunciation"] },
  };
}

function liveLease(job: OsRecord, token: string) {
  const m = meta(job);
  if (job.status !== "active" || m.lease?.token !== token) throw new ApiError(409, "STAFF_AI_JOB_LEASE", "이 작업을 가져간 기록이 없거나 다른 곳에서 다시 가져갔습니다. 목록부터 다시 확인하세요.");
  return m;
}

/** The job stays with this AI so it can fix and resubmit; the screen shows the same problems. */
async function keepIssues<T>(job: OsRecord, m: JobMeta, check: () => Promise<T> | T) {
  try { return await check(); } catch (error) {
    if (error instanceof ApiError && error.status === 422) await saveJob(job, { metadata: { ...m, issues: [error.message] } }).catch(() => undefined);
    throw error;
  }
}

const thumbFrame = (m: JobMeta) => { const frame = (m as { thumbFrame?: unknown }).thumbFrame; return THUMB_FRAMES.find(known => known === frame); };
/** 콜라주형 조립 설정 the job was sent with (대표 2026-12-17 2안); one that no longer reads is dropped, not trusted. */
const thumbLook = (m: JobMeta) => { const look = thumbLookSchema.safeParse((m as { thumbLook?: unknown }).thumbLook); return look.success ? look.data : undefined; };
const thumbTool = (m: JobMeta) => { const tool = (m as { thumbTool?: unknown }).thumbTool; return tool === "chatgpt" ? "chatgpt" as const : "flow" as const; };
/** 썸네일 후보 올리기 · 등록, only while this AI holds the job. */
export async function thumbJobStep(agent: RequestActor, input: Extract<z.infer<typeof staffJobWorkerSchema>, { action: "upload" | "add" }>) {
  const job = await ownJob(agent, input.jobId);
  const m = liveLease(job, input.lease);
  if (!leaseLive(m.lease)) throw new ApiError(409, "STAFF_AI_JOB_LEASE", "작업 시간이 지났어요. 목록에서 다시 가져와 주세요.");
  if (m.task !== "thumbs") throw new ApiError(400, "STAFF_AI_JOB_ACTION", "upload · add는 썸네일 후보 작업에서만 써요.");
  if (input.action === "upload") return thumbUploadUrl(job.parent_id!, input.mimeType, input.fileSize);
  return addThumbCandidate(job, thumbTool(m), await displayName(service(), agent.ownerId, agent.name), input.candidate, thumbFrame(m), thumbLook(m));
}

/** 참고 영상 더 찾기: the OS searches, keeps only what passes 관문 1 and adds it to the job's market, numbered on from the rows already there. */
export async function refSearchStep(agent: RequestActor, input: Extract<z.infer<typeof staffJobWorkerSchema>, { action: "search" }>) {
  const job = await ownJob(agent, input.jobId);
  const m = liveLease(job, input.lease);
  if (!leaseLive(m.lease)) throw new ApiError(409, "STAFF_AI_JOB_LEASE", "작업 시간이 지났어요. 목록에서 다시 가져와 주세요.");
  const market = m.market;
  if (!market?.gate) throw new ApiError(400, "STAFF_AI_JOB_ACTION", "search는 참고 영상 관문이 걸린 기획안 · 썸네일 후보 · 다시 뽑기 작업에서만 써요. 예전에 보낸 작업이면 PD가 다시 보내야 해요.");
  const stage = input.stage as GateRef["stage"], short = Boolean(market.short), used = market.searches ?? 0;
  if (stage < 4 && !input.queries.length) throw new ApiError(400, "REF_SEARCH_QUERIES", "queries에 찾을 문장을 1~4개 적어요.");
  // ponytail: about 102 YouTube units a sentence, ten sentences a job; cache by sentence if the daily quota gets tight.
  if (stage < 4 && used + input.queries.length > REF_GATE.searches) throw new ApiError(409, "REF_SEARCH_LIMIT", `이 작업에서 찾을 수 있는 문장 ${REF_GATE.searches}개를 넘어요(지금 ${used}개 씀). 지금까지 모은 영상으로 판정해 주세요.`);
  let dropped = 0;
  const found = stage === 4 ? await ownChannelBest(short)
    : (await Promise.all(input.queries.map(query => packagingReferences(query, short, "relevance", !KOREAN.test(query)).then(refs => { const fit = fitRefs(refs, query); dropped += fit.dropped; return gateRefs(fit.kept, short, stage, query); })))).flat();
  const have = new Set(market.refs.map(ref => ref.id));
  const fresh = found.filter(ref => !have.has(ref.id) && Boolean(have.add(ref.id))).slice(0, Math.max(0, 120 - market.refs.length));
  const searches = used + (stage === 4 ? 0 : input.queries.length);
  const allDropped = (market.dropped ?? 0) + dropped;
  await saveJob(job, { metadata: { ...m, market: { ...market, refs: [...market.refs, ...fresh], searches, tried: [...new Set([...(market.tried ?? []), stage])], ...(allDropped ? { dropped: allDropped } : {}) } } });
  return { stage, added: fresh.length, total: market.refs.length + fresh.length, searchesLeft: REF_GATE.searches - searches, dropped, droppedTotal: allDropped, rows: fresh.map((ref, index) => marketRow(ref, market.refs.length + index + 1)),
    ...(fresh.length ? {} : { note: stage === 4 ? "우리 채널에서 클릭률 기록이 있는 영상을 찾지 못했어요." : "관문 1(조회수 ÷ 구독자 3배 · 5만 회 · 같은 형식)을 넘은 새 영상이 없어요. 문장을 바꾸거나 다음 단계로 내려가요." }) };
}

export async function completeStaffJob(agent: RequestActor, input: Extract<z.infer<typeof staffJobWorkerSchema>, { action: "complete" }>) {
  const job = await ownJob(agent, input.jobId);
  // 영상 QA 5/7: a session busy on one long job never lists the queue, so 「내 AI 마지막 확인 5시간 전」 showed while it worked.
  if (!meta(job).executor) await markQueueSeen(agent.ownerId);
  // Every done save below spreads m, so the report rides along with whichever task this is.
  const m = { ...liveLease(job, input.lease), ...(input.report ? { report: input.report } : {}) };
  if (m.task === "script") return completeScriptJob(agent, job, m, input);
  if (m.task === "viewpoint") {
    const state = await currentViewpointInput(job);
    const saved = await keepIssues(job, m, () => saveViewpoint(service(), agent.ownerId, state, input.result, { model: input.model, jobId: job.id, name: agent.name, trace: m.canonTrace, role: viewpointPurpose(state) }));
    await saveJob(job, { status: "done", stage: "done", metadata: { ...m, lease: undefined, model: input.model, issues: [], doneAt: new Date().toISOString() } });
    return { done: true, ...saved, next: "담당자가 ② 원고 화면의 관점 한 장을 읽고 고쳐 적거나 확인합니다. 확인된 뒤에 원고를 씁니다." };
  }
  if (m.task === "image-creative") {
    if (!leaseLive(m.lease)) throw new ApiError(409, "STAFF_AI_JOB_LEASE", "작업 시간이 지났어요. 목록에서 다시 가져와 주세요.");
    const { record, request } = await currentImageInput(job, true);
    const response = "phase" in request
      ? await keepIssues(job, m, async () => {
          await importFormatRecommendations(service(), record, input.result, job.id, m.canonTrace);
          return {done:true, next:m.imagePhase === "concepts" ? "이미지 광고에서 소구점을 보고 컨셉과 표현 방식을 선택합니다." : m.imagePhase === "scene" ? "이미지 광고에서 기획된 장면과 추천 포맷을 확인합니다." : m.imagePhase === "appeals" || m.imagePhase === "appeal-options" ? "이미지 광고에서 제안된 소구점을 확인합니다." : "이미지 광고에서 추천 이미지를 보고 포맷을 고릅니다."};
        })
      : await keepIssues(job, m, async () => {
          const saved = await importImageResults(service(), record, request, input.result, agent.name, job.id, m.canonTrace);
          return {done:true, batchId:saved.batchId, next:"이미지 광고에서 전체 카피를 확인합니다."};
        });
    await saveJob(job, { status: "done", stage: "done", metadata: { ...m, lease: undefined, model: input.model, issues: [], doneAt: new Date().toISOString() } });
    return response;
  }
  if (m.task === "niche") {
    const clusters = await keepIssues(job, m, () => checkNicheResult(input.result, jobPool(m)));
    const saved = await saveNicheBoard(service(), clusters, { ownerId: agent.ownerId, name: await displayName(service(), agent.ownerId, agent.name), model: input.model }, m.sourceId);
    await saveJob(job, { status: "done", stage: "done", metadata: { ...m, lease: undefined, model: input.model, issues: [], doneAt: new Date().toISOString() } });
    return { done: true, ...saved, next: "팀이 유튜브 공정 › 주제 찾기 › 틈새에서 기획으로 넘길지 정합니다." };
  }
  if (m.task === "shorts") {
    const state = await currentShortsInput(job);
    const saved = await keepIssues(job, m, () => saveV1Shorts(service(), agent.ownerId, state, input.result, { model: input.model, jobId: job.id }, m.targetMinutes));
    await saveJob(job, { status: "done", stage: "done", metadata: { ...m, lease: undefined, model: input.model, issues: [], doneAt: new Date().toISOString() } });
    return { done: true, ...saved, next: "담당 PD가 유튜브 공정 › 쇼츠 · 칼럼에서 대본을 고르고 대표 쇼츠 컨펌을 요청합니다." };
  }
  if (m.task === "short-topics") {
    const state = await currentShortTopicsInput(job);
    const by = await displayName(service(), agent.ownerId, agent.name);
    const saved = await keepIssues(job, m, () => saveShortTopics(service(), agent.ownerId, state, input.result, { by, model: input.model, jobId: job.id }, m.targetMinutes ?? 3));
    await saveJob(job, { status: "done", stage: "done", metadata: { ...m, lease: undefined, model: input.model, issues: [], doneAt: new Date().toISOString() } });
    return { done: true, ...saved, next: "담당 PD가 유튜브 공정 › 쇼츠 · 칼럼 › 숏폼 주제에서 후보를 골라 숏폼으로 만듭니다." };
  }
  if (m.task === "short-recycle") {
    const state = await currentRecycleInput(job);
    const by = await displayName(service(), agent.ownerId, agent.name);
    const saved = await keepIssues(job, m, () => saveRecycle(service(), agent.ownerId, state, input.result, { by, model: input.model, jobId: job.id }, m.targetMinutes ?? 5));
    await saveJob(job, { status: "done", stage: "done", metadata: { ...m, lease: undefined, model: input.model, issues: [], doneAt: new Date().toISOString() } });
    if (m.auto) await (await gptJobsModule()).makeRecycleAfterUpload(m.sourceId, followOwner(agent));
    return { done: true, ...saved, next: "담당 PD가 유튜브 공정 › 쇼츠 · 칼럼 › 롱폼에서 뽑기에서 구간과 제목을 확인하고 숏폼으로 만듭니다." };
  }
  if (m.task === "short-formula") {
    const state = await currentShortFormulaInput(job);
    await adCanonContext(agent, v1Stages(state).project);
    const by = await displayName(service(), agent.ownerId, agent.name);
    const saved = await keepIssues(job, m, () => saveShortFormula(service(), agent.ownerId, state, input.result, { by, model: input.model, jobId: job.id, team: state.source.team ?? "", trace: m.canonTrace }, m.market));
    await saveJob(job, { status: "done", stage: "done", metadata: { ...m, lease: undefined, model: input.model, issues: [], doneAt: new Date().toISOString() } });
    return { done: true, ...saved, next: "담당 PD가 유튜브 공정 › 주제에서 주제 후보 하나를 골라 주제를 확정합니다." };
  }
  if (m.task === "topic-formula") {
    const state = await currentTopicFormulaInput(job);
    const by = await displayName(service(), agent.ownerId, agent.name);
    const saved = await keepIssues(job, m, () => saveTopicFormula(service(), agent.ownerId, state, input.result, { by, model: input.model, jobId: job.id, team: state.source.team ?? "" }, m.market));
    await saveJob(job, { status: "done", stage: "done", metadata: { ...m, lease: undefined, model: input.model, issues: [], doneAt: new Date().toISOString() } });
    return { done: true, ...saved, next: "담당 PD가 유튜브 공정 › 주제에서 주제 후보 하나를 골라 주제를 확정합니다." };
  }
  if (m.task === "short-script") {
    const state = await currentShortScriptInput(job);
    await adCanonContext(agent, v1Stages(state).project);
    const by = await displayName(service(), agent.ownerId, agent.name);
    const saved = await keepIssues(job, m, () => saveShortScript(service(), agent.ownerId, state, input.result, { trace: m.canonTrace, by, model: input.model, jobId: job.id, team: state.source.team ?? "" }, m.market));
    await saveJob(job, { status: "done", stage: "done", metadata: { ...m, lease: undefined, model: input.model, issues: [], doneAt: new Date().toISOString() } });
    return { done: true, ...saved, next: "담당 PD가 유튜브 공정 › 대본에서 다듬고 대본을 확정합니다." };
  }
  if (m.task === "card") {
    const { record, project, cards, canon, formats } = await currentCardInput(job);
    const checked = await keepIssues(job, m, () => checkCardResult(input.result, formats, cards.production?.format === "list" && Boolean(cards.production.design?.startsWith("myin-"))));
    const committing = await saveJob(job, { stage: "card_committing", metadata: m });
    const saved = await saveCardDrafts(service(), agent.ownerId, record.team ?? "", project, checked,
      { production: cards.production, by: await displayName(service(), agent.ownerId, agent.name), model: input.model, jobId: job.id, trace: m.canonTrace, canon: canon?.version ?? "정본 없음" });
    await saveJob(committing, { status: "done", stage: "done", metadata: { ...m, lease: undefined, model: input.model, issues: [], doneAt: new Date().toISOString() } });
    await notify([agent.ownerId], "ai_result", project.id, `card-drafts:${job.id}`);
    return { done: true, ...saved, next: "담당 PD가 카드뉴스 › 카드 만들기에서 초안을 나란히 보고 하나를 골라 카드를 확정합니다." };
  }
  if (m.task === "column") {
    const state = await currentColumnInput(job);
    const materials = await columnMaterials(service(), m.sourceId).catch(() => null);
    const saved = await keepIssues(job, m, () => saveV1Column(service(), agent.ownerId, state, input.result, { trace: m.canonTrace, model: input.model, jobId: job.id, name: agent.name }, m.targetMinutes ?? 1, materials));
    await saveJob(job, { status: "done", stage: "done", metadata: { ...m, lease: undefined, model: input.model, issues: [], doneAt: new Date().toISOString() } });
    if (m.auto) await (await gptJobsModule()).publishColumnAfterUpload(m.sourceId, followOwner(agent));
    return { done: true, ...saved, next: "롱폼 사진은 칼럼에 들어갔습니다. 담당 PD가 유튜브 공정 › 쇼츠 · 칼럼에서 빈 이미지 자리만 채우고 마이인에 보냅니다." };
  }
  if (m.task === "short-copy") {
    const { state, project } = await currentShortCopyInput(job);
    const saved = await keepIssues(job, m, async () => saveShortCopy(service(), project, state.source.team ?? "", input.result,
      { userId: agent.ownerId, name: await displayName(service(), agent.ownerId, agent.name), model: input.model, jobId: job.id }));
    await saveJob(job, { status: "done", stage: "done", metadata: { ...m, lease: undefined, model: input.model, issues: [], doneAt: new Date().toISOString() } });
    return { done: true, ...saved, next: "담당자가 유튜브 공정 › 내보내기에서 제목 · 설명을 다듬고 유튜브 쇼츠로 올립니다." };
  }
  if (m.task === "short") {
    const { project, brief } = await currentShortInput(job);
    await adCanonContext(agent, project);
    const checked = await keepIssues(job, m, () => checkShortResult(input.result, brief));
    const saved = await saveShortJob(service(), project, checked, { by: await displayName(service(), agent.ownerId, agent.name), model: input.model, at: new Date().toISOString() });
    await saveJob(job, { status: "done", stage: "done", metadata: { ...m, lease: undefined, model: input.model, issues: [], doneAt: new Date().toISOString() } });
    return { done: true, ...saved, next: "담당자가 유튜브 공정 › 제작에서 장면마다 이미지를 넣고 MP4를 만듭니다." };
  }
  if (m.task === "thumbs") {
    const made = await thumbsByJob(job);
    if (!made) await keepIssues(job, m, () => { throw new ApiError(422, "THUMB_NONE_ADDED", "후보를 하나도 등록하지 않았어요. upload → PUT → add로 하나 이상 올린 뒤 complete 해 주세요."); });
    await saveJob(job, { status: "done", stage: "done", metadata: { ...m, lease: undefined, model: input.model, issues: [], doneAt: new Date().toISOString() } });
    return { done: true, made, next: "담당 PD가 기획안 › 제목 · 썸네일에서 그림과 문구를 넘기며 A · B · C를 고릅니다." };
  }
  if (m.task === "scene-notes") {
    await currentSceneNotesInput(job);
    const saved = await keepIssues(job, m, () => saveSceneNotes(service(), m.sourceId, input.result, m.noteIds ?? [], { model: input.model, jobId: job.id, name: agent.name }));
    await saveJob(job, { status: "done", stage: "done", metadata: { ...m, lease: undefined, model: input.model, issues: [], doneAt: new Date().toISOString() } });
    return { done: true, ...saved, next: "확인하는 사람이 ③ 점검 시트의 장면 의견에서 수정 전 · 후를 보고 하나씩 반영합니다. 기획표는 아직 바뀌지 않았습니다." };
  }
  if (m.task === "script-notes") {
    const { state } = await currentScriptNotesInput(job);
    const saved = await keepIssues(job, m, () => saveScriptNotes(service(), agent.ownerId, state, input.result, m.noteIds ?? [], { model: input.model, jobId: job.id, name: agent.name }));
    await saveJob(job, { status: "done", stage: "done", metadata: { ...m, lease: undefined, model: input.model, issues: [], doneAt: new Date().toISOString() } });
    return { done: true, ...saved, next: "담당 PD가 ② 원고의 구간 의견에서 원문과 수정안을 나란히 보고 반영 여부를 정합니다. 원고는 아직 바뀌지 않았습니다." };
  }
  if (m.task === "source-why") {
    const state = await currentSourceWhyInput(job);
    const saved = await keepIssues(job, m, () => saveSourceWhy(service(), agent.ownerId, state, input.result, m.inputKey));
    await saveJob(job, { status: "done", stage: "done", metadata: { ...m, lease: undefined, model: input.model, issues: [], doneAt: new Date().toISOString() } });
    return { done: true, ...saved, next: "담당 PD가 유튜브 공정 › 기획안의 구조를 가져온 영상에서 「AI 추정」 줄을 읽고 고칩니다." };
  }
  if (m.task === "direction") {
    const state = await currentDirectionInput(job);
    const saved = await keepIssues(job, m, () => saveDirection(service(), agent.ownerId, state, input.result, m.inputKey, m.direction));
    await saveJob(job, { status: "done", stage: "done", metadata: { ...m, lease: undefined, model: input.model, issues: [], doneAt: new Date().toISOString() } });
    return { done: true, ...saved, next: "담당 PD가 유튜브 공정 › 기획안의 제목 · 썸네일에서 「방향 맞음 · 벗어남」을 읽고 고칩니다." };
  }
  if (m.task === "flow") {
    const state = await currentFlowInput(job);
    const saved = await keepIssues(job, m, () => saveFlow(service(), agent.ownerId, state, input.result));
    await saveJob(job, { status: "done", stage: "done", metadata: { ...m, lease: undefined, model: input.model, issues: [], doneAt: new Date().toISOString() } });
    return { done: true, ...saved, next: "담당 PD가 유튜브 공정 › 기획안의 「영상 흐름」 목차를 읽고 고칩니다." };
  }
  if (m.task === "retitle") {
    const state = await currentRetitleInput(job);
    const saved = await keepIssues(job, m, () => saveV1Retitle(service(), agent.ownerId, state, input.result, { model: input.model, jobId: job.id, name: agent.name }, m.slot ?? "A", m.market));
    await saveJob(job, { status: "done", stage: "done", metadata: { ...m, lease: undefined, model: input.model, issues: [], doneAt: new Date().toISOString() } });
    return { done: true, ...saved, next: "담당 PD가 유튜브 공정 › 제작 › 최종 썸네일에서 후보 하나를 고르고 이유와 함께 저장합니다." };
  }
  if (m.task === "plan") {
    const state = await currentPlanInput(job);
    const { patterns, ...saved } = await keepIssues(job, m, () => saveV1Plan(service(), agent.ownerId, state, input.result, { model: input.model, jobId: job.id, name: agent.name }, m.market, m.direction));
    // 썸네일 고르기 shows the plan's new 공식 근거 videos, not the market of an older picture job (live test 2026-12-17). No candidates yet: the picture job sets it.
    const basis = sharedMarket(patterns, false, new Date().toISOString());
    if (basis && await thumbsMadeCount(state.source.id).catch(() => 0)) await keepThumbFeed({ id: state.source.id, team: state.source.team, ownerId: state.source.owner_id ?? agent.ownerId }, basis).catch(() => undefined);
    await saveJob(job, { status: "done", stage: "done", metadata: { ...m, lease: undefined, model: input.model, issues: [], doneAt: new Date().toISOString() } });
    return { done: true, ...saved, next: "lack" in saved ? "「참고 영상 부족」으로 남겼습니다. 제목 · 문구는 만들지 않았고, 담당 PD가 기획안 화면에서 보고 대표와 주제를 다시 상의합니다."
      : "담당 PD가 유튜브 공정 › 기획안에서 다듬고 기획안 컨펌을 요청합니다." };
  }
  if (m.task === "kit") {
    const state = await currentKitInput(job);
    const saved = await keepIssues(job, m, () => saveStaffKit(service(), agent.ownerId, state, input.result, { model: input.model, jobId: job.id, name: agent.name }));
    await saveJob(job, { status: "done", stage: "done", metadata: { ...m, lease: undefined, model: input.model, issues: [], doneAt: new Date().toISOString() } });
    return { done: true, ...saved, next: "담당 직원이 ⑦ 유튜브 관리에서 문안과 업로드 체크리스트를 검수합니다." };
  }
  if (m.task === "storyboard") {
    const myin = await currentStoryboardInput(job);
    const catalogTypes = diagramCatalogTypes(await readDiagramCatalog());
    const ad = myin.run.renderer === "web" ? await adBrief(myin.run.sourceId) : null;
    const photos = myin.run.renderer === "web" ? await myinRecyclePhotos(myin.run) : undefined;
    // 롱폼에서 나온 숏폼: photos GPT asked for by search words are found now (OS search), then checked like any other.
    const queried = photos ? await fillQueryPhotos(input.result, photos, m.kept?.photos) : null;
    if (queried?.closed) {
      // GPT's answer is paid for: it waits on the job, and the next press looks up only the photos still missing.
      const { closed } = queried;
      const held = Boolean(m.executor) && await saveJob(job, { metadata: { ...m, kept: { answer: input.result, photos: queried.photos } } }).then(() => true, () => false);
      throw held && closed instanceof ApiError ? new ApiError(closed.status, closed.code, `${closed.message} 써 둔 기획표는 보관했어요. 다시 누르면 남은 사진만 찾아요.`) : closed;
    }
    if (queried) m.kept = { photos: queried.photos };
    const pulling = myin.run.renderer !== "web" && myin.run.layout !== "short" && await pullingProject(myin.run.sourceId);
    const checked = await keepIssues(job, m, async () => myin.run.renderer === "r16"
      ? await checkR16Result(input.result, r16Of(myin), await projectPurpose(myin.run.sourceId))
      : myin.run.renderer === "basic"
      ? checkBasicResult(input.result, { words: myin.words, durationSeconds: myin.run.words!.durationSeconds, look: myin.run.basicLook, spoken: myinCleanScript(myin.markdown).spoken })
      : myin.run.renderer === "broll" && myin.run.settings?.look === "screen"
      ? await checkScreenResult(input.result, { words: myin.words, durationSeconds: myin.run.words!.durationSeconds, saved: myin.run.storyboardLook === "screen" ? myin.run.storyboard?.assets : undefined,
          before: myin.run.storyboardLook === "screen" ? ((await storyboardJson(service(), myin.run).catch(() => null))?.asked as { assets?: unknown } | undefined)?.assets : undefined })
      : myin.run.renderer === "broll"
      ? await checkBrollResult(input.result, { words: myin.words, durationSeconds: myin.run.words!.durationSeconds, runId: myin.record.id, look: myin.run.settings?.look, tracks: (await brollTracks(service(), myin.run)).known })
      : myin.run.renderer === "web"
      ? recycledWebShort(checkWebShortResult(queried ? queried.result : input.result, { words: myin.words, script: webShortScript(myin.markdown), headCopy: myin.headCopy, durationSeconds: myin.run.words!.durationSeconds, ad: Boolean(ad), format: myin.run.shortFormat, ...(ad ? { adCard: { name: ad.product, line: ad.appeal } } : {}) }),
        photos && [...photos, ...queried!.found.map((url) => ({ url }))], queried?.issues)
      : myin.run.layout === "short"
      ? checkShortStoryboardResult(input.result, { words: myin.words, speech: myin.speech, headCopy: myin.headCopy, durationSeconds: myin.run.words!.durationSeconds, diagrams: DIAGRAM_CATALOG })
      : checkMyinStoryboardResult(input.result, myin.words, catalogTypes, myin.speech, pulling, await frontBack(myin.run.sourceId)));
    await saveMyinStoryboard(service(), myin.record, myin.run, { storyboard: checked.storyboard, assets: checked.assets, reasons: checked.reasons,
      fuzzy: checked.fuzzy, notes: checked.notes, reading: (checked as { reading?: string[] }).reading, model: input.model, since: m.claimedAt });
    if (myin.run.renderer === "broll") await markBrollUsed(checked.storyboard, myin.record.id).catch(() => undefined);
    if (myin.run.renderer === "r16") await markBrollUsed({ scenes: r16ClipIds(checked.storyboard).map((id) => ({ id })) }, myin.record.id).catch(() => undefined);
    await saveJob(job, { status: "done", stage: "done", metadata: { ...m, kept: undefined, lease: undefined, model: input.model, issues: [], doneAt: new Date().toISOString() } });
    return { done: true, scenes: (checked.storyboard.scenes as unknown[]).length, fuzzyCues: checked.fuzzy.length, next: `${myin.run.settings?.confirm === "person" || myin.run.layout === "short" ? "담당자가 제작 화면에서 기획표를 확인합니다" : "OS 검사를 통과했으면 저절로 다음 단계로 갑니다"}. 미리보기가 나오면 담당자가 제작 화면에서 확인합니다.` };
  }
  const { automation, segments } = await currentInput(job);
  const { plan, pronunciation } = await keepIssues(job, m, () => ({
    plan: checkScenePlan(input.result.plan, segments, 422),
    pronunciation: checkPronunciation(input.result.pronunciation, segments, 422),
  }));
  const source = automation.state.source;
  const rest = { ...source.metadata };
  delete rest.narratedScenePlanDraft;
  const now = new Date().toISOString();
  const narratedScenePlan = { inputKey: m.inputKey, model: input.model, templateVersion: YOUTUBE_VISUAL_TEMPLATE_VERSION,
    plan, pronunciation, segmentCount: segments.length, generatedAt: now, judgmentMode: "advisory_only",
    author: { type: "staff_ai", ownerId: agent.ownerId, model: input.model, jobId: job.id } };
  const { data: saved, error } = await service().from("os_records").update({ metadata: { ...rest, narratedScenePlan }, updated_by: agent.ownerId })
    .eq("id", source.id).eq("version", source.version).is("archived_at", null).select("id").maybeSingle();
  if (error) throw dbError();
  if (!saved) throw new ApiError(409, "AUTOMATION_INPUT_CHANGED", "그사이 콘텐츠가 바뀌었습니다. 같은 결과로 다시 complete 해 주세요.");
  await saveJob(job, { status: "done", stage: "done", metadata: { ...m, lease: undefined, model: input.model, issues: [], doneAt: now } });
  return { done: true, scenes: segments.length, unresolved: plan.unresolved.length, pronunciationReady: pronunciation.ready };
}

async function completeScriptJob(agent: RequestActor, job: OsRecord, m: JobMeta, input: Extract<z.infer<typeof staffJobWorkerSchema>, { action: "complete" }>) {
  await currentScriptInput(job);
  const saved = await keepIssues(job, m, () => {
    const parsed = scriptBundleSchema.safeParse(input.result);
    if (!parsed.success) throw new ApiError(422, "SCRIPT_BUNDLE_INVALID", `제출 묶음 형식이 맞지 않습니다: ${parsed.error.issues.slice(0, 10).map((issue) => `${issue.path.join(".") || "result"} ${issue.message}`).join(" / ")}`);
    return saveScriptBundle({ supabase: service(), id: agent.ownerId, name: agent.name }, m.sourceId, parsed.data, { type: "staff_ai", model: input.model, jobId: job.id, trace: m.canonTrace, targetMinutes: m.targetMinutes ?? 10 });
  });
  await saveJob(job, { status: "done", stage: "done", metadata: { ...m, lease: undefined, model: input.model, issues: [], doneAt: new Date().toISOString() } });
  return { done: true, ...saved, next: "담당 직원이 ② 원고 화면에서 읽고 확인한 뒤 대표 최종 승인으로 넘깁니다." };
}

/** lastAnswer: a GPT 초안 that never fit the card keeps its last answer on the job (OS record, not logs) so the shape can be fixed from it. */
export async function failStaffJob(agent: RequestActor, input: Extract<z.infer<typeof staffJobWorkerSchema>, { action: "fail" }>, extra?: { lastAnswer?: string }) {
  const job = await ownJob(agent, input.jobId);
  const m = liveLease(job, input.lease);
  if (m.task === "image-creative" && !leaseLive(m.lease)) throw new ApiError(409, "STAFF_AI_JOB_LEASE", "작업 시간이 지났어요. 목록에서 다시 가져와 주세요.");
  await saveJob(job, { status: "blocked", stage: "failed", metadata: { ...m, lease: undefined, failReason: input.reason, ...(extra?.lastAnswer ? { lastAnswer: extra.lastAnswer.slice(0, 8000) } : {}) } });
  return { closed: true };
}

/** Upload only to the current personal image job; the existing agent scope and lease apply to every operation. */
export const imageAssetWorkerSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("prepare"), jobId: z.string().uuid(), lease: z.string().uuid(), mimeType: z.enum(["image/png", "image/jpeg"]), fileSize: z.number().int().positive().max(5 * 1024 * 1024) }).strict(),
  z.object({ action: z.literal("commit"), jobId: z.string().uuid(), lease: z.string().uuid(), path: z.string().max(200), receipt: z.string().uuid() }).strict(),
]);
export async function imageAssetForJob(agent: RequestActor, input: z.infer<typeof imageAssetWorkerSchema>) {
  const job = await ownJob(agent, input.jobId), m = liveLease(job, input.lease);
  if (m.task !== "image-creative" || !leaseLive(m.lease)) throw new ApiError(409, "IMAGE_JOB_LEASE", "진행 중인 내 이미지 작업에서만 파일을 넣을 수 있어요.");
  const { record, request } = await currentImageInput(job);
  if ("phase" in request || m.imagePhase === "copy") throw new ApiError(409, "IMAGE_JOB_PHASE", "포맷 추천과 카피 작성에는 파일을 올릴 수 없어요.");
  return input.action === "prepare" ? prepareImageAsset(record, input.mimeType, input.fileSize, input.lease)
    : commitImageAsset(record, input.path, input.receipt, input.lease, job.id);
}
