import { ApiError } from "@/lib/http";
import { createServiceSupabase } from "@/lib/supabase/server";
import { canonChannels, CHANNEL_CANON_SUFFIX, channelBriefText, channelCanonTitle, channelOf, followCanon, PURPOSE_CANON_PREFIX, purposeCanonTitle } from "@/lib/youtube-process/channel-style";
import { readChannelStyles } from "./youtube-channel-styles";

// 다채널 3단계 (2026-11-07, OS 문서 「다채널 콘텐츠 운영 설계」 §2): a channel other than the 기본 채널 makes its content by its
// 목적 정본 — one OS document per purpose, titled 「목적 정본 — {목적}」, shared by every channel with that purpose — and by its
// channel card. The 기본 채널 keeps reading the canons it always read, so nothing changes for it.

/** The newest live document with this exact title (a 목적 정본 or a 채널 정본), or null. */
async function canonByTitle(title: string) {
  const { data, error } = await createServiceSupabase().from("os_documents").select("id,title,content_md").eq("title", title)
    .neq("status", "archived").order("updated_at", { ascending: false }).limit(1);
  if (error) throw new ApiError(503, "CHANNEL_CANON_READ_FAILED", "채널의 정본을 읽지 못했어요. 잠시 뒤 다시 해 주세요.");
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

/** Every live 채널 정본 (「{채널 이름} — 채널 정본」), so the editor can show which one a card without a 목적 reads. */
export async function channelCanons() {
  const { data, error } = await createServiceSupabase().from("os_documents").select("id,title").like("title", `%${CHANNEL_CANON_SUFFIX}`)
    .neq("status", "archived").order("updated_at", { ascending: false }).limit(50);
  if (error) throw new ApiError(503, "CHANNEL_CANON_READ_FAILED", "채널 정본을 읽지 못했어요. 잠시 뒤 다시 해 주세요.");
  return (data ?? []).filter((row, at, all) => all.findIndex(other => other.title === row.title) === at).map(row => ({ id: row.id as string, title: row.title as string }));
}

/**
 * The channel a project is made for when it is not the 기본 채널, with its 목적 정본; null for the 기본 채널, a record that is not a
 * project, or before any card exists. A card without a 목적 reads 「{채널 이름} — 채널 정본」; a missing 정본 stops the AI work with what to do.
 */
export async function channelContext(projectId: string | null | undefined) {
  if (!projectId) return null;
  const [{ data }, { styles }] = await Promise.all([
    createServiceSupabase().from("os_records").select("metadata").eq("id", projectId).maybeSingle(), readChannelStyles()]);
  const card = channelOf(styles, (data?.metadata?.yp as { topic?: { channel?: string } } | undefined)?.topic?.channel);
  if (!card || card.id === styles[0].id) return null;
  const title = card.purpose?.trim() ? purposeCanonTitle(card.purpose) : channelCanonTitle(card.name);
  const canon = await canonByTitle(title);
  if (!canon) throw new ApiError(409, "CHANNEL_CANON_MISSING", `「${title}」 문서가 OS에 없어요. 이 채널은 그 정본을 만든 뒤에 AI로 만들 수 있어요.`);
  const followed = followCanon(card, canon.channels);
  return { card: followed, canon, text: channelBriefText(followed, canon) };
}
