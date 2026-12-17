import { NextResponse } from "next/server";
import { z } from "zod";
import { apiErrorResponse, parseJson } from "@/lib/http";
import { authenticateRequest } from "@/lib/server/auth";
import { contentLocations, remapContentLocations } from "@/lib/server/content-locations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 콘텐츠 저장 위치: the folders OS saves into by itself (current + old paths still read while documents move). */
export async function GET(request: Request) {
  try {
    await authenticateRequest(request);
    return NextResponse.json({ locations: await contentLocations() }, { headers: { "cache-control": "private, no-store" } });
  } catch (error) { return apiErrorResponse(error); }
}

const remapSchema = z.object({ from: z.string().trim().min(1).max(160), to: z.string().trim().min(1).max(160) }).strict();

/** 회사 문서에서 폴더를 옮기거나 이름을 바꾼 뒤: saved locations at or under it follow the folder. */
export async function POST(request: Request) {
  try {
    const actor = await authenticateRequest(request);
    const { from, to } = remapSchema.parse(await parseJson(request, 2_000));
    return NextResponse.json({ changed: await remapContentLocations(actor.id, from, to) });
  } catch (error) { return apiErrorResponse(error); }
}
