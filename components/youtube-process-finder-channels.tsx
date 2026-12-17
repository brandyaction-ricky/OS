"use client";
import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronUp, Flame, MessageSquare, Search } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { ageLabel, compactCount } from "@/lib/youtube-process/discover";
import { CHANNEL_PRESETS, channelRow, commonTitleWords, firstHit, HIT_TIMES, HOT_CATEGORIES, isStopped, kindSplit, sortChannels, STOPPED_DAYS, type ChannelRow, type ChannelSortKey, type FinderRow } from "@/lib/youtube-process/finder";
import type { Grade } from "@/lib/archive-grade";
import { CostTag } from "./cost-notice";

// 채널 찾기 · 채널 분석 · 핫 비디오 (대표 2026-12-16): the parts of the 영상 찾기 screen that are about channels and the day's chart.
// The video lists themselves are drawn by the screen (youtube-process-finder.tsx), the same table as a search.
export const API = "/api/v1/content/finder";
export const COUNTRY = [["KR", "🇰🇷 한국"], ["US", "🇺🇸 미국"], ["JP", "🇯🇵 일본"]] as const;
export const message = (reason: unknown, fallback: string) => reason instanceof Error ? reason.message : fallback;
export const times = (value: number | null) => value === null ? "—" : `${value >= 10 ? Math.round(value) : value}배`;
export type Watched = { id: string; title: string; by: string; at: string };
/** 우리 채널 (채널 카드의 유튜브 채널); stopped = 멈춤 count, null before its uploads were first read. */
export type Ours = { id: string; title: string; stopped: number | null };
export type Found = ChannelRow & { watched: boolean };
export type Analysis = { channel: ChannelRow; rows: FinderRow[]; at: string };
/** 최근 48시간 (nexlev 채널 추적): each channel's view gain from the hourly counts; a channel missing here has no two counts 48 hours apart yet. */
export type Gain = Record<string, { gain: number; videos: number }>;
export type HotData = { date: string; dates: string[]; lists: Record<string, string[]>; rows: FinderRow[]; at: string };

export function GradeChip({ grade, value, pending }: { grade: Grade | null; value?: string; pending?: boolean }) {
  if (!grade) return <span className="yp-fd-g yp-fd-g-none">{pending ? "측정 중" : "—"}</span>;
  return <span className={`yp-fd-g yp-fd-g-${grade.toLowerCase()}`}>{grade}{value ? <small>{value}</small> : null}</span>;
}
const channelUrl = (id: string) => `https://www.youtube.com/channel/${id}`;
const monthly = (value: number | null) => value === null ? undefined : `한 달 +${compactCount(value)}`;
const created = (iso: string | null) => iso ? iso.slice(2, 10).replaceAll("-", ".") : "—";
const NOTE = "평균 조회수 = 총 조회수 ÷ 영상 수 · 성과도 = 평균 조회수 ÷ 구독자 · 성장 속도 = 구독자 ÷ 개설 뒤 개월 수 (한 달 평균 구독자 증가) · 구독 전환 = 구독자 ÷ 총 조회수 (조회 100회당 구독자)";
const subRate = (row: ChannelRow) => row.subRate === null ? "—" : `${row.subRate}%`;

/** The demo's channels: example numbers only. */
export const demoChannels = (): Found[] => {
  const months = (count: number) => new Date(Date.now() - count * 30 * 86_400_000).toISOString();
  return ([["작은서재", "퇴사 · 자기 분석", 11_000, 38, 1_600_000, 6], ["일하는마음", "강점 · 직장 심리", 32_000, 64, 2_750_000, 13], ["진로상점", "진로 · 적성", 76_000, 212, 20_800_000, 33],
    ["마음연구소", "강점 · 성격 이야기를 쉽게 풀어 드려요. 매주 화요일 저녁에 새 영상이 올라와요", 184_000, 301, 23_800_000, 52], ["커리어노트", "커리어 · 승진", 520_000, 688, 165_000_000, 91], ["오늘도 출근", "직장 생활", 91_000, 540, 9_700_000, 70]] as const)
    .map(([title, about, subscribers, videos, views, age], index) => ({ ...channelRow({ id: `UCdemo${String(index).padStart(18, "0")}`, title, about, thumb: "", subscribers, videos, views, createdAt: months(age) }),
      watched: index === 0, overlap: index === 1 || index === 3 ? "브랜디액션" : undefined }));
};

const overlapTag = (row: ChannelRow) => row.overlap ? <span className="yp-tag yp-fd-overlap">{row.overlap} 주제와 겹쳐요</span> : null;

/** 채널 찾기: channels for a keyword, with the numbers that tell a small fast one from a big slow one. */
export function ChannelSearch({ token, demo, narrow, watched, seed, onWatch, onOpen, onHide }: { token: string | null | undefined; demo: boolean; narrow: boolean; watched: Set<string>;
  /** 비슷한 채널: words from 채널 분석, searched once each time they change. */
  seed?: { q: string; at: number } | null;
  onWatch: (channel: { id: string; title: string }, on: boolean) => void; onOpen: (id: string) => void; onHide: (channel: { id: string; title: string }) => void }) {
  const [q, setQ] = useState(""), [country, setCountry] = useState("KR"), [mode, setMode] = useState<"keyword" | "hot">("keyword");
  const [result, setResult] = useState<{ channels: Found[]; next: string | null; at: string; cached: boolean } | null>(null);
  const [preset, setPreset] = useState(""), [sort, setSort] = useState<{ key: ChannelSortKey; desc: boolean } | null>(null);
  const [busy, setBusy] = useState(""), [error, setError] = useState("");
  const search = (more = false, text = q.trim()) => {
    if (demo) { setResult({ channels: demoChannels(), next: null, at: new Date().toISOString(), cached: false }); return; }
    if (!text) return;
    setBusy(more ? "more" : "search"); setError("");
    apiRequest<NonNullable<typeof result>>(API, { method: "POST", token, body: JSON.stringify({ action: "channels", q: text, country, ...(more && result?.next ? { pageToken: result.next } : {}) }) })
      .then(found => setResult(more && result ? { ...found, channels: [...result.channels, ...found.channels.filter(channel => !result.channels.some(old => old.id === channel.id))] } : found))
      .catch(reason => setError(message(reason, "채널을 찾지 못했어요. 잠시 후 다시 해 주세요."))).finally(() => setBusy(""));
  };
  // 핫 채널 (교육: 핫 채널을 개설일 최신순으로 보고 어떤 주제의 채널이 빨리 크는지 본다): today's 핫 비디오 channels, newest first.
  const loadHot = (code: string) => {
    setResult(null); setPreset(""); setSort({ key: "createdAt", desc: true }); setError("");
    if (demo) { setResult({ channels: demoChannels(), next: null, at: new Date().toISOString(), cached: false }); return; }
    setBusy("search");
    apiRequest<NonNullable<typeof result>>(`${API}?view=hot_channels&country=${code}`, { token }).then(setResult)
      .catch(reason => setError(message(reason, "핫 채널을 불러오지 못했어요. 잠시 후 다시 해 주세요."))).finally(() => setBusy(""));
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per 비슷한 채널 press, not on every search change
  useEffect(() => { if (seed) { setMode("keyword"); setQ(seed.q); setPreset(""); setSort(null); search(false, seed.q); } }, [seed?.at]);
  const switchMode = (next: "keyword" | "hot") => { if (next === mode) return; setMode(next); setResult(null); setPreset(""); setSort(null); setError(""); if (next === "hot") loadHot(country); };
  const now = Date.now(), chosen = CHANNEL_PRESETS.find(item => item.id === preset);
  const shown = useMemo(() => { const rows = (result?.channels ?? []).filter(row => !chosen || chosen.test(row, now)); return sort ? sortChannels(rows, sort.key, sort.desc) : rows; }, [result, chosen, sort, now]);
  const head = (key: ChannelSortKey, label: string, title?: string, optional = false) => <th className={`yp-fd-num${optional ? " yp-fd-opt" : ""}`} aria-sort={sort?.key === key ? (sort.desc ? "descending" : "ascending") : "none"}>
    <button type="button" title={title} onClick={() => setSort({ key, desc: sort?.key === key ? !sort.desc : true })}>{label}{sort?.key === key ? (sort.desc ? <ChevronDown size={12} /> : <ChevronUp size={12} />) : null}</button></th>;
  const actions = (row: Found) => { const on = watched.has(row.id); return <>
    {on ? <button type="button" className="yp-btn yp-sm yp-pri" onClick={() => onOpen(row.id)}>분석 보기</button>
      : <><button type="button" className="yp-btn yp-sm" onClick={() => onOpen(row.id)}>인기 영상 <CostTag kind="youtube" /></button>
        <button type="button" className="yp-btn yp-sm" onClick={() => onWatch(row, true)}>채널 분석에 추가</button></>}
    <button type="button" className="yp-btn yp-sm" onClick={() => { onHide(row); setResult(current => current && { ...current, channels: current.channels.filter(channel => channel.id !== row.id) }); }}>채널 제거</button></>; };

  return <>
    <div className="yp-seg2 yp-fd-mode" role="group" aria-label="채널 찾는 법">{([["keyword", "키워드로 찾기"], ["hot", "핫 채널"]] as const).map(([key, label]) =>
      <button key={key} type="button" className={mode === key ? "yp-on" : ""} aria-pressed={mode === key} onClick={() => switchMode(key)}>{label}</button>)}</div>
    {mode === "keyword" ? <div className="yp-fd-bar">
      <form className="yp-fd-search" onSubmit={event => { event.preventDefault(); search(); }}>
        <select className="yp-in yp-w-auto" aria-label="나라" value={country} onChange={event => setCountry(event.target.value)}>{COUNTRY.map(([code, label]) => <option key={code} value={code}>{label}</option>)}</select>
        <span className="yp-fd-q"><Search size={16} className="yp-i" aria-hidden="true" />
          <input className="yp-in" type="search" value={q} maxLength={120} placeholder="예) 직장인 강점" aria-label="키워드로 채널 찾기" onChange={event => setQ(event.target.value)} onFocus={event => event.currentTarget.select()} /></span>
        <button type="submit" className="yp-btn yp-pri" disabled={Boolean(busy) || (!demo && !q.trim())}>{busy === "search" ? "찾는 중…" : "찾기"}</button></form>
      <div className="yp-fd-tools"><CostTag kind="youtube" /></div></div>
    : <><div className="yp-fd-bar"><div className="yp-fd-search">
        <select className="yp-in yp-w-auto" aria-label="나라" value={country} disabled={Boolean(busy)} onChange={event => { setCountry(event.target.value); loadHot(event.target.value); }}>{COUNTRY.map(([code, label]) => <option key={code} value={code}>{label}</option>)}</select></div>
      <div className="yp-fd-tools"><CostTag kind="youtube" /></div></div>
      <p className="yp-hint yp-fd-phint">오늘 핫 비디오(정보성 분야)에 오른 영상의 채널이에요. 개설일 최신순으로 보면 어떤 주제의 새 채널이 빨리 크는지 보여요.</p></>}
    <div className="yp-fd-presets yp-fd-chpre"><b>추천 찾기 <small className="yp-muted">· 안저 로직</small></b>
      {CHANNEL_PRESETS.map(item => <button key={item.id} type="button" className={`yp-chip${preset === item.id ? " yp-on" : ""}`} aria-pressed={preset === item.id} title={item.hint}
        onClick={() => { const on = preset !== item.id; setPreset(on ? item.id : ""); setSort(on ? { key: item.sort, desc: true } : null); }}>{item.label}</button>)}</div>
    {chosen ? <p className="yp-hint yp-fd-phint">{chosen.hint}</p> : null}
    {error ? <p className="yp-errline" role="alert">{error}</p> : null}
    {!result ? <p className="yp-pempty">{busy ? (mode === "hot" ? "오늘 핫 채널을 불러오는 중이에요…" : "유튜브에서 찾는 중이에요…") : mode === "hot" ? "" : demo ? "체험 화면이에요. [찾기]를 누르면 예시 채널이 나와요." : "키워드를 넣고 [찾기]를 눌러 주세요. 한 번에 채널 50곳을 가져와요."}</p>
    : !shown.length ? <p className="yp-pempty">{result.channels.length ? "조건에 맞는 채널이 없어요. 추천 찾기를 꺼 보세요." : "찾은 채널이 없어요. 다른 키워드로 찾아 보세요."}</p>
    : <>
      <div className="yp-fd-sum"><span><b>{shown.length}</b> / {result.channels.length}곳</span>{result.cached ? <span className="yp-muted">저장해 둔 결과 · {ageLabel(result.at)}</span> : null}</div>
      {narrow ? <ul className="yp-fd-cards yp-fd-chcards">{shown.map(row => <li key={row.id} className="yp-card yp-fd-chcard"><div className="yp-card-b">
          <a className="yp-fd-title" href={channelUrl(row.id)} target="_blank" rel="noreferrer">{row.title}</a>
          {row.about ? <span className="yp-muted yp-fd-about">{row.about}</span> : null}{overlapTag(row)}
          <span className="yp-muted">구독자 {row.subscribers === null ? "숨김" : compactCount(row.subscribers)} · 영상 {row.videos.toLocaleString("ko-KR")}편 · 개설 {created(row.createdAt)}</span>
          <dl className="yp-fd-cg"><div><dt>평균 조회수</dt><dd>{row.avgViews === null ? "—" : `${compactCount(row.avgViews)}회`}</dd></div><div><dt>구독 전환</dt><dd>{subRate(row)}</dd></div>
            <div><dt>성과도</dt><dd><GradeChip grade={row.grade.perf} value={times(row.perf)} /></dd></div>
            <div><dt>성장 속도</dt><dd><GradeChip grade={row.grade.growth} value={monthly(row.monthly)} /></dd></div></dl>
          <div className="yp-fd-chact">{actions(row)}</div></div></li>)}</ul>
      : <div className="yp-tbl-w yp-fd-tw"><table className="yp-fd-table yp-fd-chtable">
          <thead><tr><th>채널</th>{head("subscribers", "구독자")}{head("videos", "영상 수")}{head("createdAt", "개설일")}{head("avgViews", "평균 조회수", "총 조회수 ÷ 영상 수")}
            {head("subRate", "구독 전환", "구독자 ÷ 총 조회수 (조회 100회당 구독자)", true)}{head("perf", "성과도", "평균 조회수 ÷ 구독자")}{head("monthly", "성장 속도", "구독자 ÷ 개설 뒤 개월 수")}<th className="yp-fd-num">동작</th></tr></thead>
          <tbody>{shown.map(row => <tr key={row.id}>
            <td className="yp-fd-tt"><a className="yp-fd-title" href={channelUrl(row.id)} target="_blank" rel="noreferrer">{row.title}</a>{row.about ? <span className="yp-muted yp-fd-about">{row.about}</span> : null}{overlapTag(row)}<span className="yp-muted yp-fd-sub2">구독 전환 {subRate(row)}</span></td>
            <td className="yp-fd-num">{row.subscribers === null ? "숨김" : compactCount(row.subscribers)}</td><td className="yp-fd-num">{row.videos.toLocaleString("ko-KR")}</td><td className="yp-fd-num">{created(row.createdAt)}</td>
            <td className="yp-fd-num">{row.avgViews === null ? "—" : compactCount(row.avgViews)}</td><td className="yp-fd-num yp-fd-opt">{subRate(row)}</td>
            <td className="yp-fd-num"><GradeChip grade={row.grade.perf} value={times(row.perf)} /></td><td className="yp-fd-num"><GradeChip grade={row.grade.growth} value={monthly(row.monthly)} /></td>
            <td className="yp-fd-num"><div className="yp-fd-chact">{actions(row)}</div></td></tr>)}</tbody></table></div>}
      <p className="yp-hint">{NOTE}</p>
      {result.next ? <div className="yp-row-btns yp-fd-more"><button type="button" className="yp-btn" disabled={demo || Boolean(busy)} onClick={() => search(true)}>{busy === "more" ? "가져오는 중…" : "50곳 더 보기"}</button><CostTag kind="youtube" /></div> : null}
    </>}
  </>;
}

/** 채널 분석 위쪽: the added channels to pick from, then the picked channel's numbers, its 퍼스트 히트 and each upload's views in order. */
export function AnalysisHead({ watched, ours, gain, current, data, loading, stoppedOnly, onPick, onRemove, onAdd, onFind, onSimilar, onDetail, onStopped }: { watched: Watched[] | null; ours: Ours[]; gain: Gain; current: string | null;
  data: Analysis | null; loading: boolean; stoppedOnly: boolean; onPick: (id: string) => void; onRemove: (channel: Watched) => void; onAdd: (channel: { id: string; title: string }) => void; onFind: () => void; onSimilar: (q: string) => void;
  onDetail: (id: string) => void; onStopped: () => void }) {
  const ordered = useMemo(() => (data?.rows ?? []).filter(row => row.publishedAt).sort((a, b) => a.publishedAt!.localeCompare(b.publishedAt!)), [data]);
  const hit = useMemo(() => firstHit(ordered), [ordered]);
  if (!watched) return <p className="yp-hint" role="status">불러오는 중이에요…</p>;
  const added = watched.filter(item => !ours.some(own => own.id === item.id));
  if (!added.length && !ours.length && !current) return <div className="yp-pempty"><p>아직 분석할 채널이 없어요. 채널 찾기에서 채널을 찾아 [채널 분석에 추가]를 눌러 주세요.</p><button type="button" className="yp-btn yp-pri" onClick={onFind}>채널 찾기로 가기</button></div>;
  const picked = added.find(channel => channel.id === current), channel = data?.channel, own = ours.some(item => item.id === current);
  const measured = ordered.filter(row => row.exposure !== null).length, stopped = ordered.filter(row => isStopped(row)).length;
  const hits = ordered.filter(row => row.contrib !== null && row.contrib >= HIT_TIMES).length, hitRow = hit ? ordered.find(row => row.id === hit.id) : null;
  const top = Math.max(1, ...ordered.map(row => row.views)), width = 640, height = 120, bar = width / Math.max(1, ordered.length);
  const split = kindSplit(ordered), recent = current ? gain[current] : undefined;
  const gainTag = (id: string) => gain[id] ? <small className="yp-fd-kn" title="최근 48시간 조회수">+{compactCount(gain[id].gain)}</small> : null;
  // 비슷한 채널 (nexlev): the words this channel's titles keep using, searched in 채널 찾기.
  const similar = () => {
    const titles = ordered.map(row => row.title), words = commonTitleWords(titles, 2).map(([word]) => word);
    const sample = titles.find(title => words.every(word => title.includes(word))); // in the order a title says them: 「자기 분석」, not 「분석 자기」
    if (sample) words.sort((a, b) => sample.indexOf(a) - sample.indexOf(b));
    onSimilar(words.join(" ") || (channel?.title ?? ""));
  };
  return <>
    {ours.length ? <div className="yp-fd-presets yp-fd-folders"><b>우리 채널</b>
      {ours.map(item => <button key={item.id} type="button" className={`yp-chip${current === item.id ? " yp-on" : ""}`} aria-pressed={current === item.id} onClick={() => onPick(item.id)}>
        {item.title}{gainTag(item.id)}{item.stopped ? <small className="yp-fd-stopn">멈춤 {item.stopped}</small> : null}</button>)}</div> : null}
    <div className="yp-fd-presets yp-fd-folders"><b>추가한 채널 <small className="yp-muted">{added.length}</small></b>
      {added.map(item => <button key={item.id} type="button" className={`yp-chip${current === item.id ? " yp-on" : ""}`} aria-pressed={current === item.id} onClick={() => onPick(item.id)}>{item.title}{gainTag(item.id)}</button>)}
      <span className="yp-sp" /><button type="button" className="yp-btn yp-fd-filter" onClick={onFind}>채널 더 추가</button></div>
    {Object.keys(gain).length ? <p className="yp-hint yp-fd-phint">채널 옆 +숫자는 최근 48시간에 늘어난 조회수예요. OS가 3시간마다 잰 값이에요.</p> : null}
    {!current ? <p className="yp-pempty">위에서 채널을 골라 주세요.</p>
    : loading || !channel ? <p className="yp-hint" role="status">{loading ? "채널의 영상을 가져오는 중이에요. 영상이 많으면 10초쯤 걸려요…" : ""}</p>
    : <>
      <div className="yp-fd-chhead"><div className="yp-grow"><h2 className="yp-fd-chname">{channel.title}</h2>
          <span className="yp-muted">{channel.about ? `${channel.about.slice(0, 80)} · ` : ""}개설 {created(channel.createdAt)}{picked ? ` · ${picked.by || "팀"}이 ${picked.at.slice(5, 10).replace("-", ".")} 추가` : ""}</span></div>
        <a className="yp-btn yp-sm" href={channelUrl(channel.id)} target="_blank" rel="noreferrer">유튜브에서 열기</a>
        <button type="button" className="yp-btn yp-sm" onClick={similar}>비슷한 채널 찾기 <CostTag kind="youtube" /></button>
        {picked ? <button type="button" className="yp-btn yp-sm" onClick={() => onRemove(picked)}>분석에서 빼기</button>
          : own ? null : <button type="button" className="yp-btn yp-sm yp-pri" onClick={() => onAdd(channel)}>채널 분석에 추가</button>}</div>
      <div className="yp-fd-metrics yp-fd-chmetrics">
        <div><small>구독자</small><b>{channel.subscribers === null ? "숨김" : compactCount(channel.subscribers)}</b><GradeChip grade={channel.grade.growth} value={monthly(channel.monthly)} /></div>
        <div><small>영상 · 평균 조회수</small><b>{channel.videos.toLocaleString("ko-KR")}편 · {channel.avgViews === null ? "—" : compactCount(channel.avgViews)}</b><GradeChip grade={channel.grade.perf} value={`성과도 ${times(channel.perf)}`} /></div>
        <div><small>터진 영상</small><b>{hits}편</b><small>채널 평균의 {HIT_TIMES}배 이상 나온 영상</small></div>
        <div><small>최근 48시간 조회수</small><b>{recent ? `+${compactCount(recent.gain)}` : "—"}</b><small>{recent ? `영상 ${recent.videos}편을 3시간마다 잰 값` : "조회수를 이틀쯤 재면 나와요"}</small></div>
        <div><small>구독 전환</small><b>{subRate(channel)}</b><small>조회 100회당 구독자 · 개설 {channel.createdAt ? `${Math.floor((Date.now() - Date.parse(channel.createdAt)) / 86_400_000).toLocaleString("ko-KR")}일 지남` : "—"}</small></div>
        <div><small>롱폼 · 쇼츠 평균 조회수</small><b>{split.long.avg === null ? "—" : compactCount(split.long.avg)} · {split.short.avg === null ? "—" : compactCount(split.short.avg)}</b>
          <small>쇼츠 {split.shortShare}% · 롱폼 {split.long.count}편 · 쇼츠 {split.short.count}편</small></div>
        {own ? <div><small>멈춤 · 제목 바꿀 후보</small><b>{measured ? `${stopped}편` : "—"}</b>
          <small>{measured ? `올린 지 ${STOPPED_DAYS[0]}일~${STOPPED_DAYS[1] / 30}개월 롱폼 중 노출 확률 Worst` : "조회수를 하루쯤 더 재면 나와요"}</small>
          {stopped ? <button type="button" className="yp-btn yp-sm" aria-pressed={stoppedOnly} onClick={onStopped}>{stoppedOnly ? "모두 보기" : "멈춘 영상만 보기"}</button> : null}</div> : null}
        <div><small>퍼스트 히트</small>{hitRow && hit ? <><button type="button" className="yp-fd-title" onClick={() => onDetail(hitRow.id)}>{hitRow.title}</button>
          <small>{hit.nth}번째 영상{hit.lift === null ? "" : ` · 이 영상 뒤로 평균 조회수 ${times(hit.lift)}`}</small></> : <><b>—</b><small>앞 영상들 평균의 {HIT_TIMES}배를 넘긴 영상이 아직 없어요</small></>}</div></div>
      {ordered.length > 1 ? <><h3 className="yp-fd-h3">영상별 조회수 <small className="yp-muted">올린 순서 · {ordered.length}편{ordered.length < channel.videos ? " (최근 200편까지만 봐요)" : ""}</small></h3>
        <div className="yp-fd-chart yp-fd-bars"><svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} preserveAspectRatio="none" role="img" aria-label="영상별 조회수 막대 그래프">
          {ordered.map((row, index) => { const size = Math.max(1, row.views / top * (height - 4)); return <rect key={row.id} className={row.id === hit?.id ? "yp-hit" : undefined} x={index * bar + bar * 0.1} y={height - size} width={bar * 0.8} height={size}><title>{`${row.title} · ${row.views.toLocaleString("ko-KR")}회`}</title></rect>; })}</svg>
          <div className="yp-fd-axis"><span>첫 영상 {created(ordered[0].publishedAt)}</span>{hit ? <span className="yp-fd-hitkey">퍼스트 히트</span> : null}<span>최근 {created(ordered.at(-1)!.publishedAt)}</span></div></div></> : null}
      {ordered.length ? <div className="yp-fd-top10">{([[false, "인기 영상 TOP 10"], [true, "인기 쇼츠 TOP 10"]] as const).map(([short, label]) => { const list = ordered.filter(row => row.short === short).sort((a, b) => b.views - a.views).slice(0, 10);
        return <section key={label}><h3 className="yp-fd-h3">{label} <small className="yp-muted">{ordered.length < channel.videos ? `최근 ${ordered.length}편 중` : "전체 영상 중"}</small></h3>
          {list.length ? <ol className="yp-fd-ours">{list.map(row => <li key={row.id}><button type="button" className="yp-fd-title" onClick={() => onDetail(row.id)}>{row.title}</button> <span className="yp-muted">{compactCount(row.views)}회 · {ageLabel(row.publishedAt)}</span></li>)}</ol>
            : <p className="yp-pempty">{short ? "쇼츠가 없어요." : "롱폼이 없어요."}</p>}</section>; })}</div> : null}
    </>}
  </>;
}

/** The 핫 비디오 list for a 분야: each chosen category's chart taken in turn by rank, so one category does not fill the top. */
export function hotOrder(lists: Record<string, string[]>, category: string) {
  if (category !== "info") return lists[category] ?? [];
  const parts = HOT_CATEGORIES.map(([id]) => lists[id] ?? []), ids: string[] = [];
  for (let rank = 0; rank < 50; rank++) for (const part of parts) if (part[rank] && !ids.includes(part[rank])) ids.push(part[rank]);
  return ids;
}
const day = (date: string) => `${Number(date.slice(5, 7))}.${date.slice(8, 10)}`;
const WEEK = ["일", "월", "화", "수", "목", "금", "토"];

/** 핫 비디오 위쪽: the day, the country and the 분야. */
export function HotHead({ data, country, category, busy, onCountry, onDate, onCategory }: { data: HotData | null; country: string; category: string; busy: boolean;
  onCountry: (code: string) => void; onDate: (date: string) => void; onCategory: (id: string) => void }) {
  return <>
    {data ? <div className="yp-fd-days" role="group" aria-label="날짜">{data.dates.map((date, index) => <button key={date} type="button" className={`yp-chip${data.date === date ? " yp-on" : ""}`} aria-pressed={data.date === date} disabled={busy} onClick={() => onDate(date)}>
      <b>{day(date)}</b><small>{index === data.dates.length - 1 ? "오늘" : WEEK[new Date(`${date}T00:00:00Z`).getUTCDay()]}</small></button>)}</div> : null}
    <div className="yp-fd-presets yp-fd-folders"><b><Flame size={13} aria-hidden="true" /> 분야</b>
      {([["info", "정보성 전체"], ...HOT_CATEGORIES, ["all", "엔터 포함 전체"]] as const).map(([id, label]) => <button key={id} type="button" className={`yp-chip${category === id ? " yp-on" : ""}`} aria-pressed={category === id} onClick={() => onCategory(id)}>{label}</button>)}
      <span className="yp-sp" />
      <select className="yp-in yp-w-auto yp-fd-filter" aria-label="나라" value={country} disabled={busy} onChange={event => onCountry(event.target.value)}>{COUNTRY.map(([code, label]) => <option key={code} value={code}>{label}</option>)}</select></div>
    <p className="yp-hint yp-fd-phint">유튜브가 나라별로 뽑는 인기 영상을 매일 저장해요. 날짜를 누르면 그날 목록이 나와요.</p>
  </>;
}

/** 제목만 모아 보기: the day's titles with the words that keep coming back marked, to borrow the way they are said. */
export function HotTitles({ rows }: { rows: FinderRow[] }) {
  const titles = rows.slice(0, 30).map(row => row.title);
  const words = useMemo(() => commonTitleWords(titles), [titles]);
  const marked = new Set(words.map(([word]) => word));
  if (titles.length < 2) return null;
  return <details className="yp-fd-titles"><summary>제목만 모아 보기 <small className="yp-muted">위에서 {titles.length}편 · 자주 나온 말에 색칠</small></summary>
    {words.length ? <div className="yp-fd-pills">{words.map(([word, count]) => <span key={word} className="yp-tag">{word} ×{count}</span>)}</div> : <p className="yp-hint">두 번 넘게 나온 말이 없어요.</p>}
    <ol>{titles.map((title, index) => <li key={`${index}${title}`}>{title.split(/([^\p{L}\p{N}]+)/u).map((part, at) => marked.has(part) ? <mark key={at}>{part}</mark> : part)}</li>)}</ol></details>;
}

type Info = { description: string; tags: string[]; channel: ChannelRow | null };
/** 영상 상세의 설명 · 태그 · 채널 (뷰트랩): read once when the detail opens (2 units of the day's YouTube allowance). */
export function VideoInfo({ row, token, demo, onChannel }: { row: FinderRow; token: string | null | undefined; demo: boolean; onChannel: (id: string) => void }) {
  const [info, setInfo] = useState<Info | null>(null), [error, setError] = useState("");
  useEffect(() => {
    if (demo) { setInfo({ description: "이 영상은 체험용 예시예요.\n실제 화면에서는 유튜브 설명란이 그대로 나와요.", tags: ["직장인", "이직", "강점"], channel: demoChannels()[1] }); return; }
    apiRequest<Info>(`${API}?video=${row.id}`, { token }).then(setInfo).catch(reason => setError(message(reason, "영상 설명을 불러오지 못했어요.")));
  }, [row.id, token, demo]);
  const channel = info?.channel;
  return <section className="yp-fd-info"><h3 className="yp-fd-h3">영상 정보 <CostTag kind="youtube" /></h3>
    {error ? <p className="yp-errline" role="alert">{error}</p> : !info ? <p className="yp-hint" role="status">불러오는 중이에요…</p> : <>
      {info.tags.length ? <div className="yp-fd-pills" aria-label="태그">{info.tags.map(tag => <span key={tag} className="yp-tag">#{tag}</span>)}</div> : <p className="yp-hint">태그가 없어요.</p>}
      {info.description ? <details className="yp-fd-titles"><summary>설명란 보기</summary><p className="yp-fd-desc">{info.description}</p></details> : null}
      {channel ? <><h3 className="yp-fd-h3">채널 · {channel.title}</h3>
        <div className="yp-fd-metrics">
          <div><small>구독자</small><b>{channel.subscribers === null ? "숨김" : compactCount(channel.subscribers)}</b><GradeChip grade={channel.grade.growth} value={monthly(channel.monthly)} /></div>
          <div><small>총 영상 · 누적 조회수</small><b>{channel.videos.toLocaleString("ko-KR")}편 · {compactCount(channel.views)}</b><small>평균 {channel.avgViews === null ? "—" : `${compactCount(channel.avgViews)}회`}</small></div>
          <div><small>개설일</small><b>{created(channel.createdAt)}</b><small>{channel.createdAt ? `${Math.floor((Date.now() - Date.parse(channel.createdAt)) / 86_400_000).toLocaleString("ko-KR")}일 지남` : ""}</small></div>
          <div><small>구독 전환</small><b>{subRate(channel)}</b><small>조회 100회당 구독자</small></div></div>
        <div className="yp-row-btns"><button type="button" className="yp-btn yp-sm" onClick={() => onChannel(channel.id)}>이 채널 인기 영상 보기 <CostTag kind="youtube" /></button></div></> : null}
    </>}</section>;
}

type Comment = { text: string; by: string; likes: number; replies: number; at: string };
/** 댓글 모으기: the video's top comments, to read what viewers actually say (and copy for the plan's AI). */
export function Comments({ id, token, demo }: { id: string; token: string | null | undefined; demo: boolean }) {
  const [list, setList] = useState<Comment[] | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(""), [copied, setCopied] = useState(false);
  const load = () => {
    if (demo) { setList([{ text: "저도 딱 이 상황이라 놀랐어요. 3번이 제일 와닿네요.", by: "시청자 A", likes: 214, replies: 6, at: "" }, { text: "그런데 팀장이 바뀌면 기준도 바뀌던데요?", by: "시청자 B", likes: 87, replies: 12, at: "" }]); return; }
    setBusy(true); setError("");
    apiRequest<{ comments: Comment[] }>(`${API}?comments=${id}`, { token }).then(data => setList(data.comments)).catch(reason => setError(message(reason, "댓글을 불러오지 못했어요."))).finally(() => setBusy(false));
  };
  return <section className="yp-fd-comments"><h3 className="yp-fd-h3"><MessageSquare size={14} aria-hidden="true" /> 댓글 모으기</h3>
    {!list ? <div className="yp-row-btns"><button type="button" className="yp-btn yp-sm" disabled={busy} onClick={load}>{busy ? "가져오는 중…" : "좋아요 많은 댓글 가져오기"}</button><CostTag kind="youtube" /></div>
    : !list.length ? <p className="yp-pempty">댓글이 없어요.</p>
    : <><div className="yp-row-btns"><button type="button" className="yp-btn yp-sm" onClick={() => void navigator.clipboard.writeText(list.map(item => `- (좋아요 ${item.likes}) ${item.text}`).join("\n")).then(() => setCopied(true))}>{copied ? "복사했어요" : `댓글 ${list.length}개 복사`}</button>
        <span className="yp-muted">좋아요 많은 순 · 기획안 AI에 붙여 넣어 쓸 수 있어요</span></div>
      <ul className="yp-fd-clist">{list.slice(0, 20).map((item, index) => <li key={index}><span>{item.text}</span><span className="yp-muted">좋아요 {item.likes.toLocaleString("ko-KR")}{item.replies ? ` · 답글 ${item.replies}` : ""}</span></li>)}</ul></>}
    {error ? <p className="yp-errline" role="alert">{error}</p> : null}</section>;
}
