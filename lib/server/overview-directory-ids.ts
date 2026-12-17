import type { RequestActor } from "./auth";
import { fixedDocIds, fixedDocProblem } from "./content-locations";
import { overviewDirectory } from "./overview-directory";

/** The dashboard's channel documents by their pinned ids (pinned once on first read), with why one cannot be read. */
export async function directoryFor(actor: RequestActor) {
  if (actor.type !== "user" || actor.role !== "admin") return overviewDirectory(actor);
  const { ids, unpinned } = await fixedDocIds(actor.id);
  const result = await overviewDirectory(actor, ids, fixedDocProblem);
  return { ...result, problems: [...result.problems, ...unpinned] };
}
