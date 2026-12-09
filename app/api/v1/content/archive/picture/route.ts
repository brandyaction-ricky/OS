import { NextResponse } from "next/server";
import { threadsLink } from "@/lib/instagram-embed";

export const dynamic = "force-dynamic";

const NONE = () => new NextResponse(null, { status: 404, headers: { "Cache-Control": "public, max-age=600, s-maxage=3600" } });

/** 아카이브 스레드 썸네일 (대표 2026-12-09): the picture a Threads post (or account) shows when shared, found fresh and answered as a redirect.
 *  Open without sign-in because an <img> sends no token; only Threads links are read and only their own image servers are answered, and
 *  the CDN keeps each answer a day (the picture's address lasts about four). */
export async function GET(request: Request) {
  const url = new URL(request.url).searchParams.get("url") ?? "";
  if (!threadsLink(url)) return NONE();
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(6_000), headers: { "User-Agent": "Mozilla/5.0 (compatible; BrandyOS/1.0)" }, redirect: "follow" });
    if (!response.ok || !/^https:\/\/(www\.)?threads\.(com|net)\//.test(response.url)) return NONE();
    const html = (await response.text()).slice(0, 400_000);
    const found = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)/i)?.[1]?.replace(/&amp;/g, "&") ?? "";
    const host = (() => { try { return new URL(found).hostname; } catch { return ""; } })();
    if (!found.startsWith("https://") || !/(^|\.)(cdninstagram\.com|fbcdn\.net)$/.test(host)) return NONE();
    return NextResponse.redirect(found, { status: 302, headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" } });
  } catch { return NONE(); }
}
