"use client";
import { useMemo, useState, type ReactNode } from "react";
import { Check } from "lucide-react";
import { parseScriptSteps, type ScriptStepNotes } from "@/lib/youtube-script-steps";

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

/** 원고 쓰는 12단계 (대표 2026-12-15): the map document's steps as a bar on the 구성안; a step opens what it reads, does and leaves.
 *  done(n) says which steps are finished; 7단계 and 10단계 keep a note, 9단계 shows the OS's own 말투 기계 검사. */
export function ScriptSteps({ doc, done, channel, notes, check, editable, busy, save }: {
  doc: string; done: (n: number) => boolean; channel: string; notes: ScriptStepNotes | undefined; check: string; editable: boolean; busy: boolean;
  save: (notes: ScriptStepNotes) => void;
}) {
  const map = useMemo(() => parseScriptSteps(doc), [doc]);
  const current = map.steps.find(step => !done(step.n))?.n ?? 0;
  const [open, setOpen] = useState<number | null>(null);
  const [draft, setDraft] = useState<ScriptStepNotes>({});
  if (!map.steps.length) return null;
  const column = map.channels.find(name => channel && (name.includes(channel) || channel.includes(name))) ?? map.channels[0];
  const step = map.steps.find(row => row.n === open);
  // 2절 rows: 「6단계 한 장」 belongs to step 6; the others (원고 정본, 형식·화면 정본 …) to 7단계 쓰기 전에 읽기.
  const extra = step && column ? map.byChannel.filter(row => /정본|단계/.test(row.label) && (Number.parseInt(row.label, 10) || 7) === step.n && row.cells[column]) : [];
  const field = (key: keyof ScriptStepNotes, label: string, hint: string) => {
    const value = draft[key] ?? notes?.[key] ?? "";
    return <label className="yp-steps-field"><span className="yp-lbl">{label}</span>
      <textarea className="yp-in" rows={2} value={value} placeholder={hint} readOnly={!editable} disabled={busy}
        onChange={event => setDraft(old => ({ ...old, [key]: event.target.value }))}
        onBlur={() => { if (draft[key] !== undefined && draft[key] !== (notes?.[key] ?? "")) save({ [key]: draft[key] }); }} /></label>;
  };
  return <section className="yp-steps" aria-label="원고 쓰는 순서">
    <ol>{map.steps.map(row => <li key={row.n}>
      <button type="button" className={`yp-step${done(row.n) ? " yp-step-done" : ""}${row.n === current ? " yp-step-now" : ""}${row.n === open ? " yp-step-open" : ""}`}
        aria-expanded={row.n === open} title={row.title} onClick={() => setOpen(open === row.n ? null : row.n)}>
        <span className="yp-step-n">{done(row.n) ? <Check size={12} aria-hidden="true" /> : row.n}</span>
        <span className="yp-step-t">{row.title}{row.owner ? " ●" : ""}</span></button></li>)}</ol>
    {step ? <div className="yp-steps-card">
      <b>{step.n}. {step.title}</b>{step.leak ? <span className="yp-muted"> · 원고 품질이 자주 새는 곳</span> : null}
      <dl>
        <dt>여는 문서</dt><dd><Cell text={step.open} /></dd>
        {extra.map(row => <div key={row.label}><dt>{column} · {row.label}</dt><dd><Cell text={row.cells[column!]} /></dd></div>)}
        <dt>하는 일</dt><dd><Cell text={step.task} /></dd>
        <dt>남기는 것</dt><dd><Cell text={step.leave} /></dd>
        <dt>누가</dt><dd><Cell text={step.who} /></dd>
      </dl>
      {step.n === 7 ? field("read", "읽은 절", "예: 관점형 정본 0절·1절, 전체 판 2·4·6·7·8·9·11-5·12·17절, 풀링형 정본 2절") : null}
      {step.n === 9 ? <p className="yp-hint">{check}</p> : null}
      {step.n === 10 ? field("review", "따로 검사 지적 n곳 · 고친 곳 n곳", "예: 지적 6곳 · 고친 곳 6곳 (검사한 사람)") : null}
    </div> : null}
    <p className="yp-hint">이 순서는 OS 문서 「원고 쓰는 순서 — 세 채널 한 장 지도」를 그대로 보여 줘요. 7단계 「읽은 절」과 10단계 「따로 검사」를 적어야 제작으로 넘어가요.</p>
  </section>;
}
