// 웹 숏폼 기획표 (2026-11-19, 「롱폼 재활용 숏폼 정본」 §3~§8 편집 스타일): the staff AI picks scene templates of the web short renderer
// (tools/web-short/engine.js) and writes every moment as a phrase of the transcript, the way it writes cues for the longform. The OS checks
// the slots and letter limits, finds each phrase in the words and hands the renderer seconds; the subtitles are the AI's one-line cuts of the
// script, timed by aligning the script with the transcript. Layout problems the letter limits miss are caught again by the page's own check.
import { matchingBlocks, myinCueFinder, myinNorm } from "./myin-storyboard.ts";
import { shortLineWidth } from "./myin-short-storyboard.ts";
import { endsOnOwnButton, isVoicelessFormat, isWebShortFormat, WEB_SHORT_FORMATS, type WebShortFormat } from "./web-short-formats.ts";
export { endsOnOwnButton, isWebShortFormat, WEB_SHORT_FORMAT_KEYS, WEB_SHORT_FORMATS, type WebShortFormat } from "./web-short-formats.ts";

type Words = [number, number, string][];
type F = { opt?: boolean } & ({ k: "text"; max: number } | { k: "cue" } | { k: "photo" } | { k: "num"; min: number; max: number } | { k: "enum"; of: readonly (string | number | boolean)[] }
  | { k: "obj"; f: Record<string, F> } | { k: "list"; min: number; max: number; item: F });
const text = (max: number, opt = false): F => ({ k: "text", max, opt });
const cue = (opt = false): F => ({ k: "cue", opt });
const photo: F = { k: "photo" };
const photoOpt: F = { k: "photo", opt: true };
const num = (min: number, max: number): F => ({ k: "num", min, max });
const obj = (f: Record<string, F>, opt = false): F => ({ k: "obj", f, opt });
const list = (min: number, max: number, item: F, opt = false): F => ({ k: "list", min, max, item, opt });
const oneOf = (of: readonly (string | number | boolean)[]): F => ({ k: "enum", of, opt: true });

/** The renderer's scene templates as the staff AI fills them. Letter limits keep each text inside its box at the theme's sizes. */
export const WEB_SHORT_SCENES: Record<string, { name: string; use: string; f: Record<string, F> }> = {
  opening: { name: "첫 화면", use: "첫 장면 하나만. 사진 위에 헤드 카피가 크게 뜨고, 다음 장면부터 화면 맨 위 두 줄로 끝까지 남아요.", f: { photo } },
  photo: { name: "상황 사진", use: "[장면] 줄. 그 상황 사진이 화면을 채우고 천천히 움직여요. 사람이 처음 나오면 persona(인물 카드), 장소 · 상황 꼬리표는 tape, 차례로 일어나는 일은 steps를 얹어요. 아무것도 얹지 않은 사진만도 좋아요. enter/exit \"whip\" = 휙 밀고 들어옴/위로 휙 빠짐.",
    f: { photo, persona: obj({ name: text(6), desc: text(12), cue: cue() }, true), tape: obj({ lines: list(1, 2, text(9)), accent: oneOf([0, 1]), cue: cue() }, true),
      steps: list(2, 3, obj({ text: text(8), cue: cue() }), true), enter: oneOf(["whip"]), exit: oneOf(["whip"]) } },
  react: { name: "자극과 두 반응", use: "[관계] 줄. 한 자극(stimulus)에 얼굴이 바뀌고, 한 사람(a)은 알아채고(시선이 그어짐) 다른 사람들(b)은 못 봐요. 이어서 그 사람이 가운데로 와서 준비한 말이 반으로 줄거나(bubble) 막대가 끝까지 몰려 「끝」 도장이 찍히는(progress) 데까지 한 카드에서 이어져요.",
    f: { photo, stimulus: obj({ label: text(6), cue: cue(), cue_change: cue() }), a: obj({ label: text(6), cue: cue() }), b: obj({ label: text(4), cue: cue(), cue_close: cue(true), cue_dim: cue(true) }),
      bubble: obj({ label: text(8), cue: cue(), cue_move: cue(true), cue_lines: cue(true), cue_shrink: cue(true) }, true),
      progress: obj({ label: text(8), cue: cue(), cue_fill: cue(), cue_stamp: cue(true), stamp: text(2, true) }, true) } },
  messenger: { name: "메신저", use: "[목록] 메시지 줄. 메시지마다 말하는 동안 글자가 쳐지고(cue = 그 메시지를 말하는 문구 전체), cue_del에서 지워지거나 cue_send에서 보내져요.",
    f: { photo, name: text(8), messages: list(1, 3, obj({ text: text(24), cue: cue(), cue_del: cue(true), cue_send: cue(true) })), cue_pulse: cue(true) } },
  list: { name: "목록 카드", use: "[목록] 줄. 항목이 말할 때마다 체크와 함께 하나씩 나와요. pick(0부터)을 쓰면 cue_pick에서 그 항목만 밝아지고 나머지는 흐려져요.",
    f: { photo, title: text(12, true), items: list(2, 4, obj({ text: text(12), cue: cue() })), pick: oneOf([0, 1, 2, 3]), cue_pick: cue(true) } },
  compare: { name: "비교 카드", use: "[관계] 비교 · 전후 줄. 두 칸이 말할 때마다 뒤집혀 나와요. arrow true = 가운데 화살표(전→후), 아니면 vs. pick(0 왼쪽, 1 오른쪽)을 쓰면 cue_pick에서 그 칸이 채워지고 다른 칸은 흐려져요.",
    f: { photo, a: obj({ label: text(6), text: text(8), cue: cue() }), b: obj({ label: text(6), text: text(8), cue: cue() }), arrow: oneOf([true, false]), pick: oneOf([0, 1]), cue_pick: cue(true) } },
  clock: { name: "시간이 흐름", use: "시간이 지나가는 줄. 사진 위에서 시계 바늘이 빠르게 돌고, label(큰 글자 4자까지)이 cue_label에 튀어나와요.",
    f: { photo, label: text(4, true), cue_label: cue(true), cue_spin: cue(true) } },
  spotlight: { name: "한 곳 비추기", use: "[장면] 줄. 사진의 한 사람 · 한 곳에 조명이 좁혀져요(cue_focus). 그 사진 가운데에 비출 대상이 있는 사진을 골라요.", f: { photo, cue_focus: cue(true) } },
  push: { name: "빠르게 다가가기", use: "[장면] 강조 줄. 사진으로 확 다가가며 속도선이 지나가요(cue_push).", f: { photo, cue_push: cue(true) } },
  vignette: { name: "천천히 어두워짐", use: "[장면] 무거운 줄. 사진에 천천히 다가가며 가장자리가 어두워져요(cue_dark).", f: { photo, cue_dark: cue(true) } },
  split: { name: "위아래 두 사진", use: "앞에서 나온 두 장면을 다시 묶는 줄(정리). 위 사진, 아래 사진이 차례로 들어와요.", f: { top: obj({ photo, cue: cue() }), bottom: obj({ photo, cue: cue() }) } },
  // ── 포맷 장면 (2026-12-08, 대표 「포맷별로 선택 · 포맷 그대로」): 조회수 100만+ 레퍼런스 50편 실측(개발/임시/숏폼레퍼런스/spec)의 화면 문법 ──
  panel: { name: "그림 한 장", use: "레터박스 포맷. 문장 하나(자막 1~2줄)에 그림 한 장, 2~4초. 위 두 줄 제목은 끝까지 그대로, 그림은 가운데 정사각형 띠에서 천천히 다가가요. enter: cut(기본) · dissolve(겹쳐 바뀜) · blur(흐림에서 또렷이, 첫 장면과 반전 3번까지) — 검은 화면은 끼우지 않아요(직원 QA 12-09). zoom: in(기본) · out. pan(툰 컷 포맷): left · right — 가로로 넓은 그림을 한쪽 끝에서 다른 쪽 끝으로 훑어요(두 사람 · 두 대상을 차례로).",
    f: { photo, enter: oneOf(["cut", "dissolve", "blur"]), zoom: oneOf(["in", "out"]), pan: oneOf(["left", "right"]) } },
  sheet: { name: "목록 한 장", use: "쌓이는 목록 포맷. 제목 띠가 떨어지고, 항목이 말할 때마다(cue) 왼쪽에서 들어와 쌓여요. 항목마다 강조할 말(accent, 항목 안 그대로)을 하나 넣어요. ground: light(기본) · dark · paper, marker: number(기본, 1.) · dash(–). photo(선택)는 위쪽 3분의 1에 깔려요. 목록 한 장 포맷은 ground 대신 style: paper(종이 바탕 · 사진 없음) · card(사진 위 흰 카드) · dark(짙은 바탕 · 노란 제목), photo는 card · dark의 뒤 배경(paper는 쓰지 않아요).",
    f: { title: text(12), sub: text(12, true), cue_sub: cue(true), cue_cta: cue(true), items: list(2, 10, obj({ text: text(14), accent: text(7, true), cue: cue() })), ground: oneOf(["light", "dark", "paper"]), marker: oneOf(["number", "dash"]), photo: photoOpt, style: oneOf(["paper", "card", "dark"]),
      cta: text(14, true) } },
  // 광고 포맷 10 (대표 2026-12-10): a still table, the button's words blink
  table: { name: "세 칸 표", use: "세 칸 표 포맷(소리 없음). 두 줄 제목 아래 머리말 셋(heads, 왼쪽부터)과 줄마다 왼쪽 말(left) → 가운데 말(mid) → 오른쪽 말(right)이 첫 화면부터 그대로 있고, 아래 버튼(cta) 글자만 깜빡여요. face는 그 줄 왼쪽 말에 어울리는 마이니 표정이에요(줄마다 다르게).",
    f: { heads: list(3, 3, text(5)), rows: list(3, 6, obj({ left: text(8), mid: text(6), right: text(7), face: oneOf(["worry", "happy", "focus", "angry", "surprise", "sad", "shy", "smile"]) })), cta: text(18) } },
  // 광고 포맷 11 (대표 2026-12-11): three circles that overlap, the answer in the middle goes on and off
  venn: { name: "세 원 겹침", use: "세 원 겹침 포맷(소리 없음). 두 줄 제목 아래 세 원(circles: 위 · 왼쪽 아래 · 오른쪽 아래)이 겹쳐 있고, 둘만 겹친 자리에 손글씨 한 마디(overlaps: 위+왼쪽 · 위+오른쪽 · 왼쪽+오른쪽), 셋이 다 겹친 가운데에 답(center)이 있어요. 가운데 답만 켜졌다 꺼지고, 아래 버튼(cta)은 그대로예요.",
    f: { circles: list(3, 3, text(7)), overlaps: list(3, 3, text(4)), center: text(5), cta: text(18) } },
  checklist: { name: "사진 위 체크리스트", use: "사진 위 체크리스트 포맷(소리 없음). 사진 한 장(photo)이 화면을 채우고 천천히 다가갔다 돌아와요. 그 위에 흰 제목 띠 한 줄, 번호 붙은 검은 띠 항목(items — 번호는 렌더러가 붙여요), 아래 파란 버튼(cta)이 처음부터 끝까지 그대로예요.",
    f: { photo, items: list(5, 10, text(17)), cta: text(18) } },
  // 광고 포맷 13 (대표 2026-12-17): a daily cut a few seconds long under the boxed captions; the first one carries the head copy
  daily: { name: "일상 컷", use: "브이로그 자막 포맷. 일상 장면 한 컷이 화면을 채우고 손으로 찍은 듯 천천히 움직여요. 컷 하나에 자막 2~4줄(3~5초)이고 자막은 화면 가운데 흰 박스로 떠요. 첫 컷은 헤드 카피를 읽는 동안만 — 그 위에 헤드 카피가 크게 뜨고, tag(선택)는 그 위 작은 꼬리표(주인공의 처지 한마디, 「무스펙 ㅠㅠ」). screen: true = 서비스 화면을 둥근 카드로 보여 주는 컷(영상에 한 번, 서비스가 처음 나오는 줄).",
    f: { photo, tag: text(12, true), screen: oneOf([true]) } },
  source: { name: "출처 카드", use: "(옛 기획표용 — 지금은 쓰지 않아요: 모든 포맷의 끝은 렌더러가 붙이는 긴 영상 안내 카드예요.) 레터박스 포맷의 마지막 장면(선택). 제목이 사라지고 검은 화면 위쪽에 인용 한 줄(quote, 이름 name은 노랗게), 가운데 표지 그림, 아래 「방금 내용은 <name>의 내용입니다」. at은 대본의 「방금 내용은」.",
    f: { quote: text(26, true), name: text(12), photo: photoOpt } },
  rule: { name: "규칙 한 장", use: "사진 컷 규칙 포맷(음악만). 어두운 사진 한 장 가운데에 큰 번호와 규칙 한 줄이 빨갛게 튀어나와요(첫 장은 title true인 제목 카드, 1.8초). 장면은 음악 박자에 맞춰 2.8초씩, 마지막 규칙은 음악이 터지는 순간에 노랗게. cut: hard(기본) · whip(휙 밀림) · zoom(마지막 장).",
    f: { photo, text: text(14), title: oneOf([true]), grade: oneOf(["mono", "cold", "film"]), cut: oneOf(["hard", "whip", "zoom"]) } },
  versus: { name: "두 사람 비교", use: "도형 · 숫자 해설 포맷. 위아래 두 칸에서 두 사람이 같은 일을 시작하고, 위 사람(top)은 cue_quit에서 멈춰 주저앉고 아래 사람(bottom)은 끝까지 해내요. bubble(선택)은 위 사람의 속마음 말풍선, moral(선택)은 장면 끝 2초 전에 가운데 뜨는 두 줄 교훈. cue_focus(선택)는 그 사람 이야기를 시작하는 말 — 그때부터 다른 쪽 칸이 어두워져 말하는 쪽에 눈이 가요.",
    f: { top: obj({ label: text(7), cue_quit: cue(), cue_focus: cue(true) }), bottom: obj({ label: text(7), cue_focus: cue(true) }), bubble: obj({ text: text(10), cue: cue() }, true), moral: list(2, 2, text(8), true) } },
  // (두 사람 비교 만화 포맷은 음성이 없어서 cue_quit · bubble.cue가 정해진 박자로 옮겨져요: 말풍선 1.8초, 멈춤 6초, 밤 7~10초, 교훈 끝 2초 전;
  //  그림은 밝은 두 칸에서 새싹에 물 주기 — 위는 멈추고 시듦, 아래는 꽃이 핌, F3_03/04 레이아웃)
  counter: { name: "숫자 올라감", use: "도형 · 숫자 해설 포맷. 큰 숫자가 cue에서 0부터 value까지 1.6초 동안 올라가요. 위에 label(무엇의 숫자인지), 앞뒤에 prefix · suffix(원 · % · 일).",
    f: { value: num(1, 99999999), label: text(10, true), prefix: text(3, true), suffix: text(3, true), cue: cue(), photo: photoOpt } },
  shot: { name: "시네마틱 컷", use: "어두운 사진 명언 포맷. 어둡게 보정한 사진 한 장이 화면을 채우고 천천히 다가가요. 컷 하나에 자막 한 줄. grade: mono(흑백, 기본) · cold · film. cut: hard(기본) · flash · zoom · blur — hard가 아닌 컷은 영상 전체에서 두 번까지(결론 컷에 하나).",
    f: { photo, grade: oneOf(["mono", "cold", "film"]), cut: oneOf(["hard", "flash", "zoom", "blur"]) } },
  question: { name: "질문과 보기", use: "번호 고르기 성향 테스트 포맷의 첫 장면(하나만). 보기 2~4개가 번호 카드로 첫 화면부터 떠 있고, 보기 이름이 cue_labels부터 차례로 붙어요. cue_timer의 말이 끝나면 목소리가 멈추고 타이머 막대가 timer초(기본 3) 동안 숫자와 함께 줄어든 뒤(tap true면 그동안 하트가 채워지고, tease가 있으면 그동안 위쪽 자막 자리에 그 한 줄이 떠요) 「고른 번호를 기억하세요」 동그라미가 그려져요. 자막은 위쪽 질문 자리에 크게 떠요.",
    f: { options: list(2, 4, obj({ label: text(8), photo: photoOpt })), cue_labels: cue(true), cue_timer: cue(), timer: oneOf([3, 5]), tap: oneOf([true]), tease: text(16, true) } },
  result: { name: "결과 한 개", use: "번호 고르기 성향 테스트 포맷. 보기 순서대로(1번부터) 결과를 하나씩 — pick(0부터)번 카드에 빨간 체크가 찍히고, 아래 결과 카드에 head(그 번호의 유형)와 desc(한 줄 풀이)가 떠요. 결과 하나에 3.5~4.5초.",
    f: { pick: oneOf([0, 1, 2, 3]), head: text(10), desc: text(16, true) } },
  comment: { name: "댓글 유도", use: "번호 고르기 성향 테스트 포맷의 마지막 장면(선택). 가운데 큰 글자와 댓글 버튼 쪽을 가리키는 화살표.", f: { text: text(12) } },
  endcard: { name: "마지막 행동 카드", use: "광고 숏폼의 마지막 장면(꼭 하나). 상품 이름(name), 한 줄 설명(line), 할 행동 버튼(button)이 사진 위 카드로 뜨고 버튼이 계속 살짝 뛰어요.",
    f: { photo, name: text(10), line: text(16, true), button: text(10), cue_button: cue(true) } },
};

/** Subtitles (정본 §3): one line, at most 14 letters without spaces. Title lines must fit 960 px at 96 px (1080 minus 60 px each side). */
export const WEB_SUB_MAX = 14;
/** 1번 레터박스는 자막을 굵은 테두리로 크게 한 줄씩 띄워서(대표 12-09 「두 줄씩이라 불편」) 한 줄 11자까지 — theme letterbox.caption.chars와 같아요. */
export const webSubMax = (format?: WebShortFormat | null) => (format === "letterbox" ? 11 : format === "toon" ? 12 : format === "explainer" ? 8 : WEB_SUB_MAX);   // explainer: one meaning unit pops at a time
const TITLE_SIZE = 96, TITLE_MAX_PX = 960;
const SCENE_MIN_SECONDS = 0.7;
const letters = (s: string) => s.replace(/\s/g, "").length;

/** The slots of one template as the card lists them: "persona.name ≤ 6자 · steps 2~3개 · steps.text ≤ 8자 · cue_pulse(선택)". */
function limits(f: Record<string, F>, path = ""): string[] {
  return Object.entries(f).flatMap(([key, spec]) => {
    const at = path ? `${path}.${key}` : key, opt = spec.opt ? "(선택)" : "";
    if (spec.k === "text") return [`${at} ≤ ${spec.max}자${opt}`];
    if (spec.k === "cue" || spec.k === "photo") return [`${at}${opt}`];
    if (spec.k === "num") return [`${at}: 숫자${opt}`];
    if (spec.k === "enum") return [`${at}: ${spec.of.join("|")}${opt}`];
    if (spec.k === "obj") return [...(opt ? [`${at}${opt}`] : []), ...limits(spec.f, at)];
    return [`${at} ${spec.min}~${spec.max}개${opt}`, ...(spec.item.k === "obj" ? limits(spec.item.f, at) : spec.item.k === "text" ? [`${at} 한 줄 ≤ ${spec.item.max}자`] : [])];
  });
}
/** The scene list the staff AI picks from: every template, or only the chosen format's (a format's ad gets its action card from the OS). */
export const webShortSceneList = (format?: WebShortFormat) => Object.entries(WEB_SHORT_SCENES)
  .filter(([type]) => !format || (WEB_SHORT_FORMATS[format].scenes as readonly string[]).includes(type))
  .map(([type, s]) => `- ${type} (${s.name}): ${limits(s.f).join(" · ")} — ${s.use}`).join("\n");

function slotIssues(f: Record<string, F>, value: Record<string, unknown>, where: string, path = "", photoOptional = false): string[] {
  const out: string[] = [];
  for (const key of Object.keys(value)) if (!(key in f) && !(path === "" && (key === "type" || key === "at"))) out.push(`${where} ${path}${key}: 이 장면에는 없는 칸이에요.`);
  for (const [key, spec] of Object.entries(f)) {
    const v = value[key], at = `${path}${key}`;
    if (v === undefined || v === null) { if (!spec.opt && !(photoOptional && spec.k === "photo")) out.push(`${where} ${at} 칸이 없어요.`); continue; }
    if (spec.k === "num") { if (typeof v !== "number" || !Number.isFinite(v) || v < spec.min || v > spec.max) out.push(`${where} ${at}는 ${spec.min}~${spec.max} 숫자예요.`); continue; }
    if (spec.k === "text" && !(typeof v === "string" && v.trim())) out.push(`${where} ${at}는 글자예요.`);
    else if (spec.k === "text" && letters(v as string) > spec.max) out.push(`${where} ${at} 「${v}」은 ${spec.max}자 이하로 줄여요(띄어쓰기 빼고).`);
    else if ((spec.k === "cue" || spec.k === "photo") && !(typeof v === "string" && v.trim())) out.push(`${where} ${at}는 ${spec.k === "cue" ? "받아쓰기 문구" : "사진 파일 이름"}예요.`);
    else if (spec.k === "photo" && /[/\\]/.test(v as string)) out.push(`${where} ${at}는 파일 이름만 써요(경로 없이).`);
    else if (spec.k === "enum" && !spec.of.includes(v as string)) out.push(`${where} ${at}는 ${spec.of.join(" · ")} 중 하나예요.`);
    else if (spec.k === "obj") { if (typeof v === "object" && !Array.isArray(v)) out.push(...slotIssues(spec.f, v as Record<string, unknown>, where, `${at}.`)); else out.push(`${where} ${at}는 { } 묶음이에요.`); }
    else if (spec.k === "list") {
      if (!Array.isArray(v) || v.length < spec.min || v.length > spec.max) out.push(`${where} ${at}는 ${spec.min}~${spec.max}개예요.`);
      else v.forEach((item, i) => spec.item.k === "obj" ? (item && typeof item === "object" ? out.push(...slotIssues(spec.item.f, item as Record<string, unknown>, where, `${at}.${i}.`)) : out.push(`${where} ${at}.${i}는 { } 묶음이에요.`))
        : out.push(...slotIssues({ x: spec.item }, { x: item }, where, `${at}.${i}`).map((s) => s.replace(`${at}.${i}x`, `${at}.${i}`))));
    }
  }
  return out;
}

/** Character offsets of each word in the normalised transcript, and a lookup from an offset to its word. */
function wordIndex(words: Words) {
  const offsets: number[] = [];
  let length = 0;
  for (const [, , word] of words) { offsets.push(length); length += myinNorm(word).length; }
  const at = (char: number) => { let lo = 0, hi = offsets.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (offsets[mid] <= char) lo = mid; else hi = mid - 1; } return lo; };
  return { at, length };
}
const camelAt = (key: string) => `${key.slice(4).replace(/_(\w)/g, (_, c: string) => c.toUpperCase())}At`;
const round = (n: number) => Math.round(n * 100) / 100;

/**
 * The 웹 숏폼 storyboard as the renderer takes it (seconds, subtitles timed), or the problems for the staff AI. ad: the last scene is the
 * endcard (and only an ad has one). script: the spoken script the subtitles must cover, in order, letter for letter.
 */
export function checkWebShort(value: unknown, input: { words: Words; script: string; headCopy: string; durationSeconds: number; ad: boolean; format?: WebShortFormat;
  /** A format's ad: what its action card says (the brief's product and 구매 이유). */ adCard?: { name: string; line?: string } }) {
  const issues: string[] = [], notes: string[] = [], fuzzy: string[] = [];
  const format: WebShortFormat = input.format && isWebShortFormat(input.format) ? input.format : "classic", allowed = WEB_SHORT_FORMATS[format].scenes as readonly string[];
  const formatAd = input.ad && format !== "classic";
  const raw = value && typeof value === "object" ? value as Record<string, unknown> : {};
  // title: the confirmed head copy in one or two lines, an optional accent inside one line
  const title = raw.title && typeof raw.title === "object" ? raw.title as { lines?: unknown; accent?: unknown } : {};
  const lines = Array.isArray(title.lines) && title.lines.every((l) => typeof l === "string" && l.trim()) ? title.lines as string[] : [];
  const accent = typeof title.accent === "string" ? title.accent.trim() : "";
  if (lines.length < 1 || lines.length > 2) issues.push("title.lines는 헤드 카피를 1~2줄로 나눈 글자예요.");
  else if (myinNorm(lines.join("")) !== myinNorm(input.headCopy)) issues.push(`title.lines는 확정한 헤드 카피 「${input.headCopy}」 그대로예요(줄 나눔만 자유, 지금 「${lines.join(" / ")}」).`);
  const sheet = format === "table" || format === "venn" || format === "checklist";   // the one-sheet ads draw their title at 64 px (theme looks.*.titleSize), the checklist its one line at 50
  const titleSize = format === "checklist" ? 46 : sheet ? 64 : TITLE_SIZE;
  if (format === "checklist" && lines.length > 1) issues.push("사진 위 체크리스트의 제목은 한 줄이에요(나누지 않아요).");
  for (const line of lines) if (shortLineWidth(line, titleSize) > TITLE_MAX_PX) issues.push(`title 줄 「${line}」이 화면보다 넓어요 — 줄을 다시 나눠요(한 줄 ${format === "checklist" ? 20 : sheet ? 15 : 11}자 안팎).`);
  if (accent && !lines.some((l) => l.includes(accent))) issues.push(`title.accent 「${accent}」는 한 줄 안에 그대로 있는 말이에요.`);
  const boxed = format === "letterbox" || format === "toon";   // the fixed two-line title above the square band
  if (boxed && lines.length !== 2) issues.push("레터박스 포맷의 제목은 꼭 두 줄이에요(윗줄 주제, 아랫줄 궁금증 — 아랫줄이 노란색).");
  if (boxed) for (const line of lines) if (line.length > 13) issues.push(`레터박스 제목 줄 「${line}」은 띄어쓰기 포함 13자 이하예요.`);

  const scenes = (Array.isArray(raw.scenes) ? raw.scenes : []).filter((sc): sc is Record<string, unknown> => Boolean(sc) && typeof sc === "object");
  const sent = Array.isArray(raw.scenes) ? raw.scenes : [];
  const shape = Array.isArray(raw.scenes) ? `scenes는 ${sent.length}개짜리 목록이고 첫 항목이 ${sent.length ? Array.isArray(sent[0]) ? "배열" : sent[0] === null ? "null" : typeof sent[0] === "object" ? "객체" : typeof sent[0] === "string" ? "문자열" : typeof sent[0] : "없음"}이에요` : `storyboard 칸: ${Object.keys(raw).join(", ") || "없음"}`;
  const minScenes = format === "classic" ? 3 : 1;
  if (scenes.length < minScenes || scenes.length > 30) issues.push(`장면은 ${minScenes}~30개예요(지금 ${scenes.length}개)${scenes.length ? "" : ` — storyboard.scenes에 장면 객체 목록([{ "type": "opening", "at": "…", … }])을 넣어요. 장면 하나하나가 JSON 객체여야 해요(지금 ${shape})`}.`);
  scenes.forEach((sc, n) => {
    const where = `[장면 ${n + 1}]`, spec = WEB_SHORT_SCENES[String(sc.type)];
    if (!spec) { issues.push(`${where} "${String(sc.type)}"는 없는 장면 종류예요. 목록에 있는 것만 써요.`); return; }
    if (!allowed.includes(String(sc.type)) && sc.type !== "endcard") { issues.push(`${where} "${String(sc.type)}"는 ${WEB_SHORT_FORMATS[format].name} 포맷의 장면이 아니에요. 쓸 수 있는 장면: ${allowed.join(", ")}.`); return; }
    if (typeof sc.at !== "string" || !sc.at.trim()) issues.push(`${where} at(시작 문구)이 없어요.`);
    if (sc.type === "opening" && n > 0) issues.push(`${where} opening은 첫 장면에만 써요. 큰 글자는 첫 화면 제목뿐이에요.`);
    if (sc.type === "endcard" && formatAd) issues.push(`${where} 이 포맷의 광고는 endcard를 쓰지 않아요. 렌더러가 영상 끝에 행동 카드를 붙여요.`);
    else if (sc.type === "endcard" && (!input.ad || n !== scenes.length - 1)) issues.push(`${where} endcard는 광고 숏폼의 마지막 장면에만 써요.`);
    issues.push(...slotIssues(spec.f, sc, where, "", format === "explainer"));
  });
  // 끝 장면 (CEO 12-09 「CTA는 무조건 영상 보기가 아니라 영상 스타일에 맞게 댓글 유도나 영상 유도 선택」): the storyboard's ending, or what the
  // script's last line asks for
  const end = raw.ending && typeof raw.ending === "object" ? raw.ending as { kind?: unknown; line?: unknown } : {};
  if (end.kind !== undefined && end.kind !== "video" && end.kind !== "comment") issues.push(`ending.kind는 "video"(긴 영상 보기) 또는 "comment"(댓글 남기기)예요.`);
  const endLine = typeof end.line === "string" ? end.line.trim() : "";
  if (letters(endLine) > 14) issues.push(`ending.line 「${endLine}」은 14자 이하예요(띄어쓰기 빼고).`);
  const endKind = end.kind === "video" || end.kind === "comment" ? end.kind : /댓글/.test(input.script.slice(-40)) ? "comment" : "video";
  if (format === "classic" && scenes.length && scenes[0].type !== "opening") issues.push("첫 장면은 opening이에요.");
  if (format === "quiz") {   // one question first, then one result per option in option order, a comment at most last
    const q = scenes[0], n = Array.isArray(q?.options) ? q.options.length : 0, rs = scenes.filter((sc) => sc.type === "result");
    if (q?.type !== "question" || scenes.filter((sc) => sc.type === "question").length !== 1) issues.push("번호 고르기 성향 테스트는 첫 장면 question 하나로 시작해요.");
    else if (rs.length !== n || rs.some((r, i) => r.pick !== i)) issues.push(`result는 보기 순서대로 하나씩이에요(pick 0부터 ${n - 1}까지, 지금 ${rs.map((r) => r.pick).join(", ") || "없음"}).`);
    const c = scenes.findIndex((sc) => sc.type === "comment");
    if (c >= 0 && c < scenes.length - 1) issues.push("comment는 마지막 장면이에요.");
  }
  if (format === "vlog") {   // the first cut is the head copy's, four to eight cuts, our screen once and never first
    if (scenes.length < 4 || scenes.length > 8) issues.push(`브이로그 자막 포맷은 컷 4~8개예요(지금 ${scenes.length}개). 컷 하나에 자막 2~4줄이 들어가게 나눠요.`);
    if (scenes.some((sc, n) => n > 0 && sc.tag !== undefined)) issues.push("tag(꼬리표)는 첫 컷에만 써요.");
    if (scenes[0]?.screen || scenes.filter((sc) => sc.screen).length > 1) issues.push("screen(서비스 화면 카드)은 첫 컷이 아닌 컷 하나에만 써요.");
  }
  if (format === "kinetic" && scenes.filter((sc) => sc.cut && sc.cut !== "hard").length > 2) issues.push("어두운 사진 명언 포맷에서 hard가 아닌 컷(flash · zoom · blur)은 두 번까지예요.");
  if (format === "rules" && (scenes[0]?.title !== true || scenes.length < 4 || scenes.length > 8)) issues.push("사진 컷 규칙은 제목 카드(title true) 하나로 시작하고 규칙 3~7장이 이어져요.");
  if ((format === "listloop" || format === "parable" || sheet) && scenes.length !== 1) issues.push(`${WEB_SHORT_FORMATS[format].name}는 장면 하나예요.`);
  // 직원 QA 12-09 「한 번에 내용이 너무 많이 들어와서 중간에 이탈할 것 같음. 8가지에서 5가지 정도로」
  if (format === "listloop" && Array.isArray(scenes[0]?.items) && (scenes[0].items as unknown[]).length > 6) issues.push("한 장 목록은 한눈에 읽히게 4~6가지예요(5가지가 기본). 항목을 줄여요.");
  if (format === "letterbox" && scenes.some((sc, n) => sc.type === "source" && n < scenes.length - 1)) issues.push("source(출처 카드)는 마지막 장면이에요.");
  if (format === "kinetic" && input.durationSeconds > 20) notes.push(`어두운 사진 명언 포맷 레퍼런스는 8~15초예요(지금 ${round(input.durationSeconds)}초).`);
  if (input.ad && !formatAd && scenes.length && scenes.at(-1)!.type !== "endcard") issues.push("광고 숏폼의 마지막 장면은 endcard(마지막 행동 카드)예요.");

  // a subtitle may mark its accent word with *별표* (the formats colour it); the marks are not part of the line
  const marked = Array.isArray(raw.subtitles) && raw.subtitles.every((s) => typeof s === "string" && s.trim()) ? (raw.subtitles as string[]).map((s) => s.trim()) : [];
  const subs = marked.map((s) => s.replace(/\*/g, "").replace(/\s+/g, " ").trim()), subAccents = marked.map((s) => s.match(/\*([^*]+)\*/)?.[1].trim() ?? "");
  if (!subs.length) issues.push("subtitles는 대본을 의미 단위로 끊은 한 줄 자막 목록이에요.");
  const subMax = webSubMax(format);
  for (const s of subs) if (letters(s) > subMax) issues.push(`자막 「${s}」은 ${subMax}자 이하로 끊어요(띄어쓰기 빼고).`);
  const script = myinNorm(input.script), joined = myinNorm(subs.join(""));
  if (subs.length && joined !== script) {
    let i = 0; while (i < script.length && script[i] === joined[i]) i++;
    issues.push(`자막을 이으면 대본과 같아야 해요(빠지거나 바뀐 말 없이). 처음 달라지는 곳: 대본 「…${script.slice(Math.max(0, i - 6), i + 8)}…」 / 자막 「…${joined.slice(Math.max(0, i - 6), i + 8)}…」`);
  }
  if (issues.length) return { issues: issues.slice(0, 40), story: null, notes, fuzzy };

  // every phrase → seconds: scene starts in order, the rest within its scene (the longform cue rules: 2,500 / 1,400 letters)
  const find = myinCueFinder(input.words), idx = wordIndex(input.words);
  const span = (phrase: string, pos: number, limit: number, where: string) => {
    const hit = find(phrase, pos, limit);
    if (!hit) { issues.push(`${where} 문구 못 찾음: ${phrase}`); return null; }
    if (hit.fuzzy) fuzzy.push(`${where} ${phrase}`);
    const last = idx.at(Math.min(idx.length - 1, hit.at + Math.max(1, myinNorm(phrase).length) - 1));
    return { char: hit.at, from: input.words[idx.at(hit.at)][0], to: input.words[last][1] };
  };
  let pos = 0;
  const starts = scenes.map((sc, n) => { const s = span(String(sc.at), pos, 2500, `[장면 ${n + 1}]`); if (s) pos = s.char + 1; return s; });
  const out = scenes.map((sc, n) => {
    const start = starts[n], where = `[장면 ${n + 1}]`;
    const from = n === 0 ? 0 : start?.from ?? 0, to = starts.slice(n + 1).find(Boolean)?.from ?? input.durationSeconds;
    const timed = (o: unknown): unknown => {
      if (Array.isArray(o)) return o.map(timed);
      if (!o || typeof o !== "object") return o;
      const r: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(o)) {
        if ((k === "cue" || k.startsWith("cue_")) && typeof v === "string") {
          const s = span(v, start?.char ?? 0, 1400, where);
          if (s && (s.from < from - 0.3 || s.from > to)) issues.push(`${where} 「${v}」는 이 장면 밖에서 나오는 말이에요. 이 장면 시작 문구와 다음 장면 시작 문구 사이의 말로 써요.`);
          else if (s && n < scenes.length - 1 && s.from > to - 0.3) issues.push(`${where} 「${v}」는 장면이 넘어가는 순간의 말이라 보이지 않아요. 이 장면 안의 더 앞 말로 써요.`);
          if (k === "cue") { r.at = round(s?.from ?? from); r.atEnd = round(s?.to ?? from); } else r[camelAt(k)] = round(s?.from ?? from);
          if (k === "cue_timer") r.timerAtEnd = round(s?.to ?? from);   // the timer starts when this phrase has been said
          r[k] = v;
        } else r[k] = timed(v);
      }
      return r;
    };
    if (start && to - from < SCENE_MIN_SECONDS && n < scenes.length - 1) issues.push(`${where} 장면이 ${round(to - from)}초뿐이에요 — 앞뒤 장면과 합치거나 시작 문구를 바꿔요.`);
    return { ...(timed(sc) as Record<string, unknown>), from: round(from), to: round(to) };
  });
  if (format === "vlog" && out.length > 1) {   // the head copy alone on the first cut: it ends where the title's words end
    const first = Number(out[1].from), cut = out.map((sc) => Number(sc.to) - Number(sc.from));
    if (first > 6) issues.push(`[장면 1] 첫 컷은 헤드 카피를 읽는 동안만이에요(지금 ${round(first)}초) — 둘째 컷의 at을 헤드 카피 바로 다음 말로 써요.`);
    if (cut.slice(1).some((sec) => sec > 7)) notes.push(`7초 넘는 컷이 있어요(${cut.map(round).join(" · ")}초) — 3~5초마다 컷이 바뀌면 덜 지루해요.`);
  }
  if (issues.length) return { issues: issues.slice(0, 40), story: null, notes, fuzzy };

  // subtitles: each line's first letter in the script, carried over the script ↔ transcript alignment to the word it was read as
  const words = input.words.map(([, , w]) => myinNorm(w)).join("");
  const blocks = matchingBlocks(script, words);
  const toWords = (i: number) => { let j = 0; for (const [a, b, k] of blocks) { if (a > i) break; j = i < a + k ? b + (i - a) : b + k; } return Math.min(words.length - 1, j); };
  let char = 0;
  const subStarts = subs.map((s) => { const at = input.words[idx.at(toWords(char))][0]; char += myinNorm(s).length; return at; });
  const timedSubs = subs.map((s, i) => {
    const a = i === 0 ? 0 : Math.max(subStarts[i], subStarts[i - 1] + 0.2), b = i + 1 < subs.length ? Math.max(a + 0.2, subStarts[i + 1] - 0.02) : input.durationSeconds;
    return (subAccents[i] ? [round(a), round(b), s, subAccents[i]] : [round(a), round(b), s]) as [number, number, string, string?];
  });
  const quick = timedSubs.filter(([a, b, s, word]) => b - a < 0.5 && !(format === "vlog" && word === s)).map(([, , s]) => s);   // vlog: a quick big word stays over the next line
  if (quick.length) notes.push(`0.5초 안에 지나가는 자막 ${quick.length}줄: ${quick.slice(0, 6).join(" · ")} — 읽기 어려우면 앞뒤 줄과 합쳐요.`);

  const titleLines = lines.map((line) => { const k = accent ? line.indexOf(accent) : -1; return k < 0 ? [{ text: line }]
    // the table joins its pieces as they are (「천직」 + 「이 따로」 — no space to add), the other formats lay them out word by word
    : [{ text: line.slice(0, k) }, { text: accent, accent: true }, { text: line.slice(k + accent.length) }].map((p) => sheet ? p : { ...p, text: p.text.trim() }).filter((p) => p.text); });
  const story = { renderer: "web", ...(format === "classic" ? {} : { look: format }), duration: round(input.durationSeconds), title: { lines: titleLines }, scenes: out, subtitles: timedSubs, cta: [] as never[] };
  // the personality test's timer: the voice stops after the cue_timer phrase for timer seconds (render.py puts the silence in), so
  // everything after it moves later by that much
  const q = format === "quiz" ? out[0] as Record<string, unknown> : null;
  if (q && typeof q.timerAt === "number") {
    // the pause goes 0.25 s after the phrase, or right before the next word when the reader goes on sooner (never inside a word)
    const end = (q as { timerAtEnd?: number }).timerAtEnd ?? q.timerAt as number, next = input.words.find(([a]) => a >= end - 0.001)?.[0];
    const sec = Number(q.timer ?? 3), at = round(Math.min(end + 0.25, next ?? Infinity));
    const later = shifted(at, sec);
    story.scenes = out.map((sc, n) => { const r = later(sc) as typeof sc; if (n === 0) Object.assign(r, { timerAt: round(at), timer: sec }); return r; });
    story.subtitles = timedSubs.map(([a, b, ...rest]) => [a >= at ? round(a + sec) : a, b >= at - 0.05 ? round(b + sec) : b, ...rest] as [number, number, string, string?]);
    story.duration = round(input.durationSeconds + sec);
    // tease: the one line that makes the wait worth it (「마지막 번호가 가장 의외예요」) takes the header for the timer; the pick line ends there
    const tease = typeof q.tease === "string" ? q.tease.trim() : "";
    if (tease) {
      const k = story.subtitles.findIndex(([a, b]) => a < at && b >= at), word = tease.match(/\*([^*]+)\*/)?.[1].trim() ?? "";
      if (k >= 0) story.subtitles[k] = [story.subtitles[k][0], round(at), ...story.subtitles[k].slice(2)] as [number, number, string, string?];
      story.subtitles.splice(k + 1, 0, [round(at), round(at + sec), tease.replace(/\*/g, ""), ...(word ? [word] : [])] as [number, number, string, string?]);
      (story.scenes[0] as Record<string, unknown>).tease = tease.replace(/\*/g, "");
    }
    Object.assign(story, { silences: [[round(at), sec]] });
  }
  const last = story.scenes.at(-1) as Record<string, unknown> | undefined;
  if (format === "listcard" && typeof last?.cta === "string" && last.cta) {   // CEO 12-09: after the closing line the full list holds 1 s
    last.to = round(Number(last.to) + 1);
    story.duration = round(story.duration + 1);
  }
  // explainer: the moral box comes up once the voice is done and holds 2 s — popping it over the last spoken words made two texts move at
  // once (CEO 12-09 「마지막에 자막이 엉킨다」). The renderer shows the box at to − 2.05.
  if (format === "explainer" && last?.type === "versus" && Array.isArray(last.moral) && last.moral.length) {
    const to = round(Math.max(Number(last.to), (story.subtitles.at(-1)?.[1] ?? 0) + 2.2));
    story.duration = round(story.duration + to - Number(last.to)); last.to = to;
  }
  // 6번 (직원 QA 12-09 「메인 카피부터 나오고 1초~2초 뒤에 대사 시작 (7번 포맷처럼)」): the hook stands alone first — the voice starts
  // KINETIC_LEAD seconds in (render.py puts the silence in), everything moves later by that much and the first cut still opens at 0
  if (format === "kinetic") {
    const move = shifted(0, KINETIC_LEAD);
    story.scenes = story.scenes.map((sc, n) => ({ ...(move(sc) as typeof sc), ...(n === 0 ? { from: 0 } : {}) }));
    story.subtitles = story.subtitles.map(([a, b, ...rest]) => [round(a + KINETIC_LEAD), round(b + KINETIC_LEAD), ...rest] as [number, number, string, string?]);
    story.duration = round(story.duration + KINETIC_LEAD);
    Object.assign(story, { silences: [[0, KINETIC_LEAD]] });
  }
  if (format === "kinetic" && story.scenes.length) Object.assign(story, { drop: story.scenes.at(-1)!.from });   // the music's drop lands on the payoff cut (F4: 6/10)
  if (isVoicelessFormat(format)) Object.assign(story, voicelessStory(format, story.scenes as Record<string, unknown>[], input.script));
  // 공통 엔딩 (직원 QA 12-09 「마지막 CTA에 해당 롱폼으로 유입할 수 있는 장치만 엔딩 장면에 삽입」): every format ends on the renderer's card that
  // sends the viewer to the long video (text and seconds: theme.json more). The one-sheet loop keeps its own closing pill — a card after it would break the loop.
  // The card asks for the long video or for a comment (endKind). A personality test that ends on its own comment scene needs no second ask.
  // 광고에도 포맷 (대표 2026-12-09): a format's ad ends on the action card instead — the product, one line (the storyboard's ending.line, or
  // the brief's 구매 이유) and the button. The OS adds it like the long-video card, so the music-only formats' fixed grids keep it too.
  if (formatAd && !endsOnOwnButton(format)) {
    const at = round(Number((story as { duration: number }).duration)), line = endLine || (input.adCard?.line ?? "").trim().slice(0, 40);
    ((story as { scenes: Record<string, unknown>[] }).scenes).push({ type: "more", kind: "ad", lines: [(input.adCard?.name.trim() || input.headCopy).slice(0, 24), ...(line ? [line] : [])], button: "자세히 보기", from: at, to: round(at + AD_CARD_SECONDS) });
    (story as { duration: number }).duration = round(at + AD_CARD_SECONDS);
  } else if (format !== "classic" && !endsOnOwnButton(format) && !input.ad && !(endKind === "comment" && (story.scenes as Record<string, unknown>[]).some((sc) => sc.type === "comment"))) {
    const at = round(Number((story as { duration: number }).duration));
    ((story as { scenes: Record<string, unknown>[] }).scenes).push({ type: "more", kind: endKind, ...(endLine ? { line: endLine } : {}), from: at, to: round(at + MORE_SECONDS) });
    (story as { duration: number }).duration = round(at + MORE_SECONDS);
  }
  return { issues, story, notes, fuzzy };
}

/** Every time in a scene (from · to · at · …At · atEnd) at or after `at` moves `sec` later — a silence put into the voice there. */
const shifted = (at: number, sec: number) => function later(o: unknown): unknown {
  if (Array.isArray(o)) return o.map(later);
  if (!o || typeof o !== "object") return o;
  return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === "number" && (k === "from" || k === "to" || k === "at" || k.endsWith("At") || k === "atEnd") ? (v >= at ? round(v + sec) : v) : later(v)]));
};
/** 6번: seconds the hook stands alone before the first line; 공통 엔딩: seconds of the long-video card (theme.json more.seconds). */
export const KINETIC_LEAD = 1.3, MORE_SECONDS = 2.4, AD_CARD_SECONDS = 3;

/** Music-only formats on the references' grid (spec F2-A, F3-A, F4-B): the read voice is dropped, the scenes get fixed seconds. */
function voicelessStory(format: WebShortFormat, scenes: Record<string, unknown>[], script: string) {
  if (format === "listloop") {   // the whole list from frame 0, no motion, 28% of the reading time (KO 10 letters/s), 4–11.5 s, loops
    const sec = round(Math.min(11.5, Math.max(4, 0.28 * myinNorm(script).length / 10)));
    return { mute: true, duration: sec, subtitles: [], scenes: [{ ...scenes[0], from: 0, to: sec, static: true }] };
  }
  // table: one still, the button's words blink four times (theme looks.table.blink 0.45 s each way) and end as they began — it loops
  if (format === "table") return { mute: true, duration: 3.6, subtitles: [], scenes: [{ ...scenes[0], from: 0, to: 3.6 }] };
  // venn: one still, the answer in the middle on and off five times (theme looks.venn.flash 0.6 s each) — it loops
  if (format === "venn") return { mute: true, duration: 6, subtitles: [], scenes: [{ ...scenes[0], from: 0, to: 6 }] };
  // checklist: one still over a photo that drifts in and back (theme looks.checklist.push), 10 s as the finished ad — it loops
  if (format === "checklist") return { mute: true, duration: 10, subtitles: [], scenes: [{ ...scenes[0], from: 0, to: 10 }] };
  if (format === "parable") {   // 16 s: bubble 1.8, the top one stops at 6, a night tint 7–10, moral at T − 2
    const v = scenes[0], T = 16;
    return { mute: true, duration: T, subtitles: [], scenes: [{ ...v, from: 0, to: T, top: { ...(v.top as object), quitAt: 6 }, ...(v.bubble ? { bubble: { ...(v.bubble as object), at: 1.8 } } : {}), tintAt: 7, tintTo: 10 }] };
  }
  // rules: title 1.8 s (CEO 12-09 「첫 번째가 좀 늦게 나와서 이탈」 — it was 3.0), a rule every 2.8 s, the last one 3.6 s and on the music's drop
  let t = 0;
  const out = scenes.map((sc, i) => { const sec = i === 0 ? 1.8 : i === scenes.length - 1 ? 3.6 : 2.8, r = { ...sc, from: round(t), to: round(t + sec), ...(i > 0 ? { n: i } : {}), ...(i === scenes.length - 1 ? { payoff: true } : {}) }; t += sec; return r; });
  return { mute: true, duration: round(t), subtitles: [], scenes: out, drop: out.at(-1)!.from };
}

// ── 장면 글자 고치기 (대표 2026-11-19 「자동 흐름에서도 장면을 직접 고칠 수 있게」): the text slots of a saved scene, edited in place. ──
const SLOT_NAMES: Record<string, string> = { name: "이름", desc: "설명", label: "이름표", text: "글자", title: "제목", line: "한 줄 설명", button: "버튼",
  stamp: "도장", lines: "꼬리표", items: "항목", steps: "단계", messages: "메시지", stimulus: "자극", bubble: "말풍선", progress: "막대",
  persona: "인물 카드", tape: "꼬리표", a: "왼쪽", b: "오른쪽", head: "유형", moral: "교훈", options: "보기", top: "위 사람", bottom: "아래 사람",
  prefix: "앞 글자", suffix: "뒤 글자", accent: "강조" };
const REACT_SIDES: Record<string, string> = { a: "알아챈 사람", b: "다른 사람들" };
/** Every text slot of a scene as the editor shows it: "items.0.text" → 「항목 1 · 글자」, with its letter limit and value now. */
export function webShortTextSlots(scene: Record<string, unknown>) {
  const spec = WEB_SHORT_SCENES[String(scene.type)];
  const out: { path: string; label: string; max: number; value: string }[] = [];
  const walk = (f: Record<string, F>, value: Record<string, unknown>, path: string[], label: string[]) => {
    for (const [key, s] of Object.entries(f)) {
      const v = value?.[key];
      if (v === undefined || v === null) continue;
      const name = scene.type === "react" && REACT_SIDES[key] && !path.length ? REACT_SIDES[key] : SLOT_NAMES[key] ?? key;
      if (s.k === "text" && typeof v === "string") out.push({ path: [...path, key].join("."), label: [...label, name].join(" · "), max: s.max, value: v });
      else if (s.k === "obj" && typeof v === "object") walk(s.f, v as Record<string, unknown>, [...path, key], [...label, name]);
      else if (s.k === "list" && Array.isArray(v)) v.forEach((item, i) => {
        const at = [...path, key, String(i)], named = [...label, `${name} ${i + 1}`];
        if (s.item.k === "text" && typeof item === "string") out.push({ path: at.join("."), label: named.join(" · "), max: s.item.max, value: item });
        else if (s.item.k === "obj" && item && typeof item === "object") walk(s.item.f, item as Record<string, unknown>, at, named);
      });
    }
  };
  if (spec) walk(spec.f, scene, [], []);
  return out;
}
/** The scene with the given slot texts put in, or why not (an unknown slot, an empty one, one over its limit). Times and cues stay. */
export function editWebShortTexts(scene: Record<string, unknown>, texts: Record<string, string>) {
  const slots = new Map(webShortTextSlots(scene).map((s) => [s.path, s]));
  const issues: string[] = [];
  const next = structuredClone(scene);
  for (const [path, raw] of Object.entries(texts)) {
    const slot = slots.get(path), value = raw.replace(/\s+/g, " ").trim();
    if (!slot) { issues.push(`「${path}」은 이 장면에서 고칠 수 있는 글자 칸이 아니에요.`); continue; }
    if (!value) { issues.push(`${slot.label}을 비워 둘 수 없어요.`); continue; }
    if (letters(value) > slot.max) { issues.push(`${slot.label} 「${value}」은 ${slot.max}자 이하로 줄여 주세요(띄어쓰기 빼고).`); continue; }
    const keys = path.split("."), last = keys.pop()!;
    let at: Record<string, unknown> | unknown[] = next;
    for (const k of keys) at = (at as Record<string, unknown>)[k] as Record<string, unknown>;
    (at as Record<string, unknown>)[last] = value;
  }
  return { scene: next, issues };
}

/** The spoken script the subtitles cover: the 대본's screen hints ([장면] · [관계] · [목록] · [사람]) at line starts are never read. */
export const webShortSpoken = (paragraphs: string[]) => paragraphs.join(" ").replace(/\[[^\]\n]{1,6}\]\s*/g, "").replace(/\s+/g, " ").trim();

/** Photo file names a web storyboard uses (for the assets check and the render PC's download). */
export const webShortPhotos = (story: { scenes: Record<string, unknown>[] }) => [...new Set(story.scenes.flatMap((sc) =>
  [sc.photo, (sc.top as { photo?: unknown } | undefined)?.photo, (sc.bottom as { photo?: unknown } | undefined)?.photo,
    ...(Array.isArray(sc.options) ? sc.options.map((o: { photo?: unknown }) => o?.photo) : [])].filter((p): p is string => typeof p === "string")))];

/**
 * The storyboard as an AI may hand it (first GPT runs 11-21: 「장면 0개」 with a good title): scenes or subtitles beside the storyboard instead
 * of in it, a list sent as a JSON string, or numbered keys instead of a list — read as the list they mean.
 */
export function webShortBoard(result: { storyboard: Record<string, unknown> } & Record<string, unknown>) {
  const list = (value: unknown): unknown => {
    if (typeof value === "string") { try { return list(JSON.parse(value)); } catch { return value; } }
    return value && typeof value === "object" && !Array.isArray(value) ? Object.values(value) : value;
  };
  const board: Record<string, unknown> = { ...result.storyboard };
  for (const key of ["scenes", "subtitles"]) if (!Array.isArray(board[key])) board[key] = list(board[key] ?? result[key]);
  // 11-21 second GPT run: scenes was a list, but each scene came as a JSON string.
  if (Array.isArray(board.scenes)) board.scenes = board.scenes.map((scene) => {
    if (typeof scene !== "string") return scene;
    try { return JSON.parse(scene); } catch { return scene; }
  });
  return board;
}

/**
 * GPT runs (11-21) answered in several shapes: the storyboard alone (title · scenes · subtitles at the top), or without reasons. The
 * storyboard goes in its place and a missing reasons line is filled; missing assets are still sent back.
 */
export function webShortResultShape(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const result = { ...value as Record<string, unknown> };
  if (!result.storyboard && (result.scenes || result.title)) {
    result.storyboard = { title: result.title, scenes: result.scenes, subtitles: result.subtitles };
    delete result.title; delete result.scenes; delete result.subtitles;
  }
  if (!result.reasons || typeof (result.reasons as { metaphors?: unknown }).metaphors !== "string" || !(result.reasons as { metaphors: string }).metaphors.trim())
    result.reasons = { ...(result.reasons && typeof result.reasons === "object" ? result.reasons : {}), metaphors: "장면마다 틀을 고른 이유는 적지 않았어요." };
  return result;
}
