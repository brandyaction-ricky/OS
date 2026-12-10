// No server imports: the archive screen (a client component) reads this.
/** Instagram answers a server nothing (login wall), but its own embed page shows the post's cover or the account's grid in the viewer's
 *  browser (대표 2026-12-08 「링크만 넣어도 썸네일처럼」): the address of that page for a post · reel or a profile link, else null. */
export function instagramEmbed(url: string): { src: string; kind: "post" | "profile" } | null {
  try {
    const { hostname, pathname } = new URL(url);
    if (!/(^|\.)instagram\.com$/.test(hostname)) return null;
    const [first = "", second = ""] = pathname.split("/").filter(Boolean);
    if (/^(p|reel|reels|tv)$/.test(first)) return /^[\w-]{5,40}$/.test(second) ? { src: `https://www.instagram.com/${first === "reels" ? "reel" : first}/${second}/embed/`, kind: "post" } : null;
    if (/^(stories|explore|accounts|direct|share)$/.test(first) || !/^[\w.]{1,30}$/.test(first)) return null;
    return { src: `https://www.instagram.com/${first}/embed/`, kind: "profile" };
  } catch { return null; }
}

/** A Threads post, share or account link (threads.com · threads.net). Threads' own embed does not show inside our page, but its page tells a
 *  server the post's picture (or the account's photo): the archive asks our picture address, which finds that picture fresh each time
 *  (the picture's own address expires in days, so it is never stored). */
export function threadsLink(url: string) {
  try {
    const { protocol, hostname, pathname } = new URL(url);
    return protocol === "https:" && /^(www\.)?threads\.(com|net)$/.test(hostname) && /^\/(share\/[\w-]{5,40}|@[\w.]{1,30}(\/post\/[\w-]{5,40})?)\/?$/.test(pathname);
  } catch { return false; }
}
export const threadsPicture = (url: string) => threadsLink(url) ? `/api/v1/content/archive/picture?${new URLSearchParams({ url })}` : null;
