import { commerceAdminUrlError } from "@/lib/commerce-admin-url";
import { protectedImageCreativeChange } from "@/lib/image-creative/storage";
import { isCommentDraftPatch } from "@/lib/content-comments";
import { assertReviewedMeetingTask } from "@/lib/server/meeting-review";
import { decodeHtmlEntities } from "@/lib/html-entities";
import { contentOrigin } from "@/lib/content-origin";
import { assertSkillSource } from "@/lib/server/skill-source";
import { after, NextResponse } from "next/server";
import { releaseReminder } from "@/lib/release-notices";
import { isReleaseLog } from "@/lib/development-comment-telegram";
import { shareReleaseLog } from "@/lib/server/development-comment-telegram";
import { z, ZodError } from "zod";
import { ApiError, apiErrorResponse, parseJson } from "@/lib/http";
import { authenticateRequest } from "@/lib/server/auth";
import { RECORD_TYPES, type RecordType } from "@/lib/record-types";
import { recordCreateSchema, recordUpdateSchema } from "@/lib/record-validation";
import { protectedPipelineChange } from "@/lib/content-pipeline";
import { protectedYoutubeChange } from "@/lib/youtube-process/project";
import { changesAppealDecision, isAppealCandidatePackage } from "@/lib/appeal-decision-guard";
import { isDevelopmentRequest } from "@/lib/development-requests";
import { assertDevelopmentRequestLink } from "@/lib/development-links";
import { assertLegacyLeaveWritable } from "@/lib/server/hr-legacy-menus";
import { recordDateColumn, recordDateRange } from "@/lib/team/dates";
import { protectedThreadsAutomationJob } from "@/lib/threads-reference";
import { protectedThreadsReferenceTopic } from "@/lib/threads-reference-record-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CONTENT_PUBLISH_TRANSITIONS: Record<string, string[]> = {
  draft: ["review", "blocked"], review: ["ready", "blocked"], blocked: ["draft", "review"],
  ready: ["scheduled", "review", "blocked"], scheduled: ["published", "ready"], published: [],
};

const COLUMN_MAP = {
  recordType: "record_type", assigneeId: "assignee_id", parentId: "parent_id",
  dueDate: "due_date", startsAt: "starts_at", endsAt: "ends_at",
  metricTarget: "metric_target", metricCurrent: "metric_current",
  metricUnit: "metric_unit", sourceUrl: "source_url",
} as const;

function toDatabase(input: Record<string, unknown>) {
  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (key === "id" || key === "expectedVersion") continue;
    output[COLUMN_MAP[key as keyof typeof COLUMN_MAP] ?? key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)] = value;
  }
  return output;
}

function safeSearch(value: string) {
  return value.replace(/[%_,()]/g, " ").trim().slice(0, 200);
}

export async function GET(request: Request) {
  try {
    const actor = await authenticateRequest(request);
    const url = new URL(request.url);
    const countRows = url.searchParams.get("count") !== "none";
    // Whole-type continuation pages skip the exact count, so they may be larger.
    const limit = Math.min(Math.max(Number(url.searchParams.get("limit") ?? 100), 1), countRows ? 200 : 1000);
    const offset = Math.max(Number(url.searchParams.get("offset") ?? 0), 0);
    const recordType = url.searchParams.get("type") as RecordType | null;
    if (recordType && !RECORD_TYPES.includes(recordType)) throw new ApiError(400, "INVALID_RECORD_TYPE", "지원하지 않는 운영 기록 유형입니다.");
    if (recordType === "development_comment") throw new ApiError(403, "COMMENT_API_REQUIRED", "개발 요청 대화는 해당 요청 화면에서 확인해 주세요.");
    if ((recordType === "development_notification" || recordType === "notification")) throw new ApiError(403, "NOTIFICATION_API_REQUIRED", "개발 요청 알림은 알림 화면에서 확인해 주세요.");
    const from = url.searchParams.get("from"), to = url.searchParams.get("to");
    const dateRange = recordDateRange(from, to);
    if ((from || to) && (!recordType || !dateRange)) throw new ApiError(400, "INVALID_DATE_RANGE", "기록 유형과 올바른 날짜 범위를 확인해 주세요.");

    let builder = actor.supabase
      .from("os_records")
      .select("*", countRows ? { count: "exact" } : {})
      .is("archived_at", null)
      .order("updated_at", { ascending: url.searchParams.get("order") === "oldest" })
      .order("id", { ascending: true })
      .range(offset, offset + limit - 1);
    builder = builder.or(`metadata->>kind.is.null,metadata->>kind.neq.image_creative_v1,owner_id.eq.${actor.id}`);
    builder = builder.or(`metadata->>kind.is.null,metadata->>kind.neq.youtube_staff_ai_v1,metadata->>task.is.null,metadata->>task.neq.image-creative,owner_id.eq.${actor.id}`);
    if (recordType) builder = builder.eq("record_type", recordType);
    else builder = builder.neq("record_type", "development_comment").neq("record_type", "development_notification").neq("record_type", "notification");
    if (recordType && dateRange) {
      const column = recordDateColumn(recordType);
      const suffix = column === "due_date" ? "" : "T00:00:00+09:00";
      if (dateRange.from) builder = builder.gte(column, `${dateRange.from}${suffix}`);
      if (dateRange.to) builder = builder.lt(column, `${dateRange.to}${suffix}`);
    }
    if (url.searchParams.get("excludeKind") === "development_request") {
      builder = builder.or("metadata->>kind.is.null,metadata->>kind.neq.development_request");
    }
    const id = url.searchParams.get("id");
    // YouTube discover results are a server-side cache (lib/server/youtube-discover.ts reads them with the service
    // client). They were ~80% of every content_package list screens loaded (2.1 of 2.7 MB) and no screen shows them.
    if (recordType === "content_package" && !id) builder = builder.not("metadata", "cs", JSON.stringify({ packageKind: "youtube_discover_cache" }));
    if (id) {
      if (!z.string().uuid().safeParse(id).success) throw new ApiError(400,"INVALID_RECORD_ID","항목 주소를 확인해 주세요.");
      builder = builder.eq("id",id);
    }
    const status = url.searchParams.get("status");
    const brand = url.searchParams.get("brand");
    const team = url.searchParams.get("team");
    const assignee = url.searchParams.get("assignee");
    const query = safeSearch(url.searchParams.get("q") ?? "");
    const parentId = url.searchParams.get("parentId");
    if (parentId) {
      if (!z.string().uuid().safeParse(parentId).success) throw new ApiError(400, "INVALID_PARENT_ID", "연결된 프로젝트 ID를 확인해 주세요.");
      builder = builder.eq("parent_id", parentId);
    }
    if (url.searchParams.get("createdBy") === "me") builder = builder.eq("created_by", actor.id);
    if (status) builder = builder.eq("status", status);
    if (brand) builder = builder.eq("brand", brand);
    if (team) builder = builder.eq("team", team);
    if (assignee === "me") builder = builder.eq("assignee_id", actor.id);
    else if (assignee) builder = builder.eq("assignee_id", assignee);
    if (query) builder = builder.or(`title.ilike.%${query}%,description.ilike.%${query}%`);
    const { data, count, error } = await builder;
    if (error) throw new ApiError(400, "RECORD_LIST_FAILED", "운영 기록을 불러오지 못했습니다.", error.message);
    return NextResponse.json({ records: data ?? [], total: countRows ? count ?? 0 : null });
  } catch (error) { return apiErrorResponse(error); }
}

export async function POST(request: Request) {
  try {
    const actor = await authenticateRequest(request);
    const input = recordCreateSchema.parse(await parseJson(request));
    if (input.recordType === "connection" && input.tags.includes("commerce-admin")) {
      const error = commerceAdminUrlError(input.sourceUrl);
      if (error) throw new ApiError(400, "INVALID_ADMIN_URL", error);
    }
    if (input.recordType === "content_publish" && input.metadata.space === "personal")
      throw new ApiError(403,"PERSONAL_AUTOMATION_API_REQUIRED","개인 콘텐츠는 콘텐츠 자동화 화면에서 만들고 확인해 주세요.");
    if (protectedThreadsAutomationJob(input.recordType, input.metadata))
      throw new ApiError(403,"THREADS_AUTOMATION_API_REQUIRED","Threads AI 작업과 정본 입력은 콘텐츠 자동화 화면에서 만들어 주세요.");
    if (protectedThreadsReferenceTopic(input.recordType, input.metadata))
      throw new ApiError(403,"THREADS_REFERENCE_API_REQUIRED","레퍼런스와 레퍼런스 기반 주제는 콘텐츠 자동화 화면에서 만들어 주세요.");
    await assertLegacyLeaveWritable(actor.supabase, input.recordType);
    await assertReviewedMeetingTask(actor,input);
    if (["meta_tester_request", "channel_audit"].includes(String(input.metadata.kind))) throw new ApiError(403, "CHANNEL_API_REQUIRED", "채널 연결 전용 화면에서 처리해 주세요.");
    if (protectedImageCreativeChange(input.metadata)) throw new ApiError(403, "IMAGE_API_REQUIRED", "이미지 소재는 이미지 광고 화면에서 만들어 주세요.");
    if (protectedPipelineChange({}, input.metadata)) throw new ApiError(403, "PIPELINE_API_REQUIRED", "공정 승인·실행 이력은 공정 화면에서 처리해 주세요.");
    if (protectedYoutubeChange(null, input.metadata)) throw new ApiError(403, "YOUTUBE_API_REQUIRED", "유튜브 공정 프로젝트는 유튜브 공정 화면에서 만들어 주세요.");
    if (input.metadata.kind === "development_request") throw new ApiError(403, "REQUEST_API_REQUIRED", "수정 요청 전용 화면에서 등록해 주세요.");
    if (input.recordType === "content_metric" && input.metadata.channelSnapshotVersion === 1) throw new ApiError(403, "METRIC_SNAPSHOT_READ_ONLY", "자동 수집 스냅샷은 수집 작업에서만 저장합니다.");
    if (input.recordType === "content_comment") throw new ApiError(403, "CONTENT_COMMENT_API_REQUIRED", "댓글 수집 기록은 전용 API에서만 만듭니다.");
    if (isAppealCandidatePackage(input.recordType, input.metadata)) throw new ApiError(403, "APPEAL_DECISION_API_REQUIRED", "소구점 후보 세트는 전용 생성·승인 경로로만 만듭니다.");
    if (input.recordType === "development_comment" || input.metadata.kind === "development_comment") throw new ApiError(403, "COMMENT_API_REQUIRED", "개발 요청 대화는 해당 요청 화면에서 작성해 주세요.");
    if ((input.recordType === "development_notification" || input.recordType === "notification") || (input.metadata.kind === "development_notification" || input.metadata.kind === "notification")) throw new ApiError(403, "NOTIFICATION_API_REQUIRED", "개발 요청 알림은 담당자 지정과 멘션으로만 생성됩니다.");
    if (input.recordType === "leave_balance" && actor.role !== "admin") throw new ApiError(403, "ADMIN_REQUIRED", "관리자만 연차를 부여할 수 있습니다.");
    await assertDevelopmentRequestLink(actor.supabase, input);
    await assertSkillSource(actor.supabase, input.recordType, input.metadata);
    let origin = contentOrigin(input);
    if (input.metadata.origin !== undefined && !["own", "market", "test"].includes(String(input.metadata.origin))) throw new ApiError(400, "INVALID_CONTENT_ORIGIN", "콘텐츠 종류를 확인해 주세요.");
    if (input.recordType.startsWith("content_") && input.parentId && input.metadata.origin === undefined && origin === "own") {
      const { data: parent, error: parentError } = await actor.supabase.from("os_records").select("title,metadata").eq("id", input.parentId).is("archived_at", null).maybeSingle();
      if (parentError) throw new ApiError(400, "CONTENT_PARENT_FAILED", "기준 콘텐츠 종류를 확인하지 못했습니다.");
      if (parent) origin = contentOrigin(parent);
    }
    const payload = {
      ...toDatabase(input),
      ...(input.recordType.startsWith("content_") ? { title: decodeHtmlEntities(input.title), metadata: { ...input.metadata, origin } } : {}),
      owner_id: actor.id,
      created_by: actor.id,
      updated_by: actor.id,
      team: input.team || actor.team,
    };
    const { data, error } = await actor.supabase.from("os_records").insert(payload).select("*").single();
    if (error || !data) throw new ApiError(400, "RECORD_CREATE_FAILED", "운영 기록을 저장하지 못했습니다.", error?.message);
    // 운영 · 완료 개발 로그는 응답 뒤에 봇이 업무 소통방에 알린다(마이인 → 액션팀, 에듀 → 마케팅). 실패해도 로그는 그대로.
    if (isReleaseLog(data)) after(() => shareReleaseLog(data, new URL(request.url).origin).catch((cause) => console.warn("[telegram] release log", cause)));
    return NextResponse.json({ record: data, ...releaseReminder(data) }, { status: 201 });
  } catch (error) {
    if (error instanceof ZodError) return apiErrorResponse(new ApiError(400, "INVALID_RECORD", "입력 내용을 확인해 주세요.", error.flatten()));
    return apiErrorResponse(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const actor = await authenticateRequest(request);
    const input = recordUpdateSchema.parse(await parseJson(request));
    const { data: current } = await actor.supabase.from("os_records").select("record_type,status,metadata,assignee_id,due_date,parent_id,tags,source_url").eq("id", input.id).maybeSingle();
    if (!current) throw new ApiError(404, "RECORD_NOT_FOUND", "운영 기록을 찾지 못했습니다.");
    if (current.record_type === "connection" && (input.tags ?? current.tags ?? []).includes("commerce-admin")) {
      const error = commerceAdminUrlError(input.sourceUrl === undefined ? current.source_url : input.sourceUrl);
      if (error) throw new ApiError(400, "INVALID_ADMIN_URL", error);
    }
    if (current.record_type === "content_publish" && current.metadata?.space === "personal")
      throw new ApiError(403,"PERSONAL_AUTOMATION_API_REQUIRED","개인 콘텐츠는 콘텐츠 자동화 화면에서 수정해 주세요.");
    if (protectedThreadsAutomationJob(current.record_type, current.metadata)
      || protectedThreadsAutomationJob(current.record_type, { ...current.metadata, ...input.metadata }))
      throw new ApiError(403,"THREADS_AUTOMATION_API_REQUIRED","Threads AI 작업과 정본 입력은 콘텐츠 자동화 작업 화면에서 처리해 주세요.");
    if (protectedThreadsReferenceTopic(current.record_type, current.metadata)
      || protectedThreadsReferenceTopic(current.record_type, { ...current.metadata, ...input.metadata }))
      throw new ApiError(403,"THREADS_REFERENCE_API_REQUIRED","레퍼런스와 레퍼런스 기반 주제는 콘텐츠 자동화 화면에서 수정해 주세요.");
    if (current.metadata?.space === "personal" && input.metadata && input.metadata.space !== "personal")
      throw new ApiError(403,"PERSONAL_SPACE_IMMUTABLE","개인 기록의 공간을 바꿀 수 없습니다.");
    await assertLegacyLeaveWritable(actor.supabase, current.record_type);
    if ([current.metadata?.kind, input.metadata?.kind].some(kind => ["meta_tester_request", "channel_audit"].includes(String(kind)))) throw new ApiError(403, "CHANNEL_API_REQUIRED", "채널 연결 전용 화면에서 처리해 주세요.");
    if (isDevelopmentRequest(current) || input.metadata?.kind === "development_request") throw new ApiError(403, "REQUEST_API_REQUIRED", "수정 요청 전용 화면에서 변경해 주세요.");
    if ((current.record_type === "content_metric" && current.metadata?.channelSnapshotVersion === 1) || input.metadata?.channelSnapshotVersion === 1) throw new ApiError(403, "METRIC_SNAPSHOT_READ_ONLY", "자동 수집 스냅샷은 변경하지 않습니다. 수기 기록을 따로 추가하세요.");
    if (current.record_type === "content_comment" && !isCommentDraftPatch(current, input)) throw new ApiError(403, "CONTENT_COMMENT_API_REQUIRED", "댓글은 초안만 변경할 수 있습니다. 전송·숨기기는 전용 사람 확인 API를 사용하세요.");
    if (isAppealCandidatePackage(current.record_type, current.metadata) && changesAppealDecision(current.metadata, input.metadata)) throw new ApiError(403, "APPEAL_DECISION_API_REQUIRED", "소구점 승인·보류·수정 요청은 전용 API에서 처리해 주세요.");
    if (current.record_type === "development_comment" || input.metadata?.kind === "development_comment") throw new ApiError(403, "COMMENT_API_REQUIRED", "개발 요청 대화는 덮어쓰지 않습니다.");
    if ((current.record_type === "development_notification" || current.record_type === "notification") || (input.metadata?.kind === "development_notification" || input.metadata?.kind === "notification")) throw new ApiError(403, "NOTIFICATION_API_REQUIRED", "개발 요청 알림은 전용 알림 API에서만 변경합니다.");
    await assertReviewedMeetingTask(actor,input,current);
    if (protectedImageCreativeChange(current.metadata, input.metadata, { ...current.metadata, ...input.metadata })) throw new ApiError(403, "IMAGE_API_REQUIRED", "이미지 소재와 선택 기록은 이미지 광고 화면에서 고쳐 주세요.");
    if (protectedPipelineChange(current.metadata, input.metadata)) throw new ApiError(403, "PIPELINE_API_REQUIRED", "공정 승인·실행 이력은 공정 화면에서 처리해 주세요.");
    if (protectedYoutubeChange(current.metadata, input.metadata)) throw new ApiError(403, "YOUTUBE_API_REQUIRED", "유튜브 공정 프로젝트는 유튜브 공정 화면에서 고쳐 주세요.");
    if (input.recordType && input.recordType !== current.record_type) throw new ApiError(400, "RECORD_TYPE_IMMUTABLE", "기존 기록의 유형은 변경할 수 없습니다.");
    if (current.record_type === "content_publish" && current.metadata.channelWorkflowVersion === 1) throw new ApiError(403, "PUBLICATION_API_REQUIRED", "계정별 게시물은 게시 설정 패널에서 수정·승인·예약해 주세요.");
    if (current.record_type === "content_publish" && input.status === "published" && current.status !== "published") throw new ApiError(409, "PUBLISH_RECEIPT_REQUIRED", "실제 발행 결과는 채널 업로드 완료 처리에서 기록합니다.");
    if (current.record_type === "content_publish" && input.status === "blocked" && !String(input.metadata?.rejectionReason ?? "").trim()) throw new ApiError(400, "REVIEW_REASON_REQUIRED", "수정 요청 사유를 입력해 주세요.");
    if (current?.record_type === "content_publish" && input.status && input.status !== current.status) {
      const allowed = CONTENT_PUBLISH_TRANSITIONS[current.status] ?? [];
      if (!allowed.includes(input.status)) throw new ApiError(409, "CONTENT_APPROVAL_REQUIRED", "검토 완료와 최종 승인을 순서대로 거쳐야 합니다.");
    }
    if (current?.record_type === "leave_balance" && actor.role !== "admin") throw new ApiError(403, "ADMIN_REQUIRED", "관리자만 연차 잔여를 변경할 수 있습니다.");
    if (current?.record_type === "leave_request" && (input.status === "approved" || input.status === "rejected")) {
      if (actor.role !== "admin") throw new ApiError(403, "ADMIN_REQUIRED", "관리자만 휴가를 승인하거나 반려할 수 있습니다.");
      const { data, error } = await actor.supabase.rpc("os_decide_leave_request", { p_request_id: input.id, p_expected_version: input.expectedVersion, p_status: input.status });
      if (error) throw new ApiError(400, "LEAVE_DECISION_FAILED", "휴가 승인 상태를 변경하지 못했습니다.", error.message);
      if (!data) throw new ApiError(409, "RECORD_VERSION_CONFLICT", "이미 처리되었거나 다른 사람이 먼저 수정했습니다.");
      return NextResponse.json({ record: data });
    }
    await assertSkillSource(actor.supabase, current.record_type, input.metadata, current.metadata);
    const payload = toDatabase(input);
    if (current.record_type === "content_publish" && ["ready", "scheduled"].includes(current.status) && (input.description !== undefined || input.title !== undefined || (input.metadata?.derivHtml !== undefined && input.metadata.derivHtml !== current.metadata.derivHtml))) payload.status = "review";
    payload.updated_by = actor.id;
    const { data, error } = await actor.supabase
      .from("os_records")
      .update(payload)
      .eq("id", input.id)
      .eq("version", input.expectedVersion)
      .is("archived_at", null)
      .select("*")
      .maybeSingle();
    if (error) throw new ApiError(400, "RECORD_UPDATE_FAILED", "운영 기록을 수정하지 못했습니다.", error.message);
    if (!data) throw new ApiError(409, "RECORD_VERSION_CONFLICT", "다른 사람이 먼저 수정했습니다. 목록을 새로 불러와 주세요.");
    return NextResponse.json({ record: data });
  } catch (error) {
    if (error instanceof ZodError) return apiErrorResponse(new ApiError(400, "INVALID_RECORD", "수정 내용을 확인해 주세요.", error.flatten()));
    return apiErrorResponse(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const actor = await authenticateRequest(request);
    const id = new URL(request.url).searchParams.get("id");
    if (!id) throw new ApiError(400, "RECORD_ID_REQUIRED", "기록 ID가 필요합니다.");
    const { data: current } = await actor.supabase.from("os_records").select("version,record_type,metadata").eq("id", id).is("archived_at", null).maybeSingle();
    if (!current) throw new ApiError(404, "RECORD_NOT_FOUND", "운영 기록을 찾지 못했습니다.");
    if (protectedImageCreativeChange(current.metadata)) throw new ApiError(403, "IMAGE_API_REQUIRED", "이미지 소재와 맡긴 일은 이미지 광고 화면에서 관리해 주세요.");
    if (current.record_type === "content_publish" && current.metadata?.space === "personal")
      throw new ApiError(403,"PERSONAL_AUTOMATION_API_REQUIRED","개인 콘텐츠는 콘텐츠 자동화 화면에서 관리해 주세요.");
    if (protectedThreadsReferenceTopic(current.record_type, current.metadata))
      throw new ApiError(403,"THREADS_REFERENCE_API_REQUIRED","레퍼런스와 레퍼런스 기반 주제는 콘텐츠 자동화 화면에서 관리해 주세요.");
    await assertLegacyLeaveWritable(actor.supabase, current.record_type);
    if (["meta_tester_request", "channel_audit"].includes(String(current.metadata?.kind))) throw new ApiError(403, "CHANNEL_API_REQUIRED", "채널 변경 기록은 보존합니다.");
    if (isDevelopmentRequest(current)) throw new ApiError(403, "REQUEST_API_REQUIRED", "수정 요청은 처리 이력을 보존합니다. 요청 화면에서 상태를 변경해 주세요.");
    if (current.record_type === "content_publish" && current.metadata.channelWorkflowVersion === 1) throw new ApiError(403, "PUBLICATION_API_REQUIRED", "채널 게시 이력은 보존합니다.");
    if (current.record_type === "content_metric" && current.metadata?.channelSnapshotVersion === 1) throw new ApiError(403, "METRIC_SNAPSHOT_READ_ONLY", "자동 수집 스냅샷은 보존합니다.");
    if (current.record_type === "content_comment") throw new ApiError(403, "CONTENT_COMMENT_API_REQUIRED", "댓글 처리 이력은 보존합니다.");
    if (current.record_type === "development_comment") throw new ApiError(403, "COMMENT_API_REQUIRED", "개발 요청 대화는 처리 이력을 위해 보존합니다.");
    if ((current.record_type === "development_notification" || current.record_type === "notification")) throw new ApiError(403, "NOTIFICATION_API_REQUIRED", "개발 요청 알림은 처리 이력을 위해 보존합니다.");
    const { error } = await actor.supabase.from("os_records").update({ archived_at: new Date().toISOString(), updated_by: actor.id }).eq("id", id).eq("version", current.version);
    if (error) throw new ApiError(400, "RECORD_ARCHIVE_FAILED", "운영 기록을 보관하지 못했습니다.", error.message);
    return NextResponse.json({ archived: true });
  } catch (error) { return apiErrorResponse(error); }
}
