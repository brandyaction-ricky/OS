"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { apiRequest, updateRecord, type OsMember } from "@/lib/api-client";
import { formatKpiValue, kpiProgress, kstMonth } from "@/lib/kpi";
import { activeRuns } from "@/lib/kpi-runs";
import type { Meeting, MeetingItem } from "@/lib/knowledge/model";
import type { OsRecord } from "@/lib/record-types";
import { teamBusiness } from "@/lib/team/business";
import { carriedItem, meetingLabel, nextAgenda, openItemHistory, ownNote, STALE_AFTER, type CarriedChoice } from "@/lib/team/meeting-merge";
import { taskColumn, taskStatusForColumn, type TeamTaskColumn } from "@/lib/team/status";
import "./meeting-board.css";

export type MeetingNote = { id: string; actor_id: string; note: string; created_at: string };
type BoardKpi = { id: string; title: string; unit: string; target: number | null; current: number | null; metric: "revenue" | "manual"; version: number };
type BoardTab = "open" | "tasks" | "kpi" | "notes";
const COLUMNS: [TeamTaskColumn, string][] = [["todo", "할 일"], ["active", "진행"], ["blocked", "막힘"], ["review", "검토"], ["done", "완료"]];
const PICKS: [CarriedChoice, string][] = [["resolved", "됐음"], ["task", "업무"], ["next", "다음"]];
const clock = (value: string) => new Date(value).toLocaleTimeString("ko-KR", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit" });

// What the team goes through in a meeting, next to the notes: the last meeting's open items, this
// business's open tasks, its KPIs, and one-line notes from each attendee. Notes are append-only
// events on the meeting, so several people can write at once without overwriting each other.
export function MeetingBoard({ meeting, previous, items, sameBusiness, tasks, members, token, canEdit, notes, onNotesChanged, onCarry, onTake, onChoose, onChanged }: {
  meeting: Meeting; previous?: Meeting; items: MeetingItem[]; sameBusiness: Meeting[]; tasks: OsRecord[]; members: OsMember[]; token: string; canEdit: boolean;
  notes: MeetingNote[]; onNotesChanged: () => Promise<void>; onCarry: (text: string) => Promise<void>; onTake: (items: MeetingItem[], close?: boolean) => Promise<void>; /** given while the meeting runs */ onChoose?: (id: string, choice?: CarriedChoice) => void; onChanged: () => Promise<void>;
}) {
  const [tab, setTab] = useState<BoardTab>("open"), [busy, setBusy] = useState(false), [error, setError] = useState(""), [note, setNote] = useState("");
  const [kpis, setKpis] = useState<BoardKpi[] | null>(null), [kpiInput, setKpiInput] = useState<Record<string, string>>({}), [kpiReload, setKpiReload] = useState(0);
  const business = teamBusiness(meeting.brand ?? "")?.key, month = (meeting.starts_at ?? meeting.created_at ?? new Date().toISOString()).slice(0, 7);
  const name = (id?: string | null) => members.find(member => member.id === id)?.display_name ?? "담당 미정";
  const carried = items.filter(item => item.state !== "discarded").map(item => item.text), held = items.filter(item => carriedItem(item) && item.kind === "open" && item.state !== "discarded");
  // 보관함 (2026-12-22 요청): every other 미결 of this business still open. It is read from the meetings themselves, so nothing is copied from meeting to meeting.
  const parked = useMemo(() => {
    const live = { ...meeting, metadata: { ...meeting.metadata, items } }, all = nextAgenda([...sameBusiness.filter(item => item.id !== meeting.id), live]);
    return [...all.picked, ...all.parked].filter(item => !items.includes(item)).map(item => ({ item, history: openItemHistory(item, live, sameBusiness) }));
  }, [meeting, items, sameBusiness]);
  const stale = parked.filter(entry => entry.history.quiet >= STALE_AFTER);
  // 해결한 미결 (2026-12-17): kept with its reason; 「다시 미결로」 brings one back if it was closed by mistake.
  const resolvedItems = [...(previous?.metadata.items ?? []), ...items].filter(item => item.kind === "open" && item.state === "discarded" && item.resolution === "resolved");
  const openTasks = tasks.filter(task => task.brand === meeting.brand && taskColumn(task.status) && taskColumn(task.status) !== "done")
    .sort((a, b) => name(a.assignee_id).localeCompare(name(b.assignee_id)) || (a.due_date ?? "9").localeCompare(b.due_date ?? "9"));
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" });
  useEffect(() => {
    if (business !== "myin" && business !== "edu") { setKpis([]); return; }
    type Listed = BoardKpi;
    void apiRequest<{ businesses: { key: string; kpis?: Listed[]; rounds?: { label: string; from: string; to: string; courseTo: string | null; kpis: Listed[] }[] }[] }>(`/api/v1/kpi?month=${month}`, { token })
      .then(result => {
        const found = result.businesses.find(item => item.key === business);
        const day = month === kstMonth() ? today : `${month}-28`;
        setKpis(found?.rounds ? activeRuns(found.rounds, day).flatMap(round => round.kpis.map(kpi => ({ ...kpi, title: `${round.label} · ${kpi.title}` }))) : found?.kpis ?? []);
      }).catch(() => setKpis([]));
  }, [business, month, token, today, kpiReload]);
  async function run(work: () => Promise<unknown>) {
    setBusy(true); setError("");
    try { await work(); } catch (cause) { setError(cause instanceof Error ? cause.message : "저장하지 못했습니다."); } finally { setBusy(false); }
  }
  const tabs: [BoardTab, string, number][] = [["open", "지난 미결", held.length], ["tasks", "업무", openTasks.length], ["kpi", "KPI", kpis?.length ?? 0], ["notes", "메모", notes.length]];
  return <section className="panel tm-board" aria-label="회의 보드">
    <div className="segmented tm-board-tabs">{tabs.map(([key, label, count]) => <button type="button" key={key} aria-pressed={tab === key} onClick={() => setTab(key)}>{label} <small>{count}</small></button>)}</div>
    {error ? <p className="tm-danger-text" role="alert">{error}</p> : null}
    {tab === "open" ? <div className="tm-board-list">
      {previous ? <small className="tm-muted">이전 회의 · <Link href={`/organization/meetings?meeting=${encodeURIComponent(previous.id)}`}>{previous.title}</Link></small> : null}
      <strong>이번 회의에서 다룰 지난 미결 {held.length}건</strong>
      {held.length ? <><small className="tm-muted">{onChoose ? "이야기가 끝난 것은 바로 눌러 주세요. 누르지 않은 것만 AI가 판단해요." : "이번 회의에서 이야기하지 않은 것은 확정할 때 보관함으로 가요."}</small>{held.map(item => <div className="tm-board-row tm-board-pick" key={item.id}>
        <span>{item.text}{item.source === "telegram" ? <small className="tm-muted">텔레그램 할일 · 담당 {item.ownerId ? name(item.ownerId) : "미정"}</small> : null}</span>
        {onChoose ? <span className="segmented" role="group" aria-label={`${item.text.slice(0, 40)} 처리`}>{PICKS.map(([key, label]) => { const on = item.resolutionBy === "person" && item.resolution === key;
          return <button type="button" key={key} data-kind={key === "resolved" ? "decision" : key === "task" ? "task" : "open"} aria-pressed={on || !item.resolutionBy && item.resolution === key} onClick={() => onChoose(item.id, on ? undefined : key)}>{label}</button>; })}</span> : null}</div>)}</>
        : <p className="tm-muted">{parked.length ? "다룰 것이 있으면 보관함에서 꺼내세요." : previous ? "남은 미결이 없습니다." : "이전 회의가 없습니다."}</p>}
      {parked.length ? <details><summary><span className="tm-nowrap">보관함 {parked.length}건</span> <small className="tm-muted">안건에 올리지 않고 모아 둔 미결이에요.</small></summary>
        {canEdit && stale.length ? <div className="tm-board-row"><span>회의 {STALE_AFTER}번 넘게 이야기가 없던 {stale.length}건</span>
          <button type="button" className="secondary-button compact" disabled={busy} onClick={() => { if (window.confirm(`${stale.length}건을 모두 닫을까요? 닫은 것은 「해결하거나 닫은 미결」에서 다시 꺼낼 수 있어요.`)) void run(() => onTake(stale.map(entry => entry.item), true)); }}>모두 닫기</button></div> : null}
        {parked.map(({ item, history }) => <div className="tm-board-row" key={item.id}><span>{item.text}<small className="tm-muted">{[history.from ? `${meetingLabel(history.from)}에서 나옴` : "", history.quiet ? `회의 ${history.quiet}번 동안 이야기 없음` : ""].filter(Boolean).join(" · ")}</small></span>
          {canEdit ? <span className="tm-board-buttons"><button type="button" className="secondary-button compact" disabled={busy} onClick={() => void run(() => onTake([item]))}>안건으로 꺼내기</button><button type="button" className="tm-link-button" disabled={busy} onClick={() => void run(() => onTake([item], true))}>닫기</button></span> : null}</div>)}</details> : null}
      {resolvedItems.length ? <details><summary>해결하거나 닫은 미결 {resolvedItems.length}건</summary>{resolvedItems.map(item => <div className="tm-board-row" key={item.id}><span>{item.text}{ownNote(item) ? <small className="tm-muted"> · {ownNote(item)}</small> : null}</span>
        {carried.includes(item.text) ? <small className="tm-muted">이번 후보에 있음</small>
          : canEdit ? <button type="button" className="secondary-button compact" disabled={busy} onClick={() => void run(() => onCarry(item.text))}>다시 미결로</button> : null}</div>)}</details> : null}
    </div> : null}
    {tab === "tasks" ? <div className="tm-board-list">
      {openTasks.length ? openTasks.map(task => <div className="tm-board-row" key={task.id}>
        <span><Link href={`/organization/tasks?task=${encodeURIComponent(task.id)}`}>{task.title}</Link><small className="tm-muted">{name(task.assignee_id)}{task.due_date ? ` · ${task.due_date.slice(5)}${task.due_date < today ? " 지남" : ""}` : ""}</small></span>
        <select aria-label={`${task.title} 상태`} value={taskColumn(task.status) ?? "todo"} disabled={busy} onChange={event => void run(async () => {
          await updateRecord(token, { id: task.id, expectedVersion: task.version, status: taskStatusForColumn(event.target.value as TeamTaskColumn, task.status) }); await onChanged(); })}>
          {COLUMNS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></div>)
        : <p className="tm-muted">진행 중인 업무가 없습니다.</p>}
    </div> : null}
    {tab === "kpi" ? <div className="tm-board-list">
      {kpis === null ? <p className="tm-muted">불러오는 중…</p> : kpis.length ? kpis.map(kpi => { const progress = kpiProgress(kpi.current, kpi.target); return <div className="tm-board-kpi" key={kpi.id}>
        <div className="tm-row"><strong>{kpi.title}</strong><span>{formatKpiValue(kpi.current, kpi.unit)} / {formatKpiValue(kpi.target, kpi.unit)}{progress === null ? "" : ` · ${progress}%`}</span></div>
        <div className="tm-kpi-bar"><i style={{ width: `${Math.min(100, progress ?? 0)}%` }} data-over={progress !== null && progress >= 100 ? "true" : undefined} /></div>
        {kpi.metric === "manual" && canEdit ? <div className="tm-row"><input aria-label={`${kpi.title} 실적`} inputMode="numeric" placeholder="실적" value={kpiInput[kpi.id] ?? ""} onChange={event => setKpiInput(current => ({ ...current, [kpi.id]: event.target.value }))} />
          <button type="button" className="secondary-button compact" disabled={busy || !(kpiInput[kpi.id] ?? "").trim() || Number.isNaN(Number((kpiInput[kpi.id] ?? "").replace(/[,\s]/g, "")))} onClick={() => void run(async () => {
            await apiRequest("/api/v1/kpi", { method: "PATCH", token, body: JSON.stringify({ id: kpi.id, expectedVersion: kpi.version, current: Number(kpiInput[kpi.id].replace(/[,\s]/g, "")) }) });
            setKpiInput(current => ({ ...current, [kpi.id]: "" })); setKpiReload(value => value + 1); })}>저장</button></div> : null}
      </div>; }) : <p className="tm-muted">{business === "myin" || business === "edu" ? "이 기간의 KPI가 없습니다." : "사업을 정하면 KPI가 보입니다."}</p>}
      <Link className="tm-muted" href="/organization/meetings?tab=kpi">KPI 탭 열기 →</Link>
    </div> : null}
    {tab === "notes" ? <div className="tm-board-list">
      {notes.length ? notes.map(item => <div className="tm-board-note" key={item.id}><small className="tm-muted">{name(item.actor_id)} · {clock(item.created_at)}</small><span>{item.note}</span></div>)
        : <p className="tm-muted">참석자가 남긴 메모가 여기에 모이고, 자동 정리 때 함께 읽힙니다.</p>}
      {canEdit ? <form className="tm-row" onSubmit={event => { event.preventDefault(); if (note.trim()) void run(async () => {
        await apiRequest("/api/v1/team/task-comments", { method: "POST", token, body: JSON.stringify({ id: meeting.id, text: note.trim() }) }); setNote(""); await onNotesChanged(); }); }}>
        <input aria-label="메모" placeholder="한 줄 메모 (예: 상세페이지 디자인 금요일까지)" value={note} maxLength={2000} onChange={event => setNote(event.target.value)} />
        <button type="submit" className="primary-button compact" disabled={busy || !note.trim()}>추가</button></form> : null}
    </div> : null}
  </section>;
}
