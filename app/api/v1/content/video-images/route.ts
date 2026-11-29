import { z } from "zod";
import { ApiError, apiErrorResponse } from "@/lib/http";
import { videoImageInputSchema, videoImageTargetSchema } from "@/lib/video-scene-images";
import { authenticateRequest } from "@/lib/server/auth";
import { createVideoImage, generateVideoImage, listVideoImages, videoImageError, videoImageRecord, videoImageResult } from "@/lib/server/video-scene-images";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;
const headers = { "cache-control": "private, no-store" };
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), id: z.string().uuid(), input: videoImageInputSchema }).strict(),
  z.object({ action: z.literal("generate"), id: z.string().uuid(), version: z.number().int().positive() }).strict(),
]);
async function body(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError(400, "VIDEO_IMAGE_JSON", "입력이 비어 있어요.");
  const chunks: Uint8Array[] = []; let bytes = 0;
  try {
    for (;;) {
      const part = await reader.read(); if (part.done) break;
      bytes += part.value.byteLength;
      if (bytes > 24_000) { await reader.cancel(); throw new ApiError(413, "VIDEO_IMAGE_SIZE", "입력 내용이 너무 길어요."); }
      chunks.push(part.value);
    }
  } finally { reader.releaseLock(); }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw new ApiError(400, "VIDEO_IMAGE_JSON", "입력 형식을 확인해 주세요."); }
}
export async function GET(request: Request) {
  try {
    const actor = await authenticateRequest(request, { allowAgent: false }), query = new URL(request.url).searchParams;
    if (query.has("id")) return Response.json(await videoImageResult(await videoImageRecord(actor, z.string().uuid().parse(query.get("id")))), { headers });
    const raw = query.get("target") ?? "";
    if (raw.length > 1000) throw new ApiError(422, "VIDEO_IMAGE_TARGET", "장면 정보를 확인해 주세요.");
    let target: unknown; try { target = JSON.parse(raw); } catch { throw new ApiError(422, "VIDEO_IMAGE_TARGET", "장면 정보를 확인해 주세요."); }
    return Response.json({ images: await listVideoImages(actor, videoImageTargetSchema.parse(target)) }, { headers });
  } catch (error) { return apiErrorResponse(videoImageError(error)); }
}
export async function POST(request: Request) {
  try {
    const actor = await authenticateRequest(request, { allowAgent: false }), input = schema.parse(await body(request));
    const row = input.action === "create" ? await createVideoImage(actor, input.id, input.input) : await generateVideoImage(actor, input.id, input.version);
    return Response.json(await videoImageResult(row), { headers });
  } catch (error) { return apiErrorResponse(videoImageError(error)); }
}
