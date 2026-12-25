"use client";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ImagePlus, Pin, Sparkles } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { SLOTS, type YpSlot, type YpThumbPick } from "@/lib/youtube-process/stages";
import type { YpFit } from "@/lib/youtube-process/direction";
import { ThumbFrame } from "@/lib/youtube-process/thumb-frame";
import { collageKickerAt, collageLabelExtras, isRedFrame, isSpecFrame, redKickerAt, specKickerAt, THUMB_SPEC, THUMB_STYLES, thumbLayout, withChannelAccent, type ThumbCopy, type ThumbEdit, type ThumbFrameKind, type ThumbLabel, type ThumbLook, type ThumbNumberLabel, type ThumbSubject, type ThumbTool } from "@/lib/youtube-process/thumb-style";
import { FitLine } from "./youtube-process-direction";
import type { useYpBundle } from "./youtube-process-frame";
import { channelOf } from "@/lib/youtube-process/channel-style";
import { useChannelCards } from "./youtube-channel-styles";
import { ThumbLookFields } from "./youtube-thumb-look";

// 롱폼 애니메이션 썸네일 고르기 (요청 2026-11-09): a YouTube home feed with the PD's candidate among the market videos the AI read.
// Picture ‹ › and copy ‹ › turn apart; 고정 keeps the copy while the pictures turn. 고르기 makes the PNG with the same frame.
type Copy = ThumbCopy & { fit?: YpFit };
type Candidate = { id: string; n: number; at: string; by: string; path: string; url: string | null; scene: string; why: string; refs: string[]; copies: Copy[]; tool: ThumbTool; subject?: ThumbSubject; frame?: ThumbFrameKind; flip?: boolean; labels?: ThumbLabel[]; kicker?: { x: number; y: number }; look?: ThumbLook; label?: ThumbNumberLabel; kickerInk?: "black" };
type Feed = { id: string; title: string; channel: string; views: number; thumbnail: string };
type View = { style: string | null; feed: Feed[]; candidates: Candidate[]; kickerFont?: string | null };
export type ThumbPicked = { path: string; name: string; copy: ThumbCopy; fit?: YpFit; pick: YpThumbPick };

/** 틀: 규격형 (새 후보의 기본, 정본 「유튜브 썸네일 글자 규격」 2026-12-08) · 콜라주형 (D안) · 기본형 (흰 바탕 + 아래 제목) · 인물형 (사진 가득 + 파랑 · 검정 박스) · 베마이형 (2026-12-14). */
const FRAMES = [["spec", "규격형", "정본 글자 규격 · 2줄(어두운 사진) · 1줄(밝은 사진)"], ["redbox", "레드 박스형", "브랜디액션 글자 규격 A · 아랫줄 레드 박스(한 줄이면 핵심 단어만 레드)"], ["redtext", "레드 글자형", "브랜디액션 글자 규격 D · 아랫줄 레드 글자"], ["collage", "콜라주형", "고민하는 뒷모습 + 속마음 · 두 줄"], ["", "기본형", "흰 바탕 피사체"], ["person", "인물형", "상황 사진"], ["basic", "베마이형", "어두운 사진 · 흰 띠 위 줄 + 빨강 강조 아래 줄"]] as const;
/** 규격형 소문구 글꼴 (부크크 명조 Bold): not in the repo, so the screen adds it from the OS's signed link (the PNG has the same file). */
export function SpecKickerFont({ url }: { url?: string | null }) {
  return url ? <style>{`@font-face { font-family: ${THUMB_SPEC.kicker.font}; src: url("${url}") format("truetype"); font-weight: ${THUMB_SPEC.kicker.weight}; font-style: normal; font-display: swap; }`}</style> : null;
}
type FrameKey = "" | ThumbFrameKind;
const views = (n: number) => n >= 10_000 ? `조회수 ${Math.round(n / 1000) / 10}만회` : `조회수 ${n.toLocaleString("ko-KR")}회`;

/** The 1280×720 frame shrunk to its box, so the screen shows exactly what the PNG will be. */
export function Scaled({ children }: { children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!box.current) return;
    const observer = new ResizeObserver(([entry]) => { if (stage.current) stage.current.style.transform = `scale(${entry.contentRect.width / 1280})`; });
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);
  return <div ref={box} className="yp-tp-frame"><div ref={stage} className="yp-tp-stage">{children}</div></div>;
}

export function ThumbPicker({ page, title, planCopies, dirKey = "", picked, can, busyJob, onPick, onMake }: {
  page: ReturnType<typeof useYpBundle>; title: string; planCopies: Copy[];
  /** 기획안 only: the direction each copy is judged against (영상 방향). */
  dirKey?: string;
  /** What each slot holds now (candidate ids), to mark them on the feed. */
  picked: Partial<Record<YpSlot, string>>;
  can: boolean; busyJob: boolean;
  onPick: (slot: YpSlot, value: ThumbPicked) => Promise<void> | void;
  /** 기획안 only: [썸네일 후보 만들기] with the tool and how many. 제작 shows no generation. */
  onMake?: (tool: ThumbTool, count: number, frame?: ThumbFrameKind, look?: ThumbLook) => void;
}) {
  const projectId = page.bundle?.project.id;
  const [data, setData] = useState<View | null>(null);
  const urls = useRef(new Map<string, string>());
  const [img, setImg] = useState(0);
  const [cpy, setCpy] = useState(0);
  const [pinned, setPinned] = useState<Copy | null>(null);
  const [mode, setMode] = useState<"feed" | "large" | "phone" | "archive">("feed");
  const [onlyPicked, setOnlyPicked] = useState(false);
  const [tool, setTool] = useState<ThumbTool>(() => { try { return localStorage.getItem("yp-thumb-tool") === "chatgpt" ? "chatgpt" : "flow"; } catch { return "flow"; } });
  const [count, setCount] = useState(6);
  // makeFrame: what the next candidates are made for (remembered per viewer); frame: the one the shown candidate is set in.
  // 채널별 썸네일 기본 틀 (대표 2026-12-14): the project's channel card sets what new candidates are made for; picking here changes this video only.
  const channel = channelOf(useChannelCards(), page.bundle?.project.yp.topic.channel);
  const [makeFrame, setMakeFrame] = useState<FrameKey>("spec");
  // 콜라주형 조립 설정 (대표 2026-12-17 2안): the channel's, changed here for this video only — the next candidates are made with it and a
  // candidate opens in the one it was made with.
  const [thumbLook, setThumbLook] = useState<ThumbLook | undefined>();
  useEffect(() => { if (channel) { setMakeFrame(channel.thumbFrame ?? "spec"); setThumbLook(channel.thumbLook); } }, [channel]);
  const [frame, setFrame] = useState<FrameKey>("");
  const [flip, setFlip] = useState(false);
  const [noLabel, setNoLabel] = useState(false);
  const [refNote, setRefNote] = useState("");
  const [busy, setBusy] = useState<YpSlot | "">("");
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    if (!projectId || !page.accessToken || page.demo) return;
    try {
      const next = await apiRequest<View>(`/api/v1/content/youtube/projects/${projectId}/thumbs`, { token: page.accessToken });
      // A picture keeps its first link (an hour): a new one each poll would download it again (egress).
      for (const c of next.candidates) { if (c.url && !urls.current.has(c.path)) urls.current.set(c.path, c.url); c.url = urls.current.get(c.path) ?? c.url; }
      setData(next);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "후보를 읽지 못했어요."); }
  }, [projectId, page.accessToken, page.demo]);
  // Again when the job ends, so the last pictures handed in show.
  useEffect(() => { void load(); }, [load, busyJob]);
  useEffect(() => {
    if (!busyJob) return;
    const timer = window.setInterval(() => void load(), 15_000);
    return () => window.clearInterval(timer);
  }, [busyJob, load]);
  const style = data?.style ? withChannelAccent(THUMB_STYLES[data.style], channel?.thumbAccent) : null;
  const list = useMemo(() => data?.candidates ?? [], [data]);
  const current = list[Math.min(img, Math.max(0, list.length - 1))];
  // 영상 QA 6/7: this picture's copies in the order the AI sent them, then the 기획안's (it put the 기획안 A first before).
  const copies = useMemo(() => {
    const seen = new Set<string>(), out: Copy[] = [];
    for (const copy of [...(current?.copies ?? []), ...planCopies]) if (copy.text.trim() && !seen.has(copy.text)) { seen.add(copy.text); out.push(copy); }
    return out;
  }, [planCopies, current]);
  const copy: Copy = pinned ?? copies[Math.min(cpy, Math.max(0, copies.length - 1))] ?? { text: title };
  // 영상 QA 6/7: turning the picture keeps the copy on screen when the next picture has it too (else its first).
  const keep = useRef("");
  const turnImage = (step: number) => { if (!list.length) return; keep.current = copy.text; setImg((img + step + list.length) % list.length); };
  useEffect(() => { if (!keep.current) return; const at = copies.findIndex(row => row.text === keep.current); keep.current = ""; setCpy(Math.max(0, at)); }, [copies]);
  // A candidate opens in the frame it was made for (and mirror) — the PD can still switch.
  // The look as text: each 15 s poll brings new objects, and the PD's change here must not be undone by one.
  const madeLook = current?.look ? JSON.stringify(current.look) : "";
  useEffect(() => { setFrame(current?.frame ?? ""); setFlip(Boolean(current?.flip)); setNoLabel(false); if (madeLook) setThumbLook(JSON.parse(madeLook) as ThumbLook); }, [current?.id, current?.frame, current?.flip, madeLook]);
  const turnCopy = (step: number) => { if (!copies.length || pinned) return; setCpy((cpy + step + copies.length) % copies.length); };
  // A collage shows the AI's 이름표 and puts the 속마음 at the spot the AI picked in its picture (역할별 배치, 2026-12-06); both go with
  // the pick, so 제작's 다듬기 can move them.
  const tags = frame === "collage" && style ? collageLabelExtras(current?.labels, style) : [];
  const aiSpot = !thumbLook?.kicker || thumbLook.kicker === "spot";
  const voice = frame === "collage" && style && aiSpot ? collageKickerAt(current?.kicker, copy, style)
    : isRedFrame(frame) ? redKickerAt((current?.kicker?.x ?? 75) < 50 ? "left" : "right", copy) : isSpecFrame(frame) && style ? specKickerAt(current?.kicker, copy, style) : null;
  // 브랜디액션 규격 (정본 v1.1): the candidate's number label, unless this copy already has a 소문구 — one supporting line only.
  const label = isRedFrame(frame) && !voice ? current?.label : undefined;
  const look: ThumbEdit | undefined = frame ? { frame, ...(frame === "person" && flip ? { flip: true } : {}), ...(tags.length ? { extras: tags } : {}), ...(voice ? { kickerAt: voice } : {}),
    ...(label && !noLabel ? { label } : {}), ...(isRedFrame(frame) && voice && current?.kickerInk ? { kickerInk: current.kickerInk } : {}),
    ...(frame === "collage" && thumbLook ? { look: thumbLook } : {}) } : undefined;
  const checks = style ? thumbLayout(copy, style, look).checks : [];
  const pick = async (slot: YpSlot) => {
    if (!current || !projectId || !page.accessToken) return;
    setBusy(slot); setError("");
    try {
      const made = await apiRequest<{ path: string; name: string }>(`/api/v1/content/youtube/projects/${projectId}/thumbs`, { method: "POST", token: page.accessToken,
        body: JSON.stringify({ candidate: current.id, copy: { text: copy.text, accent: copy.accent ?? "" }, kind: onMake ? "plan_thumb" : "thumb", ...(look ? { edit: look } : {}) }) });
      await onPick(slot, { ...made, copy, ...(copy.fit ? { fit: copy.fit } : {}), pick: { candidate: current.id, ...(copy.accent ? { accent: copy.accent } : {}), ...(look?.frame ? { frame: look.frame, ...(look.flip ? { flip: true } : {}), ...(look.extras ? { extras: look.extras } : {}), ...(look.kickerAt ? { kickerAt: look.kickerAt } : {}), ...(look.look ? { look: look.look } : {}), ...(look.label ? { label: look.label } : {}), ...(look.kickerInk ? { kickerInk: look.kickerInk } : {}) } : {}) } });
    } catch (reason) { setError(reason instanceof Error ? reason.message : "고르지 못했어요."); } finally { setBusy(""); }
  };
  // 콜라주형 참고 그림 (admin): one picture every collage job attaches, replaced here.
  const uploadRef = async (file: File) => {
    if (!projectId || !page.accessToken) return;
    setRefNote("올리는 중…"); setError("");
    try {
      const mimeType = file.type === "image/png" ? "image/png" : "image/jpeg";
      const signed = await apiRequest<{ path: string; token: string }>(`/api/v1/content/youtube/projects/${projectId}/thumbs`, { method: "POST", token: page.accessToken,
        body: JSON.stringify({ ref: { mimeType, fileSize: file.size } }) });
      const { getBrowserSupabase } = await import("@/lib/supabase/client");
      const client = getBrowserSupabase();
      if (!client) throw new Error("파일 저장소 연결 정보가 없어요.");
      const { error: failed } = await client.storage.from("os-content-media").uploadToSignedUrl(signed.path, signed.token, file, { contentType: mimeType, upsert: true });
      if (failed) throw new Error(failed.message);
      setRefNote("참고 그림을 바꿨어요. 다음 콜라주형 후보부터 써요.");
    } catch (reason) { setRefNote(""); setError(reason instanceof Error ? reason.message : "참고 그림을 올리지 못했어요."); }
  };
  if (!style) return null;
  const ours = <div className={`yp-tp-card yp-tp-ours${mode === "phone" ? " yp-tp-phone" : ""}`}>
    <SpecKickerFont url={data?.kickerFont} />
    {current?.url ? <Scaled><ThumbFrame style={style} image={current.url} copy={copy} edit={look} subject={current.subject} /></Scaled> : <div className="yp-tp-frame yp-tp-empty">{list.length ? "그림을 불러오는 중…" : "아직 후보가 없어요"}</div>}
    <div className="yp-tp-meta"><b>{title || "제목 A"}</b><span>우리 채널 · 후보 {current ? `${current.n}번` : "-"}</span></div>
  </div>;
  const feed = data?.feed ?? [];
  return <div className="yp-tp">
    {onMake && can ? <div className="yp-tp-make">
      <label>그림 도구<select className="yp-in yp-sel1" value={tool} onChange={event => { const next = event.target.value as ThumbTool; setTool(next); try { localStorage.setItem("yp-thumb-tool", next); } catch { /* per-viewer default only */ } }}>
        <option value="flow">Flow</option><option value="chatgpt">ChatGPT</option></select></label>
      <label>몇 개<input className="yp-in" type="number" min={1} max={12} value={count} onChange={event => setCount(Math.min(12, Math.max(1, Number(event.target.value) || 1)))} /></label>
      <label>그림 종류<select className="yp-in yp-sel1" value={makeFrame} onChange={event => { const next = FRAMES.find(([key]) => key === event.target.value)?.[0] ?? "spec"; setMakeFrame(next); }}>
        {FRAMES.map(([key, label, hint]) => <option key={label} value={key}>{label} · {hint}</option>)}</select></label>
      {makeFrame === "collage" && page.profile?.role === "admin" ? <label className="yp-btn yp-sm" title="콜라주형 후보를 만들 때마다 AI가 함께 첨부하는 디자인 참고 그림"><ImagePlus size={13} /> 참고 그림 바꾸기
        <input type="file" hidden accept="image/png,image/jpeg" onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void uploadRef(file); }} /></label> : null}
      <button type="button" className="yp-btn yp-pri yp-sm" disabled={busyJob} onClick={() => onMake(tool, count, makeFrame || undefined, makeFrame === "collage" ? thumbLook : undefined)}><Sparkles size={14} /> {list.length ? "후보 더 만들기" : "썸네일 후보 만들기"}</button>
      <span className="yp-muted">{busyJob ? "내 AI가 만드는 대로 하나씩 들어와요." : `후보 ${list.length}개`}{refNote ? ` · ${refNote}` : ""}</span>
    </div> : null}
    {(onMake && can && makeFrame === "collage") || frame === "collage" ? <details className="yp-look-box">
      <summary>콜라주형 조립 설정 · 이 편만 바꾸기 <span className="yp-hint">{JSON.stringify(thumbLook ?? null) === JSON.stringify(channel?.thumbLook ?? null) ? "지금은 채널 기본" : "이 편만 바꿈"} · 그림은 다음 후보부터, 색 · 자리 · 톤은 바로 보여요</span></summary>
      <ThumbLookFields look={thumbLook} onChange={setThumbLook} />
      <div className="yp-row-btns"><button type="button" className="yp-btn yp-sm" onClick={() => setThumbLook(channel?.thumbLook)}>채널 기본으로</button></div>
    </details> : null}
    {list.length ? <>
      <div className="yp-tp-bar">
        <span className="yp-tp-turn">그림<button type="button" className="yp-ib" aria-label="이전 그림" onClick={() => turnImage(-1)}><ChevronLeft size={16} /></button>{img + 1}/{list.length}<button type="button" className="yp-ib" aria-label="다음 그림" onClick={() => turnImage(1)}><ChevronRight size={16} /></button></span>
        <span className="yp-tp-turn">문구<button type="button" className="yp-ib" aria-label="이전 문구" disabled={Boolean(pinned)} onClick={() => turnCopy(-1)}><ChevronLeft size={16} /></button>{pinned ? "고정" : `${Math.min(cpy, copies.length - 1) + 1}/${copies.length}`}<button type="button" className="yp-ib" aria-label="다음 문구" disabled={Boolean(pinned)} onClick={() => turnCopy(1)}><ChevronRight size={16} /></button></span>
        <button type="button" className={`yp-btn yp-sm${pinned ? " yp-on" : ""}`} aria-pressed={Boolean(pinned)} onClick={() => setPinned(pinned ? null : copy)}><Pin size={13} /> 문구 고정</button>
        <div className="yp-seg2 yp-sm" role="group" aria-label="틀">{FRAMES.map(([key, label]) => <button key={label} type="button" className={frame === key ? "yp-on" : ""} onClick={() => setFrame(key)}>{label}</button>)}</div>
        {frame === "person" ? <button type="button" className={`yp-btn yp-sm${flip ? " yp-on" : ""}`} aria-pressed={flip} onClick={() => setFlip(!flip)}>사진 좌우 뒤집기</button> : null}
        {label ? <button type="button" className={`yp-btn yp-sm${noLabel ? "" : " yp-on"}`} aria-pressed={!noLabel} onClick={() => setNoLabel(!noLabel)}>라벨 「{label.big}」 {noLabel ? "넣기" : "빼기"}</button> : null}
        <span className="yp-sp" />
        <div className="yp-seg2 yp-sm" role="group" aria-label="보기">{([["feed", "피드"], ["large", "크게"], ["phone", "휴대폰"], ["archive", "보관함"]] as const).map(([key, label]) => <button key={key} type="button" className={mode === key ? "yp-on" : ""} onClick={() => setMode(key)}>{label}</button>)}</div>
      </div>
      {mode === "archive" ? <Archive list={list} picked={picked} only={onlyPicked} onOnly={setOnlyPicked} onOpen={index => { setImg(index); if (!pinned) setCpy(0); setMode("feed"); }} />
        : mode === "feed" ? <div className="yp-tp-feed">
        {feed[0] ? <FeedCard item={feed[0]} /> : null}{ours}{feed.slice(1, 5).map(item => <FeedCard key={item.id} item={item} />)}
      </div> : <div className={mode === "phone" ? "yp-tp-phonewrap" : "yp-tp-large"}>{ours}</div>}
      <div className="yp-tp-copy">「{copy.text.replace(/\n/g, " / ")}」{copy.accent ? <span className="yp-muted"> · {frame === "collage" ? "노랑" : frame === "basic" || isRedFrame(frame) ? "빨강" : "파랑"} 「{copy.accent}」</span> : null}
        {checks.map(check => <span key={check.id} className={`yp-tag ${check.ok ? "yp-good" : "yp-bad"}`}>{check.text}</span>)}</div>
      <FitLine name="이 문구" text={copy.text} fit={copy.fit} dirKey={dirKey} />
      {can ? <div className="yp-tp-pick"><span>이 조합을</span>{SLOTS.map(slot => <button key={slot} type="button" className={`yp-btn yp-sm${picked[slot] === current?.id ? " yp-on" : ""}`} disabled={Boolean(busy) || !current || checks.some(c => !c.ok)} onClick={() => void pick(slot)}>{busy === slot ? "만드는 중…" : `${slot}에 넣기`}</button>)}</div> : null}
      {current ? <div className="yp-tp-why"><b>장면</b> {current.scene}{current.why ? <><br /><b>왜 눌릴지</b> {current.why}</> : null}{label?.source ? <><br /><b>라벨 숫자 출처</b> {label.source}</> : null}
        {current.refs.length ? <div className="yp-tp-refs"><b>근거 레퍼런스</b>{current.refs.map(ref => { const item = feed.find(row => row.id === ref); return item
          // eslint-disable-next-line @next/next/no-img-element -- YouTube's own thumbnail address
          ? <a key={ref} href={`https://www.youtube.com/watch?v=${ref}`} target="_blank" rel="noreferrer" title={item.title}><img src={item.thumbnail} alt={item.title} /></a>
          : <a key={ref} href={`https://www.youtube.com/watch?v=${ref}`} target="_blank" rel="noreferrer">{ref}</a>; })}</div> : null}</div> : null}
    </> : <p className="yp-pempty">{onMake ? "아직 후보가 없어요. [썸네일 후보 만들기]를 누르면 내 AI가 그림을 만들어 하나씩 올려요." : "기획안에서 만든 후보가 없어요."}</p>}
    {error ? <p className="yp-err" role="alert">{error}</p> : null}
  </div>;
}

/** 보관함: every picture made for this video, newest first, with the tool, who and when; 고른 것만 keeps the ones in A · B · C. */
function Archive({ list, picked, only, onOnly, onOpen }: { list: Candidate[]; picked: Partial<Record<YpSlot, string>>; only: boolean; onOnly: (on: boolean) => void; onOpen: (index: number) => void }) {
  const slotOf = (id: string) => SLOTS.filter(slot => picked[slot] === id).join(" · ");
  const rows = list.map((c, index) => ({ c, index })).filter(({ c }) => !only || slotOf(c.id)).reverse();
  return <div className="yp-tp-archive">
    <label className="yp-tp-only"><input type="checkbox" checked={only} onChange={event => onOnly(event.target.checked)} /> 고른 것만</label>
    {rows.length ? <div className="yp-tp-feed">{rows.map(({ c, index }) => <button key={c.id} type="button" className="yp-tp-card yp-tp-arc" onClick={() => onOpen(index)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed link from private storage */}
      <div className="yp-tp-frame">{c.url ? <img src={c.url} alt={`후보 ${c.n}`} /> : null}</div>
      <div className="yp-tp-meta"><b>{c.n}번{slotOf(c.id) ? ` · ${slotOf(c.id)}에 고름` : ""}</b><span>{c.tool === "flow" ? "Flow" : "ChatGPT"} · {c.by} · {c.at.slice(5, 16).replace("T", " ")}</span><span>{c.scene}</span></div>
    </button>)}</div> : <p className="yp-pempty">{only ? "아직 고른 후보가 없어요." : "아직 후보가 없어요."}</p>}
  </div>;
}

function FeedCard({ item }: { item: Feed }) {
  return <a className="yp-tp-card" href={`https://www.youtube.com/watch?v=${item.id}`} target="_blank" rel="noreferrer">
    {/* eslint-disable-next-line @next/next/no-img-element -- YouTube's own thumbnail address */}
    <div className="yp-tp-frame"><img src={item.thumbnail} alt="" /></div>
    <div className="yp-tp-meta"><b>{item.title}</b><span>{item.channel} · {views(item.views)}</span></div>
  </a>;
}
