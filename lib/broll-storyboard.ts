// B-roll 기획표 (「B-roll 에세이형 정본」 §2): the staff AI gives every scene as the phrase it starts on and one warehouse clip (or a black
// card with a line), plus the big handwritten lines by the phrase they appear on. The OS finds each phrase in the words, gives the
// renderer seconds and the clip's file and start, and sends back what would not work: a clip the warehouse does not have or keeps off
// screen, the same clip twice, the same place three times in a row, a clip shorter than its scene. How often and what to say is the
// canon's; the numbers here are only the ones the renderer needs.
import { myinCueFinder, myinNorm } from "./myin-storyboard.ts";
import { subtitleLines } from "./myin-subtitles.ts";
import { BROLL_AMBIENCE_FILES, BROLL_ORIGIN_MAX, BROLL_REST_VIDEOS, BROLL_TRACKS, brollOrigin } from "./broll.ts";
import type { BrollTrack } from "./music-store.ts";

type Words = [number, number, string][];
export interface BrollClipInfo { file: string; start: number; end: number; place: string; excluded: boolean; reason: string; tagged?: boolean }
export interface BrollStory {
  renderer: "broll"; duration: number;
  /** 감성 유지판 (BROLL_LOOKS); absent = 기본. The renderer draws the subtitles, number cards and quote cards by it. */
  look?: BrollLook;
  /** sound: the place sound under that scene (BROLL_AMBIENCE, 대표 2026-11-30); the renderer plays a run of the same sound as one bed. */
  scenes: (({ from: number; to: number; at: string; id: string; clip: string; in: number; place: string; diagram?: BrollDiagram } | { from: number; to: number; at: string; black: string }
    | { from: number; to: number; at: string; quote: BrollQuote }) & { sound?: string })[];
  hand: { from: number; to: number; at: string; text: string }[];
  music: { from: number; at: string; track: string; start: number }[];
  /** 감성 유지판: the words drawn yellow, each from the second it is said; brollMarkSubtitles puts each on its subtitle. */
  hl?: { from: number; at: string; word: string }[];
  /** [start, end, text] or, with a 감성 유지판 keyword, [start, end, text, word]. */
  subtitles: ([number, number, string] | [number, number, string, string])[];
}

// 감성 유지판 (대표 2026-12-09 「롱폼 퀄리티업 규격 v3」, 2026-12-12 「지금의 버전과 뉴 버전을 구분해서 2개 다 쓸 수 있게」): the same B-roll
// with big bottom subtitles and one yellow keyword, Myeongjo number cards with a page-turn sound, Myeongjo quote cards on black for a
// researcher's or a book's words, and short scenes through an enumeration. Picked per video in 제작 설정 (run.settings.look).
// 익숙한 화면 (대표 2026-12-23): no footage at all — a chat, phone settings, a receipt; its own list and check (lib/screen-storyboard.ts), drawn by another engine.
export const BROLL_LOOKS = { gamsung: "감성 유지판", screen: "익숙한 화면" } as const;
export type BrollLook = keyof typeof BROLL_LOOKS;
export const BROLL_LOOK_KEYS = Object.keys(BROLL_LOOKS) as [BrollLook, ...BrollLook[]];
export const brollLookName = (look?: string | null) => BROLL_LOOKS[look as BrollLook] ?? "기본";
export interface BrollQuote { lines: string[]; source: string }
/** Quote card: up to two lines of 24 letters (Myeongjo 46 px), a source line; a few a video (규격 §1-1: 3~4곳). */
export const BROLL_QUOTE = { lines: 2, chars: 24, source: 30, most: 6 } as const;
/** Yellow keywords: one word of at most 12 letters inside its phrase (규격 §1: 40~60곳 a video, one a subtitle at most). */
export const BROLL_HL = { chars: 12, most: 80 } as const;
/** 장면 길이 대비 (규격 §1-3): an enumeration (two 「…라든지 · …거나」 in one scene) longer than this is 3~4 short scenes of 1.5~2.5 s. */
export const BROLL_LIST = { marks: 2, longest: 5 } as const;
const LIST_MARK = /(라든지|라든가|거나)$/;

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

export function wordIndex(words: Words) {
  const offsets: number[] = [];
  let length = 0;
  for (const [, , word] of words) { offsets.push(length); length += myinNorm(word).length; }
  return { length, at: (char: number) => { let lo = 0, hi = offsets.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (offsets[mid] <= char) lo = mid; else hi = mid - 1; } return lo; } };
}

/** Seconds piece `id` plays from `offset`, running on into the next pieces until `need` is met: while each is in the warehouse, tagged,
 *  kept, not `taken` and starts where the last one ended (BROLL_RUN pieces at most). `pieces` are the ones it ran into. */
export function brollFill(id: string, offset: number, need: number, clips: Map<string, BrollClipInfo>, taken: (id: string) => boolean = () => false) {
  const clip = clips.get(id), pieces: string[] = [];
  if (!clip) return { length: 0, pieces };
  let length = clip.end - clip.start - offset, last = clip, piece = id;
  for (let k = 0; k < BROLL_RUN && length < need - 0.05; k++) {
    const nextId = nextPiece(piece), next = clips.get(nextId);
    if (!next || next.excluded || next.tagged === false || taken(nextId) || next.file !== last.file || Math.abs(next.start - last.end) > 0.05) break;
    pieces.push(nextId); length += next.end - next.start; last = next; piece = nextId;
  }
  return { length, pieces };
}

/** The B-roll storyboard as the renderer takes it, or the problems for the staff AI (subtitles are added from stage 1's at the claim). */
export function checkBroll(value: unknown, input: { words: Words; durationSeconds: number; clips: Map<string, BrollClipInfo>; resting?: Set<string>; look?: BrollLook; tracks?: BrollTrack[] }) {
  const issues: string[] = [], fuzzy: string[] = [];
  const look = input.look === "gamsung" ? input.look : undefined;
  const board = (value ?? {}) as { scenes?: unknown; hand?: unknown; music?: unknown; hl?: unknown };
  const scenes = Array.isArray(board.scenes) ? board.scenes as Record<string, unknown>[] : [];
  const hands = Array.isArray(board.hand) ? board.hand as Record<string, unknown>[] : [];
  if (scenes.length < 2) return { issues: ["scenes가 비었거나 하나뿐이에요."], story: null, fuzzy };
  // The look was changed from 「익숙한 화면」 while an AI held the job: its card was for that one (lib/screen-storyboard.ts says the same the other way).
  if (scenes.every((sc) => sc.cols !== undefined || sc.chapter !== undefined)) return { issues: ["이 영상의 화면 스타일이 실사 클립으로 바뀌었어요 — list부터 다시 확인해 claim하면 새 지시서가 나와요."], story: null, fuzzy };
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
    if (sc.quote !== undefined) {
      const q = (sc.quote ?? {}) as { lines?: unknown; source?: unknown };
      const lines = Array.isArray(q.lines) ? q.lines.map((l) => String(l ?? "").trim()) : [], source = String(q.source ?? "").trim();
      if (!look) issues.push(`${where} 인용 카드(quote)는 감성 유지판에서만 써요 — 이 영상의 화면 스타일은 기본이에요.`);
      if (sc.diagram !== undefined || sc.clip !== undefined) issues.push(`${where} 인용 카드는 검은 바탕 카드라 클립 · 도식을 함께 두지 않아요.`);
      if (!lines.length || lines.length > BROLL_QUOTE.lines || lines.some((l) => !l || l.length > BROLL_QUOTE.chars))
        issues.push(`${where} 인용 카드 lines는 ${BROLL_QUOTE.lines}줄까지, 한 줄 1~${BROLL_QUOTE.chars}자예요.`);
      if (!source || source.length > BROLL_QUOTE.source) issues.push(`${where} 인용 카드 source(누구의 말인지)는 1~${BROLL_QUOTE.source}자예요.`);
      return withSound({ from: round(from), to: round(to), at, quote: { lines, source } });
    }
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
    const { length, pieces } = brollFill(id, offset, to - from, input.clips, (piece) => seen.has(piece));
    for (const piece of pieces) seen.set(piece, n + 1);
    if (length < to - from - 0.05) issues.push(`${where} ${id}는 이어지는 조각까지 ${round(length)}초라 ${round(to - from)}초 장면을 못 채워요 — in을 줄이거나 장면을 나눠요.`);
    return withSound({ from: round(from), to: round(to), at, id, clip: clip.file, in: round(clip.start + offset), place: clip.place, ...(diagram ? { diagram } : {}) });
  });
  const quotes = out.filter((sc) => "quote" in sc).length;
  if (quotes > BROLL_QUOTE.most) issues.push(`[인용 카드] 인용 카드는 ${BROLL_QUOTE.most}곳까지예요(지금 ${quotes}곳) — 연구자 · 책의 말 자리에만 써요.`);
  if (look) out.forEach((sc, n) => {   // 장면 길이 대비: an enumeration is cut in short scenes, not held on one clip
    if (!("clip" in sc) || sc.to - sc.from <= BROLL_LIST.longest) return;
    const marks = input.words.filter(([a, , w]) => a >= sc.from && a < sc.to && LIST_MARK.test(myinNorm(w))).map(([, , w]) => w);
    if (marks.length >= BROLL_LIST.marks) issues.push(`[장면 ${n + 1}] 나열하는 말(${marks.slice(0, 3).join(" · ")})이 장면 하나에 ${round(sc.to - sc.from)}초 이어져요 — 1.5~2.5초 장면 3~4개로 나눠요.`);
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
    if ("quote" in scene) { issues.push(`${where} 「${at}」는 인용 카드 장면이라 손글씨를 얹지 않아요.`); return; }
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
    const where = `[곡 ${k + 1}]`, track = [...BROLL_TRACKS, ...(input.tracks ?? [])].find((t) => t.file === String(m.track ?? "")), at = String(m.at ?? "");
    if (!track) { issues.push(`${where} 목록에 없는 곡: ${String(m.track ?? "(비어 있음)")}`); return; }
    const s = k === 0 ? { at: 0 } : second(at, 0, 1e9, where);
    if (!s) return;
    const last = music.at(-1);
    if (last && s.at - last.from < BROLL_MUSIC.apart) { issues.push(`${where} 앞 곡이 ${round(s.at - last.from)}초밖에 안 돼요 — ${BROLL_MUSIC.apart}초 넘게 두고 바꿔요.`); return; }
    music.push({ from: round(s.at), at, track: track.file, start: track.start });
  });
  // 감성 유지판 노랑 핵심어: each word inside its phrase, in script order; the subtitle it lands on is found at render time (brollMarkSubtitles).
  const hl: NonNullable<BrollStory["hl"]> = [];
  const marks = Array.isArray(board.hl) ? board.hl as Record<string, unknown>[] : [];
  if (marks.length && !look) issues.push("[핵심어] hl(노랑 핵심어)은 감성 유지판에서만 써요 — 이 영상의 화면 스타일은 기본이에요.");
  else if (marks.length > BROLL_HL.most) issues.push(`[핵심어] hl은 ${BROLL_HL.most}곳까지예요(지금 ${marks.length}곳).`);
  else {
    let hpos = 0;
    marks.forEach((m, k) => {
      const where = `[핵심어 ${k + 1}]`, at = String(m.at ?? ""), word = String(m.word ?? "").trim(), inside = myinNorm(at).indexOf(myinNorm(word));
      if (!word || word.length > BROLL_HL.chars) { issues.push(`${where} word는 1~${BROLL_HL.chars}자예요.`); return; }
      if (inside < 0) { issues.push(`${where} word 「${word}」가 at 「${at}」 안에 없어요 — at은 그 낱말이 든 말(받아쓰기 그대로)이에요.`); return; }
      const s = second(at, hpos, 1e9, where);
      if (!s) return;
      hpos = s.char + 1;
      hl.push({ from: input.words[idx.at(s.char + inside)][0], at, word });
    });
  }
  if (issues.length) return { issues: issues.slice(0, 40), story: null, fuzzy };
  return { issues, fuzzy, story: { renderer: "broll", ...(look ? { look } : {}), duration: round(input.durationSeconds), scenes: out, hand, music, ...(look ? { hl } : {}), subtitles: [] } as BrollStory };
}

export interface BrollSwap { n: number; clip: string; in?: number }
/**
 * 장면 클립 바꾸기 (대표 2026-12-14 「하나만 수정할 수 있게」): a finished video's storyboard with the clips of some scenes changed and nothing
 * else — same scenes, same seconds. The saved storyboard is read back as the staff AI wrote it and checked whole, before and after: a
 * change is refused only for what it newly breaks (a clip the warehouse keeps off screen or already on this video, a resting 촬영본, a
 * piece too short, a place three times in a row), so a rule that tightened since the video was planned does not hold a swap back.
 */
export function swapBrollClips(story: BrollStory, swaps: BrollSwap[], input: { words: Words; clips: Map<string, BrollClipInfo>; resting?: Set<string> }) {
  const changed = new Map<number, BrollSwap>(), issues: string[] = [];
  for (const swap of swaps) {
    const scene = story.scenes[swap.n - 1];
    if (!scene || !("clip" in scene)) issues.push(`[장면 ${swap.n}] 클립 장면이 아니에요 — 검은 화면 · 인용 카드는 클립을 바꿀 수 없어요.`);
    else if (changed.has(swap.n)) issues.push(`[장면 ${swap.n}] 같은 장면을 두 번 바꾸려고 해요.`);
    else changed.set(swap.n, swap);
  }
  if (issues.length) return { issues, story: null };
  const board = (to: Map<number, BrollSwap>) => ({
    scenes: story.scenes.map((sc, i) => {
      const base = { at: sc.at, ...(sc.sound ? { sound: sc.sound } : {}) };
      if ("black" in sc) return { ...base, black: sc.black };
      if ("quote" in sc) return { ...base, quote: sc.quote };
      const swap = to.get(i + 1);
      return { ...base, clip: swap?.clip ?? sc.id, in: swap ? swap.in ?? 0 : Math.max(0, round(sc.in - (input.clips.get(sc.id)?.start ?? sc.in))),
        ...(sc.diagram ? { diagram: { kind: sc.diagram.kind, items: sc.diagram.items.map(({ at, text }) => ({ at, text })) } } : {}) };
    }),
    hand: story.hand.map(({ at, text }) => ({ at, text })), music: story.music.map(({ at, track }) => ({ at, track })),
    ...(story.hl ? { hl: story.hl.map(({ at, word }) => ({ at, word })) } : {}) });
  const check = (to: Map<number, BrollSwap>) => checkBroll(board(to), { words: input.words, durationSeconds: story.duration, clips: input.clips, resting: input.resting, look: story.look }).issues;
  const before = new Set(check(new Map()));
  const fresh = check(changed).filter((issue) => !before.has(issue));
  if (fresh.length) return { issues: fresh, story: null };
  const scenes = story.scenes.map((sc, i) => {
    const swap = changed.get(i + 1), clip = swap && input.clips.get(swap.clip);
    return swap && clip ? { ...sc, id: swap.clip, clip: clip.file, in: round(clip.start + Math.max(0, swap.in ?? 0)), place: clip.place } : sc;
  }) as BrollStory["scenes"];
  return { issues, story: { ...story, scenes } };
}

/** Stage 1's subtitles (with the run's edits) as the B-roll renderer draws them: [start, end, text], ASS tags dropped. */
export function brollSubtitles(ass: string): [number, number, string][] {
  const sec = (t: string) => { const [h = "0", m = "0", s = "0"] = t.trim().split(":"); return round(Number(h) * 3600 + Number(m) * 60 + Number(s)); };
  return subtitleLines(ass).map((l) => [sec(l.start), sec(l.end), l.text.replace(/\{[^}]*\}/g, "").replace(/\\[Nn]/g, "\n").trim()] as [number, number, string])
    .filter(([a, b, text]) => b > a && text);
}

/** 감성 유지판: each keyword on the subtitle shown when it is said, one a subtitle ([start, end, text, word] — word as the subtitle spells it). */
export function brollMarkSubtitles(subtitles: [number, number, string][], hl: BrollStory["hl"]): BrollStory["subtitles"] {
  const left = [...(hl ?? [])];
  const spelled = (text: string, word: string) =>
    text.match(new RegExp(word.replace(/\s+/g, "").split("").map((ch) => ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s*")))?.[0];
  return subtitles.map(([a, b, text]) => {
    const k = left.findIndex((h) => h.from >= a - 0.3 && h.from < b && spelled(text, h.word));
    return k < 0 ? [a, b, text] : [a, b, text, spelled(text, left.splice(k, 1)[0].word)!];
  });
}

/** Clip ids a B-roll storyboard names and the pieces each may run on into, to read their rows before the check. */
export const brollClipIds = (value: unknown) => {
  const scenes = (value as { scenes?: unknown })?.scenes;
  const named = Array.isArray(scenes) ? scenes.map((s) => String((s as { clip?: unknown })?.clip ?? "")).filter(Boolean) : [];
  return [...new Set(named.flatMap((id) => { const run = [id]; for (let k = 0; k < BROLL_RUN; k++) run.push(nextPiece(run[k])); return run; }))];
};
