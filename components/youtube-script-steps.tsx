"use client";
import { useMemo, useState, type ReactNode } from "react";
import { Check } from "lucide-react";
import { parseScriptSteps } from "@/lib/youtube-script-steps";

/** One table cell of the map document: its [글](주소) links clickable, ** and ` marks dropped. */
function Cell({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  let at = 0;
  for (const match of text.matchAll(/\[([^\]]+)\]\(([^)\s]+)\)/g)) {
    parts.push(text.slice(at, match.index));
    parts.push(<a key={match.index} href={match[2]} target="_blank" rel="noreferrer">{match[1]}</a>);
    at = (match.index ?? 0) + match[0].length;
  }
  parts.push(text.slice(at));
  return <>{parts.map(part => typeof part === "string" ? part.replace(/\*\*|`/g, "") : part)}</>;
}

/** 원고 쓰는 순서 (대표 2026-12-15, 판 2 12-16): the map document's steps as a bar on the 구성안; a step opens what it reads, does and leaves.
 *  done(n) says which steps are finished (from their records, 대표 2026-12-16); detail(n) is what the 구성안 shows under a step. */
const GROUPS = [{ label: "주제 · 썸네일", from: 1, to: 5 }, { label: "원고 쓰기", from: 6, to: 9 }, { label: "제작", from: 10, to: 99 }];

export function ScriptSteps({ doc, done, channel, detail, foot }: {
  doc: string; done: (n: number) => boolean; channel: string; detail: (n: number) => ReactNode; foot: string;
}) {
  const map = useMemo(() => parseScriptSteps(doc), [doc]);
  const current = map.steps.find(step => !done(step.n))?.n ?? 0;
  // null = the card follows the step to do now; 0 = closed.
  const [open, setOpen] = useState<number | null>(null);
  if (!map.steps.length) return null;
  const shown = open ?? current;
  const column = map.channels.find(name => channel && (name.includes(channel) || channel.includes(name))) ?? map.channels[0];
  const step = map.steps.find(row => row.n === shown);
  const now = map.steps.find(row => row.n === current);
  // 2절 rows: 「6단계 한 장」 belongs to step 6; the others (원고 정본, 형식·화면 정본 …) to 7단계 쓰기 전에 읽기.
  const extra = step && column ? map.byChannel.filter(row => /정본|단계/.test(row.label) && (Number.parseInt(row.label, 10) || 7) === step.n && row.cells[column]) : [];
  const finished = map.steps.filter(row => done(row.n)).length;
  return <section className="yp-steps" aria-label="원고 쓰는 순서">
    <div className="yp-steps-head"><b>원고 쓰는 순서</b>
      <span>{finished}/{map.steps.length} 끝남{now ? <> · 지금 <b>{now.n}. {now.title}</b></> : " · 모두 끝남"}</span></div>
    <div className="yp-steps-groups">{GROUPS.map(group => <div key={group.label} className="yp-steps-group">
      <div className="yp-steps-glabel">{group.label}</div>
      <ol>{map.steps.filter(row => row.n >= group.from && row.n <= group.to).map(row => <li key={row.n}>
        <button type="button" className={`yp-step${done(row.n) ? " yp-step-done" : ""}${row.n === current ? " yp-step-now" : ""}${row.n === shown ? " yp-step-open" : ""}`}
          aria-expanded={row.n === shown} onClick={() => setOpen(shown === row.n ? 0 : row.n)}>
          <span className="yp-step-n">{done(row.n) ? <Check size={12} aria-hidden="true" /> : row.n}</span>
          <span className="yp-step-t">{row.title}</span>{row.owner ? <span className="yp-step-tag">대표</span> : null}</button></li>)}</ol></div>)}</div>
    {step ? <div className="yp-steps-card">
      <div className="yp-steps-ctitle"><b>{step.n}. {step.title}</b>
        {done(step.n) ? <span className="yp-step-badge yp-step-badge-done">끝남</span> : step.n === current ? <span className="yp-step-badge">지금 할 단계</span> : null}
        {step.leak ? <span className="yp-step-badge yp-step-badge-warn">원고 품질이 자주 새는 곳</span> : null}</div>
      <p className="yp-steps-lead"><Cell text={step.task} /></p>
      <dl>
        <dt>여는 문서</dt><dd><ul>{step.open.split(/\s+\+\s+/).map(part => <li key={part}><Cell text={part} /></li>)}
          {extra.map(row => <li key={row.label}>{column} {row.label}: <Cell text={row.cells[column!]} /></li>)}</ul></dd>
        <dt>남기는 것</dt><dd><Cell text={step.leave} /></dd>
        <dt>누가</dt><dd><Cell text={step.who} /></dd>
      </dl>
      {detail(step.n)}
    </div> : null}
    <p className="yp-steps-foot">{foot} 단계 내용은 문서 「원고 쓰는 순서」에서 가져와요.</p>
  </section>;
}

/** A step's note for a 원고 not written from the 관점형 정본 (7단계 읽은 절 · 8단계 따로 검사): saved when the box loses the cursor. */
export function StepNoteField({ label, hint, value, editable, busy, save }: { label: string; hint: string; value: string; editable: boolean; busy: boolean; save: (text: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return <label className="yp-steps-field"><span className="yp-steps-flabel">{label}</span>
    <textarea className="yp-in" rows={2} value={draft ?? value} placeholder={hint} readOnly={!editable} disabled={busy}
      onChange={event => setDraft(event.target.value)} onBlur={() => { if (draft !== null && draft !== value) save(draft); }} /></label>;
}

/** 관점형 원고: what a step's record says, one line each (✓ when it is there). */
export function StepRecord({ rows }: { rows: [boolean, string][] }) {
  return <ul className="yp-steps-recs">{rows.map(([ok, text]) => <li key={text} className={ok ? "yp-steps-rec-ok" : undefined}>{ok ? <Check size={12} aria-hidden="true" /> : <span aria-hidden="true">·</span>} {text}</li>)}</ul>;
}
