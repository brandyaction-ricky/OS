"use client";
import { useEffect, useRef, useState } from "react";
import { Images, Shuffle, Upload, X } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { ageLabel, compactCount } from "@/lib/youtube-process/discover";
import type { FinderRow } from "@/lib/youtube-process/finder";
import { CostTag, tokenEstimate, useCostConfirm, useCostModels } from "./cost-notice";
import { API, message } from "./youtube-process-finder-channels";

// 비슷한 썸네일 찾기 (대표 2026-12-16 A안) · 홈 화면처럼 보기 (nexlev): AI describes each thumbnail the OS has seen (lib/server/youtube-finder-thumbs.ts);
// a search finds the nearest descriptions. 홈 화면처럼 보기 stays in the browser: our picture is never sent unless 비슷한 것 찾기 is pressed.
type Token = string | null | undefined;
type Near = FinderRow & { similarity: number };
type Found = { desc: string; rows: Near[]; pool: number };
type Ask = { id?: string; text?: string; image?: string };

/** The demo answer: other rows of the screen with made-up likeness. */
const demoFound = (pool: FinderRow[], skip?: string): Found => ({ desc: "얼굴 클로즈업이 왼쪽, 오른쪽에 노란 큰 글자 두 줄, 어두운 배경 (체험 예시)",
  rows: pool.filter(row => row.id !== skip).slice(0, 6).map((row, index) => ({ ...row, similarity: 92 - index * 6 })), pool: pool.length });

/** One search, asked first when it may describe a picture (Claude Haiku, about 1원); words only cost an embedding. */
function useThumbSearch(token: Token, demo: boolean, pool: FinderRow[]) {
  const models = useCostModels(), { confirm, element } = useCostConfirm();
  const amount = tokenEstimate(models.haiku, 1_500, 1_300);
  const [found, setFound] = useState<Found | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const run = async (ask: Ask, described = false) => {
    if (!ask.text && !described && !await confirm({ model: models.haiku, amount, upTo: true, detail: "썸네일 1장 묘사", ok: "찾기",
      note: "AI가 썸네일을 글로 묘사하고, OS가 본 썸네일 중 묘사가 가장 닮은 것을 찾아요." })) return;
    setBusy(true); setError("");
    try { setFound(demo ? demoFound(pool, ask.id) : await apiRequest<Found>(API, { method: "POST", token, body: JSON.stringify({ action: "similar_thumbs", ...ask }) })); }
    catch (reason) { setError(message(reason, "비슷한 썸네일을 찾지 못했어요. 잠시 후 다시 해 주세요.")); }
    finally { setBusy(false); }
  };
  return { run, amount, found, busy, error, element };
}

/** Thumbnails laid out like YouTube's home: picture, two-line title, channel, views and age. */
function HomeGrid({ rows, mine }: { rows: (FinderRow | Near)[]; mine?: { picture: string; title: string; channel: string } | null }) {
  return <ul className="yp-fd-home">{rows.map(row => <li key={row.id}>
    {row.id === "mine" && mine ? <>{/* eslint-disable-next-line @next/next/no-img-element -- our own picture, an object URL */}
      <img className="yp-fd-hthumb" src={mine.picture} alt="우리 썸네일" />
      <b className="yp-fd-htitle">{mine.title || "우리 영상 제목"}</b><span className="yp-muted">{mine.channel || "우리 채널"} · <span className="yp-tag">우리 것</span></span></>
    : <a href={`https://www.youtube.com/watch?v=${row.id}`} target="_blank" rel="noreferrer">
      {/* eslint-disable-next-line @next/next/no-img-element -- YouTube's thumbnail */}
      {row.thumb ? <img className="yp-fd-hthumb" src={row.thumb} alt="" loading="lazy" /> : <span className="yp-fd-hthumb" />}
      <b className="yp-fd-htitle">{row.title}</b>
      <span className="yp-muted">{row.channelTitle}</span>
      <span className="yp-muted">조회수 {compactCount(row.views)}회 · {ageLabel(row.publishedAt)}{"similarity" in row ? ` · 닮은 정도 ${row.similarity}%` : ""}</span></a>}</li>)}</ul>;
}

function Results({ found, error }: { found: Found | null; error: string }) {
  if (error) return <p className="yp-errline" role="alert">{error}</p>;
  if (!found) return null;
  return <>
    <p className="yp-hint">AI가 본 썸네일: {found.desc}</p>
    {found.rows.length ? <HomeGrid rows={found.rows} /> : <p className="yp-pempty">닮은 썸네일이 아직 없어요. OS가 본 썸네일이 늘면 다시 찾아 주세요.</p>}
    <p className="yp-hint">OS가 지금까지 본 썸네일 {found.pool.toLocaleString("ko-KR")}장 중에서 찾았어요. 검색하거나 채널을 분석할수록 늘어요.</p></>;
}

/** 영상 상세: thumbnails that look like this one. */
export function ThumbSimilar({ row, pool, token, demo }: { row: FinderRow; pool: FinderRow[]; token: Token; demo: boolean }) {
  const search = useThumbSearch(token, demo, pool);
  return <section className="yp-fd-comments"><h3 className="yp-fd-h3"><Images size={14} aria-hidden="true" /> 비슷한 썸네일</h3>
    {!search.found ? <div className="yp-row-btns"><button type="button" className="yp-btn yp-sm" disabled={search.busy || (!row.thumb && !demo)} onClick={() => void search.run({ id: row.id })}>
      {search.busy ? "찾는 중…" : "이 썸네일과 비슷한 것 찾기"}</button><CostTag kind="paid" amount={search.amount} upTo /></div> : null}
    <Results found={search.found} error={search.error} />{search.element}</section>;
}

/** A picked file as a 480px-wide JPEG data: URL (what the AI reads; a phone photo would be megabytes). */
async function shrink(file: File) {
  const bitmap = await createImageBitmap(file), scale = Math.min(1, 480 / bitmap.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.85);
}
const MINE = { id: "mine" } as FinderRow;

/** 홈 화면처럼 보기 (nexlev): our thumbnail and title among the found videos, as a viewer scrolling YouTube's home would see them. */
export function HomePreview({ rows, token, demo, onClose }: { rows: FinderRow[]; token: Token; demo: boolean; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), file = useRef<HTMLInputElement>(null);
  const [picture, setPicture] = useState(""), [title, setTitle] = useState(""), [channel, setChannel] = useState("");
  // 12 cards (11 found + ours) fill 3 · 2 · 1 columns evenly; fewer found keep whole rows of 6 when they can.
  const found = rows.filter(row => row.thumb || demo).slice(0, 11), others = found.length >= 5 ? found.slice(0, Math.floor((found.length + 1) / 6) * 6 - 1) : found;
  const [order, setOrder] = useState<FinderRow[]>(() => [...others.slice(0, 4), MINE, ...others.slice(4)]);
  const [words, setWords] = useState("");
  const search = useThumbSearch(token, demo, rows);
  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => () => { if (picture) URL.revokeObjectURL(picture); }, [picture]);
  const shuffle = () => { const list = [...others].sort(() => Math.random() - 0.5), at = Math.floor(Math.random() * (list.length + 1)); setOrder([...list.slice(0, at), MINE, ...list.slice(at)]); };
  const pick = (chosen: File | undefined) => { if (chosen?.type.startsWith("image/")) setPicture(URL.createObjectURL(chosen)); };
  const findLike = async () => { const chosen = file.current?.files?.[0]; if (chosen) await search.run({ image: await shrink(chosen) }); };
  // The cost ask is a dialog inside this one: only this dialog's own close counts.
  return <dialog ref={dialog} className="yp-modal yp-wide yp-fd-detail" aria-label="홈 화면처럼 보기" onClose={event => { if (event.target === dialog.current) onClose(); }}>
    <div className="yp-modal-h"><span className="yp-fd-dt">홈 화면처럼 보기</span><span className="yp-sp" /><button type="button" className="yp-ib" aria-label="닫기" onClick={onClose}><X size={16} /></button></div>
    <div className="yp-modal-b">
      <p className="yp-hint">우리 썸네일과 제목을 넣으면 지금 찾은 영상 사이에 섞어서 유튜브 홈처럼 보여 줘요. 그림은 이 컴퓨터 안에서만 보여요.</p>
      <div className="yp-fd-hform">
        <label className="yp-btn"><Upload size={14} aria-hidden="true" /> {picture ? "썸네일 바꾸기" : "우리 썸네일 고르기"}
          <input ref={file} className="yp-fd-file" type="file" accept="image/jpeg,image/png,image/webp" onChange={event => pick(event.target.files?.[0])} /></label>
        <input className="yp-in" value={title} maxLength={100} placeholder="우리 영상 제목" aria-label="우리 영상 제목" onChange={event => setTitle(event.target.value)} />
        <input className="yp-in" value={channel} maxLength={40} placeholder="우리 채널" aria-label="채널 이름" onChange={event => setChannel(event.target.value)} />
        <button type="button" className="yp-btn" disabled={!others.length} onClick={shuffle}><Shuffle size={14} aria-hidden="true" /> 자리 섞기</button></div>
      {!others.length ? <p className="yp-pempty">먼저 영상을 찾아 주세요. 찾은 영상 사이에 섞어서 보여 줘요.</p>
      : !picture ? <p className="yp-pempty">우리 썸네일을 골라 주세요.</p>
      : <HomeGrid rows={order} mine={{ picture, title, channel }} />}
      <h3 className="yp-fd-h3"><Images size={14} aria-hidden="true" /> 비슷한 썸네일 찾기</h3>
      <div className="yp-row-btns"><button type="button" className="yp-btn yp-sm" disabled={!picture || search.busy} onClick={() => void findLike()}>{search.busy ? "찾는 중…" : "우리 썸네일과 비슷한 것 찾기"}</button>
        <CostTag kind="paid" amount={search.amount} upTo /></div>
      <form className="yp-fd-hform" onSubmit={event => { event.preventDefault(); if (words.trim().length >= 2) void search.run({ text: words.trim() }); }}>
        <input className="yp-in" value={words} maxLength={120} placeholder="말로 찾기 · 예) 얼굴 클로즈업, 노란 큰 글자" aria-label="말로 썸네일 찾기" onChange={event => setWords(event.target.value)} />
        <button type="submit" className="yp-btn" disabled={search.busy || words.trim().length < 2}>말로 찾기</button><CostTag kind="paid" amount={1} upTo /></form>
      <Results found={search.found} error={search.error} />{search.element}
    </div>
  </dialog>;
}
