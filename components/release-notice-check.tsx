"use client";

import { useEffect, useState } from "react";
import { noticeLabels, releaseNotices, type HistoryRow, type ReleaseNotice } from "@/lib/release-notices";
import styles from "./release-notice-check.module.css";

type Props = {
  token: string | null; demo: boolean; history: HistoryRow[];
  projectId: string; projects: { id: string; title: string }[]; revision: number;
};
const hint = {
  missing: "같은 배포의 공지가 이미 있는지 확인 후 완료 로그를 작성하세요.",
  failed: "봇과 수신 방 설정을 확인하세요.",
  unknown: "기존 공지가 있을 수 있습니다. 재발송 전에 업무방을 확인하세요.",
  check: "배포와 로그의 커밋·요청 또는 수정 이력을 대조하세요.",
  pending: "완료 로그 작성과 발송 결과를 기다리고 있습니다.",
  sent: "텔레그램에서 메시지 생성을 확인했습니다.",
};

export function ReleaseNoticeCheck({ token, demo, history, projectId, projects, revision }: Props) {
  const [items, setItems] = useState<ReleaseNotice[] | null>();
  const [reload, setReload] = useState(0);
  const [all, setAll] = useState(false);
  useEffect(() => {
    if (demo || !token) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let loading = false;
    async function refresh() {
      if (loading || controller.signal.aborted) return;
      clearTimeout(timer);
      loading = true;
      let wait = 120_000;
      try {
        if (document.hidden) return;
        const response = await fetch("/api/v1/development/release-notices" + (projectId ? "?project=" + encodeURIComponent(projectId) : ""), {
          headers: { Authorization: "Bearer " + token }, signal: controller.signal, cache: "no-store",
        });
        const result = response.ok ? await response.json() : null;
        if (controller.signal.aborted) return;
        const next: ReleaseNotice[] | null = result?.available ? result.items : null;
        setItems(next);
        if (next?.some(row => row.state === "pending")) wait = 15_000;
      } catch {
        if (!controller.signal.aborted) setItems(null);
      } finally {
        loading = false;
        if (!controller.signal.aborted) timer = setTimeout(refresh, wait);
      }
    }
    void refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => { controller.abort(); clearTimeout(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [token, demo, projectId, revision, reload]);

  const rows = demo ? releaseNotices(history.filter(r => !projectId || r.parent_id === projectId), []) : items;
  if (!rows) return rows === null ? <div className={styles.panel} role="status">공지 기록을 확인할 수 없습니다. <button type="button" onClick={() => setReload(n => n + 1)}>다시 확인</button></div> : null;
  if (!rows.length) return null;
  const issues = rows.filter(r => r.state !== "sent" && r.state !== "pending");
  const pending = rows.filter(r => r.state === "pending").length;
  const ordered = [...issues, ...rows.filter(r => r.state === "sent" || r.state === "pending")];
  return <details className={styles.panel}>
    <summary>운영 배포 · 텔레그램 공지　{issues.length ? <strong>확인 필요 {issues.length}건</strong> : null}
      {pending > 0 && <span>확인 중 {pending}건</span>}<span>발송 확인 {rows.length - pending - issues.length}건</span></summary>
    <div className={styles.info}>기록 기능을 켠 뒤의 배포만 표시합니다. 같은 프로젝트·커밋·요청으로 운영 완료 로그를 남겨 주세요. 자동 재발송은 하지 않습니다.
      <button type="button" onClick={() => setReload(n => n + 1)}>다시 확인</button></div>
    <ul>{ordered.slice(0, all ? undefined : 8).map(r => <li key={r.deploymentId ?? r.logId}>
      <b>{noticeLabels[r.state]}</b>
      <div>{projects.find(p => p.id === r.projectId)?.title} · {r.title}
        <small>{new Date(r.createdAt).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" })} · {r.commitSha.slice(0, 10) || "커밋 미기록"}
          {r.room && " · " + (r.room === "edu" ? "마케팅" : "액션팀") + " 업무 소통방"}
          {r.messageIds.map(id => " · #" + id).join("")}</small>
        <small>{hint[r.state]}</small>
      </div>
    </li>)}</ul>
    {rows.length > 8 && <button type="button" onClick={() => setAll(!all)}>{all ? "간단히 보기" : "전체 보기"}</button>}
  </details>;
}
