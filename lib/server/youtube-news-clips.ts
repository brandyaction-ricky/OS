import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ApiError } from "@/lib/http";
import type { OsRecord } from "@/lib/record-types";
import { createServiceSupabase } from "@/lib/supabase/server";
import { newsClipCheckMissing, newsClipRows, newsJobInserts, type NewsClipCheck } from "@/lib/youtube-process/news-format";
import { projectName } from "@/lib/youtube-process/project";
import type { RequestActor } from "./auth";
import { getYoutubeProject, readFailed } from "./youtube-process";
import { readStages } from "./youtube-process-stages";
import { digestVoiceValue, voiceRunId } from "./youtube-voice-run";

// 클립 원문 대조 (대표 2026-12-24, 요청 74b81a89): one record a video, holding what was heard in each part a person confirmed. The render PC
// takes only the sound of the part, writes it down (faster-whisper small and medium) and deletes it; the words, link and part stay.
type Service = ReturnType<typeof createServiceSupabase>;
export const NEWS_CLIP_CHECK_KIND = "news_clip_check_v1";
const LEASE_MS = 15 * 60_000;
const MAX_ATTEMPTS = 3;
interface ClipJob { kind: typeof NEWS_CLIP_CHECK_KIND; projectId: string; checks: NewsClipCheck[]; attempts: number; lease?: { token: string; expiresAt: string } }
const jobOf = (row: OsRecord) => row.metadata as unknown as ClipJob;
const recordId = (projectId: string) => voiceRunId(digestVoiceValue([NEWS_CLIP_CHECK_KIND, projectId]));
const samePart = (a: { url: string; start: number; end: number }, b: { url: string; start: number; end: number }) => a.url === b.url && a.start === b.start && a.end === b.end;

async function readRow(service: Service, id: string) {
  const { data, error } = await service.from("os_records").select("*").eq("id", id).eq("record_type", "ai_job").eq("metadata->>kind", NEWS_CLIP_CHECK_KIND).maybeSingle();
  if (error) throw readFailed();
  return data as OsRecord | null;
}
const statusOf = (job: ClipJob) => job.checks.some(check => check.state === "waiting") ? "backlog" : "done";
/** Read, change, write under the version; someone else's write in between is read again and kept. */
async function change(service: Service, id: string, next: (job: ClipJob) => { job: ClipJob } | null) {
  for (let turn = 0; turn < 5; turn++) {
    const row = await readRow(service, id);
    if (!row) return null;
    const made = next(jobOf(row));
    if (!made) return null;
    const { data, error } = await service.from("os_records").update({ status: made.job.lease ? "in_progress" : statusOf(made.job), metadata: made.job, updated_by: row.owner_id })
      .eq("id", id).eq("version", row.version).select("*").maybeSingle();
    if (error) throw readFailed();
    if (data) return data as OsRecord;
  }
  throw new ApiError(409, "VERSION_CONFLICT", "다른 사람이 동시에 바꾸고 있어요. 다시 눌러 주세요.");
}

export async function newsClipChecks(service: Service, projectId: string) {
  const row = await readRow(service, recordId(projectId));
  return row ? jobOf(row).checks : [];
}
/** Before 제작 and before a voice is paid for: every clip's 원문 is what its part says. */
export async function assertNewsClips(projectId: string, inserts: ReturnType<typeof newsJobInserts>, service: Service = createServiceSupabase()) {
  const missing = newsClipCheckMissing(inserts, await newsClipChecks(service, projectId));
  if (missing) throw new ApiError(409, "NEWS_CLIP_CHECK", missing);
}

export async function readNewsClips(actor: RequestActor, projectId: string) {
  const project = await getYoutubeProject(actor, projectId);
  return { checks: await newsClipChecks(createServiceSupabase(), project.id) };
}
export const newsClipActionSchema = z.discriminatedUnion("action", [
  // [확인]: the person opened the link and the part; only then is its sound taken. Pressed again after a failure, it is taken again.
  z.object({ action: z.literal("confirm"), n: z.number().int().min(1).max(50) }).strict(),
  // 「들어서 확인함」: the machine heard it wrong; kept with the 원문 it was said for.
  z.object({ action: z.literal("pass"), n: z.number().int().min(1).max(50), original: z.string().min(1).max(5000) }).strict(),
]);
export async function changeNewsClip(actor: RequestActor, projectId: string, input: z.infer<typeof newsClipActionSchema>) {
  if (actor.type !== "user") throw new ApiError(403, "PERSON_ONLY", "클립 확인은 사람이 직접 해야 해요.");
  const project = await getYoutubeProject(actor, projectId);
  const { script, clips } = (await readStages(actor.supabase, project)).outline.data;
  const service = createServiceSupabase(), id = recordId(project.id), at = new Date().toISOString(), who = { by: actor.ownerId, name: actor.name, at };
  const rows = newsClipRows(newsJobInserts(script, clips), await newsClipChecks(service, project.id)).filter(row => row.n === input.n);
  const row = input.action === "pass" ? rows.find(item => item.original === input.original) : rows[0];
  if (!row) throw new ApiError(409, "NEWS_CLIP_CHANGED", "원고의 클립이 바뀌었어요. 새로고침한 뒤 다시 확인해 주세요.");
  if (input.action === "pass") {
    if (row.state !== "different") throw new ApiError(409, "NEWS_CLIP_NOT_DIFFERENT", row.state === "fill" ? "원문이 비었거나 〔 〕가 남은 클립은 넘길 수 없어요." : "원고 원문과 들린 말이 다른 클립만 넘길 수 있어요.");
    await change(service, id, job => ({ job: { ...job, checks: job.checks.map(check => samePart(check, row) ? { ...check, passes: [...(check.passes ?? []).filter(pass => pass.original !== row.original), { original: row.original, ...who }] } : check) } }));
    return readNewsClips(actor, projectId);
  }
  if (rows.some(item => item.state === "part")) throw new ApiError(409, "NEWS_CLIP_PART", "영상 주소와 구간을 먼저 넣어 주세요.");
  if (rows.every(item => item.state === "fill")) throw new ApiError(409, "NEWS_CLIP_ORIGINAL", "원고에 이 클립의 원문을 먼저 적어 주세요. 비었거나 〔 〕가 남아 있어요.");
  const fresh: NewsClipCheck = { url: row.url, start: row.start, end: row.end, ...who, state: "waiting", heard: [] };
  const { error } = await service.from("os_records").insert({ id, record_type: "ai_job", title: `${projectName(project)} · 클립 원문 대조`.slice(0, 240),
    description: "영상 만드는 컴퓨터가 확인된 구간의 소리만 받아 적어 원고 원문과 맞춰 봅니다. 받은 소리는 바로 지웁니다.", status: "backlog", stage: "queued", priority: "normal", parent_id: project.id,
    owner_id: actor.id, created_by: actor.id, updated_by: actor.id, team: actor.team, tags: ["유튜브", "최신정보형", "클립"],
    metadata: { kind: NEWS_CLIP_CHECK_KIND, projectId: project.id, checks: [fresh], attempts: 0 } satisfies ClipJob });
  if (error && error.code !== "23505") throw new ApiError(400, "NEWS_CLIP_CHECK_FAILED", "클립 확인을 저장하지 못했어요.");
  if (error) await change(service, id, job => {
    const was = job.checks.find(check => samePart(check, fresh));
    return was && was.state !== "failed" ? null : { job: { ...job, attempts: job.lease ? job.attempts : 0, checks: [...job.checks.filter(check => check !== was), fresh] } };
  });
  return readNewsClips(actor, projectId);
}

// ── The render PC (media worker secret) ──
export async function claimNewsClips(service: Service = createServiceSupabase()) {
  const { data, error } = await service.from("os_records").select("*").eq("record_type", "ai_job").eq("metadata->>kind", NEWS_CLIP_CHECK_KIND)
    .in("status", ["backlog", "in_progress"]).is("archived_at", null).order("updated_at", { ascending: true }).limit(10);
  if (error) throw readFailed();
  for (const found of (data ?? []) as OsRecord[]) {
    const token = randomUUID();
    const row = await change(service, found.id, job => {
      if (job.lease && Date.parse(job.lease.expiresAt) > Date.now() || !job.checks.some(check => check.state === "waiting")) return null;
      // A PC that stopped in the middle three times: the parts say so and wait for a person, never pass.
      if (job.attempts >= MAX_ATTEMPTS) return { job: { ...job, lease: undefined, attempts: 0, checks: job.checks.map(check => check.state === "waiting" ? { ...check, state: "failed" as const } : check) } };
      return { job: { ...job, attempts: job.attempts + 1, lease: { token, expiresAt: new Date(Date.now() + LEASE_MS).toISOString() } } };
    });
    const job = row ? jobOf(row) : null;
    if (job?.lease?.token === token) return { jobId: found.id, lease: token, clips: job.checks.filter(check => check.state === "waiting").map(({ url, start, end }) => ({ url, start, end })) };
  }
  return { idle: true as const };
}
const leaseShape = { jobId: z.string().uuid(), lease: z.string().uuid() };
export const newsClipsCompleteSchema = z.object({ action: z.literal("news_clips_complete"), ...leaseShape,
  results: z.array(z.object({ url: z.string().max(500), start: z.number(), end: z.number(), ok: z.boolean(), heard: z.array(z.string().max(6000)).max(3) }).strict()).max(50) }).strict();
export const newsClipsFailSchema = z.object({ action: z.literal("news_clips_fail"), ...leaseShape, code: z.string().max(80) }).strict();
const leased = (job: ClipJob, token: string) => { if (job.lease?.token !== token) throw new ApiError(409, "NEWS_CLIPS_LEASE", "이 클립 대조를 가져간 기록이 없어요."); };
export async function completeNewsClips(input: z.infer<typeof newsClipsCompleteSchema>, service: Service = createServiceSupabase()) {
  await change(service, input.jobId, job => {
    leased(job, input.lease);
    return { job: { ...job, lease: undefined, attempts: 0, checks: job.checks.map(check => {
      const result = check.state === "waiting" ? input.results.find(item => samePart(item, check)) : undefined;
      // Taken but with no speech in it is heard as nothing: never the 원문.
      return result ? { ...check, state: result.ok ? "heard" as const : "failed" as const, heard: result.heard } : check;
    }) } };
  });
  return { jobId: input.jobId, ok: input.results.filter(item => item.ok).length, of: input.results.length };
}
export async function failNewsClips(input: z.infer<typeof newsClipsFailSchema>, service: Service = createServiceSupabase()) {
  await change(service, input.jobId, job => { leased(job, input.lease); return { job: { ...job, lease: undefined } }; });
  return { jobId: input.jobId };
}
