// 아카이브 화면 (수정 요청 2026-11-13, 2단계): the reference documents the Telegram rooms fill (03_Content/레퍼런스/{주제}) as cards.
// They are read with the member's own access (team documents); a 상태 or 주제 change is written by the server once the member can read
// the card, with who changed it written into the document.
import { archiveFolder, archiveRoots, folderUnder } from "@/lib/server/content-locations";
import { z } from "zod";
import { ApiError } from "@/lib/http";
import { createServiceSupabase } from "@/lib/supabase/server";
import { randomUUID } from "node:crypto";
import { daysSince, gradeBounds, type GradeBounds } from "@/lib/archive-grade";
import { CATEGORIZE_MAX, categoryText, editCategories, findCategory, NO_PLACE, placeLabel, titleLabel, withSeen, type ArchiveCategory, type ArchiveChannel } from "@/lib/archive-category";
import { ARCHIVE_HIDDEN_STATE, ARCHIVE_PAGE_ROOM, ARCHIVE_SOURCES, ARCHIVE_STATES, ARCHIVE_TOPICS, archiveDocument, cardTitle, chatterCandidate, formatOf, linkKeys, normalizeLink, platformOf, readArchive,
  safeComment, withArchiveChange, withArchiveNumbers, withArchiveHeader, handleOf } from "@/lib/telegram-archive";
import { parseYoutubeRef, projectName, sameRef, YP_KIND_LABEL } from "@/lib/youtube-process/project";
import { planSources } from "@/lib/youtube-process/sources";
import { teamV1Enabled } from "@/lib/team/gate";
import { requireAgentScope, type RequestActor } from "./auth";
import { aiTopic, linkFacts, photoForAi, youtubeReach } from "./telegram-archive";
import { instagramAccount, instagramAuthor, instagramCode, instagramReady, InstagramLimit } from "./instagram-reach";
import { getYoutubeProject, listYoutubeProjects, youtubeV1Allowed } from "./youtube-process";
import { readStages, saveYoutubeStage } from "./youtube-process-stages";
import { readChannelStyles } from "./youtube-channel-styles";

// ponytail: one page of cards (≈0.4 KB each); a paged list when the rooms pass this.
const LIMIT = 2_000;
const SIGN_SECONDS = 1_800;

export async function listArchive(actor: RequestActor) {
  const { data, error } = await actor.supabase.from("os_documents").select("id,title,folder,content_md,current_version,created_at,updated_at")
    .or(folderUnder(await archiveRoots())).neq("status", "archived").order("created_at", { ascending: false }).limit(LIMIT);
  if (error) throw new ApiError(500, "ARCHIVE_READ_FAILED", "아카이브를 읽지 못했어요.");
  const rows = (data ?? []).map((doc) => ({ doc, card: readArchive(String(doc.content_md ?? "")) }));
  // A picture kept from the room sits in the private media bucket: a short-lived address for the cards the member can read.
  const service = createServiceSupabase();
  const images = await Promise.all(rows.map(async ({ card }) => {
    const path = card.image.startsWith("os-content-media/") ? card.image.slice("os-content-media/".length) : "";
    if (!path) return "";
    const { data: signed } = await service.storage.from("os-content-media").createSignedUrl(path, SIGN_SECONDS);
    return signed?.signedUrl ?? "";
  }));
  // The folder is the card's 주제 (a move changes it); the temporary collection's cards mostly have no 주제 line in their header.
  const topicOf = (folder: string, header: string) => (ARCHIVE_TOPICS as readonly string[]).includes(folder) ? folder : header;
  return { cards: rows.map(({ doc, card }, i) => {
    const folderTopic = String(doc.folder ?? "").split("/").at(-1) ?? "";   // root/topic, under the current or an old root
    // The temporary collection kept no picture: a YouTube video shows its own thumbnail.
    const videoId = card.thumbnail ? "" : parseYoutubeRef(card.link)?.videoId;
    return { id: doc.id as string, version: doc.current_version as number, title: cardTitle(doc.title), folderTopic, createdAt: String(doc.created_at ?? ""),
      ...card, topic: topicOf(folderTopic, card.topic), image: images[i], thumbnail: videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : card.thumbnail };
  }),
    topics: ARCHIVE_TOPICS, states: ARCHIVE_STATES, truncated: rows.length === LIMIT, grades: await readGradeBounds(),
    // the cards still open when the channel list cannot be read; only the 채널 filter is missing then
    channels: await readCategories([]).then(({ channels }) => channels, () => [] as ArchiveChannel[]) };
}

// ── 성과 등급 (개발 요청 2026-12-10): the 경계값 the team can change (one company setting, fixed id), and the YouTube numbers filled in ──
const GRADES_ID = "a7c4e9d0-0000-4000-8000-000000000001";
async function readGradeBounds(): Promise<GradeBounds> {
  const { data } = await createServiceSupabase().from("os_records").select("metadata").eq("id", GRADES_ID).eq("record_type", "company_setting").maybeSingle();
  return gradeBounds(data?.metadata?.bounds);
}
const edges = z.array(z.number().positive()).length(4).refine((row) => row.every((n, i) => i === 0 || n > row[i - 1]), "경계값은 작은 것부터 커지게 넣어 주세요.");
export const archiveGradesSchema = z.object({ grades: z.object({ perfViews: edges, perfLikes: edges, contrib: edges }).strict() }).strict();
export async function saveGradeBounds(actor: RequestActor, input: z.infer<typeof archiveGradesSchema>) {
  if (actor.type !== "user" || actor.role !== "admin") throw new ApiError(403, "ARCHIVE_GRADES_ADMIN", "관리자만 등급 기준을 바꿀 수 있어요.");
  const row = { record_type: "company_setting", title: "아카이브 성과 등급 기준", description: "아카이브 카드 성과도·기여도 등급의 경계값", status: "active", priority: "normal",
    brand: "브랜디액션", team: "콘텐츠", tags: ["콘텐츠", "아카이브"], metadata: { kind: "archive_grade_bounds", bounds: input.grades }, updated_by: actor.id };
  const service = createServiceSupabase();
  const { data: seen } = await service.from("os_records").select("id").eq("id", GRADES_ID).maybeSingle();
  const { error } = seen ? await service.from("os_records").update(row).eq("id", GRADES_ID)
    : await service.from("os_records").insert({ ...row, id: GRADES_ID, owner_id: actor.id, created_by: actor.id });
  if (error) throw new ApiError(500, "ARCHIVE_GRADES_SAVE_FAILED", "등급 기준을 저장하지 못했어요.");
  return { grades: input.grades };
}

export const archiveReachSchema = z.object({ reach: z.enum(["youtube", "instagram"]) }).strict();
/** 「유튜브 수치 채우기」 (admin): every YouTube video card gets its views · likes and its channel's subscribers · average views, read now. */
export async function fillArchiveReach(actor: RequestActor) {
  if (actor.type !== "user" || actor.role !== "admin") throw new ApiError(403, "ARCHIVE_REACH_ADMIN", "관리자만 수치를 채울 수 있어요.");
  const service = createServiceSupabase();
  const { data, error } = await service.from("os_documents").select("id,content_md,current_version")
    .or(folderUnder(await archiveRoots())).neq("status", "archived").limit(LIMIT);
  if (error) throw new ApiError(500, "ARCHIVE_READ_FAILED", "아카이브를 읽지 못했어요.");
  const cards = (data ?? []).flatMap((doc) => { const card = readArchive(String(doc.content_md ?? "")); const ref = card.format !== "채널" ? parseYoutubeRef(card.link) : null;
    return ref?.videoId ? [{ doc, id: ref.videoId }] : []; });
  const reach = await youtubeReach([...new Set(cards.map((card) => card.id))]);
  const day = new Date().toISOString().slice(0, 10);
  let filled = 0;
  for (const { doc, id } of cards) {
    const numbers = reach.get(id), content = String(doc.content_md ?? "");
    const next = numbers ? withArchiveNumbers(content, numbers, day) : content;
    if (next === content) continue;
    const { data: done } = await service.from("os_documents").update({ content_md: next }).eq("id", doc.id).eq("current_version", doc.current_version).select("id").maybeSingle();
    if (done) filled += 1;
  }
  return { videos: cards.length, filled };
}

/** 「인스타 수치 채우기」 (admin): the same run as the daily one, now. */
export async function fillInstagramReach(actor: RequestActor) {
  if (actor.type !== "user" || actor.role !== "admin") throw new ApiError(403, "ARCHIVE_REACH_ADMIN", "관리자만 수치를 채울 수 있어요.");
  if (!instagramReady()) throw new ApiError(503, "INSTAGRAM_NOT_CONNECTED", "인스타 연결 전이에요. 회사 인스타 비즈니스 계정 키를 넣으면 채울 수 있어요.");
  return syncInstagramArchive(Date.now() + 240_000);
}

const IG_PAGES = 10;   // ponytail: 500 recent posts per account; an older post stays 「못 찾음」 unless this grows
/** 인스타 카드 반응 수치 (2026-12-13), the daily run and the admin button: cards with no numbers and no reason yet (new ones the room,
 *  새로 만들기 or MCP made, the ~320 kept before), and the 1일 · 7일 재확인. One business_discovery walk per account covers all its cards.
 *  A hit call limit or the time running out stops it; what is left goes on in the next run. */
export async function syncInstagramArchive(deadline: number) {
  const service = createServiceSupabase(), today = new Date().toISOString().slice(0, 10);
  const { data, error } = await service.from("os_documents").select("id,content_md,current_version")
    .or(folderUnder(await archiveRoots())).neq("status", "archived").limit(LIMIT);
  if (error) throw new ApiError(500, "ARCHIVE_READ_FAILED", "아카이브를 읽지 못했어요.");
  const due = (data ?? []).flatMap((doc) => {
    const card = readArchive(String(doc.content_md ?? ""));
    if (card.platform !== "Instagram" || !card.link) return [];
    const age = daysSince(card.at, today) ?? 0, seen = card.checkedAt ? daysSince(card.at, card.checkedAt) : null;
    // a card with a reason (개인 계정 · 못 찾음 …) is not asked again; the admin can clear the line to retry it
    const wanted = !card.reachNote && (seen === null || (age >= 1 && seen < 1) || (age >= 7 && seen < 7));
    return wanted ? [{ doc, card }] : [];
  });
  const save = async (doc: { id: unknown; current_version: unknown }, content: string) => {
    const { data: done } = await service.from("os_documents").update({ content_md: content }).eq("id", doc.id).eq("current_version", doc.current_version).select("current_version").maybeSingle();
    return done ? Number(done.current_version) : 0;
  };
  let filled = 0, noted = 0, stopped: "" | "limit" | "time" = "";
  // The account each card belongs to: its 채널, its address, else Meta's oEmbed (written back so it is asked once).
  const byAccount = new Map<string, typeof due>();
  try {
    for (const item of due) {
      if (Date.now() > deadline) { stopped = "time"; break; }
      let name = (item.card.channel.startsWith("@") ? item.card.channel : handleOf(item.card.link)).replace(/^@/, "");
      if (!name) {
        name = await instagramAuthor(item.card.link);
        const content = String(item.doc.content_md ?? "");
        const next = withArchiveHeader(content, name ? "채널" : "수치 메모", name ? `@${name}` : "계정 이름을 못 찾음(삭제·비공개 게시물일 수 있음)");
        const version = await save(item.doc, next);
        if (version) { item.doc = { ...item.doc, content_md: next, current_version: version }; if (!name) noted += 1; }
        if (!name) continue;
      }
      byAccount.set(name, [...(byAccount.get(name) ?? []), item]);
    }
    for (const [name, items] of stopped ? [] : byAccount) {
      if (Date.now() > deadline) { stopped = "time"; break; }
      const codes = new Set(items.map(({ card }) => instagramCode(card.link)).filter(Boolean));
      const account = await instagramAccount(name, codes, codes.size ? IG_PAGES : 1);
      for (const { doc, card } of items) {
        const content = String(doc.content_md ?? ""), post = account.ok ? account.posts.get(instagramCode(card.link)) : undefined;
        const missing = account.ok && !post && card.format !== "채널" && !card.checkedAt ? `최근 게시물 ${IG_PAGES * 50}개 안에서 못 찾음` : "";
        // A recheck that no longer finds the post keeps its numbers and takes the account's new ones (the day moves on, so it is not asked again).
        let next = account.ok ? withArchiveNumbers(content, { ...post, followers: account.followers, avgViews: account.avgViews, avgLikes: account.avgLikes }, today)
          : withArchiveHeader(content, "수치 메모", account.reason);
        if (missing) next = withArchiveHeader(next, "수치 메모", missing);
        if (next !== content && await save(doc, next)) { if (post || card.format === "채널") filled += 1; else noted += 1; }
      }
    }
  } catch (reason) {
    if (!(reason instanceof InstagramLimit)) throw reason;
    stopped = "limit";
  }
  return { cards: due.length, filled, noted, stopped };
}

export const archiveChangeSchema = z.object({ id: z.string().uuid(), version: z.number().int().min(1),
  state: z.enum(ARCHIVE_STATES).optional(), topic: z.enum(ARCHIVE_TOPICS).optional() }).strict().refine((input) => input.state || input.topic, "바꿀 상태나 주제를 골라 주세요.");

// ── 채널별 카테고리 (개발 요청 2026-12-30): the lists in one company setting (fixed id), a card's own in its header line (lib/archive-category.ts) ──
const CATEGORIES_ID = "a7c4e9d0-0000-4000-8000-000000000004";
/** Every channel card with its categories: the saved ones, then the ones these labels name. */
async function readCategories(labels: string[]) {
  const [{ styles }, { data, error }] = await Promise.all([readChannelStyles(),
    createServiceSupabase().from("os_records").select("version,metadata").eq("id", CATEGORIES_ID).eq("record_type", "company_setting").maybeSingle()]);
  if (error) throw new ApiError(503, "ARCHIVE_CATEGORIES_READ_FAILED", "카테고리를 읽지 못했어요. 잠시 후 다시 시도해 주세요.");
  const saved = (data?.metadata?.channels ?? {}) as Record<string, ArchiveCategory[]>;
  return { version: data ? Number(data.version) : null, saved, channels: withSeen(styles.map(({ id, name }) => ({ id, name, categories: saved[id] ?? [] })), labels) };
}

/** One channel's list changed on top of the list as it is now (3 tries when someone else saves in between). The categories only titles name
 *  so far are saved with it, so the list never loses one a card was moved to. */
async function changeCategories(actor: RequestActor, channelId: string, change: (rows: ArchiveCategory[]) => ArchiveCategory[]) {
  const { data: titles, error: titlesError } = await actor.supabase.from("os_documents").select("title").or(folderUnder(await archiveRoots())).neq("status", "archived")
    .order("created_at", { ascending: false }).limit(LIMIT);
  if (titlesError) throw new ApiError(500, "ARCHIVE_READ_FAILED", "아카이브를 읽지 못했어요.");
  const labels = (titles ?? []).map((doc) => titleLabel(cardTitle(doc.title))), service = createServiceSupabase();
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const { version, saved, channels } = await readCategories(labels);
    const channel = channels.find((row) => row.id === channelId);
    if (!channel) throw new ApiError(404, "ARCHIVE_CHANNEL_NOT_FOUND", "그 채널은 지금 없어요. 새로 불러와 주세요.");
    let categories: ArchiveCategory[];
    try { categories = change(channel.categories); }
    catch (reason) { throw new ApiError(400, "ARCHIVE_CATEGORY_INVALID", (reason as Error).message); }
    if (JSON.stringify(categories) === JSON.stringify(saved[channelId] ?? [])) return { ...channel, categories };
    const metadata = { kind: "archive_categories", channels: { ...saved, [channelId]: categories } };
    const { data, error } = await (version === null
      ? service.from("os_records").insert({ id: CATEGORIES_ID, record_type: "company_setting", title: "아카이브 채널별 카테고리", description: "아카이브 카드를 채널마다 나누는 카테고리 목록",
          status: "active", priority: "normal", brand: "브랜디액션", team: "콘텐츠", tags: ["콘텐츠", "아카이브"], metadata, owner_id: actor.ownerId, created_by: actor.ownerId, updated_by: actor.ownerId })
      : service.from("os_records").update({ metadata, updated_by: actor.ownerId }).eq("id", CATEGORIES_ID).eq("version", version)).select("id").maybeSingle();
    if (!error && data) return { ...channel, categories };
  }
  throw new ApiError(409, "ARCHIVE_CATEGORIES_CHANGED", "다른 사람이 카테고리를 고치는 중이었어요. 새로 불러와 다시 해 주세요.");
}

const categoryName = z.string().transform(categoryText).pipe(z.string().min(1, "카테고리 이름을 써 주세요.").max(20, "카테고리 이름은 20자 안으로 써 주세요.")
  .regex(/^[^[\]|]+$/, "카테고리 이름에 [ ] | 는 쓸 수 없어요."));
export const archiveCategorySchema = z.object({ category: z.object({ channel: z.string().uuid(), name: categoryName, from: z.string().min(1).max(120).optional() }).strict() }).strict();
/** 추가, or 이름 바꾸기 with `from`: the cards in it follow by themselves (the old name stays known). */
export async function saveArchiveCategory(actor: RequestActor, { category }: z.infer<typeof archiveCategorySchema>) {
  requireAgentScope(actor, "knowledge.write");
  return { channel: await changeCategories(actor, category.channel, (rows) => editCategories(rows, category.name, category.from)) };
}

export const archiveCategorizeSchema = z.object({ place: z.object({ channel: z.string().uuid(), category: z.string().min(1).max(120) }).strict().nullable(),
  cards: z.array(z.object({ id: z.string().uuid(), version: z.number().int().min(1) }).strict()).min(1, "카드를 골라 주세요.").max(CATEGORIZE_MAX, `한 번에 ${CATEGORIZE_MAX}장까지 바꿀 수 있어요.`) }).strict();
/** One card or many into a channel's category (null = out of every channel). A card someone changed meanwhile, or that the member cannot read,
 *  stays as it is and is named in `failed`. */
export async function categorizeArchive(actor: RequestActor, input: z.infer<typeof archiveCategorizeSchema>) {
  requireAgentScope(actor, "knowledge.write");
  const { place } = input, cards = [...new Map(input.cards.map((card) => [card.id, card])).values()];
  let label = NO_PLACE;
  if (place) {
    const channel = await changeCategories(actor, place.channel, (rows) => {
      if (!findCategory(rows, place.category)) throw new Error("없는 카테고리예요. 목록을 새로 불러와 주세요.");
      return rows;
    });
    label = placeLabel(channel.name, findCategory(channel.categories, place.category)!.name);
  }
  const { data, error } = await actor.supabase.from("os_documents").select("id,content_md,current_version").in("id", cards.map((card) => card.id))
    .or(folderUnder(await archiveRoots())).neq("status", "archived");
  if (error) throw new ApiError(500, "ARCHIVE_READ_FAILED", "카드를 읽지 못했어요.");
  const seen = new Map((data ?? []).map((doc) => [doc.id as string, doc])), service = createServiceSupabase(), at = new Date().toISOString(), failed: string[] = [];
  for (let i = 0; i < cards.length; i += 6) await Promise.all(cards.slice(i, i + 6).map(async ({ id, version }) => {
    const doc = seen.get(id), content = String(doc?.content_md ?? "");
    if (doc?.current_version === version) {
      if (readArchive(content).label === label) return;
      const { data: done } = await service.from("os_documents").update({ content_md: withArchiveChange(content, { label }, actor.name || "구성원", at) })
        .eq("id", id).eq("current_version", version).select("id").maybeSingle();
      if (done) return;
    }
    failed.push(id);
  }));
  return { changed: cards.length - failed.length, failed };
}

/** A card the member can read (their own access), as the archive screen shows it. */
async function readCard(actor: RequestActor, id: string) {
  const { data, error } = await actor.supabase.from("os_documents").select("id,title,folder,content_md,current_version")
    .eq("id", id).or(folderUnder(await archiveRoots())).neq("status", "archived").maybeSingle();
  if (error) throw new ApiError(500, "ARCHIVE_READ_FAILED", "카드를 읽지 못했어요.");
  if (!data) throw new ApiError(404, "ARCHIVE_CARD_NOT_FOUND", "볼 수 있는 아카이브 카드가 아니에요.");
  return { ...data, title: cardTitle(data.title) };
}

export const archiveKeepSchema = z.object({ id: z.string().uuid() }).strict();
/**
 * 3단계 「담아 둔 영상에 담기」: a YouTube video card becomes a 틈새 재료 (주제 찾기 › 롱폼 › 담아 둔 영상) — the same record the 기획실's
 * own [담기] makes — unless that video is kept already. The card turns 주제 후보 either way. Other links have no 틈새 (it is counted by
 * YouTube video id), so they go to a 숏폼 · 광고 or a 스레드 글감 instead.
 */
/** `channel`: a 롱폼 picked for another channel (아카이브 주제 후보) keeps the video under that channel (metadata.ypChannel). */
export async function keepArchiveVideo(actor: RequestActor, input: z.infer<typeof archiveKeepSchema>, channel?: string) {
  const doc = await readCard(actor, input.id);
  const card = readArchive(String(doc.content_md ?? ""));
  const ref = parseYoutubeRef(card.link);
  if (!ref) throw new ApiError(422, "ARCHIVE_NOT_YOUTUBE_VIDEO", "유튜브 영상 링크만 담아 둔 영상에 담을 수 있어요.");
  const { data: kept, error: keptError } = await actor.supabase.from("os_records").select("id").eq("record_type", "content_topic")
    .eq("metadata->>studioKind", "outlier").eq("metadata->>youtubeId", ref.videoId).is("archived_at", null).limit(1).maybeSingle();
  if (keptError) throw new ApiError(500, "ARCHIVE_KEEP_READ_FAILED", "담아 둔 영상을 확인하지 못했어요.");
  let recordId = kept?.id as string | undefined;
  if (!recordId) {
    const title = String(doc.title ?? "").trim() || card.note.split("\n")[0] || ref.url;
    const views = Number(card.views) || null;
    const { data, error } = await actor.supabase.from("os_records").insert({ record_type: "content_topic", title: title.slice(0, 240),
      description: `텔레그램 아카이브(${card.room})에서 ${card.who}님이 올린 영상`, status: "review", priority: "normal", stage: "레퍼런스", brand: "", team: actor.team,
      source_url: ref.url, metric_current: views, metric_unit: "조회", tags: ["레퍼런스", "틈새재료", "아카이브"], owner_id: actor.ownerId, created_by: actor.ownerId, updated_by: actor.ownerId,
      metadata: { studioKind: "outlier", discoverySource: "keyword", baseline: null, youtubeId: ref.videoId, channelId: null, channelTitle: card.channel || "",
        thumbnail: card.thumbnail || `https://i.ytimg.com/vi/${ref.videoId}/hqdefault.jpg`, videoPublishedAt: null, views, subscribers: null, median: null, ratio: null,
        viewSubscriberRatio: null, durationSeconds: null, query: "텔레그램 아카이브", archiveDocumentId: doc.id, ...(channel ? { ypChannel: channel } : {}) } }).select("id").single();
    if (error) throw new ApiError(500, "ARCHIVE_KEEP_FAILED", "담아 둔 영상에 담지 못했어요.");
    recordId = data.id as string;
  }
  const changed = card.state === "주제 후보" ? { id: doc.id as string, version: doc.current_version as number }
    : await changeArchive(actor, { id: doc.id as string, version: doc.current_version as number, state: "주제 후보" });
  return { recordId, existed: Boolean(kept), ...changed };
}

// ── 회의 안건으로 (대표 2026-11-16: 「다가오는 회의에서 골라 붙이기」): one line at the end of a chosen meeting's 안건 ──
const teamOn = () => { if (!teamV1Enabled()) throw new ApiError(404, "TEAM_MENU_DISABLED", "팀 회의 기능이 꺼져 있어요."); };

/** The meetings not held yet (예정 · 진행 중) the member can see, soonest first. */
export async function upcomingMeetings(actor: RequestActor) {
  teamOn();
  const { data, error } = await actor.supabase.from("os_records").select("id,title,brand,status,starts_at,version")
    .eq("record_type", "meeting").eq("metadata->>workspace", "knowledge").in("status", ["planned", "active"]).is("archived_at", null)
    .order("starts_at", { ascending: true, nullsFirst: false }).limit(12);
  if (error) throw new ApiError(500, "ARCHIVE_MEETINGS_READ_FAILED", "다가오는 회의를 읽지 못했어요.");
  return { meetings: (data ?? []).map((row) => ({ id: row.id as string, title: String(row.title ?? ""), brand: String(row.brand ?? ""), status: String(row.status ?? ""),
    startsAt: (row.starts_at as string | null) ?? null })) };
}

/** A login wall's 「Instagram」 is no title: the note's first line (or the link) names the card instead. */
const cardName = (title: unknown, card: { platform: string; note: string; link: string }) =>
  String(title ?? "").trim() && String(title) !== card.platform ? String(title) : card.note.split("\n")[0] || card.link;

/** The 안건 line for a card: what it is, where, who brought it and why. */
export const agendaLine = (card: { link: string; who: string; note: string }, title: string) =>
  `- [레퍼런스] ${title.replace(/\s+/g, " ").slice(0, 80)}${card.link ? ` · ${card.link}` : ""} · ${card.who || "구성원"}${card.note ? `: ${card.note.split("\n")[0].slice(0, 120)}` : ""}`;

export const archiveMeetingSchema = z.object({ id: z.string().uuid(), meetingId: z.string().uuid() }).strict();
/** The card as one line at the end of the meeting's 안건 (what was written stays). The database lets only that meeting's attendees or an
 *  admin change it, and never a finished one; a card already there is not added twice. */
export async function addArchiveToMeeting(actor: RequestActor, input: z.infer<typeof archiveMeetingSchema>) {
  teamOn();
  const doc = await readCard(actor, input.id);
  const card = readArchive(String(doc.content_md ?? ""));
  const { data: meeting, error } = await actor.supabase.from("os_records").select("id,title,version,status,metadata")
    .eq("id", input.meetingId).eq("record_type", "meeting").is("archived_at", null).maybeSingle();
  if (error) throw new ApiError(500, "ARCHIVE_MEETINGS_READ_FAILED", "회의를 읽지 못했어요.");
  if (!meeting) throw new ApiError(404, "ARCHIVE_MEETING_NOT_FOUND", "볼 수 있는 회의가 아니에요.");
  const agenda = String((meeting.metadata as { agenda?: unknown } | null)?.agenda ?? "");
  const title = cardName(doc.title, card);
  if (card.link ? agenda.includes(card.link) : agenda.includes(agendaLine(card, title))) return { meetingId: meeting.id as string, added: false };
  const next = `${agenda.trimEnd()}${agenda.trim() ? "\n" : ""}${agendaLine(card, title)}`;
  const { error: saveError } = await actor.supabase.rpc("os_team_command", { p: { action: "meeting.save", id: meeting.id, expectedVersion: meeting.version, agenda: next } });
  if (saveError) {
    const why = saveError.message ?? "";
    if (/OS_MEETING_DENIED|OS_MEETING_REVIEW_LOCKED/.test(why)) throw new ApiError(403, "ARCHIVE_MEETING_DENIED", "그 회의의 참석자나 관리자만 안건을 붙일 수 있어요.");
    if (/OS_MEETING_LOCKED/.test(why)) throw new ApiError(409, "ARCHIVE_MEETING_LOCKED", "이미 끝난 회의예요. 다른 회의를 골라 주세요.");
    if (/OS_VERSION_CONFLICT/.test(why)) throw new ApiError(409, "ARCHIVE_MEETING_CHANGED", "회의가 방금 바뀌었어요. 다시 붙여 주세요.");
    throw new ApiError(502, "ARCHIVE_MEETING_SAVE_FAILED", "회의 안건에 붙이지 못했어요.");
  }
  return { meetingId: meeting.id as string, added: true };
}

// ── 썸네일 참고로 (요청 C 「썸네일 후보로 보내기」, 대표 2026-11-17 「썸네일 후보까지 만들자」): a YouTube video card joins a 기획안's
// 참고 영상 — what the 썸네일 후보 AI reads with each video's thumbnail (「왜 눌렸는지」), and the 기획안 AI too. Only a video still in
// 기획안 takes it; the 기획안's own save (who may edit, 컨펌 대기, version) decides the rest.
const v1On = async (actor: RequestActor) => { if (!(await youtubeV1Allowed(actor))) throw new ApiError(404, "YOUTUBE_V1_DISABLED", "유튜브 공정 화면을 사용할 수 없습니다."); };

/** The 롱폼 videos (실사 · 애니메이션) in 기획안 the member can see, the one worked on last first — 숏폼 · 카드뉴스 have no YouTube thumbnail
 *  (대표 2026-11-17 「롱폼만으로 좁혀줘」). */
export async function planVideos(actor: RequestActor) {
  await v1On(actor);
  const videos = (await listYoutubeProjects(actor)).filter((project) => project.yp.stage === "draft" && ["live", "anim"].includes(project.yp.topic.type ?? ""))
    .sort((a, b) => b.yp.contentUpdatedAt.localeCompare(a.yp.contentUpdatedAt)).slice(0, 30);
  return { videos: videos.map((project) => ({ id: project.id, title: projectName(project), kind: project.yp.topic.type ? YP_KIND_LABEL[project.yp.topic.type] : "" })) };
}

export const archivePlanSchema = z.object({ id: z.string().uuid(), projectId: z.string().uuid() }).strict();
export async function addArchiveToPlan(actor: RequestActor, input: z.infer<typeof archivePlanSchema>) {
  await v1On(actor);
  const doc = await readCard(actor, input.id);
  const card = readArchive(String(doc.content_md ?? ""));
  const ref = parseYoutubeRef(card.link);
  if (!ref) throw new ApiError(422, "ARCHIVE_NOT_YOUTUBE_VIDEO", "유튜브 영상 링크만 기획안 참고 영상에 넣을 수 있어요.");
  const project = await getYoutubeProject(actor, input.projectId);
  const { plan } = await readStages(actor.supabase, project);
  if ([...project.yp.topic.refs, ...plan.data.extraRefs, ...planSources(plan.data)].some((row) => sameRef(row, ref))) return { projectId: project.id, added: false };
  await saveYoutubeStage(actor, project.id, "plan", { expectedVersion: plan.version,
    patch: { extraRefs: [...plan.data.extraRefs, { ...ref, title: cardName(doc.title, card).slice(0, 200) }] } });
  return { projectId: project.id, added: true };
}

/** 상태 or 주제 (the folder moves with it — a person moving a card is the answer); stale versions are refused, never overwritten. */
export async function changeArchive(actor: RequestActor, input: z.infer<typeof archiveChangeSchema>) {
  const { data: seen, error: seenError } = await actor.supabase.from("os_documents").select("id,folder,content_md,current_version")
    .eq("id", input.id).or(folderUnder(await archiveRoots())).neq("status", "archived").maybeSingle();
  if (seenError) throw new ApiError(500, "ARCHIVE_READ_FAILED", "카드를 읽지 못했어요.");
  if (!seen) throw new ApiError(404, "ARCHIVE_CARD_NOT_FOUND", "볼 수 있는 아카이브 카드가 아니에요.");
  if (seen.current_version !== input.version) throw new ApiError(409, "ARCHIVE_CARD_CHANGED", "다른 사람이 먼저 바꿨어요. 목록을 새로 불러왔어요.");
  const content = withArchiveChange(String(seen.content_md ?? ""), { state: input.state, topic: input.topic }, actor.name || "구성원", new Date().toISOString());
  const { data, error } = await createServiceSupabase().from("os_documents").update({ content_md: content, ...(input.topic ? { folder: `${await archiveFolder()}/${input.topic}` } : {}) })
    .eq("id", input.id).eq("current_version", input.version).select("id,current_version").maybeSingle();
  if (error || !data) throw new ApiError(409, "ARCHIVE_CARD_CHANGED", "다른 사람이 먼저 바꿨어요. 목록을 새로 불러왔어요.");
  return { id: data.id as string, version: data.current_version as number };
}

// ── 새로 만들기 (대표 2026-12-08 「노션처럼 새 페이지」): a card typed on the screen — 제목 · 본문 · 영상 링크 — kept like a room's card
// (same folder, same header), so every filter, button and the Telegram rooms' 「같은 링크는 한 장」 treat it the same.
export const archivePageSchema = z.object({ title: z.string().trim().min(1, "제목을 써 주세요.").max(120, "제목은 120자 안으로 써 주세요."),
  body: z.string().max(20_000, "본문은 2만 자 안으로 써 주세요."), link: z.string().trim().max(2_000).refine((value) => !value || /^https?:\/\/\S+$/i.test(value), "링크는 https:// 로 시작하게 붙여 넣어 주세요."),
  topic: z.enum(ARCHIVE_TOPICS) }).strict();

export async function createArchivePage(actor: RequestActor, input: z.infer<typeof archivePageSchema>) {
  if (actor.type === "agent" && !actor.scopes.includes("knowledge.write")) throw new ApiError(403, "ARCHIVE_WRITE_DENIED", "쓰기 권한이 있는 키만 페이지를 만들 수 있어요.");
  const body = input.body.trim();
  if (safeComment(body) !== body) throw new ApiError(400, "ARCHIVE_PAGE_ACCOUNT", "아이디·비밀번호 같은 계정 정보는 아카이브에 넣을 수 없어요.");
  const link = input.link ? normalizeLink(input.link) : null;
  const keys = link ? linkKeys(link) : [];
  const service = createServiceSupabase();
  if (keys.length) {
    const { data: same, error } = await service.from("os_documents").select("title").in("source", [...ARCHIVE_SOURCES]).overlaps("tags", keys).neq("status", "archived").limit(1).maybeSingle();
    if (error) throw new ApiError(500, "ARCHIVE_READ_FAILED", "아카이브를 확인하지 못했어요.");
    if (same) throw new ApiError(409, "ARCHIVE_PAGE_SAME_LINK", `이미 아카이브에 있는 링크예요: 「${cardTitle(same.title)}」. 찾기 칸에 링크를 넣으면 나와요.`);
  }
  const facts = link ? await linkFacts(link) : { title: "", channel: "", thumbnail: "", views: null, likes: null };
  const receipt = `archive:${randomUUID()}`;
  const { title, content } = archiveDocument({ link, platform: link ? platformOf(link) : "직접 작성", format: link ? formatOf(link) : "메모", topic: input.topic,
    ...facts, image: "", title: input.title,
    first: { at: new Date().toISOString(), room: ARCHIVE_PAGE_ROOM, who: actor.name || "구성원", comment: body, receipt } }, "archive");
  const { data, error } = await service.from("os_documents").insert({ title, content_md: content, folder: `${await archiveFolder()}/${input.topic}`, status: "team", source: "archive",
    source_ref: receipt, owner_id: actor.ownerId, created_by: actor.ownerId, brand: "", team: "", tags: ["reference", "archive", ...keys] }).select("id").single();
  if (error) throw new ApiError(500, "ARCHIVE_PAGE_SAVE_FAILED", "페이지를 저장하지 못했어요.");
  return { id: data.id as string };
}

// ── 잡담 사진 정리 (수정 요청 2026-12-09, 한 번만): the photo cards already kept from the AI · 인스타 rooms get the same 자료 / 잡담 question
// the room hook now asks. 「preview」 lists the 잡담 ones (nothing changes) for the requester to look over; 「apply」 moves only the listed
// cards to 보관, and only those still 새로 들어옴 that no person has changed. Admin only.
export const archiveChatterSchema = z.union([z.object({ chatter: z.literal("preview") }).strict(),
  z.object({ chatter: z.literal("apply"), ids: z.array(z.string().uuid()).min(1).max(500) }).strict()]);
const CHATTER_BY = "자동 정리(잡담 사진)";
const untouchedPhoto = (content: string) => {
  const card = readArchive(content);
  return !card.link && card.state === "새로 들어옴" && card.format !== "메모" && card.room !== ARCHIVE_PAGE_ROOM && !/^## 바꾼 기록$/m.test(content)
    && chatterCandidate({ link: null, room: card.room, comment: card.note }) ? card : null;
};

export async function sweepArchiveChatter(actor: RequestActor, input: z.infer<typeof archiveChatterSchema>) {
  if (actor.type !== "user" || actor.role !== "admin") throw new ApiError(403, "ARCHIVE_CHATTER_ADMIN", "관리자만 정리할 수 있어요.");
  const service = createServiceSupabase();
  const { data, error } = await service.from("os_documents").select("id,title,content_md,current_version")
    .or(folderUnder(await archiveRoots())).neq("status", "archived").order("created_at", { ascending: false }).limit(LIMIT);
  if (error) throw new ApiError(500, "ARCHIVE_READ_FAILED", "아카이브를 읽지 못했어요.");
  const targets = (data ?? []).flatMap((doc) => { const card = untouchedPhoto(String(doc.content_md ?? "")); return card ? [{ doc, card }] : []; });
  if (input.chatter === "apply") {
    const wanted = new Set(input.ids), at = new Date().toISOString();
    let moved = 0;
    for (const { doc } of targets.filter(({ doc }) => wanted.has(doc.id as string))) {
      const content = withArchiveChange(String(doc.content_md ?? ""), { state: ARCHIVE_HIDDEN_STATE }, CHATTER_BY, at);
      const { data: done } = await service.from("os_documents").update({ content_md: content }).eq("id", doc.id).eq("current_version", doc.current_version).select("id").maybeSingle();
      if (done) moved += 1;
    }
    return { moved, skipped: input.ids.length - moved };
  }
  // ponytail: one AI call per card, six at a time; page it if a sweep ever passes the function's time.
  const verdicts: { id: string; title: string; room: string; who: string; at: string; note: string; image: string }[] = [];
  for (let i = 0; i < targets.length; i += 6) await Promise.all(targets.slice(i, i + 6).map(async ({ doc, card }) => {
    const path = card.image.startsWith("os-content-media/") ? card.image.slice("os-content-media/".length) : "";
    const file = path ? await service.storage.from("os-content-media").download(path) : null;
    const bytes = file?.data ? new Uint8Array(await file.data.arrayBuffer()) : null;
    const { chatter } = await aiTopic({ comment: card.note, link: null, platform: card.platform, format: card.format, title: "", channel: "", room: card.room,
      chatter: { photo: photoForAi(bytes) } });
    if (!chatter) return;
    const signed = path ? (await service.storage.from("os-content-media").createSignedUrl(path, SIGN_SECONDS)).data : null;
    verdicts.push({ id: doc.id as string, title: cardTitle(doc.title), room: card.room, who: card.who, at: card.at, note: card.note, image: signed?.signedUrl ?? "" });
  }));
  return { checked: targets.length, chatter: verdicts.sort((a, b) => b.at.localeCompare(a.at)) };
}
