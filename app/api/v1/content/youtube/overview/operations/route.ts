import { NextResponse } from "next/server";
import { apiErrorResponse, parseJson } from "@/lib/http";
import { saveChannelOperation } from "@/lib/server/overview-operations";
import { youtubeActor } from "@/lib/server/youtube-process";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PUT(request: Request) {
  try {
    const actor = await youtubeActor(request);
    const operation = await saveChannelOperation(actor, await parseJson(request, 2_000));
    return NextResponse.json({ operation }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return apiErrorResponse(error); }
}
