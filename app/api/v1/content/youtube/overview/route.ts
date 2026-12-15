import { NextResponse } from "next/server";
import { z } from "zod";
import { apiErrorResponse, parseJson } from "@/lib/http";
import { isDesignatedApprover } from "@/lib/server/document-proposals";
import { listYoutubeProjects, youtubeActor } from "@/lib/server/youtube-process";
import { adoptStaffJob, openStaffJobsFor, resolveStoppedJob } from "@/lib/server/youtube-ai-jobs";
import { readChannelStyles } from "@/lib/server/youtube-channel-styles";
import { overviewRegistry } from "@/lib/server/overview-youtube";
import { overviewDirectory } from "@/lib/server/overview-directory";
import { scopedProjects } from "@/lib/youtube-process/publishing-map";
import { overviewCounts, overviewRows } from "@/lib/youtube-process/overview";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "cache-control": "private, no-store" };

/** 한눈에 보기: the videos this person can see, the open staff-AI jobs on them, and whether they confirm; ?counts=1 sends only the menu badges. */
export async function GET(request: Request) {
  try {
    const actor = await youtubeActor(request);
    const query = new URL(request.url).searchParams;
    const counts = query.get("counts") === "1";
    const space = counts ? "main" : query.get("space");
    const [all, canConfirm] = await Promise.all([listYoutubeProjects(actor), isDesignatedApprover(actor.ownerId)]);
    // The publishing dashboard needs both sets for matching upload receipts.
    // Filter before counting, fetching jobs or making the work/approval board.
    let projects = all;
    if (space === "main" || space === "classroom") {
      const [cards, registry, directory] = await Promise.all([
        readChannelStyles(), overviewRegistry(actor).catch(() => null), overviewDirectory(actor).catch(() => null),
      ]);
      projects = scopedProjects(all, cards.styles, registry ?? [], directory?.map ?? [], space === "classroom");
    }
    const jobs = await openStaffJobsFor(new Set(projects.filter(project => project.yp.stage !== "done").map(project => project.id)));
    if (counts)
      return NextResponse.json({ counts: overviewCounts(overviewRows(projects, jobs, { id: actor.ownerId, canConfirm }).rows) }, { headers });
    return NextResponse.json({ projects, jobs, canConfirm }, { headers });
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
