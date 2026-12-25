"use client";
import "./youtube-process-kpi.css";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, Pencil, Plus, RefreshCw, X, Youtube } from "lucide-react";
import { addDays } from "@/lib/youtube-channel-analytics";
import { KPI_CHANNELS, KPI_METRICS, KPI_OBJECTS, REP_CHOICES, SHOW_CHOICES, baseText, calculate, canKpi, cardRows, channelName, countTone, currentBase, dueDay, formatKpi, hypothesisProblems, isWeekly, kstToday, liveOf, md, mondayOf, seesKpi, parseKpi, reading, stageOf, status, valuesOf, weekVideos,
  type KpiBoard, type KpiChange, type KpiChannelId, type KpiHypothesis, type KpiKey, type KpiReading, type KpiSettings, type KpiTone } from "@/lib/youtube-process/kpi";
import { KPI_HREF } from "@/lib/youtube-process/navigation";
import { useSession } from "./session-provider";
import { useKpiBoard } from "./use-content-kpi";

// 채널 KPI (리키 화면 기획서 2026-12-23): 한눈에 보기 › KPI. The rules are lib/youtube-process/kpi.ts; this file only draws them.
type Act = (change: KpiChange, done: string, undo?: (state: KpiBoard["state"]) => KpiChange | null) => Promise<boolean>;
type Dialog = { kind: "judge"; id: string } | { kind: "add"; channel?: KpiChannelId; metric?: KpiKey } | { kind: "basis" } | { kind: "rights" };
export const Chip = ({ tone, children }: { tone: KpiTone; children: ReactNode }) => <span className="yp-kpi-chip" data-tone={tone}>{children}</span>;
const No = ({ n }: { n: number }) => <i className="yp-kpi-no" aria-label={`객체 ${n}번`}>{n}</i>;
const weekday = (day: string) => "일월화수목금토"[new Date(`${day}T00:00:00Z`).getUTCDay()];
const ADMINS = "대표님들(안저 · 리키)";

/** What just happened, with 되돌리기 for ten seconds. */
export function UndoToast({ toast, busy, close, undo }: { toast: { text: string; bad?: boolean } | null; busy: boolean; close: () => void; undo?: () => void }) {
  const closing = useRef(close); closing.current = close;
  useEffect(() => { if (!toast) return; const timer = window.setTimeout(() => closing.current(), 10_000); return () => window.clearTimeout(timer); }, [toast]);
  return <div className="yp-kpi-toast" role="status" aria-live="polite" data-bad={toast?.bad || undefined}>{toast ? <><span>{toast.text}</span>
    {undo ? <button type="button" disabled={busy} onClick={undo}>되돌리기</button> : <button type="button" onClick={close}>닫기</button>}</> : null}</div>;
}

/** Changes with the line that says what happened and its 되돌리기 (10 seconds). */
function useKpiActions(kpi: ReturnType<typeof useKpiBoard>) {
  const [toast, setToast] = useState<{ text: string; undo?: KpiChange; bad?: boolean } | null>(null);
  const { board, change } = kpi;
  const act: Act = useCallback(async (next, done, undo) => {
    const before = board!.state;
    try {
      const { state, warning } = await change(next);
      setToast({ text: warning ?? done, undo: warning ? undefined : undo?.(next.action === "add" ? state : before) ?? undefined, bad: Boolean(warning) });
      return true;
    } catch (reason) { setToast({ text: reason instanceof Error ? reason.message : "저장하지 못했어요.", bad: true }); return false; }
  }, [board, change]);
  return { act, toast: <UndoToast toast={toast} busy={kpi.busy} close={() => setToast(null)} undo={toast?.undo ? () => void act(toast.undo!, "되돌렸어요.") : undefined} /> };
}

/** A native dialog: Esc and X always close it; a click outside too, unless what was typed would be lost. */
function KpiDialog({ title, note, keep, side, close, children }: { title: string; note?: ReactNode; keep?: boolean; side?: boolean; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} className={`yp-kpi-dlg${side ? " yp-kpi-side" : ""}`} aria-label={title} onClose={close} onMouseDown={event => { if (event.target === event.currentTarget && !keep) ref.current?.close(); }}>
    <div className="yp-kpi-dlg-in"><header><h2>{title}</h2>{note ? <span>{note}</span> : null}<button type="button" className="yp-btn yp-sm yp-ghost" aria-label="닫기" onClick={() => ref.current?.close()}><X size={18} aria-hidden="true" /></button></header>{children}</div>
  </dialog>;
}

export function WeekPick({ week, latest, set }: { week: string; latest: string; set: (week: string) => void }) {
  return <div className="yp-kpi-week"><button type="button" className="yp-btn yp-sm" aria-label="지난주" disabled={week <= addDays(latest, -7 * 8)} onClick={() => set(addDays(week, -7))}><ChevronLeft size={15} aria-hidden="true" /></button>
    <b>{md(week)} 주</b><button type="button" className="yp-btn yp-sm" aria-label="다음 주" disabled={week >= latest} onClick={() => set(addDays(week, 7))}><ChevronRight size={15} aria-hidden="true" /></button></div>;
}

/** 직접 적는 숫자: an empty box asks for it; a typed one shows 고치기. */
function HandNumber({ channel, metric, week, value, act, big = false }: { channel: KpiChannelId; metric: "inflow" | "landing"; week: string; value: number | null; act: Act; big?: boolean }) {
  const [open, setOpen] = useState(value === null);
  const [text, setText] = useState(value === null ? "" : String(value));
  const [bad, setBad] = useState(false);
  useEffect(() => { setOpen(value === null); setText(value === null ? "" : String(value)); }, [value]);
  if (!open) return <button type="button" className="yp-lnk yp-kpi-up" onClick={() => setOpen(true)}>고치기</button>;
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!/^\d{1,7}$/.test(text.trim())) { setBad(true); return; }
    const ok = await act({ action: "number", channel, metric, week, value: Number(text) }, `${channelName(channel)} ${KPI_METRICS[metric].label} ${text}명을 적었어요.`, () => ({ action: "number", channel, metric, week, value }));
    if (ok) setOpen(false);
  };
  return <form className={`yp-kpi-hand yp-kpi-up${big ? " yp-kpi-hand-big" : ""}`} onSubmit={save} noValidate>
    <input inputMode="numeric" maxLength={7} value={text} onChange={event => { setText(event.target.value); setBad(false); }} aria-invalid={bad} placeholder="명"
      aria-label={`${channelName(channel)} ${KPI_METRICS[metric].label} ${md(week)} 주 숫자`} /><button type="submit" className="yp-btn yp-sm">적기</button>
    {bad ? <small role="alert">숫자로 적어 주세요. 없으면 0이에요</small> : null}</form>;
}

function useWho(board: KpiBoard) {
  return useMemo(() => ({ can: (what: Parameters<typeof canKpi>[2], channel?: KpiChannelId) => canKpi(board.state.settings, board.me, what, channel),
    owner: (channel: KpiChannelId) => board.members.find(member => member.id === board.state.settings.owners[channel])?.name ?? null }), [board]);
}

function ChannelCard({ board, channel, week, current, act }: { board: KpiBoard; channel: KpiChannelId; week: string; current: boolean; act: Act }) {
  const { state, videos } = board, { settings } = state, { can, owner } = useWho(board);
  const [open, setOpen] = useState(false);
  const rows = cardRows(settings, channel), live = liveOf(state, channel), today = kstToday(Date.now());
  const stage = live && stageOf(live, valuesOf(state, videos, live).length, today);
  const read = (key: KpiKey) => reading(state, videos, channel, key, week);
  const below = rows.slice(0, -1).filter(key => status(read(key), settings.band)[0] === "down").length;
  return <article className={`yp-kpi-card${open ? " yp-open" : ""}`} aria-label={channelName(channel)}>
    <header><Youtube size={17} aria-hidden="true" /><Link href={`${KPI_HREF}&ch=${channel}${current ? "" : `&week=${week}`}`} className="yp-kpi-open">{channelName(channel)}</Link><span className="yp-kpi-tag">{current ? "" : "지난 기록 · "}영상 {weekVideos(videos[channel], week).length}편</span></header>
    {rows.map(key => {
      const value = read(key), [tone, text] = status(value, settings.band), main = key === settings.rep[channel], ask = isWeekly(key) && value.now === null, mine = isWeekly(key) && can("number", channel);
      return <div key={key} className={`yp-kpi-row${main ? " yp-main" : ""}`} data-tone={tone} data-ask={ask && mine || undefined}><span className="yp-kpi-name"><No n={KPI_METRICS[key].no} />{KPI_METRICS[key].label}</span>
        {ask && mine ? <HandNumber channel={channel} metric={key as "inflow"} week={week} value={null} act={act} /> : <strong>{value.now === null ? "—" : formatKpi(key, value.now)}</strong>}
        <span className="yp-kpi-base">{baseText(value, key)}{typeof value.hand === "object" ? <> · 직접 적음 {mine ? <HandNumber channel={channel} metric={key as "inflow"} week={week} value={value.now} act={act} /> : null}</> : null}</span>
        {ask ? mine ? null : <Chip tone="warn">{owner(channel) ? `${owner(channel)} 님이 적을 차례` : "담당이 적을 차례"}</Chip> : <Chip tone={tone}>{text}</Chip>}</div>;
    })}
    <button type="button" className="yp-kpi-more" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "숫자 접기" : `숫자 ${["", "하나", "둘", "셋"][rows.length - 1] ?? ""} 더 보기${below ? ` · 기준선 아래 ${below}개` : ""}`}</button>
    <footer data-due={stage === "due" && current || undefined}><span>{!current ? "그 주 자세히 보기" : stage === "due" ? "판정할 가설 1건" : live ? `가설 1건 · ${md(live.due)} 판정` : "가설 없음"}</span><ChevronRight size={15} aria-hidden="true" /></footer>
  </article>;
}

/** One hypothesis, the same line on the KPI screen and in the 장부. */
export function HypothesisRow({ board, item, open, act, first = false }: { board: KpiBoard; item: KpiHypothesis; open: (dialog: Dialog) => void; act: Act; first?: boolean }) {
  const { state, videos } = board, { can, owner } = useWho(board), values = valuesOf(state, videos, item), stage = stageOf(item, values.length, kstToday(Date.now()));
  const { result, verdict } = calculate(item, values), unit = isWeekly(item.metric) ? "주" : "편", judge = can("judge", item.channel);
  return <div className="yp-kpi-hyp" data-stage={stage}><b className="yp-c1">{channelName(item.channel)}</b><span className="yp-c2"><No n={KPI_METRICS[item.metric].no} />{item.change}</span>
    <span className="yp-c3">{formatKpi(item.metric, item.base)} → {formatKpi(item.metric, item.hope)}</span><span className="yp-c4">{result === null ? <span className="yp-kpi-mut">아직 없음</span> : <b>{formatKpi(item.metric, result)}</b>} · {values.length}/{item.need}{unit}</span>
    <span className="yp-c5">{stage === "done" ? <Chip tone={item.verdict === "맞음" ? "up" : "down"}>{item.verdict}</Chip> : stage === "due" ? <Chip tone={verdict === "맞음" ? "up" : "down"}>{verdict === "맞음" ? "기대 넘음" : "기대 못 넘음"}</Chip> : <Chip tone="same">{item.more ? "더 보는 중" : "모으는 중"}</Chip>}</span>
    <span className="yp-c6">{stage === "due" ? judge ? <button type="button" className={`yp-btn yp-sm${first ? " yp-pri" : ""}`} onClick={() => open({ kind: "judge", id: item.id })}>판정하기</button> : <span className="yp-kpi-mut">{owner(item.channel) ? `${owner(item.channel)} 님이` : "채널 담당이"} 확정</span>
      : <span className="yp-kpi-mut">{stage === "done" ? `${md(kstToday(Date.parse(item.judgedAt!)))} ${item.judgedBy}` : `${md(item.due)} 판정`}</span>}
      {(stage === "done" ? !liveOf(state, item.channel) : item.before) && judge ? <button type="button" className="yp-lnk" onClick={() => void act({ action: "unjudge", id: item.id }, "판정을 되돌렸어요.")}>되돌리기</button> : null}
      {stage === "run" && !item.before && can("hypothesis", item.channel) ? <button type="button" className="yp-lnk" onClick={() => { if (window.confirm("이 가설을 지울까요? 장부에 남지 않아요.")) void act({ action: "remove", id: item.id }, "가설을 지웠어요."); }}>지우기</button> : null}</span>
  </div>;
}
export const HypothesisHead = () => <div className="yp-kpi-hyp yp-head" aria-hidden="true"><span>채널</span><span>바꾼 것</span><span>기준 → 기대</span><span>결과</span><span>상태</span><span /></div>;

/** Dialogs and the 되돌리기 line around any screen that shows hypotheses. */
export function useKpiScreen() {
  const kpi = useKpiBoard(), { act, toast } = useKpiActions(kpi);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const close = useCallback(() => setDialog(null), []);
  const layer = <>{kpi.board && dialog ? dialog.kind === "judge" ? <JudgeDialog key={dialog.id} board={kpi.board} id={dialog.id} busy={kpi.busy} act={act} close={close} next={channel => setDialog({ kind: "add", channel })} />
    : dialog.kind === "add" ? <AddDialog board={kpi.board} start={dialog} busy={kpi.busy} act={act} close={close} />
    : dialog.kind === "basis" ? <BasisDialog board={kpi.board} busy={kpi.busy} act={act} close={close} /> : <RightsDialog board={kpi.board} busy={kpi.busy} act={act} close={close} /> : null}{toast}</>;
  return { ...kpi, act, open: setDialog, layer };
}

/** 한눈에 보기 › KPI: 유튜브 채널 · 마이인 광고, or one channel (?ch=). */
export function KpiScreen({ head }: { head: ReactNode }) {
  const params = useSearchParams(), router = useRouter();
  const { profile } = useSession(), { board, error, load, act, open, layer } = useKpiScreen();
  const latest = mondayOf(kstToday(Date.now())), asked = params.get("week") ?? "";
  const week = /^\d{4}-\d{2}-\d{2}$/.test(asked) && mondayOf(asked) === asked && asked < latest ? asked : latest;
  const channel = KPI_CHANNELS.find(item => item.id === params.get("ch"))?.id, ads = params.get("tab") === "ads";
  const go = (changes: Record<string, string | null>) => { const query = new URLSearchParams(params.toString()); for (const [key, value] of Object.entries(changes)) if (value === null) query.delete(key); else query.set(key, value); router.replace(`/content/overview?${query}`, { scroll: false }); };
  const setWeek = (next: string) => go({ week: next === latest ? null : next });
  const jump = (selector: string) => { const found = document.querySelector<HTMLElement>(selector); found?.scrollIntoView({ block: "center", behavior: "smooth" }); found?.closest(".yp-kpi-card")?.classList.add("yp-open"); found?.classList.add("yp-hit"); window.setTimeout(() => found?.classList.remove("yp-hit"), 1800); };
  if (!seesKpi(profile)) return <div className="yp-kpi">{head}<p className="yp-kpi-empty">KPI는 직원만 볼 수 있어요.</p></div>;
  if (ads) return <div className="yp-kpi">{head}<Tabs ads /><AdsWaiting /></div>;
  if (!board) return <div className="yp-kpi">{head}{error ? <div className="yp-note yp-warn" role="alert"><div>{error} <button type="button" className="yp-lnk" onClick={() => void load()}>다시 불러오기</button></div></div> : <p className="yp-hint" role="status">불러오는 중이에요…</p>}</div>;
  if (channel) return <div className="yp-kpi"><ChannelKpi key={channel} board={board} channel={channel} week={week} latest={latest} setWeek={setWeek} act={act} open={open} />{layer}</div>;

  const { state, videos } = board, { settings } = state, current = week === latest, today = kstToday(Date.now());
  const stage = (item: KpiHypothesis) => stageOf(item, valuesOf(state, videos, item).length, today);
  const due = state.hypotheses.filter(item => stage(item) === "due"), list = current ? [...due, ...state.hypotheses.filter(item => stage(item) === "run")]
    : state.hypotheses.filter(item => item.judgedAt && mondayOf(kstToday(Date.parse(item.judgedAt))) === week);
  const idle = KPI_CHANNELS.filter(({ id }) => !liveOf(state, id)), down = countTone(state, videos, week, "down"), ask = countTone(state, videos, week, "warn");
  const mayAdd = idle.some(({ id }) => canKpi(settings, board.me, "hypothesis", id));
  return <div className="yp-kpi">{head}
    <div className="yp-kpi-bar"><Tabs /><span className="yp-kpi-mut">유튜브 숫자 {md(board.through && board.through < addDays(week, -3) ? board.through : addDays(week, -3))}까지 · 유입 {md(addDays(week, -1))}까지</span>
      <button type="button" className="yp-btn yp-sm" onClick={() => void load()}><RefreshCw size={14} aria-hidden="true" />새로고침</button><WeekPick week={week} latest={latest} set={setWeek} /></div>
    <div className="yp-kpi-say">{current ? due.length ? <button type="button" onClick={() => jump("#kpi-hypotheses")}>이번 주 <b>판정할 가설 {due.length}건</b></button> : <span>이번 주에 판정할 가설이 없어요{idle.length ? <> · 새 가설이 필요한 채널 <b>{idle.length}곳</b></> : null}</span> : <span>지난주에 보던 숫자예요</span>}
      <button type="button" disabled={!down} onClick={() => jump('.yp-kpi-row[data-tone="down"]')}>기준선 아래 <b data-tone={down ? "down" : undefined}>{down}개</b></button>
      {ask ? <button type="button" onClick={() => jump('.yp-kpi-row[data-tone="warn"]')}>적을 숫자 <b data-tone="warn">{ask}개</b></button> : null}
      {mayAdd && current ? <button type="button" className={`yp-btn yp-sm${due.length ? "" : " yp-pri"}`} onClick={() => open({ kind: "add" })}><Plus size={15} aria-hidden="true" />가설 추가</button> : null}</div>
    <section className="yp-kpi-panel" aria-label="채널 KPI"><div className="yp-kpi-ph"><h2>채널 KPI</h2><span>기준선 = 같은 채널 최근 {settings.count}편의 가운데 값(유입은 앞 8주) · 영상은 올린 뒤 사흘 숫자로 견줘요 · 동그라미 숫자는 객체 번호</span>
      <button type="button" className="yp-lnk" onClick={() => open({ kind: "rights" })}>권한 보기</button>{canKpi(settings, board.me, "settings") ? <button type="button" className="yp-lnk" onClick={() => open({ kind: "basis" })}><Pencil size={13} aria-hidden="true" />기준 고치기</button> : null}</div>
      <div className="yp-kpi-cards">{KPI_CHANNELS.map(({ id }) => <ChannelCard key={id} board={board} channel={id} week={week} current={current} act={act} />)}</div></section>
    <section className="yp-kpi-panel" id="kpi-hypotheses" aria-label="가설"><div className="yp-kpi-ph"><h2>{current ? "판정할 가설" : "그 주에 판정한 가설"}</h2>{current ? <span>매주 {settings.day}에 판정 · 결과는 OS가 계산하고, 확정은 사람이 해요</span> : null}</div>
      {list.length ? <><HypothesisHead />{list.map((item, i) => <HypothesisRow key={item.id} board={board} item={item} open={open} act={act} first={i === 0} />)}</> : <p className="yp-kpi-empty">{current ? "진행 중인 가설이 없어요. ‘가설 추가’로 이번 주에 바꿀 것 하나를 적어 주세요." : "그 주에 판정한 가설이 없어요."}</p>}
      <nav className="yp-kpi-links" aria-label="자세히"><Link href="/content/performance?tab=videos">영상별 표 열기<ChevronRight size={14} aria-hidden="true" /></Link><Link href="/content/performance?tab=ledger">가설 장부 전체<ChevronRight size={14} aria-hidden="true" /></Link><Link href="/content/performance?tab=weeks">지난주와 비교<ChevronRight size={14} aria-hidden="true" /></Link></nav></section>
    {layer}</div>;
}
const Tabs = ({ ads = false }: { ads?: boolean }) => <div className="yp-tabs yp-kpi-tabs"><Link href={KPI_HREF} className={`yp-tab${ads ? "" : " yp-on"}`} aria-current={ads ? undefined : "page"}>유튜브 채널</Link><Link href={`${KPI_HREF}&tab=ads`} className={`yp-tab${ads ? " yp-on" : ""}`} aria-current={ads ? "page" : undefined}>마이인 광고</Link></div>;
// 기획서 19쪽: this tab opens only once per-creative spend, clicks and payments reach the OS. No date is promised until then.
const AdsWaiting = () => <section className="yp-kpi-panel yp-kpi-wait"><h2>마이인 광고는 준비가 끝나면 여기서 봐요</h2><p>소재별 지출·클릭과 소재별 결제가 OS에 들어온 뒤에 열어요. 그때까지는 메타 광고 관리자와 마이인 관리자 화면에서 봐 주세요.</p></section>;

function ChannelKpi({ board, channel, week, latest, setWeek, act, open }: { board: KpiBoard; channel: KpiChannelId; week: string; latest: string; setWeek: (week: string) => void; act: Act; open: (dialog: Dialog) => void }) {
  const router = useRouter(), { state, videos } = board, { settings } = state, { can, owner } = useWho(board), [shown, setShown] = useState<KpiKey | null>(null);
  const read = (key: KpiKey, at = week) => reading(state, videos, channel, key, at);
  const rep = settings.rep[channel], value = read(rep), own = weekVideos(videos[channel], week), live = liveOf(state, channel), stage = live && stageOf(live, valuesOf(state, videos, live).length, kstToday(Date.now()));
  const weeks = Array.from({ length: 9 }, (_, i) => addDays(week, -7 * (8 - i))), series = weeks.map(at => read(rep, at).now), top = Math.max(1, value.base ?? 0, ...series.map(n => n ?? 0));
  const suffix = week === latest ? "" : `&week=${week}`;
  type Line = { no: number; label: string; key?: KpiKey; value: string; base: string; tone: KpiTone; text: string; how: string };
  const line = (key: KpiKey): Line => { const v = read(key), [tone, text] = status(v, settings.band); return { no: KPI_METRICS[key].no, label: key === "press" ? "누르는 비율(유입 ÷ 조회)" : KPI_METRICS[key].label, key, value: v.now === null ? "—" : formatKpi(key, v.now), base: v.later ? "—" : baseText(v, key).replace(/^기준 (?=\d)/, ""), tone: isWeekly(key) && v.now === null ? "warn" : tone, text: isWeekly(key) && v.now === null ? "적을 차례" : text, how: v.later ? "만드는 중" : isWeekly(key) ? "직접 적음" : "자동" }; };
  const later = (no: number, label: string): Line => ({ no, label, value: "—", base: "—", tone: "same", text: "준비 중", how: "만드는 중" });
  const lines: Line[] = [...(rep === "views" ? [line("views")] : []), line("reach"), line("ctr"), line("hook"), line("avg"), line("press"), line(rep === "landing" ? "landing" : "inflow"),
    { no: 7, label: "올린 편수", value: `${own.length}편`, base: "—", tone: "same", text: own.length ? "올림" : "새 영상 없음", how: "자동" }, later(8, "꼬리표가 맞는 링크"), later(9, rep === "landing" ? "랜딩 → 카톡방 유입" : "도착 → 진단 시작")];
  return <>
    <Link href={`${KPI_HREF}${suffix}`} className="yp-lnk yp-kpi-back"><ArrowLeft size={15} aria-hidden="true" />전체 KPI로</Link>
    <div className="yp-kpi-bar"><h1><Youtube size={22} aria-hidden="true" />{channelName(channel)}</h1><div className="yp-seg2" role="group" aria-label="채널 보기"><button type="button" aria-pressed={false} onClick={() => router.push(`/content/overview#channel=${encodeURIComponent(`youtube:${KPI_CHANNELS.find(item => item.id === channel)!.channelId}`)}`)}>발행</button><button type="button" className="yp-on" aria-pressed>KPI</button></div>
      <WeekPick week={week} latest={latest} set={setWeek} /><select className="yp-in" aria-label="채널 변경" value={channel} onChange={event => router.replace(`${KPI_HREF}&ch=${event.target.value}${suffix}`)}>{KPI_CHANNELS.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
    <div className="yp-kpi-two"><section className="yp-kpi-panel" aria-label="대표 KPI"><span className="yp-kpi-mut">대표 KPI · {KPI_METRICS[rep].label}</span>
      <div className="yp-kpi-huge"><b>{value.now === null ? value.empty ? "새 영상 없음" : "아직 안 적었어요" : formatKpi(rep, value.now)}</b>{value.now === null ? null : <Chip tone={status(value, settings.band)[0]}>{status(value, settings.band)[1]}</Chip>}</div>
      <p><span className="yp-kpi-mut">{baseText(value, rep)}{isWeekly(rep) ? " · 앞 8주의 가운데 값과 견줘요" : " · 올린 뒤 사흘 숫자끼리 견줘요"}</span></p>
      {isWeekly(rep) ? can("number", channel) ? <HandNumber key={week} channel={channel} metric={rep} week={week} value={value.now} act={act} big /> : value.now === null ? <p className="yp-kpi-mut">{owner(channel) ? `${owner(channel)} 님이` : "담당이"} 적을 차례예요</p> : null : null}</section>
      <section className="yp-kpi-panel" aria-label="주별 흐름"><div className="yp-kpi-ph"><h2>주별 흐름</h2><span>{KPI_METRICS[rep].label}{value.base !== null && value.n >= value.need ? " · 점선이 기준선" : ""}</span></div>
        {series.filter(n => n !== null).length > 1 ? <div className="yp-kpi-chart" role="img" aria-label={`${KPI_METRICS[rep].label} 주별 흐름: ${series.map((n, i) => `${md(weeks[i])} ${n === null ? "없음" : formatKpi(rep, n)}`).join(", ")}`}>
          <svg className="yp-kpi-line" aria-hidden="true">{value.base !== null && value.n >= value.need ? <line x1="0" x2="100%" y1={`${100 - value.base / top * 100}%`} y2={`${100 - value.base / top * 100}%`} /> : null}</svg>
          {series.map((n, i) => <div key={weeks[i]} data-now={i === 8 || undefined}><b>{n === null ? "–" : formatKpi(rep, n)}</b><svg aria-hidden="true"><rect y={`${100 - (n ?? 0) / top * 100}%`} width="100%" height={`${(n ?? 0) / top * 100}%`} rx="4" /></svg><small>{md(weeks[i])}</small></div>)}</div> : <p className="yp-kpi-empty">아직 견줄 기록이 없어요.</p>}</section></div>
    <section className="yp-kpi-panel" aria-label="객체 9개"><div className="yp-kpi-ph"><h2>객체 9개</h2><span>객체는 성과를 만드는 조각이에요 · 화살표가 있는 줄은 편마다의 숫자가 열려요</span></div>
      <div className="yp-kpi-obj yp-head" aria-hidden="true"><span>객체</span><span>보는 숫자</span><span>{week === latest ? "이번 주" : "그 주"}</span><span>기준</span><span>상태</span><span>채우는 법</span><span>걸린 가설</span></div>
      {lines.map(row => { const mine = live && KPI_METRICS[live.metric].no === row.no && row.key === live.metric, on = shown === row.key && Boolean(row.key);
        return <div key={`${row.no}-${row.label}`}><div className="yp-kpi-obj" data-rep={row.key === rep || undefined}><span>{row.key ? <button type="button" className="yp-kpi-open" aria-expanded={on} onClick={() => setShown(on ? null : row.key!)}><No n={row.no} />{KPI_OBJECTS[row.no]}<ChevronRight size={14} aria-hidden="true" /></button> : <b><No n={row.no} />{KPI_OBJECTS[row.no]}</b>}</span>
          <span className="yp-o2">{row.label}</span><strong>{row.value}</strong><span className="yp-o4">{row.base}</span><span className="yp-o5"><Chip tone={row.tone}>{row.text}</Chip></span><span className="yp-o6">{row.how}</span>
          <span className="yp-o7 yp-kpi-up">{mine ? <>{live!.change} {stage === "due" && can("judge", channel) ? <button type="button" className="yp-lnk" onClick={() => open({ kind: "judge", id: live!.id })}>판정하기</button> : <span className="yp-kpi-mut">· {md(live!.due)} 판정</span>}</>
            : !live && row.key && row.key !== "press" && row.key !== "views" && can("hypothesis", channel) && currentBase(state, videos, channel, row.key, kstToday(Date.now())).base !== null ? <button type="button" className="yp-lnk" onClick={() => open({ kind: "add", channel, metric: row.key })}><Plus size={13} aria-hidden="true" />가설</button> : null}</span></div>
          {on ? <Expanded board={board} channel={channel} metric={row.key!} week={week} /> : null}</div>; })}</section></>;
}
function Expanded({ board, channel, metric, week }: { board: KpiBoard; channel: KpiChannelId; metric: KpiKey; week: string }) {
  const own = weekVideos(board.videos[channel], week), past = board.state.hypotheses.filter(item => item.channel === channel && item.metric === metric && item.verdict);
  const each = metric !== "press" && !isWeekly(metric);
  return <div className="yp-kpi-ex"><div><h3>편마다의 {KPI_METRICS[metric].label}</h3>{!each ? <p className="yp-kpi-mut">{metric === "press" ? "유입이 자동으로 들어오면 편마다 볼 수 있어요." : "지금은 채널 전체로만 적어요. 유입이 자동으로 들어오면 편마다 볼 수 있어요."}</p>
    : own.length ? own.map(video => <div key={video.id} className="yp-kpi-line2"><a href={video.url} target="_blank" rel="noreferrer">{video.title}</a><span>{md(video.published)}</span><b>{video[metric] == null ? "모으는 중" : formatKpi(metric, video[metric]!)}</b></div>) : <p className="yp-kpi-mut">이 주에 견줄 영상이 없어요.</p>}</div>
    <div><h3>지난 가설</h3>{past.length ? past.map(item => <div key={item.id} className="yp-kpi-line2"><span>{item.change}</span><Chip tone={item.verdict === "맞음" ? "up" : "down"}>{item.verdict}</Chip></div>) : <p className="yp-kpi-mut">아직 없어요.</p>}</div></div>;
}

function JudgeDialog({ board, id, busy, act, close, next }: { board: KpiBoard; id: string; busy: boolean; act: Act; close: () => void; next: (channel: KpiChannelId) => void }) {
  const item = board.state.hypotheses.find(other => other.id === id), [pick, setPick] = useState<"맞음" | "틀림" | "더 봄" | "">("");
  const values = item ? valuesOf(board.state, board.videos, item) : [], unit = item && isWeekly(item.metric) ? "주" : "편";
  const [why, setWhy] = useState(() => item ? `${values.length}${unit} 중 ${values.filter(value => value.value >= item.hope).length}${unit}이 기대를 넘음`.replace("주이", "주가") : "");
  if (!item) return null;
  const { result, verdict, text } = calculate(item, values), f = (n: number) => formatKpi(item.metric, n), top = Math.max(item.hope, ...values.map(value => value.value)) * 1.1;
  const again = dueDay(board.videos[item.channel], item.metric, 2, board.state.settings.day, kstToday(Date.now()));
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!pick) return;
    const ok = await act({ action: "judge", id, verdict: pick, why }, pick === "맞음" ? `맞음으로 확정했어요. ‘${item.keep || item.change}’가 업무로 만들어졌어요.` : pick === "틀림" ? "틀림으로 확정했어요. 가설 장부에 남았어요." : `2${unit}을 더 보고 ${md(again)}에 다시 판정해요.`.replace("2주을", "2주를"), () => ({ action: "unjudge", id }));
    if (ok) { if (pick === "틀림") next(item.channel); else close(); }
  };
  return <KpiDialog title="판정하기" note={`${channelName(item.channel)} · ${KPI_OBJECTS[KPI_METRICS[item.metric].no]}`} close={close}><form className="yp-kpi-form" onSubmit={submit}>
    <b className="yp-kpi-q">{item.change}</b>
    <div className="yp-kpi-tri"><div><small>기준</small><b>{f(item.base)}</b></div><span aria-hidden="true">→</span><div><small>기대</small><b>{f(item.hope)}</b></div><span aria-hidden="true">→</span><div data-tone={verdict === "맞음" ? "up" : "down"}><small>결과({values.length}{unit} 가운데 값)</small><b>{result === null ? "—" : f(result)}</b></div></div>
    <div className="yp-kpi-bars">{values.map((value, i) => <div key={i}><span title={value.title}>{value.title}</span><svg aria-hidden="true"><rect className="yp-t" width="100%" height="100%" rx="5" /><rect width={`${value.value / top * 100}%`} height="100%" rx="5" /><line x1={`${item.hope / top * 100}%`} x2={`${item.hope / top * 100}%`} y1="0" y2="100%" /></svg><b>{f(value.value)}</b></div>)}<small className="yp-kpi-mut">점선이 기대값이에요</small></div>
    <div className="yp-kpi-auto">OS 계산: <b>{text}</b></div>
    <div className="yp-kpi-pick" role="group" aria-label="판정">{([["맞음", "굳힐 일로"], ["틀림", "굳히지 않고 새로"], ["더 봄", item.more ? "이미 한 번 썼어요" : `2${unit} 더, 한 번만`]] as const).map(([key, sub]) => <button key={key} type="button" aria-pressed={pick === key} disabled={key === "더 봄" && item.more} onClick={() => setPick(key)}>{key}<small>{sub}{key === verdict ? " · OS 제안" : ""}</small></button>)}</div>
    <label className="yp-kpi-f">까닭 한 줄<input className="yp-in" maxLength={80} value={why} onChange={event => setWhy(event.target.value)} /></label>
    {pick ? <div className="yp-kpi-auto">{pick === "맞음" ? <>확정하면 <b>‘{item.keep || item.change}’</b>가 업무로 만들어져요</> : pick === "틀림" ? "확정하면 늘 하는 방식으로 굳히지 않아요. 이어서 새 가설을 적을 수 있어요" : <>2{unit}을 더 본 뒤 <b>{md(again)}({weekday(again)})</b>에 다시 판정해요</>}</div> : null}
    <footer><span className="yp-kpi-mut">확정한 사람과 날짜가 남아요</span><button type="submit" className="yp-btn yp-pri" disabled={!pick || busy}>{pick ? `${pick}으로 확정` : "판정을 골라 주세요"}</button></footer></form></KpiDialog>;
}

function AddDialog({ board, start, busy, act, close }: { board: KpiBoard; start: { channel?: KpiChannelId; metric?: KpiKey }; busy: boolean; act: Act; close: () => void }) {
  const { state, videos } = board, { can } = useWho(board), today = kstToday(Date.now());
  const free = (id: KpiChannelId) => !liveOf(state, id) && can("hypothesis", id);
  const choices = (id: KpiChannelId): KpiKey[] => ["reach", "ctr", "hook", "avg", state.settings.rep[id] === "landing" ? "landing" : "inflow"];
  const hasBase = (id: KpiChannelId) => choices(id).some(key => currentBase(state, videos, id, key, today).base !== null);
  const [channel, setChannel] = useState<KpiChannelId>(() => start.channel && free(start.channel) ? start.channel : (KPI_CHANNELS.find(({ id }) => free(id) && hasBase(id)) ?? KPI_CHANNELS.find(({ id }) => free(id)) ?? KPI_CHANNELS[0]).id);
  const [metric, setMetric] = useState<KpiKey>(start.metric ?? "ctr");
  const [change, setChange] = useState(""), [hope, setHope] = useState(""), [keep, setKeep] = useState(""), [need, setNeed] = useState<3 | 5>(3), [tried, setTried] = useState(false);
  const key = choices(channel).includes(metric) ? metric : "ctr", base = currentBase(state, videos, channel, key, today), label = KPI_METRICS[key].label, unit = isWeekly(key) ? "주" : "편";
  const problems = hypothesisProblems({ change, hope: parseKpi(key, hope) }, base.base, key), due = dueDay(videos[channel], key, need, state.settings.day, today);
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setTried(true);
    if (problems.change || problems.hope) return;
    if (await act({ action: "add", hypothesis: { channel, metric: key, change, hope: parseKpi(key, hope), need, keep } }, `${channelName(channel)} 가설을 저장했어요. ${md(due)}에 판정해요.`, after => ({ action: "remove", id: liveOf(after, channel)?.id ?? "" }))) close();
  };
  return <KpiDialog title="가설 추가" keep={Boolean(change || hope || keep)} close={close}><form className="yp-kpi-form" onSubmit={submit} noValidate>
    <div className="yp-kpi-f2"><label className="yp-kpi-f">채널<select className="yp-in" value={channel} onChange={event => setChannel(event.target.value as KpiChannelId)}>{KPI_CHANNELS.map(item => <option key={item.id} value={item.id} disabled={!free(item.id)}>{item.name}{liveOf(state, item.id) ? " (진행 중)" : ""}</option>)}</select></label>
      <label className="yp-kpi-f">객체<select className="yp-in" value={key} onChange={event => setMetric(event.target.value as KpiKey)}>{choices(channel).map(item => <option key={item} value={item}>{KPI_METRICS[item].no}. {KPI_OBJECTS[KPI_METRICS[item].no]}</option>)}</select></label></div>
    <div className="yp-kpi-auto">보는 숫자 <b>{label}</b> · 지금 기준선 <b>{base.base === null ? "없음" : formatKpi(key, base.base)}</b> <span className="yp-kpi-mut">{base.base === null ? "(아직 견줄 숫자가 없어 가설을 걸 수 없어요)" : base.n < base.need ? `(${base.n}${unit}뿐이라 임시 기준)` : "(자동으로 채움)"}</span></div>
    <label className="yp-kpi-f">바꿀 것 하나<input className="yp-in" maxLength={60} value={change} onChange={event => setChange(event.target.value)} aria-invalid={tried && Boolean(problems.change)} placeholder="예: 제목을 질문형으로 바꾸면 클릭률이 오른다" />{tried && problems.change ? <span role="alert">{problems.change}</span> : null}</label>
    <div className="yp-kpi-f2"><label className="yp-kpi-f">기대값<input className="yp-in" value={hope} maxLength={12} onChange={event => setHope(event.target.value)} aria-invalid={tried && Boolean(problems.hope)} placeholder={base.base === null ? "" : `예: ${formatKpi(key, base.base * 1.1)}`} />{tried && problems.hope ? <span role="alert">{problems.hope}</span> : null}</label>
      <label className="yp-kpi-f">{unit === "주" ? "몇 주 볼까요" : "편수(같은 목적)"}<select className="yp-in" value={need} onChange={event => setNeed(Number(event.target.value) as 3 | 5)}><option value={3}>3{unit}</option><option value={5}>5{unit}</option></select></label></div>
    <label className="yp-kpi-f">맞으면 굳힐 것<input className="yp-in" maxLength={60} value={keep} onChange={event => setKeep(event.target.value)} placeholder="앞으로 늘 이렇게 하겠다는 한 줄" /></label>
    <div className="yp-kpi-auto">판정일 <b>{md(due)}({weekday(due)})</b> <span className="yp-kpi-mut">최근 4주에 올린 빠르기로 자동 계산</span></div>
    <footer><button type="button" className="yp-btn" onClick={close}>취소</button><button type="submit" className="yp-btn yp-pri" disabled={busy || base.base === null}>가설 저장</button></footer></form></KpiDialog>;
}

function BasisDialog({ board, busy, act, close }: { board: KpiBoard; busy: boolean; act: Act; close: () => void }) {
  const { state, videos } = board, [draft, setDraft] = useState<KpiSettings>(state.settings), week = mondayOf(kstToday(Date.now()));
  const set = (next: Partial<KpiSettings>) => setDraft(current => ({ ...current, ...next }));
  const submit = async (event: FormEvent) => { event.preventDefault(); if (await act({ action: "settings", settings: draft }, "기준을 바꿨어요. 오늘부터 새 기준으로 봐요.", before => ({ action: "settings", settings: before.settings }))) close(); };
  return <KpiDialog title="기준 고치기" keep side close={close}><form className="yp-kpi-form" onSubmit={submit}>
    <fieldset><legend>채널마다 대표 KPI</legend>{KPI_CHANNELS.map(({ id, name }) => <label key={id} className="yp-kpi-br"><b>{name}</b><select className="yp-in" value={draft.rep[id]} onChange={event => set({ rep: { ...draft.rep, [id]: event.target.value as KpiKey } })}>{REP_CHOICES.map(key => <option key={key} value={key}>{KPI_METRICS[key].label}</option>)}</select></label>)}</fieldset>
    <fieldset><legend>함께 볼 숫자 (세 개까지)</legend><div className="yp-kpi-chips">{SHOW_CHOICES.map(key => { const on = draft.show.includes(key); return <button key={key} type="button" aria-pressed={on} disabled={on ? draft.show.length === 1 : draft.show.length >= 3} onClick={() => set({ show: on ? draft.show.filter(item => item !== key) : [...draft.show, key] })}>{KPI_METRICS[key].label}</button>; })}</div></fieldset>
    <div className="yp-kpi-f3"><label className="yp-kpi-f">기준선<select className="yp-in" value={draft.count} onChange={event => set({ count: Number(event.target.value) as 5 | 10 })}><option value={10}>최근 10편</option><option value={5}>최근 5편</option></select></label>
      <label className="yp-kpi-f">비슷하다고 볼 폭<select className="yp-in" value={draft.band} onChange={event => set({ band: Number(event.target.value) as 3 | 5 | 10 })}>{[3, 5, 10].map(n => <option key={n} value={n}>±{n}%</option>)}</select></label>
      <label className="yp-kpi-f">판정 요일<select className="yp-in" value={draft.day} onChange={event => set({ day: event.target.value as KpiSettings["day"] })}><option>월요일</option><option>금요일</option></select></label></div>
    <div className="yp-kpi-auto">저장하면 기준선 아래 숫자가 <b>{countTone(state, videos, week, "down")}개 → {countTone(state, videos, week, "down", draft)}개</b>가 돼요</div>
    <footer><span className="yp-kpi-mut">바꾼 날부터 새 기준으로 봐요. 지난 판정은 그대로예요</span><button type="button" className="yp-btn" onClick={close}>취소</button><button type="submit" className="yp-btn yp-pri" disabled={busy}>저장</button></footer></form></KpiDialog>;
}

function RightsDialog({ board, busy, act, close }: { board: KpiBoard; busy: boolean; act: Act; close: () => void }) {
  const { settings } = board.state, edit = canKpi(settings, board.me, "settings");
  return <KpiDialog title="권한 보기" close={close}><div className="yp-kpi-form">
    <table className="yp-kpi-rights"><thead><tr><th>할 일</th><th>누가 하나요</th></tr></thead><tbody><tr><td>KPI 보기</td><td>직원 모두 (협업 담당자 제외)</td></tr><tr><td>숫자 적기</td><td>채널 담당 · {ADMINS}</td></tr><tr><td>가설 추가</td><td>채널 담당(자기 채널) · {ADMINS}</td></tr><tr><td>가설 판정</td><td>채널 담당(자기 채널) · {ADMINS}</td></tr><tr><td>기준 고치기</td><td>{ADMINS}</td></tr></tbody></table>
    <fieldset><legend>채널 담당{edit ? " · 고르면 바로 저장돼요" : ""}</legend>{KPI_CHANNELS.map(({ id, name }) => <label key={id} className="yp-kpi-br"><b>{name}</b>{edit ? <select className="yp-in" disabled={busy} value={settings.owners[id] ?? ""} onChange={event => void act({ action: "settings", settings: { ...settings, owners: { ...settings.owners, [id]: event.target.value || undefined } } }, `${name} 담당을 바꿨어요.`, before => ({ action: "settings", settings: before.settings }))}>
      <option value="">아직 안 정함</option>{board.members.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}</select> : <span>{board.members.find(member => member.id === settings.owners[id])?.name ?? "아직 안 정함"}</span>}</label>)}</fieldset></div></KpiDialog>;
}
export type { KpiReading };
