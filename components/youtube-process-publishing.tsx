"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Layers, ArrowUpRight, ArrowUp, BookOpenText, CalendarClock, ChevronLeft, ChevronRight, CircleAlert, CircleX, CircleCheck, Clock3, Clapperboard, ListVideo, RefreshCw, Search, X } from "lucide-react";
import { ApiRequestError, apiRequest } from "@/lib/api-client";
import { addDays } from "@/lib/youtube-channel-analytics";
import { attention, buildChannels, cell, day, eventDate, incompleteDay, kst, late, PLATFORMS, sevenDays, socialProblem, socialStatus, unresolvedChannel, upcoming, workError, type Feed, type Piece, type Platform } from "@/lib/youtube-process/publishing";
import type { ChannelOperation } from "@/lib/youtube-process/operations";
import { demoOperation, setDemoOperation, OperationPicker, operationLabels, type OperationControl } from "./youtube-process-operation";
import { demoFeed } from "@/lib/youtube-process/publishing-demo";
import type { YpProject } from "@/lib/youtube-process/project";
import type { OvRow } from "@/lib/youtube-process/overview";
import type { YpClient, YpMember } from "./youtube-process-data";
import { groupTitle, Item, labels, Mark, md, weekday } from "./youtube-process-publishing-items";
import { ChannelView, useChannelView } from "./youtube-process-channel-detail";
import "./youtube-process-publishing.css";

const modes = { all: "발행·일정", ongoing: "진행·확인", week: "주간 게시", published: "게시 완료", planned: "예약·예정", work: "제작 중", notice: "확인 필요", errors: "작업 오류" };
type Mode = keyof typeof modes;

interface Props {
  classroom: boolean; navigation: ReactNode; data: { projects: YpProject[]; progress?: object | null } | null; rows: OvRow[]; members: YpMember[]; clock: number;
  error: string; reload: () => Promise<void>; token: string | null; demo: boolean; client: YpClient;
}

function useFeed({ client, token, demo, clock }: Props) {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState("");
  const [feedback, setFeedback] = useState<{ text: string; failed: boolean } | null>(null);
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
        next.canManageOperations = true;
        next.operations = Object.fromEntries(buildChannels(next, [], [], new Map(), Date.now(), true)
          .filter(g => g.platform === "youtube" || g.name.startsWith("@")).map(g => [g.key, demoOperation(g.key)]));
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
  useEffect(() => {
    if (!feedback || feedback.failed) return;
    const timeout = window.setTimeout(() => setFeedback(null), 4000);
    return () => window.clearTimeout(timeout);
  }, [feedback]);

  const control: OperationControl = {
    editable: !!feed?.canManageOperations && !feed.operationsUnavailable && !failed,
    saving,
    async change(group, status) {
      const previous = group.operation;
      if (!previous || previous.status === status || !control.editable || saving || (!demo && !token)) return;
      setSaving(group.key);
      setFeedback(null);
      try {
        let operation: ChannelOperation;
        if (demo) {
          operation = { status, version: previous.version + 1, since: new Date().toISOString() };
          setDemoOperation(group.key, operation);
        } else {
          const result = await apiRequest<{ operation: ChannelOperation }>("/api/v1/content/youtube/overview/operations", {
            method: "PUT", token, body: JSON.stringify({ key: group.key, status, version: previous.version }),
          });
          operation = result.operation;
        }
        // A refresh in progress must not revert the saved choice.
        generation.current++;
        setLoading(false);
        setFeed(current => {
          const latest = current?.operations?.[group.key];
          return current && latest && latest.version <= operation.version
            ? { ...current, operations: { ...current.operations, [group.key]: operation } } : current;
        });
        setFeedback({ text: group.name + " · " + operationLabels[operation.status] + " · 저장했어요. " +
          (operation.status === "active" ? "지금부터 발행을 점검합니다." : "발행 누락 알림만 쉬고 작업 오류는 계속 표시합니다."), failed: false });
      } catch (reason) {
        const conflict = reason instanceof ApiRequestError && reason.status === 409;
        setFeedback({ text: group.name + (conflict ? " · 다른 사람이 먼저 변경했어요. 최신 상태를 확인한 뒤 다시 선택해 주세요." :
          " · 운영 상태를 저장하지 못했어요. 새로고침 후 다시 확인해 주세요."), failed: true });
        if (conflict) await read();
      } finally { setSaving(""); }
    },
  };
  const message = feedback && <div className="yp-operation-feedback" role={feedback.failed ? "alert" : "status"}>
    {feedback.text}<button type="button" aria-label="저장 안내 닫기" onClick={() => setFeedback(null)}><X size={15} /></button>
  </div>;
  return { feed, loading, failed, read, control, message };
}

const inWork = (p: Piece) => p.state === "ai" || p.state === "work";

export function PublishingDashboard(props: Props) {
  const { data, classroom, navigation, rows, members, clock, error, demo, reload } = props;
  const { feed, loading, failed, read, control, message } = useFeed(props);
  const today = day(clock);
  const [offset, setOffset] = useState(0);
  const [date, setDate] = useState("");
  const [key, setKey] = useState("");
  const [platform, setPlatform] = useState<Platform | "all">("all");
  const [mode, setMode] = useState<Mode>("all");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(20);
  const detail = useRef<HTMLElement>(null);
  const matrix = useRef<HTMLElement>(null);
  const selectedDay = date || today;
  const channel = useChannelView(selectedDay);
  const days = sevenDays(addDays(today, offset));
  const allGroups = useMemo(() => feed ? buildChannels(feed, data?.projects ?? [], rows, new Map(members.map(m => [m.id, m.name])), clock, demo) : [], [feed, data, rows, members, clock, demo]);
  // Resolve old detail bookmarks in their own space, even if the original URL
  // predates spaces. Counts, search, selectors and day previews share one scope.
  const routeGroup = channel.route && allGroups.find(g => g.key === channel.route?.channel);
  const inClassroom = routeGroup?.classroom ?? classroom;
  const groups = allGroups.filter(g => g.classroom === inClassroom);
  const visible = groups.filter(g => platform === "all" || g.platform === platform);
  const selected = visible.find(g => g.key === key);
  const items = visible.flatMap(g => g.items);
  const ready = !!feed || failed;
  const countFor = (which: Mode, p: Piece) => which === "published" ? p.state === "published" && eventDate(p) === selectedDay
    : which === "errors" ? workError(p) : which === "notice" ? !workError(p) && attention(p, clock) : which === "work" ? inWork(p) : which === "planned" ? upcoming(p, clock)
    : which === "ongoing" ? p.state !== "published" && p.state !== "held"
    : which === "week" ? p.state === "published" && days.includes(eventDate(p)) : eventDate(p) === selectedDay;
  const channelItems = selected?.items ?? items;
  const filters = [
    { id: "all", label: selectedDay === today ? "오늘" : md(selectedDay) },
    { id: "week", label: "7일 게시" },
    { id: "ongoing", label: "진행·확인" },
    { id: "errors", label: "오류" },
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
    { mode: "errors", name: "작업 오류", Icon: CircleX },
  ] as const;
  const jump = () => {
    setLimit(20);
    setQuery("");
    if (window.matchMedia("(max-width: 1100px)").matches) detail.current?.scrollIntoView({ block: "start" });
    detail.current?.focus({ preventScroll: true });
  };
  const choose = (group: string, d: string) => {
    setKey(group); setDate(d === today ? "" : d); setMode("all"); jump();
  };
  const move = (by: number) => {
    const next = by === 0 ? 0 : offset + by;
    setOffset(next); setQuery(""); setDate(next ? addDays(today, next) : ""); setMode("all"); setLimit(20);
    if (!next) setKey("");
  };
  const publicWarning = feed?.youtube.publicWarning;
  const checkScope = routeGroup ? [routeGroup] : visible;
  const faults = [...(feed?.warnings ?? []), ...((inClassroom ? feed?.classroomWarnings : feed?.mainWarnings) ?? []),
    ...(feed && data?.projects.some(p => unresolvedChannel(p, feed.youtube.channels)) ? ["채널을 확인하지 못한 영상 작업은 집계에서 제외했어요."] : []),
    ...(data?.progress === null ? ["제작 상태를 불러오지 못해 일부 작업 오류를 확인하지 못했어요."] : []),
    ...(publicWarning && checkScope.some(g => g.check?.at === null) ? [publicWarning] : []), ...(error ? ["제작 목록을 새로 읽지 못했어요."] : []), ...(failed ? ["게시 내역 새로고침 실패"] : [])];
  const routines = selectedDay > today ? [] : visible.map(g => cell(g, selectedDay, today)).filter(c => c.target);
  const missing = routines.filter(c => !c.verified && c.status !== "met").length;
  const activeCell = selected && cell(selected, selectedDay, today);
  const incomplete = visible.some(g => incompleteDay(g, selectedDay, today));
  const focus = selected ? [selected] : visible;
  const dayMissing = selected ? !!activeCell?.incomplete : incomplete;
  const weekMissing = focus.some(g => days.some(d => incompleteDay(g, d, today)));
  const partial = (value: Mode) => value === "week" ? weekMissing : value === "all" || value === "published" ? dayMissing : false;
  const social = visible.flatMap(g => g.socialCheck ? [g.socialCheck] : []);
  const scope = search && mode === "all" ? "검색 결과" : mode === "week" ? md(days[0]) + " – " + md(days[6]) : mode === "all" || mode === "published" ? selectedDay === today ? "오늘" : md(selectedDay) : "전체 기간";
  const sync = <div className="yp-pulse-time">
    <span>{demo ? "예시 데이터 · " : ""}<span className="yp-pulse-zone">한국 시간 </span>{ready ? md(today) + " " + kst(clock).slice(11) : "조회 중"}</span>
    <button type="button" className="yp-btn yp-sm" aria-label="현황 새로고침" disabled={loading} onClick={() => { void read(); void reload(); }}><RefreshCw size={14} /><span>{loading ? "조회 중" : "새로고침"}</span></button>
    {!channel.route && !classroom && allGroups.some(g => g.classroom) && <Link className="yp-pulse-space" href="/content/overview?space=classroom"><Layers size={15} /> 서브 채널 <ChevronRight size={13} /></Link>}
  </div>;
  const warning = faults.length > 0 && <div className="yp-pulse-warn" role="alert">일부 기록 미확인 · {faults.join(" · ")}{failed && feed ? " 이전 내역을 표시합니다." : ""}</div>;
  return <>
    {message}
    {channel.route && <ChannelView control={control} route={channel.route} groups={groups} classroom={inClassroom} change={channel.change} close={() => channel.close(inClassroom)}
      now={clock} demo={demo} ready={ready && (!!data || !!error)} sync={sync} warning={warning} />}
    <div className="yp-pulse" hidden={!!channel.route}>
    <div className="yp-pulse-top">{navigation}{sync}</div>
    {classroom ? <div className="yp-pulse-platforms">
      <Link className="yp-pulse-space" href="/content/overview"><ArrowLeft size={15} /> 한눈에 보기로</Link>
      <span className="yp-pulse-label"><Mark platform="youtube" />언어·경제교실</span>
    </div> : <div className="yp-pulse-platforms" role="group" aria-label="플랫폼 필터">
      <button type="button" aria-pressed={platform === "all"} onClick={() => { setPlatform("all"); setKey(""); setLimit(20); setQuery(""); }}>전체</button>
      {(Object.keys(PLATFORMS) as Platform[]).filter(p => groups.some(g => g.platform === p)).map(p =>
        <button key={p} type="button" aria-pressed={platform === p} onClick={() => { setPlatform(p); setKey(""); setLimit(20); setQuery(""); }}><Mark platform={p} />{PLATFORMS[p]}</button>)}
      <Link href="/content/schedule"><CalendarClock size={15} /> 일정 열기</Link>
    </div>}
    {warning}
    {!ready ? <p role="status">채널과 게시 기록을 확인하고 있어요…</p> : classroom && !groups.length ?
      <div className="yp-pulse-panel yp-pulse-empty" role="status">확인할 수 있는 서브 채널이 없어요. 채널 연결과 열람 권한을 확인해 주세요.</div> : <>
      <div className="yp-pulse-metrics">
        {metrics.map(({ mode: value, name, Icon }) => {
          const matching = items.filter(p => countFor(value, p));
          const n = matching.length;
          const sub = value === "published" && incomplete ? (n ? "일부 채널 미확인" : "게시 여부 미확인")
            : value === "published" ? (n ? new Set(matching.map(i => i.channel)).size + "개 채널" : "확인된 기록 기준")
            : value === "work" ? "AI 작업 " + matching.filter(i => i.state === "ai").length + "건"
            : value === "planned" ? "예약 " + matching.filter(i => i.state === "scheduled").length + "건"
            : value === "errors" ? "제작·게시 실패" : "기한 지남 " + matching.filter(i => late(i, clock)).length + "건";
          return <button key={value} type="button" data-kind={value} data-has-errors={value === "errors" && n > 0} aria-pressed={mode === value}
            onClick={() => { setKey(""); setMode(mode === value ? "all" : value); jump(); }}>
            <span><Icon size={17} />{name}</span><strong>{!n && (faults.length || !data || (value === "published" && incomplete)) ? "—" : n}</strong><small>{sub}</small>
          </button>;
        })}
      </div>
      <div className="yp-pulse-grid">
        <section className="yp-pulse-panel" ref={matrix} tabIndex={-1} aria-label="채널별 발행표">
          <div className="yp-pulse-bar"><h2>{classroom ? "교실별 발행" : "채널별 발행"}</h2>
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
          <div className="yp-pulse-caption-help">{control.editable ? "채널별 운영 상태를 바꿀 수 있어요. " : ""}운영 중일 때만 발행 누락을 표시해요. 예약과 자동화는 그대로 유지돼요.</div>
          <div className="yp-pulse-matrix">
            <div className="yp-pulse-row yp-pulse-days"><button type="button" onClick={() => choose("", selectedDay)}>전체 채널</button>
              {days.map(d => <button type="button" key={d} aria-label={md(d) + " 전체 채널"} aria-pressed={selectedDay === d} onClick={() => choose("", d)}>{weekday(d)}<b>{Number(d.slice(8))}</b></button>)}
              <span>진행 상황</span>
            </div>
            {visible.map(g => {
              const picked = selected?.key === g.key;
              const current = cell(g, selectedDay, today);
              const unlinked = g.platform === "youtube" && !g.check?.at;
              const ongoing = g.items.filter(i => inWork(i)).length;
              const notices = g.items.filter(i => !workError(i) && attention(i, clock)).length;
              const errors = g.items.filter(workError).length;
              const left = [current.long < current.target && "본편 " + (current.target - current.long), current.shorts < current.target && "쇼츠 " + (current.target - current.shorts)].filter(Boolean);
              const caption = g.socialCheck && current.incomplete ? socialProblem(g.socialCheck) || "일부 미확인"
                : current.target && selectedDay <= today ? current.status === "met" ? "달성" : !current.verified ? "미확인" : current.status === "missed" ? "목표 미달" : left.length === 2 ? "진행 중" : left[0] + " 남음"
                : notices ? "확인 " + notices : ongoing ? "제작 " + ongoing : unlinked ? (g.check ? "조회 실패" : "미연결") : current.count ? current.count + "건 게시" : g.check?.empty ? "공개 0편" : "—";
              return <div className="yp-pulse-row" data-picked={picked} key={g.key}>
                <div className="yp-operation-cell">
                <button className="yp-pulse-name" type="button" data-platform={g.platform} data-active={picked} aria-label={PLATFORMS[g.platform] + " " + g.name + " 채널 상세"}
                  onClick={e => channel.open(g.key, e.currentTarget)}>
                  <Mark platform={g.platform} /><span>{groupTitle(g)}{g.name === "계정 미지정" ? <small>계정 미지정</small> : null}
                    {caption !== "—" && <small className="yp-pulse-mini" data-status={current.status}>{caption}</small>}</span>
                  <ChevronRight aria-hidden="true" size={14} />
                </button>
                <div className="yp-operation-controls">
                  <OperationPicker group={g} control={control} />
                  {!!errors && <button className="yp-operation-issue" type="button" aria-label={groupTitle(g) + " 작업 오류 " + errors + "건"}
                    onClick={() => { setKey(g.key); setMode("errors"); jump(); }}><CircleX size={13} />오류 {errors}</button>}
                </div>
                </div>
                {days.map(d => {
                  const c = cell(g, d, today);
                  const info = [groupTitle(g), md(d), labels[c.status], c.count ? "게시 " + c.count + "건" : "", c.planned ? "일정 " + c.planned + "건" : "",
                    c.incomplete && c.status !== "unknown" && "일부 미확인"].filter(Boolean).join(" · ");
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
            <span><i data-status="published" />게시 수</span>
            {visible.some(g => g.target) && <><span><i data-status="met" />달성</span><span><i data-status="pending" />진행 중</span><span><i data-status="missed" />미달</span></>}
            <span><Clock3 size={12} />예정</span><span>? 미확인</span>
          </div>
          <details className="yp-pulse-sources"><summary>집계 기준과 연결 상태</summary>
            <p>날짜는 한국 시간입니다. 유튜브는 공개 목록에서 확인된 영상만, 소셜은 게시 주소와 시간이 있는 기록만 셉니다. 게시 기록이 없는 날은 점으로, 공개 목록을 확인할 수 없는 날은 물음표로 표시합니다.</p>
            {visible.some(g => g.target) && <p>채널별로 본편과 쇼츠 편수를 각각 셉니다. 주제와 본편 연결은 별도 검수가 필요합니다. 발행일이 끝나기 전에는 미달로 판정하지 않습니다.</p>}
            {visible.filter(g => g.target).map(g => <div key={g.key}>{g.name} · {g.from}부터 매일 본편과 쇼츠 각 {g.target}편</div>)}
            <p>유튜브는 채널별 최신 공개 영상 최대 50편을 15분 단위로 조회합니다. 형식 기록이 없으면 3분 이하를 쇼츠로 추정합니다.</p>
            {!!social.length && <>
              <p>인스타그램과 Threads는 연결된 계정별로 최근 게시물 최대 50건을 조회합니다. 조회 결과는 최대 5분간 유지됩니다. 직접 조회할 수 없는 기간에는 OS에서 확인된 기록만 표시하므로 합계에서 게시물이 빠질 수 있어요.</p>
              {social.map(c => <div key={c.platform + c.account}>{PLATFORMS[c.platform]} {c.account || "계정 미지정"} · {socialStatus(c)}</div>)}
              <Link href="/settings/account">소셜 계정 연결 관리 <ArrowUpRight size={13} /></Link>
            </>}
            {!classroom && <p>소셜의 게시 확인 예약은 직접 게시할 시간입니다. 제작·예약·확인 필요는 현재 작업 기준이며 한 작업이 여러 조건에 해당할 수 있습니다. OS에 전달되지 않은 외부 AI 작업은 보이지 않습니다. 시험 작업은 제외됩니다.</p>}
            {visible.filter(g => g.platform === "youtube").map(g => <div key={g.key}>{g.name} · {g.check?.at ? kst(g.check.at).replace("T", " ") + " 확인" : g.check ? "공개 목록 조회 실패" : "공개 목록 미연결"}</div>)}
            <Link href="/content/links">채널/링크 관리 열기 <ArrowUpRight size={13} /></Link>
          </details>
        </section>
        <section className="yp-pulse-panel yp-pulse-feed" tabIndex={-1} ref={detail} aria-label="콘텐츠 상세">
          <button type="button" className="yp-pulse-up" onClick={() => { matrix.current?.focus({ preventScroll: true }); matrix.current?.scrollIntoView({ block: "start" }); }}><ArrowUp size={14} /> 발행표로 돌아가기</button>
          <div className="yp-pulse-bar"><h2 aria-live="polite">{scope} · {selected ? groupTitle(selected) + (mode === "errors" ? " · 작업 오류" : "") : modes[mode]} <small>{partial(mode) && !search ? (pieces.length ? "확인 " + pieces.length : "–") : pieces.length}</small></h2>
            {(selected || mode !== "all" || query) && <button type="button" onClick={() => { setKey(""); setMode("all"); setQuery(""); setLimit(20); }}><X size={14} /> 해제</button>}
          </div>
          {selected && <div className="yp-pulse-focus">
            <button type="button" className="yp-pulse-open" onClick={e => channel.open(selected.key, e.currentTarget)}>채널 상세 <ChevronRight size={14} /></button>
            {activeCell?.target && (activeCell.verified || activeCell.status === "met") ? <b>본편 {activeCell.long}/{activeCell.target} · 쇼츠 {activeCell.shorts}/{activeCell.target}</b> : null}
            {selected.platform === "youtube" && <span>{selected.check?.at ? "유튜브 " + kst(selected.check.at).slice(11) + " 확인" : "공개 목록 미확인"}</span>}
            {selected.platform === "youtube" && !selected.check && !demo && <Link href="/settings/account">유튜브 연결 ↗</Link>}
            {selected.socialCheck && <>
              <span>{socialStatus(selected.socialCheck)}</span>
              {socialProblem(selected.socialCheck) && <Link href="/settings/account">계정 연결 확인 ↗</Link>}
            </>}
            {selected.check && <a href={"https://www.youtube.com/channel/" + selected.check.channelId} target="_blank" rel="noopener noreferrer" hidden={demo}>유튜브 ↗</a>}
          </div>}
          <div className="yp-pulse-filters" role="group" aria-label="콘텐츠 범위">
            {filters.map(f => <button key={f.id} type="button" aria-pressed={mode === f.id && !search}
              onClick={() => { setMode(f.id); setLimit(20); setQuery(""); }}>{f.label} <b>{channelItems.filter(i => countFor(f.id, i)).length || (partial(f.id) ? "–" : 0)}</b></button>)}
          </div>
          <label className="yp-pulse-search"><Search size={16} /><input type="search" value={query} onChange={e => { setQuery(e.target.value); setLimit(20); }} aria-label="콘텐츠 검색" placeholder="제목, 채널, 담당자 검색" /></label>
          <div className="yp-pulse-results" key={key + platform + selectedDay + mode + query}>
            {pieces.length ? <ul>{pieces.slice(0, limit).map(p => <Item key={p.id} item={p} now={clock} demo={demo} onChannel={trigger => channel.open(p.channel, trigger, eventDate(p) || selectedDay, p.state !== "published")} />)}</ul> : <div className="yp-pulse-empty"><BookOpenText size={24} />
              <b>{search ? "검색 결과가 없어요" : mode === "errors" ? (faults.length || !data ? "오류 내역 일부 미확인" : "현재 작업 오류가 없어요") : partial(mode) ? "게시 여부 미확인" : "표시할 기록이 없어요"}</b>
              {selected?.platform === "youtube" && partial(mode) && !search ? "공개 여부를 확인하지 못했어요."
                : partial(mode) && !search ? "일부 계정이나 날짜의 게시 기록을 확인할 수 없어요."
                : mode === "all" && channelItems.some(i => countFor("ongoing", i)) ? "진행·확인에서 작업 중인 콘텐츠를 볼 수 있어요." : "다른 날짜나 채널을 선택해 보세요."}
            </div>}
            {pieces.length > limit && <button className="yp-btn" type="button" onClick={() => setLimit(n => n + 20)}>더 보기 ({pieces.length - limit})</button>}
          </div>
        </section>
      </div>
    </>}
    </div>
  </>;
}
