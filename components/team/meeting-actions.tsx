"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest, prepareMeeting, summarizeMeeting, transcribeMeeting, type OsMember } from "@/lib/api-client";
import { defaultAgenda, lastAttendees, type Business } from "./prep-actions";
import { RecorderProgress, type RecorderSegment } from "@/components/meeting-recorder";
import { useMeetingRecording } from "@/components/meeting-recording-provider";
import { matchMeetingAssignee } from "@/lib/meeting-review";
import { hasTranscriptGap, placeTranscript } from "@/lib/meeting-transcript-inbox";
import { downloadMarkdown, meetingFileName, meetingMarkdown } from "@/lib/meeting-markdown";
import { kstMonth } from "@/lib/kpi";
import { activeRuns } from "@/lib/kpi-runs";
import type { Meeting, MeetingItem } from "@/lib/knowledge/model";
import type { OsRecord } from "@/lib/record-types";
import { wordSimilarity } from "@/lib/team/duplicates";
import { TEAM_BUSINESSES, teamBrand, teamBusiness } from "@/lib/team/business";
import { teamCommand } from "@/lib/team/client";
import { AGENDA_PICKS, applyCarriedReview, canConfirmMeeting, CARRIED_CHOICE_LABELS, carriedChoice, carriedContext, carriedItem, carriedReason, chooseCarried, confirmCarried, keepEarlierSolved, MEETING_FIELD_LABELS, meetingBackground, meetingLabel, mergeMeetingFields, openItemHistory, same, STALE_AFTER, staysOpen, todoAsWork, unfoldSame, type CarriedChoice, type MeetingField, type MeetingFields } from "@/lib/team/meeting-merge";
import { MeetingBoard, type MeetingNote } from "./meeting-board";
import { audioMinutes, CostTag, fileAsk, recordAsk, summaryAsk, useCostConfirm, useCostModels } from "@/components/cost-notice";

function kstInput(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : new Date(date.getTime() + 9 * 3600000).toISOString().slice(0, 16);
}
function kstIso(value: string) { return value ? new Date(`${value}+09:00`).toISOString() : null; }
function message(error: unknown) { return error instanceof Error ? error.message : "저장하지 못했습니다."; }
const conflicted = (error: unknown) => (error as { code?: string } | null)?.code === "VERSION_CONFLICT";
function fieldsOf(meeting: Meeting): MeetingFields {
  return { title: meeting.title, startsAt: kstInput(meeting.starts_at), content: meeting.description ?? "", agenda: meeting.metadata.agenda ?? "", summary: meeting.metadata.summary ?? "",
    items: meeting.metadata.items, visibility: meeting.metadata.visibility, attendees: meeting.attendees, brand: teamBusiness(meeting.brand ?? "")?.key ?? "", projectId: meeting.metadata.projectId ?? "" };
}
const preview = (value: unknown) => { const text = Array.isArray(value) ? value.map(item => typeof item === "string" ? item : (item as MeetingItem).text).join(" · ") : String(value ?? ""); return text.length > 300 ? `…${text.slice(-300)}` : text || "(비어 있음)"; };

// [＋ 회의 기록] (2026-12-16 요청): a meeting made here takes the same 준비 as 「회의 열기」 — the business's last open
// questions, unfinished tasks and KPI as its agenda, the last meeting's 미결 items and its attendees — and opens at 준비.
export function CreateTeamMeeting({ token, projects, meetings, members, onChanged, initialBusiness = "", previousMeetingId }: { token: string; projects: OsRecord[]; meetings: Meeting[]; members: OsMember[]; onChanged: () => Promise<void>; initialBusiness?: string; previousMeetingId?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [title, setTitle] = useState(""), [business, setBusiness] = useState(initialBusiness), [projectId, setProjectId] = useState(""), [startsAt, setStartsAt] = useState(""), [visibility, setVisibility] = useState("team");
  async function create() {
    setBusy(true); setError("");
    try {
      const key = teamBusiness(business)?.key as Business | undefined;
      // The prep brief is a help, not a condition: if it cannot be read, the meeting is still made.
      const brief = key ? await prepareMeeting(token, teamBrand(business) ?? "").catch(() => null) : null;
      const previous = previousMeetingId ?? meetings.find(meeting => meeting.id === brief?.latestMeeting?.id && meeting.status === "done" && !meeting.legacy)?.id;
      const result = await teamCommand(token, { action: "meeting.create", title: title.trim(), brand: teamBrand(business), projectId: projectId || null, previousMeetingId: previous, startsAt: kstIso(startsAt), visibility });
      if (key && brief && result.version && !result.existing) {
        const attendees = lastAttendees(meetings, key, brief.latestMeeting?.id);
        await teamCommand(token, { action: "meeting.save", id: result.id, expectedVersion: result.version, agenda: defaultAgenda(brief, key, members), ...(attendees?.length ? { attendees } : {}) });
      }
      await onChanged(); setOpen(false); router.push(`/organization/meetings?meeting=${encodeURIComponent(result.id)}`);
    } catch (cause) { setError(message(cause)); } finally { setBusy(false); }
  }
  return <><button type="button" className="primary-button compact" onClick={() => setOpen(true)}>＋ 회의 기록</button>{open ? <div className="modal-backdrop"><section className="form-modal tm-modal" role="dialog" aria-modal="true" aria-label="회의 기록 만들기"><div className="tm-modal-head"><h2>회의 기록 만들기</h2><button className="secondary-button compact" onClick={() => setOpen(false)}>닫기</button></div><div className="tm-modal-body"><label>회의 제목<input value={title} maxLength={240} onChange={event => setTitle(event.target.value)} /></label><label>사업 <span className="tm-required">필수</span><select value={business} onChange={event => setBusiness(event.target.value)}><option value="">사업 선택</option>{TEAM_BUSINESSES.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}</select></label><label>프로젝트<select value={projectId} onChange={event => setProjectId(event.target.value)}><option value="">프로젝트 없음</option>{projects.map(project => <option key={project.id} value={project.id}>{project.title}</option>)}</select></label><label>예정 일시<input type="datetime-local" value={startsAt} onChange={event => setStartsAt(event.target.value)} /></label><label>공유<select value={visibility} onChange={event => setVisibility(event.target.value)}><option value="team">팀 공유</option><option value="attendees">참석자만</option></select></label>{error ? <p role="alert" className="tm-danger-text">{error}</p> : null}</div><div className="tm-modal-actions"><button className="primary-button compact" disabled={busy || !business} onClick={() => void create()}>{busy ? "저장 중…" : "회의 만들기"}</button></div></section></div> : null}</>;
}

const NO_SEGMENTS: RecorderSegment[] = [];
export function TeamMeetingDetail({ meeting, meetings, tasks, token, userId, admin, members, projects, onChanged }: { meeting: Meeting; meetings: Meeting[]; tasks: OsRecord[]; token: string; userId?: string; admin: boolean; members: OsMember[]; projects: OsRecord[]; onChanged: () => Promise<void> }) {
  const router = useRouter(), params = useSearchParams(), tab = params.get("t") ?? "sum";
  const [title, setTitle] = useState(meeting.title), [brand, setBrand] = useState(teamBusiness(meeting.brand ?? "")?.key ?? ""), [projectId, setProjectId] = useState(meeting.metadata.projectId ?? "");
  const [startsAt, setStartsAt] = useState(kstInput(meeting.starts_at)), [agenda, setAgenda] = useState(meeting.metadata.agenda ?? "");
  const [content, setContent] = useState(meeting.description ?? ""), [summary, setSummary] = useState(meeting.metadata.summary ?? "");
  const [items, setItems] = useState<MeetingItem[]>(meeting.metadata.items), [itemKind, setItemKind] = useState<MeetingItem["kind"]>("decision"), [itemText, setItemText] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [correction, setCorrection] = useState(""), [reason, setReason] = useState("");
  // Long meetings: recorded in 5-minute segments, each transcribed and appended in order. The recorder is app-wide,
  // so the meeting keeps recording in other menus; this screen sees only its own meeting's recording.
  const shared = useMeetingRecording();
  if (!shared) throw new Error("TeamMeetingDetail must be inside MeetingRecordingProvider");
  const mine = shared.meeting?.id === meeting.id, elsewhere = shared.recorder.recording && !mine;
  const recorder = { ...shared.recorder, recording: mine && shared.recorder.recording, segments: mine ? shared.recorder.segments : NO_SEGMENTS,
    start: () => shared.start({ id: meeting.id, title: meeting.title, href: `/organization/meetings?meeting=${encodeURIComponent(meeting.id)}` }) };
  const { attach } = shared;
  useEffect(() => attach(meeting.id, text => { setContent(current => placeTranscript(current, text)); return true; }), [attach, meeting.id]);
  const [visibility, setVisibility] = useState<"team" | "attendees">(meeting.metadata.visibility), [attendees, setAttendees] = useState(meeting.attendees);
  // ai: the running (startedAt) or finished (done) AI pass; autoAi: run it once the last recorded segment is transcribed.
  const [notes, setNotes] = useState<MeetingNote[]>([]), [ai, setAi] = useState<{ startedAt: number; done?: string } | null>(null), [tick, setTick] = useState(0), [autoAi, setAutoAi] = useState(false);
  const owner = admin || meeting.owner_id === userId;
  // 단계 화면 (대표 요청 2026-11-12): a live meeting shows one step at a time; these let people step back or skip recording.
  const [noRecording, setNoRecording] = useState(false), [backToTalk, setBackToTalk] = useState(false);
  // Recording (OpenAI speech-to-text) and AI 정리 (Claude) spend company money: ask first, like the other paid buttons.
  const cost = useCostConfirm(), models = useCostModels();
  const askRecording = () => cost.confirm({ ...recordAsk(models.transcribe), ok: "동의 확인 · 녹음 시작" });
  const related = meetings.filter(item => item.id !== meeting.id && item.brand === meeting.brand && item.metadata.visibility === "team" && item.starts_at).sort((a,b) => (a.starts_at ?? "").localeCompare(b.starts_at ?? ""));
  const nextMeeting = related.find(item => item.starts_at! > (meeting.starts_at ?? ""));
  const previousMeeting = related.filter(item => item.starts_at! < (meeting.starts_at ?? "")).at(-1);
  const linkedTasks = tasks.filter(task => task.parent_id === meeting.id || task.metadata.meetingId === meeting.id);
  const earlierOpen = new Set(meetings.filter(item => item.id !== meeting.id && !item.legacy && item.brand === meeting.brand && (item.starts_at ?? "") < (meeting.starts_at ?? "~"))
    .flatMap(item => item.metadata.items.filter(entry => entry.kind === "open").map(entry => entry.text.trim())));
  // 지난 미결 판단 (2026-12-22 요청): the AI sees where each came from, an earlier 해결 and what was settled or worked on since.
  const sameBusiness = meetings.filter(item => !item.legacy && item.brand === meeting.brand);
  const forAi = () => {
    // A meeting made before carried items were marked holds them unmarked: an open item an earlier meeting of the business already had counts as carried.
    const own = items.map(item => !carriedItem(item) && item.kind === "open" && earlierOpen.has(item.text.trim()) ? { ...item, carried: true } : item);
    const history = new Map(own.filter(item => item.kind === "open").map(item => [item.id, openItemHistory(item, meeting, sameBusiness)]));
    const carried = own.filter(item => carriedItem(item) && item.kind === "open" && item.state !== "discarded").map(item => ({ id: item.id, text: item.text, context: carriedContext(history.get(item.id)!),
      // Already answered by a person (「됐음」 pressed during the meeting): not judged again, only never made anew.
      ...(item.resolutionBy === "person" ? { decided: true } : {}) }));
    return { own, history, carried, background: carried.length ? meetingBackground(meeting, sameBusiness, tasks.filter(task => task.brand === meeting.brand)) : [] };
  };
  const askAi = () => { const { carried, background } = forAi(); return cost.confirm({ ...summaryAsk(models.sonnet, content, [...carried.map(item => item.text + item.context), ...background].join("\n")), ok: "확인하고 정리" }); };
  // 검토 · 확정은 참석자 누구나 (요청 2026-12-22), as writing already was; an admin always.
  const canEdit = !meeting.legacy && meeting.status !== "done" && canConfirmMeeting(meeting, userId, admin);
  const base = `/organization/meetings?meeting=${encodeURIComponent(meeting.id)}`;
  const live = !meeting.legacy && meeting.status !== "done";
  const loadNotes = useCallback(async () => {
    try { const result = await apiRequest<{ activity: (MeetingNote & { event_type: string })[] }>(`/api/v1/team/task-comments?id=${encodeURIComponent(meeting.id)}`, { token }); setNotes(result.activity.filter(item => item.event_type === "comment").reverse()); }
    catch { setNotes([]); }
  }, [meeting.id, token]);
  // Others add notes from their own screens during the meeting: pick them up every 20 seconds.
  useEffect(() => { void loadNotes(); if (!live) return; const timer = window.setInterval(() => void loadNotes(), 20_000); return () => window.clearInterval(timer); }, [loadNotes, live]);
  // Leaving while the AI works drops its result (the summary is saved by this screen when it arrives): the browser asks first.
  useEffect(() => {
    if (!ai || ai.done) return;
    const ask = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [ai]);
  useEffect(() => { if (!ai || ai.done) return; const timer = window.setInterval(() => setTick(Date.now()), 1000); return () => window.clearInterval(timer); }, [ai]);
  useEffect(() => {
    if (!autoAi || recorder.recording || recorder.ending || recorder.segments.some(segment => segment.state === "waiting" || segment.state === "working")) return;
    setAutoAi(false);
    // A segment that failed to transcribe used to skip 자동 정리 without a word (12-21 신고): say so instead.
    if (recorder.segments.some(segment => segment.state === "failed")) setError("받아쓰기에 실패한 구간이 있어 자동 정리를 멈췄어요. 그 구간을 「다시 시도」한 뒤 「회의 끝내기 · 자동 정리」를 눌러 주세요.");
    else void extract();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per stop, after the transcripts land
  }, [autoAi, recorder.recording, recorder.ending, recorder.segments]);
  const dirty = title !== meeting.title || content !== meeting.description || agenda !== meeting.metadata.agenda || summary !== (meeting.metadata.summary ?? "") || startsAt !== kstInput(meeting.starts_at) || !same(items, meeting.metadata.items) || visibility !== meeting.metadata.visibility || JSON.stringify(attendees) !== JSON.stringify(meeting.attendees) || (teamBrand(brand) ?? "") !== (meeting.brand ?? "") || projectId !== (meeting.metadata.projectId ?? "");
  const local = (): MeetingFields => ({ title, startsAt, content, agenda, summary, items, visibility, attendees, brand, projectId });
  const payload = (values: MeetingFields, against: Meeting) => ({ title: values.title, startsAt: kstIso(values.startsAt), content: values.content, agenda: values.agenda, summary: values.summary, items: values.items,
    ...(owner && teamBrand(values.brand) !== against.brand ? { brand: teamBrand(values.brand) } : {}),
    ...(owner && values.projectId !== (against.metadata.projectId ?? "") ? { projectId: values.projectId || null } : {}),
    ...(owner && values.visibility !== against.metadata.visibility ? { visibility: values.visibility } : {}),
    ...(owner && JSON.stringify(values.attendees) !== JSON.stringify(against.attendees) ? { attendees: values.attendees } : {}),
  });
  function applyLocal(values: MeetingFields) {
    setTitle(values.title); setStartsAt(values.startsAt); setContent(values.content); setAgenda(values.agenda); setSummary(values.summary); setItems(values.items);
    setVisibility(values.visibility); setAttendees(values.attendees); setBrand(values.brand); setProjectId(values.projectId);
  }
  // 동시 저장 (2026-12-16 요청): a save that meets a newer version merges with it field by field and saves again.
  // Only a field both people changed differently waits for a choice; until then nothing is saved automatically.
  const [conflict, setConflict] = useState<{ fresh: Meeting; merged: MeetingFields; fields: MeetingField[]; choice: Partial<Record<MeetingField, "mine" | "theirs">> } | null>(null);
  async function freshMeeting() {
    const { meetings: latest } = await apiRequest<{ meetings: Meeting[] }>("/api/v1/team/meetings", { token });
    return latest.find(item => item.id === meeting.id);
  }
  /** Saves the values; returns the new version, or null while the person chooses between two changes of the same field. */
  async function saveMeeting(values: MeetingFields = local(), base: Meeting = meeting): Promise<number | null> {
    try { return (await teamCommand(token, { action: "meeting.save", id: meeting.id, expectedVersion: base.version, ...payload(values, base) })).version ?? base.version + 1; }
    catch (cause) {
      if (!conflicted(cause)) throw cause;
      const fresh = await freshMeeting();
      if (!fresh) throw cause;
      const { merged, conflicts } = mergeMeetingFields(fieldsOf(base), values, fieldsOf(fresh));
      applyLocal(merged); await onChanged();
      if (conflicts.length) { setConflict({ fresh, merged, fields: conflicts, choice: {} }); return null; }
      return (await teamCommand(token, { action: "meeting.save", id: meeting.id, expectedVersion: fresh.version, ...payload(merged, fresh) })).version ?? fresh.version + 1;
    }
  }
  /** start · finish · correct: someone else's save in between only moves the version, so it is tried once more on the latest one. */
  async function transition(action: string, version: number, extra: Record<string, unknown> = {}) {
    try { return await teamCommand(token, { action, id: meeting.id, expectedVersion: version, ...extra }); }
    catch (cause) {
      const fresh = conflicted(cause) ? await freshMeeting() : undefined;
      if (!fresh || fresh.version === version) throw cause;
      return teamCommand(token, { action, id: meeting.id, expectedVersion: fresh.version, ...extra });
    }
  }
  async function resolveConflict(take?: "mine" | "theirs") {
    if (!conflict) return;
    const theirs = fieldsOf(conflict.fresh), values = { ...conflict.merged } as MeetingFields;
    for (const field of conflict.fields) if ((take ?? conflict.choice[field] ?? "mine") === "theirs") (values as unknown as Record<string, unknown>)[field] = theirs[field];
    setBusy(true); setError(""); setConflict(null); applyLocal(values);
    try { if (await saveMeeting(values, conflict.fresh) !== null) await onChanged(); }
    catch (cause) { setError(message(cause)); } finally { setBusy(false); }
  }
  // The screen stays mounted across saves (keyed by id): fields nobody touched here follow the saved meeting,
  // so another attendee's change still shows, while text typed here is never replaced.
  const previous = useRef(meeting);
  useEffect(() => {
    const before = previous.current; previous.current = meeting;
    if (before === meeting) return;
    setTitle(value => value === before.title ? meeting.title : value);
    setContent(value => value === (before.description ?? "") ? meeting.description ?? "" : value);
    setAgenda(value => value === (before.metadata.agenda ?? "") ? meeting.metadata.agenda ?? "" : value);
    setSummary(value => value === (before.metadata.summary ?? "") ? meeting.metadata.summary ?? "" : value);
    setItems(value => same(value, before.metadata.items) ? meeting.metadata.items : value);
    setStartsAt(value => value === kstInput(before.starts_at) ? kstInput(meeting.starts_at) : value);
  }, [meeting]);
  // 자동 저장 (대표 요청 2026-11-12): notes and recorded transcripts are saved about 1.5 s after the last change.
  const [autosave, setAutosave] = useState<"" | "saving" | "saved">("");
  const autosaveRef = useRef<() => Promise<void>>(async () => {});
  autosaveRef.current = async () => {
    setAutosave("saving");
    try { const version = await saveMeeting(); if (version === null) { setAutosave(""); return; } await onChanged(); setAutosave("saved"); setError(""); }
    catch (cause) { setAutosave(""); setError(`${message(cause)} 적은 내용은 이 화면에 그대로 있고, 잠시 뒤 다시 저장해요.`); }
  };
  // A failed save (connection lost) tries again after 10 seconds; the text stays on screen meanwhile.
  useEffect(() => {
    if (!dirty || !canEdit || !brand || busy || conflict || autosave === "saving") return;
    const timer = window.setTimeout(() => void autosaveRef.current(), error ? 10_000 : 1500);
    return () => window.clearTimeout(timer);
  }, [dirty, canEdit, brand, busy, error, conflict, autosave, title, content, agenda, summary, items, startsAt, visibility, attendees, projectId]);
  async function execute(action: "meeting.save" | "meeting.start" | "meeting.finish" | "meeting.correct" | "meeting.import_legacy", extra: Record<string, unknown> = {}) {
    setBusy(true); setError("");
    try {
      if (action === "meeting.import_legacy") {
        const result = await teamCommand(token, { action, legacyId: meeting.id, brand: teamBrand(brand), ...extra });
        await onChanged(); router.push(`/organization/meetings?meeting=${encodeURIComponent(result.id)}&step=review`); return;
      }
      if (action === "meeting.save") { if (await saveMeeting() !== null) await onChanged(); return; }
      let version: number | null = meeting.version;
      if (dirty && action !== "meeting.correct") version = await saveMeeting();
      if (version === null) return;
      await transition(action, version, extra);
      await onChanged();
    } catch (cause) { setError(message(cause)); } finally { setBusy(false); }
  }
  // Moves the meeting and its page to the trash; refused while decisions or tasks still hang off it.
  async function archive() {
    if (!window.confirm(`「${meeting.title || "제목 없음"}」 회의를 삭제할까요? 휴지통으로 옮겨지고, 연결된 결정·업무가 있으면 지워지지 않습니다.`)) return;
    setBusy(true); setError("");
    try { await teamCommand(token, { action: "meeting.archive", id: meeting.id, expectedVersion: meeting.version, reason: "회의 화면에서 삭제" }); await onChanged(); router.push("/organization/meetings"); }
    catch (cause) { setError(message(cause)); } finally { setBusy(false); }
  }
  // Claude reads the notes plus the attendees' memos. The result is saved at once, so closing the
  // page loses nothing; running it again replaces earlier AI candidates nobody has reviewed yet.
  async function extract() {
    if (content.trim().length < 20) { setError("메모는 20자 이상 입력해 주세요."); return; }
    setBusy(true); setError(""); setAi({ startedAt: Date.now() }); setTick(Date.now()); setBackToTalk(false);
    try {
      const memo = notes.length ? `\n\n[참석자 메모]\n${notes.map(note => `${members.find(member => member.id === note.actor_id)?.display_name ?? "구성원"}: ${note.note}`).join("\n")}` : "";
      // 지난 미결 (2026-12-17): carried ones stay, and the AI proposes 해결 · 업무로 · 다음 회의로 for each.
      const { own, history, carried: carriedOpen, background } = forAi();
      const result = await summarizeMeeting(token, content + memo, meeting.starts_at?.slice(0, 10), teamBrand(brand) ?? undefined, carriedOpen, background);
      const reviewed = applyCarriedReview(own, result.carried ?? [], item => history.get(item.id) ?? { quiet: 0 }, name => matchMeetingAssignee(name, members) || undefined);
      const next = [...reviewed.filter(item => !(item.source === "ai" && item.state === "pending" && !carriedItem(item))),
        ...result.decisions.map((text, index) => { const detail = result.decisionDetails?.[index]; return { id: crypto.randomUUID(), kind: "decision" as const, text, state: "pending" as const, source: "ai" as const, topic: detail?.topic || undefined, brief: detail?.brief || undefined, needsOwner: detail?.needsOwner || undefined }; }),
        // A to-do nobody took on and nobody dated is a direction the meeting settled: it starts as 결정 (대표 요청 2026-10-30), marked 담당 필요 (2026-12-22).
        ...result.todos.map(todo => { const ownerId = matchMeetingAssignee(todo.assignee ?? "", members) || undefined, dueOn = todo.dueDate || undefined; return { id: crypto.randomUUID(), kind: ownerId || dueOn ? "task" as const : "decision" as const, text: todo.title, ownerId, dueOn, state: "pending" as const, source: "ai" as const, topic: todo.topic || undefined, needsOwner: ownerId || dueOn ? undefined : true }; }),
        ...result.pending.map(text => ({ id: crypto.randomUUID(), kind: "open" as const, text, state: "pending" as const, source: "ai" as const })),
      ];
      setSummary(result.summary); setItems(next);
      if (await saveMeeting({ ...local(), summary: result.summary, items: next }) !== null) await onChanged();
      const left = reviewed.filter(item => carriedItem(item) && item.kind === "open" && item.state !== "discarded"), solved = left.filter(item => !staysOpen(item.resolution)).length, parked = left.filter(item => carriedChoice(item) === "parked").length;
      setAi({ startedAt: 0, done: `정리 완료 · 결정 ${result.decisions.length} · 업무 ${result.todos.length} · 미결 ${result.pending.length} 후보를 저장했습니다.${carriedOpen.length ? ` 지난 미결 ${carriedOpen.length}건${left.length < carriedOpen.length ? `을 비슷한 것끼리 ${left.length}건으로 묶었고, 그` : ""} 중 ${solved}건은 해결·업무로, ${parked}건은 보관함으로 제안했어요(확정할 때 반영).` : ""}` });
    } catch (cause) { setAi(null); setError(`${message(cause)} 회의 메모는 「변경 저장」으로 보관할 수 있습니다.`); } finally { setBusy(false); }
  }
  async function startMeeting() {
    if (meeting.starts_at && Date.parse(meeting.starts_at) > Date.now() && !window.confirm("예정 시각보다 일찍 회의를 시작할까요?")) return;
    const record = await askRecording();
    await execute("meeting.start");
    if (record && !recorder.recording) void recorder.start();
  }
  async function stopRecording() { const run = await askAi(); recorder.stop(); if (run) setAutoAi(true); }
  // Ends the meeting and opens review. A meeting that was never started (notes recorded straight away) is started first.
  async function finishMeeting() {
    setBusy(true); setError("");
    try {
      let version: number | null = meeting.version;
      if (dirty) version = await saveMeeting();
      if (version === null) return;
      if (meeting.status === "planned") version = (await transition("meeting.start", version)).version ?? version + 1;
      await transition("meeting.finish", version);
      await onChanged(); router.push(`${base}&step=review`);
    } catch (cause) { setError(message(cause)); } finally { setBusy(false); }
  }
  async function shareTelegram(me = false) {
    if (!me && !window.confirm("이 회의 정리를 사업별 텔레그램 방에 올릴까요?")) return;
    setBusy(true); setError("");
    try { const result = await teamCommand(token, { action: "meeting.share", id: meeting.id, ...(me ? { to: "me" } : {}) }) as { sent?: number }; window.alert(me ? "내 텔레그램으로 보냈어요. OS 봇과의 1:1 대화에서 확인해 주세요." : `텔레그램 방 ${result.sent ?? 0}곳에 올렸어요.`); }
    catch (cause) { setError(message(cause)); } finally { setBusy(false); }
  }
  async function carry(text: string) {
    const next = [...items, { id: crypto.randomUUID(), kind: "open" as const, text, state: "pending" as const, source: "manual" as const }];
    setItems(next);
    if (await saveMeeting({ ...local(), items: next }) !== null) await onChanged();
  }
  // 보관함 (2026-12-22 요청): 「안건으로 꺼내기」 puts the 미결 on this meeting and its 안건; 「닫기」 keeps it here only as closed.
  async function take(list: MeetingItem[], close = false) {
    const added = list.slice(0, Math.max(0, 100 - items.length)).map(item => ({ ...item, id: crypto.randomUUID(), carried: true, ...(close
      ? { state: "discarded" as const, resolution: "resolved" as const, resolutionBy: "person" as const, resolutionNote: "보관함에서 닫음" }
      : { state: "pending" as const, resolution: undefined, resolutionBy: undefined, aiResolution: undefined, resolutionNote: undefined }) }))
      .map(item => todoAsWork(item, name => matchMeetingAssignee(name, members) || undefined));
    const next = [...items, ...added], lines = close ? agenda : [agenda.trimEnd(), ...added.map(item => `- 지난 미결: ${item.text}`).filter(line => !agenda.includes(line))].filter(Boolean).join("\n");
    setItems(next); setAgenda(lines);
    if (await saveMeeting({ ...local(), items: next, agenda: lines }) !== null) await onChanged();
  }
  /** 됐음 · 업무 · 다음 during the meeting: a person's answer, saved with the next autosave and left alone by 자동 정리. */
  const choose = (id: string, choice?: CarriedChoice) => setItems(current => current.map(item => item.id === id ? chooseCarried(item, choice) : item));
  async function fileTranscript(file: File | undefined) {
    if (!file) return;
    if (!await cost.confirm({ ...fileAsk(models.transcribe, await audioMinutes(file)), ok: "확인하고 받아쓰기" })) return;
    setBusy(true); setError("");
    try { const result = await transcribeMeeting(token, file); setContent(current => [current, result.transcript].filter(Boolean).join("\n\n")); }
    catch (cause) { setError(message(cause)); } finally { setBusy(false); }
  }
  // The step bar marks the next thing to do; the header offers exactly that one action.
  // Only this meeting's own AI pass (it always writes a summary) counts as 자동 정리: items carried over — even unmarked ones of
  // meetings made before carried items were marked — never put a ✓ there (2026-12-17 요청). A meeting sent to review without it shows 자동 정리 필요.
  const hasAi = Boolean(summary.trim());
  const step = meeting.status === "done" ? 4 : hasAi ? 3 : meeting.status === "review" ? 2 : content.trim().length >= 20 && !recorder.recording ? 2 : recorder.recording || meeting.status === "active" ? 1 : 0;
  const primary = recorder.recording ? <><button type="button" className="primary-button compact" onClick={() => void stopRecording()}>■ 녹음 종료 · 자동 정리</button><CostTag kind="paid" /></>
    : hasAi ? <button type="button" className="primary-button compact" disabled={busy} onClick={() => void finishMeeting()}>회의 종료 · 검토로</button>
    : content.trim().length >= 20 ? <><button type="button" className="primary-button compact" disabled={busy} onClick={() => void askAi().then(ok => { if (ok) void extract(); })}>회의 자동 정리</button><CostTag kind="paid" /></>
    : meeting.status === "planned" ? <><button type="button" className="primary-button compact" disabled={busy || elsewhere} onClick={() => void startMeeting()}>회의 시작 · 녹음</button><CostTag kind="paid" /></>
    : <><button type="button" className="primary-button compact" disabled={busy || elsewhere} onClick={() => void askRecording().then(ok => { if (ok) void recorder.start(); })}>● 녹음 시작</button><CostTag kind="paid" /></>;
  // 「회의 시작」 from the list opens here with record=1: ask once (paid speech-to-text) and start recording.
  const autoRecord = params.get("record") === "1";
  useEffect(() => {
    if (!autoRecord) return;
    router.replace(base);
    if (canEdit && !recorder.recording && !elsewhere) void askRecording().then(ok => { if (ok) void recorder.start(); });
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once per arrival with record=1
  }, [autoRecord]);
  // Nothing written, recorded or extracted yet: a meeting opened by mistake can be deleted from step 1 (대표 2026-11-23).
  const empty = !content.trim() && !summary.trim() && !items.length && !recorder.recording && !recorder.segments.length;
  const wizardOn = canEdit && (meeting.status === "planned" || meeting.status === "active");
  const nameOf = (id: string) => members.find(member => member.id === id)?.display_name ?? "구성원";
  const thinking = Boolean(ai && !ai.done) || autoAi;
  const wstep = (hasAi || thinking) && !backToTalk ? 3 : recorder.recording || recorder.segments.length > 0 || content.trim() || noRecording || backToTalk ? 2 : 1;
  // A 지난 미결 counts as what it will become: 업무로 is a task, 해결 and 보관함 are none of the three.
  const counted = (kind: MeetingItem["kind"]) => items.filter(item => { if (item.state === "discarded") return false; const choice = item.kind === "open" ? carriedChoice(item) : "next"; return (choice === "next" ? item.kind : choice) === kind; });
  const saveNote = autosave === "saving" ? <span className="tm-muted">자동 저장 중…</span> : dirty ? <span className="tm-warning-text">{brand ? "잠시 뒤 자동으로 저장돼요" : "사업을 고르면 자동으로 저장돼요"}</span> : <span className="tm-muted">저장됨</span>;
  async function startWithRecording() {
    if (meeting.status === "planned") return startMeeting();
    if (await askRecording()) void recorder.start();
  }
  async function startWithoutRecording() {
    if (meeting.status === "planned") await execute("meeting.start");
    setNoRecording(true);
  }
  async function endMeeting() {
    if (recorder.recording) return stopRecording();
    if (await askAi()) void extract();
  }
  const board = <MeetingBoard meeting={meeting} previous={previousMeeting} items={items} sameBusiness={sameBusiness} tasks={tasks} members={members} token={token} canEdit={canEdit} notes={notes} onNotesChanged={loadNotes} onCarry={carry} onTake={take} onChoose={wizardOn ? choose : undefined} onChanged={onChanged} />;
  const more = <details className="tm-more"><summary>회의 정보 바꾸기 · 내려받기 · 삭제</summary><div className="tm-stack">
    <label className="tm-stack">제목<input value={title} onChange={event => setTitle(event.target.value)} maxLength={240} /></label>
    <div className="tm-row"><label>사업 <select value={brand} onChange={event => setBrand(event.target.value)}><option value="">사업 미지정</option>{TEAM_BUSINESSES.map(item => <option value={item.key} key={item.key}>{item.label}</option>)}</select></label><label>프로젝트 <select value={projectId} onChange={event => setProjectId(event.target.value)}><option value="">프로젝트 없음</option>{projects.map(project => <option key={project.id} value={project.id}>{project.title}</option>)}</select></label><label>예정 일시 <input type="datetime-local" value={startsAt} onChange={event => setStartsAt(event.target.value)} /></label></div>
    <label>공유 <select value={visibility} onChange={event => setVisibility(event.target.value as "team" | "attendees")}><option value="team">팀 공유</option><option value="attendees">참석자만</option></select></label>
    <label>녹음 파일 받아쓰기 <input type="file" accept="audio/*" onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void fileTranscript(file); }} /> <CostTag kind="paid" /></label>
    <div className="tm-row"><select aria-label="항목 종류" value={itemKind} onChange={event => setItemKind(event.target.value as MeetingItem["kind"])}><option value="decision">결정</option><option value="task">업무</option><option value="open">미결</option></select><input aria-label="항목 내용" placeholder="결정·업무·미결을 직접 적기" value={itemText} onChange={event => setItemText(event.target.value)} /><button className="secondary-button compact" disabled={!itemText.trim()} onClick={() => { setItems(current => [...current, { id: crypto.randomUUID(), kind: itemKind, text: itemText.trim(), state: "pending", source: "manual" }]); setItemText(""); }}>항목 추가</button></div>
    <div className="tm-row"><button type="button" className="secondary-button compact" onClick={() => downloadMarkdown(meetingFileName(title, meeting.starts_at), meetingMarkdown({ title, startsAt: meeting.starts_at, business: teamBusiness(brand)?.label, attendees, agenda, summary, transcript: content, items, nameOf }))}>MD로 내려받기</button>{owner ? <button type="button" className="secondary-button compact" disabled={busy} onClick={() => void archive()}>회의 삭제</button> : null}</div>
  </div></details>;
  const people = <div className="tm-stack"><span className="tm-wizard-label">참석자 {attendees.length}명</span><div className="tm-row">{attendees.map(id => <span className="tm-person" key={id}>{nameOf(id)}</span>)}</div>
    {owner ? <details><summary>참석자 바꾸기</summary><div className="tm-people-pick">{members.map(member => <label key={member.id}><input type="checkbox" checked={attendees.includes(member.id)} disabled={member.id === meeting.owner_id} onChange={event => setAttendees(current => event.target.checked ? [...current, member.id] : current.filter(id => id !== member.id))} />{member.display_name}</label>)}</div></details> : null}</div>;
  const panel = wstep === 1 ? <section className="panel panel-pad tm-wizard-panel" aria-label="1단계 준비">
      <h3>오늘 안건과 참석자를 확인하세요</h3>
      {!brand ? <label className="tm-stack">사업 <span className="tm-required">필수</span><select value={brand} onChange={event => setBrand(event.target.value)}><option value="">사업 선택</option>{TEAM_BUSINESSES.map(item => <option value={item.key} key={item.key}>{item.label}</option>)}</select></label> : null}
      <label className="tm-stack"><span className="tm-wizard-label">안건 <small className="tm-muted">다룰 만한 지난 미결 몇 건과 안 끝난 할 일 · KPI가 미리 들어 있어요. 고쳐도 돼요.</small></span><textarea className="field is-prose" value={agenda} onChange={event => setAgenda(event.target.value)} rows={8} /></label>
      {people}
      <div className="tm-wizard-cta"><button type="button" className="primary-button" disabled={busy || elsewhere || !brand} onClick={() => void startWithRecording()}>● 녹음하며 회의 시작</button><CostTag kind="paid" /><button type="button" className="tm-link-button" disabled={busy || !brand} onClick={() => void startWithoutRecording()}>녹음 없이 메모로 진행</button></div>
      <p className="tm-muted">참석자에게 녹음한다고 알린 뒤 누르세요.</p>
      {owner && empty ? <p className="tm-muted">잘못 열었으면 <button type="button" className="tm-link-button" disabled={busy} onClick={() => void archive()}>이 회의 지우기</button></p> : null}
    </section>
    : wstep === 2 ? <section className="panel panel-pad tm-wizard-panel" aria-label="2단계 회의">
      <h3>{recorder.recording ? "녹음 중이에요. 회의를 진행하세요" : "회의를 진행하세요"}</h3>
      {!recorder.recording && !recorder.segments.length && !content.trim() ? <button type="button" className="tm-link-button" onClick={() => { setNoRecording(false); setBackToTalk(false); }}>← 준비로 돌아가기</button> : null}
      {recorder.recording ? <p className="tm-rec-live">● 녹음 중 · 5분마다 글로 받아써서 아래 메모에 붙어요. 탭을 닫거나 새로고침하지 마세요.</p>
        : <div className="tm-row"><span className="tm-muted">지금은 녹음하지 않아요.</span><button type="button" className="secondary-button compact" disabled={busy || elsewhere} onClick={() => void askRecording().then(ok => { if (ok) void recorder.start(); })}>● 녹음 시작</button><CostTag kind="paid" /></div>}
      {!recorder.recording && !recorder.segments.some(segment => segment.state === "waiting" || segment.state === "working") && content.trim().length >= 20 && !hasAi && !thinking && !noRecording
        ? <div className="os-callout" data-tone="warn" role="status"><strong>자동 정리가 아직 안 됐어요</strong> 회의 메모는 저장돼 있어요. 회의가 끝났으면 아래 「회의 끝내기 · 자동 정리」를 눌러 주세요.</div> : null}
      <RecorderProgress recorder={recorder} />{recorder.error ? <div className="os-callout" data-tone="danger" role="alert">{recorder.error}</div> : null}
      <label className="tm-stack"><span className="tm-wizard-label">회의 메모</span><textarea className="field is-prose" value={content} onChange={event => setContent(event.target.value)} rows={12} placeholder="직접 적어도 되고, 녹음하면 받아쓴 글이 여기에 붙어요." /></label>
      <div className="tm-row">{saveNote}</div>
      <details><summary>오늘 안건 보기</summary><textarea className="field is-prose" aria-label="안건" value={agenda} onChange={event => setAgenda(event.target.value)} rows={6} /></details>
      <div className="tm-wizard-cta"><button type="button" className="primary-button" disabled={busy || (!recorder.recording && content.trim().length < 20)} onClick={() => void endMeeting()}>{recorder.recording ? "■ 회의 끝내기 · 자동 정리" : hasAi ? "다시 자동 정리" : "회의 끝내기 · 자동 정리"}</button><CostTag kind="paid" />{hasAi ? <button type="button" className="tm-link-button" onClick={() => setBackToTalk(false)}>정리 결과로 가기 →</button> : null}</div>
      {!recorder.recording && content.trim().length < 20 ? <p className="tm-muted">메모가 20자 이상 있어야 정리할 수 있어요. 정리할 내용이 없으면 <button type="button" className="tm-link-button" disabled={busy} onClick={() => { if (window.confirm("자동 정리 없이 회의를 끝낼까요?")) void finishMeeting(); }}>정리 없이 회의 끝내기</button></p> : null}
    </section>
    : <section className="panel panel-pad tm-wizard-panel" aria-label="3단계 정리 확인">
      {thinking ? <><h3>AI가 회의를 정리하고 있어요</h3><p className="tm-ai-status" role="status">{autoAi ? "마지막 녹음 구간을 글로 바꾸는 중… 끝나면 정리가 바로 시작돼요" : `정리하는 중… ${Math.max(0, Math.round((tick - (ai?.startedAt ?? tick)) / 1000))}초 · 보통 1~2분 걸려요. 이 화면을 그대로 두세요.`}</p></>
        : <><h3>AI 정리를 확인하세요</h3>
        <label className="tm-stack"><span className="tm-wizard-label">요약 <small className="tm-muted">틀린 곳은 바로 고쳐도 돼요.</small></span><textarea className="field is-prose" value={summary} onChange={event => setSummary(event.target.value)} rows={6} /></label>
        <div className="tm-wizard-counts">{(["decision", "task", "open"] as const).map(kind => <div key={kind}><b>{kind === "decision" ? "결정" : kind === "task" ? "업무" : "미결"} {counted(kind).length}</b><ul>{counted(kind).slice(0, 5).map(item => <li key={item.id}>{item.text}</li>)}</ul></div>)}</div>
        <div className="tm-row">{saveNote}</div>
        <div className="tm-wizard-cta"><button type="button" className="primary-button" disabled={busy} onClick={() => void finishMeeting()}>다음: 검토 · 확정 →</button><button type="button" className="tm-link-button" onClick={() => setBackToTalk(true)}>← 메모 더 쓰기</button></div></>}
    </section>;
  const wizard = <><Link className="tm-back" href="/organization/meetings">← 회의 기록</Link>
    <div className="tm-detail-head"><div className="tm-grow"><h2 className="tm-detail-title">{meeting.title}</h2><div className="tm-meeting-meta"><span>{meeting.starts_at ? new Date(meeting.starts_at).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" }) : "일정 미정"}</span><span>{teamBusiness(meeting.brand ?? "")?.label ?? "사업 미지정"}</span><span>참석 {meeting.attendees.length}명</span></div></div></div>
    <div className="tm-stepper" aria-label="회의 진행 단계">{["준비", "회의 · 녹음", "정리 확인", "검토 · 확정"].map((label, index) => <span className="tm-step" data-state={index + 1 < wstep ? "done" : index + 1 === wstep ? "now" : "next"} key={label}><span className="tm-step-no">{index + 1 < wstep ? "✓" : index + 1}</span>{label}</span>)}</div>
    {error ? <div className="os-callout" data-tone="danger" role="alert">{error}</div> : null}{conflict ? <div className="os-callout" data-tone="warn" role="alert"><div className="tm-stack"><strong>다른 사람이 같은 곳을 먼저 고쳤어요. 어느 내용으로 저장할까요?</strong><small>다른 곳에서 고친 내용은 이미 합쳐 두었어요.</small>{conflict.fields.map(field => <fieldset key={field} className="tm-conflict-field"><legend>{MEETING_FIELD_LABELS[field]}</legend>{(["mine", "theirs"] as const).map(side => <label key={side}><input type="radio" name={`conflict-${field}`} checked={(conflict.choice[field] ?? "mine") === side} onChange={() => setConflict(current => current && { ...current, choice: { ...current.choice, [field]: side } })} />{side === "mine" ? "내 내용" : "다른 사람 내용"}<small className="tm-muted">{preview(side === "mine" ? conflict.merged[field] : fieldsOf(conflict.fresh)[field])}</small></label>)}</fieldset>)}<div className="tm-row"><button type="button" className="primary-button compact" disabled={busy} onClick={() => void resolveConflict()}>고른 내용으로 저장</button><button type="button" className="secondary-button compact" disabled={busy} onClick={() => void resolveConflict("theirs")}>다른 사람 내용 모두 받기</button></div></div></div> : null}
    {elsewhere ? <div className="os-callout" role="status">다른 회의 「{shared.meeting?.title}」를 녹음 중이에요. 그 녹음을 끝내면 여기서 녹음할 수 있어요.</div> : null}
    {hasTranscriptGap(content) ? <div className="os-callout" data-tone="warn" role="alert">글로 받아쓰지 못한 녹음 구간이 있어요. 메모의 「구간 받아쓰기 실패」 자리에 그 내용을 적거나, 이 탭이 열려 있는 동안 「다시 시도」를 눌러 주세요.</div> : null}
    <div className="tm-detail-grid" data-solo={wstep === 3 ? "true" : undefined}><div className="tm-stack">{panel}{more}</div>{wstep < 3 ? board : null}</div>
    {cost.element}</>;
  if (wizardOn) return wizard;
  const selectedItems = items.filter(item => item.state !== "discarded" && item.kind === (tab === "dec" ? "decision" : tab === "task" ? "task" : "open"));
  return <><Link className="tm-back" href="/organization/meetings">← 회의 기록</Link><div className="tm-detail-head"><div className="tm-grow"><h2 className="tm-detail-title">{meeting.title}</h2><div className="tm-meeting-meta"><span>{meeting.starts_at ? new Date(meeting.starts_at).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" }) : "일정 미정"}</span><span>{meeting.legacy ? "이전 기록" : meeting.status === "review" ? "검토 필요" : meeting.status === "done" ? "확정" : meeting.status === "active" ? "진행 중" : "예정"}</span><span>{teamBusiness(meeting.brand ?? "")?.label ?? "사업 미지정"}</span><span>참석 {meeting.attendees.length}명</span></div></div><div className="tm-row"><button type="button" className="secondary-button compact" onClick={() => downloadMarkdown(meetingFileName(title, meeting.starts_at), meetingMarkdown({ title, startsAt: meeting.starts_at, business: teamBusiness(brand)?.label, attendees, agenda, summary, transcript: content, items, nameOf: id => members.find(member => member.id === id)?.display_name ?? "구성원" }))}>MD로 내려받기</button>{meeting.legacy && meeting.status === "review" && owner ? <button className="primary-button compact" disabled={busy || !brand} onClick={() => void execute("meeting.import_legacy")}>새 기록으로 옮겨 검토</button> : null}{meeting.status === "review" && canEdit ? <Link className={hasAi ? "primary-button compact" : "secondary-button compact"} href={`${base}&step=review`}>검토하고 확정하기</Link> : null}{meeting.status === "review" && !meeting.legacy && !canEdit ? <span className="tm-muted">참석자나 관리자가 확정할 수 있어요</span> : null}{meeting.status === "done" && !meeting.legacy && owner ? <><button type="button" className="secondary-button compact" disabled={busy} onClick={() => void shareTelegram(true)}>내 텔레그램으로 먼저 보기</button><button type="button" className="secondary-button compact" disabled={busy} onClick={() => void shareTelegram()}>텔레그램에 올리기</button></> : null}{canEdit && (meeting.status === "planned" || meeting.status === "active") ? primary : null}{owner ? <button type="button" className="secondary-button compact" disabled={busy} onClick={() => void archive()}>삭제</button> : null}</div></div>
    {error ? <div className="os-callout" data-tone="danger" role="alert">{error}</div> : null}{conflict ? <div className="os-callout" data-tone="warn" role="alert"><div className="tm-stack"><strong>다른 사람이 같은 곳을 먼저 고쳤어요. 어느 내용으로 저장할까요?</strong><small>다른 곳에서 고친 내용은 이미 합쳐 두었어요.</small>{conflict.fields.map(field => <fieldset key={field} className="tm-conflict-field"><legend>{MEETING_FIELD_LABELS[field]}</legend>{(["mine", "theirs"] as const).map(side => <label key={side}><input type="radio" name={`conflict-${field}`} checked={(conflict.choice[field] ?? "mine") === side} onChange={() => setConflict(current => current && { ...current, choice: { ...current.choice, [field]: side } })} />{side === "mine" ? "내 내용" : "다른 사람 내용"}<small className="tm-muted">{preview(side === "mine" ? conflict.merged[field] : fieldsOf(conflict.fresh)[field])}</small></label>)}</fieldset>)}<div className="tm-row"><button type="button" className="primary-button compact" disabled={busy} onClick={() => void resolveConflict()}>고른 내용으로 저장</button><button type="button" className="secondary-button compact" disabled={busy} onClick={() => void resolveConflict("theirs")}>다른 사람 내용 모두 받기</button></div></div></div> : null}
    {elsewhere ? <div className="os-callout" role="status">다른 회의 「{shared.meeting?.title}」를 녹음 중이에요. 그 녹음을 끝내면 여기서 녹음할 수 있어요.</div> : null}
    {!meeting.legacy ? <div className="tm-steps" aria-label="회의 진행 단계">{["준비", "회의·녹음", "자동 정리", "검토", "확정"].map((label, index) => <span key={label} data-state={index < step ? "done" : index === step ? "now" : undefined}>{index < step ? "✓" : index + 1} {label}</span>)}</div> : null}
    {meeting.status === "review" && !meeting.legacy && !hasAi && !ai && !autoAi ? <div className="os-callout" data-tone="warn" role="status"><div className="tm-row"><strong>자동 정리 필요</strong><span>회의 메모는 있지만 요약·결정·업무가 아직 없어요.</span>{canEdit ? <><button type="button" className="primary-button compact" disabled={busy || content.trim().length < 20} onClick={() => void askAi().then(ok => { if (ok) void extract(); })}>회의 자동 정리</button><CostTag kind="paid" /></> : <span className="tm-muted">참석자나 관리자가 정리할 수 있어요.</span>}</div></div> : null}
    {ai ? <p className="tm-ai-status" data-done={ai.done ? "true" : undefined} role="status">{ai.done ? `${ai.done}${canEdit ? ` 다음은 「${meeting.status === "review" ? "검토하고 확정하기" : "회의 종료 · 검토로"}」입니다.` : ""}` : `회의를 자동으로 정리하는 중… ${Math.max(0, Math.round((tick - ai.startedAt) / 1000))}초 · 보통 1~2분 걸립니다`}</p>
      : autoAi ? <p className="tm-ai-status" role="status">마지막 녹음 구간을 글로 바꾸는 중… 끝나면 자동 정리가 바로 시작됩니다</p> : null}
    {meeting.status === "done" || meeting.status === "review" ? <nav className="workspace-tabs" aria-label="회의 내용">{[["sum", "정리"], ["dec", "결정"], ["task", "업무"], ["open", "미결"], ["raw", "원문"]].map(([key, label]) => <Link key={key} aria-current={tab === key ? "page" : undefined} href={key === "sum" ? base : `${base}&t=${key}`}>{label}</Link>)}</nav> : null}
    <div className="tm-detail-grid"><section className="panel panel-pad"><h3 className="card-title">{meeting.status === "planned" || meeting.status === "active" ? "회의 기록" : tab === "raw" ? "회의 원문" : tab === "sum" ? "회의 정리" : tab === "open" ? "미결" : tab === "dec" ? "결정" : "후속 업무"}</h3>
      {canEdit ? <div className="tm-stack"><label className="tm-stack">제목<input value={title} onChange={event => setTitle(event.target.value)} maxLength={240} /></label><div className="tm-row"><label>사업 <select value={brand} onChange={event => setBrand(event.target.value)}><option value="">사업 미지정</option>{TEAM_BUSINESSES.map(item => <option value={item.key} key={item.key}>{item.label}</option>)}</select></label><label>프로젝트 <select value={projectId} onChange={event => setProjectId(event.target.value)}><option value="">프로젝트 없음</option>{projects.map(project => <option key={project.id} value={project.id}>{project.title}</option>)}</select></label><label>예정 일시 <input type="datetime-local" value={startsAt} onChange={event => setStartsAt(event.target.value)} /></label></div><label className="tm-stack">안건<textarea className="field is-prose" value={agenda} onChange={event => setAgenda(event.target.value)} rows={4} /></label><label className="tm-stack">회의 메모<textarea className="field is-prose" value={content} onChange={event => setContent(event.target.value)} rows={9} /></label><div className="tm-row"><button type="button" className="secondary-button compact" disabled={busy} aria-pressed={recorder.recording} onClick={() => recorder.recording ? recorder.stop() : void askRecording().then(ok => { if (ok) void recorder.start(); })}>{recorder.recording ? "■ 녹음 종료" : "● 녹음 시작"}</button><CostTag kind="paid" /><label>녹음 파일 받아쓰기 <input type="file" accept="audio/*" onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void fileTranscript(file); }} /></label><CostTag kind="paid" /><button className="secondary-button compact" disabled={busy || content.trim().length < 20} onClick={() => void askAi().then(ok => { if (ok) void extract(); })}>{busy && ai && !ai.done ? "자동 정리 중…" : hasAi ? "자동 정리 다시 하기" : "자동 정리"}</button><CostTag kind="paid" /></div><RecorderProgress recorder={recorder} />{recorder.error ? <div className="os-callout" data-tone="danger" role="alert">{recorder.error}</div> : null}<label className="tm-stack">정리<textarea className="field is-prose" value={summary} onChange={event => setSummary(event.target.value)} rows={5} /></label><label>공유 <select value={visibility} onChange={event => setVisibility(event.target.value as "team" | "attendees")}><option value="team">팀 공유</option><option value="attendees">참석자만</option></select></label>{owner ? <fieldset><legend>참석자</legend><div className="tm-people-pick">{members.map(member => <label key={member.id}><input type="checkbox" checked={attendees.includes(member.id)} disabled={member.id === meeting.owner_id} onChange={event => setAttendees(current => event.target.checked ? [...current, member.id] : current.filter(id => id !== member.id))} />{member.display_name}</label>)}</div></fieldset> : null}<div className="tm-row"><button className="primary-button compact" disabled={busy || !dirty || !brand} onClick={() => void execute("meeting.save")}>변경 저장</button>{autosave === "saving" ? <span className="tm-muted">자동 저장 중…</span> : dirty ? <span className="tm-warning-text">{brand ? "잠시 뒤 자동으로 저장돼요" : "사업을 고르면 자동으로 저장돼요"}</span> : <span className="tm-muted">저장됨</span>}</div><h3>결정·업무·미결 후보</h3>{items.map(item => <div className="tm-review-item" data-kind={item.kind} key={item.id}><span>{item.kind === "decision" ? "결정" : item.kind === "task" ? "업무" : "미결"} · {item.state === "pending" ? "검토 대기" : item.state === "discarded" ? "제외" : "채택"}</span><p>{item.text}</p></div>)}<div className="tm-row"><select aria-label="항목 종류" value={itemKind} onChange={event => setItemKind(event.target.value as MeetingItem["kind"])}><option value="decision">결정</option><option value="task">업무</option><option value="open">미결</option></select><input aria-label="항목 내용" value={itemText} onChange={event => setItemText(event.target.value)} /><button className="secondary-button compact" disabled={!itemText.trim()} onClick={() => { setItems(current => [...current, { id: crypto.randomUUID(), kind: itemKind, text: itemText.trim(), state: "pending", source: "manual" }]); setItemText(""); }}>항목 추가</button></div></div>
      : tab === "sum" ? <div className="tm-stack"><p className="body-text" style={{ whiteSpace: "pre-wrap" }}>{meeting.metadata.summary || "정리가 없습니다."}</p>{meeting.metadata.corrections?.map((item, index) => <div className="tm-block" key={index}><strong>정정 기록</strong><p>{item.text}</p><small>{item.reason}</small></div>)}{meeting.status === "done" && owner && !meeting.legacy ? <div className="tm-stack"><label>정정 내용<textarea className="field is-prose" value={correction} onChange={event => setCorrection(event.target.value)} /></label><label>정정 사유<input value={reason} onChange={event => setReason(event.target.value)} /></label><button className="secondary-button compact" disabled={busy || !correction.trim() || !reason.trim()} onClick={() => void execute("meeting.correct", { content: correction, reason })}>정정 기록 추가</button></div> : null}</div> : tab === "raw" ? <div className="tm-stack"><p className="body-text" style={{ whiteSpace: "pre-wrap" }}>{meeting.description || "원문이 없습니다."}</p><small className="tm-muted">받아쓰기 완료 · 녹음 파일은 받아쓴 뒤 바로 지움</small></div> : selectedItems.length ? <ul className="tm-bullets">{selectedItems.map(item => <li key={item.id}>{item.text}{meeting.status === "done" && item.kind === "open" && carriedChoice(item) === "parked" ? <small className="tm-muted"> · 보관함</small> : null}</li>)}</ul> : <p className="tm-muted">등록된 항목이 없습니다.</p>}
    </section><div className="tm-stack">{live ? <MeetingBoard meeting={meeting} previous={previousMeeting} items={items} sameBusiness={sameBusiness} tasks={tasks} members={members} token={token} canEdit={canEdit} notes={notes} onNotesChanged={loadNotes} onCarry={carry} onTake={take} onChanged={onChanged} /> : null}<aside className="panel tm-side"><div className="tm-side-section"><h3>회의 정보</h3><dl className="os-kv"><dt>공유</dt><dd>{meeting.metadata.visibility === "team" ? "팀 공유" : "참석자만"}</dd><dt>작성자</dt><dd>{members.find(member => member.id === meeting.owner_id)?.display_name ?? "구성원"}</dd><dt>상태</dt><dd>{meeting.status === "done" ? "확정" : meeting.status === "review" ? "검토 필요" : meeting.status === "active" ? "진행 중" : "예정"}</dd>{meeting.status === "done" && meeting.metadata.reviewedBy ? <><dt>확정한 사람</dt><dd>{members.find(member => member.id === meeting.metadata.reviewedBy)?.display_name ?? "구성원"}{meeting.metadata.reviewedAt ? ` · ${new Date(meeting.metadata.reviewedAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}` : ""}</dd></> : null}</dl></div><div className="tm-side-section"><h3>안건</h3><p className="body-text">{meeting.metadata.agenda || "안건이 없습니다."}</p></div><div className="tm-side-section"><h3>이어지는 회의</h3>{previousMeeting ? <p><Link href={`/organization/meetings?meeting=${encodeURIComponent(previousMeeting.id)}`}>이전 · {previousMeeting.title}</Link></p> : null}{nextMeeting ? <p><Link href={`/organization/meetings?meeting=${encodeURIComponent(nextMeeting.id)}`}>다음 · {nextMeeting.title}</Link></p> : meeting.status === "done" && !meeting.legacy ? <CreateTeamMeeting token={token} projects={projects} meetings={meetings} members={members} onChanged={onChanged} initialBusiness={teamBusiness(meeting.brand ?? "")?.key ?? ""} previousMeetingId={meeting.id} /> : null}</div><div className="tm-side-section"><h3>후속 업무 {linkedTasks.length}건</h3>{linkedTasks.length ? <><div className="tm-progress" aria-label="후속 업무 상태 분포">{["done", "review", "active", "blocked", "todo"].map(status => { const count = linkedTasks.filter(task => status === "todo" ? ["todo", "planned", "backlog"].includes(task.status) : status === "active" ? ["active", "doing"].includes(task.status) : task.status === status).length; return count ? <i key={status} data-status={status} style={{ width: `${count / linkedTasks.length * 100}%` }} /> : null; })}</div><p className="tm-muted">완료 {linkedTasks.filter(task => task.status === "done").length} · 막힘 {linkedTasks.filter(task => task.status === "blocked").length}</p>{linkedTasks.slice(0, 5).map(task => <p key={task.id}><Link href={`/organization/tasks?task=${encodeURIComponent(task.id)}`}>{task.title}</Link></p>)}</> : <p className="tm-muted">연결된 업무가 없습니다.</p>}</div></aside></div></div>
    {cost.element}
  </>;
}

export function TeamMeetingReview({ meeting, meetings, token, userId, admin, members, tasks, onChanged }: { meeting: Meeting; meetings: Meeting[]; token: string; userId?: string; admin: boolean; members: OsMember[]; tasks: OsRecord[]; onChanged: () => Promise<void> }) {
  const router = useRouter();
  // 지난 미결 (2026-12-22 요청): where each came from, how many meetings passed without a word about it, and an earlier 해결.
  const [earlier] = useState(() => meetings.filter(item => !item.legacy && item.brand === meeting.brand));
  const [histories] = useState(() => new Map(meeting.metadata.items.filter(item => item.kind === "open").map(item => [item.id, openItemHistory(item, meeting, earlier)])));
  const historyOf = (item: MeetingItem) => histories.get(item.id) ?? openItemHistory(item, meeting, earlier);
  const [items, setItems] = useState<MeetingItem[]>(() => meeting.metadata.items.map(item => carriedItem(item) && item.kind === "open" ? keepEarlierSolved(item, histories.get(item.id)!) : item)), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [duplicates, setDuplicates] = useState<Record<string, "merge" | "separate">>({});
  const canConfirm = canConfirmMeeting(meeting, userId, admin);
  // A task can say which KPI of this business and month it works toward (stored on the meeting item).
  const business = teamBusiness(meeting.brand ?? "")?.key, month = (meeting.starts_at ?? meeting.created_at ?? new Date().toISOString()).slice(0, 7);
  const [kpis, setKpis] = useState<{ id: string; title: string }[]>([]);
  useEffect(() => {
    if (business !== "myin" && business !== "edu") return;
    type Listed = { id: string; title: string };
    void apiRequest<{ businesses: { key: string; kpis?: Listed[]; rounds?: { label: string; from: string; to: string; courseTo: string | null; kpis: Listed[] }[] }[] }>(`/api/v1/kpi?month=${month}`, { token })
      .then(result => {
        const found = result.businesses.find(item => item.key === business);
        // 브랜디에듀 KPIs belong to sales rounds: offer those of the rounds active at the meeting.
        const day = month === kstMonth() ? new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" }) : `${month}-28`;
        setKpis(found?.rounds ? activeRuns(found.rounds, day).flatMap(round => round.kpis.map(kpi => ({ id: kpi.id, title: `${round.label} · ${kpi.title}` }))) : found?.kpis ?? []);
      }).catch(() => setKpis([]));
  }, [business, month, token]);
  const similarTask = (item: MeetingItem) => tasks.filter(task => task.status !== "done" && task.status !== "cancelled" && task.brand === meeting.brand && wordSimilarity(task.title, item.text) >= 0.6).sort((a, b) => wordSimilarity(b.title, item.text) - wordSimilarity(a.title, item.text))[0];
  function change(id: string, patch: Partial<MeetingItem>) { setItems(current => current.map(item => item.id === id ? { ...item, ...patch } : item)); setDuplicates(current => { const next = { ...current }; delete next[id]; return next; }); }
  async function save(confirm: boolean, toMe = false) {
    setBusy(true); setError("");
    try {
      // A 지난 미결's 해결 · 업무로 · 다음 회의로 is applied only here, at 확정 (2026-12-17): until then it is a proposal.
      const normalized = items.map(item => duplicates[item.id] === "merge" ? { ...item, state: "discarded" as const }
        : item.kind === "open" && (item.resolution || carriedItem(item)) ? (confirm ? confirmCarried(item) : item)
        : { ...item, state: item.kind === "open" && item.state !== "discarded" ? "pending" as const : confirm && item.state === "pending" && item.kind !== "open" ? "accepted" as const : item.state });
      const saved = await teamCommand(token, { action: "meeting.save", id: meeting.id, expectedVersion: meeting.version, items: normalized });
      if (confirm) await teamCommand(token, { action: "meeting.review", id: meeting.id, expectedVersion: saved.version ?? meeting.version + 1,
        mergeTasks: items.flatMap(item => duplicates[item.id] === "merge" ? [{ itemId: item.id, taskId: similarTask(item)?.id }] : []).filter(item => item.taskId) });
      // 「내 텔레그램으로 먼저 보기」: what 확정 would send, saved first so the message is what this screen shows.
      if (toMe) { try { await teamCommand(token, { action: "meeting.share", id: meeting.id, to: "me" }); window.alert("내 텔레그램으로 보냈어요. OS 봇과의 1:1 대화에서 확인해 주세요."); } catch (cause) { window.alert(message(cause)); } await onChanged(); return; }
      await onChanged(); router.push(`/organization/meetings?meeting=${encodeURIComponent(meeting.id)}`);
    } catch (cause) { setError(message(cause)); } finally { setBusy(false); }
  }
  // 지난 미결: carried 미결 (and ones already given a choice) get 해결 · 업무로 · 다음 회의로 · 보관함 instead of the type switch.
  const carriedOpen = items.filter(item => item.kind === "open" && item.state !== "discarded" && (carriedItem(item) || item.resolution));
  // Judged on what was saved, so a card does not jump between the two lists while someone chooses.
  const staleIds = new Set(meeting.metadata.items.filter(item => item.kind === "open" && carriedItem(item) && item.resolutionBy !== "person" && historyOf(item).quiet >= STALE_AFTER && !historyOf(item).solved && staysOpen(item.resolution)).map(item => item.id));
  const stale = carriedOpen.filter(item => staleIds.has(item.id));
  const closing = stale.filter(item => item.resolution === "resolved").length;
  const closeStale = (item: MeetingItem): MeetingItem => ({ ...item, resolution: "resolved", resolutionBy: "person", aiResolution: undefined, resolutionNote: `회의 ${historyOf(item).quiet}번 동안 이야기가 없어 정리` });
  const kindOf = (item: MeetingItem) => { const choice = item.kind === "open" ? carriedChoice(item) : "next"; return choice === "next" ? item.kind : choice; };
  const accepted = items.filter(item => item.state !== "discarded" && duplicates[item.id] !== "merge");
  const loose = items.filter(item => item.kind === "task" && item.state === "pending" && !item.ownerId && !item.dueOn);
  const from = (item: MeetingItem) => { const meetingFrom = historyOf(item).from; return meetingFrom ? `${meetingLabel(meetingFrom)}에서 나옴` : item.source === "telegram" ? "텔레그램 할일" : ""; };
  const carriedCard = (item: MeetingItem) => { const old = staleIds.has(item.id), choice: CarriedChoice = carriedChoice(item); return <article className="tm-review-item" data-kind={choice === "task" ? "task" : choice === "resolved" ? "decision" : "open"} key={item.id}>
    <div className="tm-review-head"><div className="segmented" role="group" aria-label="지난 미결 처리">{(["resolved", "task", "next", "parked"] as const).map(key => <button type="button" key={key} aria-pressed={choice === key} onClick={() => old && key === "resolved" ? setItems(current => current.map(entry => entry.id === item.id ? closeStale(entry) : entry)) : change(item.id, chooseCarried(item, key))}>{old && key === "resolved" ? "닫기" : CARRIED_CHOICE_LABELS[key]}</button>)}</div>{from(item) ? <small className="tm-muted">{from(item)}{old ? ` · 회의 ${historyOf(item).quiet}번 동안 이야기 없음` : ""}</small> : null}</div>
    <p>{item.text}</p>
    {item.same?.length ? <div className="tm-same"><small>비슷한 미결 {item.same.length}건을 함께 묶었어요. 한 번 고르면 같이 처리돼요.</small><ul>{item.same.map(entry => <li key={entry.id}>{entry.text}{from(entry) ? <small className="tm-muted"> · {from(entry)}</small> : null}</li>)}</ul><button type="button" className="tm-link-button" onClick={() => setItems(current => unfoldSame(current, item.id))}>따로 나누기</button></div> : null}
    {item.resolutionNote && !(old && staysOpen(choice)) ? <small className="tm-muted">{carriedReason(item)}</small> : null}
    {choice === "task" ? <div className="tm-review-fields"><label>담당 <select value={item.ownerId ?? ""} onChange={event => change(item.id, { ownerId: event.target.value || undefined })}><option value="">미정 · 분류함</option>{members.map(member => <option value={member.id} key={member.id}>{member.display_name}</option>)}</select></label><label>기한 <input type="date" value={item.dueOn ?? ""} onChange={event => change(item.id, { dueOn: event.target.value || undefined })} /></label></div> : null}</article>; };
  const counts = { decision: accepted.filter(item => kindOf(item) === "decision").length, task: accepted.filter(item => kindOf(item) === "task").length, open: accepted.filter(item => kindOf(item) === "open").length,
    resolved: accepted.filter(item => kindOf(item) === "resolved").length, parked: accepted.filter(item => kindOf(item) === "parked").length,
    unassigned: accepted.filter(item => kindOf(item) === "task" && !item.ownerId).length, merged: Object.values(duplicates).filter(choice => choice === "merge").length,
    unresolved: accepted.filter(item => item.kind === "task" && similarTask(item) && !duplicates[item.id]).length };
  return <><Link className="tm-back" href={`/organization/meetings?meeting=${encodeURIComponent(meeting.id)}`}>← 회의 상세</Link><h2 className="tm-detail-title">뽑은 항목 검토 · {meeting.title}</h2><div className="tm-stepper" aria-label="회의 처리 단계">{["준비", "회의 · 녹음", "정리 확인", "검토 · 확정"].map((label, index) => <span className="tm-step" data-state={index < 3 ? "done" : "now"} key={label}><span className="tm-step-no">{index < 3 ? "✓" : index + 1}</span>{label}</span>)}</div>{error ? <div className="os-callout" data-tone="danger" role="alert">{error}</div> : null}<div className="tm-detail-grid"><section className="tm-review-list">{stale.length ? <section className="tm-stale"><div className="tm-review-group"><h3>정리 후보 {stale.length}건 <small className="tm-muted">회의 {STALE_AFTER}번 넘게 이야기가 없던 미결이에요. 이제 닫아도 될까요? 고르지 않으면 보관함으로 가요.</small></h3>{stale.some(item => staysOpen(item.resolution)) ? <button type="button" className="secondary-button compact" onClick={() => setItems(current => current.map(item => staleIds.has(item.id) && staysOpen(item.resolution) ? closeStale(item) : item))}>모두 닫기</button> : <button type="button" className="secondary-button compact" onClick={() => setItems(current => current.map(item => staleIds.has(item.id) && item.resolution === "resolved" ? { ...item, resolution: undefined, resolutionBy: undefined, resolutionNote: undefined } : item))}>닫기 취소</button>}</div><details><summary>하나씩 보고 고르기{closing ? ` · ${closing}건 닫기로 골랐어요` : ""}</summary>{stale.map(carriedCard)}</details></section> : null}{carriedOpen.length > stale.length ? <><h3>지난 미결 {carriedOpen.length - stale.length}건 <small className="tm-muted">하나씩 골라요. 이야기가 없던 것은 보관함으로 가요. 직접 누른 「다음 회의로」는 모두 다음 안건에 올라가고, AI가 고른 것은 {AGENDA_PICKS}건 안팎까지만 올라가요.</small></h3>{carriedOpen.filter(item => !staleIds.has(item.id)).map(carriedCard)}</> : null}{carriedOpen.length ? <h3>이번 회의 항목</h3> : null}{items.length ? items.filter(item => !carriedOpen.includes(item)).map(item => { const similar = item.kind === "task" ? similarTask(item) : null; const canMerge = similar && (admin || similar.owner_id === userId || similar.assignee_id === userId); return <article className="tm-review-item" data-kind={item.state === "discarded" ? "excluded" : item.kind} key={item.id}><div className="tm-review-head"><div className="segmented">{(["decision", "task", "open", "excluded"] as const).map(kind => <button type="button" key={kind} data-kind={kind} aria-pressed={kind === "excluded" ? item.state === "discarded" : item.state !== "discarded" && item.kind === kind} onClick={() => change(item.id, kind === "excluded" ? { state: "discarded" } : { kind, state: "pending", ...(kind === "decision" && item.kind === "task" && !item.ownerId ? { needsOwner: true } : kind === "decision" ? {} : { needsOwner: undefined }) })}>{kind === "decision" ? "결정" : kind === "task" ? "업무" : kind === "open" ? "미결" : "제외"}</button>)}</div>{item.kind === "decision" && item.state !== "discarded" ? <><label className="tm-needs-owner"><input type="checkbox" checked={Boolean(item.needsOwner)} onChange={event => change(item.id, { needsOwner: event.target.checked || undefined })} />담당 필요</label>{item.topic ? <small className="tm-muted">안건 · {item.topic}</small> : null}</> : null}</div><textarea className="tm-review-text" aria-label="후보 내용" value={item.text} onChange={event => change(item.id, { text: event.target.value, brief: undefined })} />{item.kind === "task" && item.state !== "discarded" ? <div className="tm-review-fields"><label>담당 <select value={item.ownerId ?? ""} onChange={event => change(item.id, { ownerId: event.target.value })}><option value="">미정 · 분류함</option>{members.map(member => <option value={member.id} key={member.id}>{member.display_name}</option>)}</select></label><label>기한 <input type="date" value={item.dueOn ?? ""} onChange={event => change(item.id, { dueOn: event.target.value })} /></label>{kpis.length ? <label>연결 KPI <select value={item.kpiId ?? ""} onChange={event => change(item.id, { kpiId: event.target.value || undefined })}><option value="">없음</option>{kpis.map(kpi => <option value={kpi.id} key={kpi.id}>{kpi.title}</option>)}</select></label> : null}</div> : null}{similar && item.state !== "discarded" ? <div className="tm-dup-hint"><span>중복 의심: {similar.title}</span><button type="button" className="secondary-button compact" aria-pressed={duplicates[item.id] === "merge"} disabled={!canMerge} title={!canMerge ? "이 업무의 담당자 또는 작성자만 합칠 수 있습니다." : undefined} onClick={() => setDuplicates(current => ({...current, [item.id]: "merge"}))}>기존 업무에 합치기</button><button type="button" className="secondary-button compact" aria-pressed={duplicates[item.id] === "separate"} onClick={() => setDuplicates(current => ({...current, [item.id]: "separate"}))}>별도 업무로</button></div> : null}</article>; }) : <div className="empty-state">검토할 후보가 없습니다.</div>}</section><aside className="panel tm-side"><div className="tm-side-section"><h3>원문 정리</h3><p className="body-text">{meeting.metadata.summary || "정리가 없습니다."}</p></div><div className="tm-side-section"><h3>분류 기준</h3><p className="body-text">결정은 정한 내용, 업무는 실행할 일, 미결은 다음 회의에서 다시 볼 안건입니다. 이야기가 없던 지난 미결은 보관함에 두었다가 필요할 때 꺼내요. 할 사람이 아직 없는 결정은 「담당 필요」를 켜 두세요.</p></div>{meeting.metadata.visibility === "team" ? <div className="tm-side-section"><h3>텔레그램 공유</h3><p className="body-text">확정하면 업무와 안건별 결정이 업무방에 올라가요. 미결은 올리지 않아요.</p><button type="button" className="secondary-button compact" disabled={busy || !canConfirm} onClick={() => void save(false, true)}>내 텔레그램으로 먼저 보기</button></div> : null}</aside></div><div className="tm-sticky-bar"><div className="tm-sticky-summary"><span>결정 <b>{counts.decision}</b> → 결정 로그</span><span>업무 <b>{counts.task}</b> → 팀 보드</span><span>미결 <b>{counts.open}</b> → 다음 회의{counts.open > AGENDA_PICKS ? ` (안건은 ${AGENDA_PICKS}건 안팎, 나머지는 보관함)` : ""}</span>{counts.parked ? <span>지난 미결 <b>{counts.parked}</b> → 보관함</span> : null}{counts.resolved ? <span>해결 <b>{counts.resolved}</b> → 기록</span> : null}<span>담당 미정 <b>{counts.unassigned}</b> → 분류함</span>{counts.merged ? <span>기존 업무에 병합 <b>{counts.merged}</b></span> : null}{counts.unresolved ? <span className="tm-warning-text">중복 의심 {counts.unresolved}건 처리 필요</span> : null}</div>{loose.length ? <button type="button" className="secondary-button compact" disabled={busy} onClick={() => setItems(current => current.map(item => loose.includes(item) ? { ...item, kind: "decision", needsOwner: true } : item))} title="실행할 일이라 「담당 필요」로 표시해 둬요.">담당·기한 없는 업무 {loose.length}개 → 결정으로 (담당 필요)</button> : null}<button type="button" className="secondary-button compact" disabled={busy || !canConfirm} onClick={() => void save(false)}>나중에 이어서</button><button type="button" className="primary-button compact" disabled={busy || !canConfirm || counts.unresolved > 0 || items.some(item => item.state !== "discarded" && !item.text.trim())} title={!canConfirm ? "참석자나 관리자가 확정할 수 있어요." : undefined} onClick={() => void save(true)}>확정하고 반영</button>{!canConfirm ? <span className="tm-muted">참석자나 관리자가 확정할 수 있어요.</span> : null}</div></>;
}
