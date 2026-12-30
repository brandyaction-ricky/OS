"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowUp, Bot, CheckCircle2, ChevronLeft, ChevronRight, CircleAlert, Eye, Inbox, PauseCircle, UserRound } from "lucide-react";
import { TOPIC_PLATFORMS, type TopicPlatform } from "@/lib/content-platforms";
import { changedRows, channelDay, channelNext, decisionsToday, MAP_CHANNELS, mapBranches, OV_STATES, overviewRows, type OvReport, type OvRow, type OvState } from "@/lib/youtube-process/overview";
import { resultInbox } from "@/lib/youtube-process/result-inbox";
import { ResultInboxTools, WorkErrors, type ManageInbox } from "./youtube-result-inbox";
import { nextAction } from "@/lib/youtube-process/next";
import { useSession } from "./session-provider";
import { YP_CONFIRM_EVENT } from "./use-youtube-confirm";
import { PublishingDashboard } from "./youtube-process-publishing";
import { OpenAiCreditCard } from "./openai-credit-panel";
import { ConfirmActions, ConfirmLog } from "./youtube-process-confirm";
import { StalledWork } from "./youtube-process-stalled";
import { seesKpi } from "@/lib/youtube-process/kpi";
import { KpiScreen } from "./youtube-process-kpi";
import { NowWork } from "./youtube-process-now";
import { errorMessage, youtubeProcessClient, type YpClient, type YpMember } from "./youtube-process-data";

const hhmm = (iso?: string | null) => { if (!iso) return ""; const d = new Date(iso); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const hhmmss = (at: number) => new Date(at).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
// No 광고 here (수정 요청 2026-12-15): a video ad is a 숏폼 whose 주제 picks 「숏폼 쓰임: 광고」.
const NEW_WORK: TopicPlatform[] = ["longform", "short", "card", "threads"];
/** Where 새 일 시작하기 starts each kind of content: a new longform's 주제, or 주제 찾기 for the platform with the words typed in. */
const startHref = (platform: TopicPlatform, text: string) => platform === "longform"
  ? `/content/plan?project=new&view=topic${text ? `&title=${encodeURIComponent(text)}` : ""}`
  : `/content/projects?view=discover&platform=${platform}${text ? `&q=${encodeURIComponent(text)}` : ""}`;
// The state cards use 주제 찾기's platform cards (owner 2026-10-31: the same button style as the other pages), coloured by state.
const CARD_ICON = { decide: CircleAlert, result: Inbox, ai: Bot, blocked: AlertTriangle, human: UserRound, wait: PauseCircle } as const;

// Worker errors can carry local paths or credentials; the detail keeps the message and hides those.
const redactFailure = (text: string) => text.replace(/(?:[A-Za-z]:\\|\/(?:Users|home|tmp|private)\/)[^\s]+/g, "[경로 숨김]").replace(/(?:Bearer\s+|(?:key|token|password|secret)\s*[:=]\s*)[^\s,;]+/gi, "[인증 정보 숨김]");

function Dot({ state }: { state: OvState | "done" }) { return <span className="yp-ov-dot" data-s={state} aria-hidden="true" />; }

/** 시안 P2 결론 먼저: the AI's one line on top, then what it did, its sources and the 정본 check. */
function PastJobs({ row }: { row: OvRow }) {
  if (!row.pastJobs?.length) return null;
  return <details className="yp-hint"><summary>지난 작업 {row.pastJobs.length}건</summary><ul>{row.pastJobs.map((job, index) =>
    <li key={job.id ?? index}>{job.task} · {job.closedAt ? "종료" : "이전 요청"}{job.failReason && <details><summary>오류 상세</summary>{redactFailure(job.failReason)}</details>}</li>)}</ul></details>;
}
function Report({ report }: { report: OvReport }) {
  return <div className="yp-ov-rep">
    <p className="yp-ov-concl">{report.conclusion}</p>
    {report.did.length ? <div><span className="yp-ov-k">한 일</span><ul>{report.did.slice(0, 3).map(item => <li key={item}>{item}</li>)}</ul></div> : null}
    {report.evidence.length ? <div><span className="yp-ov-k">근거 · 출처</span><ul>{report.evidence.slice(0, 3).map(item => <li key={item}>{item}</li>)}</ul></div> : null}
    {report.canon ? <div><span className="yp-ov-k">정본 점검</span><p>{report.canon}</p></div> : null}
  </div>;
}

/** 한눈에 보기: every open piece of content work in one list (or board), what needs my decision on the right, and new work at the bottom. */
export function YoutubeOverviewScreen() {
  const params = useSearchParams();
  const { profile } = useSession();
  const classroom = params.get("space") === "classroom";
  const dashboard = !["now", "board", "list", "map", "record"].includes(params.get("view") ?? "");
  if (params.get("view") === "kpi") return <KpiScreen head={<OverviewHead tab="kpi" />} />;
  // Reset filters and any cached work immediately when changing spaces.
  return <OverviewSpace key={`${classroom}-${dashboard}-${profile?.id}`} classroom={classroom} dashboard={dashboard} />;
}

/** The title and 채널 현황 · KPI · 작업·컨펌; the sub channels have no KPI. */
function OverviewHead({ classroom = false, tab, todo }: { classroom?: boolean; tab: "channels" | "kpi" | "work"; todo?: number }) {
  const router = useRouter(), { profile } = useSession(), space = classroom ? "space=classroom" : "";
  const tabs: [typeof tab, string, string][] = [["channels", "채널 현황", space], ...(classroom || !seesKpi(profile) ? [] : [["kpi", "KPI", "view=kpi"] as [typeof tab, string, string]]), ["work", "작업·컨펌", [space, "view=now"].filter(Boolean).join("&")]];
  return <header className="yp-pulse-head">
    <h1>{classroom ? "서브 채널" : "한눈에 보기"}</h1>
    <div className="yp-seg2" role="group" aria-label="콘텐츠 보기">{tabs.map(([key, label, query]) => <button key={key} type="button" className={tab === key ? "yp-on" : ""} aria-pressed={tab === key}
      onClick={() => router.replace(`/content/overview${query ? `?${query}` : ""}`, { scroll: false })}>{label}{key === "work" && todo ? <span className="yp-kpi-count" aria-label={`할 일 ${todo}건`}>{todo}</span> : null}</button>)}</div>
    {tab === "work" && <Link className="yp-pulse-space" href={classroom ? "/content/overview?view=now" : "/content/overview?space=classroom&view=now"}>
      {classroom ? "본 채널 보기" : "서브 채널 보기"} <ChevronRight size={14} />
    </Link>}
  </header>;
}

function OverviewSpace({ classroom, dashboard }: { classroom: boolean; dashboard: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const view = params.get("view") === "now" ? "now" : params.get("view") === "record" ? "record" : params.get("view") === "board" ? "board" : params.get("view") === "map" ? "map" : "list";
  const ch = MAP_CHANNELS.find(channel => channel === params.get("ch")) ?? null;
  const { accessToken, demo, profile } = useSession();
  const client = useMemo(() => youtubeProcessClient(accessToken, demo), [accessToken, demo]);
  const [data, setData] = useState<Awaited<ReturnType<YpClient["overview"]>> | null>(null);
  const [members, setMembers] = useState<YpMember[]>([]);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [includeTests, setIncludeTests] = useState(false);
  const filter = OV_STATES.find(group => group.state === params.get("queue"));
  const only = filter?.state;
  const personal = only === "decide" || only === "result";
  const pane = useRef<HTMLElement>(null);
  // Combine rapid queue and view changes against the most recent URL.
  const updateFilters = (changes: Record<string, string | null>) => {
    const query = new URLSearchParams(window.location.search);
    for (const [name, value] of Object.entries(changes)) {
      if (value) query.set(name, value);
      else query.delete(name);
    }
    window.history.replaceState({}, "", "/content/overview?" + query);
  };
  const setOnly = (state: OvState | null) => {
    setSelected(null);
    if (pane.current) pane.current.scrollTop = 0;
    updateFilters({ queue: state, ch: null });
  };
  const [text, setText] = useState("");
  const [to, setTo] = useState<TopicPlatform>("longform");
  const [clock, setClock] = useState(() => Date.now());
  const [managing, setManaging] = useState(false);
  const [receipt, setReceipt] = useState("");
  const [adopting, setAdopting] = useState("");
  const [watch, setWatch] = useState(false);
  const [fresh, setFresh] = useState<Set<string>>(() => new Set());
  const load = useCallback(async () => {
    if (!client) return;
    try {
      const [next, people] = await Promise.all([client.overview(dashboard ? undefined : classroom ? "classroom" : "main"), client.members().catch(() => [] as YpMember[])]);
      setData(previous => previous?.inbox && next.inbox && previous.inbox.version > next.inbox.version
        ? { ...next, inbox: previous.inbox } : next);
      setMembers(people); setError("");
    } catch (reason) { setError(errorMessage(reason)); }
    finally { setClock(Date.now()); }
  }, [client, dashboard, classroom]);
  // A minute is enough for "N분째"; a focus brings it up to date at once. Nothing here signs media URLs.
  useEffect(() => {
    void load();
    const tick = () => { if (document.visibilityState === "visible") void load(); };
    const timer = window.setInterval(tick, 60_000);
    window.addEventListener("focus", tick);
    window.addEventListener(YP_CONFIRM_EVENT, tick);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", tick); window.removeEventListener(YP_CONFIRM_EVENT, tick); };
  }, [load]);
  // 지켜보기 (시안 P3): every 20 seconds while it is on and the tab is visible.
  useEffect(() => {
    if (!watch || dashboard) return;
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void load(); }, 20_000);
    return () => window.clearInterval(timer);
  }, [watch, load, dashboard]);

  const me = profile?.id ?? "";
  const { rows, done, archive } = useMemo(() => {
    if (!data) return { rows: [] as OvRow[], done: 0, archive: [] };
    const work = overviewRows(data.projects, data.jobs, { id: me, canConfirm: data.canConfirm }, clock, data.threads ?? [], includeTests);
    return { ...resultInbox(work.rows, data), done: work.done };
  }, [data, me, clock, includeTests]);
  const decided = useMemo(() => data ? decisionsToday(data.projects, clock, 0, includeTests, me) : [], [data, clock, includeTests, me]);
  // A leaf that is new or doing something else since the last look lights up for a few seconds while watching.
  const seen = useRef<OvRow[] | null>(null);
  useEffect(() => {
    const before = seen.current;
    if (data) seen.current = rows;
    if (!watch || !before || !data) return;
    const ids = changedRows(before, rows);
    if (!ids.length) return;
    setFresh(new Set(ids));
    const timer = window.setTimeout(() => setFresh(new Set()), 12_000);
    return () => window.clearTimeout(timer);
  }, [rows, data, watch]);
  // A notice opens ?open=<video>. When it is not my turn there (asked of another approver, or already moved on) go to the video's own step;
  // when it is not in this space, look in the other one. Once, on arrival.
  const arrived = useRef(false), asked = params.get("open");
  useEffect(() => {
    if (!data || arrived.current) return;
    arrived.current = true;
    if (view !== "now" || !asked) return;
    const row = rows.find(item => item.id === asked);
    if (row ? !row.todo : classroom) router.replace(row ? row.href : "/content/overview?view=now");
    else if (!row) router.replace(`/content/overview?space=classroom&view=now&open=${encodeURIComponent(asked)}`);
  }, [data, view, asked, rows, classroom, router]);
  const count = (state: OvState) => rows.filter(row => row.state === state).length;
  const who = (id: string | null) => id ? members.find(member => member.id === id)?.name ?? "담당 미정" : "—";
  const projectOf = (id: string) => data?.projects.find(project => project.id === id);
  const pick = selected ? rows.find(row => row.id === selected && (!only || row.state === only)) : undefined;
  const showResults = only === "result" || pick?.state === "result";
  const showChannelHistory = !personal && view === "map" && ch && !pick;
  const results = rows.filter(row => row.state === "result" && (!ch || view !== "map" || row.channel === ch));
  const approvals = rows.filter(row => row.state === "decide");
  const activeRow = pick?.id ?? (showResults ? results[0]?.id : undefined);
  const selectWork = (id: string) => {
    setSelected(id);
    requestAnimationFrame(() => {
      if (!pane.current) return;
      const current = pane.current.querySelector<HTMLElement>(".yp-ov-dc.yp-on") ?? pane.current;
      if (window.matchMedia("(max-width: 1100px)").matches) {
        pane.current.focus({ preventScroll: true });
        current.scrollIntoView({ block: "start" });
      } else {
        pane.current.scrollTop = current === pane.current ? 0 : current.offsetTop - 12;
      }
    });
  };
  const mapRows = only ? rows.filter(row => row.state === only) : rows;
  const groups = OV_STATES.filter(group => only ? group.state === only : view === "board" ? group.state === "decide" || count(group.state) : group.state !== "blocked" || count("blocked"));
  const adopt = async (jobId: string, action?: "retry" | "close") => {
    if (!client) return;
    setAdopting(jobId);
    try {
      await client.adoptJob(jobId, action);
      if (action) await load();
      else window.dispatchEvent(new Event(YP_CONFIRM_EVENT));
    } catch (reason) { setError(errorMessage(reason)); } finally { setAdopting(""); }
  };
  const manage: ManageInbox = async change => {
    if (!client || !data?.inbox || managing || adopting) return false;
    setManaging(true); setReceipt("");
    try {
      const inbox = await client.changeInbox(classroom ? "classroom" : "main", { version: data.inbox.version, ...change });
      setData(current => current && (current.inbox?.version ?? 0) <= inbox.version ? { ...current, inbox } : current);
      setSelected(null);
      setReceipt(change.hide ? `${change.hide.length}건을 내 보관함으로 옮겼습니다.` : change.restore
        ? "내 결과함에 복원했습니다." : inbox.automatic ? "내 결과함 자동 정리를 켰습니다." : "내 결과함 자동 정리를 껐습니다.");
      window.dispatchEvent(new Event(YP_CONFIRM_EVENT));
      return true;
    } catch (reason) {
      setReceipt(errorMessage(reason));
      await load();
      return false;
    } finally { setManaging(false); }
  };
  const setChannel = (next: string | null) => { setSelected(null); updateFilters({ ch: next }); };
  const setView = (next: "now" | "list" | "board" | "map" | "record") => {
    updateFilters(next === "map" ? { view: next } : { view: next, ch: null, ...(next === "now" || next === "record" ? { queue: null } : {}) });
  };

  const rowButton = (row: OvRow, card = false) => <button key={row.id} type="button" className={`${card ? "yp-ov-card" : "yp-ov-row"}${activeRow === row.id ? " yp-on" : ""}`} data-s={row.state} onClick={() => selectWork(row.id)}>
    <span className="yp-ov-ch">{TOPIC_PLATFORMS[row.channel].label}</span>
    <span className="yp-ov-main"><b className="yp-ov-t">{row.title}</b><span className="yp-ov-stg">{row.stage}{card && row.assigneeId ? ` · ${who(row.assigneeId)}` : ""}</span></span>
    <span className="yp-ov-now"><Dot state={row.state} />{row.now}</span>
    {card ? null : <><span className="yp-ov-who">{who(row.assigneeId)}</span><ChevronRight size={14} className="yp-ov-go" aria-hidden="true" /></>}
  </button>;

  if (!client) return <p className="yp-hint" role="status">로그인을 확인하는 중이에요…</p>;
  const navigation = <OverviewHead classroom={classroom} tab={dashboard ? "channels" : "work"} todo={rows.filter(row => row.todo).length} />;
  const views = <div className="yp-seg2" role="group" aria-label="보기">{([["now", "할 일"], ["list", "목록"], ["board", "보드"], ["map", "지도"], ...(data?.canConfirm ? [["record", "컨펌 기록"]] as const : [])] as const).map(([key, label]) =>
    <button key={key} type="button" className={view === key ? "yp-on" : ""} aria-pressed={view === key} onClick={() => setView(key)}>{label}</button>)}</div>;
  if (dashboard) return <PublishingDashboard key={me} classroom={classroom} navigation={navigation} data={data} rows={rows} members={members} clock={clock} error={error}
    reload={load} token={accessToken} demo={demo} client={client} />;
  if (view === "now" || view === "record") return <div className="yp-ov">{navigation}
    {error ? <div className="yp-note yp-warn" role="alert"><div>{error} <button type="button" className="yp-lnk" onClick={() => void load()}>다시 불러오기</button></div></div> : null}
    {data && view === "record" ? data.canConfirm ? <ConfirmLog projects={data.projects} members={members} client={client} clock={clock} reload={load}>{views}</ConfirmLog>
      : <div className="yp-locked"><b>컨펌 기록은 회사 승인자만 볼 수 있어요</b></div>
      : data ? <NowWork rows={rows} projects={data.projects} members={members} client={client} me={me} clock={clock} canConfirm={data.canConfirm} reload={load}>{views}</NowWork> : error ? null : <p className="yp-hint" role="status">불러오는 중이에요…</p>}</div>;
  return <div className="yp-ov">
    {navigation}
    <div className="yp-pf-tabs yp-ov-tabs" role="group" aria-label="지금 상태">
      {OV_STATES.map(group => { const Icon = CARD_ICON[group.state];
        return <button key={group.state} type="button" className={`yp-pf yp-ov-s-${group.state}${only === group.state ? " yp-on" : ""}`} aria-pressed={only === group.state} disabled={!data}
          onClick={() => setOnly(only === group.state ? null : group.state)}>
          <Icon size={18} aria-hidden="true" /><span><b>{group.label} {count(group.state)}</b><small>{group.sub}</small></span></button>; })}
      <Link className="yp-pf yp-ov-s-done" href="/content/projects?filter=done"><CheckCircle2 size={18} aria-hidden="true" /><span><b>끝 {done}</b><small>내 영상 › 끝난 영상</small></span></Link>
    </div>
    {error ? <div className="yp-note yp-warn" role="alert"><div>{error} <button type="button" className="yp-btn yp-sm" onClick={() => void load()}>다시 불러오기</button></div></div> : null}
    {data?.threads === null && <p className="yp-hint" role="status">내 스레드를 불러오지 못해 확인 건수에서 빠졌어요. <button type="button" className="yp-btn yp-sm" onClick={() => void load()}>다시 불러오기</button></p>}
    {data && <WorkErrors rows={rows} incomplete={data.progress === null} />}
    {data?.inbox === null && <p className="yp-hint" role="status">내 보관함을 불러오지 못해 보관한 결과가 다시 보일 수 있습니다. 새로고침해 주세요.</p>}
    {only === "result" && data?.inbox && !includeTests && <ResultInboxTools inbox={data.inbox} results={results} archive={archive}
      manage={manage} busy={managing || !!adopting} incomplete={data.progress === null} />}
    {!!receipt && <p className="yp-inbox-status" role="status">{receipt}</p>}
    {data && !personal ? <StalledWork rows={rows} projects={data.projects} who={who} clock={clock} client={client} reload={load} /> : null}
    <div className="yp-ov-grid">
      <div className="yp-ov-body">
        <div className="yp-ov-tools"><label><input type="checkbox" checked={includeTests} onChange={e => setIncludeTests(e.target.checked)} /> 시험 포함</label>{only ? <button type="button" className="yp-btn yp-sm" onClick={() => setOnly(null)}>전체 보기</button> : <span />}
          {views}</div>
        {!data && !error ? <p className="yp-hint" role="status">불러오는 중이에요…</p>
          : view === "list" ? <div className="yp-ov-list">{groups.map(group => { const list = rows.filter(row => row.state === group.state);
              return <section key={group.state} aria-label={group.label}><h2 className="yp-ov-gh"><Dot state={group.state} />{group.label} <span>{list.length}</span><small>{group.sub}</small></h2>
                {list.length ? <div className="yp-ov-rows">{list.map(row => rowButton(row))}</div> : <p className="yp-ov-empty">없어요</p>}</section>; })}</div>
          // 지도 (시안 P3): the team in the middle, a branch per channel, a leaf per open piece of work. Never the default view.
          : view === "map" ? <div className={`yp-map${ch ? " yp-map-zoom" : ""}`}>
              <div className="yp-map-top">{watch ? <span className="yp-map-live" role="status"><span className="yp-map-pulse" aria-hidden="true" />지켜보는 중 · 마지막 갱신 {hhmmss(clock)}</span>
                : <span className="yp-map-tip">가지를 누르면 그 채널만 크게, 잎을 누르면 그 일이 오른쪽에 보여요</span>}
                <button type="button" className={`yp-btn yp-sm${watch ? " yp-on" : ""}`} aria-pressed={watch} onClick={() => setWatch(on => !on)}><Eye size={14} aria-hidden="true" />지켜보기</button></div>
              <div className="yp-map-tree">
                <div className="yp-map-root"><b>{filter?.label ?? "우리 팀"}</b><small>진행 중 {mapRows.length}</small></div>
                <div className="yp-map-branches">{mapBranches(mapRows).filter(branch => !ch || branch.channel === ch).map(branch =>
                  <section key={branch.channel} className="yp-map-branch" aria-label={TOPIC_PLATFORMS[branch.channel].label}>
                    <button type="button" className="yp-map-ch" aria-pressed={ch === branch.channel} onClick={() => setChannel(ch === branch.channel ? null : branch.channel)}>{TOPIC_PLATFORMS[branch.channel].label}<span>{branch.rows.length}</span></button>
                    <div className="yp-map-leaves">{branch.rows.length ? branch.rows.map(row => <button key={row.id} type="button" className={`yp-map-leaf${activeRow === row.id ? " yp-on" : ""}`} data-s={row.state} data-fresh={fresh.has(row.id) || undefined} onClick={() => selectWork(row.id)}>
                        <Dot state={row.state} /><b>{row.title}</b><small>{row.now}</small>{ch ? <small>{row.stage}{row.assigneeId ? ` · ${who(row.assigneeId)}` : ""}</small> : null}{fresh.has(row.id) ? <em>방금 바뀜</em> : null}</button>)
                      : <span className="yp-map-none">없어요</span>}</div>
                  </section>)}</div>
              </div>
            </div>
          // The board keeps 결정 always and drops empty columns so the rest fit beside the panel.
          : <div className="yp-ov-board">{groups.map(group => { const list = rows.filter(row => row.state === group.state);
              return <section key={group.state} className="yp-ov-col" aria-label={group.label}><h2 className="yp-ov-gh"><Dot state={group.state} />{group.label} <span>{list.length}</span></h2>{list.map(row => rowButton(row, true))}</section>; })}</div>}
        <form className="yp-ov-cmd" onSubmit={event => { event.preventDefault(); router.push(startHref(to, text.trim())); }}>
          <input className="yp-in" value={text} maxLength={200} onChange={event => setText(event.target.value)} aria-label="새로 만들 것" placeholder={`${TOPIC_PLATFORMS[to].label}에 새 일 시작하기 — 주제나 키워드`} />
          <select className="yp-in" value={to} onChange={event => setTo(event.target.value as TopicPlatform)} aria-label="어디에">{NEW_WORK.map(key => <option key={key} value={key}>{TOPIC_PLATFORMS[key].label}</option>)}</select>
          <button type="submit" className="yp-btn yp-pri" aria-label="시작하기"><ArrowUp size={16} aria-hidden="true" />시작</button>
        </form>
      </div>
      <aside className="yp-ov-pane" ref={pane} tabIndex={-1}
        aria-label={showResults ? "AI 결과 도착" : pick && pick.state !== "decide" ? "고른 일" : showChannelHistory ? "채널 현황" : "내 승인 필요"}>
        {showResults ? <ResultPane results={results} me={me} selected={selected} select={selectWork}
          back={only === "result" ? undefined : () => setSelected(null)} loading={!data} busy={!!adopting || managing} adopt={adopt}
          manage={data?.inbox && !includeTests ? manage : undefined} />
        : pick && pick.state !== "decide" ? <div className="yp-ov-detail">
          <div className="yp-ov-ph"><button type="button" className="yp-btn yp-sm yp-ghost" onClick={() => setSelected(null)} aria-label="상세 닫기"><ChevronLeft size={16} aria-hidden="true" /></button><div><h3>{pick.title}</h3><small>{TOPIC_PLATFORMS[pick.channel].label} · {pick.stage}</small></div></div>
          <div className="yp-ov-nowbox" data-s={pick.state}><span className="yp-ov-k">{OV_STATES.find(group => group.state === pick.state)?.label}</span><b>{pick.now}</b>
            {pick.job ? <ul className="yp-ov-log"><li>{hhmm(pick.job.requestedAt)} 맡김</li>{pick.job.claimedAt ? <li>{hhmm(pick.job.claimedAt)} AI가 가져감</li> : null}{pick.job.doneAt ? <li>{hhmm(pick.job.doneAt)} 결과 도착</li> : null}{pick.job.failReason ? <li><details><summary>오류 상세</summary><pre>{redactFailure(pick.job.failReason)}</pre></details></li> : null}</ul> : null}
            {pick.job?.report ? <Report report={pick.job.report} /> : null}</div>
          <PastJobs row={pick} />
          {pick.state === "blocked" && pick.job?.id && pick.job.status !== "done" && (pick.job.ownerId === me || profile?.role === "admin") && <div className="yp-row-btns">
            {!pick.job.executor && <button type="button" className="yp-btn yp-pri" disabled={Boolean(adopting)} onClick={() => void adopt(pick.job!.id!, "retry")}>다시 맡기기</button>}
            <button type="button" className="yp-btn" disabled={Boolean(adopting)} onClick={() => void adopt(pick.job!.id!, "close")}>작업 닫기</button></div>}
          {pick.assigneeId ? <p className="yp-ov-meta">담당 {who(pick.assigneeId)}</p> : null}
          <div><Link className="yp-btn yp-pri" href={pick.productionError ? "/content/make?project=" + encodeURIComponent(pick.id) : pick.href}>{pick.productionError ? "제작 화면 열기 →" : pick.state === "blocked" ? "화면에서 다시 맡기기 →" : "화면 열기 →"}</Link></div>
        </div> : showChannelHistory && ch ? <div className="yp-ov-detail">
          <div className="yp-ov-ph"><button type="button" className="yp-btn yp-sm yp-ghost" onClick={() => setChannel(null)} aria-label="지도 전체로 돌아가기"><ChevronLeft size={16} aria-hidden="true" /></button><div><h3>{TOPIC_PLATFORMS[ch].label}</h3><small>어제 · 오늘 · 다음</small></div></div>
          {[["어제", 1], ["오늘", 0]].map(([label, ago]) => { const log = data ? channelDay(mapRows, decisionsToday(data.projects, clock, ago as number, includeTests), ch, clock, ago as number) : [];
            return <div key={label} className="yp-map-day"><span className="yp-ov-k">{label}</span>{log.length ? <ul>{log.slice(0, 6).map(item => <li key={`${item.at}-${item.what}`}><small>{hhmm(item.at)}</small><span><b>{item.title}</b> · {item.what}</span></li>)}</ul> : <p className="yp-ov-empty">기록 없음</p>}</div>; })}
          <div className="yp-map-day"><span className="yp-ov-k">다음</span>{channelNext(mapRows, ch).length ? <ul>{channelNext(mapRows, ch).map(row => <li key={row.id}><Dot state={row.state} /><button type="button" className="yp-btn yp-sm" onClick={() => selectWork(row.id)}><b>{row.title}</b> · {row.now}</button></li>)}</ul> : <p className="yp-ov-empty">이어질 일이 없어요</p>}</div>
        </div> : <>
          <div className="yp-ov-ph"><div><h3>내 승인 필요 {approvals.length}</h3>
            <small>직접 컨펌할 요청만 표시합니다.</small></div></div>
          {approvals.map(row => {
            const project = row.gate ? projectOf(row.id) : undefined;
            const reason = project && row.gate && project.yp.gates[row.gate].requestedTo === me ? "내게 온 컨펌"
              : row.channel === "threads" ? "내 스레드 최종 검토" : row.assigneeId === me ? "내 담당" : "승인자 모두에게 온 컨펌";
            return <article key={row.id} className={`yp-ov-dc${activeRow === row.id ? " yp-on" : ""}`}>
              <span className="yp-ov-kd">{row.now.split(" · ")[0]}{row.now.includes(" · ") ? <span> · {row.now.split(" · ").slice(1).join(" · ")}</span> : null}</span><b className="yp-ov-dt">{row.title}</b><span className="yp-ov-meta">{reason} · {TOPIC_PLATFORMS[row.channel].label} · {row.stage}{row.assigneeId ? ` · 담당 ${who(row.assigneeId)}` : ""}</span>
              <PastJobs row={row} />
              <p className="yp-ov-hint">{project ? nextAction(project).text : "스레드 원고를 열어 최종 확인해 주세요."}</p>
              {project && row.gate && data?.canConfirm
                ? <ConfirmActions list project={project} gate={row.gate} client={client} onDone={() => void load()} />
                : <div className="yp-cf-opts"><Link className="yp-cf-opt" href={row.href}>{row.channel === "threads" ? "스레드 승인 화면 열기" : "컨펌하러 가기"}</Link></div>}
              {project && data?.canConfirm ? <Link className="yp-lnk yp-ov-open" href={row.href}>열어서 보기</Link> : null}
            </article>;
          })}
          {data && !approvals.length ? <p className="yp-ov-empty">지금 승인할 요청이 없습니다.</p> : null}
          {!personal && <><div className="yp-ov-today"><span className="yp-ov-k">오늘 내가 내린 결정</span>
            {decided.length ? <ul>{decided.map(item => <li key={`${item.href}-${item.at}`}><span className="yp-ov-ok">✓</span><span><Link className="yp-lnk" href={item.href}>{item.title}</Link><small>{hhmm(item.at)} · {item.what}</small></span></li>)}</ul> : <p className="yp-ov-empty">아직 없어요</p>}</div>
          <OpenAiCreditCard /></>}
        </>}
      </aside>
    </div>
  </div>;
}

// Only the selected result gets an action card, even when a large batch arrives.
function ResultPane({ results, me, selected, select, back, loading, busy, adopt, manage }: {
  manage?: ManageInbox;
  results: OvRow[]; me: string; selected: string | null; select: (id: string) => void;
  back?: () => void; loading: boolean; busy: boolean; adopt: (jobId: string) => Promise<void>;
}) {
  const index = Math.max(0, results.findIndex(row => row.id === selected));
  const row = results[index];
  const job = row?.job;
  return <>
    <div className="yp-ov-ph">
      {back && <button type="button" className="yp-btn yp-sm yp-ghost" onClick={back} aria-label="결과 닫기"><ChevronLeft size={16} aria-hidden="true" /></button>}
      <div><h3>AI 결과 도착 {results.length}</h3><small>내가 요청하거나 담당한 작업의 결과입니다.</small></div>
    </div>
    {results.length > 1 && <div className="yp-result-nav">
      <button type="button" className="yp-btn yp-sm" disabled={!index} onClick={() => select(results[index - 1].id)}><ChevronLeft size={16} aria-hidden="true" />이전 결과</button>
      <span aria-live="polite">{index + 1} / {results.length}</span>
      <button type="button" className="yp-btn yp-sm" disabled={index + 1 === results.length} onClick={() => select(results[index + 1].id)}>다음 결과<ChevronRight size={16} aria-hidden="true" /></button>
    </div>}
    {!row ? <p className="yp-ov-empty">{loading ? "결과를 불러오는 중입니다." : "새로 도착한 AI 결과가 없습니다."}</p> :
      <article key={row.id} className="yp-ov-dc yp-ov-result">
        <span className="yp-ov-kd">{job?.ownerId === me ? "내가 요청한 결과" : row.channel === "threads" ? "내 스레드 초안" : "내 담당 작업 결과"}</span>
        <b className="yp-ov-dt">{row.title}</b>
        <span className="yp-ov-meta">{TOPIC_PLATFORMS[row.channel].label} · {row.stage}{job && " · " + job.task}</span>
        {job?.report && <Report report={job.report} />}
        <PastJobs row={row} />
        {job?.id && job.report ? <>
          {manage && <button type="button" className="yp-btn yp-archive-one" disabled={busy}
            onClick={() => void manage({ hide: [job.id!] })}>나만 보관</button>}
          <div className="yp-cf-opts" role="group" aria-label="AI 결과">
            <button type="button" className="yp-cf-opt" disabled={busy} onClick={() => void adopt(job.id!)}><span aria-hidden="true">1</span>채택</button>
            <Link className="yp-cf-opt" href={row.href}><span aria-hidden="true">2</span>화면에서 고치거나 다시 맡기기</Link>
          </div>
          <small className="yp-ov-meta">채택하면 함께 보는 결과 목록에서 사라집니다. 컨펌은 별도로 진행합니다.</small>
          <Link className="yp-lnk yp-ov-open" href={row.href}>열어서 보기</Link>
        </> : <Link className="yp-btn yp-pri" href={row.href}>스레드 초안 열기</Link>}
      </article>}
  </>;
}
