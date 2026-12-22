"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { apiRequest, prepareMeeting } from "@/lib/api-client";
import type { Meeting } from "@/lib/knowledge/model";
import type { OsMember } from "@/lib/api-client";
import { followUpLate } from "@/lib/meeting-business";
import { TEAM_BUSINESSES, teamBusiness } from "@/lib/team/business";
import { teamCommand } from "@/lib/team/client";

type Brief = Awaited<ReturnType<typeof prepareMeeting>>;
const todayInKst = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
function needsAttention(task: { status?: unknown; due_date?: unknown }) { return task.status === "blocked" || typeof task.due_date === "string" && task.due_date < todayInKst(); }
export type Business = (typeof TEAM_BUSINESSES)[number]["key"];
const kstDay = (value: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value));
/** Today's meeting of this business (being prepared or started): opening it again never makes a second meeting the same day. */
function runningMeeting(meetings: Meeting[], business: Business) {
  return meetings.filter(meeting => !meeting.legacy && (meeting.status === "active" || meeting.status === "planned") && teamBusiness(meeting.brand ?? "")?.key === business && meeting.starts_at && kstDay(meeting.starts_at) === todayInKst())
    .sort((a, b) => (b.starts_at ?? "").localeCompare(a.starts_at ?? ""))[0];
}
// Two people pressed 회의 시작 a minute apart and made two meetings (2026-11-23): the second screen's list was older
// than the first meeting. Ask the server for the current list right before creating.
// ponytail: two presses within the same second can still both create; a server-side guard if that ever happens.
async function freshRunning(token: string, business: Business) {
  const { meetings } = await apiRequest<{ meetings: Meeting[] }>("/api/v1/team/meetings", { token });
  return { meetings, running: runningMeeting(meetings, business) };
}
/** A new meeting starts with the last same-business meeting's attendees, not only its creator (대표 2026-11-12). */
export function lastAttendees(meetings: Meeting[], business: Business, latestMeetingId?: string) {
  const sameBusiness = meetings.filter(meeting => !meeting.legacy && teamBusiness(meeting.brand ?? "")?.key === business).sort((a, b) => (b.starts_at ?? "").localeCompare(a.starts_at ?? ""));
  return (meetings.find(meeting => meeting.id === latestMeetingId) ?? sameBusiness.find(meeting => meeting.attendees.length > 1))?.attendees;
}
/** Uses the next planned meeting of this business or creates one, dated now, with the agenda, and returns its id.
 *  It is not started: the meeting opens at 1단계 준비, where people check it and start it (대표 2026-11-23). */
async function prepareTeamMeeting(token: string, meetings: Meeting[], business: Business, agenda: string, latestMeetingId?: string) {
  const attendees = lastAttendees(meetings, business, latestMeetingId);
  const brand = TEAM_BUSINESSES.find(item => item.key === business)!.brand;
  const upcoming = meetings.filter(meeting => !meeting.legacy && meeting.status === "planned" && teamBusiness(meeting.brand ?? "")?.key === business).sort((a,b) => (a.starts_at ?? "").localeCompare(b.starts_at ?? ""))[0];
  let id: string | undefined = upcoming?.id, version: number | undefined = upcoming?.version, created = false;
  if (!id) {
    const previous = meetings.find(meeting => meeting.id === latestMeetingId && meeting.status === "done" && !meeting.legacy);
    const made = await teamCommand(token, { action: "meeting.create", title: `${TEAM_BUSINESSES.find(item => item.key === business)!.label} 회의`, brand, previousMeetingId: previous?.id, startsAt: new Date().toISOString(), openToday: true });
    // Someone else opened today's meeting a moment ago (the server lets one create through per business per day): join it as is.
    if (made.existing) return made.id;
    id = made.id; version = made.version; created = true;
  }
  if (!id || !version) throw new Error("회의 기록을 만들지 못했습니다.");
  await teamCommand(token, { action: "meeting.save", id, expectedVersion: version, agenda, startsAt: new Date().toISOString(), ...(created && attendees?.length ? { attendees } : {}) });
  return id;
}
/** 담당 · 기한 for a follow-up line. */
function followUpNote(task: Brief["todos"][number], members: OsMember[]) {
  const owner = members.find(member => member.id === task.assignee_id)?.display_name ?? "담당 미정";
  const late = followUpLate(task);
  return `${owner} · ${task.due_date ? `기한 ${task.due_date}` : "기한 없음"}${late ? ` · ${late}` : ""}`;
}
/** The default agenda (대표 2026-11-12): the last meeting's open questions, unfinished tasks from recent meetings, and KPI signals. */
export function defaultAgenda(brief: Brief, business: Business, members: OsMember[], selected?: string[]) {
  return [
    ...brief.pending.flatMap((text, index) => !selected || selected.includes(`p${index}`) ? [`- 지난 미결: ${text}`] : []),
    ...(brief.followUps ?? []).flatMap((task, index) => !selected || selected.includes(`f${index}`) ? [`- 할 일 확인: ${task.title} (${followUpNote(task, members)})`] : []),
    ...(business !== "company" ? brief.kpis : []).map(kpi => `- KPI: ${kpi.title} · ${kpi.signal}`),
  ].join("\n");
}
// The button only opens the meeting (대표 2026-11-23): starting and recording happen on the meeting screen, never by surprise.
const meetingHref = (id: string) => `/organization/meetings?meeting=${encodeURIComponent(id)}`;

/** One button per business opens today's meeting, or prepares one with the usual agenda and opens it at 1단계 준비. */
export function QuickMeetingStart({ meetings, members, token, onChanged }: { meetings: Meeting[]; members: OsMember[]; token: string; onChanged: () => Promise<void> }) {
  const router = useRouter();
  const [busy, setBusy] = useState<Business | null>(null), [error, setError] = useState("");
  async function go(business: Business) {
    const known = runningMeeting(meetings, business);
    if (known) { router.push(meetingHref(known.id)); return; }
    setBusy(business); setError("");
    try {
      const fresh = await freshRunning(token, business);
      if (fresh.running) { await onChanged(); router.push(meetingHref(fresh.running.id)); return; }
      const brief = await prepareMeeting(token, TEAM_BUSINESSES.find(item => item.key === business)!.brand);
      const id = await prepareTeamMeeting(token, fresh.meetings, business, defaultAgenda(brief, business, members), brief.latestMeeting?.id);
      await onChanged(); router.push(meetingHref(id));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "회의를 시작하지 못했습니다."); } finally { setBusy(null); }
  }
  return <>{TEAM_BUSINESSES.filter(item => item.key !== "company").map(item => <button key={item.key} type="button" className="secondary-button compact" disabled={Boolean(busy)} onClick={() => void go(item.key)}>{busy === item.key ? "여는 중…" : runningMeeting(meetings, item.key) ? `${item.label} 회의로 가기` : `${item.label} 회의 열기`}</button>)}{error ? <span className="tm-danger-text" role="alert">{error}</span> : null}</>;
}

export function TeamPrepView({ meetings, members, token, onChanged }: { meetings: Meeting[]; members: OsMember[]; token: string; onChanged: () => Promise<void> }) {
  const router = useRouter();
  const [business, setBusiness] = useState<(typeof TEAM_BUSINESSES)[number]["key"]>("myin"), [brief, setBrief] = useState<Brief | null>(null), [selected, setSelected] = useState<string[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState(""), [allFollowUps, setAllFollowUps] = useState(false);
  const brand = TEAM_BUSINESSES.find(item => item.key === business)!.brand;
  useEffect(() => { let cancelled = false; setBrief(null); setError(""); void prepareMeeting(token, brand).then(result => { if (!cancelled) { setBrief(result); setAllFollowUps(false); setSelected([...result.pending.map((_, index) => `p${index}`), ...(result.followUps ?? []).map((_, index) => `f${index}`)]); } }).catch(cause => { if (!cancelled) setError(cause instanceof Error ? cause.message : "회의 준비 자료를 불러오지 못했습니다."); }); return () => { cancelled = true; }; }, [token, brand]);
  const upcoming = meetings.filter(meeting => !meeting.legacy && meeting.status === "planned" && teamBusiness(meeting.brand ?? "")?.key === business).sort((a,b) => (a.starts_at ?? "").localeCompare(b.starts_at ?? ""))[0];
  const agenda = useMemo(() => brief ? defaultAgenda(brief, business, members, selected) : "", [brief, selected, business, members]);
  function toggle(id: string) { setSelected(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id]); }
  // A meeting of this business already started today: open it. Pressing 회의 시작 again used to start one more meeting each time.
  const running = runningMeeting(meetings, business);
  async function start() {
    if (running) { router.push(meetingHref(running.id)); return; }
    setBusy(true); setError("");
    try {
      const fresh = await freshRunning(token, business);
      if (fresh.running) { await onChanged(); router.push(meetingHref(fresh.running.id)); return; }
      const id = await prepareTeamMeeting(token, fresh.meetings, business, agenda, brief?.latestMeeting?.id);
      await onChanged(); router.push(meetingHref(id));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "회의를 시작하지 못했습니다."); } finally { setBusy(false); }
  }
  return <><div className="os-toolbar">{TEAM_BUSINESSES.map(item => <button type="button" className="os-chip" aria-pressed={business === item.key} onClick={() => setBusiness(item.key)} key={item.key}>{item.label}</button>)}</div>{error ? <div className="os-callout" data-tone="danger" role="alert">{error}</div> : null}<div className="os-callout" data-tone="info">{brief?.latestMeeting ? `${brief.latestMeeting.date?.slice(0, 10) ?? "이전"} 회의 이후` : "이전 회의가 없습니다."}{brief?.unreviewed?.length ? ` · 검수할 회의 ${brief.unreviewed.length}건` : ""}</div><div className="tm-detail-grid"><div className="tm-stack"><section className="panel tm-prep-section"><div className="card-head"><strong className="card-title">다음 회의</strong></div><div className="tm-prep-row">{upcoming ? <Link href={`/organization/meetings?meeting=${encodeURIComponent(upcoming.id)}`}>{upcoming.title}</Link> : "예정된 회의가 없습니다."}</div></section><section className="panel tm-prep-section"><div className="card-head"><strong className="card-title">확인할 결정·미결 안건</strong></div>{brief?.pending.length ? brief.pending.map((text,index) => <label className="tm-prep-row" key={`p${index}`}><input type="checkbox" checked={selected.includes(`p${index}`)} onChange={() => toggle(`p${index}`)} />{text}</label>) : <div className="empty-state">미결 안건이 없습니다.</div>}{brief?.parked?.length ? <details className="tm-prep-parked"><summary><span className="tm-nowrap">보관함 {brief.parked.length}건</span> <small className="tm-muted">안건에는 넣지 않아요. 필요하면 회의를 연 뒤 「지난 미결」에서 꺼내세요.</small></summary>{brief.parked.map(text => <div className="tm-prep-row" key={text}>{text}</div>)}</details> : null}</section><section className="panel tm-prep-section"><div className="card-head"><strong className="card-title">지난 회의에서 나온 할 일</strong></div>{brief?.followUps?.length ? <>{brief.followUps.slice(0, allFollowUps ? undefined : 15).map((task,index) => <label className="tm-prep-row" key={task.id}><input type="checkbox" checked={selected.includes(`f${index}`)} onChange={() => toggle(`f${index}`)} /><span className="tm-grow">{task.title}</span><span className="tm-muted">{followUpNote(task, members)}</span></label>)}{!allFollowUps && brief.followUps.length > 15 ? <button type="button" className="ghost-button compact" onClick={() => setAllFollowUps(true)}>외 {brief.followUps.length - 15}건 더 보기</button> : null}</> : <div className="empty-state">지난 회의에서 나온 할 일 중 남은 것이 없습니다.</div>}</section><section className="panel tm-prep-section"><div className="card-head"><strong className="card-title">진행 중</strong></div>{brief?.todos.some(task => !needsAttention(task)) ? brief.todos.filter(task => !needsAttention(task)).map(task => <div className="tm-prep-row" key={task.id}><span className="tm-grow">{task.title}</span><span className="tm-muted">{task.due_date ?? "기한 없음"}</span></div>) : <div className="empty-state">진행 중인 업무가 없습니다.</div>}</section><section className="panel tm-prep-section"><div className="card-head"><strong className="card-title">이전 회의 이후 완료</strong></div>{brief?.completed?.length ? brief.completed.map(task => <div className="tm-prep-row" key={task.id}>{task.title}</div>) : <div className="empty-state">최근 완료된 업무가 없습니다.</div>}</section>{business !== "company" ? <section className="panel tm-prep-section"><div className="card-head"><strong className="card-title">KPI</strong></div>{brief?.kpis.length ? brief.kpis.map(kpi => <div className="tm-prep-row" key={kpi.id}>{kpi.title} · {kpi.signal}</div>) : <div className="empty-state">입력된 KPI가 없습니다.</div>}</section> : null}</div><aside className="panel tm-side"><div className="tm-side-section"><h3>안건 미리보기</h3><p className="body-text" style={{ whiteSpace: "pre-wrap" }}>{agenda || "안건을 선택해 주세요."}</p></div><div className="tm-side-section"><button className="primary-button compact tm-wide-button" disabled={busy || !brief} onClick={() => void start()}>{busy ? "처리 중…" : running ? "오늘 회의 열기" : "이 안건으로 회의 열기"}</button></div></aside></div></>;
}
