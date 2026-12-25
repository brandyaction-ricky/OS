// B-roll 클립 창고의 판단 (「B-roll 에세이형 정본」 §2): what keeps a clip off screen, the line the search reads, and the order the search
// gives. Kept free of server imports so the tests read it directly.
export const BROLL_PEOPLE = ["없음", "뒷모습", "손·몸 일부", "옆모습", "얼굴 정면"] as const;
export interface BrollTags { summary: string; place: string; action: string; time: string; mood: string; people: typeof BROLL_PEOPLE[number];
  otherFaces: boolean; sign: boolean; plate: boolean; screen: boolean; shaky: boolean; graphic?: boolean;
  /** one person's face is the subject of the shot (close, centred, in focus); absent on clips tagged before 2026-12-07 */
  faceFocus?: boolean }

/** What the canon keeps off screen, as the 빼 둔 이유 the screen shows (empty = usable). A face seen from the side goes too, wherever it is
 * (대표 2026-11-30 「옆모습도 그냥 빼는게 나을 듯」 — backs and hands only), and so does a screen, board or paper whose readable content is
 * sensitive (대표 2026-11-30: first every screen with something on it, then 「내용에서 민감한 정보가 있는 경우만 제외」); slides, screen recordings and other non-camera pictures are not B-roll
 * (대표 2026-11-29: 「슬라이드는 빼자」); nor are blurry low-resolution copies (대표 2026-11-29: 「화질이 너무 떨어지는 건 안쓰는게 좋겠어」). */
export const BROLL_MIN_SIDE = 720;
/**
 * Calm tracks a B-roll 기획표 may pick, by mood (render PC package assets/bgm; the first eight free to use without credit, the SOUND MIX five under the company's licence). The reference videos
 * change the track as the story turns and let the music drop out at some section cards (measured 2026-11-30); when and how often is the
 * canon's (§2). `start` skips a track's intro, as the package catalog marks it.
 */
export const BROLL_TRACKS = [
  { file: "bgm_alt_dreamscape.mp3", mood: "잔잔한 앰비언트 · 낮고 어두움 · 생각에 잠김 (기본)", start: 0 },
  { file: "bgm_main.mp3", mood: "잔잔한 피아노 · 시네마틱 · 담담함", start: 0 },
  { file: "music_06_B_mid_ending_last_sunrise.mp3", mood: "쓸쓸함 · 감성적 · 조금 어두움 (고백 · 회상)", start: 0 },
  { file: "music_34_B_dark_hold_heartbeat_of_the_wind.mp3", mood: "잔잔 · 쓸쓸 · 신비로움 (깨달음 앞의 머뭇거림)", start: 12 },
  { file: "music_20_B_mid_research_moonlight_magic.mp3", mood: "잔잔 · 몽글몽글 · 신비로움 (생각이 풀리는 자리)", start: 34 },
  { file: "music_C4_light.mp3", mood: "가벼운 앰비언트 · 조금 밝음 (풀림 · 정리)", start: 0 },
  { file: "music_16_B_bright_recall_glass.mp3", mood: "포근함 · 감성적 · 조금 밝음 (따뜻한 전환)", start: 0 },
  { file: "music_05_B_mid_ending_daydreamer.mp3", mood: "포근함 · 그리움 · 벅참 (닫는 말 · 20대의 나에게)", start: 0 },
  // SOUND MIX 5곡 (대표 2026-12-07 「bgm 반영」, 대표 확인 「라이선스 있음」): 위 곡들보다 존재감 있는 사운드트랙.
  // homeOnly (their name): Artlist songs, and the company's plan covers the one channel registered with it, the 기본 채널 (직원 문의 2026-12-25).
  { file: "broll_revelry.mp3", mood: "차분함 · 어두움 · 은근히 차오름 (여는 말 · 항목 기본)", start: 0, homeOnly: "Revelry · Leroy Wild" },
  { file: "broll_head_in_water.mp3", mood: "잔잔 · 몽환 · 생각에 잠김 (항목)", start: 0, homeOnly: "Head in Water · Assaf Ayalon" },
  { file: "broll_hey.mp3", mood: "조금 밝음 · 리듬 있음 (이야기가 꺾이는 자리)", start: 0, homeOnly: "Hey · Ziv Moran" },
  { file: "broll_pa6.mp3", mood: "비트 뚜렷 · 경쾌 (정리하면)", start: 0, homeOnly: "PA 6 · Leroy Wild" },
  { file: "broll_where_do_we_run.mp3", mood: "가장 밝음 · 벅참 (닫는 말)", start: 0, homeOnly: "Where Do We Run · Leroy Wild" },
] as const;
export const BROLL_TRACK_FILES: readonly string[] = BROLL_TRACKS.map((t) => t.file);
/**
 * A scene's place sound, very low under the voice (대표 2026-11-30 「레퍼런스는 원본 소스에 사운드가 아주 살짝 들어가는 포인트」): the render PC
 * package's assets/amb (YouTube Audio Library, no credit). Where and how often is the canon's (§2).
 */
export const BROLL_AMBIENCE = [
  { file: "amb_rain_window_1.mp3", place: "창밖 빗소리 (실내 · 창가)" }, { file: "amb_street_rain_1.mp3", place: "비 오는 거리" },
  { file: "amb_street_evening_1.mp3", place: "저녁 거리 · 차 지나가는 소리" }, { file: "amb_street_morning_1.mp3", place: "아침 거리" },
  { file: "amb_cafe_1.mp3", place: "카페" }, { file: "amb_park_morning_1.mp3", place: "공원 · 새소리" }, { file: "amb_rooftop_wind_1.mp3", place: "바람 (옥상 · 물가 · 탁 트인 곳)" },
  { file: "amb_dawn_1.mp3", place: "새벽 · 고요한 바깥" }, { file: "amb_bedroom_night_1.mp3", place: "밤 방 안 · 고요" }, { file: "amb_office_night_1.mp3", place: "밤 사무실" },
  { file: "amb_office_day_1.mp3", place: "낮 사무실" }, { file: "amb_library_1.mp3", place: "조용한 실내 (도서관 · 작업실)" },
  { file: "amb_bus_1.mp3", place: "버스 안" }, { file: "amb_subway_1.mp3", place: "지하철" },
] as const;
export const BROLL_AMBIENCE_FILES: readonly string[] = BROLL_AMBIENCE.map((a) => a.file);
export function brollExcludeReason(t: BrollTags, size?: { w: number; h: number }) {
  // 대표 2026-12-07 「다른 사람 얼굴이라도 다 같이 잡히거나 너무 한 사람만 포커싱 된 얼굴이 아니라면 충분히 나와도 돼」: only one face in focus goes.
  // Clips tagged before that (no faceFocus) keep the old face rules until they are tagged again.
  const faces = t.faceFocus === undefined ? [t.people === "얼굴 정면" && "얼굴 정면", t.people === "옆모습" && "옆모습 얼굴", t.otherFaces && "다른 사람 얼굴"]
    : [t.faceFocus && "한 사람 얼굴 클로즈업"];
  return [...faces, t.sign && "간판 · 상호", t.plate && "번호판",
    t.screen && "민감한 화면 · 글씨", t.graphic && "실사 아님(슬라이드 · 화면)", size && Math.min(size.w, size.h) < BROLL_MIN_SIDE && "화질 낮음"]
    .filter(Boolean).join(" · ");
}
/** The one line the search reads: the AI's sentence, then the tags. */
export const brollTagText = (t: BrollTags) => [t.summary, t.place, t.action, t.time, t.mood, t.people, t.shaky ? "흔들림" : ""].filter(Boolean).join(" · ").slice(0, 600);

export interface BrollRow { id: string; file?: string; tag_text: string; used: { runId: string; at: string; video?: string }[]; width: number; height: number; start_s: number; end_s: number }

type Page<T> = { data: T[] | null; error: unknown; count?: number | null };
/** Every row of a select, 1,000 at a time (a select returns at most 1,000 rows; 2026-12-12 the warehouse passed that many usable clips many
 *  times over and newly added stock never came up in broll_search). The first page brings the count, the rest are read side by side. */
export async function brollAllPages<T>(read: (from: number, to: number, count: boolean) => PromiseLike<Page<T>>) {
  const first = await read(0, 999, true);
  const rest = first.error ? [] : await Promise.all(Array.from({ length: Math.max(0, Math.ceil((first.count ?? 0) / 1000) - 1) }, (_, i) => read((i + 1) * 1000, (i + 1) * 1000 + 999, false)));
  const failed = [first, ...rest].find((r) => r.error);
  return { rows: [first, ...rest].flatMap((r) => r.data ?? []), error: failed?.error ?? null };
}

/** 촬영본: one source video, the first 12 characters of a clip id (its pieces are <source>-NNN). Rotation goes by 촬영본, not by piece —
 * a different piece of the same shoot still reads as 「the same scene again」 (대표 2026-12-07 3편 시안: 72% of the first five minutes
 * came from shoots the earlier videos had used). */
export const brollOrigin = (id: string) => id.slice(0, 12);
/** A 촬영본 rests this many videos after it is used, then comes back (대표 2026-12-07 「몇 회 이상 업로드 이후부터 다시 쓸 수 있게」);
 * one video uses a 촬영본 in at most BROLL_ORIGIN_MAX scenes (3편: the same two-person talk three times). */
export const BROLL_REST_VIDEOS = 5;
export const BROLL_ORIGIN_MAX = 2;

/** 촬영본s used in the last BROLL_REST_VIDEOS videos (by `used`), leaving out `except` (the video being planned, when it is planned again).
 * A video is `video` (the run's project, filled by usableBrollRows), else the run: a video made again from an edited 원고 is a new run of the
 * same video, and its earlier run must neither rest its own clips nor take one of the five places (2편 2026-12-12). */
export function restingOrigins(rows: Pick<BrollRow, "id" | "used">[], except?: string) {
  const key = (u: BrollRow["used"][number]) => u.video ?? u.runId;
  const videos = [...new Map(rows.flatMap((r) => r.used ?? []).filter((u) => key(u) !== except).sort((a, b) => b.at.localeCompare(a.at)).map((u) => [key(u), u.at])).keys()]
    .slice(0, BROLL_REST_VIDEOS);
  return new Set(rows.filter((r) => (r.used ?? []).some((u) => videos.includes(key(u)))).map((r) => brollOrigin(r.id)));
}

/** Where a clip comes from: stock footage sits in the warehouse's stock/ folder, everything else was filmed by us. */
export type BrollKind = "stock" | "own";
export const brollKind = (file?: string): BrollKind => file?.startsWith("stock/") ? "stock" : "own";

// Korean search words lose a trailing particle (「체중계를」 → 「체중계」) so they meet the tags.
const PARTICLE = /(에서|으로|에게|한테|까지|부터|처럼|이랑|을|를|이|가|은|는|에|로|와|과|도|의|만)$/;
const searchWords = (query: string) => query.split(/[\s,·/]+/).map((w) => w.trim()).filter(Boolean).map((w) => (w.length > 2 ? w.replace(PARTICLE, "") : w));
// A stable shuffle per query, so ties do not always open on the same 촬영본 (the id order did).
const mix = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

/**
 * Clips for words like 「밤 물가 걷는 뒷모습」: the more words a clip's tags hold, the higher; a 촬영본 never used before, then landscape,
 * first. A 촬영본 resting (restingOrigins) does not come at all, nor one `skip` (clips already on this storyboard) already holds
 * BROLL_ORIGIN_MAX times; one 촬영본 fills at most three places in a list, so 30 places show ten shoots or more.
 */
export function rankBrollClips(rows: BrollRow[], query: string, opts: { limit?: number; skip?: string[]; except?: string; kind?: BrollKind } = {}) {
  const words = searchWords(query);
  const resting = restingOrigins(rows, opts.except);   // except: the video being changed (장면 클립 바꾸기) rests none of its own 촬영본s
  const skip = new Set(opts.skip ?? []);
  const onBoard = new Map<string, number>();
  for (const id of skip) onBoard.set(brollOrigin(id), (onBoard.get(brollOrigin(id)) ?? 0) + 1);
  const everUsed = new Set(rows.filter((r) => r.used?.length).map((r) => brollOrigin(r.id)));
  const perOrigin = new Map<string, number>();
  return rows.filter((r) => (!opts.kind || brollKind(r.file) === opts.kind) && !skip.has(r.id) && !resting.has(brollOrigin(r.id)) && (onBoard.get(brollOrigin(r.id)) ?? 0) < BROLL_ORIGIN_MAX).map((r) => {
    const hits = words.filter((w) => r.tag_text.includes(w)).length;
    const fresh = !everUsed.has(brollOrigin(r.id));
    return { r, hits, fresh, score: hits * 10 + (fresh ? 3 : 0) + (r.width >= r.height ? 2 : 0), tie: mix(query + brollOrigin(r.id)) };
  }).filter((x) => x.hits > 0 || !words.length).sort((a, b) => b.score - a.score || a.tie - b.tie || a.r.id.localeCompare(b.r.id))
    .filter(({ r }) => { const o = brollOrigin(r.id), n = perOrigin.get(o) ?? 0; perOrigin.set(o, n + 1); return n < 3; }).slice(0, opts.limit ?? 12)
    .map(({ r, fresh }) => ({ id: r.id, kind: brollKind(r.file) === "stock" ? "스톡" : "직접 촬영", scene: r.tag_text, seconds: Math.round((Number(r.end_s) - Number(r.start_s)) * 10) / 10, portrait: r.height > r.width, fresh }));
}
