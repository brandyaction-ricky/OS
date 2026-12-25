"use client";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { ImagePlus, Plus, RotateCcw, Undo2, X } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import type { YpSlot } from "@/lib/youtube-process/stages";
import type { ThumbSavedEdit } from "@/lib/youtube-process/thumb-edit";
import { ThumbFrame } from "@/lib/youtube-process/thumb-frame";
import { isRedFrame, isSpecFrame, RED_KICKER_X, redKickerAt, specKickerWidth, THUMB_COLLAGE, THUMB_EXTRA_COLORS, THUMB_PERSON, THUMB_SPEC, THUMB_STYLES, THUMB_WEIGHTS, thumbCardStart, thumbEndMark, thumbLabelWidth, thumbLayout, type ThumbCollageLine, type ThumbEdit, type ThumbExtraColor, type ThumbLineTune,
  type ThumbNumberLabel, type ThumbSubject, type ThumbWeight, withChannelAccent } from "@/lib/youtube-process/thumb-style";
import { channelOf } from "@/lib/youtube-process/channel-style";
import { useChannelCards } from "./youtube-channel-styles";
import type { YpPage } from "./youtube-process-frame";
import { Scaled, SpecKickerFont } from "./youtube-thumb-picker";
import { ThumbLookFields } from "./youtube-thumb-look";

// 제작 「최종 썸네일」 다듬기 (썸네일 자동 제작 P2): the picked thumbnail opened in the same frame — 글자 · 사진 · 장치 — with drag,
// undo, a phone-size view and the frame's checks. 저장 renders the PNG with the same frame and puts it in the slot.
type Target = "photo" | "block" | "kicker" | string;
const LINE_NAME: Record<ThumbCollageLine, string> = { kicker: "속마음", sub: "가는 줄", main: "굵은 줄" };
/** 휴대폰 피드에서 썸네일이 보이는 두 너비 (썸네일 요청 2026-12-01): 재생시간 배지를 얹어 마지막 글자 · 부호까지 보이는지 본다. */
const FEED_WIDTHS = [168, 276] as const;
const style = THUMB_STYLES.anim;
const EDIT_KEYS = ["frame", "flip", "size", "photo", "extras", "block", "kickerAt", "kickerInk", "label", "card", "tune", "look"] as const;
const editOf = (draft: ThumbSavedEdit): ThumbEdit => Object.fromEntries(EDIT_KEYS.filter((key) => draft[key] !== undefined).map((key) => [key, draft[key]]));
const newId = () => crypto.randomUUID().slice(0, 8);

export function ThumbEditor({ page, slot, start, onSave, onClose }: {
  page: YpPage; slot: YpSlot; start: ThumbSavedEdit;
  onSave: (value: { path: string; name: string; edit: ThumbSavedEdit }) => Promise<boolean>; onClose: () => void;
}) {
  const projectId = page.bundle?.project.id;
  const channel = channelOf(useChannelCards(), page.bundle?.project.yp.topic.channel);
  const [draft, setDraft] = useState<ThumbSavedEdit>(start);
  const [history, setHistory] = useState<ThumbSavedEdit[]>([]);
  const [tab, setTab] = useState<"text" | "photo" | "extras">("text");
  const [target, setTarget] = useState<Target>("photo");
  const [candidate, setCandidate] = useState<{ url: string | null; subject?: ThumbSubject } | null>(null);
  const [kickerFont, setKickerFont] = useState<string | null>(null);
  const [ownUrl, setOwnUrl] = useState<string | null>(null);
  const [cardUrl, setCardUrl] = useState<string | null>(null);
  const [newLine, setNewLine] = useState({ text: "", color: "accent" as ThumbExtraColor, size: 72 });
  const [tuneLine, setTuneLine] = useState<ThumbCollageLine>("main");
  const [badge, setBadge] = useState("10:00");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const drag = useRef<{ x: number; y: number; from: ThumbSavedEdit; width: number } | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => { panel.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, []);
  useEffect(() => {
    if (!projectId || !page.accessToken || !draft.candidate) return;
    let live = true;
    apiRequest<{ candidates: { id: string; url: string | null; subject?: ThumbSubject }[]; kickerFont?: string | null }>(`/api/v1/content/youtube/projects/${projectId}/thumbs`, { token: page.accessToken })
      .then((view) => { if (live) { setCandidate(view.candidates.find((c) => c.id === draft.candidate) ?? null); setKickerFont(view.kickerFont ?? null); } }, () => undefined);
    return () => { live = false; };
  }, [projectId, page.accessToken, draft.candidate]);
  useEffect(() => {
    if (!projectId || !page.client || !draft.image) { setOwnUrl(null); return; }
    let live = true;
    page.client.assetUrl(projectId, draft.image).then((url) => { if (live) setOwnUrl(url); }, () => undefined);
    return () => { live = false; };
  }, [projectId, page.client, draft.image]);
  const cardPath = draft.card?.image;
  useEffect(() => {
    if (!projectId || !page.client || !cardPath) { setCardUrl(null); return; }
    let live = true;
    page.client.assetUrl(projectId, cardPath).then((url) => { if (live) setCardUrl(url); }, () => undefined);
    return () => { live = false; };
  }, [projectId, page.client, cardPath]);
  // The PD's own photo has no measured subject: the whole photo fits the room above the title.
  const image = draft.image ? ownUrl : candidate?.url ?? null, subject = draft.image ? null : candidate?.subject;

  /** Every change goes through here, so 되돌리기 can take it back. */
  const change = (next: ThumbSavedEdit) => { setHistory((list) => [...list.slice(-40), draft]); setDraft(next); };
  const undo = () => { const last = history.at(-1); if (!last) return; setHistory(history.slice(0, -1)); setDraft(last); };
  const photo = draft.photo ?? { scale: 1, x: 0, y: 0, brightness: 1 };
  const look = thumbLayout(draft.copy, style, editOf(draft), subject), checks = look.checks;
  // 콜라주형 줄 조절: the lines this copy has, the chosen one's settings, and a change to them (an empty setting is left out).
  const lineText: Partial<Record<ThumbCollageLine, { text: string; size: number }>> = look.collage
    ? { ...(look.collage.kicker ? { kicker: look.collage.kicker } : {}), ...(look.collage.sub ? { sub: look.collage.sub } : {}), main: look.collage.main } : {};
  const shownLine: ThumbCollageLine = lineText[tuneLine] ? tuneLine : "main";
  const tuned: ThumbLineTune = draft.tune?.[shownLine] ?? {};
  const shown: ThumbLineTune = { ...THUMB_COLLAGE.lineDefault[shownLine], ...tuned };
  const setTune = (patch: ThumbLineTune | null) => {
    const next: ThumbLineTune = patch ? { ...tuned, ...patch } : {};
    const rest = Object.fromEntries(Object.entries(draft.tune ?? {}).filter(([key]) => key !== shownLine));
    const tune = Object.keys(next).length ? { ...rest, [shownLine]: next } : rest;
    change({ ...draft, tune: Object.keys(tune).length ? tune : undefined });
  };
  const blockScale = draft.block?.scale ?? 1;
  const person = draft.frame === "person", collage = draft.frame === "collage", spec = isSpecFrame(draft.frame), red = isRedFrame(draft.frame), basic = draft.frame === "basic";
  const sizeRange = person ? [THUMB_PERSON.minPx, THUMB_PERSON.maxPx] : collage ? [THUMB_COLLAGE.main.minPx, THUMB_COLLAGE.main.maxPx] : [style.title.minPx, style.title.maxPx];

  const onDown = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, from: draft, width: event.currentTarget.getBoundingClientRect().width };
  };
  // 한마디 따로 놓기: the first drag starts it from where it stands above the two lines.
  const kickerFrom = (from: ThumbSavedEdit) => {
    if (from.kickerAt) return from.kickerAt;
    const specAt = thumbLayout(from.copy, style, editOf(from), subject).spec?.kicker;
    if (specAt?.left !== undefined) return { x: specAt.left, y: specAt.top };
    if (specAt) return { x: Math.round(style.width - THUMB_SPEC.kicker.right - specKickerWidth(specAt.text)), y: specAt.top };
    const at = thumbLayout(from.copy, style, editOf(from), subject).collage;
    return { x: at?.left ?? THUMB_COLLAGE.left + (from.block?.x ?? 0), y: at?.kicker?.top ?? 0 };
  };
  // 라벨: the first drag starts it from where it hangs (its right end over the card, or the title's left edge).
  const labelFrom = (from: ThumbSavedEdit) => {
    const at = thumbLayout(from.copy, style, editOf(from), subject).spec?.label;
    return { x: at?.left ?? (at?.right ?? 0) - (at ? thumbLabelWidth(at) : 0), y: at?.top ?? 0 };
  };
  const onMove = (event: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const k = style.width / d.width, dx = Math.round((event.clientX - d.x) * k), dy = Math.round((event.clientY - d.y) * k);
    if (target === "photo") { const p = d.from.photo ?? { scale: 1, x: 0, y: 0, brightness: 1 }; setDraft({ ...d.from, photo: { ...p, x: p.x + dx, y: p.y + dy } }); }
    else if (target === "block") { const b = d.from.block ?? { x: 0, y: 0, scale: 1 }; setDraft({ ...d.from, block: { ...b, x: b.x + dx, y: b.y + dy } }); }
    else if (target === "kicker") { const k = kickerFrom(d.from); setDraft({ ...d.from, kickerAt: { x: k.x + dx, y: k.y + dy } }); }
    else if (target === "label" && d.from.label) { const k = labelFrom(d.from); setDraft({ ...d.from, label: { ...d.from.label, x: k.x + dx, y: k.y + dy } }); }
    else if (target === "card" && d.from.card) setDraft({ ...d.from, card: { ...d.from.card, x: d.from.card.x + dx, y: d.from.card.y + dy } });
    else setDraft({ ...d.from, extras: (d.from.extras ?? []).map((x) => x.id === target ? { ...x, x: x.x + dx, y: x.y + dy } : x) });
  };
  const onUp = () => { const d = drag.current; drag.current = null; if (d && d.from !== draft) setHistory((list) => [...list.slice(-40), d.from]); };

  const ownPhoto = async (file: File) => {
    if (!page.client || !projectId) return;
    setBusy("photo"); setError("");
    try { const saved = await page.client.uploadAsset(projectId, "plan_thumb", file); change({ ...draft, image: saved.path, photo: undefined }); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "사진을 올리지 못했어요."); } finally { setBusy(""); }
  };
  const ownCard = async (file: File) => {
    if (!page.client || !projectId) return;
    setBusy("card"); setError("");
    try {
      const size = await createImageBitmap(file), saved = await page.client.uploadAsset(projectId, "plan_thumb", file);
      change({ ...draft, card: thumbCardStart(saved.path, size) }); setTarget("card");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "자료 그림을 올리지 못했어요."); } finally { setBusy(""); }
  };
  const label: ThumbNumberLabel = draft.label ?? { big: "" };
  /** An emptied 큰 글자 takes the label off, once nothing else is written. */
  const setLabel = (patch: Partial<ThumbNumberLabel>) => { const next = { ...label, ...patch }; change({ ...draft, label: next.big || next.front || next.source ? next : undefined }); };
  const save = async () => {
    if (!projectId || !page.accessToken) return;
    setBusy("save"); setError("");
    try {
      const made = await apiRequest<{ path: string; name: string }>(`/api/v1/content/youtube/projects/${projectId}/thumbs`, { method: "POST", token: page.accessToken,
        body: JSON.stringify({ ...(draft.image ? { image: draft.image } : { candidate: draft.candidate }), copy: { text: draft.copy.text, accent: draft.copy.accent ?? "" }, kind: "thumb", edit: editOf(draft) }) });
      if (await onSave({ ...made, edit: { ...draft, full: undefined } })) onClose();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "저장하지 못했어요."); } finally { setBusy(""); }
  };

  const frame = <ThumbFrame style={withChannelAccent(style, channel?.thumbAccent)} image={image} card={cardUrl} copy={draft.copy} edit={editOf(draft)} subject={subject} />;
  return <div ref={panel} className="yp-card yp-te">
    <SpecKickerFont url={kickerFont} />
    <div className="yp-te-h"><span className={`yp-ltag${slot === "C" ? " yp-c" : ""}`}>{slot}</span><b>{slot} 썸네일 다듬기</b><span className="yp-sp" />
      <button type="button" className="yp-btn yp-sm" disabled={!history.length} onClick={undo}><Undo2 size={13} /> 되돌리기</button>
      <button type="button" className="yp-ib" aria-label="닫기" onClick={onClose}><X size={14} /></button></div>
    <div className="yp-te-body">
      <div className="yp-te-view">
        <div className="yp-te-stage" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
          title={target === "photo" ? "끌면 사진이 움직여요" : target === "block" ? "끌면 두 줄이 함께 움직여요" : "끌면 고른 문구가 움직여요"}><Scaled>{frame}</Scaled></div>
        <div className="yp-te-target" role="group" aria-label="끌어 옮길 것">끌어 옮기기:
          <button type="button" className={`yp-btn yp-sm${target === "photo" ? " yp-on" : ""}`} onClick={() => setTarget("photo")}>사진</button>
          {collage ? <button type="button" className={`yp-btn yp-sm${target === "block" ? " yp-on" : ""}`} onClick={() => setTarget("block")}>두 줄</button> : null}
          {(collage && look.collage?.kicker) || (spec && look.spec?.kicker) ? <button type="button" className={`yp-btn yp-sm${target === "kicker" ? " yp-on" : ""}`} onClick={() => setTarget("kicker")}>{spec ? "소문구" : "속마음"}</button> : null}
          {red && look.spec?.label ? <button type="button" className={`yp-btn yp-sm${target === "label" ? " yp-on" : ""}`} onClick={() => setTarget("label")}>라벨</button> : null}
          {red && draft.card ? <button type="button" className={`yp-btn yp-sm${target === "card" ? " yp-on" : ""}`} onClick={() => setTarget("card")}>자료 카드</button> : null}
          {(draft.extras ?? []).map((x) => <button key={x.id} type="button" className={`yp-btn yp-sm${target === x.id ? " yp-on" : ""}`} onClick={() => setTarget(x.id)}>「{x.text}」</button>)}</div>
        <div className="yp-te-phone"><span className="yp-muted">휴대폰 피드 크기 · 재생시간 배지는 미리보기에만 얹고 PNG에는 없어요</span>
          <div className="yp-te-feeds">{FEED_WIDTHS.map((width) => <div key={width} className={`yp-te-feed yp-te-feed-${width}`}>
            <div className="yp-te-feedpic"><Scaled>{frame}</Scaled><span className="yp-te-badge">{badge}</span></div><small className="yp-muted">{width}px</small></div>)}</div>
          <label className="yp-lbl yp-te-badgein">재생시간 배지 <input className="yp-in" maxLength={8} value={badge} onChange={(event) => setBadge(event.target.value)} /></label></div>
      </div>
      <div className="yp-te-side">
        <div className="yp-seg2 yp-sm" role="tablist">{([["text", "글자"], ["photo", "사진"], ["extras", "장치"]] as const).map(([key, label]) =>
          <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? "yp-on" : ""} onClick={() => setTab(key)}>{label}</button>)}</div>
        {tab === "text" ? <div className="yp-te-fields">
          <div className="yp-seg2 yp-sm" role="group" aria-label="틀">{([["spec", "규격형"], ["redbox", "레드 박스형"], ["redtext", "레드 글자형"], ["collage", "콜라주형"], ["", "기본형"], ["person", "인물형"], ["basic", "베마이형"]] as const).map(([key, label]) =>
            <button key={label} type="button" className={(draft.frame ?? "") === key ? "yp-on" : ""} onClick={() => change({ ...draft, frame: key || undefined, flip: key === "person" ? draft.flip : undefined, size: undefined, photo: undefined })}>{label}</button>)}</div>
          <label className="yp-lbl">문구 <span className="yp-gq">{basic ? "두 줄: 흰 띠 위 줄 · 아래 줄 — 줄마다 공백 포함 11자까지" : red ? "한 줄 · 두 줄: 윗줄(12자까지) · 아랫줄(9자까지, 10자는 120px) — 맨 위에 ‘따옴표’ 한 줄을 더하면 소문구(14자까지)" : spec ? "한 줄(밝은 사진) · 두 줄: 윗줄 · 아랫줄(어두운 사진) · 세 줄이면 맨 위가 소문구 — 아랫줄 9자까지(10자는 127px)" : person ? "세 줄까지: 작은 띠 · 파랑 박스 · 검정 박스 (두 줄이면 파랑 · 검정)" : collage ? "두 줄: 가는 첫 줄 · 굵은 둘째 줄 (세 줄이면 맨 위가 속마음 — 머리 옆 등 따로 옮겨요)" : "두 줄까지 · 줄바꿈으로 나눠요"}</span>
            <textarea className="yp-in" rows={person || spec ? 3 : 2} maxLength={60} value={draft.copy.text} onChange={(event) => change({ ...draft, copy: { ...draft.copy, text: event.target.value } })} /></label>
          {person ? null : <label className="yp-lbl">{collage ? "노랑 강조" : basic || red ? "빨강 강조" : "파랑 강조"} <span className="yp-gq">{collage || basic ? "둘째 줄 안의 말 그대로" : red ? "한 줄일 때 핵심 단어 하나(두 줄은 아랫줄 전체가 레드)" : spec ? "한 줄일 때 뒤쪽 핵심 단어 하나(두 줄은 아랫줄 전체가 노랑)" : "문구 안의 말 그대로"}</span>
            <input className="yp-in" maxLength={20} value={draft.copy.accent ?? ""} onChange={(event) => change({ ...draft, copy: { ...draft.copy, accent: event.target.value } })} /></label>}
          {collage ? <>
            <label className="yp-lbl">두 줄 함께 크기 {Math.round(blockScale * 100)}% <span className="yp-gq">옮기기는 미리보기에서 「두 줄」을 고르고 끌어요</span>
              <input type="range" min={70} max={150} value={Math.round(blockScale * 100)} onChange={(event) => change({ ...draft, block: { x: draft.block?.x ?? 0, y: draft.block?.y ?? 0, scale: Number(event.target.value) / 100 } })} /></label>
            <div className="yp-row-btns">{draft.block ? <button type="button" className="yp-btn yp-sm" onClick={() => change({ ...draft, block: undefined })}>두 줄 제자리로</button> : null}
              {draft.kickerAt ? <button type="button" className="yp-btn yp-sm" onClick={() => change({ ...draft, kickerAt: undefined })}>속마음을 두 줄 위로</button> : null}</div>
            <div className="yp-seg2 yp-sm" role="group" aria-label="조절할 줄">{(Object.keys(lineText) as ThumbCollageLine[]).map((key) =>
              <button key={key} type="button" className={shownLine === key ? "yp-on" : ""} onClick={() => setTuneLine(key)}>{LINE_NAME[key]}</button>)}</div>
            <label className="yp-lbl">크기 {lineText[shownLine]?.size}px<input type="range" min={24} max={240} value={lineText[shownLine]?.size ?? 100} onChange={(event) => setTune({ size: Number(event.target.value) })} /></label>
            <label className="yp-lbl">굵기<select className="yp-in yp-sel1" value={tuned.weight ?? ""} onChange={(event) => setTune({ weight: event.target.value ? Number(event.target.value) as ThumbWeight : undefined })}>
              <option value="">틀 그대로</option>{(Object.keys(THUMB_WEIGHTS) as unknown as ThumbWeight[]).map((w) => <option key={w} value={w}>{THUMB_WEIGHTS[w]} ({w})</option>)}</select></label>
            <label className="yp-lbl">자간 {Math.round((tuned.tracking ?? THUMB_COLLAGE.tracking) * 1000) / 10}%<input type="range" min={-120} max={80} value={Math.round((tuned.tracking ?? THUMB_COLLAGE.tracking) * 1000)} onChange={(event) => setTune({ tracking: Number(event.target.value) / 1000 })} /></label>
            <label className="yp-lbl">가로 비율 {Math.round((shown.width ?? 1) * 100)}%<input type="range" min={70} max={110} value={Math.round((shown.width ?? 1) * 100)} onChange={(event) => setTune({ width: Number(event.target.value) / 100 })} /></label>
            {thumbEndMark(lineText[shownLine]?.text ?? "")[1] ? <label className="yp-lbl">끝 부호 「{thumbEndMark(lineText[shownLine]?.text ?? "")[1]}」 앞 간격 {shown.endGap ?? 0}px
              <input type="range" min={-30} max={60} value={shown.endGap ?? 0} onChange={(event) => setTune({ endGap: Number(event.target.value) })} /></label> : null}
            {draft.tune?.[shownLine] ? <button type="button" className="yp-btn yp-sm" onClick={() => setTune(null)}>{LINE_NAME[shownLine]} 처음대로</button> : null}
            <details className="yp-look-box" open={Boolean(draft.look)}><summary>조립 설정 <span className="yp-hint">줄 색 · 속마음 자리 · 톤 · 글자 한도</span></summary>
              <ThumbLookFields look={draft.look} picture={false} onChange={(look) => change({ ...draft, look })} /></details>
          </> : basic ? <span className="yp-hint">크기 · 자리 · 기울기는 베마이 A안 그대로예요. 글자 수에 맞춰 OS가 줄을 칸에 맞춰요.</span> : red ? <>
            {look.spec?.kicker ? <><div className="yp-row-btns" role="group" aria-label="소문구 자리">{(["left", "right"] as const).map((side) => { const at = redKickerAt(side, draft.copy), on = Math.abs((look.spec!.kicker!.left ?? 0) - (at?.x ?? 0)) < 2 && look.spec!.kicker!.top === at?.y;
              return <button key={side} type="button" className={`yp-btn yp-sm${on ? " yp-on" : ""}`} aria-pressed={on} title={`가로 ${RED_KICKER_X[side]} 가운데`} onClick={() => at && change({ ...draft, kickerAt: at })}>소문구 {side === "left" ? "왼쪽" : "오른쪽"}</button>; })}
              <button type="button" className={`yp-btn yp-sm${draft.kickerInk ? " yp-on" : ""}`} aria-pressed={Boolean(draft.kickerInk)} onClick={() => change({ ...draft, kickerInk: draft.kickerInk ? undefined : "black" })}>검은 글자</button></div>
              <span className="yp-hint">소문구는 사람 반대쪽, 사진이 빈 쪽에 둬요. 그 자리 사진이 밝으면 검은 글자로 바꿔요.</span></> : null}
            <span className="yp-hint">크기 · 자리는 브랜디액션 글자 규격 그대로예요. 숫자 라벨과 자료 카드는 「장치」에 있어요.</span></> : spec ? <div className="yp-row-btns">{draft.kickerAt ? <button type="button" className="yp-btn yp-sm" onClick={() => change({ ...draft, kickerAt: undefined })}>소문구를 오른쪽 위 기본 자리로</button> : null}
            <span className="yp-hint">크기 · 자리는 정본 규격 그대로예요. 소문구만 미리보기에서 끌어 옮겨요.</span></div> : <>
          <label className="yp-lbl">크기 {draft.size ? `${draft.size}px` : "자동"}
            <input type="range" min={sizeRange[0]} max={sizeRange[1]} value={draft.size ?? thumbLayout(draft.copy, style, editOf(draft)).size} onChange={(event) => change({ ...draft, size: Number(event.target.value) })} /></label>
          {draft.size ? <button type="button" className="yp-btn yp-sm" onClick={() => change({ ...draft, size: undefined })}>크기 자동으로</button> : null}
          </>}
        </div> : null}
        {tab === "photo" ? <div className="yp-te-fields">
          <label className="yp-lbl">크기 {Math.round(photo.scale * 100)}%<input type="range" min={50} max={160} value={Math.round(photo.scale * 100)} onChange={(event) => change({ ...draft, photo: { ...photo, scale: Number(event.target.value) / 100 } })} /></label>
          <label className="yp-lbl">밝기 {Math.round(photo.brightness * 100)}%<input type="range" min={60} max={140} value={Math.round(photo.brightness * 100)} onChange={(event) => change({ ...draft, photo: { ...photo, brightness: Number(event.target.value) / 100 } })} /></label>
          <p className="yp-hint">위치는 미리보기에서 「사진」을 고르고 끌어서 옮겨요.{collage ? " 콜라주형은 아래쪽과 왼쪽 아래가 글자 자리라 어둡게 덮여요. 사진 속 사람 · 물건은 위나 오른쪽으로 옮겨 주세요." : red ? " 레드 규격은 아래쪽이 글자 자리라 어둡게 덮여요. 사람은 위쪽으로 옮겨 주세요." : spec ? " 규격형은 아래쪽이 글자 자리라 두 줄이면 어둡게, 한 줄이면 희게 덮여요. 사람은 위쪽으로 옮겨 주세요." : basic ? " 베마이형은 왼쪽이 글자 자리라 어둡게 덮여요. 물건 · 화면은 오른쪽에 두세요." : ""}</p>
          <div className="yp-row-btns"><button type="button" className="yp-btn yp-sm" onClick={() => change({ ...draft, photo: undefined })}><RotateCcw size={13} /> 처음 자리로</button>
            {person ? <button type="button" className={`yp-btn yp-sm${draft.flip ? " yp-on" : ""}`} aria-pressed={Boolean(draft.flip)} onClick={() => change({ ...draft, flip: draft.flip ? undefined : true })}>좌우 뒤집기</button> : null}
            <label className="yp-btn yp-sm"><ImagePlus size={13} /> {busy === "photo" ? "올리는 중…" : "사진만 바꾸기"}<input type="file" hidden accept="image/jpeg,image/png" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void ownPhoto(file); }} /></label>
            {draft.image && draft.candidate ? <button type="button" className="yp-btn yp-sm" onClick={() => change({ ...draft, image: undefined, photo: undefined })}>후보 그림으로</button> : null}</div>
        </div> : null}
        {tab === "extras" && red ? <div className="yp-te-fields">
          <label className="yp-lbl">라벨 큰 글자 <span className="yp-gq">숫자나 핵심 말 6자까지 — 이것만 봐도 뜻이 통하게. 소문구와 함께 쓰지 않아요</span>
            <input className="yp-in" maxLength={12} value={label.big} placeholder="예) 2039만" onChange={(event) => setLabel({ big: event.target.value })} /></label>
          <label className="yp-lbl">라벨 앞말 <span className="yp-gq">4자까지, 없어도 돼요</span>
            <input className="yp-in" maxLength={8} value={label.front ?? ""} placeholder="예) 조회수" onChange={(event) => setLabel({ front: event.target.value || undefined })} /></label>
          <label className="yp-lbl">숫자 출처 <span className="yp-gq">썸네일에는 안 나와요. 출처를 댈 수 있는 실제 숫자만 써요</span>
            <input className="yp-in" maxLength={120} value={label.source ?? ""} placeholder="예) 자료 이름이나 주소" onChange={(event) => setLabel({ source: event.target.value || undefined })} /></label>
          <div className="yp-row-btns">{label.x !== undefined ? <button type="button" className="yp-btn yp-sm" onClick={() => setLabel({ x: undefined, y: undefined })}>라벨 제자리로</button> : null}
            {draft.label ? <button type="button" className="yp-btn yp-sm" onClick={() => change({ ...draft, label: undefined })}>라벨 지우기</button> : null}
            <label className="yp-btn yp-sm"><ImagePlus size={13} /> {busy === "card" ? "올리는 중…" : draft.card ? "자료 카드 바꾸기" : "자료 카드 넣기"}<input type="file" hidden accept="image/jpeg,image/png" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void ownCard(file); }} /></label>
            {draft.card ? <button type="button" className="yp-btn yp-sm" onClick={() => { change({ ...draft, card: undefined }); if (target === "card") setTarget("photo"); }}>자료 카드 빼기</button> : null}</div>
          {draft.card ? <label className="yp-lbl">자료 카드 크기 {draft.card.w}px<input type="range" min={256} max={900} value={draft.card.w} onChange={(event) => { const w = Number(event.target.value), card = draft.card!; change({ ...draft, card: { ...card, w, h: Math.round(card.h * w / card.w) } }); }} /></label>
            : <span className="yp-hint">자료 카드는 게시글이나 기사 화면 그림이에요. 넣으면 라벨이 카드 오른쪽 아래에 걸쳐요.</span>}
        </div> : null}
        {tab === "extras" ? <div className="yp-te-fields">
          {(draft.extras ?? []).map((x) => <div key={x.id} className="yp-te-extra"><span>「{x.text}」 · {THUMB_EXTRA_COLORS[x.color]} · {x.size}px</span>
            <button type="button" className="yp-ib" aria-label={`「${x.text}」 지우기`} onClick={() => { change({ ...draft, extras: (draft.extras ?? []).filter((row) => row.id !== x.id) }); if (target === x.id) setTarget("photo"); }}><X size={13} /></button></div>)}
          {(draft.extras?.length ?? 0) < 4 ? <>
            <label className="yp-lbl">문구 추가<input className="yp-in" maxLength={20} value={newLine.text} placeholder="예) 직장인 70%" onChange={(event) => setNewLine({ ...newLine, text: event.target.value })} /></label>
            <div className="yp-row-btns"><select className="yp-in yp-sel1" aria-label="색" value={newLine.color} onChange={(event) => setNewLine({ ...newLine, color: event.target.value as ThumbExtraColor })}>
              {(Object.keys(THUMB_EXTRA_COLORS) as ThumbExtraColor[]).map((key) => <option key={key} value={key}>{THUMB_EXTRA_COLORS[key]}</option>)}</select>
              <label className="yp-lbl">크기 {newLine.size}px<input type="range" min={36} max={140} value={newLine.size} onChange={(event) => setNewLine({ ...newLine, size: Number(event.target.value) })} /></label>
              <button type="button" className="yp-btn yp-sm" disabled={!newLine.text.trim()} onClick={() => { const id = newId(); change({ ...draft, extras: [...(draft.extras ?? []), { id, text: newLine.text.trim(), color: newLine.color, size: newLine.size, x: 80, y: 60 }] }); setTarget(id); setNewLine({ ...newLine, text: "" }); }}><Plus size={13} /> 더하기</button></div>
            <p className="yp-hint">더한 문구는 미리보기에서 그 문구를 고르고 끌어서 옮겨요.</p></> : <p className="yp-hint">문구는 4개까지 더해요.</p>}
        </div> : null}
        <ul className="yp-te-checks">{checks.map((check) => <li key={check.id} className={check.ok ? "yp-good" : "yp-bad"}>{check.ok ? "✓" : "!"} {check.text}</li>)}</ul>
        <div className="yp-row-btns"><button type="button" className="yp-btn yp-pri" disabled={Boolean(busy) || !image || checks.some((c) => !c.ok) || !draft.copy.text.trim()} onClick={() => void save()}>{busy === "save" ? "저장 중…" : "저장"}</button>
          <button type="button" className="yp-btn" onClick={onClose}>닫기</button></div>
        {error ? <p className="yp-err" role="alert">{error}</p> : null}
      </div>
    </div>
  </div>;
}
