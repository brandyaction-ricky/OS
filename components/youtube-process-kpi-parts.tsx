"use client";
import "./youtube-process.css";
import "./youtube-process-kpi.css";
import Link from "next/link";
import { useState } from "react";
import { ChevronRight, Plus } from "lucide-react";
import { addDays } from "@/lib/performance-period";
import { TOPIC_PLATFORMS } from "@/lib/content-platforms";
import { KPI_CHANNELS, KPI_METRICS, canKpi, cardRows, channelName, formatKpi, kpiAgenda, seesKpi, kstToday, md, mondayOf, reading, stageOf, status, valuesOf, type KpiChannelId } from "@/lib/youtube-process/kpi";
import { KPI_HREF, WORK_NOW_HREF } from "@/lib/youtube-process/navigation";
import type { homeCounts } from "@/lib/youtube-process/overview";
import { useSession } from "./session-provider";
import { useKpiBoard } from "./use-content-kpi";
import { Chip, HypothesisHead, HypothesisRow, WeekPick, useKpiScreen } from "./youtube-process-kpi";

// The KPI outside its own screen (리키 화면 기획서 2026-12-23, 3쪽 · 12쪽): 홈, 다음 회의 준비, 콘텐츠 성과.
const Failed = ({ error, load }: { error: string; load: () => Promise<void> }) => error ? <div className="yp-note yp-warn" role="alert"><div>{error} <button type="button" className="yp-lnk" onClick={() => void load()}>다시 불러오기</button></div></div> : <p className="yp-hint" role="status">불러오는 중이에요…</p>;
const TODO = { ok: "컨펌해 주세요", fix: "수정 요청 받은 곳을 고쳐 주세요", retry: "멈춘 일을 다시 맡겨 주세요", result: "AI 결과를 보고 골라 주세요", make: "이어서 만들어 주세요" } as const;

/** 홈: 이번 주 채널 KPI and the first three things waiting for me. */
export function KpiHome({ work }: { work: ReturnType<typeof homeCounts> | null }) {
  const { profile } = useSession(), { board, error, load } = useKpiBoard(), agenda = board && kpiAgenda(board, kstToday(Date.now()));
  return <div className="ui-v2 yp"><div className="yp-kpi">
    {seesKpi(profile) ? <section className="yp-kpi-panel" aria-label="이번 주 채널 KPI"><div className="yp-kpi-ph"><h2>이번 주 채널 KPI</h2>{agenda ? <span>{md(agenda.week)} 주</span> : null}<Link className="yp-lnk" href={KPI_HREF}>KPI 열기<ChevronRight size={14} aria-hidden="true" /></Link></div>
      {agenda ? <div className="yp-kpi-f3">{([["판정할 가설", agenda.due.length, "warn"], ["기준선 아래", agenda.down, "down"], ["진행 중인 가설", agenda.running, "same"]] as const).map(([label, n, tone]) =>
        <Link key={label} className="yp-kpi-tile" href={tone === "down" ? KPI_HREF : `${KPI_HREF}#kpi-hypotheses`}><span>{label}</span><b data-tone={n ? tone : undefined}>{n}</b></Link>)}</div> : <Failed error={error} load={load} />}</section> : null}
    {work?.next.length ? <section className="yp-kpi-panel" aria-label="작업·컨펌"><div className="yp-kpi-ph"><h2>작업·컨펌 {work.todo}건</h2><Link className="yp-lnk" href={WORK_NOW_HREF}>모두 보기<ChevronRight size={14} aria-hidden="true" /></Link></div>
      {work.next.map(item => <div key={item.id} className="yp-kpi-agenda"><span><b>{TODO[item.todo!]}</b><small>{item.title} · {TOPIC_PLATFORMS[item.channel].label}</small></span><Link className="yp-lnk" href={`${WORK_NOW_HREF}&open=${encodeURIComponent(item.id)}`} aria-label={`${item.title} 열기`}>열기<ChevronRight size={14} aria-hidden="true" /></Link></div>)}</section> : null}
  </div></div>;
}

/** 다음 회의 준비: the week's KPI points, each settled right here. */
export function KpiAgenda() {
  const { profile } = useSession(), { board, error, load, open, layer } = useKpiScreen();
  if (!seesKpi(profile)) return null;
  if (!board) return <div className="ui-v2 yp"><Failed error={error} load={load} /></div>;
  const { state, videos, me } = board, { due, missing, idle, kept, down, week } = kpiAgenda(board, kstToday(Date.now())), names = (ids: KpiChannelId[]) => [...new Set(ids)].map(channelName).join(" · ");
  const add = idle.filter(id => canKpi(state.settings, me, "hypothesis", id));
  const go = (label: string) => <Link className="yp-lnk" href={KPI_HREF}>{label}<ChevronRight size={14} aria-hidden="true" /></Link>;
  return <div className="ui-v2 yp"><div className="yp-kpi"><section className="yp-kpi-panel" aria-label="유튜브 KPI 안건"><div className="yp-kpi-ph"><h2>유튜브 KPI 안건</h2><span>{md(week)}(월) 주 · KPI에서 자동으로 채워요</span>{go("KPI 열기")}</div>
    {due.map((item, i) => { const values = valuesOf(state, videos, item); return <div key={item.id} className="yp-kpi-agenda"><span><b>가설 판정 · {channelName(item.channel)}</b><small>{item.change} · 모인 숫자 {values.map(({ value }) => formatKpi(item.metric, value)).join(", ")} / 기대 {formatKpi(item.metric, item.hope)}</small></span>
      {canKpi(state.settings, me, "judge", item.channel) ? <button type="button" className={`yp-btn yp-sm${i ? "" : " yp-pri"}`} onClick={() => open({ kind: "judge", id: item.id })}>판정하기</button> : null}</div>; })}
    {missing.length ? <div className="yp-kpi-agenda"><span><b>아직 안 적은 유입 숫자 {missing.length}개</b><small>{names(missing.map(item => item.channel))}</small></span>{go("적으러 가기")}</div> : null}
    {idle.length ? <div className="yp-kpi-agenda"><span><b>새 가설이 필요한 채널 {idle.length}곳</b><small>{names(idle)}</small></span>{add.length ? <button type="button" className="yp-btn yp-sm" onClick={() => open({ kind: "add", channel: add[0] })}><Plus size={14} aria-hidden="true" />가설 추가</button> : null}</div> : null}
    {down ? <div className="yp-kpi-agenda"><span><b>기준선 아래로 내려간 숫자 {down}개</b><small>어느 채널의 무엇인지 KPI에서 봐요</small></span>{go("보기")}</div> : null}
    {kept.length ? <div className="yp-kpi-agenda"><span><b>맞음으로 끝난 가설 {kept.length}개</b><small>{kept.map(item => `${channelName(item.channel)}: ${item.keep || item.change}`).join(" · ")}</small></span><Link className="yp-lnk" href="/content/performance?tab=ledger">장부 보기<ChevronRight size={14} aria-hidden="true" /></Link></div> : null}
    {due.length + missing.length + idle.length + down + kept.length ? null : <p className="yp-kpi-empty">이번 주에 KPI로 정할 일이 없어요.</p>}</section></div>{layer}</div>;
}

/** 콘텐츠 성과 › 지난주와 비교: last week's number beside this week's, by channel. */
export function KpiWeeks() {
  const { board, error, load } = useKpiBoard(), latest = mondayOf(kstToday(Date.now())), [week, setWeek] = useState(latest);
  if (!board) return <div className="ui-v2 yp"><Failed error={error} load={load} /></div>;
  const { state, videos } = board, before = addDays(week, -7);
  return <div className="ui-v2 yp"><div className="yp-kpi"><section className="yp-kpi-panel" aria-label="지난주와 비교"><div className="yp-kpi-ph"><h2>지난주와 비교</h2><span>영상 숫자는 그 주에 사흘이 채워진 영상의 가운데 값이에요</span><WeekPick week={week} latest={latest} set={setWeek} /></div>
    <div className="yp-kpi-scroll"><table className="yp-kpi-rights yp-kpi-weeks"><thead><tr><th scope="col">채널</th><th scope="col">숫자</th><th scope="col">{md(before)} 주</th><th scope="col">{md(week)} 주</th><th scope="col">달라진 만큼</th><th scope="col">기준선과 견주면</th></tr></thead>
      {KPI_CHANNELS.map(({ id, name }) => { const keys = cardRows(state.settings, id); return <tbody key={id}>{keys.map((key, i) => {
        const now = reading(state, videos, id, key, week), last = reading(state, videos, id, key, before).now, [tone, text] = status(now, state.settings.band), gap = now.now === null || last === null ? null : now.now - last;
        return <tr key={key}>{i ? null : <th scope="rowgroup" rowSpan={keys.length}><Link href={`${KPI_HREF}&ch=${id}${week === latest ? "" : `&week=${week}`}`}>{name}</Link></th>}<td>{KPI_METRICS[key].label}</td><td>{last === null ? "—" : formatKpi(key, last)}</td><td><b>{now.now === null ? "—" : formatKpi(key, now.now)}</b></td>
          <td>{gap === null ? "—" : formatKpi(key, Math.abs(gap)) === formatKpi(key, 0) ? "그대로" : `${gap > 0 ? "+" : "−"}${formatKpi(key, Math.abs(gap)).replace("%", "%p")}`}</td><td><Chip tone={tone}>{text}</Chip></td></tr>; })}</tbody>; })}</table></div></section></div></div>;
}

/** 콘텐츠 성과 › 가설 장부: every hypothesis, the wrong ones too, with why and what we keep doing. */
export function KpiLedger() {
  const { board, error, load, act, open, layer } = useKpiScreen(), [show, setShow] = useState("전체"), [channel, setChannel] = useState<KpiChannelId | "">("");
  if (!board) return <div className="ui-v2 yp"><Failed error={error} load={load} /></div>;
  const { state, videos } = board, today = kstToday(Date.now()), rank = { due: 0, run: 1, done: 2 };
  const all = state.hypotheses.filter(item => !channel || item.channel === channel).map(item => ({ item, stage: stageOf(item, valuesOf(state, videos, item).length, today) }))
    .sort((a, b) => rank[a.stage] - rank[b.stage] || (b.item.judgedAt ?? b.item.at).localeCompare(a.item.judgedAt ?? a.item.at));
  const kinds = [["전체", all], ["진행 중", all.filter(({ item }) => !item.verdict)], ["맞음", all.filter(({ item }) => item.verdict === "맞음")], ["틀림", all.filter(({ item }) => item.verdict === "틀림")]] as const, list = kinds.find(([label]) => label === show)![1];
  return <div className="ui-v2 yp"><div className="yp-kpi"><section className="yp-kpi-panel" aria-label="가설 장부"><div className="yp-kpi-ph"><h2>가설 장부</h2><span>틀린 가설도 남겨서 같은 시험을 되풀이하지 않아요</span>
      {KPI_CHANNELS.some(({ id }) => canKpi(state.settings, board.me, "hypothesis", id)) ? <button type="button" className="yp-btn yp-sm" onClick={() => open({ kind: "add" })}><Plus size={15} aria-hidden="true" />가설 추가</button> : null}</div>
    <div className="yp-kpi-bar"><div className="yp-kpi-chips" role="group" aria-label="결과">{kinds.map(([label, items]) => <button key={label} type="button" aria-pressed={show === label} onClick={() => setShow(label)}>{label} {items.length}</button>)}</div>
      <div className="yp-kpi-chips" role="group" aria-label="채널"><button type="button" aria-pressed={!channel} onClick={() => setChannel("")}>모든 채널</button>{KPI_CHANNELS.map(({ id, name }) => <button key={id} type="button" aria-pressed={channel === id} onClick={() => setChannel(id)}>{name}</button>)}</div></div>
    {list.length ? <><HypothesisHead />{list.map(({ item, stage }) => <div key={item.id} className="yp-kpi-past"><HypothesisRow board={board} item={item} open={open} act={act} />
      {stage === "done" && (item.why || item.keep) ? <dl className="yp-now-dl">{item.why ? <><dt>까닭</dt><dd>{item.why}</dd></> : null}{item.verdict === "맞음" && item.keep ? <><dt>굳힌 것</dt><dd>{item.keep}</dd></> : null}</dl> : null}</div>)}</>
      : <p className="yp-kpi-empty">{all.length ? "여기에 맞는 가설이 없어요." : "아직 적은 가설이 없어요."}</p>}</section></div>{layer}</div>;
}
