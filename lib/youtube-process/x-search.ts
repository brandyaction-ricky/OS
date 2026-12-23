// 주제 찾기 › X 글 (직원 요청 2026-12-14, 대표: API 없이 X에서 검색만): OS builds the search address and opens it in the staff
// member's own browser, where they are signed in to X. No X login or X API key lives in the OS; a pasted post's words come from X's public
// embed answer (xPostFacts, 직원 요청 2026-12-23), and its 조회수 · 좋아요 · 북마크 are not in there.
export const X_BUNDLES: { name: string; ko: string[]; en: string[] }[] = [
  { name: "일·직업", ko: ["직업", "직장", "일잘러"], en: ["job", "work"] },
  { name: "커리어", ko: ["커리어", "이직", "퇴사"], en: ["career", "\"quit my job\""] },
  { name: "돈", ko: ["돈", "부업", "월급"], en: ["money", "\"side hustle\"", "income"] },
  { name: "AI", ko: ["AI", "인공지능", "챗GPT"], en: ["AI", "ChatGPT", "Claude"] },
];
export type XLang = "all" | "ko" | "en";
export const bundleWords = (bundle: (typeof X_BUNDLES)[number], lang: XLang) =>
  [...new Set(lang === "ko" || !bundle.en.length ? bundle.ko : lang === "en" ? bundle.en : [...bundle.ko, ...bundle.en])].join(" OR ");
/** 영상 QA 7/7: a channel other than the 기본 채널 gets its buttons from its own 분류 (채널 설정 › 주제 찾기 분류), not 일 · 직업 · 커리어 · 돈 · AI. */
export const channelBundles = (categories: readonly (readonly [string, string, readonly string[]])[]) =>
  categories.map(([, label, phrases]) => ({ name: label, ko: [...new Set([...label.split("·").map(word => word.trim()), ...phrases])].filter(Boolean).slice(0, 4).map(word => word.includes(" ") ? `"${word}"` : word), en: [] as string[] }));

/** X's own search operators: min_faves (좋아요 하한), since (기간), lang; f=top 인기순 · f=live 최신순. */
export function xSearchUrl(input: { words: string; days: number; minLikes: number; lang: XLang; sort: "top" | "live"; today?: Date }) {
  const since = new Date((input.today ?? new Date()).getTime() - input.days * 86_400_000).toISOString().slice(0, 10);
  const words = input.words.trim();
  const q = [words.includes(" OR ") ? `(${words})` : words, input.minLikes > 0 ? `min_faves:${input.minLikes}` : "", `since:${since}`, input.lang === "all" ? "" : `lang:${input.lang}`]
    .filter(Boolean).join(" ");
  return `https://x.com/search?q=${encodeURIComponent(q)}&src=typed_query&f=${input.sort}`;
}

/** A pasted X post address (x.com or twitter.com …/status/123), cleaned to https://x.com/<user>/status/<id>; null when it is not one. */
export function xPostUrl(text: string) {
  const found = text.trim().match(/^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})\/status\/(\d{5,25})/);
  return found ? { url: `https://x.com/${found[1]}/status/${found[2]}`, author: `@${found[1]}`, id: found[2] } : null;
}

/** 글 첫머리 채우기 (직원 요청 2026-12-23): what X's public embed answer (publish.x.com/oembed, no key and no login) says about one post.
 *  It gives the words and their language only; the day comes from the post number itself, which carries the time it was made. */
export function xPostFacts(html: string, id: string) {
  const p = html.match(/<p\b([^>]*)>([\s\S]*?)<\/p>/i);
  const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " " };
  const text = (p?.[2] ?? "").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")
    .replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (all, dec, hex, name) => dec || hex ? String.fromCodePoint(Math.min(0x10ffff, parseInt(dec || hex, dec ? 10 : 16))) : named[name.toLowerCase()] ?? all)
    .replace(/(?:https?:\/\/t\.co\/|pic\.(?:twitter|x)\.com\/)\w+/g, "").replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{2,}/g, "\n").trim();
  // Numbers before November 2010 (1, 2, 3 …) carry no time.
  const made = Math.floor(Number(id) / 2 ** 22), day = made > 0 ? new Date(made + 1_288_834_974_657 + 9 * 3_600_000).toISOString().slice(0, 10) : "";
  return { text, lang: p?.[1].match(/\blang="([a-z-]{2,8})"/i)?.[1].toLowerCase() ?? "", date: day };
}
/** Mostly Hangul: kept as written. X's own language mark is wrong on short posts, so the letters decide. */
export const isKorean = (text: string) => { const letters = text.match(/\p{L}/gu) ?? []; return !letters.length || letters.filter(letter => /[가-힣]/.test(letter)).length * 3 >= letters.length; };
/** One line of at most `most` letters, cut after a sentence where there is one. */
export function headOf(text: string, most = 200) {
  const line = text.replace(/\s+/g, " ").trim();
  if (line.length <= most) return line;
  const cut = line.slice(0, most - 1), end = Math.max(...[". ", "? ", "! ", "。", "？", "！"].map(mark => cut.lastIndexOf(mark)));
  return end > most / 2 ? cut.slice(0, end + 1).trim() : `${cut.trim()}…`;
}
