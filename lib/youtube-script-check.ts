// 원고 검수 정본 관문 1 (형식): the OS counts these when a script is submitted, and its count wins over the writer's own.
// The manuscript is the 원고 공정 정본 §8 format: "# 제목", a "<!-- 축: … -->" head line, an optional "<!-- 출처: … -->" line,
// then "## 섹션" headings over blank-line-separated paragraphs. 도입 length is left to the separate review: where 도입 ends
// and the main body starts is a judgement, and each paragraph is already capped at 300 characters here.

/**
 * Paragraph numbers the 출처 line covers: one number, a range (9~15, 9-15) or a group (8, 9) before each "→"
 * (로건 피드백 A-4: only one number per arrow was read, and ranges and groups failed with no hint).
 */
export function sourcedParagraphs(line: string) {
  const numbers = new Set<number>();
  for (const match of line.matchAll(/((?:\d+\s*(?:[~\-–]\s*\d+)?\s*[,，·]\s*)*\d+\s*(?:[~\-–]\s*\d+)?)\s*→/g))
    for (const part of match[1].split(/[,，·]/)) {
      const [from, to = from] = part.split(/[~\-–]/).map(text => Number(text.trim()));
      for (let n = from; n <= Math.min(to, from + 200); n += 1) numbers.add(n);
    }
  return numbers;
}

export interface ManuscriptCheck { narration: string; sections: string[]; paragraphs: string[]; chars: number; issues: string[]; notes: string[] }

const BANNED: [string, string[]][] = [
  ["2인칭", ["당신", "여러분"]],
  ["결핍 소거 동사", ["채워진다", "사라진다", "해결된다", "비로소 만족", "비교가 없어진다"]],
  ["공포어", ["놓치면", "뒤처진다", "망한다", "꼬인다", "늦었다"]],
  ["작업어", ["목록", "대표 시청자상", "전환 명제", "소실점", "층위", "마디", "판정", "관문", "연타", "설득 재료", "재정의", "관통"]],
  ["AI 말버릇", ["라고 보면 돼요", "쉽게 말하면", "하지 마세요"]],
];
// ponytail: keyword heuristic for "수치·연구·후기·인용" paragraphs; the separate fact review (관문 5) is the real check.
const NEEDS_SOURCE = /%|연구|논문|조사|후기|에 따르면/;
// 가벼운 권유 (대표 2026-12-13 「가벼운 권유 수준으로 하자」): one light ask at most, e.g. 「요즘 고민인 거 있으면 댓글로 남겨 주세요」.
// 구독자 (the audience) is not an ask; begging = 구독·좋아요·알림 pressed with 꼭 · 부탁 · 눌러.
const SUBSCRIBE = /구독(?!자)/g;
const BEGGING = /(?:꼭\s*)?(?:구독|좋아요|알림)[^.!?]{0,15}(?:꼭|부탁|눌러)[^.!?]{0,8}|꼭\s*(?:구독|좋아요|알림)/;
const MAX_ISSUES = 30;
// A banned word counts only where a word starts: "마디" (the outline unit) is banned, "첫마디" and "한마디" are ordinary speech.
const bannedAt = (text: string, word: string) => new RegExp(`(^|[^가-힣])${word}`).test(text);
// A one-syllable noun ('축'·'결'·'업') counts only standing alone, so 결국·결과·축하·사업 stay ordinary words.
const ALONE = "(?:이라고|이라는|이에요|입니다|이죠|으로|에서|은|이|을|에|로|도|만)?(?![가-힣])";
// '축'·'결' as a concept name inside the video: "이 영상의 축", "결이라고 불러요", "서른 개의 결".
const CONCEPT_NAME = new RegExp(`(?:영상|오늘|이번|편|이야기)의\\s*[축결]${ALONE}|(?:개|가지)의?\\s+[축결]${ALONE}|(?<![가-힣])[축결]이?라고\\s*(?:불러|부르|부릅|하|해|할)[가-힣]*`);
// 사슬 낭독: four or more links of the IP chain (결핍 → 욕구 → 행동 → 강점 → 정체성 → 업) in one paragraph.
const CHAIN = [/결핍/, /욕구/, /행동/, /강점/, /정체성/, new RegExp(`(?<![가-힣])업${ALONE}`)];
// 정본 겹침: 10 characters in a row (spaces removed) that also stand in the four 원고 정본; the canon allows a few set phrases.
const OVERLAP = 10;
// The owner's own two lines (말투 정본 §11, 2026-10-27) are also the 키 콘텐츠 opening they were written for (owner decision).
const ALLOWED_PHRASES = ["저희 진단 받으신 분 중에", "답은 이렇게 괜찮다고 넘긴 상황에 다 들어있거든요",
  "이 영상을 다 보시면, 내가 원하는 게 뭔지 알고, 선택하는데 도움을 받을 거예요"];
const squeeze = (text: string) => text.replace(/\s+/g, "");
// 흐림·요약·해명 종결 (원고 말투 정본 ⑭⑮⑯): how sentences and paragraphs close, counted against the script's length.
const sentencesOf = (text: string) => text.split(/(?<=[.?!]["”’]?)\s+/).map((part) => part.trim()).filter(Boolean);
const HEDGE_END = /(?<![가-힣])수도?\s*있[가-힣]*[.?!]?["”’]*$/;
// 요약 종결 counts the present "~하는 거예요" that restates what to do (검수 정본 v1.10): the owner's live talk closes on
// "~한 거죠" (a past event) and "~다는 거죠" (말투 정본 §8 매듭), which the wider count rejected in the owner's own lecture.
const SUMMARY_END = /(?<![다라])는\s?(?:거예요|겁니다|거죠)\.?$/;
// 해명 종결 leaves quoted lines out: a character saying "그건 아니에요" is speech, not the narrator excusing itself.
const DISCLAIMER_END = /(?:아니에요|아니예요|아닙니다|아니고요|아니죠)[.?!]?$/;
const QUOTED = /"[^"]*"|“[^”]*”/g;
const per6000 = (count: number, chars: number) => (chars ? (count * 6000) / chars : 0);
const numbered = (indexes: number[]) => indexes.map((index) => index + 1).join("·");

function canonWindows(canon: string) {
  let text = squeeze(canon);
  // A newline never survives squeeze, so no window can run across a cut-out allowed phrase.
  for (const phrase of ALLOWED_PHRASES) text = text.split(squeeze(phrase)).join("\n");
  const windows = new Set<string>();
  for (let i = 0; i + OVERLAP <= text.length; i++) windows.add(text.slice(i, i + OVERLAP));
  return windows;
}
/** The first stretch of the paragraph that also stands in the canon, as written (with its spaces), or null. */
function canonOverlap(paragraph: string, windows: Set<string>) {
  const at: number[] = [];
  for (let i = 0; i < paragraph.length; i++) if (!/\s/.test(paragraph[i])) at.push(i);
  const flat = at.map((i) => paragraph[i]).join("");
  for (let start = 0; start + OVERLAP <= flat.length; start++) {
    if (!windows.has(flat.slice(start, start + OVERLAP))) continue;
    let end = start + OVERLAP;
    while (end < flat.length && windows.has(flat.slice(end + 1 - OVERLAP, end + 1))) end++;
    return paragraph.slice(at[start], at[end - 1] + 1);
  }
  return null;
}
/** The same 10-letter count against any other text (숏폼 대본 정본 §10: a 레퍼런스's title or script). */
export function overlapWith(source: string) {
  const windows = canonWindows(source);
  return (line: string) => canonOverlap(line, windows);
}
// 원고 공정 정본 §8 (정본 묶음 v2.0, 2026-10-26): 공백 포함 490자 = 1분, measured on the v13 voice (6,669자 → 13분 40초).
// 낭독 D (대표 2026-11-25: every longform 1.1× with short paragraph gaps, as 풀링형 364 → 405): 공백 포함 545자 = 1분. 숏폼 keeps 490.
export const CHARS_PER_MINUTE = 545;
/** 원고가 러닝타임의 절반도 안 되면 제작으로 못 간다 (대표 2026-12-20: 기획안 글 1,614자가 8분 자리에 녹음된 편). The 15% note stays a
 *  note; half is the floor because every longform shipped since 11-05 was at 57% or more of its 러닝타임 (stale 러닝타임s, not short 원고s). */
export function scriptTooShort(paragraphs: string[], targetMinutes: number | null) {
  if (!targetMinutes) return "";
  const chars = paragraphs.reduce((sum, paragraph) => sum + paragraph.length, 0), target = targetMinutes * CHARS_PER_MINUTE;
  return chars * 2 < target ? `원고가 ${chars}자(약 ${Math.max(1, Math.round(chars / CHARS_PER_MINUTE))}분)라 러닝타임 ${targetMinutes}분(${target}자)의 절반도 안 돼요. 원고를 끝까지 쓰거나, 이 길이가 맞으면 러닝타임을 원고에 맞춰 고쳐 주세요` : "";
}
const PARTICLE = "(?:에서|에게|에|를|을|보다|와|과|으로|로|의|는|은|도|만|까지|부터|처럼|이랑|랑|하고|가|이)";
/** A number ending in 2 with a particle right after it (「2에서」 「12를」), not a unit (「2단」 「2가지」) or a decimal part (「1.2」 stays as it is read). */
export const TWO_PARTICLE = new RegExp(`(?<![0-9.,])[0-9]*2${PARTICLE}(?=$|[\\s,.!?」"')…])`, "g");
/** 대답 「네」 with a particle (「네나」 「네와」 「네라고」) or 너 as 「네가」: the voice reads it 「니」. */
export const NE_PARTICLE = new RegExp(`(?<=^|[\\s"「'(“])네(?:가|게|나|와|로|를|도|만|라고|랑|하고)(?=$|[\\s,.!?」"')…])`, "g");
// 풀링형 낭독 D (대표 2026-11-25, 풀링형 정본 v0.5 §2): Fish 0.94 → 문단 사이 0.3초 → 1.1배. 공백 뺀 글자 0.148초 → 1분 405자, 9분 ≈ 3,645자.
export const PULLING_CHARS_PER_MINUTE = 405;
// B-roll 에세이형 (대표 2026-11-30): calm voice — 1.0×, longer sentence and paragraph pauses. 공백 뺀 340자 = 1분 (the reference videos
// run ~320 a minute with their music-only pauses; the chosen voice sample measured ~345).
export const BROLL_CHARS_PER_MINUTE = 340;
/** 관점 전달형 (대표 2026-12-21 「둘 다 추천대로」): 공백 빼고 3,500자 미만이면 제출 반려, 상한 없음 — the one exception to 10-26 「길이는 반려 사유가 아님」. */
export const BROLL_MIN_CHARS = 3500;

/**
 * Body rules that also apply when a staff member edits the narration text directly (no headings left to check).
 * `canon` is the text of the four 원고 정본 for the 정본 겹침 count; without it that count is skipped.
 */
/** `sentences`: 최신정보형 writes one sentence a line (최신정보형 정본 §5), so a line is not held to the 80~300자 문단 length. */
/** `view`: 관점형 원고 (대표 2026-12-16) keeps only what the OS needs to voice it — no line break in a paragraph, 숫자 2 · 「네」 읽기;
 * its 말투 is the 말투 기계 검사's (관점형 기준), not the older 원고 정본 rules below. */
export function checkScriptBody(paragraphs: string[], targetMinutes: number | null, sourced: Set<number> | null = null, canon = "", pulling: boolean | "broll" = false, sentences = false, view = false) {
  const issues: string[] = [];
  // Length is a note, not a refusal (owner decision 2026-10-26): good content is not cut or padded to fit; the 러닝타임 follows the 원고.
  const notes: string[] = [];
  const perMinute = pulling === "broll" ? BROLL_CHARS_PER_MINUTE : pulling ? PULLING_CHARS_PER_MINUTE : CHARS_PER_MINUTE, spaces = pulling ? "공백 제외 " : "";
  const chars = paragraphs.reduce((sum, paragraph) => sum + (pulling ? paragraph.replace(/\s/g, "").length : paragraph.length), 0);
  if (pulling === "broll" && chars < BROLL_MIN_CHARS) issues.push(`공백 빼고 ${chars.toLocaleString()}자 — 관점 전달형은 공백 빼고 ${BROLL_MIN_CHARS.toLocaleString()}자 이상이어야 합니다(「[공통] 집필 — 관점 전달형」 0절).`);
  if (targetMinutes) {
    const target = targetMinutes * perMinute;
    if (Math.abs(chars - target) > target * 0.15)
      notes.push(`총 ${spaces}${chars}자(약 ${Math.round(chars / perMinute)}분) — 목표 ${targetMinutes}분(${spaces}${target}자)과 15% 넘게 다릅니다. 내용에 필요한 길이면 늘리거나 줄이지 말고 그대로 두고, review에 적습니다 — 러닝타임은 담당 PD가 구성안 「러닝타임」 칸에서 원고에 맞춰 고칩니다.`);
  }
  let subscribe = 0;
  const windows = canon ? canonWindows(canon) : null;
  paragraphs.forEach((paragraph, index) => {
    const n = index + 1;
    if (paragraph.includes("\n")) issues.push(`${n}번 문단 안에 줄바꿈이 있습니다.`);
    if (!sentences && !view && (paragraph.length < 80 || paragraph.length > 300)) issues.push(`${n}번 문단 ${paragraph.length}자 — 80~300자여야 합니다.`);
    if (!view) for (const [kind, words] of BANNED) for (const word of words) if (bannedAt(paragraph, word)) issues.push(`${n}번 문단 ${kind} "${word}"`);
    // 낭독 규칙 (대표 2026-11-25, 가족 영상 낭독 규칙 6판): 숫자 2에 조사가 붙으면 「이에서」처럼, 대답 「네」에 조사가 붙으면 「니」로 읽힌다.
    for (const m of paragraph.matchAll(TWO_PARTICLE)) issues.push(`${n}번 문단 「${m[0].trim()}」 — 숫자 2 뒤에 조사를 붙이면 「이」로 읽혀요. 「2단」「2분의 1」처럼 단위를 붙이거나 말을 바꿔요.`);
    for (const m of paragraph.matchAll(NE_PARTICLE)) issues.push(`${n}번 문단 「${m[0].trim()}」 — 「네」에 조사를 붙이면 「니」로 읽혀요. 대답이면 「네, 아니면 아니요로」처럼 쉼표로 떼고, 상대를 가리키면 「너」를 써요.`);
    if (view) return;
    const concept = paragraph.match(CONCEPT_NAME);
    if (concept) issues.push(`${n}번 문단 작업어 "${concept[0]}" — '축'·'결'을 개념 이름으로 쓰지 않습니다.`);
    const links = CHAIN.filter((link) => link.test(paragraph)).length;
    if (links >= 4) issues.push(`${n}번 문단 사슬 낭독 — 결핍·욕구·행동·강점·정체성·업 중 ${links}개가 한 문단에 있습니다(3개까지).`);
    const copied = windows && canonOverlap(paragraph, windows);
    if (copied) issues.push(`${n}번 문단 정본 겹침 "${copied}" — 정본 문장을 옮기지 말고 이 편의 말로 새로 씁니다.`);
    const cue = paragraph.match(/\([^)]*\)/);
    if (cue) issues.push(`${n}번 문단 괄호 지시 "${cue[0]}"`);
    subscribe += paragraph.match(SUBSCRIBE)?.length ?? 0;
    const begging = paragraph.match(BEGGING);
    if (begging) issues.push(`${n}번 문단 조르는 요청 "${begging[0].trim()}" — 구독·좋아요·알림을 조르지 않고, 「요즘 고민인 거 있으면 댓글로 남겨 주세요」 정도로 가볍게 권합니다.`);
    if (sourced && NEEDS_SOURCE.test(paragraph) && !sourced.has(n)) issues.push(`${n}번 문단에 수치·연구·후기가 있는데 출처 줄에 ${n}번이 없습니다. (예: <!-- 출처: ${n} → 칙센트미하이·르페브르(1989) | 9~15 → 같은 연구 | 8, 9 → 통계청 -->)`);
  });
  if (view) return { chars, issues, notes };
  if (subscribe >= 2) issues.push(`구독 요청이 ${subscribe}회입니다(1회까지, 가볍게).`);
  const body = paragraphs.join("\n");
  const supposes = body.match(/[라다]고\s?해\s?보죠/g)?.length ?? 0;
  if (supposes >= 4) issues.push(`틀 반복 "~라고 해보죠" ${supposes}회입니다(3회까지).`);
  // ponytail: "맞아요"로 받는 반론 = "맞아요" right before a turn (근데·그런데·하지만·다만); a plain agreeing "맞아요" is not counted.
  const concedes = body.match(/맞아요[.!,]?\s*(?:근데|그런데|하지만|다만)/g)?.length ?? 0;
  if (concedes >= 3) issues.push(`틀 반복 "맞아요. 근데…"로 받는 반론 ${concedes}회입니다(2회까지).`);
  const hedged: number[] = [];
  const summaries: number[] = [];
  const disclaimed: number[] = [];
  let hedges = 0;
  let disclaimers = 0;
  paragraphs.forEach((paragraph, index) => {
    const sentences = sentencesOf(paragraph);
    const hedge = sentences.filter((sentence) => HEDGE_END.test(sentence)).length;
    const disclaimer = sentencesOf(paragraph.replace(QUOTED, "")).filter((sentence) => DISCLAIMER_END.test(sentence)).length;
    if (hedge) hedged.push(index);
    if (SUMMARY_END.test(sentences[sentences.length - 1] ?? "")) summaries.push(index);
    if (disclaimer) disclaimed.push(index);
    hedges += hedge;
    disclaimers += disclaimer;
  });
  const hedgeRate = per6000(hedges, chars);
  if (hedgeRate >= 20) issues.push(`흐림 종결 "~수 있어요·~수 있죠"로 맺는 문장 ${hedges}개 — 6,000자당 ${hedgeRate.toFixed(1)}회입니다(20회 미만이어야 합니다). 확인된 것은 단정합니다. 걸린 문단 ${numbered(hedged)}번`);
  if (paragraphs.length && summaries.length * 3 >= paragraphs.length)
    issues.push(`요약 종결 "~하는 거예요·~하는 겁니다·~하는 거죠"로 끝나는 문단 ${summaries.length}개 — 전체 ${paragraphs.length}개의 1/3 이상입니다. 문단 끝은 다음 장면·질문·가장 센 문장으로 닫습니다. 걸린 문단 ${numbered(summaries)}번`);
  const disclaimerRate = per6000(disclaimers, chars);
  if (disclaimerRate >= 8) issues.push(`해명 종결 "~아니에요"로 맺는 문장 ${disclaimers}개 — 6,000자당 ${disclaimerRate.toFixed(1)}회입니다(8회 미만이어야 합니다). 맞는 것을 단정하고 이유를 붙입니다. 걸린 문단 ${numbered(disclaimed)}번`);
  return { chars, issues, notes };
}

/** pulling = 풀링형 (풀링형 정본 §2: 소제목 8~10개) — sections up to 10 instead of 5; every other rule is the same. */
export function checkManuscript(text: string, options: { title: string; targetMinutes: number; canon?: string; pulling?: boolean | "broll"; view?: boolean }): ManuscriptCheck {
  const lines = text.replace(/\r\n?/g, "\n").trim().split("\n");
  const issues: string[] = [];
  const heading = lines[0]?.match(/^#\s+(.+)$/);
  if (!heading) issues.push("첫 줄은 \"# 채택 제목\"이어야 합니다.");
  else if (heading[1].trim() !== options.title.trim()) issues.push(`첫 줄 제목이 채택 제목과 다릅니다: "${options.title.trim()}"`);
  // 관점형 원고 (대표 2026-12-16): the 제출 형식 only — 제목 줄 and paragraphs the voice can read; head lines and sections are free.
  if (options.view) {
    const blocks = lines.slice(1).filter(line => !line.trim().startsWith("<!--")).join("\n").split(/\n\s*\n/).map(part => part.trim()).filter(Boolean);
    const sections = blocks.filter(block => /^##\s+/.test(block)).map(block => block.replace(/^##\s+/, "").trim());
    // 「↳ 자막:」 lines sit under their 낭독 line and are not read aloud.
    const paragraphs = blocks.filter(block => !block.startsWith("#")).map(block => block.split("\n").filter(line => !line.trim().startsWith("↳")).join("\n").trim()).filter(Boolean);
    if (!paragraphs.length) issues.push("낭독할 문단이 없습니다.");
    const body = checkScriptBody(paragraphs, options.targetMinutes, null, "", options.pulling, false, true);
    const all = [...issues, ...body.issues];
    return { narration: paragraphs.join("\n\n"), sections, paragraphs, chars: body.chars, notes: body.notes,
      issues: all.length > MAX_ISSUES ? [...all.slice(0, MAX_ISSUES), `외 ${all.length - MAX_ISSUES}건`] : all };
  }
  if (!/^<!--\s*축:.*-->\s*$/.test(lines[1] ?? "")) issues.push("둘째 줄에 머리 블록 \"<!-- 축: … | 중심 근거: … | 역할: … | 길이: … | 가상 인물: … -->\"이 없습니다.");
  let bodyStart = 2;
  const sourced = new Set<number>();
  const sourceLine = (lines[2] ?? "").match(/^<!--\s*출처:(.*)-->\s*$/);
  if (sourceLine) {
    bodyStart = 3;
    for (const n of sourcedParagraphs(sourceLine[1])) sourced.add(n);
  }
  const sections: string[] = [];
  const paragraphs: string[] = [];
  const perSection: number[] = [];
  let orphan = false;
  for (const block of lines.slice(bodyStart).join("\n").split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean)) {
    const section = block.match(/^##\s+(.+)$/);
    if (section) {
      sections.push(section[1].trim());
      perSection.push(0);
      continue;
    }
    if (/^#|<!--/m.test(block)) { issues.push("본문에는 머리 블록 두 줄 외에 주석·제목·메모를 넣지 않습니다."); continue; }
    if (!sections.length) orphan = true;
    else perSection[perSection.length - 1]++;
    paragraphs.push(block);
  }
  if (orphan) issues.push("첫 문단 앞에 \"## 섹션 제목\"이 있어야 합니다.");
  if (perSection.includes(0)) issues.push("문단이 없는 섹션이 있습니다.");
  const most = options.pulling ? 10 : 5;
  if (sections.length < 2 || sections.length > most) issues.push(`섹션(##)이 ${sections.length}개입니다. 2~${most}개여야 합니다.`);
  for (const name of sections) if (name.length > 8) issues.push(`섹션 제목 "${name}"이 ${name.length}자입니다(8자 이내).`);
  const body = checkScriptBody(paragraphs, options.targetMinutes, sourced, options.canon, options.pulling);
  const all = [...issues, ...body.issues];
  return { narration: paragraphs.join("\n\n"), sections, paragraphs, chars: body.chars, notes: body.notes,
    issues: all.length > MAX_ISSUES ? [...all.slice(0, MAX_ISSUES), `외 ${all.length - MAX_ISSUES}건`] : all };
}
