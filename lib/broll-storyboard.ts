// B-roll 기획표 (「B-roll 에세이형 정본」 §2): the staff AI gives every scene as the phrase it starts on and one warehouse clip (or a black
// card with a line), plus the big handwritten lines by the phrase they appear on. The OS finds each phrase in the words, gives the
// renderer seconds and the clip's file and start, and sends back what would not work: a clip the warehouse does not have or keeps off
// screen, the same clip twice, the same place three times in a row, a clip shorter than its scene. How often and what to say is the
// canon's; the numbers here are only the ones the renderer needs.
import { myinCueFinder, myinNorm } from "./myin-storyboard.ts";
import { subtitleLines } from "./myin-subtitles.ts";
import { BROLL_AMBIENCE_FILES, BROLL_ORIGIN_MAX, BROLL_REST_VIDEOS, BROLL_TRACKS, brollOrigin } from "./broll.ts";

type Words = [number, number, string][];
export interface BrollClipInfo { file: string; start: number; end: number; place: string; excluded: boolean; reason: string; tagged?: boolean }
export interface BrollStory {
  renderer: "broll"; duration: number;
  /** sound: the place sound under that scene (BROLL_AMBIENCE, 대표 2026-11-30); the renderer plays a run of the same sound as one bed. */
  scenes: (({ from: number; to: number; at: string; id: string; clip: string; in: number; place: string; diagram?: BrollDiagram } | { from: number; to: number; at: string; black: string }) & { sound?: string })[];
  hand: { from: number; to: number; at: string; text: string }[];
  music: { from: number; at: string; track: string; start: number }[];
  subtitles: [number, number, string][];
}

/** 스톡 위 도식 (대표 2026-12-07): a clip scene dimmed, white lines and short words drawn in as each item's phrase is said. */
export interface BrollDiagram { kind: BrollDiagramKind; items: { from: number; at: string; text: string }[] }
export type BrollDiagramKind = keyof typeof BROLL_DIAGRAM.kinds;
// items per kind (정의 A = B · 목록 1·2·3 · 비교 왼쪽 | 오른쪽 · 흐름 → → →); the seconds keep it readable, where they go is the canon's.
// 대표 2026-12-08 「스톡이 너무 많아, 도식이 훨씬 많이 — 거슬리지 않을 정도로」 (정본 v0.13 §2): about one a minute, at most
// perMinute × minutes (16 at most), gap seconds with no diagram between two, and never the same kind twice in a row.
export const BROLL_DIAGRAM = { kinds: { define: [2, 2], list: [2, 3], compare: [2, 2], flow: [2, 4] }, chars: 12, min: 4, max: 8, read: 1.5,
  perMinute: 1.3, cap: 16, gap: 20 } as const;
export const brollDiagramMost = (seconds: number) => Math.min(BROLL_DIAGRAM.cap, Math.max(1, Math.floor(seconds / 60 * BROLL_DIAGRAM.perMinute)));
export const BROLL_SCENE = { min: 1.5, max: 20 };   // seconds on screen (reference videos: median 7~9, p75 11~20; these only stop flicker and a stuck picture)
// A scene longer than its piece plays on into the next pieces of the same source (import.py cuts files into contiguous <source>-NNN pieces).
export const BROLL_RUN = 3;
const nextPiece = (id: string) => id.replace(/-(\d{3})$/, (_, n: string) => `-${String(Number(n) + 1).padStart(3, "0")}`);
export const BROLL_HAND = { max: 22, seconds: 4, min: 1.8 };
export const BROLL_CARD_MAX = 40;
export const BROLL_MUSIC = { most: 6, apart: 60 };   // track changes: a cap and the least seconds between two (the renderer fades each one)
const round = (n: number) => Math.round(n * 100) / 100;

function wordIndex(words: Words) {
  const offsets: number[] = [];
  let length = 0;
  for (const [, , word] of words) { offsets.push(length); length += myinNorm(word).length; }
  return { length, at: (char: number) => { let lo = 0, hi = offsets.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (offsets[mid] <= char) lo = mid; else hi = mid - 1; } return lo; } };
}

/** The B-roll storyboard as the renderer takes it, or the problems for the staff AI (subtitles are added from stage 1's at the claim). */
export function checkBroll(value: unknown, input: { words: Words; durationSeconds: number; clips: Map<string, BrollClipInfo>; resting?: Set<string> }) {
  const issues: string[] = [], fuzzy: string[] = [];
  const board = (value ?? {}) as { scenes?: unknown; hand?: unknown; music?: unknown };
  const scenes = Array.isArray(board.scenes) ? board.scenes as Record<string, unknown>[] : [];
  const hands = Array.isArray(board.hand) ? board.hand as Record<string, unknown>[] : [];
  if (scenes.length < 2) return { issues: ["scenes가 비었거나 하나뿐이에요."], story: null, fuzzy };
  const find = myinCueFinder(input.words), idx = wordIndex(input.words);
  const second = (phrase: string, pos: number, limit: number, where: string) => {
    const hit = find(phrase, pos, limit);
    if (!hit) { issues.push(`${where} 문구 못 찾음: ${phrase}`); return null; }
    if (hit.fuzzy) fuzzy.push(`${where} ${phrase}`);
    return { char: hit.at, at: input.words[idx.at(hit.at)][0] };
  };
  function brollDiagram(d: Record<string, unknown>, where: string, char: number, from: number, to: number): BrollDiagram | undefined {
    const kind = String(d?.kind ?? "") as BrollDiagramKind, range = BROLL_DIAGRAM.kinds[kind];
    const items = Array.isArray(d?.items) ? d.items as Record<string, unknown>[] : [];
    const before = issues.length;
    if (!range) { issues.push(`${where} 도식 kind는 ${Object.keys(BROLL_DIAGRAM.kinds).join(" · ")} 중 하나예요(지금 ${kind || "(비어 있음)"}).`); return; }
    if (items.length < range[0] || items.length > range[1]) issues.push(`${where} 도식 ${kind}는 항목 ${range[0] === range[1] ? range[0] : `${range[0]}~${range[1]}`}개예요(지금 ${items.length}개).`);
    if (to - from < BROLL_DIAGRAM.min || to - from > BROLL_DIAGRAM.max) issues.push(`${where} 도식 장면은 ${BROLL_DIAGRAM.min}~${BROLL_DIAGRAM.max}초예요(지금 ${round(to - from)}초).`);
    let pos = char;
    const out = items.map((item, k) => {
      const text = String(item.text ?? "").trim(), at = String(item.at ?? "");
      if (!text || text.length > BROLL_DIAGRAM.chars) issues.push(`${where} 도식 항목 ${k + 1}은 1~${BROLL_DIAGRAM.chars}자로 써요(지금 ${text.length}자).`);
      const hit = find(at, pos, 600), second = hit ? input.words[idx.at(hit.at)][0] : -1;
      if (!hit || second >= to) { issues.push(`${where} 도식 항목 ${k + 1} 문구를 이 장면 안에서 못 찾음: ${at}`); return { from: 0, at, text }; }
      if (hit.fuzzy) fuzzy.push(`${where} 도식 ${at}`);
      pos = hit.at + 1;
      return { from: round(Math.max(from, second)), at, text };
    });
    const last = out.at(-1);
    if (issues.length === before && last && to - last.from < BROLL_DIAGRAM.read) issues.push(`${where} 도식 마지막 항목이 장면 끝 ${round(to - last.from)}초 전에 나와 읽을 틈이 없어요 — 더 앞 문구로 옮겨요.`);
    return issues.length === before ? { kind, items: out } : undefined;
  }
  let pos = 0;
  const starts = scenes.map((sc, n) => { const s = second(String(sc.at ?? ""), pos, 2500, `[장면 ${n + 1}]`); if (s) pos = s.char + 1; return s; });
  const seen = new Map<string, number>();
  const origins = new Map<string, number>();
  const out: BrollStory["scenes"] = scenes.map((sc, n) => {
    const where = `[장면 ${n + 1}]`, at = String(sc.at ?? ""), sound = typeof sc.sound === "string" && sc.sound ? sc.sound : "";
    if (sound && !BROLL_AMBIENCE_FILES.includes(sound)) issues.push(`${where} 목록에 없는 장소 소리: ${sound}`);
    const withSound = <T extends object>(scene: T) => sound ? { ...scene, sound } : scene;
    const from = n === 0 ? 0 : starts[n]?.at ?? 0, to = starts.slice(n + 1).find(Boolean)?.at ?? input.durationSeconds;
    if (starts[n] && n < scenes.length - 1 && to - from < BROLL_SCENE.min) issues.push(`${where} ${round(to - from)}초뿐이에요 — 앞뒤 장면과 합치거나 시작 문구를 바꿔요.`);
    if (starts[n] && to - from > BROLL_SCENE.max) issues.push(`${where} ${round(to - from)}초 동안 한 클립이 머물러요 — 두 장면으로 나눠요.`);
    if (typeof sc.black === "string") {
      const text = sc.black.trim();
      // black: "" is a black screen with only the bottom subtitle (the reference videos' pause between clips, 대표 2026-11-29).
      if (sc.diagram !== undefined) issues.push(`${where} 검은 화면 장면에는 도식을 얹지 않아요 — 클립 장면에 얹어요.`);
      if (text.length > BROLL_CARD_MAX) issues.push(`${where} 검은 화면 문장은 ${BROLL_CARD_MAX}자까지예요(자막만 둘 때는 "").`);
      return withSound({ from: round(from), to: round(to), at, black: text });
    }
    const diagram = sc.diagram === undefined ? undefined : brollDiagram(sc.diagram as Record<string, unknown>, where, starts[n]?.char ?? 0, from, to);
    const id = String(sc.clip ?? ""), clip = input.clips.get(id), offset = Math.max(0, Number(sc.in ?? 0) || 0);
    if (!clip) { issues.push(`${where} 창고에 없는 클립: ${id || "(비어 있음)"} — broll_search로 찾은 id를 써요.`); return { from: round(from), to: round(to), at, id, clip: "", in: 0, place: "" }; }
    if (clip.excluded) issues.push(`${where} ${id}는 빼 둔 클립이에요(${clip.reason || "사람이 빼 둠"}).`);
    if (seen.has(id)) issues.push(`${where} ${id}는 ${seen.get(id)}번 장면에서 이미 썼어요 — 한 영상에서 같은 클립은 한 번만.`);
    seen.set(id, n + 1);
    const origin = brollOrigin(id), times = (origins.get(origin) ?? 0) + 1;
    origins.set(origin, times);
    if (times === BROLL_ORIGIN_MAX + 1) issues.push(`${where} 촬영본 ${origin}을 ${times}번째 써요 — 한 영상에서 같은 촬영본은 ${BROLL_ORIGIN_MAX}장면까지.`);
    if (input.resting?.has(origin)) issues.push(`${where} ${id}의 촬영본은 최근 ${BROLL_REST_VIDEOS}편 안에 썼어요 — 다른 촬영본을 broll_search로 찾아요.`);
    // Run on into the next pieces while each is in the warehouse, tagged, kept, unused and starts where the last one ended.
    let length = clip.end - clip.start - offset, last = clip, piece = id;
    for (let k = 0; k < BROLL_RUN && length < to - from - 0.05; k++) {
      const nextId = nextPiece(piece), next = input.clips.get(nextId);
      if (!next || next.excluded || next.tagged === false || seen.has(nextId) || next.file !== last.file || Math.abs(next.start - last.end) > 0.05) break;
      seen.set(nextId, n + 1); length += next.end - next.start; last = next; piece = nextId;
    }
    if (length < to - from - 0.05) issues.push(`${where} ${id}는 이어지는 조각까지 ${round(length)}초라 ${round(to - from)}초 장면을 못 채워요 — in을 줄이거나 장면을 나눠요.`);
    return withSound({ from: round(from), to: round(to), at, id, clip: clip.file, in: round(clip.start + offset), place: clip.place, ...(diagram ? { diagram } : {}) });
  });
  const diagrams = out.flatMap((sc, n) => "diagram" in sc && sc.diagram ? [{ n: n + 1, from: sc.from, to: sc.to, kind: sc.diagram.kind }] : []);
  const most = brollDiagramMost(input.durationSeconds);
  if (diagrams.length > most) issues.push(`[도식] 도식은 이 영상(${round(input.durationSeconds / 60)}분)에 ${most}곳까지예요(지금 ${diagrams.length}곳).`);
  diagrams.forEach((d, k) => {
    const prev = diagrams[k - 1];
    if (!prev) return;
    if (d.from - prev.to < BROLL_DIAGRAM.gap) issues.push(`[장면 ${prev.n} · ${d.n}] 도식 사이가 ${round(d.from - prev.to)}초예요 — ${BROLL_DIAGRAM.gap}초 이상 띄워요.`);
    if (d.kind === prev.kind) issues.push(`[장면 ${prev.n} · ${d.n}] 같은 종류 도식(${d.kind})이 연달아 나와요 — 하나를 다른 종류로 바꾸거나 빼요.`);
  });
  for (let n = 2; n < out.length; n++) {
    const p = [out[n - 2], out[n - 1], out[n]].map((s) => "place" in s ? s.place : "");
    if (p[0] && p[0] === p[1] && p[1] === p[2]) issues.push(`[장면 ${n - 1}~${n + 1}] 같은 장소(${p[0]})가 세 번 이어져요 — 가운데를 다른 장소 클립으로 바꿔요.`);
  }
  const hand: BrollStory["hand"] = [];
  hands.forEach((h, k) => {
    const where = `[손글씨 ${k + 1}]`, text = String(h.text ?? "").trim(), at = String(h.at ?? "");
    if (!text || text.length > BROLL_HAND.max) issues.push(`${where} 손글씨 문장은 1~${BROLL_HAND.max}자로 써요(지금 ${text.length}자).`);
    const s = second(at, 0, 1e9, where);
    if (!s) return;
    const scene = out.find((sc) => sc.from <= s.at + 0.01 && s.at < sc.to);
    if (!scene || "black" in scene) { issues.push(`${where} 「${at}」는 검은 화면 장면이라 손글씨를 얹지 않아요.`); return; }
    if ("diagram" in scene) { issues.push(`${where} 「${at}」는 도식 장면이라 손글씨를 얹지 않아요.`); return; }
    const to = Math.min(scene.to, s.at + BROLL_HAND.seconds);
    if (to - s.at < BROLL_HAND.min) { issues.push(`${where} 장면이 바뀌기 ${round(to - s.at)}초 전이라 읽을 틈이 없어요 — 장면 앞쪽 문구로 옮겨요.`); return; }
    hand.push({ from: round(s.at), to: round(to), at, text });
  });
  // 곡 (대표 2026-11-30: 이야기 전개에 따라 다른 곡): the first entry plays from the start whatever its phrase; each later one from its phrase.
  const music: BrollStory["music"] = [];
  const plan = Array.isArray(board.music) ? board.music as Record<string, unknown>[] : [];
  if (plan.length > BROLL_MUSIC.most) issues.push(`[곡] 곡은 ${BROLL_MUSIC.most}번까지 바꿔요(지금 ${plan.length}개).`);
  plan.slice(0, BROLL_MUSIC.most).forEach((m, k) => {
    const where = `[곡 ${k + 1}]`, track = BROLL_TRACKS.find((t) => t.file === String(m.track ?? "")), at = String(m.at ?? "");
    if (!track) { issues.push(`${where} 목록에 없는 곡: ${String(m.track ?? "(비어 있음)")}`); return; }
    const s = k === 0 ? { at: 0 } : second(at, 0, 1e9, where);
    if (!s) return;
    const last = music.at(-1);
    if (last && s.at - last.from < BROLL_MUSIC.apart) { issues.push(`${where} 앞 곡이 ${round(s.at - last.from)}초밖에 안 돼요 — ${BROLL_MUSIC.apart}초 넘게 두고 바꿔요.`); return; }
    music.push({ from: round(s.at), at, track: track.file, start: track.start });
  });
  if (issues.length) return { issues: issues.slice(0, 40), story: null, fuzzy };
  return { issues, fuzzy, story: { renderer: "broll", duration: round(input.durationSeconds), scenes: out, hand, music, subtitles: [] } as BrollStory };
}

/** Stage 1's subtitles (with the run's edits) as the B-roll renderer draws them: [start, end, text], ASS tags dropped. */
export function brollSubtitles(ass: string): [number, number, string][] {
  const sec = (t: string) => { const [h = "0", m = "0", s = "0"] = t.trim().split(":"); return round(Number(h) * 3600 + Number(m) * 60 + Number(s)); };
  return subtitleLines(ass).map((l) => [sec(l.start), sec(l.end), l.text.replace(/\{[^}]*\}/g, "").replace(/\\[Nn]/g, "\n").trim()] as [number, number, string])
    .filter(([a, b, text]) => b > a && text);
}

/** Clip ids a B-roll storyboard names and the pieces each may run on into, to read their rows before the check. */
export const brollClipIds = (value: unknown) => {
  const scenes = (value as { scenes?: unknown })?.scenes;
  const named = Array.isArray(scenes) ? scenes.map((s) => String((s as { clip?: unknown })?.clip ?? "")).filter(Boolean) : [];
  return [...new Set(named.flatMap((id) => { const run = [id]; for (let k = 0; k < BROLL_RUN; k++) run.push(nextPiece(run[k])); return run; }))];
};
