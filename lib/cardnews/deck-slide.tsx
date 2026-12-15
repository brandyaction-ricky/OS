// 디자인 카드 3종 (인스타그램 카드뉴스 디자인 포맷 요청, 2026-12-15): 캐릭터 정보성 · 일반 이미지 정보성 · 일반 이미지 정보성 2, drawn
// after the requester's 22-page PDF at 1080 × 1350. Same Satori rules as card-slide.tsx: flex only, inline styles.
// 캐릭터 정보성 = lavender cards, Cafe24 Ssurround titles, the mascot as the slide's picture. 이미지 정보성 = photo cover, sky gradient
// body cards with Pretendard Bold titles, a rule and page number; 이미지 정보성 2 ends on a blue card with a yellow chip instead.
// Pictures (mascot, line art, photos) are the slide's photo / each item's art, kept in OS storage like every other card picture.
import type { CSSProperties } from "react";
import { plainCardText, type CardDraft, type CardPhoto, type CardSlide } from "./formats.ts";

const C = { lavender: "#EDF2FE", chip: "#DFE8FE", pill: "#4162D3", navy: "#2825AE", ink: "#151515", sub: "#2A2A2E", dark: "#2B2B2D",
  rule: "#D9DCE8", border: "#7E85A1", chevron: "#A7B7DE", yellow: "#EDDA73", white: "#FFFFFF" };
const W = 1080, H = 1350, X = 96;
const DISPLAY = "Cafe24 Ssurround";

const lines = (text = "") => plainCardText(text).trim().split("\n").filter(line => line.trim());
function Text({ text, size, weight = 500, leading = 1.5, color = C.ink, family, align, field, style }: { text?: string; size: number; weight?: number; leading?: number; color?: string; family?: string; align?: "center"; field?: string; style?: CSSProperties }) {
  const rows = lines(text);
  if (!rows.length) return null;
  return <div data-card-field={field} style={{ display: "flex", flexDirection: "column", alignItems: align === "center" ? "center" : "flex-start", fontSize: size, fontWeight: weight, lineHeight: leading, color, letterSpacing: family ? 0 : -0.5, ...(family ? { fontFamily: family } : {}), ...style }}>
    {rows.map((row, at) => <div key={at} style={{ display: "flex", wordBreak: "keep-all" }}>{row}</div>)}</div>;
}
const Chip = ({ text, bg, color, size = 32 }: { text?: string; bg: string; color: string; size?: number }) => text?.trim()
  ? <div style={{ display: "flex", alignSelf: "flex-start", background: bg, color, fontSize: size, fontWeight: 600, lineHeight: 1.3, padding: "6px 14px", letterSpacing: -0.5 }}>{plainCardText(text).trim()}</div> : null;
function Picture({ photo, photos, width, height, style }: { photo?: CardPhoto; photos?: Record<string, string>; width: number; height: number; style?: CSSProperties }) {
  const src = photo && photos?.[photo.path];
  if (!photo) return null;
  const scale = Math.min(width / photo.w, height / photo.h), w = Math.round(photo.w * scale), h = Math.round(photo.h * scale);
  // eslint-disable-next-line @next/next/no-img-element -- next/og draws plain <img>.
  return src ? <img src={src} alt="" width={w} height={h} style={{ display: "flex", ...style }} /> : <div style={{ display: "flex", width: w, height: h, background: "rgba(0,0,0,0.06)", borderRadius: 16, ...style }} />;
}
const Chevron = ({ color = C.chevron }: { color?: string }) => <svg width={28} height={40} viewBox="0 0 28 40">
  <path d="M4 6l10 8 10-8M4 24l10 8 10-8" fill="none" stroke={color} strokeWidth={4} strokeLinejoin="round" /></svg>;

/** What sits under the title: one of the PDF's blocks, or the slide's own picture. */
function Visual({ slide, photos, character }: { slide: CardSlide; photos?: Record<string, string>; character: boolean }) {
  const deck = slide.deck, font = character ? { fontFamily: DISPLAY } : {};
  const pill: CSSProperties = { display: "flex", justifyContent: "center", alignItems: "center", height: 106, borderRadius: 53, padding: "0 60px", ...font };
  if (!deck) return null;
  switch (deck.kind) {
    // 질문 좁히기: the big question in a white pill, an arrow, the small one in a blue pill.
    case "flow": return <div style={{ display: "flex", flexDirection: "column", alignItems: "center", alignSelf: "center" }}>
      <div style={{ ...pill, minWidth: character ? 520 : 540, background: C.white, fontSize: character ? 34 : 44, fontWeight: 600, color: C.ink }}>{plainCardText(deck.from)}</div>
      <svg width={40} height={104} viewBox="0 0 40 104" style={{ margin: "36px 0" }}><path d="M20 2v98M4 84l16 16 16-16" fill="none" stroke="#BEC5D2" strokeWidth={3} /></svg>
      <div style={{ ...pill, minWidth: character ? 600 : 720, background: character ? C.pill : C.navy, fontSize: character ? 38 : 54, fontWeight: 700, color: C.white }}>{plainCardText(deck.to)}</div></div>;
    // 셋: blue circles in a triangle (캐릭터) or line-art figures in a row (이미지), each numbered with a name and one line.
    case "trio": return character
      ? <div style={{ display: "flex", flexDirection: "column", alignItems: "center", alignSelf: "center" }}>
        {[deck.items.slice(0, 2), deck.items.slice(2, 3)].map((row, r) => <div key={r} style={{ display: "flex", gap: 46, marginTop: r ? -26 : 0 }}>{row.map((item, at) =>
          <div key={at} style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", width: 300, height: 300, borderRadius: 150, background: C.pill, color: C.white }}>
            <div style={{ display: "flex", fontSize: 32, fontWeight: 700 }}>{String(r * 2 + at + 1).padStart(2, "0")}</div>
            <div style={{ display: "flex", fontSize: 32, fontWeight: 700, marginTop: 16 }}>{plainCardText(item.title)}</div>
            <div style={{ display: "flex", fontSize: 22, fontWeight: 500, marginTop: 8 }}>{plainCardText(item.note ?? "")}</div></div>)}</div>)}</div>
      : <div style={{ display: "flex", justifyContent: "space-between", width: W - 2 * X }}>{deck.items.slice(0, 3).map((item, at) =>
        <div key={at} style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 282, padding: "44px 0", background: C.white }}>
          <div style={{ display: "flex", fontSize: 34, fontWeight: 700, color: C.navy }}>{String(at + 1).padStart(2, "0")}</div>
          <div style={{ display: "flex", fontSize: 34, fontWeight: 700, color: C.ink, marginTop: 18 }}>{plainCardText(item.title)}</div>
          <div style={{ display: "flex", fontSize: 25, fontWeight: 500, color: C.sub, marginTop: 8 }}>{plainCardText(item.note ?? "")}</div></div>)}</div>;
    // 순서: white rows (번호 · 이름 · 한 줄) joined by a double chevron.
    case "steps": return <div style={{ display: "flex", flexDirection: "column", alignItems: "center", alignSelf: "center", width: 800 }}>{deck.items.map((item, at) =>
      <div key={at} style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 800 }}>
        {at ? <div style={{ display: "flex", margin: "20px 0" }}><Chevron /></div> : null}
        <div style={{ display: "flex", alignItems: "center", width: 800, height: 84, background: C.white, padding: "0 50px", fontSize: 30 }}>
          <span style={{ display: "flex", width: 60, fontWeight: 700, color: C.navy }}>{String(at + 1).padStart(2, "0")}</span>
          <span style={{ display: "flex", width: 230, fontWeight: 700, color: C.ink }}>{plainCardText(item.title)}</span>
          <span style={{ display: "flex", flex: 1, fontSize: 26, fontWeight: 500, color: C.sub }}>{plainCardText(item.note ?? "")}</span></div></div>)}</div>;
    // 두 기준: a dark and a blue header over two equal boxes, words under each.
    case "table": return <div style={{ display: "flex", gap: 38, alignSelf: "center" }}>{[deck.left, deck.right].map((side, at) =>
      <div key={at} style={{ display: "flex", flexDirection: "column", width: 410, border: character ? "none" : `1.5px solid ${C.border}`, background: character ? C.white : "transparent" }}>
        <div style={{ display: "flex", height: 82, alignItems: "center", justifyContent: "center", background: at ? character ? C.pill : C.navy : C.dark, color: C.white, fontSize: 32, fontWeight: 700 }}>{plainCardText(side.label)}</div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: 326, fontSize: 34, fontWeight: 700, lineHeight: 1.75, color: C.ink }}>
            {side.lines.map((line, n) => <div key={n} style={{ display: "flex" }}>{plainCardText(line)}</div>)}</div></div>)}</div>;
    // 남의 말: white speech bubbles stepping left and right, each with a small tail.
    case "bubbles": return <div style={{ display: "flex", flexDirection: "column", width: W - 2 * X, gap: 44 }}>{deck.lines.map((line, at) => {
      const right = at % 2 === 0;
      return <div key={at} style={{ display: "flex", flexDirection: "column", alignItems: right ? "flex-end" : "flex-start", paddingLeft: right ? 0 : 20, paddingRight: right ? 40 : at === 2 ? 0 : 200 }}>
        <div style={{ display: "flex", background: C.white, borderRadius: character ? 30 : 4, padding: "16px 34px", fontSize: character ? 43 : 44, ...font, fontWeight: 600, color: C.ink }}>{plainCardText(line)}</div>
        <svg width={40} height={22} viewBox="0 0 40 22" style={{ margin: right ? "-1px 30px 0 0" : "-1px 0 0 26px" }}><path d={right ? "M0 0h34l6 22z" : "M6 0h34L0 22z"} fill={C.white} /></svg></div>;
    })}</div>;
    // 기록 예시: a taped, slightly turned note with labelled lines.
    case "memo": return <div style={{ display: "flex", flexDirection: "column", position: "relative", alignSelf: "center", alignItems: "center", paddingTop: 28, transform: "rotate(2deg)" }}>
      <div style={{ display: "flex", flexDirection: "column", width: 600, padding: "44px 48px 56px", background: C.white, boxShadow: "6px 8px 0 rgba(40,40,60,0.08)", borderLeft: "10px dashed #E4E7EE" }}>
        <div style={{ display: "flex", alignSelf: "flex-end", fontSize: 18, color: "#777" }}>* 기록 예시</div>
        {deck.rows.map((row, at) => <div key={at} style={{ display: "flex", flexDirection: "column", marginTop: at ? 40 : 18 }}>
          <span style={{ display: "flex", alignSelf: "flex-start", background: "#1E1E1E", color: C.white, fontSize: 20, fontWeight: 600, padding: "2px 10px" }}>{plainCardText(row.label)}</span>
          <span style={{ display: "flex", fontSize: 26, color: C.ink, marginTop: 12 }}>{plainCardText(row.text)}</span></div>)}</div>
      <div style={{ display: "flex", position: "absolute", top: 0, left: 195, width: 210, height: 56, background: "rgba(205,205,200,0.75)" }} /></div>;
  }
}

/** Card `index` of a draft whose production.design is one of DECK_DESIGNS. */
export function DeckSlide({ draft, index, photos }: { draft: CardDraft; index: number; photos?: Record<string, string> }) {
  const slide = draft.slides[index], f = slide.fields, design = draft.production?.design;
  const character = design === "deck-character", last = index === draft.slides.length - 1;
  const cover = slide.type === "cover", blueEnd = design === "deck-image-2" && last && slide.type === "end";
  const titleKey = cover ? "head" : slide.type === "end" || slide.type === "summary" ? "line" : "title";
  const subKey = cover ? "sub" : slide.type === "end" ? "action" : "body";
  const picture = slide.photo && photos?.[slide.photo.path];
  const frame: CSSProperties = { display: "flex", flexDirection: "column", position: "relative", width: W, height: H, overflow: "hidden", fontFamily: "Pretendard" };

  if (character) {
    // 표지 · 질문 장 (p1, p6): white, centred display title, a pale chip, the mascot under it. Other cards: lavender, left title.
    if (cover || slide.layout === "spotlight") return <div style={{ ...frame, background: C.white, alignItems: "center", paddingTop: 210 }}>
      <Text field={titleKey} text={f[titleKey]} size={84} leading={1.36} family={DISPLAY} align="center" />
      <div style={{ display: "flex", marginTop: 26 }}><Chip text={slide.chip ?? f[subKey]} bg={C.chip} color={C.ink} size={37} /></div>
      <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "center" }}><Picture photo={slide.photo} photos={photos} width={620} height={560} /></div></div>;
    return <div style={{ ...frame, background: C.lavender, padding: `120px ${X - 6}px 0` }}>
      <Text field={titleKey} text={f[titleKey]} size={76} leading={1.42} family={DISPLAY} />
      <Text field={subKey} text={f[subKey]} size={36} leading={1.8} style={{ marginTop: 30 }} />
      {slide.chip ? <div style={{ display: "flex", marginTop: 24 }}><Chip text={slide.chip} bg={C.pill} color={C.white} /></div> : null}
      <div style={{ display: "flex", flexDirection: "column", marginTop: 100 }}><Visual slide={slide} photos={photos} character /></div>
      {slide.photo ? <div style={{ display: "flex", position: "absolute", right: 70, bottom: 30 }}><Picture photo={slide.photo} photos={photos} width={slide.deck ? 330 : 460} height={slide.deck ? 330 : 420} /></div> : null}</div>;
  }

  const footer = (color: string, rule: string) => <div style={{ display: "flex", flexDirection: "column", position: "absolute", left: X + 4, right: X + 4, bottom: 70 }}>
    <div style={{ display: "flex", height: 2, background: rule }} />
    <div style={{ display: "flex", alignSelf: "flex-end", marginTop: 26, fontSize: 34, fontWeight: 600, color }}>{String(index + 1).padStart(2, "0")}</div></div>;
  // 표지 (p11, p17): the photo fills the card, dark at the foot, the wordmark top right, the title low.
  if (cover) return <div style={{ ...frame, background: "#222" }}>
    {/* eslint-disable-next-line @next/next/no-img-element -- next/og draws plain <img>. */}
    {picture ? <img src={picture} alt="" width={W} height={H} style={{ position: "absolute", left: 0, top: 0, objectFit: "cover" }} /> : null}
    <div style={{ display: "flex", position: "absolute", left: 0, top: 0, width: W, height: H, backgroundImage: "linear-gradient(180deg, rgba(0,0,0,0) 45%, rgba(0,0,0,0.72) 100%)" }} />
    <div style={{ display: "flex", position: "absolute", right: 56, top: 52, fontSize: 38, fontWeight: 500, color: C.white, textShadow: "0 1px 6px rgba(0,0,0,0.35)" }}>Myin</div>
    <div style={{ display: "flex", flexDirection: "column", position: "absolute", left: X - 6, right: X, bottom: 110 }}>
      <Text field={titleKey} text={f[titleKey]} size={92} weight={700} leading={1.3} color={C.white} />
      <Text field={subKey} text={f[subKey]} size={42} weight={600} color={C.white} style={{ marginTop: 26 }} /></div></div>;
  // 사진 장 (p16): the photo fills the card; title, words and chip stay on top in white.
  const onPhoto = Boolean(picture && !slide.deck && !blueEnd), white = onPhoto || blueEnd;
  return <div style={{ ...frame, padding: `128px ${X + 4}px 0`, background: blueEnd ? C.navy : onPhoto ? "#222" : "linear-gradient(180deg, #96B1E9 0%, #C8D6F2 50%, #F5F6FA 100%)" }}>
    {onPhoto ? <>
      {/* eslint-disable-next-line @next/next/no-img-element -- next/og draws plain <img>. */}
      <img src={picture} alt="" width={W} height={H} style={{ position: "absolute", left: 0, top: 0, objectFit: "cover" }} />
      <div style={{ display: "flex", position: "absolute", left: 0, top: 0, width: W, height: H, backgroundImage: "linear-gradient(180deg, rgba(0,0,0,0.45) 0%, rgba(0,0,0,0) 55%)" }} /></> : null}
    <Text field={titleKey} text={f[titleKey]} size={75} weight={700} leading={1.25} color={white ? C.white : C.ink} />
    <Text field={subKey} text={f[subKey]} size={40} leading={1.65} color={white ? C.white : C.sub} style={{ marginTop: 34 }} />
    {slide.type === "end" && f.note ? <Text text={f.note} size={40} leading={1.65} color={C.white} style={{ marginTop: 20 }} /> : null}
    {slide.chip ? <div style={{ display: "flex", marginTop: 26 }}><Chip text={slide.chip} bg={blueEnd ? C.yellow : C.navy} color={blueEnd ? C.navy : C.white} /></div> : null}
    <div style={{ display: "flex", flexDirection: "column", marginTop: 110 }}><Visual slide={slide} photos={photos} character={false} /></div>
    {blueEnd && slide.photo ? <div style={{ display: "flex", position: "absolute", right: 150, bottom: 200 }}><Picture photo={slide.photo} photos={photos} width={200} height={220} /></div> : null}
    {footer(white ? C.white : C.ink, white ? "rgba(255,255,255,0.4)" : C.rule)}</div>;
}
