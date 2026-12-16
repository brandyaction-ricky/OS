import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { ApiError, apiErrorResponse } from "@/lib/http";
import { youtubeActor } from "@/lib/server/youtube-process";
import { finderCollected, finderHidden, finderHistory, finderPostSchema, keepFinder, markFinder, measureFinder, openFinderHistory, searchFinder } from "@/lib/server/youtube-finder";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;
const headers = { "cache-control": "private, no-store" };

/** 영상 찾기: ?view=history (검색 내역) · collected (수집한 영상) · hidden (제거한 것) · ?history=<id> reopens a saved search. */
export async function GET(request: Request) {
  try {
    const actor = await youtubeActor(request);
    const query = new URL(request.url).searchParams;
    const history = query.get("history");
    if (history) {
      if (!/^[0-9a-f-]{36}$/.test(history)) throw new ApiError(400, "FINDER_INPUT_INVALID", "검색 내역을 다시 골라 주세요.");
      return NextResponse.json(await openFinderHistory(actor, history), { headers });
    }
    const view = query.get("view");
    if (view === "history") return NextResponse.json(await finderHistory(actor), { headers });
    if (view === "collected") return NextResponse.json(await finderCollected(actor), { headers });
    if (view === "hidden") return NextResponse.json(await finderHidden(actor), { headers });
    throw new ApiError(400, "FINDER_INPUT_INVALID", "볼 목록을 골라 주세요.");
  } catch (error) { return apiErrorResponse(error); }
}

/** search (검색 · 더 보기) · measure (노출 확률 분석) · mark (영상 수집 · 영상 제거 · 채널 제거, on/off) · keep (수집한 영상의 폴더 · 메모). */
export async function POST(request: Request) {
  try {
    const actor = await youtubeActor(request);
    const input = finderPostSchema.parse(await request.json());
    if (input.action === "search") return NextResponse.json(await searchFinder(actor, input), { headers });
    if (input.action === "measure") return NextResponse.json(await measureFinder(actor, input.ids), { headers });
    if (input.action === "keep") return NextResponse.json(await keepFinder(actor, input), { headers });
    return NextResponse.json(await markFinder(actor, input), { headers });
  } catch (error) {
    if (error instanceof ZodError) return apiErrorResponse(new ApiError(400, "FINDER_INPUT_INVALID", "검색어를 써 주세요."));
    return apiErrorResponse(error);
  }
}
