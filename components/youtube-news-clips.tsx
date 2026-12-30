"use client";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { clipSeconds, clipTime, NEWS_CLIP_MAX_SEC, newsClipRows, newsInserts, newsJobInserts, type HeardWord, type NewsClip, type NewsClipCheck, type NewsClipRow } from "@/lib/youtube-process/news-format";
import type { YpPage } from "./youtube-process-frame";

type Row = { n: number; url: string; start: string; end: string; label: string; ownMusic?: true };
const rowOf = (n: number, clip?: NewsClip): Row => clip ? { n, url: clip.url, start: clipTime(clip.start), end: clipTime(clip.end), label: clip.label, ownMusic: clip.ownMusic } : { n, url: "", start: "", end: "", label: "" };
const problem = (row: Row) => {
  const start = clipSeconds(row.start), end = clipSeconds(row.end);
  if (!row.url.trim()) return "영상 주소를 넣어 주세요";
  if (!/^https?:\/\//.test(row.url.trim())) return "주소는 http로 시작해요";
  if (start === null || end === null) return "구간을 0:18처럼 적어 주세요";
  if (end - start < 0.5) return "끝이 시작보다 늦어야 해요";
  if (end - start > NEWS_CLIP_MAX_SEC) return `한 클립은 ${NEWS_CLIP_MAX_SEC}초까지예요`;
  return "";
};

export type NewsClipAct = { action: "confirm"; n: number } | { action: "pass"; n: number; original: string };
/** 클립 원문 대조 (대표 2026-12-24): what the render PC heard in each confirmed part; read again while it listens. */
export function useNewsClips(page: YpPage, on: boolean) {
  const [checks, setChecks] = useState<NewsClipCheck[]>([]);
  const [busy, setBusy] = useState(false);
  const client = page.client, projectId = page.bundle?.project.id, fail = page.fail;
  const load = useCallback(async () => { if (client && projectId) try { setChecks((await client.newsClips(projectId)).checks); } catch (reason) { fail(reason); } }, [client, projectId, fail]);
  useEffect(() => { if (on) void load(); }, [on, load]);
  const waiting = on && checks.some(check => check.state === "waiting");
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => void load(), 8_000);
    return () => window.clearInterval(timer);
  }, [waiting, load]);
  const act = async (input: NewsClipAct) => {
    if (!client || !projectId) return;
    setBusy(true); page.setError("");
    try { setChecks((await client.newsClipAct(projectId, input)).checks); } catch (reason) { fail(reason); } finally { setBusy(false); }
  };
  return { checks, busy, act };
}

const Words = ({ words }: { words: HeardWord[] }) => <>{words.map((word, index) => <Fragment key={index}>{index ? " " : ""}{word.ok ? word.text : <mark className="yp-heard-off">{word.text}</mark>}</Fragment>)}</>;
/** The address at the part's start where the site takes a time (YouTube); elsewhere the person moves to it. */
const listenUrl = (row: NewsClipRow) => /(^|\.)(youtube\.com|youtu\.be)$/.test(new URL(row.url).hostname) ? `${row.url}${row.url.includes("?") ? "&" : "?"}t=${Math.floor(row.start)}s` : row.url;
const day = (at: string) => new Date(at).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" });
const TOLD: Record<NewsClipRow["state"], string> = { fill: "원문을 채워 주세요", part: "주소 · 구간 먼저", confirm: "확인 전", waiting: "듣고 맞춰 보는 중", failed: "소리를 받지 못했어요", different: "원문과 달라요", same: "✓ 원문과 같아요", passed: "✓ 들어서 확인함" };

/** One [클립 n] of the 원고 whose 원문 is not settled: what the 원고 says beside what was heard, and the person's way on. */
function ClipCompare({ row, editable, busy, act }: { row: NewsClipRow; editable: boolean; busy: boolean; act: (input: NewsClipAct) => void }) {
  if (row.state === "fill") return <p className="yp-errline">원고에서 이 클립의 원문이 비었거나, 클립 줄 · 원문 · 자막에 〔 〕가 남아 있어요. 실제 영상에서 들은 말을 「&gt; 원문:」 줄에 적어 주세요. 이 클립은 넘길 수 없어요.</p>;
  if (row.state === "failed") return <p className="yp-errline">그 주소에서 소리를 받지 못했어요. 지워졌거나 막힌 영상일 수 있어요. 주소와 구간을 확인하고 다시 [확인]을 눌러 주세요.</p>;
  if (!row.compared || row.state !== "different" && row.state !== "passed") return null;
  return <div className="yp-heard">
    <div><b>원고 원문</b><p><Words words={row.compared.original} /></p></div>
    <div><b>들린 말</b><p>{row.compared.heard.length ? <Words words={row.compared.heard} /> : "말소리가 들리지 않았어요"}</p></div>
    {row.pass ? <p className="yp-muted">{row.pass.name}님이 {day(row.pass.at)}에 직접 듣고 확인했어요.</p> :
      <p className="yp-heard-act"><a className="yp-btn yp-sm" href={listenUrl(row)} target="_blank" rel="noreferrer">영상에서 듣기 ({clipTime(row.start)}~{clipTime(row.end)})</a>
        {editable ? <button type="button" className="yp-btn yp-sm" disabled={busy} onClick={() => act({ action: "pass", n: row.n, original: row.original })}>들어서 확인함</button> : null}
        <span className="yp-muted">원고가 틀렸으면 원문을 고쳐 주세요. 받아쓰기가 틀렸을 때만 [들어서 확인함]을 눌러요. 누가 언제 눌렀는지 남아요.</span></p>}
  </div>;
}

/**
 * 최신정보형 클립 준비 (대표 2026-12-14, 정본 3-1절): one row per [클립 n] of the 원고 — the video's address, the part to use (원본
 * 기준 시작~끝) and how the screen names the source. Only these are saved; the render PC takes that part when it makes the video.
 */
export function NewsClipPrep({ script, clips, checks, busy, act, editable, save }: { script: string; clips: NewsClip[] | undefined; checks: NewsClipCheck[]; busy: boolean; act: (input: NewsClipAct) => void; editable: boolean; save: (clips: NewsClip[]) => void }) {
  const inserts = useMemo(() => newsInserts(script).filter(item => item.kind === "clip"), [script]);
  const numbers = useMemo(() => [...new Set([...inserts.map(item => item.n), ...(clips ?? []).map(clip => clip.n)])].sort((a, b) => a - b), [inserts, clips]);
  const [rows, setRows] = useState<Row[]>([]);
  const compared = useMemo(() => newsClipRows(newsJobInserts(script, clips), checks), [script, clips, checks]);
  // Rows are the screen's own: a save coming back (or another cell's save) never rewrites what is being typed; only new clip numbers add rows.
  useEffect(() => { setRows(current => numbers.map(n => current.find(row => row.n === n) ?? rowOf(n, clips?.find(clip => clip.n === n)))); }, [numbers]); // eslint-disable-line react-hooks/exhaustive-deps
  const commit = (next: Row[]) => {
    const kept = next.flatMap(row => { const start = clipSeconds(row.start), end = clipSeconds(row.end);
      return row.url.trim() || row.label.trim() ? [{ n: row.n, url: row.url.trim(), start: start ?? 0, end: end ?? 0, label: row.label.trim(), ...(row.ownMusic ? { ownMusic: true as const } : {}) }] : []; });
    if (JSON.stringify(kept) !== JSON.stringify(clips ?? [])) save(kept);
  };
  const set = (n: number, patch: Partial<Row>) => setRows(current => current.map(row => row.n === n ? { ...row, ...patch } : row));
  const setOwnMusic = (n: number, on: boolean) => { const next = rows.map(row => row.n === n ? { ...row, ownMusic: on ? true as const : undefined } : row); setRows(next); commit(next); };
  if (!numbers.length) return <p className="yp-hint">원고에 **[클립 1]**처럼 클립 줄을 쓰면 여기에 클립마다 칸이 생겨요.</p>;
  return <>
    <p className="yp-hint">클립마다 영상 주소(X · 유튜브 등)와 쓸 구간(원본 기준, 15:51.2처럼 소수 첫째 자리까지)을 적어요. 파일은 내려받아 두지 않아요. 영상을 만들 때 영상 만드는 컴퓨터가 그 구간만 받아 쓰고, 다 만들면 지워요.</p>
    <p className="yp-hint">링크와 구간을 직접 확인한 뒤 [확인]을 누르면, 그 구간의 소리를 받아 적어 원고의 원문과 맞춰 봐요. 다르면 제작으로 넘어가지 않아요. 주소나 구간을 바꾸면 확인이 풀려요.</p>
    <p className="yp-hint">클립 안에 이미 음악이 깔려 있으면 [자체 음악 있음]을 눌러 주세요. 그 클립이 나오는 동안 우리 배경음악이 빠져요. 영상을 만든 뒤에 표시해도, 다시 만들면 반영돼요.</p>
    <div className="yp-clips-box"><table className="yp-shots yp-clips"><thead><tr><th>클립</th><th>영상 주소</th><th>시작</th><th>끝</th><th>화면 출처 표기</th><th>원문 대조</th></tr></thead>
      <tbody>{rows.map(row => { const head = inserts.find(item => item.n === row.n)?.head ?? "원고에 없는 클립"; const why = problem(row);
        const places = compared.filter(item => item.n === row.n), told = places.find(item => item.state !== "same" && item.state !== "passed") ?? places[0];
        return <Fragment key={row.n}><tr>
          <td title={head}><b>{row.n}</b></td>
          <td><input className="yp-in" aria-label={`클립 ${row.n} 영상 주소`} placeholder="https://x.com/… 또는 https://youtu.be/…" value={row.url} readOnly={!editable}
            onChange={event => set(row.n, { url: event.target.value })} onBlur={() => commit(rows)} />
            {why ? <div className="yp-errline">{why}</div> : <div className="yp-muted">{head}</div>}</td>
          <td><input className="yp-in yp-w-auto" aria-label={`클립 ${row.n} 시작`} placeholder="0:18.0" size={8} value={row.start} readOnly={!editable} onChange={event => set(row.n, { start: event.target.value })} onBlur={() => commit(rows)} /></td>
          <td><input className="yp-in yp-w-auto" aria-label={`클립 ${row.n} 끝`} placeholder="0:24.5" size={8} value={row.end} readOnly={!editable} onChange={event => set(row.n, { end: event.target.value })} onBlur={() => commit(rows)} /></td>
          <td><input className="yp-in" aria-label={`클립 ${row.n} 화면 출처 표기`} placeholder="NBC News · 2026.1.27" value={row.label} readOnly={!editable} onChange={event => set(row.n, { label: event.target.value })} onBlur={() => commit(rows)} />
            <label className="yp-clip-music"><input type="checkbox" checked={Boolean(row.ownMusic)} disabled={!editable || Boolean(why)} onChange={event => setOwnMusic(row.n, event.target.checked)} /> 자체 음악 있음</label></td>
          <td>{told ? <><span className={["same", "passed"].includes(told.state) ? "yp-heard-ok" : ["fill", "failed", "different"].includes(told.state) ? "yp-heard-bad" : "yp-muted"}>{TOLD[told.state]}</span>
            {editable && !why && (told.state === "confirm" || told.state === "failed") ? <button type="button" className="yp-btn yp-sm yp-pri" disabled={busy} aria-label={`클립 ${row.n} 링크와 구간 확인`} onClick={() => act({ action: "confirm", n: row.n })}>확인</button> : null}</> : null}</td>
        </tr>
        {places.filter(item => ["fill", "failed", "different", "passed"].includes(item.state)).map(item => <tr key={item.place} className="yp-heard-row"><td /><td colSpan={5}><ClipCompare row={item} editable={editable} busy={busy} act={act} /></td></tr>)}</Fragment>; })}</tbody></table></div>
  </>;
}
