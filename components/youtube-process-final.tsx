"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowUpRight, ChevronDown, ChevronUp, Columns2, Download, Eraser, MapPin, Maximize, MessageSquare, Minimize, Paperclip, Pause, Pencil, Play, Search, Square, ThumbsUp, Trash2, Upload, Waypoints } from "lucide-react";
import { personName, stepHref } from "@/lib/youtube-process/project";
import { finalPair, reviewOkAt, SLOTS, uploadFinal, type YpSlot } from "@/lib/youtube-process/stages";
import { DirectionCard } from "./youtube-process-direction";
import { GateBanner, gateAction, gateSub, LockedStep, ReplyForm, Subject, useGate, useYpBundle, YpFrame } from "./youtube-process-frame";
import { CardReviewScreen } from "./youtube-process-card";
import type { SceneMark, YpFeedbackView } from "./youtube-process-data";
import { useSession } from "./session-provider";
import { ApiRequestError } from "@/lib/api-client";
import { feedbackNotice, compareTime, parseClock, FEEDBACK_KIND_LABEL, feedbackKind, FEEDBACK_FILES_PER_ITEM, FEEDBACK_FILTER_LABEL, feedbackClosed, feedbackMatches, type FeedbackAction, type FeedbackFile, type FeedbackFilter, type FeedbackMark } from "@/lib/youtube-process/feedback";
import { YtCard, YtLookPicker } from "./youtube-process-media";
import { VoiceFeedbackBox } from "./youtube-process-voice-feedback";
import { FeedbackTodo } from "./youtube-process-feedback-todo";
import { FixedCheck } from "./youtube-process-fixed-check";
import { ReviewersBar } from "./youtube-process-reviewers";
import { StyleFixPanel } from "./youtube-style-fix";
import { WebShortThemeFix } from "./web-short-theme-fix";
import { BrollClipSwap } from "./broll-clip-swap";

/** 영상 편집기 (v2 ④ · v3 6-6): where a 최종 검토 video comment is on the way to a fixed video. */
const EDIT_STATE = { reading: "AI가 읽는 중", fixing: "고치는 중", made: "고친 영상 나옴 · 완성 기다림", failed: "못 만들었어요", cannot: "못 함" } as const;
import { alignVersions, mapTime, srtCues, type Anchor, type VersionChange } from "@/lib/youtube-process/compare";

const fmt = (seconds: number) => `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
const KINDS = ["제목", "썸네일 문구", "이미지 연출", "기타"];
const closed = feedbackClosed;
// 직원 요청 11/4: a thumbnail note can be for all of them at once ("all").
type ThumbTarget = YpSlot | "all";
const label = (item: YpFeedbackView) => item.target !== "video" ? `🖼 ${item.target === "all" ? "전체" : item.target}` : item.range ? `▷ ${fmt(item.range[0])}~${fmt(item.range[1])}` : `▷ ${fmt(item.t ?? 0)}`;

/** S6 최종 검토: the latest final with time-coded feedback, the thumbnails, and the 최종 검토 컨펌 (4-7). */
export function YoutubeFinalCheckScreen({ header }: { header: ReactNode }) {
  const page = useYpBundle();
  const control = useGate(page, "review");
  const [items, setItems] = useState<YpFeedbackView[]>([]);
  const [view, setView] = useState<"video" | "thumb">("video");
  const [size, setSize] = useState<"s" | "l">("s");
  const [hidePanel, setHidePanel] = useState(false);
  const [verSel, setVerSel] = useState<number | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [range, setRange] = useState<[number, number] | null>(null);
  const [thumbTarget, setThumbTarget] = useState<ThumbTarget>("A");
  const [kind, setKind] = useState("");
  const [sug, setSug] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [query, setQuery] = useState("");                       // N01
  const [filter, setFilter] = useState<FeedbackFilter>("all");   // N02
  const [tool, setTool] = useState<FeedbackMark["type"] | null>(null);  // N04·N05
  const [draftMarks, setDraftMarks] = useState<FeedbackMark[]>([]);
  const [files, setFiles] = useState<FeedbackFile[]>([]);        // N06
  const [uploading, setUploading] = useState(false);
  const [compareVer, setCompareVer] = useState<number | null>(null);  // N07
  const [offset, setOffset] = useState(0);
  const [srcB, setSrcB] = useState<string | null>(null);
  // 로건 QA 10/30: B follows A by the two versions' shared subtitle lines; without subtitles, by the 맞춤점 a person pins.
  const [align, setAlign] = useState<{ anchors: Anchor[]; changes: VersionChange[] } | null>(null);
  const [pins, setPins] = useState<Anchor[]>([]);
  const hold = useRef<number | null>(null);
  // 로건 QA 10/30 (흰 화면): until a video has its first picture the frame says it is loading, and #t=0.1 makes browsers draw that picture.
  const [drawn, setDrawn] = useState<Record<string, boolean>>({});
  const [safe, setSafe] = useState(false);
  const loadingCover = (url: string | null) => url && !drawn[url] ? <div className="yp-muted" role="status" style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: "var(--media-muted)", background: "var(--media-bg)", pointerEvents: "none" }}>영상을 불러오는 중이에요…</div> : null;
  const videoB = useRef<HTMLVideoElement>(null);
  const focusId = useSearchParams().get("feedback");             // N03: a notice opens its item
  const focused = useRef<string | null>(null);
  const [hover, setHover] = useState<number | null>(null);    // 직원 요청 11/4: the time under the pointer on the bar
  const [jump, setJump] = useState<string | null>(null);      // …and a typed time to go to
  const [rate, setRate] = useState(1);   // 재생 속도 (2026-10-28 직원 요청: 검토 시간을 줄이게 1 · 1.5 · 2배)
  const video = useRef<HTMLVideoElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const drag = useRef<number | null>(null);
  const project = page.bundle?.project;
  const finals = useMemo(() => page.bundle?.finals ?? [], [page.bundle?.finals]);
  const latest = finals.at(-1)?.v ?? 0;
  const ver = verSel ?? latest;
  const final = finals.find(item => item.v === ver) ?? null;
  // 유쓰 요청 공통 조건 4: a video the OS made after the 최종 검토 컨펌 is a candidate; the one that goes up is named in the version list.
  const okAt = project ? reviewOkAt(project.yp.gates.review) : null;
  const active = okAt ? uploadFinal(finals, okAt) : null;

  // Keyed on the client and the video id only: `page` is a new object every render, so depending on it refetched and re-rendered forever.
  const { client, fail } = page, projectId = project?.id;
  const loadFeedback = useCallback(async () => {
    if (!client || !projectId) return;
    try { setItems(await client.feedback(projectId)); } catch (reason) { fail(reason); }
  }, [client, fail, projectId]);
  useEffect(() => { void loadFeedback(); }, [loadFeedback]);
  // Someone else's ✓ 반영 or reply shows up without reopening the page: on return to the tab and every 30 s while it is visible.
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === "visible") void loadFeedback(); };
    const timer = window.setInterval(refresh, 30_000);
    window.addEventListener("focus", refresh);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, [loadFeedback]);
  // A new signed address restarts the download (and the playing spot), so it is asked for only when the shown final changes.
  const finalKey = final ? `${final.v}:${final.at}` : "";
  const shownFinal = useRef(final);
  shownFinal.current = final;
  useEffect(() => {
    let active = true;
    const current = shownFinal.current;
    if (!client || !projectId || !current) { setSrc(null); return; }
    client.finalUrl(projectId, current).then(url => { if (active) setSrc(url); }, () => { if (active) setSrc(null); });
    return () => { active = false; };
  }, [client, projectId, finalKey]);

  // N07: the second version's address, and B follows A (play, pause, time + offset).
  const finalB = compareVer !== null ? finals.find(item => item.v === compareVer) ?? null : null;
  const finalBKey = finalB ? `${finalB.v}:${finalB.at}` : "";
  const shownB = useRef(finalB);
  shownB.current = finalB;
  useEffect(() => {
    let active = true;
    const current = shownB.current;
    if (!client || !projectId || !current) { setSrcB(null); return; }
    client.finalUrl(projectId, current).then(url => { if (active) setSrcB(url); }, () => { if (active) setSrcB(null); });
    return () => { active = false; };
  }, [client, projectId, finalBKey]);
  useEffect(() => {
    let active = true;
    const a = shownFinal.current, b = shownB.current;
    setAlign(null); setPins([]);
    if (!client || !a || !b) return;
    void Promise.all([client.finalSrt(a), client.finalSrt(b)]).then(([srtA, srtB]) => {
      if (active && srtA && srtB) setAlign(alignVersions(srtCues(srtA), srtCues(srtB)));
    }, () => undefined);
    return () => { active = false; };
  }, [client, finalKey, finalBKey]);
  useEffect(() => {
    const b = videoB.current;
    if (!b || compareVer === null) return;
    // A 바뀐 곳 opened from the list shows each side's own start until it plays or A moves.
    if (playing) hold.current = null;
    else if (hold.current !== null && Math.abs(time - hold.current) < 0.05) return;
    const anchors = align?.anchors.length ? align.anchors : pins;
    const target = anchors.length ? mapTime(time, anchors, offset, b.duration) : compareTime(time, offset, b.duration);
    if (Math.abs(b.currentTime - target) > 0.3) b.currentTime = target;
    if (playing && b.paused) void b.play().catch(() => undefined);
    if (!playing && !b.paused) b.pause();
  }, [time, offset, playing, compareVer, align, pins]);
  useEffect(() => {
    if (!focusId || focused.current === focusId) return;
    const item = items.find(row => row.id === focusId);
    if (!item) return;
    focused.current = focusId;
    setOpen(item.id); setFilter("all"); setQuery("");
    if (item.target === "video") { setView("video"); if (item.ver !== latest) setVerSel(item.ver); } else { setView("thumb"); setThumbTarget(item.target as ThumbTarget); }
    if (closed(item)) setShowDone(true);
    window.setTimeout(() => document.getElementById(`fb-${item.id}`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 300);
  }, [focusId, items, latest]);

  const old = view === "video" && ver !== latest;
  // Open long-form items from earlier versions follow the latest one ('vN에서 넘어옴', 3차).
  const shown = items.filter(item => !(item.reaction && item.deleted)).filter(item => view === "video" ? item.target === "video" && (item.ver === ver || (ver === latest && item.ver < latest && !closed(item))) : item.target !== "video");
  const searching = Boolean(query.trim()) || filter !== "all";
  const matched = shown.filter(item => feedbackMatches(item, query, filter));
  const notices = shown.filter(feedbackNotice);
  const openItems = shown.filter(item => !closed(item) && !feedbackNotice(item));
  const doneItems = shown.filter(item => closed(item) && !feedbackNotice(item));
  // Marks on the frame: the ones being drawn, else those of the opened item while the player is at its time.
  const openedItem = items.find(item => item.id === open);
  const nearOpened = openedItem && openedItem.target === "video" && openedItem.ver === ver && Math.abs(time - (openedItem.t ?? openedItem.range?.[0] ?? 0)) < 1;
  const frameMarks = draftMarks.length || tool ? draftMarks : nearOpened ? openedItem.marks ?? [] : [];
  const openCount = (target: "video" | "thumb") => items.filter(item => (target === "video" ? item.target === "video" : item.target !== "video") && !closed(item) && !item.reaction && !feedbackNotice(item)).length;

  const seek = (seconds: number) => { if (video.current) { video.current.currentTime = seconds; setTime(seconds); } };
  // ← → move 1 s (Shift: 5 s) wherever the page is, unless someone is typing (유쓰 요청 2026-11-10: finding the spot to comment on).
  const nudge = (step: number) => { const el = video.current; if (el) seek(Math.max(0, Math.min(el.duration || Infinity, el.currentTime + step))); };
  const nudgeRef = useRef(nudge);
  nudgeRef.current = nudge;
  useEffect(() => {
    if (view !== "video") return;
    const onKey = (event: KeyboardEvent) => {
      const el = event.target as HTMLElement | null;
      if (event.altKey || event.ctrlKey || event.metaKey || el?.closest("input, textarea, select, [contenteditable='true']")) return;
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      nudgeRef.current((event.key === "ArrowLeft" ? -1 : 1) * (event.shiftKey ? 5 : 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [view]);
  // 전체화면 (2026-11-18 직원 요청): the player — picture and its controls — fills the screen on a computer or phone; Esc or the same button leaves.
  // An iPhone has no fullscreen for a page part, only for the video itself (its own player).
  const playerBox = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  useEffect(() => {
    const onChange = () => setFull(Boolean(document.fullscreenElement) && document.fullscreenElement === playerBox.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  // ④ 부품 번호 (「영상 편집 반복 방식 v0.1」, 대표 2026-12-08): the storyboard scene at the playhead and its style guide r5 number,
  // so a note names it (「12장면 S19 강조가 안 보임」) and the fixer reads that part. Longform render-PC versions only.
  const [marks, setMarks] = useState<SceneMark[]>([]);
  const [webShort, setWebShort] = useState(false); // a web short is fixed by its values, not by the 부품 panel
  const longform = project?.yp.topic.type !== "short";
  useEffect(() => {
    let active = true;
    const current = shownFinal.current;
    setMarks([]);
    if (!client || !projectId || !current || current.source !== "myin" || !duration || !longform) return;
    client.sceneMarks(projectId, current, duration).then(list => { if (active) setMarks(list); }, () => undefined);
    return () => { active = false; };
  }, [client, projectId, finalKey, duration, longform]);
  const here = marks.filter(mark => mark.start <= time + 0.05).at(-1);
  const sceneTag = here ? `${here.n}장면${here.part ? ` ${here.part}` : ""}` : "";
  const fullscreen = () => {
    if (document.fullscreenElement) { void document.exitFullscreen(); return; }
    const box = playerBox.current;
    if (box?.requestFullscreen) void box.requestFullscreen().catch(() => undefined);
    else (video.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null)?.webkitEnterFullscreen?.();
  };
  const goTo = () => { const seconds = jump === null ? null : parseClock(jump); if (seconds !== null) { video.current?.pause(); seek(Math.min(seconds, duration || seconds)); } setJump(null); };
  const toggle = () => { const el = video.current; if (!el || tool) return; if (el.paused) { void el.play(); setRange(null); setDraftMarks([]); } else el.pause(); };
  const at = (clientX: number) => { const rect = bar.current!.getBoundingClientRect(); return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)) * (duration || 0); };
  // Ctrl+Enter skips the disabled button, and a Korean IME fires Enter twice: one save at a time, guarded synchronously (busy only lands next render).
  const sending = useRef(false);
  const add = async (reaction = false) => {
    if (sending.current || !page.client || !project || (!reaction && !text.trim())) return;
    sending.current = true; setBusy(true); page.setError("");
    try {
      const item = await page.client.addFeedback(project.id, view === "video"
        ? { target: "video", ver, t: range ? null : Math.round(time * 10) / 10, range: range ? [Math.round(range[0]), Math.round(range[1])] : null, text: text.trim(), reaction, marks: draftMarks, files }
        : { target: thumbTarget, ver: 1, text: text.trim(), kind, sug: sug.trim(), reaction, files });
      setItems(list => [...list, item]); setText(""); setSug(""); setRange(null); setDraftMarks([]); setTool(null); setFiles([]);
    } catch (reason) { page.fail(reason); } finally { sending.current = false; setBusy(false); }
  };
  const attach = async (picked: FileList | null) => {
    if (!picked?.length || !page.client || !project) return;
    setUploading(true); page.setError("");
    try {
      for (const file of [...picked].slice(0, FEEDBACK_FILES_PER_ITEM - files.length)) { const saved = await page.client.feedbackUpload(project.id, file); setFiles(list => [...list, saved]); }
    } catch (reason) { page.fail(reason); } finally { setUploading(false); }
  };
  const openFile = async (path: string) => {
    if (!page.client || !project) return;
    try { const url = await page.client.feedbackFileUrl(project.id, path); if (url) window.open(url, "_blank", "noopener"); } catch (reason) { page.fail(reason); }
  };
  /** Resolves to an error message (shown under that item, the draft kept) or "" when saved. A 409 reloads the list. */
  const act = async (item: YpFeedbackView, action: FeedbackAction, value = "", replyId?: string): Promise<string> => {
    if (!page.client || !project) return "화면을 다시 불러와 주세요.";
    try { const next = await page.client.actFeedback(project.id, item.id, item.version, action, value, replyId); setItems(list => list.map(row => row.id === next.id ? next : row)); return ""; }
    catch (reason) {
      if (reason instanceof ApiRequestError && reason.status === 409) { void loadFeedback(); return `${reason.message} 최신 내용으로 다시 불러왔어요. 한 번 더 눌러 주세요.`; }
      return reason instanceof Error ? reason.message : "저장하지 못했어요. 다시 눌러 주세요.";
    }
  };
  const exportList = () => {
    const rows = items.filter(item => item.target === "video" && item.ver === ver && !item.reaction).sort((a, b) => (a.t ?? a.range?.[0] ?? 0) - (b.t ?? b.range?.[0] ?? 0));
    const csv = ["시간,종류,내용,누가,상태", ...rows.map(item => [label(item).replace("▷ ", ""), FEEDBACK_KIND_LABEL[feedbackKind(item.text)], `"${item.text.replace(/"/g, '""')}"`, item.who, item.status === "done" ? "반영" : item.status === "declined" ? "반영 안 함" : "남음"].join(","))].join("\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([`﻿${csv}`], { type: "text/csv" })); link.download = `feedback_v${ver}.csv`; link.click();
  };

  const unresolved = openCount("video") + openCount("thumb");
  // A 카드뉴스 is checked card by card, not watched (설계서 2026-10-30).
  if (project?.yp.topic.type === "card") return <CardReviewScreen page={page} header={header} />;
  const action = page.bundle ? gateAction(page, "review", 4, control, finals.length ? "" : project?.yp.topic.type === "short" ? "최종본을 만들거나 올려 주세요" : "최종본을 올려 주세요") : null;
  const stamp = view === "video" ? (range ? `▷ ${fmt(range[0])}~${fmt(range[1])}` : `▷ ${fmt(time)}`) : `🖼 ${thumbTarget === "all" ? "전체" : thumbTarget}`;
  const confirmed = page.bundle?.stages.plan.data.confirmed;
  const plan = { confirmed };
  const make = page.bundle?.stages.make.data;
  // A 숏폼 is a vertical video with no YouTube thumbnails.
  const short = project?.yp.topic.type === "short";

  return <YpFrame page={page} view={4} action={action} header={header} title="최종 검토" sub={gateSub(project, "review", "끝까지 보고, 고칠 곳은 그 시간에 남겨요.", short ? "최종 검토가 끝났어요. 내보내기로 넘어가요." : "최종 검토가 끝났어요. 업로드로 넘어가요.")}
    todo={project?.yp.stage === "review" && project.yp.gates.review.state !== "wait" ? [{ label: "최종본", done: finals.length > 0 }, ...(unresolved ? [{ label: `남은 피드백 ${unresolved}개 (그래도 요청 가능)`, done: false }] : [])] : undefined}>
    {page.bundle && project && make ? ["topic", "draft", "outline", "make"].includes(project.yp.stage) ? <LockedStep page={page} name="최종 검토" /> : <>
      <GateBanner page={page} gate="review" okExtra={project.yp.stage === "upload" ? <> · <Link className="yp-lnk" href={stepHref(5, project.id)}>{short ? "내보내기로" : "업로드로"} →</Link></> : null} />
      <ReplyForm control={control} />
      <Subject page={page} />
      <DirectionCard page={page} />
      {short ? null : <ReviewersBar page={page} />}
      <div className="yp-rvbar"><span style={{ flex: 1 }} />
        <button type="button" className="yp-btn yp-sm yp-pc-only" onClick={() => setHidePanel(value => !value)}>{hidePanel ? "피드백 보이기" : "피드백 숨기기"}</button>
        <div className="yp-seg2 yp-sm yp-pc-only" role="group" aria-label="플레이어 크기"><button type="button" className={size === "s" ? "yp-on" : ""} onClick={() => setSize("s")}>작게</button><button type="button" className={size === "l" ? "yp-on" : ""} onClick={() => setSize("l")}>크게</button></div></div>
      <div className={`yp-rv yp-sz-${size}${hidePanel ? " yp-nop" : ""}`}><div>
        <div className="yp-player" ref={playerBox}>
          {short ? null : <div className="yp-vtabs"><button type="button" className={view === "video" ? "yp-on" : ""} onClick={() => setView("video")}>영상</button><button type="button" className={view === "thumb" ? "yp-on" : ""} onClick={() => setView("thumb")}>썸네일</button></div>}
          {view === "video" ? <>
            <div className={`yp-stage${compareVer !== null ? " yp-compare" : ""}`}>
            <div className={`yp-frame${short ? " yp-vert" : ""}`} onClick={toggle} role="button" tabIndex={0} aria-label={playing ? "멈추고 쓰기" : "재생"} onKeyDown={event => { if (event.key === " " || event.key.toLowerCase() === "f") { event.preventDefault(); toggle(); } }}>
              {src ? <video ref={video} src={`${src}#t=0.1`} preload="metadata" style={{ width: "100%", height: "100%", display: "block" }} onLoadedData={() => setDrawn(map => ({ ...map, [src]: true }))} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
                onTimeUpdate={event => setTime(event.currentTarget.currentTime)} onLoadedMetadata={event => { setDuration(event.currentTarget.duration); event.currentTarget.playbackRate = rate; }} />
                : <div className="yp-muted" style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: "var(--media-muted)" }}>{final ? "영상을 불러오는 중이에요…" : "아직 최종본이 없어요"}</div>}
              {loadingCover(src)}
              <span className={`yp-badge${playing ? "" : " yp-pz"}`}>{compareVer !== null ? `A · v${ver} · ` : ""}{playing ? "재생 중" : `멈춤 · ${fmt(time)}`}{sceneTag ? ` · ${sceneTag}` : ""}{old ? ` · v${ver} 이전 버전` : ""}</span>
              <MarksLayer marks={frameMarks} tool={tool} onAdd={mark => setDraftMarks(list => [...list, mark].slice(0, 20))} />
              {/* 로건 QA 10/30: a 9:16 video meets the Reels · Shorts buttons and caption — the shaded parts may be covered after posting. */}
              {short && safe ? <><span className="yp-safe yp-safe-top">위 14% · 가릴 수 있어요</span><span className="yp-safe yp-safe-bottom">아래 35% · 설명 · 버튼에 가릴 수 있어요</span></> : null}
            </div>
            {short ? <button type="button" className="yp-btn yp-sm" style={{ marginTop: 6 }} aria-pressed={safe} onClick={() => setSafe(value => !value)}>{safe ? "세이프존 숨기기" : "세이프존 보기 (릴스 · 쇼츠)"}</button> : null}
            {compareVer !== null ? <div className="yp-cside"><span className="yp-clabel">B · v{compareVer}{offset ? ` · ${offset > 0 ? "+" : ""}${offset}초` : ""}</span>
              {loadingCover(srcB)}
              {srcB ? <video ref={videoB} src={`${srcB}#t=0.1`} preload="metadata" muted onLoadedData={() => setDrawn(map => ({ ...map, [srcB]: true }))} onLoadedMetadata={event => { event.currentTarget.playbackRate = rate; event.currentTarget.currentTime = compareTime(time, offset, event.currentTarget.duration); }} />
                : <div className="yp-muted" style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: "var(--media-muted)" }}>영상을 불러오는 중이에요…</div>}</div> : null}
            </div>
            <div className="yp-ctrl"><button type="button" className="yp-cb" aria-label="5초 뒤로" title="5초 뒤로 (Shift+←, ← 1초)" onClick={() => nudge(-5)}>−5</button>
              <button type="button" className="yp-cb" aria-label={playing ? "멈춤" : "재생"} onClick={toggle}>{playing ? <Pause size={16} /> : <Play size={16} />}</button>
              <button type="button" className="yp-cb" aria-label="5초 앞으로" title="5초 앞으로 (Shift+→, → 1초)" onClick={() => nudge(5)}>+5</button>
              <div className="yp-pb" ref={bar} role="slider" aria-label="재생 위치" aria-valuemin={0} aria-valuemax={Math.round(duration)} aria-valuenow={Math.round(time)} tabIndex={0}
                onMouseMove={event => { if (duration) setHover(at(event.clientX)); }} onMouseLeave={() => setHover(null)}
                onMouseDown={event => { drag.current = at(event.clientX); }}
                onMouseUp={event => { if (drag.current === null || !duration) return; const end = at(event.clientX); const start = drag.current; drag.current = null;
                  if (Math.abs(end - start) > duration / 100) { video.current?.pause(); setRange([Math.min(start, end), Math.max(start, end)]); seek(Math.min(start, end)); } else { setRange(null); seek(end); } }}>
                <span className="yp-track" /><span className="yp-fill" style={{ width: `${duration ? time / duration * 100 : 0}%` }} />
                {duration ? items.filter(item => item.target === "video" && item.ver === ver && !closed(item) && !item.reaction).map(item => item.range
                  ? <span key={item.id} className="yp-rg" style={{ left: `${item.range[0] / duration * 100}%`, width: `${(item.range[1] - item.range[0]) / duration * 100}%` }} />
                  : <span key={item.id} className="yp-mk" style={{ left: `${(item.t ?? 0) / duration * 100}%` }} />) : null}
                {range && duration ? <span className="yp-rg yp-sel" style={{ left: `${range[0] / duration * 100}%`, width: `${(range[1] - range[0]) / duration * 100}%` }} /> : null}
                <span className="yp-knob" style={{ left: `${duration ? time / duration * 100 : 0}%` }} />
                {hover !== null && duration ? <span className="yp-hovt" style={{ left: `${hover / duration * 100}%` }}>{fmt(hover)}</span> : null}</div>
              {jump !== null ? <input className="yp-in yp-tm-in" autoFocus value={jump} onFocus={event => event.currentTarget.select()} onChange={event => setJump(event.target.value)} onBlur={goTo} aria-label="갈 시각 (예: 3:20)" placeholder="3:20"
                  onKeyDown={event => { if (event.key === "Enter") goTo(); if (event.key === "Escape") setJump(null); }} />
                : <button type="button" className="yp-tm yp-tm-btn" title="눌러서 갈 시각을 써요 (예: 3:20)" onClick={() => setJump(fmt(time))}>{fmt(time)} / {fmt(duration)}</button>}
              <button type="button" className="yp-cb yp-fs" aria-label={full ? "전체화면 나가기" : "전체화면"} title={full ? "전체화면 나가기 (Esc)" : "전체화면"} onClick={fullscreen}>{full ? <Minimize size={16} /> : <Maximize size={16} />}</button></div>
            <div className="yp-ctrl2"><label className="yp-vsel">버전 <select value={ver} onChange={event => { setVerSel(Number(event.target.value)); setRange(null); setTime(0); }} aria-label="영상 버전">
              {[...finals].reverse().map(item => <option key={item.v} value={item.v}>v{item.v}{item.v === latest ? " (최신)" : ""} · {item.source === "myin" || item.source === "short" ? item.quick ? "빠른 미리보기 540p" : "자동 제작" : item.name}{item.v === active?.v ? " · 올라갈 영상" : item.source !== "upload" && okAt && item.at > okAt ? " · 컨펌 뒤 후보" : ""}</option>)}</select></label>
              <label className="yp-vsel">속도 <select value={rate} onChange={event => { const value = Number(event.target.value); setRate(value); if (video.current) video.current.playbackRate = value; if (videoB.current) videoB.current.playbackRate = value; }} aria-label="재생 속도">
                {[1, 1.5, 2].map(value => <option key={value} value={value}>{value}배</option>)}</select></label>
              {finals.length > 1 ? compareVer === null
                ? <button type="button" className="yp-cb" onClick={() => setCompareVer(finals.filter(item => item.v !== ver).at(-1)?.v ?? null)}><Columns2 size={14} /> 버전 비교</button>
                : <><label className="yp-vsel">B <select value={compareVer} onChange={event => setCompareVer(Number(event.target.value))} aria-label="비교할 버전">
                    {[...finals].reverse().filter(item => item.v !== ver).map(item => <option key={item.v} value={item.v}>v{item.v}</option>)}</select></label>
                  {align?.anchors.length ? <span className="yp-vsel" title="두 버전 자막에서 같은 문장끼리 맞춰, 구간마다 B를 따로 맞춰요">B 자동 맞춤 · 같은 문장 {align.anchors.length}개</span> : null}
                  <label className="yp-vsel" title="B를 몇 초 더 앞뒤로 밀어요">{align?.anchors.length ? "B 더 밀기" : "B 시간 보정"} <input className="yp-in" type="number" step={0.5} value={offset} onChange={event => setOffset(Number(event.target.value) || 0)} style={{ width: 64 }} aria-label="B 시간 보정(초)" />초</label>
                  {!align?.anchors.length ? <button type="button" className="yp-cb" title="A와 B가 같은 장면에 있을 때 누르면, 그 지점을 기준으로 앞뒤를 따로 맞춰요"
                    onClick={() => { const b = videoB.current; if (b) { setPins(list => [...list.filter(([at]) => Math.abs(at - time) > 0.5), [time, b.currentTime]]); setOffset(0); } }}>여기를 맞춤점으로{pins.length ? ` (${pins.length})` : ""}</button> : null}
                  {pins.length && !align?.anchors.length ? <button type="button" className="yp-cb" onClick={() => setPins([])}>맞춤점 지우기</button> : null}
                  <button type="button" className="yp-cb" onClick={() => { setCompareVer(null); setOffset(0); }}>비교 끄기</button></> : null}
              <span style={{ flex: 1 }} />
              {project.yp.stage === "review" ? <Link className="yp-cb" href={`/content/make?project=${encodeURIComponent(project.id)}`}><Upload size={14} /> 제작에서 새 버전 올리기</Link> : null}
              <button type="button" className="yp-cb" onClick={exportList}><Download size={14} /> 편집용 목록 내려받기</button></div>
            {/* 로건 QA 10/30: what changed between the versions, found from their subtitles instead of watching both through. */}
            {compareVer !== null && align?.changes.length ? <details className="yp-changes" open><summary>바뀐 곳 {align.changes.length}개 <span className="yp-muted">(자막 기준 · 누르면 두 영상이 그 자리로 가요)</span></summary>
              <ul>{align.changes.map(change => <li key={`${change.a[0]}-${change.b[0]}`}><button type="button" className="yp-lnk" onClick={() => {
                video.current?.pause(); videoB.current?.pause(); hold.current = change.a[0]; seek(change.a[0]); if (videoB.current) videoB.current.currentTime = change.b[0];
              }}>A {fmt(change.a[0])} · B {fmt(change.b[0])}</button> <span>{change.bText ? `B 「${change.bText.slice(0, 60)}${change.bText.length > 60 ? "…" : ""}」` : ""}{change.aText ? `${change.bText ? " · " : ""}A에만 「${change.aText.slice(0, 40)}${change.aText.length > 40 ? "…" : ""}」` : ""}</span></li>)}</ul></details> : null}
            {/* 숏폼 고치기: a web short's format values fixed in words (the panel shows nothing for any other video). */}
            {final?.source === "myin" && final.runId && !page.demo ? <WebShortThemeFix runId={final.runId} token={page.accessToken} stamp={final.at} onWeb={setWebShort} /> : null}
            {/* 장면 클립 바꾸기 (대표 2026-12-14): one scene of a finished B-roll video gets another clip (shows nothing for any other video). */}
            {final?.source === "myin" && final.runId && !page.demo ? <BrollClipSwap runId={final.runId} token={page.accessToken} video={video} probe stamp={final.at} /> : null}
            {/* 고치기 (채널 스타일 보드 1단계): scene strip + 말로 고치기, saved as an ordinary note so the editing AI takes it. */}
            {marks.length && !(webShort && final?.source === "myin") && project && (project.yp.stage === "review" || project.yp.stage === "upload") ? <StyleFixPanel projectId={project.id} marks={marks} duration={duration} time={time}
              onSeek={seconds => { video.current?.pause(); seek(seconds); }}
              onNote={async (note, t) => {
                if (!page.client) return false;
                try { const item = await page.client.addFeedback(project.id, { target: "video", ver, t, range: null, text: note, reaction: false, marks: [], files: [] }); setItems(list => [...list, item]); return true; }
                catch (reason) { page.fail(reason); return false; }
              }} /> : null}
          </> : <div className="yp-tview2" style={{ padding: 12, display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))" }}>
            <div className="yp-yt-pick yp-yt-pick-row"><YtLookPicker /></div>
            {SLOTS.filter(slot => confirmed?.[slot]).map(slot => <button key={slot} type="button" className={`yp-abc${thumbTarget === slot || thumbTarget === "all" ? " yp-on" : ""}`} style={{ textAlign: "left" }} onClick={() => setThumbTarget(slot)}>
              <div className="yp-abc-h"><span className={`yp-ltag${slot === "C" ? " yp-c" : ""}`}>{slot}</span>{finalPair(plan, make, slot)?.changed ? <span className="yp-tag yp-warn">컨펌본과 다름</span> : null}</div>
              <YtCard page={page} thumb={finalPair(plan, make, slot)?.thumb} path={make.thumbs[slot]?.path} title={finalPair(plan, make, slot)?.title ?? ""} /></button>)}</div>}
        </div>
        <p className="yp-hint">{view === "video" ? "영상을 누르면 멈추고 그 시간에 써요. 재생 바를 끌면 구간을 골라요. ← →로 1초씩, Shift를 누르고 5초씩 옮기고, 시각을 누르면 그 시각으로 바로 가요." : "썸네일을 누르면 그 썸네일에 남겨요. 「전체」를 고르면 모든 썸네일에 한 번에 남겨요."}</p>
      </div>
      <aside className="yp-fbp"><div className="yp-fbp-h"><b>남은 피드백{short ? "" : view === "video" ? " · 영상" : " · 썸네일"} {openCount(view === "video" ? "video" : "thumb")}</b><span className="yp-muted" style={{ fontSize: 13 }}>{view === "video" ? `v${ver} · 러닝타임 순서` : "A → B → C"}</span></div>
        {short ? null : <div className="yp-ftabs yp-two"><button type="button" className={view === "video" ? "yp-on" : ""} onClick={() => setView("video")}>영상 <b>{openCount("video")}</b></button><button type="button" className={view === "thumb" ? "yp-on" : ""} onClick={() => setView("thumb")}>썸네일 <b>{openCount("thumb")}</b></button></div>}
        <div className="yp-fbsearch"><div className="yp-fbsearch-field"><Search size={14} aria-hidden="true" /><input className="yp-in" value={query} onChange={event => setQuery(event.target.value)} placeholder="피드백·답글·쓴 사람 찾기" aria-label="피드백 찾기" /></div>
          <div className="yp-seg2 yp-sm" role="group" aria-label="상태">{(Object.keys(FEEDBACK_FILTER_LABEL) as FeedbackFilter[]).map(key => <button key={key} type="button" className={filter === key ? "yp-on" : ""} aria-pressed={filter === key} onClick={() => setFilter(key)}>{FEEDBACK_FILTER_LABEL[key]}</button>)}</div></div>
        {view === "video" && !short && !page.demo && project ? <VoiceFeedbackBox projectId={project.id} final={finals.find(item => item.v === ver)} items={items} token={page.accessToken} onSeek={seek} /> : null}
        {view === "video" && !searching ? <FixedCheck items={items} ver={ver} finals={finals} finalSrt={page.client?.finalSrt} duration={duration}
          onSeek={seconds => { video.current?.pause(); seek(seconds); }}
          onCompare={(oldVer, at) => { video.current?.pause(); setCompareVer(oldVer); setOffset(0); seek(at); }}
          act={(item, action) => act(item, action)} /> : null}
        {view === "video" && !searching ? <FeedbackTodo items={openItems} total={items.length} ver={ver} onPick={item => {
          setOpen(item.id); seek(item.t ?? item.range?.[0] ?? 0); window.setTimeout(() => document.getElementById(`fb-${item.id}`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 50);
        }} /> : null}
        {searching ? <div className="yp-fbl">{matched.length ? matched.map(item => <FeedbackItem key={item.id} item={item} open={open === item.id} latest={latest} onOpen={() => setOpen(open === item.id ? null : item.id)}
            onSeek={() => { if (item.target === "video") { setView("video"); seek(item.t ?? item.range?.[0] ?? 0); } else setThumbTarget(item.target as ThumbTarget); }} onAct={(action, value, replyId) => act(item, action, value, replyId)} onOpenFile={openFile} />)
          : <p className="yp-muted" style={{ padding: 8 }}>맞는 피드백이 없어요</p>}</div> :
        <div className="yp-fbl">{openItems.length ? openItems.map(item => <FeedbackItem key={item.id} item={item} open={open === item.id} latest={latest} onOpen={() => setOpen(open === item.id ? null : item.id)}
            onSeek={() => { if (item.target === "video") { setView("video"); seek(item.t ?? item.range?.[0] ?? 0); } else setThumbTarget(item.target as ThumbTarget); }} onAct={(action, value, replyId) => act(item, action, value, replyId)} onOpenFile={openFile} />)
          : <p className="yp-muted" style={{ padding: 8 }}>남은 피드백이 없어요</p>}
          {doneItems.length ? <><button type="button" className="yp-solvedbar" onClick={() => setShowDone(value => !value)}>반영됨 {doneItems.length}개 {showDone ? "▾" : "▸"}</button>
            {showDone ? doneItems.map(item => <FeedbackItem key={item.id} item={item} open={open === item.id} latest={latest} onOpen={() => setOpen(open === item.id ? null : item.id)} onSeek={() => seek(item.t ?? 0)} onAct={(action, value, replyId) => act(item, action, value, replyId)} onOpenFile={openFile} />) : null}</> : null}
          {notices.length ? <details className="yp-notices"><summary>진행 알림 {notices.length}개 <span className="yp-muted">(피드백 수에 세지 않아요)</span></summary>
            {notices.map(item => <FeedbackItem key={item.id} item={item} open={open === item.id} latest={latest} onOpen={() => setOpen(open === item.id ? null : item.id)} onSeek={() => seek(item.t ?? 0)} onAct={(action, value, replyId) => act(item, action, value, replyId)} onOpenFile={openFile} />)}</details> : null}</div>}
        {project.yp.stage === "review" || project.yp.stage === "upload" ? <div className="yp-comp">
            {old ? <p className="yp-muted" style={{ margin: "0 0 6px", fontSize: 13 }}>이전 버전 v{ver}에 남겨요. <button type="button" className="yp-lnk" onClick={() => setVerSel(null)}>최신 v{latest} 보기</button></p> : null}
            <div className="yp-comp-h">{view === "video" && playing ? <span className="yp-muted">재생 중. 영상을 누르면 멈추고 시간이 붙어요</span> : <>지금 쓰기 <span className="yp-at">{stamp}</span>{view === "video" && sceneTag ? <button type="button" className="yp-lnk" title="의견 앞에 장면 번호와 r5 부품 번호를 넣어요" onClick={() => setText(value => value.startsWith(sceneTag) ? value : `${sceneTag} ${value}`)}>{sceneTag} 넣기</button> : null}</>}<span style={{ flex: 1 }} />
              {view === "thumb" ? <div className="yp-kseg" role="group" aria-label="어느 썸네일">{(["all", ...SLOTS.filter(slot => confirmed?.[slot])] as ThumbTarget[]).map(slot => <button key={slot} type="button" className={thumbTarget === slot ? "yp-on" : ""} onClick={() => setThumbTarget(slot)}>{slot === "all" ? "전체" : slot}</button>)}</div> : null}</div>
            {view === "thumb" ? <><div className="yp-chips" style={{ marginBottom: 6 }}>{KINDS.map(item => <button key={item} type="button" className={`yp-chip${kind === item ? " yp-on" : ""}`} onClick={() => setKind(kind === item ? "" : item)}>{item}</button>)}<span className="yp-muted" style={{ fontSize: 13, alignSelf: "center" }}>안 골라도 돼요</span></div>
              {kind === "제목" || kind === "썸네일 문구" ? <input className="yp-in" style={{ marginBottom: 6 }} value={sug} onChange={event => setSug(event.target.value)} placeholder={kind === "제목" ? "바꿀 제목을 직접 써요" : "바꿀 큰 글자를 직접 써요"} aria-label="직접 제안" /> : null}</> : null}
            {view === "video" ? <div className="yp-tools" role="group" aria-label="화면에 표시하기">
              {([["pin", MapPin, "핀"], ["arrow", ArrowUpRight, "화살표"], ["rect", Square, "사각형"], ["free", Waypoints, "자유"]] as const).map(([key, Icon, name]) =>
                <button key={key} type="button" className={`yp-btn yp-sm${tool === key ? " yp-pri" : ""}`} aria-pressed={tool === key} onClick={() => { video.current?.pause(); setTool(tool === key ? null : key); }}><Icon size={14} aria-hidden="true" /> {name}</button>)}
              {draftMarks.length ? <button type="button" className="yp-btn yp-sm" onClick={() => setDraftMarks([])}><Eraser size={14} aria-hidden="true" /> 지우기 {draftMarks.length}</button> : null}
              {tool ? <span className="yp-muted" style={{ fontSize: 13 }}>멈춘 화면 위에 {tool === "pin" ? "눌러서 핀을 꽂아요" : "끌어서 그려요"}</span> : null}</div> : null}
            <textarea className="yp-in" data-yp-free value={text} onChange={event => setText(event.target.value)} placeholder="빈칸에 그냥 쓰면 돼요 · @이름으로 부르면 알림이 가요" aria-label="피드백" onKeyDown={event => { if ((event.ctrlKey || event.metaKey) && event.key === "Enter") void add(); }} />
            {files.length ? <div className="yp-files">{files.map(file => <span key={file.path} className="yp-chip">{file.name} <button type="button" className="yp-lnk" aria-label={`${file.name} 빼기`} onClick={() => setFiles(list => list.filter(row => row.path !== file.path))}>×</button></span>)}</div> : null}
            <div className="yp-comp-f"><button type="button" className="yp-btn yp-sm" title="좋아요만 남기기" aria-label="좋아요" disabled={busy} onClick={() => void add(true)}><ThumbsUp size={14} /></button>
              <label className={`yp-btn yp-sm${uploading || files.length >= FEEDBACK_FILES_PER_ITEM ? " yp-dis" : ""}`} title="참고 이미지·PDF 붙이기 (5개, 10MB까지)"><Paperclip size={14} aria-hidden="true" /> {uploading ? "올리는 중…" : "첨부"}
                <input type="file" hidden multiple accept="image/jpeg,image/png,image/webp,image/gif,application/pdf" disabled={uploading || files.length >= FEEDBACK_FILES_PER_ITEM} onChange={event => { void attach(event.target.files); event.target.value = ""; }} /></label><span className="yp-sp" />
              <span className="yp-muted" style={{ fontSize: 13 }}>Ctrl+Enter</span><button type="button" className="yp-btn yp-pri" disabled={busy || !text.trim()} onClick={() => void add()}>남기기</button></div>
          </div> : null}
      </aside></div>
    </> : null}
  </YpFrame>;
}

function FeedbackItem({ item, open, latest, onOpen, onSeek, onAct, onOpenFile }: { item: YpFeedbackView; open: boolean; latest: number; onOpen: () => void; onSeek: () => void;
  onAct: (action: FeedbackAction, value?: string, replyId?: string) => Promise<string>; onOpenFile: (path: string) => void }) {
  const { profile } = useSession();
  const me = profile?.id ?? "";
  // One draft per item and per open box; it stays until the save succeeds (개발 요청 8cb3c12e R02).
  const [mode, setMode] = useState<null | { kind: "reply" | "decline" | "edit" | "reply_edit"; replyId?: string }>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const done = closed(item);
  const mine = item.whoId === me;
  const pending = useRef(false);
  const run = async (action: FeedbackAction, value = "", replyId?: string) => {
    if (pending.current) return false;
    pending.current = true; setSaving(true); setError("");
    const message = await onAct(action, value, replyId);
    pending.current = false; setSaving(false);
    if (message) { setError(message); return false; }
    return true;
  };
  const submit = async () => {
    if (!mode || !draft.trim()) return;
    if (await run(mode.kind, draft.trim(), mode.replyId)) { setMode(null); setDraft(""); }
  };
  const begin = (kind: "reply" | "decline" | "edit" | "reply_edit", text = "", replyId?: string) => { setMode({ kind, replyId }); setDraft(text); setError(""); };
  const when = (at?: string) => at ? new Date(at).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
  return <div id={`fb-${item.id}`} className={`yp-fi${done ? " yp-done" : ""}${open ? " yp-open" : ""}`}>
    <div className="yp-f1">{item.reaction ? <span className="yp-tag">👍</span> : <input type="checkbox" checked={item.status === "done"} disabled={item.status === "declined" || item.deleted} title="반영" aria-label="반영" onChange={event => void run(event.target.checked ? "resolve" : "reopen")} />}
      <button type="button" className="yp-lnk yp-tlink" onClick={onSeek}>{label(item)}</button><span className={`yp-tx${item.deleted ? " yp-muted" : ""}`} onClick={onOpen}>{item.deleted ? "삭제된 댓글입니다" : item.text || (item.reaction ? "좋아요" : "")}</span><span className="yp-who">{personName(item.who)}</span>
      {item.status === "declined" ? <span className="yp-tag">반영 안 함</span> : item.status === "done" ? <span className={`yp-tag${item.confirmedBy ? " yp-ok" : ""}`}>{item.confirmedBy ? "확인 완료" : "반영됨"}</span> : item.target === "video" && item.ver < latest && !done ? <span className="yp-tag yp-warn">v{item.ver}에서</span> : null}
      {item.edit ? <span className={`yp-tag${item.edit.state === "failed" || item.edit.state === "cannot" ? " yp-warn" : ""}`} title={item.edit.note}>{EDIT_STATE[item.edit.state]}{item.edit.note ? ` · ${item.edit.note}` : ""}</span> : null}
      {/* 직원 요청 11/4: a 👍 pressed by mistake can be taken back (it then leaves the list). */}
      {item.reaction && mine && !item.deleted ? <button type="button" className="yp-lnk yp-mini" disabled={saving} onClick={() => void run("delete")}>👍 취소</button> : null}
      {item.replies.length ? <span className="yp-muted yp-mini">답글 {item.replies.filter(row => !row.deleted).length}</span> : null}
      {item.marks?.length ? <span className="yp-muted yp-mini" title="펼치고 시간을 누르면 화면에 보여요">표시 {item.marks.length}</span> : null}
      {item.files?.length ? <span className="yp-muted yp-mini"><Paperclip size={11} aria-hidden="true" /> {item.files.length}</span> : null}
      <button type="button" className="yp-ib" style={{ width: 24, height: 24 }} aria-label="펼치기" onClick={onOpen}>{open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}</button></div>
    {open ? <div className="yp-more2"><div className="yp-muted" style={{ fontSize: 13 }}>{new Date(item.at).toLocaleString("ko-KR")}{item.editedAt ? " · 고침" : ""}{item.kind ? ` · ${item.kind}` : ""}{item.target === "video" && item.ver < latest ? ` · v${item.ver}에서 넘어옴` : ""}{item.declinedWhy ? ` · 반영 안 함: ${item.declinedWhy}` : ""}</div>
      {item.status === "done" ? <p className="yp-fi-sug" role="status">반영됨{item.doneBy ? ` · ${personName(item.doneBy)}` : ""}{item.doneAt ? ` · ${when(item.doneAt)}` : ""}{item.fixedIn ? ` · v${item.fixedIn}` : ""}
        {item.confirmedBy ? <> · <b>요청자 확인 완료</b> ({personName(item.confirmedBy)} · {when(item.confirmedAt)})</> : " · 요청자 확인 전"}
        {(mine || profile?.role === "admin") && !item.deleted ? <> {item.confirmedBy
          ? <button type="button" className="yp-lnk" disabled={saving} onClick={() => void run("unconfirm")}>확인 되돌리기</button>
          : <button type="button" className="yp-btn yp-sm yp-pri" disabled={saving} onClick={() => void run("confirm")}>반영 확인</button>}</> : null}</p> : null}
      {item.files?.length && !item.deleted ? <div className="yp-files">{item.files.map(file => <button key={file.path} type="button" className="yp-chip" onClick={() => onOpenFile(file.path)}><Paperclip size={11} aria-hidden="true" /> {file.name}</button>)}</div> : null}
      {item.marks?.length && !item.deleted ? <p className="yp-muted" style={{ fontSize: 13, margin: "4px 0" }}>화면 표시 {item.marks.length}개 · <button type="button" className="yp-lnk" onClick={onSeek}>{label(item)}로 가서 보기</button></p> : null}
      {item.sug && !item.deleted ? <p className="yp-fi-sug">바꿀 {item.kind === "제목" ? "제목" : "글자"}: <b>{item.sug}</b></p> : null}
      {item.replies.map(row => <div key={row.id} className="yp-rep"><b>{personName(row.by)}</b> {row.deleted ? <span className="yp-muted">삭제된 댓글입니다</span> : <span style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{row.text}</span>}
        <span className="yp-muted" style={{ fontSize: 12 }}> · {when(row.at)}{row.editedAt ? " · 고침" : ""}</span>
        {row.byId === me && !row.deleted ? <> <button type="button" className="yp-lnk" onClick={() => begin("reply_edit", row.text, row.id)}>수정</button> <button type="button" className="yp-lnk" disabled={saving} onClick={() => { if (window.confirm("이 답글을 지울까요?")) void run("reply_delete", "", row.id); }}>삭제</button></> : null}</div>)}
      {mode ? <div className="yp-repin"><textarea className="yp-in" data-yp-free rows={2} value={draft} onChange={event => setDraft(event.target.value)} autoFocus
          onKeyDown={event => { if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) void submit(); }}
          placeholder={mode.kind === "decline" ? "반영하지 않는 이유 (필수)" : mode.kind === "reply" ? "답글" : "고칠 내용"} aria-label={mode.kind === "decline" ? "반영 안 함 이유" : mode.kind === "reply" ? "답글" : "고칠 내용"} />
        <button type="button" className="yp-btn yp-sm yp-pri" disabled={saving || !draft.trim()} onClick={() => void submit()}>{saving ? "저장 중…" : mode.kind === "edit" || mode.kind === "reply_edit" ? "고치기" : "남기기"}</button>
        <button type="button" className="yp-btn yp-sm" disabled={saving} onClick={() => { setMode(null); setError(""); }}>취소</button></div> : null}
      {error ? <p className="yp-errline" role="alert">{error}</p> : null}
      {!item.reaction && !mode ? <div className="yp-fi-a">
        <button type="button" className="yp-btn yp-sm" onClick={() => begin("reply")}><MessageSquare size={14} /> 답글</button>
        {!done ? <button type="button" className="yp-btn yp-sm" onClick={() => begin("decline")}>반영 안 함</button> : null}
        {mine && !item.deleted ? <><button type="button" className="yp-btn yp-sm" onClick={() => begin("edit", item.text)}><Pencil size={14} /> 수정</button>
          <button type="button" className="yp-btn yp-sm" disabled={saving} onClick={() => { if (window.confirm("이 피드백을 지울까요? 달린 답글은 남아요.")) void run("delete"); }}><Trash2 size={14} /> 삭제</button></> : null}
      </div> : null}
    </div> : null}
  </div>;
}


/**
 * N04 핀 · N05 화살표·사각형·자유그림 over the paused frame. Shows saved marks, and with a tool picked draws a new one
 * (points are fractions of the frame, so they line up at any player size).
 */
function MarksLayer({ marks, tool, onAdd }: { marks: FeedbackMark[]; tool: FeedbackMark["type"] | null; onAdd: (mark: FeedbackMark) => void }) {
  const box = useRef<SVGSVGElement>(null);
  const [live, setLiveState] = useState<FeedbackMark | null>(null);
  // The shape being drawn is also kept in a ref, so a quick release never misses the latest state.
  const liveRef = useRef<FeedbackMark | null>(null);
  const setLive = (next: FeedbackMark | null) => { liveRef.current = next; setLiveState(next); };
  const point = (event: ReactPointerEvent): [number, number] => {
    const rect = box.current!.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)), Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height))];
  };
  const shapes = live ? [...marks, live] : marks;
  if (!tool && !shapes.length) return null;
  return <svg ref={box} className={`yp-marks${tool ? " yp-drawing" : ""}`} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden={!tool}
    onClick={event => { if (tool) event.stopPropagation(); }}
    onPointerDown={event => { if (!tool) return; event.stopPropagation(); event.currentTarget.setPointerCapture(event.pointerId); const at = point(event);
      if (tool === "pin") { onAdd({ type: "pin", points: [at] }); return; } setLive({ type: tool, points: [at, at] }); }}
    onPointerMove={event => { const current = liveRef.current; if (!current) return; const at = point(event); setLive(current.type === "free" ? { ...current, points: [...current.points, at].slice(-200) } : { ...current, points: [current.points[0], at] }); }}
    onPointerUp={event => { const current = liveRef.current; if (!current) return; const at = point(event);
      const done = current.type === "free" ? current : { ...current, points: [current.points[0], at] as [number, number][] };
      const [a, b] = [done.points[0], done.points.at(-1)!]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.01 || done.points.length > 3) onAdd(done); setLive(null); }}>
    <defs><marker id="yp-arrowhead" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#ff4d4f" /></marker></defs>
    {shapes.map((mark, index) => {
      const scaled = mark.points.map(([x, y]) => [x * 100, y * 100] as [number, number]);
      const [x1, y1] = scaled[0], [x2, y2] = scaled[scaled.length - 1];
      const common = { stroke: "#ff4d4f", strokeWidth: 3, fill: "none", vectorEffect: "non-scaling-stroke" as const };
      if (mark.type === "pin") return <g key={index}><circle cx={x1} cy={y1} r={2.2} fill="#ff4d4f" stroke="#fff" strokeWidth={1.5} vectorEffect="non-scaling-stroke" /><text x={x1} y={y1 + 0.9} textAnchor="middle" fontSize="2.6" fill="#fff" style={{ fontWeight: 700 }}>{index + 1}</text></g>;
      if (mark.type === "arrow") return <line key={index} x1={x1} y1={y1} x2={x2} y2={y2} {...common} markerEnd="url(#yp-arrowhead)" />;
      if (mark.type === "rect") return <rect key={index} x={Math.min(x1, x2)} y={Math.min(y1, y2)} width={Math.abs(x2 - x1)} height={Math.abs(y2 - y1)} {...common} />;
      return <polyline key={index} points={mark.points.map(([x, y]) => `${x * 100},${y * 100}`).join(" ")} {...common} strokeLinejoin="round" strokeLinecap="round" />;
    })}
  </svg>;
}
