// 금지 표현 알림 (요청 2026-12-22): the 제목·썸네일 정본's own lines, read when the screen opens, against one title. It only says so; nothing is blocked.
/** checks = what the machine can look for (every part, any of a part's patterns); a line it cannot read has none and is only shown in the list. */
export interface TitleRule { line: string; exception: boolean; checks: { label: string; parts: string[] }[] }
/** What the screen gets from /content/youtube/title-rules: the 정본 it came from and the lines as written. */
export interface YpTitleRules { document: { id: string; title: string; version: number }; text: string }
export interface TitleHit { word: string; line: string; exception: boolean }

const PARTICLE = "(?:은|는|이|가|을|를|의|에|도|만|과|와|로|으로)?";
const NEGATED = "(?!지\\s*(?:않|안|못|마|말))";
const START = "(?<![가-힣])(?<!(?<![가-힣])[안못]\\s*)";
/** Names of how a phrase is used, not the phrase itself. */
const META = /\s+(?:직접\s*(?:사용|연결)|키워드|조합|대립|권위|(?:답\s*)?프레임|이유형)$/;
const esc = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const jamo = (char: string) => { const at = char.charCodeAt(0) - 0xac00; return { on: Math.floor(at / 588), v: Math.floor(at / 28) % 21, end: at % 28 }; };
const syllable = (on: number, v: number, end = 0) => String.fromCharCode(0xac00 + on * 588 + v * 28 + end);
// 모음 줄임: ㅏ→ㅏ ㅐ→ㅐ ㅓ→ㅓ ㅔ→ㅔ ㅕ→ㅕ ㅗ→ㅘ ㅚ→ㅙ ㅜ→ㅝ ㅡ→ㅓ ㅣ→ㅕ.
const PAST: Record<number, number> = { 0: 0, 1: 1, 4: 4, 5: 5, 6: 6, 8: 9, 11: 10, 13: 14, 18: 4, 20: 6 };

/** 「망한다」 → 망하 · 망한 · 망할 · 망합 · 망해 · 망했…, 「굶는다」 → 굶는 · 굶어 · 굶었…; never 「희망한다」, never 「망하지 않는」. */
function verb(word: string) {
  const plain = word.slice(0, -1), last = plain.at(-1)!;
  if (last === "는" && plain.length > 1) return `${START}${esc(plain.slice(0, -1))}(?:는|습|어|었|아|았|으면|을)`;
  const { on, v, end } = jamo(last);
  if (end !== 4) return `${START}${esc(plain)}다`;
  const forms = [0, 4, 8, 17, 16].map(tail => syllable(on, v, tail));
  // 하다 contracts to 해, the others by PAST.
  const past = on === 18 && v === 0 ? 1 : PAST[v];
  if (past !== undefined) forms.push(syllable(on, past), syllable(on, past, 20));
  return `${START}${esc(plain.slice(0, -1))}(?:${[...new Set(forms)].join("|")})${NEGATED}`;
}
function wordPattern(word: string, last: boolean) {
  if (/^[가-힣]+다$/.test(word) && last) return verb(word);
  // ~하는 · ~해야: any verb in that form.
  if (/^~[가-힣]*는$/.test(word)) return "[가-힣]는";
  if (/^~[가-힣]*야$/.test(word)) return "[가-힣]야";
  const bare = word.replace(/^~/, "");
  if (!bare) return "";
  if (last && /^[가-힣]$/.test(bare)) return `(?<![가-힣])${bare}${PARTICLE}(?![가-힣])`;
  if (/^부정$/.test(bare)) return "(?:않|없|못|(?<![가-힣])안\\s|지\\s*(?:마|말))";
  return bare.replace(/(?<![A-Za-z])N(?![A-Za-z])/g, "0").match(/\d+|./gu)!.map(unit => /^\d/.test(unit) ? "\\d+" : esc(unit)).join("\\s*");
}
function phrasePattern(phrase: string) {
  const words = phrase.split(/\s+/).filter(Boolean);
  // 「~해야 하는 까닭」 is also 「떠나야 하는 진짜 까닭」.
  const between = (index: number) => `${PARTICLE}\\s*${phrase.startsWith("~") && index === words.length - 1 ? "(?:[가-힣]{1,3}\\s+){0,2}" : ""}`;
  return words.map((word, index) => (index ? between(index) : "") + wordPattern(word, index === words.length - 1)).join("");
}
const trimMeta = (text: string) => { let out = text.trim(); while (META.test(out)) out = out.replace(META, "").trim(); return out; };
/** 「부자 습관/말투」 → 부자 습관 · 부자 말투; 「보물 찾기/비밀 상자 N개」 → each as it is. */
function alternatives(text: string) {
  const [first, ...rest] = text.split("/").map(item => item.trim()).filter(Boolean);
  if (!first) return [];
  const head = first.split(/\s+/).slice(0, -1).join(" ");
  return [first, ...rest.map(item => head && !/\s/.test(item) ? `${head} ${item}` : item)].map(item => item.replace(/(?<=[가-힣]{2})형$/, ""));
}
function checksOf(line: string): TitleRule["checks"] {
  const quoted = /^["“「]([^"”」]+)["”」]/.exec(line)?.[1];
  const text = quoted ?? line.replace(/\([^)]*\)/g, " ").replace(/\s+—\s.*$/, "").trim();
  const listed = quoted ? null : /^[^:]{1,20}:\s*(.+)$/.exec(text)?.[1];
  if (listed) return listed.split(/[,·]/).map(item => trimMeta(item)).filter(Boolean).map(label => ({ label, parts: [alternatives(label).map(phrasePattern).join("|")] }));
  const parts = trimMeta(text).split(/\s+(?:\+|vs\.?)\s+/i).map(trimMeta).filter(Boolean);
  if (parts.length > 1) return [{ label: parts.join(" + "), parts: parts.map(part => alternatives(part).map(phrasePattern).join("|")) }];
  return parts.flatMap(alternatives).map(label => ({ label, parts: [phrasePattern(label)] }));
}

const SECTIONS = /^###\s+(?:제목 금지|조합별 전멸 패턴)/;
/** The 정본's two sections as they are written, for the screen to read. */
export function titleRuleText(markdown: string) {
  const kept: string[] = []; let on = false;
  for (const line of markdown.split("\n")) {
    if (/^#{1,3}\s|^---\s*$/.test(line)) on = SECTIONS.test(line);
    if (on) kept.push(line);
  }
  return kept.join("\n");
}
export function parseTitleRules(text: string): TitleRule[] {
  const rules: TitleRule[] = [];
  for (const raw of text.split("\n")) {
    const sub = /^\s+[-*]\s/.test(raw), item = /^\s*[-*]\s+(.+)$/.exec(raw)?.[1]?.replace(/\*\*/g, "").trim();
    if (!item) continue;
    if (sub) { const last = rules.at(-1); if (last && /아니다|예외|허용/.test(item)) last.exception = true; continue; }
    // A line the 정본 itself says is no longer a rule.
    if (/쓰지 않는다|옛 데이터 기록/.test(item)) continue;
    let checks: TitleRule["checks"] = [];
    try { checks = checksOf(item).filter(check => check.parts.every(part => part && new RegExp(part, "u"))); } catch { /* shown in the list only */ }
    rules.push({ line: item, exception: false, checks });
  }
  return rules;
}
/** The whole words around what was found: 「르는 법」 → 「고르는 법」. */
function wholeWords(text: string, pattern: string) {
  const found = new RegExp(pattern, "u").exec(text);
  if (!found) return "";
  const before = /[\p{L}\p{N}]*$/u.exec(text.slice(0, found.index))![0], end = found.index + found[0].trimEnd().length;
  return before + text.slice(found.index, end).trimStart() + /^[\p{L}\p{N}]*/u.exec(text.slice(end))![0];
}
export function titleHits(rules: TitleRule[], title: string): TitleHit[] {
  const text = title.normalize("NFC");
  return rules.flatMap(rule => rule.checks.flatMap(check => {
    const found = check.parts.map(part => wholeWords(text, part));
    return found.every(Boolean) ? [{ word: [...new Set(found)].join(" · "), line: rule.line, exception: rule.exception }] : [];
  }));
}
