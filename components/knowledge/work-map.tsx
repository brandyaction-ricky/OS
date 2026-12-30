"use client";
import type { CSSProperties } from "react";
import Link from "next/link";
import { UserCheck } from "lucide-react";
import { Empty } from "./ui";
import type { CanonListDocument } from "@/lib/knowledge/canon-list";
import { ISSUE_LABELS } from "@/lib/knowledge/registry";
import { WORK_MAPS, workMapSteps, type WorkMapTable } from "@/lib/knowledge/work-map";

type Row = WorkMapTable["rows"][number];

/** 작업 지도 (대표 2026-12-30): pick the job and channel, press a step, and see the canon that step opens. */
export function WorkMap({ maps, documents, params, query }: { maps: WorkMapTable[]; documents: Map<string, CanonListDocument>; params: URLSearchParams; query: (patch: Record<string, string>) => void }) {
  const work = WORK_MAPS.find(item => item.key === params.get("work")) ?? WORK_MAPS[0];
  const channels: readonly string[] = work.channels, channel = channels.find(name => name === params.get("channel")) ?? channels[0] ?? "";
  const map = maps.find(item => item.key === work.key), steps = workMapSteps(map?.rows ?? [], channel);
  const open = Math.min(Math.max(Number(params.get("step")) || 1, 1), steps.length || 1) - 1;
  const docs = (rows: Row[]) => <ul>{rows.map((row, i) => { const doc = documents.get(row.id); return <li key={`${row.id}-${i}`}>
    <span><Link href={`/knowledge/${doc ? "canon" : "doc"}/${row.id}`}>{doc?.title ?? row.label}</Link>{row.issue && <span className="kw-review-badge kw-tone-warn">{ISSUE_LABELS[row.issue as keyof typeof ISSUE_LABELS] ?? row.issue}</span>}</span>
    <small>{row.where}</small></li>; })}</ul>;
  return <div className="kw-map">
    <div className="kw-map-picks">
      <div role="group" aria-label="작업">{WORK_MAPS.map(item => <button key={item.key} aria-pressed={item.key === work.key} onClick={() => query({ work: item.key, step: "" })}>{item.label}</button>)}</div>
      {channels.length > 0 && <div role="group" aria-label="채널">{channels.map(name => <button key={name} aria-pressed={name === channel} onClick={() => query({ channel: name })}>{name}</button>)}</div>}
    </div>
    {Boolean(map?.unread) && <p className="kw-conflict">단계표에서 읽지 못한 줄이 {map!.unread}개 있어요. <Link href={`/knowledge/canon/${work.source}`}>{work.sourceTitle}</Link>의 표에서 채널 이름, 문서 링크, 「언제」 칸을 확인해 주세요.</p>}
    {!steps.length ? <Empty>「{work.sourceTitle}」에 정본으로 승인된 단계표가 없어요. 승인되면 여기에 바로 나와요.</Empty> :
      <ol className="kw-map-steps" style={{ "--kw-steps": steps.length } as CSSProperties}>{steps.map((step, i) => <li key={step.name}>
        <div className="kw-map-step">
          <button aria-expanded={i === open} aria-controls={i === open ? "kw-map-panel" : undefined} onClick={() => query({ step: String(i + 1) })}><b>{i + 1}</b><span>{step.name}</span>{step.varies && <em>채널마다 다름</em>}</button>
          {step.confirm.map(row => <p key={row.where}><UserCheck size={14} aria-hidden/><span><strong>{row.where.split(" — ")[0]}</strong>{row.where.includes(" — ") && ` ${row.where.split(" — ").slice(1).join(" — ")}`}</span></p>)}
        </div>
        {i === open && <section id="kw-map-panel" className="kw-map-panel" aria-label={`${step.name}에서 여는 정본`}>
          <h2>{step.name}</h2>
          <h3>반드시 여는 정본<span>{step.must.length}</span></h3>{docs(step.must)}
          {step.maybe.length > 0 && <><h3>필요할 때 여는 정본<span>{step.maybe.length}</span></h3>{docs(step.maybe)}</>}
        </section>}
      </li>)}</ol>}
  </div>;
}
