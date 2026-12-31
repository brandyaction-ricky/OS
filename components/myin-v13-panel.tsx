"use client";
import Link from "next/link";
import { MUSIC_UNDERS, type MusicGap } from "@/lib/music-store";
import { MUSIC_PAGE } from "@/lib/youtube-process/navigation";

import { makeView, queueText, stepMinutes, storyboardMinutes, type MakeFacts, type MakeView, type StepCount, type VoiceQueue } from "@/lib/myin-voice-queue";
import { voiceSeconds } from "@/lib/youtube-process/stages";
import { DIAGRAM_CATALOG } from "@/lib/shortform-diagram-catalog";
import { personName } from "@/lib/youtube-process/project";
import { channelOf } from "@/lib/youtube-process/channel-style";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { apiRequest, ApiRequestError } from "@/lib/api-client";
import { useSession } from "./session-provider";
import { StaffDesign, Step, WaitBar, type StaffJobStatus, type StepState } from "./youtube-production-steps";
import { WebShortThemeFix } from "./web-short-theme-fix";
import { BrollClipSwap } from "./broll-clip-swap";
import "./youtube-production-steps.css";
import { CostTag, tokenEstimate, useCostConfirm, useCostModels, voiceEstimate } from "./cost-notice";
import { MyinSoundEditor } from "./myin-sound-editor";
import { MyinOurImages } from "./myin-our-images";
import { WebShortSceneEdit } from "./web-short-scene-edit";
import { MyinScreenCheck } from "./myin-screen-check";
import { MyinSceneNotes, sceneSheets, type SceneSheetsReply } from "./myin-scene-notes";
import { fixTakes, MyinVoiceCheck, type MyinVoiceCheckView, type MyinVoiceFixView } from "./myin-voice-check";
import { localBlocker, useLocalRender, type DraftPlace } from "./myin-local-render";
import { localVoiceBlocker, placeName, RENDER_PC_ONLY, renderPcOnly, VOICE_FALLBACK_MS } from "@/lib/myin-local";
import { R16_VOICE_LINES, r16VoiceLine } from "@/lib/r16-plan";
import { lastSettings, MyinMakeSettings, rememberSettings, SettingsLine, TWO_PRESSES, type MakeSettings, type RunSettings } from "./myin-make-settings";
import { assToSrt } from "@/lib/subtitle-files";
import { hasOwnVoice, isVoicelessFormat, type WebShortFormat } from "@/lib/web-short-formats";
import { myinRetryScope, myinStop } from "@/lib/myin-stop";
import { MyinRunRecord } from "./myin-run-record";
import { MyinSubtitles } from "./myin-subtitle-edit";
import { EditorScreenEntry } from "./editor-screen";
import { imageEstimate } from "@/lib/cost";
import { MYIN_AI_PHOTO_MODEL, MYIN_AI_PHOTOS_MAX } from "@/lib/myin-storyboard";

/** One AI 사진 at high quality, in 원 (the planning figure in lib/cost.ts). */
const AI_PHOTO_KRW = imageEstimate(MYIN_AI_PHOTO_MODEL, "high", 0) ?? 0;
interface Storyboard { scenes: number; model: string; at: string; metaphors: { scene: number; type: string; at: string }[]; cta: { after: string; line: string }[];
  summary: { title: string; points: string[] } | null; reasons: { metaphors: string; cta: string; summary: string };
  assets: { kind: string; file: string; url: string; source: string; license: string; use: string; ai?: true; desc?: string }[]; fuzzy: string[]; notes: string[]; reading?: string[];
  /** 고친 원고 (요청 3번): lent by the video's earlier run — paragraphs the edit changed, scenes the AI fixed. */ carried?: { changed: number; scenes: number } }
interface MyinRun { id: string; status: string; stage: string;
  /** 음성도 내 컴퓨터에서 (로건 요청 11-16): whose computer makes this voice; when the step began waiting (backlog only). */ localVoice?: { by: string; name: string } | null; waitingSince?: string | null; layout?: "short" | null; renderer?: "web" | "broll" | "basic" | "r16" | null; news?: boolean; paragraphs: number; paragraphsReady: number; voiceOnPc?: boolean; lastErrorCode: string | null; /** What the check caught at that stop, and when. */ stop?: { at: string; lines: string[] } | null; waitingPhotos?: string[];
  /** AI 사진: being drawn after the storyboard came in, or the ones that could not be drawn. */ aiPhotos?: { state: "drawing" | "failed"; files: string[]; at: string } | null;
  words: { words: number; subtitleLines: number; durationSeconds: number; at: string } | null; storyboard: Storyboard | null;
  review: { decision: "confirmed" | "revise"; name: string; note: string; at: string } | null;
  assetDecisions: Record<string, { decision: "approved" | "excluded" }>; ctaReady: string | null;
  prepared: { misses: string[]; sheets: number; credits: string[]; at: string; redraw?: "pending" | "drawing" | "failed" | null; redrawnAt?: string | null; standIns?: string[]; needsPerson?: string[]; notes?: string[] } | null;
  /** 로건 11-13 자동 흐름: the storyboard confirms itself; the paid steps were approved at the start; 렌더 전 관문 sends in a row. */ autoConfirm?: boolean; paidOk?: boolean; gateRounds?: number; pauseRounds?: number;
  /** Whose AI has the storyboard now (waiting or at work), while the run is at words_ready. */ storyboardJob?: { name: string; status: string; claimedAt: string | null; mine: boolean; gpt?: boolean } | null;
  clips: { name: string; label: string }[] | null; clipsReview: { name: string; note: string; at: string } | null; finalStart?: { name: string; at: string } | null;
  /** 장면 그림 v0 (편집기 3차 요청 11-09): a longform's ③ as each scene's finished picture, on the editor screen. */ stills?: { at: string; files: number } | null;
  screenCheckAuto?: boolean;
  final: { bytes: number; durationSeconds: number; lufs: number; peak: number; at: string; sizes?: boolean; quick?: boolean } | null; feedSizes?: boolean; shortFormat?: WebShortFormat | null;
  /** 빠른 미리보기 (540p 10fps) being made now. */ quickFinal?: boolean; scriptChanged?: boolean; /** The format reads in another voice now than this one. */ newVoice?: boolean; workingSince?: string | null; pc?: string | null;
  /** The cost confirmed when this run was queued, by whom and when. */ asked?: { krw: number; upTo: boolean; name: string; at: string } | null;
  /** 고친 문장만 다시 (2026-11-16): with a changed script, how many paragraphs the earlier voice already has, and the text to make. */
  voiceReuse?: { keep: number; make: number; text: string } | null;
  sound: { report: string; at: string; edited?: { name: string; at: string } } | null; local: { by: string; name: string } | null; localFinish?: { by: string; name: string } | null; localReady: boolean;
  /** 장면에 넣은 그림 · 영상: how many; null = this renderer takes none. */ inserts?: number | null; thumbFirst?: boolean;
  clipsStale?: string[] | null; photoCredits?: Record<string, { source: string; license: string; url: string | null }>;
  voiceFixes?: MyinVoiceFixView[]; voiceCheck?: MyinVoiceCheckView | null; voiceDirs?: Record<string, [string, string][]> | null; voiceFixable?: boolean; voiceChanged?: { at: string; count: number } | null;
  style?: { id: string; name: string; version: number; channel: string } | null; settings?: RunSettings | null;
  /** B-roll: the 화면 스타일 the saved storyboard was made in ("" = 기본); null before one is saved. */ storyboardLook?: string | null;
  /** 대기 순서: a step waiting for the render PC — what it is on now and what goes first. */ voiceQueue?: VoiceQueue | null;
  /** 음악 창고: the empty slots of this video's channel · 형식, for the engines that play the store's songs only. */ musicGap?: MusicGap | null;
  /** 음악 볼륨: dB under the voice; null = this renderer has a level of its own. */ musicUnder?: number | null;
  /** About how long the render PC spends on the step now (lib/myin-voice-queue.ts). */ stepMinutes?: number | null;
  /** 진행률 (요청 2026-12-29): the step at work — minutes left, what its computer is on, what of it is really finished. */ work?: { left: number; doing: string | null; count: StepCount | null } | null;
  /** Real seconds of the finished steps; the voice's length; its 쉼 점검 reading going on. */ took?: Record<string, number>; voiceSeconds?: number | null; voiceAgain?: boolean }
interface Outputs { clips: { label: string; url: string | null }[]; stills?: string | null; video: string | null; summary: string | null; deck: string | null; srt: string | null; sizes?: { "1:1": string | null; "4:5": string | null } | null }

const PHASE: Record<string, string> = { breath_pending: "영상 만드는 컴퓨터가 숨 자리 고르는 중", voice_pending: "음성 만드는 중", words_pending: "영상 만드는 컴퓨터가 받아쓰기·자막 만드는 중", words_ready: "받아쓰기·자막 완료",
  storyboard_review: "기획표 확인 대기", storyboard_confirmed: "기획표 확인 완료", cta_pending: "구독 대사 음성 만드는 중",
  prep_pending: "영상 만드는 컴퓨터가 자료 준비·미리보기 점검 중", prep_ready: "미리보기 점검 끝", clips_pending: "영상 만드는 컴퓨터가 미리보기 영상 만드는 중",
  clips_review: "미리보기 확인 대기", final_pending: "영상 만드는 컴퓨터가 전체 영상 만드는 중", final_ready: "완성" };
const finalWhere = (run: MyinRun) => run.localFinish ? `${run.localFinish.name}님 컴퓨터에서 만들어요 · 영상 만드는 컴퓨터로는 ${finalMinutes(run)}분쯤 걸려요 · 끝날 때까지 켜 두세요`
  : `영상 만드는 컴퓨터에서 ${finalMinutes(run)}분쯤 걸려요(다른 영상을 만드는 중이면 그 뒤에 시작해요)`;
// How long the full video takes once it starts, before it is asked for; the step at work comes with its minutes from the OS (run.stepMinutes).
const finalMinutes = (run: MyinRun, quick = false) => stepMinutes({ stage: "final_pending", renderer: run.renderer, paragraphs: run.paragraphs, seconds: run.words?.durationSeconds ?? 780, quick });
const quickMinutes = (run: MyinRun) => finalMinutes(run, true);
const settingsOf = (saved: RunSettings): MakeSettings => ({ place: saved.place, voice: saved.voice ?? "pc", screenCheck: saved.screenCheck, confirm: saved.confirm ?? "auto", look: saved.look });
/** What the engine settled by itself: worth knowing, nothing to fix. */
const SettledNotes = ({ notes }: { notes?: string[] }) => notes?.length ? <div className="yt-note"><strong>알아 두세요 · 고치지 않아도 영상은 만들어져요</strong>
  <ul className="yt-list">{notes.map((line) => <li key={line}>{line}</li>)}</ul></div> : null;
// What a stop means and what 다시 하기 redoes, so a staff member knows whether pressing again can help (2026-10-26: three presses hit
// the same stop; 유쓰 요청 3/8 2026-11-02: every code in plain words, with what is kept).
const stopLabel = (run: MyinRun) => run.lastErrorCode === "MYIN_CANCELLED" ? "취소함" : `멈춤 · 오류 코드 ${run.lastErrorCode ?? "없음"}`;
function StopNote({ run }: { run: MyinRun }) {
  if (run.status !== "blocked" && !run.lastErrorCode) return null;
  const caught = run.stop?.lines ?? [], stop = myinStop(run.lastErrorCode, caught);
  if (run.status !== "blocked") return <small>{inLine(run) ? "한 번 멈춰서 차례가 오면 다시 해요" : "한 번 멈춰서 영상 만드는 컴퓨터가 다시 하고 있어요"} · {stop.why}</small>;
  const scope = myinRetryScope(run);
  const waiting = run.waitingPhotos ?? [];
  return <div className="yt-stop"><small><b>멈춘 이유</b> {stop.why}{waiting.length ? <><br /><b>올릴 사진 {waiting.length}장</b> {waiting.join(" · ")}</> : null}
    {scope && !waiting.length && !stop.stuck ? <><br /><b>다시 하면</b> {scope}</> : null}<br />{stop.next}</small>
    {/* its own time (직원 요청 12-28): after a run made again, the list must not look like the one before */}
    {run.stop ? <><p><small><b>걸린 곳 {caught.length}개</b> · {when(run.stop.at)}에 멈춤</small></p><ul className="yt-list">{caught.map((line, k) => <li key={k}>{line}</li>)}</ul></> : null}</div>;
}
/** The lines a ③ or ④ check left; the ones only the voice or the engine can change say so, since a 수정 요청 cannot. */
const Caught = ({ lines }: { lines: string[] }) => lines.length ? <><ul className="yt-list">{lines.map((line) => <li key={line}>{line}</li>)}</ul>
  {lines.some(r16VoiceLine) ? <p className="yt-note yt-warn">{lines.every(r16VoiceLine) ? "" : "「말 끊김 · 소주제 쉼 · 자막」이 적힌 줄: "}{R16_VOICE_LINES}</p> : null}</> : null;
// 2026-10-27 대표: ③ 시안 → ④ 자료 준비(사진 확정 · 구독 대사 · 사운드) → ⑤ 최종 시안. The same stages run twice: before the drafts are
// confirmed (clipsReview empty) the preparation is the ③ draft one, after it the ④ one.
// 내 컴퓨터로 시안 (2026-10-27): the ③ drafts of a run sent to a member's own computer name that computer instead of the render PC,
// and so do ④ with the full video once they are sent to one (2026-11-03).
const placedOn = (run: MyinRun) => run.clipsReview ? run.localFinish : run.local;
const maker = (run: MyinRun) => { const local = placedOn(run); return local ? `${local.name}님 컴퓨터` : run.pc ? `영상 만드는 컴퓨터(${run.pc})` : "영상 만드는 컴퓨터"; };
// 로건 사람 말투 음성 (2026-10-29): the render PC makes the voice too — about 13 seconds a paragraph before the transcription.
// A run with its words back at words_pending is having sentences voiced again: 쉼 점검's own (name 「쉼 점검」, lib/server/myin-run.ts) or a person's.
const refixLabel = (run: MyinRun) => { const fixes = run.voiceFixes ?? [], who = run.localVoice ? `${run.localVoice.name}님 컴퓨터` : "영상 만드는 컴퓨터";
  return fixes.length && fixes.every((fix) => fix.name === "쉼 점검") ? `${who}가 쉼 점검 중 · 어색하게 쉰 문장 ${fixes.length}개 다시 읽는 중 (${run.pauseRounds || 1}회차)` : `${who}가 고친 문장${fixes.length ? ` ${fixes.length}개` : ""} 다시 만드는 중`; };
/** Its computer has not taken the step yet: never 「만드는 중」 (요청 2026-12-29). The old voice (voice_pending) is made by the OS itself. */
const inLine = (run: MyinRun) => run.status === "backlog" && run.stage.endsWith("_pending") && run.stage !== "voice_pending";
const phaseLabel = (run: MyinRun) => inLine(run) ? "차례를 기다리는 중" : run.words && run.stage === "words_pending" ? refixLabel(run)
  : run.voiceOnPc && run.stage === "words_pending" ? `${run.localVoice ? `${run.localVoice.name}님 컴퓨터` : "영상 만드는 컴퓨터"}가 음성 · 받아쓰기 · 자막 만드는 중`
  : run.stage === "cta_pending" && run.localFinish && run.voiceOnPc ? `영상 만드는 컴퓨터가 구독 대사 음성을 만들어요 · 그다음 ${maker(run)}가 자료 준비`
  : run.stage === "final_pending" ? `${maker(run)}가 ${run.quickFinal ? "빠른 미리보기(540p)" : "전체 영상"} 만드는 중`
  : run.stage === "prep_pending" ? run.clipsReview ? `${maker(run)}가 자료 준비 · 다시 점검 중` : `${maker(run)}가 미리보기 준비 · ${run.layout === "short" ? "" : "자동 선곡 · "}점검 중`
  : run.stage === "clips_pending" ? `${maker(run)}가 ${run.layout === "short" ? "미리보기 영상" : "미리보기(장면 그림)"} 만드는 중`
  : run.stage === "prep_ready" ? run.clipsReview ? "자료 준비 끝 · 사운드 확인 대기" : "미리보기 점검 끝" : PHASE[run.stage] ?? run.stage;

const KIND: Record<string, string> = { people: "인물 사진", situations: "상황 사진", bgm: "음악" };

/** The stage pill, with how long the render PC has been at it, or what a stop means. */
/** 음악 창고 칸이 비어 있음 (직원 QA 2026-12-30): said before the video is made, since no other song plays in its place. */
function MusicGapNote({ gap }: { gap: MusicGap }) {
  const all = gap.empty.length === 3;
  return <p className="yt-note yt-warn">음악 창고의 「{gap.place}」 {gap.empty.join(" · ")} 칸에 고른 곡이 없어요. {all ? "이대로 만들면 배경음악 없이 목소리와 효과음만 들어가요." : "이대로 만들면 빈 구간은 다른 칸의 곡이 이어져요."} <Link href={MUSIC_PAGE.href} style={{ textDecoration: "underline" }}>음악 창고에서 곡 고르기</Link></p>;
}

/** 음악 볼륨 (요청 2026-12-31): 풀링 · 최신정보형 · 키 videos; changed after the picture is drawn, only the sound is made again. */
function MusicLevel({ run, disabled, onPick }: { run: MyinRun; disabled: boolean; onPick: (under: number) => void }) {
  return <div className="yt-actions"><label className="yt-style-pick">음악 볼륨<select value={run.musicUnder ?? ""} disabled={disabled} onChange={(event) => onPick(Number(event.target.value))}>
    {MUSIC_UNDERS.map(([under, name]) => <option key={under} value={under}>{name}</option>)}</select></label>
    <small>고르면 바로 저장돼요. 목소리는 그대로이고 배경음악만 커지거나 작아져요. 다음에 영상을 만들 때 들어가요.</small></div>;
}

function RunState({ run }: { run: MyinRun }) {
  return <>
    <span className="status-pill" data-status={run.status === "blocked" ? "failed" : "scheduled"}>{run.status === "blocked" ? stopLabel(run) : phaseLabel(run)}</span>
    <RunWait run={run} />
  </>;
}
/** How long the render PC has been at the step, with the wait bar when the usual time is known; or what a stop means. */
function RunWait({ run }: { run: MyinRun }) {
  const minutes = run.workingSince ? Math.max(0, Math.floor((Date.now() - Date.parse(run.workingSince)) / 60_000)) : null;
  const typical = run.stepMinutes;
  const started = run.workingSince ? new Intl.DateTimeFormat("ko-KR", { hour: "2-digit", minute: "2-digit" }).format(new Date(run.workingSince)) : "";
  return run.status === "blocked" || (run.lastErrorCode && minutes === null) ? <StopNote run={run} />
    : minutes !== null ? <><small>시작 {started}{run.stage === "clips_pending" && run.layout !== "short" ? ` · 미리보기 ${(run.storyboard?.metaphors.length ?? 0) + 1}개` : ""}</small>
      {typical ? <WaitBar minutes={minutes} typical={typical} left={run.work?.left} count={run.work?.count} /> : <small>{minutes}분째</small>}</>
    : typical && run.status === "backlog" ? <small>{run.voiceQueue ? queueText(run.voiceQueue) : `${maker(run)} 차례를 기다리는 중`}</small> : null;
}
/** 「N초 전에 갱신」, counting by itself between the readings. */
function Refreshed({ at }: { at: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 5_000); return () => window.clearInterval(timer); }, []);
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  return <small className="yt-make-fresh">{seconds < 5 ? "방금" : seconds < 60 ? `${seconds}초 전에` : `${Math.floor(seconds / 60)}분 전에`} 갱신 · 새로고침하지 않아도 바뀌어요</small>;
}
/** What the card needs of the run (lib/myin-voice-queue.ts makeView). */
function makeFacts(run: MyinRun, stepNo: number, who: string, job: { status: string; claimedAt: string | null } | null): MakeFacts {
  const since = (at?: string | null) => at ? Math.max(0, Math.floor((Date.now() - Date.parse(at)) / 60_000)) : null;
  const writing = run.stage === "words_ready" && Boolean(job && ["backlog", "active"].includes(job.status)), waiting = inLine(run);
  return { stepNo, turn: run.stage === "final_ready" ? "finished" : run.status === "blocked" ? "stopped" : run.stage.endsWith("_pending") || writing ? "work" : "person",
    run: { stage: run.stage, short: run.layout === "short", renderer: run.renderer, paragraphs: run.paragraphs, seconds: run.voiceSeconds ?? 780, fixes: run.voiceAgain ? 0 : run.voiceFixes?.length ?? 0, quick: run.quickFinal, again: run.voiceAgain },
    storyboard: Boolean(run.storyboard), waiting, waited: since(run.waitingSince) ?? 0, passed: waiting ? null : since(run.workingSince), typical: run.stepMinutes ?? null, left: run.work?.left ?? null, queue: run.voiceQueue ?? null,
    count: run.stage === "voice_pending" ? { unit: "문단", done: run.paragraphsReady, total: run.paragraphs } : run.work?.count ?? null, doing: run.work?.doing ?? null, took: run.took ?? {},
    story: writing && job!.status === "active" ? since(job!.claimedAt) : null, who, maker: run.stage === "words_pending" && run.localVoice ? `${run.localVoice.name}님 컴퓨터` : maker(run) };
}
const MARK = { done: "✓", next: "○" };
/** 「지금 단계」의 진행 표 (요청 2026-12-29): the bar only from what was counted, the five steps with their real or expected minutes. */
function MakeProgress({ view, now, refreshed }: { view: MakeView; /** the mark of the step it is at */ now: "⏳" | "▶" | "!"; /** when it was read last; null = nothing more is read by itself */ refreshed: number | null }) {
  return <div className="yt-make">
    {view.count ? <progress max={view.count.total} value={view.count.done} aria-label="끝난 만큼" /> : now === "⏳" ? <progress max={1} value={0} aria-label="아직 시작 전" /> : null}
    {view.line ? <p>{view.line}</p> : null}
    {view.late ? <p className="yt-make-late">평소보다 오래 걸리고 있어요. 남은 시간을 다시 계산했어요.</p> : null}
    <ol>{view.rows.map((row) => <li key={row.n} data-state={row.state} aria-current={row.state === "now" ? "step" : undefined}>
      <span aria-hidden="true">{row.state === "now" ? now : MARK[row.state]}</span><b>{row.n}. {row.label}</b><small>{row.note}</small></li>)}</ol>
    {refreshed ? <Refreshed at={refreshed} /> : null}
  </div>;
}
const when = (iso: string) => new Intl.DateTimeFormat("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

/**
 * ③ 영상 제작: every new video is made in Logan's 마이인 v13 format (owner decision 2026-10-19) — voice and subtitles, the staff AI's
 * storyboard and its confirmation, the drafts (2026-10-27: before the paid CTA voice and the sound pass), then the finished video and handouts. Where the pilot is closed
 * (production today) it says so instead.
 */
export function MyinV13Panel({ sourceId, finalNote, embedded = false, onFinal, voiceText, title = "", short = false, channel, folded = false, finals = 0, recycled = false, pulling = false, broll = false, plainVoice = false, ad = false, format, pd = "", planRenderer = null, inReview = false, cannotStart = "" }: { sourceId: string; finalNote?: ReactNode; embedded?: boolean; onFinal?: () => void;
  /** 로건 11-13 「제작 탭 = 편집 화면 하나」: the editor screen in the page, where the video is now (with its one next action) and the five
   *  step cards folded under it; `finals` is how many finished versions 제작 lists. */ folded?: boolean; finals?: number;
  /** The project's 채널 카드 (다채널 1단계): its look is picked first; none means the 기본 채널, the first. */ channel?: string;
  /** 풀링형 (기획안 형식): no 구독 대사, so its voice is not counted in the start confirm. */ pulling?: boolean;
  /** The video name, for downloaded file names. */ title?: string;
  /** The 포맷 picked in the 대본 step, known before the first run: a format with a voice of its own is not read in the 대표 목소리. */ format?: WebShortFormat;
  /** A short made as an ad (purpose "ad"): its steps say 「광고 영상」 and name no YouTube subtitle file (수정 요청 2026-12-15). */ ad?: boolean;
  /** 담당 PD's name: who checks the 기획표 and the 미리보기 (영상 QA 4단계 1번: the screen named another channel's people). */ pd?: string;
  /** What will draw the video, by the 기획안's format, known before the first run (null = the longform engine with the editor screen). */ planRenderer?: "basic" | "broll" | "r16" | null;
  /** Why the voice may not start yet (r16: 장 제목이 없는 원고), said before its cost; empty when it may. */ cannotStart?: string;
  /** The project is at 최종 검토: the finished video links to where the PD watches it and confirms. */ inReview?: boolean;
  /** The spoken paragraphs, for the company-money estimate shown before the voice is made (owner request 2026-10-25). */ voiceText?: string;
  /** 숏폼 (2026-10-28): drawn 9:16 by the render PC — no music, 구독 대사 or handouts, and its ④ goes straight on to the full video. */ short?: boolean;
  /** 롱폼에서 나온 숏폼: the longform's voice is cut, nothing is voiced (0원). */ recycled?: boolean;
  /** B-roll 에세이형 (기획안 형식): 제작 설정 asks its 화면 스타일 before the run exists. */ broll?: boolean;
  /** 담백판 (관점형 · 관점 전달형): read without 문장별 연기 지시, so the choice and its cost are not shown. */ plainVoice?: boolean }) {
  const cost = useCostConfirm(), { myinVoice, sonnet } = useCostModels();
  // Fish bills by the bytes it reads; ask before a new script is voiced, and before the storyboard's 구독 요청 lines are.
  const askVoice = async (text: string, again: string, takes = false) => {
    if (!text.trim() || recycled) return true;
    const estimate = voiceEstimate(text, myinVoice);
    // 영상 만드는 컴퓨터가 음성을 만들면: 숏폼은 끊긴 문장만 한 번 더(로건 2026-10-29, 많게는 두 배), 롱폼은 문단마다 한 번에(대표 2026-11-25).
    const takesNote = !takes ? "" : short ? "끊긴 문장은 한 번 더 만들어 많게는 2배 · " : "문단마다 한 번에서 세 번 읽어 대본과 같은 것을 골라요 · ";
    return cost.confirm({ model: myinVoice, amount: estimate.krw, detail: `${estimate.chars.toLocaleString("ko-KR")}자 · ${takesNote}${again}`, ok: "확인하고 만들기" });
  };
  // 로건 11-13: a 롱폼 that goes on by itself asks once, at the start, for every paid step up to the finished video — the voice and the
  // 구독 대사 voice (300자까지, as the editor's 「완성」 counted it) — and 「완성」 asks no more.
  // 영상 QA 4단계 6 · 8번: counted once for the button and the confirm. 베마이 · 관점 전달형 · r16 draw no AI photos and speak no 구독 대사 (풀링형 neither the latter).
  const dirsCost = (text: string) => tokenEstimate(sonnet, text.length + 3_000, 8_000) ?? 0;
  const startCost = (text: string) => {
    const voice = voiceEstimate(text, myinVoice), cta = !pulling && !planRenderer, photos = !planRenderer, dirs = Boolean(settings.voiceDirs) && !plainVoice;
    // Every paragraph is read until one reading says the script (1.3–2.3 readings on the seven voices of 12-13 to 12-22, 3 at most), and
    // the caught paragraphs once more the same way (쉼 · 음이탈 점검 → 다시 낭독): four times the script, over what those voices spent.
    return { voice, cta, photos, dirs, amount: voiceEstimate(text.repeat(4), myinVoice).krw + (cta ? voiceEstimate("가".repeat(600), myinVoice).krw : 0) + (photos ? MYIN_AI_PHOTOS_MAX * AI_PHOTO_KRW : 0) + (dirs ? dirsCost(text) : 0) };
  };
  const askStart = (text: string, takes: boolean, kept = "") => {
    if (recycled) return Promise.resolve(true);
    const { voice, cta, photos, dirs, amount } = startCost(text);
    return cost.confirm({ model: myinVoice, amount, upTo: true, ok: "확인하고 시작",
      detail: `${kept}음성 ${voice.chars.toLocaleString("ko-KR")}자${takes && !short ? "(문단마다 한 번에서 세 번 읽어 대본과 같은 것을 골라요)" : takes ? "(끊긴 문장은 한 번 더)" : ""}${dirs ? " + 문장별 연기 지시(AI)" : ""}${cta ? " + 구독 대사 음성(300자까지)" : ""}${photos ? ` + 기획표가 고른 AI 사진(${MYIN_AI_PHOTOS_MAX}장까지, 장당 약 ${AI_PHOTO_KRW.toLocaleString("ko-KR")}원)` : ""} + 쉼 · 음이탈 점검에 걸린 문단 다시 낭독(1번) · 지금 한 번 확인하면 완성까지 다시 묻지 않아요 · 켜 둔 GPT 화면 검사는 GPT 크레딧에서 따로 빠져요` });
  };
  const { accessToken } = useSession();
  const [run, setRun] = useState<MyinRun | null>(null);
  const [job, setJob] = useState<StaffJobStatus | null>(null);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [voiceOnPc, setVoiceOnPc] = useState(false);
  const [busy, setBusy] = useState("");
  const [saving, setSaving] = useState("");
  const [error, setError] = useState("");
  const [qc, setQc] = useState("");
  const [note, setNote] = useState("");
  const [sheets, setSheets] = useState<ReturnType<typeof sceneSheets> | null>(null);
  const [sheetsOpen, setSheetsOpen] = useState(false);
  // New sheets (or another run) are new pictures of a new storyboard: the cut grid and its scene list load again when opened.
  useEffect(() => { setSheets(null); setSheetsOpen(false); }, [run?.id, run?.prepared?.at]);
  // 바뀐 장면만 다시 그리기 (직원 요청 11-13): the open sheets take the new pictures as soon as the computer is done, and stay open.
  const redrawKey = `${run?.prepared?.redraw ?? ""}|${run?.prepared?.redrawnAt ?? ""}`;
  const lastRedraw = useRef(redrawKey);
  useEffect(() => {
    if (lastRedraw.current === redrawKey) return;
    lastRedraw.current = redrawKey;
    if (!run?.id || !sheetsOpen) { setSheets(null); return; }
    apiRequest<SceneSheetsReply>(`/api/v1/content/youtube-automation/myin?sheets=${run.id}`, { token: accessToken }).then((got) => setSheets(sceneSheets(got)), () => undefined);
  }, [redrawKey, run?.id, sheetsOpen, accessToken]);
  const [outputs, setOutputs] = useState<Outputs | null>(null);
  const finalVideo = useRef<HTMLVideoElement>(null);
  const lastStage = useRef<string | null>(null);
  // The clips' and video's signed addresses are asked for again only when they change or near their 30 minutes: a new address on every
  // 20-second poll made the browser download every clip again (2026-10-29: about 970 times a clip a day, most of the OS's egress).
  const outputsFor = useRef({ key: "", at: 0 });
  // 제작 설정 (직원 요청 2026-11-05): 만드는 곳 and GPT 화면 검사 (편집기 3차 요청 11-09: 급할 땐 끄고 바로 편집으로) are chosen once in the card
  // at the top; the confirms no longer ask.
  const [settings, setSettings] = useState<MakeSettings>(lastSettings);
  const [editingSettings, setEditingSettings] = useState(false);
  const [stepsOpen, setStepsOpen] = useState(false);
  // 채널 모양 (유쓰 요청 5/8): picked when the voice starts and pinned to the video with its version.
  const [styles, setStyles] = useState<{ id: string; name: string; version: number }[]>([]);
  const [styleId, setStyleId] = useState<string | null>(null);
  useEffect(() => {
    if (!accessToken) return;
    apiRequest<{ styles: { id: string; name: string; version: number }[] }>("/api/v1/content/youtube/channel-styles", { token: accessToken })
      .then(result => setStyles(result.styles), () => setStyles([]));
  }, [accessToken]);
  const draftWaiting = Boolean(run && !run.clipsReview && ["prep_pending", "clips_pending"].includes(run.stage));
  const finishWaiting = Boolean(run?.clipsReview && !short && ["cta_pending", "prep_pending", "prep_ready", "final_pending"].includes(run.stage));
  // 음성도 내 컴퓨터에서 (로건 요청 11-16): a longform's first voice waiting for the render PC (or given to a member's computer).
  const voiceWaiting = Boolean(run && run.voiceOnPc && run.stage === "words_pending" && !run.words && run.layout !== "short" && run.status !== "blocked");
  const { status: localPc, reload: reloadLocal } = useLocalRender(accessToken, !run || Boolean(run.scriptChanged) || editingSettings || draftWaiting || finishWaiting || voiceWaiting);
  const [refreshed, setRefreshed] = useState<number | null>(null);
  const load = useCallback(async () => {
    if (!accessToken) return;
    try {
      const loaded = await apiRequest<{ run: MyinRun | null; voiceOnPc?: boolean }>(`/api/v1/content/youtube-automation/myin?sourceId=${sourceId}`, { token: accessToken });
      const next = loaded.run;
      setRun(next); setRefreshed(Date.now()); setAvailable(true); setVoiceOnPc(Boolean(loaded.voiceOnPc));
      // A final that appears while the screen is open tells the page (제작 counts it as a new version).
      if (next?.stage === "final_ready" && lastStage.current && lastStage.current !== "final_ready") onFinal?.();
      lastStage.current = next?.stage ?? null;
      const key = next?.clips || next?.stills || next?.final ? `${next.id}:${(next.clips ?? []).map((clip) => clip.name).join(",")}:${next.stills?.at ?? ""}:${next.final?.at ?? ""}` : "";
      if (key && (key !== outputsFor.current.key || Date.now() - outputsFor.current.at > 20 * 60_000)) {
        setOutputs(await apiRequest<Outputs>(`/api/v1/content/youtube-automation/myin?outputs=${next!.id}`, { token: accessToken }));
        outputsFor.current = { key, at: Date.now() };
      }
      if (next?.words) setJob(await apiRequest<StaffJobStatus>(`/api/v1/content/youtube-automation/ai-jobs?sourceId=${sourceId}&task=storyboard`, { token: accessToken }));
    } catch (reason) { if (reason instanceof ApiRequestError && reason.status === 404) setAvailable(false); }
  }, [accessToken, sourceId, onFinal]);
  useEffect(() => { void load(); }, [load]);
  const working = Boolean(run && (["breath_pending", "voice_pending", "words_pending", "cta_pending", "prep_pending", "clips_pending", "final_pending"].includes(run.stage) && run.status !== "blocked" || (job?.job && ["backlog", "active"].includes(job.job.status))
    || (run.prepared?.redraw && run.prepared.redraw !== "failed") || run.aiPhotos?.state === "drawing"));
  // While a step waits on a person, another member may take it from their own account: this screen reads the run again every minute,
  // so a storyboard someone else confirmed does not stay here as 「확인 대기」 (2026-11-04: its button then failed with 「확인을 기다리는
  // 기획표가 없습니다」).
  const pollEvery = working ? 20_000 : run && run.stage !== "final_ready" ? 60_000 : 0;
  useEffect(() => {
    if (!pollEvery) return;
    const timer = window.setInterval(() => void load(), pollEvery);
    return () => window.clearInterval(timer);
  }, [pollEvery, load]);
  // 영상 QA 4단계 5번: the start answers only after the 연기 지시 are picked (1~4분), and a lost answer left 「시작하는 중…」 until a reload.
  // The new run is looked for meanwhile; once it is there the button's wait is over.
  const startedFrom = useRef<string | null>(null);
  useEffect(() => {
    if (busy !== "start") return;
    const timer = window.setInterval(() => void load(), 10_000);
    return () => window.clearInterval(timer);
  }, [busy, load]);
  useEffect(() => { if (busy === "start" && run && run.id !== startedFrom.current) setBusy(""); }, [busy, run]);
  if (available === null) return <section className="panel load-error" role="status">영상 제작 정보를 불러오는 중…</section>;
  if (!available) return <section className="panel empty-state"><div><h3>영상 자동 제작은 아직 연결 전입니다</h3><p>지금은 개발용 시험 서버에서만 시범 운영 중입니다. 운영 연결은 대표 승인 후 진행합니다.</p></div></section>;

  const act = async (label: string, request: () => Promise<unknown>) => {
    setBusy(label); setError("");
    try { await request(); }
    catch (reason) {
      // A step someone else already moved on (409) is answered with the run as it is now.
      const message = reason instanceof Error ? reason.message : "처리하지 못했습니다.";
      setError(reason instanceof ApiRequestError && reason.status === 409 ? `${message} 지금 상태로 화면을 새로 고쳤어요.` : message);
    }
    finally { await load(); setBusy((now) => now === label ? "" : now); }
  };
  const musicLevel = (now: MyinRun) => <MusicLevel run={now} disabled={Boolean(busy) || working} onPick={(under) => void act("music", () => post("/myin", "PATCH", { action: "music_under", runId: now.id, under }))} />;
  const post = (path: string, method: "POST" | "PATCH", body: Record<string, unknown>) =>
    apiRequest(`/api/v1/content/youtube-automation${path}`, { method, token: accessToken, body: JSON.stringify(body) });
  // 1단계 파일 내려받기 (owner request 2026-10-28): the processed voice joined from its parts, and the subtitles as SRT or as Logan's ASS.
  const download = async (kind: "voice" | "srt" | "ass") => {
    if (!run) return;
    setSaving(kind); setError("");
    try {
      const files = await apiRequest<{ voice: { urls: string[]; bytes: number } | null; wordsUrl: string; subtitlesAss?: string }>(`/api/v1/content/youtube-automation/myin?downloads=${run.id}`, { token: accessToken });
      const name = (title.replace(/[\\/:*?"<>|]/g, " ").trim() || "영상").slice(0, 60);
      let file: Blob;
      if (kind === "voice") {
        if (!files.voice) throw new Error("이 영상은 음성 파일이 아직 OS에 없어요.");
        const parts: ArrayBuffer[] = [];
        for (const [n, url] of files.voice.urls.entries()) {
          setSaving(`voice ${n + 1}/${files.voice.urls.length}`);
          const response = await fetch(url);
          if (!response.ok) throw new Error("음성 파일을 받지 못했어요. 다시 눌러 주세요.");
          parts.push(await response.arrayBuffer());
        }
        file = new Blob(parts, { type: "audio/wav" });
        if (file.size !== files.voice.bytes) throw new Error("음성 파일이 다 받아지지 않았어요. 다시 눌러 주세요.");
      } else {
        // 자막 한꺼번에 고치기: once someone edited, the OS hands the edited subtitles (what the next video is made with).
        let ass = files.subtitlesAss ?? "";
        if (!ass) {
          const response = await fetch(files.wordsUrl);
          if (!response.ok) throw new Error("자막 파일을 받지 못했어요. 다시 눌러 주세요.");
          ass = String(((await response.json()) as { subtitlesAss?: string }).subtitlesAss ?? "");
        }
        file = new Blob([kind === "srt" ? assToSrt(ass) : ass], { type: "text/plain;charset=utf-8" });
      }
      const link = document.createElement("a");
      link.href = URL.createObjectURL(file);
      link.download = `${name} ${kind === "voice" ? "음성.wav" : kind === "srt" ? "자막.srt" : "방송 자막.ass"}`;
      document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "파일을 내려받지 못했어요."); }
    finally { setSaving(""); }
  };

  const showQc = async () => {
    if (!run) return;
    try { setQc((await apiRequest<{ subtitleQc: string }>(`/api/v1/content/youtube-automation/myin?report=${run.id}`, { token: accessToken })).subtitleQc); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "자막 검사표를 열지 못했습니다."); }
  };
  const showSheets = async () => {
    if (!run) return;
    try { setSheets(sceneSheets(await apiRequest<SceneSheetsReply>(`/api/v1/content/youtube-automation/myin?sheets=${run.id}`, { token: accessToken }))); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "점검 시트를 열지 못했습니다."); }
  };
  // 화면 자동 검사 › 장면 #n: open the sheets and go to the scene (its first cell; an opening's acts are several).
  const showSheet = async (n: number) => {
    setSheetsOpen(true);
    if (!sheets) await showSheets();
    window.setTimeout(() => document.getElementById(`yt-scene-${n}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 300);
  };
  // [영상 만드는 컴퓨터로 보내기] · [내 컴퓨터로 만들기] while a step waits; at ④ the new place prepares again (its folder draws the video).
  const move = (target: MyinRun, place: DraftPlace) => {
    if (target.clipsReview && ["prep_ready", "final_pending"].includes(target.stage) && !window.confirm("자료 준비부터 그 컴퓨터에서 다시 해요. 고친 사운드는 그대로예요. 옮길까요?")) return;
    void act("place", () => post("/myin", "PATCH", { action: "place", runId: target.id, place }));
  };
  const placeButtons = (target: MyinRun) => <div className="yt-actions"><small>만드는 곳 · {maker(target)}{renderPcOnly(target) ? ` · ${RENDER_PC_ONLY}` : ""}</small>
    {placedOn(target) ? <button type="button" className="secondary-button compact" disabled={Boolean(busy) || (Boolean(target.workingSince) && localPc?.state === "online")}
      onClick={() => move(target, "pc")}>영상 만드는 컴퓨터로 보내기</button>
      : !renderPcOnly(target) && !localBlocker(localPc, target.localReady) && !target.workingSince ? <button type="button" className="secondary-button compact" disabled={Boolean(busy)}
        onClick={() => move(target, "local")}>내 컴퓨터로 만들기</button> : null}
  </div>;
  // The render PC has not taken the voice for VOICE_FALLBACK_MS: offer this computer, when it has the voice tools.
  const voiceButtons = (target: MyinRun) => {
    if (target.localVoice) return <div className="yt-actions"><small>음성 만드는 곳 · {target.localVoice.name}님 컴퓨터</small>
      {!target.workingSince ? <button type="button" className="secondary-button compact" disabled={Boolean(busy)} onClick={() => void act("voice_place", () => post("/myin", "PATCH", { action: "voice_place", runId: target.id, place: "pc" }))}>영상 만드는 컴퓨터로 보내기</button> : null}</div>;
    if (target.workingSince || !target.waitingSince || Date.now() - Date.parse(target.waitingSince) < VOICE_FALLBACK_MS) return null;
    const blocker = target.renderer ? RENDER_PC_ONLY : localVoiceBlocker(localPc);
    return <div className="yt-actions"><small>영상 만드는 컴퓨터가 5분 넘게 음성을 가져가지 않았어요{blocker ? ` · 내 컴퓨터로는 아직 못 해요(${blocker})` : ""}</small>
      {!blocker ? <button type="button" className="secondary-button compact" disabled={Boolean(busy)} onClick={() => void act("voice_place", () => post("/myin", "PATCH", { action: "voice_place", runId: target.id, place: "local" }))}>내 컴퓨터로 돌리기</button> : null}</div>;
  };
  const openSettings = () => {
    if (run?.settings) setSettings(settingsOf(run.settings));
    setEditingSettings(true);
    window.setTimeout(() => document.getElementById("myin-settings")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };
  const phase = run ? run.status === "blocked" ? stopLabel(run) : phaseLabel(run) : null;
  // What a start makes is new, and paid for: no run yet, a changed 원고, or a format that reads in another voice now (with this video's own settings).
  const anew = !run || Boolean(run.scriptChanged || run.newVoice);
  const startSettings = run?.newVoice && run.settings ? { ...settings, ...settingsOf(run.settings) } : settings;
  const start = async () => {
    const pick = styleId ?? run?.style?.id ?? channelOf(styles, channel)?.id ?? "";
    const together = anew && !short && startSettings.confirm === "auto";
    // 고친 문장만 다시 (2026-11-16): only the paragraphs the earlier voice lacks are paid for; the rest is that voice as it was.
    const reuse = run?.scriptChanged ? run.voiceReuse : null;
    const kept = reuse ? `바뀐 문단 ${reuse.make}개만 새로 만들어요(안 바뀐 ${reuse.keep}문단은 전에 만든 음성 그대로) · ` : "";
    const text = reuse ? reuse.text : voiceText ?? "";
    if (anew && !(together ? await askStart(text, voiceOnPc, kept) : await askVoice(text, `${kept}같은 원고로 다시 누르면 들지 않아요`, voiceOnPc))) return;
    rememberSettings(settings);
    startedFrom.current = run?.id ?? null;
    await act("start", () => post("/myin", "POST", { sourceId, ...(pick ? { styleId: pick } : {}), settings: short ? { ...settings, place: "pc" } : startSettings, ...(together ? { paidOk: true } : {}),
      ...(anew && !recycled ? { asked: { krw: together ? startCost(text).amount : voiceEstimate(text, myinVoice).krw, upTo: together } } : {}) }));
  };
  // 장면 그림 → 「완성」: the paid steps approved at the start ask nothing more (로건 11-13); a video started before that asks as it did.
  const finishDraft = async (target: MyinRun) => {
    if (!target.paidOk) {
      if (!window.confirm(`지금 기획표로 완성해요. ${maker(target)}가 사진을 확정하고 구독 대사 음성을 만든 뒤 1080p 30fps 전체 영상까지 이어서 만들어요. 시작할까요?`)) return;
      if (target.storyboard && !await askVoice(target.storyboard.cta.map((c) => c.line).join("\n"), "이미 만든 문장은 다시 들지 않아요", Boolean(target.voiceOnPc))) return;
    }
    await act("clips", () => post("/editor", "POST", { action: "save", projectId: sourceId }));
  };
  const openStep = (n: number) => { setStepsOpen(true); window.setTimeout(() => {
    const step = document.getElementById(`myin-step-${n}`), fold = step?.querySelector<HTMLDetailsElement>(".yt-step-fold");
    if (fold) fold.open = true; // a finished step is folded: the press has to show what is inside
    step?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, 80); };
  /** 영상 QA 음성 3번: where one sentence is read again, opened from the card on top. */
  const openVoice = () => { openStep(1); window.setTimeout(() => { const box = document.getElementById("myin-voice-check") as HTMLDetailsElement | null; if (box) { box.open = true; box.scrollIntoView({ behavior: "smooth", block: "start" }); } }, 160); };
  const board = run?.storyboard;
  const isClips = (n: string) => n.startsWith("배경 영상");   // the OS's own lines on the clips (r16-storyboard-job.ts), shown open; the AI's stay folded
  const aboutClips = board?.notes.filter(isClips), aiNotes = board?.notes.filter((n) => !isClips(n)) ?? [];
  const who = pd || "담당자";
  // The company GPT never takes over where clips are picked with broll_search (handOffStaleStoryboards), so no screen may say it will.
  const handoff = recycled || ["broll", "basic", "r16"].includes(run?.renderer ?? "") ? undefined : 10;
  /** What draws this video, and whether it stops at the editor screen (장면 그림 → 「완성」). */
  const engine = run && !run.scriptChanged ? run.renderer ?? null : planRenderer;
  const pictures = !short && !engine;
  // 다시 시작하는 영상 (원고가 바뀜) pays only for the paragraphs it has to make.
  const startText = run?.scriptChanged && run.voiceReuse ? run.voiceReuse.text : voiceText ?? "";
  const startAmount = !startText.trim() || !anew ? null : startSettings.confirm === "auto" && !short ? startCost(startText).amount : voiceEstimate(startText, myinVoice).krw;
  const startParagraphs = startText.split("\n").filter((line) => line.trim());
  const startMinutes = short || !startParagraphs.length ? null : stepMinutes({ stage: "words_pending", renderer: engine, paragraphs: startParagraphs.length, seconds: voiceSeconds(startText, broll) });
  const makeFinal = async (target: MyinRun) => {
    if (!await cost.confirm({ text: `지금 ${target.sound ? "사진과 사운드로" : "자료로"} 1080p 30fps 전체 영상을 만들어요. ${finalWhere(target)}.${target.sound ? " 저장하지 않은 사운드 변경은 들어가지 않아요." : ""} 추가 비용은 없어요. 만들까요?`, ok: "만들기" })) return;
    await act("final", () => post("/myin", "PATCH", { action: "final", runId: target.id }));
  };

  const autoMode = run ? Boolean(run.autoConfirm) : !short && settings.confirm === "auto";
  // 쉼 점검 (대표 11-30): a voice fix before the storyboard's 확인 keeps the run on step 1 — the render PC is working, nobody's turn yet.
  const refixing = Boolean(run?.words) && run?.stage === "words_pending" && run?.review?.decision !== "confirmed";
  const step1: StepState = run?.words && !run.scriptChanged && !refixing ? "done" : "current";
  const step2: StepState = !run?.words || refixing ? "waiting" : run.review?.decision === "confirmed" ? "done" : "current";
  const materials = Boolean(run?.clipsReview);   // ③ drafts confirmed: the ④ preparation and the full video
  const step3: StepState = run?.review?.decision !== "confirmed" ? "waiting" : materials ? "done" : "current";
  const step4: StepState = !run || !materials ? "waiting" : ["final_pending", "final_ready"].includes(run.stage) ? "done" : "current";
  const step5: StepState = run?.stage === "final_ready" ? "done" : run?.stage === "final_pending" ? "current" : "waiting";
  const assetsUsed = board ? board.assets.filter((a) => run?.assetDecisions[a.file]?.decision === "approved") : [];
  // 로건 11-13: a 우리 이미지 nobody uploaded no longer stops ④ — it goes in as a gray 「사진 자리」 and is listed here to replace.
  const standIns = materials ? run?.prepared?.standIns ?? [] : [];
  const swapPhotos = run && standIns.length ? <div className="yt-note yt-warn"><strong>바꿀 사진 {standIns.length}장 · 회색 「사진 자리」로 들어갔어요</strong>
    <p>{standIns.join(" · ")} — 아래에서 올리면 자료 준비부터 다시 해요{run.final ? ". 그다음 전체 영상을 다시 만들면 새 버전이 돼요" : ""}.</p>
    <MyinOurImages key={`${run.id}-swap`} runId={run.id} token={accessToken} open onSaved={() => void load()} onScene={(scene) => void showSheet(scene)} /></div> : null;

  // 로건 11-13 「제작 탭 = 편집 화면 하나」: one card says where the video is and holds its one next action; the editor screen sits above it
  // once the scene pictures are up, and the step cards (downloads, subtitles, voice check, scene notes, sound) fold under 「단계별로 보기」.
  const stepNo = !run?.words || refixing ? 1 : run.review?.decision !== "confirmed" ? 2 : !materials ? 3 : ["final_pending", "final_ready"].includes(run.stage) ? 5 : 4;
  const look = (n: number, label: string) => <div className="yt-actions"><button type="button" className="secondary-button compact" onClick={() => openStep(n)}>{label}</button></div>;
  const voiceLook = run?.words && run.voiceOnPc && run.voiceFixable && !short ? <div className="yt-actions"><button type="button" className="secondary-button compact" onClick={openVoice}>이상하게 들리는 문장 다시 읽기</button></div> : null;
  const stopStart = cannotStart ? <p className="yt-note yt-warn" role="status">{cannotStart}. 구성안에서 고치고 저장하면 시작할 수 있어요.</p> : null;
  // 작업 취소 (제작 QA 12-23): the step waiting or at work now, with what was queued and the cost confirmed for it.
  const pending = Boolean(run?.stage.endsWith("_pending") && run.status !== "blocked");
  const cancel = async (target: MyinRun) => {
    if (!await cost.confirm({ text: "지금 하는 작업을 멈출까요? 끝난 단계는 그대로 남고, 하던 단계는 다시 시작할 때 이어서 해요. 이미 만든 음성 · 그림 비용은 돌아오지 않아요.", ok: "작업 멈추기" })) return;
    await act("cancel", () => post("/myin", "PATCH", { action: "cancel", runId: target.id }));
  };
  const view = run && !run.scriptChanged ? makeView(makeFacts(run, stepNo, who, run.storyboardJob ?? job?.job ?? null)) : null;
  const progress = view && run ? <MakeProgress view={view} now={inLine(run) ? "⏳" : run.status === "blocked" ? "!" : "▶"} refreshed={pollEvery ? refreshed : null} /> : null;
  /** A try that stopped and is made again by itself says why. */
  const again = run?.lastErrorCode && run.status === "backlog" ? <StopNote run={run} /> : null;
  const jobLine = run && pending ? <div className="yt-actions"><button type="button" className="secondary-button compact" disabled={Boolean(busy)} onClick={() => void cancel(run)}>{busy === "cancel" ? "멈추는 중…" : "작업 취소"}</button>
    {run.asked ? <small>{when(run.asked.at)}에 새 작업을 걸었어요 · 확인한 비용 {run.asked.upTo ? "최대 " : ""}약 {run.asked.krw.toLocaleString("ko-KR")}원 · {run.asked.name}</small> : null}</div> : null;
  const nowCard = !folded ? null : (() => {
    let head = "", body: ReactNode = null;
    if (!run || run.scriptChanged || (run.status === "blocked" && !run.words)) {
      head = run?.scriptChanged ? "원고가 바뀌었어요 · 새로 만들기" : run ? run.lastErrorCode === "MYIN_CANCELLED" ? "음성 작업을 취소했어요 · 다시 시작" : "음성에서 멈췄어요 · 다시 시작" : "영상 만들기 시작";
      body = <>{run?.status === "blocked" ? <StopNote run={run} /> : null}
        <p>{!autoMode ? "누르면 음성과 받아쓰기 · 자막을 만들어요. 기획표는 사람이 확인해야 넘어가요(제작 설정)."
          : pictures ? "한 번 누르면 음성 → 장면 기획표 → 장면 그림까지 저절로 가고, 다 되면 여기에 편집 화면이 열려요. 비용은 지금 한 번만 확인해요."
          : `한 번 누르면 음성 → 장면 기획표 → 미리보기까지 저절로 가요. ${TWO_PRESSES}. 비용은 지금 한 번만 확인해요.`}{startMinutes ? ` 음성에만 약 ${startMinutes}분 걸려요.` : ""}</p>
        {stopStart}
        <div className="yt-actions"><button type="button" className="primary-button" disabled={Boolean(busy || cannotStart)} onClick={() => void start()}>{busy === "start" ? "시작하는 중…" : autoMode ? "영상 만들기 시작" : "음성 만들기"}</button>
          {recycled ? <small>롱폼 음성을 잘라 써요 · 음성 비용 0원</small> : <CostTag kind="paid" amount={startAmount} upTo={autoMode} />}</div>
        {busy === "start" ? <small role="status">{settings.voiceDirs && !plainVoice ? "문장마다 연기 지시를 고르는 중이에요(1~4분). " : ""}시작되면 이 화면이 저절로 바뀌어요.</small> : null}</>;
    } else if (run.status === "blocked") {
      head = `${stepNo}/5 ${run.lastErrorCode === "MYIN_CANCELLED" ? "작업을 취소했어요" : "멈췄어요"}`;
      body = <><StopNote run={run} />{look(stepNo, "그 단계 열어서 다시 하기")}{progress}</>;
    } else if (stepNo === 1) {
      head = view!.title;
      body = <>{again}{progress}</>;
    } else if (stepNo === 2) {
      const gate = run.review?.decision === "revise" && run.review.name === "렌더 전 관문";
      const carry = run.review?.decision === "revise" && run.review.name === "원고 고친 곳";
      if (run.stage === "storyboard_review") { head = `2/5 기획표 확인 대기 (${who})`; body = <>{look(2, "기획표 보고 확인하기")}{progress}</>; }
      else {
        head = gate ? `2/5 렌더 전 관문 · 내 AI가 고치는 중 (${run.gateRounds ?? 1}회차)` : carry ? "2/5 장면 기획표 · 원고 고친 장면만 내 AI가 고쳐요" : "2/5 장면 기획표 · 내 AI가 써요";
        const other = run.storyboardJob && !run.storyboardJob.mine ? run.storyboardJob : null;
        body = <>{gate || carry ? <p className="yt-note">{run.review!.note}</p> : null}
          {other ? <div className="yt-run"><div className="yt-run-head"><span className="status-pill" data-status={other.status === "active" ? "scheduled" : "waiting"}>{other.gpt ? "회사 GPT" : `${other.name}님 AI`} · {other.status === "active" ? "쓰는 중" : other.gpt ? "곧 시작해요" : `가져가기를 기다리는 중${handoff ? ` · ${handoff}분 넘게 안 가져가면 회사 GPT가 대신 써요` : ""}`}</span>
            {other.status === "active" && other.claimedAt ? <WaitBar minutes={Math.floor((Date.now() - Date.parse(other.claimedAt)) / 60_000)} typical={storyboardMinutes(run)} /> : null}</div></div>
            : <StaffDesign status={job} busy={busy === "send"} typical={storyboardMinutes(run)} gpt={recycled} handoff={handoff} onSend={() => void act("send", () => recycled ? post("/myin", "PATCH", { action: "storyboard_gpt", runId: run.id }) : post("/ai-jobs", "POST", { task: "storyboard", sourceId }))} />}{progress}</>;
      }
    } else if (stepNo === 3) {
      if (run.stage === "clips_review" && run.stills) {
        head = "3/5 편집 화면에서 보고 「완성」";
        body = <>{run.prepared?.needsPerson?.length ? <div className="yt-note yt-warn"><strong>여기서 사람 확인 필요 · 관문에서 {run.gateRounds ?? 0}번 넘게 걸린 곳</strong>
          <ul className="yt-list">{run.prepared.needsPerson.map((line) => <li key={line}>{line}</li>)}</ul></div> : null}
          {run.clipsStale?.length ? <p className="yt-note yt-warn">장면 그림을 만든 뒤 {run.clipsStale.join(" · ")}이(가) 바뀌었어요. 3단계에서 다시 만든 뒤 완성해 주세요.</p> : null}
          <p>위 편집 화면에서 끌거나 AI 채팅으로 고치고, 다 됐으면 「완성」을 눌러요. {maker(run)}가 움직이는 첫 최종본(v1)까지 이어서 만들어요.</p>
          <div className="yt-actions"><button type="button" className="primary-button" disabled={Boolean(busy) || Boolean(run.clipsStale?.length)} onClick={() => void finishDraft(run)}>{busy === "clips" ? "시작하는 중…" : "완성 · 움직이는 첫 최종본 만들기"}</button>
            {run.paidOk ? <small>비용은 시작할 때 확인했어요.</small> : <CostTag kind="paid" />}</div>{voiceLook}{progress}</>;
      } else if (run.stage === "clips_review") { head = `3/5 미리보기 확인 대기 (${who})`; body = <><p>미리보기를 보고 「미리보기 확인 완료」를 눌러야 다음으로 넘어가요.</p>{look(3, "미리보기 보고 확인하기")}{voiceLook}{progress}</>; }
      else if (run.stage === "prep_ready") { head = "3/5 점검에서 걸린 곳이 있어요"; body = <><Caught lines={run.prepared?.misses.slice(0, 8) ?? []} />{look(3, "3단계 열기")}{progress}</>; }
      else { head = pending ? view!.title : "3/5 미리보기 만들 차례"; body = <>{again}{progress}{pending ? null : look(3, "3단계 열기")}{draftWaiting ? placeButtons(run) : null}</>; }
    } else if (run.stage === "final_ready" && run.final) {
      head = `완성 · ${Math.floor(run.final.durationSeconds / 60)}분 ${Math.round(run.final.durationSeconds % 60)}초`;
      body = <>{outputs?.video ? <video className="yt-now-video" src={outputs.video} controls preload="metadata" /> : null}
        {outputs ? <ul className="yt-list">
          {outputs.summary ? <li><a href={outputs.summary} target="_blank" rel="noreferrer">한 장 정리 이미지 (PNG)</a></li> : null}
          {outputs.deck ? <li><a href={outputs.deck} target="_blank" rel="noreferrer">덱 전체 (PDF) — 설명란·고정 댓글용</a></li> : null}
          {outputs.srt ? <li><a href={outputs.srt} target="_blank" rel="noreferrer">{ad ? "자막 파일 (SRT)" : "유튜브 자막 파일 (SRT)"}</a></li> : null}</ul> : null}
        {/* 영상 QA 4단계 11번: where the PD watches the finished video and says it is done. */}
        {inReview && !run.final.quick ? <div className="yt-actions"><Link className="primary-button" href={`/content/final-check?project=${encodeURIComponent(sourceId)}&tab=video`}>최종 검토에서 보고 컨펌하기</Link>
          <small>{who} 차례예요. 처음부터 끝까지 보고 고칠 곳은 그 시간에 의견을 남기고, 다 됐으면 컨펌해요.</small></div> : null}
        <SettledNotes notes={run.prepared?.notes} />
        {voiceLook}{swapPhotos}{progress}</>;
    } else if (run.stage === "prep_ready") {
      // 영상 QA 4단계 12번: the one button that is left was inside the folded step 4.
      const ready = !run.prepared?.misses.length;
      head = !ready ? "4/5 자료 점검에서 걸린 곳이 있어요" : run.sound ? "4/5 사운드 확인 뒤 전체 영상" : "4/5 자료 준비 끝 · 전체 영상 만들기";
      body = <>{ready ? <><p>{run.sound ? "사운드를 고칠 곳이 있으면 4단계에서 먼저 고치고, 없으면 바로 만들어요." : "자료가 다 준비됐어요. 누르면 완성 영상까지 이어서 만들어요."} {finalWhere(run)}.</p>
        <div className="yt-actions"><button type="button" className="primary-button" disabled={Boolean(busy)} onClick={() => void makeFinal(run)}>{busy === "final" ? "시작하는 중…" : "전체 영상 만들기"}</button>
          <button type="button" className="secondary-button" onClick={() => openStep(4)}>{run.sound ? "4단계 열어서 사운드 고치기" : "4단계 열기"}</button></div>{voiceLook}</> : look(4, "4단계 열기")}{swapPhotos}{progress}</>;
    }
    else {
      head = view!.title;
      body = <>{again}{progress}{finishWaiting && !run.workingSince ? placeButtons(run) : null}{swapPhotos}</>;
    }
    return <section className="panel yt-now" aria-label="지금 단계"><div className="panel-pad-lg"><div className="yt-now-head"><h2>{head}</h2>{view?.due ? <b>{view.due}</b> : null}</div>{body}{jobLine}</div></section>;
  })();
  const allSteps = (inner: ReactNode) => folded ? <details className="yt-details yt-steps-fold" open={stepsOpen} onToggle={(event) => setStepsOpen((event.target as HTMLDetailsElement).open)}>
    <summary>단계별로 보기 · 내려받기 · 자막 · 음성 확인 · 장면 의견 · 사운드</summary><div className="yt-steps">{inner}</div></details> : inner;

  return <div className="yt-steps" role="region" aria-label="마이인 영상 만들기">
    {cost.element}
    {embedded ? null : <section className="panel">
      <header className="panel-header"><div><span className="eyebrow">마이인 형식 · v13</span><h2>영상 만들기</h2>
        <p>승인된 원고로 대표 목소리를 만들고, 영상 만드는 컴퓨터가 받아쓰기·자막을 만듭니다. 내 AI가 장면 기획표를 쓰고 담당자가 기획표와 미리보기를 확인하면, 구독 대사 · 사운드를 준비한 뒤 영상 만드는 컴퓨터가 완성 영상과 한 장 정리·덱 PDF·자막 파일을 만들어 올립니다.</p></div></header>
    </section>}

    <MyinMakeSettings pd={who} pictures={pictures} dirsAmount={startText.trim() ? dirsCost(startText) : null} sourceId={sourceId} token={accessToken} short={short} run={run} fresh={!run || Boolean(run.scriptChanged)} editing={editingSettings}
      onEditing={(open) => open ? openSettings() : setEditingSettings(false)} styles={styles} styleId={styleId ?? run?.style?.id ?? channelOf(styles, channel)?.id ?? ""} onStyle={setStyleId}
      broll={broll || run?.renderer === "broll"} plainVoice={plainVoice} value={settings} onChange={setSettings} localPc={localPc} onLocalConnected={() => void reloadLocal()} onSaved={() => void load()} />

    {folded && pictures ? <EditorScreenEntry token={accessToken} projectId={sourceId} title={title} onFinal={() => { onFinal?.(); void load(); }} finals={finals} inline paidOk={Boolean(run?.paidOk)} /> : null}
    {nowCard ?? jobLine}
    {run?.newVoice && run.words && !pending ? <div className="yt-note"><span>예전 목소리로 만든 영상이에요. 이 목소리 그대로 계속 만들고 고칠 수 있어요. 지금 쓰는 목소리로 바꾸면 음성부터 새로 만들고, 기획표와 미리보기 확인도 다시 거쳐요.</span>
      <div className="yt-actions"><button type="button" className="secondary-button compact" disabled={Boolean(busy || cannotStart)} onClick={() => void start()}>{busy === "start" ? "시작하는 중…" : "새 목소리로 다시 만들기"}</button>
        <CostTag kind="paid" amount={startAmount} upTo={startSettings.confirm === "auto"} /></div></div> : null}
    {allSteps(<>
    <Step index={0} state={step1} title="음성과 받아쓰기·자막" idBase="myin-step">
      <p>{recycled ? "롱폼 음성에서 이 구간을 잘라 1.25배로 맞추고, 영상 만드는 컴퓨터가 받아쓰기와 자막을 만들어요." : short ? `확정한 대본을 ${hasOwnVoice(run?.shortFormat ?? format) ? "이 포맷의 목소리(회사 목소리가 아닌 포맷 전용 음성)" : "대표 목소리"}로 읽고, 영상 만드는 컴퓨터가 받아쓰기와 자막을 만들어요.` : "승인된 원고를 대표 목소리로 만들고, 영상 만드는 컴퓨터가 다듬어 받아쓰기와 방송 자막을 만듭니다."}</p>
      {run?.scriptChanged ? <p className="yt-note yt-warn">{short ? "확정한 대본이 바뀌었어요. 아래 작업은 옛 대본으로 만든 것이라 더 진행되지 않아요. 새로 만들면 기획표와 미리보기 확인도 다시 거쳐요." : "구성안 원고가 바뀌었어요. 아래 작업은 옛 원고로 만든 것이라 더 진행되지 않아요. 새로 만들면 기획표와 미리보기 확인도 다시 거쳐요."}</p> : null}
      {!run || (run.status === "blocked" && !run.words) || run.scriptChanged ? <>{stopStart}<div className="yt-actions">
        <button type="button" className="primary-button" disabled={Boolean(busy || cannotStart)} onClick={() => void start()}>{busy === "start" ? "시작하는 중…" : run?.scriptChanged ? short ? "바뀐 대본으로 음성 다시 만들기" : "바뀐 원고로 v13 음성 다시 만들기" : run ? short ? "음성 다시 시작" : "v13 음성 다시 시작" : short ? "음성 만들기" : "v13 음성 만들기"}</button>
        {recycled ? <small>롱폼 음성을 잘라 써요 · 음성 비용 0원</small> : <small><CostTag kind="paid" amount={voiceText ? voiceEstimate(run?.scriptChanged && run.voiceReuse ? run.voiceReuse.text : voiceText, myinVoice).krw : null} /> {run?.newVoice ? "지금 쓰는 목소리로 처음부터 만들어요." : `같은 ${short ? "대본" : "원고"}로 다시 누르면 만든 음성을 이어 써요.`}</small> }
      </div></> : null}
      {run ? <div className="yt-run">
        <div className="yt-run-head"><span className="status-pill" data-status={run.status === "blocked" && !run.words ? "failed" : run.words && !run.voiceFixes?.length ? "approved" : "scheduled"}>{run.words && run.stage === "words_pending" ? phase : run.words ? "받아쓰기·자막 완료" : phase}</span>
          {run.voiceOnPc ? <small>음성 {run.paragraphs}문단 · 영상 만드는 컴퓨터가 문단마다 한 번에 만들어요</small> : <small>음성 {run.paragraphsReady}/{run.paragraphs}문단</small>}
          {run.style ? <small>채널 모양 {run.style.name} · v{run.style.version}</small> : null}
          {!run.words && run.stage === "words_pending" && run.status !== "blocked" ? <RunWait run={run} /> : null}</div>
        {voiceWaiting ? voiceButtons(run) : null}
        {run.status === "blocked" && !run.words ? <StopNote run={run} /> : null}
        {run.stage === "voice_pending" ? <progress max={run.paragraphs} value={run.paragraphsReady} aria-label="음성 진행" /> : null}
        {run.words ? <small>낭독 {Math.floor(run.words.durationSeconds / 60)}분 {Math.round(run.words.durationSeconds % 60)}초 · 받아쓴 단어 {run.words.words.toLocaleString()}개 · 자막 {run.words.subtitleLines}줄</small> : null}
      </div> : null}
      {run?.words ? <div className="yt-actions">
        <button type="button" className="secondary-button compact" disabled={Boolean(saving) || !run.localReady} onClick={() => void download("voice")}>{saving.startsWith("voice") ? `음성 받는 중 ${saving.slice(6)}` : "음성 내려받기 (WAV)"}</button>
        <button type="button" className="secondary-button compact" disabled={Boolean(saving)} onClick={() => void download("srt")}>{saving === "srt" ? "받는 중…" : "자막 내려받기 (SRT)"}</button>
        <button type="button" className="secondary-button compact" disabled={Boolean(saving)} onClick={() => void download("ass")}>{saving === "ass" ? "받는 중…" : "방송 자막 내려받기 (ASS)"}</button>
        {!run.localReady ? <small>이 영상의 음성은 영상 만드는 컴퓨터가 OS에 올린 뒤 받을 수 있어요.</small> : null}
      </div> : null}
      {run?.voiceDirs ? <details className="yt-note"><summary>문장별 연기 지시 · {Object.values(run.voiceDirs).flat().length}문장</summary>
        <ol className="yt-voice-dirs">{Object.values(run.voiceDirs).flat().map(([dir, text], i) => <li key={i}><strong>{dir ? `[${dir}]` : "(지시 없음)"}</strong> {text}</li>)}</ol></details> : null}
      {run?.words && run.voiceOnPc && !short ? <MyinVoiceCheck key={`${run.id}-${run.stage}-${run.voiceCheck?.at ?? ""}`} runId={run.id} stage={run.stage} fixable={Boolean(run.voiceFixable)} pending={run.voiceFixes ?? []} check={run.voiceCheck ?? null} token={accessToken} onChanged={load}
        askCost={(text, plan) => cost.confirm({ model: myinVoice, amount: voiceEstimate(text.repeat(fixTakes(plan)), myinVoice).krw, upTo: true,
          detail: `${plan.whole ? "문단" : "문장"} ${plan.fixes.length}개 · ${voiceEstimate(text, myinVoice).chars.toLocaleString("ko-KR")}자를 ${plan.whole ? "한 번에서 세 번까지 읽어 대본과 같은 것을" : "두 번 만들어 더 나은 것을"} 골라요 · 예상 금액(실제는 Fish 사용량)`, ok: "확인하고 다시 만들기" })} /> : null}
      {run?.words ? <details className="yt-details" onToggle={(event) => { if ((event.target as HTMLDetailsElement).open && !qc) void showQc(); }}>
        <summary>자막 검사표 보기</summary>
        <pre style={{ whiteSpace: "pre-wrap", fontSize: 12, maxHeight: 360, overflow: "auto", margin: 0 }}>{qc || "불러오는 중…"}</pre>
      </details> : null}
      {run?.words ? <MyinSubtitles key={run.id} runId={run.id} token={accessToken} stage={run.stage} title={title} refresh={`${run.words.at}|${run.storyboard?.at ?? ""}`}
        pictures={short ? null : { sheets, columns: run.renderer ? 4 : 3, open: () => { if (run.prepared?.sheets && !sheets) void showSheets(); } }} onFinal={() => act("final", () => post("/myin", "PATCH", { action: "final", runId: run.id }))} /> : null}
    </Step>

    <Step index={1} state={step2} title={recycled ? "장면 기획표 (GPT → OS 검사 → 자동 확인)" : autoMode ? "장면 기획표 (내 AI → OS 검사 → 자동 확인)" : `장면 기획표 (내 AI → ${who} 확인)`} idBase="myin-step">
      {!run?.words ? <p>받아쓰기·자막이 끝나면 내 AI에 보낼 수 있습니다.</p> : null}
      {/* B-roll 에세이형: the staff AI picks from the clip warehouse; people keep a clip out there (빼 두기). */}
      {run?.renderer === "basic" ? <p className="yp-hint">이 영상은 베마이 관점형이라 내 AI가 장면마다 가운데 문장 · 캐릭터 자세 · 말풍선을 정해요. 화면은 검은 바탕에 빨간 자막 띠로 그려져요.</p> : null}
      {run?.renderer === "r16" ? <p className="yp-hint">이 영상은 풀링 r16 엔진(시험)이라 내 AI가 엔진 규칙대로 장면을 설계해요. 엔진 점검에 걸린 곳은 점검 시트 아래에 줄로 보여요.</p> : null}
      {run?.musicGap && !run.final ? <MusicGapNote gap={run.musicGap} /> : null}
      {run && run.musicUnder != null && !materials ? musicLevel(run) : null}
      {run?.renderer === "broll" && (run.storyboardLook ?? run.settings?.look) === "screen" ? <p className="yp-hint">이 영상은 화면 스타일 「익숙한 화면」이라 내 AI가 말마다 카톡 · 설정 · 영수증 같은 화면과 사진 · 움짤 · 웹페이지를 정해요. 대화와 숫자는 설명용 예시라는 한 줄과 사진 · 웹페이지 출처가 유튜브 설명란에 저절로 붙어요.</p>
        : run?.renderer === "broll" ? <p className="yp-hint">이 영상은 관점 전달형이라 내 AI가 대표의 실사 클립에서 장면을 골라요. <Link className="yp-lnk" href="/content/broll">클립 창고 보기 · 빼 두기 →</Link></p> : null}
      {run?.stage === "words_ready" ? <>
        {run.review?.decision === "revise" ? <div className="yt-note yt-warn"><strong>{run.review.name === "렌더 전 관문" ? "렌더 전 관문 · 자동 수정 요청" : run.review.name === "원고 고친 곳" ? "원고를 고친 곳만 내 AI에게" : `${personName(run.review.name)} 수정 요청`} · {when(run.review.at)}</strong><p>{run.review.note}</p>
          {run.review.name === "원고 고친 곳" ? <small>나머지 장면은 전 작업의 기획표를 그대로 써요. 새 받아쓰기에서 문구를 못 찾은 장면만 고쳐요.</small> : null}</div> : null}
        <p>{short ? `${recycled ? "GPT" : "내 AI"}가 ${ad ? "광고 영상" : "숏폼"} 화면 규칙과 장면 목록으로 기획표를 써요. 첫 화면에는 확정한 헤드 카피가 떠요.` : "내 AI가 영상 제작 매뉴얼·기획표 문서와 음악 창고 목록을 읽고, 위 받아쓰기의 철자 그대로 장면 기획표와 사진 후보를 만듭니다. OS가 문구 위치와 형식을 검사합니다."}</p>
        {recycled && run.review?.decision !== "revise" ? <p className="yt-note">받아쓰기가 끝나면 OS가 회사 GPT로 기획표를 바로 써요(사진은 롱폼에서 쓴 사진). OS 검사를 통과하면 저절로 확인돼 미리보기로 넘어가요. 미리보기는 롱폼의 「쇼츠 · 칼럼 › 한눈에 확인」에서 봐요.</p> : null}
        {!recycled && autoMode && run.review?.decision !== "revise" ? <p className="yt-note">받아쓰기가 끝나면 OS가 시작한 분의 내 AI에 기획표를 바로 보내요. OS 검사를 통과하면 저절로 확인돼 장면 그림으로 넘어가요(제작 설정 · 기획표 확인 「자동」).</p> : null}
        <StaffDesign status={job} busy={busy === "send"} typical={storyboardMinutes(run)} gpt={recycled} handoff={handoff} onSend={() => void act("send", () => recycled ? post("/myin", "PATCH", { action: "storyboard_gpt", runId: run.id }) : post("/ai-jobs", "POST", { task: "storyboard", sourceId }))} />
      </> : null}
      {board && run && run.stage !== "words_ready" ? <>
        <div className="yt-run"><div className="yt-run-head"><span className="status-pill" data-status={run.review?.decision === "confirmed" ? "approved" : "review"}>{run.review?.decision === "confirmed" ? "기획표 확인 완료" : `${who} 확인 대기`}</span>
          <small>장면 {board.scenes}개 · {board.carried ? `전 작업 기획표 그대로(바뀐 문단 ${board.carried.changed}개${board.carried.scenes ? ` · ${board.carried.scenes}장면은 직원 AI가 고침` : ""})` : `직원 AI ${board.model}`} · {when(board.at)}</small></div></div>
        {engine && !board.metaphors.length ? null : <details className="yt-details" open={run.stage === "storyboard_review"}><summary>{short ? "도식" : "비유 포인트"} {board.metaphors.length}곳</summary>
          <ul className="yt-list">{board.metaphors.map((m) => <li key={m.scene}>{m.scene}번 장면 · {m.type} · “{m.at}”</li>)}</ul>
          <p className="yt-note">{board.reasons.metaphors}</p></details>}
        {short || (engine && !board.cta.length && !board.summary) ? null : <><details className="yt-details" open={run.stage === "storyboard_review"}><summary>구독 요청 {board.cta.length}곳</summary>
          <ul className="yt-list">{board.cta.map((c) => <li key={c.after}>“{c.after}” 뒤 · {c.line}</li>)}</ul>
          <p className="yt-note">{board.reasons.cta}</p></details>
        <details className="yt-details" open={run.stage === "storyboard_review"}><summary>한 장 정리</summary>
          {board.summary ? <><strong>{board.summary.title}</strong><ul className="yt-list">{board.summary.points.map((p) => <li key={p}>{p}</li>)}</ul></> : <p>없음</p>}
          <p className="yt-note">{board.reasons.summary}</p></details></>}
        <details className="yt-details"><summary>{run.storyboardLook === "screen" ? "사진 · 움짤 · 웹페이지 출처" : "사진 후보"} {board.assets.filter((a) => a.kind !== "bgm").length}개</summary>
          <ul className="yt-list">{board.assets.filter((a) => a.kind !== "bgm").map((a) => a.ai ? <li key={a.file}>AI 사진 · {a.file} · {a.desc} — {a.use}</li>
            : <li key={a.file}>{a.file.includes(":") ? "" : `${KIND[a.kind] ?? a.kind} · `}{a.file} · {a.source} · {a.license} — {a.use} <a href={a.url} target="_blank" rel="noreferrer">출처</a></li>)}</ul></details>
        {run.aiPhotos ? <div className={`yt-note${run.aiPhotos.state === "failed" ? " yt-warn" : ""}`} role="status">{run.aiPhotos.state === "drawing" && Date.now() - Date.parse(run.aiPhotos.at) < 5 * 60_000
          ? `AI 사진 ${run.aiPhotos.files.length}장을 만들고 있어요(1분쯤). 다 되면 기획표가 저절로 이어져요.`
          : <>AI 사진 {run.aiPhotos.files.length}장을 {run.aiPhotos.state === "drawing" ? "5분 넘게 만들지 못하고 있어요" : "만들지 못했어요"}: {run.aiPhotos.files.join(", ")} <button type="button" className="secondary-button" disabled={Boolean(busy)}
            onClick={() => void cost.confirm({ model: MYIN_AI_PHOTO_MODEL, amount: run.aiPhotos!.files.length * AI_PHOTO_KRW, detail: `${run.aiPhotos!.files.length}장 · 1536×1024`, ok: "확인하고 만들기" })
              .then((ok) => { if (ok) void act("ai_photos", () => post("/myin", "PATCH", { action: "ai_photos", runId: run.id })); })}>{busy === "ai_photos" ? "만드는 중…" : "AI 사진 다시 만들기"}</button></>}</div> : null}
        {run.renderer === "web" ? <WebShortSceneEdit runId={run.id} token={accessToken} storyboardAt={board.at} onSaved={() => void load()} onScene={(scene) => void showSheet(scene)} /> : null}
        {run.renderer === "web" && !run.final ? <WebShortThemeFix runId={run.id} token={accessToken} stamp={`${run.stage}`} onChanged={() => void load()} /> : null}
        <MyinOurImages key={run.id} runId={run.id} token={accessToken} open={Boolean(run.waitingPhotos?.length)} onSaved={() => void load()} onScene={(scene) => void showSheet(scene)} />
        {board.fuzzy.length ? <details className="yt-details"><summary>받아쓰기와 비슷한 구간으로만 찾은 문구 {board.fuzzy.length}개</summary>
          <ul className="yt-list">{board.fuzzy.map((f) => <li key={f}>{f}</li>)}</ul></details> : null}
        {board.reading?.length ? <details className="yt-details"><summary>참고할 장면 {board.reading.length}개 · 읽을 시간 · 12초 넘게 그대로인 화면 (막지 않아요)</summary>
          <ul className="yt-list">{board.reading.map((line) => <li key={line}>{line}</li>)}</ul>
          <p className="yt-note">화면 글자 수를 그 장면이 머무는 시간(음성 기준)으로 나눠 1초에 8자를 넘는 곳이에요. 음성 · 자막 · 장면 시간은 바꾸지 않아요.</p></details> : null}
        <SettledNotes notes={aboutClips} />
        {aiNotes.length ? <details className="yt-details"><summary>AI가 남긴 제안 {aiNotes.length}개</summary>
          <ul className="yt-list">{aiNotes.map((n) => <li key={n}>{n}</li>)}</ul></details> : null}
        {/* Every stage the server takes a 수정 요청 in, the preview clips included (로건 피드백 A-7: the button was gone at 시안 확인). */}
        {["storyboard_review", "storyboard_confirmed", "cta_pending", "prep_pending", "prep_ready", "clips_pending", "clips_review"].includes(run.stage) ? <div className="yt-note">
          <strong>{run.stage === "storyboard_review" ? `${who} 확인` : "기획표 다시 고치기"}</strong>
          {run.stage === "storyboard_review" ? <p>{short ? `확인 완료를 누르면 ${ad ? "광고 영상" : "숏폼"} 미리보기가 바로 시작돼요.` : "확인 완료를 누르면 3단계 미리보기가 바로 시작돼요."}</p> : null}
          <label className="yt-memo"><span>메모 <small>수정 요청할 때는 꼭 적어 주세요</small></span><textarea rows={3} value={note} onChange={(event) => setNote(event.target.value)} placeholder={short ? "예) 3번 장면은 큰 글자로, 도식 칸 글자를 줄여서" : "예) 7번 비유는 빼고, 구독은 두 번째 섹션 끝으로"} /></label>
          {run.stage === "storyboard_review" ? <SettingsLine text={`미리보기는 ${placeName(run.settings, run)}에서 만들어요 · GPT 화면 검사 ${run.settings?.screenCheck ?? true ? "켬" : "끔"}`} onChange={openSettings} /> : null}
          <div className="yt-actions">
            {run.stage === "storyboard_review" ? <button type="button" className="primary-button" disabled={Boolean(busy)} onClick={() => void act("confirm", () => post("/myin", "PATCH", { action: "review", runId: run.id, decision: "confirmed", note }))}>{busy === "confirm" ? "저장 중…" : "기획표 확인 완료 · 미리보기 만들기"}</button> : null}
            <button type="button" className="secondary-button" disabled={Boolean(busy) || !note.trim()} onClick={() => void act("revise", () => post("/myin", "PATCH", { action: "review", runId: run.id, decision: "revise", note }))}>수정 요청</button>
          </div>
          {run.review?.decision === "confirmed" ? <small>{personName(run.review.name)} 확인 · {when(run.review.at)}{run.review.note ? ` · ${run.review.note}` : ""}</small> : null}
        </div> : null}
      </> : null}
    </Step>

    <Step index={2} state={step3} title={short ? `미리보기 확인 (${who})` : `미리보기 확인 (${pictures ? "도식 · 글자 · 음악" : "그림 · 글자"} — ${who})`} idBase="myin-step">
      {short ? <p>기획표 확인이 끝나면 자동으로 시작해요. {ad ? "광고 영상 전체를 세로 미리보기로 만들어요." : "숏폼 전체를 세로 미리보기로 만들어요."} 고칠 곳이 있으면 [수정 요청]을 눌러요.</p> : !pictures ? <p>기획표 확인이 끝나면 자동으로 시작해요. 장면마다 한 장씩 그린 점검 시트와 미리보기 영상이 여기로 올라와요. 보고 괜찮으면 [미리보기 확인 완료], 고칠 곳이 있으면 메모를 쓰고 [수정 요청]을 눌러요.</p>
        : <p>기획표 확인이 끝나면 자동으로 시작합니다. 고른 곳(영상 만드는 컴퓨터 또는 내 컴퓨터)이 기획표의 사진을 받아 넣고(받지 못한 사진만 회색 「사진 자리」), 자동 선곡으로 장면마다 곡을 깔고, 문구 위치와 장면마다 다섯 순간(빈 화면 · 그리기 오류)을 점검한 뒤 장면마다 다 나온 모습을 그림으로 만들어 편집 화면에 깝니다(엔진이 아직 장면 그림을 못 그리는 컴퓨터는 720p 미리보기 영상). 고칠 곳이 있으면 [수정 요청]을 눌러요. 기획표가 메모와 함께 내 AI에게 다시 가요.</p>}
      {run && !materials && ["prep_pending", "clips_pending"].includes(run.stage) ? <div className="yt-run"><div className="yt-run-head"><RunState run={run} /></div>
        {draftWaiting ? placeButtons(run) : null}</div> : null}
      {run?.prepared && !materials ? <div className="yt-run">
        <div className="yt-run-head"><span className="status-pill" data-status={run.prepared.misses.length ? "failed" : "approved"}>점검에서 걸린 곳 {run.prepared.misses.length}개</span><small>{when(run.prepared.at)}</small></div>
        <Caught lines={run.prepared.misses} />
        <SettledNotes notes={run.prepared.notes} />
      </div> : null}
      {/* ③ and ④ both prepare new sheets; the screen check reads each set, the last chance being before the full video. */}
      {run?.prepared ? <MyinScreenCheck runId={run.id} preparedAt={run.prepared.at} token={accessToken} onScene={(scene) => void showSheet(scene)}
        auto={run.screenCheckAuto !== false} onAuto={(on) => act("screen_auto", () => post("/myin", "PATCH", { action: "screen_check_auto", runId: run.id, on }))} /> : null}
      {/* 점검 시트 장면 의견 (직원 요청 11-12): the sheets cut into scenes with a note box under each; 내 AI sends a 수정안 per scene, applied one by one. */}
      {run ? <MyinSceneNotes projectId={sourceId} runId={run.id} token={accessToken} short={short} columns={run.renderer ? 4 : 3} storyboardAt={run.storyboard?.at ?? ""} sheetCount={run.prepared?.sheets ?? 0}
        sheets={sheets} open={sheetsOpen} onOpen={(open) => { setSheetsOpen(open); if (open && !sheets) void showSheets(); }} refresh={`${run.review?.at}|${run.storyboard?.at}|${run.prepared?.at}`}
        inserts={run.inserts ?? null} thumbFirst={run.thumbFirst} canSend canApply={!materials && ["storyboard_review", "clips_review"].includes(run.stage)} afterConfirm={materials} canOrder={materials && run.stage === "final_ready"} onChanged={load} redraw={run.prepared?.redraw ?? null}
        onRedraw={() => act("sheets_redraw", () => post("/myin", "PATCH", { action: "sheets_redraw", runId: run.id }))} /> : null}
      {run?.sound?.report ? <details className="yt-details"><summary>자동 선곡표</summary>
        <pre style={{ whiteSpace: "pre-wrap", fontSize: 12, maxHeight: 360, overflow: "auto", margin: 0 }}>{run.sound.report}</pre></details> : null}
      {/* 로건 QA 10/30: 29 full-width players under code names — a folded grid named by scene and diagram. */}
      {outputs?.clips.length ? <details className="yt-details" open={run?.stage === "clips_review"}><summary>장면 미리보기 {outputs.clips.length}개</summary>
        <div className="yt-clips">{outputs.clips.map((clip) => <div key={clip.label} style={{ display: "grid", gap: 4, minWidth: 0 }}>
          <small title={clip.label}>{clipName(clip.label)}</small>{clip.url ? <video src={clip.url} controls preload="metadata" style={short ? { width: "100%", aspectRatio: "9 / 16", borderRadius: 8, background: "#000" } : { width: "100%", aspectRatio: "16 / 9", borderRadius: 8, background: "#000" }} /> : null}</div>)}</div></details> : null}
      {run?.stage === "clips_review" && !materials && run.stills ? <div className="yt-note">
        <strong>장면 그림 · 편집 화면에서 고치기</strong>
        <p>장면마다 다 나온 모습을 그림 한 장씩으로 만들어 아래 [편집 화면]의 타임라인에 깔았어요(v0). 끌어서 자르거나 AI 채팅으로 고치고, 다 됐으면 편집 화면의 「완성」이나 아래 버튼을 눌러요. 그때 {maker(run)}가 사진 · 구독 대사를 준비하고 움직이는 첫 최종본(v1)까지 이어서 만들어요.</p>
        {/* 덱 배치 v2 P1-3: the 정지 그림 영상 — the pictures with the voice and subtitles, to check the cuts before any moving video. */}
        {outputs?.stills ? <details className="yt-details" open><summary>정지 그림 영상 · 목소리와 자막</summary>
          <video src={outputs.stills} controls preload="metadata" style={{ width: "100%", aspectRatio: "16 / 9", borderRadius: 8, background: "#000" }} /></details> : null}
        {run.clipsStale?.length ? <div className="yt-actions"><p className="yt-note yt-warn">장면 그림을 만든 뒤 {run.clipsStale.join(" · ")}이(가) 바뀌었어요. 다시 만든 뒤 완성해 주세요.</p>
          <button type="button" className="secondary-button" disabled={Boolean(busy)} onClick={() => void act("prep", () => post("/myin", "PATCH", { action: "prepare", runId: run.id }))}>{busy === "prep" ? "시작하는 중…" : "장면 그림 다시 만들기"}</button></div> : null}
        {run.prepared?.needsPerson?.length ? <div className="yt-note yt-warn"><strong>여기서 사람 확인 필요 · 관문에서 {run.gateRounds ?? 0}번 넘게 걸린 곳</strong>
          <ul className="yt-list">{run.prepared.needsPerson.map((line) => <li key={line}>{line}</li>)}</ul></div> : null}
        <div className="yt-actions"><button type="button" className="primary-button" disabled={Boolean(busy) || Boolean(run.clipsStale?.length)} onClick={() => void finishDraft(run)}>{busy === "clips" ? "시작하는 중…" : "완성 · 움직이는 첫 최종본 만들기"}</button>
          {board?.cta.length && !run.paidOk ? <CostTag kind="paid" /> : null}
          <small>완성하지 않은 손 편집이 있으면 편집하는 컴퓨터가 먼저 반영해요.</small></div>
      </div> : null}
      {run?.stage === "clips_review" && !materials && !run.stills ? <div className="yt-note">
        <strong>{who} 확인</strong>
        <label className="yt-memo"><span>메모 <small>수정 요청할 때는 꼭 적어 주세요</small></span><textarea rows={3} value={note} onChange={(event) => setNote(event.target.value)} placeholder="예) 오프닝 좋음 · 7번 빙산 장면 글자가 넘쳐요" /></label>
        {run.clipsStale?.length ? <div className="yt-actions"><p className="yt-note yt-warn">미리보기를 만든 뒤 {run.clipsStale.join(" · ")}이(가) 바뀌었어요. 지금 미리보기는 옛 재료라서 확인할 수 없어요.</p>
          <button type="button" className="secondary-button" disabled={Boolean(busy)} onClick={() => void act("prep", () => post("/myin", "PATCH", { action: "prepare", runId: run.id }))}>{busy === "prep" ? "시작하는 중…" : "미리보기 다시 만들기"}</button></div> : null}
        {short ? null : <SettingsLine text={`자료 준비 · 전체 영상은 ${placeName(run.settings, run)}에서 만들어요`} onChange={openSettings} />}
        {/* 시안 확인 = 사진 허락: the photos and the 구독 대사 voice (paid) start at once, so ask once and offer 수정 요청 beside it. */}
        <div className="yt-actions"><button type="button" className="primary-button" disabled={Boolean(busy) || Boolean(run.clipsStale?.length)} onClick={() => void (async () => {
          if (!await cost.confirm({ text: short ? `이 미리보기로 확정하고 ${ad ? "광고 영상" : "숏폼"} 전체 영상을 만들어요. 시작할까요?` : `이 미리보기로 확정하고 4단계 자료 준비를 시작해요. ${!board?.cta.length ? "이 단계에는 추가 비용이 없어요" : run.paidOk ? "구독 대사 음성도 만들어요. 그 비용은 시작할 때 확인한 금액에 들어 있어요" : "구독 대사 음성도 만들어요(비용은 다음 창에서 확인해요)"}. 시작할까요?`, ok: "시작하기" })) return;
          if (board?.cta.length && !run.paidOk && !await askVoice(board.cta.map((c) => c.line).join("\n"), "이미 만든 문장은 다시 들지 않아요", Boolean(run.voiceOnPc))) return;
          await act("clips", () => post("/myin", "PATCH", { action: "clips_ok", runId: run.id, note }));
        })()}>{busy === "clips" ? "저장 중…" : short ? "미리보기 확인 완료 · 전체 영상 만들기" : "미리보기 확인 완료 · 자료 준비 시작"}</button>
          {!board?.cta.length ? <small>추가 비용 없음</small> : run.paidOk ? <small>비용은 시작할 때 확인했어요</small> : <CostTag kind="paid" amount={voiceEstimate(board.cta.map((c) => c.line).join("\n"), myinVoice).krw} />}
          <button type="button" className="secondary-button" disabled={Boolean(busy) || !note.trim()} onClick={() => void act("revise", () => post("/myin", "PATCH", { action: "review", runId: run.id, decision: "revise", note }))}>수정 요청</button></div>
      </div> : null}
      {run?.clipsReview ? <small>{personName(run.clipsReview.name)} 미리보기 확인 · {when(run.clipsReview.at)}{run.clipsReview.note ? ` · ${run.clipsReview.note}` : ""}</small> : null}
      {run && !materials && (run.stage === "prep_ready" || (run.status === "blocked" && ["prep_pending", "clips_pending"].includes(run.stage))) ? <div className="yt-actions">
        <button type="button" className="secondary-button" disabled={Boolean(busy)} onClick={() => void act("prep", () => post("/myin", "PATCH", { action: "prepare", runId: run.id }))}>{busy === "prep" ? "시작하는 중…" : run.status === "blocked" && run.stage === "clips_pending" && run.prepared ? "미리보기 영상만 다시 만들기" : "미리보기 다시 준비하기"}</button>
        <small>{run.status === "blocked" ? myinRetryScope(run) : "문구 점검과 미리보기를 다시 만듭니다."}</small></div> : null}
    </Step>

    <Step index={3} state={step4} title={short ? "사진 확정" : pictures ? "자료 준비 (사진 · 구독 대사 · 사운드)" : "자료 준비"} idBase="myin-step">
      {run?.final || folded ? null : swapPhotos}
      <p>{short ? `미리보기를 확인하면 사진을 확정하고 바로 전체 영상을 만들어요. ${!ad ? "숏폼은 음악 없이 목소리만 들어가요." : run?.shortFormat && isVoicelessFormat(run.shortFormat) ? "이 포맷은 목소리 없이 화면 글자로 흘러가요 (소리 없이 반복)." : "광고 영상은 음악 없이 목소리만 들어가요."}` : run?.stills ? "편집 화면에서 「완성」을 누르면 자동으로 시작해 전체 영상까지 이어서 만들어요. 사운드는 편집 화면에서 고쳐요. 점검에서 걸린 곳이 있으면 여기서 멈춰요." : !pictures ? "미리보기 확인을 누르면 자동으로 시작해요. 자료를 한 번 더 점검하고, 끝나면 [전체 영상 만들기]를 눌러요." : "미리보기 확인을 누르면 자동으로 시작합니다. 미리보기의 사진을 확정하고 구독 대사 음성을 만든 뒤 고른 곳(영상 만드는 컴퓨터 또는 내 컴퓨터)이 다시 점검합니다. 끝나면 아래에서 음악 · 앰비언스 · 효과음을 확인하고 고친 뒤 [전체 영상 만들기]를 누릅니다. 전체 영상도 같은 곳에서 만들어요."}</p>
      {run && finishWaiting && run.stage !== "final_pending" ? placeButtons(run) : null}
      {materials && assetsUsed.length ? <ul className="yt-list">{assetsUsed.map((a) => { const swap = run?.photoCredits?.[a.file], url = swap ? swap.url : a.url;
        return <li key={a.file}>{KIND[a.kind] ?? a.kind} · {a.file} · {swap ? `${swap.source}${swap.license ? ` · ${swap.license}` : ""} (바꾼 사진)` : a.source}{url ? <> <a href={url} target="_blank" rel="noreferrer">출처</a></> : null}</li>; })}</ul> : null}
      {run && materials && ["cta_pending", "prep_pending"].includes(run.stage) ? <div className="yt-run"><div className="yt-run-head">
        <RunState run={run} />
        {run.ctaReady ? <small>구독 대사 {run.ctaReady}</small> : null}</div></div> : null}
      {run?.prepared && materials && run.stage === "prep_ready" ? <div className="yt-run">
        <div className="yt-run-head"><span className="status-pill" data-status={run.prepared.misses.length ? "failed" : "approved"}>{run.prepared.misses.length ? `점검에서 걸린 곳 ${run.prepared.misses.length}개` : "사진 · 구독 대사 준비 완료"}</span><small>{when(run.prepared.at)}</small></div>
        <Caught lines={run.prepared.misses} />
        <SettledNotes notes={run.prepared.notes} />
      </div> : null}
      {run && materials && run.stage === "prep_ready" && !run.prepared?.misses.length ? <>
        {short ? null : run.sound ? <MyinSoundEditor runId={run.id} token={accessToken} editable={!busy} onSaved={load} />
          : run.musicGap ? <MusicGapNote gap={run.musicGap} />
          : run.musicUnder != null ? null
          : engine ? <p className="yt-note">이 영상의 음악과 효과음은 저절로 들어가요. 여기서 따로 고르지 않아요.</p>
          : <p className="yt-note">이 영상은 사운드 창고 전 패키지로 시작해 음악은 기획표대로 들어가요. 새로 시작하는 영상부터 여기서 고칠 수 있어요.</p>}
        {run.musicUnder != null ? musicLevel(run) : null}
        {run.sound?.edited ? <small>{run.sound.edited.name} 사운드 수정 · {when(run.sound.edited.at)}</small> : null}
        {run.voiceChanged ? <p className="yt-note yt-warn">최종 검토 피드백 {run.voiceChanged.count}곳의 음성을 다시 만들었어요 · {when(run.voiceChanged.at)}. 전체 영상을 다시 만들어야 새 음성이 들어가요.</p> : null}
        <div className="yt-run"><div className="yt-run-head">
          <span><strong>다 확인했으면 전체 영상을 만들어요</strong><br /><small>{finalWhere(run)}{run.sound ? " · 저장하지 않은 사운드 변경은 들어가지 않아요" : ""}</small></span>
          <span className="yt-actions">
          {/* 빠른 미리보기 (「영상 편집 반복 방식 v0.1」 ③): watch and note the whole video first, then 1080p once */}
          {!short && !run.renderer ? <button type="button" className="secondary-button" disabled={Boolean(busy)} onClick={() => void (async () => {
            if (!await cost.confirm({ text: `지금 사진과 사운드로 빠른 미리보기(540p · 10fps)를 만들어요. 영상 만드는 컴퓨터에서 ${quickMinutes(run)}분쯤 걸려요. 최종 검토에서 보고 의견을 남기는 용도라 유튜브에는 올라가지 않아요. 다 고쳤으면 [고화질로 만들기]로 1080p를 만들어요. 만들까요?`, ok: "만들기" })) return;
            await act("quick", () => post("/myin", "PATCH", { action: "final", runId: run.id, quick: true }));
          })()}>{busy === "quick" ? "시작하는 중…" : "빠른 미리보기 (540p)"}</button> : null}
          <button type="button" className="primary-button" disabled={Boolean(busy)} onClick={() => void makeFinal(run)}>{busy === "final" ? "시작하는 중…" : "전체 영상 만들기"}</button></span></div></div>
      </> : null}
      {run?.finalStart && materials ? <small>{personName(run.finalStart.name)} 전체 영상 시작 · {when(run.finalStart.at)}</small> : null}
      {run?.prepared && materials ? <details className="yt-details"><summary>출처 목록 {run.prepared.credits.length}개 (⑥ 발행 설명란용)</summary>
        <ul className="yt-list">{run.prepared.credits.map((c) => <li key={c}>{c}</li>)}</ul></details> : null}
      {run && materials && ((run.stage === "prep_ready" && run.prepared?.misses.length) || (run.status === "blocked" && ["cta_pending", "prep_pending"].includes(run.stage))) ? <div className="yt-actions">
        <button type="button" className="secondary-button" disabled={Boolean(busy)} onClick={() => void act("prep", () => post("/myin", "PATCH", { action: "prepare", runId: run.id }))}>{busy === "prep" ? "시작하는 중…" : "자료 준비 다시 하기"}</button>
        <small>사진을 다시 받고 점검을 다시 돌립니다. 같은 구독 대사면 음성은 그대로 씁니다.</small></div> : null}
    </Step>

    <Step index={4} state={step5} title={short ? "완성 영상" : "완성 영상과 자료 확인"} idBase="myin-step" open>
      {run?.final && !folded ? swapPhotos : null}
      <p>{short ? ad ? `세로 1080×1920${run?.feedSizes ? "과 피드용 1:1 · 4:5" : ""} 광고 영상을 영상 만드는 컴퓨터가 만들어 올려요.` : "세로 1080×1920 숏폼과 유튜브 자막 파일을 영상 만드는 컴퓨터가 만들어 올려요." : !pictures ? `1080p 전체 영상과 유튜브 자막 파일을 ${run ? maker(run) : "영상 만드는 컴퓨터"}가 만들어 올려요. 고칠 곳은 최종 검토에서 그 시간에 의견으로 남겨요.` : `1080p 전체 영상, 음향 마스터링, 한 장 정리 이미지와 덱 PDF, 유튜브 자막 파일을 ${run ? maker(run) : "영상 만드는 컴퓨터"}가 만들어 올립니다. 소리가 아쉬우면 [4단계로 돌아가 사운드 고치기]를 눌러요. 기획표와 미리보기는 그대로 두고 전체 영상만 다시 만듭니다.`}</p>
      {run?.stage === "final_pending" ? <div className="yt-run"><div className="yt-run-head">
        <RunState run={run} /></div>
        {finishWaiting && !run.workingSince ? placeButtons(run) : null}
        {run.status === "blocked" ? <div className="yt-actions"><button type="button" className="secondary-button" disabled={Boolean(busy)} onClick={() => void act("final", () => post("/myin", "PATCH", { action: "final", runId: run.id, ...(run.quickFinal ? { quick: true } : {}) }))}>{busy === "final" ? "시작하는 중…" : run.quickFinal ? "빠른 미리보기 다시 만들기" : "전체 영상 다시 만들기"}</button></div> : null}</div> : null}
      {run?.final ? <div className="yt-run"><div className="yt-run-head">
        <span className="status-pill" data-status={run.final.quick ? "review" : Math.abs(run.final.lufs + 14) <= 1 && run.final.peak <= -1 ? "approved" : "review"}>{run.final.quick ? "빠른 미리보기 540p" : "완성"} · {short ? `${Math.round(run.final.durationSeconds)}초` : `${Math.floor(run.final.durationSeconds / 60)}분 ${Math.round(run.final.durationSeconds % 60)}초`}</span>
        <small>{(run.final.bytes / 1e6).toFixed(1)}MB · 음량 {run.final.lufs} LUFS · 최대 {run.final.peak} dB · {when(run.final.at)}</small></div></div> : null}
      {run?.final && !folded ? <SettledNotes notes={run.prepared?.notes} /> : null}
      {outputs?.video && !folded ? <video ref={finalVideo} src={outputs.video} controls preload="metadata" style={short ? { width: "100%", maxWidth: 360, aspectRatio: "9 / 16", borderRadius: 8, background: "#000" } : { width: "100%", borderRadius: 8, background: "#000" }} /> : null}
      {run?.final && outputs ? <ul className="yt-list">
        {outputs.summary ? <li><a href={outputs.summary} target="_blank" rel="noreferrer">한 장 정리 이미지 (PNG)</a></li> : null}
        {outputs.deck ? <li><a href={outputs.deck} target="_blank" rel="noreferrer">덱 전체 (PDF) — 설명란·고정 댓글용</a></li> : null}
        {outputs.srt ? <li><a href={outputs.srt} target="_blank" rel="noreferrer">{ad ? "자막 파일 (SRT)" : "유튜브 자막 파일 (SRT)"}</a></li> : null}
        {outputs.sizes?.["1:1"] ? <li><a href={outputs.sizes["1:1"]} target="_blank" rel="noreferrer">피드용 정사각형 1:1 (MP4)</a></li> : null}
        {outputs.sizes?.["4:5"] ? <li><a href={outputs.sizes["4:5"]} target="_blank" rel="noreferrer">피드용 4:5 세로 (MP4)</a></li> : null}
      </ul> : null}
      {run?.stage === "final_ready" && run.final?.quick && !short ? <div className="yt-actions">
        <button type="button" className="primary-button" disabled={Boolean(busy)} onClick={() => void (async () => {
          if (!await cost.confirm({ text: `미리보기와 같은 사진 · 사운드 · 자막으로 1080p 30fps 영상을 만들어요. ${finalWhere(run)}. 유튜브에는 이 영상이 올라가요. 만들까요?`, ok: "만들기" })) return;
          await act("final", () => post("/myin", "PATCH", { action: "final", runId: run.id }));
        })()}>{busy === "final" ? "시작하는 중…" : "고화질로 만들기 (1080p)"}</button>
        <small>지금 영상은 빠른 미리보기(540p · 10fps)라 유튜브에 올라가지 않고 최종 검토 컨펌도 기다려요. 최종 검토에서 보고 고칠 곳이 없으면 1080p를 만들어요.</small></div> : null}
      {run?.renderer === "broll" && run.storyboardLook !== "screen" && run.stage === "final_ready" && run.final && !folded ? <BrollClipSwap runId={run.id} token={accessToken} video={finalVideo} onChanged={() => void load()} /> : null}
      {run?.renderer === "web" && (run.final || run.stage === "final_pending") ? <WebShortThemeFix runId={run.id} token={accessToken} stamp={`${run.stage}${run.final?.at ?? ""}`} onChanged={() => void load()} /> : null}
      {run?.stage === "final_ready" && run.renderer === "web" && run.final && !run.final.sizes ? <div className="yt-actions">
        <button type="button" className="secondary-button" disabled={Boolean(busy)} onClick={() => void act("sizes", () => post("/myin", "PATCH", { action: "final", runId: run.id, sizes: true }))}>{busy === "sizes" ? "시작하는 중…" : "피드용 1:1 · 4:5도 만들기"}</button>
        <small>인스타그램 · 페이스북 피드용이에요. 같은 장면을 정사각형과 4:5 화면에 맞춰 그리고, 세로 영상도 함께 새 버전으로 만들어요(2분쯤).</small></div> : null}
      {run?.stage === "final_ready" && run.clipsReview && !short ? <div className="yt-actions">
        <button type="button" className="secondary-button" disabled={Boolean(busy)} onClick={() => void act("reopen", () => post("/myin", "PATCH", { action: "reopen", runId: run.id }))}>{busy === "reopen" ? "여는 중…" : run.sound ? "4단계로 돌아가 사운드 고치기" : run.musicUnder != null ? "4단계로 돌아가 음악 볼륨 바꾸기 · 다시 만들기" : "4단계로 돌아가 다시 만들기"}</button>
        <small>{run.renderer ? "" : "고친 뒤 [빠른 미리보기] 또는 "}[전체 영상 만들기]를 누르면 새 영상이 다음 버전으로 올라와요.{run.musicUnder != null ? " 음악 볼륨만 바꾸면 그림은 그대로 두고 소리만 새로 입혀요." : ""}</small></div> : null}
      {run?.final ? finalNote ?? <p className="yt-note">이어폰으로 소리를 확인한 뒤 <a href={`/content/production?sourceId=${sourceId}`}>제작 현황 › 제작 자산·전체 승인 현황</a>에서 대표가 최종 영상·업로드 자료를 승인하고, <a href={`/content/publishing?sourceId=${sourceId}`}>⑥ 발행·업로드</a>에서 [OS 완성본 쓰기]로 올립니다. 업로드 자료는 ⑦ 유튜브 관리에서 만듭니다. 자막 파일과 엔드 스크린은 유튜브 스튜디오에서 사람이 합니다.</p> : null}
    </Step>
    </>)}
    {run ? <MyinRunRecord key={run.id} runId={run.id} token={accessToken} /> : null}
    {error ? <p className="inline-alert danger" role="alert">{error}</p> : null}
  </div>;
}

/** 「2번 장면 · lib_stage_phone」 → 「2번 장면 · 무대 폰」: the catalog's name for a diagram, else the code is left out (it stays in the tooltip). */
function clipName(label: string) {
  return label.replace(/ · (lib_[a-z0-9_]+)/, (_, type: string) => { const name = DIAGRAM_CATALOG.find(row => row.type === type)?.name; return name ? ` · ${name}` : ""; });
}
