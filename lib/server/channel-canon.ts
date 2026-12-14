import { ApiError } from "@/lib/http";
import { createServiceSupabase } from "@/lib/supabase/server";
import { canonChannels, channelBriefText, CHANNEL_CANON_SUFFIX, channelCanonTitle, channelOf, followCanon, PURPOSE_CANON_PREFIX, purposeCanonTitle } from "@/lib/youtube-process/channel-style";
import { readChannelStyles } from "./youtube-channel-styles";

// 다채널 3단계 (2026-11-07, OS 문서 「다채널 콘텐츠 운영 설계」 §2): a channel other than the 기본 채널 makes its content by its
// 목적 정본 — one OS document per purpose, titled 「목적 정본 — {목적}」, shared by every channel with that purpose — and by its
// channel card. The 기본 채널 keeps reading the canons it always read, so nothing changes for it.

/** The newest live 목적 정본 for a purpose, or null. */
export const purposeCanon = (purpose: string) => canonByTitle(purposeCanonTitle(purpose));
async function canonByTitle(title: string) {
  const { data, error } = await createServiceSupabase().from("os_documents").select("id,title,content_md").eq("title", title)
    .neq("status", "archived").order("updated_at", { ascending: false }).limit(1);
  if (error) throw new ApiError(503, "CHANNEL_CANON_READ_FAILED", "목적 정본을 읽지 못했어요. 잠시 뒤 다시 해 주세요.");
  const row = data?.[0];
  return row ? { id: row.id as string, title: row.title as string, channels: canonChannels((row.content_md as string | null) ?? "") } : null;
}

/** Every live 목적 정본 (newest per title) with the channels its 「채널 카드」 table offers, for the channel card editor. */
export async function purposeCanons() {
  const { data, error } = await createServiceSupabase().from("os_documents").select("id,title,content_md").like("title", `${PURPOSE_CANON_PREFIX}%`)
    .neq("status", "archived").order("updated_at", { ascending: false }).limit(50);
  if (error) throw new ApiError(503, "CHANNEL_CANON_READ_FAILED", "목적 정본을 읽지 못했어요. 잠시 뒤 다시 해 주세요.");
  const rows = (data ?? []).filter((row, at, all) => all.findIndex(other => other.title === row.title) === at);
  return rows.map(row => ({ id: row.id as string, title: row.title as string, purpose: (row.title as string).slice(PURPOSE_CANON_PREFIX.length).trim(),
    channels: canonChannels((row.content_md as string | null) ?? "") }));
}

/** The channels that have their own live 「{채널} — 채널 정본」, by name, for the channel card editor. */
export async function channelCanonNames() {
  const { data, error } = await createServiceSupabase().from("os_documents").select("title").like("title", `%${CHANNEL_CANON_SUFFIX}`).neq("status", "archived").limit(50);
  if (error) throw new ApiError(503, "CHANNEL_CANON_READ_FAILED", "채널 정본을 읽지 못했어요. 잠시 뒤 다시 해 주세요.");
  return [...new Set((data ?? []).map(row => (row.title as string).slice(0, -CHANNEL_CANON_SUFFIX.length).trim()))];
}

/**
 * The channel a project is made for when it is not the 기본 채널, with its 목적 정본; null for the 기본 채널, a record that is not a
 * project, or before any card exists. A card without a purpose, or a purpose without its 목적 정본, stops the AI work with what to do.
 */
export async function channelContext(projectId: string | null | undefined) {
  if (!projectId) return null;
  const [{ data }, { styles }] = await Promise.all([
    createServiceSupabase().from("os_records").select("metadata").eq("id", projectId).maybeSingle(), readChannelStyles()]);
  const card = channelOf(styles, (data?.metadata?.yp as { topic?: { channel?: string } } | undefined)?.topic?.channel);
  if (!card || card.id === styles[0].id) return null;
  // 채널 3개 관리 (대표 2026-12-14): a channel with its own 「{채널} — 채널 정본」 (유튜브 채널 지도) is made by it and needs no 목적.
  const own = await canonByTitle(channelCanonTitle(card.name));
  if (!own && !card.purpose?.trim()) throw new ApiError(409, "CHANNEL_PURPOSE_MISSING", `「${card.name}」 채널 카드에 목적을 적어 주세요. 채널/링크 관리 › 채널에서 적어요.`);
  const canon = own ?? await purposeCanon(card.purpose!);
  if (!canon) throw new ApiError(409, "CHANNEL_CANON_MISSING", `「${purposeCanonTitle(card.purpose!)}」 문서가 OS에 없어요. 이 채널은 목적 정본을 만든 뒤에 AI로 만들 수 있어요.`);
  const followed = followCanon(card, canon.channels);
  return { card: followed, canon, text: channelBriefText(followed, canon) };
}
