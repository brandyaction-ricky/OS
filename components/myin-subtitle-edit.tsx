"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "@/lib/api-client";
import type { SubtitleRow } from "@/lib/myin-subtitles";
import { personName } from "@/lib/youtube-process/project";
import { MyinSubtitleTable, type SubtitlePictures } from "./myin-subtitle-table";

/** GET myin?subtitles= : the subtitles as the video shows them, the check list (by row) and what was changed. */
export interface SubtitleState { version: string; rows: SubtitleRow[]; issues: { row: number; note: string }[]; scenes: { n: number; start: number; at: string }[];
  edits: { i: number; from: string; to: string; start: number; conflict: boolean }[]; by: string; joined: number; voiceRemade: boolean; open: boolean; ownEngine: boolean; pending: boolean }
export const subtitleAt = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
const flat = (text: string) => text.split("\n").join(" / ");

/**
 * 장면별 자막 (수정 요청 2026-12-30) and 자막 한꺼번에 고치기 (유쓰 요청 1/8, 2026-11-02), over one copy of the subtitles: what either changes is
 * saved as the whole list, one subtitle a line. Only the subtitles change — the voice stays, and each time follows it — and the video and the
 * SRT take the same ones the next time the video is made.
 */
export function MyinSubtitles({ runId, token, stage, title, refresh, onFinal, pictures }: { runId: string; token: string | null; stage: string; title: string;
  /** Changes when the voice or the 장면 기획표 does: the subtitles are read again. */ refresh: string; onFinal: () => Promise<void>; /** none for a 숏폼 (no table) */ pictures: SubtitlePictures | null }) {
  const [state, setState] = useState<SubtitleState | null>(null);
  const latest = useRef<SubtitleState | null>(null);
  const [find, setFind] = useState("");
  const [to, setTo] = useState("");
  const [off, setOff] = useState<Set<number>>(new Set());
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const take = (next: SubtitleState) => { latest.current = next; setState(next); setOff(new Set()); setDrafts({}); return next; };
  const load = useCallback(async () => {
    try { take(await apiRequest<SubtitleState>(`/api/v1/content/youtube-automation/myin?subtitles=${runId}`, { token })); setError(""); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "자막을 불러오지 못했어요."); }
  }, [runId, token]);
  useEffect(() => { if (latest.current) void load(); }, [refresh, load]);
  /** Throws what went wrong, so the table can say it beside what the person wrote. */
  const send = async (lines: string[]) => take(await apiRequest<SubtitleState>("/api/v1/content/youtube-automation/myin", { method: "PATCH", token,
    body: JSON.stringify({ action: "subtitles", runId, version: latest.current?.version ?? "", lines }) }));
  const save = async (lines: string[]) => {
    setBusy(true); setError("");
    try { await send(lines); } catch (reason) { setError(reason instanceof Error ? reason.message : "저장하지 못했어요."); } finally { setBusy(false); }
  };
  const rows = state?.rows ?? [], locked = busy || !state?.open;
  /** The rows with some of them changed (a row can become several). */
  const texts = (change: (row: SubtitleRow, k: number) => string) => rows.flatMap((row, k) => change(row, k).split("\n"));
  const matches = find ? rows.flatMap((row, k) => row.text.includes(find) ? [{ ...row, k }] : []) : [];
  const picked = new Set(matches.filter(({ k }) => !off.has(k)).map(({ k }) => k));
  const flagged = [...new Set(state?.issues.map((issue) => issue.row))].map((k) => ({ k, row: rows[k], note: state!.issues.filter((issue) => issue.row === k).map((issue) => issue.note).join(" · ") }));
  const conflicts = state?.edits.filter((edit) => edit.conflict).length ?? 0;
  const lineInput = (k: number) => <span className="yt-sub-ed">
    <input className="yp-in" aria-label={`${subtitleAt(rows[k].start)} 자막`} value={drafts[k] ?? rows[k].text} disabled={!state?.open} onChange={(event) => setDrafts({ ...drafts, [k]: event.target.value })} />
    {drafts[k] !== undefined && drafts[k] !== rows[k].text ? <button type="button" className="secondary-button compact" disabled={busy} onClick={() => void save(texts((row, j) => j === k ? drafts[k] : row.text))}>저장</button> : null}</span>;
  const opened = (event: React.SyntheticEvent<HTMLDetailsElement>) => { if (event.currentTarget === event.target && event.currentTarget.open && !state) void load(); };
  const notes = !state ? <p>{error || "불러오는 중…"}</p> : <>
    {state.ownEngine ? <p className="yt-note yt-warn">이 형식은 영상 속 자막을 영상 엔진이 스스로 나눠요. 여기 자막은 내려받는 파일에만 쓰이고, 영상 속 자막은 바뀌지 않아요.</p> : null}
    {state.open ? null : <p className="yt-note yt-warn">지금은 음성이나 전체 영상을 만드는 중이라 고칠 수 없어요.</p>}
    {state.voiceRemade && conflicts ? <p className="yt-note yt-warn">음성을 다시 만든 뒤 고친 곳 {conflicts}군데는 원래 글자가 달라져서 넣지 않았어요(확인 필요). 「자막 고치기」의 「고친 곳」에서 다시 고쳐 주세요.</p> : null}
    {state.pending ? <div className="yt-actions"><span className="yt-note yt-warn">완성 영상에는 아직 고치기 전 자막이 들어 있어요.</span>
      {stage === "final_ready" ? <button type="button" className="primary-button" disabled={busy} onClick={() => { if (window.confirm("고친 자막으로 전체 영상을 다시 만들어요. 지금 완성본은 예전 버전으로 남아요. 만들까요?")) void onFinal().then(load); }}>고친 자막으로 전체 영상 다시 만들기</button>
        : <small>4단계에서 [전체 영상 만들기]를 누르면 고친 자막으로 만들어요.</small>}</div> : null}</>;
  return <>
    {pictures ? <details className="yt-details" onToggle={(event) => { opened(event); if (event.currentTarget === event.target && event.currentTarget.open) pictures.open(); }}>
      <summary>장면별 자막 보기 · 나누기 · 합치기{state ? ` · 자막 ${rows.length}개` : ""}</summary>
      <div className="yt-sub">{notes}{state ? <MyinSubtitleTable state={state} title={title} pictures={pictures} send={send} onReload={load} /> : null}</div>
    </details> : null}
    <details className="yt-details" onToggle={opened}>
      <summary>자막 고치기 (오타 한꺼번에){state?.edits.length ? ` · 고친 곳 ${state.edits.length}군데` : ""}</summary>
      <div className="yt-sub">
        {state ? <p className="yt-note">글자만 바뀌어요. 목소리와 자막 시각은 그대로예요. 영상 속 자막과 유튜브 자막 파일(SRT)이 같이 바뀌어요.</p> : null}
        {notes}
        {state ? <>
          <div className="yt-sub-find">
            <input className="yp-in" aria-label="찾을 말" placeholder="찾을 말 (예: 마이안)" value={find} onChange={(event) => { setFind(event.target.value); setOff(new Set()); }} />
            <input className="yp-in" aria-label="바꿀 말" placeholder="바꿀 말 (예: 마이인)" value={to} onChange={(event) => setTo(event.target.value)} />
            <button type="button" className="primary-button compact" disabled={locked || !picked.size}
              onClick={() => void save(texts((row, k) => picked.has(k) ? row.text.split(find).join(to) : row.text))}>고른 {picked.size}줄 바꾸기</button></div>
          {find ? matches.length ? <ul className="yt-sub-list">{matches.map(({ k, start, text }) => <li key={k}><label>
            <input type="checkbox" checked={!off.has(k)} onChange={(event) => setOff((set) => { const next = new Set(set); if (event.target.checked) next.delete(k); else next.add(k); return next; })} />
            <span className="yt-sub-at">{subtitleAt(start)}</span><span>{text}</span><span aria-hidden="true">→</span><b>{text.split(find).join(to)}</b></label></li>)}</ul>
            : <p>「{find}」이 들어간 자막이 없어요.</p> : null}
          {flagged.length ? <details className="yt-details"><summary>자막 검사표에 걸린 줄 {flagged.length}개</summary>
            <ul className="yt-sub-list">{flagged.map(({ k, row, note }) => <li key={k}><span className="yt-sub-at">{subtitleAt(row.start)}</span><small>{note}</small>{lineInput(k)}</li>)}</ul></details> : null}
          {state.edits.length ? <details className="yt-details" open={Boolean(conflicts)}><summary>고친 곳 {state.edits.length}군데{state.by ? ` · ${personName(state.by)}` : ""}</summary>
            <ul className="yt-sub-list">{state.edits.map(({ i, from, to: now, start, conflict }) => { const at = rows.findIndex((row) => row.i === i); return <li key={i}><span className="yt-sub-at">{subtitleAt(start)}</span>
              {conflict ? <><small>확인 필요 · 넣으려던 글자 「{flat(now)}」</small>{at < 0 ? null : lineInput(at)}</>
                : <><span>{flat(from)}</span><span aria-hidden="true">→</span><b>{flat(now)}</b>
                  <button type="button" className="secondary-button compact" disabled={locked} onClick={() => void save(rows.flatMap((row, k) => row.i !== i ? [row.text] : k === at ? from.split("\n") : []))}>되돌리기</button></>}</li>; })}</ul></details> : null}
          {error ? <p className="inline-alert danger" role="alert">{error}</p> : null}
        </> : null}
      </div>
    </details>
  </>;
}
