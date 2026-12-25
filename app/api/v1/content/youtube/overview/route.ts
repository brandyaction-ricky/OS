import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, apiErrorResponse, parseJson } from "@/lib/http";
import { isContentReviewer } from "@/lib/server/content-automation-v07";
import { isDesignatedApprover } from "@/lib/server/document-proposals";
import { listYoutubeProjects, youtubeActor } from "@/lib/server/youtube-process";
import { adoptStaffJob, openStaffJobsFor, resolveStoppedJob } from "@/lib/server/youtube-ai-jobs";
import { readChannelStyles } from "@/lib/server/youtube-channel-styles";
import { overviewRegistry } from "@/lib/server/overview-youtube";
import { directoryFor } from "@/lib/server/overview-directory-ids";
import { scopedProjects } from "@/lib/youtube-process/publishing-map";
import type { RequestActor } from "@/lib/server/auth";
import { readOverviewInbox, saveOverviewInbox } from "@/lib/server/overview-inbox";
import { overviewProgress } from "@/lib/server/overview-progress";
import { resultInbox } from "@/lib/youtube-process/result-inbox";
import { homeCounts, overviewRows, type OvThread } from "@/lib/youtube-process/overview";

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

// Narrow both reads and personal writes to the signed-in user's visible work.
async function visibleWork(actor: RequestActor, space: string | null) {
  let projects = await listYoutubeProjects(actor);
  if (space === "main" || space === "classroom") {
    const [cards, registry, directory] = await Promise.all([
      readChannelStyles(), overviewRegistry(actor).catch(() => null), directoryFor(actor).catch(() => null),
    ]);
    projects = scopedProjects(projects, cards.styles, registry ?? [], directory?.map ?? [], space === "classroom");
  }
  const jobs = await openStaffJobsFor(new Set(projects.filter(project => project.yp.stage !== "done").map(project => project.id)));
  return { projects, jobs };
}

export async function GET(request: Request) {
  try {
    const actor = await youtubeActor(request);
    const query = new URL(request.url).searchParams;
    const counts = query.get("counts") === "1";
    const space = counts ? "main" : query.get("space");
    const [{ projects, jobs }, canConfirm, threads, inbox] = await Promise.all([
      visibleWork(actor, space), isDesignatedApprover(actor.ownerId),
      space === "main" ? personalThreads(actor).catch(() => null) : undefined,
      readOverviewInbox(actor).catch(() => null),
    ]);
    // Missing evidence must never make new work disappear. Keep failure of
    // either read distinguishable from an empty inbox or a healthy run.
    const progress = counts && !inbox?.automatic ? undefined : await overviewProgress(actor, projects, jobs).catch(() => null);
    if (counts) {
      const { rows } = overviewRows(projects, jobs, { id: actor.ownerId, canConfirm }, Date.now(), threads ?? []);
      return NextResponse.json({ counts: homeCounts(resultInbox(rows, { inbox, progress }).rows) }, { headers });
    }
    return NextResponse.json({ projects, jobs, canConfirm, threads, inbox, progress }, { headers });
  } catch (error) { return apiErrorResponse(error); }
}

const selection = z.array(z.string().uuid()).min(1).max(500);
const personalChange = z.object({
  version: z.number().int().nonnegative(), space: z.enum(["main", "classroom"]),
  automatic: z.boolean().optional(), hide: selection.optional(), restore: selection.optional(),
}).strict().refine(v => Number(!!v.hide) + Number(!!v.restore) + Number(v.automatic !== undefined) === 1);

// No job, project or shared receipt is updated by this handler.
export async function PATCH(request: Request) {
  try {
    const actor = await youtubeActor(request);
    const { space, ...change } = personalChange.parse(await parseJson(request, 24000));
    const ids = change.hide ?? change.restore;
    if (ids) {
      const { projects, jobs } = await visibleWork(actor, space);
      const { rows } = overviewRows(projects, jobs, { id: actor.ownerId, canConfirm: false });
      const allowed = new Set(rows.filter(row => row.state === "result").map(row => row.job?.id));
      if (new Set(ids).size !== ids.length || ids.some(id => !allowed.has(id))) {
        throw new ApiError(409, "RESULT_LIST_CHANGED", "결과 목록이 바뀌었습니다. 새로고침 후 다시 확인해 주세요.");
      }
    }
    return NextResponse.json({ inbox: await saveOverviewInbox(actor, change) }, { headers });
  } catch (error) {
    if (error instanceof z.ZodError) return apiErrorResponse(new ApiError(400, "INVALID_INBOX_CHANGE", "정리할 결과를 확인해 주세요."));
    return apiErrorResponse(error);
  }
}

/** 채택: an AI result that arrived with a report is taken, on a video this person can see. */
export async function POST(request: Request) {
  try {
    const actor = await youtubeActor(request);
    const { jobId, action } = z.object({ jobId: z.string().uuid(), action: z.enum(["retry", "close", "undo"]).optional() }).strict().parse(await parseJson(request, 2_000));
    const projects = await listYoutubeProjects(actor);
    return NextResponse.json(action && action !== "undo" ? await resolveStoppedJob(actor, jobId, action, projects)
      : await adoptStaffJob(actor, jobId, new Set(projects.map(project => project.id)), action === "undo"), { headers });
  } catch (error) { return apiErrorResponse(error); }
}
