// 베마이 관점형 장면표 (베이직한 마케팅 이야기, GPT 인계본 2026-12-14 §2 · §4): the staff AI gives every scene as the phrase it starts on, its
// screen (part), its one or two lines and the character's pose; the OS finds each phrase in the words and gives the renderer
// (tools/basic) seconds. The limits are the sample's widest lines (§2 견본 실측) and the parts it drew; the figure scenes (S02 그림) are
// drawn per episode by hand and are not in this list.
import { myinCueFinder } from "./myin-storyboard.ts";
import { wordIndex } from "./broll-storyboard.ts";

type Words = [number, number, string][];
export const BASIC_PARTS = {
  S01: "첫 대사 — 검은 화면 가운데 첫 발화 한 줄(1번 장면만)",
  S02: "중앙 문구 — 판단 · 반문만 남길 때, 가운데 1~2줄",
  S03: "인물과 문구 — 화자의 판단 · 개념 · 질문, 위 인물 + 가운데 1~2줄",
  S04: "인물과 손글씨 — 친구에게 던지는 질문, 위 인물 + 손글씨 1~2줄",
  S10: "말풍선 — 속말 · 남의 조언과 화자의 해석, 왼쪽 말풍선(bubble) + 오른쪽 인물 + 가운데 1~2줄",
  S11: "말풍선과 간판 — 질문에 실제 문구를 답으로, 말풍선(bubble) · 인물 먼저, 간판 한 줄은 reveal에",
  D05: "두 문장 비교 — 두 기준이 맞설 때, 항목명(labels)과 답을 한 줄씩 2줄, 둘째 줄은 reveal에",
  S24: "전후 — 전후 판단을 나란히, 가운데 1~2줄(S02 배치)",
  S46: "정리 — 마무리, 위 인물 + 가운데 1~2줄",
} as const;
export type BasicPart = keyof typeof BASIC_PARTS;
export const BASIC_POSES = { talk: "설명", think: "생각 · 질문", point: "짚기 · 개념", worry: "의문 · 막힘" } as const;
export type BasicPose = keyof typeof BASIC_POSES;
const CHARACTER = new Set<BasicPart>(["S03", "S04", "S10", "S11", "S46"]);
/** Letters a line (stars not counted), a bubble, a sign, a D05 line with its label; seconds a scene. */
export const BASIC = { line: 21, hand: 20, bubble: 13, sign: 16, compare: 23, label: 4, min: 1.5, max: 15 } as const;
// 화면 스타일 r11 (디자이너 가이드 r11, 2026-12-15): the same parts, a background by role on every scene, the guide's type sizes. A run made
// before it (no look) stays v6. The limits are 페이퍼로지 7Bold at 112px (검은 화면 한 줄) in x160–1760, Pretendard Medium 46px for 상황.
export type BasicLook = "r11";
export const BASIC_BGS = { black: "검정 — 질문을 혼자 읽을 때", red: "메인 레드 — 장 전환(생각의 순서가 뒤집힐 때), 짧은 말만 · 강조 없음", white: "흰색 — 해 볼 방법(제안)", gray: "밝은 회색 — 정보 · 비교 · 과정" } as const;
export type BasicBg = keyof typeof BASIC_BGS;
export const BASIC_R11 = { core: 15, situation: 30, sign: 15, compare: 13, bubble: 18 } as const;

export interface BasicScene { from: number; to: number; at: string; part: BasicPart; lines: string[]; pose?: BasicPose; bubble?: string; reveal?: number;
  highlight?: number; labels?: [string, string]; bg?: BasicBg }
export interface BasicStory { renderer: "basic"; look?: BasicLook; duration: number; scenes: BasicScene[]; subtitles: [number, number, string][] }
const round = (n: number) => Math.round(n * 1000) / 1000;
const letters = (s: string) => s.replace(/\*/g, "").length;

export function checkBasic(value: unknown, input: { words: Words; durationSeconds: number; look?: BasicLook }) {
  const r11 = input.look === "r11";
  const issues: string[] = [], fuzzy: string[] = [];
  const scenes = Array.isArray((value as { scenes?: unknown })?.scenes) ? (value as { scenes: Record<string, unknown>[] }).scenes : [];
  if (scenes.length < 2) return { issues: ["scenes가 비었거나 하나뿐이에요."], fuzzy, story: null };
  const find = myinCueFinder(input.words), idx = wordIndex(input.words);
  const hit = (phrase: string, pos: number, where: string) => {
    const h = find(phrase, pos, 2500);
    if (!h) { issues.push(`${where} 문구 못 찾음: ${phrase}`); return null; }
    if (h.fuzzy) fuzzy.push(`${where} ${phrase}`);
    return { char: h.at, at: input.words[idx.at(h.at)][0] };
  };
  let pos = 0;
  const starts = scenes.map((sc, n) => { const s = hit(String(sc.at ?? ""), pos, `[장면 ${n + 1}]`); if (s) pos = s.char + 1; return s; });
  const out = scenes.map((sc, n): BasicScene => {
    const where = `[장면 ${n + 1}]`, part = String(sc.part ?? "") as BasicPart, at = String(sc.at ?? "");
    const lines = Array.isArray(sc.lines) ? sc.lines.map((l) => String(l).trim()) : [];
    const from = n === 0 ? 0 : starts[n]?.at ?? 0, to = starts.slice(n + 1).find(Boolean)?.at ?? input.durationSeconds;
    const scene: BasicScene = { from: round(from), to: round(to), at, part, lines };
    if (!(part in BASIC_PARTS)) { issues.push(`${where} part는 ${Object.keys(BASIC_PARTS).join(" · ")} 중 하나예요(지금 ${part || "(비어 있음)"}).`); return scene; }
    if ((n === 0) !== (part === "S01")) issues.push(n === 0 ? `${where} 첫 장면은 S01(첫 대사)이에요.` : `${where} S01은 첫 장면에만 써요.`);
    if (n === 0 && starts[0] && starts[0].char > 0) issues.push(`${where} 첫 장면 at은 원고 첫 말이에요.`);
    if (starts[n] && n < scenes.length - 1 && to - from < BASIC.min) issues.push(`${where} ${round(to - from)}초뿐이에요 — 앞뒤 장면과 합치거나 시작 문구를 바꿔요.`);
    if (starts[n] && to - from > BASIC.max) issues.push(`${where} ${round(to - from)}초 동안 한 화면이에요 — 판단이 바뀌는 말에서 나눠요(${BASIC.max}초까지).`);
    const want = part === "D05" ? [2, 2] : part === "S11" ? [1, 1] : [1, 2];
    if (lines.length < want[0] || lines.length > want[1] || lines.some((l) => !l)) issues.push(`${where} ${part}는 lines ${want[0] === want[1] ? want[0] : `${want[0]}~${want[1]}`}줄이에요(지금 ${lines.length}줄).`);
    lines.forEach((l, k) => {
      if (l.split("*").length % 2 === 0) issues.push(`${where} ${k + 1}번째 줄의 강조 별표(*)가 짝이 안 맞아요: ${l}`);
      const most = r11 ? (part === "S11" ? BASIC_R11.sign : part === "D05" ? BASIC_R11.compare : lines.length === 2 && k === 0 && part !== "S04" ? BASIC_R11.situation : BASIC_R11.core)
        : part === "S04" ? BASIC.hand : part === "S11" ? BASIC.sign : part === "D05" ? BASIC.compare - 1 - letters(String((sc.labels as unknown[] | undefined)?.[k] ?? "")) : BASIC.line;
      if (letters(l) > most) issues.push(`${where} ${k + 1}번째 줄은 ${most}자까지예요(지금 ${letters(l)}자): ${l}`);
    });
    if (part === "S10" || part === "S11") {
      const bubble = String(sc.bubble ?? "").trim();
      const most = r11 ? BASIC_R11.bubble : BASIC.bubble;
      if (!bubble || bubble.length > most) issues.push(`${where} 말풍선(bubble)은 1~${most}자예요(지금 ${bubble.length}자).`);
      scene.bubble = bubble;
    }
    if (part === "D05") {
      const labels = Array.isArray(sc.labels) ? sc.labels.map((l) => String(l).trim()) : ["A", "B"];
      if (labels.length !== 2 || labels.some((l) => !l || l.length > BASIC.label)) issues.push(`${where} 항목명(labels)은 두 개, 각 1~${BASIC.label}자예요.`);
      scene.labels = [labels[0] ?? "A", labels[1] ?? "B"];
    }
    if (CHARACTER.has(part)) {
      const pose = String(sc.pose ?? "talk") as BasicPose;
      if (!(pose in BASIC_POSES)) issues.push(`${where} pose는 ${Object.keys(BASIC_POSES).join(" · ")} 중 하나예요(지금 ${pose}).`);
      scene.pose = pose;
    }
    if (r11) {
      const bg = String(sc.bg ?? "") as BasicBg;
      if (!(bg in BASIC_BGS)) issues.push(`${where} bg(배경)는 ${Object.keys(BASIC_BGS).join(" · ")} 중 하나예요(지금 ${bg || "(비어 있음)"}).`);
      else {
        scene.bg = bg;
        // the four poses are drawn for black (white outlines); light-background art is the designer's 원화 (stage 3)
        if (CHARACTER.has(part) && bg !== "black") issues.push(`${where} 인물이 나오는 ${part}는 지금 검정 바탕만 써요(지금 그림은 검은 바탕용).`);
        if (bg === "red" && [...lines, String(sc.bubble ?? "")].some((l) => l.includes("*"))) issues.push(`${where} 메인 레드 바탕에는 강조(*)를 쓰지 않아요 — 한 장면에 레드 한 가지.`);
      }
    }
    for (const key of ["reveal", "highlight"] as const) {
      const phrase = String(sc[key] ?? "").trim();
      if (!phrase) continue;
      if (key === "highlight" && part !== "D05") { issues.push(`${where} highlight는 D05에만 써요.`); continue; }
      const h = starts[n] ? hit(phrase, starts[n]!.char, `${where} ${key}`) : null;
      if (h && (h.at <= from || h.at >= to)) issues.push(`${where} ${key} 문구가 이 장면 안에 없어요: ${phrase}`);
      else if (h) scene[key] = round(h.at);
    }
    if ((part === "D05" || part === "S11") && scene.reveal === undefined) issues.push(`${where} ${part}는 ${part === "D05" ? "둘째 줄" : "간판"}이 뜨는 말(reveal)이 필요해요.`);
    return scene;
  });
  return { issues, fuzzy, story: issues.length ? null : { renderer: "basic" as const, ...(r11 ? { look: "r11" as const } : {}), duration: round(input.durationSeconds), scenes: out, subtitles: [] } satisfies BasicStory };
}
