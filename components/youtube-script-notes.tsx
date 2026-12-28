"use client";
import { useState } from "react";
import { MessageSquare, Sparkles } from "lucide-react";
import { noteSpan, noteSpot, passageBusy, samePassage, type YpFormat, type YpScriptNote } from "@/lib/youtube-process/stages";
import { CanonFeedback } from "./canon-feedback";

const MAX_PICK = 20;
const STATE: Record<YpScriptNote["state"], string> = { open: "의견", proposed: "수정안 도착", applied: "반영함", dismissed: "반영 안 함" };
/** 지난 안: folded under the note that went to 내 AI or into the 원고 for the same passage (a paragraph bundle says so). */
const stateLabel = (note: YpScriptNote, notes: YpScriptNote[]) => !note.past ? STATE[note.state]
  : notes.find(item => item.id === note.past)?.members?.includes(note.id) ? "문단 묶음으로 보냄" : "지난 안";
const day = (iso: string) => new Date(iso).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });

/**
 * 구간 의견 모아 보기 (수정 요청 2026-11-12): every comment on a passage of the 원고 with who wrote it, on which version and where it
 * stands. Several can go to 내 AI at once; an AI 수정안 sits beside the original until the PD applies it or sets it aside.
 */
export function ScriptNotes({ notes, script, editable, busy, inJob, jobOpen, onState, onApply, onApplyAll, onAsk, onShow, projectId, format }: {
  notes: YpScriptNote[]; script: string; editable: boolean; busy: boolean;
  /** 원고 피드백 → 정본 (대표 2026-12-07): any comment can become a 정본 rule, whoever reads it. */
  projectId: string; format: YpFormat;
  /** Notes in the 내 AI job that is still waiting or running. */
  inJob: string[]; jobOpen: boolean;
  onState: (id: string, state: "open" | "dismissed") => void; onApply: (note: YpScriptNote) => void; onApplyAll: (ids: string[]) => void;
  /** fresh: 「새로 받기」 over a 수정안 that came and is not in the 원고 yet. */
  onAsk: (ids: string[], fresh?: boolean) => void; onShow: (note: YpScriptNote) => void;
}) {
  const [chosen, setChosen] = useState<string[]>([]);
  const live = notes.filter(note => note.state === "open" || note.state === "proposed");
  const ended = notes.filter(note => note.state === "applied" || note.state === "dismissed");
  // 같은 문장 (직원 요청 2026-12-17): a passage being written or with a 수정안 not yet in the 원고 is not picked again — 「새로 받기」 asks anew.
  const pickable = live.filter(note => !passageBusy(script, notes, note.id, inJob) && "at" in noteSpot(script, note)).map(note => note.id);
  const picked = chosen.filter(id => pickable.includes(id));
  // 모두 고르기 (요청 2026-12-28): one request takes 20 (the job's own limit), so more than that goes in the order shown.
  const most = pickable.slice(0, MAX_PICK), everyone = most.length > 0 && most.every(id => picked.includes(id));
  const toggle = (id: string) => setChosen(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id].slice(-MAX_PICK));
  // 「전부 반영」: every arrived 수정안, the newest where two meet on one passage (the other folds away as 지난 안).
  const all = live.filter(note => note.state === "proposed" && !inJob.includes(note.id)).flatMap(note => { const span = noteSpan(script, note); return span ? [{ note, span }] : []; })
    .sort((a, b) => (b.note.proposal?.at ?? "").localeCompare(a.note.proposal?.at ?? ""))
    .reduce<{ note: YpScriptNote; span: { from: number; to: number } }[]>((kept, item) => kept.some(k => k.span.from < item.span.to && item.span.from < k.span.to) ? kept : [...kept, item], [])
    .map(item => item.note.id);
  // Notes on one passage sit together, so stacked 지적 read as one sentence's.
  const groups = live.reduce<YpScriptNote[][]>((rows, note) => { const row = rows.find(group => samePassage(script, group[0], note)); if (row) row.push(note); else rows.push([note]); return rows; }, []);
  const row = (note: YpScriptNote) => {
    const spot = noteSpot(script, note), working = inJob.includes(note.id);
    return <li key={note.id} id={`snote-${note.id}`} className={`yp-snote yp-snote-${note.state}`}>
      <div className="yp-snote-h">
        {editable && pickable.includes(note.id) ? <input type="checkbox" checked={picked.includes(note.id)} onChange={() => toggle(note.id)} aria-label="내 AI에게 보낼 의견으로 고르기" /> : null}
        <button type="button" className="yp-snote-q" onClick={() => onShow(note)} title="원고에서 이 구간 보기">“{note.quote.replace(/[*_~`]/g, "").replace(/\s+/g, " ")}”</button>
        <span className={`yp-tag${note.state === "proposed" ? " yp-acc" : ""}`}>{working ? "내 AI가 고치는 중" : stateLabel(note, notes)}</span>
      </div>
      <p className="yp-snote-t">{note.decision ? <b>{note.decision.action === "adopt" ? "GPT 검수 제안 · " : note.decision.action === "revise" ? "내 수정 방향 · " : "무시 이유 · "}</b> : null}{note.text}</p>
      <p className="yp-hint yp-snote-m">{note.by} · v{note.v || "–"}에서 · {day(note.at)}{note.appliedAt ? ` · ${day(note.appliedAt)} 반영` : ""}</p>
      {"problem" in spot && (note.state === "open" || note.state === "proposed") ? <p className="yp-errline">{spot.problem}. 반영하거나 내 AI에게 보낼 수 없어요. 직접 고치거나 의견을 다시 남겨 주세요.</p> : null}
      {note.proposal && note.state !== "dismissed" ? <div className="yp-snote-p">
        <div className="yp-lbl"><Sparkles size={11} aria-hidden="true" /> 내 AI 수정안 · {note.proposal.by}</div>
        <div className="yp-snote-diff"><div><b>원문</b><p>{note.quote}</p></div><div><b>수정안</b><p>{note.proposal.text}</p></div></div>
        <p className="yp-hint">{note.proposal.why}</p>
      </div> : null}
      {editable ? <div className="yp-row-btns">
        {note.state === "proposed" ? <button type="button" className="yp-btn yp-sm yp-pri" disabled={busy || working || "problem" in spot} onClick={() => onApply(note)}>원고에 반영</button> : null}
        {note.state === "proposed" ? <button type="button" className="yp-btn yp-sm" disabled={busy || working || jobOpen || "problem" in spot} title="이 문장의 수정안을 내 AI에게 다시 받아요. 지금 수정안은 지난 안으로 접혀요."
          onClick={() => onAsk([note.id], true)}>새로 받기</button> : null}
        {note.state === "open" || note.state === "proposed" ? <button type="button" className="yp-btn yp-sm" disabled={busy || working} onClick={() => onState(note.id, "dismissed")}>반영 안 함</button> : null}
        {note.state === "dismissed" ? <button type="button" className="yp-btn yp-sm" disabled={busy} onClick={() => onState(note.id, "open")}>다시 열기</button> : null}
      </div> : null}
      <CanonFeedback projectId={projectId} feedback={note.text} format={format} />
    </li>;
  };
  return <section className="yp-card yp-snotes" aria-label="구간 의견">
    <div className="yp-card-h"><MessageSquare size={14} aria-hidden="true" /> 구간 의견 {live.length ? `${live.length}개` : ""}</div>
    <div className="yp-card-b">
      {live.length ? <ul className="yp-snote-list">{groups.map(group => group.length === 1 ? row(group[0])
        : <li key={group[0].id} className="yp-snote-group"><p className="yp-hint">같은 문장 의견 {group.length}개 · 하나를 반영하면 나머지는 지난 안으로 접혀요</p>
          <ul className="yp-snote-list">{group.map(row)}</ul></li>)}</ul> : <p className="yp-hint">아직 남긴 의견이 없어요. 의견 모드(U)에서 원고의 글을 드래그하면 그 구간에 의견을 남겨요.</p>}
      {editable && live.length ? <div className="yp-row-btns">
        {pickable.length > 1 ? <button type="button" className="yp-btn yp-sm" aria-pressed={everyone} disabled={jobOpen || busy} onClick={() => setChosen(everyone ? [] : most)}>{everyone ? "모두 풀기" : pickable.length > MAX_PICK ? `앞에서부터 ${MAX_PICK}개 고르기` : `모두 고르기 (${pickable.length}개)`}</button> : null}
        <button type="button" className="yp-btn yp-sm yp-pri" disabled={!picked.length || jobOpen || busy} onClick={() => onAsk(picked)}><Sparkles size={12} aria-hidden="true" /> 고른 의견 {picked.length}개 내 AI에게 수정 요청</button>
        {all.length > 1 ? <button type="button" className="yp-btn yp-sm" disabled={busy} onClick={() => onApplyAll(all)}>수정안 {all.length}개 전부 반영</button> : null}
        <span className="yp-hint">{jobOpen ? "내 AI가 앞의 요청을 고치는 중이에요." : "수정안이 와도 「원고에 반영」을 누르기 전까지 원고는 그대로예요. 전부 반영하면 원고가 한 번 바뀌어 다시 검수도 한 번이면 돼요."}</span>
      </div> : null}
      {ended.length ? <details className="yp-snote-ended"><summary className="yp-hint">끝난 의견 {ended.length}개 (반영함 · 반영 안 함 · 지난 안)</summary><ul className="yp-snote-list">{ended.map(row)}</ul></details> : null}
    </div>
  </section>;
}
