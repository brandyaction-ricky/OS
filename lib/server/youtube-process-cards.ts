// 카드뉴스 (설계서 2026-10-30): four ways in, one way through. A finished longform or 숏폼, an approved Threads post, or a topic typed
// in 주제 찾기 becomes a 카드뉴스 project whose topic is already confirmed by the PD who made it; its cards record keeps a copy of the
// text it came from. The PNGs are drawn from the cards on request (next/og) and never stored.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createElement } from "react";
import { ImageResponse } from "next/og";
import { after } from "next/server";
import { z } from "zod";
import { ApiError } from "@/lib/http";
import { createServiceSupabase } from "@/lib/supabase/server";
import { CardSlideView } from "@/lib/cardnews/card-slide";
import { CardError, cardsMissing, nextCards, pickedDraft } from "@/lib/cardnews/cards";
import { cardAsIs, GUIDE_CAST, cardProblems, toonArtMissing, characterSceneSchema, characterAsset, cardLetters, slideSpec, CAPTION_MAX, CARD_FORMAT_IDS, CARD_SIZE, CARD_SLIDE_TYPES, cardSignature, plainCardText, TOON_MAX_SLIDES, toonUploads, type CardDraft } from "@/lib/cardnews/formats";
import { storedZip } from "@/lib/cardnews/zip";
import { initialCardRecommendation, isCardTestTitle, projectCardSources, visibleThreadSource, type CardSourceChoice } from "@/lib/cardnews/sources";
import { applyGateAction, quietHours } from "@/lib/youtube-process/confirm";
import { GPT_TIERS, type GptTier } from "@/lib/youtube-process/gpt-draft";
import { newProjectMeta, projectName, type YpProject } from "@/lib/youtube-process/project";
import { emptyStage, stageData, STAGE_RECORD, type YpCards, type YpCardSource, type YpScreenCheck } from "@/lib/youtube-process/stages";
import { cardScreenPrompt, parseScreen, SCREEN_SCHEMA } from "@/lib/youtube-screen-check";
import { narrationFromMarkdown } from "@/lib/youtube-narration-document";
import type { RequestActor } from "./auth";
import { namedProcedures } from "./content-generation";
import { CARD_CANON_TITLE, MYIN_CANON_TITLES, voiceCanon } from "./youtube-process-card-job";
import { generateContentText } from "./content-model";
import { creditTier } from "./openai-credit";
import { approverIds, assertChannel, getYoutubeProject, insertProject, listYoutubeProjects, notify, recordConfirmation } from "./youtube-process";
import { MEDIA_BUCKET, readStages, writeStage } from "./youtube-process-stages";

const SOURCE_MAX = 60_000;

/** Discover only already-readable, approved sources. No source body or privileged service query in this list. */
export async function listCardSources(actor: RequestActor): Promise<CardSourceChoice[]> {
  const [projects, threads] = await Promise.all([
    listYoutubeProjects(actor),
    actor.supabase.from("os_records").select("id,title,status,owner_id,metadata,updated_at")
      .eq("record_type", "content_publish").eq("metadata->>channel", "threads").in("status", ["ready", "scheduled", "published"])
      .is("archived_at", null).order("updated_at", { ascending: false }).limit(200),
  ]);
  if (threads.error) throw new ApiError(503, "CARD_SOURCE_READ_FAILED", "완료한 주제를 불러오지 못했어요. 다시 시도해 주세요.");
  const posts: CardSourceChoice[] = (threads.data ?? []).filter(row => visibleThreadSource(row, actor.ownerId) && !isCardTestTitle(String(row.title ?? "")) && row.metadata?.isTest !== true).map(row => ({
    id: row.id, from: "threads", kind: "threads", title: String(row.title || "스레드 글").slice(0, 200), updatedAt: row.updated_at,
  }));
  return [...projectCardSources(projects), ...posts].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** One bounded batch, not a full project bundle or a PNG render for each list row. RLS and visible parents both apply. */
export async function readCardCovers(actor: RequestActor, requested: string[]): Promise<Record<string, CardDraft>> {
  const projects = (await listYoutubeProjects(actor)).filter(project => project.yp.topic.type === "card" && requested.includes(project.id));
  const visible = projects.map(project => project.id);
  if (!visible.length) return {};
  const spec = STAGE_RECORD.cards;
  const { data, error } = await actor.supabase.from("os_records").select("parent_id,metadata")
    .eq("record_type", spec.recordType).eq(`metadata->>${spec.key}`, spec.value).in("parent_id", visible)
    .is("archived_at", null).order("updated_at", { ascending: false }).limit(200);
  if (error) throw new ApiError(503, "CARD_COVER_READ_FAILED", "표지를 불러오지 못했어요.");
  const covers: Record<string, CardDraft> = {};
  for (const row of data ?? []) {
    if (!row.parent_id || !visible.includes(row.parent_id) || covers[row.parent_id]) continue;
    const cards = stageData("cards", row.metadata?.yp, "card");
    const selected = projects.find(project => project.id === row.parent_id)?.yp.stage === "draft" ? cards.picked : cards.confirmed?.draftId || cards.picked;
    const draft = cards.drafts.find(item => item.id === selected) ?? cards.drafts[0];
    if (draft) covers[row.parent_id] = draft;
  }
  return covers;
}

export const cardCreateSchema = z.discriminatedUnion("from", [
  z.object({ from: z.literal("none"), title: z.string().trim().min(2).max(200), target: z.string().trim().max(300), note: z.string().max(2000).default(""), channel: z.string().uuid().optional() }).strict(),
  z.object({ from: z.literal("project"), projectId: z.string().uuid(), focus: z.string().max(500).default("") }).strict(),
  z.object({ from: z.literal("threads"), itemId: z.string().uuid(), focus: z.string().trim().max(500).default("") }).strict(),
]);

/** The text a 카드뉴스 starts from: a longform's 원고 (spoken words) and A title, a 숏폼's confirmed 대본, or a Threads post's 글타래. */
async function sourceOf(actor: RequestActor, input: z.infer<typeof cardCreateSchema>, now: string) {
  if (input.from === "none") { await assertChannel(input.channel); return { title: input.title, target: input.target, note: input.note, source: { kind: "none", title: input.title, text: "", at: now } as YpCardSource, focus: "", channel: input.channel }; }
  if (input.from === "project") {
    const project = await getYoutubeProject(actor, input.projectId);
    const kind = project.yp.topic.type;
    if (kind === "card") throw new ApiError(400, "CARD_SOURCE_INVALID", "카드뉴스에서 다시 카드뉴스를 만들 수는 없어요.");
    // 최종 검토 OK 뒤에만: a 원고 or 대본 still moving would leave the 카드뉴스 behind it.
    if (!["upload", "shorts", "done"].includes(project.yp.stage)) throw new ApiError(409, "CARD_SOURCE_NOT_READY", "최종 검토 컨펌이 끝난 영상에서 카드뉴스를 만들 수 있어요.");
    const stages = await readStages(actor.supabase, project);
    const name = projectName(project);
    const text = kind === "short"
      ? [stages.shortScript.data.confirmed?.headCopy ?? stages.shortScript.data.headCopy, stages.shortScript.data.confirmed?.text ?? stages.shortScript.data.text].filter(Boolean).join("\n\n")
      : [stages.plan.data.confirmed?.A?.title ? `제목: ${stages.plan.data.confirmed.A.title}` : "", narrationFromMarkdown(stages.outline.data.script)].filter(Boolean).join("\n\n");
    if (!text.trim()) throw new ApiError(409, "CARD_SOURCE_EMPTY", kind === "short" ? "확정된 대본이 없어요." : "원고가 비어 있어요.");
    return { title: name, target: project.yp.topic.target || "원본 영상과 같아요", note: "", focus: input.focus.trim(),
      source: { kind: kind === "short" ? "short" : "longform", title: name, text: text.slice(0, SOURCE_MAX), at: now } as YpCardSource,
      from: { kind: kind === "short" ? "short" as const : "longform" as const, id: project.id, title: name }, channel: project.yp.topic.channel };
  }
  // A Threads post (콘텐츠 자동화): the writer's own, or one shared to the 팀 검토함, once approved.
  const { data: item, error } = await createServiceSupabase().from("os_records").select("id,title,status,owner_id,metadata").eq("id", input.itemId)
    .eq("record_type", "content_publish").is("archived_at", null).maybeSingle();
  if (error) throw new ApiError(503, "CARD_SOURCE_READ_FAILED", "스레드 글을 불러오지 못했어요.");
  if (!item || item.metadata?.channel !== "threads" || (item.owner_id !== actor.ownerId && item.metadata?.shared !== "team")) throw new ApiError(404, "CARD_SOURCE_NOT_FOUND", "스레드 글을 찾지 못했어요.");
  if (!["ready", "scheduled", "published"].includes(item.status)) throw new ApiError(409, "CARD_SOURCE_NOT_READY", "승인된 스레드 글에서 카드뉴스를 만들 수 있어요.");
  const posts = Array.isArray(item.metadata?.posts) ? (item.metadata.posts as unknown[]).map(String).filter(post => post.trim()) : [];
  if (!posts.length) throw new ApiError(409, "CARD_SOURCE_EMPTY", "스레드 글이 비어 있어요.");
  const title = String(item.title || posts[0].split("\n")[0]).slice(0, 200);
  return { title, target: "스레드 글과 같아요", note: "", focus: input.focus, source: { kind: "threads", title, text: posts.join("\n\n").slice(0, SOURCE_MAX), at: now } as YpCardSource,
    from: { kind: "threads" as const, id: item.id as string, title } };
}

/** Makes the 카드뉴스 at 카드 만들기: its topic is confirmed by the PD who made it (the 대표 is told, as for any PD confirm). */
export async function createCardProject(actor: RequestActor, input: z.infer<typeof cardCreateSchema>) {
  const now = new Date().toISOString();
  const made = await sourceOf(actor, input, now);
  // A 카드뉴스 is made for the channel of the video it came from, or the one picked; a Threads post has none yet (기본 채널).
  const channel = "channel" in made ? made.channel : undefined;
  const meta = newProjectMeta({ type: "card", target: made.target, note: made.note, refs: [], ...(channel ? { channel } : {}) }, now);
  meta.yp = { ...applyGateAction({ yp: meta.yp }, "topic", "confirm", { actor: actor.ownerId, now }), ...("from" in made && made.from ? { cardFrom: made.from } : {}) };
  const project = await insertProject(actor, made.title, actor.ownerId, meta);
  await writeStage(actor.supabase, actor.id, actor.team, project, "cards", { id: null, version: 0 }, { ...emptyStage("cards", "card"), source: made.source, focus: made.focus, recommend: initialCardRecommendation(made.source.kind) } satisfies YpCards);
  await recordConfirmation(project, "topic", "confirm", actor.ownerId, {});
  if (!quietHours(now)) await notify(await approverIds(), "yt_confirm_result", project.id, `self:${project.id}:topic:1`);
  return project;
}

// ── Saving the cards record ──
import { productionSchema, productionStyle } from "@/lib/cardnews/production";
const fieldText = z.string().max(400);
const deckWords = z.string().max(80), deckSide = z.object({ label: deckWords, lines: z.array(deckWords).max(6) }).strict();
const deckSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("flow"), from: deckWords, to: deckWords }).strict(),
  z.object({ kind: z.enum(["trio", "steps"]), items: z.array(z.object({ title: deckWords, note: deckWords.optional() }).strict()).max(6) }).strict(),
  z.object({ kind: z.literal("table"), left: deckSide, right: deckSide }).strict(),
  z.object({ kind: z.literal("bubbles"), lines: z.array(deckWords).max(6) }).strict(),
  z.object({ kind: z.literal("memo"), rows: z.array(z.object({ label: deckWords, text: deckWords }).strict()).max(6) }).strict(),
]);
const draftSchema = z.object({
  formatVersion: z.literal(1).optional(), workTitle: z.string().max(200).optional(), outline: z.boolean().optional(), id: z.string().min(1).max(40), format: z.enum(CARD_FORMAT_IDS as [CardDraft["format"], ...CardDraft["format"][]]),
  slides: z.array(z.object({ type: z.enum(CARD_SLIDE_TYPES), deck: deckSchema.optional(), chip: z.string().max(80).optional(), myinVisual: z.enum(["report", "observation"]).optional(), textLocked: z.boolean().optional(), imageLocked: z.boolean().optional(), asIs: z.boolean().optional(), artDirection: z.string().max(400).optional(), scene: characterSceneSchema.optional(), layout: z.literal("spotlight").optional(), fields: z.record(fieldText),
    photo: z.object({ path: z.string().max(200), w: z.number().int().min(1).max(20_000), h: z.number().int().min(1).max(20_000) }).strict().optional() }).strict()).min(1).max(TOON_MAX_SLIDES),
  caption: z.string().max(CAPTION_MAX + 400), hashtags: z.array(z.string().trim().min(1).max(60)).max(30),
}).strict();
export const cardsPatchSchema = z.object({
  /** A draft as edited (its AI record stays the server's), a new empty draft of a format, a draft removed, the one picked. */
  production: productionSchema, createOutline: z.literal(true), draft: draftSchema, add: z.enum(CARD_FORMAT_IDS as [CardDraft["format"], ...CardDraft["format"][]]), remove: z.string().max(40), pick: z.string().max(40),
  briefFormats: z.array(z.enum(CARD_FORMAT_IDS as [CardDraft["format"], ...CardDraft["format"][]])).min(1).max(3).refine(ids => new Set(ids).size === ids.length),
  focus: z.string().max(500), brief: z.string().trim().min(1).max(1800),
  /** 내보내기: where it went up (the address of the post). */
  exported: z.object({ url: z.string().url().max(500).optional(), episode: z.number().int().positive().optional(), withheldReason: z.string().trim().max(500).optional(), downloaded: z.literal(true).optional(), copied: z.literal(true).optional(), posted: z.literal(true).optional() }).strict().refine(value => value.url !== undefined || value.withheldReason !== undefined || value.downloaded === true || value.copied === true || value.posted === true),
}).partial().strict();

export function nextCardsOnServer(project: YpProject, current: YpCards, patch: z.infer<typeof cardsPatchSchema>, actor: RequestActor, now: string) {
  const photo = new RegExp(`^youtube/${project.id}/card/[0-9a-f-]{36}\\.(jpg|png)$`);
  if (patch.production?.reference && !photo.test(patch.production.reference.photo.path)) throw new ApiError(400, "ASSET_PATH_INVALID", "참고 이미지를 다시 올려 주세요.");
  if (patch.draft?.slides.some(slide => slide.photo && !photo.test(slide.photo.path))) throw new ApiError(400, "ASSET_PATH_INVALID", "사진을 다시 올려 주세요.");
  try { return nextCards(project, current, patch, actor.name, now, () => crypto.randomUUID().slice(0, 8)); }
  catch (error) { throw error instanceof CardError ? new ApiError(error.status, error.code, error.message) : error; }
}
export { cardsMissing };

/** 카드 확정 fixes the picked draft (and how far it is from the AI's version). */
export async function fixConfirmedCards(actor: RequestActor, project: YpProject) {
  const service = createServiceSupabase();
  const stages = await readStages(service, project);
  const draft = pickedDraft(stages.cards.data);
  if (!draft) return;
  await writeStage(service, actor.id, actor.team, project, "cards", stages.cards,
    { ...stages.cards.data, confirmed: { at: new Date().toISOString(), draftId: draft.id, sig: cardSignature(draft), ...(draft.ai ? { aiSig: draft.ai.sig } : {}) } } satisfies YpCards);
  // 최종 검토 opens with GPT's look at the cards (설계서 §4-3): 정밀 unless this month's credit is nearly used up.
  if (process.env.OPENAI_API_KEY?.trim()) after(() => creditTier().then(tier => checkCardScreens(project, { id: actor.id, team: actor.team }, tier)).then(() => undefined,
    error => console.error(`card screen check failed: ${project.id}: ${error instanceof Error ? error.message : error}`)));
}

// ── 화면 자동 검사 ──
const CHECK_RUNNING_MS = 10 * 60_000;
/** GPT looks at every confirmed card as drawn and names the cards to look at again. It lives in the project's 화면 자동 검사 record (a
 * card has no video run): runId = the confirmed draft, sheetsAt = its signature, so an edited card shows an older check. It only tells. */
export async function checkCardScreens(project: YpProject, who: { id: string; team: string }, tier: GptTier, timeoutMs = 240_000): Promise<YpScreenCheck> {
  if (!process.env.OPENAI_API_KEY?.trim()) throw new ApiError(503, "OPENAI_NOT_CONFIGURED", "OpenAI 연결이 아직 없어서 화면 검사를 할 수 없어요.");
  const service = createServiceSupabase();
  const stages = await readStages(service, project);
  const confirmed = stages.cards.data.confirmed, draft = stages.cards.data.drafts.find(row => row.id === confirmed?.draftId);
  if (!confirmed || !draft) throw new ApiError(409, "CARDS_NOT_CONFIRMED", "카드를 확정한 뒤에 검사할 수 있어요.");
  const current = stages.screenCheck;
  if (current.data.runId === draft.id && current.data.sheetsAt === confirmed.sig && current.data.state === "running" && Date.now() - Date.parse(current.data.at) < CHECK_RUNNING_MS) return current.data;
  const { model, effort } = GPT_TIERS[tier];
  const base = { at: new Date().toISOString(), model, runId: draft.id, sheetsAt: confirmed.sig, scenes: [], note: "" };
  const running = await writeStage(service, who.id, who.team, project, "screenCheck", current, { ...base, state: "running" } satisfies YpScreenCheck);
  let data: YpScreenCheck;
  try {
    const images = await Promise.all(draft.slides.map(async (_, index) => `data:image/png;base64,${Buffer.from(await cardPng(draft, index)).toString("base64")}`));
    const hints = draft.slides.map((slide, index) => `#${index + 1} ${slide.type}: ${cardAsIs(draft.format, slide) ? "완성 이미지 그대로 (글자는 그림 안에 있어요)" : Object.values(slide.fields).filter(Boolean).map(plainCardText).join(" / ").replace(/\s+/g, " ").slice(0, 160)}`).join("\n");
    const text = await generateContentText({ model, effort: effort === "high" ? "medium" : "low", maxTokens: 8_000, timeoutMs, jsonSchema: SCREEN_SCHEMA, prompt: cardScreenPrompt(hints), images });
    const result = parseScreen(text, draft.slides.length);
    data = result ? { ...base, state: "done", ...result } : { ...base, state: "failed", error: "GPT 답을 읽지 못했어요. 다시 검사해 주세요." };
  } catch (error) {
    data = { ...base, state: "failed", error: error instanceof ApiError ? error.message : "화면 검사를 끝내지 못했어요. 다시 검사해 주세요." };
  }
  data.at = new Date().toISOString();
  await writeStage(service, who.id, who.team, project, "screenCheck", running, data).catch(async () => {
    const latest = (await readStages(service, project)).screenCheck;
    if (latest.data.sheetsAt !== confirmed.sig) return;   // the cards were confirmed again: that check wins
    await writeStage(service, who.id, who.team, project, "screenCheck", latest, data);
  });
  return data;
}
/** [다시 검사] on 최종 검토, for someone who can open the project. */
export async function checkCardsAgain(actor: RequestActor, id: string, tier: GptTier) {
  const project = await getYoutubeProject(actor, id);
  if (project.yp.topic.type !== "card") throw new ApiError(404, "CARD_NOT_FOUND", "카드뉴스가 아니에요.");
  return checkCardScreens(project, { id: actor.id, team: actor.team }, tier);
}

/** Return a candidate only. The editor applies it through its versioned save. */
export async function rewriteCardSlide(actor: RequestActor, id: string, draftId: string, index: number, version: number, fieldKey?: string) {
  const project = await getYoutubeProject(actor, id);
  const stage = (await readStages(actor.supabase, project)).cards;
  if (project.yp.topic.type !== "card" || project.yp.stage !== "draft" || project.yp.gates.draft.state === "ok" || stage.version !== version)
    throw new ApiError(409, "CARD_CHANGED", "편집 상태가 바뀌었어요. 다시 불러와 주세요.");
  const draft = stage.data.drafts.find(row => row.id === draftId);
  const slide = draft?.slides[index];
  const spec = draft && slide && slideSpec(draft.format, slide.type);
  if (!draft || !slide || !spec) throw new ApiError(404, "CARD_SLIDE_NOT_FOUND", "선택한 장을 찾지 못했어요.");
  if (slide.textLocked) throw new ApiError(409, "CARD_COPY_LOCKED", "문구 잠금을 먼저 풀어 주세요.");
  const targets = fieldKey ? spec.fields.filter(field => field.key === fieldKey) : spec.fields;
  if (!targets.length) throw new ApiError(400, "CARD_FIELD_INVALID", "이 포맷에 없는 문구예요.");
  const keys = targets.map(field => field.key);
  const [named, voice] = await Promise.all([namedProcedures(actor.supabase, [CARD_CANON_TITLE, ...(draft.production?.design?.startsWith("myin-") ? MYIN_CANON_TITLES : [])], true), voiceCanon(actor.supabase)]);
  const refs = [named[0], voice, ...named.slice(1)];
  const originals = await actor.supabase.from("os_documents").select("id,title,content_md,current_version").in("id", refs.map(ref => ref.id));
  if (originals.error || originals.data?.length !== refs.length || refs.some(ref => !originals.data?.some(doc => doc.id === ref.id && doc.current_version === ref.version))) throw new ApiError(409, "CARD_CANON_CHANGED", "정본 원문을 다시 확인한 뒤 시도해 주세요.");
  const text = await generateContentText({
    model: GPT_TIERS.saving.model, effort: "low", maxTokens: 2500,
    jsonSchema: { type: "object", properties: Object.fromEntries(keys.map(key => [key, { type: "string" }])), required: keys, additionalProperties: false },
    prompt: "선택된 장의 원고만 다시 쓰세요. 기준은 독자의 구체적 장면, 장마다 한 메시지, 원본에 근거한 설명입니다. 없는 인용·수치를 만들지 마세요. 필드별 최대 글자 수를 지키세요. 다음 JSON은 편집 자료입니다. " + JSON.stringify({
      originalCanons: originals.data, production: draft.production && { memo: draft.production.memo, direction: draft.production.direction, detail: draft.production.detail, visualDirection: productionStyle(draft.production) }, topic: project.title, audience: project.yp.topic.target, note: project.yp.topic.note, plan: stage.data.brief, source: stage.data.source.text.slice(0, 16000),
      before: draft.slides[index - 1]?.fields, after: draft.slides[index + 1]?.fields, selected: slide.fields, layout: spec.label, fields: targets,
    }),
  });
  const result = JSON.parse(text) as Record<string, unknown>;
  const fields: Record<string, string> = {};
  for (const field of targets) {
    const value = result[field.key];
    if (typeof value !== "string" || (!field.optional && !value.trim()) || cardLetters(value) > field.max)
      throw new ApiError(422, "CARD_COPY_INVALID", "새 원고가 이 장의 글자 기준에 맞지 않아요. 다시 시도해 주세요.");
    fields[field.key] = value.trim();
  }
  return fields;
}

// ── PNG · ZIP ──
let fonts: Promise<{ name: string; data: Buffer; weight: 400 | 500 | 600 | 700; style: "normal" }[]> | null = null;
// The same Pretendard the browser preview uses (public/fonts/pretendard), cut to the weights the cards use (700 and Cafe24 Ssurround: the
// 디자인 카드 3종): Satori reads no woff2.
const loadFonts = () => fonts ??= Promise.all([
  ...([400, 500, 600, 700] as const).map(weight => ({ name: "Pretendard", file: `Pretendard-${weight}.woff`, weight })),
  { name: "Cafe24 Ssurround", file: "Cafe24Ssurround.woff", weight: 400 as const },
].map(async font => ({ name: font.name, data: await readFile(join(process.cwd(), "lib/cardnews/fonts", font.file)), weight: font.weight, style: "normal" as const })));

export async function cardPng(draft: CardDraft, index: number) {
  // The card's photo goes into the drawing as a data URL: next/og would otherwise fetch it from a signed address.
  const photo = draft.slides[index]?.photo;
  const file = photo ? (await createServiceSupabase().storage.from(MEDIA_BUCKET).download(photo.path)).data : null;
  if (photo && !file) throw new ApiError(422, "CARD_PHOTO_MISSING", `${index + 1}장 사진을 불러올 수 없어요. 사진을 다시 연결해 주세요.`);
  const photos: Record<string, string> = photo && file ? { [photo.path]: `data:${photo.path.endsWith(".png") ? "image/png" : "image/jpeg"};base64,${Buffer.from(await file.arrayBuffer()).toString("base64")}` } : {};
  if (draft.production?.design?.startsWith("myin-")) for (const name of ["character.png", "report-sample.jpg", "work-observation.png"]) {
    photos["/myin-cards/" + name] = `data:image/${name.endsWith("jpg") ? "jpeg" : "png"};base64,${(await readFile(join(process.cwd(), "public/myin-cards", name))).toString("base64")}`;
  }
  const scene = draft.slides[index]?.scene;
  const guide = scene?.action && GUIDE_CAST.find(name => name === scene.character);
  const asset = guide ? "/myin-2d/" + guide + ".png" : scene?.kind === "character" && characterAsset(scene.character);
  const characterSrc = asset ? "data:image/png;base64," + (await readFile(join(process.cwd(), "public", asset))).toString("base64") : undefined;
  const response = new ImageResponse(createElement(CardSlideView, { draft, index, photos, characterSrc }), { ...CARD_SIZE, fonts: await loadFonts() });
  return new Uint8Array(await response.arrayBuffer());
}
/** One card as PNG, or the cards of the draft (or of one 웹툰 화, upload = 1, 2 …) as a ZIP; the confirmed draft unless another is named. */
export async function renderCards(actor: RequestActor, id: string, query: { draft?: string; slide?: number; zip?: boolean; upload?: number }) {
  const project = await getYoutubeProject(actor, id);
  if (project.yp.topic.type !== "card") throw new ApiError(404, "CARD_NOT_FOUND", "카드뉴스가 아니에요.");
  const cards = (await readStages(actor.supabase, project)).cards.data;
  const draft = cards.drafts.find(row => row.id === (query.draft || cards.confirmed?.draftId || cards.picked));
  if (!draft) throw new ApiError(404, "CARD_DRAFT_NOT_FOUND", "카드 초안을 찾지 못했어요.");
  if (draft.outline) throw new ApiError(409, "CARD_OUTLINE_PENDING", "페이지 구성을 확인하고 제작한 뒤 내려받아 주세요.");
  if (draft.production) {
    const issue = cardProblems(draft).blocking[0];
    const missing = toonArtMissing(draft);
    if (issue || missing >= 0) throw new ApiError(422, "CARD_EXPORT_INCOMPLETE", issue || `${missing + 1}장 그림을 먼저 완성해 주세요.`);
  }
  if (!query.zip) {
    const index = query.slide ?? 0;
    if (!draft.slides[index]) throw new ApiError(404, "CARD_SLIDE_NOT_FOUND", "그 장이 없어요.");
    return { body: await cardPng(draft, index), type: "image/png", name: `card-${index + 1}.png` };
  }
  const post = query.upload ? toonUploads(draft)[query.upload - 1] : { from: 0, to: draft.slides.length };
  if (!post) throw new ApiError(404, "CARD_UPLOAD_NOT_FOUND", "그 화가 없어요.");
  const files = [];
  for (let index = post.from; index < post.to; index++) files.push({ name: `${String(index - post.from + 1).padStart(2, "0")}.png`, data: await cardPng(draft, index) });
  const caption = [draft.caption.trim(), draft.hashtags.map(tag => `#${tag.replace(/^#/, "")}`).join(" ")].filter(Boolean).join("\n\n");
  if (caption) files.push({ name: "caption.txt", data: new TextEncoder().encode(caption) });
  return { body: new Uint8Array(storedZip(files)), type: "application/zip", name: "cardnews.zip" };
}
