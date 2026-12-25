"use client";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { ChevronDown, Clock, Folder } from "lucide-react";
import { flowOf, projectName, stepHref, YP_FLOW, YP_STAGE_INDEX, type YpProject } from "@/lib/youtube-process/project";

/** The one 'what to do now' control at the right of the progress line (지시서 4-1 표). */
export type YpAction =
  | { kind: "button"; label: string; onClick: () => void; reason?: string; busy?: boolean; /** Shown before the button. */ extra?: ReactNode; notice?: ReactNode }
  | { kind: "status"; status: string; secondary?: { label: string; onClick: () => void } }
  | { kind: "link"; label: string; href: string };

/** S0 진행 줄: project, its steps (past ones ✓; a 숏폼 has four) and the step on screen. The step's button is in StepFooter. */
export function YoutubeFlow({ project, view, action }: { project: YpProject; view: number; action: YpAction }) {
  const current = project.yp.stage === "done" ? YP_FLOW.length : YP_STAGE_INDEX[project.yp.stage];
  const [open, setOpen] = useState(false);
  const ad = project.yp.topic.purpose === "ad" && project.yp.topic.type === "short";
  const [productOpen,setProductOpen] = useState(false);
  const setup = project.yp.adSetup;
  const name = projectName(project);
  const flow = flowOf(project.yp.topic.type);
  const shown = flow.find(step => step.index === view) ?? flow[0];
  const card = project.yp.topic.type === "card";
  return <><div className="yp-flow">
    <Link className="yp-fl-proj" href={ad ? "/content/projects?platform=short" : card ? "/content/projects?platform=card" : "/content/projects"} title={ad ? "숏폼 필터로" : card ? "내 카드뉴스로" : "내 영상으로"}><Folder size={15} className="yp-i" aria-hidden="true" /><span>{name}</span></Link>
    {/* On a narrow window the steps scroll sideways: the one on screen is never the one cut off. */}
    <ol className="yp-fl-steps" aria-label="공정 흐름" ref={list => { const now = list?.querySelector("[aria-current]"); if (list && now) list.scrollLeft += Math.max(0, now.getBoundingClientRect().right - list.getBoundingClientRect().right); }}>
      {ad && <li><button type="button" className="yp-fs yp-done" aria-expanded={productOpen} onClick={()=>setProductOpen(!productOpen)}>✓ 상품</button></li>}
      {flow.map(({ index, name: step }, at) => {
        const state = index < current ? "yp-done" : index === current ? "yp-now" : "";
        const mark = <span className="yp-d" aria-hidden="true">{index < current ? "✓" : at + (ad ? 2 : 1)}</span>;
        const cls = `yp-fs ${state}${index === view ? " yp-view" : ""}`;
        return <li key={step}>{index <= current
            ? <Link className={cls} href={stepHref(index, project.id)} aria-current={index === view ? "step" : undefined}>{mark}{step}</Link>
            // 로건 QA 10/30: a step not reached did nothing when pressed — it opens the step, which says why it is closed.
            : ad ? <span className={`${cls} yp-lock`} aria-disabled="true" title="앞 단계를 끝내면 열려요">{mark}{step}</span> : <Link className={`${cls} yp-lock`} href={stepHref(index, project.id)} aria-current={index === view ? "step" : undefined} title="아직 열리지 않았어요 · 눌러서 언제 열리는지 봐요">{mark}{step}</Link>}</li>;
      })}
    </ol>
    <button type="button" className="yp-fl-m" aria-expanded={open} onClick={() => setOpen(value => !value)}>
      {shown.name} · 전체 {flow.length+(ad?1:0)}단계 중 {flow.indexOf(shown) + (ad?2:1)}번째 <ChevronDown size={16} aria-hidden="true" /><span className="yp-nm">단계 모두 보기</span>
    </button>
    {open ? <div className="yp-pop" role="menu">{ad && <button type="button" className="yp-pop-i" onClick={()=>{setProductOpen(!productOpen);setOpen(false);}}>1. 상품</button>}{flow.map(({ index, name: step }, at) => index <= current
      ? <Link key={step} role="menuitem" className={`yp-pop-i${index === view ? " yp-on" : ""}`} href={stepHref(index, project.id)} onClick={() => setOpen(false)}>{at+(ad?2:1)}. {step}<small>{index < current ? "✓ 끝남" : "지금"}</small></Link>
      : ad ? <span key={step} role="menuitem" aria-disabled="true" className="yp-pop-i yp-lock">{at+2}. {step}<small>앞 단계 완료 후</small></span> : <Link key={step} role="menuitem" className={`yp-pop-i yp-lock${index === view ? " yp-on" : ""}`} href={stepHref(index, project.id)} onClick={() => setOpen(false)}>{at+(ad?2:1)}. {step}<small>아직</small></Link>)}</div> : null}
    {action.kind === "status" ? <span className="yp-fl-status"><Clock size={15} className="yp-i" aria-hidden="true" />{action.status}</span> : null}
  </div>{ad && productOpen && <section className="yp-card yp-card-b yp-adbase" aria-label="상품 · 광고 근거"><p>{setup?.product || "상품 정보는 기존 광고 브리프에서 확인하세요."}</p>
    {setup && <><p>확인한 근거 · {setup.evidence}</p><p>행동 · {setup.goal}</p></>}{setup?.productSource ? <p><Link href={`/knowledge/doc/${setup.productSource.source.id}`}>사용한 상품 정본 · v{setup.productSource.source.version}</Link></p> : <p>직접 입력한 상품 정보로 만들어요.</p>}</section>}</>;
}
