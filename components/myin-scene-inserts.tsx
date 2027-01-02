"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "@/lib/api-client";

const API = "/api/v1/content/youtube-automation/myin";
const MAX_BYTES = 20 * 1024 * 1024;
const CLOSED = "전체 영상을 만드는 중이에요. 끝난 뒤에 바꿀 수 있어요.";
/** GET myin?inserts= : the files put in this video's scenes. `n` = the scene now (null: none starts there any more), `sheet` = its cell on the sheets shown. */
interface Insert { id: string; was: number; n: number | null; sheet: number | null; video: boolean; /** Inside the scene's phone or shop page. */ photo: boolean; /** The thumbnail in the first scene. */ thumb: boolean; by: string; at: string; url: string }
interface Reply { can: boolean; open: boolean; finished: boolean; drawnAt: string | null; thumb: { ready: boolean; changed: boolean } | null; items: Insert[] }

/**
 * 장면에 그림 · 영상 넣기 (개발 요청 2026-12-30): any scene of the 점검 시트 takes a picture or a clip of ours in place of what it draws. It is seen
 * in its cell at once; the render PC then draws the sheets with it. `seen` = the sheets on screen (a new set is a new drawing).
 */
export function useSceneInserts({ runId, token, on, storyboardAt, refresh, onChanged }: { runId: string; token: string | null; /** Not asked for while the sheets are closed and nothing was put in. */ on: boolean;
  storyboardAt: string; refresh: string; onChanged: () => Promise<void> }) {
  const [state, setState] = useState<Reply | null>(null);
  const [busy, setBusy] = useState<number | string | null>(null);
  const [error, setError] = useState("");
  const [back, setBack] = useState<number[]>([]);   // 「원래대로」를 누른 칸: the sheet shows the file until it is drawn again
  const picker = useRef<HTMLInputElement>(null);
  const photos = useRef<HTMLInputElement>(null);
  const target = useRef(0);
  const load = useCallback(async () => { setState(await apiRequest<Reply>(`${API}?inserts=${runId}`, { token })); }, [runId, token]);
  useEffect(() => { if (on) load().catch(() => undefined); }, [on, load, refresh]);
  const drawnAt = state?.drawnAt;
  useEffect(() => setBack([]), [drawnAt]);

  const patch = <T,>(body: Record<string, unknown>) => apiRequest<T>(API, { method: "PATCH", token, body: JSON.stringify({ runId, ...body }) });
  const confirmed = () => !state?.finished || window.confirm("완성 영상이 있어요. 바꾸면 「전체 영상 만들기」 앞으로 돌아가요. 지금 완성본은 예전 버전으로 남고, 목소리와 자막은 그대로예요. 바꿀까요?");
  const run = async (key: number | string, work: () => Promise<unknown>) => {
    setBusy(key); setError("");
    try { await work(); await load(); await onChanged(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "바꾸지 못했어요."); }
    finally { setBusy(null); }
  };
  const put = (n: number, file: File, photo = false) => {
    if (file.size > MAX_BYTES) { setError("20MB 이하 이미지 · 영상만 넣을 수 있어요."); return; }
    void run(n, async () => {
      const { uploadUrl, path } = await patch<{ uploadUrl: string; path: string }>({ action: "insert_url", type: file.type });
      const response = await fetch(uploadUrl, { method: "PUT", headers: { "content-type": file.type, "x-upsert": "true" }, body: file });
      if (!response.ok) throw new Error("파일을 올리지 못했어요. 다시 해 주세요.");
      await patch({ action: "insert", n, storyboardAt, path, ...(photo ? { photo } : {}) });
      setBack((now) => now.filter((x) => x !== n));
    });
  };
  const drop = (item: Insert) => { if (confirmed()) void run(item.sheet ?? item.id, async () => { await patch({ action: "insert_drop", path: item.id }); if (item.sheet) setBack((now) => [...now, item.sheet!]); }); };
  const at = (n: number) => state?.items.find((item) => item.sheet === n);
  const waiting = (item: Insert) => !drawnAt || item.at > drawnAt;
  const first = state?.items.find((item) => item.thumb);
  const thumbOn = () => { if (confirmed()) void run("thumb", async () => { await patch({ action: "insert_thumb" }); setBack((now) => now.filter((x) => x !== 1)); }); };
  const lost = state?.items.filter((item) => item.n === null) ?? [];

  return {
    /** Over the cell's picture, until the sheet itself has it. */
    cover: (n: number) => { const item = at(n); return !item || item.photo || !waiting(item) ? null : <span className="yt-scene-insert">{item.video
      ? <video src={item.url} muted loop autoPlay playsInline />
      // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL from private storage
      : <img src={item.url} alt={`장면 #${n}에 넣은 그림`} />}</span>; },
    actions: (n: number, takesPhoto = false) => {
      if (!state?.can) return null;
      const item = at(n), off = busy !== null || !state.open;
      const title = state.open ? undefined : CLOSED;
      return <><span className="yt-scene-acts">
        {takesPhoto ? <button type="button" className="yt-scene-btn" disabled={off} title={title} onClick={() => { if (confirmed()) { target.current = n; photos.current?.click(); } }}>{item?.photo ? "화면 속 사진 바꾸기" : "화면 속 사진 넣기"}</button> : null}
        <button type="button" className="yt-scene-btn" disabled={off} title={title}
          onClick={() => { if (confirmed()) { target.current = n; picker.current?.click(); } }}>{busy === n ? "바꾸는 중…" : takesPhoto ? "장면 통째로 바꾸기" : item ? "다른 파일로" : "그림 · 영상 넣기"}</button>
        {item ? <button type="button" className="yt-scene-btn" disabled={off} onClick={() => drop(item)}>원래대로</button> : null}
      </span>
      {item ? <small>{item.thumb ? "썸네일 · " : item.photo ? "화면 속 사진 · " : ""}{item.by} 넣음{waiting(item) ? " · 시트에 반영하는 중" : ""}</small> : back.includes(n) ? <small>원래 화면으로 다시 그리는 중</small> : null}</>;
    },
    /** 첫 화면에 썸네일 그대로 (대표 2026-12-30): the PD turns it on for a thumbnail with a diagram on it. */
    thumb: state?.thumb ? <div className="yt-note yt-thumb-first">
      <label><input type="checkbox" checked={Boolean(first)} disabled={busy !== null || !state.open || (!first && !state.thumb.ready)} title={state.open ? undefined : CLOSED}
        onChange={(event) => { if (event.target.checked) thumbOn(); else if (first) drop(first); }} /> <strong>첫 화면에 썸네일을 그대로 보여 주기</strong>{busy === "thumb" ? <small> 바꾸는 중…</small> : null}</label>
      <p>{!state.thumb.ready && !first ? "A 최종 썸네일을 넣으면 켤 수 있어요."
        : "A 최종 썸네일이 첫 장면에 통째로 나와요. 썸네일에 도식이 있을 때 켜 주세요. 배경이 사진인 썸네일은 네모난 가장자리가 보여서 끄는 편이 나아요."}</p>
      {first && state.thumb.changed ? <p><strong>켠 뒤에 썸네일이 바뀌었어요.</strong> <button type="button" className="secondary-button compact" disabled={busy !== null || !state.open} onClick={thumbOn}>새 썸네일로 바꾸기</button></p> : null}
    </div> : null,
    /** Files whose scene is gone: the 기획표 was written again and nothing starts there now. */
    lost: lost.length ? <div className="yt-note yt-warn"><strong>넣은 그림 {lost.length}개가 지금 기획표와 맞지 않아요</strong>
      <p>기획표가 바뀌어 그 그림을 넣은 장면을 찾지 못했어요. 영상에는 들어가지 않아요. 넣을 장면을 고르거나 지워 주세요.</p>
      <ul className="yt-scene-list">{lost.map((item) => <li key={item.id}>
        <span className="yt-scene-cell yt-scene-lost">{item.video ? <video src={item.url} muted playsInline preload="metadata" />
          // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL from private storage
          : <img src={item.url} alt={`전에 #${item.was}에 넣은 그림`} />}</span>
        <span>전에 #{item.was} · {item.by}</span>
        <form className="yt-scene-acts" onSubmit={(event) => { event.preventDefault(); const n = Number(new FormData(event.currentTarget).get("n")); if (n && confirmed()) void run(item.id, () => patch({ action: "insert", n, storyboardAt, path: item.id })); }}>
          <input name="n" type="number" min={1} max={400} required aria-label="넣을 장면 번호" placeholder="장면 번호" />
          <button type="submit" className="secondary-button compact" disabled={busy !== null || !state?.open || !storyboardAt}>이 장면에 넣기</button>
          <button type="button" className="secondary-button compact" disabled={busy !== null || !state?.open} onClick={() => drop(item)}>지우기</button></form>
      </li>)}</ul></div> : null,
    error: error ? <p className="yt-note yt-warn" role="alert">{error}</p> : null,
    picker: <><input ref={picker} type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime" hidden aria-label="장면에 넣을 그림 · 영상"
      onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) put(target.current, file); }} />
      <input ref={photos} type="file" accept="image/jpeg,image/png,image/webp" hidden aria-label="휴대폰 · 상세페이지 화면 속에 넣을 사진"
        onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) put(target.current, file, true); }} /></>,
  };
}
