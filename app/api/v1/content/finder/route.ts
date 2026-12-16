import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { ApiError, apiErrorResponse } from "@/lib/http";
import { youtubeActor } from "@/lib/server/youtube-process";
import { analyzeChannel, hotVideos, searchChannels, videoComments, watchedChannels } from "@/lib/server/youtube-finder-channels";
import { finderCollected, finderHidden, finderHistory, finderPostSchema, keepFinder, markFinder, measureFinder, openFinderHistory, searchFinder } from "@/lib/server/youtube-finder";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;
const headers = { "cache-control": "private, no-store" };

/**
 * 영상 찾기: ?view=history (검색 내역) · collected (수집한 영상) · hidden (제거한 것) · watched (채널 분석에 추가한 채널) · hot (핫 비디오, &country &date) ·
 * ?history=<id> reopens a saved search · ?channel=<id> 채널 분석 · ?comments=<video id> 댓글 모으기.
 */
export async function GET(request: Request) {
  try {
    const actor = await youtubeActor(request);
    const query = new URL(request.url).searchParams;
    const history = query.get("history");
    if (history) {
      if (!/^[0-9a-f-]{36}$/.test(history)) throw new ApiError(400, "FINDER_INPUT_INVALID", "검색 내역을 다시 골라 주세요.");
      return NextResponse.json(await openFinderHistory(actor, history), { headers });
    }
    const channel = query.get("channel"), comments = query.get("comments");
    if (channel) {
      if (!/^UC[\w-]{22}$/.test(channel)) throw new ApiError(400, "FINDER_INPUT_INVALID", "채널을 다시 골라 주세요.");
      return NextResponse.json(await analyzeChannel(actor, channel), { headers });
    }
    if (comments) {
      if (!/^[\w-]{11}$/.test(comments)) throw new ApiError(400, "FINDER_INPUT_INVALID", "영상을 다시 골라 주세요.");
      return NextResponse.json(await videoComments(comments), { headers });
    }
    const view = query.get("view");
    if (view === "watched") return NextResponse.json(await watchedChannels(), { headers });
    if (view === "hot") {
      const country = query.get("country") ?? "KR", date = query.get("date") ?? undefined;
      if (!(country === "KR" || country === "US" || country === "JP") || (date && !/^\d{4}-\d{2}-\d{2}$/.test(date))) throw new ApiError(400, "FINDER_INPUT_INVALID", "나라와 날짜를 다시 골라 주세요.");
      return NextResponse.json(await hotVideos(actor, country, date), { headers });
    }
    if (view === "history") return NextResponse.json(await finderHistory(actor), { headers });
    if (view === "collected") return NextResponse.json(await finderCollected(actor), { headers });
    if (view === "hidden") return NextResponse.json(await finderHidden(actor), { headers });
    throw new ApiError(400, "FINDER_INPUT_INVALID", "볼 목록을 골라 주세요.");
  } catch (error) { return apiErrorResponse(error); }
}

/** search (검색 · 더 보기) · measure (노출 확률 분석) · mark (영상 수집 · 영상 제거 · 채널 제거 · 채널 분석에 추가, on/off) · channels (채널 찾기) · keep (수집한 영상의 폴더 · 메모). */
export async function POST(request: Request) {
  try {
    const actor = await youtubeActor(request);
    const input = finderPostSchema.parse(await request.json());
    if (input.action === "search") return NextResponse.json(await searchFinder(actor, input), { headers });
    if (input.action === "measure") return NextResponse.json(await measureFinder(actor, input.ids), { headers });
    if (input.action === "channels") return NextResponse.json(await searchChannels(actor, input), { headers });
    if (input.action === "keep") return NextResponse.json(await keepFinder(actor, input), { headers });
    return NextResponse.json(await markFinder(actor, input), { headers });
  } catch (error) {
    if (error instanceof ZodError) return apiErrorResponse(new ApiError(400, "FINDER_INPUT_INVALID", "검색어를 써 주세요."));
    return apiErrorResponse(error);
  }
}
