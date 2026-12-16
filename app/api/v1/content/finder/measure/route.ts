import { NextResponse } from "next/server";
import { ApiError, apiErrorResponse } from "@/lib/http";
import { safeSecretMatch } from "@/lib/server/auth";
import { measureDueVideos } from "@/lib/server/youtube-finder";
import { refreshOurChannels, storeHot } from "@/lib/server/youtube-finder-channels";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Hourly: count again the 영상 찾기 videos that are due (노출 확률's counts), store the day's 핫 비디오 once (KST day, each country) and read our channels' uploads again (멈춤). */
export async function GET(request: Request) {
  try {
    const expected = process.env.CRON_SECRET ?? "";
    const received = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
    if (!expected || !safeSecretMatch(received, expected)) throw new ApiError(401, "INVALID_CRON_SECRET", "예약 작업 인증에 실패했습니다.");
    const result = await measureDueVideos();
    // One country failing (quota, an empty chart) must not stop the others or the counts above.
    const hot = (await Promise.all((["KR", "US", "JP"] as const).map(country => storeHot(null, country).then(() => country, () => null)))).filter(Boolean);
    const ours = await refreshOurChannels().catch(() => []);
    console.info(JSON.stringify({ event: "youtube_finder_measured", ...result, hot, ours: ours.length }));
    return NextResponse.json({ ok: true, ...result, hot, ours: ours.length });
  } catch (error) { return apiErrorResponse(error); }
}
