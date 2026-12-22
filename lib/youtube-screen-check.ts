// 화면 자동 검사 (owner 2026-10-29, ④): GPT reads the render PC's 점검 시트 — Logan's preview() lays one frame per scene in a
// 3 × 4 grid with "#n" in red at each cell's bottom left — and names the scenes a person should look at before the full video.
import { z } from "zod";
import type { YpScreenCheck } from "./youtube-process/stages.ts";

export const SCREEN_KINDS = ["넘침", "겹침", "잘림", "빈 화면", "깨진 글자", "로고", "글자 많음", "가림 가능", "기타"] as const;

/** Each scene's type and its words (cut short), so GPT can say which storyboard field to change. */
/** B-roll 「black: ""」 (대표 2026-11-29): a black screen with only the bottom subtitle, the pause between clips the reference videos have — on purpose. */
const isRest = (scene: Record<string, unknown>) => typeof scene.black === "string" && !scene.black.trim();
export function sceneHints(scenes: Record<string, unknown>[]) {
  const words = (value: unknown): string[] => typeof value === "string" ? [value] : Array.isArray(value) ? value.flatMap(words)
    : value && typeof value === "object" ? Object.entries(value).filter(([key]) => !/^(image|images|file|photo|cam|t|t\d|at|src|url|key|focus_[xy])$/i.test(key)).flatMap(([, item]) => words(item)) : [];
  return scenes.map((scene, i) => isRest(scene) ? `#${i + 1} 검은 화면 · 자막만 두는 쉼(일부러 비움)`
    : `#${i + 1} ${String(scene.type ?? (typeof scene.black === "string" ? "검은 화면 글자" : ""))}: ${words(scene).join(" / ").replace(/\s+/g, " ").slice(0, 160)}`).join("\n");
}
/**
 * 생산성 2번 (2026-12-07): the check called those pauses 「자막만 남은 검은 화면」 on every B-roll draft (10~21 a run). They are left out of
 * the result whatever GPT says, so the list holds only real problems.
 */
export function withoutRests<T extends { scenes: { scene: number; kind: string; issue: string }[] }>(result: T, scenes: Record<string, unknown>[]): T {
  return { ...result, scenes: result.scenes.filter((item) => !(scenes[item.scene - 1] && isRest(scenes[item.scene - 1]) && (item.kind === "빈 화면" || /검은|검정|비어|빈 화면|자막만/.test(item.issue)))) };
}

/** `columns`: how the sheet is laid (3 × 4 by the longform engine, 4 × 3 with a plain number by our renderers). */
export function screenPrompt(hints: string, short: boolean, columns: 3 | 4 = 3) {
  return `영상 하나의 점검 시트${short ? "(세로 숏폼)" : ""}입니다. 시트 한 장에 장면이 ${columns === 4 ? "4열(가로로 4칸씩)" : "3열 × 4행"}으로 들어 있고, 칸마다 ${columns === 3 ? "왼쪽 아래 빨간 「#번호」가" : short ? "왼쪽 아래 상자 안 숫자가" : "왼쪽 위 숫자가"} 장면 번호입니다(오프닝처럼 한 장면이 여러 칸이면 같은 번호). 칸은 그 장면이 거의 끝난 한 순간입니다(예전 시트의 뒤쪽 칸은 조금 이른 순간이라 글자가 차례로 나오는 중일 수 있어요).

시청자 눈에 문제로 보일 장면만 골라 주세요. 볼 것:
- 넘침: 글자가 카드 · 상자 · 말풍선 · 화면 밖으로 나감
- 겹침: 글자끼리, 글자와 그림, 화면 글자와 아래 자막이 겹침
- 잘림: 인물 사진의 얼굴 · 머리 · 몸이 어색하게 잘림, 글자가 잘려 끝이 안 보임
- 빈 화면: 아무것도 없거나 회색 자리표시(사진을 못 받은 자리)만 있음. 제목만 있고 본문이 아직 없는 칸, 따옴표만 있는 칸은 글자가 나오는 중이라 적지 않음
- 깨진 글자: □ 같은 깨진 글자, 파일 이름 · 코드 · 영어 변수 이름이 화면에 보임
- 로고: 화면 구석의 MYIN 로고 · 표기 (진단 광고 · 마이인 사이트 화면 장면은 괜찮음)
- 글자 많음: 한 화면에 글자가 너무 많아 한눈에 안 읽힘
${short ? "- 가림 가능: 꼭 읽어야 할 글자 · 버튼 문구가 화면 맨 위 14% 안이나 맨 아래 35% 안에 있음(릴스 · 쇼츠의 버튼 · 설명이 덮을 수 있는 자리 — 기기마다 달라 확정이 아닌 참고). 위 제목 띠처럼 원래 그 자리에 두는 것은 적지 않음\n" : ""}- 기타: 위에 없지만 분명히 이상한 것

지킬 것
- 확실히 보이는 것만 적습니다. 작아서 판단이 어려우면 적지 않습니다. 디자인 취향(색 · 글꼴 · 배치 선호)은 적지 않습니다.
- 아래 목록에 「자막만 두는 쉼(일부러 비움)」으로 적힌 검은 화면은 일부러 비운 장면이라 빈 화면으로 적지 않습니다.
- issue는 무엇이 어디서 문제인지 한 문장, fix는 장면 기획표에서 바꿀 것 한 문장(예: 「항목을 3개로 줄여요」, 「제목을 12자 안으로」, 「사진 세로 위치를 위로」).
- 문제가 없으면 scenes는 빈 목록입니다. note에는 전체를 한 줄로 적습니다.
- 쉬운 한국어로 씁니다.

아래는 장면 기획표의 장면 종류와 글자입니다(참고용 — 번호가 시트와 한두 칸 어긋날 수 있어 시트의 번호를 기준으로 씁니다).
${hints}`;
}

/** 카드뉴스 화면 검사 (설계서 §4-3): the confirmed cards as drawn, one image per card in order; the same kinds, schema and parser. */
export function cardScreenPrompt(hints: string) {
  return `인스타 카드뉴스 한 편의 카드 그림입니다. 그림이 카드 순서대로 붙어 있고, 첫 그림이 1번 카드입니다(4:5 세로, 1080 × 1350).

올리기 전에 사람이 다시 봐야 할 카드만 골라 주세요. 볼 것:
- 넘침: 글자가 칸 · 카드 밖으로 나가거나 다른 칸을 침범함
- 겹침: 글자끼리, 글자와 장식이 겹침
- 잘림: 글자가 잘려 끝이 안 보임
- 빈 화면: 칸이 비어 있거나 내용 없이 틀만 있음
- 깨진 글자: □ 같은 깨진 글자, 영어 변수 이름 · 코드가 보임
- 글자 많음: 한 장에 글자가 너무 많아 한눈에 안 읽힘
- 기타: 배경과 글자 색이 비슷해 읽기 어려움 등, 위에 없지만 분명히 이상한 것

지킬 것
- 확실히 보이는 것만 적습니다. 디자인 취향(색 · 글꼴 · 배치 선호)과 마지막 카드의 계정 이름 · 로고는 적지 않습니다.
- scene에는 카드 번호를 씁니다. issue는 무엇이 어디서 문제인지 한 문장, fix는 카드 만들기에서 바꿀 것 한 문장(예: 「설명을 40자 안으로 줄여요」, 「항목을 하나 빼요」).
- 문제가 없으면 scenes는 빈 목록입니다. note에는 전체를 한 줄로 적습니다.
- 쉬운 한국어로 씁니다.

아래는 카드마다의 종류와 글자입니다(참고용).
${hints}`;
}

export const SCREEN_SCHEMA = { type: "object", additionalProperties: false, required: ["scenes", "note"], properties: {
  scenes: { type: "array", items: { type: "object", additionalProperties: false, required: ["scene", "kind", "issue", "fix"], properties: {
    scene: { type: "integer" }, kind: { type: "string", enum: [...SCREEN_KINDS] }, issue: { type: "string" }, fix: { type: "string" } } } },
  note: { type: "string" } } };

const resultSchema = z.object({ scenes: z.array(z.object({ scene: z.number().int(), kind: z.string(), issue: z.string(), fix: z.string() })), note: z.string() });
const cut = (text: string, size = 300) => text.trim().slice(0, size);

/** GPT's answer as the stored check: scenes that exist, one line each, in scene order, at most 120 (a problem on every scene of a
 * 60-scene video, plus others); null when it is not that. */
export function parseScreen(text: string, sceneCount: number): Pick<YpScreenCheck, "scenes" | "note"> | null {
  let parsed: z.infer<typeof resultSchema>;
  try { parsed = resultSchema.parse(JSON.parse(text)); } catch { return null; }
  const scenes = parsed.scenes.filter((item) => item.scene >= 1 && (!sceneCount || item.scene <= sceneCount + 2) && item.issue.trim())
    .map((item) => ({ scene: item.scene, kind: (SCREEN_KINDS as readonly string[]).includes(item.kind) ? item.kind : "기타", issue: cut(item.issue), fix: cut(item.fix) }))
    .sort((a, b) => a.scene - b.scene).slice(0, 120);
  return { scenes, note: cut(parsed.note, 400) };
}

/** The card's lines: the same problem on many scenes (a logo on every scene) is one line with its scenes, not one line each. */
export function groupScreenIssues(scenes: YpScreenCheck["scenes"]) {
  const groups = new Map<string, { kind: string; issue: string; fix: string; scenes: number[] }>();
  for (const item of scenes) {
    const key = `${item.kind}\u0000${item.issue}\u0000${item.fix}`;
    const group = groups.get(key) ?? { kind: item.kind, issue: item.issue, fix: item.fix, scenes: [] };
    if (!group.scenes.includes(item.scene)) group.scenes.push(item.scene);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => a.scenes.length - b.scenes.length || a.scenes[0] - b.scenes[0]);
}

/**
 * 바뀐 장면만 (요청 3번, 2026-11-17): sheets drawn from earlier ones (prepared.kept, [now, then]) whose check is the one stored — GPT looks
 * only at the sheets with a scene drawn again, and the stored lines of the kept scenes come along under their numbers now. Null: all of it.
 */
export function carriedScreens(prepared: { kept?: [number, number][]; from?: { runId: string; at: string }; cells?: number[] } | undefined,
  stored: YpScreenCheck, urls: string[]) {
  if (!prepared?.kept?.length || !prepared.from || !prepared.cells || stored.state !== "done" || stored.runId !== prepared.from.runId || stored.sheetsAt !== prepared.from.at) return null;
  const now = new Map(prepared.kept), then = new Map(prepared.kept.map(([n, o]) => [o, n] as const));
  const cells = prepared.cells;
  const fresh = [...new Set(cells)].filter((n) => !now.has(n));
  return { fresh, kept: now.size, urls: urls.filter((_, k) => cells.slice(k * 12, k * 12 + 12).some((n) => !now.has(n))),
    carried: stored.scenes.flatMap((item) => then.has(item.scene) ? [{ ...item, scene: then.get(item.scene)! }] : []), note: stored.note };
}
