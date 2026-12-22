// 원고 말투 기계 검사 (대표 요청 2026-12-15): the words the 원고 canon forbids, found in the 낭독 lines before 「다음: 제작」 and the voice.
// The list lives in one OS document (STYLE_RULES_TITLE), not here, so it grows with the canon. Each rule is one line under its 「## 규칙」:
//   - 규칙 이름: 찾는 꼴 | 찾는 꼴 | …
// A 찾는 꼴 is plain words (inside 「」 when a space at its end counts) or a pattern between slashes (`/그림(?!자)/`). A name with
// 「N번 이상」 counts the whole script: its lines are caught only when it appears N times or more. Passing does not make a good 원고.
import { plainLine } from "./myin-script.ts";

export const STYLE_RULES_TITLE = "원고 말투 기계 검사 규칙";

export interface StyleRule { name: string; patterns: RegExp[]; atLeast?: number }
/** One 낭독 line and every rule it breaks. */
export interface StyleHit { line: string; rules: string[]; found: string[] }
/** A line the owner kept as it is (a quote, a name): it is not caught again while it reads the same. */
export interface StyleKeep { line: string; by: string; at: string }

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The rules of the document; lines that are not rules, and patterns that do not compile, are left out. */
export function parseStyleRules(md: string): StyleRule[] {
  const rules: StyleRule[] = [];
  const lines = md.replace(/\r/g, "").split("\n");
  // Only the section headed 「## 규칙」 when there is one, so the document's own how-to lines are never read as rules.
  const head = lines.findIndex((line) => /^##\s*규칙\s*$/.test(line));
  const end = head < 0 ? lines.length : lines.findIndex((line, i) => i > head && /^#{1,2}\s/.test(line));
  for (const raw of head < 0 ? lines : lines.slice(head + 1, end < 0 ? undefined : end)) {
    const m = /^\s*[-*]\s+([^:：|]{1,60})[:：]\s*(.+)$/.exec(raw);
    if (!m) continue;
    const patterns: RegExp[] = [];
    // A pattern inside `…` is kept as written: the OS rich editor escapes [ ] | * _ outside code, which would break a regex.
    for (const token of m[2].split(/\s+\|\s+/).map((t) => t.trim().replace(/^`(.+)`$/, "$1"))) {
      const slash = /^\/(.+)\/$/.exec(token), word = /^「(.+)」$/.exec(token)?.[1] ?? token;
      try { if (slash || word) patterns.push(new RegExp(slash ? slash[1] : escape(word), "gu")); } catch { /* skipped; the rule's other patterns still count */ }
    }
    const name = m[1].trim(), atLeast = /(\d+)\s*번\s*이상/.exec(name);
    if (patterns.length) rules.push({ name, patterns, ...(atLeast ? { atLeast: Number(atLeast[1]) } : {}) });
  }
  return rules;
}

/** Every 낭독 line a rule catches, in script order, but the lines the owner kept. */
export function checkScriptStyle(spoken: string[], rules: StyleRule[], keeps: Pick<StyleKeep, "line">[] = []): StyleHit[] {
  const kept = new Set(keeps.map((k) => plainLine(k.line)));   // kept before 2026-12-22 with the editor's escapes in it
  const byLine = new Map<number, StyleHit>();
  for (const rule of rules) {
    const found = spoken.map((line) => rule.patterns.flatMap((p) => [...line.matchAll(p)].map((m) => m[0])));
    if (rule.atLeast && found.flat().length < rule.atLeast) continue;
    found.forEach((words, i) => {
      if (!words.length || kept.has(spoken[i])) return;
      const hit = byLine.get(i) ?? { line: spoken[i], rules: [], found: [] };
      hit.rules.push(rule.name);
      for (const w of words) if (!hit.found.includes(w)) hit.found.push(w);
      byLine.set(i, hit);
    });
  }
  return [...byLine.entries()].sort((a, b) => a[0] - b[0]).map(([, hit]) => hit);
}

export const styleHitText = (hit: StyleHit) => `「${hit.line.length > 60 ? `${hit.line.slice(0, 60)}…` : hit.line}」 — ${hit.rules.join(", ")} (${hit.found.join(" · ")})`;
