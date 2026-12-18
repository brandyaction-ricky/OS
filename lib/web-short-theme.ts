// 숏폼 포맷 값 (대표 2026-12-10 「영상 품질을 계속 올리는 방식을 OS에」): the design values of tools/web-short/theme.json a person may change from
// the OS. Said in words on a short's review they are kept on that video (run.webTheme) and, when asked, on the channel's bundle for the format
// (kit.theme) — so the next video of that channel and format starts from the fixed value. Only the values named here change (the name is
// also what the screen shows); frame, safe areas and feed-size bands stay the canon in theme.json. A change is a flat path → value.
import canon from "../tools/web-short/theme.json" with { type: "json" };
import { WEB_SHORT_FORMAT_KEYS, type WebShortFormat } from "./web-short-formats.ts";

export type ThemeValue = number | string;
export type ThemePatch = Record<string, ThemeValue>;
/** size ±40% · pos ±12% · time ±60% · db ±8 · weight 400–900 · scale within the range given · color #RRGGBB. */
type Kind = "size" | "pos" | "time" | "db" | "weight" | "color" | [number, number];
export interface ThemeKnob { path: string; label: string; kind: Kind; canon: ThemeValue; min?: number; max?: number }

const HEX = /^#[0-9A-Fa-f]{6}$/;
// a format's own values, by their path inside looks.<format> (a format has the ones its frame draws)
const LOOK: Record<string, [string, Kind]> = {
  titleSize: ["제목 글자 크기", "size"], titleTop: ["제목 위치 (위에서)", "pos"], titlePitch: ["제목 줄 간격", "size"], accent: ["강조색", "color"],
  "caption.size": ["자막 글자 크기", "size"], "caption.bottom": ["자막 위치 (아래 끝)", "pos"], "caption.width": ["자막 폭", "size"], "caption.stroke": ["자막 테두리 굵기", "size"],
  "caption.weight": ["자막 글자 굵기", "weight"], "caption.lead": ["자막이 말보다 먼저 뜨는 시간(초)", "time"],
  dissolve: ["그림이 바뀌는 시간(초)", "time"], blurReveal: ["그림이 선명해지는 시간(초)", "time"], kenBurns: ["그림이 천천히 커지는 정도", [1, 1.12]],
  "punch.size": ["결론 글자 크기", "size"], "punch.color": ["결론 글자 색", "color"],
  itemSize: ["목록 글자 크기", "size"], itemSizeSub: ["목록 글자 크기 (항목이 많을 때)", "size"], itemWeight: ["목록 글자 굵기", "weight"], ctaSize: ["끝 문구 글자 크기", "size"],
  drop: ["항목이 내려오는 시간(초)", "time"], slide: ["항목이 미끄러지는 시간(초)", "time"], pill: ["제목 띠 색", "color"],
  "word.size": ["한 단어 자막 크기", "size"], "word.cy": ["한 단어 자막 위치 (세로)", "pos"], "word.stroke": ["한 단어 자막 테두리 굵기", "size"],
  "word.lead": ["자막이 말보다 먼저 뜨는 시간(초)", "time"], popScale: ["튀어나올 때 시작 크기", [0.2, 0.8]],
  "moral.size": ["교훈 글자 크기", "size"], "moral.line2": ["교훈 둘째 줄 색", "color"], "figure.ink": ["그림 선 색", "color"],
  "phrase.size": ["문장 글자 크기", "size"], "phrase.top": ["문장 위치 (위에서)", "pos"], "hook.size": ["첫 문장 글자 크기", "size"], "hook.top": ["첫 문장 위치 (위에서)", "pos"],
  push: ["사진이 밀려 커지는 정도", [1, 1.1]],
  "rule.size": ["규칙 글자 크기", "size"], "rule.numSize": ["번호 크기", "size"], "rule.titleSize": ["제목 글자 크기", "size"], "rule.fill": ["번호 색", "color"], "rule.cy": ["규칙 위치 (세로)", "pos"],
  "header.size": ["질문 글자 크기", "size"], timer_sec: ["고르는 시간(초)", "time"], keyword: ["핵심 낱말 색", "color"], correct: ["정답 표시 색", "color"], timer: ["타이머 색", "color"],
  "music.gain": ["음악 크기", "db"], "music.duck": ["말할 때 음악 크기", "db"], "music.start": ["음악 시작 지점(초)", "time"], "music.drop": ["음악이 터지는 지점(초)", "time"],
  lufs: ["전체 소리 크기", "db"],
  ground: ["배경색", "color"], blink: ["버튼 글자가 깜빡이는 시간(초)", "time"],
  flash: ["가운데 답이 켜졌다 꺼지는 시간(초)", "time"], "label.size": ["원 이름 글자 크기", "size"], "hand.size": ["손글씨 글자 크기", "size"], "answer.size": ["가운데 답 글자 크기", "size"],
  "item.size": ["항목 글자 크기", "size"], bar: ["항목 띠 색", "color"],
  mark: ["제목 아랫줄 띠 색", "color"], "tag.size": ["첫 컷 말풍선 글자 크기", "size"], "hook.stroke": ["제목 테두리 굵기", "size"], "hook.sub": ["제목 아랫줄 글자 크기", "size"],
  "punch.quick": ["큰 한마디가 다음 자막 위에 머무는 기준(초)", "time"], "punch.lift": ["큰 한마디 높이 (자막 위로)", "size"],
};
// 2 · 3번의 바탕 세 가지 (story가 하나를 고른다): the same four or five values under each
const GROUND = { light: "밝은 바탕", dark: "어두운 바탕", paper: "종이 바탕", card: "흰 카드 바탕" } as const;
const IN_GROUND: Record<string, [string, Kind]> = { bg: ["배경색", "color"], ink: ["글자색", "color"], accent: ["강조색", "color"], card: ["카드색", "color"],
  size: ["목록 글자 크기", "size"], "title.size": ["제목 글자 크기", "size"], "title.top": ["제목 위치 (위에서)", "pos"] };
// every format (the 기본 포맷 has only these)
const SHARED: Record<string, [string, Kind]> = {
  "more.size": ["끝 카드 글자 크기", "size"], "more.seconds": ["끝 카드 시간(초)", "time"], "more.accent": ["끝 카드 강조색", "color"],
};
const CLASSIC: Record<string, [string, Kind]> = {
  "type.title": ["제목 글자 크기", "size"], "type.subtitle": ["자막 글자 크기", "size"], "type.cardBody": ["카드 글자 크기", "size"], "type.big": ["큰 숫자 크기", "size"],
  "subtitle.bottom": ["자막 위치 (아래에서)", "pos"], "subtitle.lead": ["자막이 말보다 먼저 뜨는 시간(초)", "time"], "colors.brand": ["브랜드 색", "color"],
  "motion.stagger": ["차례로 나오는 간격(초)", "time"],
};

const at = (root: unknown, path: string): unknown => path.split(".").reduce<unknown>((node, key) => node && typeof node === "object" ? (node as Record<string, unknown>)[key] : undefined, root);
const range = (kind: Kind, value: number): [number, number] => Array.isArray(kind) ? kind
  : kind === "db" ? [value - 8, Math.min(0, value + 8)] : kind === "weight" ? [400, 900]
  : (([lo, hi]) => [Math.round(value * lo * 1000) / 1000, Math.round(value * hi * 1000) / 1000] as [number, number])(kind === "pos" ? [0.88, 1.12] : kind === "time" ? [0.4, 1.6] : [0.6, 1.4]);

/** The values of a format a person may change, with the canon value and the range a number may move in. */
export function themeKnobs(format: WebShortFormat): ThemeKnob[] {
  const look = format === "classic" ? null : `looks.${format}`;
  const named: [string, [string, Kind]][] = [
    ...(look ? Object.entries(LOOK).map(([path, def]) => [`${look}.${path}`, def] as [string, [string, Kind]]) : Object.entries(CLASSIC)),
    ...(look ? (["grounds", "styles"] as const).flatMap((group) => Object.entries(GROUND).flatMap(([ground, name]) =>
      Object.entries(IN_GROUND).map(([path, [label, kind]]) => [`${look}.${group}.${ground}.${path}`, [`${name} · ${label}`, kind]] as [string, [string, Kind]]))) : []),
    ...Object.entries(SHARED),
  ];
  return named.flatMap(([path, [label, kind]]): ThemeKnob[] => {
    const value = at(canon, path);
    if (kind === "color") return typeof value === "string" && HEX.test(value) ? [{ path, label, kind, canon: value }] : [];
    if (typeof value !== "number") return [];
    const [min, max] = range(kind, value);
    return [{ path, label, kind, canon: value, min, max }];
  });
}

/** How a screen shows the values: in five plain groups, each a slider that moves in whole steps inside the range. */
export const KNOB_GROUPS = ["글자", "색", "움직임", "소리", "위치"] as const;
export interface KnobView { path: string; label: string; color: boolean; group: typeof KNOB_GROUPS[number]; min: number | null; max: number | null; step: number }
export function knobView(knob: ThemeKnob): KnobView {
  const group = knob.kind === "db" || knob.path.includes(".music.") ? "소리" : knob.kind === "color" ? "색" : knob.kind === "pos" ? "위치" : knob.kind === "time" || Array.isArray(knob.kind) ? "움직임" : "글자";
  // whole numbers for sizes; hundredths for seconds and scales (thousandths when the first value has them, like 0.033)
  const step = knob.kind === "weight" ? 100 : Number.isInteger(knob.canon) && (knob.max ?? 0) - (knob.min ?? 0) > 5 ? 1 : Number.isInteger(Math.round(Number(knob.canon) * 1e6) / 1e4) ? 0.01 : 0.001;
  // the slider's ends are whole steps inside the range, so the first value sits on a step
  const end = (value: number | undefined, round: (n: number) => number) => value === undefined ? null : Math.round(round(value / step + (round === Math.ceil ? -1e-6 : 1e-6)) * step * 1000) / 1000;
  return { path: knob.path, label: knob.label, color: knob.kind === "color", group, min: end(knob.min, Math.ceil), max: end(knob.max, Math.floor), step };
}

/** A change as it may be kept: only named values of that format, a number inside its range (pulled to the nearer end), a color as #RRGGBB. */
export function cleanThemePatch(format: WebShortFormat, patch: Record<string, unknown>): ThemePatch {
  const knobs = new Map(themeKnobs(format).map((knob) => [knob.path, knob]));
  return Object.fromEntries(Object.entries(patch).flatMap(([path, raw]): [string, ThemeValue][] => {
    const knob = knobs.get(path);
    if (!knob) return [];
    if (knob.kind === "color") return typeof raw === "string" && HEX.test(raw.trim()) ? [[path, raw.trim().toUpperCase()]] : [];
    const digits = String(raw).replace(/[^0-9.+-]/g, "");
    const value = typeof raw === "number" ? raw : Number(digits);
    if (!Number.isFinite(value) || !/\d/.test(digits)) return [];   // words without a number change nothing
    const held = Math.min(knob.max!, Math.max(knob.min!, value));
    return [[path, knob.kind === "weight" ? Math.round(held / 100) * 100 : Math.round(held * 1000) / 1000]];
  }));
}
/** A patch without the values that equal what is under it (the channel bundle's value, else the canon): a value put back is no longer a change. */
export const trimThemePatch = (format: WebShortFormat, patch: ThemePatch, under: ThemePatch = {}): ThemePatch => {
  const canonOf = new Map(themeKnobs(format).map((knob) => [knob.path, knob.canon]));
  return Object.fromEntries(Object.entries(patch).filter(([path, value]) => canonOf.has(path) && (under[path] ?? canonOf.get(path)) !== value));
};
/** Which 지적 a change is (the bundle counts the same value and the same thing from two videos as 「같은 지적」). */
export const themeAspect = (knob: Pick<ThemeKnob, "kind">) => knob.kind === "size" ? "크기" : knob.kind === "color" ? "색" : knob.kind === "time" ? "시간" : knob.kind === "pos" ? "위치"
  : knob.kind === "weight" ? "글자" : Array.isArray(knob.kind) ? "움직임" : "그 밖";
/** What the render PC merges over theme.json (the worker's job.webTheme): the flat paths as nested groups. */
export function nestTheme(patch: ThemePatch): Record<string, unknown> {
  const root: Record<string, unknown> = {};
  for (const [path, value] of Object.entries(patch)) {
    const keys = path.split(".");
    keys.slice(0, -1).reduce<Record<string, unknown>>((node, key) => (node[key] ??= {}) as Record<string, unknown>, root)[keys.at(-1)!] = value;
  }
  return root;
}
/** 「목록 글자 크기 84 → 96」: one change as the screen and the notes show it. */
export const themeChangeLine = (knob: Pick<ThemeKnob, "label">, from: ThemeValue, to: ThemeValue) => `${knob.label} ${from} → ${to}`;
/** The channel bundle's scope of a web short's format (the bundle keeps values, not parts). */
export const webKitScope = (format: WebShortFormat | null | undefined) => `web_${format ?? "classic"}` as `web_${WebShortFormat}`;
export const WEB_KIT_SCOPES = WEB_SHORT_FORMAT_KEYS.map((key) => `web_${key}` as `web_${WebShortFormat}`);
export const formatOfWebScope = (scope: string): WebShortFormat | null => scope.startsWith("web_") && (WEB_SHORT_FORMAT_KEYS as readonly string[]).includes(scope.slice(4)) ? scope.slice(4) as WebShortFormat : null;
