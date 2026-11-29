import { NextResponse } from "next/server";
import { ApiError, apiErrorResponse } from "@/lib/http";
import { authenticateRequest, safeSecretMatch } from "@/lib/server/auth";
import { readContentAutomationSettings } from "@/lib/server/content-automation-settings";
import { syncChannelDaily } from "@/lib/server/youtube-channel-daily";

// 채널 하루 기록 (2026-11-29): just after midnight KST, one record per channel in the 유튜브 채널 등록부 document.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: Request) {
  try {
    const expected = process.env.CRON_SECRET ?? "", received = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
    if (!expected || !safeSecretMatch(received, expected)) throw new ApiError(401, "INVALID_CRON_SECRET", "예약 작업 인증에 실패했습니다.");
    if (process.env.NEXT_PUBLIC_DEMO_MODE === "true") return NextResponse.json({ enabled: false });
    const { settings } = await readContentAutomationSettings();
    if (!settings.autoCollect || !settings.enabledChannels.includes("youtube")) return NextResponse.json({ enabled: true, skipped: "자동 수집이 꺼져 있습니다." });
    return NextResponse.json({ enabled: true, ...await syncChannelDaily(new Date()) });
  } catch (error) { return apiErrorResponse(error); }
}

export async function POST(request: Request) {
  try {
    const actor = await authenticateRequest(request);
    if (actor.role !== "admin") throw new ApiError(403, "ADMIN_REQUIRED", "관리자만 채널 하루 기록을 실행할 수 있습니다.");
    return NextResponse.json(await syncChannelDaily(new Date()));
  } catch (error) { return apiErrorResponse(error); }
}
