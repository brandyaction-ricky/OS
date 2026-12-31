// One card of a 카드뉴스 (content centred top to bottom), drawn the same way in the browser preview and in the PNG (next/og). Satori reads only flex layouts and
// inline styles, so every box with more than one child is display:flex and nothing here uses hooks, classes or grid.
// Each text field has a fixed number of lines: past it the text is cut, and the editor marks that field (data-card-field) as 넘침.
// The look is the MYIN 카드뉴스 디자인 정본 (2026-11-02): white body cards, a blue cover and ending, Pretendard 400 · 500 · 600 at its
// sizes for 1080 × 1350, 96px text margins, photos and diagrams within 80% of the width, and the explanation right under what it explains.
import type { CSSProperties, ReactNode } from "react";
import { DeckSlide } from "./deck-slide.tsx";
import { GUIDE_CAST, slideSpec, characterAsset, CARD_MARK, CARD_SIZE, cardAsIs, cardPage, plainCardText, toonAim, toonBattery, type CardDraft, type CardPhoto, type CardSlide } from "./formats.ts";

/** 디자인 정본 §2. Blue cards carry white text and gold only for the marked phrase; gold never sits on a light card. */
export const CARD_THEME = { paper: "#FFFFFF", soft: "#EFEFF1", blue: "#212CB0", gold: "#EED467", title: "#151D2C", ink: "#1E1D1D", sub: "#43474C", white: "#FFFFFF" };
type Theme = typeof CARD_THEME;
const PAD = 96, VISUAL = 864;   // 텍스트 좌우 안전 여백 80~96px · 도식 그룹은 카드 너비의 80% 이내

/** Font size, weight, line height and lines of each field (디자인 정본 §3–4): the PNG and the preview cut at the same place. */
export const CARD_FIELD_STYLE: Record<string, { size: number; weight: number; leading: number; lines: number }> = {
  "cover.head": { size: 68, weight: 600, leading: 1.3, lines: 3 }, "cover.sub": { size: 30, weight: 400, leading: 1.5, lines: 2 },
  "item.before": { size: 38, weight: 500, leading: 1.4, lines: 3 }, "item.title": { size: 52, weight: 600, leading: 1.3, lines: 2 }, "item.body": { size: 30, weight: 400, leading: 1.55, lines: 4 },
  "summary.line": { size: 52, weight: 600, leading: 1.3, lines: 3 },
  "pair.myth": { size: 36, weight: 500, leading: 1.4, lines: 2 }, "pair.fact": { size: 36, weight: 500, leading: 1.4, lines: 3 }, "pair.basis": { size: 26, weight: 400, leading: 1.5, lines: 2 },
  "line.text": { size: 52, weight: 600, leading: 1.35, lines: 4 }, "line.note": { size: 26, weight: 400, leading: 1.5, lines: 2 },
  "compare.title": { size: 52, weight: 600, leading: 1.3, lines: 2 }, "compare.leftLabel": { size: 24, weight: 500, leading: 1.3, lines: 1 }, "compare.rightLabel": { size: 24, weight: 500, leading: 1.3, lines: 1 },
  "compare.left": { size: 30, weight: 500, leading: 1.45, lines: 4 }, "compare.right": { size: 30, weight: 500, leading: 1.45, lines: 4 }, "compare.note": { size: 28, weight: 400, leading: 1.5, lines: 2 },
  "step.title": { size: 52, weight: 600, leading: 1.3, lines: 2 }, "step.body": { size: 30, weight: 400, leading: 1.55, lines: 4 },
  "map.center": { size: 40, weight: 500, leading: 1.3, lines: 2 }, "map.note": { size: 28, weight: 400, leading: 1.5, lines: 2 },
  "part.title": { size: 52, weight: 600, leading: 1.3, lines: 2 }, "part.body": { size: 30, weight: 400, leading: 1.55, lines: 4 },
  "end.line": { size: 52, weight: 600, leading: 1.3, lines: 3 }, "end.action": { size: 28, weight: 500, leading: 1.3, lines: 1 },
  "toon.episode": { size: 28, weight: 600, leading: 1.2, lines: 1 }, "toon.title": { size: 56, weight: 600, leading: 1.3, lines: 2 },
  "panel.narration": { size: 30, weight: 500, leading: 1.5, lines: 3 }, "panel.talk": { size: 32, weight: 500, leading: 1.45, lines: 3 },
  "panel.reply": { size: 32, weight: 500, leading: 1.45, lines: 3 }, "panel.think": { size: 32, weight: 500, leading: 1.45, lines: 3 },
  "panel.shout": { size: 46, weight: 600, leading: 1.25, lines: 2 },
};

// The MYIN wordmark (마이인_로고.ai, 2026-11-02) as paths, so it takes the card's colour in the browser and in next/og alike.
const LOGO: [string, string][] = [
  ["matrix(1,0,0,-1,48.7267,45.5048)", "M0 0C-2.325 0-4.26 .272-5.808 .81-7.357 1.348-8.585 2.173-9.487 3.293-10.394 4.412-11.03 5.852-11.394 7.618-11.758 9.383-11.943 11.47-11.943 13.877V38.729L-28.074 2.907H-29.367L-46.146 39.371V2.907H-48.727V45.505H-42.598L-27.107 11.943-11.943 45.505H-6.134V13.877C-6.134 9.965-5.64 6.884-4.651 4.651-3.657 2.413-2.108 1.293 0 1.293Z"],
  ["matrix(1,0,0,-1,68.1811,43.2446)", "M0 0-10.323 25.173C-10.97 26.809-11.904 28.031-13.132 28.851-14.36 29.667-15.789 30.161-17.425 30.335V31.628H-11.937C-10.003 31.628-8.4 31.172-7.128 30.27-5.862 29.368-4.879 28.096-4.194 26.461L3.162 8.585 11.296 30.982H14.524L1.94-3.548C1.293-5.314 .614-6.765-.092-7.905-.804-9.047-1.559-9.938-2.353-10.584-3.151-11.231-4.021-11.671-4.966-11.905-5.917-12.143-6.949-12.263-8.063-12.263H-10.003V-10.324C-9.057-10.324-8.15-10.231-7.292-10.035-6.433-9.84-5.645-9.497-4.933-9.003-4.227-8.508-3.569-7.819-2.966-6.938-2.363-6.053-1.804-4.923-1.288-3.548Z"],
  ["matrix(1,0,0,-1,98.1954,5.4875986)", "M0 0C0-.902-.266-1.614-.804-2.13-1.342-2.646-2.065-2.902-2.967-2.902-3.955-2.902-4.809-2.494-5.515-1.679-6.227-.859-6.58 .109-6.58 1.228-6.58 2.13-6.313 2.842-5.776 3.358-5.238 3.874-4.515 4.13-3.613 4.13-2.624 4.13-1.771 3.722-1.065 2.907-.353 2.087 0 1.119 0 0M.386-37.11H-5.422V-14.524C-5.422-12.584-5.689-11.024-6.227-9.84-6.765-8.661-8.003-8.069-9.938-8.069H-11.231V-6.775H-5.422C-4.303-6.775-3.369-6.873-2.613-7.069-1.858-7.259-1.255-7.65-.804-8.226-.353-8.808-.043-9.606 .13-10.617 .304-11.628 .386-12.932 .386-14.524Z"],
  ["matrix(1,0,0,-1,111.2301,20.0112)", "M0 0C0 1.94-.266 3.499-.804 4.684-1.342 5.863-2.581 6.455-4.515 6.455H-5.808V7.748H0C1.636 7.748 2.874 7.52 3.711 7.069 4.553 6.618 5.146 5.982 5.488 5.167H5.808C6.629 5.982 7.748 6.727 9.166 7.395 10.585 8.058 12.263 8.395 14.203 8.395 15.578 8.395 16.92 8.232 18.235 7.911 19.55 7.585 20.718 6.982 21.75 6.102 22.782 5.222 23.614 4.026 24.239 2.521 24.858 1.011 25.173-.902 25.173-3.222V-22.587H19.365V-3.222C19.365-1.636 19.158-.277 18.751 .842 18.343 1.961 17.805 2.864 17.137 3.553 16.469 4.238 15.719 4.733 14.877 5.037 14.04 5.336 13.171 5.488 12.263 5.488 10.976 5.488 9.78 5.145 8.683 4.456 7.585 3.765 6.629 2.972 5.808 2.07V-22.587H0Z"],
];
const Logo = ({ color, height }: { color: string; height: number }) => <svg width={Math.round(height * 136.403 / 55.5076)} height={height} viewBox="0 0 136.403 55.5076">
  {LOGO.map(([transform, d]) => <path key={transform} transform={transform} d={d} fill={color} />)}</svg>;

/** The words of one line, each split where the `*marked*` phrase starts or stops. */
function markedWords(line: string) {
  const words: { text: string; em: boolean }[][] = [[]];
  line.split(CARD_MARK).forEach((piece, at) => {
    for (const char of piece) {
      const word = words[words.length - 1];
      if (char === " ") { if (word.length) words.push([]); continue; }
      const last = word[word.length - 1];
      if (last?.em === (at % 2 === 1)) last.text += char; else word.push({ text: char, em: at % 2 === 1 });
    }
  });
  return words.filter(word => word.length);
}

type Tone = { color: string; accent: string };
function Field({ slide, name, tone, style }: { slide: CardSlide; name: string; tone: Tone; style?: CSSProperties }) {
  const value = slide.fields[name]?.trim();
  const spec = CARD_FIELD_STYLE[`${slide.type}.${name}`];
  if (!value || !spec) return null;
  const box: CSSProperties = { display: "flex", color: tone.color, fontSize: spec.size, fontWeight: spec.weight, lineHeight: spec.leading,
    maxHeight: Math.ceil(spec.size * spec.leading * spec.lines), overflow: "hidden", ...style };
  const centred = style?.textAlign === "center";
  if (!CARD_MARK.test(value) && !(centred && value.includes("\n"))) return <div data-card-field={name} style={{ ...box, wordBreak: "keep-all", whiteSpace: "pre-wrap" }}>{value}</div>;
  // Satori lays spans out as boxes, not inline text, so a field with a marked phrase is drawn word by word and still breaks between words;
  // centred text with its own line breaks goes the same way (Satori turns those breaks into spaces when the text is centred).
  return <div data-card-field={name} style={{ ...box, flexDirection: "column", ...(centred ? { alignItems: "center" } : {}) }}>{value.split("\n").map((line, at) =>
    <div key={at} style={{ display: "flex", flexWrap: "wrap", columnGap: Math.round(spec.size * 0.25), minHeight: Math.round(spec.size * spec.leading), ...(centred ? { justifyContent: "center" } : {}) }}>
      {markedWords(line).map((word, n) => <div key={n} style={{ display: "flex" }}>{word.map((part, k) => <span key={k} style={part.em ? { color: tone.accent } : undefined}>{part.text}</span>)}</div>)}</div>)}</div>;
}
const Label = ({ children, color }: { children: ReactNode; color: string }) =>
  <div style={{ display: "flex", fontSize: 24, fontWeight: 500, color, marginBottom: 16 }}>{children}</div>;
const Arrow = ({ color, size = 48 }: { color: string; size?: number }) => <div style={{ display: "flex", justifyContent: "center", padding: "16px 0" }}>
  <svg width={size * 0.75} height={size} viewBox="0 0 36 48"><path d="M18 4v38M6 30l12 12 12-12" fill="none" stroke={color} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" /></svg></div>;
const Count = ({ n, color }: { n: number; color: string }) => <div style={{ display: "flex", fontSize: 36, fontWeight: 500, color, lineHeight: 1 }}>{String(n).padStart(2, "0")}</div>;

/** The PD's photo at its own ratio inside the 864px visual width; until its address is known (or in a list thumbnail) a grey box of the same size. */
function Photo({ photo, src, maxHeight, theme, style }: { photo?: CardPhoto; src?: string; maxHeight: number; theme: Theme; style?: CSSProperties }) {
  if (!photo) return null;
  const scale = Math.min(VISUAL / photo.w, maxHeight / photo.h), width = Math.round(photo.w * scale), height = Math.round(photo.h * scale);
  const box: CSSProperties = { display: "flex", alignSelf: "center", width, height, borderRadius: 16, ...style };
  // eslint-disable-next-line @next/next/no-img-element -- next/og draws plain <img>; next/image does not exist there.
  return src ? <img src={src} alt="" width={width} height={height} style={{ ...box, objectFit: "cover" }} /> : <div style={{ ...box, background: theme.soft }} />;
}

/** The titles of the body cards, in order: 정리 lists them and the 구조도 draws them as its branches. */
const bodyTitles = (draft: CardDraft, types: CardSlide["type"][]) =>
  draft.slides.filter(row => types.includes(row.type)).map(row => plainCardText(row.fields.title ?? "").trim()).filter(Boolean);
const countOf = (draft: CardDraft, index: number) => draft.slides.slice(0, index + 1).filter(row => row.type === draft.slides[index].type).length;

const ON_BLUE = new Set(["cover", "end"]);
function Body({ draft, slide, index, theme, src }: { draft: CardDraft; slide: CardSlide; index: number; theme: Theme; src?: string }) {
  const title = { color: theme.title, accent: theme.blue }, ink = { color: theme.ink, accent: theme.blue }, sub = { color: theme.sub, accent: theme.blue }, blue = { color: theme.white, accent: theme.gold };
  const f = (name: string, tone: Tone, style?: CSSProperties) => <Field slide={slide} name={name} tone={tone} style={style} />;
  const photo = (maxHeight: number) => <Photo photo={slide.photo} src={src} maxHeight={maxHeight} theme={theme} style={{ marginTop: 40 }} />;
  const after = slide.photo ? 48 : 40;   // 이미지 · 도식 → 약 40~64px → 설명
  const column: CSSProperties = { display: "flex", flexDirection: "column", flex: 1, justifyContent: "center" };
  const visual: CSSProperties = { display: "flex", flexDirection: "column", alignSelf: "center", width: VISUAL };
  const box = (background: string): CSSProperties => ({ display: "flex", flexDirection: "column", background, borderRadius: 24, padding: "36px 40px" });
  if (draft.format === "list" && slide.type === "item" && slide.fields.before?.trim()) {
    return <div style={column}>{f("title", title)}
      <div style={{ ...box(theme.soft), marginTop: 48 }}><Label color={theme.sub}>바꾸기 전</Label>{f("before", ink)}</div>
      <Arrow color={theme.blue} />
      <div style={box(theme.blue)}><Label color={theme.white}>바꾼 뒤</Label>{f("body", blue)}</div>{photo(250)}</div>;
  }
  if (slide.layout === "spotlight" && ["item", "step", "part"].includes(slide.type)) {
    return <div style={column}><Count n={countOf(draft, index)} color={theme.blue} />
      <div style={{ ...box(theme.blue), marginTop: 32 }}>{f("title", blue)}</div>
      {photo(420)}{f("body", ink, { marginTop: after })}</div>;
  }
  switch (slide.type) {
    case "cover": return <div style={column}>{f("head", blue)}{f("sub", blue, { marginTop: 40 })}{slide.photo ? <Photo photo={slide.photo} src={src} maxHeight={520} theme={theme} style={{ marginTop: 64 }} /> : null}</div>;
    case "item": return <div style={column}>
      <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
        <Count n={countOf(draft, index)} color={theme.blue} />
        <div style={{ display: "flex", height: 4, background: theme.soft, flex: 1 }} />
      </div>
      {f("title", title, { marginTop: 48, fontSize: 60 })}{photo(420)}
      <div style={{ ...box(theme.soft), marginTop: after, borderLeft: `8px solid ${theme.blue}` }}>{f("body", ink)}</div></div>;
    // 전후 변화 도식: the common thought, then what is actually so, with the basis right under it.
    case "pair": return <div style={column}><div style={visual}>
      <div style={box(theme.soft)}><Label color={theme.sub}>흔한 생각</Label>{f("myth", sub)}</div>
      <Arrow color={theme.blue} />
      <div style={box(theme.blue)}><Label color={theme.white}>실제로는</Label>{f("fact", blue)}</div>
      {f("basis", sub, { marginTop: 48 })}</div></div>;
    // 병렬 항목: the one line first, then the body titles side by side in weight; only 단계 are joined by arrows (they are an order).
    case "summary": {
      const worksheet = draft.format === "list" ? slide.fields.worksheet?.trim() : "";
      const titles = worksheet ? worksheet.split(/\n+/).filter(Boolean) : bodyTitles(draft, ["item", "compare", "step"]), steps = draft.format === "steps";
      return <div style={column}>
        <Label color={theme.blue}>{draft.format === "webtoon" ? "오늘의 한 줄" : "정리"}</Label>{f("line", title)}
        {titles.length ? <div style={{ ...visual, marginTop: 56 }}>{titles.map((text, at) => <div key={at} style={{ display: "flex", flexDirection: "column" }}>
          {at && steps ? <Arrow color={theme.blue} size={28} /> : null}
          <div style={{ display: "flex", alignItems: "center", background: theme.paper, borderRadius: 20, padding: "24px 36px", marginTop: at && !steps ? 16 : 0 }}>
            <div style={{ display: "flex", width: 64, fontSize: 28, fontWeight: 500, color: theme.blue }}>{String(at + 1).padStart(2, "0")}</div>
            <div style={{ display: "flex", flex: 1, fontSize: 36, fontWeight: 500, lineHeight: 1.4, color: theme.title, wordBreak: "keep-all" }}>{text}</div></div></div>)}</div> : null}</div>;
    }
    case "line": return <div style={column}>{f("text", title)}{photo(520)}{f("note", sub, { marginTop: after })}</div>;
    // 차이 도식: one 기준, the two sides the same size side by side, the explanation under them.
    case "compare": return <div style={column}>{f("title", title)}
      <div style={{ ...visual, marginTop: 40 }}>
        <div style={{ display: "flex", gap: 24 }}>
          <div style={{ ...box(theme.soft), flex: 1, padding: "32px 32px" }}>{f("leftLabel", sub, { marginBottom: 16 })}{f("left", title)}</div>
          <div style={{ ...box(theme.blue), flex: 1, padding: "32px 32px" }}>{f("rightLabel", blue, { marginBottom: 16 })}{f("right", blue)}</div></div>
        {f("note", sub, { marginTop: 48 })}</div></div>;
    // 과정 도식: where this step sits in the whole, then the step, its photo and what to do.
    case "step": {
      const total = draft.slides.filter(row => row.type === "step").length, n = countOf(draft, index);
      return <div style={column}>
        <div style={{ display: "flex", alignItems: "center" }}>{Array.from({ length: total }, (_, at) => <div key={at} style={{ display: "flex", alignItems: "center" }}>
          {at ? <div style={{ display: "flex", width: 32, height: 4, background: theme.soft }} /> : null}
          <div style={{ display: "flex", width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center", fontSize: 24, fontWeight: 500,
            background: at + 1 === n ? theme.blue : theme.soft, color: at + 1 === n ? theme.white : theme.sub }}>{at + 1}</div></div>)}</div>
        {f("title", title, { marginTop: 48 })}{photo(440)}{f("body", ink, { marginTop: after })}</div>;
    }
    // 구성 요소 도식: the concept, and a branch to each 요소 card's name (the names come from those cards, so they always match).
    case "map": {
      const parts = bodyTitles(draft, ["part"]), line = `4px solid ${theme.blue}`;
      return <div style={column}><div style={visual}>
        <div style={{ ...box(theme.blue), alignSelf: "flex-start", padding: "28px 40px" }}>{f("center", blue)}</div>
        {parts.map((text, at) => <div key={at} style={{ display: "flex" }}>
          <div style={{ display: "flex", flexDirection: "column", width: 64, marginLeft: 40 }}>
            <div style={{ display: "flex", flex: 1, borderLeft: line, borderBottom: line }} /><div style={{ display: "flex", flex: 1, borderLeft: at < parts.length - 1 ? line : "none" }} /></div>
          <div style={{ display: "flex", flex: 1, alignItems: "center", background: theme.soft, borderRadius: 20, padding: "22px 32px", margin: "10px 0" }}>
            <div style={{ display: "flex", width: 60, fontSize: 28, fontWeight: 500, color: theme.blue }}>{String(at + 1).padStart(2, "0")}</div>
            <div style={{ display: "flex", flex: 1, fontSize: 36, fontWeight: 500, lineHeight: 1.4, color: theme.title, wordBreak: "keep-all" }}>{text}</div></div></div>)}
        {f("note", sub, { marginTop: 48 })}</div></div>;
    }
    case "part": {
      const center = plainCardText(draft.slides.find(row => row.type === "map")?.fields.center ?? "").trim();
      return <div style={column}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}><Count n={countOf(draft, index)} color={theme.blue} />
          {center ? <div style={{ display: "flex", fontSize: 26, color: theme.sub }}>{center}</div> : null}</div>
        {f("title", title, { marginTop: 32 })}{photo(480)}{f("body", ink, { marginTop: after })}</div>;
    }
    case "end": return <div style={column}>
      {f("line", blue)}
      {slide.fields.action?.trim() ? <div style={{ display: "flex", marginTop: 56 }}>
        <div style={{ display: "flex", background: theme.white, borderRadius: 999, padding: "18px 36px" }}>{f("action", { color: theme.blue, accent: theme.blue })}</div></div> : null}</div>;
  }
}

// 웹툰형 (「웹툰형 캐릭터 설정」 2026-11-02; lettering from the owner's 말풍선 · 멘트 · 효과음 references, 2026-11-02): the picture fills
// the card and the words sit on it the way webtoons letter them — not their shapes, the genre's habits. 해설 sits in a double-ruled
// hexagon, 대사 in thin-lined ovals with a tail toward the speaker, 속마음 in an oval ringed with spikes, 외침 in a ragged burst, and
// 효과음 is big tilted letters stepping up and down. Bubble letters keep the 디자인 정본 (Pretendard on white); only the 효과음 carries a
// white edge, like the picture it is part of.
const W = CARD_SIZE.width, H = CARD_SIZE.height, LINE = 3;
// ponytail: fixed shapes sized for the letter limits (외침 14, 속마음 30); shapes that follow the text if those limits grow.
const ring = (count: number, cx: number, cy: number, rx: number, ry: number, radius: (at: number) => number) => Array.from({ length: count }, (_, at) => {
  const angle = (at / count) * Math.PI * 2, r = radius(at);
  return [Math.round(cx + Math.cos(angle) * rx * r), Math.round(cy + Math.sin(angle) * ry * r)] as const;
});
// A ragged burst: uneven points, so it reads as drawn rather than as a star.
const BURST = ring(22, 270, 150, 258, 140, at => at % 2 ? 0.74 + (at * 37 % 11) / 100 : 1 - (at * 53 % 7) / 100).map(point => point.join(",")).join(" ");
// Spikes round an oval: short strokes pointing out from its edge.
// A double-ruled hexagon round the 해설, as tall as the lines its text takes (Satori cannot size a picture to the text).
function Hexagon({ slide, width, theme, children }: { slide: CardSlide; width: number; theme: Theme; children: ReactNode }) {
  const spec = CARD_FIELD_STYLE["panel.narration"], perLine = Math.floor((width - 150) / (spec.size * 0.95));
  const lines = Math.min(spec.lines, plainCardText(slide.fields.narration ?? "").trim().split("\n").reduce((sum, line) => sum + Math.max(1, Math.ceil([...line].length / perLine)), 0));
  const height = Math.round(lines * spec.size * spec.leading) + 60, cut = Math.min(44, height / 2);
  const points = (inset: number) => [[cut + inset, inset], [width - cut - inset, inset], [width - inset, height / 2], [width - cut - inset, height - inset], [cut + inset, height - inset], [inset, height / 2]].map(point => point.join(",")).join(" ");
  return <div style={{ display: "flex", position: "absolute", left: 56, top: 56, width, height, alignItems: "center", justifyContent: "center", padding: "0 72px" }}>
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ position: "absolute", left: 0, top: 0 }}>
      <polygon points={points(2)} fill={theme.white} stroke={theme.title} strokeWidth={LINE} strokeLinejoin="round" />
      <polygon points={points(10)} fill="none" stroke={theme.title} strokeWidth={2} strokeLinejoin="round" /></svg>
    {children}</div>;
}
const SPIKES = ring(84, 270, 165, 222, 128, () => 1).map(([x, y], at) => {
  const dx = x - 270, dy = y - 165, length = Math.hypot(dx, dy), reach = at % 3 ? 16 : 30;
  return `M${x} ${y}L${Math.round(x + dx / length * reach)} ${Math.round(y + dy / length * reach)}`;
}).join("");
// The 효과음's white edge: eight hard shadows round each letter (no blur, so it is an edge, not a glow).
const EDGE = [[5, 0], [-5, 0], [0, 5], [0, -5], [4, 4], [-4, 4], [4, -4], [-4, -4]].map(([x, y]) => `${x}px ${y}px 0 #FFFFFF`).join(", ");
function ToonSlide({ draft, slide, index, theme, src }: { draft: CardDraft; slide: CardSlide; index: number; theme: Theme; src?: string }) {
  const ink = { color: theme.title, accent: theme.blue };
  const f = (name: string, style?: CSSProperties) => <Field slide={slide} name={name} tone={ink} style={style} />;
  const has = (name: string) => slide.type === "panel" && Boolean(slide.fields[name]?.trim());
  const full: CSSProperties = { position: "absolute", left: 0, top: 0, width: W, height: H };
  // Satori places an absolute box by its left edge and an explicit width only, so everything on the right sits in a row of the
  // card's width pushed to its end.
  const row = (edge: { top: number } | { bottom: number }, end = false): CSSProperties => ({ display: "flex", position: "absolute", left: 56, width: W - 112, ...edge, justifyContent: end ? "flex-end" : "flex-start" });
  const centred: CSSProperties = { textAlign: "center", justifyContent: "center" };
  // The 해설 · 속마음 · 외침 shapes are absolute pictures behind their words. A browser paints positioned boxes over plain ones, so the
  // preview showed the shapes empty (2026-11-09, 사건 1); the words stand positioned too and, coming later, paint on top. Satori draws in order.
  const lettered: CSSProperties = { ...centred, position: "relative" };
  // An oval with a tail toward whoever speaks (toonAim: where the PD tapped, or the left / right of the faces the picture keeps in its
  // middle). It left the oval's bottom and pointed at nobody until the 1화 시안 (2026-11-02). The oval sits on its speaker's half of
  // the card: fixed left for 대사, a speaker on the right had their words hang over the listener (대표 2026-11-09, 프롤로그 19장).
  // The tail grows out of the top middle of the oval — where its edge is flat, so the join needs no measuring — flaring wide at the
  // root and tapering as it bends toward the speaker, always rising at least half as steeply as it leans. Its white covers the oval's
  // line between its two sides and those sides end on that line, so oval and tail read as one outline: a wedge set on the oval looked
  // like a separate piece (대표 2026-11-09). It stops at least 180 px short of the speaker: reaching them, it stabbed faces in
  // close-ups (대표 2026-11-09, 사건 1). Satori cannot measure the oval, so its size is estimated from the words (for the aim and for
  // how far its edge drops at the tail's root). Column-reverse draws the tail after the oval, so the tail is on top.
  const bubble = (name: "talk" | "reply", bottom: number) => {
    const [ax, ay] = toonAim(slide, name), right = ax >= 50, text = plainCardText(slide.fields[name] ?? "").trim().split("\n");
    const lines = Math.min(3, text.reduce((sum, line) => sum + Math.max(1, Math.ceil([...line].length / 15)), 0));
    const wide = (line: string) => [...line].reduce((sum, letter) => sum + (letter === " " ? 9 : /[\x21-\x7e]/.test(letter) ? 16 : 31), 0);
    const ovalW = Math.min(480, Math.max(...text.map(wide))) + 140 + 2 * LINE, ovalH = Math.round(lines * 32 * 1.45) + 80 + 2 * LINE;
    const box = Math.max(ovalW, 340), baseX = right ? W - 56 - box / 2 : 56 + box / 2, baseY = H - bottom - ovalH;
    const dx = ax / 100 * W - baseX, dy = Math.min(ay / 100 * H - baseY, -Math.abs(dx) / 2, -40), length = Math.hypot(dx, dy), reach = Math.min(130, Math.max(64, length - 180));
    const tx = Math.round(170 + dx / length * reach), ty = Math.round(200 + dy / length * reach), lean = (tx - 170) * 0.35, bend = Math.round(200 - (200 - ty) * 0.45);
    // How far below the oval's top its edge sits under the tail's root (32 px either side of the middle).
    const drop = Math.min(12, Math.round(ovalH / 2 * (1 - Math.sqrt(Math.max(0, 1 - (32 / (ovalW / 2)) ** 2))))), end = 200 + LINE / 2 + drop;
    return <div style={{ display: "flex", flexDirection: "column-reverse", alignItems: "center" }}>
      <div style={{ display: "flex", maxWidth: 620, background: theme.white, border: `${LINE}px solid ${theme.title}`, borderRadius: "50%", padding: "40px 70px", ...centred }}>{f(name, centred)}</div>
      <svg width={340} height={220} viewBox="0 0 340 220" style={{ marginBottom: -20 }}>
        <path d={`M138 ${end + 6} L138 ${end} Q${Math.round(160 + lean)} ${bend} ${tx} ${ty} Q${Math.round(180 + lean)} ${bend} 202 ${end} L202 ${end + 6} Z`} fill={theme.white} />
        <path d={`M138 ${end} Q${Math.round(160 + lean)} ${bend} ${tx} ${ty} Q${Math.round(180 + lean)} ${bend} 202 ${end}`} fill="none" stroke={theme.title} strokeWidth={LINE} strokeLinejoin="round" /></svg></div>;
  };
  // A battery reading (「2%」) is a phone battery in a white tag on the character it belongs to (sfxAt), pointing down at it. As loose
  // tilted letters it floated apart from the character, and 「폰 배터리가…」 called up no phone (대표 2026-11-09, 프롤로그 21 · 24장).
  // Low is red, the way a phone shows it. Without sfxAt the tag stands where the 효과음 letters stood, with no point.
  const battery = slide.type === "panel" ? toonBattery(slide.fields.sfx) : null;
  const batteryTag = (level: number) => {
    const aimed = /^\d{1,3},\d{1,3}$/.test(slide.fields.sfxAt?.trim() ?? ""), [ax, ay] = toonAim(slide, "sfx"), TW = 330, TH = 120;
    const x = Math.round(Math.min(W - TW - 40, Math.max(40, ax / 100 * W - TW / 2))), y = Math.round(Math.min(H - TH - 320, Math.max(40, ay / 100 * H - TH - 90)));
    const point = Math.round(Math.min(TW - 50, Math.max(50, ax / 100 * W - x))), colour = level <= 20 ? "#E5484D" : theme.blue;
    return <div style={{ display: "flex", flexDirection: "column", position: "absolute", left: x, top: y, width: TW }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: TH, background: theme.white, border: `${LINE + 1}px solid ${theme.title}`, borderRadius: 60 }}>
        <svg width={132} height={64} viewBox="0 0 132 64" style={{ marginRight: 22 }}><rect x={4} y={4} width={112} height={56} rx={13} fill={theme.white} stroke={theme.title} strokeWidth={6} />
          <rect x={118} y={21} width={10} height={22} rx={3} fill={theme.title} /><rect x={14} y={14} width={Math.max(8, Math.round(92 * level / 100))} height={36} rx={6} fill={colour} /></svg>
        <span style={{ display: "flex", fontSize: 64, fontWeight: 600, lineHeight: 1, color: level <= 20 ? colour : theme.title }}>{`${level}%`}</span></div>
      {aimed ? <svg width={TW} height={60} viewBox={`0 0 ${TW} 60`} style={{ marginTop: -LINE - 2 }}>
        <path d={`M${point - 18} 0 L${point} 52 L${point + 18} 0`} fill={theme.white} stroke={theme.title} strokeWidth={LINE} strokeLinejoin="round" /></svg> : null}</div>;
  };
  // 외침 goes in the top band with the 해설 and 속마음, clear of the faces the picture keeps in its middle (it covered them there,
  // 2026-11-02 1화 시안); only when all three are on one panel does it drop below them.
  const think = has("think"), shout = has("shout"), shoutTop = think && has("narration") ? 430 : 40;
  const picture = <>
    {/* eslint-disable-next-line @next/next/no-img-element -- next/og draws plain <img>; next/image does not exist there. */}
    {src ? <img src={src} alt="" width={W} height={H} style={{ ...full, objectFit: "cover" }} />
      : <div style={{ ...full, display: "flex", alignItems: "center", justifyContent: "center", padding: PAD, background: theme.soft, color: theme.sub, fontSize: 28, lineHeight: 1.5, textAlign: "center" }}>
        {slide.photo ? "" : `그림 자리 · ${plainCardText(slide.fields.scene ?? "").trim().slice(0, 90) || "장면을 쓰고 「AI로 그리기」로 그려요"}`}</div>}
  </>;
  if (cardAsIs(draft.format, slide)) return picture;
  return <>
    {picture}
    {slide.type === "toon" ? <div style={{ display: "flex", flexDirection: "column", position: "absolute", left: 64, bottom: 128, maxWidth: 800, background: theme.white, borderRadius: 24, padding: "32px 44px" }}>
      {f("episode", { color: theme.blue, marginBottom: 12 })}{f("title")}</div> : null}
    {has("narration") ? <Hexagon slide={slide} width={think || shout ? 440 : 760} theme={theme}>{f("narration", lettered)}</Hexagon> : null}
    {think ? <div style={row({ top: 40 }, true)}><div style={{ display: "flex", position: "relative", width: 540, height: 330, alignItems: "center", justifyContent: "center" }}>
      <svg width={540} height={330} viewBox="0 0 540 330" style={{ position: "absolute", left: 0, top: 0 }}>
        <path d={SPIKES} stroke={theme.white} strokeWidth={10} strokeLinecap="round" /><path d={SPIKES} stroke={theme.title} strokeWidth={4} strokeLinecap="round" />
        <ellipse cx={270} cy={165} rx={224} ry={130} fill={theme.white} /></svg>
      {f("think", { ...lettered, maxWidth: 330 })}</div></div> : null}
    {shout ? <div style={row({ top: shoutTop }, !think || shoutTop > 40)}><div style={{ display: "flex", position: "relative", width: 500, height: 280, alignItems: "center", justifyContent: "center" }}>
      <svg width={500} height={280} viewBox="0 0 540 300" preserveAspectRatio="none" style={{ position: "absolute", left: 0, top: 0 }}><polygon points={BURST} fill={theme.white} stroke={theme.title} strokeWidth={LINE} strokeLinejoin="round" /></svg>
      {f("shout", { ...lettered, maxWidth: 320, transform: "skewX(-8deg)" })}</div></div> : null}
    {/* No data-card-field: the tilted, stepping letters always reach past their own box, and 6 letters never need cutting. */}
    {battery !== null ? batteryTag(battery) : has("sfx") ? <div style={{ display: "flex", position: "absolute", left: 72, top: 600, transform: "rotate(-10deg)", alignItems: "flex-start" }}>
      {[...plainCardText(slide.fields.sfx ?? "").trim()].slice(0, 8).map((letter, at) => <span key={at} style={{ display: "flex", fontSize: 112, fontWeight: 600, lineHeight: 1, color: theme.title,
        textShadow: EDGE, marginTop: at % 2 ? 46 : 0, marginLeft: at ? -6 : 0, transform: `skewX(-10deg) rotate(${at % 2 ? 6 : -4}deg)` }}>{letter}</span>)}</div> : null}
    {/* Read top to bottom: what is said first sits above its answer (the answer sat on top and was read first, 대표 2026-11-09). */}
    {has("talk") ? <div style={row({ bottom: has("reply") ? 400 : 130 }, toonAim(slide, "talk")[0] >= 50)}>{bubble("talk", has("reply") ? 400 : 130)}</div> : null}
    {has("reply") ? <div style={row({ bottom: 130 }, toonAim(slide, "reply")[0] >= 50)}>{bubble("reply", 130)}</div> : null}
    <div style={row({ bottom: 40 }, true)}><div style={{ display: "flex", alignItems: "center", gap: 14, background: theme.white, borderRadius: 999, padding: "10px 22px", fontSize: 16, color: theme.sub }}>
      <Logo color={theme.title} height={20} /><span>{cardPage(draft, index)}</span></div></div>
  </>;
}

/** Card `index` of `draft` at 1080 × 1350; `photos` maps a photo's path to an address the drawing can load (a signed URL, or a data URL in the PNG). */
interface CardViewProps { draft: CardDraft; index: number; photos?: Record<string, string>; characterSrc?: string; theme?: Theme }
const CARD_RENDERERS = { 1: renderV1 };
export function CardSlideView(props: CardViewProps) {
  return CARD_RENDERERS[props.draft.formatVersion ?? 1](props);
}
function renderV1({ draft, index, photos, characterSrc, theme = CARD_THEME }: CardViewProps) {
  const slide = draft.slides[index];
  if (draft.production?.design?.startsWith("deck-")) return <DeckSlide draft={draft} index={index} photos={photos} />;
  if (draft.format === "list" && draft.production?.design?.startsWith("myin-")) return renderMyin(draft, index, photos, characterSrc);
  if (slide?.scene?.action && draft.format !== "webtoon" && draft.format !== "steps") {
    const plan = slide.scene;
    const spec = slideSpec(draft.format, slide.type);
    const keys = spec?.fields.map(field => field.key).filter(key => key !== "worksheet" && slide.fields[key]?.trim()) ?? [];
    const worksheet = slide.fields.worksheet?.trim();
    const art = slide.photo && photos?.[slide.photo.path];
    const guide = GUIDE_CAST.find(name => name === plan.character);
    const src = art || characterSrc || (guide && "/myin-2d/" + guide + ".png");
    return <div style={{ display: "flex", flexDirection: "column", width: W, height: H, padding: "70px 84px", background: "#191919", color: "#fff", fontFamily: "Pretendard" }}>
      <span style={{ alignSelf: "flex-end", fontSize: 24 }}>{cardPage(draft,index)}</span>
      {keys.map((key, n) => <div data-card-field={key} key={key} style={{ display: "flex", marginTop: n ? 16 : 0, fontWeight: n ? 400 : 600, fontSize: n ? 32 : 64, color: n ? "#fff" : "#93F46C", lineHeight: 1.35, whiteSpace: "pre-wrap", wordBreak: "keep-all" }}>{plainCardText(slide.fields[key])}</div>)}
      <div style={{ display: "flex", flexDirection: "column", marginTop: "auto", background: "#FFFCF5", color: "#26362D", borderRadius: 24, padding: worksheet ? 34 : 0, overflow: "hidden" }}>
        {src && <img alt={plan.character} src={src} width={worksheet ? 145 : 912} height={worksheet ? 90 : 495} style={{ alignSelf: worksheet ? "flex-end" : "center", objectFit: art && !worksheet ? "cover" : "contain" }} />}
        {worksheet?.split(/\n+/).map((line,i) => <div key={i} style={{ display: "flex", fontSize: 29, paddingTop: 16, paddingBottom: 64, borderBottom: "2px solid #A8B6AE" }}>{line}</div>)}
      </div></div>;
  }
  const scene = draft.format === "list" && slide?.scene?.kind === "character" && ["cover", "item", "end"].includes(slide.type) ? slide.scene : undefined;
  const asset = scene && characterAsset(scene.character);
  const editorial = draft.format === "list" && slide?.scene;
  if (editorial) {
    const dark = editorial.dark !== false;
    const ink = dark ? "#F7F7F5" : theme.title;
    const accent = dark ? "#88EF59" : theme.blue;
    const headline = slide.type === "cover" ? "head" : slide.type === "item" ? "title" : "line";
    const body = slide.type === "cover" ? "sub" : slide.type === "end" ? "action" : "body";
    const comparison = editorial.kind === "comparison" && slide.fields.before;
    const worksheet = editorial.kind === "worksheet" && slide.fields.worksheet;
    if ((scene && asset) || comparison || worksheet) return <div style={{ display: "flex", position: "relative", flexDirection: "column", width: W, height: H, padding: "86px 92px", background: dark ? "#181818" : "#F6F6F3", fontFamily: "Pretendard", overflow: "hidden" }}>
      <div style={{ display: "flex", position: "absolute", top: 32, right: 36, borderRadius: 50, background: dark ? "#303030" : "#E6E6E2", color: ink, padding: "8px 20px", fontSize: 27 }}>{cardPage(draft,index)}</div>
      <Field slide={slide} name={headline} tone={{ color: accent, accent }} style={{ fontSize: 76, lineHeight: 1.18, maxHeight: 280, fontWeight: 600, maxWidth: 840 }} />
      {!comparison && !worksheet && <div style={{ display: "flex", flexDirection: "column", marginTop: 40, gap: 12 }}>
        {["before", body].map(name => <Field key={name} slide={slide} name={name} tone={{ color: ink, accent }} style={{ fontSize: 38, lineHeight: 1.48, maxHeight: 240 }} />)}
      </div>}
      {scene && asset && <div style={{ display: "flex", position: "absolute", bottom: 0, ...(scene.side === "left" ? { left: 0 } : { right: 0 }), width: 860, height: 665, alignItems: "flex-end", justifyContent: scene.side === "left" ? "flex-start" : "flex-end" }}>
        <div style={{ display: "flex", position: "absolute", width: 555, height: 555, top: 55, left: scene.side === "right" ? 10 : 220, borderRadius: "50%", background: "#64B6F5" }} />
        {/* eslint-disable-next-line @next/next/no-img-element -- also rendered by next/og */}
        <img alt={scene.character} src={characterSrc || asset} width={scene.size === "small" ? 460 : 660} height={scene.size === "small" ? 460 : 660} />
      </div>}
      {(comparison || worksheet) && <div style={{ display: "flex", flexDirection: "column", marginTop: "auto", background: "#FAFAF7", borderRadius: 26, padding: 52, gap: 42 }}>
        {(comparison ? [["처음 떠오른 말", slide.fields.before], ["다시 적은 행동", slide.fields.body]] : slide.fields.worksheet.split("\n").filter(Boolean).map((line,i) => [String(i+1).padStart(2,"0"),line])).map(([label,value]) => <div key={label} style={{ display: "flex", flexDirection: "column", gap: 15, borderBottom: "2px solid #D7D8D5", paddingBottom: 28 }}><span style={{ color: theme.blue, fontSize: 28 }}>{label}</span><span style={{ color: theme.title, fontSize: 42, lineHeight: 1.35 }}>{plainCardText(value)}</span></div>)}
      </div>}
    </div>;
  }
  const onBlue = ON_BLUE.has(slide?.type ?? "");
  if (slide?.type === "toon" || slide?.type === "panel") return <div style={{ display: "flex", position: "relative", overflow: "hidden", width: W, height: H, background: theme.soft, fontFamily: "Pretendard" }}>
    <ToonSlide draft={draft} slide={slide} index={index} theme={theme} src={slide.photo ? photos?.[slide.photo.path] : undefined} /></div>;
  return <div style={{ display: "flex", flexDirection: "column", position: "relative", boxSizing: "border-box", width: CARD_SIZE.width, height: CARD_SIZE.height, padding: `128px ${PAD}px 160px`,
    background: onBlue ? theme.blue : slide?.type === "summary" ? theme.soft : theme.paper, color: theme.ink, fontFamily: "Pretendard" }}>
    {slide ? <Body draft={draft} slide={slide} index={index} theme={theme} src={slide.photo ? photos?.[slide.photo.path] : undefined} /> : null}
    <div style={{ display: "flex", position: "absolute", left: PAD, right: PAD, bottom: 64, justifyContent: "space-between", alignItems: "center", fontSize: 16, color: onBlue ? theme.white : theme.sub }}>
      <Logo color={onBlue ? theme.white : theme.title} height={28} /><span>{cardPage(draft, index)}</span></div>
  </div>;
}


/** Opt-in MYIN report/character design. Legacy cards retain their original renderer. */
function renderMyin(draft: CardDraft, index: number, photos?: Record<string, string>, characterSrc?: string) {
  const slide = draft.slides[index], f = slide.fields;
  const cover = slide.type === "cover", end = slide.type === "end", worksheet = slide.type === "summary";
  const blue = end || (cover && draft.production?.design === "myin-question");
  const ruled = worksheet && draft.production?.worksheetLayout === "ruled" && f.worksheet?.trim();
  const guide = GUIDE_CAST.find(name => name === slide.scene?.character);
  const worksheetArt = (slide.photo && photos?.[slide.photo.path]) || characterSrc || (guide && "/myin-2d/" + guide + ".png");
  const report = (cover && draft.production?.design === "myin-report") || slide.myinVisual === "report";
  const ink = blue ? "#FFFFFF" : "#1E2430", accent = blue ? "#DCE7FF" : "#2F65D9";
  const src = (name: string) => photos?.["/myin-cards/" + name] ?? "/myin-cards/" + name;
  const label = (text: string) => <div style={{ display: "flex", fontSize: 24, color: accent, fontWeight: 500, marginBottom: 24 }}>{text}</div>;
  const field = (key: string, size: number, weight = 400) => f[key] ? <div data-card-field={key} style={{ display: "flex", flexDirection: "column", fontSize: size, fontWeight: weight, lineHeight: 1.4, color: ink, whiteSpace: "pre-wrap", wordBreak: "keep-all" }}>{plainCardText(f[key]).split("\n").map((line, i) => <span key={i}>{line}</span>)}</div> : null;
  return <div style={{ display: "flex", flexDirection: "column", width: 1080, height: 1350, padding: "76px 96px 56px", fontFamily: "Pretendard", textAlign: "left", letterSpacing: 0, color: ink, background: blue ? "#2F65D9" : cover ? draft.production?.design === "myin-report" ? "#FFFFFF" : "#EEF4FF" : worksheet ? "#FBF7EE" : "#FFFFFF" }}>
    {label(draft.production?.worksheetLayout === "ruled" ? (worksheet ? "MYIN · 나의 기록" : "MYIN · 정보 카드") : cover ? "MYIN · 나를 알아가는 질문" : worksheet ? "SAVE THIS · 경험 기록" : end ? "MYIN · 다음 선택을 위한 자기이해" : `MYIN · 경험에서 찾는 강점`)}
    {field(cover ? "head" : end || worksheet ? "line" : "title", cover ? 72 : 56, 600)}
    {cover && <div style={{ display: "flex", marginTop: 28 }}>{field("sub", 32)}</div>}
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", flex: 1, marginTop: 42, marginBottom: 36 }}>
      {ruled ? <div data-card-field="worksheet" style={{ display: "flex", flexDirection: "column", padding: 36, borderRadius: 22, border: "2px solid #D9DFEA", background: "#FFFFFF" }}>
        {worksheetArt && <img alt={slide.scene?.character || "기록 안내"} src={worksheetArt} width={150} height={114} style={{ alignSelf: "flex-end", objectFit: "contain" }} />}
        {f.worksheet.split("\n").filter(line => line.trim()).map((line, i) => <div key={i} style={{ display: "flex", flexDirection: "column", marginBottom: 14 }}>
          <div style={{ display: "flex", fontSize: 34, color: "#1E2430", lineHeight: 1.4 }}><span style={{ color: "#2F65D9", marginRight: 18 }}>{String(i + 1).padStart(2, "0")}</span><span>{plainCardText(line)}</span></div>
          {/* Two equal writing lines with room for one handwritten line each (about 1.8x the question size). */}
          <div style={{ marginTop: 62, height: 2, background: "#C2CDDE" }} /><div style={{ marginTop: 62, height: 2, background: "#C2CDDE" }} />
        </div>)}
      </div> : slide.photo && photos?.[slide.photo.path] ? <img alt="선택한 이미지" src={photos[slide.photo.path]} width={864} height={580} style={{ objectFit: "contain", alignSelf: "center" }} /> : worksheet ? <div style={{ display: "flex", flexDirection: "column", gap: 40 }}>{(f.worksheet || "").split("\n").map((line, i) => <div key={i} style={{ display: "flex", flexDirection: "column", gap: 42 }}><div style={{ display: "flex", fontSize: 36, fontWeight: 500 }}><span style={{ color: "#2F65D9", marginRight: 24 }}>0{i+1}</span><span>{line}</span></div><div style={{ height: 2, background: "#D9DFEA", width: "100%" }} /></div>)}</div>
        : report ? <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}><div style={{ display: "flex", width: 420, height: 574, overflow: "hidden", border: "1px solid #D9DFEA", borderRadius: 12 }}><img alt="MYIN 공개 보고서 견본" src={src("report-sample.jpg")} width={420} height={614} /></div><span style={{ fontSize: 22, color: "#5B6472", marginTop: 16 }}>MYIN 공식 홈페이지 · 공개 견본</span></div>
        : cover || end ? <img alt="마이인 안내 캐릭터 원본" src={src("character.png")} width={540} height={620} style={{ objectFit: "contain", alignSelf: "center" }} />
        : slide.myinVisual === "observation" ? <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>{label(f.before || "") }<img alt="업무 경험을 살펴보는 설명용 생성 일러스트" src={src("work-observation.png")} width={864} height={480} style={{ objectFit: "contain", alignSelf: "center" }} /></div>
        : <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 36 }}><span style={{ fontSize: 96, fontWeight: 500, color: "#DCE7FF" }}>0{index - 1}</span><div data-card-field="before" style={{ display: "flex", fontSize: 44, fontWeight: 500, lineHeight: 1.4, color: "#2F65D9", wordBreak: "keep-all" }}>{f.before}</div><div style={{ width: 72, height: 4, background: "#2F65D9" }} /></div>}
      {!cover && !end && !worksheet && <div style={{ display: "flex", marginTop: 48 }}>{field("body", 32)}</div>}
      {end && <div style={{ display: "flex", alignSelf: "center", padding: "20px 32px", background: "#FFFFFF", borderRadius: 50, color: "#2F65D9", fontSize: 28 }}>{f.action}</div>}
    </div>
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderTop: `1px solid ${blue ? "#7199EF" : "#D9DFEA"}`, paddingTop: 22 }}><Logo color={ink} height={28} /><span style={{ fontSize: 16 }}>{String(index + 1).padStart(2,"0")} / {String(draft.slides.length).padStart(2,"0")}</span></div>
  </div>;
}
