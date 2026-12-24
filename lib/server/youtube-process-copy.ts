import { randomUUID } from "node:crypto";
import { COPIED_STAGES, copiedMake, copiedMeta, heldThumbs, thumbFiles, withFiles } from "@/lib/youtube-process/copy";
import { createServiceSupabase } from "@/lib/supabase/server";
import { projectName, type YpProject } from "@/lib/youtube-process/project";
import type { YpMake } from "@/lib/youtube-process/stages";
import type { RequestActor } from "./auth";
import { getYoutubeProject, insertProject } from "./youtube-process";
import { readStages, writeStage } from "./youtube-process-stages";
import { changeLab, readLab } from "./youtube-thumbs";

/** 영상 복제 (owner decision 2026-10-28): a new project from this one, with the rules in lib/youtube-process/copy.ts. */
export async function copyYoutubeProject(actor: RequestActor, id: string): Promise<YpProject> {
  const project = await getYoutubeProject(actor, id);
  const service = createServiceSupabase();
  const [stages, { lab }] = await Promise.all([readStages(actor.supabase, project), readLab(service, project.id)]);
  const copy = await insertProject(actor, `${projectName(project)} (복사본)`.slice(0, 200), project.assigneeId,
    { workflow: "youtube_v1", yp: { ...copiedMeta(project.yp, new Date().toISOString()), copiedFrom: project.id } });
  // The thumbnails and the candidates they came from (「고치기」 opens those) become the copy's own files.
  const moved = new Map<string, string>(), plan = stages.plan.data, make = stages.make.data;
  await Promise.all(thumbFiles(project.id, heldThumbs(plan, make), [plan, make, lab]).map(async from => {
    const to = `youtube/${copy.id}/${from.split("/")[2]}/${randomUUID()}${from.slice(from.lastIndexOf("."))}`;
    const { error } = await service.storage.from("os-content-media").copy(from, to);
    if (error) console.error(`copy thumbnail: ${error.message}`); else moved.set(from, to);
  }));
  for (const kind of COPIED_STAGES) {
    const stage = stages[kind];
    if (stage.id) await writeStage(actor.supabase, actor.id, actor.team, copy, kind, { id: null, version: 0 }, withFiles(kind === "make" ? copiedMake(stage.data as YpMake) : stage.data, moved));
  }
  // The copy is whole without the candidates: losing them only means 「고치기」 has no picture to start from.
  if (lab.candidates.length) await changeLab(service, { ...copy, team: actor.team }, () => withFiles(lab, moved)).catch(error => console.error(`copy thumbnail candidates: ${error.message}`));
  return copy;
}
