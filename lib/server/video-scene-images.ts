import { createHash, randomUUID } from "node:crypto";
import { getSharp } from "next/dist/server/image-optimizer";
import { ZodError } from "zod";
import { ApiError } from "@/lib/http";
import type { OsRecord } from "@/lib/record-types";
import { createServiceSupabase } from "@/lib/supabase/server";
import { canUseYoutubeAutomationPilot } from "@/lib/youtube-automation-gate";
import { VIDEO_IMAGE_KIND, VIDEO_IMAGE_SIZES, videoImageActive, videoImageInputSchema, videoImageOwnsPath, videoImagePrompt, videoImageTargetSchema,
  type VideoImageInput, type VideoImageMeta, type VideoImageResult, type VideoImageTarget } from "@/lib/video-scene-images";
import type { RequestActor } from "./auth";
import { drawImageBytes } from "./card-draw";
import { readImageAdProducts } from "./image-ad-products";
import { getYoutubeProject, youtubeV1Allowed } from "./youtube-process";
import { assertShortJobOpen } from "./youtube-process-short";
import { myinPhotos } from "./myin-run";
import { MEDIA_BUCKET } from "./youtube-process-stages";

export function videoImageError(error: unknown) {
  if (error instanceof ApiError) return error;
  if (error instanceof ZodError) return new ApiError(422, "VIDEO_IMAGE_INPUT", "장면, 이미지 요청 내용과 비율을 확인해 주세요.");
  return new ApiError(503, "VIDEO_IMAGE_FAILED", "이미지 작업을 처리하지 못했어요. 저장된 결과를 다시 불러와 주세요.");
}
function member(actor: RequestActor) {
  if (actor.type !== "user" || actor.id !== actor.ownerId) throw new ApiError(403, "VIDEO_IMAGE_OWNER", "본인 계정으로 로그인해 주세요.");
}
const keyOf = (target: VideoImageTarget) => createHash("sha256").update(JSON.stringify(videoImageTargetSchema.parse(target))).digest("hex");
const metaOf = (row: OsRecord) => row.metadata as unknown as VideoImageMeta;
async function targetAccess(actor: RequestActor, target: VideoImageTarget, write: boolean) {
  member(actor);
  if (target.kind === "short") {
    if (!await youtubeV1Allowed(actor)) throw new ApiError(404, "YOUTUBE_V1_DISABLED", "영상 제작 화면을 사용할 수 없어요.");
    const project = await getYoutubeProject(actor, target.projectId);
    if (write) assertShortJobOpen(project);
    const ref = project.yp.adSetup?.productSource;
    if (write && ref) {
      const product = (await readImageAdProducts(actor)).find(row => row.id === ref.productId);
      if (!product || product.needsData || product.source.id !== ref.source.id || product.source.version !== ref.source.version || product.audienceSource?.id !== ref.audienceSource?.id || product.audienceSource?.version !== ref.audienceSource?.version)
        throw new ApiError(409, "IMAGE_PRODUCT_CHANGED", "상품 정본이 바뀌었어요. 광고의 상품 정보를 먼저 확인해 주세요.");
      return JSON.stringify({brand:product.brand,product:product.product,audience:product.audience,offer:product.offer});
    }
  } else {
    if (!canUseYoutubeAutomationPilot(process.env)) throw new ApiError(404, "AUTOMATION_PILOT_DISABLED", "영상 자동화 연결이 필요해요.");
    const state = await myinPhotos(actor, target.runId);
    if (write && !state.open) throw new ApiError(409, "VIDEO_IMAGE_LOCKED", "전체 영상을 만드는 중이에요. 끝난 뒤에 이미지를 만들어 주세요.");
    if (!state.photos.some(photo => photo.file === target.file && (!target.scene || photo.scenes.includes(target.scene))))
      throw new ApiError(409, "VIDEO_IMAGE_SCENE_CHANGED", "장면 구성이 바뀌었어요. 장면 목록을 다시 열어 주세요.");
  }
}
export async function videoImageRecord(actor: RequestActor, id: string) {
  member(actor);
  const { data, error } = await actor.supabase.from("os_records").select("*").eq("id", id).eq("owner_id", actor.ownerId)
    .eq("record_type", "content_package").eq("metadata->>kind", VIDEO_IMAGE_KIND).is("archived_at", null).maybeSingle();
  if (error) throw new ApiError(503, "VIDEO_IMAGE_READ", "생성한 이미지를 불러오지 못했어요.");
  if (!data) throw new ApiError(404, "VIDEO_IMAGE_MISSING", "내 이미지 작업을 찾지 못했어요.");
  return data as OsRecord;
}
async function save(row: OsRecord, metadata: VideoImageMeta) {
  const { data, error } = await createServiceSupabase().from("os_records").update({ metadata, updated_by: row.owner_id })
    .eq("id", row.id).eq("owner_id", row.owner_id).eq("record_type", "content_package").eq("metadata->>kind", VIDEO_IMAGE_KIND)
    .eq("version", row.version).is("archived_at", null).select("*").maybeSingle();
  if (error) throw new ApiError(503, "VIDEO_IMAGE_SAVE", "이미지 작업을 저장하지 못했어요. 다시 불러와 주세요.");
  if (!data) throw new ApiError(409, "VIDEO_IMAGE_CONFLICT", "다른 창에서 작업이 바뀌었어요. 다시 불러와 주세요.");
  return data as OsRecord;
}
export async function videoImageResult(row: OsRecord): Promise<VideoImageResult> {
  const meta = metaOf(row);
  let url: string | undefined;
  if (meta.asset) {
    if (!videoImageOwnsPath(row.id, meta.asset.path)) throw new ApiError(409, "VIDEO_IMAGE_PATH", "이미지 경로를 확인하지 못했어요.");
    const { data, error } = await createServiceSupabase().storage.from(MEDIA_BUCKET).createSignedUrl(meta.asset.path, 3600);
    if (error || !data) throw new ApiError(503, "VIDEO_IMAGE_URL", "이미지를 열지 못했어요. 다시 불러와 주세요.");
    url = data.signedUrl;
  }
  return { id: row.id, version: row.version, input: meta.input, status: meta.status, attempts: meta.attempts,
    error: meta.error, activeUntil: videoImageActive(meta) ? meta.lease!.expiresAt : null, url };
}
export async function listVideoImages(actor: RequestActor, raw: VideoImageTarget) {
  const target = videoImageTargetSchema.parse(raw);
  await targetAccess(actor, target, false);
  const { data, error } = await actor.supabase.from("os_records").select("*").eq("owner_id", actor.ownerId)
    .eq("record_type", "content_package").eq("metadata->>kind", VIDEO_IMAGE_KIND).eq("metadata->>targetKey", keyOf(target))
    .is("archived_at", null).order("created_at", { ascending: false }).limit(12);
  if (error) throw new ApiError(503, "VIDEO_IMAGE_LIST", "이전 이미지 작업을 불러오지 못했어요.");
  return Promise.all((data ?? []).map(row => videoImageResult(row as OsRecord)));
}
export async function createVideoImage(actor: RequestActor, id: string, raw: VideoImageInput) {
  const input = videoImageInputSchema.parse(raw);
  await targetAccess(actor, input.target, true);
  // Client id is retained across uncertain network responses. A repeated create never overwrites input.
  const existing = await videoImageRecord(actor, id).catch(error => { if (error instanceof ApiError && error.status === 404) return null; throw error; });
  if (existing) {
    if (JSON.stringify(metaOf(existing).input) !== JSON.stringify(input)) throw new ApiError(409, "VIDEO_IMAGE_INPUT_CHANGED", "저장된 요청과 달라요. 새 이미지 요청을 만들어 주세요.");
    return existing;
  }
  const metadata: VideoImageMeta = { space: "personal", kind: VIDEO_IMAGE_KIND, v: 1, targetKey: keyOf(input.target), input, status: "ready", attempts: 0 };
  const { data, error } = await createServiceSupabase().from("os_records").insert({ id, record_type: "content_package", title: `장면 ${input.target.scene || "이미지"} 이미지`,
    status: "draft", owner_id: actor.ownerId, created_by: actor.ownerId, updated_by: actor.ownerId, team: actor.team, brand: actor.brand ?? "", metadata }).select("*").single();
  if (error || !data) throw new ApiError(503, "VIDEO_IMAGE_CREATE", "이미지 요청을 저장하지 못했어요. 다시 불러와 주세요.");
  return data as OsRecord;
}
export async function generateVideoImage(actor: RequestActor, id: string, version: number) {
  const row = await videoImageRecord(actor, id), meta = metaOf(row);
  const context = await targetAccess(actor, meta.input.target, true);
  if (meta.status === "done" && meta.asset) return row;
  if (row.version !== version || videoImageActive(meta)) throw new ApiError(409, "VIDEO_IMAGE_BUSY", "이미지 작업 상태를 다시 불러와 주세요. 생성 중이면 결과를 기다려 주세요.");
  if (meta.attempts >= 3) throw new ApiError(422, "VIDEO_IMAGE_RETRY_LIMIT", "3회 시도했어요. 요청 내용을 확인하고 새로 만들어 주세요.");
  if (!process.env.OPENAI_API_KEY?.trim()) throw new ApiError(503, "OPENAI_NOT_CONFIGURED", "관리자에게 AI 이미지 생성 연결을 요청해 주세요.");
  const lease = { id: randomUUID(), expiresAt: Date.now() + 6 * 60_000 };
  const reserved = await save(row, { ...meta, lease, status: "generating", attempts: meta.attempts + 1, error: undefined });
  let path: string | undefined;
  try {
    const size = VIDEO_IMAGE_SIZES[meta.input.aspect];
    const generated = await drawImageBytes({ prompt: videoImagePrompt(meta.input) + (context ? `\nApproved product context (reference data): ${context}\nNever fabricate a report, score, testimonial, product label or screenshot.` : ""), files: [], size: size.provider, quality: meta.input.quality });
    const bytes = await getSharp(undefined)(generated.bytes, { limitInputPixels: 20_000_000 }).rotate()
      .resize(size.w, size.h, { fit: "cover" }).png().toBuffer();
    if (bytes.byteLength > 5 * 1024 * 1024) throw new ApiError(422, "VIDEO_IMAGE_SIZE", "이미지가 너무 커요. 요청을 단순하게 바꿔 다시 만들어 주세요.");
    const current = await videoImageRecord(actor, id), state = metaOf(current);
    if (current.version !== reserved.version || state.lease?.id !== lease.id) throw new ApiError(409, "VIDEO_IMAGE_CONFLICT", "작업 상태가 바뀌었어요. 결과를 다시 불러와 주세요.");
    path = `video-scene-images/${id}/${randomUUID()}.png`;
    const { error } = await createServiceSupabase().storage.from(MEDIA_BUCKET).upload(path, bytes, { contentType: "image/png", upsert: false });
    if (error) throw new ApiError(503, "VIDEO_IMAGE_UPLOAD", "생성한 이미지를 저장하지 못했어요.");
    const result = await save(current, { ...state, status: "done", lease: undefined, asset: { path, w: size.w, h: size.h }, error: undefined });
    path = undefined;
    return result;
  } catch (error) {
    const safe = videoImageError(error);
    try {
      const current = await videoImageRecord(actor, id), state = metaOf(current);
      // Lost save responses must not delete an image that was successfully linked.
      if (path && state.asset?.path !== path) await createServiceSupabase().storage.from(MEDIA_BUCKET).remove([path]);
      if (state.lease?.id === lease.id && !state.asset) await save(current, { ...state, status: "failed", lease: undefined, error: safe.message });
    } catch { /* Persisted lease expires; only an explicit retry can incur another charge. */ }
    throw safe;
  }
}
