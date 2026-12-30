// 베마이 장면표 · 화면 스타일 r11 (디자이너 가이드 r11, 2026-12-15). The scene numbers are the guide's: S02 · S03 · S04 · S08 text screens,
// D01–D36 diagrams, S13–S47 cards and tables, O01–O03 things and S10 · S12 screens (lib/basic-diagrams.ts), the character alone C04, the
// designer's 원화 screens A01 · A02 and the end screen S48. A run made before r11 keeps v6 and its own numbers (lib/basic-storyboard.ts).
// The renderer is tools/basic/look_r11.py + diagram_r11.py + s_forms.py + s_screens.py.
import { BASIC_SHAPES, basicShape, SCREEN_CAPTION } from "./basic-diagrams.ts";
import { BASIC_OBJECTS } from "./basic-objects.ts";
import { matchingBlocks, myinCueFinder, myinNorm } from "./myin-storyboard.ts";
import { splitSentences } from "./youtube-voice-dirs.ts";
import { wordIndex } from "./broll-storyboard.ts";
import { quoteBreaks } from "./myin-subtitles.ts";

type Words = [number, number, string][];
export const BASIC_R11_TEXT = {
  S02: "질문 타이포 · 핵심 한 줄 — 가운데 1~2줄(둘째 줄은 reveal에서 뜸, 장면 시작 2초 안). 판단 · 반문만 남길 때",
  S03: "공감 한 줄 · 어두운 바탕 — 검정 바탕 가운데 핵심 한 줄. 첫 질문 · 감정",
  S04: "질문 → 답 — 큰 글자 한 줄이 혼자 떠 있다가 reveal에서 같은 자리가 답 한 줄로 바뀜. 질문이 아니어도 앞말과 결론이 2초 넘게 떨어져 있으면 S02가 아니라 이것",
  S08: "챕터 전환 · 레드 — 메인 레드 바탕에 짧은 한 줄(강조 없음). 생각의 순서가 뒤집힐 때",
  C04: "인물만 — 기본 포즈(pose) 하나를 가운데에, 글자 없음. 화자의 판단 · 속말 · 질문을 인물로 보여 줄 때 (흰색 · 밝은 회색 바탕만)",
  A01: "원화 단독 — 상황 원화(art) 하나를 가운데 크게, 글자 없음. 감정 · 상황이 핵심일 때 3~6초 (흰색 · 밝은 회색 바탕만)",
  A02: "원화와 이름 — 오른쪽 상황 원화(art) + 왼쪽 짧은 이름 하나(「광고」 「후기」). 문장은 쓰지 않음 (흰색 · 밝은 회색 바탕만)",
  S48: "엔드 화면 — 시청자가 답할 질문 1~2줄(메인 레드). 채널 이름 · 「댓글로 남겨 주세요」 · 다음 영상 자리는 저절로 들어감, 아래 자막 없음. 맨 마지막 장면에만 (흰색 · 밝은 회색 바탕만)",
} as const;
export const BASIC_R11_BGS = { black: "검정 — 질문을 혼자 읽을 때", red: "메인 레드 — 장 전환(생각의 순서가 뒤집힐 때), 짧은 말만 · 강조 없음", white: "흰색 — 해 볼 방법(제안)", gray: "밝은 회색 — 정보 · 비교 · 과정" } as const;
/** 가이드 10절 기본 포즈 5종 (전신, 검은 선 · 검은 바지라 밝은 바탕에만); the file is pose/<key>.png on the render PC. The first is the default. */
export const BASIC_R11_POSES = { ok: "손으로 원 — 말을 건넬 때", flag: "깃발 — 시작을 알릴 때", hips: "허리에 손 — 써 보고 싶을 때", news: "신문 — 처음 알았을 때", walk: "걷기 — 거래하러 갈 때" } as const;
/** 디자이너 원화 (가이드 10절): one whole picture a scene, never cropped; the file is art/<key>.png on the render PC. */
export const BASIC_R11_ART = {
  M01: "핵심 고객 찾기 — 돋보기로 여러 사람 가운데 한 손님을 찾음", M02: "광고를 지나치는 사람들", M03: "새어 나가는 광고비",
  M04: "광고 소재 A/B 테스트", M05: "장바구니 이탈", M06: "친구에게 추천하는 고객",
  B01: "진열대에서 눈에 띄는 제품", B02: "고객 인터뷰", B03: "브랜드 심벌 디자인", B04: "간판과 패키지의 일관성",
  B05: "로고를 보고 떠올린 매장", B06: "재방문과 스탬프 적립",
  L01: "주문 폭주 — 운송장을 뽑고 택배를 쌈", L02: "늦은 밤의 노트북 — 피곤한 심야 작업", L03: "돋보기와 그래프 — 매출이 떨어진 원인을 찾음",
  L04: "전구와 메모 — 아이디어를 찾음", L05: "카메라와 마이크 — 유튜브 촬영", L06: "주문 알림 — 첫 주문을 축하함",
} as const;
/** Letters: 핵심 한 줄 (페이퍼로지 112px in x160–1760), 상황 (Pretendard 46px), 도식 제목 (페이퍼로지 80px), 작은 캡션 (Pretendard 33px); seconds a scene.
 *  alone: 상황 줄만 떠 있어도 되는 시간. hold: 마지막 요소가 뜬 뒤 그대로 두는 시간 (가이드 6쪽). */
export const BASIC_R11 = { core: 15, situation: 30, title: 18, caption: 28, min: 1.5, max: 15, alone: 2, hold: 1.5 } as const;
/** 인물 옆 문장 (채널 담당자 제안 · 대표 승인 2026-12-29): no longer for a new list — the words beside the figure said the subtitle twice.
 *  The renderer still draws them for a video already made. */
const BESIDE = ["C01", "C02", "C03"];
/** A02 · S48 keep their words to the left half (core 103px / end 80px in x160–960), so they are shorter. A02 takes one short name, never a
 *  sentence: the character and the words come on separate screens (정본 2026-12-29). */
export const BASIC_R11_HALF = { core: 8, end: 10 } as const;
type Bg = keyof typeof BASIC_R11_BGS;
const ONLY_BG: Record<string, Bg[]> = { S03: ["black"], S08: ["red"], C04: ["white", "gray"], A01: ["white", "gray"], A02: ["white", "gray"], S48: ["white", "gray"] };
const DIAGRAM_BG: Bg[] = ["gray", "white"];
const OBJECT_PARTS = Object.keys(BASIC_SHAPES).filter((k) => BASIC_SHAPES[k].objects);

export interface BasicR11Scene { from: number; to: number; at: string; part: string; bg: Bg; lines?: string[]; pose?: string; art?: string; caption?: string;
  reveal?: number; title?: string; items?: string[]; objects?: string[]; appear?: number[]; highlight?: number; focus?: number }
const round = (n: number) => Math.round(n * 1000) / 1000;
const letters = (s: string) => s.replace(/\*/g, "").length;
const str = (v: unknown) => String(v ?? "").trim();

export function checkBasicR11(value: unknown, input: { words: Words; durationSeconds: number }) {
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
  const starts = scenes.map((sc, n) => { const s = hit(str(sc.at), pos, `[장면 ${n + 1}]`); if (s) pos = s.char + 1; return s; });
  const parts = [...Object.keys(BASIC_R11_TEXT), ...Object.keys(BASIC_SHAPES)];
  const out = scenes.map((sc, n): BasicR11Scene => {
    const where = `[장면 ${n + 1}]`, part = str(sc.part), at = str(sc.at), bg = str(sc.bg) as Bg;
    const from = n === 0 ? 0 : starts[n]?.at ?? 0, to = starts.slice(n + 1).find(Boolean)?.at ?? input.durationSeconds;
    const scene: BasicR11Scene = { from: round(from), to: round(to), at, part, bg };
    if (BESIDE.includes(part)) { issues.push(`${where} ${part}(인물 옆 문장)은 이제 쓰지 않아요 — 인물이 필요하면 글자 없이 C04(또는 맞는 상황 원화 A01), 문장이 필요하면 인물 없이 S02 · S04를 써요.`); return scene; }
    if (!parts.includes(part)) { issues.push(`${where} part는 ${parts.join(" · ")} 중 하나예요(지금 ${part || "(비어 있음)"}).`); return scene; }
    if (n === 0 && starts[0] && starts[0].char > 0) issues.push(`${where} 첫 장면 at은 원고 첫 말이에요.`);
    if (starts[n] && n < scenes.length - 1 && to - from < BASIC_R11.min) issues.push(`${where} ${round(to - from)}초뿐이에요 — 앞뒤 장면과 합치거나 시작 문구를 바꿔요.`);
    if (starts[n] && to - from > BASIC_R11.max) issues.push(`${where} ${round(to - from)}초 동안 한 화면이에요 — 판단이 바뀌는 말에서 나눠요(${BASIC_R11.max}초까지).`);
    const kind = BASIC_SHAPES[part];
    const allowed = kind ? kind.bgs ?? DIAGRAM_BG : ONLY_BG[part] ?? (Object.keys(BASIC_R11_BGS) as Bg[]);
    if (!allowed.includes(bg)) issues.push(`${where} ${part}의 bg(배경)는 ${allowed.join(" · ")}${allowed.length > 1 ? " 중 하나" : ""}예요(지금 ${bg || "(비어 있음)"}).`);
    // a phrase said inside this scene, after `after` (characters into the script); its second, or null
    const inside = (phrase: string, after: number, label: string) => {
      const h = starts[n] ? hit(phrase, after, `${where} ${label}`) : null;
      if (h && (h.at <= from || h.at >= to)) { issues.push(`${where} ${label} 문구가 이 장면 안에 없어요: ${phrase}`); return null; }
      return h;
    };
    const caption = str(sc.caption);
    if (caption.length > BASIC_R11.caption) issues.push(`${where} 작은 캡션(caption)은 ${BASIC_R11.caption}자까지예요(지금 ${caption.length}자).`);
    if (caption && (part === "S48" || part === "A01" || part === "C04")) issues.push(`${where} ${part}에는 캡션(caption)을 쓰지 않아요.`);
    if (caption || kind?.screen) scene.caption = kind?.screen ? SCREEN_CAPTION : caption;
    // 완성된 화면을 읽을 시간 (가이드 6쪽): the last thing to appear, then hold seconds without a change
    const held = (last: number, what: string) => {
      if (starts[n] && to - last < BASIC_R11.hold - 0.01) issues.push(`${where} ${what} 뜬 뒤 ${round(to - last)}초 만에 장면이 끝나요 — 마지막 것이 뜨고 ${BASIC_R11.hold}초는 그대로 둬요(다음 장면을 늦추거나 더 앞의 말에서 띄워요).`);
    };
    if (kind) {
      const title = str(sc.title), items = Array.isArray(sc.items) ? sc.items.map(str) : [];
      const diagram = basicShape(part, items.length), counts = [...new Set([kind, ...(kind.more ?? [])].map((s) => s.items.length))].sort((a, b) => a - b);
      if (kind.title === "none") { if (title) issues.push(`${where} ${part} ${kind.name} — 제목(title) 없이 그려요. title을 빼요.`); }
      else if ((!title && kind.title !== "optional") || title.length > BASIC_R11.title) issues.push(`${where} 도식 제목(title)은 1~${BASIC_R11.title}자예요(지금 ${title.length}자).`);
      if (items.length !== diagram.items.length || items.some((t) => !t)) issues.push(`${where} ${part} ${kind.name}의 items는 ${counts.join(" · ")}개예요: ${diagram.items.join(" · ")} (지금 ${items.length}개).`);
      items.forEach((t, k) => {
        const starred = diagram.items[k]?.includes("*별표*"), size = starred ? letters(t) : t.length;
        if (k < diagram.chars.length && size > diagram.chars[k]) issues.push(`${where} ${part} ${k + 1}번째 항목(${diagram.items[k]})은 ${diagram.chars[k]}자까지예요(지금 ${size}자): ${t}`);
        else if (diagram.word && t.split(" ").some((w) => w.length > diagram.word!)) issues.push(`${where} ${part} ${k + 1}번째 항목은 띄어쓰기 없는 낱말이 ${diagram.word}자까지예요(칸 안에서 두 줄로 나눠요): ${t}`);
        if (starred ? t.split("*").length % 2 === 0 : t.includes("*")) issues.push(`${where} ${part} ${k + 1}번째 항목의 별표(*)를 확인해요${starred ? "(짝이 안 맞아요)" : " — 도식 글자에는 쓰지 않아요"}: ${t}`);
      });
      const objects = Array.isArray(sc.objects) ? sc.objects.map(str) : [];
      if (kind.objects) {
        const need = kind.objects[1] === 1 ? 1 : items.length;
        if (objects.length !== need || objects.some((o) => !(o in BASIC_OBJECTS))) issues.push(`${where} ${part}의 objects(사물 그림 이름)는 ${need}개이고 목록에 있는 이름이어야 해요(지금 ${objects.join(" · ") || "(비어 있음)"}).`);
        scene.objects = objects;
      } else if (objects.length) issues.push(`${where} ${part}에는 objects를 쓰지 않아요 — ${OBJECT_PARTS.join(" · ")}에만 써요.`);
      const reveal = Array.isArray(sc.reveal) ? sc.reveal.map(str) : [];
      if (reveal.length !== diagram.groups.length - 1 || reveal.some((r) => !r)) issues.push(`${where} ${part}는 reveal 문구가 ${diagram.groups.length - 1}개예요(묶음이 하나씩 뜨는 말, 지금 ${reveal.length}개).`);
      const appear = Array<number>(diagram.items.length).fill(round(from));
      let after = starts[n]?.char ?? 0;
      reveal.slice(0, diagram.groups.length - 1).forEach((phrase, k) => {
        const h = inside(phrase, after, `reveal ${k + 1}`);
        if (!h) return;
        after = h.char + 1;
        for (const i of diagram.groups[k + 1]) appear[i] = round(h.at);
      });
      if (title) scene.title = title;
      scene.items = items; scene.appear = appear;
      if (kind.pick) {
        const focus = Number(sc.focus);
        if (sc.focus === undefined || !diagram.focus.includes(focus)) issues.push(`${where} ${part}는 focus(${part === "O01" ? "눈에 띄는 것의 번호" : "확대할 항목 번호"})가 꼭 필요해요: ${diagram.focus.join(" · ")} 중 하나(지금 ${str(sc.focus) || "(비어 있음)"}).`);
        else scene.focus = focus;
      } else if (sc.focus !== undefined || sc.highlight !== undefined) {
        const focus = Number(sc.focus), phrase = str(sc.highlight);
        if (!diagram.focus.includes(focus)) issues.push(diagram.focus.length ? `${where} ${part}의 focus(강조할 항목 번호, 0부터)는 ${diagram.focus.join(" · ")} 중 하나예요(지금 ${str(sc.focus) || "(비어 있음)"}).` : `${where} ${part}는 강조하지 않는 도식이에요 — focus · highlight를 빼요.`);
        else if (!phrase) issues.push(`${where} 강조(focus)가 켜지는 말(highlight)이 필요해요.`);
        else {
          const h = inside(phrase, after, "highlight");
          if (h && h.at < Math.max(...appear)) issues.push(`${where} highlight는 마지막 항목이 뜬 뒤의 말이에요.`);
          else if (h) { scene.focus = focus; scene.highlight = round(h.at); }
        }
      }
      held(Math.max(...appear, scene.highlight ?? 0), scene.highlight ? "강조가" : "마지막 항목이");
      return scene;
    }
    const lines = Array.isArray(sc.lines) ? sc.lines.map(str) : [];
    if (part === "A01" || part === "A02") {
      const art = str(sc.art);
      if (!(art in BASIC_R11_ART)) issues.push(`${where} ${part}의 art(원화)는 ${Object.keys(BASIC_R11_ART).join(" · ")} 중 하나예요(지금 ${art || "(비어 있음)"}).`);
      scene.art = art;
    }
    if (part === "S48" && n !== scenes.length - 1) issues.push(`${where} 엔드 화면(S48)은 맨 마지막 장면에만 써요.`);
    if (part === "C04") {
      const pose = str(sc.pose) || "ok";
      if (!(pose in BASIC_R11_POSES)) issues.push(`${where} pose는 ${Object.keys(BASIC_R11_POSES).join(" · ")} 중 하나예요(지금 ${pose}).`);
      scene.pose = pose;
    }
    if (part === "A01" || part === "C04") {
      if (lines.length) issues.push(part === "A01" ? `${where} A01은 글자 없이 원화만 보여 줘요 — lines를 빼거나 A02를 써요.` : `${where} C04는 글자 없이 인물만 보여 줘요 — lines를 빼거나, 문장이 필요하면 인물 없이 S02를 써요.`);
      return scene;
    }
    if (sc.bubble !== undefined) issues.push(`${where} 말풍선(bubble)은 쓰지 않아요 — 그 말은 문장 화면(S02)에 써요.`);
    const want = part === "S03" || part === "S08" || part === "A02" ? [1, 1] : part === "S04" ? [2, 2] : [1, 2];
    if (lines.length < want[0] || lines.length > want[1] || lines.some((l) => !l)) issues.push(`${where} ${part}는 lines ${want[0] === want[1] ? want[0] : `${want[0]}~${want[1]}`}줄이에요(지금 ${lines.length}줄).${part === "A02" ? " 그림에는 짧은 이름 하나만 붙여요 — 문장은 그림 없이 S02 장면으로 따로 보여 줘요." : ""}`);
    lines.forEach((l, k) => {
      if (l.split("*").length % 2 === 0) issues.push(`${where} ${k + 1}번째 줄의 강조 별표(*)가 짝이 안 맞아요: ${l}`);
      const situation = lines.length >= 2 && k === 0 && part !== "S04" && part !== "S48";
      const most = part === "S48" ? BASIC_R11_HALF.end
        : part === "A02" ? BASIC_R11_HALF.core : situation ? BASIC_R11.situation : BASIC_R11.core;
      if (letters(l) > most) issues.push(`${where} ${k + 1}번째 줄은 ${most}자까지예요(지금 ${letters(l)}자): ${l}`);
    });
    scene.lines = lines;
    if (part === "S48" && lines.some((l) => l.includes("*"))) issues.push(`${where} 엔드 화면 문장은 전부 메인 레드라 강조(*)를 쓰지 않아요.`);
    if (bg === "red" && lines.some((l) => l.includes("*"))) issues.push(`${where} 메인 레드 바탕에는 강조(*)를 쓰지 않아요 — 한 장면에 레드 한 가지.`);
    const phrase = typeof sc.reveal === "string" ? str(sc.reveal) : "";
    if (phrase) { const h = inside(phrase, starts[n]?.char ?? 0, "reveal"); if (h) scene.reveal = round(h.at); }
    if (part === "S04" && scene.reveal === undefined) issues.push(`${where} S04는 답으로 바뀌는 말(reveal)이 필요해요.`);
    if (scene.reveal !== undefined) {
      if (part !== "S04" && lines.length === 2 && scene.reveal - from > BASIC_R11.alone + 0.01)
        issues.push(`${where} 작은 상황 줄만 ${round(scene.reveal - from)}초 떠 있어요(${BASIC_R11.alone}초까지) — 질문과 답이면 S04로 크게 묻고 바꾸거나, 장면을 핵심 줄의 말 가까이에서 시작해요.`);
      held(scene.reveal, "답이");
    }
    return scene;
  });
  return { issues, fuzzy, story: issues.length ? null : { renderer: "basic" as const, look: "r11" as const, duration: round(input.durationSeconds), scenes: out, subtitles: [] as [number, number, string][] } };
}

/** A quote's end is not the sentence's: 「"얼마예요?" 하고 물으면」. */
const QUOTED = /["'”’」]$/, GOES_ON = /^(이?라고|이?라는|이?라며|이?라면|이?라던|하고|하는|하며|하면|하자|고 )/;
/**
 * 인트로 자리 (채널 정본 2026-12-30: 첫 문장 → 인트로 → 다음 문장): when the 원고's second sentence starts in the voice. The words carry no
 * full stops (they are matched to the 원고 by their letters), so the sentence comes from the 원고; the renderer cuts in the silence next to it.
 * undefined = the 원고 has one sentence or the words are not its own: the intro stays first.
 */
export function basicIntroAt(spoken: string[], words: Words) {
  const sentences = spoken.flatMap(splitSentences);
  let n = 1;
  while (n < sentences.length && QUOTED.test(sentences[n - 1]) && GOES_ON.test(sentences[n])) n++;
  const first = myinNorm(sentences.slice(0, n).join("")), next = myinNorm(sentences.slice(n).join("")).slice(0, 120);
  if (!first || !next) return undefined;
  const starts: number[] = []; let said = "";
  for (const word of words) { starts.push(said.length); said += myinNorm(word[2]); if (said.length > first.length * 1.5 + 160) break; }
  // the letters around the boundary that both have; digits read as words (「십 분」 · 10분) only move the ones before them
  const block = matchingBlocks(first + next, said).find(([i, , size]) => size >= 2 && i + size > first.length);
  if (!block) return undefined;
  const at = block[1] + first.length - block[0];
  const w = starts.reduce((best, start, k) => Math.abs(start - at) < Math.abs(starts[best] - at) ? k : best, 0);
  return w > 0 && Math.abs(starts[w] - at) <= 3 ? round(words[w][0]) : undefined;
}

/**
 * 자막이 화면보다 먼저 답하지 않게 (2026-12-22): a subtitle that runs over a scene change or an answer's reveal is cut there, at the word said
 * then. A cut that would leave a piece under `least` seconds, or whose word cannot be found in the subtitle's spelling, is not made; nor one
 * that breaks quoted words that fit one subtitle (수정 요청 2026-12-30).
 */
export function cutSubtitles(subtitles: [number, number, string][], words: Words, scenes: Pick<BasicR11Scene, "from" | "reveal">[], least = 0.4) {
  const cuts = scenes.flatMap((s, i) => [...(i ? [s.from] : []), ...(s.reveal === undefined ? [] : [s.reveal])]).sort((a, b) => a - b);
  const plain = (s: string) => s.replace(/[^0-9A-Za-z가-힣]/g, "");
  return subtitles.flatMap((subtitle) => {
    const out = [subtitle];
    for (const cut of cuts) {
      const [a, b, text] = out[out.length - 1];
      if (cut - a < least || b - cut < least) continue;
      const said = words.filter((w) => w[0] > a - 0.15 && w[0] < b - 0.05), k = said.findIndex((w) => w[0] > cut - 0.05);
      if (k <= 0) continue;
      const shown = text.split(" "), before = plain(said.slice(0, k).map((w) => w[2]).join("")), after = plain(said.slice(k).map((w) => w[2]).join(""));
      const at = shown.length === said.length ? k : shown.findIndex((_, i) => i > 0 && (plain(shown.slice(0, i).join("")) === before || plain(shown.slice(i).join("")) === after));
      const parts = [shown.slice(0, at).join(" "), shown.slice(at).join(" ")];
      if (at > 0 && !quoteBreaks(parts).length) out.splice(-1, 1, [a, cut, parts[0]], [cut, b, parts[1]]);
    }
    return out;
  });
}
