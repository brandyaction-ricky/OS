"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Check } from "lucide-react";
import { gateFields, gateName } from "@/lib/youtube-process/confirm";
import { projectName, stepHref, kindLabel, type YpGate, type YpProject } from "@/lib/youtube-process/project";
import { directionKey } from "@/lib/youtube-process/direction";
import { finalPair, LOOK_LINE, LOOK_NAME, PLAN_FIELD, PURPOSE_LINE, purposeName, SLOTS, ypLook, type YpShortScript } from "@/lib/youtube-process/stages";
import { checkShortScript } from "@/lib/youtube-process/short-script";
import { useSession } from "./session-provider";
import { YP_CONFIRM_EVENT } from "./use-youtube-confirm";
import { errorMessage, youtubeProcessClient, type YpBundle, type YpClient, type YpMember } from "./youtube-process-data";
import { YtCard, YtLookPicker } from "./youtube-process-media";
import { FlowView } from "./youtube-process-toc";
import { FitLine } from "./youtube-process-direction";
import { SourceBox, TitleRuleNote, useRefFacts, useTitleRules } from "./youtube-process-refs";
import { ShortConfirmDetail } from "./youtube-process-short";
import { ShortsLog } from "./youtube-process-shorts";
import { clipConfirmed, clipParts, clipSeconds, formatParts } from "@/lib/youtube-process/short";
import type { OsRecord } from "@/lib/record-types";

// PD 컨펌 (owner decision 2026-10-26) and 쇼츠 확정 (2026-10-25): the PD confirms; the 대표 reads it here, leaves notes, and sends a step
// back only when it must. 컨펌 대기: what a PD asked the 대표 to confirm instead (컨펌 요청, 2026-11-02).
const TABS = [["self", "PD 컨펌"], ["wait", "컨펌 대기"], ["done", "내가 처리한 것"], ["hold", "보류함"], ["shorts", "쇼츠 확정"]] as const;
type Tab = (typeof TABS)[number][0];
const when = (iso?: string) => { if (!iso) return ""; const date = new Date(iso); return `${date.getMonth() + 1}/${date.getDate()} ${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`; };
const days = (iso?: string) => iso ? Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 86_400_000)) : 0;
const RESULT: Record<string, string> = { ok: "OK", changes: "수정 요청", hold: "보류", wait: "대기" };
const RESULT_TONE: Record<string, string> = { ok: "yp-ok", changes: "yp-warn", hold: "yp-bad" };

/**
 * OK · 수정 요청 · 보류 for a waiting gate (S10 아래 막대, S10-1, S10-2). Shared by the confirm menu and the project screen; `list` draws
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

/** S10 대표 메뉴 › 컨펌: what PDs confirmed (newest first), older requests still waiting, what I decided (with 결정 되돌리기), and holds. */
export function YoutubeConfirmScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const tab = (TABS.some(([key]) => key === params.get("tab")) ? params.get("tab") : "self") as Tab;
  const selectedKey = params.get("item");
  const { accessToken, demo } = useSession();
  const client = useMemo(() => youtubeProcessClient(accessToken, demo), [accessToken, demo]);
  const [items, setItems] = useState<{ project: YpProject; gate: YpGate }[] | null>(null);
  const [counts, setCounts] = useState<Record<Tab, number>>({ self: 0, wait: 0, done: 0, hold: 0, shorts: 0 });
  const [members, setMembers] = useState<YpMember[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    if (!client) return;
    setError("");
    try {
      const [self, wait, done, hold, shorts, people] = await Promise.all([client.confirmList("self"), client.confirmList("wait"), client.confirmList("done"), client.confirmList("hold"), client.confirmList("shorts"), client.members().catch(() => [])]);
      setCounts({ self: self.length, wait: wait.length, done: done.length, hold: hold.length, shorts: shorts.length });
      setItems({ self, wait, done, hold, shorts }[tab]); setMembers(people);
    } catch (reason) { setError(errorMessage(reason)); }
  }, [client, tab]);
  useEffect(() => { void load(); }, [load]);
  const go = (next: Record<string, string | null>) => {
    const query = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(next)) if (value === null) query.delete(key); else query.set(key, value);
    router.replace(`/content/confirm?${query}`);
  };
  const selected = items?.find(item => item.project.id === selectedKey) ?? null;
  const refFacts = useRefFacts(client, (selected?.project.yp.topic.refs ?? []).filter(ref => !ref.title));
  const pd = (id: string | null) => members.find(member => member.id === id)?.name ?? "—";
  async function revert(item: { project: YpProject; gate: YpGate }) {
    if (!client) return;
    setBusy(true); setError("");
    try { await client.confirm(item.project.id, item.gate, "revert", item.project.version); await load(); }
    catch (reason) { setError(errorMessage(reason)); } finally { setBusy(false); }
  }

  return <>
    <div className="yp-tabs" role="tablist" aria-label="컨펌 목록">{TABS.map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={tab === key} className={`yp-tab${tab === key ? " yp-on" : ""}`} onClick={() => go({ tab: key, item: null })}>{label}<em>{counts[key]}</em></button>)}</div>
    {error ? <div className="yp-note yp-warn" role="alert"><div>{error} <button type="button" className="yp-btn yp-sm" onClick={() => void load()}>다시 불러오기</button></div></div> : null}
    <div className={`yp-cf${selected ? " yp-detail" : ""}`}>
      <div className="yp-cf-list">
        {items === null && !error ? <p className="yp-hint" role="status">불러오는 중이에요…</p>
          : items?.length ? items.map(({ project, gate }) => { const info = project.yp.gates[gate]; return <button key={`${project.id}-${gate}`} type="button" className={`yp-ci${selected?.project.id === project.id ? " yp-on" : ""}`} onClick={() => go({ item: project.id })}>
            <div className="yp-ci-top"><span className="yp-tag yp-acc">{gateName(gate, project.yp.topic.type).replace(" 컨펌", "")}</span><span className="yp-sp" />
              {tab === "self" ? <span className="yp-tag yp-ok">PD 컨펌{project.yp.notes?.some(note => note.gate === gate) ? " · 노트 있음" : ""}</span>
                : tab === "wait" ? <span className={days(info.requestedAt) >= 2 ? "yp-late" : ""}>{days(info.requestedAt) ? `${days(info.requestedAt)}일째` : "오늘"}</span>
                : tab === "hold" ? <span className="yp-tag yp-bad">보류</span>
                : tab === "shorts" ? <span>{when(project.yp.shortsLog?.at(-1)?.at)} · {project.yp.shortsLog?.at(-1)?.kind === "comment" ? "코멘트" : "확정"}</span> : <span className={`yp-tag ${RESULT_TONE[info.state] ?? ""}`}>{RESULT[info.state]}</span>}</div>
            <div className="yp-ci-t">{projectName(project)}</div>
            <div className="yp-ci-m"><span>{pd(project.assigneeId)}</span>{info.requestedAt ? <span>{when(info.requestedAt)} {info.self ? "컨펌" : gate === "shorts" ? "확정" : "요청"}</span> : null}{"revertedFrom" in info && info.revertedFrom ? <span className="yp-tag yp-warn">되돌린 건</span> : null}{info.reason ? <span>사유: {info.reason}</span> : null}</div>
          </button>; })
          : <div className="yp-locked"><Check size={18} className="yp-i" aria-hidden="true" /><div><b>비어 있어요</b><p>{tab === "self" ? "PD가 컨펌하면 여기에 쌓이고 알림이 가요." : tab === "wait" ? "남은 요청이 없어요." : "아직 없어요."}</p></div></div>}
      </div>
      <div className="yp-cf-view">{selected ? (() => { const { project, gate } = selected; const info = project.yp.gates[gate] as typeof project.yp.gates[YpGate] & { pdReply?: string }; return <div className="yp-cv">
        <div className="yp-cv-h"><button type="button" className="yp-ib" aria-label="목록으로" onClick={() => go({ item: null })}><ArrowLeft size={18} /></button><span className="yp-tag yp-acc">{gateName(gate, project.yp.topic.type)}</span><span className="yp-hint">{pd(project.assigneeId)}{info.requestedAt ? ` · ${when(info.requestedAt)} ${info.self ? "컨펌" : gate === "shorts" ? "확정" : "요청"}` : ""}</span></div>
        <div className="yp-cv-b">
          <h2>{projectName(project)}</h2>
          {gate !== "topic" && client ? <StepDetail project={project} gate={gate} client={client} /> : null}
          <dl className="yp-kv"><dt>유형</dt><dd>{kindLabel(project) || "—"}</dd><dt>담당 PD</dt><dd>{pd(project.assigneeId)}</dd>
            <dt>정밀 타겟</dt><dd>{project.yp.topic.target || "—"}</dd>
            {project.yp.topic.refs.length ? <><dt>참고 영상</dt><dd>{project.yp.topic.refs.map(ref => <div key={ref.url}><a href={ref.url} target="_blank" rel="noreferrer">{ref.title ?? refFacts(ref)?.title ?? ref.url}</a></div>)}</dd></> : null}
            <dt>전달 사항</dt><dd>{project.yp.topic.note || "없음"}</dd></dl>
          {info.pdReply ? <p className="yp-reply-note"><b>PD 답글</b> · 고친 칸 없이 다시 요청: “{info.pdReply}”</p> : null}
          <p><Link className="yp-lnk" href={stepHref(gate === "topic" ? 0 : gate === "draft" ? 1 : gate === "shorts" ? 6 : 4, project.id)}>{{ topic: "주제", draft: "기획안", review: "최종 검토", shorts: "쇼츠" }[gate]} 화면에서 보기 →</Link></p>
        </div>
        {tab === "self" && client ? <div style={{ padding: "0 16px 12px" }}><SelfActions project={project} gate={gate} client={client} onDone={next => {
            if (next) setItems(list => list?.map(item => item.project.id === next.id && item.gate === gate ? { project: next, gate } : item) ?? list); else { go({ item: null }); void load(); } }} /></div>
          : tab === "shorts" && client ? <div style={{ padding: "0 16px 12px" }}><ShortsLog project={project} client={client} compact onSaved={() => void load()} onError={reason => setError(errorMessage(reason))} /></div>
          : tab === "wait" && client ? <ConfirmActions project={project} gate={gate} client={client} onDone={() => { go({ item: null }); void load(); }} />
          : tab === "hold" ? <div className="yp-abar"><span className="yp-abar-msg">보류한 건이에요. 담당 PD가 손보고 컨펌하면 PD 컨펌으로 와요.</span></div>
            : <div className="yp-abar"><span className="yp-abar-msg">결과: <b>{RESULT[info.state]}</b> · {when(info.decidedAt)}</span>
              {info.state === "ok" ? <button type="button" className="yp-btn" disabled={busy} onClick={() => void revert(selected)}>결정 되돌리기</button> : null}</div>}
      </div>; })() : null}</div>
    </div>
  </>;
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

