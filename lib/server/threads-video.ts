import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { ApiError } from "@/lib/http";
import type { OsRecord } from "@/lib/record-types";
import { createServiceSupabase } from "@/lib/supabase/server";
import {
  KKACHI,
  kkachiItem,
  libraryEntry,
  matchLibrary,
  validClip,
  videoSources,
  type videoCommand,
  type Cue,
  type VideoPreview,
  type VideoStage,
} from "@/lib/threads-video";

type Source = Pick<OsRecord, "id" | "owner_id" | "metadata" | "description" | "title" | "version" | "status">;
export type Job = {
  stage: VideoStage;
  source: string;
  rights: string;
  start: number;
  end: number | null;
  korean: boolean;
  cues: Cue[];
  input: string;
  originalVersion?: string;
  library?: boolean;
  output?: string;
  objectVersion?: string;
  duration?: number;
  digest?: string;
  error?: string;
  script: string;
  screening?: {rule:string; digest:string; originalAudio:true; publishedAt:string; rendered:string};
};
export type Row = { publication_id: string; owner_id: string; revision: number; payload: Job; updated_at: string };
export const bucket = () => createServiceSupabase().storage.from("os-content-media");
export const queue = () => createServiceSupabase().from("os_threads_video_jobs");
const hash = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
const invalid = (m: string) => new ApiError(409, "KKACHI_REVIEW", m);
const changed = () => invalid("원고나 영상이 바뀌었어요. 새로고침한 뒤 다시 확인해 주세요.");
export const scriptHash = (item: Source) =>
  hash([item.title, item.description, item.metadata.posts, item.metadata.claims]);
const settings = () => z.string().uuid().safeParse(process.env.KKACHI_OWNER_ID).data;
export function checkOwner(item: Source) {
  if (
    !kkachiItem(item) ||
    !settings() ||
    item.owner_id !== settings() ||
    item.metadata.space !== "personal" ||
    item.metadata.shared === "team"
  )
    throw invalid("AI까치에 연결된 본인 계정의 비공개 원고만 사용할 수 있어요.");
}
export function checkAccount(
  item: Source,
  c: { owner_id: string; account_name: string; external_account_id: string },
) {
  checkOwner(item);
  return (
    c.owner_id === item.owner_id &&
    c.account_name.replace(/^@/, "").toLowerCase() === KKACHI &&
    Boolean(process.env.KKACHI_THREADS_ID) &&
    c.external_account_id === process.env.KKACHI_THREADS_ID
  );
}
export async function verifyObject(path: string, max: number) {
  const { data, error } = await bucket().info(path);
  const size = Number(data?.size ?? data?.metadata?.size);
  if (
    error ||
    !data?.version ||
    !Number.isSafeInteger(size) ||
    size <= 0 ||
    size > max ||
    (data.contentType ?? data.metadata?.mimetype) !== "video/mp4"
  )
    throw invalid("보관함에서 MP4 영상의 형식과 용량을 확인해 주세요.");
  return String(data.version);
}
export async function readJob(id: string, owner: string): Promise<Row | null> {
  const { data, error } = await queue().select("*").eq("publication_id", id).eq("owner_id", owner).maybeSingle();
  if (error) throw invalid("영상 보관함을 열 수 없어요. 연결 설정을 확인해 주세요.");
  return data;
}
export async function writeJob(id: string, owner: string, revision: number, payload: Job): Promise<Row> {
  const next = { revision: revision + 1, payload };
  const q = revision
    ? queue().update(next).eq("publication_id", id).eq("owner_id", owner).eq("revision", revision)
    : queue().insert({ ...next, publication_id: id, owner_id: owner });
  const { data, error } = await q.select("*").maybeSingle();
  if (error || !data) throw changed();
  return data;
}
function library() {
  const list = z
    .array(libraryEntry)
    .max(300)
    .safeParse(
      (() => {
        try {
          return JSON.parse(process.env.KKACHI_VIDEO_LIBRARY || "[]");
        } catch {
          return null;
        }
      })(),
    );
  if (!list.success) throw invalid("원본 목록의 주소와 사용 조건을 확인해 주세요.");
  return list.data;
}
function checkLibrary(j: Job) {
  if (
    j.library &&
    !library().some(
      (e) =>
        e.path === j.input &&
        e.source === j.source &&
        e.rights === j.rights &&
        e.start === j.start &&
        e.end === j.end &&
        e.korean === j.korean,
    )
  )
    throw invalid("원본 사용 조건이 달라졌어요. 보관함을 다시 확인해 주세요.");
}
async function sign(path: string) {
  const { data } = await bucket().createSignedUrl(path, 1800);
  if (!data?.signedUrl?.startsWith("https://")) throw invalid("영상 주소를 준비하지 못했어요.");
  return data.signedUrl;
}
export async function original(row: Row) {
  const j = row.payload;
  checkLibrary(j);
  if (!j.library && !j.input.startsWith("kkachi/" + row.publication_id + "/input-")) throw changed();
  if (!j.originalVersion || (await verifyObject(j.input, 512 * 1024 * 1024)) !== j.originalVersion) throw changed();
  return sign(j.input);
}
export function proofFor(item: Source, row: Row) {
  const j = row.payload;
  return hash([
    item.id,
    item.owner_id,
    item.version,
    scriptHash(item),
    row.revision,
    j.stage,
    j.digest,
    j.objectVersion,
    j.output,
    j.source,
    j.rights,
    process.env.KKACHI_THREADS_ID,
  ]);
}
export async function videoPreview(item: Source): Promise<VideoPreview> {
  checkOwner(item);
  const row = await readJob(item.id, item.owner_id!);
  if (!row) return { revision: 0, version: item.version, stage: "empty" };
  const j = row.payload,
    stale = j.script !== scriptHash(item);
  const preview: VideoPreview = {
    revision: row.revision,
    version: item.version,
    stage: j.stage,
    stale,
    source: j.source,
    rights: j.rights,
    korean: j.korean,
    cues: j.cues,
    start: j.start,
    end: j.end,
    duration: j.duration,
    error: j.error,
  };
  if (j.stage === "ready") {
    try {
      checkLibrary(j);
      if (
        !j.output?.startsWith("kkachi/" + item.id + "/review-") ||
        !j.digest ||
        !j.objectVersion ||
        j.korean !== Boolean(j.cues.length) ||
        (await verifyObject(j.output, 100 * 1024 * 1024)) !== j.objectVersion
      )
        throw changed();
      preview.playback = await sign(j.output);
    } catch {
      return { ...preview, stage: "failed", error: "storage" };
    }
  }
  if (!stale && (j.stage === "ready" || j.stage === "text")) preview.proof = proofFor(item, row);
  return preview;
}
export async function reviewedMedia(item: Source, proof?: string) {
  const preview = await videoPreview(item);
  if (!proof || !preview.proof || proof !== preview.proof) throw changed();
  if (preview.stage === "text") return undefined;
  if (!preview.playback) throw invalid("자막 영상을 확인한 뒤 발행해 주세요.");
  return preview.playback;
}
async function fromLibrary(item: Source, entries = library()): Promise<Job | null> {
  const e = matchLibrary(item.metadata.claims, item.description ?? "", entries);
  if (!e) return null;
  return {
    stage: "queued",
    input: e.path,
    library: true,
    originalVersion: await verifyObject(e.path, 512 * 1024 * 1024),
    start: e.start,
    end: e.end,
    korean: e.korean,
    cues: [],
    source: e.source,
    rights: e.rights,
    script: scriptHash(item),
  };
}
// Run unattended only for this owner's new, private, explicitly tagged drafts.
// Never replace a human selection, including a text-only decision.
export async function discover() {
  const owner = settings();
  if (!owner || process.env.KKACHI_AUTO_PREPARE !== "true") return;
  const entries = library();
  if (!entries.length) return;
  const { data, error } = await createServiceSupabase()
    .from("os_records")
    .select("id,owner_id,metadata,title,description,status,version,os_threads_video_jobs(publication_id)")
    .eq("owner_id", owner)
    .eq("record_type", "content_publish")
    .eq("metadata->>space", "personal")
    .eq("metadata->>channel", "threads")
    .like("title", "[AI까치%")
    .eq("status", "draft")
    .is("archived_at", null)
    .is("os_threads_video_jobs", null)
    .order("updated_at", { ascending: false })
    .limit(100);
  if (error) throw invalid("원고를 찾지 못했습니다.");
  for (const item of data ?? []) {
    if (item.metadata.shared === "team" || !item.metadata.posts?.length) continue;
    try {
      const job = await fromLibrary(item, entries);
      if (job) return await writeJob(item.id, owner, 0, job);
    } catch {
      continue;
    }
  }
}
export async function changeVideo(item: Source, command: z.infer<typeof videoCommand>) {
  checkOwner(item);
  const { revision, version, input } = command,
    owner = item.owner_id!;
  if (item.version !== version || !["draft", "blocked"].includes(item.status)) throw changed();
  const row = await readJob(item.id, owner),
    old = row?.payload;
  if ((row?.revision ?? 0) !== revision) throw changed();
  const write = (job: Job) => writeJob(item.id, owner, revision, job);
  const script = scriptHash(item);
  if (input.action === "text") {
    if (videoSources(item.metadata.claims).length || (old && old.stage !== "text"))
      throw invalid("영상 원고는 글만 발행할 수 없어요.");
    await write({
      stage: "text",
      source: "",
      rights: "",
      input: "",
      start: 0,
      end: null,
      korean: false,
      cues: [],
      script,
    });
  } else if (input.action === "library") {
    const job = await fromLibrary(item);
    if (!job) throw invalid("일치하는 원본이 한 개일 때만 자동 연결합니다. 사용 가능한 MP4를 직접 선택해 주세요.");
    await write(job);
  } else if (input.action === "upload") {
    if (!validClip(input)) throw invalid("끝 시각은 시작보다 늦고 구간은 최대 5분이어야 해요.");
    const path = "kkachi/" + item.id + "/input-" + randomUUID() + ".mp4";
    const { data } = await bucket().createSignedUploadUrl(path, { upsert: false });
    if (!data) throw invalid("업로드를 준비하지 못했어요.");
    await write({
      stage: "upload",
      input: path,
      source: input.source,
      rights: input.rights,
      start: input.start,
      end: input.end,
      korean: input.korean,
      cues: [],
      script,
    });
    return { path, token: data.token, revision: revision + 1 };
  } else {
    if (!old || !row) throw changed();
    if (input.action === "finishUpload" && old.stage === "upload" && script === old.script) {
      await write({ ...old, originalVersion: await verifyObject(old.input, 512 * 1024 * 1024), stage: "queued" });
    } else if (
      input.action === "correct" &&
      old.stage === "ready" &&
      old.korean &&
      input.lines.length === old.cues.length
    ) {
      const cues = old.cues.map((c, i) => ({ ...c, ko: input.lines[i] }));
      await write({
        ...old,
        script,
        stage: "queued",
        output: undefined,
        objectVersion: undefined,
        digest: undefined,
        cues,
      });
    } else if (input.action === "retry" && old.stage === "ready" && old.script !== script) {
      await write({ ...old, script });
    } else if (
      input.action === "retry" &&
      (old.stage === "failed" || (old.stage === "working" && Date.now() - Date.parse(row.updated_at) > 30 * 60_000))
    ) {
      await write({
        ...old,
        script,
        stage: "queued",
        error: undefined,
        output: undefined,
        objectVersion: undefined,
        digest: undefined,
      });
    } else throw changed();
  }
  return { ok: true };
}
export async function oldestJob() {
  const owner = settings();
  if (!owner) throw changed();
  const { data, error } = await queue()
    .select("*")
    .eq("owner_id", owner)
    .eq("payload->>stage", "queued")
    .order("updated_at")
    .limit(1)
    .maybeSingle();
  if (error) throw changed();
  return data as Row | null;
}
