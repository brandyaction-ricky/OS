// 내 컴퓨터로 만들기: who may take a v13 run's step, and when a member's own computer can take one. The ③ drafts (owner decision
// 2026-10-27) and, from 2026-11-03 (직원 요청), ④ 자료 준비 with the full video are each placed on their own.

interface PlacedRun { local?: { by: string } | null; localFinish?: { by: string } | null; clipsReview?: unknown }

/** The member whose own computer takes the run's current step: ③ by `local`, ④ and the full video (drafts confirmed) by `localFinish`. */
export const localOwner = (run: PlacedRun) => (run.clipsReview ? run.localFinish : run.local)?.by;

/** The render PC (no owner) takes every step no member's computer was given; a member's computer takes only its own. */
export const placeFilter = (owner?: string) => owner
  ? (run: PlacedRun) => localOwner(run) === owner
  : (run: PlacedRun) => !localOwner(run);

/**
 * 음성도 내 컴퓨터에서 (로건 요청 11-16): stage 1 (voice · words · subtitles) on the computer of the member in `localVoice`, else a render PC.
 * Its later 문장 고치기 stay there too, since they work in the folder the voice was made in.
 */
export const voiceFilter = (owner?: string) => owner
  ? (run: { localVoice?: { by: string } | null }) => run.localVoice?.by === owner
  : (run: { localVoice?: { by: string } | null }) => !run.localVoice;
/** The render PC has not taken a waiting voice this long: the screen offers 「내 컴퓨터로 돌리기」. */
export const VOICE_FALLBACK_MS = 5 * 60_000;

/** 렌더 PC 여러 대 (2026-11-08): a render PC's claim (`pc`, its name; none from a worker that sends no name) skips a video pinned to another. */
export const pinnedElsewhere = (run: { pc?: string }, pc?: string) => Boolean(run.pc) && run.pc !== pc;

/**
 * A video pinned to another render PC waits for it. When that PC has been off for half an hour, the video moves only if its stage-1
 * voice is in the OS (the next PC rebuilds the folder from it): the step is taken here, except drafts and the full video, whose ④ files
 * stay on the PC that prepared them, so the video is prepared again first. `busy`: its PC is on another video and an idle one asks.
 */
export function movePinned(stage: string, run: MovedRun, gone: boolean, busy = false) {
  if (!(gone && (stage === "words_pending" || run.words?.voice)) && !(busy && movesWhenBusy(stage, run))) return "wait" as const;
  return stage === "clips_pending" || stage === "final_pending" ? "prepare_again" as const : "take" as const;
}

interface MovedRun { words?: { voice?: unknown; folder?: unknown } | null; renderer?: string | null; clipsReview?: unknown; prepared?: { misses?: string[] } | null; cta?: { path?: string }[] | null }
/** 노는 컴퓨터가 대신 (대표 2026-12-30): how long a video waits for its busy render PC before an idle one takes it — a PC about to finish keeps it. */
export const BUSY_PC_WAIT_MS = 2 * 60_000;
/**
 * The videos an idle render PC may take from a busy one: the next PC can make the whole folder from what stage 1 left in the OS (words.folder)
 * and little made so far is lost. Never a voice (paid, and its sentences stay on the PC that made them) or a full video; not an r16 video past
 * its preview (④ takes the video that PC already drew, 35 minutes elsewhere); not a preview with lines a person let through, which a second
 * preparation would stop at again.
 */
export const movesWhenBusy = (stage: string, run: MovedRun) => Boolean(run.words?.voice && run.words.folder) && !(run.renderer === "r16" && run.clipsReview)
  && (stage === "cta_pending" || stage === "prep_pending" || (stage === "clips_pending" && !run.prepared?.misses?.length));
/** The step makes 구독 대사 lines, so only a PC that has the video's voice may take it. */
export const makesCta = (stage: string, run: MovedRun) => stage === "cta_pending" || (Boolean(run.clipsReview) && (run.cta ?? []).some((line) => !line.path));

export interface LocalRenderStatus { state: "online" | "offline" | "unknown"; ageSeconds: number | null; engine: "same" | "different" | "unknown"; job: { step: string } | null;
  /** The staff computer said it has the voice tools (MYIN_LOCAL_VOICE, the voice Python, a way to reach Fish). */ voice?: boolean }

/** Why 내 컴퓨터 cannot take this video's drafts right now, or null when it can (`ready`: its stage 1 left the voice for staff Macs). */
export function localBlocker(status: LocalRenderStatus | null, ready = true) {
  if (!ready) return "이 영상은 영상 만드는 컴퓨터로 만들어요 · 내 컴퓨터용 음성이 없어요";
  if (!status || status.state === "unknown") return "아직 연결하지 않았어요";
  if (status.state === "offline") return "내 컴퓨터가 꺼져 있어요";
  if (status.engine === "different") return "엔진이 영상 만드는 컴퓨터와 달라요 · 새 엔진을 받아 주세요";
  if (status.engine === "unknown") return "영상 만드는 컴퓨터 엔진 버전을 확인하는 중이에요";
  return null;
}

/** Why 내 컴퓨터 cannot make this video's voice right now, or null when it can. */
export function localVoiceBlocker(status: LocalRenderStatus | null) {
  return localBlocker(status) ?? (status?.voice ? null : "내 컴퓨터에 음성 도구가 아직 없어요 · 새 연결 프로그램을 받아 주세요");
}

/** 제작 설정 (직원 요청 2026-11-05): where a confirm that brings no choice of its own places the next step. A staff computer only for a
 *  longform whose stage 1 left the voice for staff Macs; otherwise the render PC. */
export function settingsPlace(settings: { place: "pc" | "local" } | undefined, run: RunKind & { words?: { voice?: unknown } | null }) {
  return settings?.place === "local" && !renderPcOnly(run) && run.words?.voice ? "local" as const : "pc" as const;
}
type RunKind = { layout?: string | null; renderer?: string | null; news?: unknown };
/** 숏폼 · B-roll · 베마이 · r16 · 최신정보형 are drawn only on a render PC that keeps their engine, clips or art (a member's computer never claims them). */
export const renderPcOnly = (run: RunKind) => Boolean(run.layout || run.renderer || run.news);
/** Said where 「내 컴퓨터」 would be offered (직원 요청 2026-12-28: the button was there, and the OS then refused it). */
export const RENDER_PC_ONLY = "이 형식은 영상 만드는 컴퓨터에서만 만들어요";
/** Where the next steps are made, as the screen says it — the same rule as settingsPlace. */
/** The render PC with the name of the one that has this video, once one took it. */
export const renderPcName = (run: { pc?: string | null } | null) => run?.pc ? `영상 만드는 컴퓨터(${run.pc})` : "영상 만드는 컴퓨터";
export function placeName(settings: { place: "pc" | "local"; name: string } | null | undefined, run: RunKind & { localReady: boolean; pc?: string | null } | null) {
  if (settings?.place !== "local" || (run && renderPcOnly(run))) return renderPcName(run);
  return run && !run.localReady ? `${renderPcName(run)} (이 영상은 내 컴퓨터용 음성이 없어요)` : `${settings.name}님 컴퓨터`;
}

/** 재작업 정리 (대표 2026-12-08): only a later full video landed from this time on clears older folders; folders made before stay. */
export const MYIN_CLEANUP_SINCE = "2026-12-09T00:00:00+09:00";
interface FolderRun { id: string; parentId: string; createdAt: string; fullAt?: string | null; leaseUntil?: string | null }

/**
 * The run folders a render PC may delete: a later run of the same video has a full video (`fullAt`, not a 빠른 미리보기) from
 * MYIN_CLEANUP_SINCE on. A run at work, or a longform a short still cuts its voice from (`keep`), keeps its folder.
 */
export function myinSupersededRuns(have: FolderRun[], runs: FolderRun[], keep: Set<string>, now = Date.now()) {
  const since = Date.parse(MYIN_CLEANUP_SINCE);
  return have.filter((x) => !keep.has(x.id) && !(x.leaseUntil && Date.parse(x.leaseUntil) > now)
    && runs.some((y) => y.parentId === x.parentId && y.id !== x.id && Date.parse(y.createdAt) > Date.parse(x.createdAt) && Boolean(y.fullAt) && Date.parse(y.fullAt!) >= since))
    .map((x) => x.id);
}
