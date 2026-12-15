"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowUpRight, AtSign, BookOpenText, CalendarClock, ChartNoAxesCombined, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, Clock3, Clapperboard, ExternalLink, Files, Instagram, Languages, ListVideo, Play, RefreshCw, Search, X, Youtube } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { addDays } from "@/lib/youtube-channel-analytics";
import { attention, buildChannels, cell, day, EMPTY_FEED, eventDate, kst, late, PLATFORMS, sevenDays, type Feed, type Group, type Piece, type Platform } from "@/lib/youtube-process/publishing";
import { demoFeed } from "@/lib/youtube-process/publishing-demo";
import type { YpProject } from "@/lib/youtube-process/project";
import type { OvRow } from "@/lib/youtube-process/overview";
import type { YpClient, YpMember } from "./youtube-process-data";
import "./youtube-process-publishing.css";

const md = (date: string) => date ? Number(date.slice(5, 7)) + "/" + Number(date.slice(8, 10)) : "";
const weekday = (date: string) => "일월화수목금토"[new Date(date + "T00:00:00Z").getUTCDay()];
const labels = { met: "루틴 달성", missed: "목표 미달", pending: "진행 중", published: "게시 기록", empty: "기록 없음", unknown: "미확인", planned: "예정" };
const modes = { all: "발행·일정", ongoing: "진행·확인", week: "주간 게시", published: "게시 완료", planned: "예약·예정", work: "제작 중", notice: "확인 필요" };
type Mode = keyof typeof modes;
const icons = { youtube: Youtube, instagram: Instagram, threads: AtSign, x: X, other: Files };
function Mark({ platform }: { platform: Platform }) {
  const Icon = icons[platform];
  return <span className="yp-pulse-icon" data-platform={platform} title={PLATFORMS[platform]}><Icon size={17} aria-hidden="true" /><span className="yp-pulse-sr">{PLATFORMS[platform]}</span></span>;
}

function Cover({ item, demo }: { item: Piece; demo: boolean }) {
  const [failed, setFailed] = useState(false);
  if (item.image && !failed) {
    // The thumbnail is a public YouTube asset. It is neither signed nor requested for drafts.
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="yp-pulse-cover" src={item.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
  }
  const example = demo && item.state === "published";
  const economy = item.account.includes("경제");
  const language = item.account.includes("언어");
  const Icon = example && economy ? ChartNoAxesCombined : example && language ? Languages : item.platform === "youtube" ? (example ? Play : Clapperboard) : icons[item.platform];
  return <span className="yp-pulse-cover" aria-hidden="true" data-cover={example ? economy ? "econ" : language ? "lang" : item.platform : "plain"}>
    <Icon size={example ? 24 : 17} /><b>{example && economy ? "돈 공부" : example && language ? "말 공부" : item.format}</b>
  </span>;
}

function Item({ item, now, demo }: { item: Piece; now: number; demo: boolean }) {
  const publicPost = item.state === "published";
  const date = kst(publicPost ? item.at : item.due || item.at);
  const delayed = late(item, now);
  const status = delayed ? (item.state === "scheduled" ? "예약 시각 지남" : "예정일 지남") :
    ({ published: "게시", planned: "예정", scheduled: "예약", review: "검토", blocked: "막힘", unverified: "미확인", held: "보류", work: "작업 중", ai: "AI 작업" })[item.state];
  const state = delayed ? "blocked" : item.state;
  const step = /^(\d+)\/(\d+) · /.exec(item.stage);
  return <li className="yp-pulse-piece" data-state={state}>
    <Cover item={item} demo={demo} />
    <div>
      <div className="yp-pulse-meta"><Mark platform={item.platform} /><span>{item.account} · {item.format}</span>
        <time>{date.slice(0, 10) !== day(now) && md(date)} {date.slice(11)}</time></div>
      {item.url ? <a className="yp-pulse-title" href={item.url} target="_blank" rel="noopener noreferrer">{item.title} <ExternalLink size={13} /></a>
        : item.href ? <Link className="yp-pulse-title" href={item.href}>{item.title} <ArrowUpRight size={14} /></Link> : <strong>{item.title}</strong>}
      <div className="yp-pulse-detail"><b>{status}</b>
        <span>{publicPost ? item.source : item.stage}{item.author ? " · " + item.author : ""}</span>
        {item.url && item.href && <Link href={item.href}>작업 열기</Link>}
      </div>
      {step && Number(step[2]) <= 12 && <div className="yp-pulse-step" aria-hidden="true">
        {Array.from({ length: Number(step[2]) }, (_, i) => <i key={i} data-done={i < Number(step[1])} />)}
      </div>}
    </div>
  </li>;
}

interface Props {
  navigation: ReactNode; data: { projects: YpProject[] } | null; rows: OvRow[]; members: YpMember[]; clock: number;
  error: string; reload: () => Promise<void>; token: string | null; demo: boolean; client: YpClient;
}

function useFeed({ client, token, demo, clock }: Props) {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const last = useRef(0);
  const generation = useRef(0);
  const read = useCallback(async () => {
    const version = ++generation.current;
    setLoading(true);
    last.current = Date.now();
    try {
      let next: Feed;
      if (demo) {
        const schedule = await client.schedule();
        next = demoFeed(Date.now());
        next.entries = schedule.entries;
        next.plans = schedule.items.map(i => ({ id: i.project.id, date: i.uploadPlan, intended: i.publishAt }));
      } else {
        if (!token) return;
        next = await apiRequest<Feed>("/api/v1/content/youtube/overview/feed", { token });
      }
      if (version === generation.current) { setFeed(next); setFailed(false); }
    } catch {
      if (version === generation.current) setFailed(true);
    } finally {
      if (version === generation.current) setLoading(false);
    }
  }, [client, token, demo]);
  useEffect(() => {
    void read();
    const version = generation.current;
    return () => { generation.current = Math.max(version, generation.current) + 1; };
  }, [read]);
  useEffect(() => {
    if (clock - last.current > 50000 && !loading) void read();
  }, [clock, read, loading]);
  return { feed, loading, failed, read };
}

const groupTitle = (g: Group) => g.name === "계정 미지정" ? PLATFORMS[g.platform] : g.name;
const inWork = (p: Piece) => p.state === "ai" || p.state === "work";
const pending = (p: Piece, now: number) => !!p.due && !late(p, now) && !["published", "held"].includes(p.state);

export function PublishingDashboard(props: Props) {
  const { data, navigation, rows, members, clock, error, demo, reload } = props;
  const { feed, loading, failed, read } = useFeed(props);
  const today = day(clock);
  const [offset, setOffset] = useState(0);
  const [date, setDate] = useState("");
  const [key, setKey] = useState("");
  const [platform, setPlatform] = useState<Platform | "all">("all");
  const [mode, setMode] = useState<Mode>("all");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(20);
  const detail = useRef<HTMLElement>(null);
  const selectedDay = date || today;
  const days = sevenDays(addDays(today, offset));
  const groups = useMemo(() => buildChannels(feed ?? EMPTY_FEED, data?.projects ?? [], rows, new Map(members.map(m => [m.id, m.name])), clock, demo), [feed, data, rows, members, clock, demo]);
  const visible = groups.filter(g => platform === "all" || g.platform === platform);
  const selected = visible.find(g => g.key === key);
  const items = visible.flatMap(g => g.items);
  const ready = !!feed || failed;
  const countFor = (which: Mode, p: Piece) => which === "published" ? p.state === "published" && eventDate(p) === selectedDay
    : which === "notice" ? attention(p, clock) : which === "work" ? inWork(p) : which === "planned" ? pending(p, clock)
    : which === "ongoing" ? p.state !== "published" && p.state !== "held"
    : which === "week" ? p.state === "published" && days.includes(eventDate(p)) : eventDate(p) === selectedDay;
  const channelItems = selected?.items ?? items;
  const filters = [
    { id: "all", label: selectedDay === today ? "오늘" : md(selectedDay) },
    { id: "week", label: "7일 게시" },
    { id: "ongoing", label: "진행·확인" },
  ] as const;
  const search = query.trim().toLowerCase();
  const pieces = channelItems.filter(p => (search && mode === "all" ? true : countFor(mode, p))
    && (!search || [p.title, p.account, p.stage, p.author, p.format].join(" ").toLowerCase().includes(search)));
  const score = (item: Piece) => mode === "work" ? Number(item.state !== "ai") : eventDate(item) === selectedDay ? item.state === "published" ? 0 : 1 : attention(item, clock) ? 2 : item.state === "ai" ? 3 : 4;
  pieces.sort((a, b) => mode === "week" || (mode === "all" && search) ? (Date.parse(b.at || b.due || "") || 0) - (Date.parse(a.at || a.due || "") || 0)
    : mode === "planned" ? (a.due ?? "").localeCompare(b.due ?? "") :
    score(a) - score(b) || (b.at || "").localeCompare(a.at || ""));
  const metrics = [
    { mode: "published", name: selectedDay === today ? "오늘 게시" : md(selectedDay) + " 게시", Icon: CircleCheck },
    { mode: "planned", name: "예약·예정", Icon: CalendarClock },
    { mode: "work", name: "제작 중", Icon: Clapperboard },
    { mode: "notice", name: "확인 필요", Icon: CircleAlert },
  ] as const;
  const jump = () => {
    setLimit(20);
    setQuery("");
    if (window.matchMedia("(max-width: 1100px)").matches) detail.current?.scrollIntoView({ block: "start" });
    detail.current?.focus({ preventScroll: true });
  };
  const choose = (group: string, d: string, showWork = false) => {
    setKey(group); setDate(d === today ? "" : d); setMode(showWork ? "ongoing" : "all"); jump();
  };
  const move = (by: number) => {
    const next = by === 0 ? 0 : offset + by;
    setOffset(next); setQuery(""); setDate(next ? addDays(today, next) : ""); setMode("all"); setLimit(20);
    if (!next) setKey("");
  };
  const faults = [...(feed?.warnings ?? []), ...(error ? ["제작 목록을 새로 읽지 못했어요."] : []), ...(failed ? ["게시 내역 새로고침 실패"] : [])];
  const routines = visible.filter(g => g.target && g.from && selectedDay >= g.from && selectedDay <= today).map(g => cell(g, selectedDay, today));
  const missing = routines.filter(c => !c.verified && c.status !== "met").length;
  const activeCell = selected && cell(selected, selectedDay, today);
  const scope = search && mode === "all" ? "검색 결과" : mode === "week" ? md(days[0]) + " – " + md(days[6]) : mode === "all" || mode === "published" ? selectedDay === today ? "오늘" : md(selectedDay) : "전체 기간";
  return <div className="yp-pulse">
    <div className="yp-pulse-top">{navigation}
      <div className="yp-pulse-time">
        <span>{demo ? "예시 데이터 · " : ""}한국 시간 {md(today)} {kst(clock).slice(11)}</span>
        <button type="button" className="yp-btn yp-sm" aria-label="현황 새로고침" disabled={loading} onClick={() => { void read(); void reload(); }}><RefreshCw size={14} />{loading ? "조회 중" : "새로고침"}</button>
      </div>
    </div>
    <div className="yp-pulse-platforms" role="group" aria-label="플랫폼 필터">
      <button type="button" aria-pressed={platform === "all"} onClick={() => { setPlatform("all"); setKey(""); setLimit(20); setQuery(""); }}>전체</button>
      {(Object.keys(PLATFORMS) as Platform[]).filter(p => groups.some(g => g.platform === p)).map(p =>
        <button key={p} type="button" aria-pressed={platform === p} onClick={() => { setPlatform(p); setKey(""); setLimit(20); setQuery(""); }}><Mark platform={p} />{PLATFORMS[p]}</button>)}
      <Link href="/content/schedule"><CalendarClock size={15} /> 일정 열기</Link>
    </div>
    {faults.length > 0 && <div className="yp-pulse-warn" role="alert">일부 기록 미확인 · {faults.join(" · ")}{failed && feed ? " 이전 내역을 표시합니다." : ""}</div>}
    {!ready ? <p role="status">채널과 게시 기록을 확인하고 있어요…</p> : <>
      <div className="yp-pulse-metrics">
        {metrics.map(({ mode: value, name, Icon }) => {
          const matching = items.filter(p => countFor(value, p));
          const n = matching.length;
          const sub = value === "published" ? (n ? new Set(matching.map(i => i.channel)).size + "개 채널" : "확인된 기록 기준")
            : value === "work" ? "AI 작업 " + matching.filter(i => i.state === "ai").length + "건"
            : value === "planned" ? "예약 " + matching.filter(i => i.state === "scheduled").length + "건"
            : "막힘 " + matching.filter(i => i.state === "blocked").length + " · 기한 지남 " + matching.filter(i => late(i, clock)).length;
          return <button key={value} type="button" data-kind={value} aria-pressed={mode === value}
            onClick={() => { setKey(""); setMode(mode === value ? "all" : value); jump(); }}>
            <span><Icon size={17} />{name}</span><strong>{!n && (faults.length || !data) ? "—" : n}</strong><small>{sub}</small>
          </button>;
        })}
      </div>
      <div className="yp-pulse-grid">
        <section className="yp-pulse-panel" aria-label="채널별 발행표">
          <div className="yp-pulse-bar"><h2>채널별 발행</h2>
            <div><button type="button" aria-label="이전 7일" onClick={() => move(-7)}><ChevronLeft size={16} /></button>
              <b>{md(days[0])} – {md(days[6])}</b>
              <button type="button" aria-label="다음 7일" onClick={() => move(7)}><ChevronRight size={16} /></button>
              <button type="button" onClick={() => move(0)}>오늘</button>
            </div>
          </div>
          {routines.length > 0 && <div className="yp-pulse-routine"><span><ListVideo size={16} />{selectedDay === today ? "오늘" : md(selectedDay)} 교실 루틴</span>
            <b>{routines.filter(c => c.status === "met").length} / {routines.length} 달성</b>
            {missing > 0 && <small>미확인 {missing}</small>}
            <span aria-hidden="true">{routines.map((value, i) => <i key={i} data-status={value.status} />)}</span></div>}
          <div className="yp-pulse-matrix">
            <div className="yp-pulse-row yp-pulse-days"><button type="button" onClick={() => choose("", selectedDay)}>전체 채널</button>
              {days.map(d => <button type="button" key={d} aria-label={md(d) + " 전체 채널"} aria-pressed={selectedDay === d} onClick={() => choose("", d)}>{weekday(d)}<b>{Number(d.slice(8))}</b></button>)}
              <span>일정 / 상태</span>
            </div>
            {visible.map(g => {
              const picked = selected?.key === g.key;
              const current = cell(g, selectedDay, today);
              const unlinked = g.platform === "youtube" && !g.check?.at;
              const ongoing = g.items.filter(i => inWork(i)).length;
              const notices = g.items.filter(i => attention(i, clock)).length;
              const left = [current.long < current.target && "본편 " + (current.target - current.long), current.shorts < current.target && "쇼츠 " + (current.target - current.shorts)].filter(Boolean);
              const caption = current.target && selectedDay <= today ? current.status === "met" ? "달성" : !current.verified ? "미확인" : current.status === "missed" ? "목표 미달" : left.length === 2 ? "진행 중" : left[0] + " 남음"
                : notices ? "확인 " + notices : ongoing ? "제작 " + ongoing : unlinked ? (g.check ? "조회 실패" : "미연결") : current.count ? current.count + "건 게시" : "—";
              return <div className="yp-pulse-row" data-picked={picked} key={g.key}>
                <button className="yp-pulse-name" type="button" aria-pressed={picked} onClick={() => choose(picked ? "" : g.key, selectedDay, !picked && !current.records.length && !!(notices || ongoing))}>
                  <Mark platform={g.platform} /><span>{groupTitle(g)}{g.name === "계정 미지정" ? <small>계정 미지정</small> : null}</span>
                </button>
                {days.map(d => {
                  const c = cell(g, d, today);
                  const info = [groupTitle(g), md(d), labels[c.status], c.count ? "게시 " + c.count + "건" : "", c.planned ? "일정 " + c.planned + "건" : ""].filter(Boolean).join(" · ");
                  return <button type="button" key={d} className="yp-pulse-cell" data-status={c.status} aria-label={info} title={info}
                    aria-pressed={picked && selectedDay === d} onClick={() => choose(g.key, d)}>
                    {c.count || (c.planned ? <Clock3 size={14} /> : c.status === "unknown" ? "?" : c.status === "missed" || c.status === "pending" ? "0" : "·")}
                    {!!(c.count && c.planned) && <i />}
                  </button>;
                })}
                <span className="yp-pulse-caption" data-status={current.status}>{caption}</span>
              </div>;
            })}
          </div>
          <div className="yp-pulse-legend">
            <span><i data-status="published" />게시 수</span><span><i data-status="met" />달성</span><span><i data-status="pending" />진행 중</span>
            <span><i data-status="missed" />미달</span><span><Clock3 size={12} />예정</span><span>? 미확인</span>
          </div>
          <details className="yp-pulse-sources"><summary>집계 기준과 연결 상태</summary>
            <p>날짜는 한국 시간입니다. 유튜브는 공개 목록에서 확인된 영상만, 소셜은 게시 주소와 시간이 있는 기록만 셉니다. 게시 기록이 없는 날은 점으로, 공개 목록을 확인할 수 없는 날은 물음표로 표시합니다.</p>
            {visible.some(g => g.target) && <p>채널별로 본편과 쇼츠 편수를 각각 셉니다. 주제와 본편 연결은 별도 검수가 필요합니다. 발행일이 끝나기 전에는 미달로 판정하지 않습니다.</p>}
            {visible.filter(g => g.target).map(g => <div key={g.key}>{g.name} · {g.from}부터 매일 본편과 쇼츠 각 {g.target}편</div>)}
            <p>유튜브는 채널별 최신 공개 영상 최대 50편을 15분 단위로 조회합니다. 형식 기록이 없으면 3분 이하를 쇼츠로 추정합니다. 다른 채널은 OS에 기록된 일정과 게시 내역을 표시합니다.</p>
            <p>소셜의 게시 확인 예약은 직접 게시할 시간입니다. 제작·예약·확인 필요는 현재 작업 기준이며 한 작업이 여러 조건에 해당할 수 있습니다. OS에 전달되지 않은 외부 AI 작업은 보이지 않습니다. 시험 작업은 제외됩니다.</p>
            {visible.filter(g => g.platform === "youtube").map(g => <div key={g.key}>{g.name} · {g.check?.at ? kst(g.check.at).replace("T", " ") + " 확인" : g.check ? "공개 목록 조회 실패" : "공개 목록 미연결"}</div>)}
            <Link href="/content/links">채널/링크 관리 열기 <ArrowUpRight size={13} /></Link>
          </details>
        </section>
        <section className="yp-pulse-panel yp-pulse-feed" tabIndex={-1} ref={detail} aria-label="콘텐츠 상세">
          <div className="yp-pulse-bar"><h2 aria-live="polite">{scope} · {selected ? groupTitle(selected) : modes[mode]} <small>{pieces.length}</small></h2>
            {(selected || mode !== "all" || query) && <button type="button" onClick={() => { setKey(""); setMode("all"); setQuery(""); setLimit(20); }}><X size={14} /> 해제</button>}
          </div>
          {selected && <div className="yp-pulse-focus">
            {activeCell?.target ? <b>본편 {activeCell.long}/{activeCell.target} · 쇼츠 {activeCell.shorts}/{activeCell.target}</b> : null}
            {selected.platform === "youtube" && <span>{selected.check?.at ? "유튜브 " + kst(selected.check.at).slice(11) + " 확인" : "공개 목록 미확인"}</span>}
            {selected.check && <a href={"https://www.youtube.com/channel/" + selected.check.channelId} target="_blank" rel="noopener noreferrer" hidden={demo}>채널 열기 ↗</a>}
          </div>}
          <div className="yp-pulse-filters" role="group" aria-label="콘텐츠 범위">
            {filters.map(f => <button key={f.id} type="button" aria-pressed={mode === f.id && !search}
              onClick={() => { setMode(f.id); setLimit(20); setQuery(""); }}>{f.label} <b>{channelItems.filter(i => countFor(f.id, i)).length}</b></button>)}
          </div>
          <label className="yp-pulse-search"><Search size={16} /><input type="search" value={query} onChange={e => { setQuery(e.target.value); setLimit(20); }} aria-label="콘텐츠 검색" placeholder="제목, 채널, 담당자 검색" /></label>
          <div className="yp-pulse-results" key={key + platform + selectedDay + mode + query}>
            {pieces.length ? <ul>{pieces.slice(0, limit).map(p => <Item key={p.id} item={p} now={clock} demo={demo} />)}</ul> : <div className="yp-pulse-empty"><BookOpenText size={24} />
              <b>{search ? "검색 결과가 없어요" : "표시할 기록이 없어요"}</b>
              {selected?.platform === "youtube" && !activeCell?.verified && selectedDay <= today && !search ? "공개 여부를 확인하지 못했어요." : mode === "all" && channelItems.some(i => countFor("ongoing", i)) ? "진행·확인에서 작업 중인 콘텐츠를 볼 수 있어요." : "다른 날짜나 채널을 선택해 보세요."}
            </div>}
            {pieces.length > limit && <button className="yp-btn" type="button" onClick={() => setLimit(n => n + 20)}>더 보기 ({pieces.length - limit})</button>}
          </div>
        </section>
      </div>
    </>}
  </div>;
}
