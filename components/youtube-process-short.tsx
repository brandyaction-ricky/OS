"use client";
import { AdOptional } from "./ad-optional";
import { AdVideoEditing } from "./ad-video-editing";
import { auditAdVideo } from "@/lib/ad-video-editing.mjs";
import { VideoSceneImageGenerator } from "./video-scene-image-generator";
import { campaignTrackingUrl } from "@/lib/ad-campaign";
import { projectName } from "@/lib/youtube-process/project";
import { latestAdMeasurement } from "@/lib/youtube-process/ad-results";
import { AdResultsSection } from "./youtube-process-ads";
import { saveLatest } from "@/lib/save-latest";
import { AD_LOOKS, AD_LOOK_KEYS, AD_TOON_STYLE, shortformDiagramSchema } from "@/lib/shortform-production";
import { adLookTitle } from "@/lib/ad-web-short.mjs";
import { ShortformDiagramFields } from "./shortform-diagram-fields";
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Download, ExternalLink, ImagePlus, Plus, Sparkles, X, Youtube } from "lucide-react";
import { uploadYoutubeFile } from "@/lib/api-client";
import { AdDelivery } from "./ad-delivery";
import "./ad-production.css";
import { useUploadChannel } from "./youtube-channel-styles";
import { appealText, shortMissing, type YpShortBrief, type YpShortScene } from "@/lib/youtube-process/short";
import { scenesFromScript, scriptLines } from "@/lib/youtube-process/short-script";
import { JobLine, SendDialog, useStaffJob } from "./youtube-process-ai";
import { CostTag, useCostConfirm, useCostModels, voiceEstimate } from "./cost-notice";
import type { YpBundle, YpClient, YpFinalView, YpRenderView, YpShortPatch, YpShortView } from "./youtube-process-data";
import { GateBanner, LockedStep, stepAction, Subject, useLeaveGuard, YpFrame, YpSection, type YpPage } from "./youtube-process-frame";
import { CardFromProject } from "./youtube-process-card";

// 유튜브 공정 v1 숏폼 (owner decision 2026-10-21) on Codex's shortform render (PR #205): scenes with one image each become a
// 720×1280 MP4 on the render PC; longform clips become vertical shorts with their subtitles.
const REASON: Record<string, string> = {
  SHORTFORM_VOICE_TOO_LONG: "내레이션이 장면보다 길어요. 내레이션을 줄이거나 장면을 늘려 주세요.",
  SHORTFORM_CAPTION_TOO_LONG: "한 장면 자막이 너무 길어요. 네 줄 안으로 줄여 주세요.",
  SHORTFORM_CAPTION_TOO_FAST: "자막을 읽을 시간이 부족해요. 문구를 줄이거나 장면 시간을 늘려 주세요.",
  SHORTFORM_INPUT_CHANGED: "만드는 사이 내용이 바뀌었어요. 다시 만들어 주세요.",
  SHORTFORM_FILES_UNAVAILABLE: "이미지나 원본 파일을 열지 못했어요. 이미지를 다시 올리고 만들어 주세요.",
  SHORTFORM_DOWNLOAD_FAILED: "이미지나 원본 파일을 받지 못했어요. 다시 만들어 주세요.",
  SHORTFORM_RANGE_INVALID: "구간이 영상 길이를 넘어요. 구간을 다시 골라 주세요.",
  SHORTFORM_VOICE_REQUIRED: "광고는 장면마다 내레이션이 있어야 해요. 빈 장면의 내레이션을 써 주세요.",
  SHORTFORM_RUNTIME_MISSING: "영상 만드는 컴퓨터가 준비되지 않았어요. 관리자에게 알려 주세요.",
};
const working = (render: YpRenderView | null | undefined) => Boolean(render && ["backlog", "in_progress"].includes(render.status));
/** Feed-ad sizes made beside the 9:16 one (owner requests 2026-10-25): the view field, the button words, the player shape. */
const AD_SIZES = [
  { aspect: "1:1", key: "square", label: "정사각형 1:1", again: "정사각형", cls: "yp-vid1" },
  { aspect: "4:5", key: "portrait", label: "4:5 세로", again: "4:5", cls: "yp-vid45" },
] as const;
/** The latest 9:16 final (Shorts · Reels, the YouTube upload) and the latest of each feed-ad size, which sit beside it. */
export const latestFinals = (finals: YpFinalView[]) => {
  const last = (aspect?: "1:1" | "4:5") => finals.filter(final => final.aspect === aspect).at(-1) ?? null;
  return { vertical: last(), square: last("1:1"), portrait: last("4:5") };
};
/** One line for a render: waiting · making · done · stopped with its reason. */
export function RenderTag({ render }: { render: YpRenderView | null | undefined }) {
  if (!render) return null;
  if (render.status === "done") return <span data-render-id={render.id} className="yp-tag yp-ok">완성 · {render.duration}초</span>;
  if (render.status === "in_progress") return <span data-render-id={render.id} className="yp-tag yp-warn">만드는 중 (1~3분)</span>;
  if (render.status === "backlog") return <span data-render-id={render.id} className="yp-tag yp-acc">차례를 기다려요</span>;
  return <span data-render-id={render.id} className="yp-tag yp-bad" title={render.error ?? ""}>{REASON[render.error ?? ""] ?? "만들다 멈췄어요. 다시 만들어 보고, 또 멈추면 관리자에게 알려 주세요."}</span>;
}

/** The latest MP4 with its download (숏폼 제작 · 내보내기). */
export function ShortVideo({ page, final }: { page: YpPage; final: YpFinalView | null }) {
  const [src, setSrc] = useState<string | null>(null);
  const client = page.client, id = page.bundle?.project.id;
  useEffect(() => {
    let active = true;
    if (!client || !id || !final) { setSrc(null); return; }
    client.finalUrl(id, final).then(url => { if (active) setSrc(url); }, () => undefined);
    return () => { active = false; };
  }, [client, id, final]);
  if (!final) return null;
  const download = async () => {
    if (!client || !id) return;
    try { const url = final.source === "short" && final.runId ? await client.shortVideoUrl(id, final.runId, true) : src; if (url) window.location.assign(url); }
    catch (reason) { page.fail(reason); }
  };
  const size = AD_SIZES.find(item => item.aspect === final.aspect), cls = size?.cls ?? "yp-vid9";
  return <div className="yp-short-out">
    {src ? <video className={cls} src={src} controls preload="metadata" /> : <div className={cls} />}
    <div className="yp-row-btns"><span className="yp-muted" style={{ fontSize: 12 }}>v{final.v} · {size ? `${size.label} · ` : ""}{final.source === "short" ? "자동 제작" : final.name}{final.durationSeconds ? ` · ${final.durationSeconds}초` : ""}</span>
      <button type="button" className="yp-btn yp-sm" onClick={() => void download()}><Download size={14} /> MP4 내려받기</button></div>
  </div>;
}

const blank = (seconds: number): YpShortScene => ({ seconds, text: "", voice: "", note: "", asset: "" });
const move = <T,>(list: T[], from: number, to: number) => { const next = [...list]; const [item] = next.splice(from, 1); next.splice(to, 0, item); return next; };

/** 제작 of a 숏폼: 무엇을 만들까요 → 장면 (내 AI or 직접, one image each) → MP4 (render PC). Numbered after the sections before it. */
/**
 * 광고 브리프 on the 대본 step (로건 QA 10/30: it sat in 제작, after the script it should shape, so the script was rewritten). It is the
 * same record 제작 edits; the 대본 AI reads it.
 */
function CampaignLink({id,landing}:{id:string;landing:string}) {
  const url = campaignTrackingUrl(landing,id,"video");
  return <div className="yp-field">{url && <label className="yp-lbl">영상 광고 추적 주소<input className="yp-in" readOnly value={url} onFocus={e=>e.currentTarget.select()} /></label>}
    <a className="yp-lnk" href={`/content/images?campaign=${encodeURIComponent(id)}`}>이 캠페인으로 이미지 광고 만들기 →</a></div>;
}

export function AdBrief({ page, editable, onBrief }: { page: YpPage; editable: boolean; onBrief?: (brief: { evidence: string; product: string }) => void }) {
  const client = page.client, id = page.bundle!.project.id, fail = page.fail;
  const [brief, setBrief] = useState<YpShortBrief | null>(null);
  const [dirty, setDirty] = useState(false);
  const version = useRef(0), rev = useRef(0), timer = useRef<number | null>(null), queue = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => { if (client) client.short(id).then(view => { version.current = view.version; setBrief(view.brief); onBrief?.({ evidence: view.brief.evidence, product: view.brief.product }); }, fail); }, [client, id, fail, onBrief]);
  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);
  useLeaveGuard(dirty);
  if (!brief) return null;
  const save = (next: YpShortBrief) => {
    if (timer.current) { window.clearTimeout(timer.current); timer.current = null; }
    const at = rev.current;
    queue.current = queue.current.then(async () => {
      if (!client) return;
      try { const view = await client.saveShort(id, version.current, { brief: next }); version.current = view.version; if (rev.current === at) setDirty(false); } catch (reason) { fail(reason); }
    });
  };
  const edit = (key: "product" | "audience" | "goal" | "landingUrl" | "evidence" | "hypothesis" | "successCriterion" | "budget" | "appeal", value: string) => {
    rev.current += 1; const next = { ...brief, [key]: value };
    onBrief?.({ evidence: next.evidence, product: next.product }); setBrief(next); setDirty(true);
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => save(next), 1500);
  };
  const field = (key: Parameters<typeof edit>[0], label: string, placeholder: string, rows = 0) => <label className="yp-lbl" style={rows ? { gridColumn: "1 / -1" } : undefined}>{label}
    {rows ? <textarea className="yp-in" rows={rows} value={brief[key] ?? ""} readOnly={!editable} placeholder={placeholder} onChange={event => edit(key, event.target.value)} />
      : <input className="yp-in" value={brief[key] ?? ""} readOnly={!editable} placeholder={placeholder} onChange={event => edit(key, event.target.value)} />}</label>;
  return <div onBlur={() => { if (dirty) save(brief); }}><YpSection title="광고 설정" gq="저장한 상품 정보로 대본을 만들어요">
    <p className="yp-hint"><b>{brief.product}</b> · {brief.goal}</p>
    {field("appeal", "이번에 강조할 구매 이유 (선택)", "비워 두면 AI가 상품 근거에서 제안해요.", 2)}
    <details className="yp-more-fields" open={!brief.product || !brief.audience || !brief.goal || !brief.evidence || undefined}><summary>상품 정보 · 세부 설정 변경</summary>
    <div className="yp-g2">
      {field("product", "광고할 상품 · 서비스", "예) 강점 진단 결과지")}
      {field("audience", "누구에게", "예) 퇴근 후에도 할 일이 머리에 남는 30대 직장인")}
      {field("goal", "보고 나서 할 행동", "예) 프로필 링크에서 진단 받기")}
      {field("landingUrl", "연결할 페이지", "https://")}
      {field("evidence", "실제 근거와 출처", "상품 정보 · 사용을 허락받은 후기 · 실제 화면과 그 출처", 3)}
      {field("hypothesis", "검증할 가설", "어떤 메시지가 누구의 행동을 바꿀까요?")}
      {field("successCriterion", "성과 기준과 측정 기간", "예) 7일간 진단 시작당 비용 1만 원 이하")}
      {field("budget", "시험 예산", "예) 일 3만 원씩 7일")}
    </div><CampaignLink id={id} landing={brief.landingUrl} /></details></YpSection></div>;
}

export function ShortMake({ page, editable, n0 }: { page: YpPage; editable: boolean; n0: number }) {
  const project = page.bundle!.project;
  const client = page.client, id = project.id, fail = page.fail, reloadBundle = page.reload;
  const [view, setView] = useState<YpShortView | null>(null);
  const [brief, setBrief] = useState<YpShortBrief | null>(null);
  const [scenes, setScenes] = useState<YpShortScene[]>([]);
  const [manualScenes, setManualScenes] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState("");
  // Narration is company money (Fish): asked once per narration text in a popup with the estimate (owner request 2026-10-25).
  const cost = useCostConfirm(), { voice } = useCostModels(), voicePaid = useRef("");
  const [send, setSend] = useState(false);
  const editRev = useRef(0);
  const sceneOrder = useRef(0);
  const pendingImageSave = useRef<{index:number;assetId:string;order:number;snapshot:string} | null>(null);
  const [drawing, setDrawing] = useState<{index:number;snapshot:string;order:number} | null>(null);
  const saving = useRef<Promise<YpShortView | null> | null>(null);
  const currentView = useRef<YpShortView | null>(null);
  const draft = useRef<{brief:YpShortBrief;scenes:YpShortScene[]} | null>(null);
  const [saveState,setSaveState]=useState("");
  const apply = useCallback((next: YpShortView) => { sceneOrder.current++; setDrawing(null); setManualScenes(false); currentView.current=next; draft.current={brief:next.brief,scenes:next.scenes}; setView(next); setBrief(next.brief); setScenes(next.scenes); setDirty(false); }, []);
  const load = useCallback(async () => { if (!client) return; try { apply(await client.short(id)); } catch (reason) { fail(reason); } }, [client, id, apply, fail]);
  useEffect(() => { void load(); }, [load]);
  const job = useStaffJob(page, "short", load);
  const render = view?.render;
  // Every size's render is watched, so a square or 4:5 ad also shows its progress without a page refresh.
  const statuses = [view?.render, view?.square, view?.portrait].map(item => item?.status ?? "").join();
  useEffect(() => {
    if (!client || !/backlog|in_progress/.test(statuses)) return;
    const timer = window.setInterval(() => void client.short(id).then(next => {
      if ([next.render, next.square, next.portrait].map(item => item?.status ?? "").join() === statuses) return;
      setView(current => current ? { ...current, render: next.render, square: next.square, portrait: next.portrait } : next);
      void reloadBundle();
    }, () => undefined), 15_000);
    return () => window.clearInterval(timer);
  }, [client, id, statuses, reloadBundle]);

  const save = async (patch?: YpShortPatch):Promise<YpShortView|null> => {
    if (!client || !currentView.current || !draft.current) return null;
    // Explicit actions wait for the previous save; ordinary edits are drained by that save.
    if (saving.current) {
      const saved=await saving.current;
      if(!saved)return null;
      if(patch?.useAiScenes)return save(patch);
      return currentView.current;
    }
    const work=async()=>{
      let action=patch?.useAiScenes?patch:undefined;
      try{return await saveLatest(()=>{
        if(!draft.current||!currentView.current)return null;
        const payload=action??draft.current;
        if((payload.scenes??draft.current.scenes).some(scene=>scene.diagram&&!shortformDiagramSchema.safeParse(scene.diagram).success)){
          setSaveState("도식 글자를 채우면 저장됩니다");return null;
        }
        setSaveState("저장 중…");
        return {input:{version:currentView.current.version,payload},revision:editRev.current};
      },({version,payload})=>client.saveShort(id,version,payload),(next,rev)=>{
        currentView.current=next;setView(next);action=undefined;
        if(editRev.current!==rev)return false;
        draft.current={brief:next.brief,scenes:next.scenes};setBrief(next.brief);setScenes(next.scenes);setDirty(false);setSaveState("저장됨");return true;
      });}catch(reason){setSaveState("저장하지 못했어요. 다시 저장해 주세요");fail(reason);return null;}
    };
    saving.current=work();
    try{return await saving.current;}finally{saving.current=null;}
  };
  useEffect(()=>{
    if(!dirty)return;
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue="";};
    window.addEventListener("beforeunload",warn);
    const timer=window.setTimeout(()=>void save(),600);
    return()=>{clearTimeout(timer);window.removeEventListener("beforeunload",warn);};
    // save reads the latest refs; changes reschedule the idle save.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[dirty,brief,scenes]);
  if (!view || !brief) return <p className="yp-hint" role="status">숏폼을 불러오는 중이에요…</p>;
  const editBrief = (patch: Partial<YpShortBrief>, now = false) => {
    editRev.current += 1; const next = { ...brief, ...patch }; setBrief(next); draft.current={brief:next,scenes:draft.current?.scenes??scenes}; setDirty(true); setSaveState("저장 대기…");
    if (now) void save({ brief: next, scenes });
  };
  const editScenes = (next: YpShortScene[], now = false) => {
    editRev.current += 1; setScenes(next); draft.current={brief:draft.current?.brief??brief,scenes:next}; setDirty(true); setSaveState("저장 대기…");
    if (now) void save({ brief, scenes: next });
  };
  const upload = async (index: number, file: File, expected = { snapshot: JSON.stringify(draft.current?.scenes[index]), order: sceneOrder.current }) => {
    if (!client || !editable) throw new Error("지금은 장면을 바꿀 수 없어요.");
    const pending = pendingImageSave.current;
    if (pending && pending.index === index && pending.order === sceneOrder.current && pending.snapshot === expected.snapshot && draft.current?.scenes[index]?.assetId === pending.assetId) {
      setBusy(`img-${index}`);
      try { if (!await save()) throw new Error("저장하지 못했어요. 다시 적용을 눌러 저장을 재시도해 주세요."); pendingImageSave.current = null; setDrawing(null); }
      finally { setBusy(""); }
      return;
    }
    const unchanged = () => expected.order === sceneOrder.current && expected.snapshot === JSON.stringify(draft.current?.scenes[index]);
    if (!unchanged()) throw new Error("장면 내용이나 순서가 바뀌었어요. 이미지 만들기를 다시 열고 적용해 주세요.");
    setBusy(`img-${index}`);
    try {
      const image = await client.shortImage(id, file);
      if (!unchanged()) throw new Error("올리는 동안 장면이 바뀌었어요. 이미지를 적용하지 않았습니다. 장면을 다시 선택해 주세요.");
      setView(current => current ? { ...current, images: { ...current.images, [image.assetId]: { name: file.name, url: image.url } } } : current);
      editScenes(draft.current!.scenes.map((scene, at) => at === index ? { ...scene, assetId: image.assetId, diagram: undefined } : scene));
      pendingImageSave.current = {index,assetId:image.assetId,...expected};
      if (!await save()) throw new Error("이미지를 저장하지 못했어요. 다시 적용을 누르면 업로드 없이 저장을 재시도해요.");
      pendingImageSave.current = null; setDrawing(null);
    } finally { setBusy(""); }
  };
  const make = async (aspect: "9:16" | "1:1" | "4:5" = "9:16") => {
    if (!client) return;
    const voiceText = scenes.map(scene => scene.voice.trim()).join("\n").trim();
    if (voiceText && voicePaid.current !== voiceText) {
      const estimate = voiceEstimate(voiceText, voice);
      if (!await cost.confirm({ model: voice, amount: estimate.krw,
        detail: `${estimate.chars.toLocaleString("ko-KR")}자 · 이미 만든 문장은 다시 들지 않아요`, ok: "확인하고 만들기" })) return;
      voicePaid.current = voiceText;
    }
    setBusy(aspect);
    try {
      const saved = dirty ? await save() : view;
      if (!saved) return;
      await client.renderShort(id, saved.version, Boolean(voiceText), aspect);
      await load();
      // A reused or fast render may already be done before polling starts.
      await reloadBundle();
    } catch (reason) { fail(reason); } finally { setBusy(""); }
  };

  const requestScenePlan = async () => { if (!dirty || await save()) setSend(true); };
  const ad = brief.purpose === "ad";
  // 광고 A안 (owner decision 2026-10-30): the 대본 confirmed on the step before starts the scenes.
  const confirmed = page.bundle?.stages.shortScript.data.confirmed?.text ?? "";
  const fromScript = () => {
    if (ad && !brief.appeal.trim()) editBrief({ appeal: page.bundle?.stages.shortScript.data.insight || "" });
    editScenes(scenesFromScript(confirmed, brief.duration), true);
  };
  const missing = shortMissing(brief, scenes);
  if(ad && brief.adEditing === "dynamic") missing.push(...auditAdVideo(scenes, brief.duration).blockers);
  // 광고 화면 틀 (대표 12-09): the scenes in a short format's frame; the frame needs its fixed two-line title
  const look = ad && brief.look && brief.look !== "classic" ? brief.look : null, lookLines = adLookTitle(brief.lookTitle);
  if (look && (lookLines.length !== 2 || lookLines.some(line => line.length > 13))) missing.push("화면 틀의 제목을 두 줄로 써 주세요 (한 줄 13자 이하)");
  if (scenes.some(scene => scene.diagram && !shortformDiagramSchema.safeParse(scene.diagram).success)) missing.push("도식 글자 칸을 모두 채워 주세요");
  const hasVoice = scenes.some(scene => scene.voice.trim());
  const before = scenes.slice(0, -1).reduce((total, scene) => total + scene.seconds, 0);
  const finals = page.bundle?.finals ?? [];
  const made = latestFinals(finals);
  const field = (key: "product" | "audience" | "goal" | "landingUrl" | "evidence" | "hypothesis" | "successCriterion" | "budget", label: string, placeholder: string, need: boolean, rows = 0) => <label className="yp-lbl" style={rows ? { gridColumn: "1 / -1" } : undefined}>
    {label} {need ? <span className="yp-need">필수</span> : <span className="yp-opt">선택</span>}
    {rows ? <textarea className="yp-in" rows={rows} value={brief[key] ?? ""} readOnly={!editable} placeholder={placeholder} onChange={event => editBrief({ [key]: event.target.value })} />
      : <input className="yp-in" value={brief[key] ?? ""} readOnly={!editable} placeholder={placeholder} onChange={event => editBrief({ [key]: event.target.value })} />}</label>;
  const pageFields = <>{field("landingUrl", "연결할 페이지 · 내보내기에서 입력 가능", "https://", false)}{field("evidence", "실제 근거와 출처", "상품 정보 · 사용을 허락받은 후기 · 실제 화면과 그 출처", ad, 3)}</>;

  return <div onBlur={() => { if (dirty) void save(); }}>
    <p className="yp-hint" role="status">{dirty?(saveState||"변경 내용을 저장합니다"):saveState}</p>
    {dirty?<button type="button" className="yp-btn yp-sm" onClick={()=>void save()}>지금 저장</button>:null}
    <YpSection n={n0 + 1} title={ad ? "광고 설정" : "무엇을 만들까요"} gq={ad ? "앞 단계에서 저장한 내용을 사용해요" : "용도 · 길이 · 보는 사람 · 할 행동"} need>
      {ad && <p className="yp-hint"><b>{brief.product}</b> · {brief.duration}초 · {brief.goal}</p>}
      <details className="yp-more-fields" open={!ad || !brief.product || !brief.audience || !brief.goal || !brief.evidence || undefined}><summary>상품 정보 · 세부 설정 변경</summary>
      <div className="yp-row-btns" style={{ flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
        <div className="yp-seg2" role="group" aria-label="용도">{([["organic", "일반 콘텐츠"], ["ad", "광고"]] as const).map(([key, label]) =>
          <button key={key} type="button" className={brief.purpose === key ? "yp-on" : ""} disabled={!editable} onClick={() => editBrief({ purpose: key }, true)}>{label}</button>)}</div>
        <div className="yp-seg2" role="group" aria-label="길이">{([15, 30, 60] as const).map(seconds =>
          <button key={seconds} type="button" className={brief.duration === seconds ? "yp-on" : ""} disabled={!editable} onClick={() => editBrief({ duration: seconds }, true)}>{seconds}초</button>)}</div></div>
      <div className="yp-g2">
        {field("product", ad ? "광고할 상품 · 서비스" : "다룰 내용", ad ? "예) 강점 진단 결과지" : "예) 저녁마다 지치는 이유 한 가지", ad)}
        {field("audience", "누구에게", "예) 퇴근 후에도 할 일이 머리에 남는 30대 직장인", true)}
        {field("goal", "보고 나서 할 행동", "예) 프로필 링크에서 진단 받기", true, 1)}
        {ad ? <>{pageFields}{field("hypothesis","검증할 가설","어떤 메시지가 누구의 행동을 바꿀까요?",false)}
          {field("successCriterion","성과 기준과 측정 기간","예) 7일간 진단 시작당 비용 1만 원 이하",false)}
          {field("budget","시험 예산","예) 일 3만 원씩 7일",false)}</> : null}
      </div>
      {ad && <CampaignLink id={id} landing={brief.landingUrl} />}
      {ad ? null : <details className="yp-more-fields" open={Boolean(brief.landingUrl || brief.evidence)}><summary>연결 페이지 · 근거 더 쓰기 (선택)</summary><div className="yp-g2">{pageFields}</div></details>}
      </details>
      {ad && brief.appeal && <p className="ad-appeal-summary"><b>이번 광고의 구매 이유</b><span>{brief.appeal}</span></p>}
      <AdOptional enabled={ad} title={brief.appeal ? "구매 이유 수정" : "구매 이유 직접 입력 (AI 장면 구성 시 자동 제안)"}>
      {ad ? <div className="yp-field"><div className="yp-fld-h"><b>구매 이유</b> <span className="yp-need">필수</span><span className="yp-gq">하나만 써요</span></div>
        {view.appeals.length ? <div className="yp-ways">{view.appeals.map(appeal => { const text = appealText(appeal);
          return <button key={appeal.title} type="button" className={`yp-way${brief.appeal === text ? " yp-rec" : ""}`} disabled={!editable} onClick={() => editBrief({ appeal: text }, true)}>
            <b>{appeal.title}</b><span>{appeal.reason}</span><span>{appeal.basis === "evidence" ? "입력한 근거 있음" : "검증할 가설"} · {appeal.evidence || "추가 확인 필요"}</span></button>; })}</div> : null}
        <textarea className="yp-in" rows={2} aria-label="구매 이유" value={brief.appeal} readOnly={!editable} placeholder="예) 30분 만에 내 강점을 정리해 주는 결과지" onChange={event => editBrief({ appeal: event.target.value })} /></div> : null}
      </AdOptional>
    </YpSection>

    <YpSection n={n0 + 2} title="장면" gq={`${brief.duration}초 · 장면마다 이미지 한 장`} need>
      {ad && <AdVideoEditing brief={brief} scenes={scenes} editable={editable} onChange={adEditing => editBrief({ adEditing }, true)} />}
      {ad && <section className="ad-video-editing" aria-label="광고 화면 틀">
        <div><b>화면 틀</b><p className="yp-hint">같은 장면을 숏폼 포맷의 화면에 담아요. 세로 · 1:1 · 4:5 모두 같은 틀로 만들어요.</p></div>
        <div className="ad-video-editing-options" role="group" aria-label="화면 틀">
          {AD_LOOK_KEYS.map(key => <button key={key} type="button" className={`yp-btn${(look ?? "classic") === key ? " yp-pri" : ""}`} aria-pressed={(look ?? "classic") === key} disabled={!editable}
            onClick={() => editBrief({ look: key, ...(key !== "classic" && !brief.lookTitle?.trim() ? { lookTitle: adLookTitle(page.bundle?.stages.shortScript.data.headCopy ?? "").join("\n") } : {}) }, true)}>{AD_LOOKS[key][0]}</button>)}
        </div>
        <p className="yp-hint">{AD_LOOKS[look ?? "classic"][1]}{look ? ` · 장면 이미지는 가운데 정사각형에 들어가요${look === "toon" ? " (「AI 이미지 만들기」가 툰 그림체로 그려요)" : ""}` : ""}</p>
        {look && <textarea className="yp-in" rows={2} aria-label="화면 틀 제목" value={brief.lookTitle ?? ""} readOnly={!editable} placeholder={"화면 위에 고정되는 제목 · 두 줄\n(한 줄 13자 이하)"} onChange={event => editBrief({ lookTitle: event.target.value })} />}
      </section>}
      {editable && project.yp.gates.review.state !== "wait" ? (job.open || job.status?.job?.status === "blocked" ? <JobLine job={job} onRetry={() => void requestScenePlan()} />
        : !scenes.length ? <div className="yp-ways">
          {ad && <button type="button" className="yp-way yp-rec" onClick={() => void requestScenePlan()}><b><Sparkles size={14} /> AI로 장면·이미지 요청 채우기</b><span>확정 대본으로 구매 이유·자막·내레이션·이미지 요청까지 채워요. 생성할 이미지는 장면에서 확인합니다.</span></button>}
          <AdOptional enabled={ad} title="대본 그대로 채우기 · 직접 구성하기">
          {confirmed.trim() ? <button type="button" className="yp-way yp-rec" onClick={fromScript}><b>확정한 대본으로 채우기</b><span>대본 {scriptLines(confirmed).length}줄을 장면으로 나눠요. 이미지는 장면마다 넣어요</span></button> : null}
          <button type="button" className={`yp-way${confirmed.trim() ? "" : " yp-rec"}`} onClick={() => void requestScenePlan()}><b><Sparkles size={14} aria-hidden="true" /> 내 AI에게 맡기기 <CostTag kind="ai" /></b><span>{ad ? "구매 이유 후보와 " : ""}장면 · 자막 · 내레이션 · 필요한 이미지를 채워 줘요 (10분쯤)</span></button>
          <button type="button" className="yp-way" onClick={() => { setManualScenes(true); editScenes([blank(Math.round(brief.duration / 3)), blank(Math.round(brief.duration / 3)), blank(0)], true); }}><b>직접 쓰기</b><span>장면 세 개로 시작해요</span></button></AdOptional></div>
        : <div className="yp-row-btns" style={{ marginBottom: 10 }}><button type="button" className="yp-btn yp-sm" onClick={() => void requestScenePlan()}><Sparkles size={14} /> {ad ? "AI로 장면 다시 구성" : view.ai ? "내 AI로 다시 쓰기" : "내 AI에게 맡기기"} <CostTag kind="ai" /></button>
          {view.ai ? <span className="yp-aitag"><Sparkles size={11} aria-hidden="true" /> AI 초안 · {view.ai.by}</span> : null}</div>) : null}
      {view.aiScenes && editable ? <div className="yp-note yp-purple" role="status"><Sparkles size={16} className="yp-i" aria-hidden="true" /><div><b>AI 장면이 왔어요.</b> 이미 쓴 장면이 있어 바로 넣지 않았어요.
        {ad && brief.adEditing === "dynamic" && <p>내용이나 구도가 바뀐 장면은 이미지를 다시 선택해 주세요. 같은 장면의 이미지는 유지합니다.</p>}
        <button type="button" className="yp-lnk" onClick={() => void save({ useAiScenes: true })}>이 초안으로 바꾸기</button>
        <details><summary>초안 보기</summary><ol style={{ fontSize: 13 }}>{view.aiScenes.map((scene, index) => <li key={index}>{scene.seconds}초 · {scene.text}{scene.voice ? ` — “${scene.voice}”` : ""}</li>)}</ol></details></div></div> : null}
      {scenes.map((scene, index) => <Fragment key={index}><SceneRow compact={ad} showEditor={manualScenes} index={index} scene={scene} last={index === scenes.length - 1} remain={Math.max(0, brief.duration - before)} count={scenes.length}
        diagramsEnabled={page.demo || process.env.NEXT_PUBLIC_SHORTFORM_DIAGRAMS_ENABLED === "true"} image={scene.assetId ? view.images[scene.assetId] : undefined} editable={editable} busy={busy === `img-${index}`}
        onChange={patch => editScenes(scenes.map((row, at) => at === index ? { ...row, ...patch } : row))} onUpload={file => void upload(index, file).catch(fail)}
        onGenerate={() => setDrawing(drawing?.index === index ? null : {index,snapshot:JSON.stringify(draft.current?.scenes[index]),order:sceneOrder.current})}
        onMove={to => { sceneOrder.current++; editScenes(move(scenes, index, to), true); }} onRemove={() => { sceneOrder.current++; editScenes(scenes.filter((_, at) => at !== index), true); }} />
      {drawing?.index === index && editable ? <VideoSceneImageGenerator key={`${id}:${drawing.index}:${drawing.order}`} token={page.accessToken} demo={page.demo}
        target={{kind:"short",projectId:id,scene:drawing.index+1}} initialPrompt={`${look === "toon" ? `${AD_TOON_STYLE} ` : ""}${scenes[drawing.index].asset || scenes[drawing.index].text || scenes[drawing.index].voice}`}
        narration={scenes[drawing.index].voice || scenes[drawing.index].text} aspect={look ? "1:1" : "9:16"} disabled={Boolean(busy)} applyLabel={`${drawing.index+1}번 장면에 적용`}
        onApply={file => upload(drawing.index, file, drawing)} /> : null}</Fragment>)}
      {editable && scenes.length && scenes.length < 20 ? <button type="button" className="yp-btn yp-sm" onClick={() => editScenes([...scenes, blank(0)], true)}><Plus size={14} /> 장면 추가</button> : null}
      <p className="yp-hint">직접 만들었거나 허락받은 이미지만 올려요.</p>
    </YpSection>

    <YpSection n={n0 + 3} title="영상 만들기" gq={ad ? "세로 9:16 (광고는 1:1 · 4:5도)" : "세로 9:16"} need>
      {missing.length && editable ? <ul className="yp-hist" style={{ marginBottom: 8 }}>{missing.map(item => <li key={item}><span>○ {item}</span></li>)}</ul> : null}
      <div className="yp-row-btns" style={{ flexWrap: "wrap", marginBottom: 10 }}>
        {editable ? <button type="button" className="yp-btn yp-pri" disabled={missing.length > 0 || busy === "9:16" || working(render) || page.demo}
          onClick={() => void make()}>{busy === "9:16" ? "처리 중…" : render?.status === "done" ? "고친 내용으로 다시 만들기" : ad ? "세로 9:16 만들기" : "영상 만들기"}</button> : null}
        <RenderTag render={render} />
        {ad ? <AdOptional enabled title="다른 크기로 만들기 · 1:1 / 4:5">{AD_SIZES.map(size => <Fragment key={size.aspect}>
          {editable ? <button type="button" className="yp-btn" disabled={scenes.some(scene => scene.diagram) || missing.length > 0 || busy === size.aspect || working(view[size.key]) || page.demo}
            onClick={() => void make(size.aspect)}>{busy === size.aspect ? "처리 중…" : view[size.key]?.status === "done" ? `${size.again} 다시 만들기` : `${size.label} 만들기`}</button> : null}
          <RenderTag render={view[size.key]} /></Fragment>)}</AdOptional> : null}
        {/* 로건 QA 10/30: one tag for three buttons read as one button's; it is the voice, paid once whichever size goes first. */}
        {hasVoice && editable ? <CostTag kind="paid" what="음성 · 처음 한 번" amount={voiceEstimate(scenes.map(scene => scene.voice.trim()).join("\n").trim(), voice).krw} /> : null}
        {page.demo ? <span className="yp-muted" style={{ fontSize: 12 }}>데모에서는 영상을 만들지 않아요.</span> : null}</div>
      <div className="yp-row-btns" style={{ alignItems: "flex-start", flexWrap: "wrap", gap: 16 }}>
        <ShortVideo page={page} final={made.vertical} />
        {ad ? <><ShortVideo page={page} final={made.square} /><ShortVideo page={page} final={made.portrait} /></> : null}</div>
      {ad ? <p className="yp-hint">세로는 쇼츠 · 릴스용, 1:1 · 4:5는 피드 광고용이에요.</p> : null}
    </YpSection>
    <SendDialog page={page} task="short" open={send} onClose={() => setSend(false)} job={job} />
    {cost.element}
  </div>;
}

function SceneRow({ compact, showEditor, index, scene, last, remain, count, image, editable, busy, diagramsEnabled, onChange, onUpload, onGenerate, onMove, onRemove }: {
  compact?: boolean; showEditor?: boolean; index: number; scene: YpShortScene; last: boolean; remain: number; count: number; image?: { name: string; url: string }; editable: boolean; busy: boolean; diagramsEnabled: boolean;
  onChange: (patch: Partial<YpShortScene>) => void; onUpload: (file: File) => void; onGenerate: () => void; onMove: (to: number) => void; onRemove: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [preview,setPreview]=useState(false);
  return <div className="yp-scn">
    <button type="button" className="yp-scn-img" disabled={!editable || busy} onClick={() => input.current?.click()} aria-label={`장면 ${index + 1} 이미지 ${image ? "바꾸기" : "올리기"}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URLs from private storage */}
      {scene.diagram ? <span>세로 도식</span> : image ? <img src={image.url} alt={image.name} /> : <><ImagePlus size={18} aria-hidden="true" /><span>{busy ? "올리는 중…" : "이미지 올리기"}</span></>}</button>
    <div className="yp-scn-f">
      {editable && <button className="yp-btn yp-sm" type="button" disabled={busy} onClick={onGenerate} aria-label={`장면 ${index+1} AI 이미지 만들기`}><Sparkles size={14} aria-hidden="true" /> AI 이미지 만들기</button>}
      <button className="yp-btn yp-sm" type="button" aria-expanded={preview} onClick={()=>setPreview(!preview)}>장면 미리보기</button>
      {preview && <figure className="ad-scene-preview">{/* eslint-disable-next-line @next/next/no-img-element -- signed project asset */}
          {image && <img src={image.url} alt={image.name}/>}<figcaption>{scene.text || scene.voice || "입력한 자막이 여기에 표시됩니다."}</figcaption></figure>}
      {compact && <div className="ad-scene-copy"><span className="ad-auto-label">장면 {index + 1}</span><p>{scene.text || scene.voice}</p>{scene.asset && <small>이미지 요청 · {scene.asset}</small>}</div>}
      <AdOptional enabled={Boolean(compact)} open={showEditor} title="자막 · 내레이션 · 길이 수정">
      <div className="yp-scn-h"><span className="yp-n">{index + 1}</span>
        {last ? <span className="yp-tag">나머지 {Math.round(remain * 10) / 10}초</span>
          : <label className="yp-scn-sec"><input className="yp-in" type="number" min={1} max={60} step={0.5} value={scene.seconds} readOnly={!editable} aria-label={`장면 ${index + 1} 길이(초)`}
            onChange={event => onChange({ seconds: Math.max(0, Number(event.target.value) || 0) })} />초</label>}
        {scene.asset ? <span className="yp-gq">필요한 이미지: {scene.asset}</span> : null}<span className="yp-sp" />
        {editable ? <span className="yp-row-btns"><button type="button" className="yp-ib yp-xs" aria-label="위로" disabled={!index} onClick={() => onMove(index - 1)}><ArrowUp size={12} /></button>
          <button type="button" className="yp-ib yp-xs" aria-label="아래로" disabled={last} onClick={() => onMove(index + 1)}><ArrowDown size={12} /></button>
          {count > 1 ? <button type="button" className="yp-ib yp-xs" aria-label="장면 빼기" onClick={onRemove}><X size={12} /></button> : null}</span> : null}</div>
      {diagramsEnabled || scene.diagram ? <ShortformDiagramFields value={scene.diagram} duration={last?remain:scene.seconds} disabled={!editable} onChange={diagram=>onChange({diagram,...(diagram?{assetId:undefined}:{})})}/> : null}
      <textarea className="yp-in" rows={2} aria-label={`장면 ${index + 1} 자막`} value={scene.text} readOnly={!editable} maxLength={240} placeholder={scene.diagram?"화면 자막 (두 줄 안 · 도식 글자를 그대로 옮기지 말고 도식에 없는 한 줄)":"화면 자막 (네 줄 안)"} onChange={event => onChange({ text: event.target.value })} />
      <input className="yp-in" aria-label={`장면 ${index + 1} 내레이션`} value={scene.voice} readOnly={!editable} maxLength={1800} placeholder={compact ? "내레이션 (필수 · 1초에 6자 안팎)" : "내레이션 (선택 · 1초에 6자 안팎)"} onChange={event => onChange({ voice: event.target.value })} />
      </AdOptional>
    </div>
    <input ref={input} type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; if (file) onUpload(file); }} />
  </div>;
}

/** 내보내기 of a 숏폼 (in place of the YouTube upload): the approved MP4 to download, what goes with it, then 끝내기. */
export function ShortExportScreen({ header, page }: { header: ReactNode; page: YpPage }) {
  const [moving, setMoving] = useState(false);
  const [view, setView] = useState<YpShortView | null>(null);
  const project = page.bundle?.project;
  const client = page.client, id = project?.id;
  const [attempt, setAttempt] = useState(0);
  const [loadError, setLoadError] = useState(false);
  useEffect(() => {
    if (!client || !id) return;
    let active = true;
    client.short(id).then(
      next => { if (active) setView(next); },
      () => { if (active) setLoadError(true); },
    );
    return () => { active = false; };
  }, [client, id, attempt]);
  const { vertical: last, square, portrait } = latestFinals(page.bundle?.finals ?? []);
  const finish = async () => {
    if (!page.client || !project) return;
    setMoving(true);
    try { const next = await page.client.move(project.id, "done", project.version); page.setBundle(current => current ? { ...current, project: next } : current); }
    catch (reason) { page.fail(reason); } finally { setMoving(false); }
  };
  const isAd = project?.yp.topic.purpose==="ad";
  const action = isAd && project && ["upload","done"].includes(project.yp.stage) ? {kind:"status" as const,status:project.yp.adRelease?"집행 기록 완료":"집행 기록 대기"} : page.bundle ? stepAction(page, 5, project?.yp.stage === "done" ? { kind: "status", status: "끝난 영상" }
    : { kind: "button", label: "다 올렸으면 끝내기", reason: last ? "" : "최종본이 없어요", busy: moving, onClick: () => void finish() }) : null;
  return <YpFrame page={page} view={5} action={action} header={header} title="내보내기" sub={isAd ? "MP4를 내려받아 광고 관리자에 올리고, 집행을 기록해요." : "유튜브 쇼츠는 여기서 바로 올리고, 릴스 · 광고는 MP4를 내려받아 올려요. 다 올렸으면 끝내요."}>
    {page.bundle && project ? !["upload", "done"].includes(project.yp.stage) ? <LockedStep page={page} name="내보내기" /> : <>
      <GateBanner page={page} gate="review" />
      <Subject page={page} />
      <YpSection n={1} title="최종본" gq={square || portrait ? "대표 OK가 난 마지막 버전 · 세로와 피드 광고용" : "대표 OK가 난 마지막 버전"}>
        <div className="yp-row-btns" style={{ alignItems: "flex-start", flexWrap: "wrap", gap: 16 }}>
          <ShortVideo page={page} final={last} />
          <ShortVideo page={page} final={square} />
          <ShortVideo page={page} final={portrait} /></div>
        {last ? null : <p className="yp-pempty" style={{ padding: "14px 8px" }}>최종본이 아직 없어요. 최종 검토에서 만들거나 올려요.</p>}
        {square || portrait ? <p className="yp-hint">정사각형 · 4:5는 피드 광고용이에요. 내려받아 광고 관리자에 올려요.</p> : null}
      </YpSection>
      {isAd && view ? <AdDelivery path={project.yp.adSetup?.path} medium="video" headline={page.bundle.stages.shortScript.data.headCopy || projectName(project)}
        body={page.bundle.stages.upload.data.desc || page.bundle.stages.shortScript.data.text} cta={view.brief.goal} landing={view.brief.landingUrl}
        campaign={project.yp.adSetup?.campaign??project.id} aspects={project.yp.adSetup?.aspects??["9x16",...(square?["1x1" as const]:[]),...(portrait?["4x5" as const]:[])]}
        isTest={!!project.yp.isTest} release={project.yp.adRelease} measurement={latestAdMeasurement(page.bundle.stages.upload.data.ads ?? [])}
        save={async decision=>{if(!page.client)throw new Error("로그인이 필요해요.");await page.client.move(project.id,"done",project.version,decision);await page.reload();}}
        measure={async measurement=>{if(!page.client || !page.bundle)throw new Error("로그인이 필요해요.");const upload=page.bundle.stages.upload;
          const existing=upload.data.ads?.find(r=>r.from===measurement.from && r.to===measurement.to);
          await page.client.saveAdResult(project.id,upload.version,{entry:{id:existing?.id,from:measurement.from,to:measurement.to,spend:measurement.spend,impressions:measurement.impressions,clicks:measurement.clicks,purchases:measurement.purchases,revenue:measurement.revenue,plays3s:existing?.plays3s??0,note:existing?.note??"",measurement}});await page.reload();}}/>
        : isAd ? <section className="panel panel-pad-lg"><h2>집행 패키지</h2>
          {loadError ? <><p role="alert">광고 정보를 불러오지 못했어요.</p>
            <button className="secondary-button" onClick={() => { setLoadError(false); setAttempt(n => n + 1); }}>다시 불러오기</button></>
            : <p role="status">광고 정보를 불러오는 중이에요.</p>}</section> : <ShortYoutube page={page} last={last} />}
      {/* Only what was written for it (the older scene editor's brief); a 숏폼 made from its 대본 has none to show. */}
      {view && (view.brief.purpose === "ad" || view.brief.goal || view.brief.landingUrl) ? <YpSection n={3} title="광고 · 릴스로 올릴 때 같이 쓸 것">
        <dl className="yp-kv">
          <dt>용도</dt><dd>{view.brief.purpose === "ad" ? "광고" : "일반 콘텐츠"} · {view.brief.duration}초</dd>
          <dt>할 행동</dt><dd>{view.brief.goal || "—"}</dd>
          <dt>연결 페이지</dt><dd>{view.brief.landingUrl ? <a className="yp-lnk" href={view.brief.purpose==="ad" ? campaignTrackingUrl(view.brief.landingUrl,project.id,"video") : view.brief.landingUrl} target="_blank" rel="noreferrer">{view.brief.purpose==="ad" ? campaignTrackingUrl(view.brief.landingUrl,project.id,"video") : view.brief.landingUrl}</a> : "—"}</dd>
          {view.brief.purpose === "ad" ? <><dt>구매 이유</dt><dd style={{ whiteSpace: "pre-wrap" }}>{view.brief.appeal || "—"}</dd></> : null}
        </dl>
        <p className="yp-hint">광고 문구와 연결 페이지의 약속이 맞는지 올리기 전에 한 번 더 봐요.</p>
      </YpSection> : null}
      {project.yp.topic.purpose === "ad" || view?.brief.purpose === "ad" ? <details><summary>이전 기간별 성과</summary><AdResultsSection page={page} n={4} /></details> : null}
      {/* 카드뉴스 (설계서 2026-10-30): a confirmed 대본 also makes an Instagram 카드뉴스. */}
      {view?.brief.purpose !== "ad" && project.yp.topic.purpose !== "ad" ? <CardFromProject page={page} /> : null}
    </> : null}
  </YpFrame>;
}

/** 내보내기 › 유튜브 쇼츠 (owner request 2026-10-25): my AI writes the title and description, the PD edits them, and the MP4 goes up as a Short. */
function ShortYoutube({ page, last }: { page: YpPage; last: YpFinalView | null }) {
  const project = page.bundle!.project;
  const upload = page.bundle!.stages.upload;
  const run = upload.data.run;
  const [form, setForm] = useState({ title: upload.data.title ?? "", desc: upload.data.desc, privacy: upload.data.privacy });
  const [dirty, setDirty] = useState(false);
  const [send, setSend] = useState(false);
  // 다채널 2단계: the YouTube channel picked here, else the video's channel card's.
  const { rows: channels, chosen, pick, account } = useUploadChannel(project.yp.topic.channel);
  const [step, setStep] = useState("");
  const job = useStaffJob(page, "short-copy", () => void page.reload());
  useEffect(() => { if (!dirty) setForm({ title: upload.data.title ?? "", desc: upload.data.desc, privacy: upload.data.privacy }); }, [upload.data, dirty]);
  const save = async (patch: Record<string, unknown> = form) => {
    if (!page.client) return false;
    try {
      const result = await page.client.saveStage(project.id, "upload", upload.version, patch);
      page.setBundle(current => current ? { ...current, project: result.project, stages: { ...current.stages, upload: result.stage } } : current);
      setDirty(false); return true;
    } catch (reason) { page.fail(reason); return false; }
  };
  const edit = (patch: Partial<typeof form>) => { setForm(current => ({ ...current, ...patch })); setDirty(true); };
  const go = async () => {
    if (!page.client || !last) return;
    page.setError("");
    try {
      if (dirty && !(await save())) return;
      setStep("영상을 준비하는 중");
      const url = await page.client.finalUrl(project.id, last);
      const response = url ? await fetch(url) : null;
      if (!response?.ok) throw new Error("저장된 최종본을 불러오지 못했어요.");
      const file = new File([await response.blob()], "short.mp4", { type: "video/mp4" });
      const session = await page.client.uploadSession(project.id, { fileName: file.name, fileSize: file.size, mimeType: file.type, ...account });
      const video = await uploadYoutubeFile(session.uploadUrl, file, percent => setStep(`유튜브로 보내는 중 ${percent}%`));
      setStep("결과를 기록하는 중");
      await page.client.uploadComplete(project.id, { videoId: video.id, ...account });
      await page.reload();
    } catch (reason) { page.fail(reason); } finally { setStep(""); }
  };
  const draft = upload.data.descBy;
  const draftWaiting = Boolean(draft && (form.desc !== draft.draft || (draft.title && form.title !== draft.title)));
  const missing = !last ? "최종본이 없어요" : !form.title.trim() ? "제목을 써 주세요" : !form.desc.trim() ? "설명을 써 주세요" : page.demo ? "데모에서는 올리지 않아요" : !channels.length ? "유튜브 채널을 연결해 주세요" : !chosen ? "올릴 유튜브 채널을 골라 주세요 (이 영상 채널의 연결이 없어요)" : "";
  return <YpSection n={2} title="유튜브에 올리기" gq={run?.status === "done" ? "올렸어요" : "제목 · 설명을 다듬고 올려요"} extra={run?.status === "done" ? null
    : <button type="button" className="yp-btn yp-sm yp-pri" disabled={page.demo || job.open} onClick={() => setSend(true)}><Sparkles size={14} /> 내 AI로 제목 · 설명 쓰기</button>}>
    {job.open || job.status?.job?.status === "blocked" ? <JobLine job={job} onRetry={() => setSend(true)} /> : null}
    {run?.status === "done" ? <div className="yp-note yp-ok" role="status"><Youtube size={16} className="yp-i" aria-hidden="true" /><div><b>유튜브에 올렸어요</b> · {form.title}
      {run.videoUrl ? <> · <a className="yp-lnk" href={run.videoUrl} target="_blank" rel="noreferrer">유튜브에서 보기 <ExternalLink size={12} /></a></> : null}</div></div> : <>
      {draftWaiting && draft ? <div className="yp-note"><div>AI 초안이 왔어요. 쓴 내용은 그대로 뒀어요.
        <button type="button" className="yp-lnk" onClick={() => edit({ desc: draft.draft, ...(draft.title ? { title: draft.title } : {}) })}>이 초안으로 바꾸기</button></div></div> : null}
      <label className="yp-lbl" style={{ display: "block" }}>제목 <span className="yp-gq">쇼츠 제목 · 100자 이내</span>
        <input className="yp-in" value={form.title} maxLength={100} onChange={event => edit({ title: event.target.value })} onBlur={() => { if (dirty) void save(); }} /></label>
      <label className="yp-lbl" style={{ display: "block" }}>설명 <span className="yp-gq">마지막 줄 #해시태그는 태그로도 들어가요</span>
        <textarea className="yp-in" rows={5} value={form.desc} maxLength={5000} onChange={event => edit({ desc: event.target.value })} onBlur={() => { if (dirty) void save(); }} /></label>
      <div className="yp-savebar">
        <label className="yp-lbl" style={{ margin: 0 }}>공개 범위 <select className="yp-in" value={form.privacy} onChange={event => { const privacy = event.target.value as typeof form.privacy; edit({ privacy }); void save({ ...form, privacy }); }}>
          <option value="private">비공개</option><option value="unlisted">일부 공개</option><option value="public">공개</option></select></label>
        {channels.length > 1 || (channels.length > 0 && !chosen) ? <select className="yp-in" value={chosen?.channelId ?? ""} onChange={event => pick(event.target.value)} aria-label="유튜브 채널">{chosen ? null : <option value="">올릴 채널 고르기</option>}{channels.map(row => <option key={row.channelId} value={row.channelId}>{row.accountName}</option>)}</select>
          : chosen ? <span className="yp-muted">채널: {chosen.accountName}</span> : null}
        <span className="yp-sp" />
        {missing ? <span className="yp-hint">{missing}</span> : null}
        <button type="button" className="yp-btn yp-pri" disabled={Boolean(missing) || Boolean(step)} onClick={() => void go()}><Youtube size={14} /> {step || "유튜브에 올리기"}</button><CostTag kind="youtube" />
      </div>
      <p className="yp-hint">공개는 올린 뒤 스튜디오에서 해요.</p>
    </>}
    <SendDialog page={page} task="short-copy" open={send} onClose={() => setSend(false)} job={job} />
  </YpSection>;
}

/** What the 대표 decides on for a 숏폼's 최종 검토: the vertical MP4, what it was made for, and the open feedback. */
export function ShortConfirmDetail({ client, bundle, open }: { client: YpClient; bundle: YpBundle; open: number | null }) {
  const [src, setSrc] = useState<string | null>(null);
  const [view, setView] = useState<YpShortView | null>(null);
  const { vertical: final, square, portrait } = latestFinals(bundle.finals);
  const ads = [square && `정사각형 v${square.v}`, portrait && `4:5 v${portrait.v}`].filter(Boolean).join(" · ");
  const id = bundle.project.id;
  useEffect(() => {
    let active = true;
    if (final) client.finalUrl(id, final).then(url => { if (active) setSrc(url); }, () => undefined);
    client.short(id).then(next => { if (active) setView(next); }, () => undefined);
    return () => { active = false; };
  }, [client, id, final]);
  return <div className="yp-g2" style={{ marginBottom: 12, alignItems: "start" }}>
    {src ? <video className="yp-vid9" src={src} controls preload="metadata" /> : <div className="yp-vid9" />}
    <dl className="yp-kv" style={{ gridTemplateColumns: "96px minmax(0,1fr)" }}>
      <dt>최종본</dt><dd>{final ? `v${final.v} · ${final.source === "short" ? "자동 제작" : final.name}${final.durationSeconds ? ` · ${final.durationSeconds}초` : ""}` : "—"}{ads ? ` · 함께 만든 것: ${ads}` : ""}</dd>
      <dt>용도</dt><dd>{view ? `${view.brief.purpose === "ad" ? "광고" : "일반 콘텐츠"} · ${view.brief.duration}초` : "—"}</dd>
      <dt>할 행동</dt><dd>{view?.brief.goal || "—"}</dd>
      <dt>연결 페이지</dt><dd>{view?.brief.landingUrl || "—"}</dd>
      {view?.brief.purpose === "ad" ? <><dt>구매 이유</dt><dd style={{ whiteSpace: "pre-wrap" }}>{view.brief.appeal || "—"}</dd><dt>근거</dt><dd style={{ whiteSpace: "pre-wrap" }}>{view.brief.evidence || "—"}</dd></> : null}
      <dt>남은 피드백</dt><dd>{open === null ? "—" : `${open}개`}</dd>
    </dl>
  </div>;
}
