// 사진 후보 (유쓰 요청 2/8 보완, 2026-11-03): one Unsplash or 위키미디어 search result as the 사진 칸 shows it — the source's own thumbnail
// (its API terms ask for hotlinking), the author and the license, and whether someone must check the license before using it.

export interface MyinPhotoCandidate {
  provider: "unsplash" | "wikimedia"; id: string; thumb: string; width: number; height: number;
  author: string; authorPage: string | null; page: string; license: string;
  /** The license asks for more than a credit line (share-alike, or none given): someone checks before using it. */
  check: boolean;
}

export const PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const REF = "utm_source=brandyaction_os&utm_medium=referral";   // Unsplash attribution links (API guidelines)
const withRef = (url: string) => `${url}${url.includes("?") ? "&" : "?"}${REF}`;
/** The credit line Unsplash asks for (API guidelines · attribution): the photographer, linked to their profile, and Unsplash. */
export const unsplashSource = (p: Pick<UnsplashPhoto, "user">) => `Photo by ${p.user.name.slice(0, 40)} (${withRef(p.user.links.html)}) on Unsplash`;
const strip = (html: string) => html.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();

export type UnsplashPhoto = { id: string; width: number; height: number; urls: { small: string; raw: string }; links: { html: string; download_location: string };
  user: { name: string; links: { html: string } } };
export const fromUnsplash = (p: UnsplashPhoto): MyinPhotoCandidate => ({ provider: "unsplash", id: p.id, thumb: p.urls.small, width: p.width, height: p.height,
  author: p.user.name, authorPage: withRef(p.user.links.html), page: withRef(p.links.html), license: "Unsplash 라이선스", check: false });

export type WikiPage = { title: string; index?: number; imageinfo?: { thumburl?: string; url: string; descriptionurl: string; mime: string; width: number; height: number;
  extmetadata?: Record<string, { value?: string }> }[] };
export function fromWikimedia(page: WikiPage): MyinPhotoCandidate | null {
  const info = page.imageinfo?.[0];
  if (!info || !PHOTO_TYPES.has(info.mime)) return null;
  const meta = info.extmetadata ?? {};
  const license = strip(meta.LicenseShortName?.value ?? "") || "사용 조건 확인 필요";
  return { provider: "wikimedia", id: page.title, thumb: info.thumburl ?? info.url, width: info.width, height: info.height,
    author: strip(meta.Artist?.value ?? "") || "작가 표기 확인 필요", authorPage: null, page: info.descriptionurl, license,
    check: !/^(cc0|public domain|pd\b|cc by \d|cc-by-\d|cc by$)/i.test(license) };
}

export type PhotoCredit = { source: string; license: string; url: string };

/** Why a photo site gave no answer: `short` names it in 「이번에 못 본 곳」, `message` is what a stopped job says. */
export type PhotoSiteProblem = { busy: boolean; after?: number; short: string; message: string };

/** One answer of a photo site, read. Unsplash says its hourly limit is used up with 403 and its own limit in a header; Wikimedia answers a busy
 *  search with HTTP 200 and an `error` (2026-12-25: 6 of 12 searches), and too many in one minute with 429 and the seconds to wait (`after`).
 *  All were once read as 「사진 없음」 and staff were told to change words. */
export function readPhotoSite(site: string, status: number, headers: { get(name: string): string | null } | undefined, text: string): { page: Record<string, unknown> } | { problem: PhotoSiteProblem } {
  let page: Record<string, unknown> | null = null;
  try { const read: unknown = JSON.parse(text); if (read && typeof read === "object") page = read as Record<string, unknown>; } catch { /* a plain sentence, as Unsplash's limit answer */ }
  const code = String((page?.error as { code?: unknown } | undefined)?.code ?? "");
  if (status >= 200 && status < 300 && page && !code) return { page };
  if (site === "Unsplash" && (status === 429 || (status === 403 && /rate limit/i.test(text)))) {
    const limit = headers?.get("x-ratelimit-limit");
    const used = `1시간 한도${limit ? ` ${limit}번을` : "를"} 다 썼어요`;
    return { problem: { busy: false, short: `${site} (${used})`, message: `사진 사이트 ${site}의 ${used}. 검색어 문제가 아니에요. 1시간 뒤에 다시 해 주세요.` } };
  }
  if (!status || status === 429 || status >= 500 || /too-busy|ratelimited|maxlag/.test(code))
    return { problem: { busy: true, after: (Number(headers?.get("retry-after")) || 0) * 1000, short: `${site} (지금 붐벼요)`, message: `사진 사이트 ${site}가 지금 붐벼요. 검색어 문제가 아니에요. 5분 뒤에 다시 해 주세요.` } };
  return { problem: { busy: false, short: `${site} (오류 ${code || status})`, message: `사진 사이트 ${site}에서 사진을 받지 못했어요 (${code || status}). 검색어 문제가 아니에요.` } };
}

/** Asks again after each wait (ms) while the site is busy — or after the time the site names, unless that is far longer than this asker waits
 *  (four times its longest wait: a screen 10 s, a storyboard 64 s). A used-up limit is not asked again: it opens only with the next hour. */
export async function askPhotoSite(site: string, ask: () => Promise<Response>, waits: number[], sleep = (ms: number) => new Promise<void>((done) => { setTimeout(done, ms); })) {
  for (let tries = 0; ; tries++) {
    const response = await ask().catch(() => null);
    const read = readPhotoSite(site, response?.status ?? 0, response?.headers, await response?.text().catch(() => "") ?? "");
    if ("page" in read || !read.problem.busy || tries >= waits.length) return read;
    const after = read.problem.after ?? 0;
    if (after > Math.max(...waits) * 4) return read;
    await sleep(Math.max(after, waits[tries] * (0.7 + Math.random() * 0.6)));
  }
}
