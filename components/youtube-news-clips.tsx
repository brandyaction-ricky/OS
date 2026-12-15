"use client";
import { useEffect, useMemo, useState } from "react";
import { clipSeconds, clipTime, NEWS_CLIP_MAX_SEC, newsInserts, type NewsClip } from "@/lib/youtube-process/news-format";

type Row = { n: number; url: string; start: string; end: string; label: string };
const rowOf = (n: number, clip?: NewsClip): Row => clip ? { n, url: clip.url, start: clipTime(clip.start), end: clipTime(clip.end), label: clip.label } : { n, url: "", start: "", end: "", label: "" };
const problem = (row: Row) => {
  const start = clipSeconds(row.start), end = clipSeconds(row.end);
  if (!row.url.trim()) return "영상 주소를 넣어 주세요";
  if (!/^https?:\/\//.test(row.url.trim())) return "주소는 http로 시작해요";
  if (start === null || end === null) return "구간을 0:18처럼 적어 주세요";
  if (end - start < 0.5) return "끝이 시작보다 늦어야 해요";
  if (end - start > NEWS_CLIP_MAX_SEC) return `한 클립은 ${NEWS_CLIP_MAX_SEC}초까지예요`;
  return "";
};

/**
 * 최신정보형 클립 준비 (대표 2026-12-14, 정본 3-1절): one row per [클립 n] of the 원고 — the video's address, the part to use (원본
 * 기준 시작~끝) and how the screen names the source. Only these are saved; the render PC takes that part when it makes the video.
 */
export function NewsClipPrep({ script, clips, editable, save }: { script: string; clips: NewsClip[] | undefined; editable: boolean; save: (clips: NewsClip[]) => void }) {
  const inserts = useMemo(() => newsInserts(script).filter(item => item.kind === "clip"), [script]);
  const numbers = useMemo(() => [...new Set([...inserts.map(item => item.n), ...(clips ?? []).map(clip => clip.n)])].sort((a, b) => a - b), [inserts, clips]);
  const [rows, setRows] = useState<Row[]>([]);
  // Rows are the screen's own: a save coming back (or another cell's save) never rewrites what is being typed; only new clip numbers add rows.
  useEffect(() => { setRows(current => numbers.map(n => current.find(row => row.n === n) ?? rowOf(n, clips?.find(clip => clip.n === n)))); }, [numbers]); // eslint-disable-line react-hooks/exhaustive-deps
  const commit = (next: Row[]) => {
    const kept = next.flatMap(row => { const start = clipSeconds(row.start), end = clipSeconds(row.end);
      return row.url.trim() || row.label.trim() ? [{ n: row.n, url: row.url.trim(), start: start ?? 0, end: end ?? 0, label: row.label.trim() }] : []; });
    if (JSON.stringify(kept) !== JSON.stringify(clips ?? [])) save(kept);
  };
  const set = (n: number, patch: Partial<Row>) => setRows(current => current.map(row => row.n === n ? { ...row, ...patch } : row));
  if (!numbers.length) return <p className="yp-hint">원고에 **[클립 1]**처럼 클립 줄을 쓰면 여기에 클립마다 칸이 생겨요.</p>;
  return <>
    <p className="yp-hint">클립마다 영상 주소(X · 유튜브 등)와 쓸 구간(원본 기준, 15:51.2처럼 소수 첫째 자리까지)을 적어요. 파일은 내려받아 두지 않아요. 영상을 만들 때 영상 만드는 컴퓨터가 그 구간만 받아 쓰고, 다 만들면 지워요.</p>
    <table className="yp-shots"><thead><tr><th>클립</th><th>영상 주소</th><th>시작</th><th>끝</th><th>화면 출처 표기</th></tr></thead>
      <tbody>{rows.map(row => { const head = inserts.find(item => item.n === row.n)?.head ?? "원고에 없는 클립"; const why = problem(row);
        return <tr key={row.n}>
          <td title={head}><b>{row.n}</b></td>
          <td><input className="yp-in" aria-label={`클립 ${row.n} 영상 주소`} placeholder="https://x.com/… 또는 https://youtu.be/…" value={row.url} readOnly={!editable}
            onChange={event => set(row.n, { url: event.target.value })} onBlur={() => commit(rows)} />
            {why ? <div className="yp-errline">{why}</div> : <div className="yp-muted">{head}</div>}</td>
          <td><input className="yp-in yp-w-auto" aria-label={`클립 ${row.n} 시작`} placeholder="0:18.0" size={8} value={row.start} readOnly={!editable} onChange={event => set(row.n, { start: event.target.value })} onBlur={() => commit(rows)} /></td>
          <td><input className="yp-in yp-w-auto" aria-label={`클립 ${row.n} 끝`} placeholder="0:24.5" size={8} value={row.end} readOnly={!editable} onChange={event => set(row.n, { end: event.target.value })} onBlur={() => commit(rows)} /></td>
          <td><input className="yp-in" aria-label={`클립 ${row.n} 화면 출처 표기`} placeholder="NBC News · 2026.1.27" value={row.label} readOnly={!editable} onChange={event => set(row.n, { label: event.target.value })} onBlur={() => commit(rows)} /></td>
        </tr>; })}</tbody></table>
  </>;
}
