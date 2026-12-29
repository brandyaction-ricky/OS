import { adCopyIssues, adDisposition, adDraftMissing } from "@/lib/ad-production";
import { processBundle } from "@/lib/youtube-process/canon-trace";
import { finishedCardPublication } from "@/lib/cardnews/cards";
import { createHash, randomUUID } from "node:crypto";
import { getSharp } from "next/dist/server/image-optimizer";
import { z } from "zod";
import { ApiError } from "@/lib/http";
import { createServiceSupabase } from "@/lib/supabase/server";
import type { OsRecord } from "@/lib/record-types";
import { narrationFromMarkdown } from "@/lib/youtube-narration-document";
import { editableFields } from "@/lib/youtube-process/confirm";
import { mayTrash, parseYoutubeRef, projectFromRecord, projectName, type YpGate, type YpKind, type YpProject, type YpRole } from "@/lib/youtube-process/project";
import { AI_NOTE_MAX, keepReplaced, oneArrow, pickFrame,
  confirmPlan, draftMissing, hiddenTagsOf, lateMakeOk, outlineMissing, PLAN_FIELD_KEY, ypPullStyle, ypR16, ypScriptLocked, SCRIPT_LOCKED, ypViewFamily, scriptFromPlan, scriptKey, SLOTS, stageData, STAGE_RECORD, thumbsMissing, withScriptVersion, withNotePatch,
  columnSignature, type YpColumn, type YpColumnItem, type YpColumnMyin, type YpMake, type YpOutline, type YpPlan, type YpStageKind, type YpStages, type YpUpload,
  lookMissing, lookPlan, pageMismatch, startLook, ypPurposeNow,
} from "@/lib/youtube-process/stages";
import { heldThumbs } from "@/lib/youtube-process/copy";
import { checkColumnHtml, cleanColumnHtml, columnForMyin, columnShorts, type ColumnFill } from "@/lib/seo-column";
import { shortsAction } from "@/lib/youtube-process/short";
import { FLOW_MAX } from "@/lib/youtube-process/flow";
import { FIT_WHY_MAX, GIVES_MAX, withPromise } from "@/lib/youtube-process/direction";
import { LEADS, SAME_MAX, WHY_FIELDS } from "@/lib/youtube-process/sources";
import { thumbEditSchema, thumbSavedEditSchema } from "@/lib/youtube-process/thumb-edit";
import { THUMB_FRAMES } from "@/lib/youtube-process/thumb-style";
import { GateError } from "@/lib/youtube-process/confirm";
import { markReviewed, MAX_REVIEWERS, reviewerInput, setReviewers, type YpReviewer } from "@/lib/youtube-process/reviewers";
import type { RequestActor } from "./auth";
import { assertSpokenScript } from "./youtube-script-canon";
import { placesMissing, placesMissingText } from "@/lib/youtube-page-places";
import { review2Missing, reviewOf, stepNotesMissing, viewStepsMissing } from "@/lib/youtube-script-steps";
import { ARTICLE_SITE_NAME, callArticles, MYIN_BODY_MAX, MYIN_SLUG, myinSourceId, type ArticleSite, type MyinArticle } from "./myin-articles";
import { projectCard } from "./channel-canon";
import { readChannelStyles } from "./youtube-channel-styles";
import { channelOf } from "@/lib/youtube-process/channel-style";
// The 숏폼 대본 modules import this one (and, through the YouTube search, the 틈새 board's ypUuid at load time), so they are loaded on use.
const shortScriptModule = () => import("./youtube-process-short-script");
const shortRefsModule = () => import("./youtube-process-short-refs");
const gptJobsModule = () => import("./youtube-gpt-jobs");
const cardsModule = () => import("./youtube-process-cards");
import { shortScriptMissing } from "@/lib/youtube-process/short-script";
import { PD_TESTS } from "@/lib/youtube-process/pd-check";
import { chapterMissing } from "@/lib/myin-script";
import { newsClipsMissing, newsJobInserts } from "@/lib/youtube-process/news-format";
import { withLegacyCardEvidence, actOnGate, confirmActionSchema, confirmYoutubeGate, conflict, gateActionSchema, getYoutubeProject, notify, readFailed, saveProject } from "./youtube-process";

// 유튜브 공정 v1 stage records (지시서 6-1): each step keeps its own child record, so a 대표 decision on the project and a PD
// edit on a step never fight over one version number.
type Supabase = RequestActor["supabase"];
export const MEDIA_BUCKET = "os-content-media";
const STAGE_TYPES = ["content_package", "content_script"];
// MYIN_RUN_KIND in myin-run.ts and SHORTFORM_RENDER_KIND in shortform-render.ts (not imported: both read this module through the automation input).
const MYIN_RUN_KIND = "youtube_myin_v13";
const SHORT_RENDER_KIND = "shortform_render_v1";
/** A stable record id from a seed (the shortform card of a 숏폼 project or of a longform clip). */
export const ypUuid = (seed: string) => { const key = createHash("sha256").update(seed).digest("hex"); return `${key.slice(0, 8)}-${key.slice(8, 12)}-5${key.slice(13, 16)}-a${key.slice(17, 20)}-${key.slice(20, 32)}`; };
export const shortCardId = (projectId: string) => ypUuid(`yp-short:${projectId}`);

/** The four step records of a project; a step nobody saved yet reads as its empty shape (id null, version 0). */
/** A project's stage rows; needs only its id, so the bundle reads them beside the project. */
export async function stageRows(supabase: Supabase, projectId: string): Promise<OsRecord[]> {
  const { data, error } = await supabase.from("os_records").select("*").eq("parent_id", projectId).in("record_type", STAGE_TYPES).is("archived_at", null).order("created_at", { ascending: false }).limit(50);
  if (error) throw readFailed();
  return (data ?? []) as OsRecord[];
}
export async function readStages(supabase: Supabase, project: YpProject, rows?: Promise<OsRecord[]>): Promise<YpStages & { records: OsRecord[] }> {
  const records = await (rows ?? stageRows(supabase, project.id));
  const pick = <K extends YpStageKind>(kind: K) => {
    const spec = STAGE_RECORD[kind];
    const record = records.find(row => row.record_type === spec.recordType && row.metadata?.[spec.key] === spec.value);
    return { id: record?.id ?? null, version: record?.version ?? 0, data: stageData(kind, record?.metadata?.yp, project.yp.topic.type) };
  };
  const stages = { plan: pick("plan"), outline: pick("outline"), make: pick("make"), upload: pick("upload"), column: pick("column"), shortTopics: pick("shortTopics"), shortScript: pick("shortScript"), review2: pick("review2"), screenCheck: pick("screenCheck"), topicResearch: pick("topicResearch"), cards: pick("cards"), records };
  stages.plan.data = withPromise(stages.plan.data, project.yp.topic); // 영상 방향: 약속 is kept once, on the 주제
  // 채널별 롱폼 형식 (2026-12-14): a longform 기획안 not yet confirmed and with no 영상 형식 picked starts in its channel's look — 키풀링 · 키
  // 콘텐츠 in 관점형 (대표 2026-12-22, startLook).
  if (project.yp.topic.type === "anim" && !stages.plan.data.format && !stages.plan.data.confirmed) {
    const look = startLook(channelOf((await readChannelStyles()).styles, project.yp.topic.channel)?.longform, project.yp.topic.role);
    if (look) stages.plan.data = { ...stages.plan.data, ...lookPlan(look) };
  }
  // 키콘텐츠 (대표 2026-12-29 「레드 컬러가 기본 스타일」): on the 기본 채널 its 기획안 starts on the r16 engine, which draws in 브랜디액션's red; the PD can still switch.
  if (project.yp.topic.type === "anim" && project.yp.topic.role === "판매형" && !stages.plan.data.engine && !stages.plan.data.confirmed && ypPullStyle(stages.plan.data) === "view"
    && (!project.yp.topic.channel || (await readChannelStyles()).styles[0]?.id === project.yp.topic.channel)) stages.plan.data = { ...stages.plan.data, engine: "r16" };
  // 4-5: a 촬영 원고 starts from the 기획안 영상 흐름. 기획안 글은 원고가 아니다 (대표 2026-12-20): an 자동 영상's 원고 칸 starts
  // empty, since the seeded 논점·재료 lines, turned into speech one sentence at a time, went to the voice as a 원고 nobody wrote.
  if (!stages.outline.id && stages.plan.data.opening && project.yp.topic.type !== "anim") stages.outline.data = { ...stages.outline.data, script: scriptFromPlan(stages.plan.data) };
  return stages;
}

export interface YpFinal { v: number; at: string; source: "myin" | "short" | "upload"; name: string; bytes: number; durationSeconds: number | null; runId?: string; path?: string; aspect?: "1:1" | "4:5"; quick?: true }
type RunFinal = { at: string; bytes: number; durationSeconds: number; quick?: true };
/** Every final in time order: the OS-made 마이인 finals (from their runs), a 숏폼's MP4s from the render PC, and the files uploaded by hand. */
type RunRow = { id: string; stage: string | null; metadata: Record<string, unknown> | null };
/** The 마이인 runs of a project (its finals); needs only the id, so the bundle reads them beside the project. */
export async function finalRunRows(supabase: Supabase, projectId: string): Promise<RunRow[]> {
  const { data, error } = await supabase.from("os_records").select("id,stage,metadata").eq("parent_id", projectId).eq("record_type", "ai_job")
    .eq("metadata->>kind", MYIN_RUN_KIND).is("archived_at", null).limit(50);
  if (error) throw readFailed();
  return (data ?? []) as RunRow[];
}
export async function readFinals(supabase: Supabase, projectId: string, make: YpMake, kind?: YpKind | null, runRows?: Promise<RunRow[]>): Promise<YpFinal[]> {
  const data = await (runRows ?? finalRunRows(supabase, projectId));
  // 숏폼 too since 2026-10-28: made from its confirmed 대본 by the vertical engine.
  // 완성본 후보 (유쓰 요청 2/8, 2026-11-02): every finished video a run made stays a version — the earlier ones too, and the last one
  // while the video is being made again.
  const runs = (data ?? []).flatMap(row => [...((row.metadata?.finals ?? []) as RunFinal[]), ...(row.metadata?.final ? [row.metadata.final as RunFinal] : [])].map(final =>
    ({ at: final.at, source: "myin" as const, name: kind === "short" ? "숏폼 MP4" : "final_myin.mp4", bytes: final.bytes, durationSeconds: final.durationSeconds, runId: row.id as string,
      ...(final.quick ? { quick: true as const } : {}) })));
  if (kind === "short") {
    // The 숏폼 card belongs to the project owner; the caller has already been allowed to the project. The video link checks the run's signature.
    const { data: renders, error: renderError } = await createServiceSupabase().from("os_records").select("id,updated_at,metadata").eq("record_type", "ai_job").eq("metadata->>kind", SHORT_RENDER_KIND)
      .eq("metadata->>itemId", shortCardId(projectId)).eq("status", "done").is("archived_at", null).limit(50);
    if (renderError) throw readFailed();
    // A 1:1 square or 4:5 portrait ad (2026-10-25) is a final of its own; screens pick the latest 9:16 one for Shorts and show the ad sizes beside it.
    const adName = { "1:1": "숏폼 MP4 · 정사각형", "4:5": "숏폼 MP4 · 4:5 세로" } as const;
    const made = (renders ?? []).map(row => {
      const aspect = row.metadata?.plan?.aspect as keyof typeof adName | undefined;
      return { at: row.updated_at as string, source: "short" as const, name: aspect && adName[aspect] ? adName[aspect] : "숏폼 MP4", bytes: Number(row.metadata?.bytes ?? 0),
        durationSeconds: Number(row.metadata?.plan?.duration ?? 0) || null, runId: row.id as string, ...(aspect && adName[aspect] ? { aspect } : {}) };
    });
    const uploads = make.finals.map(item => ({ at: item.at, source: "upload" as const, name: item.name, bytes: item.bytes, durationSeconds: null, path: item.path }));
    return [...runs, ...made, ...uploads].sort((a, b) => a.at.localeCompare(b.at)).map((item, index) => ({ ...item, v: index + 1 }));
  }
  const uploads = make.finals.map(item => ({ at: item.at, source: "upload" as const, name: item.name, bytes: item.bytes, durationSeconds: null, path: item.path }));
  return [...runs, ...uploads].sort((a, b) => a.at.localeCompare(b.at)).map((item, index) => ({ ...item, v: index + 1 }));
}

export async function youtubeProjectBundle(actor: RequestActor, id: string) {
  // 대표 12-17 「페이지별 로딩 속도」: the stage and run rows need only the id, so they are read beside the project instead of after it.
  // A project this person may not open still fails the whole answer (getYoutubeProject throws before anything is returned).
  const rows = stageRows(actor.supabase, id), runs = finalRunRows(actor.supabase, id);
  rows.catch(() => undefined); runs.catch(() => undefined);
  const project = await getYoutubeProject(actor, id);
  const { plan, outline, make, upload, column, shortTopics, shortScript, review2, screenCheck, topicResearch, cards } = await readStages(actor.supabase, project, rows);
  return { project, stages: { plan, outline, make, upload, column, shortTopics, shortScript, review2, screenCheck, topicResearch, cards }, finals: await readFinals(actor.supabase, project.id, make.data, project.yp.topic.type, runs),
    ...(project.yp.topic.type === "short" ? { formulas: await (await shortScriptModule()).readShortFormulas(createServiceSupabase()) } : {}) };
}

// ── Saving a step ──
const assetPath = (projectId: string, kind: string) => new RegExp(`^youtube/${projectId}/${kind}/[0-9a-f-]{36}\\.[a-z0-9]+$`);
const text = (max: number) => z.string().max(max);
const refSchema = z.object({ url: z.string().url().max(300), videoId: z.string().max(20).optional(), title: z.string().max(200).optional(), gives: text(GIVES_MAX).optional() }).strict();
// 구조를 가져온 영상 (요청 2026-12-22): kept inside its 제목 · 썸네일 candidate.
const sourceVideo = { url: z.string().url().max(300), videoId: z.string().regex(/^[\w-]{11}$/), title: text(200).optional(), channel: text(120).optional(), views: z.number().int().min(0).optional(),
  subscribers: z.number().int().min(0).nullable().optional(), median: z.number().min(0).nullable().optional() };
// 왜 눌렸나 (요청 2026-12-22): the reason, what we take and what we cannot; ai = the lines still as the AI wrote them.
const sourceSchema = z.object({ ...sourceVideo, at: text(40).optional(), structure: text(200).optional(), copy: text(200).optional(), lead: z.enum(LEADS).optional(), helped: z.array(z.enum(LEADS)).max(LEADS.length).optional(),
  basis: text(200).optional(), cannot: text(200).optional(), gives: text(GIVES_MAX).optional(), ai: z.array(z.enum(WHY_FIELDS)).max(WHY_FIELDS.length).optional(), same: z.array(z.object(sourceVideo).strict()).max(SAME_MAX).optional() }).strict();
// 방향 맞음 · 벗어남 (요청 2026-12-22): one judgement for exactly these words, under one direction (directionKey).
const fitSchema = z.object({ dir: text(20), text: text(200).optional(), on: z.boolean().optional(), why: text(FIT_WHY_MAX).optional(), ai: z.literal(true).optional() }).strict();
const statSchema = z.object({ fact: text(200), value: text(40), unit: text(20), period: text(20), table: text(120), organization: text(60),
  sourceUrl: z.string().max(300).regex(/^https:\/\/kosis\.kr\//) }).strict();
const thumbSchema = z.object({ id: text(40), mode: z.enum(["img", "text"]), path: text(300).optional(), screen: text(500).optional(), copy: text(120).optional(),
  pick: z.object({ candidate: z.string().uuid(), accent: text(20).optional(), diff: z.enum(["카피", "그림", "배치"]).optional(), frame: z.enum(THUMB_FRAMES).optional(), flip: z.boolean().optional(), extras: thumbEditSchema.shape.extras, kickerAt: thumbEditSchema.shape.kickerAt, look: thumbEditSchema.shape.look, label: thumbEditSchema.shape.label, kickerInk: thumbEditSchema.shape.kickerInk }).strict().optional(), source: sourceSchema.optional(), fit: fitSchema.optional() }).strict();
export const stagePatchSchemas = {
  plan: z.object({ titles: z.array(z.object({ id: text(40), text: text(200), source: sourceSchema.optional(), fit: fitSchema.optional() }).strict()).min(1).max(12), thumbs: z.array(thumbSchema).min(1).max(8),
    flow: text(FLOW_MAX), opening: text(2000), body: text(6000), closing: text(2000), note: text(AI_NOTE_MAX), extraRefs: z.array(refSchema).max(50), stats: z.array(statSchema).max(3), format: z.enum(["keypulling", "pulling", "broll", "key"]), pullStyle: z.enum(["view", "lecture", "basic", "news"]), voiceStyle: z.enum(["base", "bright", "m2", "l2"]), engine: z.enum(["base", "r16"]), aiDraft: z.null() }).partial().strict(),
  outline: z.object({ spec: z.object({ runtimeMin: z.number().int().min(1).max(120).nullable(), res: text(60), fps: text(60), ratio: text(60) }).strict(),
    script: text(120_000), saveVersion: z.literal(true), restore: z.number().int().positive(),
    // 최신정보형 클립 준비: the whole list each save (address, part in seconds, 화면 출처 표기).
    clips: z.array(z.object({ n: z.number().int().min(1).max(50), url: z.string().trim().max(500).refine(value => !value || /^https?:\/\//.test(value), "영상 주소는 http로 시작해야 해요"),
      start: z.number().min(0).max(36_000), end: z.number().min(0).max(36_000), label: text(80) }).strict()).max(30),
    // 구간 의견: write one, set one aside (or back), or put the AI's text for one into the 원고.
    note: z.object({ quote: z.string().trim().min(1).max(600), before: text(80), after: text(80), text: z.string().trim().min(1).max(1000),
      decision: z.object({ key: z.string().regex(/^[a-f0-9]{8}$/), issue: z.string().regex(/^[a-f0-9]{8}$/), action: z.enum(["adopt", "revise", "ignore"]),
        gate: z.number().int().min(1).max(20).optional(), reason: z.string().trim().max(1000).optional() }).strict().optional() }).strict(),
    noteState: z.object({ id: text(40), state: z.enum(["open", "dismissed"]) }).strict(), applyNote: text(40), applyNotes: z.array(text(40)).min(1).max(20),
    // 말투 기계 검사: the owner keeps one caught 낭독 line as it is (a quote, a name); the record stays.
    styleKeep: z.object({ line: z.string().trim().min(1).max(1000) }).strict(),
    // 원고 쓰는 12단계: what 7단계 (읽은 절) and 10단계 (따로 검사) leave.
    stepNotes: z.object({ read: text(1000), review: text(1000) }).partial().strict(),
    // 6단계 관점 한 장: the page as it is on screen; confirm = the owner's 확인 (only the owner may).
    viewpoint: z.object({ md: z.string().trim().min(1).max(20_000), confirm: z.boolean(), pair: z.string().trim().max(200).optional() }).strict(),
    // 키 세 포맷 (키콘텐츠, 대표 2026-12-22): 방법형 · 원인형 · 비교형, until the 관점 한 장 is confirmed.
    keyForm: z.enum(["method", "cause", "compare"]),
    // PD 체크표: the eleven lines (✓ · ✗ · 해당 없음, a ✗ with its reason), the length note and the tests this video carries.
    pdCheck: z.object({ rows: z.record(z.string().regex(/^(?:[1-9]|1[01])$/), z.object({ mark: z.enum(["ok", "bad", "na"]), why: z.enum(["script", "canon"]).optional(), memo: text(300).optional() }).strict()
      .refine(row => row.mark !== "bad" || row.why, "✗에는 사유(원고 문제 · 정본 문제)를 골라 주세요.")), length: text(300), tests: z.array(z.enum(PD_TESTS)).max(PD_TESTS.length), lines: z.literal("news").optional() }).strict() }).partial().strict(),
  make: z.object({ editDue: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/), editDueWhy: text(200), status: z.enum(["prep", "shoot", "edit", "done"]),
    thumb: z.object({ slot: z.enum(SLOTS), path: text(300), name: text(240), edit: thumbSavedEditSchema.optional() }).strict(), addFinal: z.object({ path: text(300), name: text(240), bytes: z.number().int().positive() }).strict(),
    aTitle: text(100), aReason: text(200),
    // 최종 썸네일 [고치기]: one slot's title and thumbnail copy (both empty = back to the confirmed pair).
    pair: z.object({ slot: z.enum(SLOTS), title: text(100), copy: text(80), reason: text(200) }).strict() }).partial().strict(),
  upload: z.object({ utm: z.object({ cat: text(20), dest: text(30), camp: text(30), next: text(300), short: text(200), url: text(500).optional(),
      nextNote: text(100).optional(), others: z.array(z.object({ note: text(100), url: text(500) }).strict()).max(5).optional() }).strict(),
    srt: z.object({ path: text(300), name: text(240) }).strict().nullable(), desc: text(5000), pinned: text(2000), privacy: z.enum(["private", "unlisted", "public"]), title: text(100),
    publishAt: z.string().datetime().nullable(), ai: z.enum(["yes", "no"]).nullable(), autoOff: z.boolean(),
    checked: z.array(z.number().int().min(0).max(29)).max(30) }).partial().strict(),
  // On one column (item): its HTML edited by hand, one place filled (or emptied with neither path nor url), or the column taken out.
  // HTML without an item adds a column pasted by hand.
  column: z.object({ item: text(40), html: text(150_000), remove: z.literal(true),
    fill: z.object({ slot: z.enum(["hero", "1", "2", "3", "video"]), path: text(300).optional(), url: z.string().url().max(1000).optional(), name: text(240).optional() }).strict() }).partial().strict(),
} as const;
export const stageSaveSchema = z.object({ expectedVersion: z.number().int().min(0), patch: z.record(z.unknown()) }).strict();
type Patch<K extends keyof typeof stagePatchSchemas> = z.infer<(typeof stagePatchSchemas)[K]>;

const locked = (message: string) => new ApiError(409, "STAGE_LOCKED", message);
function assertPlanEditable(project: YpProject, patch: Patch<"plan">) {
  const fields = editableFields(project, "draft");
  if (fields === "all") return;
  if (project.yp.gates.draft.state === "wait") throw new ApiError(409, "GATE_WAITING", "대표 컨펌을 기다리는 중이라 고칠 수 없어요. 요청을 취소하면 고칠 수 있어요.");
  const keys = (Object.keys(patch) as (keyof typeof PLAN_FIELD_KEY)[]).filter(key => key in PLAN_FIELD_KEY);
  if (!fields.length || keys.some(key => !fields.includes(PLAN_FIELD_KEY[key])))
    throw project.yp.gates.draft.state === "changes" ? new ApiError(409, "FIELD_LOCKED", "대표가 수정 요청에서 고른 칸만 고칠 수 있어요.") : locked("기획안은 대표 컨펌을 받아 확정됐어요.");
}
function assertMakeEditable(project: YpProject, patch: Patch<"make">, uploaded: boolean) {
  if (project.yp.stage === "make") return;
  if (lateMakeOk(project.yp.stage, uploaded, patch)) return;
  if (project.yp.stage !== "review") throw locked(project.yp.stage === "upload" || project.yp.stage === "done" ? "최종 검토 컨펌이 끝나 제작은 고칠 수 없어요." : "구성안을 마치면 제작이 열려요.");
  const fields = editableFields(project, "review");
  if (fields === "all") return;
  if (project.yp.gates.review.state === "wait") throw new ApiError(409, "GATE_WAITING", "최종 검토 컨펌을 기다리는 중이라 고칠 수 없어요. 요청을 취소하면 고칠 수 있어요.");
  const needs = [patch.addFinal ? "make.final" : "", patch.thumb || patch.pair ? "make.thumbs" : ""].filter(Boolean);
  if (needs.some(key => !fields.includes(key))) throw new ApiError(409, "FIELD_LOCKED", "대표가 수정 요청에서 고른 칸만 고칠 수 있어요.");
}

function nextPlan(current: YpPlan, patch: Patch<"plan">, projectId: string): YpPlan {
  for (const thumb of patch.thumbs ?? []) if (thumb.path && !assetPath(projectId, "plan_thumb").test(thumb.path) && !current.thumbs.some(held => held.path === thumb.path)) throw new ApiError(400, "ASSET_PATH_INVALID", "썸네일 후보 파일을 다시 올려 주세요.");
  const { aiDraft, ...fields } = patch;
  // [이 초안으로 바꾸기] sends the draft's fields and aiDraft: null together.
  return { ...current, ...fields, ...(aiDraft === null ? { aiDraft: undefined } : {}) };
}
function nextOutline(current: YpOutline, patch: Patch<"outline">, actor: RequestActor, now: string, purpose: YpRole, basic = false): YpOutline {
  let outline: YpOutline = { ...current, ...(patch.spec ? { spec: patch.spec } : {}), ...(patch.script !== undefined ? { script: oneArrow(patch.script) } : {}), ...(patch.clips ? { clips: patch.clips } : {}) };
  // 원고 전체를 새로 붙이면 (제작 QA 12-23) the one it replaces is kept as a version, and the new one becomes the current version.
  if (patch.script !== undefined && !patch.restore) outline = keepReplaced(outline, current.script, actor.name, now);
  if (patch.restore) {
    const version = outline.versions.find(item => item.v === patch.restore);
    if (!version) throw new ApiError(404, "SCRIPT_VERSION_NOT_FOUND", "그 버전을 찾지 못했어요.");
    outline = withScriptVersion(outline, version.md, actor.name, now, "restore");
  } else if (patch.saveVersion && outline.versions === current.versions) outline = withScriptVersion(outline, outline.script, actor.name, now, "manual");
  if (patch.note || patch.noteState || patch.applyNote || patch.applyNotes) {
    try { outline = withNotePatch(outline, patch, actor.name, now, randomUUID().slice(0, 8)); }
    catch (error) { throw new ApiError(409, "NOTE_NOT_SAVED", error instanceof Error ? error.message : "의견을 저장하지 못했어요."); }
  }
  if (patch.styleKeep) {
    // Whoever may save the 구성안 keeps a line, like the 확인 itself (대표 2026-12-18: 원고는 채널 담당자가 확인); who and when stay on the line.
    const line = patch.styleKeep.line;
    if (!(outline.styleKeeps ?? []).some(keep => keep.line === line)) outline = { ...outline, styleKeeps: [...(outline.styleKeeps ?? []), { line, by: actor.name, at: now }] };
  }
  if (patch.stepNotes) outline = { ...outline, stepNotes: { ...outline.stepNotes, ...patch.stepNotes } };
  if (patch.keyForm) {
    if (purpose !== "판매형") throw new ApiError(409, "KEY_FORM_NOT_KEY", "키 포맷은 영상 목적이 키콘텐츠일 때만 골라요.");
    if (outline.viewpoint?.confirmedAt) throw new ApiError(409, "FIELD_LOCKED", "관점 한 장을 확인한 뒤에는 키 포맷이 잠겨요. 바꾸려면 관점 한 장을 고쳐 적어 저장하면 확인이 풀려요.");
    outline = { ...outline, keyForm: patch.keyForm };
  }
  if (patch.viewpoint) {
    const old = outline.viewpoint, md = patch.viewpoint.md, pair = patch.viewpoint.pair ?? old?.pair ?? "";
    // A changed page is a new page (by whoever changed it) and is not confirmed until someone confirms it again.
    // Whoever may save the 구성안 confirms it, as the PD confirms their own steps (요청 12-18: 사람이 확인하는 구간이라 담당자가 확인).
    // A changed 개념어 쌍 also takes the 확인 off (영상 QA 5/7).
    const same = old?.md === md && (old?.pair ?? "") === pair;
    // An edited page is one for the purpose (and 키 포맷) picked now; the page as it was may not be confirmed for another one.
    const { confirmedAt: _at, confirmedBy: _by, pair: _pair, ...rest } = old?.md === md ? old : { md, by: actor.name, at: now, role: purpose, ...(purpose === "판매형" && outline.keyForm ? { keyForm: outline.keyForm } : {}) };
    const other = patch.viewpoint.confirm ? pageMismatch(purpose, outline.keyForm, rest) : "";
    if (other) throw new ApiError(409, "VIEWPOINT_OTHER_PURPOSE", `${other}. 내 AI로 다시 만들거나 고쳐 적은 뒤 확인해 주세요.`);
    // 베마이 (요청 2026-12-28): 썸네일 낱말 · 예시 · 비유 · 근거 문서 are settled on the page, not found missing in the 원고.
    const empty = basic && patch.viewpoint.confirm ? placesMissingText(placesMissing(md)) : "";
    if (empty) throw new ApiError(409, "VIEWPOINT_PLACES", `${empty}. 그 뒤에 확인해 주세요.`);
    const page = { ...rest, ...(pair ? { pair } : {}) };
    outline = { ...outline, viewpoint: patch.viewpoint.confirm ? { ...page, confirmedAt: now, confirmedBy: actor.name } : same ? old : page };
  }
  if (patch.pdCheck) {
    // The 정본 묶음 of the AI draft this 원고 grew from, so a PD's 정본 문제 lands beside the AI 검수 of the same 묶음.
    const ai = [...outline.versions].reverse().find(item => item.why === "ai");
    const bundle = processBundle(ai?.trace) ?? (ai && ai.at === outline.ai?.at ? outline.ai.canonBundle || undefined : undefined);
    outline = { ...outline, pdCheck: { ...patch.pdCheck, key: scriptKey(outline.script), v: outline.versions.at(-1)?.v ?? 0, at: now, by: actor.name, ...(bundle ? { bundle } : {}) } };
  }
  return outline;
}
function nextMake(current: YpMake, patch: Patch<"make">, actor: RequestActor, now: string, projectId: string): YpMake {
  const make: YpMake = { ...current };
  if (patch.editDue !== undefined && patch.editDue !== current.editDue) {
    make.log = [{ at: now, by: actor.name, from: current.editDue, to: patch.editDue, why: patch.editDueWhy?.trim() ?? "" }, ...current.log].slice(0, 20);
    make.editDue = patch.editDue;
  }
  if (patch.status) { make.status = patch.status; make.statusAt = { ...current.statusAt, [patch.status]: now }; }
  if (patch.thumb) {
    if (!assetPath(projectId, "thumb").test(patch.thumb.path)) throw new ApiError(400, "ASSET_PATH_INVALID", "썸네일 파일을 다시 올려 주세요.");
    // A finished thumbnail put in by hand keeps the slot's frame edit (full), so 「우리 틀로 돌아가기」 can render it again.
    const before = current.thumbs[patch.thumb.slot]?.edit;
    const edit = patch.thumb.edit ? { ...patch.thumb.edit, full: undefined } : before ? { ...before, full: true } : undefined;
    make.thumbs = { ...current.thumbs, [patch.thumb.slot]: { path: patch.thumb.path, name: patch.thumb.name, at: now, ...(edit ? { edit } : {}) } };
  }
  if (patch.addFinal) {
    if (!assetPath(projectId, "final").test(patch.addFinal.path)) throw new ApiError(400, "ASSET_PATH_INVALID", "최종본 파일을 다시 올려 주세요.");
    make.finals = [...current.finals, { v: current.finals.length + 1, at: now, by: actor.name, ...patch.addFinal }];
  }
  if (patch.aTitle !== undefined) make.aTitle = patch.aTitle.trim();
  if (patch.aReason !== undefined) make.aReason = patch.aReason;
  if (patch.pair) {
    const { slot, ...pair } = patch.pair;
    const edits = { ...current.edits };
    if (pair.title.trim() || pair.copy.trim()) {
      if (!pair.reason.trim()) throw new ApiError(400, "PAIR_REASON_REQUIRED", "바꾼 이유를 한 줄 써 주세요.");
      edits[slot] = { title: pair.title.trim(), copy: pair.copy.trim(), reason: pair.reason.trim(), at: now, by: actor.name };
    } else delete edits[slot];
    make.edits = edits;
    if (slot === "A") { make.aTitle = ""; make.aReason = ""; }
  }
  // 4-6: the final and the final thumbnails A · B finish 제작 by themselves.
  if (make.status !== "done" && (patch.addFinal || patch.thumb) && (current.finals.length || patch.addFinal) && !thumbsMissing(make)) { make.status = "done"; make.statusAt = { ...make.statusAt, done: now }; }
  return make;
}
function nextColumn(current: YpColumn, patch: Patch<"column">, projectId: string): YpColumn {
  if (!patch.item) {
    if (patch.html === undefined) throw new ApiError(400, "COLUMN_ITEM_REQUIRED", "어느 칼럼인지 골라 주세요.");
    return { items: [...current.items, { id: randomUUID().slice(0, 8), html: safeColumnHtml(patch.html), fills: {}, ai: null }] };
  }
  const item = current.items.find(row => row.id === patch.item);
  if (!item) throw new ApiError(404, "COLUMN_NOT_FOUND", "그 칼럼을 찾지 못했어요. 새로 불러와 주세요.");
  if (patch.remove) return { items: current.items.filter(row => row.id !== item.id) };
  const column: YpColumnItem = { ...item };
  if (patch.html !== undefined) column.html = safeColumnHtml(patch.html);
  if (patch.fill) {
    const { slot, path, url, name } = patch.fill;
    if (path && !assetPath(projectId, "column").test(path)) throw new ApiError(400, "ASSET_PATH_INVALID", "이미지를 다시 올려 주세요.");
    if (url && !/^https:\/\//.test(url)) throw new ApiError(400, "COLUMN_URL_INVALID", "https로 시작하는 주소를 넣어 주세요.");
    if (slot === "video" && (path || (url && !parseYoutubeRef(url)))) throw new ApiError(400, "COLUMN_VIDEO_URL", "영상 자리에는 유튜브 주소를 넣어요.");
    const fills = { ...item.fills };
    if (path || url) fills[slot] = { ...(path ? { path, name } : { url }) }; else delete fills[slot];
    column.fills = fills;
  }
  return { items: current.items.map(row => row.id === item.id ? column : row) };
}
/** A person may save a column the 정본 check still flags (shown as warnings), never one that runs code or loads frames. */
function safeColumnHtml(value: string) {
  const html = cleanColumnHtml(value);
  const { unsafe } = checkColumnHtml(html);
  if (unsafe.length) throw new ApiError(422, "COLUMN_HTML_UNSAFE", `넣을 수 없는 내용이 있어요: ${unsafe.join(" / ")}`);
  return html;
}
function nextUpload(current: YpUpload, patch: Patch<"upload">, projectId: string): YpUpload {
  if (patch.srt && !assetPath(projectId, "srt").test(patch.srt.path)) throw new ApiError(400, "ASSET_PATH_INVALID", "SRT 파일을 다시 올려 주세요.");
  const { checked, ...rest } = patch;
  const upload: YpUpload = { ...current, ...rest };
  if (checked && current.extras) upload.extras = { ...current.extras, checked: [...new Set(checked)].filter(index => index < current.extras!.checklist.length) };
  if (patch.desc !== undefined) upload.hiddenTags = hiddenTagsOf(patch.desc);
  return upload;
}

/** Writes one step record: inserted the first time, then only over the version the editor read. */
export async function writeStage<K extends YpStageKind>(supabase: Supabase, actorId: string, team: string, project: YpProject, kind: K, current: { id: string | null; version: number }, data: unknown) {
  const spec = STAGE_RECORD[kind];
  const extra = kind === "outline" ? { description: narrationFromMarkdown((data as YpOutline).script).slice(0, 100_000) } : {};
  const metadata = { [spec.key]: spec.value, projectId: project.id, yp: data, ...(kind === "outline" ? { manuscript: (data as YpOutline).script } : {}) };
  if (!current.id) {
    const { data: row, error } = await supabase.from("os_records").insert({
      id: randomUUID(), record_type: spec.recordType, title: `${projectName(project)} · ${spec.title}`.slice(0, 240), status: "active", priority: "normal",
      parent_id: project.id, owner_id: actorId, created_by: actorId, updated_by: actorId, team, tags: ["유튜브", "유튜브공정"], metadata, description: "", ...extra,
    }).select("id,version").single();
    if (error || !row) throw new ApiError(400, "STAGE_SAVE_FAILED", `${spec.title}을 저장하지 못했습니다.`);
    return row as { id: string; version: number };
  }
  const { data: row, error } = await supabase.from("os_records").update({ metadata, updated_by: actorId, ...extra })
    .eq("id", current.id).eq("version", current.version).is("archived_at", null).select("id,version").maybeSingle();
  if (error) throw new ApiError(400, "STAGE_SAVE_FAILED", `${spec.title}을 저장하지 못했습니다.`);
  if (!row) throw conflict();
  return row as { id: string; version: number };
}

const GATE_OF_STAGE: Partial<Record<YpProject["yp"]["stage"], YpGate>> = { draft: "draft", review: "review" };
/** A PD edit while a 수정 요청 is open counts as 'changed' for the re-request rule (S11-5); the list also sorts by it. */
async function touchProject(actor: RequestActor, project: YpProject) {
  const gate = GATE_OF_STAGE[project.yp.stage];
  const stale = Date.now() - Date.parse(project.yp.contentUpdatedAt) > 10 * 60_000;
  if (!stale && !(gate && project.yp.gates[gate].state === "changes")) return project;
  return saveProject(actor, project, project.version, { yp: { ...project.yp, contentUpdatedAt: new Date().toISOString() } }).catch(() => project);
}

export async function saveYoutubeStage(actor: RequestActor, id: string, kind: YpStageKind, input: z.infer<typeof stageSaveSchema>) {
  const project = await getYoutubeProject(actor, id);
  const stages = await readStages(actor.supabase, project);
  const current = stages[kind];
  if (current.version !== input.expectedVersion) throw conflict();
  const now = new Date().toISOString();
  const stage = project.yp.stage;
  let data: unknown;
  if (kind === "plan") {
    const patch = stagePatchSchemas.plan.parse(input.patch);
    if (stage !== "draft") throw locked(stage === "topic" ? "주제 컨펌 뒤에 기획안이 열려요." : "기획안은 대표 컨펌을 받아 확정됐어요.");
    assertPlanEditable(project, patch);
    data = nextPlan(stages.plan.data, patch, project.id);
  } else if (kind === "outline") {
    const patch = stagePatchSchemas.outline.parse(input.patch);
    if (!["outline", "make", "review"].includes(stage)) throw locked(["topic", "draft"].includes(stage) ? "기획안 컨펌 뒤에 구성안이 열려요." : "업로드 단계에서는 구성안을 고칠 수 없어요.");
    const before = stages.outline.data, next = nextOutline(before, patch, actor, now, ypPurposeNow(project.yp.topic.role, stages.plan.data, before.viewpoint), ypPullStyle(stages.plan.data) === "basic");
    // The autosave sends the 원고 along with every other field, so only a 원고 that really changed is refused.
    const shut = (outline: YpOutline) => ypScriptLocked(stage, project.yp.topic.type, stages.plan.data, outline);
    if (oneArrow(next.script) !== oneArrow(before.script) && shut(before) && shut(next)) throw new ApiError(409, "SCRIPT_LOCKED", SCRIPT_LOCKED);
    data = next;
  } else if (kind === "make") {
    const patch = stagePatchSchemas.make.parse(input.patch);
    assertMakeEditable(project, patch, stages.upload.data.run?.status === "done");
    data = nextMake(stages.make.data, patch, actor, now, project.id);
  } else if (kind === "column") {
    const patch = stagePatchSchemas.column.parse(input.patch);
    assertColumnOpen(project);
    data = nextColumn(stages.column.data, patch, project.id);
  } else if (kind === "shortScript") {
    const { nextShortScript, shortScriptPatchSchema } = await shortScriptModule();
    data = nextShortScript(project, stages.shortScript.data, shortScriptPatchSchema.parse(input.patch));
  } else if (kind === "shortTopics") {
    throw locked("숏폼 주제 후보는 내 AI가 쓰고, [숏폼으로 만들기]로만 바뀌어요.");
  } else if (kind === "cards") {
    if (project.yp.topic.type !== "card") throw locked("카드뉴스에서만 카드를 고칠 수 있어요.");
    const { cardsPatchSchema, nextCardsOnServer } = await cardsModule();
    data = nextCardsOnServer(project, stages.cards.data, cardsPatchSchema.parse(input.patch), actor, now);
  } else if (kind === "topicResearch") {
    throw locked("주제 후보는 내 AI가 쓰고, [이 주제로]는 주제 칸을 바꿔요.");
  } else {
    const patch = stagePatchSchemas.upload.parse(input.patch);
    // 로건 QA 10/30: PDs write the 설명란 · 고정 댓글 while the video is being edited; the upload still waits for the 최종 검토 OK.
    if (!["make", "review", "upload"].includes(stage)) throw locked("제작 단계부터 업로드 칸을 미리 쓸 수 있어요.");
    if (stages.upload.data.run?.status === "done") throw locked("이미 유튜브에 올린 영상이에요.");
    data = nextUpload(stages.upload.data, patch, project.id);
  }
  const saved = await writeStage(actor.supabase, actor.id, actor.team, project, kind, current, data).catch(error => othersStepRecord(actor, project, kind, current, data, error));
  if (kind === "make" && (input.patch as Patch<"make">).addFinal) await endRunsForUpload(project.id);
  const next = await touchProject(actor, project);
  return { stage: { ...saved, data }, project: next };
}

/** 긴급 요청 2026-12-02: a step record someone else made (here 제작, made by the 대표 account when the project was set up) can be read
 *  but not updated under the row rules, and that read as 「다른 사람이 먼저 고쳤어요」 on every try. When the record is still at the
 *  version this person read and they own, are assigned to, or administer the project, the same write goes through with the service client. */
async function othersStepRecord(actor: RequestActor, project: YpProject, kind: YpStageKind, current: { id: string | null; version: number }, data: unknown, error: unknown) {
  if (!(error instanceof ApiError && error.code === "RECORD_VERSION_CONFLICT") || !current.id || !mayTrash(project, actor.id, actor.role === "admin")) throw error;
  const service = createServiceSupabase();
  const { data: row } = await service.from("os_records").select("version").eq("id", current.id).is("archived_at", null).maybeSingle();
  if (row?.version !== current.version) throw error;
  return writeStage(service, actor.id, actor.team, project, kind, current, data);
}

/** 직접 올린 최종본 (긴급 요청 2026-12-02): an automatic production still waiting or working on this project ends here, marked as ended by
 *  the uploaded final (MYIN_MANUAL_FINAL), so nothing is left 「진행 중」 and a later run starts fresh. A finished run keeps its finals. */
async function endRunsForUpload(projectId: string) {
  const service = createServiceSupabase();
  const { data } = await service.from("os_records").select("id,version,metadata").eq("parent_id", projectId).eq("record_type", "ai_job")
    .eq("metadata->>kind", MYIN_RUN_KIND).is("archived_at", null).not("status", "in", "(done,blocked,cancelled)").limit(10);
  const at = new Date().toISOString();
  for (const row of data ?? []) {
    const { lease: _lease, ...run } = (row.metadata ?? {}) as Record<string, unknown>;
    await service.from("os_records").update({ status: "blocked", metadata: { ...run, lastError: { code: "MYIN_MANUAL_FINAL", at } } })
      .eq("id", row.id).eq("version", row.version).then(() => undefined, () => undefined);
  }
}

// ── 마이인 칼럼 (owner request 2026-10-25, 「초안 → 공개 버튼」): a column goes to the MYIN 아티클 as a draft with its uploaded
// images, and the PD makes it public (or takes it back) from here. Where it went is kept on the column.
export const myinColumnSchema = z.object({ item: z.string().trim().min(1).max(40), action: z.enum(["send", "publish", "unpublish"]), expectedVersion: z.number().int().min(0) }).strict();
const MYIN_IMAGE_TYPES: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };
export async function columnToMyin(actor: RequestActor, id: string, input: z.infer<typeof myinColumnSchema>) {
  const project = await getYoutubeProject(actor, id);
  assertColumnOpen(project);
  const stages = await readStages(actor.supabase, project);
  const current = stages.column;
  if (current.version !== input.expectedVersion) throw conflict();
  const item = current.data.items.find(row => row.id === input.item);
  if (!item) throw new ApiError(404, "COLUMN_ITEM_MISSING", "칼럼을 찾지 못했어요.");
  const source = myinSourceId(project.id, item.id);
  // 채널별 칼럼 (대표 2026-12-14): the project's channel says where its 칼럼 goes; a column already sent stays on the site it went to.
  const site = item.myin ? item.myin.site ?? "myin" : await columnSite(project.id);
  if (!site) throw new ApiError(409, "COLUMN_NO_SITE", "이 채널은 SEO 칼럼을 올리지 않아요. 채널/링크 관리 › 채널에서 바꿀 수 있어요.");
  let article: MyinArticle;
  if (input.action === "send") {
    const check = checkColumnHtml(item.html);
    if (check.unsafe.length) throw new ApiError(422, "COLUMN_UNSAFE", "칼럼에 실행 코드가 있어 보낼 수 없어요.");
    if (!check.meta.title) throw new ApiError(422, "COLUMN_TITLE_REQUIRED", "칼럼 제목(<title>)이 없어요.");
    if (!MYIN_SLUG.test(check.meta.slug)) throw new ApiError(422, "COLUMN_SLUG_INVALID", "칼럼 주소(slug)를 영문 소문자 · 숫자 · -로 써 주세요.");
    const fills: Record<string, ColumnFill> = {};
    const images: { key: string; mime: string; base64: string }[] = [];
    for (const [slot, fill] of Object.entries(item.fills)) {
      if (fill.url) { fills[slot] = { src: fill.url }; continue; }
      if (!fill.path) continue;
      const mime = MYIN_IMAGE_TYPES[fill.path.split(".").pop()?.toLowerCase() ?? ""];
      if (!mime) throw new ApiError(422, "COLUMN_IMAGE_TYPE", `${slot === "hero" ? "대표 이미지" : `이미지 ${slot}`}는 PNG · JPG · WEBP만 마이인에 올라가요.`);
      const { data, error } = await createServiceSupabase().storage.from(MEDIA_BUCKET).download(fill.path);
      if (error || !data) throw readFailed();
      const key = `img-${slot}`.replace(/[^A-Za-z0-9._-]/g, "-").slice(0, 64);
      images.push({ key, mime, base64: Buffer.from(await data.arrayBuffer()).toString("base64") });
      fills[slot] = { src: `myin-image:${key}` };
    }
    // 대표 이미지 = 롱폼 썸네일 (대표 요청 11-26): an empty hero place takes final thumbnail A (the one set on YouTube), as a JPEG at
    // most 1600 px so it stays under MYIN's limit; it also becomes the column's cover. A thumbnail that cannot be read leaves it empty.
    const thumb = stages.make.data.thumbs?.A;
    if (!fills.hero && thumb?.path) {
      const { data } = await createServiceSupabase().storage.from(MEDIA_BUCKET).download(thumb.path);
      if (data) {
        const bytes = await getSharp(undefined)(Buffer.from(await data.arrayBuffer()), { limitInputPixels: 60_000_000 })
          .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
        images.push({ key: "img-hero", mime: "image/jpeg", base64: bytes.toString("base64") });
        fills.hero = { src: "myin-image:img-hero", alt: check.meta.title, caption: "" };
      }
    }
    // The video place shows the longform on YouTube unless the PD put another link there (as on the export).
    const videoUrl = stages.upload.data.run?.videoUrl;
    if (!fills.video && videoUrl) fills.video = { src: videoUrl };
    // 글 끝 숏폼 (직원 요청 11-19): this longform's uploaded Shorts, as the column screen's preview shows them.
    const { data: clips } = await actor.supabase.from("os_records").select("title,metadata").eq("parent_id", project.id).eq("record_type", "content_short")
      .is("archived_at", null).order("created_at", { ascending: true });
    const page = columnForMyin(item.html, fills, columnShorts((clips ?? []) as { title: string; metadata: Record<string, unknown> }[]));
    const body = { slug: page.meta.slug, title: page.meta.title.slice(0, 160), excerpt: page.meta.description.slice(0, 500), category: "칼럼", html: page.html, jsonLd: page.jsonLd, images,
      ...(images.some(image => image.key === "img-hero") ? { coverKey: "img-hero" } : {}) };
    if (Buffer.byteLength(JSON.stringify(body)) > MYIN_BODY_MAX) throw new ApiError(413, "MYIN_TOO_LARGE", "이미지가 너무 커요. 합계 3MB 안으로 줄여 주세요.");
    article = await callArticles(site, `/api/integrations/brandy-os/articles/${source}`, "PUT", body);
  } else {
    if (!item.myin) throw new ApiError(409, "MYIN_NOT_SENT", `먼저 ${ARTICLE_SITE_NAME[site]}에 임시 글로 올려 주세요.`);
    article = await callArticles(site, `/api/integrations/brandy-os/articles/${source}/publish`, "POST", { published: input.action === "publish" });
  }
  const myin: YpColumnMyin = { site, id: article.id, slug: article.slug, status: article.status, url: article.url, at: new Date().toISOString(), by: actor.name,
    publishedAt: article.publishedAt ?? (article.status === "published" ? item.myin?.publishedAt ?? null : null), sig: input.action === "send" ? columnSignature(item) : item.myin?.sig ?? "" };
  const data: YpColumn = { items: current.data.items.map(row => row.id === item.id ? { ...row, myin } : row) };
  const saved = await writeStage(actor.supabase, actor.id, actor.team, project, "column", current, data);
  const next = await touchProject(actor, project);
  return { stage: { ...saved, data }, project: next };
}

/** Where a project's 칼럼 goes: its channel card's place (the 기본 채널 and older cards: 마이인), or null when the channel posts none. */
export async function columnSite(projectId: string): Promise<ArticleSite | null> {
  const { card } = await projectCard(projectId);
  const column = card?.column ?? "myin";
  return column === "none" ? null : column;
}

/** The SEO 칼럼 is written from the final 원고: a longform after its 최종 검수 OK (업로드 · 쇼츠 · 칼럼 · 끝). */
export function assertColumnOpen(project: YpProject) {
  if (project.yp.topic.type === "short") throw locked("숏폼에는 SEO 칼럼이 없어요.");
  if (!["upload", "shorts", "done"].includes(project.yp.stage)) throw locked("최종 검토 컨펌 OK 뒤에 SEO 칼럼을 만들 수 있어요.");
}

// ── Moving on (S0 '지금 할 일') ──
export const adDispositionSchema = z.object({kind:z.enum(["published","withheld"]),value:z.string().trim().max(2000),landingUrl:z.string().url().max(2000).optional()}).strict();
export const stageMoveSchema = z.object({ to: z.enum(["make", "review", "shorts", "done"]), disposition: adDispositionSchema.optional(), expectedVersion: z.number().int().positive() }).strict();
export async function moveYoutubeStage(actor: RequestActor, id: string, input: z.infer<typeof stageMoveSchema>) {
  const project = await getYoutubeProject(actor, id);
  if (project.version !== input.expectedVersion) throw conflict();
  const stages = await readStages(actor.supabase, project);
  const now = new Date().toISOString();
  const need = (ok: boolean, message: string) => { if (!ok) throw new ApiError(409, "STAGE_NOT_READY", message); };
  if (input.to === "make") {
    need(project.yp.stage === "outline", "구성안 단계에서만 제작으로 넘어갈 수 있어요.");
    const missing = outlineMissing(stages.outline.data);
    need(!missing, missing);
    // 최신정보형 클립 준비 (대표 2026-12-14): every [클립 n] has its address and part before 제작.
    if (ypPullStyle(stages.plan.data) === "news") {
      const clips = newsClipsMissing(stages.outline.data.script, stages.outline.data.clips); need(!clips, clips);
      // 클립 원문 대조 (대표 2026-12-24): the 원문 is what the part says, heard by a render PC.
      await (await import("./youtube-news-clips")).assertNewsClips(project.id, newsJobInserts(stages.outline.data.script, stages.outline.data.clips));
    }
    // A 원고형 (자동 영상) 원고 is what the voice reads; whoever wrote it last, it passes 관문 1 before 제작 starts from it.
    if (project.yp.topic.type === "anim") {
      // 관점형 원고 (대표 2026-12-16): 관점 한 장 확인 and 따로 검사 from their records; the others keep the two notes.
      const outline = stages.outline.data, key = scriptKey(outline.script), review = stages.review2.data;
      const judgedFor = reviewOf(review, key, outline.notes, outline.script);
      const notes = ypViewFamily(stages.plan.data) ? viewStepsMissing(outline, judgedFor === "this", judgedFor === "older") : stepNotesMissing(outline.stepNotes);
      need(!notes, notes);
      // 두 번째 검수 (대표 2026-12-20 · 12-21): no judgement, or 상 · 중 지적 nobody settled, stops 제작 too.
      const judged = review2Missing(review, key, outline.notes, outline.script);
      need(!judged, judged);
    }
    // 관점형 on the r16 engine is drawn by 장: said here, not after the voice is made.
    if (project.yp.topic.type === "anim" && ypR16(stages.plan.data) && ypPullStyle(stages.plan.data) !== "news") {
      const chapters = chapterMissing(stages.outline.data.script);
      need(!chapters, chapters);
    }
    if (project.yp.topic.type === "anim") await assertSpokenScript(actor.supabase, stages.outline.data.script, stages.outline.data.spec.runtimeMin, ypPullStyle(stages.plan.data) === "news", stages.outline.data.styleKeeps, ypViewFamily(stages.plan.data));
    // The 원고 the production starts from is kept as its own version (제작 시작 원고 vN).
    await writeStage(actor.supabase, actor.id, actor.team, project, "outline", stages.outline, withScriptVersion(stages.outline.data, stages.outline.data.script, actor.name, now, "make"));
  } else if (input.to === "review") {
    need(project.yp.stage === "make", "제작 단계에서만 최종 검토로 넘어갈 수 있어요.");
    const short = project.yp.topic.type === "short";
    need((await readFinals(actor.supabase, project.id, stages.make.data, project.yp.topic.type)).length > 0, short ? "MP4를 만들거나 올려 주세요" : "최종본을 올려 주세요");
    // A 숏폼 has no YouTube thumbnails.
    const missing = short ? "" : thumbsMissing(stages.make.data);
    need(!missing, missing);
  } else if (project.yp.topic.type === "card") {
    need(input.to === "done" && (project.yp.stage === "upload" || (project.yp.stage === "done" && !project.yp.cardPublication)), "최종 검토 컨펌 OK 뒤에 마칠 수 있어요.");
    const publication = finishedCardPublication(stages.cards.data, now);
    need(Boolean(publication), "각 화의 게시 주소를 남기거나 게시 안 함 이유를 저장해 주세요.");
    return saveProject(actor, project, input.expectedVersion, { yp: { ...project.yp, stage: "done", stageEnteredAt: now, contentUpdatedAt: now, cardPublication: publication } });
  } else if (project.yp.topic.type === "short" && project.yp.topic.purpose === "ad") {
    need(input.to === "done" && ["upload","done"].includes(project.yp.stage) && !project.yp.adRelease, "최종 검토를 마친 광고에서 집행을 기록해 주세요.");
    const decision = adDisposition(input.disposition);
    if (!decision) throw new ApiError(422,"AD_RELEASE_REQUIRED","광고 ID 또는 집행하지 않은 이유를 입력해 주세요.");
    if (decision.kind === "published" && project.yp.adSetup && !decision.landingUrl && !project.yp.adSetup.landingUrl)
      throw new ApiError(422,"AD_LANDING_REQUIRED","집행할 광고의 연결 페이지를 입력해 주세요.");
    return saveProject(actor, project, input.expectedVersion, {yp:{...project.yp,stage:"done",contentUpdatedAt:now,adRelease:{...decision,at:now}}});
  } else if (project.yp.topic.type === "short") {
    need(project.yp.stage === "upload" && input.to === "done", "최종 검토 컨펌 OK 뒤에 마칠 수 있어요.");
  } else {
    // After the YouTube upload: on to 쇼츠 · 칼럼, or done (from either).
    need((input.to === "shorts" ? project.yp.stage === "upload" : ["upload", "shorts"].includes(project.yp.stage)) && stages.upload.data.run?.status === "done", "유튜브 업로드가 끝난 뒤에 넘어갈 수 있어요.");
  }
  return saveProject(actor, project, input.expectedVersion, { yp: { ...project.yp, stage: input.to, stageEnteredAt: now, contentUpdatedAt: now } });
}

/**
 * 최종본이 나오면 바로 최종 검토로 (대표 2026-12-07, 생산성 4번): an OS-made final of a longform still in 제작 moves the project on by itself
 * once both 최종 썸네일 are there, as 「다음: 최종 검토」 would. 최종 검토 still takes 원고 edits, a new final and other thumbnails.
 */
export async function finalToReview(projectId: string, by: string) {
  const actor = { supabase: createServiceSupabase(), id: by } as unknown as RequestActor;
  const project = await getYoutubeProject(actor, projectId).catch(() => null);
  if (!project || project.yp.stage !== "make" || project.yp.topic.type !== "anim") return null;
  const make = (await readStages(actor.supabase, project)).make.data;
  if (thumbsMissing(make) || !(await readFinals(actor.supabase, project.id, make, "anim")).length) return null;
  const now = new Date().toISOString();
  return saveProject(actor, project, project.version, { yp: { ...project.yp, stage: "review", stageEnteredAt: now, contentUpdatedAt: now } });
}

// ── Confirms on 기획안 and 최종 검수 ──
/** Why a 기획안 or 최종 검수 confirm cannot be requested yet, or "". */
async function gateMissing(actor: RequestActor, project: YpProject, gate: YpGate) {
  const stages = await readStages(actor.supabase, project);
  if (project.yp.topic.type === "card") return gate === "draft" ? (await cardsModule()).cardsMissing(stages.cards.data) : "";
  if (gate === "draft" && project.yp.topic.purpose === "ad") {
    const { brief } = await (await import("./youtube-process-short")).shortJobInputs(createServiceSupabase(), project);
    const issue = adCopyIssues([stages.shortScript.data.headCopy, stages.shortScript.data.text].join("\n"), brief.evidence, true)[0];
    if (issue) return issue;
    const missing = adDraftMissing(brief.product, stages.shortScript.data.shortFormat);
    if (missing) return missing;
  }
  if (gate === "draft") return project.yp.topic.type === "short" ? shortScriptMissing(stages.shortScript.data, await (await shortRefsModule()).doneShortRefs(createServiceSupabase(), project.id, 60)) : lookMissing(project.yp.topic.type, project.yp.topic.role, stages.plan.data) || draftMissing(stages.plan.data, project.yp.topic.type);
  if (gate === "review") {
    const finals = await readFinals(actor.supabase, project.id, stages.make.data, project.yp.topic.type);
    // 빠른 미리보기 (540p 10fps) is for watching and notes: the confirm waits for the 1080p video, which is what goes to YouTube
    return !finals.length ? "최종본을 올려 주세요" : finals.filter(final => !final.aspect).at(-1)?.quick ? "최신 버전이 빠른 미리보기예요. 제작에서 [고화질로 만들기]로 1080p 영상을 만든 뒤 컨펌해 주세요" : "";
  }
  return "";
}
/** The clips picked for 쇼츠 (채택), as the 쇼츠 확정 sees them. */
async function adoptedClips(supabase: Supabase, projectId: string) {
  const { data, error } = await supabase.from("os_records").select("id,title,metadata").eq("parent_id", projectId).eq("record_type", "content_short").is("archived_at", null).limit(200);
  if (error) throw readFailed();
  return ((data ?? []) as { id: string; title: string; metadata: Record<string, unknown> }[]).filter(row => row.metadata?.selected !== false);
}
export async function requestYoutubeGate(actor: RequestActor, id: string, gate: YpGate, input: z.infer<typeof gateActionSchema>) {
  const result = await actOnGate(actor, id, gate, input, project => gateMissing(actor, project, gate));
  // The PD's own 기획안 컨펌 fixes the A · B · (C) pairs, as the 대표's OK did (4-4).
  if (gate === "draft" && input.action === "confirm") await (await draftFixer(result.project))(actor, result.project);
  // GPT 초안 (2026-10-29): the 최종 검토 OK starts 업로드 자료 · SEO 칼럼 · 숏폼 주제 후보 on GPT (the route allows 800 s for it).
  if (gate === "review" && input.action === "confirm" && result.project.yp.stage === "upload") (await gptJobsModule()).scheduleAutoDrafts(result.project, { id: actor.id, name: actor.name, team: actor.team });
  return result;
}
/** What the 기획안 place's confirm fixes: the A · B · (C) pairs, a 숏폼's 대본, a 카드뉴스's picked cards. */
const draftFixer = async (project: YpProject) => project.yp.topic.type === "short" ? (await shortScriptModule()).fixConfirmedScript
  : project.yp.topic.type === "card" ? (await cardsModule()).fixConfirmedCards : fixConfirmedPlan;
async function fixConfirmedPlan(actor: RequestActor, project: YpProject) {
  const service = createServiceSupabase();
  const stages = await readStages(service, project);
  const now = new Date().toISOString();
  const plan = { ...stages.plan.data, confirmed: confirmPlan(stages.plan.data, now) };
  await writeStage(service, actor.id, actor.team, project, "plan", stages.plan, plan);
  if (project.yp.topic.type === "anim") await pickedThumbsToMake(service, actor, project, stages.make, plan, now);
}
/**
 * 롱폼 애니메이션: the A · B · C picked in the 기획안 arrive in 제작 「최종 썸네일」 as they are (썸네일 자동 제작 2026-11-09). Each PNG is
 * copied to the 제작 folder (YouTube takes it from there). A slot 제작 filled itself (다듬기, 완성본 넣기, 다시 고르기) keeps its file; a slot
 * still holding the 기획안 copy takes the new pick when the 기획안 is reopened and confirmed again (11-28: it kept the first pick).
 */
async function pickedThumbsToMake(service: Supabase, actor: RequestActor, project: YpProject, make: Awaited<ReturnType<typeof readStages>>["make"], plan: YpPlan, now: string) {
  const thumbs = { ...make.data.thumbs };
  for (const [index, slot] of SLOTS.entries()) {
    const picked = plan.thumbs[index];
    if ((thumbs[slot] && thumbs[slot]!.name !== `기획안 ${slot}`) || picked?.mode !== "img" || !picked.path?.includes("/plan_thumb/")) continue;   // saved only as its own file, or as the original's in an older copy (nextPlan)
    if (picked.path.endsWith(".webp") || picked.path.endsWith(".gif")) continue;   // YouTube takes JPEG and PNG only: those wait for 제작
    const path = `youtube/${project.id}/thumb/${randomUUID()}.${picked.path.split(".").pop()}`;
    const { error } = await service.storage.from(MEDIA_BUCKET).copy(picked.path, path);
    if (!error) thumbs[slot] = { path, name: `기획안 ${slot}`, at: now,
      ...(picked.pick && picked.copy ? { edit: { candidate: picked.pick.candidate, copy: { text: picked.copy, accent: picked.pick.accent ?? "" }, ...pickFrame(picked.pick) } } : {}) };
  }
  if (SLOTS.some(slot => thumbs[slot] !== make.data.thumbs[slot]))
    await writeStage(service, actor.id, actor.team, project, "make", make, { ...make.data, thumbs }).catch(() => undefined);
}

/** The approver's decision; an OK on the 기획안 also fixes the A · B · (C) pairs later steps compare with (4-4). */
export async function decideYoutubeGate(actor: RequestActor, id: string, gate: YpGate, input: z.infer<typeof confirmActionSchema>) {
  const project = await confirmYoutubeGate(actor, id, gate, input);
  if (gate === "draft" && input.action === "ok") await (await draftFixer(project))(actor, project);
  if (gate === "review" && input.action === "ok" && project.yp.stage === "upload") (await gptJobsModule()).scheduleAutoDrafts(project, { id: actor.id, name: actor.name, team: actor.team });
  return project;
}

// ── 쇼츠 확정 · 코멘트 (owner decision 2026-10-25): the PD confirms the picked scripts; the 대표 reads the record and comments ──
export const shortsActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("confirm"), expectedVersion: z.number().int().positive(), note: text(500).optional() }).strict(),
  z.object({ action: z.literal("comment"), expectedVersion: z.number().int().positive(), text: z.string().trim().min(1).max(1000) }).strict(),
]);
/** 확정 keeps each picked script's signature (only those are made and uploaded); a comment is added to the same record and told to the PD. */
export async function actOnShorts(actor: RequestActor, id: string, input: z.infer<typeof shortsActionSchema>) {
  const project = await getYoutubeProject(actor, id);
  if (project.version !== input.expectedVersion) throw conflict();
  if (project.yp.topic.type === "short" || !["upload", "shorts", "done"].includes(project.yp.stage)) throw locked("최종 검토 컨펌 OK 뒤에 쇼츠를 확정할 수 있어요.");
  const now = new Date().toISOString();
  let yp: YpProject["yp"];
  try {
    yp = shortsAction(project.yp, input.action === "confirm" ? { action: "confirm", note: input.note, clips: await adoptedClips(actor.supabase, project.id) } : input, { id: actor.ownerId, name: actor.name }, now);
  } catch (error) { throw error instanceof GateError ? new ApiError(error.status, error.code, error.message) : error; }
  // The 대표 comments on projects that are not theirs; the read above already checked access, so the service client writes.
  const { data: current } = await createServiceSupabase().from("os_records").select("metadata").eq("id", project.id).maybeSingle();
  const { data: saved, error } = await createServiceSupabase().from("os_records").update({ metadata: { ...(current?.metadata ?? {}), workflow: "youtube_v1", yp }, updated_by: actor.ownerId })
    .eq("id", project.id).eq("version", input.expectedVersion).is("archived_at", null).select("id,version,title,assignee_id,owner_id,updated_at,metadata").maybeSingle();
  if (error) throw new ApiError(400, "YOUTUBE_PROJECT_UPDATE_FAILED", "프로젝트를 저장하지 못했습니다.");
  const next = saved ? projectFromRecord(saved as Parameters<typeof projectFromRecord>[0]) : null;
  if (!next) throw conflict();
  if (input.action === "comment") {
    const pds = [next.assigneeId, next.yp.shortsConfirmed?.by].filter((value): value is string => Boolean(value) && value !== actor.ownerId);
    await notify(pds, "yt_feedback", next.id, `shorts-comment:${next.id}:${now}`);
  }
  return next;
}

// ── Files (S3 시안 · S5 최종본 · 최종 썸네일 · S7 SRT) ──
const ASSET_KINDS = {
  plan_thumb: { max: 10 * 1024 * 1024, types: { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" } },
  // YouTube thumbnails.set takes JPEG and PNG only (10-1).
  thumb: { max: 10 * 1024 * 1024, types: { "image/jpeg": "jpg", "image/png": "png" } },
  final: { max: 5 * 1024 * 1024 * 1024, types: { "video/mp4": "mp4", "video/quicktime": "mov", "video/x-m4v": "m4v", "video/webm": "webm" } },
  srt: { max: 5 * 1024 * 1024, types: { "application/x-subrip": "srt" } },
  column: { max: 10 * 1024 * 1024, types: { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" } },
  // 카드뉴스 사진: the browser shrinks it to JPEG (PNG when it may be a cut-out) first; next/og reads only those two.
  card: { max: 5 * 1024 * 1024, types: { "image/jpeg": "jpg", "image/png": "png" } },
} as const;
export const assetCreateSchema = z.object({ kind: z.enum(["plan_thumb", "thumb", "final", "srt", "column", "card"]), fileName: z.string().trim().min(1).max(240), fileSize: z.number().int().positive(), mimeType: z.string().max(100) }).strict();
export async function createYoutubeAssetUpload(actor: RequestActor, id: string, input: z.infer<typeof assetCreateSchema>) {
  const project = await getYoutubeProject(actor, id);
  const spec = ASSET_KINDS[input.kind];
  // Browsers report .srt as "" or text/plain; the extension decides.
  const mimeType = input.kind === "srt" && /\.srt$/i.test(input.fileName) ? "application/x-subrip" : input.mimeType;
  const ext = (spec.types as Record<string, string>)[mimeType];
  if (!ext) throw new ApiError(400, "ASSET_TYPE_INVALID", `${Object.values(spec.types).join(" · ")} 파일만 올릴 수 있어요.`);
  if (input.fileSize > spec.max) throw new ApiError(400, "ASSET_TOO_LARGE", "파일이 너무 커요.");
  const path = `youtube/${project.id}/${input.kind}/${randomUUID()}.${ext}`;
  const { data, error } = await createServiceSupabase().storage.from(MEDIA_BUCKET).createSignedUploadUrl(path);
  if (error || !data) throw new ApiError(502, "ASSET_UPLOAD_URL_FAILED", "파일 올릴 주소를 만들지 못했습니다.");
  return { path, token: data.token, mimeType };
}
/** A short-lived link to one of this project's files (the project must be readable by the caller). */
export async function youtubeAssetUrl(actor: RequestActor, id: string, path: string) {
  const project = await getYoutubeProject(actor, id);
  if (!new RegExp(`^youtube/${project.id}/(plan_thumb|thumb|final|srt|column|card)/[0-9a-f-]{36}\\.[a-z0-9]+$`).test(path)) {
    // A copy made before 2026-12-23 holds the original's thumbnails (lib/youtube-process/copy.ts).
    const { plan, make } = await readStages(actor.supabase, project);
    if (!heldThumbs(plan.data, make.data).includes(path)) throw new ApiError(400, "ASSET_PATH_INVALID", "파일 주소를 확인해 주세요.");
  }
  const { data, error } = await createServiceSupabase().storage.from(MEDIA_BUCKET).createSignedUrl(path, 3600);
  if (error || !data) throw new ApiError(404, "ASSET_NOT_FOUND", "파일을 찾지 못했습니다.");
  return data.signedUrl;
}

// ── 스케줄 (S9) ──
export const datesSchema = z.object({ expectedVersion: z.number().int().min(0), editDue: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/).optional(),
  uploadPlan: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/).optional(), why: text(200).optional() }).strict();
/** Moves 편집 완료 or 업로드 (예상) from the calendar, any time before the upload; 업로드 cannot go before 편집 완료 (4-9). */
export async function moveYoutubeDates(actor: RequestActor, id: string, input: z.infer<typeof datesSchema>) {
  const project = await getYoutubeProject(actor, id);
  if (["done", "shorts"].includes(project.yp.stage)) throw locked("끝난 프로젝트예요.");
  const stages = await readStages(actor.supabase, project);
  if (stages.make.version !== input.expectedVersion) throw conflict();
  const now = new Date().toISOString();
  const make = { ...stages.make.data };
  const editDue = input.editDue ?? make.editDue;
  const uploadPlan = input.uploadPlan ?? make.uploadPlan ?? "";
  if (editDue && uploadPlan && uploadPlan < editDue) throw new ApiError(409, "DATE_ORDER", "업로드 일정은 편집 완료 일정보다 앞으로 옮길 수 없어요.");
  const log = [...make.log];
  if (input.editDue !== undefined && input.editDue !== make.editDue) log.unshift({ at: now, by: actor.name, from: make.editDue, to: input.editDue, why: input.why ?? "", field: "editDue" });
  if (input.uploadPlan !== undefined && input.uploadPlan !== (make.uploadPlan ?? "")) log.unshift({ at: now, by: actor.name, from: make.uploadPlan ?? "", to: input.uploadPlan, why: input.why ?? "", field: "uploadPlan" });
  const data = { ...make, editDue, uploadPlan, log: log.slice(0, 20) };
  const saved = await writeStage(actor.supabase, actor.id, actor.team, project, "make", stages.make, data);
  // 4-9: someone else moving a date tells the PD.
  if (project.assigneeId && project.assigneeId !== actor.id) await notify([project.assigneeId], "yt_due", project.id, `dates:${project.id}:${saved.version}`);
  return { ...saved, data };
}

// ── 검토할 사람 · 날짜 (유쓰 요청 8/8) ──
export const reviewersSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("set"), expectedVersion: z.number().int().min(0), reviewers: z.array(reviewerInput).max(MAX_REVIEWERS) }).strict(),
  z.object({ action: z.enum(["done", "undo"]), expectedVersion: z.number().int().min(0) }).strict(),
]);
/** The PD names who checks which part by when; a reviewer marks their own 검토 끝. Neither moves the video or confirms anything. */
export async function setYoutubeReviewers(actor: RequestActor, id: string, input: z.infer<typeof reviewersSchema>) {
  const project = await getYoutubeProject(actor, id);
  if (!["make", "review"].includes(project.yp.stage)) throw locked("최종 검토가 끝나서 검토 담당을 바꿀 수 없어요.");
  const stages = await readStages(actor.supabase, project);
  if (stages.make.version !== input.expectedVersion) throw conflict();
  const prev = stages.make.data.reviewers ?? [];
  let reviewers: YpReviewer[], told: string[] = [];
  if (input.action === "set") ({ list: reviewers, told } = setReviewers(prev, input.reviewers));
  else {
    const marked = markReviewed(prev, actor.id, input.action === "done", new Date().toISOString());
    if (!marked) throw new ApiError(403, "NOT_A_REVIEWER", "검토 담당으로 정해진 사람만 검토 끝을 표시할 수 있어요.");
    reviewers = marked;
  }
  const data = { ...stages.make.data, reviewers };
  const saved = await writeStage(actor.supabase, actor.id, actor.team, project, "make", stages.make, data);
  const others = told.filter(member => member !== actor.id);
  if (others.length) await notify(others, "yt_feedback_request", project.id, `review-assign:${project.id}:${saved.version}`);
  return { ...saved, data };
}

/** Every project with its dates, for the calendar: one read of the projects and one of their 제작 records. */
export async function youtubeSchedule(actor: RequestActor) {
  const { data: rows, error } = await actor.supabase.from("os_records").select("id,version,title,assignee_id,owner_id,updated_at,metadata")
    .eq("record_type", "content_topic").eq("metadata->>workflow", "youtube_v1").is("archived_at", null).limit(500);
  if (error) throw readFailed();
  const projects = await withLegacyCardEvidence(actor.supabase, (rows ?? []).map(row => projectFromRecord(row)).filter((row): row is YpProject => Boolean(row)));
  const ids = projects.map(row => row.id);
  const { data: makes, error: makeError } = ids.length ? await actor.supabase.from("os_records").select("id,version,parent_id,metadata").in("parent_id", ids)
    .eq("record_type", "content_package").eq("metadata->>packageKind", "yp_make").is("archived_at", null) : { data: [], error: null };
  if (makeError) throw readFailed();
  // 공개 예약 (로건 요청 10/30): only the time, not the whole 업로드 record.
  const { data: uploads } = ids.length ? await actor.supabase.from("os_records").select("parent_id,publishAt:metadata->yp->>publishAt,sentAt:metadata->yp->run->>publishAt").in("parent_id", ids)
    .eq("record_type", "content_package").eq("metadata->>packageKind", "yp_upload").is("archived_at", null) : { data: [] };
  return projects.map(project => {
    const record = (makes ?? []).find(row => row.parent_id === project.id);
    const upload = (uploads ?? []).find(row => row.parent_id === project.id) as { publishAt?: string | null; sentAt?: string | null } | undefined;
    const make = stageData("make", record?.metadata?.yp, project.yp.topic.type);
    const waiting = (Object.keys(project.yp.gates) as YpGate[]).find(gate => project.yp.gates[gate].state === "wait");
    return { project, makeVersion: record?.version ?? 0, editDue: make.editDue, uploadPlan: make.uploadPlan ?? "", publishAt: upload?.sentAt || upload?.publishAt || "", log: make.log.filter(item => item.field).slice(0, 5),
      waiting: waiting ? { gate: waiting, requestedAt: project.yp.gates[waiting].requestedAt ?? "" } : null };
  });
}
