// B-roll 클립 창고의 판단 (「B-roll 에세이형 정본」 §2): what keeps a clip off screen, the line the search reads, and the order the search
// gives. Kept free of server imports so the tests read it directly.
export const BROLL_PEOPLE = ["없음", "뒷모습", "손·몸 일부", "옆모습", "얼굴 정면"] as const;
export interface BrollTags { summary: string; place: string; action: string; time: string; mood: string; people: typeof BROLL_PEOPLE[number];
  otherFaces: boolean; sign: boolean; plate: boolean; screen: boolean; shaky: boolean; graphic?: boolean }

/** What the canon keeps off screen, as the 빼 둔 이유 the screen shows (empty = usable). A side view is fine (대표 2026-11-29); slides, screen
 * recordings and other non-camera pictures are not B-roll (대표 2026-11-29: 「슬라이드는 빼자」). */
export function brollExcludeReason(t: BrollTags) {
  return [t.people === "얼굴 정면" && "얼굴 정면", t.otherFaces && "다른 사람 얼굴", t.sign && "간판 · 상호", t.plate && "번호판", t.screen && "읽히는 화면 글자",
    t.graphic && "실사 아님(슬라이드 · 화면)"]
    .filter(Boolean).join(" · ");
}
/** The one line the search reads: the AI's sentence, then the tags. */
export const brollTagText = (t: BrollTags) => [t.summary, t.place, t.action, t.time, t.mood, t.people, t.shaky ? "흔들림" : ""].filter(Boolean).join(" · ").slice(0, 600);

export interface BrollRow { id: string; tag_text: string; used: { runId: string; at: string }[]; width: number; height: number; start_s: number; end_s: number }

/**
 * Clips for words like 「밤 물가 걷는 뒷모습」: the more words a clip's tags hold, the higher; landscape before portrait; a clip used in
 * one of the last three videos (by `used`) after every other. `skip` drops clips already on this storyboard.
 */
export function rankBrollClips(rows: BrollRow[], query: string, opts: { limit?: number; skip?: string[] } = {}) {
  const words = query.split(/[\s,·/]+/).map((w) => w.trim()).filter((w) => w.length >= 1);
  const recent = [...new Map(rows.flatMap((r) => r.used).sort((a, b) => b.at.localeCompare(a.at)).map((u) => [u.runId, u.at])).keys()].slice(0, 3);
  const skip = new Set(opts.skip ?? []);
  return rows.filter((r) => !skip.has(r.id)).map((r) => {
    const hits = words.filter((w) => r.tag_text.includes(w)).length;
    const stale = r.used.some((u) => recent.includes(u.runId));
    return { r, hits, score: hits * 10 + (r.width >= r.height ? 2 : 0) - (stale ? 100 : 0) };
  }).filter((x) => x.hits > 0 || !words.length).sort((a, b) => b.score - a.score || a.r.id.localeCompare(b.r.id)).slice(0, opts.limit ?? 12)
    .map(({ r }) => ({ id: r.id, scene: r.tag_text, seconds: Math.round((Number(r.end_s) - Number(r.start_s)) * 10) / 10, portrait: r.height > r.width,
      recent: r.used.some((u) => recent.includes(u.runId)) }));
}
