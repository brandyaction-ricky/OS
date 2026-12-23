"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, Plus, Search, Sparkles, X } from "lucide-react";
import { apiRequest, archiveRecord, createRecord, listAllRecordsOfType, resolveYoutubeChannel, type YoutubeChannelIdentity } from "@/lib/api-client";
import { contentOrigin } from "@/lib/content-origin";
import type { OsRecord } from "@/lib/record-types";
import {
  ageLabel, BREAKOUT, compactCount, discoverCategoriesOf, discoverExcludesOf, durationLabel, isBreakout, matchesDiscoverScope, keptVideoRecord, ratioLabel,
  type DiscoverCategory, type DiscoverChannel, type DiscoverVideo, type NicheCluster, type NicheDecision, type NicheVideo,
} from "@/lib/youtube-process/discover";
import { JobLine, SendDialog, useStaffJob } from "./youtube-process-ai";
import { CostTag } from "./cost-notice";
import { useSession } from "./session-provider";
import { XPostSearch } from "./youtube-process-x-search";
import { channelBundles } from "@/lib/youtube-process/x-search";
import { errorMessage } from "./youtube-process-data";
import { useChannelCards } from "./youtube-channel-styles";

// 주제 찾기 (owner decision 2026-10-21: the original 기획실 concept): ① 채널 모으기 → ② 터진 영상 (a channel's own normal ×2)
// → ③ 틈새 (the same title formula at different channels: 3 = 확인된 주제, 2 = 지켜보는 것) → [기획으로 넘기기] makes a new video.
type Tab = "channels" | "breakouts" | "niche" | "x";
type Source = "found" | "tracked" | "kept";
type Query = { category: string } | { q: string };
type Found = { videos: DiscoverVideo[]; channels: DiscoverChannel[]; at: string; cached: boolean };
type Board = { boardId: string; clusters: NicheCluster[]; settled: NicheCluster[]; at: string | null; by: string | null; model: string | null; pool: number };
const meta = <T,>(record: OsRecord, key: string, fallback: T) => (record.metadata?.[key] ?? fallback) as T;
const num = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? value : null;
/** A new video at 주제: one found video, or a 틈새's videos (up to 8) as its 참고 영상 with the 틈새's name and formula. */
// 영상 QA 5/7: the new video opens on the channel the screen shows; a found video's title stays out of the 주제 칸 (it is someone else's).
const newVideoHref = (videos: Pick<DiscoverVideo, "url" | "title" | "channelTitle">[], extra: { title?: string; note: string; channel?: string }) => `/content/plan?project=new&view=topic${videos.slice(0, 8)
  .map(video => `&ref=${encodeURIComponent(video.url)}&refTitle=${encodeURIComponent(`${video.title} · ${video.channelTitle}`.slice(0, 120))}`).join("")}${extra.title ? `&title=${encodeURIComponent(extra.title)}` : ""}&note=${encodeURIComponent(extra.note.slice(0, 600))}${extra.channel ? `&channel=${encodeURIComponent(extra.channel)}` : ""}`;
/** A kept or channel-found video record in the shape of a search result; 매일 보는 채널's outliers keep their baseline. */
const asVideo = (record: OsRecord): DiscoverVideo => {
  const baseline = meta<{ ratio?: unknown; medianViews?: unknown }>(record, "baseline", {}) ?? {};
  const viewCount = Number(meta(record, "views", record.metric_current ?? 0)); const subscribers = num(record.metadata?.subscribers);
  return { id: meta(record, "youtubeId", record.id), title: record.title, channelId: meta(record, "channelId", ""), channelTitle: meta(record, "channelTitle", ""), viewCount, subscribers,
    durationSeconds: Number(meta(record, "durationSeconds", 0)), publishedAt: meta<string | null>(record, "videoPublishedAt", meta<string | null>(record, "publishedAt", null)), thumbnail: meta(record, "thumbnail", ""), url: record.source_url ?? "",
    median: num(record.metadata?.median) ?? num(baseline.medianViews), ratio: num(record.metadata?.ratio) ?? num(baseline.ratio),
    viewSubscriberRatio: num(record.metadata?.viewSubscriberRatio) ?? (subscribers ? Math.round(viewCount / subscribers * 100) / 100 : null) };
};
const categoryName = (categories: readonly DiscoverCategory[], letter?: string) => { const found = categories.find(([key]) => key === letter); return found ? `${found[0]}. ${found[1]}` : ""; };

export const DEMO_VIDEOS: DiscoverVideo[] = ([
  ["단점이 오히려 강점이 되는 사람들의 공통점", "예시 채널 A", 412_000, 38_000, 61_000], ["내 강점 찾는 법, 이 질문 하나면 됩니다", "예시 채널 B", 128_000, 9_100, 22_000],
  ["직장인 강점 진단, 해보고 놀란 이유", "예시 채널 C", 96_000, 210_000, 31_000], ["재능이 없다고 느낄 때 보는 영상", "예시 채널 D", 53_000, 12_000, 40_000],
  ["단점을 고치지 마세요 · 강점 심리학", "예시 채널 E", 230_000, 41_000, 52_000], ["잘하는 것과 좋아하는 것 사이에서", "예시 채널 F", 18_000, 160_000, 9_000],
] as const).map(([title, channelTitle, viewCount, subscribers, median], index) => ({ id: `demo-${index}`, title, channelId: `demo-ch-${index}`, channelTitle, viewCount, subscribers,
  durationSeconds: 600 + index * 60, publishedAt: new Date(Date.now() - (index + 1) * 20 * 86_400_000).toISOString(), thumbnail: "", url: "https://www.youtube.com/", median,
  ratio: Math.round(viewCount / median * 10) / 10, viewSubscriberRatio: Math.round(viewCount / subscribers * 100) / 100, query: "A", ...(index === 3 ? { blocked: true as const } : {}) }));
const DEMO_CHANNELS: DiscoverChannel[] = DEMO_VIDEOS.map(video => ({ id: video.channelId, title: video.channelTitle, url: "https://www.youtube.com/", subscribers: video.subscribers,
  median: video.median, breakouts: isBreakout(video) ? 2 : 0, best: isBreakout(video) ? video.ratio : null, top: isBreakout(video) ? [video] : [] }));
const DEMO_BOARD: Board = { boardId: "00000000-0000-5000-a000-000000000000", pool: 6, at: new Date().toISOString(), by: "예시", model: "예시", settled: [], clusters: [
  { id: "demo-n1", title: "단점이 강점으로 뒤집히는 순간", formula: "[흔한 단점]이 오히려 [강점]이 되는 이유", desire: "내 단점도 쓸모 있다는 확인", rule: "우리 강점 테마 하나를 골라 그 테마의 '단점처럼 보이는 모습'으로 시작한다",
    videos: DEMO_VIDEOS.slice(0, 5).filter((_, index) => index !== 3), channels: 3, stage: "confirmed" },
  { id: "demo-n2", title: "질문 하나로 찾는 내 재능", formula: "[질문 하나]면 [내 재능]이 보입니다", desire: "복잡한 검사 없이 바로 알기", rule: "강점 진단 문항 중 하나를 질문으로 꺼낸다", videos: DEMO_VIDEOS.slice(1, 4), channels: 2, stage: "watch" },
  { id: "demo-n3", title: "좋아하는 일 vs 잘하는 일", formula: "[A]와 [B] 사이에서 고민될 때", desire: "선택의 기준", rule: "강점과 흥미의 차이로 풀어낸다", videos: DEMO_VIDEOS.slice(5), channels: 1, stage: "solo" },
] };
const TAB_HINT: Record<Tab, string> = {
  channels: "매일 볼 채널을 골라 넣어요.",
  breakouts: `평소의 ${BREAKOUT.ratio}배 넘게 나온 영상이에요.`,
  niche: "3곳 이상에서 통한 제목 공식이에요.",
  x: "X의 최신 글에서 최신정보형 주제를 찾아요.",
};

/** bare: inside 주제 찾기 (TopicHub), which shows the page title and the platform switch above. */
export function YoutubeDiscoverScreen({ bare = false, channel = "" }: { bare?: boolean; channel?: string }) {
  const { accessToken, demo, profile } = useSession();
  const [tab, setTab] = useState<Tab>("breakouts");
  // 영상 QA 7/7: 「② 터진 영상」 opens on 매일 보는 채널 when it has videos — the 찾은 영상 list is a search over everything.
  // null = not picked yet (decided below from what 매일 보는 채널 holds).
  const [picked, setSource] = useState<Source | null>(null);
  const [pick, setPick] = useState<Query>({ category: "all" });
  // 틈새 재료로 담기 failures stay on the video's own row: the screen-top error was out of sight (로건 피드백 A-1).
  const [keepFailed, setKeepFailed] = useState<Record<string, string>>({});
  const [query, setQuery] = useState("");
  const [days, setDays] = useState("365");
  const [onlyBreakouts, setOnlyBreakouts] = useState(true);
  const [sort, setSort] = useState<"ratio" | "views" | "recent">("ratio");
  const [found, setFound] = useState<Found | null>(null);
  const [records, setRecords] = useState<OsRecord[]>([]);
  const [openNiches, setOpenNiches] = useState(0);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState("");
  const [error, setError] = useState("");
  const team = profile?.team || "콘텐츠";
  // 채널별 주제 찾기 (대표 2026-12-14): the channel whose 분류 · 매일 보는 채널 · 담아 둔 영상 the screen shows; "" = the 기본 채널.
  const cards = useChannelCards();
  const [channelId, setChannelId] = useState("");
  const card = cards.find(row => row.id === channelId) ?? cards[0];
  const home = !card || card.id === cards[0]?.id;
  const ypChannel = home ? undefined : card.id;
  const categories = useMemo(() => discoverCategoriesOf(card, home), [card, home]);
  const pickChannel = (id: string) => { setChannelId(id); setQuery(""); setSource(null); setPick({ category: "all" }); };
  // The channel chosen above (주제 후보) moves this one too, as if picked here: kept results only, never a new search.
  useEffect(() => { if (channel) pickChannel(channel); }, [channel]);

  const [run, setRun] = useState({ number: 0, key: "" });
  const params = (next: Query) => new URLSearchParams({ days, ...next, ...(ypChannel ? { channel: ypChannel } : {}) }).toString();
  const key = params(pick);
  const noCategories = "category" in pick && !categories.length;
  const startSearch = () => {
    const next = query.trim() ? { q: query.trim() } : "q" in pick ? { category: "all" } : pick;
    setSource("found");
    setPick(next);
    setRun(previous => ({ number: previous.number + 1, key: params(next) }));
  };
  const lastRun = useRef(0);
  useEffect(() => {
    let active = true;
    const explicit = run.key === key && run.number > lastRun.current;
    if (explicit) lastRun.current = run.number;
    setError(""); setFound(null);
    if (demo) {
      setFound({ videos: DEMO_VIDEOS, channels: DEMO_CHANNELS, at: "", cached: false });
      setBusy(false); return;
    }
    if (!accessToken || noCategories) { setBusy(false); return; }
    setBusy(true);
    apiRequest<Found>(`/api/v1/content/youtube/discover?${key}&${explicit ? "refresh=1" : "cachedOnly=1"}`, { token: accessToken })
      .then(result => { if (active) setFound(result); })
      .catch(reason => { if (active) setError(errorMessage(reason)); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [accessToken, demo, key, run, noCategories]);
  const loadRecords = useCallback(async () => {
    if (demo || !accessToken) return;
    try { setRecords((await listAllRecordsOfType(accessToken, "content_topic")).filter(row => contentOrigin(row) !== "test" && row.metadata?.workflow !== "youtube_v1")); }
    catch (reason) { setError(errorMessage(reason)); }
  }, [accessToken, demo]);
  useEffect(() => { void loadRecords(); }, [loadRecords]);

  const kind = (row: OsRecord) => meta<string>(row, "studioKind", ""); const from = (row: OsRecord) => meta<string>(row, "discoverySource", "");
  // A record kept before channels (no ypChannel) is the 기본 채널's.
  const mine = (row: OsRecord) => (meta<string>(row, "ypChannel", "") || undefined) === ypChannel;
  const everyChannel = records.filter(row => kind(row) === "channel");
  // 영상 QA 7/7: one row per YouTube channel and per video — the same channel kept twice showed 6 for 4, and its videos 2~3 times.
  const once = <T,>(rows: T[], id: (row: T) => string) => { const seen = new Set<string>(); return rows.filter(row => { const key = id(row); if (!key) return true; if (seen.has(key)) return false; seen.add(key); return true; }); };
  const channels = once(everyChannel.filter(mine), row => meta<string>(row, "channelId", ""));
  const kept = records.filter(row => kind(row) === "outlier" && from(row) === "keyword" && mine(row));
  const watched = new Set(channels.map(row => meta<string>(row, "channelId", "")));
  const tracked = once(records.filter(row => kind(row) === "outlier" && ["tracked_channel", "rising_channel"].includes(from(row)) && watched.has(meta<string>(row, "channelId", ""))), row => meta<string>(row, "youtubeId", ""));
  const source: Source = picked ?? (tracked.length ? "tracked" : "found");
  const keptIds = new Set(kept.map(row => meta<string>(row, "youtubeId", "")));
  const trackedChannelIds = new Set(everyChannel.map(row => meta<string>(row, "channelId", "")));
  const excludes = useMemo(() => discoverExcludesOf(card), [card]);
  const foundVideos = (found?.videos ?? []).filter(video => matchesDiscoverScope(video.title, "category" in pick ? pick.category : "all", categories, excludes));
  const hiddenCount = (found?.videos.length ?? 0) - foundVideos.length;
  const foundChannelIds = new Set(foundVideos.map(video => video.channelId));
  const foundBreakouts = foundVideos.filter(isBreakout);
  const base = source === "found" ? (onlyBreakouts ? foundBreakouts : foundVideos) : (source === "kept" ? kept : tracked).map(asVideo);
  const shown = base.slice().sort((a, b) => sort === "views" ? b.viewCount - a.viewCount : sort === "recent" ? (b.publishedAt ?? "").localeCompare(a.publishedAt ?? "") : (b.ratio ?? -1) - (a.ratio ?? -1));
  const candidates = (found?.channels ?? []).filter(channel => foundChannelIds.has(channel.id) && (channel.median ?? 0) >= BREAKOUT.minMedian);

  const keep = async (video: DiscoverVideo) => {
    if (!accessToken || keptIds.has(video.id)) return;
    setSaving(video.id); setError(""); setKeepFailed(current => { const next = { ...current }; delete next[video.id]; return next; });
    try {
      await createRecord(accessToken, keptVideoRecord(video, video.query ?? ("q" in pick ? pick.q : pick.category), team, ypChannel));
      await loadRecords();
    } catch (reason) { setKeepFailed(current => ({ ...current, [video.id]: errorMessage(reason) })); } finally { setSaving(""); }
  };
  const track = async (channel: DiscoverChannel) => {
    if (!accessToken || trackedChannelIds.has(channel.id)) return;
    setSaving(channel.id); setError("");
    const letter = "category" in pick && pick.category !== "all" ? pick.category : found?.videos.find(video => video.channelId === channel.id)?.query;
    const category = categoryName(categories, letter) || "검색으로 찾음";
    try {
      await createRecord(accessToken, { recordType: "content_topic", title: channel.title, description: "", status: "active", priority: "normal", stage: "관찰 채널", brand: "브랜디액션", team, sourceUrl: channel.url,
        tags: ["관찰채널", category], metadata: { studioKind: "channel", category, region: "KR", channelId: channel.id, subscribers: channel.subscribers, median: channel.median, verifiedAt: new Date().toISOString(), ...(ypChannel ? { ypChannel } : {}) } });
      await loadRecords();
    } catch (reason) { setError(errorMessage(reason)); } finally { setSaving(""); }
  };
  const label = "q" in pick ? `“${pick.q}”` : pick.category === "all" ? "전체 분류" : categories.find(([letter]) => letter === pick.category)?.[1] ?? "";
  const searchable = tab === "channels" || tab === "breakouts";
  const emptyCache = !demo && found?.cached && !found.at;

  return <>
    {bare ? null : <div className="yp-mv-head"><h1 className="page-title" data-ui="page-title">주제 찾기</h1><span style={{ flex: 1 }} /><Link className="yp-btn" href="/content/projects">← 내 영상</Link></div>}
    <div className="yp-seg2 yp-disc-tabs" role="tablist" aria-label="주제 찾기 단계">{([["channels", `① 채널 모으기 ${channels.length}`], ["breakouts", `② 터진 영상 ${busy ? "" : foundBreakouts.length + tracked.length}`], ["niche", `③ 틈새 ${openNiches}`], ["x", "X 글"]] as const).map(([key, text]) =>
      <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? "yp-on" : ""} onClick={() => setTab(key)}>{text}</button>)}</div>
    <p className="yp-hint" style={{ margin: "8px 0 12px" }}>{TAB_HINT[tab]}</p>
    {cards.length > 1 && tab !== "x" ? <div className="yp-disc-bar"><label className="yp-check">채널
      <select className="yp-in yp-w-auto" aria-label="주제 찾기 채널" value={card?.id ?? ""} onChange={event => pickChannel(event.target.value)}>{cards.map((row, index) => <option key={row.id} value={row.id}>{row.name}{index === 0 ? " (기본)" : ""}</option>)}</select></label></div> : null}
    {searchable ? <>
      <form className="yp-disc-search" onSubmit={event => { event.preventDefault(); startSearch(); }}>
        <Search size={16} className="yp-i" aria-hidden="true" /><input className="yp-in" type="search" value={query} onChange={event => setQuery(event.target.value)} onFocus={event => event.currentTarget.select()} placeholder="키워드로 찾기 · 예) 직장인 강점 찾기" aria-label="키워드로 찾기" />
        <button type="submit" className="yp-btn yp-pri" disabled={busy || query.trim().length === 1}>찾기</button><CostTag kind="youtube" /></form>
      {noCategories ? <p className="yp-hint">이 채널은 아직 분류가 없어요. 키워드로 찾거나 링크관리 › 채널에서 이 채널의 「주제 찾기 분류」를 넣어 주세요.</p> : null}
      <div className="yp-chips" role="group" aria-label="분류" hidden={!categories.length}>
        <button type="button" className={`yp-chip${"category" in pick && pick.category === "all" ? " yp-on" : ""}`} onClick={() => { setQuery(""); setSource("found"); setPick({ category: "all" }); }}>전체</button>
        {categories.map(([letter, name]) => <button key={letter} type="button" className={`yp-chip${"category" in pick && pick.category === letter ? " yp-on" : ""}`} onClick={() => { setQuery(""); setSource("found"); setPick({ category: letter }); }}>{letter} {name}</button>)}
      </div>
      <div className="yp-disc-bar">
        <span className="yp-hint" style={{ margin: 0 }}>{demo ? "예시 영상" : found?.at ? `최근 검색 · ${new Date(found.at).toLocaleString("ko-KR")}` : "찾기를 누르면 유튜브에서 검색해요."}{hiddenCount > 0 ? ` · 분류 밖 영상 ${hiddenCount}개 제외` : ""}</span>
        <span style={{ flex: 1 }} />
        <select className="yp-in yp-w-auto" aria-label="기간" value={days} onChange={event => setDays(event.target.value)}><option value="30">최근 30일</option><option value="90">최근 90일</option><option value="365">최근 1년</option><option value="all">전체 기간</option></select>
      </div>
    </> : null}
    {error ? <div className="yp-note yp-warn" role="alert"><div>{error}</div></div> : null}

    {tab === "channels" ? <>
      <div className="yp-fld-h"><b>{label} 채널 {busy ? "" : `${candidates.length}곳`}</b><span className="yp-gq">터진 영상이 많은 순</span></div>
      {busy ? <p className="yp-pempty" role="status">유튜브에서 {label} 채널을 찾는 중이에요… {"category" in pick && pick.category === "all" ? "(전체는 20초쯤 걸려요)" : ""}</p>
        : candidates.length ? <div className="yp-dch-list">{candidates.map(channel => <article key={channel.id} className="yp-dch">
          <div className="yp-dch-h">
            <span style={{ flex: 1, minWidth: 0 }}><a href={channel.url} target="_blank" rel="noreferrer"><b>{channel.title}</b></a><br />
              <span className="yp-muted">{channel.subscribers ? `구독자 ${compactCount(channel.subscribers)} · ` : ""}평소 {compactCount(channel.median ?? 0)}회</span></span>
            {channel.breakouts ? <span className="yp-tag yp-ok">터진 영상 {channel.breakouts}개 · 최고 {ratioLabel(channel.best ?? 0)}</span> : <span className="yp-tag">터진 영상 없음</span>}
            <button type="button" className="yp-btn yp-sm" disabled={demo || trackedChannelIds.has(channel.id) || saving === channel.id} onClick={() => void track(channel)}>{trackedChannelIds.has(channel.id) ? "매일 보는 중" : saving === channel.id ? "넣는 중…" : <><Plus size={13} aria-hidden="true" /> 매일 보기에 넣기</>}</button>
          </div>
          {channel.top.length ? <div className="yp-dch-v">{channel.top.map(video => <a key={video.id} className="yp-ref-thumb" href={video.url} target="_blank" rel="noreferrer" title={video.title}
            style={{ backgroundImage: `url(${video.thumbnail || `https://i.ytimg.com/vi/${video.id}/mqdefault.jpg`})` }} aria-label={`${video.title} 유튜브에서 보기`}><span>{ratioLabel(video.ratio ?? 0)}</span></a>)}</div> : null}
        </article>)}</div>
        : <p className="yp-pempty">{emptyCache ? "저장된 검색 결과가 없어요. 찾기를 눌러 첫 검색을 시작하세요." : "찾은 채널이 없어요. 기간을 늘리거나 다른 분류를 골라 보세요."}</p>}
      <ChannelManager channels={channels} onChanged={loadRecords} demo={demo} token={accessToken} team={team} categories={categories} ypChannel={ypChannel} />
    </> : null}

    {tab === "breakouts" ? <>
      <div className="yp-disc-bar" style={{ marginTop: 0 }}>
        <div className="yp-seg2" role="tablist" aria-label="어디서 찾은 영상">{([["found", `찾은 영상 · ${label}`], ["tracked", `매일 보는 채널 ${tracked.length}`], ["kept", `담아 둔 영상 ${kept.length}`]] as const).map(([key, text]) =>
          <button key={key} type="button" role="tab" aria-selected={source === key} className={source === key ? "yp-on" : ""} onClick={() => setSource(key)}>{text}</button>)}</div>
        <span style={{ flex: 1 }} />
        {source === "found" ? <label className="yp-check"><input type="checkbox" checked={onlyBreakouts} onChange={event => setOnlyBreakouts(event.target.checked)} /> 평소의 {BREAKOUT.ratio}배 넘는 것만</label> : null}
        <select className="yp-in yp-w-auto" aria-label="정렬" value={sort} onChange={event => setSort(event.target.value as typeof sort)}><option value="ratio">평소 대비 높은 순</option><option value="views">조회수 높은 순</option><option value="recent">최신순</option></select>
      </div>
      {source === "found" && busy ? <p className="yp-pempty" role="status">유튜브에서 {label} 영상을 찾고 채널마다 평소 조회수를 재는 중이에요… {"category" in pick && pick.category === "all" ? "(전체는 20초쯤 걸려요)" : ""}</p>
        : shown.length ? <div className="yp-ref-grid">{shown.map(video => <article key={video.id} className="yp-ref">
          <a className="yp-ref-thumb" href={video.url} target="_blank" rel="noreferrer" style={video.thumbnail ? { backgroundImage: `url(${video.thumbnail})` } : undefined} aria-label={`${video.title} 유튜브에서 보기`}>
            {video.durationSeconds ? <span>{durationLabel(video.durationSeconds)}</span> : null}</a>
          <div className="yp-ref-b">
            <a className="yp-ref-t" href={video.url} target="_blank" rel="noreferrer" title={video.title}>{video.title}</a>
            <span className="yp-muted">{video.channelTitle}{video.subscribers ? ` · 구독자 ${compactCount(video.subscribers)}` : ""}</span>
            <span className="yp-muted">조회 {compactCount(video.viewCount)}{video.publishedAt ? ` · ${ageLabel(video.publishedAt)}` : ""}</span>
            <span className="yp-row-btns" style={{ marginTop: 0 }}>
              {video.ratio !== null ? <span className={`yp-tag${video.ratio >= BREAKOUT.ratio ? " yp-ok" : ""}`}>평소의 {ratioLabel(video.ratio)}{video.median ? ` (평소 ${compactCount(video.median)}회)` : ""}</span> : null}
              {video.viewSubscriberRatio !== null ? <span className="yp-tag">구독자의 {ratioLabel(video.viewSubscriberRatio)}</span> : null}</span>
            <div className="yp-row-btns">
              {source !== "kept" ? <button type="button" className="yp-btn yp-sm" disabled={demo || keptIds.has(video.id) || saving === video.id} onClick={() => void keep(video)}>{keptIds.has(video.id) ? "담았어요" : saving === video.id ? "담는 중…" : keepFailed[video.id] ? "다시 담기" : "틈새 재료로 담기"}</button> : null}
              {/* 로건 QA 10/30: the card's reason came over empty — the search words (or the video's title) start the 주제, its source the 메모. */}
              <Link className="yp-btn yp-sm yp-pri" href={newVideoHref([video], { note: `참고 영상에서 시작: ${video.title} · ${video.channelTitle}`, channel: card?.id })}>새 영상으로 만들기</Link></div>
            {keepFailed[video.id] ? <span className="yp-errline" role="alert">담지 못했어요: {keepFailed[video.id]}</span> : null}
          </div></article>)}</div>
        : <p className="yp-pempty">{source === "kept" ? "담아 둔 영상이 없어요. 찾은 영상에서 [틈새 재료로 담기]를 눌러요." : source === "tracked" ? "매일 보는 채널에서 평소보다 크게 나온 영상이 생기면 여기에 모여요. ① 채널 모으기에서 채널을 넣어요."
          : emptyCache ? "저장된 검색 결과가 없어요. 찾기를 눌러 첫 검색을 시작하세요." : onlyBreakouts && foundVideos.length ? `분류에 맞는 영상 ${foundVideos.length}개 중 평소의 ${BREAKOUT.ratio}배를 넘은 영상이 없어요. 기간을 늘리거나 다른 분류를 눌러 보세요.` : "찾은 영상이 없어요. 기간을 늘리거나 다른 분류를 눌러 보세요."}</p>}
    </> : null}

    {tab === "x" ? <XPostSearch bundles={home ? undefined : channelBundles(categories)} channel={card?.id} /> : null}
    <div hidden={tab !== "niche"}><NicheBoard token={accessToken} demo={demo} profile={profile} channel={card?.id} onCount={setOpenNiches} /></div>
  </>;
}

const STAGE_TAG = { confirmed: ["확인된 주제", " yp-ok"], watch: ["지켜보는 것", " yp-warn"], solo: ["혼자 터뜨린 것", ""] } as const;
const DECISION: Record<NicheDecision, string> = { plan: "새 영상으로 만듦", watch: "더 지켜보기", drop: "안 하기" };
const nicheNote = (niche: NicheCluster) => `틈새: ${niche.title}\n제목 공식: ${niche.formula}\n시청자가 원하는 것: ${niche.desire}\n바꿔 쓰는 법: ${niche.rule}\n근거: 서로 다른 채널 ${niche.channels}곳 · 영상 ${niche.videos.length}편`;

/** ③ 틈새: the staff member's AI groups 터진 영상 by title formula; the team decides each group. */
function NicheBoard({ token, demo, profile, channel, onCount }: { token: string | null; demo: boolean; profile: ReturnType<typeof useSession>["profile"]; channel?: string; onCount: (count: number) => void }) {
  const router = useRouter();
  const [board, setBoard] = useState<Board | null>(null);
  const [send, setSend] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    if (demo) { setBoard(DEMO_BOARD); return; }
    if (!token) return;
    setBoard(null); setError("");
    try { setBoard(await apiRequest<Board>(`/api/v1/content/youtube/niches${channel ? `?channel=${channel}` : ""}`, { token })); } catch (reason) { setError(errorMessage(reason)); }
  }, [token, demo, channel]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { onCount(board?.clusters.filter(niche => !niche.decision && niche.stage !== "solo").length ?? 0); }, [board, onCount]);
  const page = useMemo(() => ({ demo, accessToken: token, profile, bundle: board ? { project: { id: board.boardId, version: 0 } } : null }), [demo, token, profile, board]);
  const job = useStaffJob(page, "niche", load);
  const decide = async (niche: NicheCluster, decision: NicheDecision | null) => {
    setError("");
    if (decision === "plan" && niche.videos[0]) {
      if (!demo) { setBusy(niche.id); try { await apiRequest("/api/v1/content/youtube/niches", { method: "POST", token, body: JSON.stringify({ clusterId: niche.id, decision, ...(channel ? { channel } : {}) }) }); } catch (reason) { setError(errorMessage(reason)); setBusy(""); return; } }
      router.push(newVideoHref(niche.videos, { title: niche.title, note: nicheNote(niche), channel })); return;
    }
    if (demo) { setBoard(current => current && { ...current, clusters: current.clusters.map(row => row.id === niche.id ? { ...row, decision: decision ? { value: decision, at: new Date().toISOString(), by: "예시" } : undefined } : row) }); return; }
    setBusy(niche.id);
    try { const next = await apiRequest<Omit<Board, "pool">>("/api/v1/content/youtube/niches", { method: "POST", token, body: JSON.stringify({ clusterId: niche.id, decision, ...(channel ? { channel } : {}) }) }); setBoard(current => current && { ...current, ...next }); }
    catch (reason) { setError(errorMessage(reason)); } finally { setBusy(""); }
  };
  if (!board) return error ? <div className="yp-note yp-warn" role="alert"><div>{error}</div></div> : <p className="yp-pempty" role="status">틈새 판을 불러오는 중이에요…</p>;
  const open = board.clusters.filter(niche => !niche.decision);
  const decided = [...board.clusters.filter(niche => niche.decision), ...board.settled];
  const sections = [["confirmed", "정해야 할 것", "서로 다른 채널 3곳 이상에서 같은 공식이 터졌어요"], ["watch", "지켜보는 것", "다른 채널 한 곳만 더 나오면 위로 올라와요"], ["solo", "혼자 터뜨린 것", "한 곳에서만 터졌어요. 근거가 약해요"]] as const;
  const card = (niche: NicheCluster) => <details key={niche.id} className="yp-niche">
    <summary><span className="yp-niche-t">{niche.title}</span>
      <span className="yp-row-btns" style={{ marginTop: 0 }}><span className={`yp-tag${STAGE_TAG[niche.stage][1]}`}>{STAGE_TAG[niche.stage][0]}</span>{niche.decision ? <span className="yp-tag yp-acc">{DECISION[niche.decision.value]}</span> : null}
        <span className="yp-muted">서로 다른 채널 {niche.channels}곳 · 영상 {niche.videos.length}편</span></span>
      <span className="yp-muted">{niche.formula}</span></summary>
    <div className="yp-niche-b">
      <dl className="yp-kv" style={{ gridTemplateColumns: "120px minmax(0,1fr)", fontSize: 14 }}><dt>제목 공식</dt><dd>{niche.formula}</dd><dt>시청자가 원하는 것</dt><dd>{niche.desire}</dd><dt>바꿔 쓰는 법</dt><dd>{niche.rule}</dd></dl>
      <div className="yp-dch-v">{niche.videos.slice(0, 8).map((video: NicheVideo) => <a key={video.id} className="yp-ref-thumb" href={video.url} target="_blank" rel="noreferrer" title={`${video.title} · ${video.channelTitle}`}
        style={{ backgroundImage: `url(${video.thumbnail || `https://i.ytimg.com/vi/${video.id}/mqdefault.jpg`})` }} aria-label={`${video.title} 유튜브에서 보기`}>{video.ratio ? <span>{ratioLabel(video.ratio)}</span> : null}</a>)}</div>
      <ul className="yp-hist" style={{ margin: "8px 0" }}>{niche.videos.map(video => <li key={video.id}><span style={{ flex: 1, minWidth: 0 }}><a href={video.url} target="_blank" rel="noreferrer">{video.title}</a> <span className="yp-muted">— {video.channelTitle} · 조회 {compactCount(video.viewCount)}{video.ratio ? ` · 평소의 ${ratioLabel(video.ratio)}` : ""}</span></span></li>)}</ul>
      {niche.decision ? <div className="yp-row-btns"><span className="yp-muted">{niche.decision.by} · {ageLabel(niche.decision.at)} {DECISION[niche.decision.value]}</span>
        {board.clusters.some(row => row.id === niche.id) ? <button type="button" className="yp-btn yp-sm" disabled={busy === niche.id} onClick={() => void decide(niche, null)}>되돌리기</button> : null}
        {niche.decision.value === "plan" && niche.videos[0] ? <Link className="yp-btn yp-sm" href={newVideoHref(niche.videos, { title: niche.title, note: nicheNote(niche), channel })}>하나 더 만들기</Link> : null}</div>
        : <div className="yp-row-btns"><button type="button" className="yp-btn yp-sm yp-pri" disabled={busy === niche.id} onClick={() => void decide(niche, "plan")}>새 영상으로 만들기</button>
          <button type="button" className="yp-btn yp-sm" disabled={busy === niche.id} onClick={() => void decide(niche, "watch")}>더 지켜보기</button>
          <button type="button" className="yp-btn yp-sm" disabled={busy === niche.id} onClick={() => void decide(niche, "drop")}>안 하기</button></div>}
    </div></details>;
  return <>
    <section className="yp-card" style={{ marginBottom: 12 }}><div className="yp-card-b">
      <div className="yp-row-btns" style={{ marginTop: 0, alignItems: "center" }}>
        <span style={{ flex: 1, minWidth: 220 }}><b>묶을 재료: 터진 영상 {board.pool}개</b><br /><span className="yp-muted">담아 둔 영상 · 매일 보는 채널 · 지금까지 찾은 터진 영상{board.at ? ` · 마지막 묶음 ${ageLabel(board.at)}${board.by ? ` (${board.by})` : ""}` : ""}</span></span>
        <button type="button" className="yp-btn yp-pri" disabled={demo || board.pool < 3 || job.open} onClick={() => setSend(true)}><Sparkles size={14} aria-hidden="true" /> 내 AI로 틈새 묶기</button></div>
      <JobLine job={job} onRetry={() => setSend(true)} />
      {board.pool < 3 ? <p className="yp-hint" style={{ margin: "8px 0 0" }}>터진 영상이 3개 이상 모이면 묶을 수 있어요. ② 터진 영상에서 분류를 눌러 찾아요.</p> : null}
    </div></section>
    {error ? <div className="yp-note yp-warn" role="alert"><div>{error}</div></div> : null}
    {sections.map(([stage, name, hint]) => { const list = open.filter(niche => niche.stage === stage); return <section key={stage} style={{ marginBottom: 16 }}>
      <div className="yp-fld-h"><b>{name} {list.length}</b><span className="yp-gq">{hint}</span></div>
      {list.length ? list.map(card) : <p className="yp-pempty" style={{ padding: "12px 0" }}>{board.at ? "없어요." : "아직 묶은 적이 없어요. [내 AI로 틈새 묶기]를 눌러요."}</p>}</section>; })}
    {decided.length ? <section><div className="yp-fld-h"><b>이미 정한 것 {decided.length}</b></div>{decided.map(card)}</section> : null}
    <SendDialog page={page} task="niche" open={send} onClose={() => setSend(false)} job={job} />
  </>;
}

/** 내 채널 목록: the channels the hourly check watches; add one by its exact address (never guessed from a name) or take one off. */
function ChannelManager({ channels, onChanged, demo, token, team, categories, ypChannel }: { channels: OsRecord[]; onChanged: () => Promise<void>; demo: boolean; token: string | null; team: string;
  categories: readonly DiscoverCategory[]; ypChannel?: string }) {
  const [input, setInput] = useState("");
  const [picked, setCategory] = useState("");
  const category = picked || categoryName(categories, categories[0]?.[0]) || "주소로 넣음";
  const [found, setFound] = useState<YoutubeChannelIdentity | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const verify = async () => {
    if (input.trim().length < 2) return;
    setBusy(true); setError(""); setFound(null);
    try { setFound((await resolveYoutubeChannel(token, input.trim())).channel); } catch (reason) { setError(errorMessage(reason)); } finally { setBusy(false); }
  };
  const add = async () => {
    if (!found || !token) return;
    setBusy(true); setError("");
    try {
      await createRecord(token, { recordType: "content_topic", title: found.title, description: "", status: "active", priority: "normal", stage: "관찰 채널", brand: "브랜디액션", team, sourceUrl: found.url,
        tags: ["관찰채널", category], metadata: { studioKind: "channel", category, region: "KR", channelId: found.id, handle: found.handle, thumbnail: found.thumbnail, subscribers: found.subscribers,
          videoCount: found.videos, totalViews: found.views, verifiedAt: new Date().toISOString(), ...(ypChannel ? { ypChannel } : {}) } });
      setInput(""); setFound(null); await onChanged();
    } catch (reason) { setError(errorMessage(reason)); } finally { setBusy(false); }
  };
  const remove = async (channel: OsRecord) => {
    if (!token || !window.confirm(`「${channel.title}」 채널을 매일 보기에서 뺄까요? 지금까지 모인 영상은 그대로 남아요.`)) return;
    setBusy(true); setError("");
    try { await archiveRecord(token, channel.id); await onChanged(); } catch (reason) { setError(errorMessage(reason)); } finally { setBusy(false); }
  };
  return <section className="yp-card" style={{ marginTop: 16 }}><div className="yp-card-h"><b>매일 보는 채널 {channels.length}곳</b><span className="yp-gq">터진 영상이 생기면 ② 터진 영상에 모여요</span></div>
    <div className="yp-card-b">
      {channels.length ? <ul className="yp-hist" style={{ marginBottom: 10 }}>{channels.map(channel => <li key={channel.id} style={{ alignItems: "center" }}><span style={{ flex: 1, minWidth: 0 }}><b>{channel.title}</b> <span className="yp-muted">{String(channel.metadata?.category ?? "분류 없음")}{channel.metadata?.subscribers ? ` · 구독자 ${compactCount(Number(channel.metadata.subscribers))}` : ""}</span></span>
        {channel.source_url ? <a className="yp-ib" href={channel.source_url} target="_blank" rel="noreferrer" aria-label={`${channel.title} 열기`}><ExternalLink size={14} /></a> : null}
        <button type="button" className="yp-ib" disabled={demo || busy} aria-label={`${channel.title} 빼기`} onClick={() => void remove(channel)}><X size={14} /></button></li>)}</ul>
        : <p className="yp-hint" style={{ marginTop: 0 }}>아직 매일 보는 채널이 없어요. 위에서 [매일 보기에 넣기]를 누르거나 주소로 넣어요.</p>}
      <div className="yp-savebar"><input className="yp-in" style={{ flex: 1, minWidth: 200 }} value={input} onChange={event => { setInput(event.target.value); setFound(null); }} placeholder="채널 주소 또는 @핸들로 넣기" aria-label="채널 주소" />
        <button type="button" className="yp-btn" disabled={demo || busy || input.trim().length < 2} onClick={() => void verify()}>채널 확인</button><CostTag kind="youtube" /></div>
      {found ? <div className="yp-savebar" style={{ marginTop: 8 }}><span style={{ flex: 1, minWidth: 0 }}><b>{found.title}</b> <span className="yp-muted">{found.handle} · 구독자 {compactCount(found.subscribers)}</span></span>
        <select className="yp-in yp-w-auto" aria-label="분류" value={category} onChange={event => setCategory(event.target.value)}>{categories.map(([letter]) => <option key={letter} value={categoryName(categories, letter)}>{categoryName(categories, letter)}</option>)}</select>
        <button type="button" className="yp-btn yp-pri" disabled={busy} onClick={() => void add()}><Plus size={14} /> 넣기</button></div> : null}
      {error ? <div className="yp-errline" role="alert">{error}</div> : null}
    </div></section>;
}
