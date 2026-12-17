"use client";
import { THUMB_LOOK_COLORS, THUMB_LOOK_KICKERS, THUMB_LOOK_PICTURES, type ThumbLook, type ThumbLookColor } from "@/lib/youtube-process/thumb-style";

const LINES = [["kicker", "속마음 색"], ["sub", "가는 줄 색"], ["main", "굵은 줄 색"], ["accent", "강조 어절 색"]] as const;
/** Empty values left out, so an untouched look is no look (= D안). */
const tidy = <T extends object>(value: T) => {
  const out = Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined && v !== "" && !(typeof v === "object" && v && !Object.keys(v).length)));
  return Object.keys(out).length ? out as T : undefined;
};

/** 콜라주형 조립 설정 (대표 2026-12-17 2안): the same fields on the channel card, in the 기획안 (이 편만) and in 다듬기 (no 그림 — the picture is made). */
export function ThumbLookFields({ look, onChange, picture = true }: { look: ThumbLook | undefined; onChange: (next: ThumbLook | undefined) => void; picture?: boolean }) {
  const value = look ?? {};
  const set = (patch: Partial<ThumbLook>) => onChange(tidy({ ...value, ...patch }));
  const color = (key: typeof LINES[number][0], next: string) => set({ colors: tidy({ ...value.colors, [key]: (next || undefined) as ThumbLookColor | undefined }) });
  return <div className="yp-look">
    {picture ? <label className="yp-lbl">그림 <span className="yp-gq">AI가 그리는 사진</span><select className="yp-in yp-sel1" value={value.picture ?? ""} onChange={event => set({ picture: (event.target.value || undefined) as ThumbLook["picture"] })}>
      <option value="">{THUMB_LOOK_PICTURES.back} (기본)</option><option value="face">{THUMB_LOOK_PICTURES.face}</option><option value="none">{THUMB_LOOK_PICTURES.none}</option><option value="hands">{THUMB_LOOK_PICTURES.hands}</option></select></label> : null}
    <label className="yp-lbl">속마음 자리 <span className="yp-gq">세 줄일 때 맨 위 줄</span><select className="yp-in yp-sel1" value={value.kicker ?? ""} onChange={event => set({ kicker: (event.target.value || undefined) as ThumbLook["kicker"] })}>
      <option value="">{THUMB_LOOK_KICKERS.spot} (기본)</option><option value="above">{THUMB_LOOK_KICKERS.above}</option><option value="corner">{THUMB_LOOK_KICKERS.corner}</option></select></label>
    {LINES.map(([key, name]) => <label key={key} className="yp-lbl">{name}<select className="yp-in yp-sel1" value={value.colors?.[key] ?? ""} onChange={event => color(key, event.target.value)}>
      <option value="">틀 그대로</option>{(Object.keys(THUMB_LOOK_COLORS) as ThumbLookColor[]).map(item => <option key={item} value={item}>{THUMB_LOOK_COLORS[item]}</option>)}</select></label>)}
    <label className="yp-lbl">한 줄 글자 한도 <span className="yp-gq">가는 줄 · 굵은 줄, 공백 포함 · 비우면 화면 너비만</span>
      <input className="yp-in" type="number" min={4} max={30} value={value.maxChars ?? ""} placeholder="없음"
        onChange={event => { const n = Math.round(Number(event.target.value)); set({ maxChars: event.target.value && n >= 4 && n <= 30 ? n : undefined }); }} /></label>
    <label className="yp-chstyle-check"><input type="checkbox" checked={value.tone === "cool"} onChange={event => set({ tone: event.target.checked ? "cool" : undefined })} /> 색을 뺀 차가운 회색 톤</label>
  </div>;
}
