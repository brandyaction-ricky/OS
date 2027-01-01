import { NextResponse } from "next/server";
import { ApiError, apiErrorResponse } from "@/lib/http";
import { safeSecretMatch } from "@/lib/server/auth";
import { processEmbeddingQueue, retryFailedEmbeddingJobs } from "@/lib/server/indexing";
import { syncAdPerformance, trailingDateRange } from "@/lib/server/ad-performance";
import { cleanupExpiredContentMedia } from "@/lib/server/content-media";
import { cleanupPendingKnowledgeAttachments, releaseDroppedProposalAttachments } from "@/lib/server/knowledge-attachment-lifecycle";
import { processCanonicalSync } from "@/lib/server/canonical-sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: Request) {
  try {
    const expected = process.env.CRON_SECRET ?? "";
    const received = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
    if (!expected || !safeSecretMatch(received, expected)) throw new ApiError(401, "INVALID_CRON_SECRET", "예약 작업 인증에 실패했습니다.");
    const embeddings = process.env.OPENAI_API_KEY
      ? { retried: await retryFailedEmbeddingJobs(100, true), ...await processEmbeddingQueue({ limit: 100, deadlineMs: 200_000 }) }
      : { skipped: "embeddings_not_configured" };
    const range = trailingDateRange(7);
    const advertising = await syncAdPerformance({ ...range });
    const contentMedia = await cleanupExpiredContentMedia();
    const knowledgeAttachments = await cleanupPendingKnowledgeAttachments();
    const canonicalSources = await processCanonicalSync();
    const droppedProposalFiles = await releaseDroppedProposalAttachments();
    return NextResponse.json({ ok: true, embeddings, advertising, contentMedia, knowledgeAttachments, canonicalSources, droppedProposalFiles });
  } catch (error) { return apiErrorResponse(error); }
}
