import type { OsRecord } from "./record-types";
import { recordWorkHref } from "./personal-work.ts";
export const NOTIFICATION_REASONS = {
  assignment: "업무 배정", review: "검토 요청", approval: "승인 대기", blocked: "자동화 확인 필요", status_change: "요청 상태 변경", scheduled: "예약 게시 확인", token_expiring: "채널 연결 만료 확인",
  knowledge_review: "회사 문서 검토 요청", knowledge_update: "회사 문서 변경", knowledge_access: "내 노트 관리자 열람", knowledge_reminder: "회사 문서 다시 확인", knowledge_mention: "문서에서 나를 언급",
  ai_result: "AI 결과 도착", computer_silent: "내 컴퓨터 응답 없음", publish_due: "게시 시각 확인",
  yt_confirm_request: "대표 컨펌 요청", yt_confirm_result: "컨펌 결과", yt_feedback: "새 피드백", yt_feedback_request: "피드백 요청", yt_due: "기한 · 일정", yt_upload: "업로드 결과", yt_voice_start: "음성 만들기 시작",
  meeting_confirm: "회의 확정 대기",
} as const;
export interface WorkNotification { id: string; title: string; reason: keyof typeof NOTIFICATION_REASONS; href: string; createdAt: string; readAt: string }
export interface WorkNotificationSummary { notifications: WorkNotification[]; unread: number; truncated: boolean }
export function presentNotification(row: OsRecord, source: Pick<OsRecord, "id" | "title" | "record_type" | "metadata">): WorkNotification | null {
  const reason = row.metadata.reason;
  if (typeof reason !== "string" || !Object.hasOwn(NOTIFICATION_REASONS, reason)) return null;
  // A meeting sent to review asks every attendee (요청 2026-12-22). Stored as knowledge_review, which the database already takes.
  const meeting = source.record_type === "meeting" && source.metadata.workspace === "knowledge";
  if (meeting && reason === "knowledge_review") return { id: row.id, title: source.title, reason: "meeting_confirm", href: `/organization/meetings?meeting=${encodeURIComponent(source.id)}&step=review`,
    createdAt: row.created_at, readAt: typeof row.metadata.readAt === "string" ? row.metadata.readAt : "" };
  return { id: row.id, title: source.title, reason: reason as WorkNotification["reason"],
    href: row.metadata.sourceType === "browser" ? "/automation/requests?tab=browsers"
      : reason === "yt_confirm_request" ? `/content/overview?view=now&open=${encodeURIComponent(source.id)}`
      : String(row.metadata.sourceType).startsWith("hr_") && typeof source.metadata.hrHref === "string" && source.metadata.hrHref.startsWith("/hr/")
      ? source.metadata.hrHref
      : row.metadata.sourceType === "document"
        ? reason === "knowledge_review" || !reason.startsWith("knowledge_") ? `/knowledge/review?document=${encodeURIComponent(source.id)}` : `/knowledge/doc/${encodeURIComponent(source.id)}`
        : meeting ? `/knowledge/meetings/${encodeURIComponent(source.id)}` : recordWorkHref(source),
    createdAt: row.created_at, readAt: typeof row.metadata.readAt === "string" ? row.metadata.readAt : "" };
}
