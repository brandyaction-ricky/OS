"use client";

import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { KNOB_GROUPS, type KnobView, type ThemeValue } from "@/lib/web-short-theme";
import "./web-short-theme-fix.css";

/**
 * 숏폼 포맷의 값을 고르는 줄 (스타일 보드와 「영상 고치기」가 같이 쓴다): a slider per value, a colour box for a colour. `all` shows every
 * value in five plain groups (글자 · 색 · 움직임 · 소리 · 위치), one group at a time; without it only the changed values are listed.
 */
export function KnobList({ knobs, from, value, onChange, all, disabled }: { knobs: KnobView[]; from: (path: string) => ThemeValue; value: Record<string, ThemeValue>;
  onChange: (knob: KnobView, value: ThemeValue | null) => void; all: boolean; disabled?: boolean }) {
  const groups = KNOB_GROUPS.filter((name) => knobs.some((knob) => knob.group === name));
  const [picked, setPicked] = useState<string>("");
  const group = groups.includes(picked as typeof groups[number]) ? picked : groups[0];
  const rows = all ? knobs.filter((knob) => knob.group === group) : knobs.filter((knob) => knob.path in value);
  return <div className="wsk">
    {all ? <div className="wsk-tabs" role="group" aria-label="값 종류">{groups.map((name) => { const count = knobs.filter((knob) => knob.group === name && knob.path in value).length;
      return <button key={name} type="button" className={name === group ? "wsk-on" : ""} aria-pressed={name === group} onClick={() => setPicked(name)}>{name}{count ? <b>{count}</b> : null}</button>; })}</div> : null}
    <ul>{rows.map((knob) => { const changed = knob.path in value, now = changed ? value[knob.path] : from(knob.path);
      return <li key={knob.path} className={changed ? "wsk-on" : ""}>
        <span className="wsk-name">{knob.label}</span>
        {knob.color ? <input type="color" aria-label={knob.label} value={String(now)} disabled={disabled} onChange={(event) => onChange(knob, event.target.value.toUpperCase())} />
          : <input type="range" aria-label={knob.label} value={Number(now)} min={knob.min!} max={knob.max!} step={knob.step} disabled={disabled}
            onChange={(event) => onChange(knob, Math.round(Number(event.target.value) * 1000) / 1000)} />}
        <span className="wsk-val">{changed ? <><s>{String(from(knob.path))}</s> → </> : null}<b>{String(now)}</b></span>
        {changed ? <button type="button" className="wsk-undo" aria-label={`${knob.label} 되돌리기`} title="되돌리기" disabled={disabled} onClick={() => onChange(knob, null)}><RotateCcw size={14} /></button> : <span />}
      </li>; })}</ul>
  </div>;
}
