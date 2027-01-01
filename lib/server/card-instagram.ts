// 내보내기 › 인스타에 바로 올리기 (요청 2027-01-01). A signed-in person approves the confirmed cards of one post; they are drawn as JPEG (the
// only format Instagram's API takes), put where Instagram can fetch them, and posted once. Until this is switched on for real accounts
// it runs as a practice: everything but Instagram's own side, and nothing goes up.
import { randomUUID } from "node:crypto";
import { getSharp } from "next/dist/server/image-optimizer";
import { z } from "zod";
import { ApiError } from "@/lib/http";
import { executePublication, PublicationError, type PublicationSettings, type PublishCheckpoint, type PublishProvider } from "@/lib/channel-publishing";
import { CardError, nextCards } from "@/lib/cardnews/cards";
import { cardSignature, type CardDraft } from "@/lib/cardnews/formats";
import { cardInstagramBlocked, cardPost, type CardInstagramRun, type CardInstagramStatus } from "@/lib/cardnews/instagram";
import { createServiceSupabase } from "@/lib/supabase/server";
import type { YpProject } from "@/lib/youtube-process/project";
import type { YpCards } from "@/lib/youtube-process/stages";
import type { RequestActor } from "./auth";
import { assertActiveChannelOwner, canUseConnection } from "./channel-access";
import { metaAccountKey, metaMode, type MetaConnection } from "./meta-oauth";
import { metaPublishProvider } from "./meta-publishing";
import { getYoutubeProject } from "./youtube-process";
import { cardPng } from "./youtube-process-cards";
import { MEDIA_BUCKET, readStages, writeStage } from "./youtube-process-stages";

const PUBLISH_SCOPE = "instagram_business_content_publish";
/** Instagram reads the pictures right away; an hour leaves room for a slow one. */
const LINK_SECONDS = 3600;
/** How often and how long to wait for Instagram to take the pictures in (the whole call has 5 minutes). */
const WAIT_MS = 5_000, WAITS = 24;

export const cardInstagramSchema = z.object({
  action: z.literal("instagram"), episode: z.number().int().min(1).max(50),
  /** The confirmed cards the person looked at: changed since = not approved. */
  sig: z.string().min(1).max(20), confirm: z.literal(true),
  account: z.object({ ownerId: z.string().uuid(), accountKey: z.string().regex(/^[0-9a-f]{24}$/) }).strict().optional(),
  /** After an unclear result: the person looked at Instagram and the post is not there. */
  absent: z.literal(true).optional(),
}).strict();

/** Real posting needs its own switch on top of the company's live ones (docs/META_CHANNEL_SETUP.md). */
const liveMode = () => metaMode() === "live" && process.env.META_LIVE_PUBLISH_ENABLED === "true" && process.env.CARD_INSTAGRAM_PUBLISH_ENABLED === "true";

/** The Instagram accounts this person may post to: their own or a team-shared one, connected with the posting permission. */
async function postingAccounts(actor: RequestActor) {
  const { data, error } = await createServiceSupabase().from("os_meta_connections").select("*").eq("platform", "instagram").eq("status", "connected");
  if (error) throw new ApiError(503, "META_SCHEMA_REQUIRED", "연결된 인스타 계정을 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요.");
  return ((data ?? []) as MetaConnection[]).filter(row => canUseConnection(actor, row) && row.scopes.includes(PUBLISH_SCOPE) && row.account_type !== "MOCK" && Date.parse(row.token_expires_at) > Date.now());
}
export async function cardInstagramStatus(actor: RequestActor): Promise<CardInstagramStatus> {
  if (!liveMode()) return { mode: "practice", accounts: [] };
  return { mode: "live", accounts: (await postingAccounts(actor)).map(row => ({ ownerId: row.owner_id, accountKey: metaAccountKey(row), name: row.account_name })) };
}

const jpegPath = (project: YpProject, episode: number, at: number) => `youtube/${project.id}/card-post/${episode}-${String(at + 1).padStart(2, "0")}.jpg`;
/** The cards of the post as JPEG, in order, at addresses Instagram can open for an hour. */
async function hostCards(project: YpProject, draft: CardDraft, post: { from: number; to: number }, episode: number) {
  const store = createServiceSupabase().storage.from(MEDIA_BUCKET), sharp = getSharp(undefined);
  return Promise.all(Array.from({ length: post.to - post.from }, async (_, at) => {
    const body = await sharp(Buffer.from(await cardPng(draft, post.from + at))).flatten({ background: "#ffffff" }).toColourspace("srgb").jpeg({ quality: 92, chromaSubsampling: "4:4:4" }).toBuffer();
    const path = jpegPath(project, episode, at);
    const { error } = await store.upload(path, body, { contentType: "image/jpeg", upsert: true });
    const { data } = error ? { data: null } : await store.createSignedUrl(path, LINK_SECONDS);
    if (!data) throw new PublicationError("CARD_IMAGE_SAVE_FAILED", `${at + 1}장 이미지를 준비하지 못했어요. 다시 시도해 주세요.`);
    return data.signedUrl;
  }));
}
/** What Instagram would do with the addresses, without Instagram: open each one and see a JPEG. */
const practiceProvider = (urls: string[]): PublishProvider => ({
  create: async () => {
    await Promise.all(urls.map(async (url, at) => {
      const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(20_000) }).catch(() => null);
      if (!response?.ok || response.headers.get("content-type") !== "image/jpeg") throw new PublicationError("CARD_IMAGE_UNREADABLE", `${at + 1}장 이미지를 밖에서 열 수 없어요.`);
    }));
    return "practice";
  },
  inspect: async () => "ready",
  publish: async () => ({ id: "practice", permalink: "" }),
});

/** Writes the run onto the cards as they are now (someone may have saved the caption copy meanwhile); only while it is still this run's turn. */
async function saveRun(project: YpProject, actor: RequestActor, run: CardInstagramRun) {
  const service = createServiceSupabase();
  for (let left = 4; ; left--) {
    const stage = (await readStages(service, project)).cards;
    if (stage.data.instagram?.find(row => row.episode === run.episode)?.id !== run.id) throw new ApiError(409, "CARD_POST_TAKEN", "다른 사람이 이 카드를 다시 올리고 있어요.");
    let data: YpCards = { ...stage.data, instagram: stage.data.instagram.map(row => row.id === run.id ? run : row) };
    if (run.state === "done" && run.mode === "live") {
      // The address the post got goes where a hand-made post's address goes. Without one the person leaves it by hand.
      try { data = nextCards(project, data, { exported: { episode: run.episode, posted: true, ...(run.permalink ? { url: run.permalink } : {}) } }, run.by, new Date().toISOString(), randomUUID); }
      catch (error) { if (!(error instanceof CardError)) throw error; }
    }
    try { const saved = await writeStage(service, actor.id, actor.team, project, "cards", stage, data); return { ...saved, data }; }
    catch (error) { if (!left || !(error instanceof ApiError) || error.code !== "RECORD_VERSION_CONFLICT") throw error; }
  }
}

export async function postCardToInstagram(actor: RequestActor, id: string, input: z.infer<typeof cardInstagramSchema>) {
  if (actor.type !== "user") throw new ApiError(403, "HUMAN_CONFIRMATION_REQUIRED", "사람이 화면에서 확인하고 승인해야 올라가요.");
  const project = await getYoutubeProject(actor, id);
  if (project.yp.topic.type !== "card") throw new ApiError(404, "CARD_NOT_FOUND", "카드뉴스가 아니에요.");
  if (project.yp.stage !== "upload" || project.yp.gates.review.state !== "ok") throw new ApiError(409, "STAGE_LOCKED", "최종 검토를 마친 카드만 올릴 수 있어요.");
  const service = createServiceSupabase();
  const stage = (await readStages(service, project)).cards, cards = stage.data;
  const draft = cards.drafts.find(row => row.id === cards.confirmed?.draftId);
  if (!draft || cards.confirmed!.sig !== cardSignature(draft) || cards.confirmed!.sig !== input.sig) throw new ApiError(409, "CARD_CHANGED", "확인한 뒤에 카드가 바뀌었어요. 새로 불러와 다시 확인해 주세요.");
  const post = cardPost(draft, input.episode);
  if (!post) throw new ApiError(400, "CARD_EPISODE_INVALID", "올릴 화를 다시 골라 주세요.");
  if (post.problem) throw new ApiError(422, "CARD_POST_INVALID", post.problem);

  const mode = liveMode() ? "live" : "practice", now = Date.now();
  const blocked = cardInstagramBlocked(cards, input.episode, mode, now, input.absent);
  if (blocked) throw new ApiError(409, "CARD_POST_BLOCKED", blocked);
  let account: MetaConnection | undefined;
  if (mode === "live") {
    account = (await postingAccounts(actor)).find(row => row.owner_id === input.account?.ownerId && metaAccountKey(row) === input.account.accountKey);
    if (!account) throw new ApiError(409, "INSTAGRAM_ACCOUNT_REQUIRED", "올릴 인스타 계정을 골라 주세요. 연결이 끝난 계정은 다시 연결해야 해요.");
    await assertActiveChannelOwner(account.owner_id);
  }
  // Another try starts afresh: what Instagram was handed before never went up, and may be what it stumbled on.
  let run: CardInstagramRun = { id: randomUUID(), episode: input.episode, mode, state: "running", at: new Date(now).toISOString(), by: actor.name, sig: input.sig,
    account: account?.account_name ?? "", checkpoint: { receipts: [] } };
  const settings: PublicationSettings = { account: { platform: "instagram", ownerId: account?.owner_id ?? actor.id }, platformFormat: "ig_carousel", publishMode: "confirm",
    caption: post.text, hashtags: "", firstComment: "", replyControl: "everyone", parts: [], media: [] };
  const urls: string[] = [];
  const provider = account ? metaPublishProvider(account, settings, run.id, urls) : practiceProvider(urls);
  const send: PublishProvider = { ...provider, create: async index => { urls.splice(0, urls.length, ...await hostCards(project, draft, post, input.episode)); return provider.create(index); } };

  // Taking the turn: written on the version just read, so of two presses only one goes on.
  await writeStage(service, actor.id, actor.team, project, "cards", stage, { ...cards, instagram: [...(cards.instagram ?? []).filter(row => row.episode !== input.episode), run] });
  const keep = async (checkpoint: PublishCheckpoint) => { run = { ...run, checkpoint }; await saveRun(project, actor, run); };
  try {
    for (let left = WAITS; ; left--) {
      try { await executePublication(settings, run.checkpoint, send, keep); break; }
      catch (error) {
        if (!left || !(error instanceof PublicationError) || error.code !== "PUBLISH_MEDIA_PROCESSING") throw error;
        await new Promise(resolve => setTimeout(resolve, WAIT_MS));
      }
    }
  } catch (error) {
    console.error(`card instagram post failed: ${project.id}: ${error instanceof PublicationError || error instanceof ApiError ? error.code : "UNEXPECTED"}`);
    return saveRun(project, actor, { ...run, state: run.checkpoint.container?.phase === "publishing" ? "uncertain" : "failed",
      error: error instanceof PublicationError || error instanceof ApiError ? error.message : "올리지 못했어요. 잠시 뒤 다시 시도해 주세요." });
  }
  const saved = await saveRun(project, actor, { ...run, state: "done", permalink: run.checkpoint.receipts[0]?.permalink ?? "" });
  // Instagram has its own copy now.
  await service.storage.from(MEDIA_BUCKET).remove(Array.from({ length: post.to - post.from }, (_, at) => jpegPath(project, input.episode, at))).catch(() => undefined);
  return saved;
}
