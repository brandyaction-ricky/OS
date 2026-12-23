import { z, ZodError } from "zod";
import { NextResponse } from "next/server";
import { ApiError, apiErrorResponse, parseJson } from "@/lib/http";
import { authenticateRequest, safeSecretMatch } from "@/lib/server/auth";
import { rankBrollClips } from "@/lib/broll";
import { addBrollClips, brollClipSchema, listBrollClips, retagBrollClips, setBrollExcluded, tagBrollClips, usableBrollRows } from "@/lib/server/broll-clips";
import { createServiceSupabase } from "@/lib/supabase/server";
import { canUseYoutubeAutomationPilot } from "@/lib/youtube-automation-gate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;

const gate = () => { if (!canUseYoutubeAutomationPilot(process.env)) throw new ApiError(404, "AUTOMATION_PILOT_DISABLED", "영상 자동화 파일럿이 아직 연결되지 않았습니다."); };
const noStore = { headers: { "cache-control": "private, no-store" } };

/**
 * The B-roll 클립 창고 screen: newest clips with strips, a word search over the tags, 빼 둔 clips apart. Staff only (table policy).
 * ?search=words: the staff AI's broll_search (agent key, knowledge.read) — usable clips ranked for the words, no strips; &kind=stock|own only those.
 */
export async function GET(request: Request) {
  try {
    gate();
    const url = new URL(request.url);
    const search = url.searchParams.get("search");
    if (search !== null) {
      const actor = await authenticateRequest(request, { allowAgent: true, requiredAgentScope: "knowledge.read" });
      const service = createServiceSupabase();
      const { data: staff } = await service.from("os_profiles").select("id").eq("id", actor.ownerId).eq("is_active", true).eq("member_kind", "staff").maybeSingle();
      if (!staff) throw new ApiError(403, "BROLL_STAFF_ONLY", "클립 창고는 직원만 찾을 수 있습니다.");
      const skip = (url.searchParams.get("skip") ?? "").split(",").filter(Boolean).slice(0, 400);
      const limit = Math.min(30, Math.max(1, Number(url.searchParams.get("limit") ?? 12) || 12));
      const kind = z.enum(["stock", "own"]).optional().catch(undefined).parse(url.searchParams.get("kind") ?? undefined);
      return NextResponse.json({ clips: rankBrollClips(await usableBrollRows(service), search.slice(0, 120), { limit, skip, kind }) }, noStore);
    }
    const actor = await authenticateRequest(request, { allowAgent: false });
    return NextResponse.json(await listBrollClips(actor.supabase, { q: url.searchParams.get("q")?.slice(0, 80) ?? "", excluded: url.searchParams.get("excluded") === "1",
      page: Number(url.searchParams.get("page") ?? 0) || 0 }), noStore);
  } catch (error) { return apiErrorResponse(error); }
}

/** The computer that keeps the videos (media worker secret): add clip rows with strips, tag the next untagged ones, or send every kept clip back to be tagged again. */
export async function POST(request: Request) {
  try {
    gate();
    const secret = process.env.YOUTUBE_MEDIA_WORKER_SECRET ?? "";
    const received = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
    if (!(secret.length >= 32 && safeSecretMatch(received, secret))) throw new ApiError(401, "INVALID_WORKER_SECRET", "작업 컴퓨터 인증에 실패했습니다.");
    const input = z.discriminatedUnion("action", [
      z.object({ action: z.literal("add"), clips: z.array(brollClipSchema).min(1).max(40) }).strict(),
      z.object({ action: z.literal("tag") }).strict(),
      z.object({ action: z.literal("retag"), reason: z.string().trim().min(2).max(40).optional() }).strict(),
    ]).parse(await parseJson(request, 4_000_000));
    return NextResponse.json(input.action === "add" ? await addBrollClips(input.clips) : input.action === "retag" ? await retagBrollClips(input.reason) : await tagBrollClips(), noStore);
  } catch (error) {
    if (error instanceof ZodError) return apiErrorResponse(new ApiError(400, "INVALID_BROLL_CLIPS", "클립 정보를 확인해 주세요."));
    return apiErrorResponse(error);
  }
}

/** 빼 두기 / 다시 쓰기 on one clip. */
export async function PATCH(request: Request) {
  try {
    gate();
    const actor = await authenticateRequest(request, { allowAgent: false });
    const input = z.object({ id: z.string().regex(/^[0-9a-f]{12}-\d{3}$/), excluded: z.boolean() }).strict().parse(await parseJson(request, 1_000));
    // Read through the member's own client first: only staff see the table.
    const { data } = await actor.supabase.from("os_broll_clips").select("id").eq("id", input.id).maybeSingle();
    if (!data) throw new ApiError(404, "BROLL_CLIP_NOT_FOUND", "그 클립이 창고에 없습니다.");
    return NextResponse.json(await setBrollExcluded(input.id, input.excluded, actor.name), noStore);
  } catch (error) {
    if (error instanceof ZodError) return apiErrorResponse(new ApiError(400, "INVALID_BROLL_CLIP", "바꿀 클립을 확인해 주세요."));
    return apiErrorResponse(error);
  }
}
