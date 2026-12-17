"use client";
import "./youtube-result-inbox.css";
import Link from "next/link";
import { useState } from "react";
import { Archive, ChevronDown, CircleAlert, RotateCcw } from "lucide-react";
import type { OvRow } from "@/lib/youtube-process/overview";
import type { InboxChange, OverviewInbox } from "@/lib/youtube-process/inbox";
import { errorRows, type ArchivedResult } from "@/lib/youtube-process/result-inbox";

export type ManageInbox = (change: Omit<InboxChange, "version">) => Promise<boolean>;

export function WorkErrors({ rows, incomplete }: { rows: OvRow[]; incomplete: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const failures = errorRows(rows);
  if (!failures.length && !incomplete) return null;
  return <section className="yp-inbox-errors" aria-label="작업 오류">
    {incomplete && <p role="status">제작 상태를 불러오지 못해 일부 오류와 자동 정리 대상이 빠졌습니다. 새로고침해 주세요.</p>}
    {failures.length > 0 && <>
      <button type="button" className="yp-error-toggle" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        <CircleAlert size={16} />작업 오류 {failures.length}건
        <span>보관한 결과의 오류 포함</span><ChevronDown size={16} />
      </button>
      {expanded && <ul>{failures.map(row => <li key={row.id}>
        <div><b>{row.title}</b><span>{row.failures?.join(" · ") || row.now}</span></div>
        <Link className="yp-lnk" href={row.productionError ? "/content/make?project=" + encodeURIComponent(row.id) : row.href}>
          {row.productionError ? "제작 화면" : "작업 열기"} →
        </Link>
      </li>)}</ul>}
    </>}
  </section>;
}

export function ResultInboxTools({ inbox, results, archive, manage, busy, incomplete }: {
  inbox: OverviewInbox;
  results: OvRow[];
  archive: ArchivedResult[];
  manage: ManageInbox;
  busy: boolean;
  incomplete: boolean;
}) {
  const [panel, setPanel] = useState<"archive" | "batch" | null>(null);
  // Freeze the selection while the dialog is open. A focus refresh must not
  // silently add a newly arrived result or substitute another version.
  const [selection, setSelection] = useState<{ id: string; title: string; task: string }[]>([]);
  const visible = results.flatMap(row => row.job?.id && row.job.report ? [{ id: row.job.id, title: row.title, task: row.job.task }] : []);
  const changed = selection.some(item => !visible.some(v => v.id === item.id));
  return <section className="yp-inbox-tools" aria-label="내 결과함 관리">
    <div className="yp-inbox-bar">
      <button type="button" className="yp-auto-toggle" role="switch" aria-checked={inbox.automatic} aria-label="자동 정리"
        disabled={busy || panel === "batch" || (!inbox.automatic && incomplete)}
        onClick={() => void manage({ automatic: !inbox.automatic })}>
        <span aria-hidden="true" />자동 정리 {inbox.automatic ? "켬" : "끔"}
      </button>
      <button type="button" className="yp-btn yp-sm" aria-expanded={panel === "archive"}
        onClick={() => setPanel(panel === "archive" ? null : "archive")}>
        <Archive size={15} />내 보관함 {archive.length}
      </button>
      {!!visible.length && <button type="button" className="yp-btn yp-sm" disabled={busy} aria-expanded={panel === "batch"}
        onClick={() => { setSelection(visible); setPanel(panel === "batch" ? null : "batch"); }}>
        현재 {visible.length}건 보관
      </button>}
    </div>
    <p>자동 정리를 켜면 제작에서 확정되거나 반영된 결과가 내 보관함으로 이동합니다. 담당자 목록과 작업 오류는 그대로 유지됩니다.</p>
    {panel === "batch" && <div className="yp-inbox-batch">
      <b>선택한 {selection.length}건을 내 결과함에서만 보관할까요?</b>
      <p>공동 채택이나 승인 없이 보관합니다. 진행 중인 결과는 내 보관함에서 복원할 수 있습니다.</p>
      <details><summary>대상 보기</summary><ul>{selection.map(item =>
        <li key={item.id} data-result-id={item.id}><div>{item.title}<span>{item.task}</span></div></li>)}</ul></details>
      {changed && <p role="alert">결과가 변경됐습니다. 취소 후 목록을 다시 확인해 주세요.</p>}
      <div className="yp-row-btns">
        <button type="button" className="yp-btn" disabled={busy} onClick={() => setPanel(null)}>취소</button>
        <button type="button" className="yp-btn yp-pri" disabled={busy || changed} onClick={async () => {
          if (await manage({ hide: selection.map(item => item.id) })) setPanel(null);
        }}>나만 보관하기</button>
      </div>
    </div>}
    {panel === "archive" && <div className="yp-archive-list">
      <p>복원한 결과는 다시 자동 정리되지 않습니다. 단계가 바뀌거나 새 버전이 오면 이전 결과는 해당 작업의 지난 작업에서 확인하세요.</p>
      {!archive.length && <p>현재 보관된 결과가 없습니다.</p>}
      <ul>{archive.map(({ row, reason }) => <li key={row.job!.id} data-result-id={row.job!.id}>
        <div><Link className="yp-lnk" href={row.href}>{row.title}</Link>
          <span>{row.job?.task} · {reason}</span>
          <details><summary>결과 보기</summary><p>{row.job?.report?.conclusion}</p></details>
        </div>
        <button type="button" className="yp-btn yp-sm" disabled={busy} onClick={() => void manage({ restore: [row.job!.id!] })}>
          <RotateCcw size={14} />복원
        </button>
      </li>)}</ul>
    </div>}
  </section>;
}
