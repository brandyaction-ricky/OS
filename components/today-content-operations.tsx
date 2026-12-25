"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { apiRequest, listRecords, listMetricWindow } from "@/lib/api-client";
import type { OsRecord } from "@/lib/record-types";
import { summarizeTodayContent, type HomeChannel } from "@/lib/today-content";
import { useSession } from "./session-provider";
export function TodayContentOperations({ blockedCount = 0 }: { blockedCount?: number }) {
  const { accessToken, demo, profile } = useSession();
  const [summary, setSummary] = useState<ReturnType<typeof summarizeTodayContent> | null>(null);
  const [error, setError] = useState(""), [truncated, setTruncated] = useState(false), [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    setSummary(null); setError("");
    if (demo || !accessToken) return;
    let pending = false;
    async function load() {
      if (pending || document.visibilityState !== "visible") return;
      pending = true;
      try {
        const [posts, comments, metrics, channels] = await Promise.all([
          listRecords(accessToken, "content_publish", "limit=200"),
          apiRequest<{ comments: Array<OsRecord & { canRespond: boolean }>; truncated: boolean }>("/api/v1/content/comments", { token: accessToken }),
          // Only channel snapshots of the last day are counted; the window read skips every hourly YouTube observation.
          listMetricWindow(accessToken, new Date(Date.now() - 86_400_000).toISOString().slice(0, 10), new Date().toISOString().slice(0, 10)),
          apiRequest<{ connections: HomeChannel[] }>("/api/v1/channels", { token: accessToken }),
        ]);
        if (active) {
          setSummary(summarizeTodayContent(posts.records, comments.comments, metrics, channels.connections, profile?.id ?? ""));
          setTruncated(posts.records.length === 200 || comments.truncated);
          setError("");
        }
      } catch { if (active) { setSummary(null); setError("콘텐츠 현황을 불러오지 못했습니다. 채널 저장소·연결 상태를 확인해 주세요."); } }
      finally { pending = false; }
    }
    void load(); const timer = window.setInterval(load, 60_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [accessToken, demo, profile?.id, revision]);
  return <section className="panel today-content-operations" aria-label="오늘 콘텐츠 운영">
    <header className="panel-header"><div><h2>오늘 콘텐츠 운영</h2></div></header>
    {demo ? <div className="today-content-cards"><Link href="/content/publishing?tab=calendar"><span>오늘 올릴 게시물</span><strong>—</strong><small>데모 · 실제 일정 연결 전</small></Link><Link href="/content/comments"><span>답할 댓글·답글</span><strong>—</strong><small>데모 · 실제 댓글 연결 전</small></Link><Link href="/content/performance"><span>새 성과 기록</span><strong>—</strong><small>데모 · 실제 성과 연결 전</small></Link><Link href={blockedCount ? "#home-blocked" : "/organization/tasks"}><span>막힌 일</span><strong>{blockedCount}</strong><small>현재 검토 목록 기준</small></Link></div>
      : error ? <p role="alert">{error} <button className="ghost-button" onClick={() => setRevision(value => value + 1)}>다시 불러오기</button></p>
      : !summary ? <p role="status" aria-busy="true">오늘의 운영 정보를 확인하는 중…</p>
      : <><div className="today-content-cards">
        <Link href="/content/publishing?tab=calendar"><span>오늘까지 올릴 게시물</span><strong>{summary.due.length}</strong><small>기한 지난 것 포함</small></Link>
        <Link href="/content/comments"><span>답할 댓글</span><strong>{summary.unanswered.length}</strong><small>내가 답할 수 있는 댓글</small></Link>
        <Link href="/content/performance"><span>숫자가 들어온 게시물</span><strong>{summary.measured}</strong><small>지난 하루 동안</small></Link>
        <Link href={blockedCount ? "#home-blocked" : "/organization/tasks"}><span>막힌 일</span><strong>{blockedCount}</strong><small>내 업무 가운데</small></Link>
      </div>{summary.warnings.length ? <div className="inline-alert"><Link href="/settings/account">다시 연결해야 하는 채널 {summary.warnings.length}개 →</Link></div> : null}
      {truncated ? <small>최근 200건까지만 셉니다. 전체는 각 화면에서 볼 수 있어요.</small> : null}</>}
  </section>;
}
