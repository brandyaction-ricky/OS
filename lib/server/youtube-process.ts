import { readImageAdProducts } from "./image-ad-products";
import { imageBriefMatchesProduct } from "@/lib/image-creative/products";
import { adSetupSchema } from "@/lib/ad-production-schema";
import { z } from "zod";
import { finishedCardPublication } from "@/lib/cardnews/cards";
import { cardListSummary, CATEGORY_IDS, type CardCategory } from "@/lib/cardnews/categories";
import { stageData } from "@/lib/youtube-process/stages";
import { overviewRows } from "@/lib/youtube-process/overview";
import { ApiError } from "@/lib/http";
import { createServiceSupabase } from "@/lib/supabase/server";
import { authenticateRequest, type RequestActor } from "./auth";
import { youtubeV1AllowedFor, youtubeV1Enabled, youtubeV1Users } from "@/lib/youtube-process/gate";
import { channelMovable, mayTrash, roleMissing, roleMovable, newProjectMeta, projectFromRecord, projectName, TOPIC_FIELD_OF, topicFieldEditable, topicLines, topicMissing, refsMissing, YP_MAX_LINES, type YpGate, type YpMeta, type YpProject, type YpTopic } from "@/lib/youtube-process/project";
import { applyGateAction, confirmTab, dueReminders, GateError, nextRemindAt, quietHours, type YpApproverAction, type YpGateInput } from "@/lib/youtube-process/confirm";
import { isDesignatedApprover } from "./document-proposals";
import { dueReviewers, kstDay, type YpReviewer } from "@/lib/youtube-process/reviewers";
import { readChannelStyles } from "./youtube-channel-styles";
import { channelAdSetup } from "@/lib/ad-quick-start";
import { channelOf } from "@/lib/youtube-process/channel-style";
import { directionOpen, GIVES_MAX, nextDirection, PROMISE_MAX, type YpDirection } from "@/lib/youtube-process/direction";
import { randomUUID } from "node:crypto";

const COLUMNS = "id,version,title,assignee_id,owner_id,updated_at,metadata";
const ref = z.object({ url: z.string().url().max(300), videoId: z.string().max(20).optional(), title: z.string().max(200).optional() }).strict();
const topicFields = {
  title: z.string().max(4000),
  // A 카드뉴스 is made only through /api/v1/content/youtube/cards (its cards record is made with it); no video turns into one.
  kind: z.enum(["live", "anim", "short"]).nullable(),
  target: z.string().max(300),
  note: z.string().max(2000),
  refs: z.array(ref).max(50),
  refsWhy: z.string().max(2000),
  purpose: z.enum(["ad"]).nullable(),
  role: z.enum(["유입형", "전환형", "판매형"]).nullable(),
  /** 영상 방향: only the parts sent change; a blank clears one. */
  direction: z.object({ gives: z.string().trim().max(GIVES_MAX), promise: z.string().trim().max(PROMISE_MAX) }).partial().strict(),
  /** The 채널 카드 (다채널 1단계); null puts it back on the 기본 채널. */
  channel: z.string().uuid().nullable(),
  assigneeId: z.string().uuid().nullable(),
};
export const projectCreateSchema = z.object({...topicFields, adSetup:adSetupSchema, isTest:z.boolean()}).partial().strict();
export const projectPatchSchema = z.object({ ...topicFields, isTest: z.boolean(), cardCategory: z.enum(CATEGORY_IDS as [CardCategory, ...CardCategory[]]).nullable(), expectedVersion: z.number().int().positive() }).partial().required({ expectedVersion: true }).strict();
export const gateActionSchema = z.object({ action: z.enum(["confirm", "request", "cancel", "reopen"]), expectedVersion: z.number().int().positive(), reply: z.string().max(200).optional(), to: z.string().uuid().optional() }).strict();
// note: the 대표 leaves a note on a step the PD confirmed (owner decision 2026-10-26); it changes nothing else.
export const confirmActionSchema = z.object({ action: z.enum(["ok", "changes", "hold", "revert", "note"]), expectedVersion: z.number().int().positive(),
  fields: z.array(z.string().max(40)).max(20).optional(), memo: z.string().max(1000).optional(), reason: z.string().max(300).optional() }).strict();
export const confirmTabSchema = z.enum(["self", "wait", "done", "hold", "shorts"]);

/** Whether v1 is on for this person: everyone, a listed id, or a listed "approver" who is the company approver. */
export async function youtubeV1Allowed(actor: RequestActor) {
  if (youtubeV1AllowedFor(actor.ownerId)) return true;
  return youtubeV1Enabled() && youtubeV1Users().includes("approver") && actor.type === "user" && await isDesignatedApprover(actor.ownerId);
}

/** Every 유튜브 공정 v1 route: a signed-in staff member, and only while the switch is on for them. */
export async function youtubeActor(request: Request) {
  const actor = await authenticateRequest(request);
  if (!(await youtubeV1Allowed(actor))) throw new ApiError(404, "YOUTUBE_V1_DISABLED", "유튜브 공정 화면을 사용할 수 없습니다.");
  return actor;
}

export const readFailed = () => new ApiError(503, "YOUTUBE_PROJECT_READ_FAILED", "프로젝트를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.");
export const conflict = () => new ApiError(409, "RECORD_VERSION_CONFLICT", "다른 사람이 먼저 고쳤어요. 새로 불러와 주세요.");

function asProject(row: Parameters<typeof projectFromRecord>[0] | null) {
  const project = row && projectFromRecord(row);
  if (!project) throw new ApiError(404, "YOUTUBE_PROJECT_NOT_FOUND", "프로젝트를 찾지 못했습니다.");
  return project;
}

/** Older completed cards stored the post only in their cards record. Read the evidence, retaining its original date. */
export async function withLegacyCardEvidence(supabase: RequestActor["supabase"], projects: YpProject[], includeCardSummary = false) {
  const cardsById = new Map(projects.filter(project => project.yp.topic.type === "card" && (includeCardSummary || (project.yp.stage === "done" && !project.yp.cardPublication))).map(project => [project.id, project]));
  const ids = [...cardsById.keys()];
  if (!ids.length) return projects;
  const enriched = new Map<string, YpProject>();
  for (let offset = 0; offset < ids.length; offset += 60) {
    const { data, error } = await supabase.from("os_records").select("parent_id,metadata").eq("record_type", "content_package").eq("metadata->>packageKind", "yp_cards")
      .in("parent_id", ids.slice(offset, offset + 60)).is("archived_at", null).order("updated_at", { ascending: false });
    if (error) throw readFailed();
    for (const row of data ?? []) {
      const project = cardsById.get(row.parent_id);
      if (!project || enriched.has(project.id)) continue;
      const cards = stageData("cards", row.metadata?.yp, "card");
      const legacy = project.yp.stage === "done" && !project.yp.cardPublication && cards.exported?.url && !cards.exported.posts
        ? finishedCardPublication(cards, cards.exported.at) : undefined;
      enriched.set(project.id, { ...project, ...(legacy ? { yp: { ...project.yp, cardPublication: legacy } } : {}),
        ...(includeCardSummary ? { cardSummary: cardListSummary(cards, project.yp.stage) } : {}) });
    }
  }
  return projects.map(project => enriched.get(project.id) ?? project);
}

// ponytail: up to 500 projects per read; page by contentUpdatedAt when the list outgrows it.
export async function listYoutubeProjects(actor: RequestActor, includeCardSummary = false) {
  const { data, error } = await actor.supabase.from("os_records").select(COLUMNS)
    .eq("record_type", "content_topic").eq("metadata->>workflow", "youtube_v1").is("archived_at", null).limit(500);
  if (error) throw readFailed();
  return withLegacyCardEvidence(actor.supabase, (data ?? []).map(row => projectFromRecord(row)).filter((project): project is YpProject => Boolean(project)), includeCardSummary);
}

export async function getYoutubeProject(actor: RequestActor, id: string) {
  const { data, error } = await actor.supabase.from("os_records").select(COLUMNS)
    .eq("id", id).eq("record_type", "content_topic").is("archived_at", null).maybeSingle();
  if (error) throw readFailed();
  const [project] = await withLegacyCardEvidence(actor.supabase, [asProject(data)]);
  return project;
}

async function assertAssignee(actor: RequestActor, assigneeId: string | null | undefined) {
  if (!assigneeId) return;
  // Profiles are read with the service client, like the members list; only the active flag is used.
  const { data, error } = await createServiceSupabase().from("os_profiles").select("id,is_active").eq("id", assigneeId).maybeSingle();
  if (error || !data?.is_active) throw new ApiError(400, "ASSIGNEE_INVALID", "담당 PD는 활동 중인 구성원에서 골라 주세요.");
}

/** A channel picked must be one of the 채널 카드. */
export async function assertChannel(channel: string | null | undefined) {
  if (channel && !(await readChannelStyles()).styles.some(style => style.id === channel)) throw new ApiError(400, "CHANNEL_INVALID", "채널을 다시 골라 주세요. 채널/링크 관리 › 채널에 없는 채널이에요.");
}

export async function insertProject(actor: RequestActor, title: string, assigneeId: string | null, meta: ReturnType<typeof newProjectMeta>) {
  const { data, error } = await actor.supabase.from("os_records").insert({
    record_type: "content_topic", title, description: "", status: "planned", priority: "normal",
    metadata: { ...meta, origin: "own" }, assignee_id: assigneeId,
    owner_id: actor.id, created_by: actor.id, updated_by: actor.id, team: actor.team,
  }).select(COLUMNS).single();
  if (error || !data) throw new ApiError(400, "YOUTUBE_PROJECT_CREATE_FAILED", "프로젝트를 만들지 못했습니다.");
  return asProject(data);
}

export async function saveProject(actor: RequestActor, project: YpProject, expectedVersion: number, changes: { title?: string; assigneeId?: string | null; yp?: YpMeta }) {
  const payload: Record<string, unknown> = { updated_by: actor.id };
  if (changes.title !== undefined) payload.title = changes.title;
  if (changes.assigneeId !== undefined) payload.assignee_id = changes.assigneeId;
  if (changes.yp) {
    // Keep every other metadata key (origin and anything a later step adds).
    const { data: current } = await actor.supabase.from("os_records").select("metadata").eq("id", project.id).maybeSingle();
    payload.metadata = { ...(current?.metadata ?? {}), workflow: "youtube_v1", yp: changes.yp };
  }
  const { data, error } = await actor.supabase.from("os_records").update(payload)
    .eq("id", project.id).eq("version", expectedVersion).is("archived_at", null).select(COLUMNS).maybeSingle();
  if (error) throw new ApiError(400, "YOUTUBE_PROJECT_UPDATE_FAILED", "프로젝트를 저장하지 못했습니다.");
  if (!data) throw conflict();
  return asProject(data);
}

/** The channel's 기본 상품 for a new ad (D3); a read failure leaves it empty, and the 대본 확정 then asks for the product. */
async function defaultAdSetup(actor: RequestActor, channel: string | null | undefined) {
  try {
    const [products, { styles }] = await Promise.all([readImageAdProducts(actor), readChannelStyles()]);
    return channelAdSetup(products, channelOf(styles, channel ?? null)?.column, `ad-${randomUUID()}`);
  } catch { return null; }
}

export async function createYoutubeProject(actor: RequestActor, input: z.infer<typeof projectCreateSchema>) {
  await assertAssignee(actor, input.assigneeId);
  await assertChannel(input.channel);
  const direction = input.direction ? nextDirection(undefined, input.direction) : undefined;
  const topic: YpTopic = { type: input.kind ?? null, target: input.target ?? "", note: input.note ?? "", refs: input.refs ?? [], ...(input.refsWhy ? { refsWhy: input.refsWhy } : {}),
    ...(input.purpose ? { purpose: input.purpose } : {}), ...(input.channel ? { channel: input.channel } : {}), ...(input.role ? { role: input.role } : {}), ...(direction ? { direction } : {}) };
  // 4-2: no PD picked means the person who wrote the topic.
  const meta = newProjectMeta(topic, new Date().toISOString());
  if (input.adSetup) {
    if (topic.purpose !== "ad" || topic.type !== "short" || !input.adSetup.aspects.includes("9x16")) throw new ApiError(422,"AD_SETUP_INVALID","영상 광고는 세로 9:16 원본이 필요해요.");
    if (input.adSetup.productSource) {
      const setup = input.adSetup, products = await readImageAdProducts(actor);
      if (!imageBriefMatchesProduct({product:setup.product,brand:setup.brand ?? "",audience:setup.audience ?? "",offer:setup.offer ?? "",objective:setup.goal,funnel:"",facts:setup.evidence,productSource:setup.productSource}, products.find(row => row.id === setup.productSource!.productId)))
        throw new ApiError(409,"IMAGE_PRODUCT_CHANGED","상품 정본이 바뀌었어요. 최신 상품 정보를 다시 선택해 주세요.");
    }
    meta.yp.adSetup = input.adSetup;
  } else if (topic.purpose === "ad" && topic.type === "short") {
    const setup = await defaultAdSetup(actor, topic.channel);
    if (setup) meta.yp.adSetup = setup;
  }
  if (input.isTest) meta.yp.isTest = true;
  return insertProject(actor, input.title ?? "", input.assigneeId ?? actor.ownerId, meta);
}

export async function updateYoutubeProject(actor: RequestActor, id: string, input: z.infer<typeof projectPatchSchema>) {
  const project = await getYoutubeProject(actor, id);
  if (project.version !== input.expectedVersion) throw conflict();
  const { expectedVersion, assigneeId, isTest, cardCategory, ...fields } = input;
  if (cardCategory !== undefined) {
    if ((fields.kind === undefined ? project.yp.topic.type : fields.kind) !== "card") throw new ApiError(400, "NOT_A_CARD", "카드뉴스의 카테고리만 바꿀 수 있어요.");
    if (!mayTrash(project, actor.ownerId, actor.role === "admin")) throw new ApiError(403, "CARD_CATEGORY_DENIED", "만든 사람 · 담당 PD · 관리자만 카테고리를 바꿀 수 있어요.");
  }
  if (isTest !== undefined && !mayTrash(project, actor.ownerId, actor.role === "admin")) throw new ApiError(403, "TEST_FLAG_DENIED", "만든 사람 · 담당 PD · 관리자만 테스트 콘텐츠 표시를 바꿀 수 있어요.");
  const keys = Object.keys(fields) as (keyof typeof TOPIC_FIELD_OF)[];
  // 4-1: anyone may change the PD; topic fields lock while a confirm waits or after it, and after 수정 요청 only the ticked ones open.
  // 채널 옮기기 (대표 2026-12-14 「3개 채널을 다 관리할 수 있게」): the channel is where a video is filed, so its maker · PD · an admin may
  // move it at any step before upload (a video made under 브랜디액션 before its channel had a card goes to its own channel).
  const directionParts = Object.keys(fields.direction ?? {}) as (keyof YpDirection)[], open = directionOpen(project);
  if (directionParts.some(part => !open.includes(part))) throw new ApiError(409, "DIRECTION_LOCKED", "기획안 컨펌 뒤에는 비어 있는 「해 주는 일」만 채울 수 있어요. 방향을 바꾸려면 기획안을 다시 열어 주세요.");
  const locked = keys.filter(key => key !== "direction" && !topicFieldEditable(project, key) && !(key === "channel" && channelMovable(project, actor.ownerId, actor.role === "admin")) && !(key === "role" && roleMovable(project)));
  if (locked.length) {
    const gate = project.yp.gates.topic;
    throw gate.state === "wait" ? new ApiError(409, "GATE_WAITING", "대표 컨펌을 기다리는 중이라 고칠 수 없어요. 요청을 취소하면 고칠 수 있어요.")
      : gate.state === "changes" ? new ApiError(409, "FIELD_LOCKED", "대표가 수정 요청에서 고른 칸만 고칠 수 있어요.")
      : new ApiError(409, "STAGE_LOCKED", "주제는 컨펌을 받아 확정됐어요.");
  }
  await assertAssignee(actor, assigneeId);
  await assertChannel(fields.channel);
  const topic = project.yp.topic;
  const purpose = fields.purpose !== undefined ? fields.purpose : topic.purpose, channel = fields.channel !== undefined ? fields.channel : topic.channel, role = fields.role !== undefined ? fields.role : topic.role;
  const direction = fields.direction ? nextDirection(topic.direction, fields.direction) : topic.direction;
  const yp: YpMeta | undefined = keys.length ? {
    ...project.yp,
    topic: { type: fields.kind !== undefined ? fields.kind : topic.type, target: fields.target ?? topic.target, note: fields.note ?? topic.note, refs: fields.refs ?? topic.refs,
      ...((fields.refsWhy ?? topic.refsWhy) ? { refsWhy: fields.refsWhy ?? topic.refsWhy } : {}),
      ...(purpose ? { purpose } : {}), ...(channel ? { channel } : {}), ...(role ? { role } : {}), ...(direction ? { direction } : {}) },
    contentUpdatedAt: new Date().toISOString(),
  } : undefined;
  // 「숏폼 쓰임: 광고」 picked on a 숏폼 with no product yet: the channel's 기본 상품 (D3). One chosen before is kept.
  if (yp && yp.topic.purpose === "ad" && yp.topic.type === "short" && !yp.adSetup) {
    const setup = await defaultAdSetup(actor, yp.topic.channel);
    if (setup) yp.adSetup = setup;
  }
  const meta = isTest === undefined && cardCategory === undefined ? yp : {
    ...(yp ?? project.yp), ...(isTest !== undefined ? { isTest } : {}), ...(cardCategory !== undefined ? { cardCategory } : {}),
  };
  return saveProject(actor, project, expectedVersion, { title: fields.title, assigneeId, yp: meta });
}

const gateError = (error: unknown) => error instanceof GateError ? new ApiError(error.status, error.code, error.message) : error;
const apply = (project: YpProject, gate: YpGate, action: Parameters<typeof applyGateAction>[2], input: YpGateInput) => {
  try { return applyGateAction(project, gate, action, input); } catch (error) { throw gateError(error); }
};

/**
 * The PD's own confirm (owner decision 2026-10-26), or the older confirm request (with an optional PD reply) and its cancel (8-1).
 * `missing` says why 기획안 · 최종 검수 are not ready; a multi-line topic becomes one project per line, confirmed together.
 */
export async function actOnGate(actor: RequestActor, id: string, gate: YpGate, input: z.infer<typeof gateActionSchema>, missing: (project: YpProject) => Promise<string>) {
  const project = await getYoutubeProject(actor, id);
  if (project.version !== input.expectedVersion) throw conflict();
  const now = new Date().toISOString();
  const gateInput = { actor: actor.ownerId, now, reply: input.reply, to: input.action === "request" ? input.to : undefined };
  if (input.action === "cancel") {
    const yp = apply(project, gate, "cancel", gateInput);
    return { project: await saveProject(actor, project, input.expectedVersion, { yp }), created: [] as YpProject[] };
  }
  if (input.action === "reopen") {
    const saved = await saveProject(actor, project, input.expectedVersion, { yp: apply(project, gate, "reopen", gateInput) });
    // Who reopened it and when stays in the 컨펌 history (its actions are fixed by the table: a reopen is kept as a revert).
    await recordConfirmation(saved, gate, "revert", actor.ownerId, { memo: "PD가 다시 열었어요" });
    return { project: saved, created: [] as YpProject[] };
  }
  const reason = gate === "topic" ? topicMissing(project.title, project.yp.topic) || roleMissing(project.yp.topic) || refsMissing(project.yp.topic) : await missing(project);
  if (reason) throw new ApiError(400, gate === "topic" ? "TOPIC_INCOMPLETE" : "GATE_INCOMPLETE", reason);
  if (gateInput.to && !(await approverIds()).includes(gateInput.to)) throw new ApiError(400, "NOT_APPROVER", "컨펌 요청은 회사 승인자에게만 보낼 수 있어요.");
  // confirm (owner decision 2026-10-26): the PD confirms and the step opens; the 대표 is told and may leave a note. request (back on
  // 2026-11-02, owner request): the PD may instead ask an approver they pick, who decides in 대표 메뉴 › 컨펌 › 컨펌 대기.
  const action = input.action;
  const told = async (row: YpProject, yp: YpProject["yp"]) => {
    if (quietHours(now)) return;
    if (action === "confirm") await notify(await approverIds(), "yt_confirm_result", row.id, `self:${row.id}:${gate}:${yp.gates[gate].round}`);
    else await notify(gateInput.to ? [gateInput.to] : await approverIds(), "yt_confirm_request", row.id, `confirm:${row.id}:${gate}:${yp.gates[gate].round}:0`);
  };
  if (gate !== "topic") {
    const yp = apply(project, gate, action, gateInput);
    const saved = await saveProject(actor, project, input.expectedVersion, { yp });
    await recordConfirmation(saved, gate, action, actor.ownerId, { memo: input.reply });
    await told(saved, yp);
    return { project: saved, created: [] as YpProject[] };
  }
  const [first, ...rest] = topicLines(project.title);
  if (rest.length >= YP_MAX_LINES) throw new ApiError(400, "TOPIC_INCOMPLETE", `주제는 한 번에 ${YP_MAX_LINES}줄까지 보낼 수 있어요`);
  const yp = { ...apply(project, "topic", action, gateInput), ...(rest.length ? { contentUpdatedAt: now } : {}) };
  const saved = await saveProject(actor, project, input.expectedVersion, { title: first, yp });
  // ponytail: lines after the first are inserted one by one after the first project is saved; a failure leaves the
  // projects made so far waiting (each is complete on its own). One database function can make it atomic if that matters.
  const created: YpProject[] = [];
  for (const line of rest) {
    const meta = newProjectMeta(project.yp.topic, now, project.id);
    meta.yp = applyGateAction({ yp: meta.yp }, "topic", action, { actor: actor.ownerId, now, to: gateInput.to });
    created.push(await insertProject(actor, line, project.assigneeId, meta));
  }
  for (const row of [saved, ...created]) await recordConfirmation(row, "topic", action, actor.ownerId, { memo: input.reply });
  // 3차 결정 1: nothing at night; the 08:00 reminder announces overnight requests.
  await told(saved, yp);
  return { project: saved, created };
}

// ── 대표 메뉴 › 컨펌 (S10). Confirming belongs to the company approver (D1); the server checks it on every call. ──

async function assertApprover(actor: RequestActor) {
  if (actor.type !== "user" || !(await isDesignatedApprover(actor.ownerId))) throw new ApiError(403, "NOT_APPROVER", "대표 메뉴예요. 컨펌은 회사 승인자만 할 수 있어요.");
}

/** Approvers see every project; the service client reads them so a confirm never depends on per-record sharing. */
async function allProjects() {
  const { data, error } = await createServiceSupabase().from("os_records").select(COLUMNS)
    .eq("record_type", "content_topic").eq("metadata->>workflow", "youtube_v1").is("archived_at", null).limit(500);
  if (error) throw readFailed();
  return (data ?? []).map(row => projectFromRecord(row)).filter((project): project is YpProject => Boolean(project));
}

export async function listConfirmations(actor: RequestActor, tab: z.infer<typeof confirmTabSchema>) {
  await assertApprover(actor);
  return confirmTab(await allProjects(), tab, actor.ownerId).map(row => ({ project: row.project, gate: row.gate }));
}

export async function confirmYoutubeGate(actor: RequestActor, id: string, gate: YpGate, input: z.infer<typeof confirmActionSchema>) {
  await assertApprover(actor);
  const service = createServiceSupabase();
  const { data: row, error } = await service.from("os_records").select(COLUMNS).eq("id", id).eq("record_type", "content_topic").is("archived_at", null).maybeSingle();
  if (error) throw readFailed();
  const project = asProject(row);
  if (project.version !== input.expectedVersion) throw conflict();
  const now = new Date().toISOString();
  const memo = input.memo?.trim() ?? "";
  if (input.action === "note" && !memo) throw new ApiError(400, "MEMO_REQUIRED", "노트를 써 주세요.");
  const yp = input.action === "note"
    ? { ...project.yp, notes: [...(project.yp.notes ?? []), { gate, at: now, by: actor.ownerId, name: actor.name, text: memo.slice(0, 1000) }].slice(-50) }
    : apply(project, gate, input.action as YpApproverAction, { actor: actor.ownerId, now, fields: input.fields, memo: input.memo, reason: input.reason });
  const { data: current } = await service.from("os_records").select("metadata").eq("id", id).maybeSingle();
  const { data: saved, error: saveError } = await service.from("os_records").update({ metadata: { ...(current?.metadata ?? {}), workflow: "youtube_v1", yp }, updated_by: actor.ownerId })
    .eq("id", id).eq("version", input.expectedVersion).is("archived_at", null).select(COLUMNS).maybeSingle();
  if (saveError) throw new ApiError(400, "YOUTUBE_PROJECT_UPDATE_FAILED", "컨펌 결과를 저장하지 못했습니다.");
  if (!saved) throw conflict();
  const next = asProject(saved);
  await recordConfirmation(next, gate, input.action, actor.ownerId, { fields: input.fields, memo: input.memo ?? input.reason });
  const info = next.yp.gates[gate];
  const pds = [next.assigneeId, info.requestedBy, project.yp.gates[gate].decidedBy].filter((value): value is string => Boolean(value) && value !== actor.ownerId);
  // A note, or a step the PD confirmed and the 대표 sent back, goes to the PD; the PD confirms it again after fixing.
  if (input.action === "note") await notify(pds, "yt_feedback", id, `note:${id}:${gate}:${now}`);
  else if (input.action === "revert" && project.yp.gates[gate].self) await notify(pds, "yt_confirm_result", id, `result:${id}:${gate}:${info.round}:revert:${Date.now()}`);
  else if (input.action === "revert") await notify(await approverIds(), "yt_confirm_request", id, `confirm:${id}:${gate}:${info.round}:revert:${Date.now()}`);
  else await notify([next.assigneeId, info.requestedBy].filter((value): value is string => Boolean(value)), "yt_confirm_result", id, `result:${id}:${gate}:${info.round}:${input.action}`);
  return next;
}

/** Hourly (8-2): remind approvers of gates still waiting; several due together (the 08:00 morning) become one notice. */
export async function remindConfirmations(now = new Date().toISOString()) {
  if (quietHours(now)) return { reminded: 0 };
  const projects = (await allProjects()).filter(project => !project.yp.isTest);
  const { openStaffJobsFor } = await import("./youtube-ai-jobs");
  const jobs = await openStaffJobsFor(new Set(projects.filter(project => project.yp.stage !== "done").map(project => project.id)));
  const overdue = overviewRows(projects, jobs, { id: "", canConfirm: true }, Date.parse(now)).rows.filter(row => row.overdue);
  for (const row of overdue) {
    const project = projects.find(item => item.id === row.id)!;
    const recipient = row.gate && project.yp.gates[row.gate].state === "wait" ? project.yp.gates[row.gate].requestedTo ?? project.assigneeId : project.assigneeId;
    if (recipient) await notify([recipient], "yt_due", project.id, `stalled:${project.id}:${project.yp.stage}:${row.since}`);
  }
  const due = dueReminders(projects, now);
  if (!due.length) return { reminded: 0 };
  const approvers = await approverIds();
  const first = due[0].project;
  // Each request reminds the approver it was sent to (all approvers for one sent without a pick, or to someone no longer one).
  const to = [...new Set(due.flatMap(({ project, gate }) => { const id = project.yp.gates[gate].requestedTo; return id && approvers.includes(id) ? [id] : approvers; }))];
  await notify(to, "yt_confirm_request", first.id, due.length > 1 ? `confirm-batch:${now.slice(0, 13)}` : `confirm:${first.id}:${due[0].gate}:${first.yp.gates[due[0].gate].round}:${now.slice(0, 13)}`);
  const service = createServiceSupabase();
  for (const { project, gate } of due) {
    const yp = { ...project.yp, gates: { ...project.yp.gates, [gate]: { ...project.yp.gates[gate], remindAt: nextRemindAt(now) } } };
    const { data: current } = await service.from("os_records").select("metadata").eq("id", project.id).maybeSingle();
    // A project changed since it was read keeps its old remindAt and is picked up next hour.
    await service.from("os_records").update({ metadata: { ...(current?.metadata ?? {}), workflow: "youtube_v1", yp } }).eq("id", project.id).eq("version", project.version);
  }
  return { reminded: due.length, batched: due.length > 1 };
}

/** Hourly too: a 최종 검토 reviewer who has not finished hears it once a day from the date set, until done or taken off the list. */
export async function remindReviewers(now = new Date().toISOString()) {
  if (quietHours(now)) return { reviewers: 0 };
  const ids = (await allProjects()).filter(project => project.yp.stage === "review").map(project => project.id);
  if (!ids.length) return { reviewers: 0 };
  const { data } = await createServiceSupabase().from("os_records").select("parent_id,metadata").in("parent_id", ids)
    .eq("record_type", "content_package").eq("metadata->>packageKind", "yp_make").is("archived_at", null);
  const today = kstDay(now);
  let reviewers = 0;
  for (const row of data ?? []) {
    const due = dueReviewers(((row.metadata as { yp?: { reviewers?: YpReviewer[] } })?.yp?.reviewers) ?? [], today);
    if (!due.length) continue;
    await notify(due, "yt_feedback_request", row.parent_id as string, `review-due:${row.parent_id}:${today}`);
    reviewers += due.length;
  }
  return { reviewers };
}

export async function approverIds() {
  const today = new Date().toISOString().slice(0, 10);
  const { data } = await createServiceSupabase().from("os_approval_assignments").select("user_id,starts_on,ends_on").eq("kind", "approver").is("revoked_at", null);
  return [...new Set((data ?? []).filter(row => (!row.starts_on || row.starts_on <= today) && (!row.ends_on || row.ends_on >= today)).map(row => row.user_id as string))];
}

// History and notices need the M1 migration (history table, yt_* notification reasons). Until it is applied they are
// skipped and the decision itself still stands; each call says so in the server log.
export async function recordConfirmation(project: YpProject, gate: YpGate, action: string, actorId: string, extra: { fields?: string[]; memo?: string }) {
  const { error } = await createServiceSupabase().from("os_youtube_confirmations").insert({
    project_id: project.id, gate, round: Math.max(1, project.yp.gates[gate].round), action, fields: extra.fields ?? [], memo: extra.memo ?? null,
    snapshot: { title: projectName(project), topic: project.yp.topic, stage: project.yp.stage }, actor_id: actorId,
  });
  if (error) console.warn(`youtube confirm history skipped (${error.code ?? "error"})`);
}

export async function notify(recipients: string[], reason: string, sourceId: string, dedupeKey: string) {
  const service = createServiceSupabase();
  for (const ownerId of new Set(recipients)) {
    // Written as the recipient, like content automation notices; the guard keeps the metadata to these five keys.
    const { error } = await service.from("os_records").insert({ record_type: "notification", title: "업무 알림", description: "", status: "unread",
      owner_id: ownerId, created_by: ownerId, updated_by: ownerId, metadata: { sourceType: "record", sourceId, reason, readAt: "", dedupeKey: `yt:${dedupeKey}:${ownerId}` } });
    if (error && error.code !== "23505") console.warn(`youtube notice skipped (${error.code ?? "error"})`);
  }
}
