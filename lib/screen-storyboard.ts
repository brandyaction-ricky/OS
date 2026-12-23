// 관점 전달형 「익숙한 화면」 장면표 (베이직한 생각 화면 엔진 v1, 2026-12-23): the words shown as screens people know — a chat, phone settings, a
// receipt, a menu. The staff AI gives every moment as the phrase it is said on; the OS finds each phrase in the words and gives the engine
// (outside the repository, called by tools/screen/render.py) seconds. What to show for which words is the 화면 스타일 정본's; here are only
// the forms the engine draws without outside material, the letters that fit each one, and the times a machine can count.
// ponytail: 사진 · 움짤 · 실제 캡처 (photo · clip · web) wait until the OS can fetch and credit them; the engine already draws them.
import { myinCueFinder } from "./myin-storyboard.ts";
import { wordIndex } from "./broll-storyboard.ts";

type Words = [number, number, string][];
type Row = Record<string, unknown>;
interface Form {
  /** What it is for, one line for the AI's card. */ about: string;
  /** Texts that wrap: the longest run of letters without a space, since a line only breaks at a space. */ word?: Record<string, number>;
  /** Letters each text holds. */ text?: Record<string, number>; needs?: string[];
  numbers?: string[]; cues?: string[];
  /** Letters of a `change` text on the form itself (its words turn into others at a phrase). */ change?: number;
  /** One list of rows: how many, the id a label points at (#m0, #m1 …), and each row's own fields. */
  rows?: { key: string; count: [number, number]; id: string; text: Record<string, number>; needs: string[]; numbers?: string[]; flags?: string[]; cues: string[]; change?: number };
  /** Ids besides the rows' a label can point at. */ ids?: string[];
}
export const SCREEN_FORMS: Record<string, Form> = {
  chat: { about: "카톡 — messages[{who, text, at, read}]. who는 me(나) · 이름 · sys(가운데 안내 줄). members는 방 인원(일대일은 0)",
    text: { title: 14 }, needs: ["title"], numbers: ["members"], word: { text: 15 }, rows: { key: "messages", count: [1, 7], id: "m", text: { who: 6, text: 34, read: 6 }, needs: ["who", "text"], cues: ["at"] } },
  settings: { about: "휴대폰 설정 — rows[{label, sub, value 또는 on(true · false), toggleAt, change}]. on인 줄은 toggleAt에서 스위치가 바뀜",
    text: { title: 11 }, needs: ["title"], rows: { key: "rows", count: [2, 4], id: "r", text: { label: 11, sub: 20, value: 7 }, needs: ["label"], flags: ["on"], cues: ["at", "toggleAt"], change: 7 } },
  search: { about: "검색창 — query가 typeAt에서 타이핑되고 results[{title, desc, at}]가 아래에 뜸",
    text: { query: 22 }, needs: ["query"], cues: ["typeAt"], ids: ["q"], word: { desc: 30 }, rows: { key: "results", count: [0, 4], id: "r", text: { title: 22, desc: 64 }, needs: ["title"], cues: ["at"] } },
  posts: { about: "댓글 · 커뮤니티 글 — items[{who, text, ago, at}]. 되풀이되는 말은 ==노란 형광==",
    text: { title: 20 }, needs: ["title"], word: { text: 26 }, rows: { key: "items", count: [2, 5], id: "r", text: { who: 6, text: 48, ago: 8 }, needs: ["who", "text"], cues: ["at"] } },
  menu: { about: "메뉴판 — items[{name, price(숫자는 원, 글자도 됨), at, offAt}]. offAt에서 지워짐",
    text: { title: 11 }, needs: ["title"], rows: { key: "items", count: [1, 6], id: "r", text: { name: 13, price: 14 }, needs: ["name", "price"], cues: ["at", "offAt"] } },
  sign: { about: "간판 — text 한 줄, change로 바뀜", text: { text: 13 }, needs: ["text"], change: 13, ids: ["s"] },
  compare: { about: "카드 비교 — cards[{small(위 작은 이름), text(큰 글자), at, change}], mark는 ↔ · → · = 중 하나",
    text: { mark: 1 }, word: { text: 7 }, rows: { key: "cards", count: [2, 3], id: "c", text: { small: 11, text: 14 }, needs: ["text"], cues: ["at"], change: 14 } },
  paper: { about: "영수증 · 메모 — rows[{left, right(숫자는 원, 글자도 됨), at}], total은 마지막 합계 줄(이 장면의 결론)",
    text: { title: 12, total: 10 }, needs: ["title"], ids: ["t"], rows: { key: "rows", count: [1, 7], id: "r", text: { left: 13, right: 8 }, needs: ["left", "right"], cues: ["at"] } },
  list: { about: "체크 목록 · 문제지 — items[{text, at, mark(x · o), markAt}]",
    text: { title: 20 }, needs: ["title"], rows: { key: "items", count: [2, 6], id: "r", text: { text: 20, mark: 1 }, needs: ["text"], cues: ["at", "markAt"] } },
  stat: { about: "큰 숫자 — label, value(숫자), unit(단위). start를 적으면 그 숫자에서 value까지 runAt에서 올라감", text: { label: 20, unit: 3 }, needs: ["label", "value"], numbers: ["start", "value"], cues: ["runAt"], ids: ["n"] },
  line: { about: "큰 글자 한두 줄(줄바꿈 \\n) — 짧은 결론에만", text: { text: 19 }, needs: ["text"], change: 19, ids: ["l"] },
  chapter: { about: "장 제목 — 검은 화면에 글자만", text: { text: 20 }, needs: ["text"] },
};
/** Side by side a form gets half the width, so its letters are fewer. */
const HALF: Record<string, Record<string, number>> = { chat: { text: 26, word: 12 }, list: { text: 14, title: 14 }, sign: { text: 7, change: 7 }, line: { text: 9, change: 9 }, stat: { label: 14 } };
const PAIRED = ["chat", "settings", "menu", "paper", "list", "sign", "line", "stat"];
const LATER = { photo: "사진", clip: "움짤", web: "실제 캡처" } as Record<string, string>;
/** 대화명 (정본 3절): one name keeps one role through every video of the channel, and no real person's name is used. */
export const SCREEN_NAMES = ["팀장님", "서연", "도윤", "민지", "현우", "지수", "손님 1", "손님 2", "단골 1"];
/** Seconds: a scene, a chapter card, a picture that does not change, a label on screen (정본 8절). */
export const SCREEN = { min: 1.2, max: 12.5, chapter: 3, still: 5.5, label: 1.2, labels: 3, labelChars: 17, boxes: 2, source: 60 } as const;
const COMMON = ["at", "type", "labels", "boxes", "source"];
const TONES = ["white", "red", "black"], POSITIONS = ["right", "left", "top", "bottom", "center"];
export const screenNotice = "앱 화면, 대화, 숫자, 후기, 가게 이름은 설명용 예시입니다.";

export interface ScreenScene extends Row { from: number; to: number; at: string; type: string }
/** asked: the list as the AI wrote it, phrases and all, so a 수정 요청 can hand it back to be changed only where the note says. */
export interface ScreenStory { renderer: "broll"; look: "screen"; duration: number; scenes: ScreenScene[]; asked: Row[]; subtitles: [number, number, string][] }

const round = (n: number) => Math.round(n * 1000) / 1000;
/** Letters as drawn: the marks are colours, not letters; a line break starts a new line, so the longest line counts. */
const letters = (s: string) => Math.max(...s.replace(/\*\*|==/g, "").split("\n").map((line) => line.length));
/** The chat window opens 660 px tall; more bubbles make it taller, up to the 960 where its letters are still 36 px. Measured in the engine. */
const CHAT = { window: 660, most: 960, frame: 110, bubble: 94, line: 50, name: 32, note: 66 } as const;
const chatHeight = (messages: Row[], half: boolean) => messages.reduce<number>((sum, m, i) => m.who === "sys" ? sum + CHAT.note
  : sum + CHAT.bubble + CHAT.line * (Math.ceil(letters(String(m.text ?? "")) / (half ? 13 : 17)) - 1) + (m.who !== "me" && messages[i - 1]?.who !== m.who ? CHAT.name : 0), CHAT.frame);
const rowsOf = (value: unknown): Row[] => Array.isArray(value) ? value.map((v) => v && typeof v === "object" ? v as Row : {}) : [];

export function checkScreen(value: unknown, input: { words: Words; durationSeconds: number }) {
  const issues: string[] = [], fuzzy: string[] = [];
  const scenes = rowsOf((value as { scenes?: unknown })?.scenes);
  if (scenes.length < 2) return { issues: ["scenes가 비었거나 하나뿐이에요."], fuzzy, story: null };
  // The look was changed while an AI held the job: its card was for the other one.
  if (scenes.every((sc) => sc.type === undefined)) return { issues: ["이 영상의 화면 스타일이 「익숙한 화면」으로 바뀌었어요 — list부터 다시 확인해 claim하면 새 지시서가 나와요."], fuzzy, story: null };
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
    const where = `[장면 ${n + 1}]`, type = String(sc.type ?? ""), at = String(sc.at ?? "");
    const from = round(n === 0 ? 0 : starts[n]?.at ?? 0), to = round(starts.slice(n + 1).find(Boolean)?.at ?? input.durationSeconds);
    const base = { from, to, at, type };
    /** When something on this screen changes: what keeps a long scene from standing still. */
    const moves = [from];
    const cue = (phrase: unknown, what: string) => {
      if (typeof phrase === "number") { issues.push(`${where} ${what}는 초가 아니라 그때 나오는 말로 적어요.`); return undefined; }
      const h = starts[n] ? hit(String(phrase ?? "").trim(), starts[n]!.char, `${where} ${what}`) : null;
      if (!h) return undefined;
      if (h.at < from || h.at >= to) { issues.push(`${where} ${what} 문구가 이 장면 안에 없어요: ${phrase}`); return undefined; }
      moves.push(h.at);
      return round(h.at);
    };
    const text = (raw: unknown, most: number, what: string, breaks = false, word = 99) => {
      const s = String(raw).trim(), long = s.replace(/\*\*|==/g, "").split(/\s+/).find((w) => w.length > word);
      if (long) issues.push(`${where} ${what}에 띄어쓰기 없이 ${word}자가 넘는 말이 있어 칸 밖으로 나가요: ${long}`);
      if (letters(s) > most) issues.push(`${where} ${what}는 ${most}자까지예요(지금 ${letters(s)}자): ${s}`);
      if (s.includes("\n") && !breaks) issues.push(`${where} ${what}에는 줄바꿈을 쓰지 않아요.`);
      for (const mark of ["**", "=="]) if (s.split(mark).length % 2 === 0) issues.push(`${where} ${what}의 ${mark} 표시가 짝이 안 맞아요: ${s}`);
      return s;
    };
    const changes = (raw: unknown, most: number, what: string, breaks = false) => rowsOf(raw).map((c, k) => ({ at: cue(c.at, `${what} change ${k + 1}의 at`), text: text(c.text ?? "", most, `${what} change ${k + 1}`, breaks), ...(c.red === true ? { red: true } : {}) }));

    /** One form's fields, read from what the AI wrote; `half` = inside a pair. */
    const read = (raw: Row, kind: string, what: string, half: boolean): Row => {
      const form = SCREEN_FORMS[kind], half_ = half ? HALF[kind] ?? {} : {}, result: Row = { type: kind };
      const known = [...COMMON, ...Object.keys(form.text ?? {}), ...(form.numbers ?? []), ...(form.cues ?? []), ...(form.change ? ["change"] : []), ...(form.rows ? [form.rows.key] : []), ...(half ? ["head"] : [])];
      for (const key of Object.keys(raw)) if (!known.includes(key)) issues.push(`${where} ${what}${kind}에 없는 칸이에요: ${key}`);
      for (const key of form.needs ?? []) if (raw[key] === undefined || raw[key] === "") issues.push(`${where} ${what}${kind}에는 ${key}가 필요해요.`);
      for (const [key, most] of Object.entries(form.text ?? {})) if (raw[key] !== undefined) result[key] = typeof raw[key] === "number" ? raw[key] : text(raw[key], half_[key] ?? most, `${what}${key}`, kind === "line");
      for (const key of form.numbers ?? []) if (raw[key] !== undefined) {
        if (!Number.isFinite(Number(raw[key]))) issues.push(`${where} ${what}${key}는 숫자예요: ${raw[key]}`); else result[key] = Number(raw[key]);
      }
      for (const key of form.cues ?? []) if (raw[key] !== undefined) result[key] = cue(raw[key], `${what}${key}`);
      if (form.change && raw.change !== undefined) result.change = changes(raw.change, half_.change ?? form.change, what, kind === "line");
      if (half && raw.head !== undefined) result.head = text(raw.head, 12, `${what}head`);
      if (form.rows) result[form.rows.key] = readRows(raw, kind, what, half_);
      if (kind === "chat") {
        const tall = chatHeight(rowsOf(raw.messages), half);
        if (tall > CHAT.most) issues.push(`${where} ${what}말풍선이 많거나 길어 위쪽이 잘려요 — 말풍선을 줄이거나 장면을 나눠요.`); else if (tall > CHAT.window) result.h = tall;
      }
      if (kind === "compare" && raw.mark !== undefined && !["↔", "→", "="].includes(String(raw.mark))) issues.push(`${where} mark는 ↔ · → · = 중 하나예요.`);
      if (kind === "paper") {
        const amounts = rowsOf(raw.rows).map((r) => r.right);
        if (typeof raw.total === "number" && amounts.every((a) => typeof a === "number") && (amounts as number[]).reduce((a, b) => a + b, 0) !== raw.total) issues.push(`${where} 합계(total)가 줄을 더한 값과 달라요.`);
      }
      return result;
    };
    const readRows = (raw: Row, kind: string, what: string, half: Record<string, number>) => {
      const spec = SCREEN_FORMS[kind].rows!, rows = rowsOf(raw[spec.key]), wraps = SCREEN_FORMS[kind].word;
      const word = wraps && (half.word ? { text: half.word } : kind === "compare" && rows.length > 2 ? { text: 5 } : wraps);
      if (rows.length < spec.count[0] || rows.length > spec.count[1]) issues.push(`${where} ${what}${spec.key}는 ${spec.count[0]}~${spec.count[1]}개예요(지금 ${rows.length}개).`);
      let last: number | undefined;
      return rows.map((row, k): Row => {
        const name = `${what}${spec.key} ${k + 1}번째 `, result: Row = {};
        const known = [...Object.keys(spec.text), ...(spec.flags ?? []), ...spec.cues, ...(spec.change ? ["change"] : [])];
        for (const key of Object.keys(row)) if (!known.includes(key)) issues.push(`${where} ${name}줄에 없는 칸이에요: ${key}`);
        for (const key of spec.needs) if (row[key] === undefined || row[key] === "") issues.push(`${where} ${name}줄에는 ${key}가 필요해요.`);
        for (const [key, most] of Object.entries(spec.text)) if (row[key] !== undefined) result[key] = typeof row[key] === "number" ? row[key] : text(row[key], half[key] ?? most, `${name}${key}`, false, word?.[key]);
        for (const key of spec.flags ?? []) if (row[key] !== undefined) result[key] = row[key] === true;
        for (const key of spec.cues) if (row[key] !== undefined) { const t = cue(row[key], `${name}${key}`); if (t !== undefined) result[key] = t; }
        if (spec.change && row.change !== undefined) result.change = changes(row.change, half.change ?? spec.change, name);
        // 답이 질문보다 먼저 나오면 안 된다: rows come in from the top, each on or after the one above.
        if (last !== undefined && typeof result.at !== "number" && row.at === undefined) issues.push(`${where} ${name}줄은 윗줄보다 먼저 떠요 — 나오는 말(at)을 적어요.`);
        if (typeof result.at === "number") { if (last !== undefined && result.at < last) issues.push(`${where} ${name}줄이 윗줄보다 먼저 떠요 — 말하는 순서대로 놓아요.`); last = result.at; }
        if ((kind === "chat" || kind === "posts") && !SCREEN_NAMES.includes(String(row.who)) && !(kind === "chat" && ["me", "sys"].includes(String(row.who))))
          issues.push(`${where} ${name}who는 ${kind === "chat" ? "me · sys · " : ""}${SCREEN_NAMES.join(" · ")} 중 하나예요(지금 ${String(row.who ?? "")}).`);
        if (kind === "list" && row.mark !== undefined && !["x", "o"].includes(String(row.mark))) issues.push(`${where} ${name}mark는 x나 o예요.`);
        if (kind === "settings" && row.value === undefined && row.on === undefined) issues.push(`${where} ${name}줄에는 value나 on이 필요해요.`);
        if (kind === "settings" && row.toggleAt !== undefined && row.on === undefined) issues.push(`${where} ${name}toggleAt은 on이 있는 줄에만 써요.`);
        return result;
      });
    };
    const idsOf = (kind: string, raw: Row, side = "") => { const f = SCREEN_FORMS[kind]; return [...(f?.ids ?? []), ...(f?.rows ? rowsOf(raw[f.rows.key]).map((_, k) => `${f.rows!.id}${k}`) : [])].map((id) => `#${side}${id}`); };

    let body: Row, ids: string[] = [];
    if (LATER[type]) { issues.push(`${where} ${LATER[type]}(${type})은 아직 못 넣어요 — 글자로 그리는 화면으로 바꾸고, 필요한 자료는 suggestions에 적어요.`); return base; }
    if (type === "pair") {
      body = {};
      for (const [side, key] of [["L", "left"], ["R", "right"]] as const) {
        const half = (sc[key] ?? {}) as Row, kind = String(half.type ?? "");
        if (!PAIRED.includes(kind)) { issues.push(`${where} pair의 ${key}는 ${PAIRED.join(" · ")} 중 하나예요(지금 ${kind || "(비어 있음)"}).`); return base; }
        body[key] = read(half, kind, `${key} `, true); ids.push(...idsOf(kind, half, side));
      }
      for (const key of Object.keys(sc)) if (![...COMMON, "left", "right"].includes(key)) issues.push(`${where} pair에 없는 칸이에요: ${key}`);
    } else if (SCREEN_FORMS[type]) { body = read(sc, type, "", false); ids = idsOf(type, sc); }
    else { issues.push(`${where} type은 ${[...Object.keys(SCREEN_FORMS), "pair"].join(" · ")} 중 하나예요(지금 ${type || "(비어 있음)"}).`); return base; }

    const labels = rowsOf(sc.labels), boxes = rowsOf(sc.boxes);
    if (type === "chapter" && (labels.length || boxes.length)) issues.push(`${where} 장 제목에는 라벨 · 네모를 넣지 않아요.`);
    if (labels.length > SCREEN.labels) issues.push(`${where} 라벨은 ${SCREEN.labels}개까지예요(지금 ${labels.length}개).`);
    if (boxes.length > SCREEN.boxes) issues.push(`${where} 빨간 네모는 ${SCREEN.boxes}개까지예요(지금 ${boxes.length}개).`);
    const target = (raw: unknown, what: string) => { if (!ids.includes(String(raw))) issues.push(`${where} ${what}의 target은 ${ids.join(" · ")} 중 하나예요(지금 ${String(raw ?? "(비어 있음)")}).`); return String(raw); };
    const span = (row: Row, what: string) => {
      const a = cue(row.at, `${what}의 at`), end = row.end === undefined ? undefined : cue(row.end, `${what}의 end`);
      if (a !== undefined && (end ?? to) - a < SCREEN.label) issues.push(`${where} ${what}이 ${round((end ?? to) - a)}초만 떠 있어요 — ${SCREEN.label}초 넘게 떠 있도록 더 이른 말에서 띄우거나 장면을 늘려요.`);
      return { at: a, ...(end === undefined ? {} : { end }) };
    };
    if (labels.length) body.labels = labels.map((l, k) => {
      const what = `라벨 ${k + 1}`, words = text(l.text ?? "", SCREEN.labelChars, what);
      if (!words) issues.push(`${where} ${what}에 글자가 없어요.`);
      if (/[.。]$/.test(words)) issues.push(`${where} ${what}에는 마침표를 찍지 않아요: ${words}`);
      if (l.pos !== undefined && !POSITIONS.includes(String(l.pos))) issues.push(`${where} ${what}의 pos는 ${POSITIONS.join(" · ")} 중 하나예요.`);
      if (l.tone !== undefined && !TONES.includes(String(l.tone))) issues.push(`${where} ${what}의 tone은 ${TONES.join(" · ")} 중 하나예요.`);
      return { ...span(l, what), text: words, target: target(l.target, what), pos: String(l.pos ?? "right"), tone: String(l.tone ?? "white") };
    });
    if (boxes.length) body.boxes = boxes.map((b, k) => ({ ...span(b, `네모 ${k + 1}`), target: target(b.target, `네모 ${k + 1}`) }));
    if (sc.source !== undefined) body.source = text(sc.source, SCREEN.source, "출처(source)");

    if (starts[n]) {
      const most = type === "chapter" ? SCREEN.chapter : SCREEN.max, seconds = round(to - from);
      if (n < scenes.length - 1 && seconds < SCREEN.min) issues.push(`${where} ${seconds}초뿐이에요 — 앞뒤 장면과 합치거나 시작하는 말을 바꿔요.`);
      if (seconds > most) issues.push(`${where} ${seconds}초예요 — ${type === "chapter" ? `장 제목은 ${most}초까지라 다음 장면을 더 이른 말에서 시작해요` : `한 장면은 ${most}초까지라 나눠요`}.`);
      const times = [...moves].sort((a, b) => a - b), gaps = times.map((t, k) => ({ t, gap: (times[k + 1] ?? to) - t })), still = gaps.reduce((a, b) => b.gap > a.gap ? b : a);
      if (type !== "chapter" && still.gap > SCREEN.still) issues.push(`${where} ${round(still.t)}초부터 ${round(still.gap)}초 동안 화면이 그대로예요 — 말에 맞춰 하나 더 나오게 하거나 장면을 나눠요(${SCREEN.still}초까지).`);
    }
    return { ...body, ...base };
  });
  return { issues, fuzzy, story: issues.length ? null : { renderer: "broll" as const, look: "screen" as const, duration: round(input.durationSeconds), scenes: out, asked: scenes, subtitles: [] } satisfies ScreenStory };
}
