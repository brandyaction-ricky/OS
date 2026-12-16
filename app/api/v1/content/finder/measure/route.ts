import { NextResponse } from "next/server";
import { ApiError, apiErrorResponse } from "@/lib/http";
import { safeSecretMatch } from "@/lib/server/auth";
import { measureDueVideos } from "@/lib/server/youtube-finder";
import { refreshTrackedChannels, storeHot } from "@/lib/server/youtube-finder-channels";
import { describeThumbs } from "@/lib/server/youtube-finder-thumbs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Hourly: count again the 영상 찾기 videos that are due (노출 확률's counts), store the day's 핫 비디오 once (KST day, each country), read our and the
 * team's channels' uploads again (멈춤 · 최근 48시간) and describe new thumbnails (비슷한 썸네일). */
export async function GET(request: Request) {
  try {
    const expected = process.env.CRON_SECRET ?? "";
    const received = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
    if (!expected || !safeSecretMatch(received, expected)) throw new ApiError(401, "INVALID_CRON_SECRET", "예약 작업 인증에 실패했습니다.");
    const result = await measureDueVideos();
    // One country failing (quota, an empty chart) must not stop the others or the counts above.
    const hot = (await Promise.all((["KR", "US", "JP"] as const).map(country => storeHot(null, country).then(() => country, () => null)))).filter(Boolean);
    const tracked = await refreshTrackedChannels().catch(() => []);
    const thumbs = await describeThumbs().catch(() => 0);
    console.info(JSON.stringify({ event: "youtube_finder_measured", ...result, hot, tracked: tracked.length, thumbs }));
    return NextResponse.json({ ok: true, ...result, hot, tracked: tracked.length, thumbs });
  } catch (error) { return apiErrorResponse(error); }
}
