import { createServiceSupabase } from "@/lib/supabase/server";
import type { RequestActor } from "./auth";
import { canUseConnection } from "./channel-access";

export const CHANNEL_ID = /^UC[A-Za-z0-9_-]{22}$/;
type Connection = { channelId: string; title: string };
type Card = { id: string; name: string; channel: string; youtube?: string };

// This table is service-only. Keep the same user scope as /api/v1/channels
// and check each owner's active status without loading any OAuth credentials.
export async function overviewYoutubeConnections(actor: RequestActor): Promise<Connection[]> {
  if (actor.type !== "user") return [];
  const db = createServiceSupabase();
  const { data, error } = await db.from("os_youtube_connections")
    .select("owner_id,team_shared,channel_id,channel_title")
    .or(`owner_id.eq.${actor.id},team_shared.eq.true`)
    .order("connected_at", { ascending: true });
  if (error || !data) throw new Error("유튜브 연결 목록 조회 실패");
  const visible = data.filter(row => canUseConnection(actor, row) && CHANNEL_ID.test(row.channel_id));
  if (!visible.length) return [];
  const owners = [...new Set(visible.map(row => row.owner_id))];
  const profiles = await db.from("os_profiles").select("id,is_active").in("id", owners);
  if (profiles.error || !profiles.data) throw new Error("유튜브 연결 상태 조회 실패");
  const active = new Set(profiles.data.filter(p => p.is_active === true).map(p => p.id));
  return visible.filter(row => active.has(row.owner_id)).map(row => ({
    channelId: row.channel_id, title: row.channel_title.trim() || row.channel_id,
  }));
}

// A legacy card may only specify the intended YouTube title. Use it when
// exactly one visible ID matches exactly one card. Never guess a default.
export function matchYoutubeCards(cards: Card[], connections: Connection[], registry: Map<string, string>) {
  const titleKey = (title: string) => title.trim().normalize("NFC").toLowerCase();
  const aliases = new Map<string, Set<string>>();
  for (const { title, channelId } of connections) {
    const key = titleKey(title);
    const ids = aliases.get(key) ?? new Set();
    ids.add(channelId);
    aliases.set(key, ids);
  }
  // A similarly named registry row can disambiguate an ID, never grant one.
  for (const [id, title] of registry) aliases.get(titleKey(title))?.add(id);
  const names = cards.map(card => titleKey(card.channel?.trim() || card.name));
  const pinned = new Set(cards.map(card => card.youtube));
  return cards.map(({ id, name, youtube }, index) => {
    if (youtube) return CHANNEL_ID.test(youtube) ? { id, name, youtube } : { id, name };
    const key = names[index];
    const ids = aliases.get(key);
    if (!key || ids?.size !== 1 || names.indexOf(key) !== names.lastIndexOf(key)) return { id, name };
    const [match] = ids;
    return pinned.has(match) ? { id, name } : { id, name, youtube: match };
  });
}
