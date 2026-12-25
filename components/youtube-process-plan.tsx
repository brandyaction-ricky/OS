"use client";
import Link from "next/link";
import { AdOptional } from "./ad-optional";
import "./ad-production.css";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Check, Info, X } from "lucide-react";
import {
  channelMovable, emptyGates, parseYoutubeRef, projectHref, projectName, sameRef, recentProjects, similarProjects, stageLabel, stepHref, stepName, topicEditable, topicFieldEditable, topicKeywords, topicLines, topicMissing, refsMissing, roleMissing, roleMovable,
  YP_FLOW, YP_KIND_LABEL, YP_KIND_SHORT, YP_STAGE_INDEX, type YpKind, type YpProject, type YpRef, type YpRole,
} from "@/lib/youtube-process/project";
import { directionOpen, hasDirection, type YpDirection } from "@/lib/youtube-process/direction";
import { PURPOSE_LINE, purposeName } from "@/lib/youtube-process/stages";
import { apiRequest } from "@/lib/api-client";
import { useSession } from "./session-provider";
import { errorMessage, isConflict, youtubeProcessClient, type YpClient, type YpMember, type YpTopicInput } from "./youtube-process-data";
import { YoutubeFlow, type YpAction } from "./youtube-process-flow";
import { AskApprover, askedName, CancelAsk, GateNotes, ReopenButton, StepFooter, useLeaveGuard } from "./youtube-process-frame";
import { DirectionFields } from "./youtube-process-direction";
import { ConfirmActions } from "./youtube-process-confirm";
import { useYoutubeCanConfirm } from "./use-youtube-confirm";
import { canReopen, editedSinceDecision, GATE_FIELDS, gateName, reopenWhy } from "@/lib/youtube-process/confirm";
import { YoutubeDraftScreen } from "./youtube-process-draft";
import { YoutubeOutlineScreen } from "./youtube-process-outline";
import { ShortTopicResearch } from "./youtube-process-short-script";
import { TopicFormulas, TopicRefSearch } from "./youtube-process-topic-research";
import { RefPlay, useRefFacts, videoIdOf } from "./youtube-process-refs";
import { noteWithPick } from "@/lib/youtube-process/topic-research";
import { channelFormats, channelOf, formatOfKind } from "@/lib/youtube-process/channel-style";
import { useImageProductCatalog } from "./use-image-product-catalog";
import { useChannelCards } from "./youtube-channel-styles";

const LAST_KEY = "brandy-yp-last-project";
const VIEWS = ["topic", "draft", "outline"] as const;
type Form = { title: string; kind: YpKind | null; target: string; direction: YpDirection; note: string; refs: YpRef[]; refsWhy: string; purpose: "ad" | null; channel: string | null; role: YpRole | null; assigneeId: string | null };
const formOf = (project: YpProject): Form => ({ title: project.title, kind: project.yp.topic.type, target: project.yp.topic.target, direction: project.yp.topic.direction ?? {}, note: project.yp.topic.note, refs: project.yp.topic.refs, refsWhy: project.yp.topic.refsWhy ?? "",
  purpose: project.yp.topic.purpose ?? null, channel: project.yp.topic.channel ?? null, role: project.yp.topic.role ?? null, assigneeId: project.assigneeId });
const hhmm = (date: Date) => `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
const md = (iso?: string) => { if (!iso) return ""; const date = new Date(iso); return `${date.getMonth() + 1}/${date.getDate()} ${hhmm(date)}`; };
const daysSince = (iso?: string) => iso ? Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)) : 0;

// 로건 QA 10/30: a warning that appears while typing sits on the heading line (one line, cut short) so the fields below never move.
function Field({ n, title, question, need, rev, warn, children }: { n: number; title: string; question?: string; need: boolean; rev?: boolean; warn?: { text: string; node: ReactNode }; children: ReactNode }) {
  return <section className="yp-fsec">
    <div className="yp-fsec-h"><span className="yp-n">{n}</span><b>{title}</b><span className={need ? "yp-need" : "yp-opt"}>{need ? "필수" : "선택"}</span>{warn ? <span className="yp-gwarn" role="status" title={warn.text}>{warn.node}</span> : question ? <span className="yp-gq">{question}</span> : null}{rev ? <span className="yp-revtag">대표가 짚은 칸</span> : null}</div>
    <div className="yp-fsec-b">{children}</div>
  </section>;
}

/** 기획 (S2 주제 · S3 기획안 · S4 구성안): ?view= picks the screen. */
export function YoutubePlanScreen({ header }: { header: ReactNode }) {
  const view = useSearchParams().get("view");
  if (view === "draft") return <YoutubeDraftScreen header={header} />;
  if (view === "outline") return <YoutubeOutlineScreen header={header} />;
  return <YoutubeTopicScreen header={header} />;
}

/** S2 주제. */
function YoutubeTopicScreen({ header }: { header: ReactNode }) {
  const router = useRouter();
  const params = useSearchParams();
  const projectParam = params.get("project");
  const { accessToken, demo, profile } = useSession();
  const canConfirm = useYoutubeCanConfirm(true, accessToken, demo, profile?.role === "admin");
  const client = useMemo(() => youtubeProcessClient(accessToken, demo), [accessToken, demo]);
  const [project, setProjectState] = useState<YpProject | null>(null);
  // The newest project the server returned: saves start from it, and an older answer arriving late (a 숏폼 참고 영상 · 공식 save that
  // touched the project, a blur save finishing after 주제 확정) never sets the screen back (2026-10-28 review).
  const latest = useRef<YpProject | null>(null);
  const setProject = useCallback((next: YpProject) => {
    if (latest.current?.id === next.id && next.version < latest.current.version) return;
    latest.current = next; setProjectState(next);
  }, []);
  const [projects, setProjects] = useState<YpProject[]>([]);
  const [members, setMembers] = useState<YpMember[]>([]);
  const [form, setForm] = useState<Form>({ title: "", kind: null, target: "", direction: {}, note: "", refs: [], refsWhy: "", purpose: null, channel: null, role: null, assigneeId: null });
  const channels = useChannelCards();
  const catalog = useImageProductCatalog(false, undefined, form.kind === "card");
  const audiences = [...new Map((catalog.result?.items ?? []).filter(row => row.audience.trim() && row.audience.length <= 300)
    .map(row => [row.audience, row])).values()];
  const [dirty, setDirty] = useState(false);
  const [savedAt, setSavedAt] = useState("");
  // 로건 피드백 10/26-1: a failed save left the old 「저장됨」 stamp, so it read as saved.
  const [unsaved, setUnsaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [thinWarned, setThinWarned] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [created, setCreated] = useState<YpProject[]>([]);
  const [refUrl, setRefUrl] = useState("");
  const refFacts = useRefFacts(client, form.kind === "short" ? [] : form.refs);   // which of them play on YouTube only
  const [refError, setRefError] = useState("");
  const [reuseQuery, setReuseQuery] = useState("");
  const [reuseLimit, setReuseLimit] = useState(5);
  const [whole, setWhole] = useState(false);
  // A 숏폼 already started asks only what it is for; its 유형 opens when asked.
  const [kindOpen, setKindOpen] = useState(false);
  // A new video waits too: words typed before the page is ready to keep them were lost (2026-12-22).
  const [loading, setLoading] = useState(true);
  const [replyOpen, setReplyOpen] = useState(false);
  const [replyText, setReplyText] = useState("");
  // 숏폼 (owner direction 2026-10-28): the topic is fixed after the references and their formulas — 주제 확정 waits for both.
  const [research, setResearch] = useState({ refs: false, formula: "" });
  const saving = useRef<Promise<YpProject | null> | null>(null);
  const savingKey = useRef("");
  // The project on screen, so the URL change after a first save does not reload it over newer typing.
  const loadedId = useRef<string | null>(null);
  // Bumped on every edit; a save clears 'unsaved' only if nothing changed while it ran. savedRev is the edit the last good save carried.
  const editRev = useRef(0);
  const savedRev = useRef(0);
  const timer = useRef<number | null>(null);

  // A plan screen opened without a project goes to the last one opened, or to the project list (4-0).
  useEffect(() => {
    if (projectParam) return;
    let last = "";
    try { last = localStorage.getItem(LAST_KEY) ?? ""; } catch { /* the list is the fallback */ }
    router.replace(last ? stepHref(0, last) : "/content/projects");
  }, [projectParam, router]);

  const load = useCallback(async (force = false) => {
    if (!client || !projectParam) return;
    setError(""); setConflict(false);
    if (projectParam === "new") setLoading(false);
    const [list, people] = await Promise.all([client.list(), client.members().catch(() => [] as YpMember[])]);
    setProjects(list); setMembers(people);
    if (projectParam === "new") {
      // 주제 찾기 › [이 영상으로 새 프로젝트] opens here with the found video as the first reference; a 틈새 hands over all its videos.
      const titles = params.getAll("refTitle");
      const handed = params.getAll("ref").flatMap((url, index) => { const found = parseYoutubeRef(url); return found ? [{ ...found, title: titles[index]?.slice(0, 200) || undefined }] : []; });
      // 틈새 › [기획으로 넘기기] also hands over its name as the 주제 and the title formula as the first 전달 사항;
      // 아카이브 주제 후보 › [롱폼으로 시작] also its 독자 as the 정밀 타겟 and the channel it was picked for.
      setForm(current => ({ ...current, title: current.title || params.get("title")?.slice(0, 120) || "", target: current.target || params.get("target")?.replace(/\n/g, " ").slice(0, 300) || "",
        note: current.note || params.get("note")?.slice(0, 2000) || "", channel: current.channel ?? params.get("channel"), assigneeId: current.assigneeId ?? profile?.id ?? null, refs: [...handed.filter(ref => !current.refs.some(row => row.url === ref.url)), ...current.refs] })); return;
    }
    if (!force && loadedId.current === projectParam) return;
    const found = await client.get(projectParam);
    loadedId.current = found.id;
    setProject(found); setForm(formOf(found)); setDirty(false); setLoading(false); savedRev.current = editRev.current;
    try { localStorage.setItem(LAST_KEY, found.id); } catch { /* convenience only */ }
  }, [client, projectParam, profile?.id, params, setProject]);
  useEffect(() => { load().catch(reason => { setError(errorMessage(reason)); setLoading(false); }); }, [load]);

  const editable = project ? topicEditable(project) : projectParam === "new";
  const typing = editable || Boolean(project && directionOpen(project).length);
  useLeaveGuard(dirty && typing);
  // An older 기획안 has its own 약속 until somebody writes one here (영상 방향): it shows as the text to start from, never empty.
  const [opening, setOpening] = useState("");
  const older = client && project && hasDirection(project.yp.topic) && !project.yp.topic.direction?.promise && (project.yp.stage !== "topic" || project.yp.gates.topic.round > 0) ? project.id : null;
  useEffect(() => {
    if (!client || !older) return;
    let active = true;
    client.bundle(older).then(found => { if (active) setOpening(found.stages.plan.data.opening); }, () => undefined);
    return () => { active = false; };
  }, [client, older]);
  const viewParam = params.get("view");
  const current = project ? (project.yp.stage === "done" ? YP_FLOW.length : YP_STAGE_INDEX[project.yp.stage]) : 0;
  const view = Math.max(0, VIEWS.indexOf((viewParam ?? "topic") as typeof VIEWS[number]));

  // Typing saves itself after a short pause (로건 QA 10/30: the 저장 time stopped at 11:09 while the 정밀 타겟 kept changing). A new
  // video is made by the first save, so it still waits for the cursor to leave the box.
  const edit = (patch: Partial<Form>) => {
    editRev.current += 1; const next = { ...form, ...patch };
    setForm(next); setDirty(true); setError("");
    if (timer.current) window.clearTimeout(timer.current);
    if (project) timer.current = window.setTimeout(() => void save(next), 1500);
  };
  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);

  const save = useCallback(async (next: Form = form): Promise<YpProject | null> => {
    if (!client) return null;
    const input: YpTopicInput = { title: next.title, kind: next.kind, target: next.target, note: next.note, refs: next.refs, refsWhy: next.refsWhy, purpose: next.kind === "short" ? next.purpose : null, channel: next.channel, role: next.kind === "live" || next.kind === "anim" ? next.role : null, ...(hasDirection({ type: next.kind }) ? { direction: next.direction } : {}), assigneeId: next.assigneeId };
    const key = JSON.stringify(input);
    if (timer.current) { window.clearTimeout(timer.current); timer.current = null; }
    // One save at a time: a click during a save of the same content uses its result; newer content (a second reference added
    // meanwhile) waits and saves on top of it with its version — it used to go out with the old one and read as an error (로건 피드백 A-2).
    let base = latest.current?.id === project?.id ? latest.current : project;
    while (saving.current) {
      if (savingKey.current === key) return saving.current;
      base = (await saving.current) ?? base;
    }
    const rev = editRev.current;
    const run = (async () => {
      try {
        // 채널 옮기기 (대표 2026-12-14): past 주제 the channel still moves on its own, next to the PD.
        const moved = (next.channel ?? null) !== (base?.yp.topic.channel ?? null);
        const parts = base && !topicEditable(base) ? directionOpen(base).filter(part => next.direction[part] !== undefined && next.direction[part]!.trim() !== (base!.yp.topic.direction?.[part] ?? "")) : [];
        const saved = base ? await client.update(base.id, base.version, topicEditable(base) ? input : { assigneeId: next.assigneeId, ...(moved ? { channel: next.channel } : {}), ...(roleMovable(base) && (next.role ?? null) !== (base.yp.topic.role ?? null) ? { role: next.role } : {}), ...(parts.length ? { direction: Object.fromEntries(parts.map(part => [part, next.direction[part]])) } : {}) }) : await client.create(input);
        setProject(saved); setSavedAt(hhmm(new Date())); setUnsaved(false); savedRev.current = Math.max(savedRev.current, rev);
        if (editRev.current === rev) setDirty(false);
        if (!base) {
          loadedId.current = saved.id;
          try { localStorage.setItem(LAST_KEY, saved.id); } catch { /* convenience only */ }
          router.replace(stepHref(0, saved.id));
        }
        return saved;
      } catch (reason) {
        setUnsaved(true);
        if (isConflict(reason)) setConflict(true); else setError(errorMessage(reason));
        return null;
      } finally { saving.current = null; }
    })();
    saving.current = run; savingKey.current = key;
    return run;
  }, [client, form, project, router, setProject]);

  // 로건 QA 10/30: a few letters typed and left must not leave an empty video behind. A new 롱폼 is made once its three 필수 칸 are
  // filled (or by 임시 저장 · 참고 영상 추가 · 컨펌); a 숏폼 once it has a 주제 and 숏폼 is chosen, because its 참고 영상 need the video.
  const ready = (next: Form) => Boolean(project) || !topicMissing(next.title, { type: next.kind, target: next.target }) || (next.kind === "short" && topicLines(next.title).length > 0);
  const saveIfDirty = () => { if (dirty && typing && ready(form)) void save(); };
  const open = (key: "title" | "kind" | "target" | "refs" | "refsWhy" | "note" | "purpose" | "channel" | "role") => project
    ? topicFieldEditable(project, key) || (key === "channel" && channelMovable(project, profile?.id, profile?.role === "admin")) || (key === "role" && roleMovable(project)) : projectParam === "new";
  const editAndSave = (patch: Partial<Form>, make = false) => { editRev.current += 1; const next = { ...form, ...patch }; setForm(next); setDirty(true); if (make || ready(next)) void save(next); };

  const askTo = useRef<string | undefined>(undefined);
  async function gate(action: "confirm" | "request" | "cancel", reply?: string, to?: string) {
    if (!client) return;
    if (to) askTo.current = to;
    setBusy(true); setError(""); setCreated([]);
    try {
      // A save still running may carry older text than the screen (로건 QA 10/30: 「정밀 타겟을 써 주세요」 with the box filled):
      // wait for it, then save whatever was typed after it, and only then confirm.
      const running = saving.current ? await saving.current : null;
      const base = !project || editRev.current !== savedRev.current ? await save() : running ?? (latest.current?.id === project.id ? latest.current : project);
      if (!base) return;
      // S11-5: after 수정 요청, re-requesting without changing anything needs a one-line reason.
      if (action === "request" && !reply && base.yp.gates.topic.state === "changes" && !editedSinceDecision(base, "topic")) { setReplyOpen(true); return; }
      const result = await client.topicGate(base.id, action, base.version, reply, action === "request" ? askTo.current : undefined);
      setReplyOpen(false); setReplyText("");
      setProject(result.project); setForm(formOf(result.project)); setDirty(false); setCreated(result.created);
      if (result.created.length) setProjects(list => [...result.created, ...list]);
      // 로건 QA 10/30: a 컨펌 now opens the next step (the note about extra videos made from more lines keeps the PD here).
      else if (action === "confirm" && result.project.yp.stage !== base.yp.stage) router.push(projectHref(result.project));
    } catch (reason) {
      if (isConflict(reason)) setConflict(true); else setError(errorMessage(reason));
    } finally { setBusy(false); }
  }

  if (!projectParam) return <>{header}<p className="yp-hint" role="status">영상을 여는 중이에요…</p></>;
  const shell = project ?? { id: "new", version: 0, title: form.title, assigneeId: form.assigneeId, ownerId: "", updatedAt: "", yp: { v: 1 as const, stage: "topic" as const, topic: { type: form.kind, target: form.target, note: form.note, refs: form.refs, refsWhy: form.refsWhy }, gates: emptyGates(), contentUpdatedAt: "" } };
  const topicGate = shell.yp.gates.topic;
  const rev = (field: string) => topicGate.state === "changes" && (topicGate.fields ?? []).includes(field);
  const lines = topicLines(form.title);
  // 컨펌이 끝난 주제는 읽기만 하니 한 장으로 줄여 보여 준다; [모든 칸 보기] opens the fields that may still change.
  const settled = Boolean(project) && !editable && topicGate.state === "ok" && !whole;
  const short = form.kind === "short";
  const quickAd = short && form.purpose === "ad" && Boolean(project?.yp.adSetup?.productSource);
  const channel = channelOf(channels, form.channel);
  const confirmLabel = gateName("topic", form.kind);
  // 롱폼 must have 4 레퍼런스 영상 + 선정 이유 (직원 요청 2026-12-14, refsMissing); a 카드뉴스 may still go on without one after one warning
  // (로건 수정 요청 eaf19dee).
  const longform = form.kind === "live" || form.kind === "anim";
  const thin = form.kind === "card" && !form.refs.length;
  const thinAsked = thin && thinWarned;
  const topicReason = topicMissing(form.title, { type: form.kind, target: form.target }) || roleMissing({ type: form.kind, role: form.role }) || refsMissing({ type: form.kind, refs: form.refs, refsWhy: form.refsWhy }) || (!short ? "" : !research.refs ? (quickAd ? "AI로 광고 방향을 추천받아 주세요" : "참고 영상을 찾아 주세요") : !research.formula ? (quickAd ? "추천 방향 하나를 선택해 주세요" : "공식을 고르고 주제를 정해 주세요") : "");
  const action: YpAction = view !== current && current < YP_FLOW.length
    ? { kind: "link", label: `이어서 하기 · ${stepName(current, shell.yp.topic.type)}`, href: stepHref(current, shell.id) }
    : { kind: "button", label: thinAsked ? "비워 두고 컨펌하기" : `${confirmLabel}하고 다음으로${lines.length > 1 ? ` (${lines.length}개)` : ""}`, busy, reason: topicReason,
      onClick: () => { if (thin && !thinAsked) setThinWarned(true); else void gate("confirm"); },
      extra: <>{thinAsked ? <span className="yp-warn-t" role="alert">참고 영상·공식이 비어 있어요. 그래도 컨펌하려면 한 번 더 눌러요.</span> : null}
        {client && topicGate.state !== "wait" ? <AskApprover client={client} members={members} disabled={busy || Boolean(topicReason)} onSend={to => void gate("request", undefined, to)} /> : null}</> };
  const others = projects.filter(row => row.id !== shell.id);
  // 로건 QA 10/30: a longform's list held 숏폼 and 복사본 — only the same kind of video, without copies, newest first.
  const family = (kind: YpKind | null | undefined) => kind === "short" || kind === "card" ? kind : "long";
  const reusableMatches = others.filter(row => family(row.yp.topic.type) === family(form.kind) && !projectName(row).includes("(복사본)")
    && projectName(row).toLocaleLowerCase().includes(reuseQuery.trim().toLocaleLowerCase()));
  const reusable = recentProjects(reusableMatches, reuseLimit);
  const importTopic = (source: YpProject) => {
    if (!editable || busy) return;
    if ((form.title.trim() || dirty) && !window.confirm("지금 입력한 주제·타겟·메모·참고 자료를 가져온 내용으로 바꿀까요? 원본 문서는 바뀌지 않습니다.")) return;
    editAndSave({ title: source.title, target: source.yp.topic.target, note: source.yp.topic.note, refs: source.yp.topic.refs.map(ref => ({ ...ref })), kind: form.kind ?? source.yp.topic.type });
  };
  // 영상 QA 7/7: only the same channel's videos (a 베마이 topic pointed at 브랜디액션 ones).
  const similar = editable ? similarProjects(form.title, others.filter(row => (row.yp.topic.channel ?? null) === (form.channel ?? null)), shell.id) : [];

  return <>
    {loading ? null : <YoutubeFlow project={shell} view={view} action={action} />}
    <header className="page-header"><div className="page-title-group"><h1 className="page-title" data-ui="page-title">주제</h1>
      <p>{topicGate.state === "wait" ? "대표 컨펌을 기다리고 있어요. 직접 컨펌해도 돼요." : topicGate.state === "changes" ? "대표 수정 요청을 반영하고 다시 컨펌해요." : topicGate.state === "ok" ? "" : short ? "참고 영상을 찾고, 그 공식으로 주제를 정해요." : "필수 칸을 채우고 컨펌해요."}</p></div>
      <div className="header-actions yp-stool">{unsaved ? <span className="yp-stamp yp-unsaved" role="alert">저장 안 됨 · 아래 안내를 봐 주세요</span> : savedAt ? <span className="yp-stamp"><i />저장됨 {savedAt}</span> : !project && dirty ? <span className="yp-stamp">필수 칸을 채우면 저장돼요</span> : null}{editable ? <button type="button" className="yp-btn yp-sm" disabled={!dirty} onClick={() => void save()}>임시 저장</button> : null}</div></header>
    {loading ? <p className="yp-hint" role="status">영상을 불러오는 중이에요…</p> : <>
      {conflict ? <div className="yp-note yp-warn" role="alert"><div>다른 사람이 먼저 고쳤어요. <button type="button" className="yp-btn yp-sm" onClick={() => void load(true)}>새로 불러오기</button> (지금 쓴 내용은 사라져요)</div></div> : null}
      {error ? <div className="yp-note yp-warn" role="alert"><div>{error}</div></div> : null}
      {created.length ? <div className="yp-note" role="status"><Info size={16} className="yp-i" aria-hidden="true" /><div>영상 {created.length}개를 더 만들어 함께 컨펌했어요: {created.map((row, index) => <span key={row.id}>{index ? ", " : ""}<Link href={stepHref(0, row.id)}>{projectName(row)}</Link></span>)}</div></div> : null}
      {view === 0 ? <div onBlur={saveIfDirty}>
        {topicGate.state === "wait" ? <div className="yp-cwait" role="status"><div className="yp-cwait-h"><b>주제 컨펌 대기</b><span className="yp-hint">{md(topicGate.requestedAt)} {askedName(members, topicGate.requestedTo)}요청{daysSince(topicGate.requestedAt) ? ` · ${daysSince(topicGate.requestedAt)}일째` : ""}</span></div>
          {(topicGate as { pdReply?: string }).pdReply ? <p className="yp-reply-note"><b>PD 답글</b> · 고친 칸 없이 다시 요청: “{(topicGate as { pdReply?: string }).pdReply}”</p> : null}
          {canConfirm && client && project ? <ConfirmActions project={project} gate="topic" client={client} onDone={next => { setProject(next); setForm(formOf(next)); }} />
            : <p className="yp-hint">기다리지 않고 아래 [{confirmLabel}하고 다음으로]를 눌러 직접 컨펌해도 돼요.{client && project ? <> <CancelAsk project={project} gate="topic" client={client}
              onDone={next => { setProject(next); setForm(formOf(next)); }} onError={reason => isConflict(reason) ? setConflict(true) : setError(errorMessage(reason))} /></> : null}</p>}</div> : null}
        {topicGate.state === "changes" ? <div className="yp-note yp-warn" role="status"><div><b>대표 수정 요청</b> · {md(topicGate.decidedAt)} — “{topicGate.memo}”<br />{topicGate.fields?.length ? `특히 볼 칸: ${topicGate.fields.map(field => GATE_FIELDS.topic[field] ?? field).join(", ")} · ` : ""}모든 칸을 고칠 수 있어요</div></div> : null}
        {topicGate.state === "hold" ? <div className="yp-note yp-warn" role="status"><div><b>대표 보류</b> · {md(topicGate.decidedAt)} — 사유: {topicGate.reason}. 손본 뒤 컨펌할 수 있어요.</div></div> : null}
        {project && client && topicGate.state === "ok" ? <div className="yp-note yp-ok" role="status"><Check size={16} className="yp-i" aria-hidden="true" /><div><b>{confirmLabel} OK · {topicGate.self ? "PD 컨펌" : "대표"}</b>
          {canReopen(project, "topic") ? <> <ReopenButton project={project} gate="topic" client={client} onDone={next => { setProject(next); setForm(formOf(next)); }} onError={reason => isConflict(reason) ? setConflict(true) : setError(errorMessage(reason))} /></>
            : reopenWhy(project, "topic") ? <span className="yp-okwhy">{reopenWhy(project, "topic")}</span> : null}</div></div> : null}
        {project ? <GateNotes project={project} gate="topic" /> : null}
        {replyOpen ? <form className="yp-card yp-confirm-form" onSubmit={event => { event.preventDefault(); if (replyText.trim()) void gate("request", replyText.trim()); }}>
          <label>고친 칸 없이 다시 요청하는 이유 (대표에게 보여요)<input className="yp-in" id="yp-topic-reply" maxLength={200} value={replyText} onChange={event => setReplyText(event.target.value)} /></label>
          <div><button type="submit" className="yp-btn yp-pri" disabled={busy || !replyText.trim()}>이유와 함께 다시 요청</button> <button type="button" className="yp-btn" onClick={() => setReplyOpen(false)}>취소</button></div>
        </form> : null}
        {quickAd && <div className="ad-stage-intro"><span className="ad-auto-label">상품 정보 불러옴</span><h2>광고 방향만 골라 주세요</h2><p>{project?.yp.adSetup?.product} · {project?.yp.adSetup?.goal}</p><p>AI가 주제와 구성 방식을 함께 제안해요. 선택한 방향으로 대본을 이어서 만듭니다.</p></div>}
        <AdOptional enabled={quickAd} title="주제 · 타겟 · 담당자 직접 수정" open={Boolean(rev("topic.title") || rev("topic.target"))}>
        <div className="yp-savebar yp-topic-owner">
          <label>담당 PD <select className="yp-pdsel" id="yp-topic-pd" value={form.assigneeId ?? ""} onChange={event => editAndSave({ assigneeId: event.target.value || null })}>
            <option value="">정하지 않음</option>{members.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}</select></label>
          {/* 다채널 1단계 (2026-11-07): with two or more 채널 카드 the video picks its channel, next to its PD. */}
          {channels.length > 1 ? <label>채널 <select className="yp-pdsel" id="yp-topic-channel" value={channel?.id ?? ""} disabled={!open("channel")} onChange={event => editAndSave({ channel: event.target.value })}>
            {channels.map((item, index) => <option key={item.id} value={item.id}>{item.name}{index === 0 ? " (기본)" : ""}</option>)}</select></label> : null}
          {project && client ? <TopicDates client={client} id={project.id} /> : null}
        </div>
        {settled ? <section className="yp-card yp-card-b yp-topic-sum"><dl className="yp-kv">
          <dt>주제</dt><dd><b>{form.title}</b></dd>
          <dt>유형</dt><dd>{form.kind ? YP_KIND_LABEL[form.kind] : "—"}{form.role ? ` · ${purposeName(form.role)}` : ""}{short && form.purpose === "ad" ? " · 광고" : ""}</dd>
          <dt>정밀 타겟</dt><dd>{form.target || "—"}</dd>
          {longform ? <><dt>영상 방향</dt><dd>{form.direction.gives || "해 주는 일 아직 안 정함"} · {form.direction.promise || opening || "약속 아직 안 적음"}</dd></> : null}
          {form.refs.length ? <><dt>참고 영상</dt><dd>{form.refs.map((ref, index) => <span key={`${ref.url}-${index}`}>{index ? ", " : ""}<a href={ref.url} target="_blank" rel="noreferrer">{ref.title ?? ref.url}</a></span>)}</dd></> : null}
          {form.refsWhy ? <><dt>선정 이유</dt><dd className="yp-pre">{form.refsWhy}</dd></> : null}
          {form.note ? <><dt>전달 사항</dt><dd className="yp-pre">{form.note}</dd></> : null}</dl>
          <button type="button" className="yp-btn yp-sm" onClick={() => setWhole(true)}>모든 칸 보기</button></section> : <>
        <Field n={1} title="주제" question={short ? "처음엔 키워드나 초안이면 돼요" : "어떤 영상을 만들까요?"} need rev={rev("topic.title")}
          warn={similar.length ? { text: `비슷한 주제가 이미 있어요: ${similar.map(projectName).join(", ")}`, node: <>비슷한 주제가 이미 있어요: {similar.map((row, index) => <span key={row.id}>{index ? ", " : ""}<Link href={stepHref(0, row.id)}><b>{projectName(row)}</b></Link> ({stageLabel(row)})</span>)}</> } : undefined}>
          <div>
            <textarea className="yp-in" id="yp-topic-title" rows={2} aria-label="주제" placeholder={short ? "예) 만나고 싶은데 쉬고도 싶을 때" : "예) 하루 일이 두 개뿐인데 저녁마다 지치는 이유"} readOnly={!open("title")} value={form.title} onChange={event => edit({ title: event.target.value })} />
            {lines.length > 1 && editable ? <div className="yp-note"><Info size={16} className="yp-i" aria-hidden="true" /><div>{lines.length}줄이라 영상 {lines.length}개로 나눠 요청해요.</div></div> : null}
          </div>
        </Field>
        {form.kind === "card" ? null : <Field n={2} title="유형" need rev={rev("topic.type")}>
          {short && project && !kindOpen ? null : <div className="yp-radio-c yp-cols" role="radiogroup" aria-label="유형">
            {/* 다채널 1단계 (2026-11-07): only the kinds the video's channel runs show (the one already picked stays). */}
            {(["live", "anim", "short"] as const).filter(kind => kind === form.kind || channelFormats(channel).includes(formatOfKind(kind))).map(kind => <label key={kind} className={`yp-rc${form.kind === kind ? " yp-on" : ""}`}>
              <input type="radio" name="yp-topic-kind" value={kind} checked={form.kind === kind} disabled={!open("kind")} onChange={() => { setKindOpen(true); editAndSave({ kind }); }} />
              <span><b>{YP_KIND_LABEL[kind]}</b><small>{kind === "live" ? "촬영 · 편집" : kind === "anim" ? "작화 · 이미지 만들기 · 편집" : "15 ~ 60초 세로 영상"}</small></span>
            </label>)}
          </div>}
          {/* A 숏폼 is made for the feed (쇼츠 · 릴스) or as a Meta ad: its 참고 자료 and its script differ (주제 찾기, 2026-10-28). */}
          {short ? <div className={`yp-chips${project && !kindOpen ? "" : " yp-mt14"}`} role="radiogroup" aria-label="숏폼 쓰임">
            {([[null, "숏폼 · 릴스", "쇼츠 · 릴스 · 틱톡에 올려요"], ["ad", "광고", "메타 광고로 돌려요"]] as const).map(([purpose, name, hint]) =>
              <button key={name} type="button" role="radio" aria-checked={form.purpose === purpose} className={`yp-chip${form.purpose === purpose ? " yp-on" : ""}`} disabled={!open("purpose")}
                onClick={() => editAndSave({ purpose })}><b>{name}</b> <span className="yp-muted">{hint}</span></button>)}
            {project && !kindOpen && open("kind") ? <button type="button" className="yp-btn yp-sm" onClick={() => setKindOpen(true)}>유형 바꾸기</button> : null}
          </div> : longform ? <div className="yp-field yp-mt14">
            {/* 영상 목적 (대표 2026-12-22): picked here once — the 기획안, 관점 한 장, 원고 and GPT 검수 all read this one. */}
            <div className="yp-fld-h"><b>영상 목적</b><span className="yp-need">필수</span><span className="yp-gq">무엇을 위한 영상인가요?</span></div>
            <div className="yp-radio-c yp-cols" role="radiogroup" aria-label="영상 목적">{(["유입형", "전환형", "판매형"] as const).map(role =>
              <label key={role} className={`yp-rc${form.role === role ? " yp-on" : ""}`}><input type="radio" name="yp-topic-role" value={role} checked={form.role === role} disabled={!open("role")} onChange={() => editAndSave({ role })} />
                <span><b>{purposeName(role)}</b><small>{PURPOSE_LINE[role]}</small></span></label>)}</div>
            <p className="yp-hint">{project && roleMovable(project) ? "기획안을 컨펌하기 전까지 바꿀 수 있어요." : project && !open("role") ? "기획안을 컨펌한 뒤에는 바꿀 수 없어요. 바꾸려면 기획안을 다시 열어 주세요." : "기획안 · 원고 · 검수가 모두 이 목적대로 가요."}</p>
          </div> : null}
        </Field>}
        <Field n={form.kind === "card" ? 2 : 3} title="정밀 타겟" question="어떤 질문을 품은 사람이 볼까요?" need rev={rev("topic.target")}>
          <div>{form.kind === "card" && <label>정본에서 타겟 선택
            <select className="yp-in" disabled={!open("target")} value="" onChange={event => { if (event.target.value) editAndSave({ target: event.target.value }); }}>
              <option value="">{demo ? "데모 타겟 예시 선택" : audiences.length ? "정본의 타겟 고르기" : "선택 가능한 정본 타겟 없음"}</option>
              {demo ? <option>월요일 회의를 앞두고 무엇부터 준비할지 고민하는 직장인</option> : audiences.map(row => <option key={row.audience} value={row.audience}>{row.audience} · {(row.audienceSource ?? row.source).title} v{(row.audienceSource ?? row.source).version}</option>)}
            </select></label>}
            <textarea className="yp-in yp-autogrow" id="yp-topic-target" rows={2} aria-label="정밀 타겟" placeholder="예) 내가 뭘 원하는지 모르겠다는 말을 자주 하는 사람" readOnly={!open("target")} value={form.target} onChange={event => edit({ target: event.target.value.replace(/\n/g, " ") })} />
            {/* Owner decision 2026-10-26 (기획_절차): a situation-led target pulls the whole script into that situation's scenes. */}
            <p className="yp-hint">처한 상황(이직·퇴사)보다 그 질문을 품은 사람으로 적어요.</p></div>
        </Field>
        {longform ? <Field n={4} title="영상 방향" question="제목 · 썸네일이 벗어나면 기획안에서 알려 드려요" need={false}>
          <div>
            <DirectionFields value={{ gives: form.direction.gives, promise: form.direction.promise ?? opening }} can={part => project ? directionOpen(project).includes(part) : projectParam === "new"}
              onChange={(patch, now) => now ? editAndSave({ direction: { ...form.direction, ...patch } }) : edit({ direction: { ...form.direction, ...patch } })} /></div>
        </Field> : null}
        </>}</AdOptional>
        {settled ? null : <>{short ? project ? <ShortTopicResearch project={project} onProject={setProject} onPick={title => editAndSave({ title })} onState={setResearch} beforeAi={async () => {
          if (saving.current && !await saving.current) return false;
          return editRev.current === savedRev.current || Boolean(await save());
        }} />
          : <p className="yp-hint">주제를 쓰면 참고 영상을 찾을 수 있어요.</p> : null}
        {/* 롱폼 (owner 2026-10-30): 참고 영상 by keyword like the 숏폼's, then the staff AI's 공식 · 주제 후보. */}
        {short ? null : <Field n={longform ? 5 : form.kind === "card" ? 3 : 4} title="레퍼런스 영상" question="키워드로 찾거나 유튜브 링크를 붙여 넣어요" need={longform} rev={rev("topic.refs")}>
          <div>
            <TopicRefSearch initial={lines[0] ? topicKeywords(lines[0], form.target) : ""} refs={form.refs} can={open("refs")} onAdd={ref => editAndSave({ refs: [...form.refs, ref] }, true)} />
            {form.refs.length ? <ul className="yp-open-list yp-refplays">{form.refs.map((ref, index) => <RefPlay key={`${ref.url}-${index}`} id={videoIdOf(ref)} url={ref.url} title={ref.title ?? refFacts(ref)?.title ?? ref.url} blocked={refFacts(ref)?.blocked}>
              {open("refs") ? <>
                <button type="button" className="yp-ib" aria-label="위로" disabled={!index} onClick={() => { const refs = [...form.refs]; [refs[index - 1], refs[index]] = [refs[index], refs[index - 1]]; editAndSave({ refs }); }}><ArrowUp size={14} /></button>
                <button type="button" className="yp-ib" aria-label="아래로" disabled={index === form.refs.length - 1} onClick={() => { const refs = [...form.refs]; [refs[index + 1], refs[index]] = [refs[index], refs[index + 1]]; editAndSave({ refs }); }}><ArrowDown size={14} /></button>
                <button type="button" className="yp-ib" aria-label="빼기" onClick={() => editAndSave({ refs: form.refs.filter((_, at) => at !== index) })}><X size={14} /></button>
              </> : null}
            </RefPlay>)}</ul> : !editable ? <span className="yp-hint">없음{project && canReopen(project, "topic") ? " · 위 [다시 열기]를 누르면 넣을 수 있어요" : ""}</span> : null}
            {open("refs") ? <form className="yp-savebar" onSubmit={async event => {
              event.preventDefault();
              const ref = parseYoutubeRef(refUrl);
              if (!ref) { setRefError("유튜브 영상 주소를 붙여 넣어 주세요. (youtube.com/watch · youtu.be · shorts)"); return; }
              if (form.refs.some(row => sameRef(row, ref))) { setRefError("이미 있어요."); return; }
              setRefError(""); setRefUrl("");
              // 로건 피드백 10/26-3: a pasted address gets its title · channel like a 주제 찾기 reference (1 unit of YouTube quota).
              const title = demo || !accessToken ? undefined : await apiRequest<{ title: string }>(`/api/v1/content/youtube/discover?video=${ref.videoId}`, { token: accessToken })
                .then(info => info.title, () => undefined);
              editAndSave({ refs: [...form.refs, title ? { ...ref, title } : ref] }, true);
            }}>
              <input className="yp-in" id="yp-topic-ref" placeholder="유튜브 영상 주소 붙여 넣기" aria-label="레퍼런스 영상 주소" value={refUrl} onChange={event => setRefUrl(event.target.value)} />
              <button type="submit" className="yp-btn">추가</button>
            </form> : null}
            {refError ? <div className="yp-errline" role="alert">{refError}</div> : null}
            {/* 직원 요청 2026-12-14: why each reference was picked sits right under the list, so the confirm reads the PD's reason. */}
            {form.kind !== "card" ? <label className="yp-lbl"><b>레퍼런스 선정 이유{longform ? " (필수)" : ""}</b>
              <span className="yp-gq">영상마다 한 줄: 왜 골랐는지, 무엇을 가져오고 무엇은 빼는지. 없이 시작하면 「레퍼런스 없음 — 이유」</span>
              <textarea className="yp-in yp-autogrow" id="yp-topic-refs-why" rows={3} aria-label="레퍼런스 선정 이유" readOnly={!open("refsWhy")} value={form.refsWhy}
                placeholder="예) 「평생 직업, 진로 고민? 딱 이 순서대로만」 → 매출 2위 몰아보기. 대본·길이 그대로 가져옴. 제목은 새로 씀" onChange={event => edit({ refsWhy: event.target.value })} />
            </label> : null}
          </div>
        </Field>}
        {!short && project ? <TopicFormulas n={longform ? 6 : form.kind === "card" ? 4 : 5} project={project} onPick={(topic, formula) => editAndSave({ title: topic.title, note: noteWithPick(form.note, topic, formula),
          // 영상 QA 5/7: a new 주제 takes its formula's videos as 레퍼런스 — the old topic's video stayed in every job card.
          ...(formula?.refs.length ? { refs: formula.refs.flatMap(ref => { const row = parseYoutubeRef(ref.url); return row ? [{ ...row, title: ref.title }] : []; }) } : {}) })} /> : null}
        {/* 전달 사항 is optional: folded until someone wants it (or it already holds something). */}
        <details className="yp-fold" open={Boolean((!quickAd && form.note) || rev("topic.note"))}><summary>전달 사항 더 쓰기 (선택)</summary><div className="yp-fold-b">
          {/* 직원 요청 11-16: two rows were too small to write in or check — it starts tall and grows with what is written. */}
          <textarea className="yp-in yp-autogrow yp-note-area" id="yp-topic-note" rows={8} aria-label="전달 사항" placeholder="더 설명할 게 있으면 써 주세요" readOnly={!open("note")} value={form.note} onChange={event => edit({ note: event.target.value })} />
        </div></details></>}
        {editable ? <details className="yp-fold"><summary>우리가 했던 주제에서 가져오기</summary><div className="yp-fold-b">
          <input className="yp-in" aria-label="했던 주제 검색" placeholder="이전에 쓴 주제 찾기" value={reuseQuery} onChange={event => { setReuseQuery(event.target.value); setReuseLimit(5); }} />
          <div>{reusable.map(row => <div key={row.id} className="yp-lrow yp-reuse-row"><Link className="yp-lt" href={stepHref(0, row.id)}><b>{projectName(row)}</b><div className="yp-lm"><span>{row.yp.topic.type ? YP_KIND_SHORT[row.yp.topic.type] : "유형 없음"}</span><span>{stageLabel(row)}</span><span>{md(row.yp.contentUpdatedAt).split(" ")[0]}</span></div></Link>
            <button type="button" className="yp-btn yp-sm" disabled={busy} title="현재 주제에 내용 복사" aria-label={`${projectName(row)} 주제 불러오기`} onClick={() => importTopic(row)}>불러오기</button></div>)}
            {reusable.length ? null : <p className="yp-pempty">{reuseQuery ? "찾는 주제가 없어요" : "아직 다른 영상이 없어요"}</p>}</div>
          {reusableMatches.length > reusable.length ? <button type="button" className="yp-btn yp-sm" onClick={() => setReuseLimit(value => value + 10)}>더 보기</button> : null}
        </div></details> : null}
        <StepFooter action={action} todo={editable ? [{ label: "주제", done: Boolean(lines.length) }, { label: "유형", done: Boolean(form.kind) }, ...(longform ? [{ label: "영상 목적", done: Boolean(form.role) }] : []), { label: "정밀 타겟", done: Boolean(form.target.trim()) },
          ...(longform ? [{ label: "레퍼런스 영상", done: form.refs.length > 0 || /^레퍼런스\s*없음/.test(form.refsWhy.trim()) }, { label: "선정 이유", done: Boolean(form.refsWhy.trim()) }] : []),
          ...(short ? [{ label: quickAd ? "AI 추천 근거" : "참고 영상", done: research.refs }, { label: quickAd ? "광고 방향 선택" : "공식", done: Boolean(research.formula) }] : [])] : undefined} />
      </div> : null}
    </>}
  </>;
}

/** 일정 at 주제 (로건 QA 10/30: PDs set the deadline when they pick the topic) — the same dates as 제작 › 일정 and 콘텐츠 일정. */
function TopicDates({ client, id }: { client: YpClient; id: string }) {
  const [make, setMake] = useState<{ version: number; editDue: string; uploadPlan: string } | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => client.bundle(id).then(bundle => setMake({ version: bundle.stages.make.version, editDue: bundle.stages.make.data.editDue, uploadPlan: bundle.stages.make.data.uploadPlan ?? "" }), () => undefined), [client, id]);
  useEffect(() => { void load(); }, [load]);
  if (!make) return null;
  const move = async (patch: { editDue?: string; uploadPlan?: string }) => { setError(""); try { await client.moveDates(id, make.version, patch); await load(); } catch (reason) { setError(errorMessage(reason)); } };
  return <>
    <label>편집 완료일 <input className="yp-in yp-w-auto" type="date" value={make.editDue} onChange={event => void move({ editDue: event.target.value })} /></label>
    <label>업로드 예상일 <input className="yp-in yp-w-auto" type="date" min={make.editDue || undefined} value={make.uploadPlan} onChange={event => void move({ uploadPlan: event.target.value })} /></label>
    {error ? <span className="yp-errline" role="alert">{error}</span> : null}
  </>;
}
