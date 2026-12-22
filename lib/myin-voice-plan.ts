// 음성 고치기 범위 (유쓰 요청 0dfd9a37 보완 ①, 2026-11-03): before a fix is sent, which sentences will be made again, which memos point
// at the same one (sent once, paid once), which the OS cannot place, and how many sentences stay as they are. It finds a sentence the way
// Logan's voice_fix does — by the words heard (4+ Hangul, 60% of them in one sentence), then by the time — so the plan matches the run.

export interface VoiceSentence { at: number; text: string; p?: number }
/** `p`: the paragraph a row of the 음성 확인 panel belongs to (2026-11-26) — the memo is placed inside it, not by time across the voice. */
export interface VoiceMemo { memo: string; say?: string; read?: string; video?: true; p?: number }
export interface VoiceTarget { index: number; at: number; text: string; memos: VoiceMemo[] }

const han = (text: string) => text.replace(/[^가-힣]/g, "");
const mmss = (text: string) => { const m = /^\s*(\d+):(\d+(?:\.\d+)?)/.exec(text); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const clock = (t: number) => `${String(Math.floor(t / 60)).padStart(2, "0")}:${(t % 60).toFixed(1).padStart(4, "0")}`;
/** The words heard, as voice_fix reads them: the memo without its leading time, up to a bracket or an arrow. */
export const heardOf = (memo: string) => memo.replace(/^\s*\d+:\d+(?:\.\d+)?\s*/, "").split(/[(（]|->|→/)[0];

/** How much of `heard` one stretch of `sentence` holds (the longest run of Hangul in common), 0–1. */
function cover(heard: string, sentence: string) {
  let best = 0;
  for (let i = 0; i < heard.length; i++) for (let j = heard.length; j > i + best; j--) if (sentence.includes(heard.slice(i, j))) { best = j - i; break; }
  return heard.length ? best / heard.length : 0;
}

/**
 * A video-time memo (최종 검토) is placed by the render PC, which knows how the video's time maps to the voice; here it stays as written,
 * and two at the same second are one. A sentence with two different 「읽는 글」 or 발음 is a conflict for someone to settle first.
 */
export function planVoiceFix(memos: VoiceMemo[], sentences: VoiceSentence[], whole = false) {
  // The voice check lists its sentences worst first; a memo with only a time is placed by the order they are spoken in.
  sentences = [...sentences].sort((a, b) => a.at - b.at);
  const targets = new Map<number, VoiceTarget>();
  const unplaced = new Map<string, VoiceMemo[]>();
  for (let memo of memos) {
    const heard = han(heardOf(memo.memo));
    // A row's memo looks only inside its own paragraph (a crack row 「‖ 보여 ‖」 has too few words, and its time fell on the next sentence).
    const inPara = memo.p !== undefined && !memo.video ? sentences.flatMap((sentence, i) => sentence.p === memo.p ? [i] : []) : [];
    const pool = inPara.length ? inPara : sentences.map((_, i) => i);
    let index = -1;
    if (heard.length >= 4) {
      const scores = pool.map((i) => cover(heard, han(sentences[i].text)));
      const best = scores.indexOf(Math.max(...scores, 0));
      if (best >= 0 && scores[best] >= 0.6) index = pool[best];
    }
    const at = mmss(memo.memo);
    if (index < 0 && (inPara.length || (!memo.video && at !== null && sentences.length))) { index = pool[0]; pool.forEach((i) => { if (at !== null && sentences[i].at <= at + 0.3) index = i; }); }
    if (index < 0) { const key = at === null ? memo.memo : `t${Math.round(at)}`; unplaced.set(key, [...(unplaced.get(key) ?? []), memo]); continue; }
    const target = targets.get(index) ?? { index, at: sentences[index].at, text: sentences[index].text, memos: [] };
    // The render PC finds a sentence by the words in the memo; a paragraph-bound memo carries the sentence itself, the note after it in brackets.
    if (inPara.length) memo = { ...memo, memo: `${clock(sentences[index].at)} ${sentences[index].text.replace(/[(（)）]|->|→/g, " ")} (${heardOf(memo.memo).trim() || "메모"})`.slice(0, 300) };
    target.memos.push(memo);
    targets.set(index, target);
  }
  if (whole) return planParagraphs([...targets.values()].sort((a, b) => a.at - b.at), [...unplaced.values()], sentences);
  const groups = [...[...targets.values()].sort((a, b) => a.at - b.at).map((target) => target.memos), ...unplaced.values()];
  const one = (group: VoiceMemo[], key: "say" | "read") => [...new Set(group.map((memo) => memo[key]).filter(Boolean))] as string[];
  const conflicts = groups.filter((group) => one(group, "say").length > 1 || one(group, "read").length > 1).map((group) => group.map((memo) => memo.memo));
  // One fix per sentence: its first memo (voice_fix finds the sentence from it), with the 읽는 글 and 발음 any memo of it gave.
  const fixes = groups.map((group) => {
    const [say] = one(group, "say"), [read] = one(group, "read");
    const first = { ...group[0] }; delete first.p;
    return { ...first, ...(say ? { say } : {}), ...(read ? { read } : {}) };
  });
  return { targets: [...targets.values()].sort((a, b) => a.at - b.at), unplaced: [...unplaced.values()], conflicts, fixes,
    keep: Math.max(0, sentences.length - targets.size) };
}

/**
 * 영상 QA 음성 (2026-12-22): a voice read a paragraph at a time (VOICE_LOGIC — m2 · l2 · calm · plain) is made again a paragraph at a time, and
 * only the last take is used, so memos at two sentences of one paragraph are one reading. Its 「읽는 글」 is the whole paragraph with
 * those sentences changed: the engine reads what it is given instead of the paragraph, and one sentence alone would drop the rest.
 */
function planParagraphs(sentenceTargets: VoiceTarget[], unplaced: VoiceMemo[][], sentences: VoiceSentence[]) {
  const byParagraph = new Map<number, VoiceTarget[]>();
  for (const target of sentenceTargets) { const p = sentences[target.index].p ?? -1 - target.index; byParagraph.set(p, [...(byParagraph.get(p) ?? []), target]); }
  const values = (memos: VoiceMemo[], key: "say" | "read") => [...new Set(memos.map((memo) => memo[key]).filter(Boolean))] as string[];
  const conflicts = [...sentenceTargets.map((target) => target.memos), ...unplaced].filter((memos) => values(memos, "say").length > 1 || values(memos, "read").length > 1)
    .map((memos) => memos.map((memo) => memo.memo));
  const targets: VoiceTarget[] = [], fixes: VoiceMemo[] = [];
  let kept = sentences.length;
  for (const [p, group] of byParagraph) {
    const rows = sentences.flatMap((sentence, index) => sentence.p === p || index === group[0].index ? [{ ...sentence, index }] : []);
    const memos = group.flatMap((target) => target.memos);
    const says = new Map(group.flatMap((target) => { const [say] = values(target.memos, "say"); return say ? [[target.index, say] as const] : []; }));
    const say = says.size ? rows.map((row) => says.get(row.index) ?? row.text).join(" ") : undefined;
    targets.push({ index: rows[0].index, at: rows[0].at, text: say ?? rows.map((row) => row.text).join(" "), memos });
    kept -= rows.length;
    // 발음 goes into the dictionary one a reading: a second one in the paragraph is one more reading, which then says both.
    const reads = values(memos, "read");
    const first = { ...memos[0], ...(say ? { say } : {}) }; delete first.p; delete first.read;
    fixes.push(...(reads.length ? reads.map((read) => ({ ...first, read })) : [first]));
  }
  for (const memos of unplaced) {
    const [say] = values(memos, "say"), [read] = values(memos, "read");
    const first = { ...memos[0] }; delete first.p;
    fixes.push({ ...first, ...(say ? { say } : {}), ...(read ? { read } : {}) });
  }
  return { targets, unplaced, conflicts, fixes, keep: Math.max(0, kept) };
}

export interface PauseRow { p: number; at: number; kind: string; gap: number; text: string }
export const isSpike = (row: { kind: string }) => row.kind === "음이탈";
/** Each caught paragraph once: the ones whose pitch leaps first, then the ones with the most places, then by time. */
function pausePlaces(rows: PauseRow[]): PauseRow[] {
  const paragraphs = new Map<number, PauseRow[]>();
  for (const row of rows) paragraphs.set(row.p, [...(paragraphs.get(row.p) ?? []), row]);
  const spikes = (list: PauseRow[]) => list.filter(isSpike).length;
  return [...paragraphs.values()].sort((a, b) => spikes(b) - spikes(a) || b.length - a.length || a[0].at - b[0].at).map((list) => list.find(isSpike) ?? list[0]);
}

const spoken = (text: string) => text.replace(/‖/g, " ").replace(/[(（)）]|->|→/g, " ").replace(/\s+/g, " ").trim();
/**
 * 쉼 점검 → 다시 낭독: the check's places as voice-fix memos (time + the words around it, as voice_fix finds a sentence). A voice read by
 * sentence gets one per sentence. A voice read by paragraph gets one per paragraph (pausePlaces): before 2026-12-22 a round's 20 readings
 * went to 6 paragraphs of the first five minutes, 3–5 times each, and a leap in the last sentence was never read again.
 */
export function pauseFixes(rows: PauseRow[], sentences: VoiceSentence[], whole: boolean): VoiceMemo[] {
  const memo = (row: PauseRow, text: string) => {
    const note = ` (쉼 점검: ${row.kind} ${row.gap}초)`;
    return { memo: `${Math.floor(row.at / 60)}:${(row.at % 60).toFixed(1).padStart(4, "0")} ${text.slice(0, 299 - note.length - 8)}${note}` };
  };
  if (!whole) return planVoiceFix(rows.map((row) => memo(row, row.text.replace(/‖/g, " ").replace(/\s+/g, " ").trim())), sentences).fixes;
  return pausePlaces(rows).map((row) => {
    const inside = sentences.filter((sentence) => sentence.p === row.p).sort((a, b) => a.at - b.at);
    return memo(row, spoken((inside.filter((sentence) => sentence.at <= row.at + 0.3).at(-1) ?? inside[0])?.text ?? row.text));
  });
}
