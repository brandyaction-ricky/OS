"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { GRADES, type Grade } from "@/lib/archive-grade";
import { DEFAULT_TOPIC_BAR, evidenceNote, TOPIC_BARS, TOPIC_DAYS, TOPIC_FORMATS, type TopicBar, type TopicCandidate, type TopicFormat } from "@/lib/archive-topics";
import { refHostOk } from "@/lib/youtube-process/short-script";
import { CostTag } from "./cost-notice";
import { useSession } from "./session-provider";
import { useChannelCards } from "./youtube-channel-styles";

interface ChannelTopics { at: string; days: number; bar: TopicBar; cards: number; candidates: TopicCandidate[] }
const VERDICT_CLASS = { 추천: "yp-arc-g4", 보완: "yp-arc-g2", 보류: "yp-arc-g0" } as const;
const DEMO_CHANNEL = { id: "demo-channel", name: "브랜디액션" };
const DEMO: Record<string, ChannelTopics> = { [DEMO_CHANNEL.id]: { at: "2026-12-16T00:30:00.000Z", days: 7, bar: DEFAULT_TOPIC_BAR, cards: 12, candidates: [{
  id: "demo-t1", title: "좋아하던 일이 버거워질 때, 적성과 소진을 어떻게 구분할까?", reader: "3~7년 차 직장인 · 일이 맞지 않는 건지 지친 건지 판단하려는 사람",
  why: "첫 화면에 「이게 적성 문제일까?」 질문을 두고, 3초 안에 흔한 오해 하나를 뒤집는 구성", angle: "강점 관점: 소진은 강점을 쓰는 방식의 문제일 때가 많다",
  evidence: [{ id: "demo-a1", title: "첫 3초에 질문을 던지는 릴스", link: "https://instagram.com/reel/DEMO1", room: "인스타 저장함", perf: "", contrib: "" },
    { id: "demo-a2", title: "번아웃과 적성 착각", link: "https://youtube.com/watch?v=DemoVideo01", room: "매일 리서치", perf: "Great", contrib: "Good" }],
  format: "short", verdict: "추천", reason: "두 카드 모두 같은 질문형 훅으로 평소보다 높게 반응했어요.", checked: "카드 제목 · 메모 · 수치", unchecked: "릴스 원문 대사" }] } };
const when = (iso: string) => iso ? new Date(iso).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
const Badge = ({ label, grade }: { label: string; grade: string }) => grade
  ? <span className={`yp-arc-grade yp-arc-g${GRADES.indexOf(grade as Grade)}`}><small>{label}</small> {grade}</span> : null;

/**
 * 아카이브에서 뽑은 주제 후보 (개발 요청 2026-12-15): above the 형식 tabs, because one reference can become a 릴스 or a 카드뉴스.
 * Every morning after the collection the OS groups the last 7 days' cards per channel; 「지금 다시 뽑기」 does it now with the chosen period
 * and 기여도 기준. A person picks a candidate and a 형식, and that tab opens with its start filled in.
 */
export function ArchiveTopics({ onChannel }: { onChannel?: (id: string) => void }) {
  const { accessToken, demo } = useSession();
  const router = useRouter();
  const cards = useChannelCards();
  const channels = demo ? [DEMO_CHANNEL] : cards;
  const [channel, setChannel] = useState("");
  const [days, setDays] = useState<number>(7);
  const [bar, setBar] = useState<TopicBar>(DEFAULT_TOPIC_BAR);
  const [lists, setLists] = useState<Record<string, ChannelTopics> | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const chosen = channel || channels[0]?.id || "";
  const load = useCallback(async () => {
    if (demo) { setLists(DEMO); return; }
    if (!accessToken) return;
    try { setLists((await apiRequest<{ channels: Record<string, ChannelTopics> }>("/api/v1/content/archive/topics", { token: accessToken })).channels); }
    catch (reason) { setLists({}); setError(reason instanceof Error ? reason.message : "주제 후보를 불러오지 못했어요."); }
  }, [accessToken, demo]);
  useEffect(() => { void load(); }, [load]);

  const rerun = async () => {
    setBusy("run"); setError("");
    try {
      const row = await apiRequest<ChannelTopics & { channel: string }>("/api/v1/content/archive/topics", { method: "POST", token: accessToken, body: JSON.stringify({ channel: chosen, days, bar }) });
      setLists((now) => ({ ...now, [row.channel]: row }));
    } catch (reason) { setError(reason instanceof Error ? reason.message : "후보를 뽑지 못했어요."); }
    finally { setBusy(""); }
  };
  const use = async (candidate: TopicCandidate, format: TopicFormat) => {
    setBusy(candidate.id); setError("");
    try {
      if (!demo) await apiRequest("/api/v1/content/archive/topics", { method: "POST", token: accessToken, body: JSON.stringify({ channel: chosen, candidate: candidate.id, format }) });
      const note = evidenceNote(candidate);
      const link = candidate.evidence.find((card) => refHostOk(card.link))?.link ?? "";
      const query = new URLSearchParams({ view: "discover", platform: format });
      if (format === "short") { query.set("q", candidate.title.slice(0, 60)); query.set("target", candidate.reader.slice(0, 300)); query.set("note", note); if (link) query.set("link", link); }
      if (format === "card") { query.set("q", candidate.title); query.set("target", candidate.reader.slice(0, 300)); query.set("note", note); query.set("channel", chosen); }
      // 롱폼 (대표 2026-12-16 A안): straight to a new 롱폼 at 주제 with the candidate filled in, like the other two; the YouTube cards are its 참고 영상.
      if (format === "longform") {
        const plan = new URLSearchParams({ project: "new", view: "topic", title: candidate.title.slice(0, 120), target: candidate.reader.slice(0, 300), note, channel: chosen });
        for (const card of candidate.evidence.filter((item) => /youtu\.?be/.test(item.link)).slice(0, 8)) { plan.append("ref", card.link); plan.append("refTitle", card.title.slice(0, 120)); }
        router.push(`/content/plan?${plan}`);
      } else router.push(`/content/projects?${query}`, { scroll: false });
      setLists((now) => now && { ...now, [chosen]: { ...now[chosen], candidates: now[chosen].candidates.filter((item) => item.id !== candidate.id) } });
    } catch (reason) { setError(reason instanceof Error ? reason.message : "넘기지 못했어요."); }
    finally { setBusy(""); }
  };

  const row = lists?.[chosen];
  return <details className="yp-card yp-arct" open>
    <summary className="yp-card-h">아카이브에서 뽑은 주제 후보{row ? ` ${row.candidates.length}` : ""}</summary>
    <div className="yp-card-b yp-arct-body">
      <details className="yp-arct-more yp-arct-set"><summary>{row ? `${when(row.at)} · 지난 ${row.days}일 · 카드 ${row.cards}장에서 뽑음` : "매일 아침 9시 30분에 뽑아요"} · 채널 · 기준 바꾸기</summary>
      <div className="yp-row-btns yp-arct-bar">
        <label className="yp-arc-f"><span>채널</span><select className="yp-in" value={chosen} onChange={(event) => { setChannel(event.target.value); onChannel?.(event.target.value); }}>
          {channels.map((card) => <option key={card.id} value={card.id}>{card.name}</option>)}</select></label>
        <label className="yp-arc-f"><span>기간</span><select className="yp-in" value={days} onChange={(event) => setDays(Number(event.target.value))}>
          {TOPIC_DAYS.map((n) => <option key={n} value={n}>지난 {n}일</option>)}</select></label>
        <label className="yp-arc-f"><span>기여도 기준</span><select className="yp-in" value={bar} onChange={(event) => setBar(event.target.value as TopicBar)}>
          {TOPIC_BARS.map((value) => <option key={value} value={value}>{value === "Good 이상" ? "Good 이상 (평소 1.5배↑)" : value === "Great만" ? "Great만 (평소 3배↑)" : "Normal 이상 (평소 0.7배↑)"}</option>)}</select></label>
        <button type="button" className="yp-btn" disabled={!chosen || Boolean(busy) || demo} onClick={() => void rerun()}>{busy === "run" ? "뽑는 중… (1분쯤)" : "지금 다시 뽑기"} <CostTag kind="paid" /></button>
      </div>
        <p className="yp-hint yp-arct-m0">매일 아침 9시 30분에 새로 뽑아요. 인스타 저장함 카드는 수치가 없어도 넣어요.</p>
      </details>
      {error ? <p className="yp-errline" role="alert">{error}</p> : null}
      {lists === null ? <p className="yp-hint" role="status">불러오는 중이에요…</p>
        : !row?.candidates.length ? <p className="yp-pempty">{row ? "지금 고를 후보가 없어요. 기간을 늘리거나 기준을 낮춰 다시 뽑아 보세요." : "아직 뽑은 후보가 없어요. 「지금 다시 뽑기」를 누르거나 내일 아침을 기다려 주세요."}</p>
        : <ul className="yp-arct-list">{row.candidates.map((candidate) => <li key={candidate.id} className="yp-arct-item">
          <span className="yp-arct-tags"><span className={`yp-arc-grade ${VERDICT_CLASS[candidate.verdict]}`}>{candidate.verdict}</span><span className="yp-tag">추천 형식 · {TOPIC_FORMATS[candidate.format]}</span></span>
          <h3 className="yp-arct-title">{candidate.title}</h3>
          {candidate.reason ? <p className="yp-arct-reason">{candidate.reason}</p> : null}
          <details className="yp-arct-more"><summary>독자 · 우리 각도 · 근거 카드 {candidate.evidence.length}장</summary>
          <dl className="yp-arct-dl">
            {candidate.reader ? <div><dt>독자</dt><dd>{candidate.reader}</dd></div> : null}
            {candidate.why ? <div><dt>왜 반응했나</dt><dd>{candidate.why}</dd></div> : null}
            {candidate.angle ? <div><dt>우리 각도</dt><dd>{candidate.angle}</dd></div> : null}
          </dl>
            <ul className="yp-arct-ev">{candidate.evidence.map((card) => <li key={card.id}>
              {card.link ? <a href={card.link} target="_blank" rel="noreferrer">{card.title} <ExternalLink size={11} aria-hidden="true" /></a> : card.title}
              <span className="yp-arct-evmeta"><span className="yp-muted">{card.room}</span> <Badge label="성과도" grade={card.perf} /> <Badge label="기여도" grade={card.contrib} /></span></li>)}</ul>
            <dl className="yp-arct-dl">
              {candidate.checked ? <div><dt>확인한 범위</dt><dd>{candidate.checked}</dd></div> : null}
              {candidate.unchecked ? <div><dt>미확인</dt><dd>{candidate.unchecked}</dd></div> : null}
            </dl>
          </details>
          <div className="yp-row-btns yp-arct-btns">{(Object.keys(TOPIC_FORMATS) as TopicFormat[]).map((format) => <button key={format} type="button"
            className={`yp-btn yp-sm${format === candidate.format ? " yp-pri" : ""}`} disabled={Boolean(busy)} onClick={() => void use(candidate, format)}>
            {format === "longform" ? "롱폼으로 시작" : format === "short" ? "숏폼으로 시작" : "카드뉴스로 시작"}</button>)}</div>
        </li>)}</ul>}
    </div>
  </details>;
}
