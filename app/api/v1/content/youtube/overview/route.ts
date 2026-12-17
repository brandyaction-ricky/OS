import { NextResponse } from "next/server";
import { z } from "zod";
import { apiErrorResponse, parseJson } from "@/lib/http";
import { isContentReviewer } from "@/lib/server/content-automation-v07";
import { isDesignatedApprover } from "@/lib/server/document-proposals";
import { listYoutubeProjects, youtubeActor } from "@/lib/server/youtube-process";
import { adoptStaffJob, openStaffJobsFor, resolveStoppedJob } from "@/lib/server/youtube-ai-jobs";
import { readChannelStyles } from "@/lib/server/youtube-channel-styles";
import { overviewRegistry } from "@/lib/server/overview-youtube";
import { directoryFor } from "@/lib/server/overview-directory-ids";
import { scopedProjects } from "@/lib/youtube-process/publishing-map";
import type { RequestActor } from "@/lib/server/auth";
import { overviewCounts, overviewRows, type OvThread } from "@/lib/youtube-process/overview";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "cache-control": "private, no-store" };

// The board and badge read the same personal Threads list. Limit both the fields
// and access scope using the viewer's RLS and an explicit owner filter.
async function personalThreads(actor: RequestActor): Promise<OvThread[] | null> {
  if (actor.type !== "user") return [];
  const { data, error } = await actor.supabase.from("os_records")
    .select("id,owner_id,title,status,updated_at,shared:metadata->>shared,test:metadata->>isTest,mock:metadata->>mockPublished,origin:metadata->>origin")
    .eq("record_type", "content_publish").eq("owner_id", actor.ownerId)
    .eq("metadata->>space", "personal").eq("metadata->>channel", "threads").is("archived_at", null)
    .order("updated_at", { ascending: false }).order("id").limit(200);
  if (error || !data) return null;
  // A writer can edit a shared draft without being its final reviewer.
  const reviewer = data.some(row => row.shared === "team" && row.status === "review")
    && await isContentReviewer(actor.ownerId).catch(() => false);
  return data.map(row => ({
    canReview: row.shared !== "team" || reviewer,
    id: row.id, ownerId: row.owner_id, title: row.title, status: row.status, updatedAt: row.updated_at,
    isTest: row.test === "true" || row.mock === "true" || row.origin === "test",
  }));
}

/** 한눈에 보기: the videos this person can see, the open staff-AI jobs on them, and whether they confirm; ?counts=1 sends only the menu badges. */
export async function GET(request: Request) {
  try {
    const actor = await youtubeActor(request);
    const query = new URL(request.url).searchParams;
    const counts = query.get("counts") === "1";
    const space = counts ? "main" : query.get("space");
    const [all, canConfirm, threads] = await Promise.all([
      listYoutubeProjects(actor), isDesignatedApprover(actor.ownerId),
      space === "main" ? personalThreads(actor).catch(() => null) : undefined,
    ]);
    // The publishing dashboard needs both sets for matching upload receipts.
    // Filter before counting, fetching jobs or making the work/approval board.
    let projects = all;
    if (space === "main" || space === "classroom") {
      const [cards, registry, directory] = await Promise.all([
        readChannelStyles(), overviewRegistry(actor).catch(() => null), directoryFor(actor).catch(() => null),
      ]);
      projects = scopedProjects(all, cards.styles, registry ?? [], directory?.map ?? [], space === "classroom");
    }
    const jobs = await openStaffJobsFor(new Set(projects.filter(project => project.yp.stage !== "done").map(project => project.id)));
    if (counts)
      return NextResponse.json({ counts: overviewCounts(overviewRows(projects, jobs, { id: actor.ownerId, canConfirm }, Date.now(), threads ?? []).rows) }, { headers });
    return NextResponse.json({ projects, jobs, canConfirm, threads }, { headers });
  } catch (error) { return apiErrorResponse(error); }
}

/** 채택: an AI result that arrived with a report is taken, on a video this person can see. */
export async function POST(request: Request) {
  try {
    const actor = await youtubeActor(request);
    const { jobId, action } = z.object({ jobId: z.string().uuid(), action: z.enum(["retry", "close"]).optional() }).strict().parse(await parseJson(request, 2_000));
    const projects = await listYoutubeProjects(actor);
    return NextResponse.json(action ? await resolveStoppedJob(actor, jobId, action, projects)
      : await adoptStaffJob(actor, jobId, new Set(projects.map(project => project.id))), { headers });
  } catch (error) { return apiErrorResponse(error); }
}
