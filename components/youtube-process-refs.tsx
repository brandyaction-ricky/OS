"use client";
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { isOutlier, REF_GATE } from "@/lib/youtube-process/ref-gate";
import { parseYoutubeRef, type YpRef } from "@/lib/youtube-process/project";
import { sharedMarks, sourceFrom, times, type Part, type YpRefFacts, type YpSource } from "@/lib/youtube-process/sources";
import type { YpClient } from "./youtube-process-data";

const videoIdOf = (ref: YpRef) => ref.videoId ?? parseYoutubeRef(ref.url)?.videoId ?? "";
const viewsText = (views: number) => `조회수 ${views >= 10_000 ? `${(Math.round(views / 1_000) / 10).toLocaleString("ko-KR")}만` : views.toLocaleString("ko-KR")}회`;
const Picture = ({ id, url }: { id: string; url: string }) => id ? <a href={url} target="_blank" rel="noreferrer" className="yp-ref-th" style={{ backgroundImage: `url(https://i.ytimg.com/vi/${id}/mqdefault.jpg)` }} aria-hidden="true" tabIndex={-1} /> : null;
const Marked = ({ parts }: { parts: Part[] }) => <>{parts.map((part, index) => part.on ? <mark key={index} className="yp-taken">{part.text}</mark> : part.text)}</>;

/** Title · channel · views of a reference list, read when it is shown; a failed read keeps the saved titles. */
export function useRefFacts(client: YpClient | null | undefined, refs: YpRef[], normal = false) {
  const ids = [...new Set(refs.map(videoIdOf).filter(Boolean))].slice(0, 50).join(",");
  const [facts, setFacts] = useState<Record<string, YpRefFacts>>({});
  useEffect(() => {
    if (!client || !ids) return;
    let active = true;
    client.refFacts(ids.split(","), normal).then(rows => { if (active) setFacts(Object.fromEntries(rows.map(row => [row.videoId, row]))); }, () => undefined);
    return () => { active = false; };
  }, [client, ids, normal]);
  return (ref: YpRef): YpRefFacts | undefined => facts[videoIdOf(ref)];
}

/** One reference: its picture, title, channel and — for the 주제 참고 영상 — how many times its channel's normal it was watched. */
export function RefLine({ item, facts, children }: { item: YpRef; facts?: YpRefFacts; children?: React.ReactNode }) {
  const normal = times(facts?.views, facts?.median);
  return <li className="yp-refline"><Picture id={videoIdOf(item)} url={item.url} />
    <div><a href={item.url} target="_blank" rel="noreferrer">{facts?.title ?? item.title ?? item.url}</a>
      {facts ? <span className="yp-muted">{[facts.channel, normal ? `평소의 ${normal}배` : viewsText(facts.views)].join(" · ")}</span> : null}{children}</div></li>;
}

/**
 * 구조를 가져온 영상 under one 제목 · 썸네일 후보: paste an address, then write what was taken. The words both have light up in one color.
 * onChange's now = save at once (linking, taking away); typing waits like every other field.
 */
export function SourceBox({ name, source, ours, thumb = false, can, client, onChange }: {
  name: string; source?: YpSource; ours: string; thumb?: boolean; can: boolean; client?: YpClient | null; onChange?: (source: YpSource | undefined, now?: boolean) => void;
}) {
  const [url, setUrl] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  // The address is looked up before it is linked: by then the 기획안 may have moved on, so the newest onChange is called.
  const latest = useRef(onChange);
  useEffect(() => { latest.current = onChange; });
  if (!source) return !can ? null : <form className="yp-src-add" onSubmit={async event => {
    event.preventDefault();
    const ref = parseYoutubeRef(url);
    if (!ref) { setError("유튜브 영상 주소를 붙여 넣어 주세요."); return; }
    setError(""); setBusy(true);
    const facts = await client?.refFacts([ref.videoId!], false).then(rows => rows[0], () => undefined);
    setBusy(false); setUrl("");
    latest.current?.(sourceFrom(ref, facts, new Date().toISOString()), true);
  }}>
    <input className="yp-in yp-sm2" aria-label={`${name} 구조를 가져온 영상 주소`} placeholder="구조를 가져온 영상의 유튜브 주소" value={url} disabled={busy} onChange={event => setUrl(event.target.value)} />
    <button type="submit" className="yp-btn yp-sm" disabled={busy || !url.trim()}>{busy ? "찾는 중…" : "넣기"}</button>
    {error ? <div className="yp-errline" role="alert">{error}</div> : null}</form>;
  const ratio = times(source.views, source.subscribers), passed = source.views !== undefined && isOutlier({ ratio, views: source.views });
  // A thumbnail is compared by the words on it, a title by the title.
  const original = thumb ? source.copy ?? "" : source.title ?? "";
  const marks = sharedMarks(source.structure ?? "", original, ours), taken = marks.ours.some(part => part.on);
  return <div className="yp-src"><Picture id={source.videoId} url={source.url} />
    <div className="yp-src-b">
      <div className="yp-src-h"><span>구조를 가져온 영상</span>
        {source.views !== undefined ? <span className={`yp-tag ${passed ? "yp-ok" : "yp-warn"}`} title={`기준: 구독자의 ${REF_GATE.times}배 이상, 조회수 ${REF_GATE.minViews / 10_000}만 회 이상`}>{passed ? "기준 통과" : ratio === null ? "구독자 수 비공개" : "기준 미달"}</span> : null}
        {can ? <button type="button" className="yp-ib yp-xs" aria-label={`${name} 구조를 가져온 영상 빼기`} onClick={() => onChange?.(undefined, true)}><X size={12} /></button> : null}</div>
      <a href={source.url} target="_blank" rel="noreferrer">{source.title ? thumb ? source.title : <Marked parts={marks.original} /> : source.url}</a>
      <span className="yp-muted">{source.views === undefined ? "채널과 조회수를 읽지 못했어요. 뺐다가 다시 넣어 보세요."
        : [source.channel, viewsText(source.views), ratio === null ? "" : `구독자의 ${ratio}배`].filter(Boolean).join(" · ")}</span>
      {thumb ? can ? <label>원본 썸네일 글자<input className="yp-in yp-sm2" maxLength={200} value={source.copy ?? ""} placeholder="예) 딱 5가지만 하세요" onChange={event => onChange?.({ ...source, copy: event.target.value })} /></label>
        : source.copy ? <span><b>원본 썸네일 글자</b> <Marked parts={marks.original} /></span> : null : null}
      {can ? <label>가져온 구조<input className="yp-in yp-sm2" maxLength={200} value={source.structure ?? ""} placeholder="예) 딱 N가지만 하세요" onChange={event => onChange?.({ ...source, structure: event.target.value })} /></label>
        : source.structure ? <span><b>가져온 구조</b> {source.structure}</span> : null}
      {taken ? <div className="yp-src-same"><span className="yp-muted">같은 색 = 가져온 부분</span>{thumb && can ? <span><b>원본</b> <Marked parts={marks.original} /></span> : null}<span><b>우리</b> <Marked parts={marks.ours} /></span></div> : null}
    </div></div>;
}
