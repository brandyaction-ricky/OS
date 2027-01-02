"use client";

import { adCopyIssues, adDisposition, type AdDisposition } from "@/lib/ad-production";
import { ctaPlan, type CtaVideo } from "@/lib/youtube-process/cta";
import { applyScheduleEntryChange, type ScheduleEntry, type ScheduleEntryChange } from "@/lib/youtube-process/schedule-entries";
import { rankAds, type AdHistoryRow, type AdResult } from "@/lib/youtube-process/ad-results";
import { apiRequest, ApiRequestError, listMembers, listRecords, takeEarlyRead, uploadContentMedia, youtubeMe } from "@/lib/api-client";
import { finalSceneMarks, voiceCues } from "@/lib/myin-parts";
import { srtCues } from "@/lib/youtube-process/compare";
import type { ChannelConnection } from "@/lib/channel-types";
import type { OsRecord } from "@/lib/record-types";
import { applyInboxChange, emptyInbox, type InboxChange, type OverviewInbox } from "@/lib/youtube-process/inbox";
import type { InboxView } from "@/lib/youtube-process/result-inbox";
import type { OvJob, OvThread } from "@/lib/youtube-process/overview";
import { newProjectMeta, projectName, TOPIC_FIELD_OF, topicFieldEditable, topicLines, topicMissing, refsMissing, roleMissing, roleMovable, trashDaysLeft, YP_MAX_LINES, type YpGate, type YpKind, type YpProject, type YpRef, type YpRole, type YpTrashed } from "@/lib/youtube-process/project";
import { applyGateAction, GateError, type YpApproverAction } from "@/lib/youtube-process/confirm";
import { columnSignature, confirmPlan, SCRIPT_LOCKED, ypPullStyle, ypScriptLocked, draftMissing, emptyStage, lookMissing, outlineMissing, ypPurposeNow, scriptFromPlan, scriptKey, thumbsMissing, keepReplaced, withNotePatch, withScriptVersion, type YpNotePatch, type YpStageData, type YpStageKind, type YpStoredFormula } from "@/lib/youtube-process/stages";
import { placesMissing, placesMissingText } from "@/lib/youtube-page-places";
import { shortScriptMissing, type YpShortRefFetch } from "@/lib/youtube-process/short-script";
import { directionKey, directionOpen, nextDirection, withPromise, type YpDirection } from "@/lib/youtube-process/direction";
import type { YpRefFacts, YpSource } from "@/lib/youtube-process/sources";
import type { YpTitleRules } from "@/lib/youtube-process/title-rules";
import type { YpPdCheck } from "@/lib/youtube-process/pd-check";
import { columnMeta } from "@/lib/seo-column";
import { markReviewed, setReviewers, type YpReviewer } from "@/lib/youtube-process/reviewers";
import { applyFeedback, cleanMarks, FEEDBACK_FILE_MAX, FEEDBACK_FILE_TYPES, FeedbackRuleError, type FeedbackAction, type FeedbackFile, type FeedbackMark, type FeedbackReply } from "@/lib/youtube-process/feedback";
import { cutsFromScenes, scenesFromCuts, shortsAction, type YpShortAppeal, type YpShortBrief, type YpShortScene } from "@/lib/youtube-process/short";
import { newsClipRows, newsJobInserts, type NewsClipCheck } from "@/lib/youtube-process/news-format";
import { mondayFields } from "@/lib/cardnews/planning";
import { cardListSummary, type CardCategory } from "@/lib/cardnews/categories";
import { CardError, cardsMissing, finishedCardPublication, nextCards, type CardsPatch } from "@/lib/cardnews/cards";
import { cardInstagramBlocked, type CardInstagramRun, type CardInstagramStatus } from "@/lib/cardnews/instagram";
import { cardSignature, emptyCardDraft, type CardDraft, type CardPhoto } from "@/lib/cardnews/formats";
import { CARD_DRAW_SIZE, type CardCharacterView, type CardDrawInput } from "@/lib/cardnews/draw";
import { initialCardRecommendation, cardSourceProjectReady, projectCardSources, type CardSourceChoice } from "@/lib/cardnews/sources";

/** What the CTA screen shows of one change (lib/server/youtube-cta.ts summary). */
export interface CtaChangeView { id: string; at: string; by: string; find: string; replace: string; undoneAt: string | null; done: number; undone: number; failed: { videoId: string; error: string }[] }
const demoCta: { videos: CtaVideo[]; history: CtaChangeView[] } = { history: [], videos: [
  { id: "demoVid0001", title: "[예시] 연봉 보고 옮겼는데 또 힘들다면", publishedAt: "2026-10-20T09:00:00Z", description: "소개\n-----\n⬇️ 내 기질 진단 받기\nhttps://myinlab.co.kr/r/abc\n-----\n[타임라인]\n00:00 시작" },
  { id: "demoVid0002", title: "[예시] 일이 안 맞을 때 먼저 볼 것", publishedAt: "2026-10-26T09:00:00Z", description: "소개\n-----\n⬇️ 내 기질 진단 받기\nhttps://myinlab.co.kr/r/abc\n이어서 보면 좋을 영상\nhttps://youtu.be/demo" },
  { id: "demoVid0003", title: "[예시] 숏폼 · 다른 링크", publishedAt: "2026-10-28T09:00:00Z", description: "전체 영상 보기 ▶ https://youtu.be/demo" },
] };
export interface YpMember { id: string; name: string }
export interface YpTopicInput { cardCategory?: CardCategory | null; isTest?: boolean; title?: string; kind?: YpKind | null; target?: string; note?: string; refs?: YpRef[]; refsWhy?: string; purpose?: "ad" | null; channel?: string | null; role?: YpRole | null; direction?: YpDirection; assigneeId?: string | null }
export interface YpStageView<K extends YpStageKind = YpStageKind> { id: string | null; version: number; data: YpStageData[K] }
export type YpStagesView = { [K in YpStageKind]: YpStageView<K> };
/** ④ 부품 번호: a storyboard scene in a finished video — its number, where it starts (s) and its r5 part ("" when r5 has none). */
export interface SceneMark { n: number; start: number; part: string }
export interface YpFinalView { v: number; at: string; source: "myin" | "short" | "upload"; name: string; bytes: number; durationSeconds: number | null; runId?: string; path?: string; aspect?: "1:1" | "4:5"; quick?: true }
/** A render PC job for a 숏폼 or a clip: backlog (기다림) · in_progress (만드는 중) · done · blocked (멈춤, with the reason code). */
export interface YpRenderView { id: string; status: string; error: string | null; at: string; duration: number }
export interface YpShortView {
  id: string; version: number; brief: YpShortBrief; scenes: YpShortScene[]; aiScenes: YpShortScene[] | null; appeals: YpShortAppeal[];
  ai: { by: string; model: string; at: string } | null; images: Record<string, { name: string; url: string }>; render: YpRenderView | null; square?: YpRenderView | null; portrait?: YpRenderView | null;
}
export type YpShortPatch = { brief?: Partial<YpShortBrief>; scenes?: YpShortScene[]; useAiScenes?: true };
/** formulas: the company 숏폼 공식 창고, sent with a 숏폼's bundle (대본 step). */
export interface YpBundle { project: YpProject; stages: YpStagesView; finals: YpFinalView[]; formulas?: YpStoredFormula[] }
export interface YpFeedbackView {
  id: string; version: number; text: string; who: string; whoId: string; at: string; target: "video" | "A" | "B" | "C" | "all"; ver: number; t: number | null; range: [number, number] | null;
  kind: string; sug: string; reaction: boolean; status: "open" | "done" | "declined"; declinedWhy: string; fixedIn: number | null; replies: FeedbackReply[];
  doneBy?: string; doneAt?: string; confirmedBy?: string; confirmedAt?: string; deleted?: boolean; editedAt?: string; marks?: FeedbackMark[]; files?: FeedbackFile[];
  /** 영상 편집기 (v2 ④ · v3 6-6): where an open video item is in the editor; none while nobody edits the video. */
  edit?: { state: "reading" | "fixing" | "made" | "failed" | "cannot"; note?: string } | null;
}
export type YpFeedbackInput = Partial<Pick<YpFeedbackView, "t" | "range" | "text" | "kind" | "sug" | "reaction" | "marks" | "files">> & Pick<YpFeedbackView, "target" | "ver">;
export interface YpScheduleItem { project: YpProject; makeVersion: number; editDue: string; uploadPlan: string; publishAt?: string; log: { at: string; by: string; from: string; to: string; why: string; field?: string }[]; waiting: { gate: YpGate; requestedAt: string } | null }
export interface YpLegacyTopic { id: string; title: string; updatedAt: string; step: string; assigneeId: string | null }
export type YpAssetKind = "plan_thumb" | "thumb" | "final" | "srt" | "column" | "card";
export interface YpClient {
  list(includeCardSummary?: boolean): Promise<YpProject[]>;
  /** 한눈에 보기: the videos, the open staff-AI jobs on them, and whether I confirm. */
  overview(space?: "main" | "classroom"): Promise<{ projects: YpProject[]; jobs: OvJob[]; canConfirm: boolean; threads?: OvThread[] | null } & InboxView>;
  changeInbox(space: "main" | "classroom", change: InboxChange): Promise<OverviewInbox>;
  /** 채택 on 한눈에 보기: an AI result is taken and leaves the list. */
  adoptJob(jobId: string, action?: "retry" | "close" | "undo"): Promise<void>;
  get(id: string): Promise<YpProject>;
  bundle(id: string): Promise<YpBundle>;
  create(input: YpTopicInput & {adSetup?: import("@/lib/ad-production").AdSetup; isTest?: boolean}): Promise<YpProject>;
  update(id: string, expectedVersion: number, patch: YpTopicInput): Promise<YpProject>;
  /** `to`: the approver a 컨펌 요청 goes to (2026-11-02). */
  topicGate(id: string, action: "confirm" | "request" | "cancel" | "reopen", expectedVersion: number, reply?: string, to?: string): Promise<{ project: YpProject; created: YpProject[] }>;
  gate(id: string, gate: YpGate, action: "confirm" | "request" | "cancel" | "reopen", expectedVersion: number, reply?: string, to?: string): Promise<{ project: YpProject; created: YpProject[] }>;
  saveStage<K extends YpStageKind>(id: string, kind: K, expectedVersion: number, patch: Record<string, unknown>): Promise<{ stage: YpStageView<K>; project: YpProject }>;
  /** One SEO 칼럼 to the MYIN 아티클: send (draft or update), publish, or back to draft. */
  columnMyin(id: string, item: string, action: "send" | "publish" | "unpublish", expectedVersion: number): Promise<{ stage: YpStageView<"column">; project: YpProject }>;
  move(id: string, to: "make" | "review" | "shorts" | "done", expectedVersion: number, disposition?: AdDisposition): Promise<YpProject>;
  uploadAsset(id: string, kind: YpAssetKind, file: File, onProgress?: (percent: number) => void): Promise<{ path: string; name: string; bytes: number }>;
  assetUrl(id: string, path: string): Promise<string>;
  finalUrl(id: string, final: YpFinalView): Promise<string | null>;
  /** A render-PC version's subtitles (SRT text), for lining up two versions; null for an uploaded file. */
  finalSrt(final: YpFinalView): Promise<string | null>;
  /** ④ 부품 번호: where each storyboard scene starts in a render-PC version, with its r5 number; [] when that cannot be worked out. */
  sceneMarks(id: string, final: YpFinalView, duration: number): Promise<SceneMark[]>;
  feedback(id: string): Promise<YpFeedbackView[]>;
  addFeedback(id: string, input: YpFeedbackInput): Promise<YpFeedbackView>;
  actFeedback(id: string, itemId: string, expectedVersion: number, action: FeedbackAction, text?: string, replyId?: string): Promise<YpFeedbackView>;
  /** N06: stores one reference image or PDF for a comment and returns what to attach. */
  feedbackUpload(id: string, file: File): Promise<FeedbackFile>;
  feedbackFileUrl(id: string, path: string): Promise<string>;
  uploadSession(id: string, input: { fileName: string; fileSize: number; mimeType: string; connectionOwnerId?: string; connectionChannelId?: string; finalAt?: string }): Promise<{ uploadUrl: string; finalV: number }>;
  uploadComplete(id: string, input: { videoId: string; connectionOwnerId?: string; connectionChannelId?: string; finalAt?: string }): Promise<{ videoId: string; videoUrl: string; thumbnail: string }>;
  uploadStatus(id: string, input: { connectionOwnerId?: string; connectionChannelId?: string }): Promise<{ processing: string; percent: number | null; privacy: string; publishAt: string | null }>;
  /** The 대표's decision on a waiting step, or a note on one the PD confirmed (note · memo). */
  confirm(id: string, gate: YpGate, action: YpApproverAction | "note", expectedVersion: number, extra?: YpConfirmExtra): Promise<YpProject>;
  /** 쇼츠 확정 by the PD, or a comment on its record (owner decision 2026-10-25). */
  shorts(id: string, expectedVersion: number, input: { action: "confirm"; note?: string } | { action: "comment"; text: string }): Promise<YpProject>;
  members(): Promise<YpMember[]>;
  /** Who a PD can send a 컨펌 요청 to: the company approvers' ids. */
  approvers(): Promise<string[]>;
  /** The connected YouTube channel's name for the list previews (유쓰 요청 6/8); null when none is connected. */
  channelName(): Promise<string | null>;
  legacy(): Promise<YpLegacyTopic[]>;
  schedule(): Promise<{ items: YpScheduleItem[]; entries: ScheduleEntry[] }>;
  /** 콘텐츠 일정 › 일정 추가 (2026-12-07): add, change or remove an upload put on the calendar by hand; the whole list back. */
  scheduleEntry(change: ScheduleEntryChange): Promise<ScheduleEntry[]>;
  moveDates(id: string, makeVersion: number, patch: { editDue?: string; uploadPlan?: string; why?: string }): Promise<void>;
  /** 최종 검토 검토 담당 (유쓰 요청 8/8): the PD's list, or my own 검토 끝 · 다시 열기. */
  reviewers(id: string, makeVersion: number, input: { action: "set"; reviewers: Omit<YpReviewer, "doneAt">[] } | { action: "done" | "undo" }): Promise<YpStageView<"make">>;
  /** 광고 성과 1단계: one period's numbers of an ad added (or changed, or removed), and every ad's numbers best first. */
  saveAdResult(id: string, uploadVersion: number, change: { entry?: Omit<AdResult, "at" | "by" | "appeal" | "headCopy" | "id"> & { id?: string }; remove?: string }): Promise<{ ads: AdResult[]; version: number }>;
  adHistory(): Promise<AdHistoryRow[]>;
  /** CTA 일괄 관리: the past changes, and with `videos` the channel's uploads; a change applied or undone. */
  cta(ownerId: string | null, videos: boolean, channelId?: string): Promise<{ history: CtaChangeView[]; videos?: CtaVideo[] }>;
  ctaApply(input: { ownerId?: string; channelId?: string; find: string; replace: string; videoIds: string[] }): Promise<{ change: CtaChangeView }>;
  ctaUndo(input: { ownerId?: string; channelId?: string; changeId: string }): Promise<{ change: CtaChangeView }>;
  adopt(id: string): Promise<YpProject>;
  /** 영상 복제 (owner decision 2026-10-28): the same step (제작 at most), voice and video made again. */
  copy(id: string): Promise<YpProject>;
  /** 내 영상 휴지통 (staff request 2026-10-26): trash · restore by the maker, PD or an admin; 영구 삭제 by an admin after 30 days. */
  trashList(includeCardSummary?: boolean): Promise<(YpTrashed & { canManage: boolean })[]>;
  trash(id: string, expectedVersion: number, reason: string): Promise<void>;
  restore(id: string): Promise<void>;
  purge(id: string, reason: string): Promise<void>;
  short(id: string): Promise<YpShortView>;
  saveShort(id: string, expectedVersion: number, patch: YpShortPatch): Promise<YpShortView>;
  shortImage(id: string, file: File): Promise<{ assetId: string; url: string }>;
  renderShort(id: string, expectedVersion: number, voiceApproved: boolean, aspect?: "9:16" | "1:1" | "4:5"): Promise<void>;
  renderClip(id: string, clipId: string): Promise<void>;
  clipRenders(id: string): Promise<Record<string, YpRenderView>>;
  /** The project's 쇼츠 대본 (content_short), for the 쇼츠 컨펌 screen. */
  clips(id: string): Promise<OsRecord[]>;
  shortVideoUrl(id: string, renderId: string, download?: boolean): Promise<string>;
  /** [숏폼으로 만들기] on a longform's 숏폼 주제 후보: the new 숏폼's id and the candidates with the made one marked. */
  makeShort(id: string, topicId: string): Promise<{ projectId: string; topics: YpStageView<"shortTopics"> }>;
  /** [숏폼으로 만들기] on a 롱폼에서 뽑기 stretch: a new 숏폼 at 제작 with the longform's voice, cut; the stretches with it marked. */
  makeRecycleShort(id: string, itemId: string, title: string[], start?: boolean): Promise<{ projectId: string; topics: YpStageView<"shortTopics">; started?: boolean }>;
  /** 원고 두 번째 검수 (GPT, 관문 2~6) of the 구성안 as saved. */
  review2(id: string, tier: "precise" | "saving"): Promise<YpStageView<"review2">>;
  /** The 대본 step's latest 레퍼런스 받기 (null before the first), and [레퍼런스 받기] itself. */
  /** 기획안 참고 영상: titles · views · subscribers from YouTube, and with normal the channels' 평소 조회수. */
  refFacts(videoIds: string[], normal: boolean): Promise<YpRefFacts[]>;
  /** The 제목·썸네일 정본's banned title lines as they stand now. */
  titleRules(): Promise<YpTitleRules>;
  shortRefs(id: string): Promise<YpShortRefFetch | null>;
  fetchShortRefs(id: string): Promise<YpShortRefFetch>;
  /** 클립 원문 대조 (최신정보형): what was heard in each confirmed part. */
  newsClips(id: string): Promise<{ checks: NewsClipCheck[] }>;
  newsClipAct(id: string, input: { action: "confirm"; n: number } | { action: "pass"; n: number; original: string }): Promise<{ checks: NewsClipCheck[] }>;
  /** A new 카드뉴스 (설계서 2026-10-30): from a topic, a finished longform · 숏폼, or an approved Threads post. */
  createCard(input: YpCardInput): Promise<YpProject>;
  cardSources(): Promise<CardSourceChoice[]>;
  cardCovers(ids: string[]): Promise<Record<string, CardDraft>>;
  /** The cards drawn as images now: one PNG, or every card and the caption as a ZIP. */
  cardsFile(id: string, query: { draft?: string; slide?: number; zip?: boolean; upload?: number }): Promise<Blob>;
  /** 인스타에 바로 올리기: practice or real, and the accounts to choose from; then one approved post, and the cards as they stand after it. */
  cardInstagram(id: string): Promise<CardInstagramStatus>;
  postCardInstagram(id: string, input: { episode: number; sig: string; confirm: true; account?: { ownerId: string; accountKey: string }; absent?: true }): Promise<YpStageView<"cards">>;
  /** 카드 그림: GPT draws one picture into the project's files; the PD puts it on a card as a photo. */
  cardDraw(id: string, input: CardDrawInput): Promise<CardPhoto>;
  /** 캐릭터 창고: the pictures 카드 그림 keeps the characters' faces from. */
  cardCharacters(): Promise<CardCharacterView[]>;
  addCardCharacter(input: { projectId: string; path: string; name: string }): Promise<CardCharacterView[]>;
  removeCardCharacter(characterId: string): Promise<CardCharacterView[]>;
  demo: boolean;
}
export type YpCardInput = { from: "none"; title: string; target: string; note?: string; channel?: string } | { from: "project"; projectId: string; focus?: string } | { from: "threads"; itemId: string; focus?: string };
export interface YpConfirmExtra { fields?: string[]; memo?: string; reason?: string }

const json = (body: unknown) => JSON.stringify(body);

function apiClient(token: string): YpClient {
  const base = "/api/v1/content/youtube/projects";
  const gate: YpClient["gate"] = (id, name, action, expectedVersion, reply, to) => apiRequest(`${base}/${id}/gates/${name}`, { token, method: "POST", body: json({ action, expectedVersion, ...(reply ? { reply } : {}), ...(to ? { to } : {}) }) });
  const assetUrl = async (id: string, path: string) => (await apiRequest<{ url: string }>(`${base}/${id}/assets?path=${encodeURIComponent(path)}`, { token })).url;
  const shortVideoUrl = async (id: string, renderId: string, download = false) => (await apiRequest<{ url: string }>(`${base}/${id}/short?video=${renderId}${download ? "&download=1" : ""}`, { token })).url;
  const finalSrt = async (final: YpFinalView) => {
    if (final.source !== "myin" || !final.runId) return null;
    const url = (await apiRequest<{ srt: string | null }>(`/api/v1/content/youtube-automation/myin?outputs=${final.runId}&at=${encodeURIComponent(final.at)}`, { token })).srt;
    return url ? await fetch(url).then(response => response.ok ? response.text() : null, () => null) : null;
  };
  return {
    demo: false,
    list: async include => (await apiRequest<{ projects: YpProject[] }>(include ? base + "?cardLibrary=1" : base, { token })).projects,
    overview: space => apiRequest("/api/v1/content/youtube/overview" + (space ? "?space=" + space : ""), { token }),
    changeInbox: async (space, change) => (await apiRequest<{ inbox: OverviewInbox }>("/api/v1/content/youtube/overview", {
      token, method: "PATCH", body: json({ space, ...change }),
    })).inbox,
    adoptJob: async (jobId, action) => { await apiRequest("/api/v1/content/youtube/overview", { token, method: "POST", body: json({ jobId, action }) }); },
    get: async id => (await (takeEarlyRead<YpBundle>(`${base}/${id}`, token) ?? apiRequest<YpBundle>(`${base}/${id}`, { token }))).project,
    bundle: id => takeEarlyRead<YpBundle>(`${base}/${id}`, token) ?? apiRequest<YpBundle>(`${base}/${id}`, { token }),
    create: async input => (await apiRequest<{ project: YpProject }>(base, { token, method: "POST", body: json(input) })).project,
    update: async (id, expectedVersion, patch) => (await apiRequest<{ project: YpProject }>(`${base}/${id}`, { token, method: "PATCH", body: json({ ...patch, expectedVersion }) })).project,
    topicGate: (id, action, expectedVersion, reply, to) => gate(id, "topic", action, expectedVersion, reply, to),
    gate,
    saveStage: (id, kind, expectedVersion, patch) => apiRequest(`${base}/${id}/stages/${kind}`, { token, method: "PATCH", body: json({ expectedVersion, patch }) }),
    columnMyin: (id, item, action, expectedVersion) => apiRequest(`${base}/${id}/column/myin`, { token, method: "POST", body: json({ item, action, expectedVersion }) }),
    move: async (id, to, expectedVersion, disposition) => (await apiRequest<{ project: YpProject }>(`${base}/${id}/stage`, { token, method: "POST", body: json({ to, expectedVersion, disposition }) })).project,
    uploadAsset: async (id, kind, file, onProgress) => {
      const upload = await apiRequest<{ path: string; token: string; mimeType: string }>(`${base}/${id}/assets`, { token, method: "POST", body: json({ kind, fileName: file.name, fileSize: file.size, mimeType: file.type || "" }) });
      await uploadContentMedia(upload.path, upload.token, file, upload.mimeType, onProgress);
      return { path: upload.path, name: file.name, bytes: file.size };
    },
    assetUrl,
    finalSrt,
    sceneMarks: async (id, final, duration) => {
      const editor = `/api/v1/content/youtube-automation/editor?projectId=${id}&view=`;
      const [scenes, subtitles, srt] = await Promise.all([apiRequest<{ runId: string; scenes: (Record<string, unknown> & { n: number; voiceStart: number | null })[] }>(`${editor}scenes`, { token }),
        apiRequest<{ lines: { start: string; end: string; text: string }[] }>(`${editor}subtitles`, { token }), finalSrt(final)]);
      // the scenes of the run that made this version only (an older run's storyboard numbers its scenes otherwise)
      return srt && scenes.runId === final.runId ? finalSceneMarks(scenes.scenes, voiceCues(subtitles.lines), srtCues(srt), duration) : [];
    },
    finalUrl: async (id, final) => final.source === "short" && final.runId ? shortVideoUrl(id, final.runId)
      // A run keeps its earlier finished videos (유쓰 요청 2/8): each version is found by when it was made.
      : final.runId ? (await apiRequest<{ video: string | null }>(`/api/v1/content/youtube-automation/myin?outputs=${final.runId}&at=${encodeURIComponent(final.at)}`, { token })).video
      : final.path ? assetUrl(id, final.path) : null,
    feedback: async id => (await apiRequest<{ items: YpFeedbackView[] }>(`${base}/${id}/feedback`, { token })).items,
    addFeedback: async (id, input) => (await apiRequest<{ item: YpFeedbackView }>(`${base}/${id}/feedback`, { token, method: "POST", body: json(input) })).item,
    actFeedback: async (id, itemId, expectedVersion, action, text = "", replyId) => (await apiRequest<{ item: YpFeedbackView }>(`${base}/${id}/feedback`, { token, method: "PATCH", body: json({ itemId, expectedVersion, action, text, ...(replyId ? { replyId } : {}) }) })).item,
    feedbackUpload: async (id, file) => {
      if (!FEEDBACK_FILE_TYPES[file.type]) throw new ApiRequestError("이미지(jpg·png·webp·gif)나 PDF만 올릴 수 있어요.", "FEEDBACK_FILE_TYPE", 400);
      if (file.size > FEEDBACK_FILE_MAX) throw new ApiRequestError("10MB 이하 파일만 올릴 수 있어요.", "FEEDBACK_FILE_SIZE", 400);
      const upload = await apiRequest<{ path: string; token: string; mimeType: string }>(`${base}/${id}/feedback?attach=1`, { token, method: "POST", body: json({ fileName: file.name, mimeType: file.type, fileSize: file.size }) });
      await uploadContentMedia(upload.path, upload.token, file, upload.mimeType);
      return { path: upload.path, name: file.name.slice(0, 160), mime: file.type, size: file.size };
    },
    feedbackFileUrl: async (id, path) => (await apiRequest<{ url: string }>(`${base}/${id}/feedback?file=${encodeURIComponent(path)}`, { token })).url,
    uploadSession: (id, input) => apiRequest(`${base}/${id}/upload`, { token, method: "POST", body: json({ action: "session", ...input }) }),
    uploadComplete: (id, input) => apiRequest(`${base}/${id}/upload`, { token, method: "POST", body: json({ action: "complete", ...input }) }),
    uploadStatus: (id, input) => apiRequest(`${base}/${id}/upload`, { token, method: "POST", body: json({ action: "status", ...input }) }),
    confirm: async (id, gate, action, expectedVersion, extra = {}) => (await apiRequest<{ project: YpProject }>(`/api/v1/content/youtube/confirm/${id}/${gate}`, { token, method: "POST", body: json({ action, expectedVersion, ...extra }) })).project,
    shorts: async (id, expectedVersion, input) => (await apiRequest<{ project: YpProject }>(`${base}/${id}/shorts`, { token, method: "POST", body: json({ ...input, expectedVersion }) })).project,
    legacy: async () => (await apiRequest<{ topics: YpLegacyTopic[] }>("/api/v1/content/youtube/legacy", { token })).topics,
    schedule: async () => { const body = await apiRequest<{ items: YpScheduleItem[]; entries?: ScheduleEntry[] }>("/api/v1/content/youtube/schedule", { token }); return { items: body.items, entries: body.entries ?? [] }; },
    scheduleEntry: async change => (await apiRequest<{ entries: ScheduleEntry[] }>("/api/v1/content/youtube/schedule", { token, method: "POST", body: json(change) })).entries,
    moveDates: async (id, makeVersion, patch) => { await apiRequest(`${base}/${id}/dates`, { token, method: "PATCH", body: json({ expectedVersion: makeVersion, ...patch }) }); },
    reviewers: async (id, makeVersion, input) => (await apiRequest<{ stage: YpStageView<"make"> }>(`${base}/${id}/reviewers`, { token, method: "PATCH", body: json({ expectedVersion: makeVersion, ...input }) })).stage,
    saveAdResult: (id, uploadVersion, change) => apiRequest(`${base}/${id}/ads`, { token, method: "POST", body: json({ expectedVersion: uploadVersion, ...change }) }),
    adHistory: async () => (await apiRequest<{ rows: AdHistoryRow[] }>("/api/v1/content/youtube/ads", { token })).rows,
    cta: (ownerId, videos, channelId) => apiRequest(`/api/v1/content/youtube/cta?${new URLSearchParams({ ...(ownerId ? { ownerId } : {}), ...(channelId ? { channelId } : {}), ...(videos ? { videos: "1" } : {}) })}`, { token }),
    ctaApply: input => apiRequest("/api/v1/content/youtube/cta", { token, method: "POST", body: json({ action: "apply", ...input }) }),
    ctaUndo: input => apiRequest("/api/v1/content/youtube/cta", { token, method: "POST", body: json({ action: "undo", ...input }) }),
    adopt: async id => (await apiRequest<{ project: YpProject }>("/api/v1/content/youtube/legacy", { token, method: "POST", body: json({ id }) })).project,
    copy: async id => (await apiRequest<{ project: YpProject }>(`${base}/${id}/copy`, { token, method: "POST", body: json({}) })).project,
    trashList: async include => (await apiRequest<{ items: (YpTrashed & { canManage: boolean })[] }>(`${base}/trash${include ? "?cardLibrary=1" : ""}`, { token })).items,
    trash: async (id, expectedVersion, reason) => { await apiRequest(`${base}/${id}/trash`, { token, method: "POST", body: json({ action: "trash", expectedVersion, reason }) }); },
    restore: async id => { await apiRequest(`${base}/${id}/trash`, { token, method: "POST", body: json({ action: "restore" }) }); },
    purge: async (id, reason) => { await apiRequest(`${base}/${id}/trash`, { token, method: "POST", body: json({ action: "purge", reason, confirm: true }) }); },
    short: async id => (await apiRequest<{ short: YpShortView }>(`${base}/${id}/short`, { token })).short,
    saveShort: async (id, expectedVersion, patch) => (await apiRequest<{ short: YpShortView }>(`${base}/${id}/short`, { token, method: "PATCH", body: json({ expectedVersion, ...patch }) })).short,
    shortImage: async (id, file) => {
      // The render PC keeps the whole picture, so its size is all the OS needs to know.
      const size = await new Promise<{ width: number; height: number }>((resolve, reject) => {
        const image = new Image(); const url = URL.createObjectURL(file);
        image.onload = () => { resolve({ width: image.naturalWidth, height: image.naturalHeight }); URL.revokeObjectURL(url); };
        image.onerror = () => { reject(new Error("이미지를 읽지 못했어요. png · jpg · webp 파일로 올려 주세요.")); URL.revokeObjectURL(url); };
        image.src = url;
      });
      if (size.width > 8000 || size.height > 8000) throw new Error("이미지는 가로 · 세로 8,000px 이하로 올려 주세요.");
      const upload = await apiRequest<{ assetId: string; path: string; token: string; mimeType: string }>(`${base}/${id}/short`, { token, method: "POST",
        body: json({ action: "image", fileName: file.name.slice(0, 240), mimeType: file.type, fileSize: file.size, ...size }) });
      await uploadContentMedia(upload.path, upload.token, file, upload.mimeType);
      return { assetId: upload.assetId, url: URL.createObjectURL(file) };
    },
    renderShort: async (id, expectedVersion, voiceApproved, aspect = "9:16") => { await apiRequest(`${base}/${id}/short`, { token, method: "POST", body: json({ action: "render", expectedVersion, voiceApproved, aspect }) }); },
    renderClip: async (id, clipId) => { await apiRequest(`${base}/${id}/short`, { token, method: "POST", body: json({ action: "clip", clipId }) }); },
    clipRenders: async id => (await apiRequest<{ clips: Record<string, YpRenderView> }>(`${base}/${id}/short?clips=1`, { token })).clips,
    clips: async id => (await listRecords(token, "content_short", `parentId=${id}&limit=200`)).records.filter(row => !row.archived_at),
    shortVideoUrl,
    makeShort: (id, topicId) => apiRequest(`${base}/${id}/short-topic`, { token, method: "POST", body: json({ topicId }) }),
    makeRecycleShort: (id, itemId, title, start) => apiRequest(`${base}/${id}/short-recycle`, { token, method: "POST", body: json({ itemId, title, ...(start ? { start } : {}) }) }),
    review2: (id, tier) => apiRequest(`${base}/${id}/review2`, { token, method: "POST", body: json({ tier }) }),
    titleRules: () => apiRequest<YpTitleRules>("/api/v1/content/youtube/title-rules", { token }),
    refFacts: async (videoIds, normal) => (await apiRequest<{ refs: YpRefFacts[] }>(`/api/v1/content/youtube/discover?refs=${videoIds.join(",")}${normal ? "&normal=1" : ""}`, { token })).refs,
    shortRefs: async id => (await apiRequest<{ refs: YpShortRefFetch | null }>(`${base}/${id}/short-refs`, { token })).refs,
    fetchShortRefs: async id => (await apiRequest<{ refs: YpShortRefFetch }>(`${base}/${id}/short-refs`, { token, method: "POST" })).refs,
    newsClips: id => apiRequest<{ checks: NewsClipCheck[] }>(`${base}/${id}/news-clips`, { token }),
    newsClipAct: (id, input) => apiRequest<{ checks: NewsClipCheck[] }>(`${base}/${id}/news-clips`, { token, method: "POST", body: json(input) }),
    createCard: async input => (await apiRequest<{ project: YpProject }>("/api/v1/content/youtube/cards", { token, method: "POST", body: json(input) })).project,
    cardSources: async () => (await apiRequest<{ sources: CardSourceChoice[] }>("/api/v1/content/youtube/cards", { token })).sources,
    cardCovers: async ids => ids.length ? (await apiRequest<{ covers: Record<string, CardDraft> }>(`/api/v1/content/youtube/cards?covers=${ids.map(encodeURIComponent).join(",")}`, { token })).covers : {},
    cardsFile: async (id, query) => {
      const params = new URLSearchParams({ ...(query.draft ? { draft: query.draft } : {}), ...(query.zip ? { zip: "1", ...(query.upload ? { upload: String(query.upload) } : {}) } : { slide: String(query.slide ?? 0) }) });
      const response = await fetch(`${base}/${id}/cards?${params}`, { headers: { authorization: `Bearer ${token}` }, cache: "no-store" });
      if (!response.ok) { const body = await response.json().catch(() => null); throw new ApiRequestError(body?.error?.message ?? `이미지를 만들지 못했어요. (${response.status})`, body?.error?.code ?? "REQUEST_FAILED", response.status); }
      return response.blob();
    },
    cardInstagram: id => apiRequest(`${base}/${id}/cards?instagram=1`, { token }),
    postCardInstagram: async (id, input) => (await apiRequest<{ cards: YpStageView<"cards"> }>(`${base}/${id}/cards`, { token, method: "POST", body: json({ action: "instagram", ...input }) })).cards,
    cardDraw: async (id, input) => (await apiRequest<{ photo: CardPhoto }>(`${base}/${id}/cards`, { token, method: "POST", body: json({ action: "draw", ...input }) })).photo,
    cardCharacters: async () => (await apiRequest<{ characters: CardCharacterView[] }>("/api/v1/content/youtube/card-characters", { token })).characters,
    addCardCharacter: async input => (await apiRequest<{ characters: CardCharacterView[] }>("/api/v1/content/youtube/card-characters", { token, method: "POST", body: json(input) })).characters,
    removeCardCharacter: async characterId => (await apiRequest<{ characters: CardCharacterView[] }>(`/api/v1/content/youtube/card-characters?id=${encodeURIComponent(characterId)}`, { token, method: "DELETE" })).characters,
    members: async () => (await listMembers(token)).members
      .filter(member => member.is_active && !member.is_shared_account && member.member_kind !== "partner")
      .map(member => ({ id: member.id, name: member.display_name })),
    approvers: async () => (await youtubeMe(token)).approvers ?? [],
    channelName: async () => {
      const { connections } = await apiRequest<{ connections: ChannelConnection[] }>("/api/v1/channels", { token });
      const rows = connections.filter(row => row.platform === "youtube" && row.status === "connected");
      return (rows.find(row => row.teamShared) ?? rows[0])?.accountName ?? null;
    },
  };
}

// The demo has no database; this in-memory store follows the same rules as lib/server/youtube-process*.ts.
const DEMO_ME = "demo-ricky";
const DEMO_MEMBERS: YpMember[] = [{ id: DEMO_ME, name: "리키" }, { id: "demo-logan", name: "로건" }, { id: "demo-pd", name: "예시 PD" }];
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
function demoProject(id: string, title: string, kind: YpKind, stage: YpProject["yp"]["stage"], days: number, assigneeId = DEMO_ME): YpProject {
  const meta = newProjectMeta({ type: kind, target: "퇴근 후 2시간 안에서 무엇부터 할지 막힌 30대 직장인", note: "", refs: [], ...(kind === "live" || kind === "anim" ? { refsWhy: "레퍼런스 없음 — 예시 영상이라 넣지 않았어요" } : {}) }, daysAgo(days));
  if (stage !== "topic") meta.yp.gates.topic = { state: "ok", round: 1 };
  if (!["topic", "draft"].includes(stage)) meta.yp.gates.draft = { state: "ok", round: 1 };
  if (["upload", "done"].includes(stage)) meta.yp.gates.review = { state: "ok", round: 1 };
  return { id, version: 1, title, assigneeId, ownerId: DEMO_ME, updatedAt: daysAgo(days), yp: { ...meta.yp, stage } };
}
let demoStore: YpProject[] | null = null;
let demoTrash: YpTrashed[] = [];
let demoScheduleEntries: ScheduleEntry[] = [];
/** 예시 두 번째 검수: 지적 셋 on the 원고's own sentences (two in its first paragraph), so 채택 · 한 번에 다시 쓰기 can be tried. */
const demoReviewItems = (script: string) => {
  const paras = script.split("\n\n").map(text => text.trim()).filter(text => text && !text.startsWith("#"));
  const sentences = (text: string) => text.replace(/[*_~`]/g, "").split(/(?<=[.?!요])\s+/).filter(Boolean);
  return ([[0, 0], [0, 1], [1, 0]] as const).flatMap(([p, n]) => { const quote = paras[p] ? sentences(paras[p])[n] : undefined;
    return quote ? [{ paragraph: p + 1, quote, grade: "중" as const, reason: "[예시] 글로 쓴 말처럼 들려요.", fix: `[예시] ${quote.replace(/[.?!]$/, "")}, 이걸 입말로 바꿔요.` }] : []; });
};
const demoProjects = () => demoStore ??= [
  demoProject("demo-p1", "[예시] 하루 일이 두 개뿐인데 저녁마다 지치는 이유", "anim", "topic", 0),
  directionDemo(refsDemo(selfDemo(demoProject("demo-p2", "[예시] 1인 창업 첫 달에 꼭 정해야 할 세 가지", "live", "draft", 1, "demo-logan")))),
  demoProject("demo-p3", "[예시] 부업 수익을 세금 걱정 없이 정리하는 법", "live", "outline", 2),
  roleDemo(demoProject("demo-p14", "[예시] 회사에 남을지 떠날지 판단하는 기준 (관점형)", "anim", "outline", 1), "유입형"),
  // 원고 수정 줄이기 (요청 2026-12-28): 베마이 — 한 장 확인 전, 네 칸 가운데 둘이 비었고 원고에는 읽지 않는 문장이 있다.
  roleDemo(demoProject("demo-p18", "[예시] 손님이 처음 알고 살 때까지 네 단계 (베마이)", "anim", "outline", 1), "유입형"),
  demoProject("demo-p4", "[예시] 퇴근 후 2시간 루틴 만들기", "anim", "make", 3, "demo-pd"),
  demoProject("demo-p5", "[예시] 강의 상세페이지 첫 화면 고치기", "live", "review", 5),
  demoProject("demo-p6", "[예시] 처음 쓰는 사업계획서의 순서", "anim", "upload", 8, "demo-logan"),
  shortsDemo(demoProject("demo-p7", "[예시] 고객 인터뷰 질문 다섯 개", "live", "done", 13)),
  waitingDemo(roleDemo(demoProject("demo-p8", "[예시] 구독자 1만 명 전에 할 일", "anim", "topic", 1, "demo-logan"), "유입형")),
  adDemo(demoProject("demo-p9", "[예시] 강점 진단 결과지 30초 광고", "short", "make", 0)),
  demoProject("demo-p10", "[예시] 일이 안 맞을 때 먼저 볼 4칸 (릴스)", "short", "upload", 1),
  demoProject("demo-p11", "[예시] 만나고 싶은데 쉬고도 싶다면", "short", "make", 0),
  demoProject("demo-p12", "[예시] 주말 약속 피곤함", "short", "topic", 0),
  // 한눈에 보기 › 멈춘 일 정리 (대표 12-17): work left for weeks, a copy with the same title, a test-like title.
  staleDemo(roleDemo(demoProject("demo-p15", "[예시] 연봉 보고 옮겼는데 또 힘들다면", "anim", "outline", 35, "demo-logan"), "판매형"), 35),
  staleDemo(demoProject("demo-p16", "[예시] 연봉 보고 옮겼는데 또 힘들다면", "anim", "draft", 12, "demo-logan"), 12),
  staleDemo(demoProject("demo-p17", "[QA테스트] 진단 광고 녹화용", "short", "make", 9), 9),
  { ...demoProject("demo-p13", "[예시] 월요일마다 무거운 사람의 공통점", "card", "draft", 0), yp: { ...demoProject("demo-p13", "", "card", "draft", 0).yp, cardFrom: { kind: "longform", id: "demo-p7", title: "[예시] 고객 인터뷰 질문 다섯 개" } } },
];
// 숏폼 made from a confirmed 대본 (2026-10-28) in the demo; demo-p9 keeps the older scene editor (made before the 대본 step).
const CONFIRMED_SHORT_DEMOS = ["demo-p10", "demo-p11"];
/** Last touched `days` ago, so it shows under 멈춘 일 정리. */
const staleDemo = (project: YpProject, days: number): YpProject => ({ ...project, yp: { ...project.yp, contentUpdatedAt: daysAgo(days) } });
/** The 영상 목적 picked on 주제, so the 관점 한 장 of a 풀링 and of a 키콘텐츠 both show in the demo. */
/** 영상 방향 (2026-12-22): one 개념 이해 example whose 기획안 shows every judgement — 방향 맞음 · 벗어남 · 확인 전 · 다시 확인. */
const directionDemo = (project: YpProject): YpProject => ({ ...project, yp: { ...project.yp, topic: { ...project.yp.topic, direction: { gives: "개념 이해", promise: "[예시] 창업 첫 달에 정하는 일이 무엇인지 한 문장으로 설명할 수 있다" } } } });
const roleDemo = (project: YpProject, role: YpRole): YpProject => ({ ...project, yp: { ...project.yp, topic: { ...project.yp.topic, role } } });
/** Seven 주제 참고 영상, so the 기획안 shows how a long list looks. */
const demoRef = (n: number): YpRef => ({ url: `https://www.youtube.com/watch?v=demo000001${n}`, videoId: `demo000001${n}` });
const refsDemo = (project: YpProject): YpProject => ({ ...project, yp: { ...project.yp, topic: { ...project.yp.topic, refs: [1, 2, 3, 4, 5, 6, 7].map(demoRef) } } });
/** A 숏폼 made as an ad (주제 찾기 › 광고), so 내 영상 shows the 광고 tag. */
const adDemo = (project: YpProject): YpProject => ({ ...project, yp: { ...project.yp, topic: { ...project.yp.topic, purpose: "ad" } } });
/** One example 쇼츠 확정 record with a 대표 comment, so 컨펌 기록 has something to show in the demo. */
function shortsDemo(project: YpProject): YpProject {
  const yp = shortsAction(project.yp, { action: "confirm", note: "[예시] 3편 확정", clips: [1, 2, 3].map(n => ({ id: `demo-clip-${n}`, title: `[예시] 쇼츠 ${n}`,
    metadata: { hook: "첫 문장", desc: "설명 #예시", segments: [{ start: n * 60, end: n * 60 + 40 }] } })) }, { id: "demo-logan", name: "로건" }, daysAgo(2));
  return { ...project, yp: shortsAction(yp, { action: "comment", text: "[예시] 2번 제목을 더 짧게 바꿔 주세요" }, { id: DEMO_ME, name: "리키" }, daysAgo(1)) };
}
/** One example topic the PD confirmed, so 컨펌 기록 has something to show in the demo. */
function selfDemo(project: YpProject): YpProject {
  const at = daysAgo(1);
  return { ...project, yp: { ...project.yp, gates: { ...project.yp.gates, topic: { state: "ok", round: 1, requestedAt: at, requestedBy: "demo-logan", decidedAt: at, decidedBy: "demo-logan", self: true } } } };
}
/** One example waiting for the 대표 컨펌, so 할 일 has something to show in the demo. */
function waitingDemo(project: YpProject): YpProject {
  return { ...project, yp: applyGateAction(project, "topic", "request", { actor: "demo-logan", to: DEMO_ME, now: daysAgo(1) }) };
}
/** Example step contents for the projects past 기획안, so each screen has something to show. */
const demoSource = (fields: Partial<YpSource>): YpSource => ({ url: "https://www.youtube.com/watch?v=demo0000001", videoId: "demo0000001", channel: "예시 채널", views: 251_000, subscribers: 10_000, median: 23_000, at: daysAgo(1), ...fields });
function demoFilledStages(project: YpProject): YpStagesView {
  const kind = project.yp.topic.type;
  // Only the seeded examples carry content; a project made in the demo starts empty like a real one.
  const at = !/^demo-p\d+$/.test(project.id) || project.yp.stage === "topic" ? 0 : ["draft"].includes(project.yp.stage) ? 1 : 2;
  const plan = emptyStage("plan", kind);
  if (at >= 1) Object.assign(plan, { titles: [{ id: "t1", text: "[예시] 저녁마다 지치는 진짜 이유", source: demoSource({ title: "[예시] 월요일마다 지치는 사람의 진짜 이유", lead: "문구", helped: ["주제"], basis: "제목이 「월요일마다」로 때를 콕 집어 내 이야기처럼 읽힌다", structure: "[때]마다 지치는 진짜 이유", cannot: "출연한 의사의 경력", ai: ["lead", "helped", "cannot"] }) }, { id: "t2", text: "[예시] 일이 두 개뿐인데 왜 힘들까" }, { id: "t3", text: "" }],
    thumbs: [{ id: "h1", mode: "text", screen: "책상에 엎드린 사람", copy: "일은 두 개인데", source: demoSource({ title: "[예시] 할 일은 세 개인데 왜 못 끝낼까", structure: "일은 N 개인데", copy: "할 일은 세 개인데" }) }, { id: "h2", mode: "text", screen: "시계와 할 일 목록", copy: "왜 지칠까" }],
    flow: "### 서론: 할 일이 적어도 지치는 이유\n- 하루 일이 두 개뿐인데 지친 날\n- 지치는 것은 일의 양이 아니라는 뜻\n\n### 본론 1: 결정이 사람을 지치게 하는 방식\n- 작은 선택이 쌓이는 과정\n- 기준이 없을 때 매번 새로 고르게 되는 이유\n\n### 본론 2: 고를 것을 줄이는 방법\n- 미리 정해 두면 좋은 기준 세 가지\n- 상황별 예시\n\n### 결론: 오늘 저녁에 적용하는 방법\n- 내가 자주 고르는 것 하나 찾기",
    opening: "[예시] 하루 일이 두 개뿐인데 왜 지치는지 알려 준다", body: "재료: 퇴근길 지하철에서 한숨 쉬는 장면\n논점: 지치는 건 할 일이 아니라 결정이 많아서다\n논점: 기준이 없으면 작은 선택도 매번 새로 고른다", closing: "[예시] 피로는 일의 양보다 내가 고른 기준의 수에서 온다" });
  // 관점형 원고 (대표 2026-12-16): one 풀링형 example so the 관점 한 장 · 〔 〕 steps show in the demo.
  if (project.id === "demo-p14" || project.id === "demo-p15") Object.assign(plan, { format: "pulling", pullStyle: "view" });
  if (project.id === "demo-p18") Object.assign(plan, { format: "pulling", pullStyle: "basic" });
  if (project.id === "demo-p2") {
    const dir = directionKey(project.yp.topic, "");
    plan.extraRefs = [{ ...demoRef(8), gives: "방법 · 순서" }, { ...demoRef(9), gives: "개념 이해" }];
    plan.titles[0].fit = { dir, text: plan.titles[0].text, on: true, why: "까닭을 알게 해 주는 문구라 개념 이해와 맞음", ai: true };
    plan.thumbs[0].fit = { dir };
    Object.assign(plan.thumbs[1], { copy: "딱 3가지만 하세요", fit: { dir, text: "딱 3가지만 하세요", on: false, why: "개념 이해 영상인데 할 일을 약속함", ai: true } });
  }
  // 참고 영상 관문 (2026-12-16): one example whose formulas came from 2단계, so the 공식 근거 line shows in the demo.
  if (project.id === "demo-p2") plan.ai = { by: "리키", model: "claude", at: daysAgo(1), jobId: "demo", patterns: { titlePatterns: [{ skeleton: "[대상] + 꼭 정해야 할 [숫자]가지", count: "6편 중 3편", examples: ["[예시] 창업 첫 달에 꼭 정해야 할 3가지"] }],
    copyPatterns: { main: [{ skeleton: "[숫자]가지만 + 정하세요", count: "6장 중 2장", thumbs: [1, 3] }], sub: [] }, stage: 2,
    refs: [1, 2, 3, 4, 5, 6].map(n => ({ id: `demo-ref-${n}`, title: `[예시] 혼자 일을 시작한 사람이 첫 달에 놓치는 것 ${n}`, channel: `예시 채널 ${n}`, views: 80_000 * n, ratio: 3 + n, url: "https://www.youtube.com/",
      stage: (n < 4 ? 1 : 2) as 1 | 2, reason: n < 4 ? "혼자 시작해서 무엇부터 정할지 모르는 같은 고민이에요." : "「창업」을 「혼자 일하기」로 넓혀 찾았고, 처음에 정할 것을 모르는 같은 고민이에요.", ...(n === 1 ? { pull: "copy" as const } : {}) })) } };
  if (at >= 2) plan.confirmed = confirmPlan(plan, daysAgo(2));
  const outline = emptyStage("outline", kind);
  if (at >= 2) Object.assign(outline, withScriptVersion({ ...outline, spec: { ...outline.spec, runtimeMin: 9 } }, scriptFromPlan(plan), "리키", daysAgo(2), "manual"));
  if (project.id === "demo-p14") outline.viewpoint = { md: "## 1. 약속\n이 영상을 보고 나면 **회사에 남을지 떠날지**를 감이 아니라 세 가지 기준으로 판단해요.\n## 2. 명제\n- 떠날 때는 지금 회사가 싫어서가 아니라 **다음에 할 일**이 보여서예요.\n## 3. 논점 차례\n1. 지금 배우는 것이 있나\n2. 내 일이 이 회사 밖에서도 값이 있나\n3. 1년 뒤 내 모습이 그려지나\n## 4. 맺음\n세 질문에 답이 둘 이상 「아니오」면 떠날 준비를 시작해요.", by: "리키", at: daysAgo(1), model: "예시" };
  if (project.id === "demo-p18") {
    const script = "# [예시] 손님이 처음 알고 살 때까지 네 단계\n\n[1. 도입]\n가게 문을 열었는데 손님이 안 와요. 왜 그럴까요? 손님은 네 단계를 지나야 지갑을 열어요.\n\n썸네일에 있던 네 낱말이 이거예요.\n\n썸네일: 네 단계를 한 줄로 세운 그림\n\n[2. 네 단계]\n먼저 인지예요. 동네에 꽃집이 생긴 걸 아는 때죠. 다음은 관심이에요. 유리창 앞에 한 번 서 보는 때고요.\n\n그다음이 고려예요. 이 집 꽃과 저 집 꽃을 견줘 봐요. 마지막에 계산대 앞에 서요.";
    Object.assign(outline, withScriptVersion(outline, script, "리키", daysAgo(1), "manual"));
    outline.viewpoint = { md: "## 1. 약속\n이 영상을 보고 나면 손님이 **어디서 멈췄는지** 한 단계로 짚을 수 있어요.\n- 썸네일 낱말: 인지(1번) · 관심(2번) · 고려(3번) · 구매(4번)\n## 2. 명제\n- 안 팔리는 까닭은 상품이 아니라 **손님이 멈춘 단계**에 있어요.\n## 3. 논점 차례\n1. 인지\n2. 관심\n3. 고려\n4. 구매\n- 끌고 갈 예시: 동네 꽃집\n## 4. 재료 장부\n- 재료마다 출처를 적어요.\n## 6. 맺음\n멈춘 단계 하나만 고쳐요.", by: "리키", at: daysAgo(1), model: "예시" };
    outline.notes = ["손님은 네 단계를 지나야", "유리창 앞에 한 번", "마지막에 계산대 앞에"].map((quote, i) => ({ id: `n${i + 1}`, quote, before: "", after: "", text: `[예시] 의견 ${i + 1}: 더 짧게 말해 주세요.`, by: "리키", at: daysAgo(1), v: 1, state: "open" as const }));
  }
  const shortTopics = emptyStage("shortTopics", kind);
  if (at >= 2 && ["upload", "shorts", "done"].includes(project.yp.stage)) shortTopics.items = [
    { id: "st1", insight: "[예시] 지치는 건 일이 많아서가 아니라 고를 게 많아서", scene: "퇴근 뒤 소파에서 휴대폰만 보는 3년 차 마케터", paragraph: "본론 1 · 결정이 많다", why: "누구나 겪는 저녁 장면" },
    { id: "st2", insight: "[예시] 내 기준이 없으면 남의 순서로 하루를 산다", scene: "메일 순서대로 일하다 중요한 일을 못 한 날", paragraph: "본론 2 · 내 기준", why: "할 일 목록이 길수록 공감" }];
  // A 숏폼 past its 대본 has a confirmed one, so 제작 shows the automatic making (2026-10-28).
  const shortScript = emptyStage("shortScript", kind);
  if (at >= 2 && CONFIRMED_SHORT_DEMOS.includes(project.id)) {
    const text = "[예시] 친구는 만나고 싶은데 약속은 부담돼요.\n주말을 전부 약속으로 채우면 지치거든요.\n[관계] 만나고 싶은 마음과 쉬고 싶은 마음이 같이 있는 거예요.\n그래서 토요일 오후만 만나고 저녁엔 먼저 들어가요.";
    Object.assign(shortScript, { headCopy: "[예시] 만나고 싶은데 쉬고 싶다", text, confirmed: { at: daysAgo(1), text, headCopy: "[예시] 만나고 싶은데 쉬고 싶다" } });
  }
  // A 숏폼 at 주제 (2026-10-28) starts from a 초안 주제: its 참고 영상 are found and the staff AI's formulas and 주제 후보 wait for the PD.
  if (project.id === "demo-p12") shortScript.research = { by: "리키", model: "예시", at: daysAgo(0), jobId: "demo-job", picked: [], notes: "[예시] 두 영상 모두 첫 화면 큰 글자가 조건과 감정을 부딪치게 했어요.",
    formulas: [
      { name: "[예시] 좋은 조건, 반대 감정", head: "[좋은 조건]인데 [반대 감정]", cover: "[숫자] [조건]인데 [감정]", hook: "[좋은 조건]인데 [반대 감정]이라는 사연이 왔어요", flow: "사연 → 다들 하는 오해 → 진짜 이유 → 작은 해결 (2:2:4:2)", why: "좋은 조건과 반대 감정이 부딪혀 멈춰요", refs: [] },
      { name: "[예시] 체력 문제가 아니에요", head: "[흔한 장면]하는 진짜 이유", cover: "[장면]하는 이유", hook: "[흔한 장면]하면 끝이죠", flow: "장면 → 오해 부정 → 진짜 이유 → 바꾼 하루", why: "누구나 겪는 장면에서 오해를 뒤집어요", refs: [] }],
    topics: [
      { title: "[예시] 약속은 잡았는데 가기 싫을 때", insight: "만나고 싶은 마음과 쉬고 싶은 마음은 같이 있어도 돼요", formula: "[예시] 좋은 조건, 반대 감정", why: "약속을 잡고 나서 취소하고 싶어지는 날" },
      { title: "[예시] 주말 약속 뒤에 더 지치는 진짜 이유", insight: "지치는 건 사람 때문이 아니라 쉴 틈 없는 일정 때문이에요", formula: "[예시] 체력 문제가 아니에요", why: "주말이 끝나면 오히려 더 피곤한 장면" },
      { title: "[예시] 친구는 좋은데 약속은 부담될 때", insight: "부담은 친구가 아니라 약속의 개수에서 와요", formula: "[예시] 좋은 조건, 반대 감정", why: "좋은 사람과의 약속도 부담스러운 마음" }] };
  // A 롱폼 at 주제 (2026-10-30): the staff AI's title formulas and 주제 후보 from its 참고 영상 wait for the PD.
  const topicResearch = emptyStage("topicResearch", kind);
  if (project.id === "demo-p1") topicResearch.research = { by: "리키", model: "예시", at: daysAgo(0), jobId: "demo-job", notes: "[예시] 터진 영상 셋 모두 흔한 오해를 제목에서 뒤집었어요.",
    formulas: [{ formula: "[예시] [흔한 장면]하는 진짜 이유", desire: "내 피곤함이 내 탓이 아니라는 확인", channels: 3, refs: [
      { title: "[예시] 퇴근하면 아무것도 못 하는 진짜 이유", url: "https://www.youtube.com/", channel: "예시 채널 A" }, { title: "[예시] 쉬어도 피곤한 진짜 이유", url: "https://www.youtube.com/", channel: "예시 채널 B" }] }],
    topics: [
      { title: "[예시] 일이 두 개뿐인데 저녁마다 지치는 진짜 이유", insight: "지치는 건 일의 양이 아니라 하루 종일 고르는 결정의 수 때문이에요", formula: "[예시] [흔한 장면]하는 진짜 이유", why: "퇴근하고 소파에 눕는 장면은 누구나 겪어요" },
      { title: "[예시] 쉬는 날에도 머리가 쉬지 않는 진짜 이유", insight: "내 기준이 없으면 쉬는 날도 남의 순서로 보내요", formula: "[예시] [흔한 장면]하는 진짜 이유", why: "주말이 끝나면 더 피곤한 사람이 많아요" },
      { title: "[예시] 할 일 목록을 지워도 개운하지 않은 진짜 이유", insight: "다 했다는 느낌은 개수가 아니라 내가 고른 일에서 와요", formula: "[예시] [흔한 장면]하는 진짜 이유", why: "목록을 다 지운 날의 허전함" }] };
  return { plan: { id: null, version: 0, data: plan }, outline: { id: null, version: 0, data: outline }, shortTopics: { id: null, version: 0, data: shortTopics }, make: { id: null, version: 0, data: emptyStage("make", kind) }, upload: { id: null, version: 0, data: emptyStage("upload", kind) },
    column: { id: null, version: 0, data: emptyStage("column", kind) },
    shortScript: { id: null, version: 0, data: shortScript }, review2: { id: null, version: 0, data: emptyStage("review2", kind) }, screenCheck: { id: null, version: 0, data: emptyStage("screenCheck", kind) }, topicResearch: { id: null, version: 0, data: topicResearch },
    cards: { id: null, version: 0, data: project.id === "demo-p13" ? demoCards() : emptyStage("cards", kind) } };
}
/** One 정리형 draft, so the 카드 만들기 screen has something to show in the demo. */
function demoCards(): YpStageData["cards"] {
  const draft = emptyCardDraft("list", "demo-d1", "리키", daysAgo(0));
  const fill = [["월요일마다 무거운 사람의 공통점 3가지", "쉬어도 안 풀리는 피로는 신호일 수 있어요"], ["실수가 먼저 떠올라요", "칭찬받은 날에도 집에 오는 길엔 그때 왜 그렇게 말했지만 남아요."],
    ["주말에도 일 생각이 나요", "쉬는 날인데 월요일 회의 장면이 머릿속에서 계속 돌아가요."], ["내가 고른 일이 없어요", "하루를 다 써도 내 기준으로 고른 일이 없으면 남는 게 없어요."],
    ["지친 건 양이 아니라 고를 수 없어서예요", ""], ["이번 주에 내가 고를 일 하나를 적어 봐요", "저장해 두기"]];
  draft.slides.forEach((slide, index) => { const [a, b] = fill[index] ?? ["", ""]; const keys = Object.keys(slide.fields); slide.fields = { [keys[0]]: a, ...(keys[1] ? { [keys[1]]: b } : {}) }; });
  return { ...emptyStage("cards", "card"), source: { kind: "longform", title: "[예시] 고객 인터뷰 질문 다섯 개", text: "[예시] 원고 본문", at: daysAgo(0) },
    drafts: [{ ...draft, caption: "[예시] 월요일이 유난히 무겁다면 이 세 가지를 먼저 봐요.", hashtags: ["직장인", "번아웃", "강점"] }], picked: "demo-d1" };
}
/** 약속 is kept on the 주제 (영상 방향), as the server gives it. */
const withDirection = (project: YpProject, stages: YpStagesView): YpStagesView => ({ ...stages, plan: { ...stages.plan, data: withPromise(stages.plan.data, project.yp.topic) } });
const demoStages = new Map<string, YpStagesView>();
const demoShorts = new Map<string, YpShortView>();
const demoShort = (project: YpProject): YpShortView => demoShorts.get(project.id) ?? { id: `demo-short-${project.id}`, version: 1, scenes: [], aiScenes: null, appeals: [], ai: null, images: {}, render: null,
  brief: { purpose: project.yp.topic.purpose === "ad" ? "ad" : "organic", duration: 30, product: "", audience: project.yp.topic.target, goal: "", landingUrl: "", evidence: "", appeal: "", ...project.yp.adSetup } };
const demoFinals = new Map<string, YpFinalView[]>();
let demoInbox = emptyInbox();
const demoAdopted = new Set<string>();
const demoJobResolution = new Map<string, "retry" | "close">();
const demoFeedback = new Map<string, YpFeedbackView[]>();
const demoFiles = new Map<string, string>();
const demoCardCache = "brandy-os-demo-card-images-v1";

async function demoAssetUrl(path: string) {
  const url = demoFiles.get(path);
  if (url || !path.startsWith("youtube/demo/card/")) return url ?? "";
  const response = await (await caches.open(demoCardCache)).match("/" + path);
  if (!response) return "";
  const restored = URL.createObjectURL(await response.blob());
  demoFiles.set(path, restored);
  return restored;
}
const demoCharacters: CardCharacterView[] = [];
/** The demo has no 영상 만드는 컴퓨터: [찾기] returns two example references at once (no images). */
function exampleRefs(id: string, query: string): YpShortRefFetch {
  const now = new Date().toISOString();
  const example = (n: number, title: string, views: number, followers: number, likes: number, transcript: string) => ({ url: `https://www.youtube.com/shorts/demo-${n}`, title, channel: "예시 채널",
    views, ratio: Math.round(views / followers * 10) / 10, followers, likes, source: "market" as const,
    result: { ok: true, durationSeconds: 40, transcript, thumb: false, sheet: false, error: "" }, thumbUrl: null, sheetUrl: null });
  // A link the PD put in, under the 반응도 기준: shown dimmed and not handed to the AI.
  const below = { url: "https://www.instagram.com/reel/demo-3/", title: "[예시] 직접 넣은 릴스 · 반응이 적은 것", channel: "", views: null, ratio: null, source: "pd" as const,
    result: { ok: true, durationSeconds: 30, transcript: "", thumb: false, sheet: false, error: "", views: 32_000, likes: 400, followers: null }, thumbUrl: null, sheetUrl: null };
  return { id: `demo-refs-${id}`, status: "done", query, requestedAt: now, doneAt: now, error: null, items: [
    example(1, "[예시] 연봉 7천인데 그만두고 싶어요", 1_250_000, 92_000, 41_000, "0.0 [예시] 연봉 7천인데 그만두고 싶다는 사연이 왔어요\n2.6 조건은 좋은데 매일 지옥 같대요"),
    example(2, "[예시] 퇴근하면 아무것도 못 하는 이유", 640_000, 120_000, 19_000, "0.0 [예시] 퇴근하고 소파에 누우면 끝이죠\n2.1 체력 문제가 아니에요"),
    // A TikTok shows no follower count: views and likes decide.
    { url: "https://www.tiktok.com/@demo/video/1", title: "[예시] 틱톡 · @demo", channel: "", views: null, ratio: null, source: "pd" as const,
      result: { ok: true, durationSeconds: 28, transcript: "0.0 [예시] 약속 잡아 놓고 취소하고 싶은 사람?", thumb: false, sheet: false, error: "", views: 480_000, likes: 31_000, followers: null }, thumbUrl: null, sheetUrl: null },
    below] };
}
const demoNewsClips = new Map<string, NewsClipCheck[]>();
const demoRefs = new Map<string, YpShortRefFetch>([["demo-p12", exampleRefs("demo-p12", "주말 약속 피곤함")]]);
const demoError = (status: number, code: string, message: string) => new ApiRequestError(message, code, status);
const gateApply = (...args: Parameters<typeof applyGateAction>) => {
  try { return applyGateAction(...args); } catch (error) { throw error instanceof GateError ? demoError(error.status, error.code, error.message) : error; }
};
// Keep each practice tab independent while allowing a reload anywhere in the card flow.
const cardSessionKey = "bos-demo-cards-v1";
let cardSessionLoaded = false;
function restoreCardSession() {
  if (typeof window === "undefined" || cardSessionLoaded) return;
  cardSessionLoaded = true;
  const raw = window.sessionStorage.getItem(cardSessionKey);
  if (!raw) return;
  const saved = JSON.parse(raw) as { projects: YpProject[]; stages: [string, YpStagesView][]; trash: YpTrashed[] };
  demoStore = [...saved.projects, ...demoProjects().filter(p => p.yp.topic.type !== "card")];
  demoTrash.push(...saved.trash);
  for (const [id, stages] of saved.stages) demoStages.set(id, stages);
}
function saveCardSession(project: YpProject) {
  if (project.yp.topic.type !== "card" || typeof window === "undefined") return;
  const projects = demoProjects().filter(p => p.yp.topic.type === "card");
  const trash = demoTrash.filter(item => item.project.yp.topic.type === "card");
  const ids = new Set([...projects, ...trash.map(item => item.project)].map(p => p.id));
  const stages = [...demoStages].filter(([id]) => ids.has(id));
  window.sessionStorage.setItem(cardSessionKey, JSON.stringify({ projects, stages, trash }));
}
function demoClient(): YpClient {
  restoreCardSession();
  const find = (id: string) => {
    const project = demoProjects().find(row => row.id === id);
    if (!project) throw demoError(404, "YOUTUBE_PROJECT_NOT_FOUND", "프로젝트를 찾지 못했습니다.");
    return project;
  };
  const stagesOf = (project: YpProject) => { if (!demoStages.has(project.id)) demoStages.set(project.id, demoFilledStages(project)); return withDirection(project, demoStages.get(project.id)!); };
  const withCardSummary = (project: YpProject, include?: boolean) => include && project.yp.topic.type === "card"
    ? { ...project, cardSummary: cardListSummary(stagesOf(project).cards.data, project.yp.stage) } : project;
  const put = (next: YpProject) => { demoStore = demoProjects().map(row => row.id === next.id ? next : row); saveCardSession(next); return structuredClone(next); };
  const bump = (project: YpProject, yp: YpProject["yp"] = project.yp) => put({ ...project, version: project.version + 1, updatedAt: new Date().toISOString(), yp });
  const add = (title: string, input: Parameters<YpClient["create"]>[0], multiFrom?: string) => {
    const now = new Date().toISOString();
    const meta = newProjectMeta({ type: input.kind ?? null, target: input.target ?? "", note: input.note ?? "", refs: input.refs ?? [], ...(input.refsWhy ? { refsWhy: input.refsWhy } : {}), ...(input.purpose ? { purpose: input.purpose } : {}), ...(input.direction && nextDirection(undefined, input.direction) ? { direction: nextDirection(undefined, input.direction) } : {}) }, now, multiFrom);
    if (input.adSetup) { meta.yp.adSetup = input.adSetup; meta.yp.isTest = Boolean(input.isTest); }
    const project: YpProject = { id: `demo-${crypto.randomUUID()}`, version: 1, title, assigneeId: input.assigneeId ?? DEMO_ME, ownerId: DEMO_ME, updatedAt: now, yp: meta.yp };
    demoStore = [project, ...demoProjects()];
    return project;
  };
  const checkVersion = (version: number, expected: number) => {
    if (version !== expected) throw demoError(409, "RECORD_VERSION_CONFLICT", "다른 사람이 먼저 고쳤어요. 새로 불러와 주세요.");
  };
  const gate: YpClient["gate"] = async (id, name, action, expectedVersion, reply, to) => {
    const project = find(id);
    checkVersion(project.version, expectedVersion);
    const now = new Date().toISOString();
    if (action === "cancel" || action === "reopen") return { project: bump(project, gateApply(project, name, action, { actor: DEMO_ME, now })), created: [] };
    if (name !== "topic") {
      const stages = stagesOf(project);
      const missing = project.yp.topic.type === "card" ? (name === "draft" ? cardsMissing(stages.cards.data) : "")
        : name === "draft" ? project.yp.topic.type === "short" ? shortScriptMissing(stages.shortScript.data) : lookMissing(project.yp.topic.type, project.yp.topic.role, stages.plan.data) || draftMissing(stages.plan.data) : (demoFinals.get(id) ?? []).length ? "" : "최종본을 올려주세요";
      if (name==="draft" && project.yp.topic.purpose==="ad") {
        const script=stages.shortScript.data;
        const issue=adCopyIssues(script.headCopy+"\n"+script.text,demoShort(project).brief.evidence)[0];
        if(issue) throw demoError(400,"GATE_INCOMPLETE",issue);
      }
      if (missing) throw demoError(400, "GATE_INCOMPLETE", missing);
      const yp = gateApply(project, name, action, { actor: DEMO_ME, now, reply, to });
      if (name === "draft" && action === "confirm") { const stages = stagesOf(project); demoStages.set(id, { ...stages, plan: { ...stages.plan, data: { ...stages.plan.data, confirmed: confirmPlan(stages.plan.data, now) } } }); }
      // 카드 확정 fixes the picked cards, as fixConfirmedCards does on the server (no GPT check here: it waits for [검사하기]).
      if (name === "draft" && action === "confirm" && project.yp.topic.type === "card") {
        const stages = stagesOf(project), draft = stages.cards.data.drafts.find(row => row.id === stages.cards.data.picked);
        if (draft) demoStages.set(id, { ...stages, cards: { ...stages.cards, data: { ...stages.cards.data, confirmed: { at: "", draftId: draft.id, sig: cardSignature(draft) } } } });
      }
      return { project: bump(project, yp), created: [] };
    }
    const missing = topicMissing(project.title, project.yp.topic) || roleMissing(project.yp.topic) || refsMissing(project.yp.topic);
    if (missing) throw demoError(400, "TOPIC_INCOMPLETE", missing);
    const [first, ...rest] = topicLines(project.title).slice(0, YP_MAX_LINES);
    const saved = put({ ...project, title: first, version: project.version + 1, updatedAt: now, yp: gateApply(project, "topic", action, { actor: DEMO_ME, now, reply, to }) });
    const created = rest.map(line => {
      const extra = add(line, { kind: project.yp.topic.type, target: project.yp.topic.target, note: project.yp.topic.note, refs: project.yp.topic.refs, refsWhy: project.yp.topic.refsWhy, assigneeId: project.assigneeId }, project.id);
      return put({ ...extra, yp: gateApply(extra, "topic", action, { actor: DEMO_ME, now }) });
    });
    return { project: saved, created };
  };
  return {
    demo: true,
    list: async include => structuredClone(demoProjects().map(project => withCardSummary(project, include))),
    // One AI job running on the first video in 제작, one stopped on a 기획안 and one result that arrived on a 구성안, so the screen shows every group.
    overview: async space => {
      const projects = space === "classroom" ? [] : structuredClone(demoProjects()), at = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
      const making = projects.find(row => row.yp.stage === "make"), planning = projects.find(row => row.yp.stage === "draft" && row.yp.gates.draft.state === "none");
      const outlining = projects.find(row => row.yp.stage === "outline");
      const jobs: OvJob[] = [
        ...(making ? [{ sourceId: making.id, task: "마이인 기획표(장면 · 비유 · 자료 후보)", status: "active" as const, requestedAt: at(9), claimedAt: at(4), failReason: null }] : []),
        ...(planning ? [{ id: "demo-job-blocked", ownerId: DEMO_ME, sourceId: planning.id, task: "기획안(제목 · 썸네일 문구 · 이 영상이 말할 것)", status: "blocked" as const, requestedAt: at(50), claimedAt: at(48), failReason: "참고 영상 주소를 열지 못했어요" }] : []),
        ...(outlining && !demoAdopted.has("demo-job-arrived") ? [{ id: "demo-job-arrived", ownerId: DEMO_ME, sourceId: outlining.id, task: "원고(축 · 설계 · 초안 · 검수)", status: "done" as const, requestedAt: at(70), claimedAt: at(66), failReason: null, doneAt: at(12),
          report: { conclusion: "[예시] 초안 한 편 완성 · 고칠 곳 2군데만 보면 돼요", did: ["[예시] 축 3개 중 '퇴근 뒤 1시간'으로 설계", "[예시] 초안 9분 분량", "[예시] 관문 1 검사 두 번 돌림"], evidence: ["[예시] 「[기록] 원고 공정 정본」 §2", "[예시] 참고 영상 3편 대본"], canon: "[예시] 관문 1 통과 · '여러분' 2곳 바꿈" } }] : []),
      ];
      for (const job of jobs) {
        const resolution = job.id ? demoJobResolution.get(job.id) : undefined;
        if (resolution === "retry") { job.status = "backlog"; job.claimedAt = null; job.failReason = null; }
        if (resolution === "close") job.closedAt = at(0);
      }
      return { projects, jobs, canConfirm: true, inbox: demoInbox, progress: { reasons: {}, errors: {} } };
    },
    changeInbox: async (_space, change) => {
      demoInbox = applyInboxChange(demoInbox, change);
      return demoInbox;
    },
    adoptJob: async (jobId, action) => { if (action === "undo") demoAdopted.delete(jobId); else if (action) demoJobResolution.set(jobId, action); else demoAdopted.add(jobId); },
    get: async id => structuredClone(find(id)),
    bundle: async id => { const project = find(id); return structuredClone({ project, stages: stagesOf(project), finals: demoFinals.get(id) ?? [] }); },
    create: async input => structuredClone(add(input.title ?? "", input)),
    createCard: async input => {
      const now = new Date().toISOString();
      const from = input.from === "project" ? find(input.projectId) : null;
      if (from && !cardSourceProjectReady(from)) throw demoError(409, "CARD_SOURCE_NOT_READY", "최종 검토 컨펌이 끝난 영상에서 카드뉴스를 만들 수 있어요.");
      const title = input.from === "none" ? input.title : from ? from.title : "[예시] 스레드 글";
      const made = add(title, { kind: "card", target: input.from === "none" ? input.target : "원본과 같아요", note: input.from === "none" ? input.note ?? "" : "" });
      const project = put({ ...made, yp: { ...gateApply(made, "topic", "confirm", { actor: DEMO_ME, now }), ...(from ? { cardFrom: { kind: from.yp.topic.type === "short" ? "short" as const : "longform" as const, id: from.id, title: from.title } } : input.from === "threads" ? { cardFrom: { kind: "threads" as const, id: input.itemId, title } } : {}) } });
      demoStages.set(project.id, { ...stagesOf(project), cards: { id: null, version: 0, data: { ...emptyStage("cards", "card"), focus: input.from === "none" ? "" : input.focus ?? "", recommend: initialCardRecommendation(project.yp.cardFrom?.kind ?? "none"), source: { kind: from ? (from.yp.topic.type === "short" ? "short" : "longform") : input.from === "threads" ? "threads" : "none", title, text: from ? "[예시] 원고" : "", at: now } } } });
      saveCardSession(project);
      return structuredClone(project);
    },
    cardSources: async () => [...projectCardSources(demoProjects()), { id: "demo-approved-thread", from: "threads", kind: "threads", title: "[예시] 스레드 글", updatedAt: daysAgo(0) }],
    cardCovers: async ids => Object.fromEntries(ids.flatMap(id => {
      const project = demoProjects().find(row => row.id === id && row.yp.topic.type === "card");
      if (!project) return [];
      const cards = stagesOf(project).cards.data;
      const draft = cards.drafts.find(row => row.id === (project.yp.stage === "draft" ? cards.picked : cards.confirmed?.draftId || cards.picked)) ?? cards.drafts[0];
      return draft ? [[id, structuredClone(draft)]] : [];
    })),
    cardsFile: async () => { throw demoError(400, "DEMO_NO_RENDER", "연습 화면에서는 이미지를 만들지 않아요. 미리보기로 확인해 주세요."); },
    cardInstagram: async () => ({ mode: "practice", accounts: [] }),
    postCardInstagram: async (id, input) => {
      const project = find(id), stages = stagesOf(project), cards = stages.cards.data, now = new Date().toISOString();
      const blocked = cardInstagramBlocked(cards, input.episode, "practice", Date.now());
      if (blocked) throw demoError(409, "CARD_POST_BLOCKED", blocked);
      const run: CardInstagramRun = { id: crypto.randomUUID(), episode: input.episode, mode: "practice", state: "done", at: now, by: "리키", sig: input.sig, account: "", checkpoint: { receipts: [] } };
      const stage: YpStageView<"cards"> = { ...stages.cards, version: stages.cards.version + 1, data: { ...cards, instagram: [...(cards.instagram ?? []).filter(row => row.episode !== input.episode), run] } };
      demoStages.set(id, { ...stages, cards: stage });
      saveCardSession(project);
      return structuredClone(stage);
    },
    // 연습 화면: no GPT; a grey 「연습 그림」 board with the scene stands in for the picture.
    cardDraw: async (_id, input) => {
      const { width, height } = CARD_DRAW_SIZE, scene = input.scene.slice(0, 40).replace(/[<&>"]/g, "");
      const path = `youtube/demo/card/${crypto.randomUUID()}.png`;
      demoFiles.set(path, `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#e4e6ec"/><text x="50%" y="46%" font-size="64" text-anchor="middle" fill="#43474c">연습 그림</text><text x="50%" y="54%" font-size="36" text-anchor="middle" fill="#43474c">${scene}</text></svg>`)}`);
      return { path, w: width, h: height };
    },
    cardCharacters: async () => structuredClone(demoCharacters),
    addCardCharacter: async input => {
      demoCharacters.push({ id: crypto.randomUUID(), name: input.name, path: input.path, at: new Date().toISOString(), byId: DEMO_ME, by: "리키", url: demoFiles.get(input.path) ?? "" });
      return structuredClone(demoCharacters);
    },
    removeCardCharacter: async characterId => { demoCharacters.splice(demoCharacters.findIndex(row => row.id === characterId) >>> 0, 1); return structuredClone(demoCharacters); },
    update: async (id, expectedVersion, { assigneeId, isTest, cardCategory, ...fields }) => {
      const project = find(id);
      checkVersion(project.version, expectedVersion);
      const content = Object.keys(fields).length > 0;
      if ((Object.keys(fields) as (keyof typeof TOPIC_FIELD_OF)[]).some(key => key !== "channel" && !topicFieldEditable(project, key) && !(key === "role" && roleMovable(project)) && !(key === "direction" && Object.keys(fields.direction ?? {}).every(part => directionOpen(project).includes(part as keyof YpDirection))))) throw demoError(409, "FIELD_LOCKED", "지금은 이 칸을 고칠 수 없어요.");   // the channel moves at any step, as on the server
      const topic = project.yp.topic, direction = fields.direction ? nextDirection(topic.direction, fields.direction) : topic.direction;
      if (cardCategory !== undefined && (fields.kind === undefined ? topic.type : fields.kind) !== "card") throw demoError(400, "NOT_A_CARD", "카드뉴스의 카테고리만 바꿀 수 있어요.");
      const meta = { ...project.yp, ...(isTest !== undefined ? { isTest } : {}), ...(cardCategory !== undefined ? { cardCategory } : {}) };
      return put({
        ...project, version: project.version + 1, updatedAt: new Date().toISOString(),
        title: fields.title ?? project.title, assigneeId: assigneeId !== undefined ? assigneeId : project.assigneeId,
        yp: content ? { ...meta, contentUpdatedAt: new Date().toISOString(), topic: { type: fields.kind !== undefined ? fields.kind : topic.type, target: fields.target ?? topic.target, note: fields.note ?? topic.note, refs: fields.refs ?? topic.refs, ...((fields.refsWhy ?? topic.refsWhy) ? { refsWhy: fields.refsWhy ?? topic.refsWhy } : {}),
          ...((fields.purpose !== undefined ? fields.purpose : topic.purpose) ? { purpose: (fields.purpose !== undefined ? fields.purpose : topic.purpose)! } : {}),
          ...((fields.channel ?? topic.channel) ? { channel: fields.channel ?? topic.channel } : {}),
          ...((fields.role !== undefined ? fields.role : topic.role) ? { role: (fields.role !== undefined ? fields.role : topic.role)! } : {}),
          ...(direction ? { direction } : {}) } } : meta,
      });
    },
    topicGate: (id, action, expectedVersion, reply, to) => gate(id, "topic", action, expectedVersion, reply, to),
    gate,
    saveStage: async (id, kind, expectedVersion, patch) => {
      const project = find(id);
      const stages = stagesOf(project);
      const current = stages[kind];
      checkVersion(current.version, expectedVersion);
      const now = new Date().toISOString();
      let data = { ...current.data, ...patch } as YpStageData[typeof kind];
      if (kind === "outline") {
        const { saveVersion, restore, note, noteState, applyNote, applyNotes, pdCheck, viewpoint, ...fields } = patch as { script?: string; saveVersion?: boolean; restore?: number; pdCheck?: Pick<YpPdCheck, "rows" | "length" | "tests">; viewpoint?: { md: string; confirm: boolean; pair?: string } } & YpNotePatch;
        const outline = { ...current.data, ...fields } as YpStageData["outline"];
        const empty = viewpoint?.confirm && ypPullStyle(stages.plan.data) === "basic" ? placesMissingText(placesMissing(viewpoint.md)) : "";
        if (empty) throw demoError(409, "VIEWPOINT_PLACES", `${empty}. 그 뒤에 확인해 주세요.`);
        if (viewpoint) { const old = outline.viewpoint, same = old?.md === viewpoint.md.trim(); const role = ypPurposeNow(project.yp.topic.role, stages.plan.data, old), page = same && old ? { md: old.md, by: old.by, at: old.at, model: old.model, role: old.role, keyForm: old.keyForm } : { md: viewpoint.md.trim(), by: "리키", at: now, role, ...(role === "판매형" ? { keyForm: outline.keyForm } : {}) };
          outline.viewpoint = viewpoint.confirm ? { ...page, ...(viewpoint.pair ? { pair: viewpoint.pair } : {}), confirmedAt: now, confirmedBy: "리키" } : same ? old : page; }
        if (pdCheck) outline.pdCheck = { ...pdCheck, key: scriptKey(outline.script), v: outline.versions.at(-1)?.v ?? 0, at: now, by: "리키" };
        const versioned = restore ? withScriptVersion(outline, outline.versions.find(item => item.v === restore)?.md ?? outline.script, "리키", now, "restore")
          : saveVersion ? withScriptVersion(outline, outline.script, "리키", now, "manual") : fields.script !== undefined ? keepReplaced(outline, (current.data as YpStageData["outline"]).script, "리키", now) : outline;
        const next = withNotePatch(versioned, { note, noteState, applyNote, applyNotes }, "리키", now, crypto.randomUUID().slice(0, 8));
        const before = current.data as YpStageData["outline"], shut = (item: YpStageData["outline"]) => ypScriptLocked(project.yp.stage, project.yp.topic.type, stages.plan.data, item);
        if (next.script !== before.script && shut(before) && shut(next)) throw demoError(409, "SCRIPT_LOCKED", SCRIPT_LOCKED);
        data = next as YpStageData[typeof kind];
      }
      if (kind === "make") {
        const make = { ...(current.data as YpStageData["make"]) }; const p = patch as Record<string, unknown>;
        if (typeof p.editDue === "string" && p.editDue !== make.editDue) { make.log = [{ at: now, by: "리키", from: make.editDue, to: p.editDue, why: String(p.editDueWhy ?? "") }, ...make.log]; make.editDue = p.editDue; }
        if (typeof p.status === "string") { make.status = p.status as typeof make.status; make.statusAt = { ...make.statusAt, [p.status]: now }; }
        const thumb = p.thumb as { slot: "A" | "B" | "C"; path: string; name: string } | undefined;
        if (thumb) make.thumbs = { ...make.thumbs, [thumb.slot]: { path: thumb.path, name: thumb.name, at: now } };
        const final = p.addFinal as { path: string; name: string; bytes: number } | undefined;
        if (final) { make.finals = [...make.finals, { v: make.finals.length + 1, at: now, by: "리키", ...final }]; demoFinals.set(id, [...(demoFinals.get(id) ?? []), { v: (demoFinals.get(id) ?? []).length + 1, at: now, source: "upload", name: final.name, bytes: final.bytes, durationSeconds: null, path: final.path }]); }
        if (typeof p.aTitle === "string") make.aTitle = p.aTitle; if (typeof p.aReason === "string") make.aReason = p.aReason;
        const pair = p.pair as { slot: "A" | "B" | "C"; title: string; copy: string; reason: string } | undefined;
        if (pair) { const { slot, ...edit } = pair; const edits = { ...make.edits }; if (edit.title || edit.copy) edits[slot] = { ...edit, at: now, by: "리키" }; else delete edits[slot]; make.edits = edits; if (slot === "A") { make.aTitle = ""; make.aReason = ""; } }
        if (make.status !== "done" && (final || thumb) && (demoFinals.get(id) ?? []).length && !thumbsMissing(make)) make.status = "done";
        data = make as YpStageData[typeof kind];
      }
      if (kind === "column") {
        const { items } = current.data as YpStageData["column"]; const p = patch as { item?: string; html?: string; remove?: true; fill?: { slot: string; path?: string; url?: string; name?: string } };
        const change = (item: YpStageData["column"]["items"][number]) => {
          if (p.fill) { const { slot, ...fill } = p.fill; const fills = { ...item.fills }; if (fill.path || fill.url) fills[slot] = fill; else delete fills[slot]; return { ...item, fills }; }
          return typeof p.html === "string" ? { ...item, html: p.html } : item;
        };
        data = { items: !p.item ? [...items, { id: crypto.randomUUID().slice(0, 8), html: p.html ?? "", fills: {}, ai: null }]
          : p.remove ? items.filter(item => item.id !== p.item) : items.map(item => item.id === p.item ? change(item) : item) } as YpStageData[typeof kind];
      }
      if (kind === "cards") {
        try {
          let cards = current.data as YpStageData["cards"];
          const uid = () => crypto.randomUUID().slice(0, 8);
          if ("mondaySample" in patch && id === "demo-p13") {
            const previousPick = cards.picked;
            cards = nextCards(project, cards, { add: "steps" }, "데모", now, uid);
            const sample = cards.drafts.at(-1)!;
            const slides = sample.slides.map((slide, index) => ({ ...slide, ...(index === 3 ? { layout: "spotlight" as const } : {}), fields: mondayFields(slide, index)! }));
            cards = nextCards(project, cards, { draft: { ...sample, slides, caption: "일요일 밤 걱정을 내일의 첫 행동으로 옮기는 세 단계", hashtags: ["월요일", "업무기록", "직장인"] }, pick: previousPick }, "데모", now, uid);
          } else cards = nextCards(project, cards, patch as CardsPatch, "리키", now, uid);
          data = cards as YpStageData[typeof kind];
        }
        catch (error) { throw error instanceof CardError ? demoError(error.status, error.code, error.message) : error; }
      }
      const stage = { id: current.id ?? `demo-${kind}-${id}`, version: current.version + 1, data } as YpStageView<typeof kind>;
      demoStages.set(id, { ...stages, [kind]: stage });
      saveCardSession(project);
      return structuredClone({ stage, project });
    },
    // The demo has no MYIN site: it records what MYIN would answer, with the production address shape.
    columnMyin: async (id, itemId, action, expectedVersion) => {
      const project = find(id);
      const stages = stagesOf(project);
      checkVersion(stages.column.version, expectedVersion);
      const now = new Date().toISOString();
      const items = stages.column.data.items.map(item => {
        if (item.id !== itemId) return item;
        if (action !== "send" && !item.myin) throw demoError(409, "MYIN_NOT_SENT", "먼저 마이인에 임시 글로 올려 주세요.");
        const slug = columnMeta(item.html).slug || "demo-column";
        const status = action === "send" ? item.myin?.status ?? "draft" : action === "publish" ? "published" : "draft";
        return { ...item, myin: { id: item.myin?.id ?? `demo-${item.id}`, slug, status, url: `https://www.myinlab.co.kr/articles/${slug}`, at: now, by: "리키",
          publishedAt: status === "published" ? item.myin?.publishedAt ?? now : null, sig: action === "send" ? columnSignature(item) : item.myin?.sig ?? "" } as const };
      });
      const stage = { ...stages.column, version: stages.column.version + 1, data: { items } };
      demoStages.set(id, { ...stages, column: stage });
      return structuredClone({ stage, project });
    },
    move: async (id, to, expectedVersion, disposition) => {
      const project = find(id);
      checkVersion(project.version, expectedVersion);
      const stages = stagesOf(project);
      if (project.yp.topic.type === "card" && to === "done") {
        const evidence = finishedCardPublication(stages.cards.data, new Date().toISOString());
        if (!["upload", "done"].includes(project.yp.stage) || project.yp.cardPublication || !evidence) throw demoError(409, "STAGE_NOT_READY", "게시 주소 또는 게시 안 함 이유를 저장해 주세요.");
        return bump(project, { ...project.yp, stage: to, stageEnteredAt: new Date().toISOString(), cardPublication: evidence });
      }
      if (project.yp.topic.purpose === "ad" && to === "done") {
        const decision = adDisposition(disposition);
        if (!decision || !["upload","done"].includes(project.yp.stage) || project.yp.adRelease) throw demoError(409,"AD_RELEASE_REQUIRED","최종 검토 후 광고 ID 또는 미집행 이유를 남겨 주세요.");
        const now = new Date().toISOString();
        return bump(project,{...project.yp,stage:to,contentUpdatedAt:now,adRelease:{...decision,at:now}});
      }
      const reason = to === "make" ? outlineMissing(stages.outline.data) : to === "review" ? ((demoFinals.get(id) ?? []).length ? thumbsMissing(stages.make.data) : "최종본을 올려주세요") : "";
      if (reason) throw demoError(409, "STAGE_NOT_READY", reason);
      return bump(project, { ...project.yp, stage: to, stageEnteredAt: new Date().toISOString() });
    },
    uploadAsset: async (_id, kind, file) => {
      const path = `youtube/demo/${kind}/${crypto.randomUUID()}.${file.name.split(".").pop()?.toLowerCase() ?? "bin"}`;
      if (kind === "card") {
        try { await (await caches.open(demoCardCache)).put("/" + path, new Response(file)); }
        catch { throw new Error("이 브라우저에 이미지를 저장하지 못했어요. 저장 공간을 확인하고 다시 첨부해 주세요."); }
      }
      demoFiles.set(path, URL.createObjectURL(file));
      return { path, name: file.name, bytes: file.size };
    },
    assetUrl: (_id, path) => demoAssetUrl(path),
    finalUrl: async (_id, final) => final.path ? demoFiles.get(final.path) ?? null : null,
    finalSrt: async () => null,
    sceneMarks: async () => [],
    feedback: async id => structuredClone(demoFeedback.get(id) ?? []),
    addFeedback: async (id, input) => {
      const item: YpFeedbackView = { id: crypto.randomUUID(), version: 1, text: input.text ?? "", who: "리키", whoId: DEMO_ME, at: new Date().toISOString(), target: input.target, ver: input.ver,
        t: input.t ?? null, range: input.range ?? null, kind: input.kind ?? "", sug: input.sug ?? "", reaction: input.reaction ?? false, status: "open", declinedWhy: "", fixedIn: null, replies: [],
        marks: cleanMarks(input.marks), files: input.files ?? [] };
      demoFeedback.set(id, [...(demoFeedback.get(id) ?? []), item]);
      return structuredClone(item);
    },
    feedbackUpload: async (_id, file) => {
      if (!FEEDBACK_FILE_TYPES[file.type]) throw demoError(400, "FEEDBACK_FILE_TYPE", "이미지(jpg·png·webp·gif)나 PDF만 올릴 수 있어요.");
      const path = `feedback/demo/${Date.now()}-${crypto.randomUUID()}.${FEEDBACK_FILE_TYPES[file.type]}`;
      demoFiles.set(path, URL.createObjectURL(file));
      return { path, name: file.name.slice(0, 160), mime: file.type, size: file.size };
    },
    feedbackFileUrl: async (_id, path) => demoFiles.get(path) ?? "",
    actFeedback: async (id, itemId, _expected, action, text = "", replyId) => {
      const items = demoFeedback.get(id) ?? [];
      const latest = (demoFinals.get(id) ?? []).at(-1)?.v ?? null;
      let next: YpFeedbackView[];
      try {
        next = items.map(item => {
          if (item.id !== itemId) return item;
          const after = applyFeedback({ ...item }, { id: DEMO_ME, name: "리키", admin: true }, { action, text, replyId }, new Date().toISOString(), latest, item.target);
          const cleared = { doneBy: undefined, doneAt: undefined, confirmedBy: undefined, confirmedAt: undefined, deleted: undefined, editedAt: undefined };
          return { ...item, ...cleared, ...after, version: item.version + 1 };
        });
      } catch (reason) { if (reason instanceof FeedbackRuleError) throw demoError(reason.status, reason.code, reason.message); throw reason; }
      demoFeedback.set(id, next);
      return structuredClone(next.find(item => item.id === itemId)!);
    },
    uploadSession: async () => { throw demoError(409, "DEMO", "데모에서는 유튜브에 올리지 않아요."); },
    uploadComplete: async () => { throw demoError(409, "DEMO", "데모에서는 유튜브에 올리지 않아요."); },
    uploadStatus: async () => ({ processing: "succeeded", percent: 100, privacy: "private", publishAt: null }),
    confirm: async (id, gateName, action, expectedVersion, extra = {}) => {
      const project = find(id);
      checkVersion(project.version, expectedVersion);
      const now = new Date().toISOString();
      if (action === "note") return bump(project, { ...project.yp, notes: [...(project.yp.notes ?? []), { gate: gateName, at: now, by: DEMO_ME, name: "리키", text: extra.memo ?? "" }] });
      const next = bump(project, gateApply(project, gateName, action, { actor: DEMO_ME, now, ...extra }));
      if (gateName === "draft" && action === "ok") { const stages = stagesOf(project); demoStages.set(id, { ...stages, plan: { ...stages.plan, data: { ...stages.plan.data, confirmed: confirmPlan(stages.plan.data, now) } } }); }
      return next;
    },
    shorts: async (id, expectedVersion, input) => {
      const project = find(id);
      checkVersion(project.version, expectedVersion);
      // The demo keeps no shorts scripts, so a 확정 answers like an empty pick; a comment is kept.
      try { return bump(project, shortsAction(project.yp, input.action === "confirm" ? { ...input, clips: [] } : input, { id: DEMO_ME, name: "리키" }, new Date().toISOString())); }
      catch (error) { throw error instanceof GateError ? demoError(error.status, error.code, error.message) : error; }
    },
    members: async () => DEMO_MEMBERS,
    approvers: async () => [DEMO_ME],
    channelName: async () => "브랜디액션",
    legacy: async () => [],
    schedule: async () => ({ entries: structuredClone(demoScheduleEntries), items: demoProjects().map(project => {
      const make = stagesOf(project).make;
      const waiting = (["topic", "draft", "review"] as const).find(gate => project.yp.gates[gate].state === "wait");
      const upload = stagesOf(project).upload.data;
      return structuredClone({ project, makeVersion: make.version, editDue: make.data.editDue, uploadPlan: make.data.uploadPlan ?? "", publishAt: upload.run?.publishAt || upload.publishAt || "", log: make.data.log.filter(item => item.field).slice(0, 5),
        waiting: waiting ? { gate: waiting, requestedAt: project.yp.gates[waiting].requestedAt ?? "" } : null });
    }) }),
    scheduleEntry: async change => {
      try { demoScheduleEntries = applyScheduleEntryChange(demoScheduleEntries, change, { name: "리키", now: new Date().toISOString(), newId: crypto.randomUUID() }); }
      catch (error) { throw demoError(400, "SCHEDULE_ENTRY_INVALID", (error as Error).message); }
      return structuredClone(demoScheduleEntries);
    },
    saveAdResult: async (id, uploadVersion, change) => {
      const project = find(id); const stages = stagesOf(project); const upload = stages.upload;
      checkVersion(upload.version, uploadVersion);
      let ads = (upload.data.ads ?? []).filter(row => row.id !== change.remove);
      if (change.entry) { const row = { ...change.entry, id: change.entry.id || String(Date.now()), at: new Date().toISOString(), by: "리키", appeal: "[예시] 결과지를 바로 써먹는 법", headCopy: "[예시] 결과지 30초 요약" }; ads = [...ads.filter(item => item.id !== row.id), row]; }
      demoStages.set(id, { ...stages, upload: { ...upload, version: upload.version + 1, data: { ...upload.data, ads } } });
      return { ads, version: upload.version + 1 };
    },
    cta: async (_ownerId, videos) => ({ history: demoCta.history, ...(videos ? { videos: demoCta.videos } : {}) }),
    ctaApply: async input => {
      const items = input.videoIds.map(id => { const video = demoCta.videos.find(row => row.id === id)!; const plan = ctaPlan(video.description, input.find, input.replace);
        if ("next" in plan && plan.next !== undefined) video.description = plan.next; return { videoId: id, error: "next" in plan ? "" : plan.problem, ok: "next" in plan }; });
      const change = { id: `cta-${Date.now()}`, at: new Date().toISOString(), by: "리키", find: input.find, replace: input.replace, undoneAt: null, done: items.filter(row => row.ok).length, undone: 0, failed: items.filter(row => !row.ok).map(row => ({ videoId: row.videoId, error: row.error })) };
      demoCta.history = [change, ...demoCta.history]; return { change };
    },
    ctaUndo: async () => { throw demoError(409, "DEMO", "데모에서는 되돌리지 않아요."); },
    adHistory: async () => rankAds(demoProjects().flatMap(project => (stagesOf(project).upload.data.ads ?? []).map(result => ({ projectId: project.id, title: projectName(project), isTest:!!project.yp.isTest,released:project.yp.adRelease?.kind==="published", result })))),
    moveDates: async (id, makeVersion, patch) => {
      const project = find(id); const stages = stagesOf(project); const make = stages.make;
      checkVersion(make.version, makeVersion);
      const editDue = patch.editDue ?? make.data.editDue; const uploadPlan = patch.uploadPlan ?? make.data.uploadPlan ?? "";
      if (editDue && uploadPlan && uploadPlan < editDue) throw demoError(409, "DATE_ORDER", "업로드 일정은 편집 완료 일정보다 앞으로 옮길 수 없어요.");
      const now = new Date().toISOString();
      const log = [...(patch.editDue !== undefined ? [{ at: now, by: "리키", from: make.data.editDue, to: patch.editDue, why: patch.why ?? "", field: "editDue" as const }] : []),
        ...(patch.uploadPlan !== undefined ? [{ at: now, by: "리키", from: make.data.uploadPlan ?? "", to: patch.uploadPlan, why: patch.why ?? "", field: "uploadPlan" as const }] : []), ...make.data.log];
      demoStages.set(id, { ...stages, make: { ...make, version: make.version + 1, data: { ...make.data, editDue, uploadPlan, log } } });
    },
    reviewers: async (id, makeVersion, input) => {
      const project = find(id); const stages = stagesOf(project); const make = stages.make;
      checkVersion(make.version, makeVersion);
      const prev = make.data.reviewers ?? [];
      const reviewers = input.action === "set" ? setReviewers(prev, input.reviewers).list : markReviewed(prev, DEMO_ME, input.action === "done", new Date().toISOString());
      if (!reviewers) throw demoError(403, "NOT_A_REVIEWER", "검토 담당으로 정해진 사람만 검토 끝을 표시할 수 있어요.");
      const next = { ...make, version: make.version + 1, data: { ...make.data, reviewers } };
      demoStages.set(id, { ...stages, make: next });
      return structuredClone(next);
    },
    adopt: async () => { throw demoError(409, "DEMO", "데모에는 이전 화면 영상이 없어요."); },
    copy: async () => { throw demoError(409, "DEMO", "데모에서는 영상을 복제하지 않아요."); },
    trashList: async include => structuredClone(demoTrash.map(item => ({ ...item, project: withCardSummary(item.project, include), canManage: true }))),
    trash: async (id, expectedVersion, reason) => {
      const project = find(id);
      checkVersion(project.version, expectedVersion);
      demoStore = demoProjects().filter(row => row.id !== id);
      demoTrash.unshift({ project, trash: { at: new Date().toISOString(), by: DEMO_ME, name: "리키", reason, stage: project.yp.stage } });
      saveCardSession(project);
    },
    restore: async id => {
      const item = demoTrash.find(row => row.project.id === id);
      if (!item) throw demoError(404, "NOT_IN_TRASH", "휴지통에 없는 영상이에요.");
      demoTrash = demoTrash.filter(row => row !== item);
      demoStore = [item.project, ...demoProjects()];
      saveCardSession(item.project);
    },
    purge: async id => {
      const item = demoTrash.find(row => row.project.id === id);
      if (!item) throw demoError(404, "NOT_IN_TRASH", "휴지통에 없는 영상이에요.");
      const left = trashDaysLeft(item.trash.at);
      if (left > 0) throw demoError(409, "PURGE_TOO_EARLY", `휴지통에 넣은 지 30일이 지나야 영구 삭제할 수 있어요. ${left}일 남았어요.`);
      demoTrash = demoTrash.filter(row => row !== item);
      saveCardSession(item.project);
    },
    short: async id => structuredClone(demoShort(find(id))),
    saveShort: async (id, expectedVersion, patch) => {
      const current = demoShort(find(id));
      checkVersion(current.version, expectedVersion);
      const brief = { ...current.brief, ...patch.brief };
      const scenes = patch.useAiScenes ? current.aiScenes ?? current.scenes : patch.scenes ?? current.scenes;
      const next = { ...current, version: current.version + 1, brief, scenes: scenesFromCuts(cutsFromScenes(scenes, brief.duration)), aiScenes: patch.useAiScenes ? null : current.aiScenes };
      demoShorts.set(id, next);
      return structuredClone(next);
    },
    shortImage: async (id, file) => {
      const assetId = crypto.randomUUID(), url = URL.createObjectURL(file);
      const current = demoShort(find(id));
      demoShorts.set(id, { ...current, images: { ...current.images, [assetId]: { name: file.name, url } } });
      return { assetId, url };
    },
    renderShort: async () => { throw demoError(409, "DEMO", "데모에서는 MP4를 만들지 않아요. 실제 화면에서 영상 만드는 컴퓨터가 만들어요."); },
    renderClip: async () => { throw demoError(409, "DEMO", "데모에서는 세로 영상을 만들지 않아요."); },
    clipRenders: async () => ({}),
    clips: async () => [],
    shortVideoUrl: async () => "",
    titleRules: async () => ({ document: { id: "", title: "[예시] 제목 · 썸네일 정본", version: 1 }, text: "### 제목 금지\n- [예시] 겁주는 말: 망한다, 무너진다\n- 요령 키워드\n  - ※ 예외: 실제로 따라 할 순서가 있으면 괜찮다\n- 근거 없이 겁을 주는 비교" }),
    refFacts: async (videoIds, normal) => videoIds.map((videoId, index) => ({ videoId, title: `[예시] 딱 ${index + 3}가지만 하세요, 노래방에서 박수 나옵니다`, channel: `예시 채널 ${index + 1}`, views: 251_000 * (index + 1), subscribers: 10_000 * (index * 9 + 1), median: normal ? 23_000 : null })),
    shortRefs: async id => structuredClone(demoRefs.get(id) ?? null),
    fetchShortRefs: async id => {
      const refs = exampleRefs(id, find(id).title);
      demoRefs.set(id, refs);
      return structuredClone(refs);
    },
    // Example: the first clip is heard as written, the others with one word off.
    newsClips: async id => ({ checks: structuredClone(demoNewsClips.get(id) ?? []) }),
    newsClipAct: async (id, input) => {
      const { script, clips } = stagesOf(find(id)).outline.data, now = new Date().toISOString(), who = { by: "demo", name: "로건", at: now };
      let checks = demoNewsClips.get(id) ?? [];
      const row = newsClipRows(newsJobInserts(script, clips), checks).find(item => item.n === input.n && (input.action === "confirm" || item.original === input.original));
      if (!row) throw demoError(409, "NEWS_CLIP_CHANGED", "원고의 클립이 바뀌었어요.");
      const same = (check: NewsClipCheck) => check.url === row.url && check.start === row.start && check.end === row.end;
      checks = input.action === "pass" ? checks.map(check => same(check) ? { ...check, passes: [...(check.passes ?? []), { original: input.original, ...who }] } : check)
        : [...checks.filter(check => !same(check)), { url: row.url, start: row.start, end: row.end, ...who, state: "heard", heard: [input.n === 1 ? row.original : row.original.replace(/\S+(?=\s*$)/, "something")] }];
      demoNewsClips.set(id, checks);
      return { checks: structuredClone(checks) };
    },
    review2: async (id, tier) => {
      const stages = stagesOf(find(id));
      const review2 = { ...stages.review2, version: stages.review2.version + 1, data: { state: "done" as const, at: new Date().toISOString(), model: tier === "saving" ? "gpt-6.1-sol" : "gpt-6-astra", key: scriptKey(stages.outline.data.script), pass: false,
        gates: ([2, 3, 4, 5, 6] as const).map(gate => ({ gate, pass: gate !== 6 && gate !== 4, items: gate === 6 ? demoReviewItems(stages.outline.data.script).slice(0, 1) : gate === 4 ? demoReviewItems(stages.outline.data.script).slice(1) : [] })),
        doubts: ["[예시] 3번 문단의 연구는 원문 링크로 확인이 필요해요."],
        tally: { runs: (stages.review2.data.tally?.runs ?? 0) + 1, won: (stages.review2.data.tally?.won ?? 0) + (tier === "saving" ? 400 : 2040) } } };
      demoStages.set(id, { ...stages, review2 });
      return structuredClone(review2);
    },
    makeRecycleShort: async () => { throw demoError(409, "DEMO_RECYCLE", "예시 화면에서는 롱폼에서 숏폼을 만들지 않아요."); },
    makeShort: async (id, topicId) => {
      const longform = find(id);
      const stages = stagesOf(longform);
      const topic = stages.shortTopics.data.items.find(item => item.id === topicId);
      if (!topic) throw demoError(404, "SHORT_TOPIC_NOT_FOUND", "그 주제 후보를 찾지 못했어요.");
      if (topic.made) return { projectId: topic.made.projectId, topics: structuredClone(stages.shortTopics) };
      const made = add(topic.insight, { kind: "short", target: longform.yp.topic.target, note: `롱폼 「${longform.title}」에서\n장면: ${topic.scene}` });
      put({ ...made, yp: { ...made.yp, shortFrom: { projectId: id, title: longform.title, topicId, scene: topic.scene, paragraph: topic.paragraph } } });
      const topics = { ...stages.shortTopics, version: stages.shortTopics.version + 1, data: { ...stages.shortTopics.data,
        items: stages.shortTopics.data.items.map(item => item.id === topicId ? { ...item, made: { projectId: made.id, at: new Date().toISOString(), by: "리키" } } : item) } };
      demoStages.set(id, { ...stages, shortTopics: topics });
      return { projectId: made.id, topics: structuredClone(topics) };
    },
  };
}

export function youtubeProcessClient(token: string | null, demo: boolean): YpClient | null {
  if (demo) return demoClient();
  return token ? apiClient(token) : null;
}

export const errorMessage = (error: unknown) => error instanceof Error ? error.message : "요청을 처리하지 못했습니다.";
export const isConflict = (error: unknown) => error instanceof ApiRequestError && error.status === 409 && error.code === "RECORD_VERSION_CONFLICT";
