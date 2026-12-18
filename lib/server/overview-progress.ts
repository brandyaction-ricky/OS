import type { OvJob } from "../youtube-process/overview.ts";
import type { YpProject } from "../youtube-process/project.ts";
import { progressForOverview, type ProductionRun, type UploadProgress, type OutlineProgress } from "../youtube-process/overview-progress.ts";
import type { RequestActor } from "./auth";

const runColumns = [
  "id,parent_id,status,stage", "boardAt:metadata->storyboard->>at",
  "decision:metadata->review->>decision", "reviewAt:metadata->review->>at",
  "finalAt:metadata->final->>at", "quick:metadata->final->>quick", "wordsAt:metadata->words->>at",
  "scriptId:metadata->script->>id", "scriptVersion:metadata->script->>version",
  "errorCode:metadata->lastError->>code", "photos:metadata->aiPhotos->>state", "redraw:metadata->prepared->redraw->>state",
].join(",");
const uploadColumns = "parent_id,jobId:metadata->yp->descBy->>jobId,status:metadata->yp->run->>status,at:metadata->yp->run->>at,videoId:metadata->yp->run->>videoId";
const outlineColumns = "parent_id,id,version,viewpointJob:metadata->yp->viewpoint->>jobId,confirmedAt:metadata->yp->viewpoint->>confirmedAt,scriptJob:metadata->yp->ai->>jobId";

// Match latestMyinRun / readStages. Filtering for failures or confirmations
// before picking the latest record would bring back already resolved issues.
// If one parent fills the page, drop the parents found and read the rest.
async function latest<T extends { parent_id: string }>(actor: RequestActor, ids: Set<string>,
  type: string, field: string, kind: string, columns: string) {
  const keys = [...ids], records = new Map<string, T>();
  await Promise.all(Array.from({ length: Math.ceil(keys.length / 60) }, async (_, i) => {
    let remaining = keys.slice(i * 60, i * 60 + 60);
    while (remaining.length) {
      const { data, error } = await actor.supabase.from("os_records").select(columns)
        .in("parent_id", remaining).eq("record_type", type).eq(field, kind).is("archived_at", null)
        .order("created_at", { ascending: false }).order("id").limit(120);
      if (error || !data) throw new Error("제작 진행 상황을 확인하지 못했어요.");
      for (const row of data as unknown as T[]) {
        if (!records.has(row.parent_id) && ids.has(row.parent_id)) records.set(row.parent_id, row);
      }
      if (data.length < 120) break;
      const missing = remaining.filter(id => !records.has(id));
      if (missing.length === remaining.length) throw new Error("제작 이력을 확인하지 못했어요.");
      remaining = missing;
    }
  }));
  return records;
}

export async function overviewProgress(actor: RequestActor, projects: YpProject[], jobs: OvJob[]) {
  const active = new Map(projects.filter(p => p.yp.stage !== "done" && p.yp.topic.type !== "card").map(p => [p.id, p]));
  const uploadIds = new Set<string>(), outlineIds = new Set<string>();
  for (const p of active.values()) if (p.yp.stage === "upload") uploadIds.add(p.id);
  const mine = jobs.filter(job => {
    const p = active.get(job.sourceId);
    if (!p || !job.id || !job.report || job.closedAt || job.status !== "done") return false;
    if (job.ownerId !== actor.ownerId && (p.assigneeId ?? p.ownerId) !== actor.ownerId) return false;
    if (job.taskKey === "kit" || job.taskKey === "short-copy") uploadIds.add(p.id);
    if (job.taskKey === "viewpoint" || job.taskKey === "script") outlineIds.add(p.id);
    return true;
  });
  const [runs, uploads, outlines] = await Promise.all([
    latest<ProductionRun>(actor, new Set(active.keys()), "ai_job", "metadata->>kind", "youtube_myin_v13", runColumns),
    latest<UploadProgress>(actor, uploadIds, "content_package", "metadata->>packageKind", "yp_upload", uploadColumns),
    latest<OutlineProgress>(actor, outlineIds, "content_script", "metadata->>scriptKind", "yp_outline", outlineColumns),
  ]);
  return progressForOverview([...active.values()], mine, { runs, uploads, outlines });
}
