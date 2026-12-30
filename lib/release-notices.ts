import type { OsRecord } from "./record-types";
import { isReleaseLog, type CommentRoom } from "./development-comment-telegram.ts";

export type HistoryRow = Pick<OsRecord,"id"|"record_type"|"title"|"status"|"stage"|"parent_id"|"created_at"|"metadata"|"version">;
export type Receipt = {
  log_id: string; room: CommentRoom | null; message_ids: number[];
  state: "sending" | "sent" | "failed" | "unknown"; started_at: string;
};
export const noticeLabels = {
  missing: "완료 로그 없음", check: "연결 확인 필요", pending: "확인 중",
  failed: "발송 실패", unknown: "도착 미확인", sent: "발송 확인",
};
export type NoticeState = keyof typeof noticeLabels;
export interface ReleaseNotice {
  deploymentId: string | null; logId: string | null; projectId: string;
  title: string; commitSha: string; createdAt: string; state: NoticeState; room: CommentRoom | null; messageIds: number[];
}

const field = (row: HistoryRow, key: string) => {
  const value = row.metadata?.[key];
  return typeof value === "string" ? value.trim() : "";
};
export const isReadyDeployment = (row: HistoryRow) =>
  row.record_type === "deployment" && row.stage === "production" && row.status === "ready";

// 확인 필요 counts only a notice that did not go out, and only for a week: later there is nothing left to do about it.
export const needsNoticeCheck = (notice: ReleaseNotice, now = Date.now()) =>
  notice.state !== "sent" && notice.state !== "pending" && now - Date.parse(notice.createdAt) < 7 * 86_400_000;

const recent = (date: string, now: number) => now - Date.parse(date) < 5 * 60_000;
const commit = (row: HistoryRow) => field(row, "commitSha").toLowerCase();
function sameCommit(a: HistoryRow, b: HistoryRow) {
  const x = commit(a), y = commit(b);
  return /^[0-9a-f]{7,64}$/.test(x) && /^[0-9a-f]{7,64}$/.test(y) && (x.startsWith(y) || y.startsWith(x));
}

// A single build can carry multiple requests. Never let one receipt clear two deployments.
export function releaseNotices(records: HistoryRow[], receipts: Receipt[], now = Date.now()): ReleaseNotice[] {
  const deployments = records.filter(isReadyDeployment);
  const logs = records.filter(isReleaseLog);
  const evidence = new Map(receipts.map(r => [r.log_id, r]));
  const matches = new Map<string, HistoryRow[]>();
  const ambiguous = new Set<string>();
  for (const log of logs) {
    const explicit = field(log, "deploymentRecordId");
    if (!/^[0-9a-f]{7,64}$/.test(commit(log))) {
      for (const d of deployments) {
        if (d.parent_id === log.parent_id && (explicit ? d.id === explicit :
            field(log,"requestId") && field(log,"requestId") === field(d,"requestId"))) ambiguous.add(d.id);
      }
      continue;
    }
    const candidates = deployments.filter(d => d.parent_id === log.parent_id &&
      (!explicit || d.id === explicit) && sameCommit(d, log));
    const exact = candidates.filter(d => field(d, "requestId") === field(log, "requestId"));
    if (exact.length === 1) {
      const id = exact[0].id;
      matches.set(id, [...(matches.get(id) ?? []), log]);
    } else {
      for (const d of candidates) {
        if (!field(d,"requestId") || !field(log,"requestId") || exact.includes(d)) ambiguous.add(d.id);
      }
    }
  }
  function result(d: HistoryRow | null, log: HistoryRow | null, state: NoticeState, receipt?: Receipt): ReleaseNotice {
    const row = (d ?? log)!;
    return { deploymentId: d?.id ?? null, logId: log?.id ?? null, projectId: row.parent_id ?? "",
      title: row.title, commitSha: commit(row), createdAt: row.created_at, state, room: receipt?.room ?? null, messageIds: receipt?.message_ids ?? [] };
  }
  function delivery(d: HistoryRow | null, log: HistoryRow) {
    const r = evidence.get(log.id);
    if (!r) return result(d, log, recent(log.created_at, now) ? "pending" : "unknown");
    if (r.state === "sending") return result(d, log, recent(r.started_at, now) ? "pending" : "unknown");
    if (r.state === "sent" && (!r.room || !r.message_ids.length)) return result(d, log, "unknown");
    // Telegram's receipt is the proof: a later edit of the log or a missing deployment record does not undo it.
    return result(d, log, r.state, r);
  }
  const rows = deployments.map(d => {
    const linked = matches.get(d.id) ?? [];
    if (linked.length === 1) return delivery(d, linked[0]);
    if (linked.length > 1 || ambiguous.has(d.id) || !/^[0-9a-f]{7,64}$/.test(commit(d))) return result(d,null,"check");
    return result(d,null,recent(d.created_at, now) ? "pending" : "missing");
  });
  const represented = new Set(rows.map(r => r.logId));
  for (const log of logs) if (!represented.has(log.id)) rows.push(delivery(null, log));
  return rows.sort((a,b) => b.createdAt.localeCompare(a.createdAt));
}

// Network timeouts and partial delivery are indeterminate. A 200 alone is not proof.
export async function telegramReceipt(response: Response | null, roomId: string) {
  if (!response) return { state: "unknown" } as const;
  const body = await response.json().catch(() => null);
  const id = body?.result?.message_id;
  if (response.ok && body?.ok === true && String(body.result?.chat?.id) === roomId && Number.isSafeInteger(id) && id > 0)
    return { state: "sent", id: id as number } as const;
  return { state: body?.ok === false ? "failed" : "unknown" } as const;
}

export async function sendWithReceipts(targets: string[], send: (id: string) => Promise<Response>) {
  const ids = [...new Set(targets.filter(Boolean))];
  const results = await Promise.all(ids.map(async id => {
    try { return await telegramReceipt(await send(id), id); }
    catch { return telegramReceipt(null, id); }
  }));
  const message_ids = results.flatMap(r => r.state === "sent" ? [r.id] : []);
  const state = results.length && results.every(r => r.state === "sent") ? "sent" :
    results.every(r => r.state === "failed") ? "failed" : "unknown";
  return { state, message_ids };
}

export function releaseReminder(record: HistoryRow) {
  if (isReadyDeployment(record)) return { releaseNotice: {
    deploymentId: record.id, next: "같은 프로젝트·커밋·요청의 운영 완료 로그를 확인하세요. 없으면 작성한 뒤 get_project_context에서 텔레그램 도착을 확인하세요.",
  } };
  if (isReleaseLog(record)) return { releaseNotice: {
    logId: record.id, next: "로그 저장만 확인됐습니다. get_project_context의 releaseNotices에서 해당 로그의 발송 증거를 확인하세요. 미확인 시 중복 등록하지 마세요.",
  } };
  return {};
}
