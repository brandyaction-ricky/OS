import { ApiError } from "@/lib/http";
import type { RequestActor } from "@/lib/server/auth";
import { askPhotoSite, fromUnsplash, fromWikimedia, PHOTO_TYPES as TYPES, unsplashSource, type MyinPhotoCandidate, type UnsplashPhoto, type WikiPage } from "@/lib/myin-photo-sources";
import { screenLicenseOk } from "@/lib/screen-stock";
import { myinOurImageUpload, saveMyinOurImage } from "@/lib/server/myin-run";

// 사진 후보 찾기 (유쓰 요청 2/8 보완, 2026-11-03 · 대표: Unsplash + 위키미디어, 0원): candidates for one photo file of a v13 run from the
// two sources the storyboard rule allows. Looking costs nothing and changes nothing. [사용하기] looks the photo up again by its id (never
// an address the browser sent), keeps it as the run's image for that file with its credit, and tells Unsplash of the download.

const UA = "BrandyActionOS/1.0 (https://brandyaction-os.vercel.app)";
// thumb.wikimedia.org: where Commons serves its resized copies (2026-11: a 2400 px thumbnail of a larger original).
const IMAGE_HOSTS = new Set(["images.unsplash.com", "upload.wikimedia.org", "thumb.wikimedia.org"]);
const MAX_BYTES = 20 * 1024 * 1024;
const unsplashKey = () => process.env.UNSPLASH_ACCESS_KEY?.trim() ?? "";

// How long a busy site is asked again: a person is waiting for the screen, or a storyboard (GPT's or a staff AI's) that would be thrown away.
const SCREEN = [1_000, 2_500], STORYBOARD = [2_000, 4_000, 8_000, 16_000];

// Wikimedia asks for its searches one after another, not all of a storyboard's at once (API:Etiquette).
// ponytail: one line per server instance; two shorts made on two instances ask side by side, still within the 3 at once it allows.
let wikiTurn: Promise<unknown> = Promise.resolve();
const inTurn = (ask: () => Promise<Response>) => { const mine = wikiTurn.then(ask); wikiTurn = mine.catch(() => undefined); return mine; };

/** A site that does not answer throws (503, so a GPT job stops instead of paying for a second answer with other words); it never reads as "no photo". */
async function getJson(url: string, headers: Record<string, string>, waits = SCREEN) {
  const site = new URL(url).hostname === "api.unsplash.com" ? "Unsplash" : "위키미디어";
  const ask = () => fetch(url, { headers: { "user-agent": UA, ...headers }, signal: AbortSignal.timeout(12_000), cache: "no-store" });
  const read = await askPhotoSite(site, site === "Unsplash" ? ask : () => inTurn(ask), waits);
  if ("page" in read) return read.page;
  console.warn(`photo site: ${read.problem.short}`);
  throw new ApiError(503, "MYIN_PHOTO_SITE", read.problem.message, { site: read.problem.short });
}
const siteOf = (error: unknown, site: string) => (error instanceof ApiError ? (error.details as { site?: string } | undefined)?.site : undefined) ?? site;

const wikiQuery = (params: Record<string, string>, waits = SCREEN) => getJson(`https://commons.wikimedia.org/w/api.php?${new URLSearchParams({ action: "query", format: "json",
  prop: "imageinfo", iiprop: "url|extmetadata|mime|size", ...params })}`, {}, waits);

/** Up to six of each source for the words given; a source that fails or has no key is left out and named. */
export async function findMyinPhotoCandidates(query: string) {
  const words = query.trim().slice(0, 100);
  if (!words) throw new ApiError(400, "MYIN_PHOTO_QUERY", "찾을 말을 적어 주세요.");
  const missing: string[] = [];
  const [unsplash, wikimedia] = await Promise.all([
    unsplashKey() ? getJson(`https://api.unsplash.com/search/photos?${new URLSearchParams({ query: words, per_page: "6", orientation: "landscape", content_filter: "high" })}`,
      { authorization: `Client-ID ${unsplashKey()}`, "accept-version": "v1" })
      .then((page) => ((page.results ?? []) as UnsplashPhoto[]).map(fromUnsplash), (error) => { missing.push(siteOf(error, "Unsplash")); return []; })
      : (missing.push("Unsplash (키 연결 전)"), Promise.resolve([])),
    wikiQuery({ generator: "search", gsrsearch: `${words} filetype:bitmap`, gsrnamespace: "6", gsrlimit: "8", iiurlwidth: "640" })
      .then((page) => Object.values(((page.query as { pages?: Record<string, WikiPage> })?.pages) ?? {}).sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
        .map(fromWikimedia).filter((c): c is MyinPhotoCandidate => Boolean(c)).slice(0, 6), (error) => { missing.push(siteOf(error, "위키미디어")); return []; }),
  ]);
  return { candidates: [...unsplash, ...wikimedia], missing };
}

/**
 * 롱폼에서 나온 숏폼의 GPT 기획표 (대표 11-21): GPT cannot look photos up, so it writes search words and the OS finds the photo — the first
 * portrait Unsplash photo (its download told, as the API asks), else the first Wikimedia photo that needs only a credit line. None = null;
 * none because a site did not answer = its problem is thrown.
 */
export async function myinPhotoForQuery(query: string): Promise<{ url: string; source: string; license: string } | null> {
  const words = query.trim().slice(0, 100);
  if (!words) return null;
  let closed: unknown;
  const photo = await myinUnsplashPhoto(words, "portrait").catch((error) => { closed = error; return null; });
  if (photo) return photo;
  const page = await wikiQuery({ generator: "search", gsrsearch: `${words} filetype:bitmap`, gsrnamespace: "6", gsrlimit: "6", iiurlwidth: "2400" }, STORYBOARD).catch((error) => { closed ??= error; return null; });
  const pages = Object.values(((page?.query as { pages?: Record<string, WikiPage> })?.pages) ?? {}).sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  for (const found of pages) {
    const candidate = fromWikimedia(found), info = found.imageinfo?.[0];
    if (candidate && info && !candidate.check) return { url: info.thumburl ?? info.url, source: `위키미디어 공용 · ${candidate.author}`, license: candidate.license };
  }
  if (closed) throw closed;
  return null;
}

/** The first Unsplash photo for the words. 「익숙한 화면」 stops here: a Commons search by words brings pictures that only share a word (a steam
 *  carriage for shoes, 2026-12-23), so its AI names the Commons file itself (below) or tries other words. */
export async function myinUnsplashPhoto(words: string, orientation: "portrait" | "landscape"): Promise<{ url: string; source: string; license: string } | null> {
  if (!unsplashKey()) return null;
  const auth = { authorization: `Client-ID ${unsplashKey()}`, "accept-version": "v1" };
  const page = await getJson(`https://api.unsplash.com/search/photos?${new URLSearchParams({ query: words, per_page: "1", orientation, content_filter: "high" })}`, auth, STORYBOARD);
  const photo = (page.results as UnsplashPhoto[] | undefined)?.[0];
  if (!photo) return null;
  await getJson(photo.links.download_location, auth).catch(() => undefined);
  return { url: `${photo.urls.raw}&w=2400&fm=jpg&q=85`, source: unsplashSource(photo), license: "Unsplash 라이선스" };
}

/** 「익숙한 화면」 (2026-12-23): the exact picture of a person or thing, by the Commons file name the AI found — its maker and licence are read
 *  here, never taken from the AI. A sentence = why it cannot be used. */
export async function myinCommonsPhoto(title: string): Promise<{ url: string; source: string; license: string } | string> {
  const page = await wikiQuery({ titles: `File:${title.replace(/^\s*(file|파일):/i, "").trim()}` }, STORYBOARD);
  const found = Object.values(((page.query as { pages?: Record<string, WikiPage> })?.pages) ?? {})[0], photo = found ? fromWikimedia(found) : null;
  if (!photo) return `위키미디어 공용에 「${title}」 사진이 없어요`;
  if (!screenLicenseOk(photo.license)) return `「${title}」의 사용 조건(${photo.license})으로는 쓸 수 없어요`;
  return { url: photo.page, source: photo.author.slice(0, 60), license: photo.license };
}

/** The chosen candidate, looked up again by id: the address to fetch (2400 px wide) and its credit line. */
async function resolve(provider: "unsplash" | "wikimedia", id: string) {
  if (provider === "unsplash") {
    if (!unsplashKey()) throw new ApiError(409, "MYIN_PHOTO_SOURCE_OFF", "Unsplash 키가 아직 연결되지 않았어요.");
    const auth = { authorization: `Client-ID ${unsplashKey()}`, "accept-version": "v1" };
    const photo = await getJson(`https://api.unsplash.com/photos/${encodeURIComponent(id)}`, auth) as unknown as UnsplashPhoto;
    // Unsplash API terms: tell them of each download (their counter only; the photo itself comes from urls.raw).
    await getJson(photo.links.download_location, auth).catch(() => undefined);
    return { url: `${photo.urls.raw}&w=2400&fm=jpg&q=85`, credit: { source: unsplashSource(photo), license: "Unsplash 라이선스", url: fromUnsplash(photo).page } };
  }
  const page = await wikiQuery({ titles: id, iiurlwidth: "2400" });
  const found = Object.values(((page.query as { pages?: Record<string, WikiPage> })?.pages) ?? {})[0];
  const candidate = found ? fromWikimedia(found) : null;
  const info = found?.imageinfo?.[0];
  if (!candidate || !info) throw new ApiError(404, "MYIN_PHOTO_NOT_FOUND", "그 사진을 다시 찾지 못했어요.");
  return { url: info.thumburl ?? info.url, credit: { source: `위키미디어 공용 · ${candidate.author}`, license: candidate.license, url: candidate.page } };
}

/** [사용하기]: the photo becomes this run's image for `file` (as an uploaded 우리 이미지 would, with its credit kept). */
export async function applyMyinPhotoCandidate(actor: RequestActor, runId: string, file: string, provider: "unsplash" | "wikimedia", id: string) {
  const { bytes, type, credit } = await downloadPhotoCandidate(provider, id);
  const { path, uploadUrl } = await myinOurImageUpload(actor, runId, file, type);
  const put = await fetch(uploadUrl, { method: "PUT", headers: { "content-type": type, "x-upsert": "true" }, body: bytes });
  if (!put.ok) throw new ApiError(502, "MYIN_PHOTO_UPLOAD", "사진을 OS에 넣지 못했어요. 다시 해 주세요.");
  return saveMyinOurImage(actor, runId, file, path, credit);
}

export async function downloadPhotoCandidate(provider: "unsplash" | "wikimedia", id: string) {
  const { url, credit } = await resolve(provider, id);
  if (new URL(url).protocol !== "https:" || !IMAGE_HOSTS.has(new URL(url).hostname)) throw new ApiError(400, "MYIN_PHOTO_SOURCE", "Unsplash · 위키미디어 사진만 쓸 수 있어요.");
  const response = await fetch(url, { redirect: "error", headers: { "user-agent": UA }, signal: AbortSignal.timeout(30_000) });
  const type = (response.headers.get("content-type") ?? "").split(";")[0].trim();
  if (!response.ok || !TYPES.has(type)) throw new ApiError(502, "MYIN_PHOTO_DOWNLOAD", "사진을 받지 못했어요. 다른 후보를 골라 주세요.");
  if (Number(response.headers.get("content-length")) > MAX_BYTES) throw new ApiError(400, "MYIN_OUR_IMAGE_SIZE", "20MB 이하의 사진을 골라 주세요.");
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > MAX_BYTES) throw new ApiError(400, "MYIN_OUR_IMAGE_SIZE", "20MB가 넘는 사진이에요. 다른 후보를 골라 주세요.");
  return { bytes, type, credit };
}
