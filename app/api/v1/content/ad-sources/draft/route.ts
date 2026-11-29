import { apiErrorResponse } from "@/lib/http";
import { authenticateRequest } from "@/lib/server/auth";
import { adSourceError, readAdJson } from "@/lib/server/ad-source-studio";
import { draftAdSourceTopic } from "@/lib/server/ad-source-topic";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;
export async function POST(request: Request) {
  try {
    const actor = await authenticateRequest(request);
    return Response.json(await draftAdSourceTopic(actor, await readAdJson(request)), { headers: { "cache-control": "private, no-store" } });
  } catch (error) { return apiErrorResponse(adSourceError(error)); }
}
