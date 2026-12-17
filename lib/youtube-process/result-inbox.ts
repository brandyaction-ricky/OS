import type { OverviewInbox } from "./inbox.ts";
import type { OvRow } from "./overview.ts";

export interface InboxView {
  inbox?: OverviewInbox | null;
  progress?: { reasons: Record<string, string>; errors: Record<string, string> } | null;
}

export interface ArchivedResult {
  row: OvRow;
  reason: string;
}

// Apply this after the existing stage, recipient and supersession checks. A
// personal receipt never closes a job or makes an older sibling current again.
export function resultInbox(source: OvRow[], view: InboxView) {
  const { inbox, progress } = view;
  const hidden = new Set(inbox?.hidden), kept = new Set(inbox?.kept);
  const archive: ArchivedResult[] = [];
  const rows = source.map((original): OvRow => {
    const productionError = progress?.errors[original.id];
    const row = productionError
      ? { ...original, productionError, failures: [...(original.failures ?? []), productionError] }
      : original;
    const job = row.job;
    if (row.state !== "result" || !job?.id || !job.report || job.status !== "done") return row;
    const reason = progress?.reasons[job.id];
    if (!hidden.has(job.id) && !(inbox?.automatic && reason && !kept.has(job.id))) return row;
    archive.push({ row, reason: reason || "직접 보관" });
    // The project remains on the board. Never attach retry/close to a finished
    // AI report just because a separate production run failed.
    const failed = !!row.failures?.length;
    return { ...row, job: undefined, pastJobs: [job, ...(row.pastJobs ?? [])],
      state: failed ? "blocked" : "wait", since: null, overdue: false,
      now: failed ? row.failures!.join(" · ") : reason || "내 보관함에 보관됨" };
  });
  return { rows, archive };
}

export function errorRows(rows: OvRow[]) {
  return rows.filter(row => row.state === "blocked" || row.failures?.length);
}
