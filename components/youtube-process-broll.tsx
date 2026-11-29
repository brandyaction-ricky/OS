"use client";
import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "@/lib/api-client";
import { useSession } from "./session-provider";

type Clip = { id: string; file: string; start: number; end: number; portrait: boolean; scene: string; excluded: boolean; reason: string; tagged: boolean; thumb: string | null };
type Page = { total: number; page: number; size: number; clips: Clip[] };
const sec = (n: number) => `${Math.floor(n / 60)}:${String(Math.round(n % 60)).padStart(2, "0")}`;

/**
 * 클립 창고 (B-roll 에세이형, 대표 2026-11-29): the owner's own clips the B-roll 기획표 picks from — each as its three-frame strip with the
 * AI's scene line. 빼 두기 keeps a clip out of every storyboard (a person's call over the AI's); 빼 둔 클립 shows why and brings it back.
 */
export function YoutubeBrollScreen() {
  const { accessToken, demo } = useSession();
  const [excluded, setExcluded] = useState(false), [q, setQ] = useState(""), [query, setQuery] = useState(""), [page, setPage] = useState(0);
  const [data, setData] = useState<Page | null>(null), [busy, setBusy] = useState(""), [error, setError] = useState("");
  const load = useCallback(async () => {
    if (demo) { setData({ total: 0, page: 0, size: 48, clips: [] }); return; }
    try {
      setData(await apiRequest<Page>(`/api/v1/content/youtube-automation/broll?${new URLSearchParams({ q: query, page: String(page), ...(excluded ? { excluded: "1" } : {}) })}`, { token: accessToken }));
      setError("");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "클립 창고를 열지 못했어요."); }
  }, [accessToken, demo, excluded, page, query]);
  useEffect(() => { void load(); }, [load]);
  const toggle = async (clip: Clip) => {
    setBusy(clip.id);
    try { await apiRequest("/api/v1/content/youtube-automation/broll", { method: "PATCH", token: accessToken, body: JSON.stringify({ id: clip.id, excluded: !clip.excluded }) }); await load(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "바꾸지 못했어요."); }
    finally { setBusy(""); }
  };
  const pages = data ? Math.max(1, Math.ceil(data.total / data.size)) : 1;
  return <>
    <div className="yp-broll-bar">
      <div className="yp-seg2" role="tablist" aria-label="클립">
        <button type="button" role="tab" aria-selected={!excluded} className={excluded ? "" : "yp-on"} onClick={() => { setExcluded(false); setPage(0); }}>쓸 수 있는 클립</button>
        <button type="button" role="tab" aria-selected={excluded} className={excluded ? "yp-on" : ""} onClick={() => { setExcluded(true); setPage(0); }}>빼 둔 클립</button>
      </div>
      <form className="yp-broll-find" onSubmit={(event) => { event.preventDefault(); setQuery(q.trim()); setPage(0); }}>
        <input className="yp-in" value={q} maxLength={80} placeholder="장면으로 찾기 (예: 밤 물가, 키보드)" aria-label="장면으로 찾기" onChange={(event) => setQ(event.target.value)} />
        <button type="submit" className="yp-btn yp-sm">찾기</button>
      </form>
    </div>
    <p className="yp-hint">대표가 찍은 영상을 3~10초로 나눈 클립이에요. 얼굴이 보이는 클립은 처음부터 올리지 않고, 다른 사람 얼굴 · 간판 · 번호판 · 화면 글자가 보이면 AI가 빼 둬요. 기획표에 쓰면 안 되는 클립은 [빼 두기]를 눌러요.</p>
    {error ? <p className="yp-errline" role="alert">{error}</p> : null}
    {!data ? <p className="yp-hint" role="status">불러오는 중이에요…</p>
      : !data.clips.length ? <p className="yp-pempty">{query ? "찾는 장면의 클립이 없어요." : excluded ? "빼 둔 클립이 없어요." : "아직 클립이 없어요. 창고 컴퓨터에서 영상을 가져오면 여기에 들어와요."}</p>
      : <ul className="yp-broll-grid">{data.clips.map((clip) => <li key={clip.id} className="yp-card yp-broll-clip">
        {clip.thumb ? <img src={clip.thumb} alt={clip.scene || "클립 미리보기"} loading="lazy" /> : <div className="yp-broll-nothumb">미리보기 없음</div>}
        <div className="yp-card-b">
          <p className="yp-broll-scene">{clip.tagged ? clip.scene || "—" : "AI가 태그를 붙이는 중이에요"}</p>
          <small className="yp-muted">{clip.file} · {sec(clip.start)}~{sec(clip.end)} ({Math.round((clip.end - clip.start) * 10) / 10}초){clip.portrait ? " · 세로" : ""}</small>
          {clip.excluded ? <small className="yp-broll-why">빼 둔 이유: {clip.reason || "—"}</small> : null}
          <div className="yp-row-btns"><button type="button" className="yp-btn yp-sm" disabled={busy === clip.id} onClick={() => void toggle(clip)}>{busy === clip.id ? "바꾸는 중…" : clip.excluded ? "다시 쓰기" : "빼 두기"}</button></div>
        </div></li>)}</ul>}
    {data && data.total > data.size ? <div className="yp-row-btns yp-broll-pages">
      <button type="button" className="yp-btn yp-sm" disabled={page === 0} onClick={() => setPage(page - 1)}>이전</button>
      <span>{page + 1} / {pages} · {data.total}개</span>
      <button type="button" className="yp-btn yp-sm" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>다음</button></div> : data ? <p className="yp-hint">{data.total}개</p> : null}
  </>;
}
