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

// 채널 스타일 보드 (설계 v0.1 §3-1, 대표 2026-12-08): the 부품 창고 every channel picks its bundle from — the r5 originals (S01–S48 ·
// D01–D36) and the other diagrams the render PC reports. Kinds T · M · X · B · A have no parts yet (2단계 measures them from references).
export type StylePartKind = "S" | "D" | "T" | "M" | "X" | "B" | "A";
export const STYLE_PART_KINDS: [StylePartKind, string][] = [["S", "장면"], ["D", "도식"], ["T", "자막"], ["M", "움직임"], ["X", "전환"], ["B", "B-roll"], ["A", "소리"]];
const S_NAMES = ("질문 후크|질문 타이포|공감 한 줄|핵심 반전|오프닝 제목 카드|범위 안내|목차 · 지금 위치|챕터 전환|인물 사례 소개|사례 화면 인서트|3가지 선택지|모바일 화면 인서트"
  + "|메모 · 기록|두 인물 나란히|인물 · 상황 대화|집중 · 생각 분리|인터뷰 이름표|흔한 원인 나열|진짜 기준 짚기|원인 수렴|오해 · 재해석|이유 세 가지|순환 반복|A와 B 대비"
  + "|비교표|얻는 것 · 내려놓는 것|전후 변화|갈림길 → 결론|선택 분기|관계도|겹치는 영역|2×2 위치 잡기|세 요소 · 개념 분해|항목별 설명 목록|용어 정의|단계 · 과정|시간 흐름"
  + "|확대 · 부분 강조|숫자 하나 강조|수치 비교 · 막대|근거 · 원문 인용|말 인용 · 어두운 바탕|시청자에게 묻기|시청자 댓글 소개|체크리스트|3줄 요약|다음 행동|엔드 화면").split("|");
const D_NAMES = ("교집합|차집합|포함|세 요소 결합|대조|전후|균형|2×2 매트릭스|직선 단계|분기|병합|병렬 진행|순환|피드백|확산|수렴|피라미드|역피라미드|계단|누적|트리|허브"
  + "|레이어|연결망|번호 대응표|삼중 교집합|이중 경로|동심원|스펙트럼|타임라인|의사결정|병목|빙산|기둥|원인 · 결과|스윔레인").split("|");
/** The storyboard scene the render PC draws an r5 part as (with the field that picks its look); a part without one needs engine work. */
const PART_SCENE: Record<string, string> = {
  ...Object.fromEntries(Object.entries(R5_LIB_PARTS).filter(([, part]) => part.startsWith("D")).map(([type, part]) => [part, type])),
  S01: "situation", S02: "statement", S03: "statement \"bg\": \"dark\" · 한 줄", S04: "statement \"bg\": \"dark\" · 보조 줄 + 핵심 줄", S05: "hero", S06: "lib_r5_scope",
  S07: "lib_r5_toc", S18: "lib_r5_focus", S19: "lib_r5_focus", S22: "lib_r5_reasons", S24: "versus", S25: "lib_r5_table", S33: "lib_r5_combine3", S34: "list",
  S41: "quote", S42: "quote \"bg\": \"dark\"", S46: "summary", S48: "endscreen",
};
export interface StylePart { id: string; kind: StylePartKind; name: string; source: "r5" | "engine"; scene: string }
const pad = (n: number) => String(n).padStart(2, "0");
export const R5_PARTS: StylePart[] = [
  ...S_NAMES.map((name, i) => ({ id: `S${pad(i + 1)}`, kind: "S" as const, name, source: "r5" as const, scene: PART_SCENE[`S${pad(i + 1)}`] ?? "" })),
  ...D_NAMES.map((name, i) => ({ id: `D${pad(i + 1)}`, kind: "D" as const, name, source: "r5" as const, scene: PART_SCENE[`D${pad(i + 1)}`] ?? "" })),
];
/** The whole 창고: r5, then the render PC's own diagrams r5 does not number (their type is their id). */
export function stylePartsOf(catalog: readonly { type: string; name: string }[]): StylePart[] {
  const r5 = new Set(Object.keys(R5_LIB_PARTS));
  return [...R5_PARTS, ...catalog.filter((item) => !r5.has(item.type)).map((item) => ({ id: item.type, kind: "D" as const, name: item.name, source: "engine" as const, scene: item.type }))];
}
/** 「지금 엔진이 그릴 수 있음」: the part has a scene, and a lib_ scene is in the render PC's list. */
export const partDrawable = (part: Pick<StylePart, "scene">, drawable: ReadonlySet<string>) => Boolean(part.scene) && (!part.scene.startsWith("lib_") || drawable.has(part.scene.split(" ")[0]));

/** 관점형's starting bundle as a channel draft (the 기본 채널's first 관점형 묶음 on the board). */
export const VIEW_BUNDLE = VIEW_PARTS.map(([id, , note]) => ({ id, note }));

/** A confirmed channel bundle as a video pinned it (lib/youtube-process/channel-style.ts ChannelKit). */
export interface KitForCard { channel: string; scopeLabel: string; version: number; parts: { id: string; note: string }[]; defaults: Record<string, string> }

/**
 * The card section (a blank line first): a confirmed channel bundle when the video has one, else the format's starting bundle (관점형 only)
 * — so a channel without a bundle works as before. Parts the render PC cannot draw now are left out.
 */
export function myinPartsCardSection(format: "view" | "lecture" | null | undefined, drawable: readonly string[], kit?: KitForCard | null) {
  const can = new Set(drawable);
  if (kit) {
    const parts = stylePartsOf([]), byId = new Map(parts.map((part) => [part.id, part]));
    const rows = kit.parts.map((row) => ({ ...row, part: byId.get(row.id) ?? (row.id.startsWith("lib_") ? { id: row.id, name: row.id, scene: row.id } : null) }));
    const ok = rows.filter((row) => row.part && partDrawable(row.part, can)), later = rows.filter((row) => !ok.includes(row));
    const defaults = Object.entries(kit.defaults).filter(([, value]) => value.trim());
    return `\n## 채널 묶음 — 「${kit.channel}」 ${kit.scopeLabel} v${kit.version} (${ok.length}개 · 채널 스타일 보드에서 확정)
- 장면은 먼저 이 묶음에서 고르고, 부품 옆 메모를 지킵니다. 말하려는 관계가 묶음에 없을 때만 아래 도식 창고 전체에서 고릅니다.
${ok.map((row) => `- ${row.id.startsWith("lib_") ? "" : `${row.id} `}${row.part!.name} → ${row.part!.scene}${row.note ? ` · 메모: ${row.note}` : ""}`).join("\n")}
${later.length ? `- 엔진이 아직 못 그리는 부품 ${later.length}개(${later.map((row) => row.id).join(" · ")})는 고르지 않습니다.\n` : ""}${defaults.length ? `### 채널 기본값 (모든 장면)\n${defaults.map(([key, value]) => `- ${key}: ${value}`).join("\n")}\n` : ""}`;
  }
  if (format !== "view") return "";
  const rows = VIEW_PARTS.filter(([, scene]) => { const type = scene.split(" ")[0]; return !type.startsWith("lib_") || can.has(type); });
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
