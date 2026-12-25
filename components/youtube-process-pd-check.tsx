"use client";
import { useState } from "react";
import { pdLines, PD_MARK, PD_TESTS, PD_WHY, pdCheckProblem, pdCheckSummary, type PdMark, type PdRow, type PdWhy, type YpPdCheck } from "@/lib/youtube-process/pd-check";
import { scriptKey, type YpFormat } from "@/lib/youtube-process/stages";
import { PenLine } from "lucide-react";
import { CanonFeedback } from "./canon-feedback";

type Draft = Pick<YpPdCheck, "rows" | "length" | "tests">;
const MARKS: PdMark[] = ["ok", "bad", "na"];
const WHYS: PdWhy[] = ["script", "canon"];

/**
 * PD 체크표 (PD 개발요청 2026-12-01): the PD reads the 원고 opening to ending by the same eleven lines. A ✗ says whether the 원고
 * (다시 쓰기) or the 정본 (규칙이 틀림) is wrong; the 정본 ones gather on 원고 정본 다듬기 beside the AI 검수.
 */
export function PdCheck({ check, lines: style, script, editable, busy, lengthNow, save, projectId, format }: { check?: YpPdCheck; lines?: "news"; script: string; editable: boolean; busy: boolean; lengthNow: string; save: (patch: Record<string, unknown>) => Promise<boolean>; projectId: string; format: YpFormat }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  // 기준 is read by whoever asks; 메모 opens on ✗ or when asked — eleven rows of both filled three screens.
  const [rules, setRules] = useState(false), [memos, setMemos] = useState<number[]>([]);
  const LINES = pdLines(style);
  const saved: Draft = check ? { rows: check.rows, length: check.length, tests: check.tests } : { rows: {}, length: "", tests: [] };
  const current = draft ?? saved;
  const change = (next: (draft: Draft) => Partial<Draft>) => setDraft(prev => { const base = prev ?? saved; return { ...base, ...next(base) }; });
  /** One line's judgement: `next` gets the line as it is now (clicks in a row each see the one before). */
  const setRow = (n: number, next: (row: PdRow | undefined) => PdRow | null) => change(base => {
    const rows = { ...base.rows }, row = next(rows[n]);
    if (row) rows[n] = row; else delete rows[n];
    return { rows };
  });
  const problem = pdCheckProblem(current.rows);
  const summary = pdCheckSummary(current);
  const stale = Boolean(check && script.trim() && check.key !== scriptKey(script));
  const submit = async () => {
    const rows = Object.fromEntries(Object.entries(current.rows).map(([n, row]) => [n, { mark: row.mark, ...(row.mark === "bad" && row.why ? { why: row.why } : {}), ...(row.memo?.trim() ? { memo: row.memo.trim() } : {}) }]));
    if (await save({ pdCheck: { rows, length: current.length.trim() || lengthNow, tests: current.tests, ...(style ? { lines: style } : {}) } })) setDraft(null);
  };
  return <details className="yp-card yp-pd-card" open={editable && !check ? true : undefined}>
    <summary>PD 체크표 · 오프닝부터 엔딩까지 11줄{" "}
      {check ? <span className={pdCheckSummary(check).bad ? "yp-tag yp-bad" : "yp-tag yp-ok"}>{pdCheckSummary(check).done}/11 확인 · ✗ {pdCheckSummary(check).bad}{pdCheckSummary(check).canon ? ` (정본 문제 ${pdCheckSummary(check).canon})` : ""}</span> : <span className="yp-tag">체크 전</span>}
      {check?.tests.length ? <span className="yp-tag yp-acc">시험 {check.tests.join(" · ")}</span> : null}</summary>
    <div className="yp-pd">
      {check ? <p className="yp-hint yp-pd-meta">{check.by} · {new Date(check.at).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })} 저장 · 원고 v{check.v || "–"}{check.bundle ? ` · 정본 묶음 ${check.bundle}` : ""}</p> : null}
      {stale ? <div className="yp-note yp-warn" role="status"><div>원고가 바뀌기 전에 남긴 체크예요. 지금 원고로 다시 보고 저장해 주세요.</div></div> : null}
      <button type="button" className="yp-btn yp-sm" aria-pressed={rules} onClick={() => setRules(on => !on)}>{rules ? "✗ 기준 숨기기" : "✗ 기준 보기"}</button>
      <ol className="yp-pd-list">{LINES.map(line => { const row = current.rows[line.n], memo = Boolean(row && (row.mark === "bad" || row.memo || memos.includes(line.n)));
        return <li key={line.n} className="yp-pd-row">
          <div className="yp-pd-q"><span><b>{line.n}.</b> <span className="yp-muted">{line.at}</span> · {line.check}</span>{rules || row?.mark === "bad" ? <small>✗ 기준: {line.fail} · {line.basis} · {line.kind}</small> : null}</div>
          <div className="yp-pd-acts">
            <div className="yp-seg2 yp-sm" role="radiogroup" aria-label={`${line.n}번 판정`}>{MARKS.map(mark => <button key={mark} type="button" role="radio" aria-checked={row?.mark === mark} className={row?.mark === mark ? "yp-on" : ""} disabled={!editable}
              onClick={() => setRow(line.n, was => was?.mark === mark ? null : { mark, ...(mark === "bad" && was?.why ? { why: was.why } : {}), ...(was?.memo ? { memo: was.memo } : {}) })}>{PD_MARK[mark]}</button>)}</div>
            {row?.mark === "bad" ? <div className="yp-seg2 yp-sm" role="radiogroup" aria-label={`${line.n}번 ✗ 사유`}>{WHYS.map(why => <button key={why} type="button" role="radio" aria-checked={row.why === why} className={row.why === why ? "yp-on" : ""} disabled={!editable}
              title={why === "script" ? "원고를 다시 써야 해요" : "규칙이 틀렸어요 · 원고 정본 다듬기에 모여요"} onClick={() => setRow(line.n, was => was ? { ...was, why } : null)}>{PD_WHY[why]}</button>)}</div> : null}
            {editable && row && !memo ? <button type="button" className="yp-ib" aria-label={`${line.n}번 메모 쓰기`} title="메모 쓰기" onClick={() => setMemos(list => [...list, line.n])}><PenLine size={14} /></button> : null}
          </div>
          {memo ? <input className="yp-in" maxLength={300} aria-label={`${line.n}번 메모`} placeholder="한 줄 메모" value={row?.memo ?? ""} readOnly={!editable}
            onChange={event => { const memo = event.target.value; setRow(line.n, was => was ? { ...was, memo } : null); }} /> : null}
          {check?.rows[line.n]?.mark === "bad" && !draft ? <CanonFeedback projectId={projectId} format={format} feedback={`${line.check}${check.rows[line.n].memo ? ` — ${check.rows[line.n].memo}` : ""}`} /> : null}
        </li>; })}
        <li className="yp-pd-row">
          <div className="yp-pd-q"><span><b>—</b> <span className="yp-muted">전체</span> · 길이 {lengthNow ? `(${lengthNow})` : ""}</span><small>기록만 해요</small></div>
          <span />
          <input className="yp-in" maxLength={300} aria-label="길이 기록" placeholder={lengthNow || "길이 기록"} value={current.length} readOnly={!editable} onChange={event => { const length = event.target.value; change(() => ({ length })); }} />
        </li></ol>
      <div className="yp-pd-foot"><span className="yp-pd-lbl">이 편에 걸린 시험</span>
        {PD_TESTS.map(test => { const on = current.tests.includes(test);
          return <button key={test} type="button" className={`yp-btn yp-sm${on ? " yp-on" : ""}`} aria-pressed={on} disabled={!editable}
            onClick={() => change(base => ({ tests: base.tests.includes(test) ? base.tests.filter(item => item !== test) : [...base.tests, test] }))}>{test}</button>; })}</div>
      {editable ? <div className="yp-pd-foot">
        <button type="button" className="yp-btn yp-sm yp-pri" disabled={(!draft && !stale) || Boolean(problem) || busy} onClick={() => void submit()}>{busy ? "저장하는 중…" : "체크 저장"}</button>
        <span className="yp-pd-lbl">{summary.done}/11 확인 · ✗ {summary.bad}</span>
        {problem ? <span className="yp-errline">{problem}</span> : <span className="yp-hint">✗ · 정본 문제는 원고 정본 다듬기에 PD 체크로 모여요.</span>}
      </div> : null}
    </div>
  </details>;
}
