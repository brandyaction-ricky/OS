// 썸네일 합성 틀: one component draws the thumbnail both on screen (the 기획안 picker, the 제작 editor) and as the final PNG (next/og on the
// server), so what the PD picks and edits is what goes up. Only styles next/og understands (flex, absolute positions, px sizes,
// filter brightness, overflow hidden — checked on its renderer 2026-11-11). The picture's place is worked out in thumbLayout.
import type { CSSProperties, ReactNode } from "react";
import { cleanThumbEdit, THUMB_BASIC, THUMB_COLLAGE, THUMB_PERSON, THUMB_RED, THUMB_SPEC, thumbAccentParts, thumbEndMark, thumbLayout, thumbLookColor, type ThumbCollageLine, type ThumbCopy, type ThumbEdit, type ThumbExtraColor, type ThumbStyle, type ThumbSubject } from "./thumb-style.ts";

const EXTRA_COLOR = (style: ThumbStyle): Record<ThumbExtraColor, { color: string; band?: string; edge?: string }> => ({
  ink: { color: style.title.ink }, accent: { color: style.title.accent }, red: { color: "#D92B2B" }, white: { color: "#FFFFFF", band: style.title.ink },
  // 이름표: dark letters on a white tag with a thin dark edge, so it shows on a light picture too (A_2's name tags).
  tag: { color: "#111316", band: "#FFFFFF", edge: "#111316" },
});

/** collageAssets: the noise tile — its public address on screen, a data URL where next/og draws the PNG. */
export function ThumbFrame({ style, image, card, copy, edit: raw, subject, titleFamily = "Pretendard", collageAssets }: { style: ThumbStyle; image?: string | null; /** The 자료 카드's picture (edit.card says where it lies). */ card?: string | null; copy: ThumbCopy; edit?: ThumbEdit;
  subject?: ThumbSubject | null; titleFamily?: string; collageAssets?: { noise: string } }) {
  const edit = cleanThumbEdit(raw, style);
  const layout = thumbLayout(copy, style, edit, subject), t = style.title;
  const box = layout.photoBox, extraColor = EXTRA_COLOR(style);
  if (layout.collage) return <CollageFrame style={style} image={image} copy={copy} edit={edit} layout={layout} titleFamily={titleFamily} extraColor={extraColor}
    assets={collageAssets ?? { noise: THUMB_COLLAGE.noise.src }} />;
  if (layout.spec) return <SpecFrame style={style} image={image} card={card} copy={copy} edit={edit} layout={layout} titleFamily={titleFamily} extraColor={extraColor} />;
  if (layout.basic) return <BasicFrame style={style} image={image} copy={copy} edit={edit} layout={layout} titleFamily={titleFamily} extraColor={extraColor} />;
  if (layout.person) return <PersonFrame style={style} image={image} edit={edit} layout={layout} titleFamily={titleFamily} extraColor={extraColor} />;
  return (
    <div style={{ width: style.width, height: style.height, display: "flex", position: "relative", overflow: "hidden", background: style.background }}>
      {image ? (
        // The picture never runs behind the title: moved or enlarged, it is cut just above the title's letters.
        <div style={{ position: "absolute", left: 0, top: 0, width: style.width, height: layout.clipBottom, display: "flex", overflow: "hidden" }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- the same element is drawn by next/og, which takes no Image component */}
          <img src={image} alt="" width={box.width} height={box.height}
            style={{ position: "absolute", left: box.left, top: box.top, width: box.width, height: box.height, objectFit: "contain",
              ...(edit.photo ? { filter: `brightness(${edit.photo.brightness})` } : {}) }} />
        </div>
      ) : null}
      <div style={{ position: "absolute", left: t.sidePx, right: t.sidePx, top: layout.titleTop, display: "flex", flexDirection: "column", alignItems: "center" }}>
        {layout.lines.map((line, i) => (
          <div key={i} style={{ display: "flex", fontFamily: titleFamily, fontWeight: t.weight, fontSize: layout.size, lineHeight: t.lineHeight,
            letterSpacing: Math.round(t.tracking * layout.size * 10) / 10, color: t.ink, whiteSpace: "pre" }}>
            {thumbAccentParts(line, copy.accent).map((part, j) => <span key={j} style={{ color: part.accent ? t.accent : t.ink }}>{part.text}</span>)}
          </div>
        ))}
      </div>
      {(edit.extras ?? []).map((extra) => (
        <div key={extra.id} style={{ position: "absolute", left: extra.x, top: extra.y, display: "flex", fontFamily: titleFamily, fontWeight: t.weight, fontSize: extra.size,
          lineHeight: t.lineHeight, letterSpacing: Math.round(t.tracking * extra.size * 10) / 10, whiteSpace: "pre", color: extraColor[extra.color].color,
          ...(extraColor[extra.color].band ? { background: extraColor[extra.color].band, padding: `0 ${Math.round(extra.size * 0.2)}px`, borderRadius: Math.round(extra.size * 0.12) } : {}),
          ...(extraColor[extra.color].edge ? { border: `2px solid ${extraColor[extra.color].edge}` } : {}) }}>
          {extra.text}
        </div>
      ))}
    </div>
  );
}

/** 인물형: photo over the whole frame (mirrored when flip), darker on the left, then the band and the boxes from the bottom-left. */
function PersonFrame({ style, image, edit, layout, titleFamily, extraColor }: { style: ThumbStyle; image?: string | null; edit: ThumbEdit; layout: ReturnType<typeof thumbLayout>;
  titleFamily: string; extraColor: ReturnType<typeof EXTRA_COLOR> }) {
  const P = THUMB_PERSON, box = layout.photoBox, person = layout.person!;
  return (
    <div style={{ width: style.width, height: style.height, display: "flex", position: "relative", overflow: "hidden", background: "#111111" }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- the same element is drawn by next/og, which takes no Image component */}
      {image ? <img src={image} alt="" width={box.width} height={box.height}
        style={{ position: "absolute", left: box.left, top: box.top, width: box.width, height: box.height, objectFit: "cover",
          ...(edit.flip ? { transform: "scaleX(-1)" } : {}), ...(edit.photo ? { filter: `brightness(${edit.photo.brightness})` } : {}) }} /> : null}
      <div style={{ position: "absolute", left: 0, top: 0, width: style.width, height: style.height, display: "flex",
        backgroundImage: "linear-gradient(90deg, rgba(0,0,0,0.67) 0%, rgba(0,0,0,0) 70%)" }} />
      {person.band ? <div style={{ position: "absolute", left: P.sidePx, top: person.band.top, display: "flex", fontFamily: titleFamily, fontWeight: 900,
        fontSize: person.band.size, lineHeight: 1, color: P.text, whiteSpace: "pre", textShadow: "0 0 4px rgba(0,0,0,0.9)" }}>{person.band.text}</div> : null}
      {person.boxes.map((row, i) => (
        <div key={i} style={{ position: "absolute", left: P.sidePx, top: row.top, height: row.height, display: "flex", alignItems: "center", padding: `0 ${P.padX / 2}px`,
          background: row.bg === P.blue && style.channelAccent ? style.channelAccent : row.bg, borderRadius: 12, fontFamily: titleFamily, fontWeight: 900, fontSize: layout.size, lineHeight: 1, color: P.text, whiteSpace: "pre" }}>{row.text}</div>
      ))}
      {(edit.extras ?? []).map((extra) => (
        <div key={extra.id} style={{ position: "absolute", left: extra.x, top: extra.y, display: "flex", fontFamily: titleFamily, fontWeight: 900, fontSize: extra.size,
          lineHeight: style.title.lineHeight, whiteSpace: "pre", color: extraColor[extra.color].color,
          ...(extraColor[extra.color].band ? { background: extraColor[extra.color].band, padding: `0 ${Math.round(extra.size * 0.2)}px`, borderRadius: Math.round(extra.size * 0.12) } : {}),
          ...(extraColor[extra.color].edge ? { border: `2px solid ${extraColor[extra.color].edge}` } : {}) }}>
          {extra.text}
        </div>
      ))}
    </div>
  );
}

/**
 * 콜라주형: the photo over the whole frame → film noise (fading to the bottom) → dark fade → the 속마음 and the two lines, each outlined
 * behind its letters (paint-order stroke — next/og does it for any stroked text, the browser by paintOrder).
 */
function CollageFrame({ style, image, copy, edit, layout, titleFamily, extraColor, assets }: { style: ThumbStyle; image?: string | null; copy: ThumbCopy; edit: ThumbEdit;
  layout: ReturnType<typeof thumbLayout>; titleFamily: string; extraColor: ReturnType<typeof EXTRA_COLOR>; assets: { noise: string } }) {
  const C = THUMB_COLLAGE, box = layout.photoBox, { kicker, sub, main } = layout.collage!;
  // 다듬기 (썸네일 요청 2026-12-01): each line's own weight, tracking and width (scaled from its left edge — next/og reads only 「left center」, not 「0 50%」), the closing mark set apart.
  const tuneOf = (key: ThumbCollageLine) => ({ ...C.lineDefault[key], ...edit.tune?.[key] });
  const line = (key: ThumbCollageLine, size: number, weight: number) => {
    const t = tuneOf(key);
    return { display: "flex", fontFamily: titleFamily, fontSize: size, fontWeight: t.weight ?? weight, lineHeight: C.lineHeight,
      letterSpacing: Math.round((t.tracking ?? C.tracking) * size * 10) / 10, whiteSpace: "pre" as const, WebkitTextStrokeColor: C.stroke, paintOrder: "stroke" as const,
      ...(t.width !== undefined && t.width !== 1 ? { transform: `scaleX(${t.width})`, transformOrigin: "left center" } : {}) };
  };
  const ending = (key: ThumbCollageLine, text: string, render: (body: string) => ReactNode) => {
    const [body, mark] = thumbEndMark(text), gap = tuneOf(key).endGap ?? 0;
    return mark && gap ? <><span>{render(body)}</span><span style={{ marginLeft: gap }}>{mark}</span></> : render(text);
  };
  // 조립 설정 (2026-12-17): each line's colour and the photo's tone, from the channel or this video; nothing set = D안.
  const look = edit.look, colors = look?.colors, cool = look?.tone === "cool";
  const ink = { kicker: thumbLookColor(style, colors?.kicker, C.kicker.color), sub: thumbLookColor(style, colors?.sub, C.sub.color), main: thumbLookColor(style, colors?.main, C.main.color),
    accent: thumbLookColor(style, colors?.accent, style.channelAccent ?? C.main.accent) };
  const filter = [edit.photo ? `brightness(${edit.photo.brightness})` : "", cool ? C.cool.filter : ""].filter(Boolean).join(" ");
  const kickerLine = kicker ? <div style={{ ...line("kicker", kicker.size, C.kicker.weight), color: ink.kicker, WebkitTextStrokeWidth: C.kicker.strokePx, textShadow: C.kicker.shadow,
    ...(kicker.left !== undefined ? { position: "absolute" as const, left: kicker.left, top: kicker.top } : { marginBottom: C.kicker.gap }) }}>{ending("kicker", kicker.text, (t) => t)}</div> : null;
  return (
    <div style={{ width: style.width, height: style.height, display: "flex", position: "relative", overflow: "hidden", background: "#15171C" }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- the same element is drawn by next/og, which takes no Image component */}
      {image ? <img src={image} alt="" width={box.width} height={box.height}
        style={{ position: "absolute", left: box.left, top: box.top, width: box.width, height: box.height, objectFit: "cover", ...(filter ? { filter } : {}) }} /> : null}
      {cool ? <div style={{ position: "absolute", left: 0, top: 0, width: style.width, height: style.height, display: "flex", background: C.cool.veil }} /> : null}
      <div style={{ position: "absolute", left: 0, top: 0, width: style.width, height: style.height, display: "flex", backgroundImage: `url(${assets.noise})`,
        backgroundSize: `${C.noise.tile}px ${C.noise.tile}px`, backgroundRepeat: "repeat", maskImage: C.noise.mask }} />
      <div style={{ position: "absolute", left: 0, top: 0, width: style.width, height: style.height, display: "flex", backgroundImage: C.shade }} />
      {kicker?.left !== undefined ? kickerLine : null}
      {/* the block's left edge and its bottom (y down = lower); the right edge stays open so a big line is never squeezed or wrapped (the layout keeps it inside) */}
      <div style={{ position: "absolute", left: layout.collage!.left ?? C.left, bottom: C.bottom - (edit.block?.y ?? 0), display: "flex", flexDirection: "column", alignItems: "flex-start" }}>
        {kicker?.left === undefined ? kickerLine : null}
        {sub ? <div style={{ ...line("sub", sub.size, C.sub.weight), color: ink.sub, WebkitTextStrokeWidth: C.sub.strokePx, marginBottom: C.gap }}>{ending("sub", sub.text, (t) => t)}</div> : null}
        <div style={{ ...line("main", main.size, C.main.weight), color: ink.main, WebkitTextStrokeWidth: C.main.strokePx }}>
          {ending("main", main.text, (body) => thumbAccentParts(body, copy.accent).map((part, j) => <span key={j} style={{ color: part.accent ? ink.accent : ink.main }}>{part.text}</span>))}
        </div>
      </div>
      {(edit.extras ?? []).map((extra) => (
        <div key={extra.id} style={{ position: "absolute", left: extra.x, top: extra.y, display: "flex", fontFamily: titleFamily, fontWeight: 900, fontSize: extra.size,
          lineHeight: style.title.lineHeight, whiteSpace: "pre", color: extraColor[extra.color].color,
          ...(extraColor[extra.color].band ? { background: extraColor[extra.color].band, padding: `0 ${Math.round(extra.size * 0.2)}px`, borderRadius: Math.round(extra.size * 0.12) } : {}),
          ...(extraColor[extra.color].edge ? { border: `2px solid ${extraColor[extra.color].edge}` } : {}) }}>
          {extra.text}
        </div>
      ))}
    </div>
  );
}

/**
 * 규격형 (정본 2026-12-08): the photo over the whole frame → the dark fade (2줄형) or the white fade (1줄형) → the lines in Paperlogy at the
 * canon's baselines (each line box at line-height 1, its top worked out in thumbLayout) → the 소문구 in 부크크 명조, outlined.
 */
function SpecFrame({ style, image, card, copy, edit, layout, titleFamily, extraColor }: { style: ThumbStyle; image?: string | null; card?: string | null; copy: ThumbCopy; edit: ThumbEdit;
  layout: ReturnType<typeof thumbLayout>; titleFamily: string; extraColor: ReturnType<typeof EXTRA_COLOR> }) {
  const S = THUMB_SPEC, R = THUMB_RED, box = layout.photoBox, { kind, red, kicker, sub, main, label } = layout.spec!, two = kind === "two", dark = two || Boolean(red);
  const line = (size: number, weight: number) => ({ display: "flex", fontFamily: S.font, fontSize: size, fontWeight: weight, lineHeight: 1,
    letterSpacing: Math.round(S.tracking * size * 10) / 10, whiteSpace: "pre" as const });
  return (
    <div style={{ width: style.width, height: style.height, display: "flex", position: "relative", overflow: "hidden", background: dark ? "#0A0C12" : "#FFFFFF" }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- the same element is drawn by next/og, which takes no Image component */}
      {image ? <img src={image} alt="" width={box.width} height={box.height}
        style={{ position: "absolute", left: box.left, top: box.top, width: box.width, height: box.height, objectFit: "cover",
          ...(edit.photo ? { filter: `brightness(${edit.photo.brightness})` } : {}) }} /> : null}
      <div style={{ position: "absolute", left: 0, top: 0, width: style.width, height: style.height, display: "flex", backgroundImage: red ? R.shade : two ? S.shade : S.one.fade }} />
      {red && card && edit.card ? <div style={{ position: "absolute", left: edit.card.x, top: edit.card.y, width: edit.card.w, height: edit.card.h, display: "flex", transform: `rotate(${R.card.turn}deg)`, boxShadow: R.shadow }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- the same element is drawn by next/og, which takes no Image component */}
        <img src={card} alt="" width={edit.card.w} height={edit.card.h} style={{ width: edit.card.w, height: edit.card.h, objectFit: "cover" }} />
      </div> : null}
      {red && label ? <NumberLabel label={label} width={style.width} line={line} /> : null}
      {red ? <RedLines red={red} two={two} sub={sub} main={main} width={style.width} accent={copy.accent} line={line} /> : null}
      {sub && !red ? <div style={{ ...line(sub.size, S.sub.weight), position: "absolute", left: S.left, top: sub.top, color: S.sub.color, textShadow: S.shadow }}>{sub.text}</div> : null}
      {red ? null : two ? <div style={{ ...line(main.size, S.main.weight), position: "absolute", left: S.left, top: main.top, color: S.main.color, textShadow: S.shadow }}>{main.text}</div>
        : <div style={{ position: "absolute", left: 0, top: main.top, width: style.width, display: "flex", justifyContent: "center" }}>
          <div style={{ ...line(main.size, S.main.weight), color: S.one.color }}>
            {thumbAccentParts(main.text, copy.accent).map((part, j) => <span key={j} style={{ color: part.accent ? style.channelAccent ?? S.one.accent : S.one.color }}>{part.text}</span>)}
          </div>
        </div>}
      {kicker ? <div style={{ display: "flex", position: "absolute", top: kicker.top, ...(kicker.left !== undefined ? { left: kicker.left } : { right: S.kicker.right }),
        fontFamily: S.kicker.font, fontSize: kicker.size, fontWeight: S.kicker.weight, lineHeight: 1, letterSpacing: Math.round(S.tracking * kicker.size * 10) / 10, whiteSpace: "pre",
        ...(!red ? { color: S.kicker.color, WebkitTextStrokeWidth: S.kicker.strokePx, WebkitTextStrokeColor: S.kicker.stroke, paintOrder: "stroke" as const, textShadow: S.kicker.shadow }
          : edit.kickerInk === "black" ? { color: R.kicker.black } : { color: R.kicker.color, textShadow: R.kicker.shadow }) }}>{kicker.text}</div> : null}
      {(edit.extras ?? []).map((extra) => (
        <div key={extra.id} style={{ position: "absolute", left: extra.x, top: extra.y, display: "flex", fontFamily: titleFamily, fontWeight: 900, fontSize: extra.size,
          lineHeight: style.title.lineHeight, whiteSpace: "pre", color: extraColor[extra.color].color,
          ...(extraColor[extra.color].band ? { background: extraColor[extra.color].band, padding: `0 ${Math.round(extra.size * 0.2)}px`, borderRadius: Math.round(extra.size * 0.12) } : {}),
          ...(extraColor[extra.color].edge ? { border: `2px solid ${extraColor[extra.color].edge}` } : {}) }}>
          {extra.text}
        </div>
      ))}
    </div>
  );
}

/** 받쳐주는 라벨 (정본 v1.1 E): the front word on the big text's baseline — next/og has no baseline alignment, so it is let down by the difference. */
function NumberLabel({ label, width, line }: { label: { big: string; front?: string; top: number; left?: number; right?: number }; width: number; line: (size: number, weight: number) => CSSProperties }) {
  const L = THUMB_RED.label;
  return <div style={{ position: "absolute", top: label.top, ...(label.right !== undefined ? { right: width - label.right } : { left: label.left }), height: L.height, display: "flex", alignItems: "center", padding: `0 ${L.padX}px`,
    background: THUMB_RED.box.color, border: `${L.border}px solid #FFFFFF`, transform: `rotate(${L.turn}deg)`, boxShadow: THUMB_RED.shadow, color: "#FFFFFF" }}>
    <div style={{ display: "flex", alignItems: "flex-start" }}>
      {label.front ? <div style={{ ...line(L.front.px, L.front.weight), fontFamily: "Pretendard", marginTop: Math.round(THUMB_RED.main.baselineK * (L.big.px - L.front.px)), marginRight: L.gap }}>{label.front}</div> : null}
      <div style={{ ...line(L.big.px, L.big.weight), fontFamily: "Pretendard" }}>{label.big}</div>
    </div>
  </div>;
}

/** 브랜디액션 규격's lines (THUMB_RED; red whatever the channel's 강조색 is): the canon's left edges are the ink's, so each line starts its letters' side gap earlier. */
function RedLines({ red, two, sub, main, width, accent, line }: { red: "box" | "text"; two: boolean; sub: { text: string; top: number; size: number } | null;
  main: { text: string; top: number; size: number }; width: number; accent?: string; line: (size: number, weight: number) => CSSProperties }) {
  const R = THUMB_RED, box = red === "box", left = (ink: number, lsb: number, size: number) => Math.round(ink - lsb * size);
  const mainLine: CSSProperties = { ...line(main.size, R.main.weight), fontFamily: "Pretendard", color: R.main.color };
  return <div style={{ position: "absolute", left: 0, top: 0, width, height: 720, display: "flex" }}>
    {sub ? <div style={{ ...line(sub.size, R.sub.weight), fontFamily: R.sub.font, position: "absolute", left: left(box ? R.box.subLeft : R.text.left, R.sub.lsb, sub.size), top: sub.top, color: R.sub.color, textShadow: R.shadow }}>{sub.text}</div> : null}
    {!two ? <div style={{ position: "absolute", left: 0, top: main.top, width, display: "flex", justifyContent: "center" }}>
      <div style={{ ...mainLine, textShadow: R.shadow }}>
        {thumbAccentParts(main.text, accent).map((part, j) => <span key={j} style={part.accent ? { color: R.text.color, fontWeight: R.text.weight } : { color: R.main.color }}>{part.text}</span>)}
      </div>
    </div> : box ? <div style={{ position: "absolute", left: R.box.left, top: R.bottom - R.box.height, height: R.box.height, padding: `0 ${R.box.pad}px`, display: "flex", alignItems: "center", background: R.box.color }}>
      <div style={mainLine}>{main.text}</div>
    </div> : <div style={{ ...mainLine, position: "absolute", left: left(R.text.left, R.main.lsb, main.size), top: main.top, color: R.text.color, fontWeight: R.text.weight, textShadow: R.shadow }}>{main.text}</div>}
  </div>;
}

/**
 * 베마이형 (2026-12-14, canvas.js A안): the photo → the left darkened twice → the white band and the two lines, each turned about its own
 * centre at its place in the turned group, slanted and narrowed (CSS applies scaleX, then the slant, then the turn — canvas.js's order).
 */
function BasicFrame({ style, image, copy, edit, layout, titleFamily, extraColor }: { style: ThumbStyle; image?: string | null; copy: ThumbCopy; edit: ThumbEdit;
  layout: ReturnType<typeof thumbLayout>; titleFamily: string; extraColor: ReturnType<typeof EXTRA_COLOR> }) {
  const B = THUMB_BASIC, box = layout.photoBox, { band, lines } = layout.basic!, turn = `rotate(${Math.round(B.rotate * 180 / Math.PI * 1000) / 1000}deg)`;
  return (
    <div style={{ width: style.width, height: style.height, display: "flex", position: "relative", overflow: "hidden", background: B.bg }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- the same element is drawn by next/og, which takes no Image component */}
      {image ? <img src={image} alt="" width={box.width} height={box.height}
        style={{ position: "absolute", left: box.left, top: box.top, width: box.width, height: box.height, objectFit: "cover",
          ...(edit.photo ? { filter: `brightness(${edit.photo.brightness})` } : {}) }} /> : null}
      {B.shades.map((shade) => <div key={shade} style={{ position: "absolute", left: 0, top: 0, width: style.width, height: style.height, display: "flex", backgroundImage: shade }} />)}
      <div style={{ position: "absolute", left: band.left, top: band.top, width: band.width, height: band.height, display: "flex", background: B.white, transform: turn }} />
      {lines.map((line) => (
        <div key={line.onBand ? "top" : "bottom"} style={{ position: "absolute", left: line.cx - style.width / 2, top: line.top, width: style.width, height: line.size, display: "flex",
          justifyContent: "center", fontFamily: titleFamily, fontWeight: 900, fontSize: line.size, lineHeight: 1, letterSpacing: Math.round(-3.2 * line.size) / 100,
          whiteSpace: "pre", transform: `${turn} skewX(${Math.round(-Math.atan(line.skew) * 180 / Math.PI * 1000) / 1000}deg) scaleX(${line.scaleX})`, paintOrder: "stroke" }}>
          {thumbAccentParts(line.text, copy.accent).map((part, j) => {
            const color = !part.accent ? (line.onBand ? B.ink : B.white) : line.onBand ? B.redOnBand : style.channelAccent ?? B.red;
            // the outline (behind the letters) less the thickening, which canvas.js paints over it in the letter's colour
            return <span key={j} style={{ color, WebkitTextStrokeWidth: line.outline ? line.outline - line.fatten : line.fatten, WebkitTextStrokeColor: line.outline ? B.ink : color }}>{part.text}</span>;
          })}
        </div>
      ))}
      {(edit.extras ?? []).map((extra) => (
        <div key={extra.id} style={{ position: "absolute", left: extra.x, top: extra.y, display: "flex", fontFamily: titleFamily, fontWeight: 900, fontSize: extra.size,
          lineHeight: style.title.lineHeight, whiteSpace: "pre", color: extraColor[extra.color].color,
          ...(extraColor[extra.color].band ? { background: extraColor[extra.color].band, padding: `0 ${Math.round(extra.size * 0.2)}px`, borderRadius: Math.round(extra.size * 0.12) } : {}),
          ...(extraColor[extra.color].edge ? { border: `2px solid ${extraColor[extra.color].edge}` } : {}) }}>
          {extra.text}
        </div>
      ))}
    </div>
  );
}
