import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, apiErrorResponse, parseJson } from "@/lib/http";
import { musicChange } from "@/lib/music-store";
import { changeMusicStore, musicListen, musicScreen, musicUpload } from "@/lib/server/music-store";
import { youtubeActor } from "@/lib/server/youtube-process";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const noStore = { headers: { "cache-control": "private, no-store" } };

/** 음악 창고: the songs, the channel · 형식 pairs and each pair's 분위기; ?listen=<song> is one song's address (30 minutes). */
export async function GET(request: Request) {
  try {
    await youtubeActor(request);
    const listen = new URL(request.url).searchParams.get("listen");
    return NextResponse.json(listen ? await musicListen(listen) : await musicScreen(), noStore);
  } catch (error) { return apiErrorResponse(error); }
}

const upload = z.object({ action: z.literal("upload"), ext: z.enum(["mp3", "wav"]) }).strict();

/** upload = where to put a file; every other action is one change to the list. */
export async function POST(request: Request) {
  try {
    const actor = await youtubeActor(request);
    const body = await parseJson(request, 8_000);
    const file = upload.safeParse(body);
    if (file.success) return NextResponse.json(await musicUpload(file.data.ext), noStore);
    const change = musicChange.safeParse(body);
    if (!change.success) throw new ApiError(400, "MUSIC_CHANGE_INVALID", change.error.issues.find((issue) => /[가-힣]/.test(issue.message))?.message ?? "적은 내용을 다시 확인해 주세요.");
    return NextResponse.json(await changeMusicStore(actor, change.data), noStore);
  } catch (error) { return apiErrorResponse(error); }
}
