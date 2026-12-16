"use client";
import { useEffect, useState } from "react";
import { Scissors } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { compactCount } from "@/lib/youtube-process/discover";
import type { FinderRow, TitleStructure } from "@/lib/youtube-process/finder";
import { CostTag, tokenEstimate, useCostConfirm, useCostModels } from "./cost-notice";
import { API, message } from "./youtube-process-finder-channels";

// 제목 구조 쪼개기 · 구조 보관함 (대표 2026-12-16): a title's frame with what each slot does, kept for the team and read by the
// 기획안 · 썸네일 AI. One split is one small company-AI call (Haiku, lib/server/youtube-finder-titles.ts), asked first like every paid button.
type Split = { title: string; frame: string; why: string; slots: TitleStructure["slots"] };
type Answer = { items: Split[]; ours: string[] };
type Token = string | null | undefined;

const demoAnswer = (title: string, topic?: string): Answer => ({ items: [{ title, frame: "[A]가 절대 말해 주지 않는 [B]", why: "숨겨 둔 기준을 알려 준다는 약속이라 궁금해져요",
  slots: [{ key: "A", text: "팀장", meaning: "권위 있는 사람" }, { key: "B", text: "평가 기준", meaning: "시청자가 간절히 알고 싶은 것" }] }],
  ours: topic ? [`강점 코치가 절대 말해 주지 않는 ${topic}`, `HR 담당자가 절대 말해 주지 않는 ${topic}`, `면접관이 절대 말해 주지 않는 ${topic}`] : [] });

/** The paid split, asked first with the model and the estimate. */
function useSplit(token: Token, demo: boolean) {
  const models = useCostModels(), { confirm, element } = useCostConfirm();
  const amount = tokenEstimate(models.haiku, 2_500, 2_000);
  const run = async (titles: string[], topic?: string) => {
    if (!await confirm({ model: models.haiku, amount, upTo: true, detail: topic ? "우리 주제 제목 3개" : `제목 ${titles.length}개`, ok: topic ? "바꿔 보기" : "쪼개기" })) return null;
    if (demo) return demoAnswer(titles[0], topic);
    return apiRequest<Answer>(API, { method: "POST", token, body: JSON.stringify({ action: "titles", titles, ...(topic ? { topic } : {}) }) });
  };
  return { run, amount, element };
}

/** The frame with each [A] drawn as its slot letter. */
function Frame({ frame }: { frame: string }) {
  return <p className="yp-fd-frame">{frame.split(/(\[[A-D]\])/).map((part, index) => /^\[[A-D]\]$/.test(part) ? <mark key={index}>{part[1]}</mark> : part)}</p>;
}
function Slots({ slots }: { slots: TitleStructure["slots"] }) {
  return <dl className="yp-fd-slots">{slots.map(slot => <div key={slot.key}><dt><mark>{slot.key}</mark>{slot.meaning}</dt><dd>원래 말 「{slot.text}」</dd></div>)}</dl>;
}
/** 우리 주제로 바꿔 보기: the same frame with our topic in its slots, 3 titles. */
function Adapt({ title, run, amount }: { title: string; run: (titles: string[], topic?: string) => Promise<Answer | null>; amount: number | null }) {
  const [topic, setTopic] = useState(""), [titles, setTitles] = useState<string[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState("");
  return <div className="yp-fd-adapt">
    <form className="yp-fd-adaptf" onSubmit={event => { event.preventDefault(); if (!topic.trim()) return; setBusy(true); setError("");
      run([title], topic.trim()).then(answer => { if (answer) setTitles(answer.ours); }).catch(reason => setError(message(reason, "제목을 만들지 못했어요."))).finally(() => setBusy(false)); }}>
      <input className="yp-in" value={topic} maxLength={120} placeholder="우리 주제 — 예) 강점으로 이직 방향 찾기" aria-label="우리 주제" onChange={event => setTopic(event.target.value)} />
      <button type="submit" className="yp-btn yp-sm" disabled={busy || !topic.trim()}>{busy ? "만드는 중…" : "우리 주제로 바꿔 보기"}</button><CostTag kind="paid" amount={amount} upTo /></form>
    {titles.length ? <ol className="yp-fd-ours">{titles.map(item => <li key={item}>{item}</li>)}</ol> : null}
    {error ? <p className="yp-errline" role="alert">{error}</p> : null}</div>;
}

/** 상세 창: split this title, keep the structure, try it on our topic. */
export function TitleSplit({ row, token, demo, onSaved }: { row: FinderRow; token: Token; demo: boolean; onSaved: () => void }) {
  const { run, amount, element } = useSplit(token, demo);
  const [split, setSplit] = useState<Split | null>(null), [busy, setBusy] = useState(""), [error, setError] = useState(""), [saved, setSaved] = useState(false);
  const go = () => { setBusy("split"); setError("");
    run([row.title]).then(answer => { if (answer?.items[0]) setSplit(answer.items[0]); }).catch(reason => setError(message(reason, "제목을 쪼개지 못했어요."))).finally(() => setBusy("")); };
  const save = () => { if (!split) return; setBusy("save"); setError("");
    const structure = { frame: split.frame, slots: split.slots, why: split.why, example: row.title, videoId: row.id, channelTitle: row.channelTitle, views: row.views };
    (demo ? Promise.resolve() : apiRequest(API, { method: "POST", token, body: JSON.stringify({ action: "structure", structure }) }))
      .then(() => { setSaved(true); onSaved(); }).catch(reason => setError(message(reason, "저장하지 못했어요."))).finally(() => setBusy("")); };
  return <section className="yp-fd-split"><h3 className="yp-fd-h3"><Scissors size={14} aria-hidden="true" /> 제목 구조 쪼개기</h3>
    {!split ? <div className="yp-row-btns"><button type="button" className="yp-btn yp-sm" disabled={Boolean(busy)} onClick={go}>{busy === "split" ? "쪼개는 중…" : "이 제목 쪼개기"}</button>
      <CostTag kind="paid" amount={amount} upTo /><span className="yp-muted">바꿔 끼울 말과 그 말이 하는 일을 나눠 봐요</span></div>
    : <>
      <Frame frame={split.frame} /><Slots slots={split.slots} />
      {split.why ? <p className="yp-hint">{split.why}</p> : null}
      <div className="yp-row-btns"><button type="button" className="yp-btn yp-sm yp-pri" disabled={Boolean(busy) || saved} onClick={save}>{saved ? "구조 보관함에 저장했어요" : "구조 보관함에 저장"}</button>
        <span className="yp-muted">기획안 AI와 썸네일 AI가 보관함의 최근 12개를 함께 읽어요</span></div>
      <Adapt title={row.title} run={run} amount={amount} /></>}
    {error ? <p className="yp-errline" role="alert">{error}</p> : null}{element}</section>;
}

const demoStore = (): TitleStructure[] => [{ id: "demo-structure", frame: "[A]가 절대 말해 주지 않는 [B]", why: "숨겨 둔 기준을 알려 준다는 약속", example: "팀장이 절대 말해 주지 않는 평가 기준",
  slots: [{ key: "A", text: "팀장", meaning: "권위 있는 사람" }, { key: "B", text: "평가 기준", meaning: "시청자가 간절히 알고 싶은 것" }], channelTitle: "직장인 생존기", views: 1_240_000, by: "직원 A", at: new Date().toISOString() }];

/** 수집한 영상 위 구조 보관함: what the team kept, newest first; `version` reloads it after a save in the detail window. */
export function StructureStore({ token, demo, version }: { token: Token; demo: boolean; version: number }) {
  const { run, amount, element } = useSplit(token, demo);
  const [list, setList] = useState<TitleStructure[] | null>(null), [open, setOpen] = useState(""), [error, setError] = useState("");
  useEffect(() => {
    if (demo) { setList(current => current ?? demoStore()); return; }
    apiRequest<{ structures: TitleStructure[] }>(`${API}?view=structures`, { token }).then(data => setList(data.structures)).catch(reason => setError(message(reason, "구조 보관함을 열지 못했어요.")));
  }, [demo, token, version]);
  const remove = (item: TitleStructure) => { setError("");
    (demo ? Promise.resolve() : apiRequest(API, { method: "POST", token, body: JSON.stringify({ action: "structure_off", id: item.id }) }))
      .then(() => setList(current => (current ?? []).filter(other => other.id !== item.id))).catch(reason => setError(message(reason, "빼지 못했어요."))); };
  return <details className="yp-fd-titles yp-fd-store"><summary>구조 보관함 <small className="yp-muted">{list ? `${list.length}개 · ` : ""}기획안 AI와 썸네일 AI가 최근 12개를 읽어요</small></summary>
    {error ? <p className="yp-errline" role="alert">{error}</p> : null}
    {!list ? <p className="yp-hint" role="status">불러오는 중이에요…</p>
    : !list.length ? <p className="yp-pempty">아직 저장한 구조가 없어요. 영상을 눌러 [이 제목 쪼개기] 뒤 [구조 보관함에 저장]을 눌러 주세요.</p>
    : <ul className="yp-fd-structs">{list.map(item => <li key={item.id}>
        <Frame frame={item.frame} /><Slots slots={item.slots} />
        <span className="yp-muted">「{item.example}」{item.channelTitle ? ` · ${item.channelTitle}` : ""}{item.views ? ` · ${compactCount(item.views)}회` : ""} · {item.by || "팀"} · {item.at.slice(5, 10).replace("-", ".")}</span>
        <div className="yp-row-btns"><button type="button" className="yp-btn yp-sm" aria-expanded={open === item.id} onClick={() => setOpen(open === item.id ? "" : item.id)}>우리 주제로 바꿔 보기</button>
          <button type="button" className="yp-btn yp-sm" onClick={() => remove(item)}>보관함에서 빼기</button></div>
        {open === item.id ? <Adapt title={item.example} run={run} amount={amount} /> : null}</li>)}</ul>}
    {element}</details>;
}
