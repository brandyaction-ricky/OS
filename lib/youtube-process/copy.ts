// 영상 복제 (owner decision 2026-10-28, 「같은 단계 그대로」): the topic, 기획안, 구성안 원고, the 제작 schedule and thumbnails and the
// 주제 · 기획안 컨펌 come along, and the copy carries on from the same step. Voice and video are made again, so a project past 제작
// lands on 제작 and the 최종 검토 · 쇼츠 컨펌 start over.
import { emptyGates, type YpMeta, type YpStage } from "./project.ts";
import type { YpMake, YpPlan } from "./stages";

const AFTER_MAKE: YpStage[] = ["review", "upload", "shorts", "done"];
/** The step records a copy takes; 업로드 · SEO 칼럼 · 숏폼 주제 후보 come after the video. */
export const COPIED_STAGES = ["plan", "outline", "make", "shortScript"] as const;

/** The copy's project meta: same step (제작 at most), the 주제 · 기획안 컨펌 kept, everything after the video left behind. */
export function copiedMeta(yp: YpMeta, now: string): YpMeta {
  const kept = { ...yp };
  delete kept.adRelease; delete kept.shortsConfirmed; delete kept.shortsLog;
  return { ...kept, stage: AFTER_MAKE.includes(yp.stage) ? "make" : yp.stage, gates: { ...emptyGates(), topic: yp.gates.topic, draft: yp.gates.draft }, contentUpdatedAt: now };
}

/** 제작 without its video: the finals uploaded by hand and the production status start over; schedule and thumbnails stay. */
export const copiedMake = (make: YpMake): YpMake => ({ ...make, status: "prep", statusAt: {}, log: [], finals: [] });

// ── 썸네일 그림 (대표 2026-12-23) ── A picture is a file in its video's own folder, and a screen opens only its own video's files. A copy
// takes the files along: its records name its own files, so deleting the original for good leaves the copy's pictures in place.
const THUMB_FILE = /youtube\/[0-9a-f-]{36}\/(?:plan_thumb|thumb|thumb_cand)\/[0-9a-f-]{36}\.[a-z0-9]+/g;
/** The pictures in the 기획안 and 제작 slots. In a copy made before 2026-12-23 these are still the original's files, and it may open them. */
export const heldThumbs = (plan: Pick<YpPlan, "thumbs">, make: Pick<YpMake, "thumbs">) => [...plan.thumbs, ...Object.values(make.thumbs)].flatMap(thumb => thumb?.path ? [thumb.path] : []);
/** The picture files a copy takes along: those in the original's own folder, and those it holds itself as an older copy. */
export const thumbFiles = (sourceId: string, held: string[], data: unknown[]) =>
  [...new Set(JSON.stringify(data).match(THUMB_FILE) ?? [])].filter(path => path.startsWith(`youtube/${sourceId}/`) || held.includes(path));
/** The same records, naming the copied files; a file that could not be copied keeps its old address. */
export const withFiles = <T>(data: T, moved: ReadonlyMap<string, string>): T => JSON.parse(JSON.stringify(data).replace(THUMB_FILE, path => moved.get(path) ?? path)) as T;
