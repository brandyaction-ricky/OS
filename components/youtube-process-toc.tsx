"use client";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { addFlowPart, canMoveFlowPart, filledFlow, FLOW_FRAME, FLOW_MAX, flowNames, moveFlowLine, moveFlowPart, readFlow, setFlowLine, writeFlow, type FlowSection } from "@/lib/youtube-process/flow";

/** 영상 흐름 as read: headings and lists, whole on the page. Nothing written = nothing shown. */
export function FlowView({ md }: { md: string | undefined }) {
  const sections = filledFlow(md), names = flowNames(sections);
  return sections.length ? <div className="yp-toc">{sections.map(({ part, title, items }, index) => <section key={index}>
    {part || title ? <h4>{part ? <span className="yp-toc-part">{names[index]}</span> : null}<span>{title}</span></h4> : null}
    {items.length ? <ul>{items.map((item, row) => <li key={row}>{item}</li>)}</ul> : null}</section>)}</div> : null;
}

/** 영상 흐름 while it can be edited: every line is written, moved or taken out in place, or the whole thing as markdown. */
export function FlowEditor({ value, onChange, tools }: { value: string; onChange: (md: string, now?: boolean) => void; tools?: ReactNode }) {
  const [asText, setAsText] = useState(false);
  const sections = useMemo(() => readFlow(value), [value]), names = flowNames(sections);
  const box = useRef<HTMLDivElement>(null), focus = useRef("");
  // After Enter or a move the cursor goes with its line.
  useEffect(() => {
    if (!focus.current) return;
    const field = box.current?.querySelector<HTMLTextAreaElement>(`[data-line="${focus.current}"]`);
    focus.current = "";
    if (field && field !== document.activeElement) { field.focus(); field.setSelectionRange(field.value.length, field.value.length); }
  }, [value, asText]);
  const put = (next: FlowSection[], line = "", now = false) => {
    const md = writeFlow(next);
    if (md.length > FLOW_MAX) return;
    focus.current = line; onChange(md, now);
  };
  const type = (at: number, item: number, text: string) => { const added = text.split(/\r?\n/).length - 1; put(setFlowLine(sections, at, item, text), added ? `${at}-${item + added}` : ""); };
  // The press must not take the cursor out of the line: on a phone the buttons show only while the line is in use.
  const press = (label: string, icon: ReactNode, act: () => void, disabled = false) => <button type="button" className="yp-ib yp-xs" aria-label={label} title={label} disabled={disabled} onMouseDown={event => event.preventDefault()} onClick={act}>{icon}</button>;
  const line = (at: number, item: number, text: string, label: string, hint: string) => <textarea className="yp-toc-in" rows={1} data-line={`${at}-${item}`} aria-label={label} placeholder={hint} value={text} onChange={event => type(at, item, event.target.value)} />;

  return <div ref={box}>
    {asText ? <textarea className="yp-in yp-autogrow" rows={8} aria-label="영상 흐름 마크다운" maxLength={FLOW_MAX} value={value} placeholder={"### 서론: 제목\n- 설명할 것\n\n### 본론 1: 제목\n- 설명할 것\n\n### 결론: 제목\n- 설명할 것"} onChange={event => onChange(event.target.value)} />
      : sections.length ? <div className="yp-toc yp-toc-edit">{sections.map(({ title, items }, at) => { const name = names[at] || `${at + 1}번째 부분`; return <section key={at}>
        {title === null ? null : <div className="yp-toc-row yp-toc-head">{names[at] ? <span className="yp-toc-part">{names[at]}</span> : null}{line(at, -1, title, `${name} 제목`, "무엇을 설명하나요?")}
          <span className="yp-toc-acts">
            {press(`${name}에 줄 추가`, <Plus size={13} />, () => put(sections.map((section, index) => index === at ? { ...section, items: [...section.items, ""] } : section), `${at}-${items.length}`))}
            {press(`${name} 위로`, <ArrowUp size={13} />, () => put(moveFlowPart(sections, at, -1), `${at - 1}--1`, true), !canMoveFlowPart(sections, at, -1))}
            {press(`${name} 아래로`, <ArrowDown size={13} />, () => put(moveFlowPart(sections, at, 1), `${at + 1}--1`, true), !canMoveFlowPart(sections, at, 1))}
            {press(`${name} 빼기`, <X size={13} />, () => { if (!(title.trim() || items.some(item => item.trim())) || window.confirm(`「${name}」과 그 아래 줄을 모두 뺄까요?`)) put(sections.filter((_, index) => index !== at), "", true); })}</span></div>}
        <ul>{items.map((item, row) => <li key={row} className="yp-toc-row">{line(at, row, item, `${name} ${row + 1}번째 줄`, "설명할 것 한 줄")}
          <span className="yp-toc-acts">{([[-1, "위로", ArrowUp], [1, "아래로", ArrowDown]] as const).map(([step, word, Icon]) => { const moved = moveFlowLine(sections, at, row, step);
            return <span key={word}>{press(`${name} ${row + 1}번째 줄 ${word}`, <Icon size={13} />, () => { if (moved) put(moved.sections, `${moved.at}-${moved.item}`, true); }, !moved)}</span>; })}
            {press(`${name} ${row + 1}번째 줄 빼기`, <X size={13} />, () => put(sections.map((section, index) => index === at ? { ...section, items: section.items.filter((_, i) => i !== row) } : section), `${at}-${row - 1}`, true))}</span></li>)}</ul></section>; })}</div>
      : <p className="yp-hint">아직 없어요. 비워 두어도 컨펌할 수 있어요.</p>}
    {!asText && sections.length ? <p className="yp-hint">줄을 눌러 바로 고쳐요. Enter를 누르면 줄이 늘고, 줄 오른쪽 화살표로 순서를 바꿔요.</p> : null}
    <div className="yp-row-btns yp-mt8">
      {asText ? null : sections.length ? <button type="button" className="yp-btn yp-sm" onClick={() => { const added = addFlowPart(sections); put(added.sections, `${added.at}--1`); }}><Plus size={14} aria-hidden="true" /> 본론 추가</button>
        : <button type="button" className="yp-btn yp-sm" onClick={() => put(FLOW_FRAME, "0--1")}><Plus size={14} aria-hidden="true" /> 직접 쓰기</button>}
      {tools}
      <button type="button" className="yp-btn yp-sm" onClick={() => setAsText(on => !on)}>{asText ? "목차로 보기" : "마크다운으로 쓰기"}</button></div>
  </div>;
}
