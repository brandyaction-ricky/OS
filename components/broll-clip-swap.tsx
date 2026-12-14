"use client";

import { useCallback, useEffect, useState, type RefObject } from "react";
import { apiRequest } from "@/lib/api-client";
import "./web-short-theme-fix.css";
import "./broll-clip-swap.css";

interface Scene { n: number; of: number; from: number; to: number; said: string; id: string; text: string; thumb: string | null; excluded: string }
interface Candidate { id: string; text: string; seconds: number; fresh: boolean; thumb: string | null }
interface View { scene: Scene; query: string; candidates: Candidate[] }
interface Pick { n: number; from: number; clip: Candidate }
const API = "/api/v1/content/youtube-automation/myin";
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
/** 「10:29」 · 「10분 29초」 · 「629」 → seconds; null when it is not a time. */
export const clockSeconds = (text: string) => {
  const parts = text.trim().match(/\d+(\.\d+)?/g)?.map(Number);
  return !parts?.length || parts.length > 3 ? null : parts.reduce((sum, part) => sum * 60 + part, 0);
};
const message = (reason: unknown, fallback: string) => reason instanceof Error ? reason.message : fallback;

/**
 * 장면 클립 바꾸기 (대표 2026-12-14 「한 부분만 바꿀 때 … 하나만 수정할 수 있게」 · 「누가 봐도 이해할 수 있게」): on a finished B-roll video,
 * ① stop the video where the scene is (or type its time) ② pick another clip from the warehouse ③ one button makes the video again.
 * Several scenes can be gathered first, so the video is made once. Nothing is planned, previewed or prepared again.
 */
export function BrollClipSwap({ runId, token, video, probe, stamp, onChanged }: { runId: string; token: string | null; video?: RefObject<HTMLVideoElement | null>;
  /** 최종 검토 shows any kind of video: ask first whether this one is a finished B-roll video (again when `stamp`, the version's time, changes). */ probe?: boolean; stamp?: string | null; onChanged?: () => void }) {
  const [open, setOpen] = useState(!probe);
  const [time, setTime] = useState("");
  const [view, setView] = useState<View | null>(null);
  const [words, setWords] = useState("");
  const [picks, setPicks] = useState<Pick[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const look = useCallback(async (at: { t?: number; n?: number; q?: string }, label = "look") => {
    setBusy(label); setError(""); setDone("");
    try {
      const query = new URLSearchParams({ brollswap: runId, ...(at.n ? { n: String(at.n) } : { t: String(at.t ?? 0) }), ...(at.q !== undefined ? { q: at.q } : {}) });
      const next = await apiRequest<View>(`${API}?${query}`, { token });
      setView(next); setWords(at.q ?? ""); setTime(mmss(next.scene.from));
    } catch (reason) { setError(message(reason, "장면을 읽지 못했어요.")); } finally { setBusy(""); }
  }, [runId, token]);
  useEffect(() => {
    if (!probe) return;
    let live = true;
    apiRequest<{ open: boolean }>(`${API}?brollswap=${runId}&probe=1`, { token }).then((answer) => { if (live) setOpen(answer.open); }).catch(() => { if (live) setOpen(false); });
    return () => { live = false; };
  }, [probe, runId, stamp, token]);
  const fromTime = () => { const t = clockSeconds(time); if (t === null) setError("시간을 10:29처럼 적어 주세요."); else void look({ t }); };
  const fromVideo = () => { video?.current?.pause(); void look({ t: video?.current?.currentTime ?? 0 }); };
  const choose = (clip: Candidate) => { if (view) setPicks((list) => [...list.filter((pick) => pick.n !== view.scene.n), { n: view.scene.n, from: view.scene.from, clip }].sort((a, b) => a.n - b.n)); };
  const make = async () => {
    setBusy("make"); setError("");
    try {
      await apiRequest(API, { method: "PATCH", token, body: JSON.stringify({ action: "broll_swap", runId, swaps: picks.map((pick) => ({ n: pick.n, clip: pick.clip.id })) }) });
      setDone(`장면 ${picks.length}개의 클립을 바꿔 영상을 다시 만들고 있어요. 끝나면 새 버전으로 올라와요(앞 버전도 남아요).`);
      setPicks([]); setView(null); onChanged?.();
    } catch (reason) { setError(message(reason, "영상을 다시 만들지 못했어요.")); } finally { setBusy(""); }
  };

  if (!open && !done) return null;
  const scene = view?.scene, picked = picks.find((pick) => pick.n === scene?.n), taken = new Set(picks.map((pick) => pick.clip.id));
  return <section className="wsf bcs" aria-label="장면 클립 바꾸기">
    <div className="wsf-head"><b>장면 클립 바꾸기</b><span>한 장면의 그림만 다른 클립으로 바꿔요. 기획표 · 미리보기 · 자료 준비는 다시 하지 않아요.</span></div>
    <p className="wsf-step"><i>1</i>바꿀 장면 고르기</p>
    <div className="wsf-row">
      {video ? <button type="button" className="secondary-button" disabled={Boolean(busy)} onClick={fromVideo}>{busy === "look" ? "찾는 중…" : "영상을 멈춘 곳의 장면 가져오기"}</button> : null}
      <label className="bcs-time">{video ? "또는 시간" : "장면이 나오는 시간"} <input value={time} onChange={(event) => setTime(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") fromTime(); }} placeholder="예: 10:29" inputMode="numeric" aria-label="장면이 나오는 시간 (분:초)" /></label>
      <button type="button" className="secondary-button" disabled={Boolean(busy) || !time.trim()} onClick={fromTime}>이 시간의 장면 보기</button>
    </div>
    {scene ? <div className="bcs-scene">
      <div className="wsf-row"><b>{scene.n}번 장면</b><span>{mmss(scene.from)} ~ {mmss(scene.to)} · {Math.round((scene.to - scene.from) * 10) / 10}초 · 전체 {scene.of}장면</span>
        <button type="button" className="wsf-link" disabled={Boolean(busy) || scene.n <= 1} onClick={() => void look({ n: scene.n - 1 })}>◀ 앞 장면</button>
        <button type="button" className="wsf-link bcs-next" disabled={Boolean(busy) || scene.n >= scene.of} onClick={() => void look({ n: scene.n + 1 })}>다음 장면 ▶</button></div>
      {scene.said ? <p className="wsf-line">이때 나오는 말: 「{scene.said}」</p> : null}
      {/* eslint-disable-next-line @next/next/no-img-element -- private signed warehouse strip */}
      {scene.id ? <figure className="bcs-now">{scene.thumb ? <img src={scene.thumb} alt="" /> : null}
        <figcaption><b>지금 클립</b> {scene.text}{scene.excluded ? <em> · 지금은 빼 둔 클립이에요({scene.excluded})</em> : null}</figcaption></figure>
        : <p className="wsf-wait">이 장면은 {scene.text}이라 클립이 없어요. [앞 장면] · [다음 장면]으로 옮겨 보세요.</p>}
    </div> : null}
    {scene?.id ? <>
      <p className="wsf-step"><i>2</i>새 클립 고르기</p>
      <div className="wsf-row">
        <input className="bcs-words" value={words} onChange={(event) => setWords(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") void look({ n: scene.n, q: words }, "find"); }}
          placeholder="찾는 말 (예: 밤 거리 걷는 뒷모습) — 안 써도 돼요. 비워 두면 지금 클립과 비슷한 것부터 보여요" aria-label="찾는 말 (안 써도 돼요)" />
        <button type="button" className="secondary-button" disabled={Boolean(busy)} onClick={() => void look({ n: scene.n, ...(words.trim() ? { q: words.trim() } : {}) }, "find")}>{busy === "find" ? "찾는 중…" : "찾기"}</button>
      </div>
      {view!.candidates.length ? <ul className="bcs-list">{view!.candidates.filter((clip) => !taken.has(clip.id) || picked?.clip.id === clip.id).map((clip) =>
        <li key={clip.id} className={picked?.clip.id === clip.id ? "bcs-on" : undefined}><button type="button" onClick={() => choose(clip)} aria-pressed={picked?.clip.id === clip.id}>
          {/* eslint-disable-next-line @next/next/no-img-element -- private signed warehouse strip */}
          {clip.thumb ? <img src={clip.thumb} alt="" loading="lazy" /> : null}
          <span>{clip.text}</span><small>{clip.seconds}초{clip.fresh ? " · 처음 쓰는 촬영본" : ""}{picked?.clip.id === clip.id ? " · 골랐어요" : ""}</small></button></li>)}</ul>
        : <p className="wsf-wait">이 말로 찾은 클립 가운데 이 장면({Math.round((scene.to - scene.from) * 10) / 10}초)을 채울 수 있는 것이 없어요. 찾는 말을 바꿔 보세요.</p>}
    </> : null}
    {picks.length ? <>
      <p className="wsf-step"><i>3</i>영상 다시 만들기</p>
      <ul className="bcs-picks">{picks.map((pick) => <li key={pick.n}><span><b>{pick.n}번 장면</b> ({mmss(pick.from)}) → {pick.clip.text}</span>
        <button type="button" className="wsf-link" onClick={() => setPicks((list) => list.filter((item) => item.n !== pick.n))}>빼기</button></li>)}</ul>
      <div className="wsf-row"><button type="button" className="primary-button" disabled={Boolean(busy)} onClick={() => void make()}>{busy === "make" ? "시작하는 중…" : `장면 ${picks.length}개 바꿔서 영상 다시 만들기`}</button>
        <span className="wsf-on">바꿀 장면이 더 있으면 1번으로 돌아가 더 고른 뒤 한 번에 만들어요. 새 버전으로 올라오고 앞 버전도 남아요.</span></div>
    </> : null}
    {done ? <p className="wsf-done" role="status">{done}</p> : null}
    {error ? <p className="wsf-err" role="alert">{error}</p> : null}
  </section>;
}
