"use client";
import "./youtube-process-kpi.css";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Check, ChevronRight, Pencil, RotateCcw } from "lucide-react";
import { TOPIC_PLATFORMS } from "@/lib/content-platforms";
import { gateFields, gateName, nextStage } from "@/lib/youtube-process/confirm";
import { md } from "@/lib/youtube-process/kpi";
import { nextAction } from "@/lib/youtube-process/next";
import { elapsed, myTurns, type OvRow, type OvState, type OvTodo } from "@/lib/youtube-process/overview";
import { YP_STAGE_INDEX, projectName, stepName, type YpGate, type YpProject } from "@/lib/youtube-process/project";
import { StepDetail } from "./youtube-process-confirm";
import { errorMessage, type YpClient, type YpMember } from "./youtube-process-data";
import { Chip, UndoToast } from "./youtube-process-kpi";
import { YP_CONFIRM_EVENT } from "./use-youtube-confirm";

// 작업·컨펌 › 지금 할 일 (리키 화면 기획서 2026-12-23, 2~4쪽): what is my turn, in the order people wait for it, each finished where it is listed.
type Done = { key: string; what: string; title: string; undo: () => Promise<unknown> };
const GO: Record<OvTodo, string> = { ok: "보고 컨펌하기", fix: "고칠 곳 보기", retry: "다시 맡기기", result: "결과 보기", make: "시작하기" };
const SUM: [OvTodo, string][] = [["ok", "컨펌"], ["fix", "고칠 것"], ["retry", "막힌 일"], ["result", "AI 결과"], ["make", "만들 것"]];
const GROUPS: { key: string; label: string; tone: "down" | "same" | "up" | "warn"; states: OvState[] }[] = [
  { key: "stop", label: "막힘", tone: "down", states: ["blocked"] }, { key: "man", label: "사람 작업 중", tone: "same", states: ["human", "result"] },
  { key: "ai", label: "AI 일하는 중", tone: "up", states: ["ai"] }, { key: "wait", label: "대기 · 보류", tone: "warn", states: ["wait", "decide"] }];
const DAY = 86_400_000;
const gateWord = (project: YpProject, gate: YpGate) => gateName(gate, project.yp.topic.type).replace(/ (컨펌|확정)$/, "");
const eul = (word: string) => { const code = word.charCodeAt(word.length - 1) - 0xac00; return `${word}${code >= 0 && code <= 11171 && code % 28 ? "을" : "를"}`; };
/** "기획안(제목 · 썸네일 …)" → "기획안"; "만들어요" → "만들어 주세요"; "0분" → "방금". */
const short = (task: string) => task.replace(/\s*\(.*\)$/, "");
const please = (text: string) => text.endsWith("주세요") ? text : text.replace(/요$/, " 주세요");
const past = (lead: string, since: string) => since === "0분째" ? "방금" : `${lead} ${since.replace("째", "")}`;
const nextStep = (project: YpProject, gate: YpGate) => { const stage = nextStage(gate, project.yp); return stage === "done" ? "완료" : stepName(YP_STAGE_INDEX[stage], project.yp.topic.type); };

export function NowWork({ rows, projects, members, client, me, clock, canConfirm, reload, children }: {
  rows: OvRow[]; projects: YpProject[]; members: YpMember[]; client: YpClient; me: string; clock: number; canConfirm: boolean; reload: () => Promise<void>; children?: ReactNode;
}) {
  // 홈 › 열기 names the row to show unfolded (?open=).
  const asked = useSearchParams().get("open"), [open, setOpen] = useState<string | null>(asked);
  const [group, setGroup] = useState("");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ text: string; undo?: Done; bad?: boolean } | null>(null);
  const [taken, setTaken] = useState<Done[]>([]);
  const [days, setDays] = useState<Record<string, string>>({});
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (asked) document.querySelector(".yp-now[data-on]")?.scrollIntoView({ block: "center" }); }, [asked]);
  useEffect(() => {
    let active = true;
    client.schedule().then(({ items }) => { if (active) setDays(Object.fromEntries(items.map(item => [item.project.id, (item.publishAt ?? item.uploadPlan ?? "").slice(0, 10)]))); }, () => undefined);
    return () => { active = false; };
  }, [client]);
  const mine = useMemo(() => myTurns(rows), [rows]), others = rows.filter(row => !row.todo);
  const name = (id?: string | null) => members.find(member => member.id === id)?.name;
  const projectOf = (id: string) => projects.find(project => project.id === id);
  const opened = open === "-" ? null : (mine.find(row => row.id === open) ?? mine[0])?.id;
  /** 오늘 내가 끝낸 일: what I decided today, read from the videos themselves (so it survives a reload), and results taken since the screen opened. */
  const today = new Date(clock + 9 * 3_600_000).toISOString().slice(0, 10);
  const finished: Done[] = [...taken, ...projects.flatMap(project => (["topic", "draft", "review"] as YpGate[]).flatMap(gate => {
    const info = project.yp.gates[gate], word = { ok: "컨펌", changes: "수정 요청", hold: "보류" }[info?.state as string];
    if (!word || !info.decidedAt || info.decidedBy !== me || info.self || new Date(Date.parse(info.decidedAt) + 9 * 3_600_000).toISOString().slice(0, 10) !== today) return [];
    return [{ key: `${project.id}-${gate}`, what: `${gateWord(project, gate)} ${word}`, title: projectName(project), undo: () => client.confirm(project.id, gate, "revert", project.version) }];
  }))];
  const act = async (id: string, run: () => Promise<Done | void>, text: string) => {
    setBusy(true);
    try {
      const undo = await run();
      setToast({ text, ...(undo ? { undo } : {}) });
      setOpen(null);
      window.dispatchEvent(new Event(YP_CONFIRM_EVENT));
      await reload();
      title.current?.focus({ preventScroll: true });
    } catch (reason) { setToast({ text: errorMessage(reason), bad: true }); } finally { setBusy(false); }
  };
  const undo = (item: Done) => void act(item.key, async () => { await item.undo(); setTaken(list => list.filter(other => other.key !== item.key)); }, "되돌렸어요.");

  const line = (row: OvRow): [string, string, boolean] => {
    const project = projectOf(row.id), info = project && row.gate ? project.yp.gates[row.gate] : undefined, since = row.since ? elapsed(row.since, clock) : "", late = Boolean(row.since && clock - Date.parse(row.since) >= DAY);
    if (row.todo === "ok") return [project && row.gate ? `${eul(gateWord(project, row.gate))} 보고 컨펌해 주세요` : "스레드 글을 마지막으로 확인해 주세요", since ? `${name(info?.requestedBy) && info?.requestedBy !== me ? `${name(info?.requestedBy)} 님이 ` : ""}${since} 기다려요` : "", late];
    if (row.todo === "fix") return ["수정 요청 받은 곳을 고쳐 주세요", since ? `${name(info?.decidedBy) ? `${name(info?.decidedBy)} 님이 ` : ""}${info?.decidedAt ? elapsed(info.decidedAt, clock) : since} 기다려요` : "", Boolean(info?.decidedAt && clock - Date.parse(info.decidedAt) >= DAY)];
    if (row.todo === "retry") return [row.job ? `멈춘 AI 작업(${short(row.job.task)})을 다시 맡겨 주세요` : "막힌 곳을 고쳐 주세요", since ? `${since} 멈춤` : "", false];
    if (row.todo === "result") return [row.job ? `AI가 보낸 ${short(row.job.task)} 결과를 보고 골라 주세요` : "AI가 쓴 초안을 봐 주세요", since ? past("도착한 지", since) : "", false];
    return [project ? please(nextAction(project).text) : "이어서 써 주세요", since ? past("마지막으로 손댄 지", since) : "", false];
  };
  const body = (row: OvRow) => {
    const project = projectOf(row.id), info = project && row.gate ? project.yp.gates[row.gate] : undefined;
    if (row.todo === "ok" && project && row.gate && canConfirm) return <Decide key={row.id} row={row} project={project} gate={row.gate} client={client} busy={busy} act={act} />;
    if (row.todo === "result" && row.job?.id && row.job.report) {
      const { report, task } = row.job, job = row.job.id;
      return <><p className="yp-now-lead">{report.conclusion}</p>
        {report.did.length ? <dl className="yp-now-dl"><dt>AI가 한 일</dt><dd>{report.did.map(item => <div key={item}>{item}</div>)}</dd>{report.canon ? <><dt>정본 점검</dt><dd>{report.canon}</dd></> : null}</dl> : null}
        <div className="yp-now-do"><button type="button" className="yp-btn yp-pri" disabled={busy} onClick={() => void act(row.id, async () => {
          await client.adoptJob(job);
          const done = { key: job, what: `AI ${short(task)} 채택`, title: row.title, undo: () => client.adoptJob(job, "undo") };
          setTaken(list => [done, ...list]); return done;
        }, "채택했어요. 이어서 할 일이 목록에 생겨요.")}><Check size={16} aria-hidden="true" />채택하기</button>
          <Link className="yp-btn" href={row.href}>고치거나 다시 맡기기</Link><span className="yp-kpi-mut">이 결과를 그대로 쓰고, 이어서 할 일이 목록에 생겨요</span></div></>;
    }
    if (row.todo === "fix" && project) return <><div className="yp-now-ask"><small>{name(info?.decidedBy) ? `${name(info?.decidedBy)} 님` : "컨펌한 사람"}{info?.fields?.length ? ` · 고칠 곳: ${info.fields.map(field => gateFields(row.gate!, project.yp.topic.type)[field] ?? field).join(", ")}` : ""}</small>{info?.memo || "적힌 내용이 없어요"}</div>
      <div className="yp-now-do"><Link className="yp-btn yp-pri" href={row.href}><Pencil size={15} aria-hidden="true" />고치러 가기</Link><span className="yp-kpi-mut">고친 뒤 ‘컨펌 요청’을 누르면 다시 보내져요</span></div></>;
    if (row.todo === "retry" && row.job?.id && row.job.status !== "done") { const { id, executor, status } = row.job; return <><p className="yp-kpi-mut">{status === "active" ? "AI가 하던 중에 답이 끊겼어요." : "AI가 끝내지 못하고 멈췄어요."}</p>
      <div className="yp-now-do">{executor ? null : <button type="button" className="yp-btn yp-pri" disabled={busy} onClick={() => void act(row.id, async () => { await client.adoptJob(id, "retry"); }, "다시 맡겼어요. 끝나면 ‘AI 결과’로 와요.")}><RotateCcw size={15} aria-hidden="true" />다시 맡기기</button>}
        <Link className={`yp-btn${executor ? " yp-pri" : ""}`} href={row.href}>직접 하기</Link><span className="yp-kpi-mut">{executor ? "화면에서 비용을 확인하고 다시 만들어 주세요" : "누르면 AI가 처음부터 다시 해요"}</span></div></>; }
    return <div className="yp-now-do"><Link className="yp-btn yp-pri" href={row.href}>{row.channel === "threads" ? "스레드 열기" : project && row.todo === "make" ? `${nextAction(project).button} 화면 열기` : "화면 열기"}<ChevronRight size={15} aria-hidden="true" /></Link></div>;
  };
  const other = (row: OvRow) => { const project = projectOf(row.id), info = project && row.gate ? project.yp.gates[row.gate] : undefined;
    return info?.state === "wait" ? `${name(info.requestedTo) ? `${name(info.requestedTo)} 님이 ` : ""}${gateWord(project!, row.gate!)} 컨펌할 차례` : `${row.state === "human" && name(row.assigneeId) ? `${name(row.assigneeId)} 님 · ` : ""}${row.now.replace(/ · \d+(분|시간|일)째$/, "").replace(/^다음: /, "")}`; };
  const shown = GROUPS.find(item => item.key === group), sum = SUM.flatMap(([todo, label]) => { const n = mine.filter(row => row.todo === todo).length; return n ? [`${label} ${n}`] : []; }).join(" · ");
  return <div className="yp-kpi">
    <section className="yp-kpi-panel" aria-label="지금 할 일"><div className="yp-kpi-ph"><h2 ref={title} tabIndex={-1}>지금 할 일 {mine.length}건</h2>{mine.length ? <span>{sum}{mine.length > 1 && ["ok", "fix"].includes(mine[0].todo!) ? " · 기다리는 사람이 있는 일부터 보여요" : ""}</span> : null}{children}</div>
      {mine.length ? <ol className="yp-now-list">{mine.map((row, i) => { const [say, wait, late] = line(row), on = row.id === opened;
        return <li key={row.id} className="yp-now" data-on={on || undefined}><button type="button" className="yp-now-head" aria-expanded={on} onClick={() => setOpen(on ? "-" : row.id)}><i aria-hidden="true">{i + 1}</i>
          <span className="yp-now-say"><b>{say}</b><small>{row.title} · {TOPIC_PLATFORMS[row.channel].label}{days[row.id] ? <> · <span className="yp-now-day">올릴 날 {md(days[row.id])}</span></> : null}</small></span>
          <span className="yp-now-wait" data-late={late || undefined}>{wait}</span><span className="yp-now-go">{on ? "접기" : GO[row.todo!]}{on ? null : <ChevronRight size={14} aria-hidden="true" />}</span></button>{on ? <div className="yp-now-body">{body(row)}</div> : null}</li>; })}</ol>
        : <div className="yp-now-none"><b>{finished.length ? "지금 할 일을 모두 끝냈어요" : "지금 내 차례인 일이 없어요"}</b><span className="yp-kpi-mut">새 일이 오면 메뉴의 ‘작업·컨펌’ 옆에 숫자로 보여요</span></div>}</section>
    {finished.length ? <section className="yp-kpi-panel" aria-label="오늘 내가 끝낸 일"><div className="yp-kpi-ph"><h2>오늘 내가 끝낸 일 {finished.length}건</h2></div>
      {finished.map(item => <div key={item.key} className="yp-kpi-agenda"><span><b>{item.what}</b><small>{item.title}</small></span><button type="button" className="yp-lnk" disabled={busy} onClick={() => undo(item)}>되돌리기</button></div>)}</section> : null}
    {others.length ? <section className="yp-kpi-panel" aria-label="다른 사람 차례"><div className="yp-kpi-ph"><h2>다른 사람 차례 {others.length}건</h2><span>궁금할 때만 눌러 보세요</span>
      <div className="yp-kpi-chips">{GROUPS.map(item => { const n = others.filter(row => item.states.includes(row.state)).length; return n ? <button key={item.key} type="button" aria-pressed={group === item.key} aria-expanded={group === item.key} onClick={() => setGroup(group === item.key ? "" : item.key)}>{item.label} {n}</button> : null; })}</div></div>
      {shown ? others.filter(row => shown.states.includes(row.state)).map(row => <div key={row.id} className="yp-now-other"><Chip tone={shown.tone}>{shown.label}</Chip><Link href={row.href}><b>{row.title}</b> <small>{TOPIC_PLATFORMS[row.channel].label}</small></Link><span>{other(row)}</span><span className="yp-kpi-mut">{row.since ? elapsed(row.since, clock) : ""}</span></div>) : null}</section> : null}
    <UndoToast toast={toast} busy={busy} close={() => setToast(null)} undo={toast?.undo ? () => undo(toast.undo!) : undefined} />
  </div>;
}

/** 컨펌하기 · 수정 요청 · 보류 on what was sent; the send button says what is still missing. */
function Decide({ row, project, gate, client, busy, act }: { row: OvRow; project: YpProject; gate: YpGate; client: YpClient; busy: boolean; act: (id: string, run: () => Promise<Done | void>, text: string) => Promise<void> }) {
  const [mode, setMode] = useState<"changes" | "hold" | "">(""), [fields, setFields] = useState<string[]>([]), [text, setText] = useState("");
  const area = useRef<HTMLTextAreaElement>(null), word = gateWord(project, gate), next = nextStep(project, gate), topic = project.yp.topic;
  const send = (action: "ok" | "changes" | "hold") => act(row.id, async () => {
    const saved = await client.confirm(project.id, gate, action, project.version, action === "changes" ? { fields, memo: text.trim() } : action === "hold" ? { reason: text.trim() } : {});
    return { key: `${project.id}-${gate}`, what: "", title: row.title, undo: () => client.confirm(saved.id, gate, "revert", saved.version) };
  }, action === "ok" ? `컨펌했어요. ‘${next}’ 단계가 열려요.` : action === "changes" ? "수정 요청을 보냈어요." : "보류로 옮겼어요. 담당자에게 까닭이 보여요.");
  const missing = mode === "changes" && !fields.length ? "고칠 곳을 골라 주세요" : !text.trim() ? mode === "changes" ? "고칠 내용을 적어 주세요" : "까닭을 적어 주세요" : "";
  const submit = (event: FormEvent) => { event.preventDefault(); if (missing) { if (mode === "hold" || fields.length) area.current?.focus(); return; } void send(mode as "changes"); };
  const pick = (value: "changes" | "hold") => { setMode(mode === value ? "" : value); setFields([]); setText(""); };
  return <>
    {gate === "topic" ? <dl className="yp-now-dl"><dt>주제</dt><dd>{project.title}</dd>{topic.target ? <><dt>정밀 타겟</dt><dd>{topic.target}</dd></> : null}{topic.note ? <><dt>전달 사항</dt><dd>{topic.note}</dd></> : null}</dl> : <StepDetail project={project} gate={gate} client={client} />}
    <Link className="yp-lnk" href={row.href}>{gate === "review" ? "최종 검토 화면에서 보기" : `${word} 전체 보기`}<ChevronRight size={14} aria-hidden="true" /></Link>
    <div className="yp-now-do"><button type="button" className={`yp-btn${mode ? "" : " yp-pri"}`} disabled={busy} onClick={() => void send("ok")}><Check size={16} aria-hidden="true" />컨펌하기</button>
      <button type="button" className="yp-btn" aria-expanded={mode === "changes"} disabled={busy} onClick={() => pick("changes")}>수정 요청</button><button type="button" className="yp-btn" aria-expanded={mode === "hold"} disabled={busy} onClick={() => pick("hold")}>보류</button>
      <span className="yp-kpi-mut">컨펌하면 ‘{next}’ 단계가 열려요. 되돌릴 수 있어요</span></div>
    {mode ? <form className="yp-now-form" onSubmit={submit}>
      {mode === "changes" ? <fieldset><legend>고칠 곳 (하나 이상)</legend><div className="yp-kpi-chips">{Object.entries(gateFields(gate, topic.type)).filter(([key]) => !(key === "make.thumbs" && topic.type === "short")).map(([key, label]) => <button key={key} type="button" aria-pressed={fields.includes(key)}
        onClick={() => setFields(list => list.includes(key) ? list.filter(item => item !== key) : [...list, key])}>{label}</button>)}</div></fieldset> : null}
      <label className="yp-kpi-f">{mode === "changes" ? "무엇을 어떻게 고치면 좋을까요?" : "보류하는 까닭 한 줄"}<textarea ref={area} className="yp-in" rows={mode === "changes" ? 3 : 1} maxLength={mode === "changes" ? 1000 : 300} value={text} onChange={event => setText(event.target.value)}
        placeholder={mode === "changes" ? "예: 제목을 영상에서 실제로 말하는 내용으로 바꿔 주세요" : "예: 다음 달 기획과 겹쳐요"} /></label>
      <div className="yp-now-do"><button type="submit" className="yp-btn yp-pri" aria-disabled={Boolean(missing)} disabled={busy}>{missing || (mode === "changes" ? "수정 요청 보내기" : "보류하기")}</button>
        <span className="yp-kpi-mut">{mode === "changes" ? "담당자에게 알림이 가고, 고치면 다시 컨펌하러 와요" : "담당자에게 까닭이 보이고 ‘대기 · 보류’로 옮겨져요"}</span></div></form> : null}</>;
}
