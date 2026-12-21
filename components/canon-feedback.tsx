"use client";
import Link from "next/link";
import { useState } from "react";
import { BookOpenCheck } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import type { YpFormat } from "@/lib/youtube-process/stages";
import { useSession } from "./session-provider";

type Target = { id: string; title: string; kind: string };
const API = "/api/v1/content/youtube/script-canon-feedback";
/** The 정본 a feedback most often belongs to: the 형식 정본 when the video has one, else 「[공통] 집필 — 관점형」 (2026-12-17);
 *  a B-roll 에세이형 원고 is written from 「[공통] 집필 — B-roll 에세이」 (2026-12-21). */
const FIRST: Record<YpFormat, string> = { pulling: "풀링형", broll: "B-roll 집필", key: "관점형", keypulling: "관점형" };
let targetsRead: Promise<Target[]> | null = null;

/**
 * 원고 피드백 → 정본 (대표 2026-12-07): one button beside any comment on a 원고. It sends one rule line to 정본 검토; the 정본 changes
 * only when the 대표 approves it there, and from then on every 원고 job reads it (the job card opens these documents).
 */
export function CanonFeedback({ projectId, feedback = "", format = "keypulling", label = "정본에 반영" }: { projectId: string; feedback?: string; format?: YpFormat; label?: string }) {
  const { accessToken, demo } = useSession();
  const [open, setOpen] = useState(false);
  const [targets, setTargets] = useState<Target[]>([]);
  const [documentId, setDocumentId] = useState("");
  const [rule, setRule] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ document: string; joined: boolean } | null>(null);
  const [error, setError] = useState("");
  if (demo || !accessToken) return null;
  const start = () => {
    setOpen(true); setRule(feedback); setDone(null); setError("");
    (targetsRead ??= apiRequest<{ targets: Target[] }>(API, { token: accessToken }).then(result => result.targets)).then(list => {
      setTargets(list);
      setDocumentId(current => current || (list.find(target => target.kind === FIRST[format]) ?? list[0])?.id || "");
    }, reason => { targetsRead = null; setError(reason instanceof Error ? reason.message : "정본 목록을 불러오지 못했어요."); });
  };
  const send = async () => {
    setBusy(true); setError("");
    try {
      setDone(await apiRequest<{ document: string; joined: boolean }>(API, { method: "POST", token: accessToken, body: JSON.stringify({ documentId, projectId, rule: rule.trim(), feedback: feedback.trim() }) }));
    } catch (reason) { setError(reason instanceof Error ? reason.message : "정본 검토에 올리지 못했어요."); } finally { setBusy(false); }
  };
  if (!open) return <button type="button" className="yp-btn yp-sm" onClick={start} title="이 피드백을 원고 정본의 규칙 한 줄로 올려요 · 대표가 승인하면 다음 원고부터 AI가 읽어요">
    <BookOpenCheck size={12} aria-hidden="true" /> {label}</button>;
  return <div className="yp-cfb" role="group" aria-label="정본에 반영">
    {done ? <p className="yp-hint" role="status">「{done.document}」에 넣을 규칙을 정본 검토에 올렸어요{done.joined ? "(먼저 올린 피드백과 한 제안으로 합쳤어요)" : ""}. 대표가 승인하면 다음 원고부터 AI가 읽어요. <Link className="yp-lnk" href="/knowledge/review">정본 검토 열기 →</Link></p> : <>
      <label className="yp-lbl">넣을 정본
        <select className="yp-in" value={documentId} onChange={event => setDocumentId(event.target.value)} disabled={!targets.length}>
          {targets.map(target => <option key={target.id} value={target.id}>{target.title}</option>)}</select></label>
      <label className="yp-lbl">넣을 규칙 한 줄
        <textarea className="yp-in" rows={2} maxLength={600} value={rule} onChange={event => setRule(event.target.value)} placeholder="예: 소제목을 질문으로 끝내지 않는다" /></label>
      <p className="yp-hint">정본 맨 끝 「원고 피드백에서 온 규칙」에 이 줄이 더해져요. 대표가 정본 검토에서 승인하기 전에는 정본이 그대로예요.</p></>}
    {error ? <p className="yp-errline" role="alert">{error}</p> : null}
    <div className="yp-row-btns">
      {done ? null : <button type="button" className="yp-btn yp-sm yp-pri" disabled={busy || !documentId || rule.trim().length < 2} onClick={() => void send()}>{busy ? "올리는 중…" : "정본 검토에 올리기"}</button>}
      <button type="button" className="yp-btn yp-sm" onClick={() => setOpen(false)}>닫기</button></div>
  </div>;
}
