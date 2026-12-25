"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { AlertTriangle, ArrowRight, Check, ChevronDown, ChevronUp, Clock, Info, PauseCircle } from "lucide-react";
import { canReopen, editedSinceDecision, GATE_FIELDS, gateFields, gateName, reopenWhy } from "@/lib/youtube-process/confirm";
import { mayTrash, projectHref, projectName, stepHref, stepName, YP_FLOW, kindLabel, YP_STAGE_INDEX, type YpGate, type YpProject } from "@/lib/youtube-process/project";
import { setEditGuard } from "@/lib/api-client";
import { useSession } from "./session-provider";
import { useYoutubeCanConfirm, YP_CONFIRM_EVENT } from "./use-youtube-confirm";
import { ConfirmActions } from "./youtube-process-confirm";
import { errorMessage, isConflict, youtubeProcessClient, type YpBundle, type YpClient, type YpMember } from "./youtube-process-data";
import { YoutubeFlow, type YpAction } from "./youtube-process-flow";

import { projectPlatform } from "@/lib/content-platforms";
import { ProjectLocationContext } from "./content-project-navigation";

export const LAST_KEY = "brandy-yp-last-project";
export const md = (iso?: string) => { if (!iso) return ""; const date = new Date(iso); return `${date.getMonth() + 1}/${date.getDate()} ${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`; };
export const daysSince = (iso?: string) => iso ? Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 86_400_000)) : 0;
export const hhmm = () => { const date = new Date(); return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`; };

/** One step screen's project: loaded from ?project= (or the last one opened), with its step records and finals. */
export function useYpBundle() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const id = params.get("project");
  const { accessToken, demo, profile } = useSession();
  const [bundle, setBundle] = useState<YpBundle | null>(null);
  const reportLocation = useContext(ProjectLocationContext);
  const platform = bundle?.project.id === id && bundle?.project.yp.topic.type ? projectPlatform(bundle.project.yp.topic) : null;
  useEffect(() => { if (id && platform) reportLocation({ id, platform }); }, [id, platform, reportLocation]);
  const [members, setMembers] = useState<YpMember[]>([]);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  // 대표 결정 2026-10-31 (로건 QA 41a8387c): someone who is not 만든 사람 · 담당 PD · 대표 (the 휴지통 rule) is asked once per project
  // before the first change — typing on the step, or any save, AI 보내기 or 영상 만들기 call for it. 메모 (feedback) stays free.
  const ask = useRef<() => boolean>(() => true);
  useEffect(() => {
    ask.current = () => {
      const project = bundle?.project;
      if (!project || EDIT_OK.has(project.id) || mayTrash(project, profile?.id, profile?.role === "admin")) return true;
      const name = members.find(member => member.id === (project.assigneeId ?? project.ownerId))?.name;
      if (!window.confirm(`${name ? `${name}님이` : "다른 사람이"} 맡은 영상이에요. 그래도 고칠까요?`)) return false;
      EDIT_OK.add(project.id);
      return true;
    };
  }, [bundle?.project, members, profile]);
  useEffect(() => {
    if (!id) return;
    const onInput = (event: InputEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest(".yp") && !target.closest("[data-yp-free]") && !ask.current()) event.preventDefault();
    };
    document.addEventListener("beforeinput", onInput, true);
    setEditGuard(path => !(path.includes(id) || path.startsWith("/api/v1/content/youtube-automation/")) || path.includes("/feedback") || path.includes("/reviewers") || ask.current());
    return () => { document.removeEventListener("beforeinput", onInput, true); setEditGuard(null); };
  }, [id]);
  const client = useMemo(() => youtubeProcessClient(accessToken, demo), [accessToken, demo]);
  const canConfirm = useYoutubeCanConfirm(true, accessToken, demo, profile?.role === "admin");
  useEffect(() => {
    if (id) return;
    let last = "";
    try { last = localStorage.getItem(LAST_KEY) ?? ""; } catch { /* the list is the fallback */ }
    router.replace(last ? `${pathname}?project=${encodeURIComponent(last)}` : "/content/projects");
  }, [id, pathname, router]);
  const reload = useCallback(async () => {
    // 「project=new」 is the topic screen before its first save: a new 숏폼's research panel mounts as the project is made, while the
    // address still says new, and asked for a project "new" (「프로젝트를 찾지 못했습니다」, 시안 2 2026-10-28). The saved id follows.
    if (!client || !id || id === "new") return;
    setError(""); setConflict(false);
    try {
      const [next, people] = await Promise.all([client.bundle(id), client.members().catch(() => [] as YpMember[])]);
      setBundle(next); setMembers(people);
      try { localStorage.setItem(LAST_KEY, next.project.id); } catch { /* convenience only */ }
    } catch (reason) { setError(errorMessage(reason)); }
  }, [client, id]);
  useEffect(() => { void reload(); }, [reload]);
  const fail = useCallback((reason: unknown) => { if (isConflict(reason)) setConflict(true); else setError(errorMessage(reason)); }, []);
  return { client, id, bundle, setBundle, members, reload, error, setError, conflict, fail, canConfirm, demo, accessToken, profile };
}
/** Projects this tab already said 「고칠게요」 to — once per project until the page reloads. */
const EDIT_OK = new Set<string>();
export type YpPage = ReturnType<typeof useYpBundle>;

/** Warns before the tab closes or reloads while typed text is not saved yet (로건 QA 10/30: a reload 4 s after typing lost the 클로징). */
export function useLeaveGuard(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
}

/**
 * A gate's PD 컨펌 (owner decision 2026-10-26) · legacy request cancel for the progress line (S0), and the re-request reason (S11-5).
 * `flush` saves what the screen still holds first and gives the project it saved into (null: the save failed, so nothing is sent) —
 * the confirm used to go out before the last typed text was saved and was refused as unfilled (로건 QA 10/30).
 */
export function useGate(page: YpPage, gate: YpGate, flush?: () => Promise<YpProject | null>) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [replyOpen, setReplyOpen] = useState(false);
  const askTo = useRef<string | undefined>(undefined);
  const act = async (action: "confirm" | "request" | "cancel", reply?: string, to?: string) => {
    let project = page.bundle?.project;
    if (to) askTo.current = to;
    if (!page.client || !project) return;
    setBusy(true); page.setError("");
    try {
      if (flush && action !== "cancel") { const saved = await flush(); if (!saved) return; project = saved; }
      if (action === "request" && !reply && project.yp.gates[gate].state === "changes" && !editedSinceDecision(project, gate)) { setReplyOpen(true); return; }
      const result = await page.client.gate(project.id, gate, action, project.version, reply, action === "request" ? askTo.current : undefined);
      setReplyOpen(false);
      page.setBundle(current => current ? { ...current, project: result.project } : current);
      window.dispatchEvent(new Event(YP_CONFIRM_EVENT));
      // 로건 QA 10/30: a 컨펌 left the PD on the same screen with the button turned into 「이어서 하기」; it now opens the next step.
      if (action === "confirm" && result.project.yp.stage !== project.yp.stage) router.push(projectHref(result.project));
      else if (action !== "cancel") window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (reason) { page.fail(reason); } finally { setBusy(false); }
  };
  return { busy, act, replyOpen, setReplyOpen };
}

/** The one 'what to do now' control (지시서 4-1 표) for a confirm step. */
export function gateAction(page: YpPage, gate: YpGate, view: number, control: ReturnType<typeof useGate>, missing: string): YpAction {
  const project = page.bundle!.project;
  const current = project.yp.stage === "done" ? YP_FLOW.length : YP_STAGE_INDEX[project.yp.stage];
  if (view !== current && current < YP_FLOW.length) return { kind: "link", label: `이어서 하기 · ${stepName(current, project.yp.topic.type)}`, href: stepHref(current, project.id) };
  if (gate === "review" && project.yp.gates.review.state === "wait" && page.canConfirm) {
    return { kind: "status", status: "최종 검토 · 컨펌 결정 대기" };
  }
  // The PD confirms; or asks an approver instead (2026-11-02), and may still confirm while the request waits.
  const cardDecision = project.yp.topic.type === "card" && (gate === "draft" || gate === "review");
  const ask = cardDecision && page.canConfirm
    ? (project.yp.gates[gate].state === "none" && page.client ? <ConfirmActions changesOnly project={project} gate={gate} client={page.client} onDone={() => void page.reload()} /> : null)
    : project.yp.gates[gate].state !== "wait" && page.client
    ? <AskApprover label={cardDecision ? "대표에게 컨펌 요청" : undefined} client={page.client} members={page.members} disabled={Boolean(missing) || control.busy} onSend={to => void control.act("request", undefined, to)} /> : null;
  return { kind: "button", label: `${gateName(gate, project.yp.topic.type)}하고 다음으로`, reason: missing, busy: control.busy, onClick: () => void control.act("confirm"), extra: ask };
}

/**
 * 컨펌 요청 (owner request 2026-11-02): beside the PD's own 컨펌, the PD picks an approver and sends the step to their 대표 메뉴 ›
 * 컨펌 › 컨펌 대기. The approvers are asked for only when the button is pressed.
 */
export function AskApprover({ client, members, disabled, onSend, label = "컨펌 요청하기" }: { label?: string; client: YpClient; members: YpMember[]; disabled: boolean; onSend: (to: string) => void }) {
  const [ids, setIds] = useState<string[] | null>(null);
  const [to, setTo] = useState("");
  const [error, setError] = useState("");
  const open = () => { setError(""); client.approvers().then(list => { setIds(list); setTo(list[0] ?? ""); }, reason => setError(errorMessage(reason))); };
  if (!ids) return <>{error ? <span className="yp-warn-t" role="alert">{error}</span> : null}<button type="button" className="yp-btn yp-lg" disabled={disabled} onClick={open}>{label}</button></>;
  return <span className="yp-ask">
    {ids.length ? <label>누구에게 <select className="yp-pdsel" value={to} onChange={event => setTo(event.target.value)}>
      {ids.map(id => <option key={id} value={id}>{members.find(member => member.id === id)?.name ?? "대표"}</option>)}</select></label> : <span>회사 승인자가 아직 없어요</span>}
    <button type="button" className="yp-btn yp-lg" onClick={() => setIds(null)}>취소</button>
    <button type="button" className="yp-btn yp-lg" disabled={disabled || !to} onClick={() => onSend(to)}>요청 보내기</button>
  </span>;
}

/** 요청 취소: takes back a 컨펌 요청 still waiting (the step returns to where it was). */
export function CancelAsk({ project, gate, client, onDone, onError }: { project: YpProject; gate: YpGate; client: YpClient; onDone: (next: YpProject) => void; onError: (reason: unknown) => void }) {
  const [busy, setBusy] = useState(false);
  const cancel = async () => {
    setBusy(true);
    try { onDone((await client.gate(project.id, gate, "cancel", project.version)).project); window.dispatchEvent(new Event(YP_CONFIRM_EVENT)); }
    catch (reason) { onError(reason); } finally { setBusy(false); }
  };
  return <button type="button" className="yp-btn yp-sm" disabled={busy} onClick={() => void cancel()}>요청 취소</button>;
}
/** '지금 단계로' when looking at another step, else the step's own action. */
export function stepAction(page: YpPage, view: number, own: YpAction): YpAction {
  const project = page.bundle!.project;
  const current = project.yp.stage === "done" ? YP_FLOW.length : YP_STAGE_INDEX[project.yp.stage];
  // A finished video keeps every step readable but offers no step's button (a request on 주제 would only be refused).
  if (current >= YP_FLOW.length) return own.kind === "status" ? own : { kind: "status", status: "끝난 영상이에요" };
  return view !== current ? { kind: "link", label: `이어서 하기 · ${stepName(current, project.yp.topic.type)}`, href: stepHref(current, project.id) } : own;
}

/** 「안저님께 」 for the wait line: who a 컨펌 요청 went to (empty for requests sent before the pick, 2026-11-02). */
export const askedName = (members: YpMember[], id?: string) => { const name = id ? members.find(member => member.id === id)?.name : undefined; return name ? `${name}님께 ` : ""; };

/** The sentence under a confirm step's title: what to do now, or that there is nothing to do while the 대표 decides. */
export function gateSub(project: YpProject | undefined, gate: YpGate, todo: string, done: string) {
  const state = project?.yp.gates[gate].state;
  if (state === "wait") return "대표 컨펌을 기다리고 있어요. 기다리지 않고 직접 컨펌해도 돼요.";
  if (state === "changes") return "대표 수정 요청을 반영하고 컨펌해요. 모든 칸을 고칠 수 있어요.";
  if (state === "hold") return "보류됐어요. 손본 뒤 컨펌할 수 있어요.";
  if (state === "ok") return done;
  return todo;
}

/** 칸 묶음 (시안 fsec). */
export function YpSection({ n, title, gq, need, rev, extra, id, children, className = "" }: { n?: number; title: string; gq?: string; need?: boolean | null; rev?: boolean; extra?: ReactNode; id?: string; className?: string; children: ReactNode }) {
  return <section className={`yp-fsec ${className}${rev ? " yp-rev" : ""}`} id={id}>
    <div className="yp-fsec-h">{n ? <span className="yp-n">{n}</span> : null}<b>{title}</b>{need === true ? <span className="yp-need">필수</span> : need === false ? <span className="yp-opt">선택</span> : null}
      {gq ? <span className="yp-gq">{gq}</span> : null}{rev ? <span className="yp-revtag">대표가 짚은 칸</span> : null}<span className="yp-sp" />{extra}</div>
    <div className="yp-fsec-b">{children}</div>
  </section>;
}

/** The wait · 수정 요청 · 보류 · OK line of a confirm step (S2 · S3 · S6). */
export function GateBanner({ page, gate, okExtra }: { page: YpPage; gate: YpGate; okExtra?: ReactNode }) {
  const project = page.bundle!.project;
  const info = project.yp.gates[gate] as typeof project.yp.gates[YpGate] & { pdReply?: string };
  const name = gateName(gate, project.yp.topic.type);
  if (info.state === "wait") return <div className="yp-cwait" role="status">
    <div className="yp-cwait-h"><Clock size={16} className="yp-i" aria-hidden="true" /><b>{name} 대기</b><span className="yp-hint">{md(info.requestedAt)} {askedName(page.members, info.requestedTo)}요청{daysSince(info.requestedAt) ? ` · ${daysSince(info.requestedAt)}일째` : ""}</span></div>
    {info.pdReply ? <p className="yp-reply-note"><b>PD 답글</b> · 고친 칸 없이 다시 요청: “{info.pdReply}”</p> : null}
    {page.canConfirm && page.client ? <ConfirmActions project={project} gate={gate} client={page.client} onDone={() => void page.reload()} />
      : <p className="yp-hint">기다리지 않고 아래 [{name}하고 다음으로]를 눌러 직접 컨펌해도 돼요.{page.client ? <> <CancelAsk project={project} gate={gate} client={page.client}
        onDone={next => page.setBundle(current => current ? { ...current, project: next } : current)} onError={page.fail} /></> : null}</p>}
  </div>;
  if (info.state === "changes") return <div className="yp-note yp-warn" role="status"><AlertTriangle size={16} className="yp-i" aria-hidden="true" /><div><b>대표 수정 요청 · {md(info.decidedAt)}</b><br />메모: “{info.memo}”<br />{info.fields?.length ? `특히 볼 칸: ${info.fields.map(field => gateFields(gate, project.yp.topic.type)[field] ?? GATE_FIELDS[gate][field] ?? field).join(", ")} · ` : ""}모든 칸을 고칠 수 있어요</div></div>;
  if (info.state === "hold") return <div className="yp-note yp-bad" role="status"><PauseCircle size={16} className="yp-i" aria-hidden="true" /><div><b>보류됨 · {md(info.decidedAt)} · 대표</b><br />사유: “{info.reason}”<br />손본 뒤 컨펌할 수 있어요.</div></div>;
  if (info.state === "ok") return <div className="yp-note yp-ok" role="status"><Check size={16} className="yp-i" aria-hidden="true" /><div><b>{name} OK{info.decidedAt ? ` · ${md(info.decidedAt)}` : ""} · {info.self ? "PD 컨펌" : "대표"}</b>
    {canReopen(project, gate) && page.client ? <> <ReopenButton project={project} gate={gate} client={page.client} onDone={next => page.setBundle(current => current ? { ...current, project: next } : current)} onError={page.fail} /></>
      : reopenWhy(project, gate) ? <span className="yp-okwhy">{reopenWhy(project, gate)}</span> : null}
    {okExtra}<GateNotes project={project} gate={gate} /></div></div>;
  return <GateNotes project={project} gate={gate} />;
}

/**
 * 다시 열기 (로건 QA 10/30): the PD's own 컨펌 reopened from the very next step; confirming again comes back to where the video was.
 * Asked on the page, not in a browser dialog (로건 수정 요청 11-02: the dialog never showed and nothing happened).
 */
export function ReopenButton({ project, gate, client, onDone, onError }: { project: YpProject; gate: YpGate; client: NonNullable<YpPage["client"]>; onDone: (next: YpProject) => void; onError: (reason: unknown) => void }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const reopen = async () => {
    setBusy(true);
    try { onDone((await client.gate(project.id, gate, "reopen", project.version)).project); } catch (reason) { onError(reason); } finally { setBusy(false); setAsking(false); }
  };
  if (!asking) return <button type="button" className="yp-btn yp-sm" onClick={() => setAsking(true)}>다시 열기</button>;
  return <span className="yp-ask"><span>{gateName(gate, project.yp.topic.type)}을 다시 열까요? 고친 뒤 다시 컨펌하면 지금 단계로 돌아와요.</span>
    <button type="button" className="yp-btn yp-sm" disabled={busy} onClick={() => setAsking(false)}>취소</button>
    <button type="button" className="yp-btn yp-sm yp-pri" disabled={busy} onClick={() => void reopen()}>{busy ? "여는 중…" : "다시 열기"}</button></span>;
}

/** 대표 노트 on a step (owner decision 2026-10-26): the 대표 reads PD-confirmed steps and leaves notes instead of confirming. */
export function GateNotes({ project, gate }: { project: YpProject; gate: YpGate }) {
  const notes = (project.yp.notes ?? []).filter(note => note.gate === gate);
  if (!notes.length) return null;
  return <ul className="yp-gnotes">{notes.map(note => <li key={note.at}><b>대표 노트 · {md(note.at)}</b> “{note.text}”</li>)}</ul>;
}

/** The re-request reason form (S11-5): asked when nothing changed since the 수정 요청. */
export function ReplyForm({ control }: { control: ReturnType<typeof useGate> }) {
  const [text, setText] = useState("");
  if (!control.replyOpen) return null;
  return <form className="yp-card yp-confirm-form" onSubmit={event => { event.preventDefault(); if (text.trim()) void control.act("request", text.trim()); }}>
    <label>고친 칸 없이 다시 요청하는 이유 (대표에게 보여요)<input className="yp-in" maxLength={200} value={text} onChange={event => setText(event.target.value)} /></label>
    <div><button type="submit" className="yp-btn yp-pri" disabled={control.busy || !text.trim()}>이유와 함께 다시 요청</button> <button type="button" className="yp-btn" onClick={() => control.setReplyOpen(false)}>취소</button></div>
  </form>;
}

/** 영상 주제 card with 더 보기 (시안 subjHTML · moreHTML). */
/** title: the confirmed 제목 A, shown instead of the topic line once there is one (제작). gate: the 컨펌 this step stands on, as a mark here instead of a strip of its own. */
export function Subject({ page, title, gate }: { page: YpPage; title?: string; gate?: YpGate }) {
  const [open, setOpen] = useState(false);
  const project = page.bundle!.project;
  const [saving, setSaving] = useState(false);
  const pd = page.members.find(member => member.id === project.assigneeId)?.name ?? "—";
  // 로건 QA 10/30: a 숏폼's references are kept on its 대본 step — 10 of them read 「없음」 here.
  const refs = [...project.yp.topic.refs, ...(page.bundle!.stages.shortScript?.data.refs ?? [])].filter((ref, at, all) => all.findIndex(row => row.url === ref.url) === at);
  return <>
    <section className="yp-subj"><span className="yp-tag">{kindLabel(project) || "유형 없음"}</span>
      <div className="yp-subj-t">{title ? <span className="yp-subj-k">확정한 제목 A</span> : null}{title || projectName(project)}</div>
      {gate && project.yp.gates[gate].state === "ok" ? <span className="yp-tag yp-ok" title={reopenWhy(project, gate) || undefined}><Check size={12} aria-hidden="true" /> {gateName(gate, project.yp.topic.type)} OK</span> : null}
      {gate && page.client && canReopen(project, gate) ? <ReopenButton project={project} gate={gate} client={page.client} onDone={next => page.setBundle(current => current ? { ...current, project: next } : current)} onError={page.fail} /> : null}
      <span className="yp-subj-pd">담당 PD: {pd}</span>
      <button type="button" className="yp-btn yp-sm" aria-expanded={open} onClick={() => setOpen(value => !value)}>{open ? "접기" : "더 보기"} {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}</button></section>
    {open ? <section className="yp-card yp-more"><div className="yp-card-b"><dl className="yp-kv">
      {project.yp.topic.type === "card" && project.yp.stage === "draft" && project.yp.gates.draft.state === "none" && page.client && <><dt>카드 정보</dt><dd><form key={project.id} className="yp-row-btns" onSubmit={async event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const title = String(data.get("title")).trim(), target = String(data.get("target")).trim();
        if (title.length < 2) { page.fail(new Error("제목을 두 자 이상 입력해 주세요.")); return; }
        setSaving(true);
        try {
          const canFlag = mayTrash(project, page.profile?.id, page.profile?.role === "admin");
          const next = await page.client!.update(project.id, project.version, { title, target, ...(canFlag ? { isTest: data.has("isTest") } : {}) });
          page.setBundle(current => current?.project.id === next.id ? { ...current, project: next } : current);
        } catch (reason) { page.fail(reason); } finally { setSaving(false); }
      }}><label>제목<input className="yp-in" name="title" required minLength={2} maxLength={200} defaultValue={project.title}/></label><label>대상<input className="yp-in" name="target" maxLength={300} defaultValue={project.yp.topic.target}/></label>
      {mayTrash(project, page.profile?.id, page.profile?.role === "admin") && <label><input type="checkbox" name="isTest" defaultChecked={project.yp.isTest}/> 시험</label>}
      <button className="yp-btn" disabled={saving}>카드 정보 저장</button></form></dd></>}
      {title ? <><dt>영상 주제</dt><dd>{projectName(project)}</dd></> : null}
      <dt>정밀 타겟</dt><dd>{project.yp.topic.target || "—"}</dd>
      <dt>{project.yp.topic.type === "card" ? "참고 자료" : "참고 영상"}</dt><dd>{refs.length ? refs.map(ref => <div key={ref.url}><a href={ref.url} target="_blank" rel="noreferrer">{ref.title || ref.url}</a></div>) : "없음"}</dd>
      <dt>전달 사항</dt><dd>{project.yp.topic.note || "없음"}</dd>
      <dt>주제 화면</dt><dd><Link className="yp-lnk" href={stepHref(0, project.id)}>주제 보기 →</Link></dd></dl></div></section> : null}
  </>;
}

/** Every step screen: progress line, page title, the step's own heading (시안 stageHead) and the shared notices. */
export function YpFrame({ page, view, action, mobileAction, header, title, sub, savedAt, onSave, saveDisabled, tools, todo, children }: {
  page: YpPage; view: number; action: YpAction | null; mobileAction?: YpAction; header: ReactNode; title: string; sub: string; savedAt?: string; onSave?: () => void; saveDisabled?: boolean; /** Buttons for the whole step (내 AI), beside 임시 저장. */ tools?: ReactNode;
  /** What this step still needs, shown with the next button at the end of the step (owner request 2026-10-21: no guide text). */
  todo?: { label: string; done: boolean }[]; children?: ReactNode;
}) {
  if (!page.id) return <>{header}<p className="yp-hint" role="status">영상을 여는 중이에요…</p></>;
  if (!page.bundle) return <>{header}{page.error ? <div className="yp-note yp-warn" role="alert"><div>{page.error} <button type="button" className="yp-btn yp-sm" onClick={() => void page.reload()}>다시 불러오기</button></div></div>
    : <p className="yp-hint" role="status">영상을 불러오는 중이에요…</p>}</>;
  return <>
    {action ? <YoutubeFlow project={page.bundle.project} view={view} action={action} /> : null}
    {/* The step is the page heading here (시안 stageHead); the menu name stays in the breadcrumb. */}
    <header className="page-header"><div className="page-title-group"><h1 className="page-title" data-ui="page-title">{title}</h1>{sub ? <p>{sub}</p> : null}</div>
      {onSave || tools ? <div className="header-actions yp-stool">{tools}{onSave && savedAt ? <span className="yp-stamp"><i />저장됨 {savedAt}</span> : null}{onSave ? <button type="button" className="yp-btn yp-sm" disabled={saveDisabled} onClick={onSave}>임시 저장</button> : null}</div> : null}</header>
    {page.conflict ? <div className="yp-note yp-warn" role="alert"><div>다른 사람이 먼저 고쳤어요. <button type="button" className="yp-btn yp-sm" onClick={() => void page.reload()}>새로 불러오기</button> (지금 쓴 내용은 사라져요)</div></div> : null}
    {page.error ? <div className="yp-note yp-warn" role="alert"><div>{page.error}</div></div> : null}
    {children}
    {action ? <StepFooter action={action} mobileAction={mobileAction} todo={todo} /> : null}
  </>;
}

/** The bar at the bottom of the window on every step: what is left (✓ done · ○ to do) and the step's one main button. */
export function StepFooter({ action: mainAction, mobileAction, todo = [] }: { action: YpAction; mobileAction?: YpAction; todo?: { label: string; done: boolean }[] }) {
  const mobile = useSyncExternalStore(watchMobile, () => window.matchMedia(mobileQuery).matches, () => false);
  const action = mobile && mobileAction ? mobileAction : mainAction;
  const left = todo.filter(item => !item.done);
  // A state with nothing to press is already on the progress line.
  if (action.kind === "status" && !action.secondary) return null;
  return <div className="yp-foot">
    <div className="yp-foot-left">{action.kind === "status" ? <span>{action.status}</span> : todo.length ? <>
      <span>{left.length ? `남은 것 ${left.length}개` : "다 채웠어요"}</span>
      {todo.map(item => <span key={item.label} className={item.done ? "yp-o" : "yp-x"}>{item.done ? "✓" : "○"} {item.label}</span>)}</> : action.kind === "button" && action.reason ? <span className="yp-x">{action.reason}</span> : null}</div>
    <div className="yp-foot-act">{action.kind === "status" ? <button type="button" className="yp-btn yp-lg" onClick={action.secondary!.onClick}>{action.secondary!.label}</button>
      : action.kind === "link" ? <Link className="yp-btn yp-pri yp-lg" href={action.href}>{action.label}<ArrowRight size={16} aria-hidden="true" /></Link>
      : <>{action.notice}{action.extra}<button type="button" className="yp-btn yp-pri yp-lg" disabled={Boolean(action.reason) || action.busy} title={action.reason || undefined} onClick={action.onClick}>{action.busy ? "처리 중…" : action.label}<ArrowRight size={16} aria-hidden="true" /></button></>}</div>
  </div>;
}
const mobileQuery = "(max-width: 700px)";
function watchMobile(listener: () => void) {
  const media = window.matchMedia(mobileQuery);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}

/** A step not reached yet (시안 lockedPage). */
export function LockedStep({ page, name }: { page: YpPage; name: string }) {
  const project = page.bundle!.project;
  const current = project.yp.stage === "done" ? 0 : YP_STAGE_INDEX[project.yp.stage];
  return <div className="yp-locked"><Info size={18} className="yp-i" aria-hidden="true" /><div><b>{name} 단계는 아직 열리지 않았어요</b><p>앞 단계를 차례로 마치면 열려요. 지금 단계: {stepName(current, project.yp.topic.type)} <Link className="yp-lnk" href={stepHref(current, project.id)}>지금 단계로 가기 →</Link></p></div></div>;
}
