"use client";

import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "@/lib/api-client";
import { CostTag, tokenEstimate, useCostModels } from "./cost-notice";
import "./web-short-theme-fix.css";

type Value = number | string;
interface Knob { path: string; label: string; color: boolean; canon: Value; base: Value; now: Value; min: number | null; max: number | null }
type State = { web: false } | { web: true; formatName: string; busy: boolean; finished: boolean; channel: string | null; admin: boolean; knobs: Knob[] };
interface Applied { kept: "confirmed" | "draft" | null; proposal: { count: number } | null; channel: string | null }
const API = "/api/v1/content/youtube/style-board";
const post = <T,>(token: string | null, body: object) => apiRequest<T>(API, { method: "POST", token, body: JSON.stringify(body) });
const message = (reason: unknown, fallback: string) => reason instanceof Error ? reason.message : fallback;
const step = (knob: Knob) => Number.isInteger(knob.canon) && (knob.max ?? 0) - (knob.min ?? 0) > 5 ? 1 : 0.01;

/**
 * 숏폼 고치기 (대표 2026-12-10 「영상 품질을 계속 올리는 방식을 OS에」): the short a person just watched, fixed in words. The words become
 * named values of its format with numbers (「목록 글자 크기 84 → 96」) that can be nudged by hand before anything changes; 「이 영상만」 draws
 * this video again with them, 「포맷 기본값에도」 also keeps them on the channel's bundle for the format, so the next video starts there.
 * Words no value can fix (a sentence, a photo, the order) are answered with where to say them. Shows nothing for a video that is not a web short.
 */
export function WebShortThemeFix({ runId, token, stamp, onChanged, onWeb }: { runId: string; token: string | null; stamp?: string | null; onChanged?: () => void; onWeb?: (web: boolean) => void }) {
  const haiku = useCostModels().haiku;
  const [state, setState] = useState<State | null>(null);
  const [words, setWords] = useState("");
  const [pending, setPending] = useState<Record<string, Value>>({});
  const [line, setLine] = useState("");
  const [busy, setBusy] = useState("");
  const [done, setDone] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(() => post<State>(token, { action: "web-state", runId }).then((next) => { setState(next); onWeb?.(next.web); }).catch(() => { setState({ web: false }); onWeb?.(false); }), [onWeb, runId, token]);
  useEffect(() => { void load(); }, [load, stamp]);
  if (!state?.web) return null;

  const { knobs } = state;
  const changes = knobs.filter((knob) => knob.path in pending && pending[knob.path] !== knob.now);
  const onVideo = knobs.filter((knob) => knob.now !== knob.base);
  const set = (knob: Knob, raw: string) => {
    const value: Value = knob.color ? raw.toUpperCase() : Math.min(knob.max!, Math.max(knob.min!, Number(raw)));
    if (knob.color || Number.isFinite(value)) setPending((map) => ({ ...map, [knob.path]: value }));
  };
  const ask = async () => {
    setBusy("ask"); setError(""); setDone(""); setLine("");
    try {
      const answer = await post<{ line: string; changes: { path: string; to: Value }[] }>(token, { action: "web-preview", runId, text: words.trim() });
      setLine(answer.changes.length ? answer.line : `${answer.line || "이 말은 값으로 고칠 수 없어요."} 문장 · 사진 · 장면 순서는 의견으로 남기고 [수정 요청]을 눌러 주세요.`);
      setPending((map) => ({ ...map, ...Object.fromEntries(answer.changes.map((row) => [row.path, row.to])) }));
    } catch (reason) { setError(message(reason, "말을 값으로 바꾸지 못했어요.")); } finally { setBusy(""); }
  };
  const apply = async (toKit: boolean, reset = false) => {
    setBusy(reset ? "reset" : toKit ? "kit" : "video"); setError(""); setDone("");
    try {
      const result = await post<Applied>(token, { action: "web-apply", runId, changes: reset ? null : Object.fromEntries(changes.map((knob) => [knob.path, pending[knob.path]])), toKit });
      setDone([state.finished ? "새 값으로 영상을 다시 만들고 있어요(2분쯤). 다 되면 새 버전으로 올라오고, 앞 버전도 남아요." : "값을 저장했어요. 이 영상은 이 값으로 그려져요.",
        result.kept === "confirmed" ? `채널 「${result.channel}」의 이 포맷 기본값으로 확정했어요. 다음 영상부터 이 값으로 시작해요.` : "",
        result.kept === "draft" ? `채널 「${result.channel}」 묶음 초안에 적었어요. 대표가 스타일 보드에서 확정하면 다음 영상부터 적용돼요.` : "",
        result.proposal ? `같은 지적이 영상 ${result.proposal.count}편에서 나와, 이 포맷 기본값을 바꾸자는 제안을 대표께 올렸어요.` : ""].filter(Boolean).join(" "));
      setPending({}); setWords(""); setLine("");
      await load(); onChanged?.();
    } catch (reason) { setError(message(reason, "값을 바꾸지 못했어요.")); } finally { setBusy(""); }
  };
  const field = (knob: Knob) => {
    const value = pending[knob.path] ?? knob.now;
    return knob.color ? <input type="color" aria-label={knob.label} value={String(value)} disabled={state.busy} onChange={(event) => set(knob, event.target.value)} />
      : <input type="number" aria-label={knob.label} value={Number(value)} min={knob.min!} max={knob.max!} step={step(knob)} disabled={state.busy} onChange={(event) => set(knob, event.target.value)} />;
  };

  return <section className="wsf" aria-label="숏폼 말로 고치기">
    <div className="wsf-head"><b>말로 고치기</b><span>{state.formatName}</span></div>
    <p className="wsf-hint">보고 걸리는 점을 말하면 글자 크기 · 색 · 속도 · 음악 크기 같은 이 포맷의 값으로 바꿔 다시 그려요. 고친 값은 채널의 이 포맷 기본값으로 남길 수 있어요.</p>
    {state.busy ? <p className="wsf-wait" role="status">지금 영상을 만드는 중이에요. 끝나면 고칠 수 있어요.</p> : <>
      <textarea rows={2} maxLength={500} value={words} aria-label="고칠 점" placeholder="예: 목록 글자가 작아서 안 읽혀요 / 음악이 너무 커요 / 강조색을 더 진한 노랑으로" onChange={(event) => setWords(event.target.value)} />
      <div className="wsf-row"><button type="button" className="secondary-button" disabled={Boolean(busy) || !words.trim()} onClick={() => void ask()}>{busy === "ask" ? "바꾸는 중…" : "값으로 바꾸기"}</button>
        <CostTag kind="paid" amount={tokenEstimate(haiku, 3_000, 300)} /></div>
    </>}
    {line ? <p className="wsf-line">{line}</p> : null}
    {changes.length ? <div className="wsf-changes">
      <ul>{changes.map((knob) => <li key={knob.path}><span>{knob.label}</span><span className="wsf-from">{String(knob.now)} →</span>{field(knob)}
        <button type="button" className="wsf-x" aria-label={`${knob.label} 빼기`} onClick={() => setPending((map) => Object.fromEntries(Object.entries(map).filter(([path]) => path !== knob.path)))}>×</button></li>)}</ul>
      <div className="wsf-row">
        <button type="button" className="primary-button" disabled={Boolean(busy)} onClick={() => void apply(false)}>{busy === "video" ? "저장하는 중…" : state.finished ? "이 영상만 다시 만들기" : "이 영상만 고치기"}</button>
        <button type="button" className="secondary-button" disabled={Boolean(busy) || !state.channel} title={state.channel ? undefined : "채널 카드가 없어요 (채널/링크 관리 › 채널)"}
          onClick={() => void apply(true)}>{busy === "kit" ? "저장하는 중…" : `${state.channel ? `「${state.channel}」 ` : ""}포맷 기본값에도 ${state.admin ? "반영" : "제안"}`}</button>
      </div>
    </div> : null}
    {onVideo.length ? <p className="wsf-on">이 영상에서 고친 값: {onVideo.map((knob) => `${knob.label} ${knob.base} → ${knob.now}`).join(" · ")}
      {state.busy ? null : <button type="button" className="wsf-link" disabled={Boolean(busy)} onClick={() => void apply(false, true)}>{busy === "reset" ? "되돌리는 중…" : "되돌리기"}</button>}</p> : null}
    {state.busy ? null : <details className="wsf-all"><summary>값 직접 바꾸기 ({knobs.length}개)</summary>
      <ul>{knobs.map((knob) => <li key={knob.path}><span>{knob.label}</span>{field(knob)}
        <span className="wsf-from">{knob.color ? "" : `${knob.min}~${knob.max}`}{knob.now !== knob.canon ? ` · 처음 값 ${knob.canon}` : ""}</span></li>)}</ul></details>}
    {done ? <p className="wsf-done" role="status">{done}</p> : null}
    {error ? <p className="wsf-err" role="alert">{error}</p> : null}
  </section>;
}
