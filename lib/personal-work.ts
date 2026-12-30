import type { OsRecord } from "./record-types";
import { projectHref, stepHref, type YpMeta } from "./youtube-process/project.ts";
import type { KnowledgeDocument } from "./types";
import { contentOrigin } from "./content-origin.ts";
import type { StopView } from "./stopped-jobs.ts";
import { developmentStatusLabel, requestPlainSummary } from "./development-status.ts";
export type WorkTab = "received" | "review" | "requested";
export interface WorkItem { id: string; title: string; status: string; dueDate: string | null; href: string; kind: string; nextAction: string }
export function recordWorkHref(record: Pick<OsRecord, "id" | "record_type" | "metadata">) {
  const id = encodeURIComponent(record.id);
  if (record.metadata.kind === "development_request") return `/knowledge/development?request=${id}`;
  if (record.metadata.kind === "meta_tester_request") return `/settings/account?tester=${id}`;
  if (record.metadata.kind === "channel_expiry") return "/settings/account";
  if (record.metadata.kind === "agent_key_reissue_request") return "/settings/access";
  if (record.record_type === "content_publish") return `/automation/review?tab=review&publication=${id}`;
  if (record.record_type === "task") return `/organization/tasks?task=${id}`;
  if (record.record_type === "meeting") return `/organization/meetings?meeting=${id}`;
  if (record.record_type === "decision") return `/organization/meetings?tab=decisions&record=${id}`;
  if (record.record_type === "leave_request") return "/organization/leave";
  if (record.record_type === "content_package" && record.metadata.packageKind === "appeal_candidates") return "/content/topics?tab=niches";
  if (record.record_type === "content_package" && record.metadata.packageKind === "youtube_kit") return `/content/publishing?sourceId=${encodeURIComponent(String(record.metadata.sourceId || record.metadata.contentId || record.id))}`;
  // 유튜브 공정 v1 projects open on their current step (지시서 5-5).
  if (record.record_type === "content_topic" && record.metadata.workflow === "youtube_v1" && (record.metadata.yp as { stage?: string } | undefined)?.stage)
    return projectHref({ id: record.id, yp: record.metadata.yp as YpMeta });
  // Its step records and feedback carry metadata.projectId and open that project's step.
  const step = String(record.metadata.packageKind ?? record.metadata.scriptKind ?? "");
  // N03 (요청 8cb3c12e): a feedback notice opens that very item on 최종 검토.
  if (typeof record.metadata.projectId === "string" && (record.record_type as string) === "content_feedback" && record.metadata.feedbackKind === "item")
    return `${stepHref(4, record.metadata.projectId)}&feedback=${id}`;
  if (typeof record.metadata.projectId === "string" && ((record.record_type as string) === "content_feedback" || step.startsWith("yp_")))
    return stepHref(({ yp_plan: 1, yp_outline: 2, yp_make: 3, yp_upload: 5 } as Record<string, number>)[step] ?? 4, record.metadata.projectId);
  if (record.record_type.startsWith("content_")) {
    const sourceId = encodeURIComponent(String(record.metadata.sourceId || record.metadata.contentId || record.id));
    const route = ({ content_topic: "/content/topics", content_script: "/content/scripts", content_package: "/content/packages", content_short: "/content/shorts", content_kit: "/content/publishing" } as Record<string, string>)[record.record_type] ?? "/automation/review";
    return `${route}?sourceId=${sourceId}`;
  }
  return `/organization/agents?job=${id}`;
}
const closed = new Set(["done", "completed", "cancelled", "published", "rejected"]);
export function buildPersonalWork(records: OsRecord[], documents: KnowledgeDocument[], userId: string, admin = false, stops: Map<string, StopView> = new Map()): Record<WorkTab, WorkItem[]> {
  const visible = records.filter(record => !record.archived_at && contentOrigin(record) === "own");
  const plain = (record: OsRecord): WorkItem => ({ id: record.id, title: record.title,
    status: record.metadata.kind === "development_request" ? developmentStatusLabel(record.status) : ({ backlog: "대기", planned: "예정", active: "진행", review: "검토", ready: "승인 대기", blocked: "막힘", done: "완료", todo: "할 일", confirmed: "확정", doing: "진행 중", completed: "완료", cancelled: "취소", published: "발행됨", rejected: "반려", healthy: "정상", pending: "대기", decided: "확정", approval: "승인 대기", pending_approval: "승인 대기" } as Record<string, string>)[record.status] || "상태 확인",
    dueDate: record.due_date, href: recordWorkHref(record), kind: record.record_type,
    nextAction: record.metadata.kind === "development_request" ? requestPlainSummary(record).nextAction : String(record.metadata.nextAction || record.metadata.doneCriteria || ""),
  });
  const item = (record: OsRecord): WorkItem => {
    const stop = stops.get(record.id);
    return stop === undefined ? plain(record) : stop === null ? { ...plain(record), status: "지난 일" }
      : { ...plain(record), title: stop.title, nextAction: stop.reason, ...(stop.href ? { href: stop.href } : {}) };
  };
  const pending = visible.filter(record => !closed.has(record.status));
  const review = pending.filter(record => record.assignee_id === userId && ["review", "ready", "approval", "pending_approval"].includes(record.status)).map(item);
  const reviewDocs = documents.filter(doc => ["review", "reviewed"].includes(doc.status) && (doc.status === "review" || doc.owner_id === userId || admin)).map(doc => ({
    id: doc.id, title: doc.title, status: doc.status === "review" ? "검토 요청" : "공개 확인", dueDate: null, href: `/knowledge/review?document=${encodeURIComponent(doc.id)}`, kind: "document", nextAction: doc.status === "review" ? "원문을 확인하고 검토 의견 남기기" : "검토 결과 확인 후 공개 여부 판단",
  }));
  return {
    received: pending.filter(record => record.assignee_id === userId && !["review", "ready", "approval", "pending_approval"].includes(record.status)).sort((a,b) => (a.due_date || "9999").localeCompare(b.due_date || "9999")).map(item),
    review: [...review, ...reviewDocs],
    requested: visible.filter(record => record.created_by === userId).sort((a,b) => b.updated_at.localeCompare(a.updated_at)).map(item),
  };
}
