import { NextResponse } from "next/server";
import { ApiError, apiErrorResponse } from "@/lib/http";
import { safeSecretMatch } from "@/lib/server/auth";
import { syncInstagramArchive } from "@/lib/server/content-archive";
import { instagramReady } from "@/lib/server/instagram-reach";

// 인스타 카드 반응 수치 (2026-12-13): once a day, the cards with no numbers yet and the 1일 · 7일 재확인. A hit call limit stops it until tomorrow.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;
export async function GET(request: Request) {
  try {
    const expected = process.env.CRON_SECRET ?? "", received = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
    if (!expected || !safeSecretMatch(received, expected)) throw new ApiError(401, "INVALID_CRON_SECRET", "예약 작업 인증에 실패했습니다.");
    if (process.env.NEXT_PUBLIC_DEMO_MODE === "true" || !instagramReady()) return NextResponse.json({ enabled: false });
    const result = await syncInstagramArchive(Date.now() + 270_000);
    console.log("archive-instagram", JSON.stringify(result)); // counts only
    return NextResponse.json({ enabled: true, ...result });
  } catch (error) { return apiErrorResponse(error); }
}
