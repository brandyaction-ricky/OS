"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, AtSign, ChartNoAxesCombined, Clapperboard, ExternalLink, Files, Instagram, Languages, Play, X, Youtube } from "lucide-react";
import { day, kst, late, workError, PLATFORMS, type Group, type Piece, type Platform } from "@/lib/youtube-process/publishing";

export const groupTitle = (g: Group) => g.name === "계정 미지정" ? PLATFORMS[g.platform] : g.name;
export const md = (date: string) => date ? Number(date.slice(5, 7)) + "/" + Number(date.slice(8, 10)) : "";
export const weekday = (date: string) => "일월화수목금토"[new Date(date + "T00:00:00Z").getUTCDay()];
export const labels = { met: "루틴 달성", missed: "목표 미달", pending: "진행 중", published: "게시 기록", empty: "기록 없음", unknown: "미확인", planned: "예정" };
const icons = { youtube: Youtube, instagram: Instagram, threads: AtSign, x: X, other: Files };
export function Mark({ platform }: { platform: Platform }) {
  const Icon = icons[platform];
  return <span className="yp-pulse-icon" data-platform={platform} title={PLATFORMS[platform]}><Icon size={17} aria-hidden="true" /><span className="yp-pulse-sr">{PLATFORMS[platform]}</span></span>;
}

function Cover({ item, demo }: { item: Piece; demo: boolean }) {
  const [failed, setFailed] = useState(false);
  if (item.image && !failed) {
    // The thumbnail is a public YouTube asset. It is neither signed nor requested for drafts.
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="yp-pulse-cover" src={item.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
  }
  const example = demo && item.state === "published";
  const economy = item.account.includes("경제");
  const language = item.account.includes("언어");
  const Icon = example && economy ? ChartNoAxesCombined : example && language ? Languages : item.platform === "youtube" ? (example ? Play : Clapperboard) : icons[item.platform];
  return <span className="yp-pulse-cover" aria-hidden="true" data-cover={example ? economy ? "econ" : language ? "lang" : item.platform : "plain"}>
    <Icon size={example ? 24 : 17} /><b>{example && economy ? "돈 공부" : example && language ? "말 공부" : item.format}</b>
  </span>;
}

export function Item({ item, now, demo, compact, onChannel }: { item: Piece; now: number; demo: boolean; compact?: boolean; onChannel?: (trigger: HTMLElement) => void }) {
  const publicPost = item.state === "published";
  const date = kst(publicPost ? item.at : item.due || item.at);
  const delayed = late(item, now);
  const status = workError(item) ? "작업 오류" : item.revision ? "수정 요청" : delayed ? (item.state === "scheduled" ? "예약 시각 지남" : "예정일 지남") :
    ({ published: "게시", planned: "예정", scheduled: "예약", review: "검토", blocked: "막힘", unverified: "미확인", held: "보류", work: "작업 중", ai: "AI 작업" })[item.state];
  const state = workError(item) ? "blocked" : delayed ? "late" : item.revision ? "review" : item.state;
  const step = /^(\d+)\/(\d+) · /.exec(item.stage);
  return <li className="yp-pulse-piece" data-state={state}>
    {item.url && publicPost ? <a href={item.url} target="_blank" rel="noopener noreferrer" aria-label={item.title + " 원문 열기"} tabIndex={-1}><Cover item={item} demo={demo} /></a> : <Cover item={item} demo={demo} />}
    <div>
      <div className="yp-pulse-meta">{compact ? <span>{item.format}</span> : <>
        <Mark platform={item.platform} />
        {onChannel ? <button type="button" className="yp-pulse-author" aria-label={item.account + " 상세 보기"} onClick={e => onChannel(e.currentTarget)}>{item.account}</button> : item.account}
        <span>· {item.format}</span></>}
        {date && <time>{compact && !publicPost && (item.due ? "예정 " : "수정 ")}{(compact || date.slice(0, 10) !== day(now) || !date.slice(11)) && md(date)} {date.slice(11)}</time>}</div>
      {item.url ? <a className="yp-pulse-title" href={item.url} target="_blank" rel="noopener noreferrer">{item.title} <ExternalLink size={13} /></a>
        : item.href ? <Link className="yp-pulse-title" href={item.href}>{item.title} <ArrowUpRight size={14} /></Link> : <strong>{item.title}</strong>}
      <div className="yp-pulse-detail"><b>{status}</b>
        <span>{publicPost ? item.source : item.stage}{item.author ? " · " + item.author : ""}</span>
        {item.url && item.href && <Link href={item.href}>작업 열기</Link>}
      </div>
      {step && Number(step[2]) <= 12 && <div className="yp-pulse-step" aria-hidden="true">
        {Array.from({ length: Number(step[2]) }, (_, i) => <i key={i} data-done={i < Number(step[1])} />)}
      </div>}
    </div>
  </li>;
}
