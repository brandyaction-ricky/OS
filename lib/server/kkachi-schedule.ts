import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ApiError } from "@/lib/http";
import { createServiceSupabase } from "@/lib/supabase/server";
import type { OsRecord } from "@/lib/record-types";
import { threadsPostsProblem, threadsClaimsProblem } from "@/lib/threads-posts";
import {
  currentSlot,
  freshAt,
  kkachiRule,
  liveScheduleEnabled,
  nextSlot,
  type Slot,
} from "@/lib/kkachi-schedule";
import { storyId } from "@/lib/kkachi-intake";
import { checkAccount, checkOwner, readJob, proofFor, reviewedMedia, scriptHash } from "./threads-video";
import { deliverClaimedThreads, threadsPublicationAccountKey, type Run } from "./threads-publication";
import { metaAccessToken, type MetaConnection } from "./meta-oauth";

type Approval = {
  id: string;
  publication_id: string;
  owner_id: string;
  source_version: number;
  video_revision: number;
  media_proof: string;
  account_key: string;
  external_account_id: string;
  due_at: string;
};
export const command = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("approve"),
      version: z.number().int().positive(),
      due: z.string().datetime(),
      accountKey: z.string().regex(/^[0-9a-f]{64}$/),
      proof: z.string().regex(/^[0-9a-f]{64}$/),
      consent: z.literal("approve-reviewed-video-and-thread-at-20-kst"),
    })
    .strict(),
  z
    .object({
      action: z.literal("cancel"),
      version: z.number().int().positive(),
      approval: z.string().uuid(),
    })
    .strict(),
]);
type Command = z.infer<typeof command>;
const changed = () =>
  new ApiError(
    409,
    "KKACHI_SLOT_CHANGED",
    "원고, 영상, 계정 또는 예약 시간이 바뀌었어요. 새로고침 후 다시 확인해 주세요.",
  );
const unavailable = () =>
  new ApiError(503, "KKACHI_SLOT_UNAVAILABLE", "예약 상태를 확인하지 못했어요. 새로고침해 주세요.");
const stop = (message: string) => new ApiError(409, "KKACHI_NOT_ELIGIBLE", message);
const off = "여기는 검수 전용이에요. 이 화면에서는 예약하거나 게시할 수 없어요.";
const already = "이 시간에는 이미 다른 원고가 예약돼 있어요. 기존 예약을 취소한 뒤 다시 시도해 주세요.";
const table = () => createServiceSupabase().from("os_kkachi_approvals");
const enabled = () => liveScheduleEnabled(process.env);
const news = (source: OsRecord) => {
  checkOwner(source);
  if (!source.metadata.kkachiNews || source.archived_at || source.record_type !== "content_publish")
    throw changed();
};

async function validate(source: OsRecord, due: string) {
  news(source);
  if (!enabled()) throw stop(off);
  const m = source.metadata,
    owner = source.owner_id!;
  if (
    !["draft", "blocked"].includes(source.status) ||
    typeof m.kkachiNews !== "string" ||
    storyId(owner, m.kkachiNews) !== source.id ||
    threadsPostsProblem(m.posts, 2) ||
    threadsClaimsProblem(m.posts, m.claims)
  )
    throw stop("본문과 답글, 출처를 다시 확인해 주세요.");
  if (!freshAt(m.kkachiDate, due, Date.now()))
    throw stop("이 시간에는 공개 후 72시간이 지나 예약할 수 없어요.");
  const db = createServiceSupabase();
  const [job, account] = await Promise.all([
    readJob(source.id, owner),
    db
      .from("os_meta_connections")
      .select("*")
      .eq("platform", "threads")
      .eq("owner_id", owner)
      .eq("external_account_id", process.env.KKACHI_THREADS_ID!)
      .maybeSingle(),
  ]);
  const media = job?.payload,
    screening = media?.screening;
  if (
    !job ||
    !media ||
    !screening ||
    screening.rule !== kkachiRule ||
    screening.originalAudio !== true ||
    !/^[0-9a-f]{64}$/.test(screening.digest) ||
    screening.rendered !== media.digest ||
    screening.publishedAt !== m.kkachiDate ||
    media.stage !== "ready" ||
    media.source !== m.kkachiNews ||
    !media.korean ||
    !media.cues?.length ||
    !media.cues.every((c) => /[가-힣]/.test(c.ko)) ||
    !media.rights?.trim() ||
    media.script !== scriptHash(source)
  )
    throw stop("현재 원고와 자막 영상의 재검수가 필요해요. 원음과 사용 권한도 확인해 주세요.");
  const connection = account.data as MetaConnection | null;
  if (account.error) throw unavailable();
  if (
    !connection ||
    !checkAccount(source, connection) ||
    connection.owner_id !== owner ||
    connection.status !== "connected" ||
    connection.account_type === "MOCK" ||
    !connection.scopes?.includes("threads_content_publish") ||
    !(Date.parse(connection.token_expires_at) > Math.max(Date.parse(due), Date.now()))
  )
    throw stop("내 계정에서 @ai.kkachi 연결과 게시 권한을 확인해 주세요.");
  if (!metaAccessToken(connection)) throw stop("계정 연결을 확인해 주세요.");
  const proof = proofFor(source, job),
    firstVideo = await reviewedMedia(source, proof);
  if (!firstVideo) throw changed();
  return {
    connection,
    firstVideo,
    params: {
      p_owner: owner,
      p_record: source.id,
      p_version: source.version,
      p_revision: job.revision,
      p_proof: proof,
      p_external: connection.external_account_id,
      p_account_key: threadsPublicationAccountKey(connection),
      p_connected: connection.updated_at,
      p_due: due,
    },
  };
}
export async function getSlot(source: OsRecord): Promise<Slot> {
  news(source);
  if (!enabled() && process.env.VERCEL_ENV !== "production") return { state: "off", message: off };
  const { data, error } = await table()
    .select("id,due_at,source_version,media_proof,account_key")
    .eq("publication_id", source.id)
    .eq("owner_id", source.owner_id!)
    .eq("state", "approved")
    .maybeSingle();
  if (error) throw unavailable();
  const due = data ? new Date(data.due_at).toISOString() : nextSlot(Date.now());
  const base = { due, version: source.version, approval: data?.id };
  try {
    if (data && Date.parse(due) + 60000 <= Date.now())
      throw stop("예정 시간이 지났어요. 뒤늦게 올리지 않습니다.");
    if (!enabled()) throw stop("자동 발행이 꺼져 있어요.");
    const { params } = await validate(source, due);
    if (data) {
      if (
        data.source_version !== source.version ||
        data.media_proof !== params.p_proof ||
        data.account_key !== params.p_account_key
      )
        throw changed();
      return { ...base, state: "approved" };
    }
    const other = await table()
      .select("id")
      .eq("external_account_id", params.p_external)
      .eq("due_at", due)
      .in("state", ["approved", "claimed"])
      .maybeSingle();
    if (other.error) throw unavailable();
    if (other.data) throw stop(already);
    return {
      ...base,
      state: "available",
      proof: params.p_proof,
      accountKey: params.p_account_key,
    };
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    return { ...base, state: data ? "held" : "blocked", message: e.message };
  }
}
export async function changeSlot(source: OsRecord, input: Command): Promise<Slot> {
  news(source);
  if (source.version !== input.version || process.env.VERCEL_ENV !== "production") throw changed();
  const db = createServiceSupabase();
  if (input.action === "cancel") {
    const result = await db.rpc("os_kkachi_schedule_command", {
      p_action: "cancel",
      p_owner: source.owner_id,
      p_record: source.id,
      p_id: input.approval,
      p_version: source.version,
      p_revision: null,
      p_proof: null,
      p_external: null,
      p_account_key: null,
      p_connected: null,
      p_due: null,
    });
    if (result.error || result.data?.state !== "cancelled") throw changed();
    return {
      state: "blocked",
      message: "예약을 취소했어요. 다시 예약하려면 새로고침해 주세요.",
    };
  }
  if (input.due !== nextSlot(Date.now())) throw changed();
  const { params } = await validate(source, input.due);
  if (input.proof !== params.p_proof || input.accountKey !== params.p_account_key) throw changed();
  const { data, error } = await db.rpc("os_kkachi_schedule_command", {
    ...params,
    p_action: "approve",
  });
  if (error?.code === "23505") throw stop(already);
  if (error || data?.state !== "approved" || !data.approval) throw changed();
  return {
    state: "approved",
    due: input.due,
    approval: data.approval,
    version: source.version,
  };
}

// Only the authenticated OS cron enters here. No actor, content, date or account comes from its caller.
export async function runDue() {
  const due = currentSlot(Date.now());
  if (!due || !enabled()) return "off";
  const db = createServiceSupabase();
  const query = await table()
    .select("*")
    .eq("state", "approved")
    .eq("owner_id", process.env.KKACHI_OWNER_ID!)
    .eq("external_account_id", process.env.KKACHI_THREADS_ID!)
    .eq("due_at", due)
    .maybeSingle();
  if (query.error) throw unavailable();
  const slot = query.data as Approval | null;
  if (!slot) return "empty";
  const source = await db
    .from("os_records")
    .select("*")
    .eq("id", slot.publication_id)
    .eq("owner_id", slot.owner_id)
    .eq("version", slot.source_version)
    .is("archived_at", null)
    .maybeSingle();
  if (source.error) throw unavailable();
  if (!source.data) return "changed";
  const { params, connection, firstVideo } = await validate(source.data, due);
  if (
    params.p_revision !== slot.video_revision ||
    params.p_proof !== slot.media_proof ||
    params.p_account_key !== slot.account_key ||
    currentSlot(Date.now()) !== due
  )
    return "changed";
  const operation = randomUUID();
  const { data, error } = await db.rpc("os_kkachi_schedule_command", {
    ...params,
    p_action: "claim",
    p_id: slot.id,
    p_operation: operation,
  });
  if (error || !data) throw changed();
  const run = data as Run;
  if (
    run.operation_id !== operation ||
    run.mode !== "live" ||
    run.publication_id !== slot.publication_id ||
    run.owner_id !== slot.owner_id ||
    JSON.stringify(run.posts) !== JSON.stringify(source.data.metadata.posts) ||
    !enabled() ||
    currentSlot(Date.now()) !== due
  )
    throw changed();
  await deliverClaimedThreads(run, connection, firstVideo);
  return "published";
}
