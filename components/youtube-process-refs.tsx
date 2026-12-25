"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronUp, ExternalLink, Play, Sparkles, X } from "lucide-react";
import { GIVES } from "@/lib/youtube-process/direction";
import { isOutlier, REF_GATE } from "@/lib/youtube-process/ref-gate";
import { parseYoutubeRef, type YpRef } from "@/lib/youtube-process/project";
import { editWhy, evidence, LEAD_NAME, LEADS, ratiosText, SAME_MAX, sharedMarks, sourceFrom, sourceVideos, times, whyFilled, type Part, type YpLead, type YpRefFacts, type YpSource, type YpWhy, type YpWhyField } from "@/lib/youtube-process/sources";
import { parseTitleRules, titleHits, type TitleRule, type YpTitleRules } from "@/lib/youtube-process/title-rules";
import type { YpClient } from "./youtube-process-data";

export const videoIdOf = (ref: YpRef) => ref.videoId ?? parseYoutubeRef(ref.url)?.videoId ?? "";
const viewsText = (views: number) => `조회수 ${views >= 10_000 ? `${(Math.round(views / 1_000) / 10).toLocaleString("ko-KR")}만` : views.toLocaleString("ko-KR")}회`;
const Picture = ({ id, url }: { id: string; url: string }) => id ? <a href={url} target="_blank" rel="noreferrer" className="yp-ref-th" style={{ backgroundImage: `url(https://i.ytimg.com/vi/${id}/mqdefault.jpg)` }} aria-hidden="true" tabIndex={-1} /> : null;
const Marked = ({ parts }: { parts: Part[] }) => <>{parts.map((part, index) => part.on ? <mark key={index} className="yp-taken">{part.text}</mark> : part.text)}</>;

/** Title · channel · views of a reference list, read when it is shown; a failed read keeps the saved titles. */
export function useRefFacts(client: YpClient | null | undefined, refs: YpRef[], normal = false) {
  const ids = [...new Set(refs.map(videoIdOf).filter(Boolean))].slice(0, 50).join(",");
  const [facts, setFacts] = useState<Record<string, YpRefFacts>>({});
  useEffect(() => {
    if (!client || !ids) return;
    let active = true;
    client.refFacts(ids.split(","), normal).then(rows => { if (active) setFacts(Object.fromEntries(rows.map(row => [row.videoId, row]))); }, () => undefined);
    return () => { active = false; };
  }, [client, ids, normal]);
  return (ref: YpRef): YpRefFacts | undefined => facts[videoIdOf(ref)];
}

/**
 * A reference in a list (요청 2026-12-23): its picture and, pressed, the video right there. The player is asked for only then, and one is open
 * at a time (the shared name folds the other). A video that plays on YouTube only keeps its picture and says so.
 */
export function RefPlay({ id, url, title, blocked = false, line, children }: { id: string; url: string; title: string; blocked?: boolean; line?: ReactNode; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDetailsElement>(null);
  useEffect(() => { if (open) box.current?.scrollIntoView({ block: "nearest" }); }, [open]);
  const picture = { backgroundImage: `url(https://i.ytimg.com/vi/${id}/mqdefault.jpg)` };
  return <li className="yp-refplay">
    {!id ? null : blocked ? <a href={url} target="_blank" rel="noreferrer" className="yp-ref-th" style={picture} aria-hidden="true" tabIndex={-1}><ExternalLink size={16} /></a>
      : <details ref={box} name="yp-refplay" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
        <summary className={open ? "yp-btn yp-sm" : "yp-ref-th"} style={open ? undefined : picture} aria-label={`${title} ${open ? "접기" : "여기서 재생"}`}>{open ? <><ChevronUp size={14} aria-hidden="true" /> 접기</> : <Play size={16} aria-hidden="true" />}</summary>
        {open ? <iframe src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0`} title={title} allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" /> : null}</details>}
    <div><a href={url} target="_blank" rel="noreferrer">{title}</a>{line}
      {blocked ? <span className="yp-muted">여기서는 재생이 막힌 영상이에요. <a href={url} target="_blank" rel="noreferrer">유튜브에서 보기</a></span> : null}</div>
    {children ? <span className="yp-refplay-b">{children}</span> : null}</li>;
}

/** One reference: its picture, title, channel and — for the 주제 참고 영상 — how many times its channel's normal it was watched. */
export function RefLine({ item, facts, children }: { item: YpRef; facts?: YpRefFacts; children?: ReactNode }) {
  const normal = times(facts?.views, facts?.median);
  return <li className="yp-refline"><Picture id={videoIdOf(item)} url={item.url} />
    <div><a href={item.url} target="_blank" rel="noreferrer">{facts?.title ?? item.title ?? item.url}</a>
      {facts ? <span className="yp-muted">{[facts.channel, normal ? `평소의 ${normal}배` : viewsText(facts.views)].join(" · ")}</span> : null}{children}</div></li>;
}

/** Paste an address: the video is looked up (its channel's 평소 조회수 too), then handed over. */
function AddVideo({ label, placeholder, taken = [], client, onAdd }: { label: string; placeholder: string; taken?: string[]; client?: YpClient | null; onAdd: (source: YpSource) => void }) {
  const [url, setUrl] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  // By the time the look-up is back the 기획안 may have moved on, so the newest onAdd is called.
  const latest = useRef(onAdd);
  useEffect(() => { latest.current = onAdd; });
  return <form className="yp-src-add" onSubmit={async event => {
    event.preventDefault();
    const ref = parseYoutubeRef(url);
    if (!ref) { setError("유튜브 영상 주소를 붙여 넣어 주세요."); return; }
    if (taken.includes(ref.videoId!)) { setError("이미 넣은 영상이에요."); return; }
    setError(""); setBusy(true);
    const facts = await client?.refFacts([ref.videoId!], true).then(rows => rows[0], () => undefined);
    setBusy(false); setUrl("");
    latest.current(sourceFrom(ref, facts, new Date().toISOString()));
  }}>
    <input className="yp-in yp-sm2" aria-label={label} placeholder={placeholder} value={url} disabled={busy} onChange={event => setUrl(event.target.value)} />
    <button type="submit" className="yp-btn yp-sm" disabled={busy || !url.trim()}>{busy ? "찾는 중…" : "넣기"}</button>
    {error ? <div className="yp-errline" role="alert">{error}</div> : null}</form>;
}
/** 해 주는 일 of a reference (영상 방향), and whether it does the same as ours. */
export function GivesTag({ value, ours }: { value?: string; ours?: string }) {
  return value ? <><span className="yp-tag">{value}</span>{ours ? <span className={`yp-tag${value === ours ? " yp-ok" : ""}`}>{value === ours ? "우리와 같은 일" : "우리와 다른 일"}</span> : null}</> : null;
}
export function GivesPick({ name, value, ours, onChange }: { name: string; value?: string; ours?: string; onChange: (gives: string | undefined) => void }) {
  const names = [...new Set([...GIVES.map(item => item.name as string), ...(ours ? [ours] : []), ...(value ? [value] : [])])];
  return <span className="yp-gives"><label>해 주는 일 <select className="yp-in yp-sm2" aria-label={`${name} 해 주는 일`} value={value ?? ""} onChange={event => onChange(event.target.value || undefined)}>
    <option value="">아직 안 정함</option>{names.map(item => <option key={item}>{item}</option>)}</select></label>
    {value && ours ? <span className={`yp-tag${value === ours ? " yp-ok" : ""}`}>{value === ours ? "우리와 같은 일" : "우리와 다른 일"}</span> : null}</span>;
}
const Guess = () => <span className="yp-aitag"><Sparkles size={11} aria-hidden="true" /> AI 추정</span>;
const passed = (row: { views?: number; subscribers?: number | null }) => row.views !== undefined && isOutlier({ ratio: times(row.views, row.subscribers), views: row.views });
const WHY_TEXT = [["basis", "그렇게 본 근거", "예) 「딱 5가지만」이 제목과 썸네일에 같이 있다"], ["structure", "우리가 가져올 것", "예) 딱 N가지만 하세요"], ["cannot", "우리가 가져올 수 없는 것", "예) 출연자의 경력"]] as const;

/**
 * 구조를 가져온 영상 under one 제목 · 썸네일 후보: paste an address, then write why it was clicked and what we take. The words both have light up
 * in one color. onChange's now = save at once (linking, choosing, taking away); typing waits like every other field.
 */
export function SourceBox({ name, source, ours, ourGives, thumb = false, can, client, onChange }: {
  name: string; source?: YpSource; ours: string; ourGives?: string; thumb?: boolean; can: boolean; client?: YpClient | null; onChange?: (source: YpSource | undefined, now?: boolean) => void;
}) {
  if (source) return <Source key={source.videoId} name={name} source={source} ours={ours} ourGives={ourGives} thumb={thumb} can={can} client={client} onChange={onChange} />;
  return can ? <details className="yp-why-edit yp-src-new"><summary>구조를 가져온 영상 넣기</summary><div><AddVideo label={`${name} 구조를 가져온 영상 주소`} placeholder="유튜브 주소 붙여 넣기" client={client} onAdd={added => onChange?.(added, true)} /></div></details> : null;
}
function Source({ name, source, ours, ourGives, thumb, can, client, onChange }: {
  name: string; source: YpSource; ours: string; ourGives?: string; thumb: boolean; can: boolean; client?: YpClient | null; onChange?: (source: YpSource | undefined, now?: boolean) => void;
}) {
  // Open while nothing is written; it stays as the person left it, so it never folds under the words being typed.
  const [writing, setWriting] = useState(() => can && !whyFilled(source));
  const ratio = times(source.views, source.subscribers), base = evidence(source), same = source.same ?? [], helped = source.helped ?? [];
  const guess = (field: YpWhyField) => source.ai?.includes(field) ? <Guess /> : null;
  const write = (patch: YpWhy, now?: boolean) => onChange?.(editWhy(source, patch), now);
  const setSame = (rows: YpSource["same"]) => onChange?.({ ...source, same: rows?.length ? rows : undefined }, true);
  // A thumbnail is compared by the words on it, a title by the title.
  const original = thumb ? source.copy ?? "" : source.title ?? "";
  const marks = sharedMarks(source.structure ?? "", original, ours), taken = marks.ours.some(part => part.on);
  const sameList = same.length ? <ul className="yp-src-list">{same.map(row => <li key={row.videoId}>
    <a href={row.url} target="_blank" rel="noreferrer">{row.title ?? row.url}</a>
    {can ? <button type="button" className="yp-ib yp-xs" aria-label={`${row.title ?? row.url} 같은 구조에서 빼기`} onClick={() => setSame(same.filter(item => item.videoId !== row.videoId))}><X size={12} /></button> : null}
    <span className="yp-muted">{row.views === undefined ? "조회수를 읽지 못해 세지 않았어요" : `${viewsText(row.views)} · ${ratiosText(row)}${passed(row) ? "" : " · 기준 미달이라 세지 않았어요"}`}</span></li>)}</ul> : null;
  return <div className="yp-src"><Picture id={source.videoId} url={source.url} />
    <div className="yp-src-b">
      <div className="yp-src-h"><span title="이 문구의 구조를 가져온 영상">구조</span>
        {source.views !== undefined ? <span className={`yp-tag ${passed(source) ? "yp-ok" : "yp-warn"}`} title={`기준: 구독자의 ${REF_GATE.times}배 이상, 조회수 ${REF_GATE.minViews / 10_000}만 회 이상`}>{passed(source) ? "기준 통과" : ratio === null ? "구독자 수 비공개" : "기준 미달"}</span> : null}
        {base.thin ? <span className="yp-tag yp-warn">근거 부족 · 시험 후보</span> : null}
        <GivesTag value={source.gives} ours={ourGives} />{guess("gives")}
        {can ? <button type="button" className="yp-ib yp-xs" aria-label={`${name} 구조를 가져온 영상 빼기`} onClick={() => onChange?.(undefined, true)}><X size={12} /></button> : null}</div>
      <a href={source.url} target="_blank" rel="noreferrer">{source.title ? thumb ? source.title : <Marked parts={marks.original} /> : source.url}</a>
      {/* The reasons and counts stay one line until asked for: three candidates' worth of them filled the whole screen. */}
      <details className="yp-why-edit"><summary>{whyFilled(source) ? `왜 눌렸나${source.lead ? ` · ${LEAD_NAME[source.lead]}` : ""}` : can ? "왜 눌렸나 적기" : "근거 보기"}</summary><div className="yp-src-more">
      {source.views === undefined ? <span className="yp-muted">채널과 조회수를 읽지 못했어요. 뺐다가 다시 넣어 보세요.</span>
        : <><span className="yp-muted">{[source.channel, viewsText(source.views)].filter(Boolean).join(" · ")}</span><span className="yp-muted">{ratiosText(source)}</span></>}
      <span className="yp-muted">같은 구조로 기준을 통과한 영상 {base.count}편{base.thin ? ` · ${REF_GATE.need}편부터 근거로 봐요` : ""}</span>
      {thumb && !can && source.copy ? <span><b>원본 썸네일 글자</b> <Marked parts={marks.original} /></span> : null}
      {!writing && whyFilled(source) ? <dl className="yp-why">
        {source.lead ? <div><dt>왜 눌렸나 {guess("lead")}</dt><dd><b>{LEAD_NAME[source.lead]}</b>{helped.length ? <> · 보탠 이유 {helped.map(item => LEAD_NAME[item]).join(", ")} {source.ai?.includes("lead") === source.ai?.includes("helped") ? null : guess("helped")}</> : null}</dd></div> : null}
        {WHY_TEXT.map(([field, label]) => source[field] ? <div key={field}><dt>{label} {guess(field)}</dt><dd>{source[field]}</dd></div> : null)}</dl> : null}
      {can ? <details className="yp-why-edit" open={writing} onToggle={event => setWriting(event.currentTarget.open)}><summary>{whyFilled(source) ? "고치기" : "적기"}</summary><div>
        <div><GivesPick name={name} value={source.gives} ours={ourGives} onChange={gives => write({ gives }, true)} /></div>
        <div role="radiogroup" aria-label={`${name} 가장 큰 이유`}><span>가장 큰 이유 {guess("lead")}</span><span className="yp-chips">{LEADS.map(value => <button key={value} type="button" role="radio" aria-checked={source.lead === value} className={`yp-chip${source.lead === value ? " yp-on" : ""}`}
          onClick={() => write({ lead: source.lead === value ? undefined : value, ...(helped.includes(value) ? { helped: helped.filter(item => item !== value) } : {}) }, true)}>{LEAD_NAME[value]}</button>)}</span></div>
        <div role="group" aria-label={`${name} 보탠 이유`}><span>보탠 이유 (여러 개) {guess("helped")}</span><span className="yp-chips">{LEADS.filter(value => value !== source.lead).map((value: YpLead) => <button key={value} type="button" aria-pressed={helped.includes(value)} className={`yp-chip${helped.includes(value) ? " yp-on" : ""}`}
          onClick={() => write({ helped: helped.includes(value) ? helped.filter(item => item !== value) : [...helped, value] }, true)}>{LEAD_NAME[value]}</button>)}</span></div>
        {WHY_TEXT.map(([field, label, example]) => <label key={field}><span>{label} {guess(field)}</span><input className="yp-in yp-sm2" aria-label={`${name} ${label}`} maxLength={200} value={source[field] ?? ""} placeholder={example} onChange={event => write({ [field]: event.target.value })} /></label>)}
        {thumb ? <label><span>원본 썸네일 글자</span><input className="yp-in yp-sm2" aria-label={`${name} 원본 썸네일 글자`} maxLength={200} value={source.copy ?? ""} placeholder="예) 딱 5가지만 하세요" onChange={event => onChange?.({ ...source, copy: event.target.value })} /></label> : null}
        <div><span>같은 구조인 다른 영상 {same.length ? `${same.length}편` : ""}</span>{sameList}
          {same.length < SAME_MAX ? <AddVideo label={`${name} 같은 구조인 다른 영상 주소`} placeholder="같은 구조인 다른 영상의 유튜브 주소" taken={sourceVideos(source).map(row => row.videoId)} client={client}
            onAdd={({ url, videoId, title, channel, views, subscribers, median }) => setSame([...same, { url, videoId, title, channel, views, subscribers, median }])} /> : null}</div></div></details>
        : sameList ? <details className="yp-why-edit"><summary>같은 구조인 다른 영상 {same.length}편 보기</summary>{sameList}</details> : null}
      {taken ? <div className="yp-src-same"><span className="yp-muted">같은 색 = 가져온 부분</span>{thumb && can ? <span><b>원본</b> <Marked parts={marks.original} /></span> : null}<span><b>우리</b> <Marked parts={marks.ours} /></span></div> : null}
      </div></details>
    </div></div>;
}

/** 제목 금지 표현 (요청 2026-12-22): the 정본's lines, read once per screen; null while they are being read. */
export function useTitleRules(client: YpClient | null | undefined, on = true) {
  const [read, setRead] = useState<{ rules: TitleRule[]; document: YpTitleRules["document"] } | "failed" | null>(null);
  useEffect(() => {
    if (!client || !on) return;
    let active = true;
    client.titleRules().then(({ document, text }) => { if (active) setRead({ rules: parseTitleRules(text), document }); }, () => { if (active) setRead("failed"); });
    return () => { active = false; };
  }, [client, on]);
  return read;
}
type Rules = ReturnType<typeof useTitleRules>;
/** Which words of this title the 정본 tells us not to use. It never stops a save; for a thumbnail, which has no such list, it is only a pointer. */
export function TitleRuleNote({ rules, text, thumb = false }: { rules: Rules; text: string; thumb?: boolean }) {
  const hits = rules && rules !== "failed" ? titleHits(rules.rules, text) : [];
  return hits.length ? <ul className="yp-rule-hits" role="status">{hits.map(hit => <li key={hit.line + hit.word}>
    <span className={`yp-tag${thumb || hit.exception ? "" : " yp-warn"}`}>{thumb ? "참고" : hit.exception ? "예외 있는 규칙" : "금지 표현"}</span> <b>「{hit.word}」</b> <span className="yp-muted">{thumb ? "제목에서는 쓰지 않기로 한 표현이에요" : "정본"} · {hit.line}</span></li>)}</ul> : null;
}
/** The list itself, folded; when it could not be read the screen says so instead of looking clean. */
export function TitleRuleList({ rules }: { rules: Rules }) {
  if (rules === "failed" || (rules && !rules.rules.length)) return <p className="yp-hint" role="status">정본의 제목 금지 표현을 읽지 못해 지금은 알려 드리지 못해요. 새로고침해 보세요.</p>;
  return rules ? <details className="yp-why-edit"><summary>정본의 제목 금지 표현 {rules.rules.length}줄 보기</summary><ul className="yp-src-list">{rules.rules.map(rule => <li key={rule.line}>{rule.line}{rule.exception ? " (예외 있음)" : ""}{rule.checks.length ? "" : " (자동으로 찾지 못하는 줄이에요)"}</li>)}</ul>
    <p className="yp-hint">걸려도 저장과 컨펌은 그대로 돼요. {rules.document.id ? <Link href={`/knowledge/doc/${rules.document.id}`} target="_blank">{rules.document.title} 열기</Link> : rules.document.title}</p></details> : null;
}
