"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Bookmark, ChevronDown, ChevronUp, EyeOff, Folder, History, House, LayoutGrid, List, Search, SlidersHorizontal, TrendingUp, X } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { ageLabel, compactCount, durationLabel } from "@/lib/youtube-process/discover";
import { commonTitleWords, EMPTY_FILTER, EXPOSURE_EDGES, filterCount, finderRow, GRADES, isStopped, LENGTHS, matchesFilter, matchesText, PRESETS, rangeStats, similarQuery, sortRows, type FinderFilter, type FinderRow, type Keep, type SortKey } from "@/lib/youtube-process/finder";
import { CostTag } from "./cost-notice";
import { AnalysisHead, API, ChannelSearch, Comments, COUNTRY, demoChannels, GradeChip, HotHead, hotOrder, HotTitles, message, times, VideoInfo, type Analysis, type Gain, type HotData, type Ours, type Watched } from "./youtube-process-finder-channels";
import { HomePreview, ThumbSimilar } from "./youtube-process-finder-thumbs";
import { StructureStore, TitleSplit } from "./youtube-process-finder-titles";
import { useSession } from "./session-provider";

type Result = { rows: FinderRow[]; next: string | null; at: string; cached: boolean; historyId: string; q?: string; country?: string; short?: boolean };
type HistoryRow = { id: string; q: string; country: string; count: number; at: string; by: string; mine: boolean; short?: boolean };
const KINDS = [["all", "전체"], ["long", "롱폼"], ["short", "쇼츠"]] as const;
type Hidden = { kind: "hide_video" | "hide_channel"; target: string; label: string; created_at: string };
type Tab = "search" | "channels" | "analysis" | "collected" | "hot" | "hidden";
const TABS = [["search", "영상 찾기"], ["channels", "채널 찾기"], ["analysis", "채널 분석"], ["collected", "수집한 영상"], ["hot", "핫 비디오"], ["hidden", "제거한 것"]] as const;
const SAVED_KEY = "yp-finder-filters";
/** The demo's found videos: example numbers only, so the screen can be tried without YouTube. */
const demoRows = (): FinderRow[] => { // one long title, to see wrapping
  const now = Math.floor(Date.now() / 1000), day = 86_400;
  return ([["이거 모르고 이직하면 1년 손해 봅니다", "커리어 노트", 412_000, 38_000, 61_000, 40, 2.1, 980, 842],
    ["일 잘하는 사람은 회의에서 이 말을 안 합니다", "퇴근 후 한 시간", 186_000, 12_400, 22_000, 420, 1.3, 610, 1124],
    ["강점 검사 결과지를 받고도 뭘 해야 할지 모르겠다면: 상위 5개 테마를 내 일에 붙여 읽는 법 3단계 (직장인 · 이직 준비 · 프리랜서)", "스트렝스 랩", 96_000, 54_000, 88_000, 15, 0.7, 240, 512],
    ["팀장이 절대 말해 주지 않는 평가 기준", "직장인 생존기", 1_240_000, 310_000, 420_000, 700, 0.3, 4100, 1380],
    ["직장인 월요일이 싫은 진짜 이유", "작은 연구실", 58_000, 4_200, 6_000, 9, 3.4, 420, 48],
    ["직장인 신입 때 알았으면 좋았을 5가지", "오늘도 출근", 23_000, 91_000, 140_000, 200, 0.1, 35, 150]] as const)
    .map(([title, channelTitle, views, subscribers, channelAvg, age, push, comments, seconds], index) => {
      const average = views / age, gain = Math.round(average * push);
      return finderRow({ id: `demo${String(index).padStart(7, "0")}`, title, channelId: `demo-${channelTitle}`, channelTitle, publishedAt: new Date((now - age * day) * 1000).toISOString(), seconds, thumb: "",
        views, likes: Math.round(views / 40), comments, subscribers, channelAvg, vertical: index === 5, cc: index === 2, channelVideos: 40 + index * 97, collectedBy: index === 1 ? ["직원"] : [], hidden: false,
        points: index === 5 ? [[now, views]] : [[now - 3 * day, views - gain - Math.round(average * 2)], [now - 2 * day, views - gain - Math.round(average)], [now - day, views - gain], [now, views]] });
    });
};
const demoCollected = (): FinderRow[] => {
  const now = Math.floor(Date.now() / 1000), day = 86_400, at = (days: number) => new Date((now - days * day) * 1000).toISOString();
  const [first, second, , old] = demoRows();
  const average = old.views / 700;
  return [
    finderRow({ ...old, keeps: [{ by: "직원 A", at: at(14), folder: "다시 뜰 주제", memo: "2년 된 영상이 다시 뜸 → 우리 주제로", mine: false }],
      points: [[now - 3 * day, old.views - Math.round(average * 3)], [now - 2 * day, old.views - Math.round(average * 2.8)], [now - day, old.views - Math.round(average * 2.5)], [now, old.views]] }),
    finderRow({ ...first, keeps: [{ by: "나", at: at(0), folder: "도입부 참고", memo: "도입부 질문 방식 참고", mine: true }, { by: "직원 B", at: at(2), folder: "썸네일 참고", memo: "", mine: false }] }),
    finderRow({ ...second, keeps: [{ by: "직원 B", at: at(5), folder: "", memo: "제목 길이 참고", mine: false }] }),
  ].map(row => ({ ...row, collectedBy: (row.keeps ?? []).map(keep => keep.by) }));
};
const shortDate = (iso: string) => `${Number(iso.slice(5, 7))}.${iso.slice(8, 10)}`;
/** My 수집 of this row with a change applied (added when I had none): what the demo and an optimistic update show. */
const withMine = (row: FinderRow, change: Partial<Keep> | null): FinderRow => {
  const others = (row.keeps ?? []).filter(keep => !keep.mine), mine = (row.keeps ?? []).find(keep => keep.mine);
  const keeps = change ? [...others, { by: "나", at: new Date().toISOString(), folder: "", memo: "", ...mine, ...change, mine: true }] : others;
  return { ...row, keeps, collectedBy: keeps.map(keep => keep.by) };
};
/** The demo's channel: a year of uploads where the tenth takes off (the 퍼스트 히트). */
const demoAnalysis = (): Analysis => {
  const now = Math.floor(Date.now() / 1000), day = 86_400, channel = demoChannels()[0];
  const views = [900, 1400, 1100, 1800, 1300, 2100, 1600, 1900, 2400, 61_000, 9800, 14_000, 7200, 44_000, 12_000, 38_000, 31_000, 96_000];
  return { channel, at: new Date().toISOString(), rows: views.map((count, index) => { const age = (views.length - index) * 10 + 4, gain = Math.round(count / age * [2.2, 0.1, 0.7][index % 3]);
    return finderRow({ id: `democh${String(index).padStart(5, "0")}`, title: index === 9 ? "회사 체질이 아닌 사람의 특징 5" : index === 17 ? "퇴사 전에 꼭 해 봐야 할 자기 분석" : `자기 분석 이야기 ${index + 1}편`, channelId: channel.id, channelTitle: channel.title,
      publishedAt: new Date((now - age * day) * 1000).toISOString(), seconds: index % 4 === 3 ? 45 : 600 + index * 31, thumb: "", views: count, likes: null, comments: Math.round(count / 300), subscribers: channel.subscribers, channelAvg: 4200,
      collectedBy: [], hidden: false, points: index === 17 ? [[now, count]] : [[now - day, count - gain], [now, count]] }); }) };
};
const demoHot = (): HotData => { const rows = demoRows(), date = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
  return { date, dates: [date], rows, at: new Date().toISOString(), lists: { all: rows.map(row => row.id), 27: rows.slice(0, 3).map(row => row.id), 26: rows.slice(3, 5).map(row => row.id), 28: [], 25: [], 22: rows.slice(5).map(row => row.id) } }; };
const watchUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`;
const planHref = (rows: FinderRow[]) => `/content/plan?project=new&view=topic${rows.slice(0, 8)
  .map(row => `&ref=${encodeURIComponent(watchUrl(row.id))}&refTitle=${encodeURIComponent(`${row.title} · ${row.channelTitle}`.slice(0, 120))}`).join("")}`;

/** The view count's path, drawn from the measured points. */
function Spark({ row, wide }: { row: FinderRow; wide?: boolean }) {
  const points = row.points;
  if (points.length < 2) return null;
  const w = wide ? 640 : 56, h = wide ? 160 : 18, t0 = points[0][0], t1 = points.at(-1)![0], v0 = points[0][1], v1 = Math.max(points.at(-1)![1], v0 + 1);
  const path = points.map(([t, v], index) => `${index ? "L" : "M"}${((t - t0) / Math.max(1, t1 - t0) * w).toFixed(1)} ${(h - 2 - (v - v0) / (v1 - v0) * (h - 4)).toFixed(1)}`).join(" ");
  return <svg className="yp-fd-spark" viewBox={`0 0 ${w} ${h}`} width={wide ? "100%" : w} height={h} preserveAspectRatio="none" aria-hidden="true"><path d={path} fill="none" stroke="currentColor" strokeWidth={wide ? 2 : 1.5} vectorEffect="non-scaling-stroke" /></svg>;
}

/** 필터: the same conditions as the reference tool, with the count the button will show. */
function FilterDrawer({ filter, rows, onChange, onClose }: { filter: FinderFilter; rows: FinderRow[]; onChange: (next: FinderFilter) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [saved, setSaved] = useState<{ name: string; filter: FinderFilter }[]>([]);
  useEffect(() => { dialog.current?.showModal(); try { setSaved(JSON.parse(localStorage.getItem(SAVED_KEY) ?? "[]")); } catch { /* an unreadable list starts empty */ } }, []);
  const keep = (next: { name: string; filter: FinderFilter }[]) => { setSaved(next); localStorage.setItem(SAVED_KEY, JSON.stringify(next)); };
  const set = (patch: Partial<FinderFilter>) => onChange({ ...filter, ...patch });
  const number = (key: "minViews" | "maxViews" | "minSubs" | "maxSubs" | "minLikes" | "maxLikes" | "minComments", placeholder: string) =>
    <input className="yp-in" type="number" min={0} step={key === "minComments" ? 0.1 : 1} inputMode="decimal" placeholder={placeholder} aria-label={placeholder} value={filter[key] ?? ""}
      onChange={event => set({ [key]: event.target.value === "" ? null : Math.max(0, Number(event.target.value)) })} />;
  const pills = <T extends string | number>(options: readonly (readonly [T, string])[], on: (value: T) => boolean, pick: (value: T) => void) =>
    <div className="yp-fd-pills">{options.map(([value, label]) => <button key={String(value)} type="button" className={`yp-chip${on(value) ? " yp-on" : ""}`} aria-pressed={on(value)} onClick={() => pick(value)}>{label}</button>)}</div>;
  // 등급 옆 숫자 (뷰트랩 「Good (39)」): how many of the found videos have that grade.
  const grades = (key: "contrib" | "perf" | "exposure") => pills(GRADES.slice().reverse().map(grade => [grade, `${grade} ${rows.filter(row => row.grade[key] === grade).length}`] as const), grade => filter[key].includes(grade),
    grade => set({ [key]: filter[key].includes(grade) ? filter[key].filter(item => item !== grade) : [...filter[key], grade] }));
  const section = (title: string, body: ReactNode, hint?: string) => <section className="yp-fd-sec"><h3>{title}</h3>{body}{hint ? <p className="yp-hint">{hint}</p> : null}</section>;
  const count = rows.filter(row => matchesFilter(row, filter)).length;
  const stats = (values: (number | null)[]) => { const found = rangeStats(values); return found ? `찾은 영상 · 합계 ${compactCount(found.sum)} · 평균 ${compactCount(found.avg)} · 중앙값 ${compactCount(found.median)}` : undefined; };
  return <dialog ref={dialog} className="yp-modal yp-fd-drawer" aria-label="필터" onClose={onClose} onClick={event => { if (event.target === dialog.current) onClose(); }}>
    <div className="yp-modal-h">필터<span className="yp-sp" /><button type="button" className="yp-btn yp-sm" onClick={() => onChange(EMPTY_FILTER)}>모두 지우기</button>
      <button type="button" className="yp-ib" aria-label="필터 닫기" onClick={onClose}><X size={16} /></button></div>
    <div className="yp-modal-b">
      {saved.length ? section("내 필터", <div className="yp-fd-pills">{saved.map(item => <span key={item.name} className="yp-chip"><button type="button" onClick={() => onChange({ ...EMPTY_FILTER, ...item.filter })}>{item.name}</button>
        <button type="button" aria-label={`${item.name} 지우기`} onClick={() => keep(saved.filter(row => row.name !== item.name))}><X size={12} /></button></span>)}</div>) : null}
      {section("영상 종류", pills(KINDS, value => filter.kind === value, kind => set({ kind })), "쇼츠 = 3분 이하 세로 영상")}
      {section("게시 기간", <>{pills([[0, "전체"], [7, "1주"], [30, "1개월"], [90, "3개월"], [365, "1년"]] as const, value => (filter.days ?? 0) === value && filter.olderThan === null, days => set({ days: days || null, olderThan: null }))}
        {pills([[365, "1년 넘은 영상만"], [730, "2년 넘은 영상만"]] as const, value => filter.olderThan === value, value => set({ olderThan: filter.olderThan === value ? null : value, days: null }))}</>)}
      {section("조회수", <><div className="yp-fd-range">{number("minViews", "최소 조회수")}<span>~</span>{number("maxViews", "최대 조회수")}</div>
        {pills([[10_000, "1만 이상"], [50_000, "5만 이상"], [100_000, "10만 이상"], [1_000_000, "100만 이상"]] as const, value => filter.minViews === value, value => set({ minViews: filter.minViews === value ? null : value }))}</>, [stats(rows.map(row => row.views)), "안저 로직: 도입부 참고는 5만 회 이상"].filter(Boolean).join(" · "))}
      {section("구독자", <><div className="yp-fd-range">{number("minSubs", "최소 구독자")}<span>~</span>{number("maxSubs", "최대 구독자")}</div>
        {pills([[10_000, "1만 이하"], [100_000, "10만 이하"]] as const, value => filter.maxSubs === value, value => set({ maxSubs: filter.maxSubs === value ? null : value }))}</>, stats(rows.map(row => row.subscribers)))}
      {section("좋아요", <><div className="yp-fd-range">{number("minLikes", "최소 좋아요")}<span>~</span>{number("maxLikes", "최대 좋아요")}</div>
        {pills([[1_000, "1천 이상"], [10_000, "1만 이상"], [100_000, "10만 이상"]] as const, value => filter.minLikes === value, value => set({ minLikes: filter.minLikes === value ? null : value }))}</>, stats(rows.map(row => row.likes)))}
      {section("영상 길이", pills(LENGTHS.map(length => [length.id, length.label] as const), id => filter.lengths.includes(id), id => set({ lengths: filter.lengths.includes(id) ? filter.lengths.filter(item => item !== id) : [...filter.lengths, id] })))}
      {section("기여도", grades("contrib"), "조회수 ÷ 그 채널 평균 조회수")}
      {section("성과도", grades("perf"), "조회수 ÷ 구독자")}
      {section("노출 확률", grades("exposure"), "최근 하루 조회수 증가 ÷ 올린 뒤 하루 평균 증가")}
      {section("댓글 비율", <div className="yp-fd-range">{number("minComments", "최소 댓글 비율 (%)")}<span>% 이상</span></div>, "댓글 수 ÷ 조회수")}
      {section("저작권", pills([[1, `CC만 보기 ${rows.filter(row => row.cc).length}`]] as const, () => filter.cc, () => set({ cc: !filter.cc })), "크리에이티브 커먼즈 영상 — 출처를 밝히면 다시 쓸 수 있어요. 12월 17일 뒤에 가져온 영상만 알아요.")}
    </div>
    <div className="yp-modal-f"><button type="button" className="yp-btn" disabled={!filterCount(filter)} onClick={() => { const name = window.prompt("필터 이름을 써 주세요.")?.trim().slice(0, 20); if (name) keep([...saved.filter(item => item.name !== name), { name, filter }]); }}>내 필터로 저장</button>
      <button type="button" className="yp-btn yp-pri" onClick={onClose}>{count}편 보기</button></div>
  </dialog>;
}

/** One video up close: its numbers, the measured view path, and why the 노출 확률 grade is what it is. */
/** 폴더로 옮기기: one name for the chosen videos; an empty name takes them out of their folder. */
function FolderDialog({ count, folders, busy, onClose, onSave }: { count: number; folders: string[]; busy: boolean; onClose: () => void; onSave: (folder: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null), [name, setName] = useState("");
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className="yp-modal yp-fd-fdialog" aria-label="폴더로 옮기기" onClose={onClose} onClick={event => { if (event.target === dialog.current) onClose(); }}>
    <form onSubmit={event => { event.preventDefault(); onSave(name.trim()); }}>
      <div className="yp-modal-h"><span>폴더로 옮기기 · {count}편</span><span className="yp-sp" /><button type="button" className="yp-ib" aria-label="닫기" onClick={onClose}><X size={16} /></button></div>
      <div className="yp-modal-b"><label className="yp-fd-field"><span>폴더 이름</span>
        <input className="yp-in" value={name} maxLength={40} placeholder="예) 도입부 참고" autoFocus onChange={event => setName(event.target.value)} /></label>
        {folders.length ? <div className="yp-fd-pills" role="group" aria-label="있는 폴더">{folders.map(folder => <button key={folder} type="button" className={`yp-chip${name === folder ? " yp-on" : ""}`} aria-pressed={name === folder} onClick={() => setName(folder)}>{folder}</button>)}</div> : null}
        <p className="yp-hint">새 이름을 쓰면 폴더가 생겨요. 비워 두면 폴더에서 빼요.</p></div>
      <div className="yp-modal-f"><button type="button" className="yp-btn" onClick={onClose}>취소</button><button type="submit" className="yp-btn yp-pri" disabled={busy}>{name.trim() ? "옮기기" : "폴더에서 빼기"}</button></div>
    </form></dialog>;
}

/** 수집한 영상의 내 메모와 폴더 (상세 창). */
function KeepBox({ row, busy, onSave }: { row: FinderRow; busy: boolean; onSave: (change: { folder: string; memo: string }) => void }) {
  const mine = row.keeps?.find(keep => keep.mine);
  const [memo, setMemo] = useState(mine?.memo ?? ""), [folder, setFolder] = useState(mine?.folder ?? "");
  const others = (row.keeps ?? []).filter(keep => !keep.mine && keep.memo);
  return <form className="yp-fd-keep" onSubmit={event => { event.preventDefault(); onSave({ folder: folder.trim(), memo: memo.trim() }); }}>
    <h3 className="yp-fd-h3">내 메모 · 폴더</h3>
    <div className="yp-fd-keeprow"><label className="yp-fd-field"><span>메모</span><input className="yp-in" value={memo} maxLength={300} placeholder="예) 도입부 질문 방식 참고" onChange={event => setMemo(event.target.value)} /></label>
      <label className="yp-fd-field"><span>폴더</span><input className="yp-in" value={folder} maxLength={40} placeholder="예) 도입부 참고" onChange={event => setFolder(event.target.value)} /></label>
      <button type="submit" className="yp-btn" disabled={busy || (memo.trim() === (mine?.memo ?? "") && folder.trim() === (mine?.folder ?? ""))}>저장</button></div>
    {others.length ? <ul className="yp-fd-memos">{others.map(keep => <li key={`${keep.by}${keep.at}`}><span>{keep.memo}</span><span className="yp-muted">{keep.by} · {shortDate(keep.at)}</span></li>)}</ul> : null}
  </form>;
}

function Detail({ row, onClose, actions, extra, after }: { row: FinderRow; onClose: () => void; actions: ReactNode; extra?: ReactNode; after?: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  const last = row.points.at(-1), first = row.points[0];
  const hours = last && first ? Math.round((last[0] - first[0]) / 3600) : 0;
  const daily = row.publishedAt && last ? Math.round(last[1] / Math.max(1, (last[0] - Date.parse(row.publishedAt) / 1000) / 86_400)) : null;
  // A dialog opened inside (the cost ask) closes too: React passes its close up here, so only this dialog's own close counts.
  return <dialog ref={dialog} className="yp-modal yp-wide yp-fd-detail" aria-label={row.title} onClose={event => { if (event.target === dialog.current) onClose(); }} onClick={event => { if (event.target === dialog.current) onClose(); }}>
    <div className="yp-modal-h"><span className="yp-fd-dt">{row.title}</span><span className="yp-sp" /><button type="button" className="yp-ib" aria-label="닫기" onClick={onClose}><X size={16} /></button></div>
    <div className="yp-modal-b">
      <div className="yp-fd-dtop">
        <a className="yp-fd-dthumb" href={watchUrl(row.id)} target="_blank" rel="noreferrer" style={row.thumb ? { backgroundImage: `url(${row.thumb})` } : undefined} aria-label="유튜브에서 열기"><span>{durationLabel(row.seconds)}</span></a>
        <div className="yp-fd-dmeta"><b>{row.channelTitle}</b>
          <span className="yp-muted">구독자 {row.subscribers === null ? "숨김" : compactCount(row.subscribers)} · 채널 평균 {row.channelAvg === null ? "—" : `${compactCount(row.channelAvg)}회`}</span>
          <span className="yp-muted">{row.publishedAt ? `${row.publishedAt.slice(0, 10)} · ${ageLabel(row.publishedAt)}` : ""}{row.collectedBy.length ? ` · 수집: ${row.collectedBy.join(", ")}` : ""}</span>
          <div className="yp-row-btns">{actions}<a className="yp-btn yp-sm" href={watchUrl(row.id)} target="_blank" rel="noreferrer">유튜브에서 열기</a></div></div></div>
      {extra}
      <div className="yp-fd-metrics">
        <div><small>조회수</small><b>{row.views.toLocaleString("ko-KR")}</b><small>좋아요 {row.likes === null ? "숨김" : row.likes.toLocaleString("ko-KR")} · 댓글 {row.comments === null ? "막힘" : row.comments.toLocaleString("ko-KR")}</small></div>
        <div><small>기여도</small><b>{times(row.contrib)}</b><GradeChip grade={row.grade.contrib} />{row.contrib === null ? null : <small>평소보다 {Math.round(Math.abs(row.contrib - 1) * 100)}% {row.contrib >= 1 ? "높아요" : "낮아요"}</small>}</div>
        <div><small>성과도</small><b>{times(row.perf)}</b><GradeChip grade={row.grade.perf} /></div>
        <div><small>노출 확률</small><b>{times(row.exposure)}</b><GradeChip grade={row.grade.exposure} pending />{row.rising ? <small className="yp-fd-was">하루 전 {times(row.exposureWas)}에서 올랐어요</small> : null}</div>
        <div><small>댓글 비율</small><b>{row.commentRate === null ? "—" : `${row.commentRate}%`}</b></div></div>
      <h3 className="yp-fd-h3">조회수 변화 <small className="yp-muted">OS가 잰 값 · {row.points.length}번 · {hours}시간</small></h3>
      {row.points.length > 1 ? <div className="yp-fd-chart"><Spark row={row} wide /></div>
        : <p className="yp-pempty">아직 한 번만 쟀어요. 3시간쯤 뒤부터 그래프와 노출 확률이 나와요.</p>}
      <h3 className="yp-fd-h3">노출 확률은 이렇게 계산해요</h3>
      <p className="yp-hint">{row.exposure === null ? "조회수를 두 번 이상 재야 계산할 수 있어요. [노출 확률 분석]을 누르거나 몇 시간 뒤 다시 열어 주세요."
        : `최근 하루에 늘어난 조회수가 올린 뒤 하루 평균(약 ${daily === null ? "—" : daily.toLocaleString("ko-KR")}회)의 ${times(row.exposure)}예요. `}
        {`${EXPOSURE_EDGES[3]}배 이상 Great · ${EXPOSURE_EDGES[2]}배 이상 Good · ${EXPOSURE_EDGES[1]}배 이상 Normal · ${EXPOSURE_EDGES[0]}배 이상 Bad · 그 아래 Worst`}</p>
      {after}
    </div>
  </dialog>;
}

/**
 * 영상 찾기 (대표 2026-12-16, 뷰트랩식): search by keyword and country, read 기여도 · 성과도 · 노출 확률 in one table, narrow with 필터 or a
 * 추천 찾기 button, then collect what is worth keeping or remove what is not. 검색 내역 reopens a search without spending YouTube quota.
 */
export function YoutubeFinderScreen() {
  const { accessToken: token, demo } = useSession();
  const [tab, setTab] = useState<Tab>("search");
  const [q, setQ] = useState(""), [country, setCountry] = useState<string>("KR");
  const [result, setResult] = useState<Result | null>(null), [collected, setCollected] = useState<FinderRow[] | null>(null), [hidden, setHidden] = useState<Hidden[] | null>(null);
  const [history, setHistory] = useState<HistoryRow[] | null>(null), [historyOpen, setHistoryOpen] = useState(false);
  const [filter, setFilter] = useState<FinderFilter>(EMPTY_FILTER), [preset, setPreset] = useState(""), [drawer, setDrawer] = useState(false);
  // key null = the list's own order (핫 비디오: by rank)
  const [sort, setSort] = useState<{ key: SortKey | null; desc: boolean }>({ key: "views", desc: true });
  // 채널 분석 · 핫 비디오
  const [watched, setWatched] = useState<Watched[] | null>(null), [channelId, setChannelId] = useState<string | null>(null), [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [ours, setOurs] = useState<Ours[]>([]), [stoppedOnly, setStoppedOnly] = useState(false), [storeVersion, setStoreVersion] = useState(0);
  const [gain, setGain] = useState<Gain>({}), [channelSeed, setChannelSeed] = useState<{ q: string; at: number } | null>(null), [home, setHome] = useState(false);
  const [hot, setHot] = useState<HotData | null>(null), [hotCountry, setHotCountry] = useState("KR"), [hotCategory, setHotCategory] = useState("info");
  const [cards, setCards] = useState(false), [picked, setPicked] = useState<Set<string>>(new Set()), [detail, setDetail] = useState<string | null>(null);
  const [busy, setBusy] = useState(""), [error, setError] = useState(""), [note, setNote] = useState("");
  // 결과 안 검색 · 링크로 수집 (뷰트랩)
  const [within, setWithin] = useState(""), [links, setLinks] = useState("");
  const [undo, setUndo] = useState<(() => void) | null>(null);
  // 수집한 영상: null = 전체, "" = 폴더 없음
  const [folder, setFolder] = useState<string | null>(null), [who, setWho] = useState(""), [risingOnly, setRisingOnly] = useState(false), [moving, setMoving] = useState(false);
  // A table that does not fit is never scrolled sideways: under 860px of room the list is cards (화면 레이아웃·가독성 기본 검수).
  const top = useRef<HTMLDivElement>(null), [narrow, setNarrow] = useState(false);
  useEffect(() => {
    if (!top.current) return;
    const observer = new ResizeObserver(([entry]) => setNarrow(entry.contentRect.width < 860));
    observer.observe(top.current);
    return () => observer.disconnect();
  }, []);

  const run = useCallback(async <T,>(name: string, work: () => Promise<T>) => {
    setBusy(name); setError("");
    try { return await work(); } catch (reason) { setError(message(reason, "하지 못했어요. 잠시 후 다시 해 주세요.")); return null; } finally { setBusy(""); }
  }, []);
  const post = useCallback(<T,>(body: unknown) => demo ? Promise.resolve({} as T) : apiRequest<T>(API, { method: "POST", token, body: JSON.stringify(body) }), [demo, token]);
  const loadCollected = useCallback(() => demo ? setCollected(current => current ?? demoCollected()) : void apiRequest<{ rows: FinderRow[] }>(`${API}?view=collected`, { token }).then(data => setCollected(data.rows)).catch(reason => setError(message(reason, "수집한 영상을 열지 못했어요."))), [demo, token]);
  const loadHidden = useCallback(() => demo ? setHidden(current => current ?? []) : void apiRequest<{ hidden: Hidden[] }>(`${API}?view=hidden`, { token }).then(data => setHidden(data.hidden)).catch(reason => setError(message(reason, "제거한 것을 열지 못했어요."))), [demo, token]);
  useEffect(() => { loadCollected(); }, [loadCollected]);
  const loadWatched = useCallback(() => {
    if (demo) { setWatched(current => current ?? [{ id: demoChannels()[0].id, title: demoChannels()[0].title, by: "직원", at: new Date().toISOString() }]); setOurs([{ id: "UCdemo-our-channel-000000", title: "우리 채널(체험)", stopped: 6 }]);
      setGain({ "UCdemo-our-channel-000000": { gain: 3_400, videos: 41 }, [demoChannels()[0].id]: { gain: 18_200, videos: 38 } }); return; }
    void apiRequest<{ channels: Watched[]; ours?: Ours[]; gain?: Gain }>(`${API}?view=watched`, { token }).then(data => { setWatched(data.channels); setOurs(data.ours ?? []); setGain(data.gain ?? {}); }).catch(reason => setError(message(reason, "추가한 채널을 열지 못했어요.")));
  }, [demo, token]);
  useEffect(() => { loadWatched(); }, [loadWatched]);
  const openChannel = (id: string) => { setTab("analysis"); setChannelId(id); setAnalysis(null); setPicked(new Set()); setSort({ key: "publishedAt", desc: true }); setStoppedOnly(false); setWithin("");
    if (demo) { setAnalysis(demoAnalysis()); return; }
    void run("channel", async () => setAnalysis(await apiRequest<Analysis>(`${API}?channel=${id}`, { token }))); };
  const openHot = (code = hotCountry, date?: string) => { setHotCountry(code);
    if (demo) { setHot(demoHot()); return; }
    void run("hot", async () => { setHot(await apiRequest<HotData>(`${API}?view=hot&country=${code}${date ? `&date=${date}` : ""}`, { token })); setPicked(new Set()); }); };
  const watch = (channel: { id: string; title: string }, on: boolean) => void run("watch", async () => {
    await post({ action: "mark", kind: "watch_channel", on, targets: [{ id: channel.id, label: channel.title.slice(0, 300) }] });
    if (demo) setWatched(current => [...(on ? [{ id: channel.id, title: channel.title, by: "나", at: new Date().toISOString() }] : []), ...(current ?? []).filter(item => item.id !== channel.id)]); else loadWatched();
    if (!on && channelId === channel.id) { setChannelId(null); setAnalysis(null); }
    setNote(on ? `「${channel.title}」을 채널 분석에 추가했어요.` : `「${channel.title}」을 채널 분석에서 뺐어요.`);
  });
  const goTab = (key: Tab) => { setTab(key); setPicked(new Set()); setNote(""); setUndo(null); setRisingOnly(false); setStoppedOnly(false); setError(""); setWithin("");
    setSort(key === "hot" ? { key: null, desc: true } : key === "analysis" ? { key: "publishedAt", desc: true } : { key: "views", desc: true });
    if (key === "hot" && !hot) openHot();
    if (key === "analysis" && !channelId && watched?.length === 1) openChannel(watched[0].id); };
  useEffect(() => { if (tab === "hidden") loadHidden(); }, [tab, loadHidden]);

  // 쇼츠 picked before 찾기 asks YouTube for short videos only, so the 50 are mostly 쇼츠 instead of a few left after filtering.
  const search = (more = false, text = q.trim(), kind = filter.kind) => {
    const short = more ? Boolean(result?.short) : kind === "short";
    if (demo) { setResult({ rows: demoRows(), next: null, at: new Date().toISOString(), cached: false, historyId: "", short }); return; }
    if (!text) return;
    void run(more ? "more" : "search", async () => {
      const found = await post<Result>({ action: "search", q: text, country, short, ...(more && result?.next ? { pageToken: result.next } : {}) });
      setResult(more && result ? { ...found, rows: [...result.rows, ...found.rows.filter(row => !result.rows.some(old => old.id === row.id))] } : found);
      if (!more) { setPicked(new Set()); setHistory(null); }
    });
  };
  // 비슷한 영상 (nexlev): the title searched as it is; a 쇼츠 looks among 쇼츠.
  const similarVideos = (row: FinderRow) => { const text = similarQuery(row.title), kind = row.short ? "short" : "all";
    setDetail(null); goTab("search"); setQ(text); setPreset(""); setFilter({ ...EMPTY_FILTER, kind }); search(false, text, kind); };
  const openHistory = (id: string) => { setHistoryOpen(false); void run("search", async () => { const found = await apiRequest<Result>(`${API}?history=${id}`, { token }); setResult(found); setQ(found.q ?? ""); setCountry(found.country ?? "KR"); setPicked(new Set()); if (found.short) setFilter(current => ({ ...current, kind: "short" })); }); };
  const toggleHistory = () => { setHistoryOpen(!historyOpen); if (demo) setHistory([]); else if (!history) void apiRequest<{ history: HistoryRow[] }>(`${API}?view=history`, { token }).then(data => setHistory(data.history)).catch(() => setHistory([])); };

  const hotRows = useMemo(() => { if (!hot) return []; const byId = new Map(hot.rows.map(row => [row.id, row])); return hotOrder(hot.lists, hotCategory).flatMap(id => byId.get(id) ?? []); }, [hot, hotCategory]);
  const source = useMemo(() => tab === "collected" ? collected ?? [] : tab === "analysis" ? analysis?.rows ?? [] : tab === "hot" ? hotRows : result?.rows ?? [], [tab, collected, result, analysis, hotRows]);
  const visible = useMemo(() => source.filter(row => tab !== "collected" ? !row.hidden && (tab !== "analysis" || !stoppedOnly || isStopped(row))
    : (folder === null || (row.keeps ?? []).some(keep => keep.folder === folder)) && (!who || (row.keeps ?? []).some(keep => keep.by === who)) && (!risingOnly || row.rising)), [source, tab, folder, who, risingOnly, stoppedOnly]);
  // 추천 키워드 (뷰트랩 FAQ): the words the found titles keep using, minus what was searched — one press searches it.
  const suggestions = useMemo(() => !result ? [] : commonTitleWords(result.rows.map(row => row.title), 12)
    .filter(([word]) => !q.split(/\s+/).some(part => part && (part.includes(word) || word.includes(part)))).slice(0, 8), [result, q]);
  const folders = useMemo(() => { const counts = new Map<string, number>(); for (const row of collected ?? []) for (const name of new Set((row.keeps ?? []).map(keep => keep.folder))) counts.set(name, (counts.get(name) ?? 0) + 1); return counts; }, [collected]);
  const folderNames = [...folders.keys()].filter(Boolean).sort((a, b) => a.localeCompare(b, "ko"));
  const people = useMemo(() => [...new Set((collected ?? []).flatMap(row => (row.keeps ?? []).map(keep => keep.by)))].sort((a, b) => a.localeCompare(b, "ko")), [collected]);
  const risingCount = (collected ?? []).filter(row => row.rising).length;
  const mineIds = useMemo(() => new Set((collected ?? []).filter(row => (row.keeps ?? []).some(keep => keep.mine)).map(row => row.id)), [collected]);
  const shown = useMemo(() => { const rows = visible.filter(row => matchesFilter(row, filter) && (!within.trim() || matchesText(row, within.trim()))); const sorted = sort.key ? sortRows(rows, sort.key, sort.desc) : rows;
    // 영상 QA 7/7: a Korean search lists Korean titles first, in the chosen order within each group.
    return country === "KR" ? [...sorted.filter(row => /[가-힣]/.test(row.title)), ...sorted.filter(row => !/[가-힣]/.test(row.title))] : sorted; }, [visible, filter, sort, within, country]);
  const chosen = shown.filter(row => picked.has(row.id));
  const patchRows = (change: (row: FinderRow) => FinderRow) => { setResult(current => current && { ...current, rows: current.rows.map(change) }); setCollected(current => current && current.map(change));
    setAnalysis(current => current && { ...current, rows: current.rows.map(change) }); setHot(current => current && { ...current, rows: current.rows.map(change) }); };

  const mark = (kind: "collect" | "hide_video" | "hide_channel", rows: FinderRow[], on = true) => void run(kind, async () => {
    setUndo(null);
    const targets = kind === "hide_channel" ? [...new Map(rows.map(row => [row.channelId, { id: row.channelId, label: row.channelTitle }])).values()] : rows.map(row => ({ id: row.id, label: `${row.title} · ${row.channelTitle}`.slice(0, 300) }));
    await post({ action: "mark", kind, on, targets });
    const ids = new Set(rows.map(row => row.id)), channels = new Set(rows.map(row => row.channelId));
    if (demo && kind === "collect") setCollected(current => [...(current ?? []).filter(row => !ids.has(row.id)), ...rows.map(row => withMine((current ?? []).find(old => old.id === row.id) ?? row, on ? {} : null))].filter(row => row.keeps?.length));
    if (demo && kind !== "collect") setHidden(current => [...(current ?? []).filter(item => item.kind !== kind || !targets.some(target => target.id === item.target)), ...(on ? targets.map(target => ({ kind, target: target.id, label: target.label, created_at: "" })) : [])]);
    if (kind === "collect") { loadCollected(); setNote(on ? `${rows.length}편을 수집했어요. 매일 조회수를 다시 재요.` : `${rows.length}편을 수집에서 뺐어요.`); }
    else { patchRows(row => (kind === "hide_video" ? ids.has(row.id) : channels.has(row.channelId)) ? { ...row, hidden: on } : row); setNote(on ? (kind === "hide_video" ? `${rows.length}편을 제거했어요.` : `채널 ${targets.length}곳의 영상을 제거했어요.`) : "되돌렸어요."); if (on) setUndo(() => () => mark(kind, rows, false)); }
    setPicked(new Set());
  });
  const keep = (rows: FinderRow[], change: { folder?: string; memo?: string }) => void run("keep", async () => {
    await post({ action: "keep", ids: rows.map(row => row.id), ...change });
    const ids = new Set(rows.map(row => row.id));
    if (demo) setCollected(current => [...(current ?? []).map(row => ids.has(row.id) ? withMine(row, change) : row), ...rows.filter(row => !(current ?? []).some(old => old.id === row.id)).map(row => withMine(row, change))]);
    else loadCollected();
    setNote(change.memo !== undefined ? "메모와 폴더를 저장했어요." : change.folder ? `${rows.length}편을 「${change.folder}」 폴더에 넣었어요.` : `${rows.length}편을 폴더에서 뺐어요.`);
    setPicked(new Set()); setMoving(false);
    if (folder && !change.folder && change.folder !== undefined) setFolder(null);
  });
  const measure = () => void run("measure", async () => {
    const ids = shown.slice(0, 300).map(row => row.id);
    const data = await post<{ measured: number; rows: FinderRow[] }>({ action: "measure", ids });
    const fresh = new Map(data.rows.map(row => [row.id, row]));
    patchRows(row => fresh.get(row.id) ?? row);
    setNote(data.measured ? `${data.measured}편의 조회수를 다시 쟀어요.` : "방금 잰 영상이에요. 한 시간 뒤부터 다시 잴 수 있어요.");
  });
  const addLinks = () => void run("add", async () => {
    if (demo) { setNote("체험 화면에서는 수집하지 않아요."); return; }
    const data = await post<{ added: number; missing: number }>({ action: "add", urls: links.split(/\s+/).filter(Boolean).slice(0, 20) });
    setLinks(""); loadCollected();
    setNote(`${data.added}편을 수집했어요.${data.missing ? ` ${data.missing}편은 유튜브에서 찾지 못했어요(비공개·삭제).` : ""}`);
  });
  const restore = (item: Hidden) => void run("restore", async () => { await post({ action: "mark", kind: item.kind, on: false, targets: [{ id: item.target, label: item.label }] }); if (demo) setHidden(current => (current ?? []).filter(other => other !== item)); loadHidden(); patchRows(row => (item.kind === "hide_video" ? row.id : row.channelId) === item.target ? { ...row, hidden: false } : row); });

  const applyPreset = (id: string) => { const next = PRESETS.find(item => item.id === id); if (!next || preset === id) { setPreset(""); setFilter(EMPTY_FILTER); return; } setPreset(id); setFilter({ ...EMPTY_FILTER, ...next.filter }); setSort({ key: next.sort, desc: true }); };
  const changeFilter = (next: FinderFilter) => { setFilter(next); setPreset(""); };
  const pickKind = (kind: FinderFilter["kind"]) => { changeFilter({ ...filter, kind }); if (tab === "search" && result && q.trim() && (kind === "short") !== Boolean(result.short)) search(false, q.trim(), kind); };
  const kindCount = (kind: FinderFilter["kind"]) => kind === "all" ? visible.length : visible.filter(row => row.short === (kind === "short")).length;
  const head = (key: SortKey, label: string, title?: string, optional = false) => <th aria-sort={sort.key === key ? (sort.desc ? "descending" : "ascending") : "none"} className={`yp-fd-num${optional ? " yp-fd-opt" : ""}`}>
    <button type="button" title={title} onClick={() => setSort({ key, desc: sort.key === key ? !sort.desc : true })}>{label}{sort.key === key ? (sort.desc ? <ChevronDown size={12} /> : <ChevronUp size={12} />) : null}</button></th>;
  const allPicked = shown.length > 0 && shown.every(row => picked.has(row.id));
  const pick = (id: string) => setPicked(current => { const next = new Set(current); if (!next.delete(id)) next.add(id); return next; });
  const pending = shown.filter(row => row.exposure === null).length;
  const sum = shown.reduce((total, row) => total + row.views, 0);
  const contribs = shown.map(row => row.contrib).filter((value): value is number => value !== null);
  const detailRow = detail ? source.find(row => row.id === detail) : null;
  const hiddenCount = tab === "search" || tab === "hot" ? source.length - visible.length : 0;
  const hotRank = useMemo(() => new Map(hotRows.map((row, index) => [row.id, index + 1])), [hotRows]);
  const conditions: [string, Partial<FinderFilter>][] = [
    // 영상 종류 shows on its own 전체 · 롱폼 · 쇼츠 buttons above, so it is not repeated here.
    ...(filter.days !== null ? [[`최근 ${filter.days}일`, { days: null }] as [string, Partial<FinderFilter>]] : []),
    ...(filter.olderThan !== null ? [[`${Math.round(filter.olderThan / 365)}년 넘은 영상`, { olderThan: null }] as [string, Partial<FinderFilter>]] : []),
    ...(filter.minViews !== null || filter.maxViews !== null ? [[`조회수 ${filter.minViews !== null ? compactCount(filter.minViews) : ""}~${filter.maxViews !== null ? compactCount(filter.maxViews) : ""}`, { minViews: null, maxViews: null }] as [string, Partial<FinderFilter>]] : []),
    ...(filter.minSubs !== null || filter.maxSubs !== null ? [[`구독자 ${filter.minSubs !== null ? compactCount(filter.minSubs) : ""}~${filter.maxSubs !== null ? compactCount(filter.maxSubs) : ""}`, { minSubs: null, maxSubs: null }] as [string, Partial<FinderFilter>]] : []),
    ...(filter.minLikes !== null || filter.maxLikes !== null ? [[`좋아요 ${filter.minLikes !== null ? compactCount(filter.minLikes) : ""}~${filter.maxLikes !== null ? compactCount(filter.maxLikes) : ""}`, { minLikes: null, maxLikes: null }] as [string, Partial<FinderFilter>]] : []),
    ...(filter.lengths.length ? [[`길이 ${LENGTHS.filter(length => filter.lengths.includes(length.id)).map(length => length.label).join(" · ")}`, { lengths: [] }] as [string, Partial<FinderFilter>]] : []),
    ...(filter.contrib.length ? [[`기여도 ${filter.contrib.join(" · ")}`, { contrib: [] }] as [string, Partial<FinderFilter>]] : []),
    ...(filter.perf.length ? [[`성과도 ${filter.perf.join(" · ")}`, { perf: [] }] as [string, Partial<FinderFilter>]] : []),
    ...(filter.exposure.length ? [[`노출 확률 ${filter.exposure.join(" · ")}`, { exposure: [] }] as [string, Partial<FinderFilter>]] : []),
    ...(filter.minComments !== null ? [[`댓글 ${filter.minComments}% 이상`, { minComments: null }] as [string, Partial<FinderFilter>]] : []),
    ...(filter.cc ? [["CC만", { cc: false }] as [string, Partial<FinderFilter>]] : []),
  ];
  const keepLines = (row: FinderRow) => tab === "hot" ? <span className="yp-tag yp-fd-risetag">{hotRank.get(row.id)}위</span>
    : tab === "analysis" ? (row.contrib !== null && row.contrib >= 3 ? <span className="yp-tag yp-fd-risetag"><TrendingUp size={12} aria-hidden="true" /> 터진 영상</span> : null)
    : tab !== "collected" || !row.keeps?.length ? null : <>
    {row.rising ? <span className="yp-tag yp-fd-risetag" title={`하루 전 ${times(row.exposureWas)} → 지금 ${times(row.exposure)}`}><TrendingUp size={12} aria-hidden="true" /> 노출 다시 오름</span> : null}
    {row.keeps.filter(item => item.memo).map(item => <span key={`${item.by}${item.at}`} className="yp-fd-memo">{item.memo}</span>)}
    <span className="yp-muted">{row.keeps.map(item => `${item.by} · ${shortDate(item.at)}`).join(" / ")}{[...new Set(row.keeps.map(item => item.folder).filter(Boolean))].map(name => ` · ${name}`).join("")}</span></>;
  const rowActions = (row: FinderRow) => { const mine = mineIds.has(row.id); return <>
    <button type="button" className="yp-btn yp-sm" disabled={Boolean(busy)} onClick={() => mark("collect", [row], !mine)}><Bookmark size={13} aria-hidden="true" /> {mine ? "수집 빼기" : "수집"}</button>
    <button type="button" className="yp-btn yp-sm" disabled={Boolean(busy)} onClick={() => similarVideos(row)}>비슷한 영상 찾기 <CostTag kind="youtube" /></button>
    <Link className="yp-btn yp-sm yp-pri" href={planHref([row])}>기획안 참고 영상으로</Link></>; };

  return <>
    <div className="yp-fd-top" ref={top}>
      <div className="yp-seg2 yp-fd-tabs" role="tablist" aria-label="영상 찾기">{TABS.map(([key, text]) =>
        <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? "yp-on" : ""} onClick={() => goTab(key)}>{text}{key === "collected" && collected?.length ? ` ${collected.length}` : ""}</button>)}</div>
    </div>
    {tab === "search" ? <div className="yp-fd-bar">
      <form className="yp-fd-search" onSubmit={event => { event.preventDefault(); search(); }}>
        <select className="yp-in yp-w-auto" aria-label="나라" value={country} onChange={event => setCountry(event.target.value)}>{COUNTRY.map(([code, label]) => <option key={code} value={code}>{label}</option>)}</select>
        <span className="yp-fd-q"><Search size={16} className="yp-i" aria-hidden="true" />
          <input className="yp-in" type="search" value={q} maxLength={120} placeholder="예) 직장인 강점" aria-label="키워드로 영상 찾기" onChange={event => setQ(event.target.value)} onFocus={event => event.currentTarget.select()} /></span>
        <button type="submit" className="yp-btn yp-pri" disabled={Boolean(busy) || (!demo && !q.trim())}>{busy === "search" ? "찾는 중…" : "찾기"}</button></form>
      <div className="yp-fd-tools"><CostTag kind="youtube" />
        <div className="yp-fd-pop"><button type="button" className="yp-btn" aria-expanded={historyOpen} onClick={toggleHistory}><History size={14} aria-hidden="true" /> 검색 내역</button>
          {historyOpen ? <div className="yp-fd-menu" role="menu"><p className="yp-hint">다시 열면 저장해 둔 결과를 보여 줘서 유튜브 한도를 쓰지 않아요. 30일 동안 보관해요.</p>
            {!history ? <p className="yp-hint" role="status">불러오는 중이에요…</p> : !history.length ? <p className="yp-pempty">아직 검색 내역이 없어요.</p>
              : history.map(item => <button key={item.id} type="button" role="menuitem" className="yp-fd-hrow" onClick={() => openHistory(item.id)}>
                <b>{item.q}</b><span className="yp-muted">{item.country}{item.short ? " · 쇼츠만" : ""} · {item.count}편 · {ageLabel(item.at)}{item.mine ? "" : ` · ${item.by || "팀"}`}</span></button>)}</div> : null}</div>
      </div></div> : null}
    {tab === "search" && suggestions.length ? <div className="yp-fd-presets yp-fd-suggest"><b>추천 키워드 <small className="yp-muted">· 찾은 제목에 자주 나온 말</small></b>
      {suggestions.map(([word, count]) => <button key={word} type="button" className="yp-chip" disabled={Boolean(busy)} onClick={() => { setQ(word); search(false, word); }}>{word} <small>{count}</small></button>)}
      <span className="yp-sp" /><CostTag kind="youtube" /></div> : null}
    {tab === "analysis" ? <AnalysisHead watched={watched} ours={ours} gain={gain} current={channelId} data={analysis} loading={busy === "channel"} stoppedOnly={stoppedOnly} onPick={openChannel} onRemove={channel => watch(channel, false)} onAdd={channel => watch(channel, true)}
      onFind={() => goTab("channels")} onSimilar={text => { goTab("channels"); setChannelSeed({ q: text, at: Date.now() }); }} onDetail={setDetail} onStopped={() => { setStoppedOnly(!stoppedOnly); setPicked(new Set()); }} /> : null}
    {tab === "collected" ? <form className="yp-fd-hform" onSubmit={event => { event.preventDefault(); addLinks(); }}>
      <input className="yp-in" value={links} maxLength={6000} placeholder="유튜브 링크 붙여 넣기 · 여러 개 가능" aria-label="수집할 영상 링크" onChange={event => setLinks(event.target.value)} />
      <button type="submit" className="yp-btn" disabled={Boolean(busy) || !links.trim()}>{busy === "add" ? "수집하는 중…" : "링크로 수집"}</button><CostTag kind="youtube" /></form> : null}
    {tab === "collected" ? <StructureStore token={token} demo={demo} version={storeVersion} /> : null}
    {tab === "hot" ? <HotHead data={hot} country={hotCountry} category={hotCategory} busy={busy === "hot"} onCountry={code => openHot(code)} onDate={date => openHot(hotCountry, date)} onCategory={id => { setHotCategory(id); setPicked(new Set()); }} /> : null}
    {tab === "collected" && collected?.length ? <>
      <div className="yp-fd-presets yp-fd-folders"><b><Folder size={13} aria-hidden="true" /> 폴더</b>
        {([[null, "전체", collected.length], ...folderNames.map(name => [name, name, folders.get(name) ?? 0] as const), ...(folders.get("") && folderNames.length ? [["", "폴더 없음", folders.get("") ?? 0] as const] : [])] as const).map(([value, label, count]) =>
          <button key={label} type="button" className={`yp-chip${folder === value ? " yp-on" : ""}`} aria-pressed={folder === value} onClick={() => { setFolder(value); setPicked(new Set()); }}>{label} <small>{count}</small></button>)}
        <span className="yp-sp" />
        <select className="yp-in yp-w-auto yp-fd-filter" aria-label="수집한 사람" value={who} onChange={event => { setWho(event.target.value); setPicked(new Set()); }}><option value="">수집한 사람 · 전체</option>{people.map(name => <option key={name} value={name}>{name}</option>)}</select></div>
      {risingCount ? <div className="yp-note yp-fd-rise"><TrendingUp size={16} aria-hidden="true" /><span><b>노출 확률이 다시 오른 영상 {risingCount}편</b><br />올린 지 한 달 넘은 영상을 유튜브가 다시 밀어 주고 있어요. 한 번 더 올라갈 수 있는 주제예요.</span>
        <button type="button" className="yp-btn yp-sm" aria-pressed={risingOnly} onClick={() => { setRisingOnly(!risingOnly); setPicked(new Set()); }}>{risingOnly ? "모두 보기" : `이 ${risingCount}편만 보기`}</button></div> : null}
    </> : null}
    {tab === "channels" || tab === "hidden" || (tab === "analysis" && !analysis) || (tab === "hot" && !hot) ? null : <>
      <div className="yp-seg2 yp-fd-mode" role="group" aria-label="영상 종류">{KINDS.map(([kind, label]) => <button key={kind} type="button" className={filter.kind === kind ? "yp-on" : ""} aria-pressed={filter.kind === kind} disabled={busy === "search"} onClick={() => pickKind(kind)}>
        {label}{source.length ? <span className="yp-fd-kn">{kindCount(kind)}</span> : null}</button>)}</div>
      <div className="yp-fd-presets"><b>추천 찾기 <small className="yp-muted">· 안저 로직</small></b>
        {PRESETS.map((item, index) => <button key={item.id} type="button" className={`yp-chip${preset === item.id ? " yp-on" : ""}${index === PRESETS.length - 1 ? " yp-fd-plast" : ""}`} aria-pressed={preset === item.id} title={item.hint} onClick={() => applyPreset(item.id)}>{item.label}</button>)}
        <span className="yp-sp" />
        <button type="button" className="yp-btn yp-fd-filter" onClick={() => setDrawer(true)}><SlidersHorizontal size={14} aria-hidden="true" /> 필터{filterCount(filter) ? <span className="yp-fd-badge">{filterCount(filter)}</span> : null}</button>
        {narrow ? null : <div className="yp-seg2" role="group" aria-label="보기"><button type="button" className={cards ? "" : "yp-on"} aria-pressed={!cards} aria-label="표로 보기" onClick={() => setCards(false)}><List size={14} /></button>
          <button type="button" className={cards ? "yp-on" : ""} aria-pressed={cards} aria-label="카드로 보기" onClick={() => setCards(true)}><LayoutGrid size={14} /></button></div>}</div>
      {preset ? <p className="yp-hint yp-fd-phint">{PRESETS.find(item => item.id === preset)?.hint}</p> : null}
      {conditions.length ? <div className="yp-fd-conds">{conditions.map(([label, clear]) => <span key={label} className="yp-chip yp-on">{label}<button type="button" aria-label={`${label} 조건 지우기`} onClick={() => changeFilter({ ...filter, ...clear })}><X size={12} /></button></span>)}
        <button type="button" className="yp-btn yp-sm" onClick={() => changeFilter(EMPTY_FILTER)}>조건 모두 지우기</button></div> : null}
    </>}
    {error ? <p className="yp-errline" role="alert">{error}</p> : null}
    {note ? <p className="yp-note" role="status">{note}{undo ? <button type="button" className="yp-btn yp-sm yp-fd-undo" disabled={Boolean(busy)} onClick={undo}>되돌리기</button> : null}</p> : null}

    {tab === "channels" ? <ChannelSearch token={token} demo={demo} narrow={narrow} seed={channelSeed} watched={new Set((watched ?? []).map(channel => channel.id))} onWatch={watch} onOpen={openChannel}
        onHide={channel => void run("hide_channel", async () => { await post({ action: "mark", kind: "hide_channel", on: true, targets: [{ id: channel.id, label: channel.title }] }); setHidden(null); setNote(`「${channel.title}」 채널을 제거했어요. [제거한 것]에서 되돌릴 수 있어요.`); })} />
    : tab === "analysis" && !analysis ? null
    : tab === "hot" && !hot ? <p className="yp-hint" role="status">{busy === "hot" ? "오늘 인기 영상을 가져오는 중이에요…" : ""}</p>
    : tab === "hidden" ? (!hidden ? <p className="yp-hint" role="status">불러오는 중이에요…</p> : !hidden.length ? <p className="yp-pempty">제거한 영상이나 채널이 없어요.</p>
      : <><p className="yp-hint">내가 제거한 영상과 채널이에요. 내 검색 결과에서만 안 보이고, 다른 직원 화면은 그대로예요.</p>
        <ul className="yp-hist yp-fd-hid">{hidden.map(item => <li key={`${item.kind}:${item.target}`}><span className="yp-tag">{item.kind === "hide_channel" ? "채널" : "영상"}</span><span className="yp-grow">{item.label || item.target}</span>
          <button type="button" className="yp-btn yp-sm" disabled={Boolean(busy)} onClick={() => restore(item)}>되돌리기</button></li>)}</ul></>)
    : tab === "search" && !result ? <p className="yp-pempty">{busy === "search" ? "유튜브에서 찾는 중이에요…" : demo ? "체험 화면이에요. [찾기]를 누르면 예시 영상이 나와요." : "키워드를 넣고 [찾기]를 눌러 주세요. 한 번에 50편을 가져오고, 아래 [더 보기]로 이어서 가져와요."}</p>
    : tab === "collected" && !collected ? <p className="yp-hint" role="status">불러오는 중이에요…</p>
    : <>
      {visible.length > 1 ? <div className="yp-fd-hform"><input className="yp-in" type="search" value={within} maxLength={80} placeholder="결과 안에서 제목 · 채널 이름 찾기" aria-label="결과 안에서 찾기" onChange={event => setWithin(event.target.value)} /></div> : null}
      <div className="yp-fd-sum"><span><b>{shown.length}</b> / {visible.length}편</span><span>조회수 합계 <b>{compactCount(sum)}</b></span>
        <span>평균 기여도 <b>{contribs.length ? times(Math.round(contribs.reduce((a, b) => a + b, 0) / contribs.length * 10) / 10) : "—"}</b></span>
        <span>{pending ? `노출 확률 측정 중 ${pending}편` : "노출 확률 측정 완료"}</span>
        {hiddenCount ? <button type="button" className="yp-fd-link" onClick={() => setTab("hidden")}><EyeOff size={12} aria-hidden="true" /> 제거한 {hiddenCount}편은 안 보여요</button> : null}
        {result?.cached && tab === "search" ? <span className="yp-muted">저장해 둔 결과 · {ageLabel(result.at)}</span> : null}
        <span className="yp-fd-sumact"><button type="button" className="yp-btn yp-sm yp-fd-homeb" disabled={!shown.length} onClick={() => setHome(true)}><House size={13} aria-hidden="true" /> 홈 화면처럼 보기</button>
          <button type="button" className="yp-btn yp-sm" disabled={demo || Boolean(busy) || !shown.length} onClick={measure}>{busy === "measure" ? "재는 중…" : "노출 확률 분석"}</button><CostTag kind="youtube" /></span></div>
      {!shown.length ? <p className="yp-pempty">{visible.length ? "조건에 맞는 영상이 없어요. 조건을 줄여 보세요." : tab === "hot" ? "이 분야의 인기 영상이 없어요. 다른 분야를 골라 보세요." : tab === "analysis" ? "이 채널에서 가져온 영상이 없어요." : tab === "collected" ? "아직 수집한 영상이 없어요. 영상 찾기에서 영상을 골라 [영상 수집]을 눌러 주세요." : "찾은 영상이 없어요. 다른 키워드로 찾아 보세요."}</p>
      : cards || narrow ? <ul className="yp-fd-cards">{shown.map(row => <li key={row.id} className={`yp-card yp-fd-card${picked.has(row.id) ? " yp-fd-on" : ""}`}>
          <button type="button" className="yp-fd-cthumb" style={row.thumb ? { backgroundImage: `url(${row.thumb})` } : undefined} aria-label={`${row.title} 자세히 보기`} onClick={() => setDetail(row.id)}><span>{durationLabel(row.seconds)}</span></button>
          <label className="yp-fd-ccheck"><input type="checkbox" checked={picked.has(row.id)} onChange={() => pick(row.id)} aria-label={`${row.title} 선택`} /></label>
          <div className="yp-card-b"><button type="button" className="yp-fd-title" onClick={() => setDetail(row.id)}>{row.title}</button>
            <span className="yp-muted">{row.channelTitle} · 조회 {compactCount(row.views)} · {ageLabel(row.publishedAt)}</span>{keepLines(row)}
            <dl className="yp-fd-cg"><div><dt>기여도</dt><dd><GradeChip grade={row.grade.contrib} value={times(row.contrib)} /></dd></div><div><dt>성과도</dt><dd><GradeChip grade={row.grade.perf} value={times(row.perf)} /></dd></div>
              <div><dt>노출 확률</dt><dd><GradeChip grade={row.grade.exposure} value={row.exposure === null ? undefined : times(row.exposure)} pending /></dd></div></dl></div></li>)}</ul>
      : <div className="yp-tbl-w yp-fd-tw"><table className="yp-fd-table">
          <thead><tr><th className="yp-fd-chk"><label><input type="checkbox" checked={allPicked} aria-label="모두 선택" onChange={() => setPicked(allPicked ? new Set() : new Set(shown.map(row => row.id)))} /></label></th>
            <th colSpan={2}>영상</th>{head("views", "조회수")}{head("subscribers", "구독자", undefined, true)}{head("channelVideos", "채널 영상", "그 채널이 올린 영상 수", true)}{head("likes", "좋아요", undefined, true)}{head("contrib", "기여도", "조회수 ÷ 그 채널 평균 조회수")}{head("perf", "성과도", "조회수 ÷ 구독자")}
            {head("exposure", "노출 확률", "최근 하루 조회수 증가 ÷ 올린 뒤 하루 평균 증가")}{head("commentRate", "댓글 비율", "댓글 수 ÷ 조회수", true)}{head("publishedAt", "게시일")}</tr></thead>
          <tbody>{shown.map(row => <tr key={row.id} className={picked.has(row.id) ? "yp-fd-on" : undefined}>
            <td className="yp-fd-chk"><label><input type="checkbox" checked={picked.has(row.id)} onChange={() => pick(row.id)} aria-label={`${row.title} 선택`} /></label></td>
            <td className="yp-fd-tthumb"><button type="button" style={row.thumb ? { backgroundImage: `url(${row.thumb})` } : undefined} aria-label={`${row.title} 자세히 보기`} onClick={() => setDetail(row.id)}><span>{durationLabel(row.seconds)}</span></button></td>
            <td className="yp-fd-tt"><button type="button" className="yp-fd-title" onClick={() => setDetail(row.id)}>{row.title}</button>
              <span className="yp-muted">{row.channelTitle}{row.short ? " · 쇼츠" : ""}{row.cc ? " · CC" : ""}{tab === "search" && row.collectedBy.length ? ` · 수집 ${row.collectedBy.length}` : ""}</span>
              <span className="yp-muted yp-fd-sub2">구독자 {row.subscribers === null ? "숨김" : compactCount(row.subscribers)}{row.channelVideos == null ? "" : ` · 채널 영상 ${row.channelVideos.toLocaleString("ko-KR")}편`}{row.likes === null ? "" : ` · 좋아요 ${compactCount(row.likes)}`}{row.commentRate === null ? "" : ` · 댓글 ${row.commentRate}%`}</span>{keepLines(row)}</td>
            <td className="yp-fd-num">{compactCount(row.views)}</td><td className="yp-fd-num yp-fd-opt">{row.subscribers === null ? "—" : compactCount(row.subscribers)}</td><td className="yp-fd-num yp-fd-opt">{row.channelVideos == null ? "—" : row.channelVideos.toLocaleString("ko-KR")}</td><td className="yp-fd-num yp-fd-opt">{row.likes === null ? "—" : compactCount(row.likes)}</td>
            <td className="yp-fd-num"><GradeChip grade={row.grade.contrib} value={times(row.contrib)} /></td><td className="yp-fd-num"><GradeChip grade={row.grade.perf} value={times(row.perf)} /></td>
            <td className="yp-fd-num"><Spark row={row} /><GradeChip grade={row.grade.exposure} value={row.exposure === null ? undefined : times(row.exposure)} pending /></td>
            <td className="yp-fd-num yp-fd-opt">{row.commentRate === null ? "—" : `${row.commentRate}%`}</td><td className="yp-fd-num">{row.publishedAt ? row.publishedAt.slice(0, 10) : "—"}</td></tr>)}</tbody></table></div>}
      {tab === "hot" ? <HotTitles rows={shown} /> : null}
      {tab === "search" && result?.next ? <div className="yp-row-btns yp-fd-more"><button type="button" className="yp-btn" disabled={demo || Boolean(busy)} onClick={() => search(true)}>{busy === "more" ? "가져오는 중…" : "50편 더 보기"}</button><CostTag kind="youtube" /></div> : null}
    </>}

    {chosen.length ? <div className="yp-fd-selbar" role="region" aria-label="선택한 영상"><b>{chosen.length}편 선택</b>
      {tab === "collected" ? null
        : <button type="button" className="yp-btn yp-sm yp-fd-main" disabled={Boolean(busy)} onClick={() => mark("collect", chosen)}><Bookmark size={13} aria-hidden="true" /> 영상 수집</button>}
      <Link className={`yp-btn yp-sm${tab === "collected" ? " yp-fd-main" : ""}`} href={planHref(chosen)}>기획안 참고 영상으로{chosen.length > 8 ? " (앞 8편)" : ""}</Link>
      {tab === "analysis" ? null : tab !== "collected" ? <><button type="button" className="yp-btn yp-sm" disabled={Boolean(busy)} onClick={() => mark("hide_video", chosen)}>영상 제거</button>
        <button type="button" className="yp-btn yp-sm" disabled={Boolean(busy)} onClick={() => mark("hide_channel", chosen)}>채널 제거</button></>
        : <><button type="button" className="yp-btn yp-sm" disabled={Boolean(busy)} onClick={() => setMoving(true)}><Folder size={13} aria-hidden="true" /> 폴더로 옮기기</button>
          <button type="button" className="yp-btn yp-sm" disabled={Boolean(busy)} onClick={() => mark("collect", chosen, false)}>수집에서 빼기</button></>}
      <button type="button" className="yp-btn yp-sm yp-fd-clear" onClick={() => setPicked(new Set())}>선택 해제</button></div> : null}
    {drawer ? <FilterDrawer filter={filter} rows={visible} onChange={changeFilter} onClose={() => setDrawer(false)} /> : null}
    {home ? <HomePreview rows={shown} token={token} demo={demo} onClose={() => setHome(false)} /> : null}
    {moving ? <FolderDialog count={chosen.length} folders={folderNames} busy={Boolean(busy)} onClose={() => setMoving(false)} onSave={name => keep(chosen, { folder: name })} /> : null}
    {detailRow ? <Detail row={detailRow} onClose={() => setDetail(null)} actions={rowActions(detailRow)}
      after={<><VideoInfo key={`i${detailRow.id}`} row={detailRow} token={token} demo={demo} onChannel={id => { setDetail(null); openChannel(id); }} /><ThumbSimilar key={`s${detailRow.id}`} row={detailRow} pool={source} token={token} demo={demo} /><TitleSplit key={`t${detailRow.id}`} row={detailRow} token={token} demo={demo} onSaved={() => setStoreVersion(version => version + 1)} /><Comments key={detailRow.id} id={detailRow.id} token={token} demo={demo} /></>}
      extra={mineIds.has(detailRow.id) ? <KeepBox key={detailRow.id} row={(collected ?? []).find(row => row.id === detailRow.id) ?? detailRow} busy={Boolean(busy)} onSave={change => keep([detailRow], change)} /> : null} /> : null}
  </>;
}
