// 홈 「막혀 있는 일」 (대표 2026-12-30): a stopped AI job stays only while it still needs someone. One that was asked again, whose content
// moved on, was taken back by a person or was only a test is past — the same reading as 작업·컨펌 (jobIsPast).
import { myinStop } from "./myin-stop.ts";
import { jobIsPast, testTitle } from "./youtube-process/overview.ts";
import { STEP_NAMES } from "./youtube-process/overview-progress.ts";
import { projectHref, stepHref, type YpMeta, type YpProject } from "./youtube-process/project.ts";

/** An AI job of the same content, newest attempt included. */
export interface JobAttempt { id: string; parent_id: string | null; created_at: string; kind: string | null; task: string | null; itemId: string | null }
export interface StoppedJob extends JobAttempt {
  title: string; stage: string | null; requestedAt: string | null; requestedStage: string | null; failReason: string | null; errorCode: string | null;
}
export interface JobContent { id: string; title: string; archived_at: string | null; yp: YpMeta | null }
/** What the home row says instead of the job's own title; null = past. */
export type StopView = { title: string; reason: string; href?: string } | null;

const work = (job: JobAttempt) => [job.parent_id, job.kind, job.task, job.itemId].join("|");
// Not a breakdown: a person cancelled it, or put in their own finished video.
const SETTLED_CODES = new Set(["MYIN_CANCELLED", "MYIN_MANUAL_FINAL"]);

export function stopViews(stopped: StoppedJob[], attempts: JobAttempt[], contents: JobContent[]): Map<string, StopView> {
  const newest = new Map<string, string>();
  for (const job of [...stopped, ...attempts]) if (job.created_at > (newest.get(work(job)) ?? "")) newest.set(work(job), job.created_at);
  const byId = new Map(contents.map(content => [content.id, content]));
  return new Map(stopped.map(job => {
    const content = byId.get(job.parent_id ?? "");
    const project = content?.yp?.stage ? { id: content.id, title: content.title, yp: content.yp } as YpProject : null;
    const past = (newest.get(work(job)) ?? "") > job.created_at || testTitle(job.title) || SETTLED_CODES.has(job.errorCode ?? "")
      || (job.parent_id && (!content || content.archived_at))
      || (project && (project.yp.isTest || jobIsPast(project, { sourceId: project.id, task: job.task ?? "", taskKey: job.task ?? undefined, status: "blocked",
        requestedAt: job.requestedAt ?? job.created_at, requestedStage: job.requestedStage ?? undefined, claimedAt: null, failReason: job.failReason })));
    if (past) return [job.id, null];
    const step = job.kind === "youtube_myin_v13" ? STEP_NAMES.get(job.stage ?? "") : undefined;
    return [job.id, {
      title: step && content ? `${content.title} · ${step}` : job.title,
      reason: job.kind === "youtube_myin_v13" ? myinStop(job.errorCode).why
        // The rest of this line is the checker's own wording, for the AI.
        : job.failReason?.startsWith("형식을 맞추지 못했어요") ? "AI가 결과를 정해진 형식으로 내지 못했어요. 다시 맡겨 주세요."
        : job.failReason ?? "",
      ...(project ? { href: job.task === "column" || job.task === "shorts" ? stepHref(6, project.id) : projectHref(project) } : {}),
    }];
  }));
}
