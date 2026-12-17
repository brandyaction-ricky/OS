"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, CalendarClock, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, ExternalLink, Inbox, Search, X } from "lucide-react";
import { addDays } from "@/lib/youtube-channel-analytics";
import { channelDetail, type ChannelDetail } from "@/lib/youtube-process/channel-detail";
import { day, eventDate, kst, PLATFORMS, sevenDays, socialProblem, socialStatus, type Group, type Piece } from "@/lib/youtube-process/publishing";
import { OperationPicker, type OperationControl } from "./youtube-process-operation";
import { Item, Mark, labels, md, weekday } from "./youtube-process-publishing-items";
import "./youtube-process-channel-detail.css";

type Route = { channel: string; date: string; pane?: "tasks" };
type ViewProps = {
  control: OperationControl;
  classroom: boolean; route: Route; change: (route: Route) => void; close: () => void; groups: Group[];
  now: number; demo: boolean; ready: boolean; warning: ReactNode; sync: ReactNode;
};

// The fragment keeps the selected account out of requests. A channel change is one history entry,
// regardless of how many days or accounts the user looks at before going back.
function readRoute(): Route | null {
  const params = new URLSearchParams(location.hash.slice(1));
  const channel = params.get("channel")?.replace(/^(instagram|threads):@?([a-z0-9._]{1,30})$/i,
    (_, platform, handle) => (platform + ":@" + handle).toLowerCase());
  const date = params.get("date") || "";
  const valid = /^20\d\d-\d\d-\d\d$/.test(date) && Number.isFinite(Date.parse(date)) && addDays(date, 0) === date;
  return channel ? { channel, date: valid ? date : day(Date.now()), ...(params.get("pane") === "tasks" ? { pane: "tasks" } : {}) } : null;
}
const hash = (route: Route) => "#" + new URLSearchParams(route).toString();

export function useChannelView(selectedDay: string) {
  const router = useRouter();
  const [route, setRoute] = useState<Route | null>(null);
  const origin = useRef<{ trigger: HTMLElement; top: number; parents: [HTMLElement, number][] } | null>(null);
  useEffect(() => {
    const read = () => setRoute(readRoute());
    read();
    window.addEventListener("popstate", read);
    window.addEventListener("hashchange", read);
    return () => { window.removeEventListener("popstate", read); window.removeEventListener("hashchange", read); };
  }, []);
  useLayoutEffect(() => {
    if (route || !origin.current) return;
    const { trigger, parents, top } = origin.current;
    const id = requestAnimationFrame(() => {
      for (const [node, scroll] of parents) node.scrollTop = scroll;
      window.scrollTo({ top, behavior: "instant" });
      if (trigger.isConnected) trigger.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(id);
  }, [route]);
  const open = (channel: string, trigger: HTMLElement, date = selectedDay, work = false) => {
    const parents: [HTMLElement, number][] = [];
    for (let node = trigger.parentElement; node; node = node.parentElement) {
      if (node.scrollTop) parents.push([node, node.scrollTop]);
    }
    origin.current = { trigger, top: window.scrollY, parents };
    const next: Route = { channel, date, ...(work ? { pane: "tasks" } : {}) };
    window.history.pushState({ ypFromOverview: true }, "", hash(next));
    setRoute(next);
  };
  const change = (next: Route) => {
    window.history.replaceState({ ypFromOverview: !!window.history.state?.ypFromOverview }, "", hash(next));
    setRoute(next);
  };
  const close = (classroom: boolean) => {
    if (origin.current && window.history.state?.ypFromOverview) return window.history.back();
    if (classroom !== (new URLSearchParams(location.search).get("space") === "classroom")) {
      router.replace(classroom ? "/content/overview?space=classroom" : "/content/overview");
      return;
    }
    window.history.replaceState({}, "", location.pathname + location.search);
    setRoute(null);
  };
  return { route, open, change, close };
}

export function ChannelView({ control, classroom, route, groups, change, close, now, demo, ready, warning, sync }: ViewProps) {
  const group = groups.find(g => g.key === route.channel);
  const view = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    view.current?.focus({ preventScroll: true });
    view.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }, []);
  return <section className="yp-pulse yp-channel" tabIndex={-1} ref={view} aria-label="채널 상세">
    <div className="yp-pulse-top">
      <button className="yp-channel-back" type="button" onClick={close}><ArrowLeft size={17} /> {classroom ? "서브 채널로" : "전체 현황으로"}</button>
      {sync}
    </div>
    {warning}
    {!ready ? <p role="status">채널 기록을 불러오고 있어요…</p> : !group ?
      <div className="yp-pulse-panel yp-pulse-empty" role="status"><CircleAlert size={24} />
        <b>이 채널을 표시할 수 없어요</b>연결 상태와 열람 권한을 확인해 주세요.</div> : <>
      <header className="yp-channel-head">
        <div><h1 aria-live="polite"><Mark platform={group.platform} />{group.name}</h1>
          <p>{group.platform === "youtube" ? group.check?.at ?
            (group.check.empty ? "공개 영상 0편 · " : "공개 목록 확인 · ") + kst(group.check.at).replace("T", " ") + (group.check.truncated ? " · 최근 50편" : "")
            : group.check ? "공개 목록 조회 실패" : "공개 목록 미연결"
            : PLATFORMS[group.platform] + " · " + (group.socialCheck ? socialStatus(group.socialCheck) : "OS에 기록된 게시물 기준")}</p>
          {group.operation && group.operation.status !== "active" && <p>발행 누락 알림을 쉬고 있어요. 작업 오류는 계속 표시합니다.</p>}
        </div>
        <div className="yp-channel-actions">
          <OperationPicker group={group} control={control} />
          {group.check && !demo && <a href={"https://www.youtube.com/channel/" + group.check.channelId} target="_blank" rel="noopener noreferrer">유튜브 <ExternalLink size={14}/></a>}
          {group.socialCheck && socialProblem(group.socialCheck) && <Link href="/settings/account">계정 연결 확인</Link>}
          {group.platform === "instagram" && group.name.startsWith("@") && !demo &&
            <a href={"https://www.instagram.com/" + group.name.slice(1) + "/"} target="_blank" rel="noopener noreferrer">프로필 <ExternalLink size={14} /></a>}
          {group.platform === "threads" && group.name.startsWith("@") && !demo &&
            <a href={"https://www.threads.com/" + group.name} target="_blank" rel="noopener noreferrer">프로필 <ExternalLink size={14} /></a>}
          <label className="yp-channel-switch">채널 변경 <ChevronDown size={16} />
            <select aria-label="채널 변경" value={group.key} onChange={e => change({ ...route, channel: e.target.value })}>
              {Object.entries(PLATFORMS).map(([platform, label]) => {
                const options = groups.filter(g => g.platform === platform);
                return options.length ? <optgroup key={platform} label={label}>{options.map(g =>
                  <option key={g.key} value={g.key}>{g.name}</option>)}</optgroup> : null;
              })}
            </select>
          </label>
        </div>
      </header>
      <ChannelBody key={group.key} group={group} now={now} date={route.date} demo={demo} mobile={route.pane ?? "posts"}
        pick={(date, pane) => change({ channel: group.key, date, ...(pane === "tasks" ? { pane } : {}) })} />
    </>}
  </section>;
}

function Summary({ group, facts, date, today }: { group: Group; facts: ChannelDetail; date: string; today: string }) {
  const { selected: current, missingLong, missingShorts } = facts;
  const future = date > today;
  const unknown = current.incomplete && current.status !== "met";
  const left = [missingLong && "본편 " + missingLong + "편", missingShorts && "쇼츠 " + missingShorts + "편"].filter(Boolean).join(" · ");
  const target = current.target && !future && !unknown;
  const formats = [...new Set(facts.published.map(i => i.format))];
  const amount = future ? current.planned : current.count;
  return <section className="yp-pulse-panel yp-channel-summary" aria-label="선택일 발행 요약" aria-live="polite">
    <div className="yp-channel-kicker">{date === today ? "오늘 · " : ""}{md(date)} ({weekday(date)})
      {!!target && <b data-status={current.status}>{current.status === "met" ? <CircleCheck size={14} /> : null}{labels[current.status]}</b>}
    </div>
    <h2>{unknown && !amount ? group.socialCheck ? "게시 미확인" : "공개 미확인" : <>{future ? "예정" : unknown ? "확인된 게시" : "게시"} <strong>{amount}</strong>{group.platform === "youtube" ? "편" : "건"}</>}</h2>
    {target ? <>
      <div className="yp-channel-goals">{[["본편", current.long], ["쇼츠", current.shorts]].map(([label, n]) =>
        <div key={label}><span>{label} <b>{n} / {current.target}</b></span>
          <svg aria-hidden="true" className="yp-channel-track" width="100%">
            <rect data-met={Number(n) >= current.target} width={Math.min(100, 100 * Number(n) / current.target) + "%"} height="100%" rx="4" />
          </svg>
        </div>)}</div>
      <p>{left ? left + (date === today ? " 남음" : " 부족") : "본편과 쇼츠 목표를 모두 채웠어요."}</p>
    </> : unknown && group.socialCheck ? <p>{group.socialCheck.reason === "failed" ? "게시물을 불러오지 못했어요. 새로고침해 주세요."
      : socialProblem(group.socialCheck) ? "계정 연결 상태와 사용자 이름을 확인해 주세요." : "이 날짜는 일부 게시물이 조회 범위에서 빠질 수 있어요."}</p>
      : unknown ? <p>{group.check?.at ? "조회 범위 밖의 게시물은 집계에서 빠질 수 있어요." : group.check ? "새로고침으로 다시 확인해 주세요." : <>공개 여부를 확인하려면 <Link href="/settings/account">유튜브 연결</Link>이 필요해요.</>}</p>
      : <p>{future ? "발행 예정인 콘텐츠를 표시해요." : formats.length ? formats.map(f => f + " " + facts.published.filter(p => p.format === f).length).join(" · ") : "선택한 날짜에 게시 기록이 없어요."}</p>}
  </section>;
}

function Week({ facts, date, today, select, incomplete }: { incomplete: boolean; facts: ChannelDetail; date: string; today: string; select: (date: string) => void }) {
  const { week } = facts;
  const max = Math.max(1, ...week.map(d => d.count + d.planned));
  const planned = week.reduce((total, d) => total + d.planned, 0);
  const future = week[0].date > today;
  return <section className="yp-pulse-panel yp-channel-week" aria-label="채널별 주간 추이">
    <div className="yp-pulse-bar"><h2>7일간 {future ? "일정" : "게시"} <small>{future ? planned + "건" : incomplete && !facts.weekly.length ? "미확인" : (incomplete ? "확인된 " : "") + facts.weekly.length + "건"}{!future && planned > 0 ? " · 일정 " + planned + "건" : ""}</small></h2>
      <div><button type="button" aria-label="이전 7일" onClick={() => select(addDays(date,-7))}><ChevronLeft size={16} /></button>
        <b>{md(week[0].date)} – {md(week[6].date)}</b>
        <button type="button" aria-label="다음 7일" onClick={() => select(addDays(date,7))}><ChevronRight size={16} /></button>
        <button type="button" onClick={() => select(today)}>오늘</button></div>
    </div>
    <div className="yp-channel-bars">
      {week.map(d => {
        const label = [md(d.date), labels[d.status], d.count && "게시 " + d.count + "건", d.planned && "일정 " + d.planned + "건",
          d.incomplete && d.status !== "unknown" && "일부 미확인"].filter(Boolean).join(" · ");
        return <button key={d.date} type="button" aria-pressed={d.date === date} aria-label={label} title={label} onClick={() => select(d.date)}>
          <b>{d.status === "unknown" ? "?" : d.planned && !d.count ? <><CalendarClock size={13}/> {d.planned}</> : d.count || (d.date > today ? "–" : "0")}</b>
          <svg aria-hidden="true" className="yp-channel-column">
            <rect y={(1 - (d.count + d.planned) / max) * 100 + "%"} width="100%" height={d.planned * 100 / max + "%"} rx="3" />
            <rect y={(1 - d.count / max) * 100 + "%"} width="100%" height={d.count * 100 / max + "%"} rx="3" />
          </svg>
          <span>{weekday(d.date)} {Number(d.date.slice(8))}</span>
        </button>;
      })}
    </div>
    <div className="yp-channel-legend"><span>게시</span><span>일정</span>{week.some(d => d.status === "unknown") && <span>? 미확인</span>}</div>
  </section>;
}

function Results({ items, now, demo, empty }: { items: Piece[]; now: number; demo: boolean; empty: ReactNode }) {
  const [limit, setLimit] = useState(12);
  if (!items.length) return <div className="yp-pulse-empty"><Inbox size={23} />{empty}</div>;
  return <>
    <ul>{items.slice(0,limit).map(item => <Item key={item.id} item={item} now={now} compact demo={demo} />)}</ul>
    {items.length > limit && <button type="button" className="yp-channel-more" onClick={() => setLimit(n => n + 12)}>더 보기 · {items.length - limit}건 남음</button>}
  </>;
}

type Period = "published" | "weekly" | "history";
type Task = "errors" | "pending" | "notices" | "working" | "scheduled" | "held" | "dated";
type Pane = "posts" | "tasks";
function ChannelBody({ group, date, now, demo, mobile, pick }: { group: Group; date: string; now: number; demo: boolean; mobile: Pane; pick: (d: string, pane?: Pane) => void }) {
  const today = day(now);
  const diff = Math.round((Date.parse(date) - Date.parse(today)) / 86400000);
  const days = sevenDays(addDays(today, Math.ceil(diff / 7) * 7));
  const facts = channelDetail(group, date, days, now);
  const [period, setPeriod] = useState<Period>("published");
  const [task, setTask] = useState<Task>("pending");
  const [query, setQuery] = useState("");
  const [format, setFormat] = useState("");
  const setMobile = (pane: Pane) => pick(date, pane);
  const records = date > today ? facts.selected.records.filter(p => p.state !== "held") : facts.published;
  const all = period === "published" ? records : facts[period];
  const formats = [...new Set(all.map(p => p.format))];
  const key = query.trim().toLocaleLowerCase();
  const matches = all.filter(item => (!format || format === item.format) && (!key || item.title.toLocaleLowerCase().includes(key)));
  const selectPeriod = (value: Period) => { setPeriod(value); setQuery(""); setFormat(""); };
  const selectDay = (d: string) => { pick(d); selectPeriod("published"); if (task === "dated") setTask("pending"); };
  const periods = [["published", date === today ? "오늘" : md(date), records.length], ["weekly", "7일", facts.weekly.length], ["history", "불러온 기록", facts.history.length]] as const;
  const tasks = [["pending", "전체"], ["errors", "작업 오류"], ["notices", "확인 필요"], ["working", "제작 중"], ["scheduled", "예약·예정"], ["held", "보류"]] as const;
  const activeTask = task === "dated" || (task === "held" && !facts.held.length) ? "pending" : task;
  const unverified = facts.selected.incomplete;
  const weekIncomplete = facts.week.some(d => d.incomplete);
  const historyMissing = group.socialCheck ? !!socialProblem(group.socialCheck) || !!group.socialCheck.truncated : group.platform === "youtube" && !group.check?.at;
  const missing = (value: Period) => value === "published" ? unverified : value === "weekly" ? weekIncomplete : historyMissing;
  const next = facts.scheduled[0];
  const dueOnDate = facts.pending.filter(p => eventDate(p) === date);
  const showDated = task === "dated" && dueOnDate.length > 0;
  const selectedTasks = showDated ? dueOnDate : facts[activeTask];
  return <>
    <div className="yp-channel-glance">
      <Summary group={group} facts={facts} date={date} today={today} />
      <Week incomplete={weekIncomplete} facts={facts} date={date} today={today} select={selectDay}/>
    </div>
    <div className="yp-channel-mobile" role="group" aria-label="채널 상세 보기">
      <button type="button" aria-pressed={mobile === "posts"} onClick={() => setMobile("posts")}>발행 기록</button>
      <button type="button" aria-pressed={mobile === "tasks"} onClick={() => setMobile("tasks")}>진행 작업 {facts.pending.length}
        {facts.errors.length ? <b>오류 {facts.errors.length}</b> : facts.notices.length ? <b>확인 {facts.notices.length}</b> : null}</button>
    </div>
    <div className="yp-channel-body" data-mobile={mobile}>
      <section className="yp-pulse-panel yp-channel-posts" aria-label="채널 발행 기록">
        <div className="yp-channel-title"><h2>{period === "published" && date > today ? "발행 예정" : "발행 기록"}</h2>
          <div className="yp-pulse-filters" role="group" aria-label="발행 기간">
            {periods.map(([value, label, count]) => <button type="button" key={value} aria-pressed={period === value} onClick={() => selectPeriod(value)}>
              {label} <b>{missing(value) && !count ? "–" : count}</b></button>)}</div>
        </div>
        <div className="yp-channel-search">
          <label className="yp-pulse-search"><Search size={15} /><input type="search" aria-label="채널 내 제목 검색" placeholder="제목으로 검색" value={query} onChange={e => setQuery(e.target.value)} /></label>
          {formats.length > 1 && <select aria-label="콘텐츠 형식" value={format} onChange={e => setFormat(e.target.value)}>
            <option value="">모든 형식</option>{formats.map(f => <option key={f}>{f}</option>)}</select>}
        </div>
        {period === "published" && date <= today && dueOnDate.length > 0 && <div className="yp-channel-agenda">
          <CalendarClock size={15} />{md(date)} 일정 {dueOnDate.length}건{dueOnDate.some(i => !i.skipDeadline) ? " · 게시 미확인" : ""}
          <button type="button" onClick={() => { setTask("dated"); setMobile("tasks"); }}>작업 보기 <ChevronRight size={14}/></button>
        </div>}
        <Results key={period + date + key + format} items={matches} now={now} demo={demo} empty={query || format ?
          <><b>일치하는 기록이 없어요</b><button type="button" onClick={() => selectPeriod(period)}><X size={13} /> 검색 조건 해제</button></>
          : <><b>{missing(period) ? group.socialCheck ? "게시 여부를 확인하지 못했어요" : "공개 여부를 확인하지 못했어요" : date > today && period === "published" ? "예정된 콘텐츠가 없어요" : group.check?.empty ? "현재 공개된 영상이 없어요" : "게시 기록이 없어요"}</b>
            {period !== "history" && !!facts.history.length && <button type="button" onClick={() => selectPeriod("history")}>최근 게시물 보기 <ChevronRight size={14}/></button>}</>} />
      </section>
      <section className="yp-pulse-panel yp-channel-tasks" aria-label="채널 진행 작업">
        <div className="yp-channel-title"><h2>진행 작업 <small>{facts.pending.length}</small></h2><span>현재 기준</span></div>
        <div className="yp-pulse-filters" role="group" aria-label="작업 상태">
          {tasks.filter(([id]) => id !== "held" || facts.held.length > 0).map(([id, label]) =>
            <button key={id} type="button" data-task={id} aria-pressed={!showDated && activeTask === id} onClick={() => setTask(id)}>{label}{id !== "pending" && <b>{facts[id].length}</b>}</button>)}
        </div>
        {showDated && <button type="button" className="yp-channel-next" onClick={() => setTask("pending")}>{md(date)} 일정만 표시 <X size={14} /> 해제</button>}
        {next && !showDated && activeTask === "pending" && <button type="button" className="yp-channel-next" onClick={() => setTask("scheduled")}>
          <CalendarClock size={16}/><b>다음 일정</b><span>{md(eventDate(next))} {kst(next.due).slice(11)} · {next.title}</span><ChevronRight size={14} /></button>}
        <Results key={showDated ? "dated" : activeTask} items={selectedTasks} now={now} demo={demo} empty={<>
          <b>{task === "errors" ? "현재 작업 오류가 없어요" : task === "notices" ? "확인이 필요한 작업이 없어요" : task === "scheduled" ? "예정된 발행이 없어요" : task === "working" ? "제작 중인 콘텐츠가 없어요" : "진행 중인 작업이 없어요"}</b>
          {task !== "pending" && facts.pending.length ? <button type="button" onClick={() => setTask("pending")}>진행 작업 전체 보기</button> : <Link href="/content/schedule">일정 열기 <ChevronRight size={14} /></Link>}</>} />
      </section>
    </div>
  </>;
}
