// 마이인 v13 (Logan's concept 3, owner decision 2026-10-19): the render PC runs Logan's stage_voice.py unchanged, so the OS
// must hand Fish exactly the paragraphs his clean_script() speaks. This is that function, line for line, plus the step
// that turns an OS manuscript (원고 공정 정본 §8) into the script file his pipeline reads.

// Logan's SKIP_PREFIX in stage_voice.py.
const SKIP_PREFIX = ["[확인]", "[추론]", "[추측]", "구조 구분", "제목:", "썸네일", "# ", "https://", "[",
  "↳"];  // + 「↳ 자막:」 lines, which the OS also takes out of the file his clean_script reads (myinScriptMarkdown)

/** The document editor saves a line with its markdown marks escaped (「\\[1. 도입]」, 「\\_\\_\\_」): the line as it was typed. */
export const plainLine = (raw: string) => raw.replace(/\\([!-/:-@[-`{-~])/g, "$1");
// 「〈연기: …〉」 (원고 정본 11-7): how to act a 대목, a note nobody reads aloud. No voice or render code uses it (2026-12-22 확인).
const ACTING = /[〈<]\s*연기\s*[:：][^〉>]*[〉>]/g;
/** A line that is only such a note. */
export const actingOnly = (line: string) => Boolean(line.trim()) && !line.replace(ACTING, "").trim();
/** Spoken lines with a 〈연기: …〉 left inside, by their number among the spoken ones: the voice would read the note, so it waits. */
export const actingLines = (spoken: string[]) => spoken.flatMap((line, i) => /[〈<]\s*연기\s*[:：]/.test(line) ? [{ n: i + 1, line }] : []);
export const actingMissing = (lines: { n: number }[]) => lines.length
  ? `낭독 ${lines.slice(0, 5).map((l) => l.n).join(" · ")}번째 줄${lines.length > 5 ? ` 등 ${lines.length}곳` : ""}에 〈연기: …〉 메모가 섞여 있어요. 그대로 두면 목소리가 읽으니 메모를 지우거나 따로 한 줄로 옮겨 주세요` : "";

/** A non-title line clean_script() would speak. */
export const myinSpokenLine = (s: string) => Boolean(s) && !s.startsWith("#") && !SKIP_PREFIX.some((prefix) => s.startsWith(prefix));

/** The lines clean_script() takes for notes (「썸네일: …」 「[확인] …」), 장 titles and 「↳」 lines aside: shown so a line left out is never a surprise. */
export const skippedLines = (md: string) => md.replace(/\r/g, "").split("\n").map((raw) => plainLine(raw).trim())
  .filter((line) => SKIP_PREFIX.some((prefix) => prefix !== "# " && prefix !== "↳" && line.startsWith(prefix)) && !/^\[\d+\.\s*.+\]$/.test(line) && !actingOnly(line));
/**
 * Sentences among them (요청 2026-12-28): 「썸네일에 있던 네 낱말이 이거예요.」 begins like the note 「썸네일: …」, so the whole line is dropped and
 * nobody hears it. The same rule runs in Logan's package on every render PC, so the line is not read here alone (the paragraph numbers
 * would part): the 원고 is stopped until a word is put in front. A note keeps its colon, or does not end as a sentence.
 */
export const skippedSentences = (md: string) => skippedLines(md)
  .filter((line) => /^(?:썸네일|구조 구분)/.test(line) && !/^[^.?!…]{0,24}[:：]/.test(line) && /(?:[.?!…]|요|다|죠|까)["'”’」』)]*$/.test(line));
export const skippedMissing = (md: string) => {
  const lines = skippedSentences(md);
  return lines.length ? `목소리가 메모로 알고 건너뛰는 문장이 ${lines.length}줄 있어요: ${lines.slice(0, 3).map((line) => `「${line.length > 40 ? `${line.slice(0, 40)}…` : line}」`).join(" ")}. 문장이 「썸네일」이나 「구조 구분」으로 시작하면 읽지 않아요. 「아까 썸네일에…」처럼 앞에 말을 하나 붙여 주세요` : "";
};

/**
 * clean_script(): every non-empty line is a paragraph; "## " titles are sections (not spoken); a 출처 section ends the script.
 * `asSaved`: the lines as they are in the 원고, escapes and 연기 notes and all — how every voice before 2026-12-22 was read.
 */
export function myinCleanScript(md: string, asSaved = false) {
  const paras: string[] = []; const sections: string[] = []; let inSource = false;
  for (const raw of md.replace(/\r/g, "").split("\n")) {
    const s = (asSaved ? raw : plainLine(raw)).trim();
    if (!s || (!asSaved && actingOnly(s))) continue;
    if (s.startsWith("## ")) {
      const title = s.slice(3).trim();
      if (title.includes("출처")) { inSource = true; continue; }
      inSource = false;
      sections.push(title); paras.push(`#SECTION ${title}`); continue;
    }
    if (inSource || SKIP_PREFIX.some((prefix) => s.startsWith(prefix))) continue;
    if (s.startsWith("#")) continue;
    paras.push(s);
  }
  return { paras, sections, spoken: paras.filter((p) => !p.startsWith("#SECTION")) };
}

const scriptSource = (manuscript: string | null, narration: string, asSaved = false) => {
  const lines = (manuscript?.trim() ? manuscript : narration.split(/\n\s*\n/).map((p) => p.replace(/\s*\n\s*/g, " ").trim()).filter(Boolean).join("\n\n"))
    .replace(/\r/g, "").split("\n").filter((line) => !line.trim().startsWith("<!--"));
  // 「[1. 이름] 〈연기: …〉」 keeps only its title: the r16 engine reads 「[1. 이름]」 alone on its line as a chapter.
  return asSaved ? lines : lines.map(plainLine).filter((line) => !actingOnly(line)).map((line) => /^\s*(\[|#)/.test(line) ? line.replace(ACTING, "").trimEnd() : line);
};

// 「↳ 자막: …」 (관점형 정본 v0.4 · 대표 2026-12-14): written under a 낭독 line whose screen spelling differs — the voice reads
// 「스물일곱 퍼센트」, subtitles and screen text show 「27%」. Never read aloud.
const SUBTITLE_LINE = /^↳\s*자막\s*[:：]\s*/;
const subtitleText = (line: string) => SUBTITLE_LINE.test(line.trim()) ? line.trim().replace(SUBTITLE_LINE, "").trim() : null;

/**
 * The script file for Logan's pipeline: the §8 manuscript without its HTML comment head lines (his clean_script would speak
 * them) and without 「↳ 자막:」 lines. A script with no manuscript (hand-pasted narration) is its paragraphs, one per line.
 */
export function myinScriptMarkdown(manuscript: string | null, narration: string, asSaved = false) {
  // Every 「↳ …:」 line (자막, 화면) is a note under a 낭독 line, never read aloud.
  return scriptSource(manuscript, narration, asSaved).filter((line) => !line.trim().startsWith("↳")).join("\n").trim() + "\n";
}

/**
 * 관점형 on the 풀링 r16 엔진 only (2026-12-22): the engine draws by 장, and stops after the whole voice is made when the 원고 has none or
 * speaks before the first one. The same two title shapes its parse_script.py reads. 최신정보형 passes there without titles, so it is not asked.
 * ponytail: its other entry checks (a 장 with over 60% of the sentences, a sentence over 140 letters) still stop it only there.
 */
export function chapterMissing(manuscript: string) {
  const lines = myinScriptMarkdown(manuscript, "").split("\n").map((line) => line.trim());
  const first = lines.findIndex((line) => /^(?:##\s+.*\S|\[\d+\.\s*.+\])$/.test(line) && !(line.startsWith("##") && line.includes("출처")));
  if (first < 0) return "장 제목이 없어요. 이 영상은 장 제목이 있어야 만들어져요. 원고에 「[1. 제목]」처럼 장 제목 줄을 넣어 주세요";
  if (lines.slice(0, first).some(myinSpokenLine)) return "첫 장 제목 앞에 낭독 문장이 있어요. 원고 맨 앞에 「[1. 제목]」처럼 장 제목 줄을 넣어 주세요";
  return "";
}

const sentences = (text: string) => text.trim().split(/(?<=[.?!]["'”’)]*)\s+/).filter(Boolean);
const bigrams = (text: string) => { const s = text.replace(/[^0-9A-Za-z가-힣]/g, ""); return new Set([...s].slice(1).map((c, i) => s[i] + c)); };
const likeness = (a: string, b: string) => { const x = bigrams(a), y = bigrams(b); return [...x].filter((g) => y.has(g)).length * 2 / Math.max(x.size + y.size, 1); };

// How a screen spelling is read aloud: 「184만 개」 → 백팔십사만 개, 「5명」 → 다섯 명 · 오 명, 「27%」 → 이십칠 퍼센트, 「NPC」 → 엔피시.
const ONES = ["", "일", "이", "삼", "사", "오", "육", "칠", "팔", "구"];
const NATIVE = ["", "하나|한", "둘|두", "셋|세|석|서", "넷|네|넉|너", "다섯", "여섯", "일곱", "여덟", "아홉"];
const NATIVE_TENS = ["", "열", "스물|스무", "서른", "마흔", "쉰", "예순", "일흔", "여든", "아흔"];
const LETTERS: Record<string, string> = { A: "에이", B: "비", C: "씨|시", D: "디", E: "이", F: "에프", G: "지|쥐", H: "에이치", I: "아이", J: "제이", K: "케이",
  L: "엘", M: "엠", N: "엔", O: "오", P: "피", Q: "큐", R: "알|아르", S: "에스", T: "티", U: "유", V: "브이|비", W: "더블유", X: "엑스", Y: "와이", Z: "지|제트" };
const GAP = "\\s*";
/** A whole number in 한자어 수 (일 before 십 · 백 · 천 · 만 may be left out), as a pattern. */
function sino(n: number): string {
  if (n === 0) return "(?:영|공)";
  const big = ["", "만", "억", "조"], out: string[] = [];
  for (let k = 0; n > 0; k++, n = Math.floor(n / 10000)) {
    const part = n % 10000;
    if (!part) continue;
    const digits = [...String(part)].map(Number).reverse()
      .map((d, i) => !d ? "" : (i && d === 1 ? "일?" : ONES[d]) + ["", "십", "백", "천"][i]).reverse().filter(Boolean).join(GAP);
    out.unshift((k === 1 && part === 1 ? "일?" : digits) + (big[k] ? GAP + big[k] : ""));
  }
  return out.join(GAP);
}
/** How the voice may have read a screen spelling, as a pattern for the 낭독 line; null when there is no number or 영문 약자 in it. */
function spokenPattern(shown: string) {
  if (!/[0-9A-Z%]/.test(shown)) return null;
  const parts = shown.match(/\d[\d,]*(?:\.\d+)?|[A-Z]|%|\s+|[^\s]/g) ?? [];
  const body = parts.map((part, i) => {
    if (/^\s+$/.test(part)) return "";
    if (part === "%") return "(?:퍼센트|프로)";
    if (/^[A-Z]$/.test(part)) return `(?:${part}|${LETTERS[part]})`;
    if (!/^\d/.test(part)) return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const [whole, decimals] = part.replace(/,/g, "").split("."), n = Number(whole), next = parts.slice(i + 1).join("").trim();
    const ways = [sino(n) + (decimals ? `${GAP}점${GAP}${[...decimals].map((d) => d === "0" ? "(?:영|공)" : ONES[Number(d)]).join(GAP)}` : "")];
    if (!decimals && n > 0 && n < 100) ways.push([Math.floor(n / 10) ? `(?:${NATIVE_TENS[Math.floor(n / 10)]})` : "", n % 10 ? `(?:${NATIVE[n % 10]})` : ""].filter(Boolean).join(GAP));
    if (next.startsWith("월")) ways.push(n === 10 ? "시" : n === 6 ? "유" : "");
    return `(?:${ways.filter(Boolean).join("|")})`;
  }).filter(Boolean).join(GAP);
  return new RegExp(`(?<![가-힣])${body}`, "g");
}

/**
 * A 낭독 line in its 「↳ 자막:」 spelling. First where the 자막 text itself is read (「184만 개」 → every 백팔십사만 개 in the line); a 자막 written
 * as whole sentences replaces the sentences most like it. One that fits nowhere changes nothing, so it never lands on another subtitle.
 */
export function subtitleSwap(line: string, subtitle: string) {
  const inPlace = (text: string, shown: string) => {
    const bare = shown.replace(/[.?!…]+$/, "").trim(), read = spokenPattern(bare), hit = read ? text.match(read) : null;
    // one syllable alone (「5」 → 오) would also match 오늘
    return read && hit?.every((h) => h.replace(/\s/g, "").length > 1) ? text.replace(read, () => bare) : text;
  };
  const placed = inPlace(line, subtitle);
  if (placed !== line) return placed;
  const said = sentences(line), shown = sentences(subtitle), close = (at: number) => likeness(said.slice(at, at + shown.length).join(" "), subtitle);
  let best = 0;
  if (shown.length >= said.length) { if (likeness(line, subtitle) >= 0.3) return subtitle; }
  else {
    for (let i = 1; i + shown.length <= said.length; i++) if (close(i) > close(best)) best = i;
    if (close(best) >= 0.3) return [...said.slice(0, best), subtitle, ...said.slice(best + shown.length)].join(" ");
  }
  // 「10잔 중 4잔」 · 「10명, 30명」: a note, not the spoken words — each number with its unit goes where it is read
  return subtitle.split(/[\s,/·]+/).reduce(inPlace, line);
}

/**
 * The script file stage_subs reads for the subtitles (it takes their letters from the script, their times from the voice): the
 * voice file with each 낭독 line followed by 「↳ 자막:」 shown that way. Null when the 원고 has none (the subtitles read the voice file).
 */
export function myinSubtitleMarkdown(manuscript: string | null, narration: string, asSaved = false) {
  const lines = scriptSource(manuscript, narration, asSaved), out: string[] = [];
  if (!lines.some((line) => subtitleText(line) !== null)) return null;
  for (const line of lines) {
    const subtitle = subtitleText(line);
    if (subtitle === null) { out.push(line); continue; }
    let k = out.length - 1;
    while (k >= 0 && !out[k].trim()) k--;
    const above = out[k]?.trim() ?? "";
    if (subtitle && above && !above.startsWith("#") && !SKIP_PREFIX.some((prefix) => above.startsWith(prefix))) out[k] = subtitleSwap(above, subtitle);
  }
  return out.join("\n").trim() + "\n";
}

/** The 원고 as the storyboard card shows it: 「↳ 자막:」 lines kept, with how to use them. */
export function myinCardMarkdown(manuscript: string | null, narration: string) {
  const lines = scriptSource(manuscript, narration);
  const note = lines.some((line) => subtitleText(line) !== null)
    ? "(「↳ 자막:」 줄은 바로 위 낭독 줄이 화면에 보이는 표기예요. 화면 글자는 이 표기로 쓰고(「27%」「X」「6주」), 문구(at · cue)는 words 철자 그대로 씁니다.)\n\n" : "";
  return note + lines.join("\n").trim() + "\n";
}

/**
 * 로건 호흡·타이밍 (2026-10-27): the copy Fish reads gets a comma after the words where 안저님 breathes mid-sentence. The render PC
 * picks them with Logan's model and sends word positions only; the 원고, speech.txt and subtitles keep the original text.
 */
export function myinBreathText(text: string, after: readonly number[] = []) {
  const picks = new Set(after);
  let k = -1;
  return text.replace(/\S+/g, (word) => { k += 1; return picks.has(k) && !word.endsWith(",") ? `${word},` : word; });
}

/** A v13 run belongs to the current 원고 only while its input key, script and spoken paragraphs (hashes) are all unchanged. */
export function myinRunMatchesScript(run: { inputKey: string; scriptMarkdownHash: string; paragraphs: { textHash: string }[]; layout?: "short" | null },
  now: { inputKey: string; markdownHash: string; spokenHashes: string[] }) {
  // A 숏폼's inputKey is the confirmed 대본 itself, which cannot change after 대본 확정. Its spoken copy is derived (how the lines are
  // joined for the voice changed on 2026-10-28) and must not stop a run made before such a change.
  if (run.layout === "short") return run.inputKey === now.inputKey;
  return run.inputKey === now.inputKey && run.scriptMarkdownHash === now.markdownHash && run.paragraphs.length === now.spokenHashes.length
    && run.paragraphs.every((p, i) => p.textHash === now.spokenHashes[i]);
}
