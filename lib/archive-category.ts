// 아카이브 채널별 카테고리 (개발 요청 2026-12-30). Where a card belongs is one label, 「채널 이름·카테고리」: the header line 「채널 분류」 a
// person's choice writes, else the [채널·카테고리] its title starts with, so nothing is migrated and a new card works at once.
// A channel's list = what people added or renamed (one company setting, by channel id) + the categories its cards' titles name.
// A renamed category keeps its old names (was), so labels written before the rename still find it.
// ponytail: labels name the channel, so renaming a channel card unlinks its cards; keep old channel names the same way if that happens.

export interface ArchiveCategory { name: string; was?: string[] }
export interface ArchiveChannel { id: string; name: string; categories: ArchiveCategory[] }
/** A person took the card out of every channel: the title's label no longer counts. */
export const NO_PLACE = "없음";
/** Cards one change may carry. */
export const CATEGORIZE_MAX = 100;

/** 「재능 ㆍ 강점」 = 「재능·강점」: the middle dots people type count as one, spaces are single. */
export const categoryText = (text: string) => text.normalize("NFC").replace(/\s*[·ㆍ・]\s*/g, "·").replace(/\s+/g, " ").trim();
const key = (text: string) => categoryText(text).replace(/ /g, "").toLowerCase();
/** A category by its name or an old one. */
export const findCategory = (rows: ArchiveCategory[], name: string) => rows.find((row) => [row.name, ...(row.was ?? [])].some((known) => key(known) === key(name)));
export const placeLabel = (channel: string, category: string) => `${channel}·${category}`;
export const titleLabel = (title: string) => title.match(/^\s*\[([^\]]+)\]/)?.[1] ?? "";

function split(label: string, channels: ArchiveChannel[]) {
  const text = categoryText(label);
  const channel = channels.find((row) => text.startsWith(placeLabel(categoryText(row.name), "")));
  const category = channel ? text.slice(categoryText(channel.name).length + 1) : "";
  return channel && category ? { channel, category } : null;
}

/** The channels with the categories these labels name added after the saved ones. */
export function withSeen(channels: ArchiveChannel[], labels: string[]): ArchiveChannel[] {
  const next = channels.map((row) => ({ ...row, categories: [...row.categories] }));
  for (const label of labels) {
    const at = split(label, next);
    if (at && !findCategory(at.channel.categories, at.category)) at.channel.categories.push({ name: at.category });
  }
  return next;
}

/** A card's channel and category now (`place`: both in words), and its title without a label that no longer says so (moved or renamed; the document keeps it). */
export function cardPlace(title: string, label: string, channels: ArchiveChannel[]) {
  const written = split(titleLabel(title), channels), at = label ? split(label, channels) : written;
  const ourChannel = at?.channel.id ?? "", category = at ? findCategory(at.channel.categories, at.category)?.name ?? at.category : "";
  const stale = written && !(written.channel.id === ourChannel && key(written.category) === key(category));
  return { ourChannel, category, place: at ? placeLabel(at.channel.name, category) : "", title: stale ? title.replace(/^\s*\[[^\]]+\]\s*/, "") || title : title };
}

/** A category added, or `from` renamed to `name`. Throws the reason in words; two categories never share a name, old ones included. */
export function editCategories(rows: ArchiveCategory[], name: string, from?: string): ArchiveCategory[] {
  if (!key(name)) throw new Error("카테고리 이름을 써 주세요.");
  const old = from === undefined ? undefined : rows.find((row) => key(row.name) === key(from));
  if (from !== undefined && !old) throw new Error("없는 카테고리예요. 목록을 새로 불러와 주세요.");
  const taken = findCategory(rows.filter((row) => row !== old), name);
  if (taken) throw new Error(key(taken.name) === key(name) ? `「${taken.name}」 카테고리가 이미 있어요.` : `이 이름은 「${taken.name}」의 예전 이름이라 쓸 수 없어요.`);
  if (!old) return [...rows, { name }];
  return rows.map((row) => row === old ? { name, was: [...(row.was ?? []), row.name].filter((known) => key(known) !== key(name)) } : row);
}
