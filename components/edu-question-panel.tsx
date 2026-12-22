"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "@/lib/api-client";
import type { ImportState } from "@/lib/edu-questions";
import { CostTag, tokenEstimate, useCostConfirm, useCostModels } from "./cost-notice";
import { useSession } from "./session-provider";

interface Status extends Omit<ImportState, "skipped"> { running: boolean; total: number; empty: number; folder: string; check: { id: string; title: string }[] }
const DEMO: Status = { okAt: "2026-12-21T19:32:00.000Z", added: 3, updated: 1, removed: 0, left: 0, running: false, total: 70, empty: 4, folder: "02_Wiki/인사이트/교육_질문답변",
  check: [{ id: "demo-1", title: "교육 질문답변 — 광고를 켰는데 문의가 없을 때 무엇부터 볼까" }] };
const when = (iso?: string) => iso ? new Date(iso).toLocaleString("ko-KR", { month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "아직 가져온 적이 없어요";
const URL = "/api/v1/content/edu-questions";

/** 작동 상태 → 연결 상태: when EDU's public questions last came in, 「지금 가져오기」, and the summaries a person should look at once. */
export function EduQuestionPanel() {
  const { accessToken, demo } = useSession();
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const send = useCallback(async (body?: Record<string, string>) => {
    setBusy(body?.checked ?? (body ? "import" : "")); setError("");
    try { setStatus(await apiRequest<Status>(URL, { token: accessToken, ...(body ? { method: "POST", body: JSON.stringify(body) } : {}) })); return true; }
    catch (reason) { setError(reason instanceof Error ? reason.message : "처리하지 못했어요."); return false; }
    finally { setBusy(""); }
  }, [accessToken]);
  useEffect(() => { if (demo) setStatus(DEMO); else if (accessToken) void send(); }, [accessToken, demo, send]);
  const { confirm, element } = useCostConfirm(), models = useCostModels();
  const pull = async () => {
    if (!await confirm({ model: models.sonnet, amount: tokenEstimate(models.sonnet, 2_500, 1_500), detail: "새로 들어온 질문 1건 기준 · 새 글이 없으면 들지 않아요", ok: "가져오기" })) return;
    if (!await send({})) await apiRequest<Status>(URL, { token: accessToken }).then(setStatus, () => undefined);
  };
  const changed = [status?.updated ? `고친 글 ${status.updated}건` : "", status?.removed ? `휴지통으로 옮긴 글 ${status.removed}건` : "", status?.left ? `아직 남은 글 ${status.left}건` : ""].filter(Boolean).join(" · ");
  return <section className="panel connection-evidence edu-question-panel" aria-label="에듀 질문 가져오기">
    <header><h2>에듀 질문 가져오기</h2></header>
    <p>에듀 수업 게시판에 「전체 공개」로 올라온 질문과 답변을 매일 새벽 4시 30분에 읽어, 이름 없이 상황만 요약해 회사 문서에 모아요. 비밀 질문은 가져오지 않아요. 기획안 · 관점 한 장 · 원고를 쓰는 AI가 여기서 사례를 찾아요.</p>
    {status ? <dl>
      <div><dt>마지막 가져온 시각</dt><dd>{when(status.okAt)}</dd></div>
      <div><dt>새로 들어온 글</dt><dd>{status.added ?? 0}건{changed ? ` · ${changed}` : ""}</dd></div>
      <div><dt>모인 문서</dt><dd>{status.total}건 · {status.folder}{status.empty ? ` (무엇을 물었는지 알 수 없는 글 ${status.empty}건은 뺐어요)` : ""}</dd></div>
    </dl> : !error ? <p className="quiet-state" role="status">불러오는 중…</p> : null}
    {error || status?.error ? <p className="inline-alert danger" role="alert">{error || `${when(status?.errorAt)}에 끝까지 가져오지 못했어요. ${status?.error}`}</p> : null}
    {status?.check.length ? <>
      <h3>이름이 남았는지 확인해 주세요 {status.check.length}건</h3>
      <p>이름이나 상호로 보이는 말을 「(가림)」으로 바꾼 문서예요. 열어서 남은 것이 없으면 「확인했어요」를 눌러 주세요.</p>
      <ul className="edu-question-check">{status.check.map((doc) => <li key={doc.id}><Link href={`/knowledge/doc/${doc.id}`}>{doc.title}</Link>
        <button type="button" className="secondary-button" disabled={Boolean(busy) || demo} onClick={() => void send({ checked: doc.id })}>{busy === doc.id ? "저장 중…" : "확인했어요"}</button></li>)}</ul>
    </> : null}
    <div className="connection-evidence-actions"><button type="button" className="secondary-button" disabled={!status || Boolean(busy) || status.running || demo} onClick={() => void pull()}>
      {busy === "import" || status?.running ? "가져오는 중… (처음에는 몇 분 걸려요)" : "지금 가져오기"} <CostTag kind="paid" /></button></div>
    {element}
  </section>;
}
