// OS 음악 창고 (직원 요청 2026-12-24, 대표 2026-12-24 「각 포맷별 엔진이 그 음악창고를 읽을 수 있게 하자」): the songs people put in and
// where each may play — a place is a channel's 롱폼 형식, a slot is 오프닝 · 본론 · 엔딩 in it. A song nobody gave a slot is 판정 대기 and
// never reaches a video. The OS picks the songs for a video once (③) and every engine gets the same list; how they are laid stays the engine's.
import { z } from "zod";
import { BROLL_TRACKS } from "./broll.ts";
import { channelFormats, type ChannelStyle } from "./youtube-process/channel-style.ts";
import { LOOK_NAME, ypLooks } from "./youtube-process/stages.ts";

export const MUSIC_ROLES = { opening: "오프닝", body: "본론", ending: "엔딩" } as const;
export type MusicRole = keyof typeof MUSIC_ROLES;
export const MUSIC_ROLE_KEYS = Object.keys(MUSIC_ROLES) as [MusicRole, ...MusicRole[]];

export interface MusicSong {
  id: string; title: string; artist: string; path: string;
  /** Where the sound ends (a silent tail is not counted) and where a video starts it. */
  seconds: number; start: number;
  /** 출처 · 라이선스 · 계정: no slot without it. */
  source: string; memo: string;
  /** `${place}:${role}` */
  slots: string[];
  /** The one channel (card id) whose videos may play it, none = every channel: a paid library covers only the channel registered with it (직원 문의 2026-12-25). */
  only?: string;
  decided?: { by: string; at: string }; out?: { reason: string; by: string; at: string }; added: { by: string; at: string };
}
export interface MusicStore { songs: MusicSong[]; moods: Record<string, string> }

export type MusicState = "ready" | "waiting" | "out";
export const songState = (song: Pick<MusicSong, "slots" | "out">): MusicState => song.out ? "out" : song.slots.length ? "ready" : "waiting";
export const playable = (song: Pick<MusicSong, "seconds" | "start">) => Math.max(0, song.seconds - song.start);
export const songLabel = (song: Pick<MusicSong, "title" | "artist">) => [song.title, song.artist].filter(Boolean).join(" · ");
/** Whether a song may play in a channel's place or slot at all. */
export const fits = (song: Pick<MusicSong, "only">, at: string) => !song.only || at.startsWith(`${song.only}:`);
const inSlot = (song: MusicSong, place: string, role: MusicRole) => !song.out && fits(song, place) && song.slots.includes(`${place}:${role}`);

/** The channel · 형식 pairs a song can be given to: each channel that makes 롱폼, with the looks it offers. 익숙한 화면 (a 관점 전달형 look) plays no music. */
export function musicPlaces(cards: Pick<ChannelStyle, "id" | "name" | "longform" | "formats">[]) {
  return cards.flatMap((card, i) => channelFormats(card).includes("long") ? ypLooks(card.longform, i === 0).map((look) => ({ key: `${card.id}:${look}`, channel: card.name, look: LOOK_NAME[look] })) : []);
}
/** The place of a video being made. 숏폼 and 익숙한 화면 play no music, so they have none; 풀링 · 키풀링 · 키 share the channel's 관점형 place. */
export function musicPlaceOf(channelId: string | undefined, run: { layout?: string; renderer?: string; news?: unknown; settings?: { look?: string } }) {
  if (!channelId || run.layout || run.renderer === "web" || (run.renderer === "broll" && run.settings?.look === "screen")) return null;
  return `${channelId}:${run.renderer === "broll" || run.renderer === "basic" ? run.renderer : run.news ? "news" : "view"}`;
}

const line = (max: number) => z.string().trim().max(max);
const place = z.string().regex(/^[0-9a-f-]{36}:(view|news|broll|basic)$/);
export const MUSIC_PATH = /^music\/[0-9a-f-]{36}\.(mp3|wav)$/;
const second = z.number().finite().min(0).max(3600);
const facts = { title: line(120).min(1, "곡 이름을 적어 주세요."), artist: line(120), source: line(300), memo: line(300), start: second,
  /** "" = every channel; left out (a tab open since before) = as it was. */ only: z.union([z.string().uuid(), z.literal("")]).optional() };
export const musicChange = z.discriminatedUnion("action", [
  z.object({ action: z.literal("add"), path: z.string().regex(MUSIC_PATH), seconds: second.min(1), ...facts }).strict(),
  z.object({ action: z.literal("edit"), id: z.string().uuid(), ...facts }).strict(),
  z.object({ action: z.literal("slots"), id: z.string().uuid(), place, roles: z.array(z.enum(MUSIC_ROLE_KEYS)).max(3) }).strict(),
  z.object({ action: z.literal("out"), id: z.string().uuid(), reason: line(200) }).strict(),
  z.object({ action: z.literal("back"), id: z.string().uuid() }).strict(),
  z.object({ action: z.literal("mood"), place, text: line(200) }).strict(),
]);
export type MusicChange = z.infer<typeof musicChange>;

/** The store after one change; throws the sentence the person reads. */
export function applyMusicChange(store: MusicStore, change: MusicChange, who: { name: string; now: string; newId: string }): MusicStore {
  const by = { by: who.name, at: who.now };
  if (change.action === "mood") {
    const moods = { ...store.moods, [change.place]: change.text };
    if (!change.text) delete moods[change.place];
    return { ...store, moods };
  }
  if (change.action === "add") {
    const { title, artist, source, memo, start, path, seconds } = change;
    if (start >= seconds) throw new Error("시작 초가 곡 길이보다 뒤예요.");
    if (store.songs.some((song) => song.path === path)) return store;   // the same press sent twice
    return { ...store, songs: [{ id: who.newId, title, artist, path, seconds, start, source, memo, slots: [], ...(change.only ? { only: change.only } : {}), added: by }, ...store.songs] };
  }
  const song = store.songs.find((row) => row.id === change.id);
  if (!song) throw new Error("그 곡이 음악 창고에 없어요. 새로 불러와 주세요.");
  const put = (next: MusicSong) => ({ ...store, songs: store.songs.map((row) => row.id === song.id ? next : row) });
  if (change.action === "edit") {
    const { title, artist, source, memo, start } = change;
    if (start >= song.seconds) throw new Error("시작 초가 곡 길이보다 뒤예요.");
    if (!source && song.slots.length) throw new Error("영상에 쓰는 곡이라 출처를 비울 수 없어요.");
    const next: MusicSong = { ...song, title, artist, source, memo, start };
    if (change.only !== undefined) { delete next.only; if (change.only) next.only = change.only; }
    return put({ ...next, slots: next.slots.filter((slot) => fits(next, slot)) });
  }
  if (change.action === "slots") {
    if (song.out) throw new Error("빼 둔 곡이에요. 「다시 쓰기」를 먼저 눌러 주세요.");
    if (change.roles.length && !song.source) throw new Error("출처를 적어야 영상에 쓸 수 있어요. 「정보 고치기」에서 적어 주세요.");
    if (change.roles.length && !fits(song, change.place)) throw new Error("다른 채널에서만 쓰는 곡이에요. 「정보 고치기」에서 쓸 수 있는 채널을 먼저 바꿔 주세요.");
    const slots = [...song.slots.filter((slot) => !slot.startsWith(`${change.place}:`)), ...new Set(change.roles.map((role) => `${change.place}:${role}`))];
    return put({ ...song, slots, decided: by });
  }
  if (change.action === "out") return put({ ...song, out: { reason: change.reason, ...by } });
  const back = { ...song }; delete back.out;
  return put(back);
}

/** How a place stands: songs in each slot and how many seconds of 본론 they fill. */
export function placeSummary(songs: MusicSong[], at: string) {
  const of = (role: MusicRole) => songs.filter((song) => inSlot(song, at, role));
  return { opening: of("opening").length, body: of("body").length, ending: of("ending").length, bodySeconds: Math.round(of("body").reduce((sum, song) => sum + playable(song), 0)) };
}

/** 풀링 · 최신정보형 play the store's songs only (직원 QA 2026-12-30): the slots of a video's place with no song, said before it is made. */
export interface MusicGap { place: string; empty: string[] }
export function musicGap(songs: MusicSong[], place: { key: string; channel: string; look: string } | undefined): MusicGap | null {
  if (!place) return null;
  const sum = placeSummary(songs, place.key), empty = MUSIC_ROLE_KEYS.filter((role) => !sum[role]).map((role) => MUSIC_ROLES[role]);
  return empty.length ? { place: `${place.channel} · ${place.look}`, empty } : null;
}

/** A song as one video has it. `key` is the name the 기본 화면 engine reads (its own songs are music_01~39). */
export interface RunSong { key: string; id: string; role: MusicRole; title: string; artist: string; source: string; path: string; seconds: number; start: number }
export interface RunMusic { place: string; at: string; songs: RunSong[]; /** The songs do not fill the video: the 기본 화면 engine's own make up the rest (it cannot repeat one); r16 repeats its last. */ short?: true }
const BODY_MOST = 12;
const asRunSong = (song: MusicSong, role: MusicRole, i: number): RunSong => ({ key: `music_${101 + i}`, id: song.id, role, title: song.title, artist: song.artist, source: song.source, path: song.path, seconds: song.seconds, start: song.start });

/** 음악 볼륨 of a 풀링 · 최신정보형 · 키 video (요청 2026-12-31): how far the music lies under the voice, in dB. 기본 is what a video with no choice gets (tools/r16/r16.py MUSIC_UNDER). */
export const MUSIC_UNDERS = [[20, "조금 크게"], [23, "기본"], [26, "작게"], [29, "아주 작게"]] as const;
export const MUSIC_UNDER = 23;

/**
 * The songs of one video, from what people decided for its place: one 오프닝, one 엔딩, and 본론 songs until they fill the video by themselves
 * (the other two play only at its two ends: counted whole, one 본론 song had to come round again) — those the video had before (`had`), then
 * those no recent video had, then the ones used longest ago (`recent`: ids, newest first). null = nothing decided there: the engine's own songs play, r16 plays none.
 */
export function pickMusic(songs: MusicSong[], at: string, seconds: number, recent: string[], now: string, had: string[] = []): RunMusic | null {
  const age = (song: MusicSong) => { const i = recent.indexOf(song.id), own = had.indexOf(song.id); return own >= 0 ? recent.length + had.length - own : i < 0 ? recent.length : i; };
  const taken = new Set<string>();
  const take = (role: MusicRole) => songs.filter((song) => inSlot(song, at, role) && !taken.has(song.id)).sort((a, b) => age(b) - age(a));
  const opening = take("opening")[0]; if (opening) taken.add(opening.id);
  const ending = take("ending")[0]; if (ending) taken.add(ending.id);
  let filled = 0;
  const body: MusicSong[] = [];
  for (const song of take("body")) { if (body.length && (filled >= seconds || body.length >= BODY_MOST)) break; body.push(song); filled += playable(song); }
  const rows: [MusicSong, MusicRole][] = [...(opening ? [[opening, "opening"] as [MusicSong, MusicRole]] : []), ...body.map((song) => [song, "body"] as [MusicSong, MusicRole]), ...(ending ? [[ending, "ending"] as [MusicSong, MusicRole]] : [])];
  return rows.length ? { place: at, at: now, songs: rows.map(([song, role], i) => asRunSong(song, role, i)), ...(rows.reduce((sum, [song]) => sum + playable(song), 0) < seconds ? { short: true as const } : {}) } : null;
}

/** A pick made before, with today's facts of each song (start second, name) — null when one of them may no longer play there. */
export function keepMusic(songs: MusicSong[], before: RunMusic | undefined, at: string): RunMusic | null {
  if (before?.place !== at) return null;
  const now = before.songs.map((song, i) => { const found = songs.find((row) => row.id === song.id); return found && inSlot(found, at, song.role) ? asRunSong(found, song.role, i) : null; });
  return now.every((song) => song !== null) ? { ...before, songs: now } : null;
}

// 관점 전달형: the staff AI lays the songs itself in the 기획표, so it is given the place's songs by name and mood instead of a pick.
export interface BrollTrack { file: string; mood: string; start: number }
export const songTrack = (song: Pick<MusicSong, "id">) => `song_${song.id.slice(0, 8)}`;
const asTrack = (song: MusicSong, roles: MusicRole[]): BrollTrack => ({ file: songTrack(song), start: song.start,
  mood: `${roles.map((role) => MUSIC_ROLES[role]).join(" · ")} 자리 · ${song.memo || song.title} · 쓸 수 있는 길이 ${Math.round(playable(song))}초` });
export const placeTracks = (songs: MusicSong[], at: string): BrollTrack[] => songs.flatMap((song) => {
  const roles = MUSIC_ROLE_KEYS.filter((role) => inSlot(song, at, role));
  return roles.length ? [asTrack(song, roles)] : [];
});
/** The songs a saved 관점 전달형 기획표 plays. */
export function tracksMusic(songs: MusicSong[], tracks: string[], at: string, now: string): RunMusic | null {
  const used = [...new Set(tracks)].flatMap((track) => songs.filter((song) => songTrack(song) === track));
  return used.length ? { place: at, at: now, songs: used.map((song, i) => asRunSong(song, MUSIC_ROLE_KEYS.find((role) => inSlot(song, at, role)) ?? "body", i)) } : null;
}
/** The engine's own calm songs a channel's 관점 전달형 may play: those licensed for the 기본 채널 only stay off every other channel. */
export const ownTracks = (home: boolean) => BROLL_TRACKS.filter((track) => home || !("homeOnly" in track));
/** The names of a video's songs that may not play on `channelId`: its store songs by id, and the engine's own by file (관점 전달형). */
export const strayMusic = (songs: MusicSong[], ids: string[], tracks: string[], channelId: string, home: boolean) => [
  ...songs.filter((song) => (ids.includes(song.id) || tracks.includes(songTrack(song))) && !fits(song, `${channelId}:`)).map(songLabel),
  ...(home ? [] : BROLL_TRACKS.flatMap((track) => "homeOnly" in track && tracks.includes(track.file) ? [track.homeOnly] : []))];
