"use client";
import { useEffect, useState } from "react";
import { Check, PenLine, Sparkles } from "lucide-react";
import { KEY_FORMS, pageMismatch, PURPOSE_LINE, purposeName, type YpKeyForm, type YpOutline } from "@/lib/youtube-process/stages";
import { addPlaces, PAGE_PLACES, PAGE_SKELETON, placeOf, placesMissing, placesMissingText, thumbWords, wordsNotIn } from "@/lib/youtube-page-places";
import type { YpRole } from "@/lib/youtube-process/project";
import { JobLine, type useStaffJob } from "./youtube-process-ai";

const when = (iso: string) => new Date(iso).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });

/** 6단계 관점 한 장 (관점형 정본 4절, 대표 2026-12-16): the AI's page (or one typed here) waits for a person (the PD or the 대표, 12-18),
 *  who fixes it and presses 확인. Until then 「내 AI로 원고 쓰기」 stays shut; changing the page later takes the 확인 off. */
export function ViewpointPanel({ viewpoint, planAt, purpose, keyForm, clash, editable, busy, job, save, ask, pickForm, places }: {
  /** When the 기획안 was last confirmed: a page made before that was written for the earlier plan. */
  viewpoint: YpOutline["viewpoint"]; planAt?: string;
  /** 영상 목적 picked on 주제 (대표 2026-12-22), the 키 세 포맷 of a 키콘텐츠, and why the purpose and the 형식 disagree ("" = they agree). */
  purpose: YpRole; keyForm?: YpKeyForm; clash: string; pickForm: (form: YpKeyForm) => void;
  /** 베마이 (요청 2026-12-28): the page also settles 썸네일 낱말 · 예시 · 비유 · 근거 문서; the confirmed thumbnail's copy and the 원고 to hold them against. */
  places?: { copy: string; script: string };
  editable: boolean; busy: boolean; job: ReturnType<typeof useStaffJob>;
  save: (md: string, confirm: boolean, pair: string) => void; ask: () => void;
}) {
  const [draft, setDraft] = useState(viewpoint?.md ?? "");
  // 영상 QA 5/7: the 개념어 쌍 the owner picks from the page's 보기 — the 원고 card gets only this one.
  const [pair, setPair] = useState(viewpoint?.pair ?? "");
  useEffect(() => { setPair(viewpoint?.pair ?? ""); }, [viewpoint?.pair]);
  const pairChanged = pair.trim() !== (viewpoint?.pair ?? "");
  // 대표 12-17 「단계마다 가독성」: a saved page reads as a page (제목 · 줄 · 굵게), not as ## and ** marks; 「고쳐 적기」 opens the box.
  const [writing, setWriting] = useState(false);
  useEffect(() => { setDraft(viewpoint?.md ?? ""); setWriting(false); }, [viewpoint?.md]);
  const changed = draft.trim() !== (viewpoint?.md ?? "").trim() || pairChanged;
  const pageChanged = draft.trim() !== (viewpoint?.md ?? "").trim();
  const running = job.open || job.status?.job?.status === "blocked";
  const stale = Boolean(viewpoint && planAt && viewpoint.at < planAt);
  const locked = Boolean(viewpoint?.confirmedAt), other = locked ? "" : pageMismatch(purpose, keyForm, viewpoint);
  const empty = places && draft.trim() ? placesMissing(draft) : [];
  return <div className="yp-vp">
    <p className="yp-purpose"><b>{purposeName(purpose)}</b> {PURPOSE_LINE[purpose]}</p>
    {clash ? <p className="yp-note yp-warn" role="status">{clash}. 어느 쪽이 맞는지 정해 주세요. 기획안을 다시 열면 목적(주제)과 형식(기획안)을 고칠 수 있어요. 자동으로 바꾸지 않아요.</p> : null}
    {purpose === "판매형" ? <div className="yp-field"><div className="yp-fld-h"><b>키 포맷</b><span className="yp-gq">시청자가 어떤 물음으로 들어오나요?</span>{keyForm ? null : <span className="yp-tag yp-warn">아직 안 고름</span>}</div>
      <div className="yp-radio-c" role="radiogroup" aria-label="키 포맷">{(Object.keys(KEY_FORMS) as YpKeyForm[]).map(form => <label key={form} className={`yp-rc${keyForm === form ? " yp-on" : ""}`}>
        <input type="radio" name="yp-key-form" value={form} checked={keyForm === form} disabled={!editable || busy || running || locked} onChange={() => pickForm(form)} />
        <span><b>{KEY_FORMS[form].name}{form === "method" ? " (기본)" : ""}</b><small>「{KEY_FORMS[form].line}」</small></span></label>)}</div>
      <p className="yp-hint">{locked ? "관점 한 장을 확인해서 잠겼어요. 바꾸려면 한 장을 고쳐 적고 저장해 확인을 풀어 주세요." : keyForm ? "관점 한 장 · 원고 · 검수가 이 순서를 따라요. 한 장을 확인하면 잠겨요." : "고르지 않으면 방법형으로 봐요. 관점 한 장을 만들기 전에 골라 주세요."}</p></div> : null}
    {stale ? <p className="yp-note yp-warn" role="status">기획안이 이 한 장을 만든 뒤에 다시 컨펌됐어요 ({when(planAt!)}). 이 한 장은 그 전 기획안으로 만든 것이라, 새 기획안으로 다시 만들거나 고쳐 적은 뒤 확인해 주세요.</p> : null}
    {other ? <p className="yp-note yp-warn" role="status">{other}. 「내 AI로 다시 만들기」로 새로 만들거나, 고쳐 적은 뒤 확인해 주세요.</p> : null}
    <p className={viewpoint?.confirmedAt && !changed ? "yp-vp-state yp-vp-ok" : "yp-vp-state"} role="status">
      {viewpoint?.confirmedAt && !changed ? <><Check size={14} aria-hidden="true" /> 확인 · {viewpoint.confirmedBy} {when(viewpoint.confirmedAt)} </>
        : viewpoint ? "담당자가 읽고 「확인」을 누르면 원고 쓰기가 열려요."
        : "원고를 쓰기 전에 약속부터 맺음까지 한 장으로 정해요."}</p>
    {running ? <JobLine job={job} onRetry={ask} /> : null}
    {viewpoint && !writing && !pageChanged ? locked ? <details className="yp-more-fields"><summary>한 장 보기</summary><ViewpointPage md={viewpoint.md} /></details> : <ViewpointPage md={viewpoint.md} /> : <textarea className="yp-in yp-vp-text" rows={Math.min(16, Math.max(5, draft.split("\n").length + 1))} value={draft} readOnly={!editable} disabled={busy} aria-label="관점 한 장"
      placeholder={PAGE_SKELETON}
      onChange={event => setDraft(event.target.value)} />}
    {places ? <PagePlaces md={draft} copy={places.copy} script={places.script} fill={editable && !busy && !running && (empty.length || !draft.trim()) ? () => { setDraft(addPlaces(draft, places.copy)); setWriting(true); } : undefined} /> : null}
    {viewpoint || draft.trim() ? <label className="yp-field"><span className="yp-fld-h"><b>고른 개념어 쌍</b> <span className="yp-gq">2번 보기 가운데 하나 · 원고에는 이것만 넘어가요</span></span>
      <input className="yp-in" value={pair} readOnly={!editable} disabled={busy} placeholder="예) 로고 ↔ 약속" aria-label="고른 개념어 쌍" onChange={event => setPair(event.target.value)} /></label> : null}
    {viewpoint && !changed ? <p className="yp-hint">{viewpoint.model ? `AI가 만든 한 장 · ${viewpoint.by} · ${viewpoint.model}` : `${viewpoint.by}가 적은 한 장`} · {when(viewpoint.at)}</p> : null}
    {editable ? <div className="yp-row-btns">
      {viewpoint && !writing && !pageChanged ? <button type="button" className="yp-btn yp-sm" disabled={busy} onClick={() => setWriting(true)}><PenLine size={14} aria-hidden="true" /> 고쳐 적기</button> : null}
      <button type="button" className="yp-btn yp-sm" disabled={busy || running || Boolean(clash)} onClick={ask}><Sparkles size={14} aria-hidden="true" /> {viewpoint ? "내 AI로 다시 만들기" : "내 AI로 관점 한 장 만들기"}</button>
      {changed ? <button type="button" className="yp-btn yp-sm" disabled={busy || !draft.trim()} onClick={() => save(draft, false, pair.trim())}>저장</button> : null}
      <button type="button" className="yp-btn yp-sm yp-pri" disabled={busy || !draft.trim() || !pair.trim() || empty.length > 0 || Boolean(clash) || (Boolean(other) && !pageChanged) || (Boolean(viewpoint?.confirmedAt) && !changed)}
        title={empty.length ? placesMissingText(empty) : !pair.trim() ? "고른 개념어 쌍을 적어야 확인할 수 있어요" : other && !pageChanged ? "지금 목적 · 포맷에 맞게 다시 만들거나 고쳐 적어야 확인할 수 있어요" : undefined} onClick={() => save(draft, true, pair.trim())}><Check size={14} aria-hidden="true" /> {changed ? "고쳐 적고 확인" : "확인"}</button>
    </div> : null}
    {editable && empty.length && !viewpoint?.confirmedAt ? <p className="yp-hint">{placesMissingText(empty)}. 다 적어야 「확인」을 누를 수 있어요.</p> : null}
    {/* 영상 QA 5/7: whether the page on screen survives 「다시 만들기」 was not said. */}
    {editable && viewpoint ? <p className="yp-hint">다시 만들면 지금 한 장이 바뀌고, 확인과 개념어 쌍도 다시 해야 해요.</p> : null}
  </div>;
}

/** The four lines a 베마이 page settles before the 원고, read from the page itself; each 썸네일 낱말 says whether the 원고 has it. */
function PagePlaces({ md, copy, script, fill }: { md: string; copy: string; script: string; fill?: () => void }) {
  const words = thumbWords(md, copy), unsaid = script.trim() ? wordsNotIn(words, script) : [];
  return <section className="yp-vp-places" aria-label="원고 전에 정할 네 가지">
    <div className="yp-fld-h"><b>원고 전에 정할 네 가지</b><span className="yp-gq">위 한 장에 「이름: 내용」 한 줄로 적으면 여기 보여요</span></div>
    <dl>{PAGE_PLACES.map(place => { const value = placeOf(md, place.label); return <div key={place.label}><dt>{place.label}</dt><dd>
      {place.label === "썸네일 낱말" ? <>{words.length ? <span className="yp-vp-words">{words.map((word, i) => <span key={i} className={`yp-tag${unsaid.includes(word) ? " yp-warn" : ""}`}>{word}{unsaid.includes(word) ? " · 원고에 없음" : ""}</span>)}</span> : null}
          {value ? null : <span className="yp-muted">{words.length ? "확정한 썸네일 문구예요. 그림 속 낱말까지 한 장에 적어 주세요." : place.hint}</span>}</>
        : value || <span className="yp-muted">{place.hint}</span>}
      {value ? null : <span className="yp-tag yp-warn">아직 없음</span>}</dd></div>; })}</dl>
    {fill ? <button type="button" className="yp-btn yp-sm" onClick={fill}>빈 줄 넣어 채우기</button> : null}
  </section>;
}

/** Headings, list lines and **굵게** of the 관점 한 장, read as a page. Anything else stays the line as written. */
function ViewpointPage({ md }: { md: string }) {
  const bold = (line: string) => line.split(/\*\*(.+?)\*\*/g).map((part, i) => i % 2 ? <b key={i}>{part}</b> : part);
  return <div className="yp-vp-page">{md.split("\n").map((raw, i) => {
    const line = raw.trim(); if (!line) return null;
    const head = /^(#{1,4})\s+(.*)$/.exec(line);
    if (head) return head[1].length <= 2 ? <h4 key={i}>{bold(head[2])}</h4> : <h5 key={i}>{bold(head[2])}</h5>;
    const item = /^[-*]\s+(.*)$/.exec(line);
    return item ? <p key={i} className="yp-vp-li">{bold(item[1])}</p> : <p key={i}>{bold(line)}</p>;
  })}</div>;
}

/** The editor writes markdown escapes (\[ \*) into the 원고; people read the line without them. */
const unescape = (line: string) => line.replace(/\\([\\`*_{}[\]()#+\-.!~|<>])/g, "$1");

/** 〔 〕 잠금 (대표 2026-12-16): each 낭독 line still holding 〔 〕, with a box to write the settled sentence in its place. */
export function BracketLines({ lines, editable, busy, replace }: { lines: string[]; editable: boolean; busy: boolean; replace: (line: string, next: string) => void }) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  if (!lines.length) return null;
  return <details className="yp-note yp-warn yp-brackets" role="status" open>
    <summary>〔 〕가 남은 낭독 줄 {lines.length}개 — 확정 문장으로 바꿔야 제작 · 음성으로 넘어가요</summary>
    <ol>{lines.map(line => {
      const shown = unescape(line), value = drafts[line] ?? shown;
      return <li key={line}><p className="yp-brackets-line">{shown}</p>
        {editable ? <div className="yp-brackets-edit">
          <textarea className="yp-in" rows={2} value={value} disabled={busy} aria-label="확정 문장" onChange={event => setDrafts(old => ({ ...old, [line]: event.target.value }))} />
          <button type="button" className="yp-btn yp-sm yp-pri" disabled={busy || !value.trim() || value.trim() === shown || /[〔〕]/.test(value)}
            onClick={() => replace(line, value.trim())}>이 문장으로 바꾸기</button></div> : null}</li>;
    })}</ol>
    <p className="yp-hint">원고의 그 줄이 적은 문장으로 바뀌어요. 〔 〕를 지우고 실제로 한 말 · 있었던 일로 적어 주세요.</p>
  </details>;
}
