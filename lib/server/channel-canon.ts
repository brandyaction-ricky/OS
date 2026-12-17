import { ApiError } from "@/lib/http";
import { createServiceSupabase } from "@/lib/supabase/server";
import { channelBriefText, channelOf } from "@/lib/youtube-process/channel-style";
import { channelCanonDoc } from "./canon-roles";
import type { ChannelText } from "@/lib/youtube-process/stages";
import { readChannelStyles } from "./youtube-channel-styles";

// 다채널 (2026-11-07; 대표 2026-12-14 「불필요한 절차는 전부 없애」): a channel other than the 기본 채널 makes its content by its card and
// its own channel 정본 — since 2026-12-17 the document picked on the card (canonId), not one found by title.

/** The documents the card editor offers as a 채널 정본: titled 「[채널] …」 (문서 지도 이름 규칙) or 「… — 채널 정본」 (before it). Only a list
 *  to pick from; what a channel reads is the id it saved. */
export async function channelCanons() {
  const db = createServiceSupabase();
  const read = (pattern: string) => db.from("os_documents").select("id,title").like("title", pattern).neq("status", "archived").order("updated_at", { ascending: false }).limit(50);
  const [named, old] = await Promise.all([read("[채널]%"), read("% — 채널 정본")]);
  if (named.error || old.error) throw new ApiError(503, "CHANNEL_CANON_READ_FAILED", "채널 정본을 읽지 못했어요. 잠시 뒤 다시 해 주세요.");
  return [...(named.data ?? []), ...(old.data ?? [])].map(row => ({ id: row.id as string, title: row.title as string }));
}

/** The channel card a project is made for (the 기본 채널 for a record without one), with whether it is the 기본 채널. */
export async function projectCard(projectId: string | null | undefined) {
  const { styles } = await readChannelStyles();
  if (!projectId || !styles.length) return { card: styles[0] ?? null, isDefault: true };
  const { data } = await createServiceSupabase().from("os_records").select("metadata").eq("id", projectId).maybeSingle();
  const card = channelOf(styles, (data?.metadata?.yp as { topic?: { channel?: string } } | undefined)?.topic?.channel)!;
  return { card, isDefault: card.id === styles[0].id };
}

/** The 설명란 · 고정 댓글 틀 of a project's channel (대표 2026-12-14); `myin` = the 기본 채널. */
export async function channelText(projectId: string | null | undefined): Promise<ChannelText & { name: string }> {
  const { card, isDefault } = await projectCard(projectId);
  return { myin: isDefault, name: card?.name ?? "", desc: card?.desc ?? "", pinned: card?.pinned ?? "" };
}

/** The brief an AI reads first for a project on another channel; null for the 기본 채널. */
/** The 채널 정본's 「제목과 표지」 line, plain text: who is in the thumbnail and how (대표 2026-12-16, 베이직한 생각 4절). */
export const coverLine = (md: string) => {
  const line = /^\s*-\s*\*\*제목과 표지[^\n]*/m.exec(md)?.[0];
  return line ? line.replace(/^\s*-\s*/, "").replace(/\*\*/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").trim().slice(0, 1500) : "";
};

/** cover: the 기획안 · 썸네일 · 제목 다시 뽑기 cards also get the 정본's 「제목과 표지」 line pasted in. */
export async function channelContext(projectId: string | null | undefined, longform = false, cover = false) {
  if (!projectId) return null;
  const { card, isDefault } = await projectCard(projectId);
  if (!card || isDefault) return null;
  const row = await channelCanonDoc(createServiceSupabase(), card, true);
  const canon = { id: row.id, title: row.title };
  return { card, canon, text: channelBriefText(card, canon, longform, cover ? coverLine(String(row.content_md ?? "")) : "") };
}
