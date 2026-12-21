// 마이인 v13 (Logan's concept 3, owner decision 2026-10-19): the render PC runs Logan's stage_voice.py unchanged, so the OS
// must hand Fish exactly the paragraphs his clean_script() speaks. This is that function, line for line, plus the step
// that turns an OS manuscript (원고 공정 정본 §8) into the script file his pipeline reads.

// Logan's SKIP_PREFIX in stage_voice.py.
const SKIP_PREFIX = ["[확인]", "[추론]", "[추측]", "구조 구분", "제목:", "썸네일", "# ", "https://", "[",
  "↳"];  // + 「↳ 자막:」 lines, which the OS also takes out of the file his clean_script reads (myinScriptMarkdown)

/** A non-title line clean_script() would speak. */
export const myinSpokenLine = (s: string) => Boolean(s) && !s.startsWith("#") && !SKIP_PREFIX.some((prefix) => s.startsWith(prefix));

/** clean_script(): every non-empty line is a paragraph; "## " titles are sections (not spoken); a 출처 section ends the script. */
export function myinCleanScript(md: string) {
  const paras: string[] = []; const sections: string[] = []; let inSource = false;
  for (const raw of md.replace(/\r/g, "").split("\n")) {
    const s = raw.trim();
    if (!s) continue;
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

const scriptSource = (manuscript: string | null, narration: string) =>
  (manuscript?.trim() ? manuscript : narration.split(/\n\s*\n/).map((p) => p.replace(/\s*\n\s*/g, " ").trim()).filter(Boolean).join("\n\n"))
    .replace(/\r/g, "").split("\n").filter((line) => !line.trim().startsWith("<!--"));

// 「↳ 자막: …」 (관점형 정본 v0.4 · 대표 2026-12-14): written under a 낭독 line whose screen spelling differs — the voice reads
// 「스물일곱 퍼센트」, subtitles and screen text show 「27%」. Never read aloud.
const SUBTITLE_LINE = /^↳\s*자막\s*[:：]\s*/;
const subtitleText = (line: string) => SUBTITLE_LINE.test(line.trim()) ? line.trim().replace(SUBTITLE_LINE, "").trim() : null;

/**
 * The script file for Logan's pipeline: the §8 manuscript without its HTML comment head lines (his clean_script would speak
 * them) and without 「↳ 자막:」 lines. A script with no manuscript (hand-pasted narration) is its paragraphs, one per line.
 */
export function myinScriptMarkdown(manuscript: string | null, narration: string) {
  // Every 「↳ …:」 line (자막, 화면) is a note under a 낭독 line, never read aloud.
  return scriptSource(manuscript, narration).filter((line) => !line.trim().startsWith("↳")).join("\n").trim() + "\n";
}

const sentences = (text: string) => text.trim().split(/(?<=[.?!]["'”’)]*)\s+/).filter(Boolean);
const bigrams = (text: string) => { const s = text.replace(/[^0-9A-Za-z가-힣]/g, ""); return new Set([...s].slice(1).map((c, i) => s[i] + c)); };
const likeness = (a: string, b: string) => { const x = bigrams(a), y = bigrams(b); return [...x].filter((g) => y.has(g)).length * 2 / Math.max(x.size + y.size, 1); };

/** A 낭독 line with its 「↳ 자막:」 text: all of it, or — when the 자막 gives fewer sentences — the run of sentences most like it. */
export function subtitleSwap(line: string, subtitle: string) {
  const said = sentences(line), shown = sentences(subtitle);
  if (shown.length >= said.length) return subtitle;
  let best = 0;
  for (let i = 1; i + shown.length <= said.length; i++)
    if (likeness(said.slice(i, i + shown.length).join(" "), subtitle) > likeness(said.slice(best, best + shown.length).join(" "), subtitle)) best = i;
  return [...said.slice(0, best), subtitle, ...said.slice(best + shown.length)].join(" ");
}

/**
 * The script file stage_subs reads for the subtitles (it takes their letters from the script, their times from the voice): the
 * voice file with each 낭독 line followed by 「↳ 자막:」 shown that way. Null when the 원고 has none (the subtitles read the voice file).
 */
export function myinSubtitleMarkdown(manuscript: string | null, narration: string) {
  const lines = scriptSource(manuscript, narration), out: string[] = [];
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
