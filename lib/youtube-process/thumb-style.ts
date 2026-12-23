// 썸네일 스타일 (롱폼 애니메이션 썸네일 자동 제작 요청, 2026-11-09): the look of a format's thumbnails kept apart from the feature, so
// another format later only needs a new style. The composite, its checks and the image prompts all read these numbers.
import type { YpKind } from "./project.ts";

export type ThumbTool = "flow" | "chatgpt";
/** The frames a candidate can be set in besides the 기본형: 인물형 (2026-11-24), 콜라주형 (2026-11-28), 규격형 (정본, 2026-12-08), 베마이형 (2026-12-14)
 *  and the 브랜디액션 글자 규격 (정본 v1.1 2026-12-23): 레드 박스형 (A) and 레드 글자형 (D). */
export const THUMB_FRAMES = ["person", "collage", "spec", "basic", "redbox", "redtext"] as const;
export type ThumbFrameKind = typeof THUMB_FRAMES[number];
export const isRedFrame = (frame?: string | null): frame is "redbox" | "redtext" => frame === "redbox" || frame === "redtext";
/** The frames set by a 글자 규격 정본: a 윗줄, an 아랫줄 (or one line) and the 소문구, each at the canon's size and place. */
export const isSpecFrame = (frame?: string | null) => frame === "spec" || isRedFrame(frame);
export interface ThumbStyle {
  id: string; name: string; kinds: readonly YpKind[];
  width: number; height: number; background: string;
  /** The title block from the bottom: Pretendard at this weight and tracking, ink with one accent, ≤ maxChars a line, ≤ maxLines. */
  /** The channel card's accent (withChannelAccent), used by every frame in place of its own. */
  channelAccent?: string;
  title: { weight: number; tracking: number; lineHeight: number; ink: string; accent: string; maxChars: number; maxLines: number;
    minPx: number; maxPx: number; sidePx: number; bottomPx: number };
  /** The subject sits centred above the title, filling this share of that height. */
  subject: { minShare: number; maxShare: number; topPx: number };
  /** A phone feed shows the thumbnail this wide (CSS px); the title must read at least minTextPx there. */
  phone: { widthPx: number; minTextPx: number };
  /** Said to the AI that makes the picture (no text in it — the OS sets the title). */
  prompt: Record<ThumbTool, string>;
  rules: string[];
}

export const THUMB_STYLES: Record<string, ThumbStyle> = {
  anim: {
    id: "anim", name: "롱폼 애니메이션", kinds: ["anim"],
    width: 1280, height: 720, background: "#FFFFFF",
    title: { weight: 900, tracking: -0.065, lineHeight: 1.08, ink: "#1E1D1D", accent: "#212CB0", maxChars: 12, maxLines: 2, minPx: 120, maxPx: 170, sidePx: 64, bottomPx: 50 },
    subject: { minShare: 0.55, maxShare: 1, topPx: 24 },
    phone: { widthPx: 320, minTextPx: 30 },
    prompt: {
      flow: "Photorealistic, shot on a Samsung Galaxy phone, one Korean subject centred on a pure white background, soft even light, full colour, no text, no logos, no frame, no sparkle marks, 16:9.",
      chatgpt: "실사 사진, 갤럭시로 찍은 느낌, 한국인 피사체 하나를 순백 바탕 가운데에, 고르고 부드러운 빛, 전체 컬러(흑백·부분 흑백 금지), 글자·로고·테두리·반짝이(✦) 없이, 3:2.",
    },
    rules: [
      "바탕 순백, 위에 피사체 하나(가운데), 아래에 제목. 사람이 나오면 타겟 본인, 킬포인트 소품 1~2개.",
      "실사 · 전체 컬러(흑백 · 부분 흑백 금지). 실존 인물을 AI로 만들지 않고 회사 로고를 넣지 않아요.",
      "그림에는 글자를 넣지 않아요 — 제목은 OS가 Pretendard 900으로 얹어요.",
      "파랑 장치는 하나까지, 강조 박스 · 외곽선 · 기울임 없음.",
    ],
  },
};

export const thumbStyleFor = (kind?: YpKind | null) => Object.values(THUMB_STYLES).find((style) => kind && style.kinds.includes(kind)) ?? null;

export interface ThumbCopy { text: string; accent?: string }
/** 채널별 썸네일 강조색 (대표 2026-12-14): the channel card's colour in place of each frame's accent; empty = the frame's own. */
export const withChannelAccent = (style: ThumbStyle, accent?: string | null): ThumbStyle =>
  accent && /^#[0-9A-Fa-f]{6}$/.test(accent) ? { ...style, channelAccent: accent, title: { ...style.title, accent } } : style;
/**
 * 제작 「최종 썸네일」 상세 수정 (요청 P2): what the PD changed on a picked thumbnail. The frame draws it the same on screen and in the PNG.
 * size: the title size within the style's range (the blue accent stays a 글자색 only — 형광펜 · 밑줄 dropped by the owner 2026-11-11).
 * photo: the picture moved (px on the 1280×720 frame), scaled and brightened. extras: lines added anywhere on the frame.
 */
export interface ThumbEdit {
  /** 인물형 (마이인 가이드, 대표 확정 2026-11-24): the photo fills the frame, the copy sits in a blue and a black box on its left. */
  /** 콜라주형 (대표 2026-11-28, 2026-12-06 기준 D안): the worried person's photo, film noise, the 속마음 by the head and two lines bottom-left. */
  frame?: ThumbFrameKind;
  /** The photo mirrored, so the person stands on the right of the boxes. */
  flip?: boolean;
  size?: number;
  photo?: { scale: number; x: number; y: number; brightness: number };
  extras?: ThumbExtra[];
  /** 콜라주형 (썸네일 요청 2026-12-01): the thin and the heavy line moved together (px) and scaled. */
  block?: { x: number; y: number; scale: number };
  /** 콜라주형: the 속마음 한마디 on its own spot (left · top px), e.g. beside the person's head — the AI's pick, or moved in 다듬기. */
  kickerAt?: { x: number; y: number };
  /** 브랜디액션 규격 C: black letters without a shadow, where the photo behind the 소문구 is bright. */
  kickerInk?: "black";
  /** 브랜디액션 규격 E 받쳐주는 라벨. */
  label?: ThumbNumberLabel;
  /** 브랜디액션 규격: a screen of an article or a post the PD put on the photo. */
  card?: ThumbCard;
  /** 콜라주형: each line's own size, weight, tracking, width and the gap before its closing mark. */
  tune?: Partial<Record<ThumbCollageLine, ThumbLineTune>>;
  /** 콜라주형 조립 설정: the channel's (채널 카드) or this video's (「이 편만 바꾸기」 · 다듬기). */
  look?: ThumbLook;
}
/** 받쳐주는 라벨 (정본 v1.1 E): the number that says why to watch. source = where the number comes from (never drawn); x · y (px, its top-left) once moved. */
export interface ThumbNumberLabel { big: string; front?: string; source?: string; x?: number; y?: number }
/** image: its path in the media bucket; its place and size on the frame (px, before the tilt). */
export interface ThumbCard { image: string; x: number; y: number; w: number; h: number }
export type ThumbCollageLine = "kicker" | "sub" | "main";
export interface ThumbLineTune { size?: number; weight?: ThumbWeight; tracking?: number; width?: number; endGap?: number }
/**
 * 조립 설정 (대표 2026-12-17 2안: 「썸네일은 너무 유동적이라서 하나의 틀로 고정하지 말고, 유도리 있게」): the 콜라주형 set per channel and
 * per video — what the AI's picture shows, where the 속마음 goes, each line's colour, the photo's tone and a letter limit per line.
 * Nothing set = D안 exactly.
 */
export interface ThumbLook {
  /** 그림 — only the AI's picture changes: back = 실사 뒷모습 (D안), face = 얼굴이 보이는 가상 인물 (대표 2026-12-17: never the channel's own
   * presenter), none = 사람 없이 장면만, hands = 물건 · 손만. */
  picture?: ThumbLookPicture;
  /** 속마음 자리: spot = the AI's spot (D안; none given = above), above = right above the two lines, corner = 오른쪽 위 혼잣말. */
  kicker?: ThumbLookKicker;
  colors?: Partial<Record<ThumbCollageLine | "accent", ThumbLookColor>>;
  /** cool = 색을 뺀 차가운 푸른 회색 톤 (베이직한 생각 채널 정본 4절). */
  tone?: "cool";
  /** 한 줄 글자 수 한도 (공백 포함); unset = only the frame's width counts. */
  maxChars?: number;
}
export const THUMB_LOOK_PICTURES = { back: "실사 뒷모습", face: "얼굴 보이는 사람 (가상 인물)", none: "사람 없이 장면만", hands: "물건 · 손만" } as const;
export type ThumbLookPicture = keyof typeof THUMB_LOOK_PICTURES;
export const THUMB_LOOK_KICKERS = { spot: "AI가 고른 자리(머리 옆 · 물건 위)", above: "두 줄 바로 위", corner: "오른쪽 위 혼잣말" } as const;
export type ThumbLookKicker = keyof typeof THUMB_LOOK_KICKERS;
export const THUMB_LOOK_COLORS = { white: "흰색", yellow: "노랑(강조색)", red: "빨강" } as const;
export type ThumbLookColor = keyof typeof THUMB_LOOK_COLORS;
/** A line's colour: its look colour (노랑 = the channel's accent, as the 강조 어절), else the frame's own. */
export const thumbLookColor = (style: ThumbStyle, color: ThumbLookColor | undefined, fallback: string) =>
  color === "white" ? "#FFFFFF" : color === "yellow" ? style.channelAccent ?? THUMB_COLLAGE.main.accent : color === "red" ? "#FF4B4B" : fallback;
/** The weights the PNG renderer has fonts for (lib/cardnews/fonts): the screen shows only these, so both match. */
export const THUMB_WEIGHTS = { 300: "가늘게", 400: "보통", 500: "중간", 600: "약간 굵게", 900: "아주 굵게" } as const;
export type ThumbWeight = 300 | 400 | 500 | 600 | 900;
export const THUMB_TUNE_LIMITS = { size: [24, 240], tracking: [-0.12, 0.08], width: [0.7, 1.1], endGap: [-30, 60], scale: [0.7, 1.5], move: [-1280, 1280] } as const;
/** A line's closing marks (?, !, ., …, ~), so the gap before them can be set on its own (「람」과 「?」가 붙어 보였다). */
export const thumbEndMark = (line: string): [string, string] => { const m = line.match(/[?!.…~]+$/); return m ? [line.slice(0, m.index), m[0]] : [line, ""]; };
export interface ThumbExtra { id: string; text: string; color: ThumbExtraColor; size: number; x: number; y: number }
export const THUMB_EXTRA_COLORS = { ink: "잉크", accent: "파랑", red: "빨강", white: "흰 글자", tag: "이름표" } as const;
export type ThumbExtraColor = keyof typeof THUMB_EXTRA_COLORS;
/** 콜라주형 이름표 (대표 2026-11-29, 참고 그림 A_2처럼): a small white tag the AI puts beside a thing in its picture, at x · y % of the frame. */
export interface ThumbLabel { text: string; x: number; y: number }
export const THUMB_PHOTO_LIMITS = { scale: [0.5, 1.6], x: [-640, 640], y: [-360, 360], brightness: [0.6, 1.4] } as const;
/**
 * Where the subject is in the picture (px): the box around everything that is not the white background, and the picture's size.
 * The AI measures it when it hands the picture in; the frame then puts the subject big above the title, as the local tool did.
 */
export interface ThumbSubject { box: [number, number, number, number]; size: [number, number] }
export interface ThumbBox { left: number; top: number; width: number; height: number }
/** photoBox: where the picture goes (objectFit contain inside it); clipBottom: the picture is cut there, just above the title's letters. */
export interface ThumbLayout { lines: string[]; size: number; titleTop: number; subjectBox: { top: number; height: number }; photoBox: ThumbBox; clipBottom: number; checks: ThumbCheck[];
  person?: { band: { text: string; top: number; size: number } | null; boxes: { text: string; top: number; height: number; bg: string }[] };
  /** left: where the two lines start when moved (px); a kicker with its own left sits apart from them. */
  collage?: { kicker: { text: string; top: number; size: number; left?: number } | null; sub: { text: string; top: number; size: number } | null; main: { text: string; top: number; size: number };
    left?: number };
  /** 규격형: one line (밝은 사진) or two (어두운 사진) with the 소문구 above; tops are the line boxes' tops (px), kicker.left absent = right-aligned. */
  spec?: { kind: "one" | "two"; /** 브랜디액션 규격: the 아랫줄 in a red box, or in red letters. */ red?: "box" | "text"; label?: { big: string; front?: string; top: number; left?: number; /** Its right edge, once a card is up. */ right?: number } | null; kicker: { text: string; top: number; size: number; left?: number } | null; sub: { text: string; top: number; size: number } | null;
    main: { text: string; top: number; size: number } };
  /** 베마이형: the white band and the two lines, each a box whose centre sits at (cx, cy) and is turned, slanted and narrowed there. */
  basic?: { band: ThumbBox; lines: { text: string; size: number; top: number; cx: number; scaleX: number; skew: number; outline: number; fatten: number; onBand: boolean }[] } }
export interface ThumbCheck { id: "bottom" | "phone" | "lines" | "chars" | "limit" | "extras" | "inside" | "label"; ok: boolean; text: string }

/** Glyph width in em (Pretendard Black): Hangul and wide symbols ≈ 1, Latin and digits narrower, spaces a third. */
const glyph = (ch: string) => /\s/.test(ch) ? 0.3 : /[가-힣ㄱ-ㅎㅏ-ㅣ一-龥]/.test(ch) ? 1 : /[A-Z0-9%?!]/.test(ch) ? 0.66 : 0.56;
export const thumbLineEm = (line: string, tracking: number) => [...line].reduce((sum, ch) => sum + glyph(ch) + tracking, 0);

/** The copy in at most maxLines lines: the writer's own line break, else the space nearest the middle when it is longer than maxChars. */
export function thumbLines(text: string, style: ThumbStyle) {
  const clean = text.replace(/\r/g, "").trim();
  const given = clean.split("\n").map((line) => line.trim()).filter(Boolean);
  if (given.length > 1 || [...clean].length <= style.title.maxChars) return given.slice(0, style.title.maxLines);
  const spaces = [...clean.matchAll(/\s+/g)].map((m) => m.index!);
  if (!spaces.length) return [clean];
  const middle = clean.length / 2, cut = spaces.reduce((best, at) => Math.abs(at - middle) < Math.abs(best - middle) ? at : best, spaces[0]);
  return [clean.slice(0, cut).trim(), clean.slice(cut).trim()].filter(Boolean);
}

/**
 * 인물형 틀 (마이인 유튜브 스타일 가이드, 대표가 1·2·3편으로 확정 2026-11-24): the situation photo over the whole frame (darker on the
 * left), the copy's lines from the bottom-left — a small band (when there are three lines), a blue box, a black box — white Pretendard.
 * Measured on the local tool: 72 px letters in boxes 34 px taller, 48 px wider, the black box ending 114 px above the bottom.
 */
export const THUMB_PERSON = { blue: "#315FFA", black: "#000000", text: "#FFFFFF", sidePx: 64, bottomPx: 114, minPx: 56, maxPx: 84, padX: 48, padY: 34, gap: 4,
  band: { size: 34, gap: 26 }, maxLines: 3, phoneMinPx: 16, maxChars: 14,
  prompt: {
    flow: "Documentary photo, natural light, candid, 35mm, full colour, the person on the right third of the frame, the left half calm and uncluttered, face turned to the side or partly away (no straight-on close-up), no text, no logos, no frame, 16:9.",
    chatgpt: "다큐 사진, 자연광, 꾸미지 않은 순간, 35mm, 전체 컬러, 사람은 화면 오른쪽 3분의 1에, 왼쪽 절반은 차분하고 비어 있게, 얼굴은 옆이나 반쯤 돌린 구도(정면 클로즈업 금지), 글자 · 로고 · 테두리 없이, 3:2.",
  } satisfies Record<ThumbTool, string>,
  rules: [
    "타겟 본인이 그 고민을 하는 실제 순간(장소 · 행동 · 표정) 한 장. 사람은 오른쪽, 왼쪽은 글자 박스 자리라 비워 둬요.",
    "실사 · 전체 컬러. 실존 인물을 AI로 만들지 않고 대표 얼굴 · 회사 로고 · 괄호 꼬리표를 넣지 않아요.",
    "그림에는 글자를 넣지 않아요 — 작은 띠 · 파랑 박스(#315FFA) · 검정 박스는 OS가 Pretendard 900 흰 글자로 얹어요.",
  ],
} as const;

/**
 * 콜라주형 틀, 2026-12-06 기준 (대표: 직무 선택 편 D안 「직무 고민하느라 / 공고만 보는 사람?」이 최신 기준). The AI's photo of the worried
 * person seen from behind with the thing they worry over (no OS silhouette any more — the person is in the photo), the shared film noise
 * (fading to the bottom), a dark fade under the copy, and the copy set by role (썸네일 요청 2026-12-01): the 속마음 in quotes, white, at the
 * spot the AI picks beside the head or over the thing it is about; the thin and the heavy line bottom-left, one yellow word, outlined.
 * Sizes are D안's (thin 106 px, heavy 163 px at 90 % width, 51 px from the left, 74 px from the bottom, 속마음 SemiBold 53 px).
 */
export const THUMB_COLLAGE = {
  left: 51, right: 60, bottom: 65, lineHeight: 1.03, tracking: -0.052, gap: -1, stroke: "#111316",
  // Pretendard's Hangul is 0.86 em wide (measured 2026-11-28) where thumbLineEm counts 1: lines are read at 0.9 of that, so a copy that
  // fits on the frame is not refused and the size reaches the canon's 120–132 px.
  widthK: 0.9,
  sub: { weight: 300, minPx: 72, maxPx: 106, color: "#F8F8F5", strokePx: 3 },
  main: { weight: 900, minPx: 104, maxPx: 163, color: "#FFFDF7", accent: "#F9FF98", strokePx: 5 },
  // 속마음: white SemiBold with a soft dark shadow (D안), on its own spot (kicker) or, without one, right above the two lines.
  kicker: { weight: 600, minPx: 36, maxPx: 53, color: "#FFFFFF", strokePx: 2, gap: 4, shadow: "0 2px 10px rgba(0,0,0,0.85)", cornerTop: 44 },
  // 조립 설정 「차가운 회색 톤」: the photo's colour taken down and a blue-grey veil over it (no blend modes — next/og has none).
  cool: { filter: "saturate(0.18) contrast(1.06)", veil: "rgba(56,76,100,0.28)" },
  /** Each line's look before 다듬기 changes it: D안's heavy line is 90 % wide with a 6 px gap before 「?」 (「람」과 「?」가 붙어 보였다). */
  lineDefault: { kicker: {}, sub: {}, main: { width: 0.91, endGap: 14 } } as Record<ThumbCollageLine, ThumbLineTune>,
  // The AI's 속마음 spot is kept in the top 55 % (the copy's dark zone starts below) and 24 px inside the frame.
  kickerSpot: { maxTop: 0.55, pad: 24 },
  // 이름표: kept in the top 58 % (the copy's dark zone starts below) and inside the frame.
  label: { px: 36, maxTop: 0.58 },
  phoneMinPx: 26, maxLines: 3,
  shade: "linear-gradient(180deg, rgba(11,12,16,0) 44%, rgba(11,12,16,0.05) 52%, rgba(11,12,16,0.41) 62%, rgba(9,10,14,0.79) 82%, rgba(8,10,16,0.93) 100%)",
  // soft-light 94 % in the canon: the tile is that noise baked into black and white specks, so screen and PNG (no blend modes) match.
  noise: { src: "/thumb-collage/noise.png", tile: 256, mask: "linear-gradient(180deg, #000 0%, #000 62%, rgba(0,0,0,0.73) 80%, rgba(0,0,0,0.33) 100%)" },
  /** The common block: said before the scene the AI writes for this video (Korean works on Flow too). */
  prompt: "첨부된 참고 그림은 구도 · 빛 · 질감 참고용이다. 참고 그림 위의 큰 문구는 옮기지 않는다. 가로 16:9 유튜브 썸네일 배경이 될 실제 사진 한 장. 어두운 방에서 고민하는 한국인 한 사람을 뒤나 비스듬한 뒤에서 본다 — 얼굴은 보이지 않고, 뒤통수 · 어깨 · 머리를 짚은 손이 화면 오른쪽 3분의 1에 크게 들어온다. 그 사람이 보고 있는 고민의 물건(아래 장면 문단의 것)이 화면 왼쪽과 가운데 위쪽을 넓게 차지하고, 그 물건의 빛이 장면을 밝힌다. 색은 어두운 차콜과 차가운 청회색 빛, 물건은 밝고 또렷하게. 사람 머리 왼쪽 위에는 짧은 한 줄이 올라갈 빈 자리를 둔다. 화면 아래 37%는 나중에 큰 흰색 · 노란색 한글 두 줄이 올라가므로 책상 · 어두운 앞쪽으로 자연스럽게 어둡게 하고, 검정 띠 · 액자 · 카드는 그리지 않는다. 정면 얼굴, 실존 인물 · 이 채널 출연자, 회사 로고, 유튜브 아이콘, 화살표 그래픽, 워터마크 없이. 화면 속 글자는 장면을 말해 주는 UI 낱말 한두 개(예: 「채용공고」 제목, 「지원하기」 버튼)만 또렷하고 맞춤법에 맞게, 나머지 글자는 회색 줄로 흐리게. 작은 썸네일에서도 사람과 물건이 한눈에 읽혀야 한다.",
  rules: [
    "그림 = 고민하는 사람의 뒷모습(얼굴 없이, 오른쪽 3분의 1) + 그 사람이 보고 있는 고민의 물건(왼쪽 · 가운데 위, 크고 또렷하게)이 함께 보이는 실제 장면 한 장.",
    "실사 · 전체 컬러. 정면 얼굴 · 실존 인물 · 이 채널 출연자 · 회사 로고 · 화살표 없이. 화면 속 글자는 장면을 말하는 UI 낱말 한두 개만, 또렷하고 맞춤법에 맞게.",
    "화면 아래 37%는 어둡게 이어지게(검정 띠 · 액자 · 카드 없이). 문구는 OS가 역할별 자리에 얹어요 — 속마음(작은따옴표 · 흰 글자)은 머리 옆이나 그 사람이 보는 물건 위 kicker 자리에, 두 줄(가는 첫 줄 · 굵은 둘째 줄, 노랑 한 어절)은 왼쪽 아래에 크게.",
    "필름 노이즈는 OS가 얹어요. 사람이 사진 안에 있으니 실루엣은 얹지 않아요.",
  ],
} as const;
/**
 * 콜라주형 조립 설정 (대표 2026-12-17 2안) in the card's words: who is in the picture, where the 속마음 goes and each line's colour. No look
 * (or 실사 뒷모습 · AI 자리 · 틀 색) = the D안 card word for word; the common block the AI pastes into its image tool changes with the picture.
 */
const COLOR_WORD = { white: "흰", yellow: "노랑", red: "빨강" } as const;
const BACK_WHO = "어두운 방에서 고민하는 한국인 한 사람을 뒤나 비스듬한 뒤에서 본다 — 얼굴은 보이지 않고, 뒤통수 · 어깨 · 머리를 짚은 손이 화면 오른쪽 3분의 1에 크게 들어온다. 그 사람이 보고 있는 고민의 물건(아래 장면 문단의 것)이 화면 왼쪽과 가운데 위쪽을 넓게 차지하고, 그 물건의 빛이 장면을 밝힌다.";
const BACK_SPOT = "사람 머리 왼쪽 위에는 짧은 한 줄이 올라갈 빈 자리를 둔다.";
export function collageLook(look?: ThumbLook) {
  // person = D안's own words; head = someone whose head is in the picture (the 속마음 can sit beside it).
  const C = THUMB_COLLAGE, picture = look?.picture ?? "back", place = look?.kicker ?? "spot", person = picture === "back", head = person || picture === "face";
  const thing = "고민의 물건(예: 직무 고민 → 모니터 속 채용공고 목록과 「지원하기」 버튼, 퇴사 고민 → 사직서 파일이 열린 노트북)";
  const who = { back: BACK_WHO,
    face: "어두운 방에서 고민하는 한국인 한 사람이 화면 오른쪽 3분의 1에 가슴 위까지 크게 들어오고, 얼굴이 비스듬히 보여 이 영상의 고민에 맞는 표정(지침 · 망설임 · 막막함)이 읽힌다. 이 사람은 실존 인물 · 유명인 · 이 채널 출연자를 닮지 않은, 새로 만든 평범한 20~30대 얼굴이다 — 첨부된 참고 그림 속 인물의 얼굴은 따라 그리지 않는다. 그 사람이 보고 있는 고민의 물건(아래 장면 문단의 것)이 화면 왼쪽과 가운데 위쪽을 넓게 차지하고, 그 물건의 빛이 장면을 밝힌다.",
    none: "사람은 넣지 않는다 — 얼굴 · 손 · 팔 · 사람 그림자도 없이. 이 영상의 고민이 담긴 물건과 공간(아래 장면 문단의 것)이 화면 위쪽과 오른쪽을 넓게 차지하고, 그 물건의 빛이 장면을 밝힌다.",
    hands: "얼굴과 몸은 넣지 않고, 그 고민을 하는 사람의 손만 화면 가장자리에서 들어와 물건을 쥐거나 누른다. 그 손이 다루는 고민의 물건(아래 장면 문단의 것)이 화면 위쪽과 오른쪽을 넓게 차지하고, 그 물건의 빛이 장면을 밝힌다." }[picture];
  const spot = place === "above" ? "" : place === "corner" ? "화면 오른쪽 위에는 짧은 한 줄이 올라갈 빈 자리를 둔다." : head ? BACK_SPOT : "그 물건 바로 위에는 짧은 한 줄이 올라갈 빈 자리를 둔다.";
  const prompt = C.prompt.replace(BACK_WHO, who).replace(` ${BACK_SPOT}`, spot ? ` ${spot}` : "").replace("정면 얼굴, 실존 인물 · 이 채널 출연자", person ? "정면 얼굴, 실존 인물 · 이 채널 출연자" : head ? "실존 인물 · 유명인 · 이 채널 출연자를 닮은 얼굴" : "사람 얼굴, 실존 인물 · 이 채널 출연자")
    .replace("사람과 물건이 한눈에", head ? "사람과 물건이 한눈에" : "물건이 한눈에");
  const word = (key: "kicker" | "sub" | "main", fallback: string) => look?.colors?.[key] ? COLOR_WORD[look.colors[key]!] : fallback;
  const accent = look?.colors?.accent ? { white: "흰색", yellow: "노랑", red: "빨강" }[look.colors.accent] : "노랑";
  const where = place === "above" ? "두 줄 바로 위" : place === "corner" ? "오른쪽 위" : head ? "머리 옆" : "그 물건 위";
  return {
    prompt, spot: place === "spot", head, accent,
    basis: person ? null : `기준(채널 조립 설정): ${picture === "face" ? "고민하는 사람(새로 만든 얼굴)의 표정과 그 사람이 보는 고민의 물건이" : picture === "none" ? "사람 없이 그 고민의 물건과 공간이" : "얼굴 없이 손과 그 손이 다루는 고민의 물건이"} 화면을 채우고, 문구가 왼쪽 아래에 크게 얹힌 썸네일입니다. 아래 예시 문구는 말투 참고로만 봅니다.`,
    scene: person ? null : picture === "face"
      ? `장면: 타겟 본인이 이 영상의 고민을 하는 순간 하나 — 사람은 화면 오른쪽 3분의 1에 가슴 위까지, 얼굴이 비스듬히 보이고 표정(지침 · 망설임 · 막막함)이 읽히게 합니다. 실존 인물 · 유명인 · 이 채널 출연자를 닮지 않은 새 얼굴이고, 참고 그림 속 얼굴은 따라 그리지 않습니다. 그 사람이 보고 있는 ${thing}은 화면 왼쪽 · 가운데 위에 크고 또렷하게 둡니다. 후보끼리, 그리고 already와 장소 · 물건 · 얼굴이 겹치지 않게 합니다.`
      : picture === "none"
      ? `장면: 사람 없이 이 영상의 고민이 담긴 물건과 공간 하나 — ${thing}을 화면 위쪽 · 오른쪽에 크고 또렷하게 둡니다. 사람 · 손 · 사람 그림자는 넣지 않습니다. 후보끼리, 그리고 already와 장소 · 물건이 겹치지 않게 합니다.`
      : `장면: 그 고민을 하는 사람의 손만 화면 가장자리에서 들어와 ${thing}을 다루는 순간 하나 — 얼굴 · 몸은 넣지 않습니다. 물건은 화면 위쪽 · 오른쪽에 크고 또렷하게 둡니다. 후보끼리, 그리고 already와 장소 · 물건이 겹치지 않게 합니다.`,
    kicker: `OS가 ${word("kicker", "흰")} 글자로 ${where}에 얹어요.`, sub: `가는 ${word("sub", "흰")} 글자`, main: `굵은 ${word("main", "흰")} 글자`,
    limit: look?.maxChars ? `   한 줄 글자 한도(이 채널): 첫 줄 · 둘째 줄은 공백 포함 ${look.maxChars}자까지입니다. 넘으면 OS가 받지 않아요.\n` : "",
    rule: person ? C.rules[0] : picture === "face" ? "그림 = 고민하는 사람(새로 만든 얼굴, 표정이 보이게, 오른쪽 3분의 1) + 그 사람이 보고 있는 고민의 물건(왼쪽 · 가운데 위, 크고 또렷하게)이 함께 보이는 실제 장면 한 장." : picture === "none" ? "그림 = 사람 없이 그 고민의 물건과 공간이 함께 보이는 실제 장면 한 장(사람 · 손 · 그림자 없이)." : "그림 = 그 고민을 하는 사람의 손(얼굴 · 몸 없이)과 그 손이 다루는 고민의 물건이 함께 보이는 실제 장면 한 장.",
    where,
    ban: picture === "face" ? C.rules[1].replace("정면 얼굴 · 실존 인물 · 이 채널 출연자", "실존 인물 · 유명인 · 이 채널 출연자를 닮은 얼굴") : C.rules[1],
    roles: look ? `화면 아래 37%는 어둡게 이어지게(검정 띠 · 액자 · 카드 없이). 문구는 OS가 역할별 자리에 얹어요 — 속마음(작은따옴표 · ${word("kicker", "흰")} 글자)은 ${where}에, 두 줄(${word("sub", "흰")} 가는 첫 줄 · ${word("main", "흰")} 굵은 둘째 줄, ${accent} 한 어절)은 왼쪽 아래에 크게.` : C.rules[2],
    noise: head ? C.rules[3] : "필름 노이즈는 OS가 얹어요. 실루엣은 얹지 않아요.",
  };
}
/**
 * 규격형 (정본 「[MYIN] 유튜브 썸네일 글자 규격 정본 v1」 2026-12-08, 대표: 롱폼 썸네일의 새 기본 기준). 1280×720, 1 pt = 1 px, every number
 * from the canon. 2줄형 (어두운 사진): 윗줄 Paperlogy 5 Medium 85 white, 아랫줄 Paperlogy 7 Bold 140 all yellow, baselines y 516 and 665,
 * 50 from the left, both with the same shadow, a dark fade from y 420 to y 640; the optional 소문구 is 부크크 명조 Bold 45 yellow with a
 * 3 px black outline, right-aligned 100 from the right and 125 from the top. 1줄형 (밝은 사진): one Paperlogy 7 Bold 140 line centred,
 * black with one blue word, no shadow, a white fade from y 400 to y 600. An 아랫줄 of 10 letters is 127; from 11 the copy is cut, not shrunk.
 */
export const THUMB_SPEC = {
  font: "Paperlogy", left: 50, right: 50, tracking: -0.02,
  // Paperlogy (units 900, ascent 880, descent 180) at line-height 1: the baseline sits 0.889 em below the top of the line box.
  baselineK: 0.889,
  sub: { weight: 500, px: 85, baseline: 516, color: "#FFFFFF", maxChars: 10 },
  main: { weight: 700, px: 140, px10: 127, baseline: 665, color: "#FFFD74", maxChars: 10 },
  shadow: "5px 5px 10px rgba(0,0,0,0.4)",
  shade: "linear-gradient(180deg, rgba(10,12,18,0) 58.33%, rgba(10,12,18,1) 88.89%)",
  one: { color: "#000000", accent: "#2F65D9", fade: "linear-gradient(180deg, rgba(255,255,255,0) 55.56%, rgba(255,255,255,1) 83.33%)" },
  // 소문구: 부크크 명조 Bold, a 3 px outline outside the letters (paint-order stroke: half of the stroke shows), its own shadow.
  kicker: { font: "BookkMyungjo", weight: 700, px: 45, color: "#FFFD74", stroke: "#000000", strokePx: 6, shadow: "1px 1px 6px rgba(0,0,0,0.85)", right: 100, top: 125, pad: 24, maxTop: 0.55 },
  phoneMinPx: 26, maxLines: 3,
  prompt: "가로 16:9 유튜브 썸네일 배경이 될 실제 사진 한 장. 이 영상의 타겟 본인이 그 고민을 하는 실제 순간 — 장소 · 행동 · 표정이 읽히게. 사람은 화면 오른쪽이나 가운데 위쪽에 크게, 화면 아래 3분의 1은 글자가 올라갈 자리라 비슷한 밝기로 차분하게 이어지게. 정면 클로즈업 · 실존 인물 · 회사 로고 · 유튜브 아이콘 · 화살표 · 워터마크 · 글자 없이. 실사 · 전체 컬러.",
  rules: [
    "사진 한 장 + 문구. 2줄 문구(윗줄 · 아랫줄, 맨 위에 소문구를 더하면 3줄)는 어두운 사진, 1줄 문구는 밝은 사진이에요 — 한 후보의 문구 3개는 모두 그 사진에 맞는 줄 수로 써요.",
    "실사 · 전체 컬러. 실존 인물을 AI로 만들지 않고 대표 얼굴 · 회사 로고를 넣지 않아요. 그림에는 글자를 넣지 않아요 — 문구는 OS가 정본 규격(Paperlogy · 부크크 명조)으로 얹어요.",
    "아랫줄(1줄형은 그 한 줄)은 한글 9자까지 140, 10자는 127. 11자부터는 크기를 줄이지 않고 글자를 줄여요. 윗줄은 7~10자.",
  ],
} as const;
/** Paperlogy widths in em, as the canon measured them at 140 pt: a Hangul letter 120 px, a space 28 px. Latin and digits about 0.6. */
const specGlyph = (ch: string) => /\s/.test(ch) ? 0.2 : /[가-힣ㄱ-ㅎㅏ-ㅣ一-龥]/.test(ch) ? 0.857 : /[A-Z0-9%?!]/.test(ch) ? 0.62 : 0.5;
const specEm = (line: string, glyph: (ch: string) => number = specGlyph) => [...line].reduce((sum, ch) => sum + glyph(ch) + THUMB_SPEC.tracking, 0);
/** 부크크 명조: Hangul a full em. */
const bookkGlyph = (ch: string) => /\s/.test(ch) ? 0.25 : /[가-힣ㄱ-ㅎㅏ-ㅣ一-龥]/.test(ch) ? 1 : 0.55;
const specLetters = (line: string) => [...line.replace(/\s/g, "")].length;
/** The 아랫줄's size by the canon's table: 140 up to 9 letters, 127 at 10 (from 11 the check asks for a shorter line). */
const specMainPx = (line: string) => specLetters(line) <= 9 ? THUMB_SPEC.main.px : THUMB_SPEC.main.px10;
/** The 소문구's width (px), so 다듬기 can start a drag from where the right-aligned line stands. */
export const specKickerWidth = (text: string) => specEm(text, bookkGlyph) * THUMB_SPEC.kicker.px;
/** The 소문구 spot the AI picked (% of the frame, its top-left) in px, kept inside the frame and in its top 55 %. */
export function specKickerAt(spot: { x: number; y: number } | undefined, copy: ThumbCopy, style: ThumbStyle) {
  const K = THUMB_SPEC.kicker, rows = collageRows(copy.text);
  if (!spot || rows.length < 3) return null;
  const width = specEm(rows[0], bookkGlyph) * K.px;
  return { x: Math.round(clamp(spot.x / 100 * style.width, [K.pad, style.width - width - K.pad])), y: Math.round(clamp(spot.y / 100 * style.height, [K.pad, style.height * K.maxTop])) };
}

/**
 * 브랜디액션 글자 규격 (정본 「[BRANDYACTION] 유튜브 썸네일 글자 규격 정본 v1.1」 2026-12-23), 1280×720. A = 레드 박스형: 윗줄 지마켓 산스 Medium 85
 * white, 아랫줄 Pretendard Bold 140 white in a red box (left 50, bottom y 670, 164 high), 29 between them. D = 레드 글자형: the 아랫줄 in bright red
 * ExtraBold letters down to y 670, 30 between the lines, both with the shadow. One line (B): white with one red ExtraBold word, centred. The dark
 * fade runs from y 310 to 88 % at y 630; red sits in one place of the title and in the label, and there is no yellow or blue. 9 letters are 140,
 * 10 are 120, from 11 the copy is cut. One supporting line at most: C = 소문구, ‘quoted’ 부크크 명조 45 at y 125 in the middle of the left or the
 * right half (a first line in quotes is it, so one line can have it too); E = 라벨, a number in a red box with a white edge, turned 2° down to
 * the right — its right end 40 beyond the card's, or without a card at the title's left edge.
 * The canon gives where the letters' ink starts and ends; lsb · ink are where each font draws a Hangul letter in its box (em, measured). right is ours: the canon limits letters, not the right edge, so only a line that would
 * touch the frame is sent back.
 */
export const THUMB_RED = {
  right: 24, tracking: -0.02, bottom: 670,
  sub: { font: "GmarketSans", weight: 500, px: 85, maxChars: 12, color: "#FFFFFF", baselineK: 0.8, inkBottom: 0.105, lsb: 0.07 },
  main: { weight: 700, px: 140, px10: 120, color: "#FFFFFF", maxChars: 10, baselineK: 0.8555, inkTop: 0.8, inkBottom: 0.09, lsb: 0.03 },
  box: { left: 50, height: 164, pad: 24, color: "#E11D2E", subLeft: 74, gap: 29 },
  text: { left: 78, weight: 800, color: "#FF1F2D", gap: 30 },
  kicker: { color: "#FFFFFF", black: "#000000", shadow: "1px 1px 6px rgba(0,0,0,0.85)", maxChars: 14 },
  label: { height: 108, border: 5, padX: 26, gap: 14, turn: 2, top: { box: 232, other: 262 }, beyond: 40, clear: 40,
    big: { px: 76, weight: 800, maxChars: 6 }, front: { px: 38, weight: 700, maxChars: 4 } },
  // The canon gives the card its square corners and its tilt; where it starts and how wide it is are read off its drawing.
  card: { turn: -2, x: 40, y: 44, w: 560, maxH: 260 },
  shadow: "5px 5px 10px rgba(0,0,0,0.4)",
  shade: "linear-gradient(180deg, rgba(10,12,18,0) 43.06%, rgba(10,12,18,0.88) 87.5%, rgba(10,12,18,0.88) 100%)",
  prompt: "가로 16:9 유튜브 썸네일 배경이 될 실제 사진 한 장. 이 영상의 이야기가 한눈에 읽히는 실제 순간이나 물건 — 장소 · 행동이 읽히게. 사람이나 물건은 화면 오른쪽이나 가운데 위쪽에 크게, 화면 아래 절반은 글자가 올라갈 자리라 어둡고 차분하게 이어지게. 노란색 · 파란색이 큰 면적으로 들어가지 않게. 실존 인물 · 회사 로고 · 유튜브 화면 · 글자 없이. 실사, 전체 컬러.",
  rules: [
    "사진 한 장 + 문구. 두 줄(윗줄 · 아랫줄)은 질문 · 불안으로 여는 영상에 어두운 사진, 한 줄은 선언 · 정리하는 영상에 써요(한 줄은 사진 밝기 상관없음).",
    "레드는 제목에 한 곳(두 줄이면 아랫줄, 한 줄이면 뒤쪽 핵심 단어 하나) + 라벨 한 곳까지. 문구와 사진에 노랑 · 파랑 강조를 쓰지 않아요.",
    "받쳐 주는 글은 하나만 — 보여 줄 실제 숫자가 있으면 라벨, 속마음이면 소문구. 둘을 함께 쓰지 않아요.",
    "실사 · 전체 컬러. 실존 인물을 AI로 만들지 않고 회사 로고를 넣지 않아요. 그림에는 글자를 넣지 않아요 — 문구는 OS가 정본 규격(지마켓 산스 · 프리텐다드 · 부크크 명조)으로 얹어요.",
    "아랫줄(한 줄이면 그 줄)은 9자까지 140, 10자는 120. 11자부터는 크기를 줄이지 않고 글자를 줄여요.",
  ],
} as const;
/** 지마켓 산스 · Pretendard Bold widths in em (measured 2026-12-22): Hangul 0.962 · 0.864, a space 0.28 · 0.23. */
const redGlyph = (hangul: number, space: number) => (ch: string) => /\s/.test(ch) ? space : /[가-힣ㄱ-ㅎㅏ-ㅣ一-龥]/.test(ch) ? hangul : /[A-Z0-9%]/.test(ch) ? 0.7 : 0.6;
/** ‘속마음’ as the canon writes it: single quotes around, whatever was typed. */
const quoted = (line: string) => /^[‘'’].*[’'‘]$/.test(line.trim()), bare = (line: string) => line.trim().replace(/^[‘'’]+|[’'‘]+$/g, "").trim();
/** A copy's 소문구 on the 브랜디액션 frames: the first of three lines, or a first line in quotes over one line. */
const redKickerText = (rows: string[]) => rows.length >= 3 || (rows.length === 2 && quoted(rows[0])) ? `‘${bare(rows[0])}’` : null;
export const RED_KICKER_X = { left: 320, right: 960 } as const;
/** 정본 v1.1 C: the 소문구 stands in the middle of the left or the right half at y 125 (px, its top-left), or null when the copy has none. */
export function redKickerAt(side: keyof typeof RED_KICKER_X, copy: ThumbCopy) {
  const text = redKickerText(collageRows(copy.text));
  return text ? { x: kickerLeftAt(text, RED_KICKER_X[side]), y: THUMB_SPEC.kicker.top } : null;
}
/** Where a 소문구 centred on x starts. */
const kickerLeftAt = (text: string, x: number) => Math.round(x - specKickerWidth(text) / 2);
/** Pretendard ExtraBold as measured: digits narrower, % as wide as Hangul. */
const labelGlyph = (ch: string) => /\s/.test(ch) ? 0.224 : /[.,:]/.test(ch) ? 0.3 : /[0-9]/.test(ch) ? 0.63 : /[A-Za-z]/.test(ch) ? 0.7 : /%/.test(ch) ? 1 : 0.864;
/** The label's width: both texts, the gap, the paddings and the white edge. */
export const thumbLabelWidth = (label: { big: string; front?: string }) => { const L = THUMB_RED.label, em = (text: string) => specEm(text, labelGlyph);
  return Math.round(em(label.big) * L.big.px + (label.front ? em(label.front) * L.front.px + L.gap : 0) + 2 * (L.padX + L.border)); };
/** A card as it first lies: the canon drawing's place, the picture's own shape. */
export function thumbCardStart(image: string, size: { width: number; height: number }): ThumbCard {
  const C = THUMB_RED.card, k = Math.min(C.w / size.width, C.maxH / size.height);
  return { image, x: C.x, y: C.y, w: Math.round(size.width * k), h: Math.round(size.height * k) };
}
function redLines(kind: "one" | "two", red: "box" | "text", subText: string | null, mainText: string) {
  const R = THUMB_RED, M = R.main, U = R.sub, size = specLetters(mainText) <= 9 ? M.px : M.px10;
  // the box holds the line in its middle; letters stand on y 670
  const mainTop = kind === "two" && red === "box" ? R.bottom - R.box.height / 2 - size / 2 : R.bottom - (M.inkBottom + M.baselineK) * size;
  const above = kind === "two" && red === "box" ? R.bottom - R.box.height - R.box.gap : mainTop + (M.baselineK - M.inkTop) * size - R.text.gap;
  return { size, main: Math.round(mainTop), sub: Math.round(above - (U.inkBottom + U.baselineK) * U.px), mainWidth: specEm(mainText, redGlyph(0.864, 0.23)) * size + (red === "box" && kind === "two" ? 2 * R.box.pad : 0),
    subWidth: subText ? specEm(subText, redGlyph(0.962, 0.28)) * U.px : 0, room: 1280 - R.right - (red === "box" ? R.box.left : R.text.left) };
}
/** The label: its box (px, as if it lay straight) and where the frame hangs it — by its right end over a card, else by its left. */
function labelPlace(label: ThumbNumberLabel, red: "box" | "text", kind: "one" | "two", mainWidth: number, card?: ThumbCard) {
  const L = THUMB_RED.label, width = thumbLabelWidth(label), top = label.y ?? (red === "box" && kind === "two" ? L.top.box : L.top.other);
  const right = label.x === undefined && card ? card.x + card.w + L.beyond : undefined;
  const left = label.x ?? (right !== undefined ? right - width : kind === "one" ? Math.round((1280 - mainWidth) / 2) : red === "box" ? THUMB_RED.box.left : THUMB_RED.text.left);
  return { width, left, top, at: { big: label.big, ...(label.front ? { front: label.front } : {}), top, ...(right !== undefined ? { right } : { left }) } };
}

function specLayout(copy: ThumbCopy, style: ThumbStyle, edit?: ThumbEdit): ThumbLayout {
  const red = edit?.frame === "redbox" ? "box" as const : edit?.frame === "redtext" ? "text" as const : undefined;
  const S = THUMB_SPEC, rows = collageRows(copy.text), specRoom = style.width - S.left - S.right;
  const kickerText = red ? redKickerText(rows) : rows.length >= 3 ? rows[0] : null, rest = kickerText ? rows.slice(1) : rows;
  const kind = rest.length >= 2 ? "two" as const : "one" as const;
  const [subText, mainText] = kind === "two" ? [rest[0], rest[1]] : [null, rest[0] ?? ""];
  const R = red ? redLines(kind, red, subText, mainText) : null, room = R?.room ?? specRoom;
  const size = R?.size ?? specMainPx(mainText);
  const main = { text: mainText, size, top: R?.main ?? Math.round(S.main.baseline - S.baselineK * size) };
  const sub = subText ? { text: subText, size: S.sub.px, top: R?.sub ?? Math.round(S.sub.baseline - S.baselineK * S.sub.px) } : null;
  const K = S.kicker, kickerWidth = kickerText ? specEm(kickerText, bookkGlyph) * K.px : 0;
  const kicker = kickerText ? edit?.kickerAt ? { text: kickerText, size: K.px, left: edit.kickerAt.x, top: edit.kickerAt.y } : { text: kickerText, size: K.px, top: K.top, ...(red ? { left: kickerLeftAt(kickerText, 960) } : {}) } : null;
  const mainWidth = R?.mainWidth ?? specEm(mainText) * size, subWidth = R?.subWidth ?? (subText ? specEm(subText) * S.sub.px : 0);
  const kickerLeft = kicker ? kicker.left ?? style.width - K.right - kickerWidth : 0;
  const outside = kicker && (kickerLeft < 0 || kicker.top < 0 || kickerLeft + kickerWidth > style.width || kicker.top + K.px > style.height) ? ["소문구"] : [];
  const phonePx = size * style.phone.widthPx / style.width;
  const lineName = kind === "two" ? "아랫줄" : "한 줄", subMax = red ? THUMB_RED.sub.maxChars : S.sub.maxChars;
  const label = red && edit?.label ? labelPlace(edit.label, red, kind, mainWidth, edit.card) : null;
  const checks: ThumbCheck[] = [
    { id: "lines", ok: rows.length >= 1 && rows.length <= S.maxLines && !(kind === "one" && kickerText && !red), text: `${rows.length}줄 (${red ? "브랜디액션 규격: 1줄 · 2줄, 맨 위에 ‘소문구’ 한 줄 더 가능)" : "규격형: 1줄(밝은 사진) · 2줄(어두운 사진) · 맨 위 소문구를 더한 3줄)"}` },
    { id: "chars", ok: specLetters(mainText) <= S.main.maxChars && mainWidth <= room && (!subText || (specLetters(subText) <= subMax && subWidth <= room)) && kickerWidth <= room,
      text: specLetters(mainText) > S.main.maxChars ? `${lineName} ${specLetters(mainText)}자 — 정본은 11자부터 크기를 줄이지 않고 글자를 줄여요(10자까지)`
        : mainWidth > room ? `${lineName}이 화면에 다 안 들어가요 — 줄여 주세요` : subText && specLetters(subText) > subMax ? `윗줄 ${specLetters(subText)}자 — ${subMax}자까지 줄여 주세요`
        : subText && subWidth > room ? "윗줄이 화면에 다 안 들어가요 — 줄여 주세요" : kickerWidth > room ? "소문구가 길어 화면에 다 안 들어가요 — 줄여 주세요" : `${lineName} ${size}px` },
    { id: "phone", ok: phonePx >= S.phoneMinPx, text: `휴대폰 피드 글자 ${Math.round(phonePx)}px (기준 ${S.phoneMinPx}px 이상)` },
    ...(red && kickerText && specLetters(bare(kickerText)) > THUMB_RED.kicker.maxChars ? [{ id: "inside" as const, ok: false, text: `소문구 ${specLetters(bare(kickerText))}자 — ${THUMB_RED.kicker.maxChars}자까지 줄여 주세요` }]
      : outside.length ? [{ id: "inside" as const, ok: false, text: "소문구가 화면 밖으로 나가요 — 옮기거나 줄여 주세요" }] : []),
    ...(label ? [labelCheck(edit!.label!, label, Boolean(kickerText), sub?.top ?? main.top, style)] : []),
    ...(edit?.extras?.length ? [extrasCheck(edit.extras, style)] : []),
  ];
  const photoBox = scalePhoto({ left: 0, top: 0, width: style.width, height: style.height }, edit?.photo, null);
  return { lines: [...(kicker ? [kicker.text] : []), ...(sub ? [sub.text] : []), mainText], size, titleTop: kicker?.top ?? sub?.top ?? main.top,
    subjectBox: { top: 0, height: style.height }, photoBox, clipBottom: style.height, checks, spec: { kind, ...(red ? { red } : {}), kicker, sub, main, ...(label ? { label: label.at } : {}) } };
}

/**
 * 베마이형 (베이직한 마케팅 이야기 첫 편 A안 「첫 행동」, GPT 인계 2026-12-14 §7 · canvas.js): 1280×720, the photo at (34, 0) 1280 wide, the left
 * darkened twice, the two lines grouped at (399, 355) turned −0.038 rad — the top line black on a white band, the bottom line white with a
 * black outline, one emphasised word red; canvas.js thickens every letter by a 1.45 stroke of its own colour (fatten). Each line is fitted to its box as canvas.js does: 100 px advances less 3.2 (a space 20), then
 * p = min(h, w·100/(W·0.69)), drawn p tall and min(w/W, p·0.0114) wide. Advances are Pretendard Black's (Hangul 1770/2048 em).
 */
export const THUMB_BASIC = {
  bg: "#100F11", photo: { left: 34, top: 0 }, white: "#FFFEFA", ink: "#09090B", red: "#FF343A", redOnBand: "#DB0714", maxChars: 11,
  shades: ["linear-gradient(90deg, rgba(3,4,6,0.86) 0%, rgba(3,4,6,0) 62.11%)", "linear-gradient(90deg, rgba(8,7,9,0.66) 39.06%, rgba(8,7,9,0) 63.91%)"],
  origin: { x: 399, y: 355 }, rotate: -0.038, band: { x: -344, y: -189, width: 692, height: 170 },
  lines: [{ x: 0, y: -104, w: 648, h: 159, skew: 0.055, outline: 0 }, { x: 0, y: 92, w: 721, h: 176, skew: 0.06, outline: 6 }],
  // Pretendard at line-height 1: the baseline sits 0.8555 em below the top of the line box (ascent 1950, descent 494 of 2048).
  baselineK: 0.8555,
  prompt: "가로 16:9 유튜브 썸네일 배경이 될 실사 사진 한 장. 이 영상의 온라인 상황이 한눈에 읽히는 물건이나 손 — 예: 손에 든 스마트폰 화면, 노트북의 광고 관리 화면 — 을 화면 오른쪽 절반에 크고 또렷하게, 배경은 어둡고 차분하게(검정 · 진회색, 가장자리에 붉은 빛 정도). 화면 왼쪽 60%는 나중에 큰 한글 두 줄이 올라가므로 비슷한 어둠으로 비워 둔다. 사람 얼굴 · 캐릭터 · 실존 인물 · 회사 로고 · 워터마크 · 글자 없이(화면 속 앱 아이콘은 흐리게 괜찮음). 실사 · 전체 컬러.",
  rules: [
    "사진 한 장 + 두 줄 문구. 캐릭터 0개 — 사람 얼굴 · 우리 캐릭터 없이, 온라인 상황이 읽히는 물건(휴대폰 · 노트북 화면 · 손)이나 간결한 그래픽이 화면 오른쪽에.",
    "제목은 배울 내용, 썸네일은 지금 볼 이유를 말해요. 위 줄(흰 띠 · 검정)은 누구 · 어떤 처지(「마케팅 왕초보」), 아래 줄(흰 글자)은 지금 볼 이유(「이것부터 보세요」).",
    "두 줄 모두 공백 포함 11자까지, 빨강 강조는 아래 줄 안의 말 한 곳(accent). 160px · 320px 폭에서도 읽히고, 오른쪽 아래 재생 시간 자리는 비워요.",
  ],
} as const;
/** canvas.js's advance at 100 px: Pretendard Black widths less 3.2, a space 20. */
const basicAdvance = (ch: string) => /\s/.test(ch) ? 20 : (/[가-힣ㄱ-ㅎㅏ-ㅣ一-龥%]/.test(ch) ? 86.4 : /[A-Z]/.test(ch) ? 69.3 : /[0-9]/.test(ch) ? 63.8 : /[a-z]/.test(ch) ? 56.3 : 32) - 3.2;
function basicLayout(copy: ThumbCopy, style: ThumbStyle, edit?: ThumbEdit): ThumbLayout {
  const B = THUMB_BASIC, rows = collageRows(copy.text), cos = Math.cos(B.rotate), sin = Math.sin(B.rotate);
  const turn = (x: number, y: number) => ({ x: B.origin.x + x * cos - y * sin, y: B.origin.y + x * sin + y * cos });
  const lines = rows.slice(0, 2).map((text, i) => {
    const L = B.lines[i], W = [...text].reduce((sum, ch) => sum + basicAdvance(ch), 0) + 3.2;
    const p = Math.min(L.h, L.w * 100 / (W * 0.69)), sy = p / 100, sx = Math.min(L.w / W, p * 0.0114), at = turn(L.x, L.y);
    return { text, size: Math.round(p * 10) / 10, top: Math.round((at.y + (35 - B.baselineK * 100) * sy) * 10) / 10, cx: Math.round(at.x * 10) / 10,
      scaleX: Math.round(sx / sy * 1000) / 1000, skew: L.skew, outline: Math.round(L.outline * sy * 10) / 10, fatten: Math.round(1.45 * sy * 10) / 10, onBand: i === 0 };
  });
  const mid = turn(B.band.x + B.band.width / 2, B.band.y + B.band.height / 2);
  const band = { left: Math.round(mid.x - B.band.width / 2), top: Math.round(mid.y - B.band.height / 2), width: B.band.width, height: B.band.height };
  const long = rows.filter((row) => row.length > B.maxChars);
  const checks: ThumbCheck[] = [
    { id: "lines", ok: rows.length === 2, text: `${rows.length}줄 (베마이형은 두 줄: 위 줄 · 아래 줄)` },
    { id: "chars", ok: !long.length, text: long.length ? `「${long[0]}」 ${long[0].length}자 — 한 줄은 공백 포함 ${B.maxChars}자까지` : `줄마다 ${B.maxChars}자 안` },
    ...(edit?.extras?.length ? [extrasCheck(edit.extras, style)] : []),
  ];
  const photoBox = scalePhoto({ left: B.photo.left, top: B.photo.top, width: style.width, height: style.height }, edit?.photo, null);
  return { lines: rows, size: lines[1]?.size ?? lines[0]?.size ?? 0, titleTop: band.top, subjectBox: { top: 0, height: style.height }, photoBox, clipBottom: style.height,
    checks, basic: { band, lines } };
}

/** The 속마음's size: 53 px, smaller only when the line would not fit across the frame. */
const kickerPx = (text: string, width: number) => {
  const C = THUMB_COLLAGE;
  return Math.max(C.kicker.minPx, Math.min(C.kicker.maxPx, Math.floor((width - C.left - C.right) / Math.max(1, thumbLineEm(text, C.tracking) * C.widthK))));
};
/**
 * 역할별 배치 (썸네일 요청 2026-12-01, 대표 2026-12-06): the spot the AI picked for the 속마음 (% of the frame, its line's top-left) in px,
 * moved left or up just enough that the whole line stays inside the frame and above the copy's dark zone. null when the copy has no 속마음.
 */
export function collageKickerAt(spot: { x: number; y: number } | undefined, copy: ThumbCopy, style: ThumbStyle) {
  const C = THUMB_COLLAGE, all = collageRows(copy.text);
  if (!spot || all.length < 3) return null;
  const size = kickerPx(all[0], style.width), width = thumbLineEm(all[0], C.tracking) * size * C.widthK, pad = C.kickerSpot.pad;
  return { x: Math.round(clamp(spot.x / 100 * style.width, [pad, style.width - width - pad])), y: Math.round(clamp(spot.y / 100 * style.height, [pad, style.height * C.kickerSpot.maxTop])) };
}
const collageRows = (text: string) => text.replace(/\r/g, "").split(/\n|\s\/\s/).map((line) => line.trim()).filter(Boolean);

function collageLayout(copy: ThumbCopy, style: ThumbStyle, edit?: ThumbEdit): ThumbLayout {
  const C = THUMB_COLLAGE;
  const all = collageRows(copy.text);
  const kickerText = all.length >= 3 ? all[0] : null, rest = kickerText ? all.slice(1) : all;
  const [subText, mainText] = rest.length >= 2 ? [rest[0], rest[1]] : [null, rest[0] ?? ""];
  const room = style.width - C.left - C.right;
  // 다듬기 (썸네일 요청 2026-12-01): the two lines move and scale together, each line may set its own size, and the 한마디 may sit apart.
  const tune: Record<ThumbCollageLine, ThumbLineTune> = { kicker: { ...C.lineDefault.kicker, ...edit?.tune?.kicker }, sub: { ...C.lineDefault.sub, ...edit?.tune?.sub }, main: { ...C.lineDefault.main, ...edit?.tune?.main } };
  const block = edit?.block, scale = block?.scale ?? 1, bx = block?.x ?? 0, by = block?.y ?? 0;
  const fitMain = Math.floor(room / Math.max(1, thumbLineEm(mainText, C.tracking) * C.widthK * (tune.main.width ?? 1)));
  const size = tune.main.size ?? Math.round(Math.max(C.main.minPx, Math.min(C.main.maxPx, fitMain, edit?.size ?? C.main.maxPx)) * scale);
  const fitSub = subText ? Math.floor(room / Math.max(1, thumbLineEm(subText, C.tracking) * C.widthK)) : C.sub.maxPx;
  const subSize = tune.sub.size ?? Math.round(Math.max(C.sub.minPx, Math.min(C.sub.maxPx, fitSub)) * scale);
  const mainTop = Math.round(style.height - C.bottom + by - size * C.lineHeight);
  const sub = subText ? { text: subText, size: subSize, top: Math.round(mainTop - C.gap - subSize * C.lineHeight) } : null;
  const fitKicker = kickerText ? Math.floor(room / Math.max(1, thumbLineEm(kickerText, C.tracking) * C.widthK)) : C.kicker.maxPx;
  // Every line inside the frame, read at its own tracking, width and closing-mark gap.
  const span = (line: ThumbCollageLine, text: string, px: number) => {
    const t = tune[line];
    return thumbLineEm(text, t.tracking ?? C.tracking) * px * C.widthK * (t.width ?? 1) + (thumbEndMark(text)[1] ? t.endGap ?? 0 : 0);
  };
  // 조립 설정: the 속마음 at the top right (혼잣말) instead of above the two lines; a spot moved in 다듬기 still wins.
  const corner = edit?.look?.kicker === "corner" && !edit.kickerAt;
  const kickerSize = tune.kicker.size ?? (kickerText ? Math.round(kickerPx(kickerText, style.width) * (edit?.kickerAt || corner ? 1 : scale)) : 0);
  const kicker = kickerText ? (edit?.kickerAt ? { text: kickerText, size: kickerSize, top: edit.kickerAt.y, left: edit.kickerAt.x }
    : corner ? { text: kickerText, size: kickerSize, top: C.kicker.cornerTop, left: Math.round(style.width - C.right - span("kicker", kickerText, kickerSize)) }
    : { text: kickerText, size: kickerSize, top: Math.round((sub?.top ?? mainTop) - C.kicker.gap - kickerSize * C.lineHeight) }) : null;
  const max = edit?.look?.maxChars, long = max ? [subText, mainText].find((text) => text && [...text].length > max) : undefined;
  const left = C.left + bx;
  const rows: [string, number, number, number, number][] = [
    ...(kicker ? [["속마음 한마디", kicker.left ?? left, kicker.top, span("kicker", kicker.text, kicker.size), kicker.size] as [string, number, number, number, number]] : []),
    ...(sub ? [["가는 줄", left, sub.top, span("sub", sub.text, sub.size), sub.size] as [string, number, number, number, number]] : []),
    ["굵은 줄", left, mainTop, span("main", mainText, size), size]];
  const outside = rows.filter(([, x, top, width, px]) => x < 0 || top < 0 || x + width > style.width || top + px * C.lineHeight > style.height).map(([name]) => name);
  const photoBox = scalePhoto({ left: 0, top: 0, width: style.width, height: style.height }, edit?.photo, null);
  const phonePx = size * style.phone.widthPx / style.width;
  const checks: ThumbCheck[] = [
    { id: "lines", ok: all.length >= 1 && all.length <= C.maxLines, text: `${all.length}줄 (콜라주형은 최대 ${C.maxLines}줄: 속마음 한마디(있으면) · 가는 줄 · 굵은 줄)` },
    { id: "chars", ok: fitMain >= C.main.minPx && fitSub >= C.sub.minPx && fitKicker >= C.kicker.minPx, text: fitMain < C.main.minPx ? "굵은 줄이 길어 화면에 다 안 들어가요 — 줄여 주세요"
      : fitSub < C.sub.minPx ? "가는 줄이 길어 화면에 다 안 들어가요 — 줄여 주세요" : fitKicker < C.kicker.minPx ? "속마음 한마디가 길어 화면에 다 안 들어가요 — 줄여 주세요" : `굵은 줄 ${size}px` },
    { id: "phone", ok: phonePx >= C.phoneMinPx, text: `휴대폰 피드 글자 ${Math.round(phonePx)}px (기준 ${C.phoneMinPx}px 이상)` },
    ...(long ? [{ id: "limit" as const, ok: false, text: `「${long}」 ${[...long].length}자 — 이 채널은 한 줄 ${max}자까지(공백 포함)예요` }] : []),
    ...(outside.length ? [{ id: "inside" as const, ok: false, text: `화면 밖으로 나가는 줄: ${outside.join(" · ")} — 옮기거나 줄여 주세요` }] : []),
    ...(edit?.extras?.length ? [extrasCheck(edit.extras, style)] : []),
  ];
  return { lines: [...(kicker ? [kicker.text] : []), ...(sub ? [sub.text] : []), mainText], size, titleTop: kicker?.top ?? sub?.top ?? mainTop,
    subjectBox: { top: 0, height: style.height }, photoBox, clipBottom: style.height, checks,
    collage: { kicker, sub, main: { text: mainText, top: mainTop, size }, ...(bx || by ? { left } : {}) } };
}
/** The AI's 이름표 as lines the PD can move in 다듬기 (「장치」), kept inside the frame and above the copy's dark zone. */
export function collageLabelExtras(labels: ThumbLabel[] | undefined, style: ThumbStyle): ThumbExtra[] {
  const size = THUMB_COLLAGE.label.px, pad = Math.round(size * 0.2), height = size * style.title.lineHeight;
  return (labels ?? []).slice(0, 2).map((label, n) => {
    const width = thumbLineEm(label.text, style.title.tracking) * size;
    return { id: `label-${n + 1}`, text: label.text, color: "tag" as const, size,
      x: Math.round(clamp(label.x / 100 * style.width, [pad, style.width - width - pad])),
      y: Math.round(clamp(label.y / 100 * style.height, [0, Math.min(style.height * THUMB_COLLAGE.label.maxTop, style.height - style.title.bottomPx - height)])) };
  });
}

function personLayout(copy: ThumbCopy, style: ThumbStyle, edit?: ThumbEdit): ThumbLayout {
  const P = THUMB_PERSON;
  // 기획안 문구 칸은 한 줄이라 「 / 」로 나눠 쓰기도 한다(서율 3편 리메이크 2026-11-25) — 인물형에서는 줄바꿈과 같게 센다.
  const all = copy.text.replace(/\r/g, "").split(/\n|\s\/\s/).map((line) => line.trim()).filter(Boolean);
  const band = all.length >= 3 ? all[0] : null, lines = (band ? all.slice(1) : all).slice(0, 2);
  const widest = Math.max(1, ...lines.map((line) => thumbLineEm(line, 0)));
  const fit = Math.floor((style.width - 2 * P.sidePx - P.padX) / widest);
  const size = Math.max(P.minPx, Math.min(P.maxPx, fit, edit?.size ?? 72));
  const height = size + P.padY;
  const top0 = style.height - P.bottomPx - lines.length * height - (lines.length - 1) * P.gap;
  const boxes = lines.map((text, i) => ({ text, top: top0 + i * (height + P.gap), height, bg: i === 0 && lines.length > 1 ? P.blue : P.black }));
  const bandRow = band ? { text: band, top: top0 - P.band.gap - P.band.size, size: P.band.size } : null;
  const full = { left: 0, top: 0, width: style.width, height: style.height };
  const photoBox = scalePhoto(full, edit?.photo, null);
  const phonePx = size * style.phone.widthPx / style.width;
  const checks: ThumbCheck[] = [
    { id: "lines", ok: lines.length >= 1 && all.length <= P.maxLines, text: `${all.length}줄 (인물형은 최대 ${P.maxLines}줄: 작은 띠 · 파랑 박스 · 검정 박스)` },
    { id: "chars", ok: fit >= P.minPx, text: fit >= P.minPx ? `박스 글자 ${size}px` : `글자가 길어 박스가 화면 밖으로 나가요 — 한 줄을 줄여 주세요` },
    { id: "phone", ok: phonePx >= P.phoneMinPx, text: `휴대폰 피드 글자 ${Math.round(phonePx)}px (기준 ${P.phoneMinPx}px 이상)` },
    ...(edit?.extras?.length ? [extrasCheck(edit.extras, style)] : []),
  ];
  return { lines, size, titleTop: bandRow?.top ?? top0, subjectBox: { top: 0, height: style.height }, photoBox, clipBottom: style.height, checks, person: { band: bandRow, boxes } };
}

/** Where everything goes on the 1280×720 frame, and the checks that follow from it (the 50 px bottom, the phone text size, the line rules). */
export function thumbLayout(copy: ThumbCopy, style: ThumbStyle, edit?: ThumbEdit, subject?: ThumbSubject | null): ThumbLayout {
  if (edit?.frame === "person") return personLayout(copy, style, edit);
  if (edit?.frame === "collage") return collageLayout(copy, style, edit);
  if (isSpecFrame(edit?.frame)) return specLayout(copy, style, edit);
  if (edit?.frame === "basic") return basicLayout(copy, style, edit);
  const t = style.title, lines = thumbLines(copy.text, style);
  const widest = Math.max(1, ...lines.map((line) => thumbLineEm(line, t.tracking)));
  const fit = Math.floor((style.width - 2 * t.sidePx) / widest);
  // A size the PD set stays within the style's range and never wider than the frame.
  const size = Math.max(t.minPx, Math.min(t.maxPx, fit, edit?.size ?? fit));
  const block = lines.length * size * t.lineHeight;
  const titleTop = Math.round(style.height - t.bottomPx - block);
  const room = titleTop - style.subject.topPx;
  const subjectBox = { top: style.subject.topPx, height: Math.round(room * style.subject.maxShare) };
  // The letters start about a tenth of the size below the line's top, so the subject may come down to there (it then sits on the title).
  const clipBottom = titleTop + Math.round(size * 0.1);
  const photoBox = scalePhoto(placeSubject(style, subject, clipBottom) ?? { left: 0, top: subjectBox.top, width: style.width, height: subjectBox.height }, edit?.photo, subject);
  const phonePx = size * style.phone.widthPx / style.width;
  const longest = Math.max(0, ...lines.map((line) => [...line.replace(/\s/g, "")].length));
  const checks: ThumbCheck[] = [
    { id: "bottom", ok: style.height - (titleTop + block) >= t.bottomPx - 0.5, text: `하단 공백 ${Math.round(style.height - (titleTop + block))}px (기준 ${t.bottomPx}px 이상)` },
    { id: "phone", ok: phonePx >= style.phone.minTextPx, text: `휴대폰 피드 글자 ${Math.round(phonePx)}px (기준 ${style.phone.minTextPx}px 이상)` },
    { id: "lines", ok: lines.length >= 1 && lines.length <= t.maxLines && thumbLines(copy.text, { ...style, title: { ...t, maxLines: 9 } }).length <= t.maxLines, text: `${lines.length}줄 (최대 ${t.maxLines}줄)` },
    { id: "chars", ok: longest <= t.maxChars && fit >= t.minPx, text: fit >= t.minPx ? `한 줄 ${longest}자 (최대 ${t.maxChars}자)` : `글자가 길어 ${t.minPx}px로 한 줄에 다 안 들어가요` },
    ...(edit?.extras?.length ? [extrasCheck(edit.extras, style)] : []),
  ];
  return { lines, size, titleTop, subjectBox, photoBox, clipBottom, checks };
}

/**
 * The subject as big as the room above the title allows (the style's 100 %), centred, sitting on the title; a subject the picture cuts
 * at its top edge stays on the frame's top edge. No subject box (older candidates, the PD's own photo): the whole picture fits the room.
 */
function placeSubject(style: ThumbStyle, subject: ThumbSubject | null | undefined, bottom: number): ThumbBox | null {
  if (!subject) return null;
  const [x0, y0, x1, y1] = subject.box, [w, h] = subject.size;
  const top = y0 <= 2 ? 0 : style.subject.topPx;
  const k = Math.min((bottom - top) / (y1 - y0), (style.width - 2 * style.title.sidePx) / (x1 - x0));
  return { left: Math.round(style.width / 2 - (x0 + x1) / 2 * k), top: Math.round(bottom - y1 * k), width: Math.round(w * k), height: Math.round(h * k) };
}
/** The PD's 사진 edit: scaled around the subject (or the picture's middle), then moved. */
function scalePhoto(box: ThumbBox, photo: ThumbEdit["photo"], subject?: ThumbSubject | null): ThumbBox {
  if (!photo) return box;
  const k = box.width / (subject?.size[0] ?? box.width);
  const cx = subject ? box.left + (subject.box[0] + subject.box[2]) / 2 * k : box.left + box.width / 2;
  const cy = subject ? box.top + (subject.box[1] + subject.box[3]) / 2 * k : box.top + box.height / 2;
  return { left: Math.round(cx + (box.left - cx) * photo.scale + photo.x), top: Math.round(cy + (box.top - cy) * photo.scale + photo.y),
    width: Math.round(box.width * photo.scale), height: Math.round(box.height * photo.scale) };
}

/** 정본 v1.1 E: one supporting line only, its letters, inside the frame and clear of the title, and a number has its source. */
function labelCheck(label: ThumbNumberLabel, at: { width: number; left: number; top: number }, kicker: boolean, titleTop: number, style: ThumbStyle): ThumbCheck {
  const L = THUMB_RED.label, big = specLetters(label.big), front = specLetters(label.front ?? "");
  const wrong = kicker ? "라벨과 소문구는 함께 쓰지 않아요 — 하나만 남겨 주세요" : big > L.big.maxChars ? `라벨 큰 글자 ${big}자 — ${L.big.maxChars}자까지 줄여 주세요`
    : front > L.front.maxChars ? `라벨 앞말 ${front}자 — ${L.front.maxChars}자까지 줄여 주세요`
    : /\d/.test(label.big) && !label.source?.trim() ? "라벨 숫자의 출처를 적어 주세요 — 출처를 댈 수 있는 숫자만 써요(화면에는 안 나와요)"
    : at.left < 0 || at.top < 0 || at.left + at.width > style.width ? "라벨이 화면 밖으로 나가요 — 옮겨 주세요"
    : at.top + L.height + L.clear > titleTop + 8 && at.top < titleTop ? "라벨이 제목에 너무 붙어요 — 조금 위로 옮겨 주세요" : at.top >= titleTop ? "라벨은 제목 위에 둬요" : "";
  return { id: "label", ok: !wrong, text: wrong || `라벨 「${[label.front, label.big].filter(Boolean).join(" ")}」` };
}
/** Added lines stay inside the frame and above the 50 px bottom (their width is read like the title's). */
function extrasCheck(extras: ThumbExtra[], style: ThumbStyle): ThumbCheck {
  const out = extras.filter((x) => x.x < 0 || x.y < 0 || x.x + thumbLineEm(x.text, style.title.tracking) * x.size > style.width || x.y + x.size * style.title.lineHeight > style.height - style.title.bottomPx);
  return { id: "extras", ok: !out.length, text: out.length ? `더한 문구 ${out.map((x) => `「${x.text}」`).join(" ")}가 화면 밖이나 하단 공백에 걸려요` : `더한 문구 ${extras.length}개 화면 안` };
}
const clamp = (value: number, [low, high]: readonly [number, number]) => Math.min(high, Math.max(low, value));
/** An edit as the frame may use it: numbers inside their ranges, at most 4 added lines. */
export function cleanThumbEdit(edit: ThumbEdit | undefined, style: ThumbStyle): ThumbEdit {
  if (!edit) return {};
  const L = THUMB_PHOTO_LIMITS;
  const person = edit.frame === "person", collage = edit.frame === "collage", spec = isSpecFrame(edit.frame), basic = edit.frame === "basic";
  const sizes: readonly [number, number] = person ? [THUMB_PERSON.minPx, THUMB_PERSON.maxPx] : collage ? [THUMB_COLLAGE.main.minPx, THUMB_COLLAGE.main.maxPx] : [style.title.minPx, style.title.maxPx];
  return {
    ...(person || collage || spec || basic ? { frame: edit.frame } : {}), ...(person && edit.flip ? { flip: true } : {}),
    ...(spec && edit.kickerAt ? { kickerAt: { x: Math.round(clamp(edit.kickerAt.x, THUMB_TUNE_LIMITS.move)), y: Math.round(clamp(edit.kickerAt.y, THUMB_TUNE_LIMITS.move)) } } : {}),
    ...(isRedFrame(edit.frame) ? cleanRedParts(edit) : {}),
    ...(edit.size && !spec && !basic ? { size: clamp(Math.round(edit.size), sizes) } : {}),
    ...(edit.photo ? { photo: { scale: clamp(edit.photo.scale, L.scale), x: Math.round(clamp(edit.photo.x, L.x)), y: Math.round(clamp(edit.photo.y, L.y)), brightness: clamp(edit.photo.brightness, L.brightness) } } : {}),
    ...(edit.extras?.length ? { extras: edit.extras.slice(0, 4).map((x) => ({ ...x, size: clamp(Math.round(x.size), [36, 140]), x: Math.round(x.x), y: Math.round(x.y) })) } : {}),
    ...(collage ? cleanCollageTune(edit) : {}),
  };
}
/** 브랜디액션 규격's own parts: moves in whole px; a card keeps its shape and stays between a fifth and the whole of the frame. */
function cleanRedParts({ kickerInk, label, card }: ThumbEdit): Pick<ThumbEdit, "kickerInk" | "label" | "card"> {
  const px = (value: number) => Math.round(clamp(value, THUMB_TUNE_LIMITS.move)), k = card ? clamp(card.w, [256, 1280]) / card.w : 1;
  return {
    ...(kickerInk === "black" ? { kickerInk } : {}),
    ...(label?.big.trim() ? { label: { big: label.big.trim(), ...(label.front?.trim() ? { front: label.front.trim() } : {}), ...(label.source?.trim() ? { source: label.source.trim() } : {}),
      ...(label.x !== undefined && label.y !== undefined ? { x: px(label.x), y: px(label.y) } : {}) } } : {}),
    ...(card ? { card: { image: card.image, x: px(card.x), y: px(card.y), w: Math.round(card.w * k), h: Math.round(card.h * k) } } : {}),
  };
}
/** 콜라주형 다듬기: moves in whole px, sizes and gaps in range, weights the renderer has; empty settings left out. */
function cleanCollageTune(edit: ThumbEdit): Pick<ThumbEdit, "block" | "kickerAt" | "tune" | "look"> {
  const T = THUMB_TUNE_LIMITS, px = (value: number) => Math.round(clamp(value, T.move));
  const line = (t: ThumbLineTune | undefined) => {
    if (!t) return null;
    const out: ThumbLineTune = {
      ...(t.size ? { size: Math.round(clamp(t.size, T.size)) } : {}), ...(t.weight && t.weight in THUMB_WEIGHTS ? { weight: t.weight } : {}),
      ...(t.tracking !== undefined ? { tracking: Math.round(clamp(t.tracking, T.tracking) * 1000) / 1000 } : {}),
      ...(t.width !== undefined ? { width: Math.round(clamp(t.width, T.width) * 100) / 100 } : {}), ...(t.endGap ? { endGap: Math.round(clamp(t.endGap, T.endGap)) } : {}) };
    return Object.keys(out).length ? out : null;
  };
  const tune = Object.fromEntries((["kicker", "sub", "main"] as const).map((key) => [key, line(edit.tune?.[key])]).filter(([, value]) => value));
  return {
    ...(edit.block ? { block: { x: px(edit.block.x), y: px(edit.block.y), scale: Math.round(clamp(edit.block.scale, T.scale) * 100) / 100 } } : {}),
    ...(edit.kickerAt ? { kickerAt: { x: px(edit.kickerAt.x), y: px(edit.kickerAt.y) } } : {}),
    ...(Object.keys(tune).length ? { tune } : {}),
    ...(edit.look && Object.keys(edit.look).length ? { look: edit.look } : {}),
  };
}

/** The accent's place in a line, so the composite can colour that part. */
export function thumbAccentParts(line: string, accent?: string) {
  const at = accent ? line.indexOf(accent) : -1;
  return at < 0 || !accent ? [{ text: line, accent: false }] : [
    ...(at ? [{ text: line.slice(0, at), accent: false }] : []), { text: accent, accent: true },
    ...(at + accent.length < line.length ? [{ text: line.slice(at + accent.length), accent: false }] : [])];
}
