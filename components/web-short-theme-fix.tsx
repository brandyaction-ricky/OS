"use client";

import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "@/lib/api-client";
import type { KnobView } from "@/lib/web-short-theme";
import { CostTag, tokenEstimate, useCostModels } from "./cost-notice";
import { KnobList } from "./web-short-knobs";
import "./web-short-theme-fix.css";

type Value = number | string;
type Knob = KnobView & { canon: Value; base: Value; now: Value };
type State = { web: false } | { web: true; formatName: string; busy: boolean; finished: boolean; channel: string | null; admin: boolean; knobs: Knob[] };
interface Applied { kept: "confirmed" | "draft" | null; proposal: { count: number } | null; channel: string | null }
// what people most often say about a short: a tap writes it
const SAY = ["글자가 작아요", "글자가 너무 커요", "너무 빨리 지나가요", "너무 느려요", "음악이 커요", "음악이 작아요"];
const API = "/api/v1/content/youtube/style-board";
const post = <T,>(token: string | null, body: object) => apiRequest<T>(API, { method: "POST", token, body: JSON.stringify(body) });
const message = (reason: unknown, fallback: string) => reason instanceof Error ? reason.message : fallback;

/**
 * 영상 고치기 (숏폼; 대표 2026-12-10 「영상 품질을 계속 올리는 방식을 OS에」 · 「누가 봐도 이해할 수 있게」): ① say what bothers you (or tap one
 * of the usual things) ② see which values change, as sliders ③ one button draws the video again. A tick keeps the values as the channel's
 * default for the format, so the next video starts there. Words no value can fix (a sentence, a photo, the order) are answered with where
 * to say them. Shows nothing for a video that is not a web short.
 */
export function WebShortThemeFix({ runId, token, stamp, onChanged, onWeb }: { runId: string; token: string | null; stamp?: string | null; onChanged?: () => void; onWeb?: (web: boolean) => void }) {
  const haiku = useCostModels().haiku;
  const [state, setState] = useState<State | null>(null);
  const [words, setWords] = useState("");
  const [pending, setPending] = useState<Record<string, Value>>({});
  const [line, setLine] = useState("");
  const [all, setAll] = useState(false);
  const [keep, setKeep] = useState(false);
  const [busy, setBusy] = useState("");
  const [done, setDone] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(() => post<State>(token, { action: "web-state", runId }).then((next) => { setState(next); onWeb?.(next.web); }).catch(() => { setState({ web: false }); onWeb?.(false); }), [onWeb, runId, token]);
  useEffect(() => { void load(); }, [load, stamp]);
  if (!state?.web) return null;

  const { knobs } = state;
  const changes = knobs.filter((knob) => knob.path in pending && pending[knob.path] !== knob.now);
  const onVideo = knobs.filter((knob) => knob.now !== knob.base);
  const change = (knob: KnobView, value: Value | null) => setPending((map) => value === null ? Object.fromEntries(Object.entries(map).filter(([path]) => path !== knob.path)) : { ...map, [knob.path]: value });
  const ask = async () => {
    setBusy("ask"); setError(""); setDone(""); setLine("");
    try {
      const answer = await post<{ line: string; changes: { path: string; to: Value }[] }>(token, { action: "web-preview", runId, text: words.trim() });
      setLine(answer.changes.length ? answer.line : `${answer.line || "이 말은 여기서 고칠 수 없어요."} 문장 · 사진 · 장면 순서는 의견으로 남기고 [수정 요청]을 눌러 주세요.`);
      setPending((map) => ({ ...map, ...Object.fromEntries(answer.changes.map((row) => [row.path, row.to])) }));
    } catch (reason) { setError(message(reason, "말을 값으로 바꾸지 못했어요.")); } finally { setBusy(""); }
  };
  const apply = async (toKit: boolean, reset = false) => {
    setBusy(reset ? "reset" : toKit ? "kit" : "video"); setError(""); setDone("");
    try {
      const result = await post<Applied>(token, { action: "web-apply", runId, changes: reset ? null : Object.fromEntries(changes.map((knob) => [knob.path, pending[knob.path]])), toKit });
      setDone([reset ? "처음 값으로 되돌렸어요." : "", state.finished ? "영상을 다시 만들고 있어요. 2분쯤 뒤 새 버전으로 올라와요(앞 버전도 남아요)." : reset ? "" : "저장했어요. 이 영상은 이 값으로 그려져요.",
        result.kept === "confirmed" ? `「${result.channel}」 채널의 다음 영상도 이 값으로 시작해요.` : "",
        result.kept === "draft" ? "다음 영상에도 쓰자고 대표께 올렸어요. 대표가 확정하면 적용돼요." : "",
        result.proposal ? `같은 점을 영상 ${result.proposal.count}편에서 고쳐서, 기본값을 바꾸자고 대표께 올렸어요.` : ""].filter(Boolean).join(" "));
      setPending({}); setWords(""); setLine(""); setAll(false); setKeep(false);
      await load(); onChanged?.();
    } catch (reason) { setError(message(reason, "값을 바꾸지 못했어요.")); } finally { setBusy(""); }
  };
  const working = Boolean(busy);

  return <section className="wsf" aria-label="영상 고치기">
    <div className="wsf-head"><b>영상 고치기</b><span>{state.formatName}</span></div>
    {state.busy ? <p className="wsf-wait" role="status">지금 영상을 만드는 중이에요. 끝나면 고칠 수 있어요.</p> : <>
      <p className="wsf-step"><i>1</i>어디가 걸리나요? 눌러서 고르거나 직접 써 주세요.</p>
      <div className="wsf-say">{SAY.map((text) => <button key={text} type="button" disabled={working} onClick={() => setWords((now) => now.includes(text) ? now : now.trim() ? `${now.trim()} ${text}` : text)}>{text}</button>)}</div>
      <textarea rows={2} maxLength={500} value={words} aria-label="걸리는 점" placeholder="예: 목록 글자가 작아서 안 읽혀요" onChange={(event) => setWords(event.target.value)} />
      <div className="wsf-row"><button type="button" className={changes.length ? "secondary-button" : "primary-button"} disabled={working || !words.trim()} onClick={() => void ask()}>{busy === "ask" ? "찾는 중…" : "어떻게 바뀌는지 보기"}</button>
        <CostTag kind="paid" amount={tokenEstimate(haiku, 3_000, 300)} />
        <button type="button" className="wsf-link" aria-expanded={all} onClick={() => setAll((open) => !open)}>{all ? "직접 고르기 닫기" : "말 대신 직접 고르기"}</button></div>
      {line ? <p className="wsf-line">{line}</p> : null}
      {all || changes.length ? <div className="wsf-changes">
        <p className="wsf-step"><i>2</i>{changes.length ? `이렇게 바꿔요 (${changes.length}개). 막대를 움직여 더 맞출 수 있어요.` : "바꿀 값을 골라 막대를 움직여 주세요."}</p>
        <KnobList knobs={knobs} from={(path) => knobs.find((knob) => knob.path === path)!.now} value={Object.fromEntries(changes.map((knob) => [knob.path, pending[knob.path]]))} onChange={change} all={all} disabled={working} />
        {changes.length ? <>
          {state.channel ? <label className="wsf-keep"><input type="checkbox" checked={keep} disabled={working} onChange={(event) => setKeep(event.target.checked)} />
            <span>다음 영상부터도 이 값으로 시작하기 <em>「{state.channel}」 채널 · {state.admin ? "바로 적용" : "대표가 확정하면 적용"}</em></span></label> : null}
          <div className="wsf-row"><button type="button" className="primary-button" disabled={working} onClick={() => void apply(keep)}>{busy === "video" || busy === "kit" ? "저장하는 중…" : state.finished ? "이대로 다시 만들기 (2분쯤)" : "이대로 저장"}</button></div>
        </> : null}
      </div> : null}
    </>}
    {onVideo.length ? <p className="wsf-on">이 영상에서 바꾼 값 {onVideo.length}개: {onVideo.map((knob) => `${knob.label} ${knob.base} → ${knob.now}`).join(" · ")}
      {state.busy ? null : <button type="button" className="wsf-link" disabled={working} onClick={() => void apply(false, true)}>{busy === "reset" ? "되돌리는 중…" : "모두 되돌리기"}</button>}</p> : null}
    {done ? <p className="wsf-done" role="status">{done}</p> : null}
    {error ? <p className="wsf-err" role="alert">{error}</p> : null}
  </section>;
}
