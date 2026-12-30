"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ImagePlus, Plus, Sparkles, X } from "lucide-react";
import { editableFields } from "@/lib/youtube-process/confirm";
import { projectName, roleMovable, stepHref, topicKeywords } from "@/lib/youtube-process/project";
import { directionKey, fitOpen, sameFirst, stampFits, withPromise, type YpFit } from "@/lib/youtube-process/direction";
import { refsKept, SAME_MAX, sourceFrom, sourceVideos, whyOpen, withTheirWhy, type YpSource } from "@/lib/youtube-process/sources";
import { draftMissing, LOOK_LINE, LOOK_NAME, lookMissing, lookPlan, PLAN_FIELD, PLAN_FIELD_KEY, PURPOSE_LINE, purposeName, SLOTS, slotOf, thumbReady, ypFormat, ypLook, ypLooks, ypPurpose, ypViewFamily, type YpPlan, type YpPlanRef, type YpSlot, type YpThumb } from "@/lib/youtube-process/stages";
import { ThumbPicker, type ThumbPicked } from "./youtube-thumb-picker";
import type { ThumbFrameKind, ThumbLook, ThumbTool } from "@/lib/youtube-process/thumb-style";
import { GateBanner, gateAction, gateSub, hhmm, LockedStep, ReplyForm, Subject, useGate, useLeaveGuard, useYpBundle, YpFrame, YpSection } from "./youtube-process-frame";
import type { YpProject } from "@/lib/youtube-process/project";
import { ThumbView } from "./youtube-process-media";
import { DirectionCard, FitLine } from "./youtube-process-direction";
import { isConflict } from "./youtube-process-data";
import { GivesPick, GivesTag, RefLine, SourceBox, TitleRuleList, TitleRuleNote, useRefFacts, useTitleRules } from "./youtube-process-refs";
import { JobLine, PatternsBox, RefBasis, SendDialog, useStaffJob } from "./youtube-process-ai";
import { ShortScriptScreen } from "./youtube-process-short-script";
import { CardMakeScreen } from "./youtube-process-card";
import { FlowEditor, FlowView } from "./youtube-process-toc";
import { flowText } from "@/lib/youtube-process/flow";
import { useChannelCards } from "./youtube-channel-styles";
import { channelOf } from "@/lib/youtube-process/channel-style";

const id = () => crypto.randomUUID().slice(0, 12);
const SlotTag = ({ index }: { index: number }) => {
  const slot = slotOf(index);
  return slot === "예비" ? <span className="yp-tag" title="예비 후보 — 컨펌 · 검토 · 업로드 테스트에 안 들어가요">예비</span>
    : <span className={`yp-ltag${slot === "C" ? " yp-c" : ""}`} title={slot === "C" ? "C안 · 선택" : `${slot}안 · 필수`}>{slot}</span>;
};
const move = <T,>(list: T[], from: number, to: number) => { const next = [...list]; const [item] = next.splice(from, 1); next.splice(to, 0, item); return next; };

/** S3 기획안: 제목 후보 · 썸네일 후보 · 영상 흐름 · 전달 사항, then the 기획안 컨펌 (4-4). */
export function YoutubeDraftScreen({ header }: { header: ReactNode }) {
  const page = useYpBundle();
  const [form, setForm] = useState<YpPlan | null>(null);
  const [dirty, setDirtyState] = useState(false);
  // Known at once, not one render later: a save answered in the moment typing goes on must not refill the form over it (2026-12-22).
  const dirtyNow = useRef(false);
  const setDirty = useCallback((value: boolean) => { dirtyNow.current = value; setDirtyState(value); }, []);
  const [savedAt, setSavedAt] = useState("");
  const [size, setSize] = useState<"s" | "l">("s");
  const [uploading, setUploading] = useState("");
  const editRev = useRef(0);
  // Saves go out one after another, each on the version the last one returned (로건 피드백 A-2), and a 컨펌 waits for them (로건 QA 10/30).
  const queue = useRef<Promise<YpProject | null>>(Promise.resolve(null));
  const timer = useRef<number | null>(null);
  const savedVersion = useRef<{ project: string; version: number; data?: YpPlan }>({ project: "", version: 0 });
  const [send, setSend] = useState(false);
  const plan = page.bundle?.stages.plan;
  useEffect(() => { if (plan && !dirtyNow.current) setForm(plan.data); }, [plan, dirty]);
  const reload = page.reload;
  const onJobDone = useCallback(() => { setDirty(false); void reload(); }, [reload, setDirty]);
  const job = useStaffJob(page, "plan", onJobDone);
  // 롱폼 애니메이션 썸네일 후보: its own job, sent from the picker with the image tool and how many.
  const thumbsJob = useStaffJob(page, "thumbs", useCallback(() => undefined, []));
  // 왜 눌렸나: the AI writes only the empty lines, so what is being typed stays and the next save takes its lines in.
  const whyJob = useStaffJob(page, "source-why", useCallback(() => { if (!dirtyNow.current) void reload(); }, [reload]));
  const [whySend, setWhySend] = useState(false);
  // 방향 맞음 · 벗어남: like 왜 눌렸나, it fills only what no person judged.
  const fitJob = useStaffJob(page, "direction", useCallback(() => { if (!dirtyNow.current) void reload(); }, [reload]));
  const [fitSend, setFitSend] = useState(false);
  const flowJob = useStaffJob(page, "flow", useCallback(() => { if (!dirtyNow.current) void reload(); }, [reload]));
  const [flowSend, setFlowSend] = useState(false);
  const [thumbAsk, setThumbAsk] = useState<{ tool: ThumbTool; count: number; frame?: ThumbFrameKind; look?: ThumbLook } | null>(null);

  const project = page.bundle?.project;
  const topicRefs = project?.yp.topic.refs ?? [], ownRefs = form?.extraRefs ?? [];
  const topicFacts = useRefFacts(page.client, topicRefs, true), ownFacts = useRefFacts(page.client, ownRefs, true);
  const titleRules = useTitleRules(page.client, project?.yp.topic.type === "live" || project?.yp.topic.type === "anim");
  const fields = project ? editableFields(project, "draft") : [];
  // 영상 형식 = 영상의 모습 (대표 2026-12-22): what this channel offers for this purpose (ypLooks), and a value already picked outside that list.
  const channelCards = useChannelCards();
  const homeChannel = !project?.yp.topic.channel || !channelCards.length || channelCards[0].id === project.yp.topic.channel;
  const longform = project?.yp.topic.type === "live" || project?.yp.topic.type === "anim", drafting = project?.yp.stage === "draft";
  // Past 기획안 the video shows the purpose it is really made for (its confirmed 관점 한 장, or the old 형식 of a video from before).
  const role = drafting || !form ? project?.yp.topic.role : ypPurpose(project?.yp.topic.role, form, page.bundle?.stages.outline.data.viewpoint);
  const look = form ? ypLook(form) : null;
  // Until the channel cards are in, only the look already picked is shown: no other channel's looks, no warning about its own.
  const offered = look && project?.yp.topic.channel && !channelCards.length ? [look] : ypLooks(channelOf(channelCards, project?.yp.topic.channel)?.longform, homeChannel, role);
  const looks = look && !offered.includes(look) ? [...offered, look] : offered;
  const dirKey = project && form ? directionKey(project.yp.topic, form.opening) : "", ourGives = project?.yp.topic.direction?.gives;
  const roleHref = project ? stepHref(0, project.id) : "";
  const can = (key: keyof typeof PLAN_FIELD_KEY) => Boolean(project && project.yp.stage === "draft" && (fields === "all" || fields.includes(PLAN_FIELD_KEY[key])));
  const rev = (key: string) => project?.yp.gates.draft.state === "changes" && (project.yp.gates.draft.fields ?? []).includes(key);

  const save = (next: YpPlan | null = form): Promise<YpProject | null> => {
    if (timer.current) { window.clearTimeout(timer.current); timer.current = null; }
    // The text this save carries is the text typed up to now: only then may its answer refill the form.
    const rev0 = editRev.current;
    const run = queue.current.then(async () => {
      if (!page.client || !project || !plan || !next) return null;
      const client = page.client, last = savedVersion.current.project === project.id && savedVersion.current.version > plan.version ? savedVersion.current : { version: plan.version, data: plan.data };
      const send = (value: YpPlan, version: number) => client.saveStage(project.id, "plan", version, Object.fromEntries((Object.keys(PLAN_FIELD_KEY) as (keyof typeof PLAN_FIELD_KEY)[]).filter(key => key !== "opening" && can(key)).map(key => [key, value[key]])));
      try {
        const result = await send(next, last.version).catch(async (reason: unknown) => {
          if (!isConflict(reason) || !last.data) throw reason;
          // The PD's own AI may have written 「왜 눌렸나」 or 「방향 맞음 · 벗어남」 meanwhile: take those lines in and save again. Anything else asks to
          // reload as before. The 약속 is not edited here (영상 방향), so theirs is always the one to show.
          const theirs = (await client.bundle(project.id)).stages.plan, { opening, flow } = theirs.data, base = { ...last.data, opening };
          // A 목차 my AI wrote meanwhile comes in too, unless I changed mine: then it is asked like any other change.
          const flowKept = (mine: YpPlan) => (mine.flow ?? "") === (last.data?.flow ?? "");
          if (flowKept(next)) base.flow = flow;
          const withFlow = (mine: YpPlan) => flowKept(mine) ? { ...mine, flow } : mine, merged = withTheirWhy(withFlow(next), theirs.data, base);
          if (!merged) throw reason;
          const saved = await send(merged, theirs.version);
          setForm(current => current && { ...(withTheirWhy(withFlow(current), theirs.data, base) ?? current), opening });
          return saved;
        });
        savedVersion.current = { project: project.id, version: result.stage.version, data: result.stage.data };
        page.setBundle(current => current ? { ...current, project: result.project, stages: { ...current.stages, plan: result.stage } } : current);
        setSavedAt(hhmm());
        if (editRev.current === rev0) setDirty(false);
        return result.project;
      } catch (reason) { page.fail(reason); return null; }
    });
    queue.current = run;
    return run;
  };
  // Typing saves itself after a short pause, not only when the cursor leaves the box (로건 QA 10/30: a reload lost the 클로징).
  const edit = (patch: Partial<YpPlan>, now = false) => {
    editRev.current += 1;
    const next = { ...form!, ...patch, ...(patch.titles ? { titles: stampFits(form!.titles, patch.titles, dirKey) } : {}), ...(patch.thumbs ? { thumbs: stampFits(form!.thumbs, patch.thumbs, dirKey) } : {}) };
    setForm(next); setDirty(true); page.setError("");
    if (now) { void save(next); return; }
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void save(next), 1500);
  };
  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);
  useLeaveGuard(dirty);
  const flush = async () => {
    if (dirty && project?.yp.stage === "draft") return save();
    const last = await queue.current;
    return last && project && last.version > project.version ? last : project ?? null;
  };
  const control = useGate(page, "draft", flush);
  const upload = async (index: number, file: File) => {
    if (!page.client || !project || !form) return;
    setUploading(form.thumbs[index].id);
    try {
      const saved = await page.client.uploadAsset(project.id, "plan_thumb", file);
      edit({ thumbs: form.thumbs.map((thumb, at) => at === index ? { ...thumb, mode: "img", path: saved.path } : thumb) }, true);
    } catch (reason) { page.fail(reason); } finally { setUploading(""); }
  };

  /** 고르기 → the slot's row becomes the picked PNG with its copy; the A · B difference the PD marked stays. */
  const pickThumb = (slot: YpSlot, value: ThumbPicked) => {
    if (!form) return;
    const index = SLOTS.indexOf(slot);
    const rows = [...form.thumbs];
    while (rows.length <= index) rows.push({ id: id(), mode: "text" });
    rows[index] = { ...rows[index], mode: "img", path: value.path, copy: value.copy.text, pick: { ...value.pick, ...(rows[index].pick?.diff ? { diff: rows[index].pick!.diff } : {}) } };
    // The candidate's own 방향 판단 comes along, unless a person already judged these words.
    if (value.fit && fitOpen(rows[index], dirKey)) rows[index].fit = value.fit;
    edit({ thumbs: rows }, true);
  };

  /** 어느 후보의 구조인지 고르기: a video put on this 기획안 before the 칸 moves under the candidate it was for. */
  const linkRef = (ref: YpPlanRef, rowId: string) => {
    if (!form) return;
    const added = { ...sourceFrom(ref, ownFacts(ref), new Date().toISOString()), ...(ref.gives ? { gives: ref.gives } : {}) }, { url, videoId, title, channel, views, subscribers, median } = added;
    // A candidate that already has its video takes this one as another of the same structure.
    const join = (source: YpSource): YpSource => sourceVideos(source).some(row => row.videoId === videoId) || (source.same?.length ?? 0) >= SAME_MAX ? source : { ...source, same: [...(source.same ?? []), { url, videoId, title, channel, views, subscribers, median }] };
    const put = <T extends { id: string; source?: YpSource }>(rows: T[]) => rows.map(row => row.id === rowId ? { ...row, source: row.source ? join(row.source) : added } : row);
    edit({ titles: put(form.titles), thumbs: put(form.thumbs), ...(can("extraRefs") ? { extraRefs: form.extraRefs.filter(row => row.url !== ref.url) } : {}) }, true);
  };

  // A 숏폼's 기획안 place is its 대본 (숏폼 대본 정본, 2026-10-28).
  if (project?.yp.topic.type === "short") return <ShortScriptScreen page={page} header={header} />;
  // A 카드뉴스's 기획안 place is 카드 만들기 (설계서 2026-10-30).
  if (project?.yp.topic.type === "card") return <CardMakeScreen key={project.id} page={page} header={header} />;
  // The AI draft's judgements were made with its own 약속 while the video has none.
  const draftKey = project && form?.aiDraft ? directionKey(project.yp.topic, form.aiDraft.opening) : "";
  const judgeable = Boolean(form && [...form.titles, ...form.thumbs].some(row => fitOpen(row, dirKey)));
  const missing = form ? lookMissing(project?.yp.topic.type, project?.yp.topic.role, form) || draftMissing(form, project?.yp.topic.type) : "";
  const action = page.bundle ? gateAction(page, "draft", 1, control, missing) : null;
  const writable = project?.yp.stage === "draft" && project.yp.gates.draft.state !== "wait";
  const running = (staff: typeof whyJob) => staff.open || staff.status?.job?.status === "blocked";
  const linked = form ? [...form.titles, ...form.thumbs].some(row => row.source) : false;
  return <YpFrame page={page} view={1} action={action} header={header} title="기획안" sub={gateSub(project, "draft", "제목 · 썸네일과 이 영상이 말할 것을 정해요.", "기획안 컨펌이 끝났어요. 구성안으로 넘어가요.")} savedAt={savedAt}
    todo={form && project?.yp.stage === "draft" ? [...(longform ? [{ label: "영상 목적", done: Boolean(role) }] : []), ...(project.yp.topic.type === "anim" ? [{ label: "영상 형식", done: Boolean(look) }] : []), { label: "제목 A", done: Boolean(form.titles[0]?.text.trim()) }, { label: "제목 B", done: Boolean(form.titles[1]?.text.trim()) }, { label: "썸네일 A", done: thumbReady(form.thumbs[0], project.yp.topic.type) }, { label: "썸네일 B", done: thumbReady(form.thumbs[1], project.yp.topic.type) }, { label: PLAN_FIELD.opening, done: Boolean(form.opening.trim()) }, { label: PLAN_FIELD.body, done: Boolean(form.body.trim()) }, { label: PLAN_FIELD.closing, done: Boolean(form.closing.trim()) }] : undefined}
    onSave={project?.yp.stage === "draft" ? () => void save() : undefined} saveDisabled={!dirty}
    tools={writable && !job.open && job.status?.job?.status !== "blocked" ? <>{form?.ai ? <span className="yp-aitag"><Sparkles size={11} aria-hidden="true" /> AI 초안 · {form.ai.by}</span> : null}
      <button type="button" className="yp-btn yp-sm" onClick={() => setSend(true)}><Sparkles size={14} /> {form?.ai ? "내 AI로 다시 쓰기" : "내 AI로 초안 채우기"}</button></> : null}>
    {page.bundle && form && project ? project.yp.stage === "topic" ? <LockedStep page={page} name="기획안" /> : <div onBlur={() => { if (dirty) void save(); }}>
      <GateBanner page={page} gate="draft" />
      <ReplyForm control={control} />
      <Subject page={page} />
      <DirectionCard page={page} pin flush={flush} onSaved={next => setForm(current => current && withPromise(current, next.yp.topic))} />
      {writable && (job.open || job.status?.job?.status === "blocked") ? <JobLine job={job} onRetry={() => setSend(true)} /> : null}
      {form.aiDraft && project.yp.stage === "draft" ? <div className="yp-note yp-purple" role="status"><Sparkles size={16} className="yp-i" aria-hidden="true" /><div><b>AI 기획안이 왔어요.</b> 이미 쓴 내용이 있어 바로 넣지 않았어요.
        <button type="button" className="yp-btn yp-sm" disabled={!can("titles")} onClick={() => { const draft = form.aiDraft!; editRev.current += 1; const kept = refsKept(form), extra = kept.length > form.extraRefs.length ? { extraRefs: kept } : {}; const next = { ...form, ...draft, ...extra, aiDraft: undefined }; setForm(next); setDirty(true);
          if (page.client && project && plan) void page.client.saveStage(project.id, "plan", plan.version, { ...draft, ...extra, aiDraft: null }).then(result => { page.setBundle(current => current ? { ...current, project: result.project, stages: { ...current.stages, plan: result.stage } } : current); setDirty(false); }, page.fail); }}>이 초안으로 바꾸기</button>
        <details><summary>초안 보기</summary><div style={{ fontSize: 14 }}><b>제목</b><ol>{form.aiDraft.titles.map(title => <li key={title.id}>{title.text}<FitLine name="AI 초안 제목" text={title.text} fit={title.fit} dirKey={draftKey} /></li>)}</ol>
          <b>썸네일</b><ol>{form.aiDraft.thumbs.map(thumb => <li key={thumb.id}>{thumb.copy} — {thumb.screen}<FitLine name="AI 초안 썸네일" text={thumb.copy} fit={thumb.fit} dirKey={draftKey} /></li>)}</ol>
          <b>{PLAN_FIELD.opening}</b><p>{form.aiDraft.opening}</p><b>{PLAN_FIELD.body}</b><p style={{ whiteSpace: "pre-wrap" }}>{form.aiDraft.body}</p><b>{PLAN_FIELD.closing}</b><p>{form.aiDraft.closing}</p>
          {form.aiDraft.stats?.length ? <><b>공식 통계</b><ul>{form.aiDraft.stats.map(stat => <li key={stat.sourceUrl + stat.fact}>{stat.fact} ({stat.period})</li>)}</ul></> : null}</div></details></div></div> : null}
      <div className="yp-wrap2"><div>
        <YpSection n={1} title="제목 · 썸네일" need rev={rev("draft.tt")} extra={can("titles") ? <span className="yp-row-btns">
          {linked && !running(whyJob) ? <button type="button" className="yp-btn yp-sm" title="구조를 가져온 영상마다 눌린 이유를 적어 줘요. 이미 적은 칸은 그대로예요." disabled={![...form.titles, ...form.thumbs].some(row => row.source && whyOpen(row.source).length)} onClick={() => setWhySend(true)}><Sparkles size={14} /> 왜 눌렸나 채우기</button> : null}
          {longform && !running(fitJob) ? <button type="button" className="yp-btn yp-sm" title={dirKey ? "문구마다 영상 방향에 맞는지 봐 줘요. 내가 정한 것은 그대로예요." : "위 「영상 방향」을 먼저 채워 주세요."} disabled={!judgeable} onClick={() => setFitSend(true)}><Sparkles size={14} /> 방향 확인하기</button> : null}</span> : null}>
          {form.ai?.lack ? <div className="yp-note yp-warn" role="status"><div><b>참고 영상 부족</b> — AI가 제목 · 썸네일 문구를 만들지 않았어요. 조회수가 구독자의 3배 이상이고 5만 회를 넘는 영상을, 같은 고민 → 넓힌 고민 → 같은 시청자의 다른 주제 → 우리 채널 순서로 찾았는데 모자랐어요.
            <div className="yp-muted">{form.ai.lack}</div>참고 영상 검색어를 바꿔 다시 맡기거나, 대표와 주제를 다시 상의해 주세요.</div></div> : null}
          {can("titles") && running(whyJob) ? <JobLine job={whyJob} onRetry={() => setWhySend(true)} /> : null}
          {can("titles") && longform && running(fitJob) ? <JobLine job={fitJob} onRetry={() => setFitSend(true)} /> : null}
          <div className="yp-field"><div className="yp-fld-h"><b>제목 후보</b></div>
            {form.titles.map((title, index) => <div key={title.id} className="yp-cand"><div className={`yp-tr3${index < 3 ? " yp-on" : ""}`}>
              {can("titles") ? <span className="yp-row-btns">
                <button type="button" className="yp-ib yp-xs" aria-label="위로" disabled={!index} onClick={() => edit({ titles: move(form.titles, index, index - 1) }, true)}><ArrowUp size={12} /></button>
                <button type="button" className="yp-ib yp-xs" aria-label="아래로" disabled={index === form.titles.length - 1} onClick={() => edit({ titles: move(form.titles, index, index + 1) }, true)}><ArrowDown size={12} /></button></span> : null}
              <SlotTag index={index} />
              <input className="yp-in" aria-label={`제목 ${slotOf(index)}`} value={title.text} readOnly={!can("titles")} placeholder={index < 2 ? `${slotOf(index)}안 · 필수` : index === 2 ? "C안 · 선택" : "예비 후보"}
                onChange={event => edit({ titles: form.titles.map(row => row.id === title.id ? { ...row, text: event.target.value } : row) })} />
              {can("titles") && form.titles.length > 1 ? <button type="button" className="yp-ib" aria-label="후보 빼기" onClick={() => edit({ titles: form.titles.filter(row => row.id !== title.id) }, true)}><X size={14} /></button> : null}</div>
              <TitleRuleNote rules={titleRules} text={title.text} />
              <FitLine name={`제목 ${slotOf(index)}`} text={title.text} fit={title.fit} dirKey={dirKey} can={can("titles")} onChange={(fit, now) => edit({ titles: form.titles.map(row => row.id === title.id ? { ...row, fit } : row) }, now)} />
              <SourceBox name={`제목 ${slotOf(index)}`} source={title.source} ours={title.text} ourGives={ourGives} can={can("titles")} client={page.client}
                onChange={(source, now) => edit({ titles: form.titles.map(row => row.id === title.id ? { ...row, source } : row) }, now)} />
            </div>)}
            {can("titles") ? <button type="button" className="yp-btn yp-sm" onClick={() => edit({ titles: [...form.titles, { id: id(), text: "" }] })}><Plus size={14} /> 제목 후보 추가</button> : null}
            <TitleRuleList rules={titleRules} />
            {form.ai?.patterns ? <details className="yp-why-edit"><summary>AI가 뽑은 제목 · 썸네일 공식 보기</summary><div><PatternsBox patterns={form.ai.patterns} /></div></details> : null}
            </div>
          <div className="yp-field"><div className="yp-fld-h"><b>썸네일 후보</b><span className="yp-sp" />
            <div className="yp-seg2 yp-sm" role="group" aria-label="후보 크기"><button type="button" className={size === "s" ? "yp-on" : ""} onClick={() => setSize("s")}>작게</button><button type="button" className={size === "l" ? "yp-on" : ""} onClick={() => setSize("l")}>크게</button></div></div>
            <div className={`yp-thg2 yp-sz-${size}`}>
              {form.thumbs.map((thumb, index) => <ThumbCard key={thumb.id} page={page} rules={titleRules} dirKey={dirKey} ourGives={ourGives} thumb={thumb} index={index} can={can("thumbs")} busy={uploading === thumb.id}
                onChange={next => edit({ thumbs: form.thumbs.map(row => row.id === thumb.id ? next : row) })}
                onMode={mode => edit({ thumbs: form.thumbs.map(row => row.id === thumb.id ? { ...row, mode } : row) }, true)}
                onMove={to => edit({ thumbs: move(form.thumbs, index, to) }, true)} last={index === form.thumbs.length - 1}
                onRemove={form.thumbs.length > 1 ? () => edit({ thumbs: form.thumbs.filter(row => row.id !== thumb.id) }, true) : undefined}
                onFit={(fit, now) => edit({ thumbs: form.thumbs.map(row => row.id === thumb.id ? { ...row, fit } : row) }, now)}
                onSource={(source, now) => edit({ thumbs: form.thumbs.map(row => row.id === thumb.id ? { ...row, source } : row) }, now)}
                onUpload={file => void upload(index, file)} />)}
            </div>
            {can("thumbs") ? <button type="button" className="yp-btn yp-sm yp-mt8" onClick={() => edit({ thumbs: [...form.thumbs, { id: id(), mode: "text" }] })}><Plus size={14} /> 썸네일 후보 추가</button> : null}
            </div>
          {project.yp.topic.type === "anim" ? <div className="yp-field"><div className="yp-fld-h"><b>썸네일 고르기</b><span className="yp-gq">그림과 문구를 넘겨 보고 A · B · C에 넣어요</span></div>
            {thumbsJob.open || thumbsJob.status?.job?.status === "blocked" ? <JobLine job={thumbsJob} onRetry={() => setThumbAsk(ask => ask ?? { tool: "flow", count: 6 })} /> : null}
            <RefBasis patterns={form.ai?.patterns} />
            <ThumbPicker page={page} dirKey={dirKey} title={form.titles[0]?.text ?? ""} can={can("thumbs")} busyJob={thumbsJob.open}
              planCopies={form.thumbs.slice(0, 3).filter(t => t.copy?.trim()).map(t => ({ text: t.copy!, fit: t.fit, ...(t.pick?.accent ? { accent: t.pick.accent } : {}) }))}
              picked={Object.fromEntries(SLOTS.flatMap((slot, i) => form.thumbs[i]?.pick ? [[slot, form.thumbs[i].pick!.candidate]] : []))}
              onPick={pickThumb} onMake={(tool, count, frame, look) => setThumbAsk({ tool, count, ...(frame ? { frame } : {}), ...(look ? { look } : {}) })} />
            {form.thumbs[0]?.pick && form.thumbs[1]?.pick ? <label className="yp-lbl yp-tp-diff">A · B는 무엇이 다른가요
              <select className="yp-in yp-sel1" value={form.thumbs[1].pick.diff ?? ""} disabled={!can("thumbs")} onChange={event => edit({ thumbs: form.thumbs.map((row, i) => i === 1 && row.pick ? { ...row, pick: { ...row.pick, ...(event.target.value ? { diff: event.target.value as "카피" | "그림" | "배치" } : { diff: undefined }) } } : row) }, true)}>
                <option value="">고르기</option><option>카피</option><option>그림</option><option>배치</option></select></label> : null}
          </div> : null}
        </YpSection>
        <YpSection n={2} title="이 영상이 말할 것" need>
          {longform && (can("flow") || flowText(form.flow)) ? <div className={`yp-field${rev("draft.flow") ? " yp-rev" : ""}`}><div className="yp-fld-h"><b>영상 흐름</b><span className="yp-opt">선택</span><span className="yp-gq">무엇을 어떤 순서로 설명하나요?</span>{rev("draft.flow") ? <span className="yp-revtag">대표가 짚은 칸</span> : null}</div>
            {/* 짧게 적기 (요청 2026-12-30): the second line only where a 관점 한 장 follows (not a 촬영 · 강의형 video). */}
            {can("flow") ? <p className="yp-hint yp-flow-guide">· 제목과 한두 줄로 짧게 적어요{project.yp.topic.type === "anim" && ypViewFamily(form) ? <><br />· 주장과 근거는 관점 한 장에서 붙여요</> : null}</p> : null}
            {can("flow") && running(flowJob) ? <JobLine job={flowJob} onRetry={() => setFlowSend(true)} /> : null}
            {can("flow") ? <FlowEditor value={form.flow ?? ""} onChange={(flow, now) => edit({ flow }, now)}
              tools={!flowText(form.flow) && !running(flowJob) ? <button type="button" className="yp-btn yp-sm" disabled={!form.body.trim()} title={form.body.trim() ? "적어 둔 글을 서론 · 본론 · 결론으로 정리해 줘요. 원래 글은 그대로예요." : `아래 「${PLAN_FIELD.body}」를 먼저 적어 주세요.`} onClick={() => setFlowSend(true)}><Sparkles size={14} /> 적은 글로 목차 만들기</button> : null} /> : <FlowView md={form.flow} />}</div> : null}
          {longform ? <div className="yp-field"><div className="yp-fld-h"><b>영상 목적</b><span className="yp-sp" />{roleMovable(project) ? <Link className="yp-btn yp-sm" href={roleHref}>{role ? "주제에서 바꾸기" : "주제에서 고르기"}</Link> : null}</div>
            {role ? <p className="yp-purpose"><b>{purposeName(role)}</b> {PURPOSE_LINE[role]}</p>
              : <div className="yp-note yp-warn" role="status"><div>아직 안 골랐어요. 주제에서 풀링 · 키풀링 · 키 가운데 하나를 골라 주세요.</div></div>}</div> : null}
          {project.yp.topic.type === "anim" ? <div className={`yp-field${rev("draft.format") ? " yp-rev" : ""}`}><div className="yp-fld-h"><b>영상 형식</b><span className="yp-gq">영상이 어떤 모습인가요?</span>{rev("draft.format") ? <span className="yp-revtag">대표가 짚은 칸</span> : null}{look || !drafting ? null : <span className="yp-tag yp-warn">아직 안 고름</span>}</div>
            {look || drafting ? <div className="yp-radio-c" role="radiogroup" aria-label="영상 형식">{looks.map(value => <label key={value} className={`yp-rc${look === value ? " yp-on" : ""}`}>
              <input type="radio" name="yp-look" value={value} checked={look === value} disabled={!can("format")} onChange={() => edit(lookPlan(value), true)} />
              <span><b>{LOOK_NAME[value]}</b><small>{LOOK_LINE[value]}</small></span></label>)}</div> : null}
            {/* 풀링 r16 HTML 엔진 (2026-12-21, 브랜디액션 전용 · 시험): the same 관점형 원고, drawn by the r16 engine. */}
            {(look === "view" || look === "news") && homeChannel ? <div className="yp-seg2" role="radiogroup" aria-label="화면 엔진">{([["base", "기본 화면"], ["r16", "풀링 r16 엔진(시험)"]] as const).map(([value, label]) =>
              <button key={value} type="button" role="radio" aria-checked={(form.engine ?? "base") === value} className={(form.engine ?? "base") === value ? "yp-on" : ""} disabled={!can("engine")} onClick={() => edit({ engine: value }, true)}>{label}</button>)}</div> : null}
            {look && !offered.includes(look) ? <div className="yp-note yp-warn" role="status"><div>{lookMissing("anim", role ?? "유입형", form) || `${LOOK_NAME[look]}은 이 채널에서 새로 고르지 않는 형식이에요. 이미 고른 값이라 그대로 두었어요.`}</div></div> : null}
            <p className="yp-hint">{look === "basic" ? "베이직한 마케팅 이야기 채널의 형식이에요. 원고는 「[공통] 집필 — 관점형」과 「[채널 붙임] 베이직한 마케팅 이야기 — 집필 보충」대로 써요."
              : look === "view" ? `옆에서 이야기하듯 풀어요(7~8분). 잠깐 멈춤 · 쇼릴은 없어요.${form.engine === "r16" ? " 화면은 풀링 r16 엔진이 그려요(시험): 내 AI가 엔진 규칙대로 장면을 설계하고, 엔진이 있는 영상 만드는 컴퓨터만 맡아요." : ""}`
              : look === "news" ? `원어 클립과 번역 자막을 함께 보여 줘요(8분 안팎). 원고는 「[형식] 최신정보형」대로 쓰고, 구성안에서 클립 준비(영상 주소 · 구간)를 마치면 제작으로 넘어가요.${form.engine === "r16" ? " 화면은 풀링 r16 엔진이 그려요(시험): 클립은 엔진이 원고 자리에 넣고, 엔진이 있는 영상 만드는 컴퓨터만 맡아요." : ""}`
              : look === "lecture" ? "번호 마디 6~9개로 원리를 차례로 풀어요(11~13분, 6편 시험). 마디 끝에 멈춤 질문을 두고, 쇼릴은 없어요."
              : look === "broll" ? "훅 질문으로 열고 브랜딩 개념 하나로 끌고 가요(공백 빼고 3,500자 이상). 원고는 「[공통] 집필 — 관점 전달형」으로 쓰고, 화면은 클립 창고의 실사 영상 · 손글씨 문장이에요."
              : drafting ? "영상의 모습 하나를 골라 주세요. 풀링 · 키풀링 · 키는 형식이 아니라 목적이라 주제에서 골라요." : `예전 형식 이름(${ypFormat(form) === "key" ? "키형" : "키풀링형"})으로 만든 영상이에요. 그대로 두었어요.`}{drafting && role === "판매형" ? " 키콘텐츠는 관점형으로만 만들어요." : ""}</p>
            <p className="yp-hint">{look && look !== "lecture" ? "영상 목소리는 담백하고 또렷한 말투예요." : "영상 목소리는 확신 있고 또렷한 말투예요."}</p></div> : null}
          <div className={`yp-field${rev("draft.opening") ? " yp-rev" : ""}`}><div className="yp-fld-h"><b>{PLAN_FIELD.opening}</b><span className="yp-gq">위 「영상 방향」에서 고쳐요</span>{rev("draft.opening") ? <span className="yp-revtag">대표가 짚은 칸</span> : null}</div>
            <p className="yp-purpose">{form.opening || "아직 안 적었어요."}</p></div>
          <div className={`yp-field${rev("draft.body") ? " yp-rev" : ""}`}><div className="yp-fld-h"><b>{PLAN_FIELD.body}</b><span className="yp-gq">무엇을 재료로 쓰고, 무엇을 짚나요?</span>{rev("draft.body") ? <span className="yp-revtag">대표가 짚은 칸</span> : null}</div>
            <textarea className="yp-in" rows={6} aria-label={PLAN_FIELD.body} value={form.body} readOnly={!can("body")} placeholder={"예)\n재료: 같은 실수를 한 두 사람의 다른 반응\n논점: 그릇은 성격이 아니라 매일 고르는 반응이다"} onChange={event => edit({ body: event.target.value })} />
            <p className="yp-hint">사람 · 연구는 원문 링크도 적어요. 없으면 「출처 미확인」을 붙여요.</p></div>
          <div className={`yp-field${rev("draft.closing") ? " yp-rev" : ""}`}><div className="yp-fld-h"><b>{PLAN_FIELD.closing}</b><span className="yp-gq">보고 나서 무엇을 가져가나요?</span>{rev("draft.closing") ? <span className="yp-revtag">대표가 짚은 칸</span> : null}</div>
            <textarea className="yp-in" rows={3} aria-label={PLAN_FIELD.closing} value={form.closing} readOnly={!can("closing")} placeholder="예) 그릇은 타고나는 게 아니라 매일 고르는 반응이다" onChange={event => edit({ closing: event.target.value })} /></div>
        </YpSection>
        <details className="yp-fold" open={Boolean(form.note) || rev("draft.note")}><summary>전달 사항 더 쓰기 (선택)</summary><div className="yp-fold-b">
          <textarea className="yp-in yp-autogrow yp-note-area" rows={2} aria-label="전달 사항" value={form.note} readOnly={!can("note")} placeholder="예) 지난주 댓글에 비슷한 질문이 많았어요" onChange={event => edit({ note: event.target.value })} />
        </div></details>
      </div>
      <aside className="yp-rside yp-refside"><section className="yp-card"><div className="yp-card-h">주제 참고 영상 <span className="yp-opt">{topicRefs.length}편</span></div><div className="yp-card-b">
        {topicRefs.length ? <ul className="yp-open-list">{topicRefs.map((ref, index) => <RefLine key={`${ref.url}-${index}`} item={ref} facts={topicFacts(ref)} />)}</ul> : <p className="yp-pempty">아직 없어요</p>}
      </div></section>
      {/* Videos put on the 기획안 itself: before the 구조를 가져온 영상 칸 (요청 2026-12-22), from 아카이브, or left by a replaced candidate. */}
      {ownRefs.length ? <section className="yp-card"><div className="yp-card-h">기획안에 넣은 영상 <span className="yp-opt">{ownRefs.length}편</span></div><div className="yp-card-b">
        <p className="yp-hint">{can("titles") || can("thumbs") ? "어느 후보의 구조인지 고르면 그 후보 아래로 옮겨져요." : "기획안을 쓸 때 함께 본 영상이에요."}</p>
        <ul className="yp-open-list">{sameFirst(ownRefs, ourGives).map((ref, index) => { const name = ownFacts(ref)?.title ?? ref.title ?? ref.url; return <RefLine key={`${ref.url}-${index}`} item={ref} facts={ownFacts(ref)}>
          {can("extraRefs") && longform ? <GivesPick name={name} value={ref.gives} ours={ourGives} onChange={gives => edit({ extraRefs: form.extraRefs.map(row => row.url === ref.url ? { ...row, gives } : row) }, true)} /> : <GivesTag value={ref.gives} ours={ourGives} />}
          {can("titles") || can("extraRefs") ? <span className="yp-row-btns">{can("titles") ? <select className="yp-in yp-sm2" aria-label={`${name} 후보에 연결`} value="" onChange={event => linkRef(ref, event.target.value)}>
            <option value="">후보에 연결</option>
            {([["제목", form.titles], ["썸네일", form.thumbs]] as const).flatMap(([kind, rows]) => rows.map((row, at) => <option key={row.id} value={row.id}>{kind} {slotOf(at) === "예비" ? `예비 ${at + 1}` : slotOf(at)}{row.source ? " · 같은 구조" : ""}</option>))}</select> : null}
            {can("extraRefs") ? <button type="button" className="yp-ib" aria-label={`${name} 빼기`} onClick={() => edit({ extraRefs: form.extraRefs.filter(row => row.url !== ref.url) }, true)}><X size={14} /></button> : null}</span> : null}</RefLine>; })}</ul>
      </div></section> : null}
      {/* 대표 결정 2026-11-01: the AI's KOSIS figures; the ones the PD keeps go into the 원고 and the 설명란 출처 as written. */}
      {form.stats?.length ? <section className="yp-card"><div className="yp-card-h">공식 통계 <span className="yp-opt">KOSIS</span></div><div className="yp-card-b">
        <ul className="yp-open-list">{form.stats.map((stat, index) => <li key={`${stat.sourceUrl}-${index}`}>
          <a href={stat.sourceUrl} target="_blank" rel="noreferrer" title={`${stat.organization} 「${stat.table}」`}>{stat.fact}</a><span className="yp-muted">{stat.period}</span><span className="yp-sp" />
          {can("stats") ? <button type="button" className="yp-ib" aria-label="통계 빼기" onClick={() => edit({ stats: form.stats!.filter((_, at) => at !== index) }, true)}><X size={14} /></button> : null}</li>)}</ul>
      </div></section> : null}</aside></div>
      <SendDialog page={page} task="plan" open={send} onClose={() => setSend(false)} job={job} queryDefault={project ? topicKeywords(projectName(project), project.yp.topic.target) : undefined} />
      <SendDialog page={page} task="source-why" open={whySend} onClose={() => setWhySend(false)} job={whyJob} />
      <SendDialog page={page} task="direction" open={fitSend} onClose={() => setFitSend(false)} job={fitJob} />
      <SendDialog page={page} task="flow" open={flowSend} onClose={() => setFlowSend(false)} job={flowJob} />
      {project.yp.topic.type === "anim" ? <SendDialog page={page} task="thumbs" open={Boolean(thumbAsk)} onClose={() => setThumbAsk(null)} job={thumbsJob} extra={thumbAsk ?? undefined}
        queryDefault={topicKeywords(projectName(project), project.yp.topic.target)} /> : null}
    </div> : null}
  </YpFrame>;
}

/** One 썸네일 후보 card: 이미지 (upload) or 글 설명 (화면 + 큰 글자), with its A · B · C letter (시안 thCard). */
function ThumbCard({ page, rules, thumb, index, can, busy, last, onChange, onMode, onMove, onRemove, onSource, onFit, dirKey, ourGives, onUpload }: {
  page: ReturnType<typeof useYpBundle>; rules: ReturnType<typeof useTitleRules>; dirKey: string; ourGives?: string; onFit: (fit: YpFit, now?: boolean) => void; thumb: YpThumb; index: number; can: boolean; busy: boolean; last: boolean;
  onChange: (thumb: YpThumb) => void; onMode: (mode: YpThumb["mode"]) => void; onMove: (to: number) => void; onRemove?: () => void; onSource: (source: YpSource | undefined, now?: boolean) => void; onUpload: (file: File) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return <div className={`yp-thc${index < 3 ? " yp-on" : ""}`}>
    <div className="yp-thc-h"><span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}><SlotTag index={index} /><span className="yp-muted" style={{ fontSize: 13 }}>후보 {index + 1}</span></span>
      {can ? <span className="yp-row-btns"><button type="button" className="yp-ib yp-xs" aria-label="앞으로" disabled={!index} onClick={() => onMove(index - 1)}><ArrowUp size={12} /></button>
        <button type="button" className="yp-ib yp-xs" aria-label="뒤로" disabled={last} onClick={() => onMove(index + 1)}><ArrowDown size={12} /></button>
        {onRemove ? <button type="button" className="yp-ib yp-xs" aria-label="후보 빼기" onClick={onRemove}><X size={12} /></button> : null}</span> : null}</div>
    {can ? <div className="yp-seg2 yp-sm"><button type="button" className={thumb.mode === "img" ? "yp-on" : ""} onClick={() => onMode("img")}>이미지</button><button type="button" className={thumb.mode === "text" ? "yp-on" : ""} onClick={() => onMode("text")}>글 설명</button></div> : null}
    {thumb.mode === "img" ? thumb.path ? <ThumbView page={page} thumb={thumb} alt={`썸네일 후보 ${index + 1}`} />
      : <div className="yp-th-drop"><ImagePlus size={18} aria-hidden="true" /><span>png · jpg · gif · webp · 10MB</span>{can ? <button type="button" className="yp-btn yp-sm" disabled={busy} onClick={() => input.current?.click()}>{busy ? "올리는 중…" : "이미지 올리기"}</button> : null}</div>
      : <>
        <ThumbView page={page} thumb={thumb} alt={`썸네일 후보 ${index + 1}`} />
        <label className="yp-lbl yp-tl2" style={{ margin: 0 }}>화면</label>
        <textarea className="yp-in yp-sm2" rows={2} aria-label="화면 설명" value={thumb.screen ?? ""} readOnly={!can} placeholder="어떤 장면인가요?" onChange={event => onChange({ ...thumb, screen: event.target.value })} />
        <label className="yp-lbl yp-tl2" style={{ margin: 0 }}>큰 글자</label>
        <textarea className="yp-in yp-sm2" rows={2} aria-label="큰 글자" value={thumb.copy ?? ""} readOnly={!can} placeholder="예) 쓸 곳이 없었어요" onChange={event => onChange({ ...thumb, copy: event.target.value })} />
      </>}
    {thumb.mode === "img" && thumb.path && can ? <button type="button" className="yp-btn yp-sm" disabled={busy} onClick={() => input.current?.click()}>{busy ? "올리는 중…" : "다른 이미지 올리기"}</button> : null}
    <input ref={input} type="file" hidden accept="image/png,image/jpeg,image/gif,image/webp" onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; if (file) onUpload(file); }} />
    <TitleRuleNote rules={rules} text={thumb.copy ?? ""} thumb />
    <FitLine name={`썸네일 ${slotOf(index)}`} text={thumb.copy} fit={thumb.fit} dirKey={dirKey} can={can} onChange={onFit} />
    <SourceBox name={`썸네일 ${slotOf(index)}`} source={thumb.source} ours={thumb.copy ?? ""} ourGives={ourGives} thumb can={can} client={page.client} onChange={onSource} />
  </div>;
}
