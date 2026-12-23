// 관점 전달형 「익숙한 화면」 장면표 (베이직한 생각 화면 엔진 v1, 2026-12-23 · 부품 조립): the words shown as screens people know — a chat, phone
// settings, a receipt, a real page. A scene is one to three things side by side; a thing is a stack of parts; a part is made of rows. The staff
// AI gives every moment as the phrase it is said on, a photo or 움짤 by its key; this turns phrases into seconds and keys into files, writes the
// source lines, and sends back what a machine can count. tools/screen/blocks.js draws exactly these parts and fields with the engine kept
// outside the repository, and looks for what only a drawn scene shows (words outside their box, a label over a word).
// What to show for which words is the 화면 스타일 정본's.
import { myinCueFinder } from "./myin-storyboard.ts";
import { wordIndex } from "./broll-storyboard.ts";
import { clipSource, mustCredit, SCREEN_MOMENTS, SCREEN_PHOTOS } from "./screen-stock.ts";

type Words = [number, number, string][];
type Row = Record<string, unknown>;
/** Seconds: a scene, a chapter card, a picture that does not change, a label on screen (정본 8절). */
export const SCREEN = { min: 1, box: 0.8, max: 12.5, chapter: 3, still: 5.5, label: 1.2, labels: 3, labelChars: 17, boxes: 3, source: 90, same: 4, step: 0.35, bubble: 34 } as const;
/** 대화명 (정본 3절): one name keeps one role through every video of the channel, and no real person's name is used. */
export const SCREEN_NAMES = ["팀장님", "서연", "도윤", "민지", "현우", "지수", "손님 1", "손님 2", "단골 1"];
const NAMED = new RegExp(`^(${SCREEN_NAMES.slice(0, 6).join("|")}|(손님|단골)( [1-9])?)$`);
export const screenNotice = "앱 화면, 대화, 숫자, 후기, 가게 이름은 설명용 예시입니다.";

// ---- What a part may hold. `!` in a key = needed.
type Field = { is: "text"; most: number; empty?: boolean } | { is: "cue" | "flag" | "id" | "photo" | "clip" | "part" } | { is: "num"; from: number; to: number } | { is: "one"; of: readonly (string | number)[] }
  | { is: "photos" | "nums"; count: [number, number]; from?: number; to?: number } | { is: "list"; of: Fields | "row" | "part"; count: [number, number]; order?: "strict" | "step" } | { is: "obj"; of: Fields } | { is: "or"; of: Field[] };
type Fields = { [key: string]: Field };
const T = (most: number, empty = false): Field => ({ is: "text", most, empty }), N = (from: number, to: number): Field => ({ is: "num", from, to }), ONE = (...of: (string | number)[]): Field => ({ is: "one", of });
const CUE: Field = { is: "cue" }, FLAG: Field = { is: "flag" }, ID: Field = { is: "id" }, PHOTO: Field = { is: "photo" }, CLIP: Field = { is: "clip" };
const LIST = (of: Fields | "row" | "part", from: number, to: number, order?: "strict" | "step"): Field => ({ is: "list", of, count: [from, to], order }), OBJ = (of: Fields): Field => ({ is: "obj", of }), OR = (...of: Field[]): Field => ({ is: "or", of });
const TONE = ONE("red", "blue", "gray", "black", "white", "yellow", "green"), SIZE = OR(ONE("s", "m", "l", "xl", "xxl"), N(26, 400)), FOR = N(0.2, 4);
const CHANGE = (most: number) => LIST({ "at!": CUE, "text!": T(most), tone: TONE }, 1, 4, "strict"), TYPED = (most: number) => LIST({ "at!": CUE, "text!": T(most, true), for: FOR }, 1, 8, "strict");
const COUNT: Fields = { from: N(-1e9, 1e9), "to!": N(-1e9, 1e9), for: FOR, unit: T(4), decimals: N(0, 2) };
const ALL: Fields = { id: ID, at: CUE, out: CUE };
const PLACE: Fields = { ...ALL, w: N(200, 1500), h: N(120, 900) };
const ITEMS = (of: Fields, from: number, to: number) => LIST({ ...ALL, ...of }, from, to, "step");

/** One line of a part (`row`; none = text). `about` is what the AI reads. */
export const SCREEN_ROWS: Record<string, { about: string; of: Fields }> = {
  text: { about: "보통 줄. right(오른쪽 값) · switch(설정 스위치, at에서 바뀜) · check(체크 칸, {at}에서 켜짐) · mark(x나 o가 at에서 찍힘) · photo(왼쪽 작은 사진) · face(프로필 이름) · strike(그 말에서 취소선) · dim(그 말에서 흐려짐) · change(글자가 바뀜) · typed(타이핑)",
    of: { text: T(26, true), sub: T(26), subAt: CUE, right: OR(T(14), OBJ({ text: T(14), tone: TONE, size: SIZE, at: CUE, out: CUE, change: CHANGE(14), from: N(-1e9, 1e9), to: N(-1e9, 1e9), for: FOR, unit: T(4), decimals: N(0, 2) })),
      check: OR(FLAG, OBJ({ "at!": CUE })), switch: OBJ({ "on!": FLAG, at: CUE }), mark: OBJ({ "text!": ONE("x", "o"), at: CUE }), tag: OBJ({ "text!": T(8), tone: TONE, at: CUE }), photo: PHOTO, face: T(6), strike: CUE, dim: CUE,
      change: CHANGE(26), typed: TYPED(26), tone: TONE, size: SIZE, center: FLAG } },
  hr: { about: "가로줄", of: {} },
  post: { about: "댓글 · 커뮤니티 글", of: { "who!": T(6), "text!": T(40), ago: T(8), change: CHANGE(40) } },
  bubble: { about: "창 안의 말풍선. me: true면 오른쪽 노란색", of: { "text!": T(30), me: FLAG, tone: TONE, size: SIZE } },
  input: { about: "입력칸 · 검색창(search: true). typed로 타이핑, empty: true면 빈칸 안내", of: { label: T(14), text: T(20), search: FLAG, empty: FLAG, typed: TYPED(20) } },
  button: { about: "단추. dead: true면 change 때 꺼짐, 나란히 두 개면 items", of: { text: T(16), tone: TONE, dead: FLAG, change: CHANGE(16), items: ITEMS({ "text!": T(12), tone: TONE, dead: FLAG, change: CHANGE(12) }, 2, 3) } },
  choice: { about: "확인 창 맨 아래 두 단추(카드의 마지막 줄). gone: 그 말에서 글자가 사라짐", of: { "items!": LIST({ id: ID, "text!": T(8), tone: TONE, gone: CUE }, 1, 2) } },
  chips: { about: "고르는 칩 여러 개. on: 그 말에서 골라짐, dim: 흐려짐", of: { "items!": ITEMS({ "text!": T(12), on: CUE, dim: CUE }, 1, 6) } },
  tags: { about: "색 딱지 여러 개", of: { "items!": ITEMS({ "text!": T(14), tone: TONE, size: SIZE }, 1, 5), center: FLAG } },
  stars: { about: "별점", of: { text: T(20), "stars!": N(0, 5), size: SIZE } },
  bar: { about: "막대 한 줄 0~max(기본 100%). fillAt에서 차오름, word는 숫자 대신 쓸 글자", of: { "text!": T(16), "value!": N(0, 1e9), max: N(0.01, 1e9), fillAt: CUE, for: FOR, word: T(6), unit: T(4), decimals: N(0, 2), tone: TONE } },
  num: { about: "큰 숫자. from에서 to까지 runAt에서 움직임", of: { ...COUNT, runAt: CUE, tone: TONE, size: SIZE, center: FLAG } },
  photo: { about: "너비를 채운 사진", of: { "photo!": PHOTO, h: N(120, 520) } },
  tiles: { about: "폴더 · 물건 두세 개(icon은 이모지). pick: 그 말에서 골라짐", of: { "items!": LIST({ id: ID, icon: T(2), photo: PHOTO, "text!": T(10), sub: T(12), pick: CUE }, 2, 4) } },
};
const SCROLL = LIST({ "at!": CUE, "to!": N(0, 1), for: FOR }, 1, 6, "strict"), ROWS = (from: number, to: number) => LIST("row", from, to, "step");
/** What a scene is put together from. */
export const SCREEN_PARTS: Record<string, { about: string; of: Fields }> = {
  chat: { about: "카톡 방. who는 me(나, 노란색) · sys(가운데 안내 줄) · 대화명. members는 방 인원(일대일은 안 씀). read 「읽음 4」, big 큰 글자, strike 취소선, typing은 아래 입력칸에 치는 글자, keys는 자판과 추천 답장",
    of: { "title!": T(12), members: N(2, 99), "messages!": LIST({ ...ALL, "who!": T(6), text: T(SCREEN.bubble), photo: PHOTO, read: T(8), big: FLAG, strike: CUE }, 1, 7, "step"), typing: TYPED(SCREEN.bubble), keys: { is: "list", of: {}, count: [2, 4] } } },
  window: { about: "흰 창(검색 결과 · 문제지 · 설정 · 결제 내역 · 투표 …). left에 사진이나 간판을 넣으면 왼쪽에 붙음. scroll은 긴 목록 넘기기(to 0~1)", of: { title: T(24), "rows!": ROWS(1, 14), left: { is: "part" }, scroll: SCROLL, show: N(300, 800) } },
  phone: { about: "휴대폰 화면. 줄에 switch나 right를 쓰면 설정 화면이 됨. face는 맨 위 프로필, photo는 맨 위 동그란 사진, bar는 맨 위 색 띠", of: { title: T(16), face: T(6), photo: PHOTO, bar: TONE, look: ONE("settings"), center: FLAG, "rows!": ROWS(1, 20), scroll: SCROLL, show: N(300, 800) } },
  paper: { about: "영수증 · 메모 종이. 마지막 줄이 결론", of: { title: T(14), "rows!": ROWS(1, 8) } },
  card: { about: "큰 글자 카드. 비교할 때 나란히. bar는 위 색 띠, photo는 위 사진", of: { title: T(16), bar: TONE, photo: PHOTO, center: FLAG, "rows!": ROWS(1, 5) } },
  say: { about: "검은 바탕에 바로 놓는 글자. 열 위의 짧은 제목(size s), 두 카드 사이의 → ↔ =, 짧은 결론", of: { "text!": T(30), size: SIZE, tone: TONE, align: ONE("left"), typed: TYPED(30), change: CHANGE(30), strike: CUE } },
  sign: { about: "가게 간판", of: { "text!": T(18), tone: ONE("red", "yellow", "black", "white", "blue", "green"), size: SIZE, change: CHANGE(18) } },
  tag: { about: "색 딱지 하나", of: { "text!": T(12), tone: TONE, size: SIZE } },
  photo: { about: "사진 한 장. name은 왼쪽 아래 이름표. cover는 위에 덮였다가 at에서 미끄러지는 그림", of: { "photo!": PHOTO, name: T(14), shape: ONE("wide", "tall", "square"), cover: OBJ({ "at!": CUE, photo: PHOTO, clip: CLIP, name: T(14) }) } },
  clip: { about: "움짤. 표정이나 동작이 말과 딱 맞을 때만. once는 한 번만 재생", of: { "clip!": CLIP, name: T(14), once: FLAG, shape: ONE("wide", "square"), cover: OBJ({ "at!": CUE, photo: PHOTO, clip: CLIP, name: T(14) }) } },
  web: { about: "실제 웹페이지 캡처. OS가 주소를 열어 find의 글자가 있는 문단을 크게 잘라 옴. 글자는 그 페이지에 있는 그대로(영어면 영어) 3~60자", of: { "url!": T(240), "find!": LIST({ "id!": ID, "text!": T(60) }, 1, 3) } },
  search: { about: "큰 검색창", of: { "typed!": TYPED(20) } },
  num: { about: "검은 바탕의 큰 숫자. before는 앞 글자", of: { before: T(8), ...COUNT, runAt: CUE, tone: TONE, size: SIZE } },
  bubbles: { about: "창 없이 떠오르는 말풍선. me: true면 오른쪽. 사진이나 움짤의 then에 넣으면 그 그림이 어두워지고 위에 뜸", of: { "items!": ITEMS({ "text!": T(20), me: FLAG }, 2, 6) } },
  notices: { about: "휴대폰 알림이 쌓임", of: { "items!": ITEMS({ "who!": T(6), "text!": T(20) }, 2, 5) } },
  grid: { about: "사진 여러 장. show는 from장에서 하나씩 늘어남(edge는 빨간 테두리), only는 i번째(0부터) 한 장만 남음", of: { "photos!": { is: "photos", count: [2, 40] }, cols: N(2, 10), show: OBJ({ "at!": CUE, from: N(0, 39), for: FOR, edge: FLAG }), only: OBJ({ "at!": CUE, "i!": N(0, 39), id: ID, scale: N(1.2, 3) }) } },
  bars: { about: "막대그래프 두세 개. 진짜 수치만, 단위와 함께", of: { "title!": T(28), "items!": LIST({ id: ID, "text!": T(12), "value!": N(0, 1e9), "fillAt!": CUE, tone: TONE }, 2, 4), max: N(0.01, 1e9), unit: T(4), decimals: N(0, 2) } },
  lines: { about: "선그래프 모양(수치 없이 늘고 줄고). points는 높이 숫자들, mark는 첫 선의 i번째 점에 붙는 말", of: { "title!": T(16), "items!": LIST({ id: ID, "text!": T(10, true), tone: TONE, "points!": { is: "nums", count: [2, 16] } }, 1, 3), mark: OBJ({ "i!": N(0, 15), "text!": T(12) }) } },
  table: { about: "비교표 세 줄 안팎. heads와 cells의 칸 수가 같음", of: { "title!": T(16), "heads!": { is: "list", of: {}, count: [2, 3] }, "rows!": ITEMS({ "cells!": { is: "list", of: {}, count: [2, 3] } }, 2, 5) } },
  head: { about: "사람 머리 윤곽. text 머릿속 글, slot 들어갈 자리(점선, shrinkAt에서 좁아짐), drop 그 자리에 내려오는 이름, knock 못 들어가고 튕기는 이름", of: { text: T(12), textAt: CUE, slot: T(12), shrinkAt: CUE, drop: OBJ({ "text!": T(8), "at!": CUE, out: CUE }), knock: OBJ({ "text!": T(18), "at!": CUE }) } },
  map: { about: "지도. 자리는 0~100. walk는 파란 점이 가는 길(첫 점은 출발 자리)", of: { title: T(12), "places!": LIST({ id: ID, "text!": T(16), "x!": N(0, 100), "y!": N(0, 100), tone: TONE }, 1, 4), walk: LIST({ at: CUE, "x!": N(0, 100), "y!": N(0, 100), for: FOR }, 2, 7) } },
  calendar: { about: "달력. on은 표시할 날짜 숫자들", of: { "title!": T(14), days: N(28, 31), "on!": { is: "nums", count: [1, 31], from: 1, to: 31 }, icon: T(2) } },
};
for (const [kind, p] of Object.entries(SCREEN_PARTS)) p.of = { ...PLACE, ...p.of, ...(["say", "tag", "search", "num"].includes(kind) ? {} : { then: LIST("part", 1, 3) }) };
for (const r of Object.values(SCREEN_ROWS)) r.of = { ...ALL, ...r.of };
const EDGE = ["say", "num", "search", "sign", "tag"], LEFT = ["photo", "sign", "clip"];
const SCENE = ["at", "chapter", "cols", "top", "bottom", "labels", "boxes", "cursor", "zoom", "source"];
const LABEL: Fields = { "at!": CUE, end: CUE, "on!": T(60), "text!": T(SCREEN.labelChars), side: ONE("right", "left", "top", "bottom", "center"), tone: ONE("white", "red", "black") }, BOX: Fields = { "at!": CUE, end: CUE, "on!": T(60) };
const CURSOR: Fields = { "at!": CUE, on: T(60), click: FLAG, near: FLAG }, ZOOM: Fields = { "at!": CUE, on: T(60), scale: N(1.2, 2.5) };

/** The fields as the AI's card says them, from the table above — so the card never promises what the check refuses. */
export function screenFields(of: Fields | "label" | "box" | "cursor" | "zoom"): string {
  const own = typeof of === "string", spec: Fields = of === "label" ? LABEL : of === "box" ? BOX : of === "cursor" ? CURSOR : of === "zoom" ? ZOOM : of;
  const say = (f: Field): string => {
    if (f === TONE) return "색"; if (f === SIZE) return "크기";
    switch (f.is) {
      case "text": return `글(${f.most})`;
      case "cue": return "말"; case "flag": return "true/false"; case "id": return "id"; case "photo": return "사진"; case "clip": return "움짤";
      case "part": return `부품(${LEFT.join("/")})`;
      case "num": return Math.abs(f.to) >= 1e9 ? "수" : `${f.from}~${f.to}`;
      case "one": return f.of.join("/");
      case "photos": return `[사진 ${f.count.join("~")}장]`;
      case "nums": return `[수 ${f.count.join("~")}개]`;
      case "obj": return `{${screenFields(f.of)}}`;
      case "or": return f.of.map(say).join(" 또는 ");
      case "list": return `[${f.of === "row" ? "줄" : f.of === "part" ? "부품" : Object.keys(f.of).length ? `{${screenFields(f.of)}}` : "글(14)"} ${f.count.join("~")}개]`;
    }
  };
  const common = own ? [] : ["for", "then", "w", "h", "id", "out"];
  return Object.entries(spec).filter(([k, f]) => !common.includes(k) && !(k === "at" && f === CUE && "id" in spec)).map(([k, f]) => `${k.replace("!", "*")} ${say(f)}`).join(", ") || "따로 없음";
}

export interface ScreenScene extends Row { from: number; to: number; at: string }
/** asked: the list as the AI wrote it, phrases and all, so a 수정 요청 can hand it back to be changed only where the note says. */
export interface ScreenStory { renderer: "broll"; look: "screen"; duration: number; scenes: ScreenScene[]; asked: { scenes: Row[]; assets: Row[] }; subtitles: [number, number, string][] }
/** A photo the AI asked for, once the OS found it (lib/server/screen-storyboard-job.ts), and every other source the video shows. */
export interface ScreenAsset { kind: "situations"; file: string; url: string; source: string; license: string; use: string }

const round = (n: number) => Math.round(n * 1000) / 1000;
const plain = (s: string) => s.replace(/\*\*|==|~~/g, "");
/** Letters as drawn: the marks are colours, not letters; a line break starts a new line, so the longest line counts. */
const letters = (s: string) => Math.max(...plain(s).split("\n").map((line) => [...line].length));
const rowsOf = (value: unknown): Row[] => Array.isArray(value) ? value.map((v) => v && typeof v === "object" ? v as Row : {}) : [];
const typeOf = (f: Field) => f.is === "text" || f.is === "cue" || f.is === "id" || f.is === "photo" || f.is === "clip" ? "string" : f.is === "num" ? "number" : f.is === "flag" ? "boolean" : f.is === "one" ? typeof f.of[0] : "object";

/** The page a capture shows, as its source line reads; null = a page whose source the AI has to write. */
export function webSource(url: string) {
  const u = new URL(url), wiki = /^(\w+)\.(?:m\.)?(wikipedia|wiktionary)\.org$/.exec(u.hostname);
  if (!wiki) return null;
  let title = u.pathname.replace(/^\/wiki\//, "").replace(/_/g, " "); try { title = decodeURIComponent(title); } catch { /* shown as it is */ }
  return { name: `${wiki[2] === "wikipedia" ? "Wikipedia" : "Wiktionary"} “${title}”`, license: "CC BY-SA 4.0" };
}

export function checkScreen(value: unknown, input: { words: Words; durationSeconds: number; assets?: ScreenAsset[]; askedAssets?: Row[] }) {
  const issues: string[] = [], fuzzy: string[] = [], sources = new Map<string, ScreenAsset & { scenes: number[] }>(), used = new Set<string>(), shown = new Map<string, number>();
  const scenes = rowsOf((value as { scenes?: unknown })?.scenes), photos = new Map((input.assets ?? []).map((a) => [a.file, a]));
  const failed = (issue: string) => ({ issues: [issue], fuzzy, assets: [] as ScreenAsset[], story: null });
  if (scenes.length < 2) return failed("scenes가 비었거나 하나뿐이에요.");
  // The look was changed while an AI held the job: its card was for the other one.
  if (scenes.every((sc) => sc.cols === undefined && sc.chapter === undefined)) return failed("이 영상의 화면 스타일이 「익숙한 화면」으로 바뀌었어요 — list부터 다시 확인해 claim하면 새 지시서가 나와요.");
  const find = myinCueFinder(input.words), idx = wordIndex(input.words);
  const hit = (phrase: string, pos: number, where: string) => {
    const h = find(phrase, pos, 2500);
    if (!h) { issues.push(`${where} 문구 못 찾음: ${phrase || "(비어 있음)"}`); return null; }
    if (h.fuzzy) fuzzy.push(`${where} ${phrase}`);
    return { char: h.at, at: input.words[idx.at(h.at)][0] };
  };
  let pos = 0;
  const starts = scenes.map((sc, n) => { const s = hit(String(sc.at ?? ""), pos, `[장면 ${n + 1}]`); if (s) pos = s.char + 1; return s; });
  if (starts[0] && starts[0].char > 0) issues.push("[장면 1] 첫 장면 at은 원고 첫 말이에요.");

  const out = scenes.map((sc, n): ScreenScene => {
    const at = String(sc.at ?? ""), from = round(n === 0 ? 0 : starts[n]?.at ?? 0), to = round(starts.slice(n + 1).find(Boolean)?.at ?? input.durationSeconds);
    const say = (what: string) => { issues.push(`[장면 ${n + 1}] ${what}`); };
    /** When something on this screen changes: what keeps a long scene from standing still. */
    const moves = [from], ids = new Map<string, string>(), seen = new Map<string, ScreenAsset>();
    let playing = false;
    const credit = (key: string, a: Omit<ScreenAsset, "kind" | "file" | "use">) => { const s = { kind: "situations" as const, file: key, use: "", ...a }; seen.set(key, s); };
    /** `after`: a phrase said twice in the scene is the one that comes after the line above it. */
    const cue = (phrase: unknown, what: string, after?: number) => {
      if (typeof phrase !== "string") { say(`${what}는 초가 아니라 그때 나오는 말로 적어요.`); return undefined; }
      if (!starts[n]) return undefined;
      let h = hit(phrase.trim(), starts[n]!.char, `[장면 ${n + 1}] ${what}`);
      for (let k = 0; h && after !== undefined && h.at < after && k < 6; k++) { const next = find(phrase.trim(), h.char + 1, 400); if (!next || next.fuzzy || input.words[idx.at(next.at)][0] >= to) break; h = { char: next.at, at: input.words[idx.at(next.at)][0] }; }
      if (!h) return undefined;
      if (h.at < from || h.at >= to) { say(`${what} 문구가 이 장면 안에 없어요: ${phrase}`); return undefined; }
      moves.push(h.at);
      return round(h.at);
    };
    const text = (raw: unknown, f: { most: number; empty?: boolean }, what: string) => {
      if (typeof raw !== "string" && typeof raw !== "number") { say(`${what}는 글자예요.`); return ""; }
      const s = String(raw).trim();
      if (!s && !f.empty) say(`${what}에 글자가 없어요.`);
      if (letters(s) > f.most) say(`${what}는 ${f.most}자까지예요(지금 ${letters(s)}자): ${s}`);
      for (const mark of ["**", "=="]) if (s.split(mark).length % 2 === 0) say(`${what}의 ${mark} 표시가 짝이 안 맞아요: ${s}`);
      return s;
    };
    const photo = (raw: unknown, what: string): Row => {
      const key = String(raw), stock = SCREEN_PHOTOS[key], asset = photos.get(key);
      if (stock) { if (mustCredit(stock.license)) credit(`사진:${key}`, { url: stock.url, source: stock.name, license: stock.license }); return { stock: stock.file }; }
      if (asset) { used.add(key); seen.set(key, asset); return { image: key }; }   // `image`: what the photo list of a run (approval, our own picture, fetching) goes by
      say(`${what} 사진 「${key}」이 없어요 — 사진 창고의 이름이나 assets에 적은 파일 이름을 써요.`); return {};
    };
    const clip = (raw: unknown, what: string): Row => {
      const key = String(raw), m = SCREEN_MOMENTS[key];
      if (!m) { say(`${what} 움짤 「${key}」은 창고에 없어요 — 목록의 이름만 써요.`); return {}; }
      playing = true; shown.set(key, (shown.get(key) ?? 0) + 1);
      const s = clipSource(m.clip); if (s.license !== "CC0") credit(`움짤:${s.name.replace(/\s+/g, "-")}`, { url: s.url, source: s.name, license: s.license });
      return { clip: m.clip, start: m.start, count: m.count };
    };
    /** The words an id stands for, so 「id>낱말」 can be checked. */
    const wordsOf = (x: unknown): string => typeof x === "string" ? plain(x) : Array.isArray(x) ? x.map(wordsOf).join("\n") : x && typeof x === "object" ? Object.entries(x).filter(([k]) => !["id", "at", "kind", "row", "tone", "photo", "clip", "url"].includes(k)).map(([, v]) => wordsOf(v)).join("\n") : "";

    const read = (f: Field, raw: unknown, what: string, after?: number): unknown => {
      switch (f.is) {
        case "or": { const one = f.of.find((x) => typeOf(x) === typeof raw); if (one) return read(one, raw, what, after); say(`${what}의 값을 읽지 못했어요.`); return undefined; }
        case "text": return text(raw, f, what);
        case "cue": return cue(raw, what, after);
        case "num": if (typeof raw !== "number" || raw < f.from || raw > f.to) { say(`${what}는 ${Math.abs(f.to) >= 1e9 ? "숫자" : `${f.from}~${f.to} 사이 숫자`}예요(지금 ${JSON.stringify(raw)}).`); return undefined; } return raw;
        case "flag": if (typeof raw !== "boolean") say(`${what}는 true나 false예요.`); return raw === true;
        case "one": if (!f.of.includes(raw as string)) say(`${what}는 ${f.of.join(" · ")} 중 하나예요(지금 ${String(raw)}).`); return raw;
        case "id": if (!/^[A-Za-z][\w-]{0,15}$/.test(String(raw))) say(`${what}는 영문으로 시작하는 짧은 이름이에요: ${String(raw)}`); return raw;
        case "photo": case "clip": return raw;   // turned into its file by fields()
        case "photos": { const list = Array.isArray(raw) ? raw : []; if (list.length < f.count[0] || list.length > f.count[1]) say(`${what}는 ${f.count[0]}~${f.count[1]}장이에요.`); return list.map((x) => photo(x, what)); }
        case "nums": { const list = Array.isArray(raw) ? raw : []; if (list.length < f.count[0] || list.length > f.count[1] || list.some((x) => typeof x !== "number" || x < (f.from ?? -1e9) || x > (f.to ?? 1e9))) say(`${what}는 숫자 ${f.count[0]}~${f.count[1]}개예요.`); return list; }
        case "obj": return fields(f.of, (raw ?? {}) as Row, what);
        case "part": return part((raw ?? {}) as Row, what, LEFT);
        case "list": {
          const list = Array.isArray(raw) ? raw as unknown[] : [];
          if (list.length < f.count[0] || list.length > f.count[1]) say(`${what}는 ${f.count[0]}~${f.count[1]}개예요(지금 ${list.length}개).`);
          if (typeof f.of === "object" && !Object.keys(f.of).length) return list.map((x, k) => text(x, { most: 14, empty: true }, `${what} ${k + 1}번째`));
          let last: number | undefined;
          return list.map((item, k) => {
            const name = `${what} ${k + 1}번째`, row = (item && typeof item === "object" ? item : {}) as Row;
            const done = f.of === "part" ? part(row, name) : f.of === "row" ? rowOf(row, name) : fields(f.of as Fields, row, name, last);
            if (f.of === "part" && row.at === undefined) say(`${name}는 앞 화면과 바뀌는 말(at)을 적어요.`);
            if (typeof done.at === "number" && last !== undefined) {
              // Lines on one phrase come up one after another; typing and changes each need a phrase of their own.
              if (f.order === "step" && done.at <= last && done.at > last - SCREEN.step * k - 0.001 && row.at === (list[k - 1] as Row)?.at) done.at = round(Math.min(Math.max(last, to - 0.5), last + SCREEN.step));
              else if (f.order === "strict" && done.at <= last) say(`${name}는 바로 앞보다 뒤에 나오는 말에 걸어요.`);
            }
            if (typeof done.at === "number") last = done.at;
            return done;
          });
        }
      }
    };
    const fields = (spec: Fields, raw: Row, what: string, after?: number): Row => {
      const known = new Map(Object.keys(spec).map((k) => [k.replace("!", ""), k])), result: Row = {};
      for (const key of Object.keys(raw)) if (!known.has(key) && key !== "kind" && key !== "row") say(`${what}에 없는 칸이에요: ${key}`);
      for (const [key, k] of known) {
        const v = raw[key];
        if (v === undefined || v === null) { if (k.endsWith("!")) say(`${what}에는 ${key}가 필요해요.`); continue; }
        const f = spec[k];
        if (f.is === "photo") Object.assign(result, photo(v, what)); else if (f.is === "clip") Object.assign(result, clip(v, what));
        else if (f.is === "photos") result.pictures = read(f, v, `${what} ${key}`);
        else { const x = read(f, v, `${what} ${key}`, key === "at" ? after : undefined); if (x !== undefined) result[key] = x; }
      }
      if (typeof result.id === "string") { if (ids.has(result.id)) say(`이름(id)이 두 번 쓰였어요: ${result.id}`); ids.set(result.id, wordsOf(raw)); }
      // How long typing takes: a letter each 0.09 s, done before the next text or the end of the scene.
      for (const key of ["typed", "typing"]) if (Array.isArray(result[key])) { const list = result[key] as Row[];
        list.forEach((t, k) => { t.for ??= round(Math.max(0.2, Math.min(1.4, [...String(t.text)].length * 0.09, (Number(list[k + 1]?.at ?? to) || to) - Number(t.at) - 0.05))); }); }
      return result;
    };
    const rowOf = (raw: Row, what: string): Row => {
      const row = String(raw.row ?? "text"), spec = SCREEN_ROWS[row];
      if (!spec) { say(`${what} row는 ${Object.keys(SCREEN_ROWS).join(" · ")} 중 하나예요(지금 ${row}).`); return {}; }
      const done = { row, ...fields(spec.of, raw, `${what}(${row})`) } as Row;
      if (row === "text" && !done.text && !done.typed) say(`${what}에 글자(text)가 없어요.`);
      if (row === "button" && !done.text && !done.items) say(`${what} 단추에 글자가 없어요.`);
      if (typeof done.face === "string") done.face = plain(done.face);
      if (row === "num" && done.from === undefined) done.from = done.to;
      if (row === "num" && done.from !== done.to && done.runAt === undefined) say(`${what} 숫자가 움직이면 runAt을 적어요.`);
      const right = done.right as Row | undefined;
      if (right && typeof right === "object" && right.to !== undefined && (right.from === undefined || right.at === undefined)) say(`${what} right의 숫자가 움직이면 from · to · at을 다 적어요.`);
      return done;
    };
    const part = (raw: Row, what: string, allowed?: string[]): Row => {
      const kind = String(raw.kind ?? ""), spec = SCREEN_PARTS[kind];
      if (!spec || (allowed && !allowed.includes(kind))) { say(`${what}의 kind는 ${(allowed ?? Object.keys(SCREEN_PARTS)).join(" · ")} 중 하나예요(지금 ${kind || "(비어 있음)"}).`); return { kind: "say", text: "" }; }
      const name = `${what} ${kind}`, done: Row = { kind, ...fields(spec.of, raw, name) };
      if (kind === "chat") {
        let late = false;
        rowsOf(raw.messages).forEach((m, k) => {
          if (!["me", "sys"].includes(String(m.who)) && !NAMED.test(String(m.who))) say(`${name} ${k + 1}번째 who는 me · sys · ${SCREEN_NAMES.join(" · ")} 중 하나예요(지금 ${String(m.who ?? "")}).`);
          if (m.text === undefined && m.photo === undefined) say(`${name} ${k + 1}번째 말풍선이 비었어요.`);
          if (m.at !== undefined) late = true; else if (late) say(`${name} ${k + 1}번째 말풍선이 윗줄보다 먼저 떠요 — 나오는 말(at)을 적어요.`);
        });
        const times = rowsOf(done.messages).map((m) => m.at).filter((t): t is number => typeof t === "number");
        if (times.some((t, k) => k && t < times[k - 1])) say(`${name} 말풍선이 윗줄보다 먼저 떠요 — 말하는 순서대로 놓아요.`);
      }
      if (kind === "table") for (const r of [raw.heads, ...rowsOf(raw.rows).map((x) => x.cells)]) if (!Array.isArray(r) || r.length !== (raw.heads as unknown[] | undefined)?.length) { say(`${name}의 칸 수가 줄마다 달라요.`); break; }
      if (kind === "web") {
        let url: URL | null = null; try { url = new URL(String(raw.url)); } catch { /* said below */ }
        if (!url || url.protocol !== "https:" || !url.hostname.includes(".")) say(`${name} url은 https로 시작하는 공개 주소예요: ${String(raw.url ?? "")}`);
        else { const s = webSource(url.href); if (!s && !sc.source) say(`${name}은 이 장면의 source에 매체 이름과 제목을 적어요(예: Harvard Business Review “What Is Strategy?”).`);
          credit(`캡처:${url.hostname}${url.pathname}`, { url: url.href, source: s?.name ?? String(sc.source ?? url.hostname), license: s?.license ?? "화면 인용(출처 표기)" }); }
        for (const f of rowsOf(raw.find)) if ([...String(f.text ?? "")].length < 3) say(`${name} find는 그 페이지에 있는 3자 이상 글자예요.`);
        done.find = rowsOf(raw.find).map((f) => ({ id: f.id, text: String(f.text ?? "") }));
      }
      if (kind === "num") { done.from ??= done.to; if (done.from !== done.to && done.runAt === undefined) say(`${name}가 움직이면 runAt을 적어요.`); }
      if (kind === "grid") { const only = done.only as Row | undefined; if (only && Number(only.i) >= rowsOf(raw.photos).length) say(`${name} only.i는 사진 번호(0부터)예요.`); }
      if (kind === "map" && Array.isArray(done.walk)) { const [first, ...rest] = done.walk as Row[]; first.at ??= from; if (rest.some((x) => x.at === undefined)) say(`${name} walk는 두 번째 점부터 가는 말(at)을 적어요.`); }
      const cover = done.cover as Row | undefined; if (cover && !cover.stock && !cover.image && !cover.clip) say(`${name} cover에는 photo나 clip이 필요해요.`);
      return done;
    };

    for (const key of Object.keys(sc)) if (!SCENE.includes(key)) say(`장면에 없는 칸이에요: ${key}`);
    const seconds = round(to - from), last = n === scenes.length - 1;
    if (starts[n] && !last && seconds < SCREEN.min) say(`${seconds}초뿐이에요 — 앞뒤 장면과 합치거나 시작하는 말을 바꿔요.`);
    if (sc.chapter !== undefined) {
      if (Object.keys(sc).some((k) => k !== "at" && k !== "chapter")) say("장 제목 장면에는 chapter만 써요.");
      if (starts[n] && seconds > SCREEN.chapter) say(`${seconds}초예요 — 장 제목은 ${SCREEN.chapter}초까지라 다음 장면을 더 이른 말에서 시작해요.`);
      return { from, to, at, chapter: text(sc.chapter, { most: 20 }, "장 제목") };
    }
    const cols = Array.isArray(sc.cols) ? sc.cols.map((c) => rowsOf(Array.isArray(c) ? c : [c])) : [];
    const joiner = (c: Row[]) => c.length === 1 && ["say", "tag"].includes(String(c[0].kind)) && [...String(c[0].text ?? "")].length <= 2;
    if (!cols.length || cols.length > 5 || cols.filter((c) => !joiner(c)).length > 3) say("cols는 나란히 놓는 것 1~3개예요(사이에 → ↔ =은 따로 세지 않아요).");
    if (cols.some((c) => !c.length || c.length > 3)) say("한 칸에 위아래로 놓는 부품은 1~3개예요.");
    const body: Row = { cols: cols.map((c, i) => c.map((p, k) => part(p, `${cols.length > 1 ? `${i + 1}열 ` : ""}${c.length > 1 ? `${k + 1}번째 ` : ""}`.trim()))) };
    for (const key of ["top", "bottom"]) if (sc[key] !== undefined) body[key] = part(sc[key] as Row, key, EDGE);

    const target = (raw: unknown, what: string) => {
      const [id, ...rest] = String(raw ?? "").split(">"), word = rest.join(">"), words = ids.get(id);
      if (words === undefined) say(`${what}의 on은 이 장면에 적은 id예요(지금 ${String(raw ?? "(비어 있음)")}${ids.size ? `, 있는 것 ${[...ids.keys()].join(" · ")}` : ""}).`);
      else if (word && !words.includes(word)) say(`${what}의 on에 적은 낱말 「${word}」이 「${id}」에 없어요.`);
    };
    const extra = (key: string, spec: Fields, most: number, name: string) => {
      const list = rowsOf(sc[key]); if (!list.length) return;
      if (list.length > most) say(`${name}은 ${most}개까지예요(지금 ${list.length}개).`);
      body[key] = list.map((raw, k) => { const what = `${name} ${k + 1}`, x = fields(spec, raw, what); if (raw.on !== undefined) target(raw.on, what);
        if ("end" in spec && typeof x.at === "number") { const up = round(((x.end as number | undefined) ?? to) - x.at); const least = key === "labels" ? SCREEN.label : SCREEN.box; if (up < least) say(`${what}이 ${up}초만 떠 있어요 — ${least}초 넘게 떠 있도록 더 이른 말에서 띄우거나 장면을 늘려요.`); }
        if (key === "labels" && /[.。]$/.test(String(x.text))) say(`${what}에는 마침표를 찍지 않아요: ${x.text}`);
        return x; });
    };
    extra("labels", LABEL, SCREEN.labels, "라벨"); extra("boxes", BOX, SCREEN.boxes, "빨간 네모"); extra("cursor", CURSOR, 5, "커서"); extra("zoom", ZOOM, 3, "확대");
    // The line at the lower right (정본 10절): the maker and the licence where one asks for them, a film's title as a courtesy, and what the AI wrote.
    const own = sc.source === undefined ? "" : text(sc.source, { most: SCREEN.source }, "출처(source)");
    const named = [...seen.values()].map((a) => a.license.startsWith("퍼블릭") ? (a.file.startsWith("움짤:") ? a.source : "") : /^cc[ -]by/i.test(a.license) ? `${a.file.startsWith("캡처:") ? "" : "사진 "}${a.source}, ${a.license}` : "");
    const line = [...new Set([...named, own].filter(Boolean))], fits = line.filter((_, k) => line.slice(0, k + 1).join(" · ").length <= 120);
    if (line.length) body.source = fits.join(" · ") + (fits.length < line.length ? ` 외 ${line.length - fits.length}건은 설명란에` : "");
    for (const [key, a] of seen) { const s = sources.get(key) ?? { ...a, scenes: [] }; s.scenes.push(n + 1); sources.set(key, s); }

    if (starts[n]) {
      if (seconds > SCREEN.max) say(`${seconds}초예요 — 한 장면은 ${SCREEN.max}초까지라 나눠요.`);
      const times = [...moves].sort((a, b) => a - b), gaps = times.map((t, k) => ({ t, gap: (times[k + 1] ?? to) - t })), still = gaps.reduce((a, b) => b.gap > a.gap ? b : a);
      if (!playing && still.gap > SCREEN.still) say(`${round(still.t)}초부터 ${round(still.gap)}초 동안 화면이 그대로예요 — 말에 맞춰 하나 더 나오게 하거나 장면을 나눠요(${SCREEN.still}초까지).`);
    }
    return { from, to, at, ...body };
  });
  for (const [key, count] of shown) if (count > SCREEN.same) issues.push(`움짤 「${key}」을 ${count}번 썼어요 — 한 영상에 ${SCREEN.same}번까지예요.`);
  for (const file of photos.keys()) if (!used.has(file)) issues.push(`assets의 ${file}을 어느 장면에서도 쓰지 않아요 — 지우거나 장면에 넣어요.`);
  const assets: ScreenAsset[] = [...sources.values()].map(({ scenes: at, ...a }) => ({ ...a, use: `장면 ${at.join(", ")}` }));
  return { issues, fuzzy, assets, story: issues.length ? null : { renderer: "broll" as const, look: "screen" as const, duration: round(input.durationSeconds), scenes: out, asked: { scenes, assets: input.askedAssets ?? [] }, subtitles: [] } satisfies ScreenStory };
}

export type ScreenAsked = { file: string; query?: string; commons?: string; use?: string };
/** The photos the AI asked for; an address or a licence it wrote itself is never taken. */
export function askedPhotos(value: unknown) {
  const issues: string[] = [], files = new Set<string>();
  const list = (Array.isArray(value) ? value : []).map((item, n): ScreenAsked => {
    const a = (item ?? {}) as Record<string, unknown>, file = String(a.file ?? ""), say = (what: string) => issues.push(`assets ${n + 1}번째(${file || "이름 없음"}): ${what}`);
    if (!/^[a-z0-9][a-z0-9_-]{0,40}\.jpg$/.test(file)) say("file은 영문 소문자 · 숫자 · - · _ 와 .jpg예요.");
    if (files.has(file)) say("같은 파일 이름이 두 번 나와요."); files.add(file);
    const extra = Object.keys(a).filter((key) => !["file", "query", "commons", "use"].includes(key)); if (extra.length) say(`${extra.join(" · ")}는 적지 않아요. 주소와 출처는 OS가 찾아 적어요.`);
    const query = typeof a.query === "string" && a.query.trim() ? a.query.trim() : undefined, commons = typeof a.commons === "string" && a.commons.trim() ? a.commons.trim() : undefined;
    if (Boolean(query) === Boolean(commons)) say("query(검색어)나 commons(위키미디어 파일 이름) 중 하나만 적어요.");
    return { file, ...(query ? { query } : {}), ...(commons ? { commons } : {}), ...(typeof a.use === "string" ? { use: a.use.slice(0, 200) } : {}) };
  });
  if (list.length > 40) issues.push(`assets는 40장까지예요(지금 ${list.length}장).`);
  return { list, issues };
}

/** What the AI's card shows as the shape of a list: another video's scenes, made to pass the check above (tests/screen-storyboard.test.mjs). */
export const SCREEN_EXAMPLE = { scenes: [
  { at: "운동 앱을 지웠다가", cols: [[{ kind: "phone", title: "운동 앱", rows: [{ text: "이번 주", right: { text: "0회", tone: "red" } }, { text: "알림", switch: { on: true, at: "꺼 놨어요" }, id: "bell" }] }]], labels: [{ at: "꺼 놨어요", on: "bell", text: "또 껐음", tone: "red" }] },
  { at: "주말마다 같은", cols: [[{ kind: "say", text: "토요일", size: "s" }, { kind: "chat", title: "민지", messages: [{ who: "민지", text: "내일 일찍 볼래?" }, { who: "me", text: "내일은 쉴래", at: "쉬고 싶다고", id: "no" }] }], [{ kind: "clip", clip: "멍한-기다림", at: "하루 종일" }]] },
  { at: "의지가 아니라", cols: [[{ kind: "card", title: "흔한 생각", rows: [{ text: "의지 문제", size: "l", strike: "순서" }] }], [{ kind: "say", text: "→", size: "xl" }], [{ kind: "card", title: "진짜 이유", rows: [{ text: "**순서** 문제", size: "l", at: "순서" }] }]] },
  { at: "습관이라는 말은", cols: [[{ kind: "web", url: "https://en.wikipedia.org/wiki/Habit", find: [{ id: "w", text: "routine of behavior" }] }]], boxes: [{ at: "되풀이하는", on: "w" }], labels: [{ at: "되풀이하는", on: "w", text: "되풀이하는 행동" }] },
  { at: "그래서 신발부터", cols: [[{ kind: "photo", photo: "shoes.jpg", name: "현관 앞 운동화" }]] },
  { at: "첫 번째", chapter: "1. 순서부터 바꾸기" }],
  assets: [{ file: "shoes.jpg", query: "running shoes by front door", use: "신발부터 꺼내 두는 말" }] };
