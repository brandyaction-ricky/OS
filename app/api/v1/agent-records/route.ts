import { protectedImageCreativeChange } from "@/lib/image-creative/storage";
import { isCommentDraftPatch } from "@/lib/content-comments";
import { assertReviewedMeetingTask } from "@/lib/server/meeting-review";
import { after, NextResponse } from "next/server";
import { isReleaseLog } from "@/lib/development-comment-telegram";
import { shareReleaseLog } from "@/lib/server/development-comment-telegram";
import { z, ZodError } from "zod";
import { ApiError, apiErrorResponse, parseJson } from "@/lib/http";
import { RECORD_TYPES, type RecordType } from "@/lib/record-types";
import { recordCreateSchema, recordUpdateSchema } from "@/lib/record-validation";
import { authenticateRequest, requireAgentScope, type RequestActor } from "@/lib/server/auth";
import { assertOrganization } from "@/lib/server/organization";
import { createServiceSupabase } from "@/lib/supabase/server";
import { protectedPipelineChange } from "@/lib/content-pipeline";
import { isDevelopmentRequest } from "@/lib/development-requests";
import { assertDevelopmentRequestLink } from "@/lib/development-links";
import { protectedThreadsAutomationJob } from "@/lib/threads-reference";
import { protectedThreadsReferenceTopic } from "@/lib/threads-reference-record-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const organizationId = z.string().uuid();
const dateValue = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}([T ][0-9:.]+(Z|[+-]\d{2}:?\d{2})?)?$/, "날짜는 2026-11-28 또는 2026-11-28T09:00:00+09:00 형식입니다.");
const listFilters = z.object({
  brand: z.string().trim().min(1).max(80).optional(),
  dataSource: z.string().trim().min(1).max(80).optional(),
  metricMode: z.string().trim().min(1).max(80).optional(),
  channelId: z.string().trim().min(1).max(80).optional(),
  from: dateValue.optional(),
  to: dateValue.optional(),
  dateField: z.enum(["created_at", "updated_at", "starts_at", "day"]).default("created_at"),
  sort: z.enum(["updated_at", "created_at", "starts_at"]).default("updated_at"),
  order: z.enum(["desc", "asc"]).default("desc"),
});
// A bare date means a whole KST day for timestamp columns; metadata.day is already a plain date.
function dayBound(value: string, field: string, side: "from" | "to") {
  if (field === "day" || value.length > 10) return value;
  return side === "from" ? `${value}T00:00:00+09:00` : `${value}T23:59:59.999+09:00`;
}
const protectedTypes = new Set<RecordType>(["access_rule", "development_comment", "development_notification", "notification"]);
const columnMap = {
  recordType: "record_type", assigneeId: "assignee_id", parentId: "parent_id", dueDate: "due_date",
  startsAt: "starts_at", endsAt: "ends_at", metricTarget: "metric_target", metricCurrent: "metric_current",
  metricUnit: "metric_unit", sourceUrl: "source_url",
} as const;

function databaseFields(input: Record<string, unknown>) {
  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (["id", "expectedVersion", "organizationId", "reason", "confirm"].includes(key)) continue;
    output[columnMap[key as keyof typeof columnMap] ?? key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)] = value;
  }
  return output;
}

function enforceHumanGates(recordType: RecordType, status?: string) {
  if (protectedTypes.has(recordType)) throw new ApiError(403, "HUMAN_PERMISSION_GATE", "권한 정책 변경은 OS 관리자가 직접 승인해야 합니다.");
  if (recordType === "content_publish" && status && ["scheduled", "published"].includes(status)) {
    throw new ApiError(403, "HUMAN_PUBLISH_GATE", "외부 예약·발행은 OS에서 사람이 직접 승인해야 합니다.");
  }
}

async function rateLimit(actor: RequestActor, action: "record.create" | "record.update" | "record.delete") {
  if (actor.type !== "agent") return;
  const service = createServiceSupabase();
  const minuteLimit = action === "record.delete" ? 5 : 20;
  const dayLimit = action === "record.delete" ? 30 : 200;
  const now = Date.now();
  const [minute, day] = await Promise.all([
    service.from("os_agent_audit_logs").select("id", { count: "exact", head: true }).eq("agent_key_id", actor.id).eq("action", action).gte("created_at", new Date(now - 60_000).toISOString()),
    service.from("os_agent_audit_logs").select("id", { count: "exact", head: true }).eq("agent_key_id", actor.id).eq("action", action).gte("created_at", new Date(now - 86_400_000).toISOString()),
  ]);
  if ((minute.count ?? 0) >= minuteLimit || (day.count ?? 0) >= dayLimit) throw new ApiError(429, "AGENT_RATE_LIMITED", "AI 운영 기록 요청 한도를 초과했습니다. 잠시 후 다시 시도해 주세요.");
}

async function audit(actor: RequestActor, organization: string, action: string, record: { id: string; title: string }, changedFields: string[], reason: string) {
  if (actor.type !== "agent") return;
  const { error } = await createServiceSupabase().from("os_agent_audit_logs").insert({
    organization_id: organization, agent_key_id: actor.id, owner_user_id: actor.ownerId, action,
    record_id: record.id, title_snapshot: record.title, changed_fields: changedFields, reason,
  });
  if (error) throw new ApiError(400, "AGENT_AUDIT_FAILED", "AI 변경 감사 로그를 저장하지 못했습니다.", error.message);
}

export async function GET(request: Request) {
  try {
    const actor = await authenticateRequest(request, { allowAgent: true, requiredAgentScope: "records.read" });
    const url = new URL(request.url);
    const organization = organizationId.parse(url.searchParams.get("organizationId"));
    await assertOrganization(actor, organization);
    const service = createServiceSupabase();
    const id = url.searchParams.get("recordId");
    if (id) {
      const recordId = z.string().uuid().parse(id);
      const { data, error } = await service.from("os_records").select("*").eq("id", recordId).maybeSingle();
      if (error || !data) throw new ApiError(404, "RECORD_NOT_FOUND", "운영 기록을 찾지 못했습니다.");
      if (data.metadata?.space === "personal" && data.owner_id !== actor.ownerId) throw new ApiError(404, "RECORD_NOT_FOUND", "운영 기록을 찾지 못했습니다.");
      if (protectedImageCreativeChange(data.metadata) && data.owner_id !== actor.ownerId) throw new ApiError(404, "RECORD_NOT_FOUND", "운영 기록을 찾지 못했습니다.");
      if (data.record_type === "development_comment") throw new ApiError(403, "COMMENT_API_REQUIRED", "개발 요청 대화는 요청별 대화 API에서 확인해 주세요.");
      if ((data.record_type === "development_notification" || data.record_type === "notification")) throw new ApiError(403, "NOTIFICATION_API_REQUIRED", "개발 요청 알림은 사람 계정의 알림 화면에서 확인해 주세요.");
      return NextResponse.json({ record: data });
    }
    const type = url.searchParams.get("type") as RecordType | null;
    if (type && !RECORD_TYPES.includes(type)) throw new ApiError(400, "INVALID_RECORD_TYPE", "지원하지 않는 운영 기록 유형입니다.");
    if (type === "development_comment") throw new ApiError(403, "COMMENT_API_REQUIRED", "개발 요청 대화는 요청별 대화 API에서 확인해 주세요.");
    if ((type === "development_notification" || type === "notification")) throw new ApiError(403, "NOTIFICATION_API_REQUIRED", "개발 요청 알림은 사람 계정의 알림 화면에서 확인해 주세요.");
    const limit = Math.min(Math.max(Number(url.searchParams.get("limit") ?? 100), 1), 200);
    const offset = Math.max(Number(url.searchParams.get("offset") ?? 0), 0);
    const parsed = listFilters.safeParse(Object.fromEntries(url.searchParams));
    if (!parsed.success) throw new ApiError(400, "INVALID_RECORD_FILTER", "기록 조회 조건을 확인해 주세요.", parsed.error.flatten());
    const filters = parsed.data;
    let query = service.from("os_records").select("*", { count: "exact" }).is("archived_at", null).order(filters.sort, { ascending: filters.order === "asc", nullsFirst: false }).order("id", { ascending: filters.order === "asc" }).range(offset, offset + limit - 1);
    if (filters.brand) query = query.eq("brand", filters.brand);
    for (const [param, key] of [["dataSource", "dataSource"], ["metricMode", "metricMode"], ["channelId", "channelId"]] as const)
      if (filters[param]) query = query.eq(`metadata->>${key}`, filters[param]!);
    const dateColumn = filters.dateField === "day" ? "metadata->>day" : filters.dateField;
    if (filters.from) query = query.gte(dateColumn, dayBound(filters.from, filters.dateField, "from"));
    if (filters.to) query = query.lte(dateColumn, dayBound(filters.to, filters.dateField, "to"));
    query = query.or(`metadata->>space.is.null,metadata->>space.neq.personal,owner_id.eq.${actor.ownerId}`);
    query = query.or(`metadata->>kind.is.null,metadata->>kind.neq.image_creative_v1,owner_id.eq.${actor.ownerId}`);
    query = query.or(`metadata->>kind.is.null,metadata->>kind.neq.youtube_staff_ai_v1,metadata->>task.is.null,metadata->>task.neq.image-creative,owner_id.eq.${actor.ownerId}`);
    if (type) query = query.eq("record_type", type);
    else query = query.neq("record_type", "development_comment").neq("record_type", "development_notification").neq("record_type", "notification");
    const { data, count, error } = await query;
    if (error) throw new ApiError(400, "RECORD_LIST_FAILED", "운영 기록을 불러오지 못했습니다.", error.message);
    return NextResponse.json({ records: data ?? [], total: count ?? 0 });
  } catch (error) { return apiErrorResponse(error); }
}

export async function POST(request: Request) {
  try {
    const actor = await authenticateRequest(request, { allowAgent: true, requiredAgentScope: "records.write" });
    requireAgentScope(actor, "records.write");
    const raw = await parseJson(request);
    const organization = organizationId.parse(raw.organizationId);
    await assertOrganization(actor, organization);
    const input = recordCreateSchema.parse(raw);
    if (input.recordType === "content_publish" && input.metadata.space === "personal")
      throw new ApiError(403,"PERSONAL_AUTOMATION_API_REQUIRED","개인 콘텐츠는 콘텐츠 자동화 화면에서 만들고 확인해 주세요.");
    if (protectedThreadsAutomationJob(input.recordType, input.metadata))
      throw new ApiError(403,"THREADS_AUTOMATION_API_REQUIRED","Threads AI 작업과 정본 입력은 콘텐츠 자동화 화면에서 만들어 주세요.");
    if (protectedThreadsReferenceTopic(input.recordType, input.metadata))
      throw new ApiError(403,"THREADS_REFERENCE_API_REQUIRED","레퍼런스와 레퍼런스 기반 주제는 콘텐츠 자동화 화면에서 만들어 주세요.");
    await assertReviewedMeetingTask(actor,input);
    if (["meta_tester_request", "channel_audit"].includes(String(input.metadata.kind))) throw new ApiError(403, "CHANNEL_API_REQUIRED", "채널 연결 전용 화면에서 처리해 주세요.");
    if (protectedImageCreativeChange(input.metadata)) throw new ApiError(403, "IMAGE_API_REQUIRED", "이미지 소재는 이미지 광고 화면에서 만들어 주세요.");
    if (protectedPipelineChange({}, input.metadata)) throw new ApiError(403, "PIPELINE_API_REQUIRED", "공정 승인·실행 이력은 공정 화면에서 처리해 주세요.");
    if (input.metadata.kind === "development_request") throw new ApiError(403, "REQUEST_API_REQUIRED", "수정 요청은 OS 수정 요청 화면에서 등록해 주세요.");
    if (input.recordType === "content_metric" && input.metadata.channelSnapshotVersion === 1) throw new ApiError(403, "METRIC_SNAPSHOT_READ_ONLY", "자동 수집 스냅샷은 수집 작업에서만 저장합니다.");
    if (input.recordType === "content_comment") throw new ApiError(403, "CONTENT_COMMENT_API_REQUIRED", "댓글 수집 기록은 전용 API에서만 만듭니다.");
    if (input.recordType === "development_comment" || input.metadata.kind === "development_comment") throw new ApiError(403, "COMMENT_API_REQUIRED", "개발 요청 대화는 요청별 대화 API에서 작성해 주세요.");
    if ((input.recordType === "development_notification" || input.recordType === "notification") || (input.metadata.kind === "development_notification" || input.metadata.kind === "notification")) throw new ApiError(403, "NOTIFICATION_API_REQUIRED", "개발 요청 알림은 담당자 지정과 멘션으로만 생성됩니다.");
    enforceHumanGates(input.recordType, input.status);
    await assertDevelopmentRequestLink(actor.supabase, input);
    await rateLimit(actor, "record.create");
    const { data, error } = await createServiceSupabase().from("os_records").insert({
      ...databaseFields(input), owner_id: actor.ownerId, created_by: actor.ownerId, updated_by: actor.ownerId,
    }).select("*").single();
    if (error || !data) throw new ApiError(400, "RECORD_CREATE_FAILED", "운영 기록을 저장하지 못했습니다.", error?.message);
    await audit(actor, organization, "record.create", data, Object.keys(databaseFields(input)), String(raw.reason ?? "MCP 운영 기록 생성"));
    // 운영 · 완료 개발 로그는 응답 뒤에 봇이 업무 소통방에 알린다(마이인 → 액션팀, 에듀 → 마케팅). 실패해도 로그는 그대로.
    if (isReleaseLog(data)) after(() => shareReleaseLog(data, new URL(request.url).origin).catch((cause) => console.warn("[telegram] release log", cause)));
    return NextResponse.json({ record: data }, { status: 201 });
  } catch (error) {
    if (error instanceof ZodError) return apiErrorResponse(new ApiError(400, "INVALID_RECORD", "운영 기록 입력을 확인해 주세요.", error.flatten()));
    return apiErrorResponse(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const actor = await authenticateRequest(request, { allowAgent: true, requiredAgentScope: "records.write" });
    requireAgentScope(actor, "records.write");
    const raw = await parseJson(request);
    const organization = organizationId.parse(raw.organizationId);
    await assertOrganization(actor, organization);
    const input = recordUpdateSchema.parse(raw);
    const service = createServiceSupabase();
    const { data: current } = await service.from("os_records").select("record_type,status,metadata,owner_id").eq("id", input.id).is("archived_at", null).maybeSingle();
    if (!current) throw new ApiError(404, "RECORD_NOT_FOUND", "운영 기록을 찾지 못했습니다.");
    if ((current.metadata?.space === "personal" || input.metadata?.space === "personal") && current.owner_id !== actor.ownerId) throw new ApiError(404, "RECORD_NOT_FOUND", "운영 기록을 찾지 못했습니다.");
    if (current.record_type === "content_publish" && current.metadata?.space === "personal")
      throw new ApiError(403,"PERSONAL_AUTOMATION_API_REQUIRED","개인 콘텐츠는 콘텐츠 자동화 화면에서 확인·수정해 주세요.");
    if (protectedThreadsAutomationJob(current.record_type, current.metadata)
      || protectedThreadsAutomationJob(current.record_type, { ...current.metadata, ...input.metadata }))
      throw new ApiError(403,"THREADS_AUTOMATION_API_REQUIRED","Threads AI 작업과 정본 입력은 콘텐츠 자동화 작업 화면에서 처리해 주세요.");
    if (protectedThreadsReferenceTopic(current.record_type, current.metadata)
      || protectedThreadsReferenceTopic(current.record_type, { ...current.metadata, ...input.metadata }))
      throw new ApiError(403,"THREADS_REFERENCE_API_REQUIRED","레퍼런스와 레퍼런스 기반 주제는 콘텐츠 자동화 화면에서 수정해 주세요.");
    if (current.metadata?.space === "personal" && input.metadata && input.metadata.space !== "personal")
      throw new ApiError(403,"PERSONAL_SPACE_IMMUTABLE","개인 기록의 공간을 바꿀 수 없습니다.");
    if ([current.metadata?.kind, input.metadata?.kind].some(kind => ["meta_tester_request", "channel_audit"].includes(String(kind)))) throw new ApiError(403, "CHANNEL_API_REQUIRED", "채널 연결 전용 화면에서 처리해 주세요.");
    if (isDevelopmentRequest(current) || input.metadata?.kind === "development_request") throw new ApiError(403, "REQUEST_API_REQUIRED", "수정 요청은 OS 수정 요청 화면에서 변경해 주세요.");
    if ((current.record_type === "content_metric" && current.metadata?.channelSnapshotVersion === 1) || input.metadata?.channelSnapshotVersion === 1) throw new ApiError(403, "METRIC_SNAPSHOT_READ_ONLY", "자동 수집 스냅샷은 변경하지 않습니다. 수기 기록을 따로 추가하세요.");
    if (current.record_type === "content_comment" && !isCommentDraftPatch(current, input)) throw new ApiError(403, "CONTENT_COMMENT_API_REQUIRED", "댓글은 초안만 변경할 수 있습니다. 전송·숨기기는 전용 사람 확인 API를 사용하세요.");
    if (current.record_type === "development_comment" || input.metadata?.kind === "development_comment") throw new ApiError(403, "COMMENT_API_REQUIRED", "개발 요청 대화는 덮어쓰지 않습니다.");
    if ((current.record_type === "development_notification" || current.record_type === "notification") || (input.metadata?.kind === "development_notification" || input.metadata?.kind === "notification")) throw new ApiError(403, "NOTIFICATION_API_REQUIRED", "개발 요청 알림은 에이전트 API에서 변경할 수 없습니다.");
    if (protectedImageCreativeChange(current.metadata, input.metadata, { ...current.metadata, ...input.metadata })) throw new ApiError(403, "IMAGE_API_REQUIRED", "이미지 소재와 선택 기록은 이미지 광고 화면에서 고쳐 주세요.");
    if (protectedPipelineChange(current.metadata, input.metadata)) throw new ApiError(403, "PIPELINE_API_REQUIRED", "공정 승인·실행 이력은 공정 화면에서 처리해 주세요.");
    if (current.record_type === "content_publish" && current.metadata.channelWorkflowVersion === 1) throw new ApiError(403, "HUMAN_PUBLISH_GATE", "계정별 게시 승인·예약·발행은 사람이 게시 설정 패널에서 처리합니다.");
    if (input.recordType && input.recordType !== current.record_type) throw new ApiError(400, "RECORD_TYPE_IMMUTABLE", "기존 기록의 유형은 변경할 수 없습니다.");
    const recordType = (input.recordType ?? current.record_type) as RecordType;
    await assertReviewedMeetingTask(actor,input,current);
    enforceHumanGates(recordType, input.status);
    await rateLimit(actor, "record.update");
    const payload = { ...databaseFields(input), updated_by: actor.ownerId };
    let update = service.from("os_records").update(payload).eq("id", input.id).eq("version", input.expectedVersion).is("archived_at", null);
    if (current.metadata?.space === "personal" || input.metadata?.space === "personal") update = update.eq("owner_id", actor.ownerId);
    const { data, error } = await update.select("*").maybeSingle();
    if (error) throw new ApiError(400, "RECORD_UPDATE_FAILED", "운영 기록을 수정하지 못했습니다.", error.message);
    if (!data) throw new ApiError(409, "RECORD_VERSION_CONFLICT", "다른 작업이 먼저 수정했습니다. 최신 버전으로 다시 시도해 주세요.");
    await audit(actor, organization, "record.update", data, Object.keys(databaseFields(input)), String(raw.reason ?? "MCP 운영 기록 수정"));
    return NextResponse.json({ record: data });
  } catch (error) {
    if (error instanceof ZodError) return apiErrorResponse(new ApiError(400, "INVALID_RECORD", "운영 기록 수정을 확인해 주세요.", error.flatten()));
    return apiErrorResponse(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const actor = await authenticateRequest(request, { allowAgent: true, requiredAgentScope: "records.write" });
    requireAgentScope(actor, "records.write");
    const url = new URL(request.url);
    const organization = organizationId.parse(url.searchParams.get("organizationId"));
    const id = z.string().uuid().parse(url.searchParams.get("recordId"));
    const confirm = z.literal("true").parse(url.searchParams.get("confirm"));
    void confirm;
    await assertOrganization(actor, organization);
    const service = createServiceSupabase();
    const { data: current } = await service.from("os_records").select("id,title,record_type,version,metadata,owner_id").eq("id", id).is("archived_at", null).maybeSingle();
    if (!current) throw new ApiError(404, "RECORD_NOT_FOUND", "운영 기록을 찾지 못했습니다.");
    if (current.metadata?.space === "personal" && current.owner_id !== actor.ownerId) throw new ApiError(404, "RECORD_NOT_FOUND", "운영 기록을 찾지 못했습니다.");
    if (protectedImageCreativeChange(current.metadata)) throw new ApiError(403, "IMAGE_API_REQUIRED", "이미지 소재와 맡긴 일은 이미지 광고 화면에서 관리해 주세요.");
    if (current.record_type === "content_publish" && current.metadata?.space === "personal")
      throw new ApiError(403,"PERSONAL_AUTOMATION_API_REQUIRED","개인 콘텐츠 발행 기록은 보존합니다.");
    if (protectedThreadsReferenceTopic(current.record_type, current.metadata))
      throw new ApiError(403,"THREADS_REFERENCE_API_REQUIRED","레퍼런스와 레퍼런스 기반 주제는 콘텐츠 자동화 화면에서 관리해 주세요.");
    if (["meta_tester_request", "channel_audit"].includes(String(current.metadata?.kind))) throw new ApiError(403, "CHANNEL_API_REQUIRED", "채널 변경 기록은 보존합니다.");
    if (current.record_type === "content_publish" && current.metadata.channelWorkflowVersion === 1) throw new ApiError(403, "HUMAN_PUBLISH_GATE", "채널 게시 이력은 보존합니다.");
    if (isDevelopmentRequest(current)) throw new ApiError(403, "REQUEST_API_REQUIRED", "수정 요청은 처리 이력을 보존합니다.");
    if (current.record_type === "content_metric" && current.metadata?.channelSnapshotVersion === 1) throw new ApiError(403, "METRIC_SNAPSHOT_READ_ONLY", "자동 수집 스냅샷은 보존합니다.");
    if (current.record_type === "content_comment") throw new ApiError(403, "CONTENT_COMMENT_API_REQUIRED", "댓글 처리 이력은 보존합니다.");
    if (current.record_type === "development_comment") throw new ApiError(403, "COMMENT_API_REQUIRED", "개발 요청 대화는 처리 이력을 위해 보존합니다.");
    if ((current.record_type === "development_notification" || current.record_type === "notification")) throw new ApiError(403, "NOTIFICATION_API_REQUIRED", "개발 요청 알림은 처리 이력을 위해 보존합니다.");
    enforceHumanGates(current.record_type as RecordType);
    await rateLimit(actor, "record.delete");
    let archive = service.from("os_records").update({ archived_at: new Date().toISOString(), updated_by: actor.ownerId }).eq("id", id).eq("version", current.version);
    if (current.metadata?.space === "personal") archive = archive.eq("owner_id", actor.ownerId);
    const { data, error } = await archive.select("id,title").maybeSingle();
    if (error || !data) throw new ApiError(409, "RECORD_ARCHIVE_FAILED", "운영 기록을 휴지통으로 옮기지 못했습니다.", error?.message);
    await audit(actor, organization, "record.delete", data, ["archived_at"], url.searchParams.get("reason") ?? "MCP 휴지통 이동");
    return NextResponse.json({ deleted: true, permanent: false, recordId: id });
  } catch (error) { return apiErrorResponse(error); }
}
