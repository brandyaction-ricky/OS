import type { OvJob } from "./overview.ts";
import type { YpProject } from "./project.ts";

export interface ProductionRun {
  id: string; parent_id: string; status: string; stage: string | null;
  boardAt: string | null; decision: string | null; reviewAt: string | null;
  finalAt: string | null; quick: string | null; wordsAt: string | null;
  scriptId: string | null; scriptVersion: string | null;
  errorCode: string | null; photos: string | null; redraw: string | null;
}
export interface UploadProgress {
  parent_id: string; jobId: string | null; status: string | null; at: string | null; videoId: string | null;
}
export interface OutlineProgress {
  parent_id: string; id: string; version: number;
  viewpointJob: string | null; confirmedAt: string | null; scriptJob: string | null;
}
export interface ProgressEvidence {
  runs: Map<string, ProductionRun>;
  uploads: Map<string, UploadProgress>;
  outlines: Map<string, OutlineProgress>;
}

const time = (value?: string | null) => Date.parse(value ?? "");
export const STEP_NAMES = new Map([
  ["voice_pending", "음성 생성"], ["words_pending", "자막 생성"], ["cta_pending", "안내 음성 생성"],
  ["prep_pending", "영상 준비"], ["clips_pending", "장면 생성"], ["final_pending", "최종 영상 생성"],
]);

// Never echo free text, filenames or arbitrary codes from the render computer.
// A transient lastError can remain during retry, and is not itself a blockage.
function productionError(run: ProductionRun) {
  if (run.status === "blocked") {
    const step = STEP_NAMES.get(run.stage ?? "") ?? "영상 제작";
    return step + " 오류" + (run.errorCode === "ENOENT" ? " · 파일이나 경로를 찾지 못함 (ENOENT)" : "");
  }
  if (run.status === "cancelled") return;
  if (run.stage === "storyboard_review" && run.photos === "failed") return "AI 사진 생성 오류";
  if ((run.stage === "storyboard_review" || run.stage === "clips_review") && run.redraw === "failed") return "장면 다시 그리기 오류";
}

// An action on a different output, or merely a newer stage, cannot settle a
// proposal. In particular scene-notes and script-notes may outlive the final.
function receipt(job: OvJob, evidence: ProgressEvidence) {
  const done = time(job.doneAt), requested = time(job.requestedAt);
  if (!job.id || !job.report || job.status !== "done" || job.closedAt || !(done >= requested)) return;
  const run = evidence.runs.get(job.sourceId);
  switch (job.taskKey) {
    case "storyboard": {
      if (!run || !job.myinRunId || job.myinRunId !== run.id || run.status === "cancelled") return;
      const board = time(run.boardAt);
      if (!(board >= requested) || run.decision === "revise") return;
      // An automatic confirmation can precede the AI job's doneAt by a few seconds.
      if (run.decision === "confirmed" && time(run.reviewAt) >= board) return board > done ? "후속 기획표 확정" : "기획표 확정";
      if (run.status === "done" && run.stage === "final_ready" && run.quick !== "true"
        && time(run.finalAt) >= Math.max(done, board)) return "최종 영상 생성 완료";
      return;
    }
    case "viewpoint": {
      const outline = evidence.outlines.get(job.sourceId);
      if (outline?.viewpointJob === job.id && time(outline.confirmedAt) >= done) return "관점 확인 완료";
      return;
    }
    case "script": {
      const outline = evidence.outlines.get(job.sourceId);
      if (outline?.scriptJob === job.id && run && run.status !== "cancelled" && run.scriptId === outline.id
        && run.scriptVersion === String(outline.version) && time(run.wordsAt) >= done) return "해당 원고로 자막 생성 완료";
      return;
    }
    case "kit":
    case "short-copy": {
      const upload = evidence.uploads.get(job.sourceId);
      if (upload?.jobId === job.id && upload.status === "done" && upload.videoId && time(upload.at) >= done)
        return "유튜브 업로드 완료";
    }
  }
}

// Inputs are the latest visible record of each kind per project. A confirmed
// result and a failed later render can both be true at the same time.
export function progressForOverview(projects: YpProject[], jobs: OvJob[], evidence: ProgressEvidence) {
  const reasons: Record<string, string> = {};
  const errors: Record<string, string> = {};
  const active = new Set<string>();
  for (const { id, yp } of projects) {
    if (yp.stage === "done") continue;
    active.add(id);
    const run = evidence.runs.get(id);
    const failed = run && productionError(run);
    if (failed) errors[id] = failed;
    if (yp.stage === "upload" && evidence.uploads.get(id)?.status === "failed")
      errors[id] = [failed, "유튜브 업로드 오류"].filter(Boolean).join(" · ");
  }
  for (const job of jobs) {
    if (!job.id || !active.has(job.sourceId)) continue;
    const reason = receipt(job, evidence);
    if (reason) reasons[job.id] = reason;
  }
  return { reasons, errors };
}
