"use client";
import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Check, ChevronRight, Pause } from "lucide-react";
import { CONFIRM_FRESH_DAYS, confirmLog, gateFields, gateName } from "@/lib/youtube-process/confirm";
import { projectName, stepHref, kindLabel, type YpGate, type YpProject } from "@/lib/youtube-process/project";
import { directionKey } from "@/lib/youtube-process/direction";
import { finalPair, LOOK_LINE, LOOK_NAME, PLAN_FIELD, PURPOSE_LINE, purposeName, SLOTS, ypLook, type YpShortScript } from "@/lib/youtube-process/stages";
import { checkShortScript } from "@/lib/youtube-process/short-script";
import { YP_CONFIRM_EVENT } from "./use-youtube-confirm";
import { errorMessage, type YpBundle, type YpClient, type YpMember } from "./youtube-process-data";
import { YtCard, YtLookPicker } from "./youtube-process-media";
import { FlowView } from "./youtube-process-toc";
import { FitLine } from "./youtube-process-direction";
import { SourceBox, TitleRuleNote, useRefFacts, useTitleRules } from "./youtube-process-refs";
import { ShortConfirmDetail } from "./youtube-process-short";
import { ShortsLog } from "./youtube-process-shorts";
import { clipConfirmed, clipParts, clipSeconds, formatParts } from "@/lib/youtube-process/short";
import type { OsRecord } from "@/lib/record-types";

// The PD confirms (owner decision 2026-10-26), or asks an approver (컨펌 요청, 2026-11-02) who decides in 작업·컨펌 › 할 일. The 대표 reads what
// was confirmed in 컨펌 기록 beside it, leaves notes, and sends a step back only when it must.
type LogRow = ReturnType<typeof confirmLog<YpProject>>["fresh"][number];
const PAST_PAGE = 20;
const stepName = (gate: YpGate, project: YpProject) => gateName(gate, project.yp.topic.type).replace(/ (컨펌|확정)$/, "");
const when = (iso?: string) => { if (!iso) return ""; const date = new Date(iso); return `${date.getMonth() + 1}/${date.getDate()} ${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`; };
const RESULT = { ok: "컨펌", changes: "수정 요청", hold: "보류" };

/**
 * OK · 수정 요청 · 보류 for a waiting gate (S10 아래 막대, S10-1, S10-2). Shared by the overview card and the project screen; `list` draws
 * the three as numbered choices (한눈에 보기 확인 카드, 리키 관제실 시안 v0.1) with the same forms under them.
 */
export function ConfirmActions({ project, gate, client, onDone, list = false, changesOnly = false }: { project: YpProject; gate: YpGate; client: YpClient; onDone: (next: YpProject) => void; list?: boolean; changesOnly?: boolean }) {
  const [mode, setMode] = useState<"changes" | "hold" | null>(null);
  const [fields, setFields] = useState<string[]>([]);
  const [memo, setMemo] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (action: "ok" | "changes" | "hold") => {
    setBusy(true); setError("");
    try {
      onDone(await client.confirm(project.id, gate, action, project.version, action === "changes" ? { fields, memo } : action === "hold" ? { reason } : {}));
      window.dispatchEvent(new Event(YP_CONFIRM_EVENT));
      setMode(null); setFields([]); setMemo(""); setReason("");
    } catch (reason) { setError(errorMessage(reason)); } finally { setBusy(false); }
  };
  return <>
    {changesOnly ? <button type="button" className="yp-btn yp-lg" disabled={busy} aria-expanded={mode === "changes"} onClick={() => setMode(mode === "changes" ? null : "changes")}>수정 요청</button> : list ? <div className="yp-cf-opts" role="group" aria-label="고를 것">
      <button type="button" className="yp-cf-opt" disabled={busy} onClick={() => void run("ok")}><span aria-hidden="true">1</span>컨펌</button>
      <button type="button" className="yp-cf-opt" disabled={busy} aria-expanded={mode === "changes"} onClick={() => setMode(mode === "changes" ? null : "changes")}><span aria-hidden="true">2</span>수정 요청</button>
      <button type="button" className="yp-cf-opt" disabled={busy} aria-expanded={mode === "hold"} onClick={() => setMode(mode === "hold" ? null : "hold")}><span aria-hidden="true">3</span>보류</button>
    </div> : <div className="yp-abar">
      <span className="yp-abar-msg">{gate === "review" ? `대표 OK가 나야 ${["short", "card"].includes(project.yp.topic.type ?? "") ? "내보내기로" : "업로드로"} 넘어가요` : "OK를 누르면 다음 단계가 바로 열려요"}</span>
      <button type="button" className="yp-btn" disabled={busy} aria-expanded={mode === "hold"} onClick={() => setMode(mode === "hold" ? null : "hold")}>보류</button>
      <button type="button" className="yp-btn" disabled={busy} aria-expanded={mode === "changes"} onClick={() => setMode(mode === "changes" ? null : "changes")}>수정 요청</button>
      <button type="button" className="yp-btn yp-pri yp-lg" disabled={busy} onClick={() => void run("ok")}><Check size={16} aria-hidden="true" />OK</button>
    </div>}
    {mode === "changes" ? <form className="yp-card yp-confirm-form" onSubmit={event => { event.preventDefault(); void run("changes"); }}>
      <b>고칠 칸 (하나 이상)</b>
      {/* 로건 QA 10/30: a 숏폼 · 광고 has no 최종 썸네일 to point at. */}
      <div className="yp-confirm-fields">{Object.entries(gateFields(gate, project.yp.topic.type)).filter(([key]) => !(key === "make.thumbs" && project.yp.topic.type === "short")).map(([key, label]) => <label key={key} className="yp-chk2">
        <input type="checkbox" checked={fields.includes(key)} onChange={event => setFields(list => event.target.checked ? [...list, key] : list.filter(item => item !== key))} />{label}</label>)}</div>
      <label>메모 (필수)<textarea className="yp-in" id="yp-confirm-memo" rows={2} value={memo} onChange={event => setMemo(event.target.value)} placeholder="무엇을 어떻게 고치면 좋을지 써 주세요" /></label>
      <div><button type="submit" className="yp-btn yp-pri" disabled={busy || !fields.length || !memo.trim()}>수정 요청 보내기</button></div>
    </form> : null}
    {mode === "hold" ? <form className="yp-card yp-confirm-form" onSubmit={event => { event.preventDefault(); void run("hold"); }}>
      <label>보류 사유 (필수, 한 줄)<input className="yp-in" id="yp-confirm-reason" value={reason} onChange={event => setReason(event.target.value)} placeholder="예) 다음 달 기획과 겹쳐요" /></label>
      <div><button type="submit" className="yp-btn yp-pri" disabled={busy || !reason.trim()}>보류하기</button></div>
    </form> : null}
    {error ? <div className="yp-note yp-warn" role="alert"><div>{error}</div></div> : null}
  </>;
}

/** 노트 남기기 · 이 단계로 되돌리기 for a step the PD confirmed: a note tells the PD; a send-back reopens the step with the note as memo. */
function SelfActions({ project, gate, client, onDone }: { project: YpProject; gate: YpGate; client: YpClient; onDone: (next: YpProject | null) => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (action: "note" | "revert") => {
    setBusy(true); setError("");
    try { const next = await client.confirm(project.id, gate, action, project.version, text.trim() ? { memo: text.trim() } : {}); setText(""); onDone(action === "note" ? next : null); }
    catch (reason) { setError(errorMessage(reason)); } finally { setBusy(false); }
  };
  const notes = (project.yp.notes ?? []).filter(note => note.gate === gate);
  return <div className="yp-card yp-confirm-form">
    {notes.length ? <ul className="yp-gnotes">{notes.map(note => <li key={note.at}><b>{when(note.at)}</b> “{note.text}”</li>)}</ul> : null}
    <label>대표 노트 (PD에게 알림이 가요)<textarea className="yp-in" id="yp-self-note" rows={2} maxLength={1000} value={text} onChange={event => setText(event.target.value)} placeholder="좋은 점이나 다음에 챙길 점을 남겨요" /></label>
    <div><button type="button" className="yp-btn yp-pri" disabled={busy || !text.trim()} onClick={() => void run("note")}>노트 남기기</button>{" "}
      <button type="button" className="yp-btn" disabled={busy} onClick={() => { if (window.confirm(`${gateName(gate, project.yp.topic.type)} 단계로 되돌릴까요? 담당 PD가 고치고 다시 컨펌해요.`)) void run("revert"); }}>이 단계로 되돌리기</button></div>
    {error ? <div className="yp-note yp-warn" role="alert"><div>{error}</div></div> : null}
  </div>;
}

/** 컨펌 기록 (대표 2026-12-29): what was decided, one row per video, read where it is listed. Deciding on a request is only in 할 일. */
export function ConfirmLog({ projects, members, client, clock, reload, children }: {
  projects: YpProject[]; members: YpMember[]; client: YpClient; clock: number; reload: () => Promise<void>; children?: ReactNode;
}) {
  const [open, setOpen] = useState("");
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(0);
  const { fresh, past } = useMemo(() => confirmLog(projects, clock), [projects, clock]);
  const word = query.trim().toLocaleLowerCase("ko-KR"), hit = (row: LogRow) => projectName(row.project).toLocaleLowerCase("ko-KR").includes(word);
  const news = word ? fresh.filter(hit) : fresh, older = word ? past.filter(hit) : past, count = word ? Math.max(shown, PAST_PAGE) : shown;
  const list = (rows: LogRow[]) => <ol className="yp-now-list">{rows.map(row => { const id = row.project.id, on = open === id, last = row.steps[0], name = members.find(member => member.id === (last.by ?? row.project.assigneeId))?.name;
    return <li key={id} className="yp-now" data-on={on || undefined}><button type="button" className="yp-now-head" aria-expanded={on} onClick={() => setOpen(on ? "" : id)}><i aria-hidden="true">{row.held ? <Pause size={14} /> : <Check size={14} />}</i>
      <span className="yp-now-say"><b>{projectName(row.project)}</b><small>{name ? `${name} 님 · ` : ""}{[...row.steps].reverse().map(step => `${stepName(step.gate, row.project)} ${RESULT[step.state]}`).join(" · ")}{row.project.yp.notes?.length ? " · 노트 있음" : ""}</small></span>
      <span className="yp-now-wait" data-late={row.held || undefined}>{when(row.at)}</span><span className="yp-now-go">{on ? "접기" : "보기"}{on ? null : <ChevronRight size={14} aria-hidden="true" />}</span></button>
      {on ? <LogDetail row={row} members={members} client={client} reload={reload} close={() => setOpen("")} /> : null}</li>; })}</ol>;
  return <div className="yp-kpi">
    <section className="yp-kpi-panel" aria-label="최근 컨펌"><div className="yp-kpi-ph"><h2>최근 {CONFIRM_FRESH_DAYS}일 컨펌 {news.length}편</h2>{children}</div>
      {news.length ? list(news) : <div className="yp-now-none"><b>{word ? "찾는 영상이 최근 기록에 없어요" : "최근에 컨펌한 영상이 없어요"}</b></div>}</section>
    {past.length ? <section className="yp-kpi-panel" aria-label="지난 컨펌"><div className="yp-kpi-ph"><h2>지난 컨펌 {older.length}편</h2>
      <input type="search" className="yp-in yp-log-find" aria-label="컨펌 기록에서 영상 찾기" placeholder="영상 이름으로 찾기" value={query} onChange={event => setQuery(event.target.value)} /></div>
      {count ? list(older.slice(0, count)) : null}
      {older.length > count ? <button type="button" className="yp-btn yp-log-more" onClick={() => setShown(count + PAST_PAGE)}>{count ? `${Math.min(PAST_PAGE, older.length - count)}편 더 보기` : "지난 컨펌 펼치기"}</button> : null}
      {shown && !word ? <button type="button" className="yp-btn yp-ghost yp-log-more" onClick={() => setShown(0)}>접기</button> : null}</section> : null}
  </div>;
}

/** One video's decided steps: what was confirmed, the 대표 노트, and taking a decision back. */
function LogDetail({ row: { project, steps }, members, client, reload, close }: { row: LogRow; members: YpMember[]; client: YpClient; reload: () => Promise<void>; close: () => void }) {
  const [picked, setPicked] = useState<YpGate>((steps.find(item => item.state === "hold") ?? steps[0]).gate);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const step = steps.find(item => item.gate === picked) ?? steps[0], { gate } = step, info = project.yp.gates[gate], topic = project.yp.topic;
  const refFacts = useRefFacts(client, topic.refs.filter(ref => !ref.title));
  const name = (id?: string | null) => members.find(member => member.id === id)?.name ?? "—";
  const changed = () => { window.dispatchEvent(new Event(YP_CONFIRM_EVENT)); void reload(); };
  const revert = async () => {
    setBusy(true); setError("");
    try { await client.confirm(project.id, gate, "revert", project.version); close(); changed(); }
    catch (reason) { setError(errorMessage(reason)); } finally { setBusy(false); }
  };
  return <div className="yp-now-body">
    {steps.length > 1 ? <div className="yp-kpi-chips" role="group" aria-label="컨펌한 단계">{[...steps].reverse().map(item => <button key={item.gate} type="button" aria-pressed={item.gate === gate} onClick={() => setPicked(item.gate)}>{stepName(item.gate, project)}</button>)}</div> : null}
    {gate !== "topic" ? <StepDetail key={gate} project={project} gate={gate} client={client} /> : null}
    <dl className="yp-now-dl"><dt>{RESULT[step.state]}</dt><dd>{name(step.by ?? project.assigneeId)} · {when(step.at)}</dd>{step.state !== "ok" && (info.reason || info.memo) ? <><dt>까닭</dt><dd>{info.reason || info.memo}</dd></> : null}<dt>유형</dt><dd>{kindLabel(project) || "—"}</dd><dt>담당 PD</dt><dd>{name(project.assigneeId)}</dd><dt>정밀 타겟</dt><dd>{topic.target || "—"}</dd>
      {topic.refs.length ? <><dt>참고 영상</dt><dd>{topic.refs.map(ref => <div key={ref.url}><a href={ref.url} target="_blank" rel="noreferrer">{ref.title ?? refFacts(ref)?.title ?? ref.url}</a></div>)}</dd></> : null}
      {topic.note ? <><dt>전달 사항</dt><dd>{topic.note}</dd></> : null}</dl>
    <Link className="yp-lnk" href={stepHref(gate === "topic" ? 0 : gate === "draft" ? 1 : gate === "shorts" ? 6 : 4, project.id)}>{{ topic: "주제", draft: "기획안", review: "최종 검토", shorts: "쇼츠" }[gate]} 화면에서 보기<ChevronRight size={14} aria-hidden="true" /></Link>
    {gate === "shorts" ? <ShortsLog project={project} client={client} compact onSaved={changed} onError={reason => setError(errorMessage(reason))} />
      : step.state === "ok" && step.self ? <SelfActions key={gate} project={project} gate={gate} client={client} onDone={next => { if (!next) close(); changed(); }} />
      : <div className="yp-now-do"><button type="button" className="yp-btn" disabled={busy} onClick={() => void revert()}>결정 되돌리기</button><span className="yp-kpi-mut">되돌리면 ‘할 일’에서 다시 정할 수 있어요</span></div>}
    {error ? <div className="yp-note yp-warn" role="alert"><div>{error}</div></div> : null}
  </div>;
}

/** What the approver decides on for 기획안 (A · B · (C) as they look on YouTube, the 영상 흐름) and 최종 검토 (final, thumbnails, open feedback). */
export function StepDetail({ project, gate, client }: { project: YpProject; gate: YpGate; client: YpClient }) {
  const [bundle, setBundle] = useState<YpBundle | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [error, setError] = useState("");
  const titleRules = useTitleRules(client, gate === "draft" && (project.yp.topic.type === "live" || project.yp.topic.type === "anim"));
  useEffect(() => {
    let active = true;
    client.bundle(project.id).then(next => { if (active) setBundle(next); }, reason => { if (active) setError(errorMessage(reason)); });
    if (gate === "review") client.feedback(project.id).then(items => { if (active) setOpen(items.filter(item => item.status === "open" && !item.reaction).length); }, () => undefined);
    return () => { active = false; };
  }, [client, project.id, gate]);
  if (error) return <div className="yp-note yp-warn"><div>{error}</div></div>;
  if (!bundle) return <p className="yp-hint">불러오는 중이에요…</p>;
  const media = { client, bundle };
  if (gate === "shorts") return <ShortsScriptsDetail project={project} client={client} />;
  if (project.yp.topic.type === "short" && gate === "draft") return <ShortScriptDetail script={bundle.stages.shortScript.data} />;
  if (project.yp.topic.type === "short") return <ShortConfirmDetail client={client} bundle={bundle} open={open} />;
  const plan = bundle.stages.plan.data, look = ypLook(plan);
  const make = bundle.stages.make.data, dirKey = directionKey(project.yp.topic, plan.opening), gives = project.yp.topic.direction?.gives;
  const pairs = gate === "draft" ? plan.titles.slice(0, 3).map((title, index) => ({ slot: SLOTS[index], title: title.text, fit: title.fit, source: title.source, thumb: plan.thumbs[index] ?? null, path: null as string | null }))
      .filter(pair => pair.title || pair.thumb)
    : SLOTS.flatMap(slot => { const pair = finalPair(plan, make, slot); return pair ? [{ slot, title: pair.title, thumb: pair.thumb, path: make.thumbs[slot]?.path ?? null, pair }] : []; });
  const final = bundle.finals.at(-1);
  return <div style={{ marginBottom: 12 }}>
    <div className="yp-fld-h"><b>제목 · 썸네일 A · B · (C)</b><span className="yp-gq">{gate === "draft" ? "유튜브에서 보이는 모습" : "최종 썸네일. 컨펌본과 다르면 표시돼요"}</span></div>
    <div className="yp-yt-pick"><YtLookPicker /></div>
    <div className="yp-g3">{pairs.map(pair => <div key={pair.slot} className="yp-abc"><div className="yp-abc-h"><span className={`yp-ltag${pair.slot === "C" ? " yp-c" : ""}`}>{pair.slot}</span>
      {gate === "review" ? "pair" in pair && pair.pair.changed ? <span className="yp-tag yp-warn">컨펌본과 다름</span> : <span className="yp-tag yp-ok">컨펌본 그대로</span> : null}</div>
      <YtCard page={media} thumb={pair.thumb} path={pair.path} title={pair.title} />
      {gate === "draft" ? <><TitleRuleNote rules={titleRules} text={pair.title} /><TitleRuleNote rules={titleRules} text={pair.thumb?.copy ?? ""} thumb />
        <FitLine name={`제목 ${pair.slot}`} text={pair.title} fit={"fit" in pair ? pair.fit : undefined} dirKey={dirKey} /><FitLine name={`썸네일 ${pair.slot}`} text={pair.thumb?.copy} fit={pair.thumb?.fit} dirKey={dirKey} /></> : null}
      {"source" in pair && pair.source ? <div><b className="yp-lbl">제목</b><SourceBox name={`제목 ${pair.slot}`} source={pair.source} ours={pair.title} ourGives={gives} can={false} /></div> : null}
      {gate === "draft" && pair.thumb?.source ? <div><b className="yp-lbl">썸네일</b><SourceBox name={`썸네일 ${pair.slot}`} source={pair.thumb.source} ours={pair.thumb.copy ?? ""} ourGives={gives} thumb can={false} /></div> : null}
      {"pair" in pair && pair.pair.changed ? <p className="yp-hint" style={{ margin: 0 }}>컨펌본: {plan.confirmed?.[pair.slot]?.title}{plan.confirmed?.[pair.slot]?.thumb?.copy && plan.confirmed[pair.slot]!.thumb!.copy !== pair.pair.copy ? ` · 「${plan.confirmed[pair.slot]!.thumb!.copy}」` : ""}{pair.pair.reason ? <><br />바꾼 이유: {pair.pair.reason}</> : null}</p> : null}</div>)}</div>
    {gate === "draft" ? <div className="yp-field"><div className="yp-fld-h"><b>이 영상이 말할 것</b></div>{project.yp.topic.type === "anim" || project.yp.topic.type === "live" ? <FlowView md={plan.flow} /> : null}<ul className="yp-fl2">{project.yp.topic.role ? <li><b>영상 목적</b>{purposeName(project.yp.topic.role)} · {PURPOSE_LINE[project.yp.topic.role]}</li> : null}{project.yp.topic.type === "anim" ? <li><b>영상 형식</b>{look ? `${LOOK_NAME[look]} · ${LOOK_LINE[look]}` : "아직 안 고름"}</li> : null}{gives ? <li><b>해 주는 일</b>{gives}</li> : null}<li><b>{PLAN_FIELD.opening}</b>{plan.opening || "—"}</li><li><b>{PLAN_FIELD.body}</b><div style={{ whiteSpace: "pre-wrap" }}>{plan.body || "—"}</div></li><li><b>{PLAN_FIELD.closing}</b>{plan.closing || "—"}</li></ul>
      {plan.note ? <><div className="yp-fld-h" style={{ marginTop: 8 }}><b>전달 사항</b></div><p style={{ margin: 0 }}>{plan.note}</p></> : null}</div>
      : <dl className="yp-kv" style={{ gridTemplateColumns: "110px minmax(0,1fr)", marginTop: 12 }}><dt>최종본</dt><dd>{final ? `v${final.v} · ${final.source === "myin" ? "자동 제작" : final.name}${final.durationSeconds ? ` · ${Math.floor(final.durationSeconds / 60)}분 ${Math.round(final.durationSeconds % 60)}초` : ""}` : "—"}</dd>
        <dt>남은 피드백</dt><dd>{open === null ? "—" : `${open}개`}</dd></dl>}
  </div>;
}

/** A 숏폼's 대본 확정 (2026-10-28): the 통찰, the formula it used and the script as confirmed, with its length. */
function ShortScriptDetail({ script }: { script: YpShortScript }) {
  const text = script.confirmed?.text ?? script.text;
  const check = checkShortScript(text, { format: script.confirmed?.shortFormat ?? script.shortFormat });
  return <div style={{ marginBottom: 12 }}>
    <dl className="yp-kv" style={{ gridTemplateColumns: "64px minmax(0,1fr)" }}>
      <dt>통찰</dt><dd>{script.insight || "—"}</dd>
      <dt>헤드 카피</dt><dd>{script.headCopy || "—"}</dd>
      <dt>쓴 공식</dt><dd>{script.formula || "—"}</dd>
      <dt>길이</dt><dd>{check.chars}자 · 약 {check.seconds}초 · {check.lines}줄</dd></dl>
    <div style={{ whiteSpace: "pre-wrap", fontSize: 14, lineHeight: 1.7, marginTop: 8 }}>{text || "—"}</div>
  </div>;
}

/** 쇼츠 확정 (owner decision 2026-10-25): every picked script — copy, first 3 seconds, the longform parts in play order, description. */
function ShortsScriptsDetail({ project, client }: { project: YpProject; client: YpClient }) {
  const [clips, setClips] = useState<OsRecord[] | null>(null);
  useEffect(() => {
    let active = true;
    client.clips(project.id).then(rows => { if (active) setClips(rows.filter(row => row.metadata?.selected !== false)); }, () => { if (active) setClips([]); });
    return () => { active = false; };
  }, [client, project.id]);
  if (!clips) return <p className="yp-hint">불러오는 중이에요…</p>;
  return <div style={{ marginBottom: 12 }}>
    <div className="yp-fld-h"><b>쇼츠 대본 {clips.length}편</b><span className="yp-gq">고칠 점은 아래 코멘트로</span></div>
    <ol className="yp-fl2">{clips.map(clip => { const parts = clipParts(clip.metadata); return <li key={clip.id}>
      <b>{clip.title}</b>{clip.metadata?.kind ? <span className="yp-tag" style={{ marginLeft: 6 }}>{String(clip.metadata.kind)}</span> : null}
      {clipConfirmed(project.yp.shortsConfirmed, clip) ? <span className="yp-tag yp-ok" style={{ marginLeft: 6 }}>확정</span> : project.yp.shortsConfirmed?.clips[clip.id] ? <span className="yp-tag yp-warn" style={{ marginLeft: 6 }}>확정 뒤 바뀜</span> : <span className="yp-tag" style={{ marginLeft: 6 }}>확정 전</span>}
      <div className="yp-muted" style={{ fontSize: 14 }}>구간 {formatParts(parts)} · {Math.round(clipSeconds(parts))}초</div>
      {clip.metadata?.hook ? <div style={{ fontSize: 14 }}>첫 3초: “{String(clip.metadata.hook)}”</div> : null}
      {clip.metadata?.desc ? <div className="yp-muted" style={{ fontSize: 14, whiteSpace: "pre-line" }}>설명: {String(clip.metadata.desc)}</div> : null}
      {clip.metadata?.reason ? <div className="yp-muted" style={{ fontSize: 13 }}>왜: {String(clip.metadata.reason)}</div> : null}
    </li>; })}</ol>
  </div>;
}

