"use client";
import Link from "next/link";
import { Fragment, useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { stalledGroups, type OvRow, type StalledTag } from "@/lib/youtube-process/overview";
import { TRASH_KEEP_DAYS, type YpProject } from "@/lib/youtube-process/project";
import { errorMessage, type YpClient } from "./youtube-process-data";

const TAG: Record<StalledTag, string> = { old: "30일 넘음", dup: "같은 제목", test: "시험 같음" };

/**
 * 멈춘 일 정리 (대표 12-17 「실제 업무에 맞게, 관리하기 편하게」): instead of every stalled title as plain text above the list,
 * one line of counts; opened, the work by the person it waits on, oldest first, and the left-behind ones can be marked as tests
 * (out of the counts, back with 시험 포함) or put in the trash (restorable for 30 days) a few at a time.
 */
export function StalledWork({ rows, projects, who, clock, client, reload }: {
  rows: OvRow[]; projects: YpProject[]; who: (id: string | null) => string; clock: number; client: YpClient; reload: () => Promise<void> | void;
}) {
  const data = useMemo(() => stalledGroups(rows, clock), [rows, clock]);
  const [open, setOpen] = useState(false);
  const [only, setOnly] = useState<StalledTag | null>(null);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  if (!data.total) return null;
  const project = (id: string) => projects.find(item => item.id === id);
  const toggle = (id: string) => setPicked(current => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const run = async (label: string, act: (item: YpProject) => Promise<unknown>) => {
    setBusy(true); setAsking(false);
    const targets = [...picked].map(project).filter((item): item is YpProject => Boolean(item));
    const failed: string[] = [];
    for (const item of targets) await act(item).catch(reason => failed.push(`${item.title}: ${errorMessage(reason)}`));
    setPicked(new Set()); setBusy(false);
    setNote(`${targets.length - failed.length}개를 ${label}.${failed.length ? ` ${failed.length}개는 못 했어요 — ${failed.slice(0, 2).join(" / ")}` : ""}`);
    await reload();
  };
  const groups = data.groups.map(group => ({ ...group, items: only ? group.items.filter(line => line.tags.includes(only)) : group.items })).filter(group => group.items.length);

  return <section className="yp-st" aria-label="멈춘 일 정리">
    <div className="yp-st-head">
      <b>7일 넘게 멈춘 일 {data.total}개</b>
      <span className="yp-st-sum">{data.old ? <span>30일 넘음 {data.old}</span> : null}{data.dup ? <span>같은 제목 {data.dup}</span> : null}{data.test ? <span>시험 같음 {data.test}</span> : null}</span>
      <button type="button" className="yp-btn yp-sm" aria-expanded={open} onClick={() => setOpen(value => !value)}>{open ? "접기" : "정리하기"}<ChevronDown size={14} aria-hidden="true" className={open ? "yp-st-up" : ""} /></button>
    </div>
    {note ? <p className="yp-st-note" role="status">{note}</p> : null}
    {open ? <>
      <div className="yp-seg2 yp-sm" role="group" aria-label="골라 보기">
        {([null, "old", "dup", "test"] as (StalledTag | null)[]).map(tag => <button key={tag ?? "all"} type="button" className={only === tag ? "yp-on" : ""} aria-pressed={only === tag} onClick={() => setOnly(tag)}>
          {tag ? `${TAG[tag]} ${data[tag]}` : `전체 ${data.total}`}</button>)}
      </div>
      {groups.map(group => <div key={group.assigneeId ?? "none"} className="yp-st-group">
        <h3>{group.assigneeId ? who(group.assigneeId) : "담당 미정"} <span>{group.items.length}개</span></h3>
        <ul>{group.items.map(({ row, days, tags }) => { const own = Boolean(project(row.id));
          return <li key={row.id}>
            <input type="checkbox" checked={picked.has(row.id)} disabled={!own || busy} onChange={() => toggle(row.id)} aria-label={`${row.title} 고르기`} title={own ? undefined : "스레드 글은 스레드 화면에서 정리해요"} />
            <Link className="yp-st-title" href={row.href}>{row.title}</Link>
            <span className="yp-st-stage">{row.stage}</span>
            <span className="yp-st-days">{days}일째</span>
            <span className="yp-st-tags">{tags.map(tag => <span key={tag} data-t={tag}>{TAG[tag]}</span>)}</span>
          </li>; })}</ul>
      </div>)}
      {picked.size ? <div className="yp-st-bar" role="group" aria-label="고른 일 정리">
        <b>{picked.size}개 고름</b>
        {/* Separate keys: the confirm button must be a new element, so a double click on 「휴지통으로…」 cannot press 「옮기기」. */}
        {asking ? <Fragment key="ask">
          <span>휴지통으로 옮겨요. {TRASH_KEEP_DAYS}일 안에는 내 영상 › 휴지통에서 되살릴 수 있어요.</span>
          <button type="button" className="yp-btn yp-sm yp-danger" disabled={busy} onClick={() => void run("휴지통으로 옮겼어요", item => client.trash(item.id, item.version, "한눈에 보기 · 멈춘 일 정리"))}>옮기기</button>
          <button type="button" className="yp-btn yp-sm" onClick={() => setAsking(false)}>취소</button>
        </Fragment> : <Fragment key="menu">
          <button type="button" className="yp-btn yp-sm" disabled={busy} onClick={() => void run("시험으로 표시했어요 (「시험 포함」을 켜면 다시 보여요)", item => client.update(item.id, item.version, { isTest: true }))}>시험으로 표시</button>
          <button type="button" className="yp-btn yp-sm" disabled={busy} onClick={() => setAsking(true)}>휴지통으로…</button>
          <button type="button" className="yp-btn yp-sm yp-ghost" disabled={busy} onClick={() => setPicked(new Set())}>고른 것 풀기</button>
        </Fragment>}
      </div> : null}
    </> : null}
  </section>;
}
