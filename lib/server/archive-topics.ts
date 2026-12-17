// 아카이브에서 뽑은 주제 후보 (개발 요청 2026-12-15): once a day after the morning collection, and on 「지금 다시 뽑기」, GPT groups the
// archive cards of the last 7 or 30 days into up to five topics per channel. The lists sit in one record (fixed id); a person picks one
// and its cards turn 「사용함」, so they never feed the same candidate again.
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ApiError } from "@/lib/http";
import { createServiceSupabase } from "@/lib/supabase/server";
import { cardTitle, readArchive } from "@/lib/telegram-archive";
import { archiveRoots, folderUnder } from "@/lib/server/content-locations";
import { gradeBounds } from "@/lib/archive-grade";
import { DEFAULT_TOPIC_BAR, readCandidates, topicCards, TOPIC_BARS, TOPIC_DAYS, TOPIC_FORMATS, TOPIC_MAX, type TopicBar, type TopicCandidate, type TopicEvidence, type TopicFormat } from "@/lib/archive-topics";
import { channelCanonTitle, type ChannelStyle } from "@/lib/youtube-process/channel-style";
import { GPT_TIERS } from "@/lib/youtube-process/gpt-draft";
import type { RequestActor } from "./auth";
import { changeArchive, keepArchiveVideo } from "./content-archive";
import { generateContentText } from "./content-model";
import { creditTier } from "./openai-credit";
import { readChannelStyles } from "./youtube-channel-styles";

const STORE_ID = "a7c4e9d0-0000-4000-8000-000000000002";
const GRADES_ID = "a7c4e9d0-0000-4000-8000-000000000001";
interface ChannelTopics { at: string; days: number; bar: TopicBar; cards: number; candidates: TopicCandidate[] }
type Store = Record<string, ChannelTopics>;

async function readStore(): Promise<Store> {
  const { data } = await createServiceSupabase().from("os_records").select("metadata").eq("id", STORE_ID).maybeSingle();
  const saved = data?.metadata?.channels;
  return saved && typeof saved === "object" ? saved as Store : {};
}
async function writeStore(channels: Store, by: string) {
  const service = createServiceSupabase();
  const row = { record_type: "company_setting", title: "아카이브 주제 후보", description: "주제 찾기 맨 위 「아카이브에서 뽑은 주제 후보」의 채널별 목록", status: "active",
    priority: "normal", brand: "브랜디액션", team: "콘텐츠", tags: ["콘텐츠", "아카이브"], metadata: { kind: "archive_topic_candidates", channels }, updated_by: by };
  const { data: seen } = await service.from("os_records").select("id").eq("id", STORE_ID).maybeSingle();
  const { error } = seen ? await service.from("os_records").update(row).eq("id", STORE_ID)
    : await service.from("os_records").insert({ ...row, id: STORE_ID, owner_id: by, created_by: by });
  if (error) throw new ApiError(500, "ARCHIVE_TOPICS_SAVE_FAILED", "주제 후보를 저장하지 못했어요.");
}

/** What the screen shows: every channel's list, without the candidates already picked. */
export async function listArchiveTopics() {
  const store = await readStore();
  return { channels: Object.fromEntries(Object.entries(store).map(([id, row]) => [id, { ...row, candidates: row.candidates.filter((item) => !item.usedAt) }])) };
}

async function archiveCards(days: number) {
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const service = createServiceSupabase();
  const [{ data, error }, { data: setting }] = await Promise.all([
    service.from("os_documents").select("id,title,content_md,created_at").or(folderUnder(await archiveRoots())).neq("status", "archived").gte("created_at", since).limit(2_000),
    service.from("os_records").select("metadata").eq("id", GRADES_ID).maybeSingle()]);
  if (error) throw new ApiError(500, "ARCHIVE_READ_FAILED", "아카이브를 읽지 못했어요.");
  const cards = (data ?? []).map((doc) => ({ ...readArchive(String(doc.content_md ?? "")), id: String(doc.id), title: cardTitle(doc.title), createdAt: String(doc.created_at ?? "") }));
  return { cards, bounds: gradeBounds(setting?.metadata?.bounds) };
}

async function canonText(card: ChannelStyle) {
  const { data } = await createServiceSupabase().from("os_documents").select("content_md").eq("title", channelCanonTitle(card.name)).neq("status", "archived")
    .order("updated_at", { ascending: false }).limit(1).maybeSingle();
  return String(data?.content_md ?? "").slice(0, 12_000);
}

const prompt = (card: ChannelStyle, canon: string, rows: string) => `당신은 「${card.name}」 채널의 콘텐츠 기획자입니다. 아래 아카이브 카드(최근 반응이 좋았던 레퍼런스)를 묶어 우리 채널이 다룰 주제 후보를 최대 ${TOPIC_MAX}개 만듭니다.

## 채널
- 목적: ${card.purpose || "(적지 않음)"}
- 콘셉트: ${card.concept || "(적지 않음)"}
- 다루는 주제: ${card.topics || "(적지 않음)"}
${canon ? `\n## 채널 정본 (타겟 · 메시지 · 말투는 이 문서를 따릅니다)\n${canon}\n` : ""}
## 후보 양식 (쓰레드 자동화 운영 정본 §4와 같은 기준)
- title: 우리가 끝까지 답할 질문 형태의 내부 주제명. 최종 카피가 아닙니다.
- reader: 우리 독자는 누구이며 무엇을 이해하거나 판단하려 하나. 직장인 · 사업자 같은 신분만 적지 않습니다.
- why: 근거 카드들이 왜 반응했나. 카드에 공통으로 보이는 공식(훅 · 구성 · 장면)을 적습니다.
- angle: 같은 소재를 우리 채널은 어떤 각도로 다루나.
- evidence: 근거 카드 id 목록. 아래 목록의 id만 씁니다. 한 후보에 1~6개.
- format: 가장 맞는 형식 하나. "longform" | "short" | "card".
- verdict: "추천" | "보완" | "보류". reason: 판정 이유 한두 문장.
- checked: 이번에 실제로 확인한 범위(카드 제목 · 메모 · 수치). unchecked: 원문을 보지 못해 확인이 더 필요한 것.

## 지키는 것
- 카드에 없는 사실 · 수치 · 후기는 지어내지 않습니다. 근거가 부족하면 후보 수를 줄입니다.
- 채널 주제와 맞지 않는 카드는 쓰지 않습니다. 같은 카드를 여러 후보에 겹쳐 쓰지 않습니다.
- 답은 {"candidates":[...]} JSON 객체 하나로만 냅니다.

## 아카이브 카드 (id | 방 | 플랫폼·형식 | 제목 | 계정 | 반응 | 메모)
${rows}`;

/** One channel's run: the cards, one GPT call, the answer checked against the cards it was given. Not saved here. */
async function runChannel(card: ChannelStyle, days: number, bar: TopicBar): Promise<ChannelTopics> {
  const [{ cards, bounds }, canon, tier] = await Promise.all([archiveCards(days), canonText(card), creditTier()]);
  const picked = topicCards(cards, { days, bar, now: Date.now(), bounds });
  const at = new Date().toISOString();
  if (!picked.length) return { at, days, bar, cards: 0, candidates: [] };
  const given = new Map<string, TopicEvidence>(picked.map(({ card: item, grade }) => [item.id, { id: item.id, title: (item.title || item.note.split("\n")[0] || item.link).slice(0, 120),
    link: item.link, room: item.room, perf: grade.perf ?? "", contrib: grade.contrib ?? "" }]));
  const rows = picked.map(({ card: item, grade }) => [item.id, item.room, `${item.platform}·${item.format}`, item.title.slice(0, 100), item.channel.slice(0, 40),
    grade.value === null ? "수치 없음" : `${grade.basis} ${grade.value} · 성과도 ${grade.perf ?? "-"} · 기여도 ${grade.contrib ?? "-"}`,
    item.note.replace(/\s+/g, " ").slice(0, 300)].join(" | ")).join("\n");
  const { model, effort } = GPT_TIERS[tier];
  const answer = await generateContentText({ model, effort, maxTokens: 16_000, timeoutMs: 240_000, prompt: prompt(card, canon, rows) });
  let raw: unknown;
  try { raw = JSON.parse(answer); } catch { throw new ApiError(502, "ARCHIVE_TOPICS_BAD_ANSWER", "AI 답을 읽지 못했어요. 한 번 더 눌러 주세요."); }
  return { at, days, bar, cards: picked.length, candidates: readCandidates(raw, given, randomUUID) };
}

export const archiveTopicsRunSchema = z.object({ channel: z.string().uuid(), days: z.union(TOPIC_DAYS.map((n) => z.literal(n)) as [z.ZodLiteral<7>, z.ZodLiteral<30>]).default(7),
  bar: z.enum(TOPIC_BARS).default(DEFAULT_TOPIC_BAR) }).strict();
/** 「지금 다시 뽑기」: one channel, now. */
export async function refreshArchiveTopics(actor: RequestActor, input: z.infer<typeof archiveTopicsRunSchema>) {
  const { styles } = await readChannelStyles();
  const card = styles.find((style) => style.id === input.channel);
  if (!card) throw new ApiError(404, "CHANNEL_NOT_FOUND", "채널을 찾지 못했어요.");
  const row = await runChannel(card, input.days, input.bar);
  // ponytail: read-modify-write of one record; two people re-running at the same second could drop one channel's list (the next run fills it).
  await writeStore({ ...await readStore(), [card.id]: row }, actor.ownerId);
  return { channel: card.id, ...row };
}

/** The daily run (vercel.json, after the 08:00 collection): every channel with the defaults; a channel that fails keeps yesterday's list. */
export async function refreshAllArchiveTopics() {
  const { styles } = await readChannelStyles();
  const results = await Promise.allSettled(styles.map((card) => runChannel(card, 7, DEFAULT_TOPIC_BAR)));
  const store = await readStore();
  const failed: string[] = [];
  results.forEach((result, i) => { if (result.status === "fulfilled") store[styles[i].id] = result.value; else failed.push(styles[i].name); });
  // The daily run has no person: it writes as the first active admin, like the other daily jobs.
  const { data: admin } = await createServiceSupabase().from("os_profiles").select("id").eq("is_active", true).eq("role", "admin").order("id").limit(1).maybeSingle();
  if (results.some((result) => result.status === "fulfilled") && admin) await writeStore(store, String(admin.id));
  return { channels: styles.length, failed };
}

export const archiveTopicsUseSchema = z.object({ channel: z.string().uuid(), candidate: z.string().uuid(), format: z.enum(Object.keys(TOPIC_FORMATS) as [TopicFormat, ...TopicFormat[]]) }).strict();
/** A person picks a candidate and a 형식: its cards turn 「사용함」 (YouTube ones go into 담아 둔 영상 first for a 롱폼). */
export async function pickArchiveTopic(actor: RequestActor, input: z.infer<typeof archiveTopicsUseSchema>) {
  const store = await readStore();
  const row = store[input.channel];
  const candidate = row?.candidates.find((item) => item.id === input.candidate);
  if (!row || !candidate) throw new ApiError(404, "ARCHIVE_TOPIC_NOT_FOUND", "후보를 찾지 못했어요. 목록을 새로 불러와 주세요.");
  if (candidate.usedAt) throw new ApiError(409, "ARCHIVE_TOPIC_USED", "이미 고른 후보예요.");
  const { styles } = await readChannelStyles();
  const channel = styles[0]?.id === input.channel ? undefined : input.channel;
  let kept = 0;
  for (const card of candidate.evidence) {
    if (input.format === "longform" && /youtu\.?be/.test(card.link)) {
      await keepArchiveVideo(actor, { id: card.id }, channel).then(() => { kept += 1; }, () => undefined);
    }
    const { data } = await actor.supabase.from("os_documents").select("current_version,content_md").eq("id", card.id).maybeSingle();
    if (!data || readArchive(String(data.content_md ?? "")).state === "사용함") continue;
    await changeArchive(actor, { id: card.id, version: Number(data.current_version), state: "사용함" }).catch(() => undefined);
  }
  candidate.usedAt = new Date().toISOString(); candidate.usedAs = input.format;
  await writeStore({ ...await readStore(), [input.channel]: row }, actor.ownerId);
  return { candidate, kept };
}
