import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { ApiError, apiErrorResponse } from "@/lib/http";
import { youtubeActor } from "@/lib/server/youtube-process";
import { analyzeChannel, channelGain, hotChannels, hotVideos, ourChannels, searchChannels, videoComments, videoInfo, watchedChannels } from "@/lib/server/youtube-finder-channels";
import { similarThumbs } from "@/lib/server/youtube-finder-thumbs";
import { listStructures, removeStructure, saveStructure, splitTitles } from "@/lib/server/youtube-finder-titles";
import { readXPost } from "@/lib/server/x-post";
import { addFinder, finderCollected, finderHidden, finderHistory, finderPostSchema, keepFinder, markFinder, measureFinder, openFinderHistory, searchFinder } from "@/lib/server/youtube-finder";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;
const headers = { "cache-control": "private, no-store" };

/**
 * 영상 찾기: ?view=history (검색 내역) · collected (수집한 영상) · hidden (제거한 것) · watched (채널 분석: 우리 채널과 추가한 채널) · hot (핫 비디오, &country &date) ·
 * hot_channels (핫 채널, &country) · structures (구조 보관함) ·
 * ?history=<id> reopens a saved search · ?channel=<id> 채널 분석 · ?comments=<video id> 댓글 모으기 · ?video=<id> 영상 상세의 설명 · 태그 · 채널 ·
 * ?xpost=<X 글 주소> 글 첫머리(외국어면 한국어로) · 올린 날.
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
    const xpost = query.get("xpost");
    if (xpost !== null) return NextResponse.json(await readXPost(xpost), { headers });
    const channel = query.get("channel"), comments = query.get("comments"), video = query.get("video");
    if (video) {
      if (!/^[\w-]{11}$/.test(video)) throw new ApiError(400, "FINDER_INPUT_INVALID", "영상을 다시 골라 주세요.");
      return NextResponse.json(await videoInfo(video), { headers });
    }
    if (channel) {
      if (!/^UC[\w-]{22}$/.test(channel)) throw new ApiError(400, "FINDER_INPUT_INVALID", "채널을 다시 골라 주세요.");
      return NextResponse.json(await analyzeChannel(actor, channel), { headers });
    }
    if (comments) {
      if (!/^[\w-]{11}$/.test(comments)) throw new ApiError(400, "FINDER_INPUT_INVALID", "영상을 다시 골라 주세요.");
      return NextResponse.json(await videoComments(comments), { headers });
    }
    const view = query.get("view");
    if (view === "watched") {
      const [watched, ours] = await Promise.all([watchedChannels(), ourChannels()]);
      return NextResponse.json({ ...watched, ours, gain: await channelGain([...ours.map(row => row.id), ...watched.channels.map(row => row.id)]) }, { headers });
    }
    if (view === "structures") return NextResponse.json({ structures: await listStructures() }, { headers });
    if (view === "hot" || view === "hot_channels") {
      const country = query.get("country") ?? "KR", date = query.get("date") ?? undefined;
      if (!(country === "KR" || country === "US" || country === "JP") || (date && !/^\d{4}-\d{2}-\d{2}$/.test(date))) throw new ApiError(400, "FINDER_INPUT_INVALID", "나라와 날짜를 다시 골라 주세요.");
      return NextResponse.json(view === "hot" ? await hotVideos(actor, country, date) : await hotChannels(actor, country), { headers });
    }
    if (view === "history") return NextResponse.json(await finderHistory(actor), { headers });
    if (view === "collected") return NextResponse.json(await finderCollected(actor), { headers });
    if (view === "hidden") return NextResponse.json(await finderHidden(actor), { headers });
    throw new ApiError(400, "FINDER_INPUT_INVALID", "볼 목록을 골라 주세요.");
  } catch (error) { return apiErrorResponse(error); }
}

/** search (검색 · 더 보기) · measure (노출 확률 분석) · mark (영상 수집 · 영상 제거 · 채널 제거 · 채널 분석에 추가, on/off) · channels (채널 찾기) · keep (수집한 영상의 폴더 · 메모) ·
 * add (링크로 수집) · titles (제목 구조 쪼개기 · 우리 주제로 바꿔 보기) · structure / structure_off (구조 보관함에 저장 · 빼기) · similar_thumbs (비슷한 썸네일). */
export async function POST(request: Request) {
  try {
    const actor = await youtubeActor(request);
    const input = finderPostSchema.parse(await request.json());
    if (input.action === "search") return NextResponse.json(await searchFinder(actor, input), { headers });
    if (input.action === "measure") return NextResponse.json(await measureFinder(actor, input.ids), { headers });
    if (input.action === "channels") return NextResponse.json(await searchChannels(actor, input), { headers });
    if (input.action === "add") return NextResponse.json(await addFinder(actor, input.urls), { headers });
    if (input.action === "keep") return NextResponse.json(await keepFinder(actor, input), { headers });
    if (input.action === "titles") return NextResponse.json(await splitTitles(input), { headers });
    if (input.action === "structure") return NextResponse.json(await saveStructure(actor, input.structure), { headers });
    if (input.action === "structure_off") return NextResponse.json(await removeStructure(actor, input.id), { headers });
    if (input.action === "similar_thumbs") return NextResponse.json(await similarThumbs(actor, input), { headers });
    return NextResponse.json(await markFinder(actor, input), { headers });
  } catch (error) {
    if (error instanceof ZodError) return apiErrorResponse(new ApiError(400, "FINDER_INPUT_INVALID", "검색어를 써 주세요."));
    return apiErrorResponse(error);
  }
}
