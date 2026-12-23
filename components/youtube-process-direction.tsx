"use client";
import { useState } from "react";
import { Sparkles } from "lucide-react";
import { directionKey, directionOpen, FIT_WHY_MAX, fitState, GIVES, GIVES_MAX, hasDirection, promiseOf, PROMISE_MAX, withPromise, type YpDirection, type YpFit } from "@/lib/youtube-process/direction";
import type { YpProject } from "@/lib/youtube-process/project";
import type { YpPage } from "./youtube-process-frame";

// 영상 방향 (요청 2026-12-22): decided on 주제, the same card on 기획안 · 구성안 · 최종 검토, and 방향 맞음 · 벗어남 under every 제목 · 썸네일.
const listed = (gives: string) => GIVES.some(item => item.name === gives);

/** 해 주는 일 (하나) and 약속 (한 문장): the 주제 screen and the card's 고치기 use the same two fields. now = a choice, saved at once. */
export function DirectionFields({ value, can, onChange }: { value: YpDirection; can: (part: keyof YpDirection) => boolean; onChange: (patch: YpDirection, now?: boolean) => void }) {
  const gives = value.gives ?? "";
  const [own, setOwn] = useState(false);
  const writing = own || Boolean(gives && !listed(gives));
  return <div className="yp-dir-fields">
    <div><div className="yp-fld-h"><b>해 주는 일</b><span className="yp-gq">이 영상이 시청자에게 무엇을 해 주나요? 하나만 골라요</span></div>
      <div className="yp-dir-kinds" role="radiogroup" aria-label="해 주는 일">
        {GIVES.map(item => <button key={item.name} type="button" role="radio" aria-checked={!writing && gives === item.name} className={`yp-rc${!writing && gives === item.name ? " yp-on" : ""}`} disabled={!can("gives")}
          onClick={() => { setOwn(false); onChange({ gives: item.name }, true); }}><span><b>{item.name}</b><small>{item.line}</small></span></button>)}
        <button type="button" role="radio" aria-checked={writing} className={`yp-rc${writing ? " yp-on" : ""}`} disabled={!can("gives")} onClick={() => { setOwn(true); if (listed(gives)) onChange({ gives: "" }); }}><span><b>직접 쓰기</b><small>맞는 것이 없을 때 적어요</small></span></button></div>
      {writing ? <input className="yp-in" aria-label="해 주는 일 직접 쓰기" maxLength={GIVES_MAX} readOnly={!can("gives")} value={gives} placeholder="예) 실수를 미리 피하게 해 줌" onChange={event => onChange({ gives: event.target.value })} /> : null}</div>
    <div><div className="yp-fld-h"><b>약속</b><span className="yp-gq">보고 나면 시청자가 무엇을 알거나 할 수 있나요?</span></div>
      <textarea className="yp-in" rows={2} aria-label="약속" maxLength={PROMISE_MAX} readOnly={!can("promise")} value={value.promise ?? ""} placeholder="예) 마케팅이 무엇을 하는 일인지 한 문장으로 설명할 수 있다" onChange={event => onChange({ promise: event.target.value })} />
      <p className="yp-hint">한 문장으로 적어요. 기획안 · 구성안 · 최종 검토에 이 문장이 그대로 나와요.</p></div>
  </div>;
}

/** 누가 · 해 주는 일 · 약속 in one line. pin = it stays in sight while the page scrolls (기획안). flush = saves what the screen still holds first. */
export function DirectionCard({ page, pin = false, flush, onSaved }: { page: YpPage; pin?: boolean; flush?: () => Promise<YpProject | null>; onSaved?: (project: YpProject) => void }) {
  const project = page.bundle!.project, plan = page.bundle!.stages.plan.data, { topic } = project.yp;
  const [draft, setDraft] = useState<YpDirection | null>(null), [busy, setBusy] = useState(false);
  if (!hasDirection(topic)) return null;
  const open = directionOpen(project), promise = promiseOf(topic, plan.opening), gives = topic.direction?.gives ?? "";
  const save = async () => {
    if (!page.client || !draft) return;
    setBusy(true);
    try {
      const base = flush ? await flush() : project;
      if (!base) return;
      const next = await page.client.update(base.id, base.version, { direction: Object.fromEntries(open.map(part => [part, (draft[part] ?? "").trim()])) });
      page.setBundle(current => current?.project.id === next.id ? { ...current, project: next, stages: { ...current.stages, plan: { ...current.stages.plan, data: withPromise(current.stages.plan.data, next.yp.topic) } } } : current);
      onSaved?.(next); setDraft(null);
    } catch (reason) { page.fail(reason); } finally { setBusy(false); }
  };
  const changed = Boolean(draft) && open.some(part => (draft![part] ?? "").trim() !== (part === "gives" ? gives : promise));
  // The 약속 is moved here from an older 기획안, so an empty one would bring the old words back: it is rewritten, not cleared.
  const blank = Boolean(draft && open.includes("promise") && promise && !draft.promise?.trim());
  return <section className={`yp-dir${pin ? " yp-dir-pin" : ""}${draft ? " yp-dir-open" : ""}`} aria-label="영상 방향" data-direction={directionKey(topic, plan.opening) || undefined}>
    <div className="yp-dir-row"><b className="yp-dir-t">영상 방향</b>
      <dl><div><dt>누가</dt><dd title={topic.target}>{topic.target || "—"}</dd></div>
        <div><dt>해 주는 일</dt><dd>{gives ? <b>{gives}</b> : <span className="yp-tag yp-warn">아직 안 정함</span>}</dd></div>
        <div><dt>약속</dt><dd title={promise}>{promise || <span className="yp-tag yp-warn">아직 안 적음</span>}</dd></div></dl>
      {open.length && !draft ? <button type="button" className="yp-btn yp-sm" onClick={() => setDraft({ gives, promise })}>{gives && promise ? "고치기" : "채우기"}</button> : null}</div>
    {draft ? <div className="yp-dir-edit">
      <DirectionFields value={draft} can={part => open.includes(part)} onChange={patch => setDraft(current => ({ ...current, ...patch }))} />
      <p className="yp-hint">{blank ? "약속은 비울 수 없어요. 다른 문장으로 바꿔 주세요." : open.includes("promise") ? "바꾸면 이미 쓴 제목 · 썸네일에 「다시 확인」이 붙어요. 문구는 바꾸지 않아요. 누가 보는지는 주제의 「정밀 타겟」이에요." : "기획안 컨펌이 끝나 비어 있는 「해 주는 일」만 채울 수 있어요. 약속을 바꾸려면 기획안을 다시 열어 주세요."}</p>
      <div className="yp-row-btns"><button type="button" className="yp-btn yp-sm yp-pri" disabled={busy || !changed || blank} onClick={() => void save()}>{busy ? "저장 중…" : "방향 저장"}</button>
        <button type="button" className="yp-btn yp-sm" disabled={busy} onClick={() => setDraft(null)}>취소</button></div></div> : null}
  </section>;
}

const FIT = { again: ["yp-warn", "다시 확인"], open: ["", "방향 확인 전"], on: ["yp-ok", "방향 맞음"], off: ["yp-bad", "벗어남"] } as const;
/** 방향 맞음 · 벗어남 for one 제목 · 썸네일 문구, with its reason. The AI's guess says so until a person touches it. It never blocks anything.
    can: true = it can be decided here · false = the 기획안 is closed, so nobody is asked to look again · left out = shown elsewhere (컨펌 창 · 썸네일 고르기). */
export function FitLine({ name, text, fit, dirKey, can, onChange }: { name: string; text?: string; fit?: YpFit; dirKey: string; can?: boolean; onChange?: (fit: YpFit, now?: boolean) => void }) {
  const [editing, setEditing] = useState(false);
  const state = fitState(text, fit, dirKey);
  if (!state || (!can && state === "open") || (can === false && state === "again")) return null;
  const judged = state === "on" || state === "off", choose = can && (editing || !judged);
  const write = (patch: Partial<YpFit>, now?: boolean) => onChange?.({ dir: dirKey, text, ...(judged ? { on: fit!.on, why: fit!.why } : {}), ...patch }, now);
  return <div className="yp-fit" role="group" aria-label={`${name} 방향`}>
    <span className={`yp-tag ${FIT[state][0]}`}>{FIT[state][1]}</span>
    {judged && fit!.ai ? <span className="yp-aitag"><Sparkles size={11} aria-hidden="true" /> AI 추정</span> : null}
    {choose ? <span className="yp-seg2 yp-sm" role="group" aria-label={`${name} 방향 정하기`}>{([[true, "방향 맞음"], [false, "벗어남"]] as const).map(([on, label]) => <button key={label} type="button" aria-pressed={judged && fit!.on === on} className={judged && fit!.on === on ? "yp-on" : ""}
      onClick={() => { setEditing(true); write({ on, ...(judged && fit!.on !== on ? { why: "" } : {}) }, true); }}>{label}</button>)}</span> : null}
    {choose && judged ? <input className="yp-in yp-sm2" aria-label={`${name} 이유`} maxLength={FIT_WHY_MAX} value={fit!.why ?? ""} placeholder={fit!.on ? "이유 한 줄 (선택)" : "예) 개념 이해 영상인데 할 일을 약속함"} onChange={event => write({ why: event.target.value })} />
      : judged ? <span className="yp-fit-why">{fit!.why || "이유를 적지 않았어요"}</span>
      : <span className="yp-muted">{state === "again" ? "지금 방향을 정하기 전에 쓴 문구예요. 방향에 맞는지 다시 봐 주세요." : "이 문구가 방향에 맞는지 정해 주세요."}</span>}
    {can && judged ? <button type="button" className="yp-lnk" onClick={() => setEditing(value => !value)}>{editing ? "닫기" : "고치기"}</button> : null}
  </div>;
}
