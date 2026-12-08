// r5 부품 번호 (「영상 편집 반복 방식 v0.1」 ④⑤, 대표 2026-12-08): every storyboard scene read as the style guide r5 part it is
// drawn as (S01–S48 scenes, D01–D36 diagrams), so a 최종 검토 note can say 「12장면 S19 강조가 안 보임」 and the fixer reads that part's
// spec; and the parts a format starts from, which the storyboard card lists before the whole 도식 창고.
import { alignVersions, mapTime, type Cue } from "./youtube-process/compare.ts";

/** The lib_r5_* types the render PCs draw (engine pkg 2026-12-02 「3단계 3차」; the catalog names carry the same numbers). */
export const R5_LIB_PARTS: Record<string, string> = {
  lib_r5_intersect: "D01", lib_r5_difference: "D02", lib_r5_contain: "D03", lib_r5_combine3: "D04", lib_r5_contrast: "D05", lib_r5_before_after: "D06",
  lib_r5_balance: "D07", lib_r5_matrix: "D08", lib_r5_steps: "D09", lib_r5_branch: "D10", lib_r5_merge: "D11", lib_r5_parallel: "D12", lib_r5_cycle: "D13",
  lib_r5_feedback: "D14", lib_r5_spread: "D15", lib_r5_converge: "D16", lib_r5_pyramid: "D17", lib_r5_funnel: "D18", lib_r5_stairs: "D19", lib_r5_stack: "D20",
  lib_r5_tree: "D21", lib_r5_hub: "D22", lib_r5_layers: "D23", lib_r5_network: "D24", lib_r5_pairs: "D25", lib_r5_venn3: "D26", lib_r5_two_paths: "D27",
  lib_r5_concentric: "D28", lib_r5_spectrum: "D29", lib_r5_timeline: "D30", lib_r5_decision: "D31", lib_r5_bottleneck: "D32", lib_r5_iceberg: "D33",
  lib_r5_pillars: "D34", lib_r5_fishbone: "D35", lib_r5_swimlane: "D36",
  lib_r5_scope: "S06", lib_r5_toc: "S07", lib_r5_reasons: "S22", lib_r5_focus: "S18→S19", lib_r5_table: "S25",
};
// The engine's own scenes it redraws as r5 (3단계 1·2차, 2026-12-02); statement and quote split by their background below.
const SCENE_PARTS: Record<string, string> = { situation: "S01", hero: "S05", versus: "S24", list: "S34", summary: "S46", endscreen: "S48" };

/** The r5 number a scene is drawn as, "" for a part r5 does not have (the engine's stage and metaphor diagrams). */
export function myinPart(scene: Record<string, unknown>) {
  const type = String(scene.type ?? "");
  if (R5_LIB_PARTS[type]) return R5_LIB_PARTS[type];
  const dark = scene.bg === "dark";
  // S02 질문 타이포 (밝은 · 파랑) · S03 공감 한 줄 · S04 핵심 반전 + 보조 줄 (어두운 바탕)
  if (type === "statement") { const rows = scene.lines ?? scene.title; return !dark ? "S02" : Array.isArray(rows) && rows.length > 1 ? "S04" : "S03"; }
  if (type === "quote") return dark ? "S42" : "S41";
  return SCENE_PARTS[type] ?? "";
}

/** A format's starting parts: the part, the scene that draws it, and what it is for. */
type Part = [part: string, scene: string, note: string];
// 관점형 시작안 (문서 「이번 편집 규칙」 — 첫 편 뒤 실제로 쓴 부품으로 고친다). S33 has no scene of its own yet: D04 draws three parts.
const VIEW_PARTS: Part[] = [
  ["S01", "situation", "질문 후크 · 흑백 사진 + 질문 한 줄"], ["S02", "statement", "질문 · 핵심 한 줄(밝은 바탕)"],
  ["S03", "statement \"bg\": \"dark\" · 한 줄", "공감 한 줄"], ["S04", "statement \"bg\": \"dark\" · 보조 줄 + 핵심 줄", "핵심 반전"],
  ["S22", "lib_r5_reasons", "이유 세 가지"], ["S24", "versus", "A와 B 대비"], ["S33", "lib_r5_combine3", "세 요소 · 개념 분해(전용 장면이 아직 없어 D04 세 요소 결합으로 그립니다)"],
  ["S41", "quote", "근거 · 원문 인용(밝은 바탕)"], ["S46", "summary", "3줄 요약"],
  ["D01", "lib_r5_intersect", "교집합"], ["D05", "lib_r5_contrast", "대조"], ["D06", "lib_r5_before_after", "전후"],
  ["D09", "lib_r5_steps", "직선 단계"], ["D13", "lib_r5_cycle", "순환"], ["D33", "lib_r5_iceberg", "빙산 · 겉과 속"],
];

/** The card section (a blank line first) for a format with a starting bundle (관점형 only so far); parts the render PC cannot draw now are left out. */
export function myinPartsCardSection(format: "view" | "lecture" | null | undefined, drawable: readonly string[]) {
  if (format !== "view") return "";
  const can = new Set(drawable), rows = VIEW_PARTS.filter(([, scene]) => { const type = scene.split(" ")[0]; return !type.startsWith("lib_") || can.has(type); });
  return `\n## 기본 부품 묶음 — 관점형 ${rows.length}개 (「영상 편집 반복 방식 v0.1」 · 스타일 가이드 r5 번호)
- 장면은 먼저 이 묶음에서 고릅니다. 말하려는 관계가 묶음에 없을 때만 아래 도식 창고 전체에서 고릅니다.
${rows.map(([part, scene, note]) => `- ${part} ${note} → ${scene}`).join("\n")}
`;
}

const clock = (stamp: string) => { const [h = 0, m = 0, s = 0] = stamp.split(":").map(Number); return h * 3600 + m * 60 + s; };
/** The run's subtitle lines (ASS, voice time) as cues; tags and line breaks out, so they match the final's SRT lines. */
export const voiceCues = (lines: { start: string; end: string; text: string }[]): Cue[] =>
  lines.map((line) => ({ start: clock(line.start), end: clock(line.end), text: line.text.replace(/\{[^}]*\}/g, "").replace(/\\[Nn]/g, " ").trim() })).filter((cue) => cue.text);

/**
 * Where each scene starts in a finished video, with its r5 number: scene starts are voice times, and the finished video runs later by
 * every title, subscribe line and reel it stops for, so the subtitle lines both share carry each start over (the 버전 비교 anchors).
 */
export function finalSceneMarks(scenes: (Record<string, unknown> & { n: number; voiceStart: number | null })[], voice: Cue[], final: Cue[], duration: number) {
  const { anchors } = alignVersions(voice, final);
  if (!anchors.length) return [];
  return scenes.flatMap((scene) => scene.voiceStart === null ? [] : [{ n: scene.n, start: mapTime(scene.voiceStart, anchors, 0, duration), part: myinPart(scene) }]);
}
