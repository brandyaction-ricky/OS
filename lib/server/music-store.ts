import { randomUUID } from "node:crypto";
import { ApiError } from "@/lib/http";
import { createServiceSupabase } from "@/lib/supabase/server";
import { applyMusicChange, keepMusic, musicGap, musicPlaceOf, musicPlaces, MUSIC_PATH, ownTracks, pickMusic, placeTracks, strayMusic, tracksMusic, type MusicChange, type MusicStore, type RunMusic } from "@/lib/music-store";
import { channelOf } from "@/lib/youtube-process/channel-style";
import type { RequestActor } from "./auth";
import { readChannelStyles } from "./youtube-channel-styles";

// OS 음악 창고: the song files in the private content bucket (music/…), the list in one company setting (fixed id). No table of its own.
type Service = ReturnType<typeof createServiceSupabase>;
const BUCKET = "os-content-media";
const RECORD_ID = "c5ced000-0000-4000-8000-000000000003";
const KIND = "music_store";
/** Recent videos whose songs rest first (the pick takes the songs used longest ago). */
const RECENT_RUNS = 30;

async function readRecord(service: Service) {
  const { data, error } = await service.from("os_records").select("version,metadata").eq("id", RECORD_ID).eq("metadata->>kind", KIND).maybeSingle();
  if (error) throw new ApiError(503, "MUSIC_STORE_READ_FAILED", "음악 창고를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.");
  const saved = data?.metadata as Partial<MusicStore> | undefined;
  return { version: data ? Number(data.version) : null, store: { songs: saved?.songs ?? [], moods: saved?.moods ?? {} } as MusicStore };
}
const readStore = async (service: Service) => (await readRecord(service)).store;

export async function musicScreen() {
  const service = createServiceSupabase();
  const [store, { styles }] = await Promise.all([readStore(service), readChannelStyles()]);
  return { ...store, places: musicPlaces(styles) };
}

/** One change on top of the list as it is now (3 tries when someone else saves in between). */
export async function changeMusicStore(actor: RequestActor, change: MusicChange) {
  const service = createServiceSupabase();
  if (change.action === "add") {
    const { data } = await service.storage.from(BUCKET).exists(change.path);
    if (!data) throw new ApiError(409, "MUSIC_FILE_MISSING", "올린 곡 파일을 찾지 못했어요. 다시 올려 주세요.");
  }
  if (change.action === "slots" || change.action === "mood") {
    if (!musicPlaces((await readChannelStyles()).styles).some((place) => place.key === change.place)) throw new ApiError(400, "MUSIC_PLACE_UNKNOWN", "그 채널 · 형식은 지금 없어요. 새로 불러와 주세요.");
  }
  if ((change.action === "add" || change.action === "edit") && change.only) {
    if (!(await readChannelStyles()).styles.some((style) => style.id === change.only)) throw new ApiError(400, "MUSIC_CHANNEL_UNKNOWN", "그 채널은 지금 없어요. 새로 불러와 주세요.");
  }
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const { version, store } = await readRecord(service);
    let next: MusicStore;
    try { next = applyMusicChange(store, change, { name: actor.name, now: new Date().toISOString(), newId: randomUUID() }); }
    catch (error) { throw new ApiError(400, "MUSIC_CHANGE_INVALID", (error as Error).message); }
    const metadata = { kind: KIND, schemaVersion: 1, ...next };
    const query = version !== null
      ? service.from("os_records").update({ metadata, updated_by: actor.id }).eq("id", RECORD_ID).eq("metadata->>kind", KIND).eq("version", version)   // another setting's record is never written over
      : service.from("os_records").insert({ id: RECORD_ID, record_type: "company_setting", title: "음악 창고", description: "영상 배경음악의 곡 목록과 채널 · 형식별 자리",
          status: "active", priority: "normal", brand: "브랜디액션", team: "콘텐츠", tags: ["콘텐츠", "음악"], metadata, owner_id: actor.id, created_by: actor.id, updated_by: actor.id });
    const { data, error } = await query.select("id").maybeSingle();
    if (!error && data) return next;
  }
  throw new ApiError(409, "RECORD_VERSION_CONFLICT", "다른 사람이 음악 창고를 고치는 중이었어요. 새로 불러와 다시 해 주세요.");
}

export async function musicUpload(ext: "mp3" | "wav") {
  const path = `music/${randomUUID()}.${ext}`;
  const { data, error } = await createServiceSupabase().storage.from(BUCKET).createSignedUploadUrl(path);
  if (error || !data) throw new ApiError(503, "MUSIC_UPLOAD_FAILED", "곡을 올릴 자리를 만들지 못했어요. 다시 시도해 주세요.");
  return { path, token: data.token };
}

const signed = async (service: Service, path: string) => {
  const { data, error } = MUSIC_PATH.test(path) ? await service.storage.from(BUCKET).createSignedUrl(path, 1_800) : { data: null, error: true };
  if (error || !data) throw new ApiError(503, "MUSIC_SIGN_FAILED", "곡 파일 주소를 만들지 못했어요.");
  return data.signedUrl;
};
export async function musicListen(id: string) {
  const service = createServiceSupabase();
  const song = (await readStore(service)).songs.find((row) => row.id === id);
  if (!song) throw new ApiError(404, "MUSIC_NOT_FOUND", "그 곡이 음악 창고에 없어요.");
  return { url: await signed(service, song.path) };
}

type Run = Parameters<typeof musicPlaceOf>[1] & { sourceId: string; music?: RunMusic; words?: { durationSeconds: number } };
/** The video's own channel and its place there; `home` = the 기본 채널 (a video with no channel is its own too). */
async function placeOf(service: Service, run: Run) {
  if (!musicPlaceOf("-", run)) return null;   // 숏폼 · 익숙한 화면: nothing to read
  const [{ data }, { styles }] = await Promise.all([service.from("os_records").select("metadata").eq("id", run.sourceId).maybeSingle(), readChannelStyles()]);
  const channel = channelOf(styles, (data?.metadata as { yp?: { topic?: { channel?: string } } } | undefined)?.yp?.topic?.channel)?.id, at = musicPlaceOf(channel, run);
  return channel && at ? { at, channel, home: channel === styles[0].id } : null;
}

/** 풀링 · 최신정보형 (r16): which slots of the video's place are empty, for the video panel. Null when all are filled or another engine makes it. */
export async function musicGapForRun(service: Service, run: Run) {
  if (run.renderer !== "r16") return null;
  const place = await placeOf(service, run);
  if (!place) return null;
  const [{ songs }, { styles }] = await Promise.all([readStore(service), readChannelStyles()]);
  return musicGap(songs, musicPlaces(styles).find((row) => row.key === place.at));
}

/** The songs of a video about to be drawn (③): 관점 전달형 plays what its 기획표 names, every other format keeps its earlier pick while it still stands (with more 본론 songs when those do not fill it), else gets a new one. */
export async function musicForRun(service: Service, run: Run, runId: string, tracks: string[]): Promise<RunMusic | null> {
  const place = await placeOf(service, run);
  if (!place) return null;
  const { at, channel, home } = place, { songs } = await readStore(service), now = new Date().toISOString();
  if (run.renderer === "broll") {
    // The 기획표 was checked against its channel's songs; the video may have moved to another channel since.
    if (strayMusic(songs, [], tracks, channel, home).length) throw new ApiError(409, "MYIN_MUSIC_CHANNEL", "이 채널에서 쓸 수 없는 곡이 기획표에 있어요.");
    return tracksMusic(songs, tracks, at, now);
  }
  const kept = keepMusic(songs, run.music, at);
  if (!songs.length) return kept;
  const { data } = await service.from("os_records").select("music:metadata->music").eq("record_type", "ai_job").eq("metadata->>kind", "youtube_myin_v13")
    .not("metadata->music", "is", null).neq("id", runId).neq("parent_id", run.sourceId).order("created_at", { ascending: false }).limit(RECENT_RUNS);
  const recent = ((data ?? []) as unknown as { music: RunMusic }[]).flatMap((row) => row.music.songs.map((song) => song.id));
  const picked = pickMusic(songs, at, run.words?.durationSeconds ?? 0, recent, now, kept?.songs.map((song) => song.id));
  return kept && kept.songs.length >= (picked?.songs.length ?? 0) ? kept : picked;   // the songs it had stay; one made before 2026-12-31 may get more 본론 songs
}

/** What a computer drawing the video gets: each song's facts and where to fetch the file (30 minutes). */
export const musicFiles = async (service: Service, music: RunMusic | undefined) => music?.songs.length
  ? { music: { ...(music.short ? { short: true as const } : {}), songs: await Promise.all(music.songs.map(async ({ path, ...song }) => ({ ...song, ext: path.split(".").pop()!, url: await signed(service, path) }))) } } : {};

/** 관점 전달형's 기획표: the songs the staff AI is offered — those decided for the video's channel, else the engine's own — and all a submitted one may name. */
export async function brollTracks(service: Service, run: Run) {
  const place = await placeOf(service, run);
  const own = ownTracks(place?.home ?? false), decided = place ? placeTracks((await readStore(service)).songs, place.at) : [];
  return { offer: decided.length ? decided : own, known: [...own, ...decided] };
}

/** The last look before a video goes up: the names of its songs that may not play on the YouTube channel it goes to (another card's YouTube, else its own card). */
export async function strayOnUpload(service: Service, run: { music?: RunMusic }, tracks: string[], card: string | null | undefined, youtube: string) {
  if (!run.music && !tracks.length) return [];
  const [{ songs }, { styles }] = await Promise.all([readStore(service), readChannelStyles()]);
  const to = styles.find((style) => style.youtube && style.youtube === youtube) ?? channelOf(styles, card);
  return to ? strayMusic(songs, run.music?.songs.map((song) => song.id) ?? [], tracks, to.id, to.id === styles[0].id) : [];
}
