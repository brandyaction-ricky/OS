"use client";
import { useEffect, useRef, useState } from "react";
import { passageBusy, quoteFromSelection, scriptKey, type YpReview2Item, type ReviewDecision, type YpOutline, type YpScriptNote } from "@/lib/youtube-process/stages";
import { modelName } from "@/lib/cost";
import { GPT_TIERS, type GptTier } from "@/lib/youtube-process/gpt-draft";
import { REVIEW2_GATE_NAME } from "@/lib/youtube-script-review2";
import { review2Issue, review2NoteFor, review2Unsettled } from "@/lib/youtube-script-steps";
import { CostTag, tokenEstimate, useCostConfirm } from "./cost-notice";
import type { useYpBundle } from "./youtube-process-frame";

const WAIT_MS = 12 * 60_000;

/** 구성안 원고 칸: GPT's 두 번째 검수 (관문 2~6). Since 2026-12-20 다음: 제작 needs it passed for the current 원고. */
/** onRewrite: the notes to send to 내 AI as one job (fresh: 「새로 받기」 over a 수정안 that came); inJob: notes a waiting job holds. */
export function ScriptReview2({ page, outline, editable, dirty, saving = false, saveDecision, inJob, onRewrite }: { page: ReturnType<typeof useYpBundle>; outline: YpOutline; editable: boolean; dirty: boolean; /** A note or decision is on its way: pressing 채택 on the next one still counts (they are saved in turn). */ saving?: boolean; saveDecision: (patch: Record<string, unknown>) => Promise<boolean>; inJob: string[]; onRewrite: (ids: string[], fresh?: boolean) => void }) {
  const review = page.bundle?.stages.review2;
  const cost = useCostConfirm();
  const [editing, setEditing] = useState<{ issue: string; action: "ignore" | "revise" } | null>(null);
  /** The 「무시」 지적 being decided again (결정 고치기). */
  const [redo, setRedo] = useState("");
  const [memo, setMemo] = useState("");
  /** 지적 pressed and not saved yet: 채택 pressed fast on four kept only the first (제작 QA 12-23). */
  const [onWay, setOnWay] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [tier, setTier] = useState<GptTier>("precise");
  const data = review?.data;
  // Only the first 원고's first judgement runs by itself (영상 QA 2/7); until it lands the card waits for it (it takes a few minutes).
  const fresh = Boolean(outline.ai && data?.state === "none" && Date.parse(outline.ai.at) > Date.now() - WAIT_MS);
  const waiting = busy || data?.state === "running" || fresh;
  const pageRef = useRef(page);
  useEffect(() => { pageRef.current = page; });
  const projectId = page.bundle?.project.id;
  useEffect(() => {
    // 영상 QA 3/7: keep looking while the 검수 request is still open too — a request that never answers left the card 「읽는 중」.
    if (!waiting || !projectId) return;
    const timer = window.setInterval(() => {
      const current = pageRef.current;
      void current.client?.bundle(projectId).then(next => current.setBundle(bundle => bundle ? { ...bundle, stages: { ...bundle.stages, review2: next.stages.review2 } } : bundle), () => undefined);
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [waiting, projectId]);
  if (!review || !data) return null;
  const stale = data.state === "done" && data.key !== scriptKey(outline.script);
  const issues = data.gates.reduce((sum, gate) => sum + gate.items.filter(item => item.grade !== "하").length, 0);
  const notes = outline.notes ?? [];
  const total = data.gates.reduce((sum, gate) => sum + gate.items.length, 0);
  // 같은 문장 (직원 요청 2026-12-17): a 지적 다시 검수 carries over unchanged keeps the decision made on it, found by its sentence and comment.
  const noteFor = (item: YpReview2Item, issue: string): YpScriptNote | undefined => review2NoteFor(notes, data.key, issue, item);
  const left = data.state === "done" ? review2Unsettled(data, notes, outline.script).length : 0;
  const rows = data.gates.flatMap(gate => gate.items.map((item, i) => ({ gate, item, issue: review2Issue(gate.gate, i, item) })));
  const decided = rows.map(row => noteFor(row.item, row.issue));
  // 채택한 지적 한 번에 다시 쓰기: every 채택 · 수정 요청 still without a 수정안, as one job (each paragraph one passage).
  const waiting2 = [...new Set(decided.filter((note): note is YpScriptNote => Boolean(note && note.state === "open" && note.decision?.action !== "ignore")))];
  const sendable = waiting2.filter(note => !passageBusy(outline.script, notes, note.id, inJob)).map(note => note.id);
  const decide = async (item: YpReview2Item, gate: number, issue: string, action: ReviewDecision["action"]) => {
    const anchor = action === "ignore" ? { quote: item.quote || "검수 지적", before: "", after: "" } : quoteFromSelection(outline.script, item.quote, "");
    if ("problem" in anchor) { page.fail(new Error(anchor.problem)); return; }
    const text = action === "adopt" ? item.fix || item.reason : memo.trim();
    if (!text) return;
    setOnWay(now => [...now, issue]);
    const saved = await saveDecision({ note: { ...anchor, text, decision: { key: data.key, issue, action, gate, reason: item.reason.slice(0, 1000) } } }).finally(() => setOnWay(now => now.filter(id => id !== issue)));
    if (!saved) return;
    if (editing?.issue === issue) { setEditing(null); setMemo(""); }
    setRedo(now => now === issue ? "" : now);
  };
  /** What a decided 지적's row offers: its rewrite, or why not (being written · a 수정안 already came · done). */
  const next = (note: YpScriptNote) => {
    if (note.state === "proposed") return <a className="yp-btn yp-sm" href={`#snote-${note.id}`}>수정안 보기</a>;
    if (note.past) {
      const to = notes.find(item => item.id === note.past), label = to?.members?.includes(note.id) ? "문단 묶음으로 보냄" : "지난 안";
      return to && (to.state === "open" || to.state === "proposed") ? <a className="yp-btn yp-sm" href={`#snote-${to.id}`}>{label} · 보기</a> : <span className="yp-muted">{label}</span>;
    }
    if (note.state !== "open" || note.decision?.action === "ignore") return null;
    const busy = passageBusy(outline.script, notes, note.id, inJob);
    if (!busy) return <button className="yp-btn yp-sm" onClick={() => onRewrite([note.id])}>이 구간 다시 쓰기</button>;
    if ("job" in busy) return <span className="yp-muted">내 AI가 이 문장을 고치는 중이에요</span>;
    return <><span className="yp-muted">이 문장은 이미 수정안이 있어요</span> <a className="yp-btn yp-sm" href={`#snote-${busy.proposal.id}`}>수정안 보기</a>
      <button className="yp-btn yp-sm" title="지금 수정안은 지난 안으로 접고 내 AI에게 다시 받아요" onClick={() => onRewrite([note.id], true)}>새로 받기</button></>;
  };
  const run = async () => {
    if (!projectId || !page.client) return;
    const client = page.client;
    const model = GPT_TIERS[tier].model;
    const ok = await cost.confirm({ model, amount: tokenEstimate(model, 50_000 + outline.script.length, 20_000), upTo: true, detail: "원고와 판정 정본 · 화자 설정집을 함께 보내요",
      note: "GPT 크레딧(매달 500달러)에서 나가요.", ok: "검수하기" });
    if (!ok) return;
    setBusy(true);
    try {
      const next = await client.review2(projectId, tier);
      page.setBundle(bundle => bundle ? { ...bundle, stages: { ...bundle.stages, review2: next } } : bundle);
    } catch (reason) { page.fail(reason); } finally { setBusy(false); }
  };
  const label = data.state === "none" ? "GPT 검수 받기" : "다시 검수";
  const blocked = !editable ? "구성안이 닫혀 있어요" : dirty || saving ? "저장된 뒤에 검수할 수 있어요" : waiting ? "검수하는 중이에요" : data.state === "done" && !stale ? "원고가 그대로예요" : "";
  return <section className="yp-card" style={{ marginTop: 8 }} aria-label="GPT 두 번째 검수">
    <div className="yp-card-h">
      <b style={{ fontSize: 14 }}>GPT 두 번째 검수</b>
      {waiting ? <span className="yp-tag">GPT가 읽는 중 · 3~6분</span>
        : data.state === "done" ? <span className={`yp-tag ${data.pass || !left ? "yp-ok" : "yp-bad"}`}>{data.pass ? "✓ 통과" : left ? `남은 지적 ${left}곳 / ${issues}곳` : `✓ 지적 ${issues}곳 정리 끝`}</span>
        : data.state === "failed" ? <span className="yp-tag yp-bad">⚠ 끝내지 못했어요</span> : <span className="yp-muted" style={{ fontSize: 13 }}>아직 받지 않았어요</span>}
      {data.state === "done" && !waiting ? <span className="yp-muted" style={{ fontSize: 13 }}>{modelName(data.model)}{data.source ? ` · ${data.source.origin === "ai" ? "AI 초안" : "사람 수정본"} · v${data.source.version}` : " · 원고 판 미기록"}{stale ? " · 옛 원고 기준" : ""}</span> : null}
      {data.tally?.runs ? <span className="yp-muted" title="이 영상에서 GPT 두 번째 검수에 쓴 횟수와 금액이에요">이 영상 검수 {data.tally.runs}회 · 약 {data.tally.won.toLocaleString("ko-KR")}원{data.tally.partial ? " 이상" : ""}</span> : null}
      <span className="yp-sp" />
      {editable ? <details><summary>더 보기</summary><select className="yp-in yp-sel1" aria-label="검수 모델" value={tier} disabled={Boolean(blocked)} onChange={event => setTier(event.target.value as GptTier)}>
        {(Object.keys(GPT_TIERS) as GptTier[]).map(key => <option key={key} value={key}>{GPT_TIERS[key].label} · {modelName(GPT_TIERS[key].model)}</option>)}</select></details> : null}
      {editable ? <button type="button" className="yp-btn yp-sm" disabled={Boolean(blocked)} title={blocked || undefined} onClick={() => void run()}>{label} <CostTag kind="paid" amount={tokenEstimate(GPT_TIERS[tier].model, 50_000 + outline.script.length, 20_000)} upTo /></button> : null}
    </div>
    {data.state === "failed" && !waiting ? <div className="yp-card-b" style={{ fontSize: 14 }}>{data.error}</div> : null}
    {data.state === "done" ? <div className="yp-card-b" style={{ fontSize: 14, display: "grid", gap: 6 }}>
      <strong>검수 지적 결정 {decided.filter(Boolean).length}/{total}</strong>
      {editable && rows.length ? <span className="yp-hint">「채택」은 표시만 해요. 원고는 「이 구간 다시 쓰기」로 내 AI 수정안을 받아 아래 구간 의견에서 「원고에 반영」해야 바뀌어요.</span> : null}
      {editable && !dirty && !saving && !stale && sendable.length > 1 ? <div className="yp-chips">
        <button className="yp-btn yp-sm yp-pri" onClick={() => onRewrite(sendable.slice(0, 20))}>채택한 지적 한 번에 다시 쓰기 ({Math.min(sendable.length, 20)}곳)</button>
        <span className="yp-muted">같은 문단 지적은 한 구간으로 묶어 보내요{waiting2.length > sendable.length ? ` · 수정안이 있거나 고치는 중인 ${waiting2.length - sendable.length}곳은 빼요` : ""}{sendable.length > 20 ? " · 한 번에 20곳까지" : ""}</span></div> : null}
      {data.reviewedParagraphs && <span>바뀐 문단 {data.reviewedParagraphs.join(", ")}번 재검수</span>}
      {data.gates.filter(gate => gate.items.length).map(gate => <details key={gate.gate} open={!gate.pass}>
        <summary style={{ cursor: "pointer" }}><b>{REVIEW2_GATE_NAME[gate.gate]}</b> · {gate.pass ? "통과" : "반려"} · {gate.items.length}곳</summary>
        <ul style={{ margin: "6px 0 0", paddingLeft: 18, display: "grid", gap: 6 }}>{gate.items.map((item, i) => {
          const issue = review2Issue(gate.gate, i, item);
          const decision = noteFor(item, issue);
          const choose = <div className="yp-chips">{!stale && <button className="yp-btn yp-sm" onClick={() => void decide(item, gate.gate, issue, "adopt")}>채택</button>}
              {(stale ? ["ignore"] as const : ["revise", "ignore"] as const).map(action => <button key={action} className="yp-btn yp-sm" onClick={() => { setEditing({ issue, action }); setMemo(""); }}>{action === "revise" ? "수정 요청" : "무시"}</button>)}
              {editing?.issue === issue && <><input className="yp-in" aria-label="판단 이유" placeholder={editing.action === "ignore" ? "무시할 이유" : "수정할 방향"} maxLength={1000} value={memo} onChange={e => setMemo(e.target.value)} /><button className="yp-btn" disabled={!memo.trim()} onClick={() => void decide(item, gate.gate, issue, editing.action)}>결정 저장</button></>}</div>;
          return <li key={i}>
          <span className={`yp-tag${item.grade === "상" ? " yp-bad" : ""}`}>{item.paragraph}번 문단 · {item.grade}</span> “{item.quote}”
          <div>{item.reason}</div>{item.fix ? <div className="yp-muted">→ {item.fix}</div> : null}
          {decision ? <div className="yp-chips"><b>{decision.decision?.action === "ignore" ? "무시" : decision.decision?.action === "revise" ? "수정 요청" : decision.state === "applied" ? "채택 · 반영함" : decision.state === "proposed" ? "채택 · 수정안 도착" : "채택 · 아직 원고 그대로"}</b> {decision.text}
            {editable && !dirty && !saving && !stale && next(decision)}</div>
            : editable && !dirty && (onWay.includes(issue) ? <span className="yp-muted" role="status">결정을 저장하는 중이에요…</span> : choose)}
          {decision?.decision?.action === "ignore" && editable && !dirty && (redo === issue ? choose
            : <button type="button" className="yp-btn yp-sm" onClick={() => { setRedo(issue); setEditing(null); }}>결정 고치기</button>)}
          </li>})}</ul></details>)}
      {data.gates.some(gate => gate.pass && !gate.items.length) ? <div className="yp-muted">통과: {data.gates.filter(gate => gate.pass && !gate.items.length).map(gate => REVIEW2_GATE_NAME[gate.gate]).join(" · ")}</div> : null}
      {data.doubts.length ? <details><summary style={{ cursor: "pointer" }}>확인해 볼 것 {data.doubts.length}</summary>
        <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>{data.doubts.map((doubt, i) => <li key={i}>{doubt}</li>)}</ul></details> : null}
      <div className="yp-hint">통과 기준: 상 · 중 지적마다 「채택」 뒤 수정안을 원고에 반영하거나 「무시」와 이유를 적으면 정리돼요. 모두 정리되면 다시 검수하지 않아도 「다음: 제작」이 열려요. 하 지적은 참고만 해요.{left ? ` 남은 지적 ${left}곳.` : data.pass ? "" : " 모두 정리됐어요."}</div>
    </div> : null}
    {cost.element}
  </section>;
}
