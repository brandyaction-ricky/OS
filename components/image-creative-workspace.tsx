"use client";
import { CanonRail } from "./canon-rail";
import Link from "next/link";
import "./image-creative-workspace.css";
import type { ImageFlowPreview } from "@/lib/image-creative/flow-preview";
import { AdDelivery } from "./ad-delivery";
import {demoImageKey as key, loadDemoImages as loadDemo, demoImageRow as projectRow} from "./image-creative-demo";
import "./ad-production.css";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { AdSourceStudio } from "./ad-source-studio";
import { useSession } from "./session-provider";
import { apiRequest } from "@/lib/api-client";
import { CREATIVE_SIZES, IMAGE_FORMATS, IMAGE_FORMAT_IDS, WAREHOUSE_FORMAT_IDS, isImageFormat, isWarehouseFormat, recommendImageFormats, type ImageFormatId } from "@/lib/image-creative/formats";
import { activeImageWinner, attachReferencePhoto, imageExperimentCandidateIds, imageExperimentSummary, latestImageExperimentBatch, recordImageWinner, approveImageFormat, formatApprovalKey, startImageCopyBatch, reviewImageBatch, returnImageReview, canSaveImageBrief, sameImageBrief, createImageBatch, reviseImageDesign, applyImagePromptEdit, type ImageDesign, emptyImageCreative, productionBrief, imageCreativePrompt, imageBriefProblems, type ImageBatchRequest, type ImageCreativeState, type CreativeVariant, type ImageAsset } from "@/lib/image-creative/model";
import { LocalConnect, useLocalRender } from "./myin-local-render";
import { GuidedImageCreative, type ImagePreviewProduct } from "./guided-image-creative";
import { ImageReferenceSteps } from "./reference-image-creation";
import { photoSubjectBox } from "@/lib/image-creative/subject-box";
import { ImageFormatSample } from "./image-format-choice";
import { ImageFormatLibrary } from "./image-format-library";
import { FormatBoard, ImageApprovalBatch, targetNames, type MachineRender, type RenderTarget, type ReviewStep, type ReferenceGenerationRun } from "./image-approval-batch";
import type { ImageEditProposal } from "./image-prompt-editor";
import { ImageDesignEditor, LegacyPreview } from "./image-design-editor";
import { downloadWarehouseSelection } from "@/lib/image-creative/warehouse-output";
import { changeDemoImageTrash, type ImageTrashProject } from "@/lib/image-creative/project-trash";
import { ImageProjectTrash,ImageProjectTrashConfirm } from "./image-project-trash";
import { ImageSavedSteps } from "./image-saved-steps";

type Asset = ImageAsset & { url:string; credit?:import("@/lib/myin-photo-sources").PhotoCredit };
export type ImageProjectRow = {step?:number;released?:boolean;isTest?:boolean; id:string; title:string; version:number; archivedAt?:string|null; updatedAt?:string; experiment?: ReturnType<typeof imageExperimentSummary> };
type Project = ImageProjectRow;
export type ImageProjectBundle = {
  project: Project; state: ImageCreativeState; assets: Asset[];
  jobs: { requestedAt?:string; phase?: "formats" | "copy"; currentInput?: boolean; id: string; status: string; processing?:boolean; target?: RenderTarget; model?: string; executor?:string; failReason?: string }[];
  renders?: MachineRender[]; rendered?: Record<string, string>; reviewable?: Record<string,string>; referenceRun?: ReferenceGenerationRun;
};
const jobLabels: Record<string, string> = { backlog: "AI 작업 대기", active: "AI 작업 중", done: "시안 준비 완료", blocked: "AI 작업 중단" };
const jobReadError = "작업 상태를 불러오지 못했어요. 상태 새로고침으로 다시 확인해 주세요.";
type Mode = ImageBatchRequest["mode"];
const modes: { id: Mode; title: string; hint: string }[] = [
  { id: "initial", title: "포맷부터 시작", hint: "포맷 추천과 첫 시안" },
  { id: "appeal", title: "소구점 비교", hint: "포맷·이미지 고정" },
  { id: "copy", title: "카피 비교", hint: "선택한 소구점 고정" },
  { id: "image", title: "이미지 비교", hint: "포맷·소구·카피 고정" },
  { id: "standalone", title: "독립 제작", hint: "다른 시안과 연결 없이" },
];
const fields = [
  ["brand", "브랜드명", "광고에 표시할 브랜드 이름"],
  ["objective", "소재 목표", "예: 무료 진단 시작"], ["funnel", "퍼널", "예: 무료 진단 유입"],
  ["audience", "대상", "예: 일에 맞는 강점을 찾는 직장인"], ["product", "상품", "예: 강점 진단"],
  ["offer", "제공 내용", "고객이 실제 받는 내용"],
  ["facts", "확인된 내용", "상품과 고객에 대해 확인한 내용"],
] as const;
const blankCopy = { appeal: "", headline: "", body: "", cta: "" };

export function ImageCreativeWorkspace({previewProducts, localDirectionPlanner=false, flowPreview}: {previewProducts?:ImagePreviewProduct[];localDirectionPlanner?:boolean;flowPreview?:ImageFlowPreview} = {}) {
  const { demo, accessToken } = useSession();
  const linkedProject = useRef("");
  const [showTools, setShowTools] = useState(false);
  // 광고 소재 만들기 (대표 2026-12-15 「살려줘, 이미지 광고 쪽에서 들어가게」): the studio that lived on 내 광고 opens here now.
  const [sources, setSources] = useState(false);
  const [experimentList,setExperimentList] = useState(false);
  const [listReady,setListReady] = useState(false);
  const [trashOpen,setTrashOpen] = useState(false);
  const [trashProjects,setTrashProjects] = useState<ImageTrashProject[]>([]);
  const [trashTarget,setTrashTarget] = useState<ImageTrashProject>();
  const [wizardEpoch, setWizardEpoch] = useState(0);
  const [editingId, setEditingId] = useState("");
  const [generatingReference,setGeneratingReference]=useState<string>();
  const [showSafeZone, setShowSafeZone] = useState(false);
  const previewBlobs = useRef(new Map<string, Blob>());
  const [manual, setManual] = useState(blankCopy);
  const [fixFormatInputs, setFixFormatInputs] = useState(false);
  const [projects,setProjects] = useState<Project[]>([]); const [bundle,setBundle] = useState<ImageProjectBundle|null>(null);
  const [target, setTarget] = useState<RenderTarget>("render-pc");
  const [showConnect, setShowConnect] = useState(false);
  const local = useLocalRender(accessToken, Boolean(bundle && !demo && target === "local"));
  const [title,setTitle] = useState(""); const [brief,setBrief] = useState(emptyImageCreative().brief);
  const [projectToOpen, setProjectToOpen] = useState("");
  const [mode,setMode] = useState<Mode>("initial"); const [count,setCount] = useState(5); const [formatIds,setFormatIds] = useState<ImageFormatId[]>([]);
  const [copyFields,setCopyFields] = useState<Array<"headline"|"body"|"cta">>(["headline"]);
  const [result,setResult] = useState(""); const [message,setMessage] = useState(""); const [error,setError] = useState(""); const [busy,setBusy] = useState(false);
  const [assetPaths,setAssetPaths] = useState<string[]>([]); const [size,setSize] = useState<CreativeVariant["size"]>("portrait");
  const saved = bundle?.state;
  const sourceBatch = saved?.batches.find(row => row.variantIds.includes(saved.selectedId)) ?? saved?.batches.at(-1);
   const editing = saved?.variants.find(v => v.id === editingId);
  const refFlow = !showTools && saved?.formatRecommendation?.referenceFirst;
  const firstDraft = refFlow && saved?.batches.length === 1 && !saved.batches[0].review?.copy &&
    !saved.batches[0].review?.history.some(h=>h.step==="copy" && h.decision==="approved");
  const refReview = refFlow && saved?.batches.at(-1)?.review;
  const baselineId = saved?.experiment ? saved.formatApproval?.request.baseId ?? activeImageWinner(latestImageExperimentBatch(saved),saved)?.variantId ?? saved.selectedId : saved?.selectedId;
  const selected = saved?.variants.find(v=>v.id===baselineId);
  const experiment = saved && imageExperimentSummary(saved);
  const currentRound = saved && latestImageExperimentBatch(saved);
  const recommendations = useMemo(()=>recommendImageFormats(brief, assetPaths.length > 0, size),[brief,assetPaths,size]);
  const displayedFormats=[...recommendations.filter(r=>!isWarehouseFormat(r.id)),...formatIds.filter(id=>!isWarehouseFormat(id)&&!recommendations.some(r=>r.id===id)).map(id=>({id,name:IMAGE_FORMATS[id].name,reason:IMAGE_FORMATS[id].when,needsAsset:IMAGE_FORMATS[id].assetRequired,status:IMAGE_FORMATS[id].status,score:0}))];
  const canCompareFormats = ["initial","standalone"].includes(mode) && formatIds.length > 1 && formatIds.every(isWarehouseFormat);
  const compareFormats = canCompareFormats && fixFormatInputs;
  const formatCountProblem = !compareFormats && ["initial", "standalone"].includes(mode) && formatIds.length > count ? `선택한 포맷 ${formatIds.length}개마다 최소 1장씩 필요해요. 후보 수를 ${formatIds.length}개 이상으로 늘려 주세요.` : "";
  const freshAppeal = mode === "appeal" && !saved?.variants.length && Boolean(saved?.formatRecommendation);
  const isNew = mode === "initial" || mode === "standalone" || freshAppeal;
  const request: ImageBatchRequest = { mode, count: compareFormats ? formatIds.length : count, ...(compareFormats ? { compareFormats: true as const } : {}), ...(isNew?{assetPaths,size}:mode==="image"?{assetPaths}:{}), ...(selected && !isNew?{baseId:selected.id}:{}), ...(isNew?{formatIds}:{}), ...(mode==="copy"?{copyFields: selected && isWarehouseFormat(selected.formatId) ? copyFields.filter(field=>field!=="cta") : copyFields}:{}) };
  const prompt = useMemo(()=>{ try { return saved ? imageCreativePrompt(saved,request) : ""; } catch { return ""; } },[saved,mode,count,selected,formatIds,copyFields,assetPaths,size,compareFormats]); // eslint-disable-line react-hooks/exhaustive-deps
  const selectedReviewed = selected && saved?.batches.some(b=>b.variantIds.includes(selected.id) && b.review?.final);
  const boardFormats = isNew ? formatIds : (selected ? [selected.formatId] : []);
  let approvalKey = "";
  let approvalProblem = saved ? imageBriefProblems(saved.brief,saved.formatRecommendation?.appealFirst).join(" · ") : "작업을 먼저 만들어 주세요.";
  if (saved && !sameImageBrief(brief,saved.brief)) approvalProblem = "수정한 상품·고객 정보를 먼저 저장해 주세요.";
  else if (saved && !boardFormats.length) approvalProblem = "광고 디자인을 먼저 선택해 주세요.";
  else if (saved && !isNew && !selectedReviewed) approvalProblem = "최종 검수를 마친 기준 시안을 먼저 선택해 주세요.";
  if (saved && (isNew || selectedReviewed) && boardFormats.length && imageBriefProblems(saved.brief,saved.formatRecommendation?.appealFirst).length===0 && JSON.stringify(brief) === JSON.stringify(saved.brief)) {
    try { approvalKey = formatApprovalKey(saved, request); } catch (issue) { approvalProblem = issue instanceof Error ? issue.message : "포맷과 사진 선택을 확인해 주세요."; }
  }
  const approved = Boolean(approvalKey && saved?.formatApproval?.key === approvalKey);
  const directPossible = approved && isNew && boardFormats.every(isWarehouseFormat) && request.count === boardFormats.length &&
    (boardFormats.length === 1 || request.compareFormats === true);
  const manualLimits = Object.fromEntries((["headline","body","cta"] as const).map(field => [field, Math.min(...boardFormats.map(id => IMAGE_FORMATS[id].limits[field]))])) as Record<"headline"|"body"|"cta",number>;
  const manualTooLong = (["headline","body","cta"] as const).some(field => manual[field].length > manualLimits[field]);
  const readList = async (signal?:AbortSignal) => {
    if (!demo && !accessToken) return;
    const list = new URLSearchParams(window.location.search).get("view") === "tests" ? "?experiment=true" : "";
    const rows = demo ? loadDemo().filter(row=>!row.project.archivedAt).map(projectRow) : (await apiRequest<{projects:Project[]}>("/api/v1/content/image-creatives"+list,{token:accessToken,signal})).projects;
    if (signal?.aborted) return;
    setProjects(rows);
    setListReady(true);
  };
  useEffect(()=>{
    const controller = new AbortController();
    setListReady(false);
    setProjects([]);
    void readList(controller.signal).catch(e=>{
      if (!controller.signal.aborted) setError(e instanceof Error?e.message:"목록을 불러오지 못했어요.");
    });
    return ()=>controller.abort();
  },[demo,accessToken]); // eslint-disable-line react-hooks/exhaustive-deps
  function selectToolFormats(ids: ImageFormatId[]) {
    if (ids.some(isWarehouseFormat)) setSize("portrait");
    if (mode !== "standalone" && mode !== "initial") setMode("initial");
    setFormatIds(ids);
    if (ids.length && ids.every(isWarehouseFormat)) { setFixFormatInputs(ids.length > 1); setCount(ids.length); if (ids.length > 1) setAssetPaths(old => old.slice(0,1)); }
    if (!ids.length) { setFixFormatInputs(false); setCount(5); }
  }
  const toggleFormat = (id: ImageFormatId) => selectToolFormats(formatIds.includes(id) ? formatIds.filter(item => item !== id) : [...formatIds,id]);
  function focusToolField(id: string) {
    const element = document.getElementById(id);
    element?.focus({preventScroll:true});
    element?.scrollIntoView({block:"center"});
  }
  const applyBundle=(next:ImageProjectBundle,expectedVersion?:number)=>{
    if(demo) {
      const previous=loadDemo().find(row=>row.project.id===next.project.id);
      if(previous?.project.archivedAt || next.project.archivedAt) throw new Error("휴지통에 있는 프로젝트입니다. 먼저 복구해 주세요.");
      if(previous && previous.project.version>next.project.version) throw new Error("다른 창에서 바뀌었어요. 프로젝트를 다시 열어 주세요.");
    }
    if (next.project.id !== bundle?.project.id) {
      rememberProject(next.project.id);
      setProjectToOpen(next.project.id);
      setTarget("render-pc"); setShowConnect(false); setFormatIds([]); setMode("initial"); setSize("portrait"); setCount(5); setResult("");
      setEditingId(""); setShowSafeZone(next.state.variants.some(v=>v.size==="story") || Boolean(next.state.adSetup?.aspects.includes("9x16"))); setManual(blankCopy); setFixFormatInputs(false); setCopyFields(["headline"]); setAssetPaths([]); previewBlobs.current.clear();
      const pending = next.state.formatApproval?.request;
      if (pending) {
        setMode(pending.mode); setFormatIds((pending.formatIds || []).filter(isImageFormat)); setCount(pending.count); setSize(pending.size || "portrait");
        setFixFormatInputs(Boolean(pending.compareFormats)); setAssetPaths(pending.assetPaths || []); setCopyFields(pending.copyFields || ["headline"]);
      }
    }
    if (demo) {
      const stored = loadDemo();
      const previous = stored.find(item=>item.project.id===next.project.id);
      if (expectedVersion!==undefined && previous?.project.version!==expectedVersion)
        throw new Error("다른 창에서 기획을 수정했어요. 프로젝트를 다시 열어 주세요.");
      if (!previous || previous.project.version!==next.project.version || previous.assets.length!==next.assets.length) {
        next = {...next,project:{...next.project,updatedAt:new Date().toISOString()}};
      }
      const all = [next,...stored.filter(item=>item.project.id!==next.project.id)];
      try { localStorage.setItem(key,JSON.stringify(all)); }
      catch { throw new Error("브라우저 저장 공간이 부족해요. 더 작은 이미지를 사용해 주세요."); }
      setProjects(all.filter(row=>!row.project.archivedAt).map(projectRow));
    }
    setBundle(next);
    // A photo/job refresh must not overwrite unsaved input for this same project.
    setBrief(current => bundle?.project.id === next.project.id && sameImageBrief(bundle.state.brief, next.state.brief) ? current : next.state.brief);
    setAssetPaths(old=>old.filter(path=>next.assets.some(asset=>asset.path===path)));
  };
  const inFlight = useRef(false);
  const run=async(fn:()=>Promise<void>)=>{if(inFlight.current)return;inFlight.current=true;setBusy(true);setError("");setMessage("");try{await fn();}catch(e){setError(e instanceof Error?e.message:"작업을 완료하지 못했어요.");}finally{inFlight.current=false;setBusy(false);}};
  const showTrash=()=>void run(async()=>{
    const rows=demo ? loadDemo().filter(row=>row.project.archivedAt).map(row=>row.project)
      : (await apiRequest<{projects:ImageTrashProject[]}>("/api/v1/content/image-creatives/trash",{token:accessToken})).projects;
    setTrashProjects(rows);setTrashOpen(true);
  });
  const changeTrash=(project:ImageTrashProject,action:"trash"|"restore")=>void run(async()=>{
    let changed:ImageTrashProject;
    let jobsCancelled=true;
    if(demo) {
      const all=changeDemoImageTrash(loadDemo(),project.id,project.version,action);
      try {localStorage.setItem(key,JSON.stringify(all));} catch {throw new Error("브라우저에 저장하지 못했어요. 기존 프로젝트는 유지됩니다.");}
      changed=all.find(row=>row.project.id===project.id)!.project;
      setProjects(all.filter(row=>!row.project.archivedAt).map(projectRow));
    } else {
      const result=await apiRequest<{project:ImageTrashProject;jobsCancelled:boolean}>(`/api/v1/content/image-creatives/${encodeURIComponent(project.id)}/trash`,{
        method:"POST",token:accessToken,body:JSON.stringify({action,version:project.version})});
      changed=result.project;jobsCancelled=result.jobsCancelled;
      setProjects(rows=>rows.filter(row=>row.id!==project.id));
    }
    setTrashProjects(rows=>action==="trash" ? [changed,...rows.filter(row=>row.id!==project.id)] : rows.filter(row=>row.id!==project.id));
    setTrashTarget(undefined);
    if(action==="trash" && bundle?.project.id===project.id) leaveProject();
    setMessage(action==="trash" ? "휴지통으로 이동했어요. 시안과 승인 기록은 보관됩니다." : "프로젝트를 복구했어요. 기존 작업을 이어서 확인할 수 있습니다.");
    if(!jobsCancelled) setError("프로젝트는 휴지통으로 이동했습니다. 이전 작업 결과는 차단했지만 AI 작업 목록의 상태 정리는 완료하지 못했어요.");
    if(!demo) await readList();
  });
  function rememberProject(id: string) {
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("project", id);
    else { url.searchParams.delete("project"); url.hash = ""; }
    linkedProject.current = id;
    window.history.replaceState(window.history.state, "", url);
  }
  function leaveProject() {
    rememberProject("");
    if(bundle?.state.experiment) {
      setExperimentList(true);
      const url=new URL(window.location.href);url.searchParams.set("view","tests");
      window.history.replaceState(window.history.state,"",url);
    }
    setBundle(null); setProjectToOpen(""); setBrief(emptyImageCreative().brief); setAssetPaths([]); setFormatIds([]);
    setWizardEpoch(n => n + 1); setMessage(""); setError("");
  }
  async function createProject(name: string, input: ImageCreativeState["brief"], experiment?: true) {
    const next = demo
      ? {project:{id:crypto.randomUUID(),title:name,version:1},state:{...emptyImageCreative(),brief:input,...(experiment && {experiment})},assets:[],jobs:[]}
      : await apiRequest<ImageProjectBundle>("/api/v1/content/image-creatives",{
        method:"POST",token:accessToken,body:JSON.stringify({title:name,brief:input,...(experiment && {experiment})}),
      });
    applyBundle(next);
    if (!demo) setProjects(old => [next.project, ...old.filter(row => row.id !== next.project.id)]);
    return next;
  }
  const create = () => void run(async () => {
    const name = title.trim();
    if (!name) throw new Error("작업 이름을 입력해 주세요.");
    const chosenFormats = bundle ? [] : formatIds;
    await createProject(name, bundle ? emptyImageCreative().brief : brief);
    if (chosenFormats.length) selectToolFormats(chosenFormats);
    setTitle("");
    if (showTools) focusToolField(chosenFormats.length ? "image-brief-title" : "image-library-title");
  });
  const open=(id:string)=>void run(async()=>{if(demo){const found=loadDemo().find(x=>x.project.id===id && !x.project.archivedAt);if(!found)throw new Error("작업을 찾을 수 없어요. 휴지통에서 복구할 수 있습니다.");applyBundle(found);return;}applyBundle(await apiRequest<ImageProjectBundle>(`/api/v1/content/image-creatives/${encodeURIComponent(id)}`,{token:accessToken}));});
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setExperimentList(params.get("view") === "tests");
    if (params.get("view") === "tools") setShowTools(true);
    setSources(params.get("view") === "sources");
    if(params.get("view")==="trash" && (demo || accessToken)) showTrash();
    const id = params.get("project");
    if (!id || linkedProject.current === id || (!demo && !accessToken)) return;
    linkedProject.current = id;
    open(id);
  }, [demo,accessToken]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (bundle?.project.id === linkedProject.current && window.location.hash === "#image-creative-results")
      document.getElementById("image-creative-results")?.scrollIntoView();
  }, [bundle?.project.id]);
  const projectId = bundle?.project.id;
  const missingAppealResult = saved?.formatRecommendation?.referenceFirst && !saved.formatRecommendation.appeals?.length && !saved.formatRecommendation.appealOptions?.length
    ? bundle?.jobs.find(job => job.currentInput !== false && job.phase === "formats") : undefined;
  // The project read can precede the worker's commit while the subsequent job lookup already sees completion.
  const completedWithoutOptions = missingAppealResult?.status === "done" ? missingAppealResult.id : undefined;
  // Read-only polling stays active while a manually restarted worker reacquires its lease.
  const waiting = bundle?.jobs.some(job => (showTools || job.currentInput !== false) && ["backlog", "active"].includes(job.status)) ||
    bundle?.renders?.some(render => ["queued", "active"].includes(render.status)) || bundle?.referenceRun?.status==="active";
  useEffect(() => {
    if (demo || !accessToken || !projectId || (!waiting && !completedWithoutOptions)) return;
    const controller = new AbortController();
    let pending = false;
    const refreshJob = async () => {
      if (pending) return;
      pending = true;
      try {
        const next = await apiRequest<ImageProjectBundle>(`/api/v1/content/image-creatives/${encodeURIComponent(projectId)}`, { token: accessToken, signal: controller.signal });
        if (!controller.signal.aborted) setBundle(current =>
          current?.project.id === projectId && current.project.version <= next.project.version ? next : current);
        if (!controller.signal.aborted) setError(previous => previous === jobReadError ? "" : previous);
      } catch {
        if (!controller.signal.aborted) setError(previous => previous || jobReadError);
      }
      finally { pending = false; }
    };
    const timer = waiting ? window.setInterval(refreshJob, 15_000) : undefined;
    if (!waiting) void refreshJob();
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [demo, accessToken, projectId, waiting, completedWithoutOptions]);
  const refresh=()=>void run(async()=>{if(!bundle)return;if(demo){const current=loadDemo().find(x=>x.project.id===bundle.project.id);if(!current || current.project.archivedAt){leaveProject();return;}applyBundle(current);return;}const next=await apiRequest<ImageProjectBundle>(`/api/v1/content/image-creatives/${encodeURIComponent(bundle.project.id)}`,{token:accessToken});setBundle(current=>current?.project.id===next.project.id && current.project.version<=next.project.version ? next : current);});
  const outputNote = " 전체 문구를 확인하고 카피를 승인해 주세요.";
  const patch=async(body:Record<string,unknown>, current=bundle)=>{
    if (!current) throw new Error("먼저 작업을 만들어 주세요.");
    return apiRequest<ImageProjectBundle>(`/api/v1/content/image-creatives/${encodeURIComponent(current.project.id)}`,{
      method:"PATCH",token:accessToken,body:JSON.stringify({version:current.project.version,...body}),
    });
  };
  async function guidedPatch(body: Record<string,unknown>, current: ImageProjectBundle) {
    try { return await patch(body,current); }
    catch (error) {
      // A request can save the human's decision before the subscription queue becomes available.
      try {
        const next = await apiRequest<ImageProjectBundle>(`/api/v1/content/image-creatives/${encodeURIComponent(current.project.id)}`, {token:accessToken});
        if (next.project.version > current.project.version) applyBundle(next);
        else if (next.project.version === current.project.version) setBundle(old =>
          old?.project.id === next.project.id && old.project.version === next.project.version ? next : old);
      } catch { /* Keep the original error and the editable draft. */ }
      throw error;
    }
  }
  function toggleTools() {
    const pending = bundle?.state.formatApproval?.request;
    if (!showTools && pending) {
      setMode(pending.mode); setFormatIds((pending.formatIds || []).filter(isImageFormat)); setCount(pending.count);
      setSize(pending.size || "portrait"); setAssetPaths(pending.assetPaths || []);
      setCopyFields(pending.copyFields || ["headline"]); setFixFormatInputs(Boolean(pending.compareFormats));
    }
    setShowTools(!showTools);
    const url = new URL(window.location.href);
    if (!showTools) url.searchParams.set("view", "tools");
    else if (url.searchParams.get("view") === "tools") url.searchParams.delete("view");
    window.history.replaceState(window.history.state, "", url);
  }
  function toggleSources() {
    const url = new URL(window.location.href);
    if (!sources) url.searchParams.set("view", "sources");
    else { url.searchParams.delete("view"); url.searchParams.delete("source"); }
    window.history.pushState(window.history.state, "", url);
    setSources(!sources);
  }
  function updateDemo(state: ImageCreativeState, renders = bundle?.renders) {
    if (!bundle) return;
    applyBundle({...bundle, state, renders, project:{...bundle.project,updatedAt:new Date().toISOString(),version:bundle.project.version+1}},bundle.project.version);
  }
  const demoStamp = () => ({by:"브라우저 체험",at:new Date().toISOString()});
  function approveRequest() {
    void run(async () => {
      if (!bundle || !approvalKey) throw new Error("포맷과 제작 조건을 확인해 주세요.");
      if (demo) updateDemo(approveImageFormat(bundle.state,request,demoStamp()));
      else applyBundle(await patch({action:"approve-format",request}));
      setMessage("포맷을 승인했어요. 이 조건으로 카피를 준비할 수 있습니다.");
    });
  }
  function attachPhoto(batchId:string,assetPath:string) {
    void run(async () => {
      if (!bundle) return;
      if (demo) {
        const photo=bundle.assets.find(a=>a.path===assetPath);
        if (!photo) throw new Error("올린 사진을 다시 골라 주세요.");
        updateDemo(attachReferencePhoto(bundle.state,batchId,{path:photo.path,w:photo.w,h:photo.h}));
      } else applyBundle(await patch({action:"attach-reference-photo",batchId,assetPath}));
      setMessage("사진을 넣었어요. 시안을 확인해 주세요.");
    });
  }
  function generateReference(batchId:string) {
    void run(async () => {
      if (!bundle) return;
      if (demo) throw new Error("실제 AI 생성 결과는 회사 AI가 연결된 작업에서 확인해 주세요.");
      let current=bundle;
      const batch=current.state.batches.find(row=>row.id===batchId);
      if (!batch?.review?.copy) throw new Error("먼저 카피를 확정해 주세요.");
      const ids=batch.variantIds.filter(id=>current.state.variants.some(v=>v.id===id && v.formatId==="reference_image" && !v.referenceArtwork && !v.promptEdit));
      if (!ids.length) return;
      setGeneratingReference(batchId);
      try {
        for (const [index,variantId] of ids.entries()) {
          setMessage(`${index+1}/${ids.length}번째 시안을 원본 디자인으로 만들고 있어요.`);
          current=await apiRequest<ImageProjectBundle>(`/api/v1/content/image-creatives/${encodeURIComponent(current.project.id)}/reference-generate`,{
            method:"POST",token:accessToken,body:JSON.stringify({version:current.project.version,variantId})});
          applyBundle(current);
        }
        setMessage("레퍼런스로 시안을 만들었어요. 원본과 비교하고 미리보기를 확인해 주세요.");
      } catch (cause) {
        // A failed response can still reserve a version or finish a bitmap. Read once; never retry generation automatically.
        try {
          const next=await apiRequest<ImageProjectBundle>(`/api/v1/content/image-creatives/${encodeURIComponent(current.project.id)}`,{token:accessToken});
          setBundle(old=>old?.project.id===next.project.id && old.project.version<=next.project.version ? next : old);
        } catch { /* The original failure remains visible; status refresh is an explicit action. */ }
        setMessage("시안 생성이 중단됐어요. 완료된 결과는 보존됩니다. 상태를 확인한 뒤 남은 시안만 다시 요청해 주세요.");
        throw cause;
      } finally {setGeneratingReference(undefined);}
    });
  }
  function reviewBatch(batchId:string,step:ReviewStep,runId?:string) {
    void run(async () => {
      if (!bundle) return;
      const actions={format:"approve-format",copy:"approve-copy",preview:"confirm-preview",final:"approve-final"} as const;
      if (demo) {
        const batch=bundle.state.batches.find(b=>b.id===batchId);
        if (!batch) throw new Error("시안 묶음을 확인해 주세요.");
        let renders=bundle.renders;
        let output;
        if (step==="preview") {
          if (!batch.variantIds.every(id=>previewBlobs.current.has(id))) throw new Error("미리보기를 모두 확인해 주세요.");
          output={runId:crypto.randomUUID(),target};
          renders=[...(renders || []),{id:output.runId,target,status:"done",variantIds:batch.variantIds}];
        } else if (step==="final") {
          const completed=renders?.find(row=>row.id===runId && row.status==="done");
          if (!completed) throw new Error("체험 출력본을 확인해 주세요.");
          output={runId:completed.id,target:completed.target};
        }
        updateDemo(reviewImageBatch(bundle.state,batchId,step,demoStamp(),output),renders);
      } else applyBundle(await patch({action:actions[step],batchId,...(step==="preview"?{target}:{}),...(step==="final"?{runId}:{})}));
      setMessage(({format:"포맷을 승인했습니다.",copy:"카피를 승인했습니다. 미리보기를 확인해 주세요.",
        preview:demo?"브라우저 체험 출력본을 최종 검수해 주세요.":`${targetNames[target]}에 최종 PNG 출력을 요청했습니다.`,final:"최종 검수를 완료했습니다."})[step]);
    });
  }
  function sendBack(batchId:string,step:"copy"|"preview"|"final",reason:string) {
    void run(async () => {
      if (!bundle) return;
      if (demo) updateDemo(returnImageReview(bundle.state,batchId,step,reason,demoStamp()));
      else applyBundle(await patch({action:"return-review",batchId,stage:step,reason}));
      setMessage("수정 사유를 기록했습니다.");
    });
  }
  const saveBrief=()=>void run(async()=>{if(!bundle)return;if(demo){if(!canSaveImageBrief(bundle.state,brief))throw new Error("시안이 있는 작업의 조건은 바꿀 수 없어요. 새 작업을 만들어 주세요.");applyBundle({...bundle,project:{...bundle.project,version:bundle.project.version+1},state:{...bundle.state,brief}});return;}applyBundle(await patch({action:"save-brief",brief}));setMessage("입력 내용을 저장했어요.");});
  function registerWinner(batchId:string, variantId:string, note:string) {
    void run(async () => {
      if (!bundle) return;
      if (demo) updateDemo(recordImageWinner(bundle.state, batchId, variantId, note, demoStamp()));
      else applyBundle(await guidedPatch({action:"record-winner",batchId,variantId,note},bundle));
    });
  }
  const select=(variantId:string)=>void run(async()=>{if(!bundle)return;if(demo){applyBundle({...bundle,project:{...bundle.project,version:bundle.project.version+1},state:{...bundle.state,selectedId:variantId}});return;}applyBundle(await patch({action:"select",variantId}));});
  async function saveDesign(baseId: string, id: string, design: ImageDesign) {
    if (!bundle) throw new Error("먼저 작업을 선택해 주세요.");
    setBusy(true);
    try {
      if (demo) {
        const state = reviseImageDesign(bundle.state, baseId, id, design, { now: new Date().toISOString(), by: "브라우저 체험" });
        applyBundle({ ...bundle, project: { ...bundle.project, version: bundle.project.version + 1 }, state });
      } else {
        applyBundle(await patch({ action: "revise-design", baseId, id, design }));
      }
      setEditingId(""); setMessage(refFlow ? "디자인 수정본을 저장했습니다. 미리보기를 확인해 주세요." : "수정본을 새 묶음으로 저장했습니다. 포맷부터 확인해 주세요.");
    } finally { setBusy(false); }
  }
  async function proposePromptEdit(baseId:string,prompt:string,png:Blob):Promise<ImageEditProposal> {
    if(!bundle) throw new Error("먼저 작업을 선택해 주세요.");
    setBusy(true);
    try {
      if(demo) {
        const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await png.arrayBuffer())),b=>b.toString(16).padStart(2,"0")).join("");
        const example=process.env.NODE_ENV==="development" && flowPreview?.promptEditExamples?.find(row=>row.sourceSha256===hash && row.prompt===prompt);
        if(!example) throw new Error("이 원본·수정 요청과 일치하는 예시가 아직 없어요. 자유로운 AI 수정은 회사 AI가 연결된 개발 환경에서 사용할 수 있습니다. 원본은 그대로입니다.");
        return {baseId,prompt,model:example.model,image:{path:example.image.path,w:example.image.w,h:example.image.h},url:example.image.url};
      }
      const base=bundle.state.variants.find(row=>row.id===baseId);
      if(!base) throw new Error("수정할 원본을 다시 선택해 주세요.");
      let body:BodyInit=JSON.stringify({variantId:baseId,version:bundle.project.version,prompt});
      if(isWarehouseFormat(base.formatId) && !base.promptEdit && !base.referenceArtwork) {
        const sourceHash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(base)))),b=>b.toString(16).padStart(2,"0")).join("");
        const form=new FormData();form.set("metadata",JSON.stringify({variantId:baseId,version:bundle.project.version,prompt,sourceHash}));
        form.set("sourcePng",png,"current-ad.png");body=form;
      }
      const result=await apiRequest<{bundle:ImageProjectBundle;proposal:ImageEditProposal}>(`/api/v1/content/image-creatives/${encodeURIComponent(bundle.project.id)}/prompt-edit`,{
        method:"POST",token:accessToken,body});
      applyBundle(result.bundle);return result.proposal;
    } catch(cause) {
      if(!demo) {
        // A failed provider request can still consume the server's version reservation.
        try {const next=await apiRequest<ImageProjectBundle>(`/api/v1/content/image-creatives/${encodeURIComponent(bundle.project.id)}`,{token:accessToken});
          setBundle(current=>current?.project.id===next.project.id && current.project.version<=next.project.version ? next : current);
        } catch {setError("작업 상태를 새로 불러오지 못했어요. 새로고침 후 수정 상태를 확인해 주세요.");}
      }
      throw cause;
    } finally {setBusy(false);}
  }
  async function applyPromptEdit(id:string,proposal:ImageEditProposal) {
    if(!bundle) throw new Error("먼저 작업을 선택해 주세요.");
    setBusy(true);
    try {
      const {image,prompt,model}=proposal;
      if(demo) {
        const assets=Array.from(new Map([...bundle.assets,{...image,url:proposal.url}].map(asset=>[asset.path,asset])).values());
        const state=applyImagePromptEdit(bundle.state,proposal.baseId,id,{image,prompt,model},{now:new Date().toISOString(),by:"브라우저 체험"},assets);
        applyBundle({...bundle,assets,state,project:{...bundle.project,version:bundle.project.version+1}},bundle.project.version);
      } else applyBundle(await patch({action:"apply-prompt-edit",baseId:proposal.baseId,id,edit:{image,prompt,model}}));
      setEditingId("");setMessage("수정본을 별도로 저장했습니다. 원본과 기존 테스트 기록은 유지됩니다. 미리보기와 최종 검수를 이어 주세요.");
    } finally {setBusy(false);}
  }
  async function saveVariants(batchRequest: ImageBatchRequest, result: Parameters<typeof createImageBatch>[2]) {
    if (!bundle) throw new Error("먼저 작업을 선택해 주세요.");
    if (!approved || formatApprovalKey(bundle.state,batchRequest)!==bundle.state.formatApproval?.key) throw new Error("현재 제작 조건으로 먼저 포맷을 승인해 주세요.");
    if (!demo) { applyBundle(await patch({ action: "import", request: batchRequest, result })); return; }
    if (Array.isArray(result?.variants)) for (const row of result.variants) {
      if (!row || typeof row !== "object" || !("asset" in row)) continue;
      const asset = (row as { asset?: {path?: string; w?: number; h?: number} }).asset;
      if (asset && !bundle.assets.some(a=>a.path===asset.path && a.w===asset.w && a.h===asset.h))
        throw new Error("이 작업에 등록된 이미지와 크기를 사용해 주세요.");
    }
    const state = createImageBatch(bundle.state,batchRequest,result,{now:new Date().toISOString(),by:"demo",newId:()=>crypto.randomUUID(),assets:bundle.assets});
    updateDemo(startImageCopyBatch(bundle.state,state,batchRequest));
  }
  const importResult = () => void run(async () => {
    let parsed;
    try { parsed = JSON.parse(result); } catch { throw new Error("결과 JSON 형식을 확인해 주세요."); }
    await saveVariants(request, parsed); setResult(""); setMessage("카피 후보를 저장했어요." + outputNote);
  });
  const makeWarehouse = () => void run(async () => {
    if (!bundle || !formatIds.length || !formatIds.every(isWarehouseFormat) || !["initial","standalone"].includes(mode))
      throw new Error("제작할 창고 포맷을 골라 주세요.");
    if (JSON.stringify(brief) !== JSON.stringify(bundle.state.brief)) throw new Error("작업 입력을 먼저 저장해 주세요.");
    if (!bundle.state.brief.brand?.trim()) throw new Error("광고에 표시할 브랜드명을 입력하고 저장해 주세요.");
    const source = bundle.assets.find(item => item.path === assetPaths[0]);
    if (!source || assetPaths.length !== 1) throw new Error("이 작업에서 사용할 사진 한 장을 선택해 주세요.");
    const { appeal, ...copy } = manual;
    if (!appeal.trim() || Object.values(copy).some(value => !value.trim())) throw new Error("공통 소구와 문구를 모두 입력해 주세요.");
    const asset = { path: source.path, w: source.w, h: source.h };
    const variants = formatIds.map(formatId => ({
      formatId, formatVersion: IMAGE_FORMATS[formatId].version, size: "portrait", asset, appeal: { id: "shared", meaning: appeal }, copy,
    }));
    await saveVariants({ ...request, count: variants.length, size: "portrait", assetPaths: [source.path], ...(variants.length>1?{compareFormats:true}:{}) }, { variants });
    setMessage(`시안 ${variants.length}장을 작업에 저장했어요.` + outputNote);
  });
  const queue=()=>void run(async()=>{if(!bundle)return;if(demo)throw new Error("체험 모드에서는 실제 AI 작업을 보내지 않아요. 요청문을 복사하고 결과를 가져와 주세요.");applyBundle(await patch({action:"generate",request}));setMessage("구독 AI에 카피 후보를 요청했어요. 도착하면 전체 문구를 검토해 주세요.");});
  const upload = (file: File | null, onReferenceUploaded?: (asset: Asset) => void | Promise<void>) => run(async () => {
    if (!bundle || !file) return;
    if (!["image/png","image/jpeg"].includes(file.type)) throw new Error("PNG 또는 JPG 이미지를 선택해 주세요.");
    if (file.size > 5*1024*1024) throw new Error("5MB 이하 이미지를 선택해 주세요.");
    if (demo) {
      const bitmap = await createImageBitmap(file);
      try {
        const {width:w,height:h} = bitmap;
        if (w > 8192 || h > 8192 || w*h > 20_000_000) throw new Error("사진 크기를 줄여 주세요.");
        const canvas = document.createElement("canvas");
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("사진을 열 수 없어요.");
        ctx.drawImage(bitmap,0,0);
        const subjectBox = photoSubjectBox(ctx.getImageData(0,0,w,h).data,w,h);
        const url = await new Promise<string>((resolve,reject)=>{
          const reader = new FileReader();
          reader.onload = ()=>resolve(String(reader.result));
          reader.onerror = ()=>reject(new Error("파일을 읽지 못했어요."));
          reader.readAsDataURL(file);
        });
        const path = `youtube/${bundle.project.id}/image-creative/${crypto.randomUUID()}.${file.type === "image/png" ? "png" : "jpg"}`;
        const uploaded = {path,w,h,url,subjectBox};
        applyBundle({...bundle,assets:[...bundle.assets,uploaded]});
        if (onReferenceUploaded) await onReferenceUploaded(uploaded);
        else setAssetPaths(old=>compareFormats ? [path] : [...old,path]);
      } finally { bitmap.close(); }
      return;
    }
    const path = `/api/v1/content/image-creatives/${encodeURIComponent(bundle.project.id)}/assets`;
    const prepared = await apiRequest<{path:string;signedUrl:string;receipt:string}>(path,{method:"POST",token:accessToken,
      body:JSON.stringify({action:"prepare",mimeType:file.type,fileSize:file.size})});
    const sent = await fetch(prepared.signedUrl,{method:"PUT",headers:{"content-type":file.type},body:file});
    if (!sent.ok) throw new Error("이미지 업로드에 실패했어요. 다시 시도해 주세요.");
    const next = await apiRequest<ImageProjectBundle>(path,{method:"POST",token:accessToken,
      body:JSON.stringify({action:"commit",path:prepared.path,receipt:prepared.receipt})});
    applyBundle(next);
    const uploaded = next.assets.find(asset=>asset.path===prepared.path);
    if (!uploaded) throw new Error("등록된 이미지를 확인하지 못했어요. 작업을 새로고침해 주세요.");
    if (onReferenceUploaded) await onReferenceUploaded(uploaded);
    else setAssetPaths(old=>compareFormats ? [uploaded.path] : old.includes(uploaded.path)?old:[...old,uploaded.path]);
  });
  async function storedExport(id: string, kind: "variant" | "batch", aspect?: import("@/lib/ad-production").AdAspect) {
    if (!bundle || !accessToken) throw new Error("로그인 후 내보낼 수 있어요.");
    const address = `/api/v1/content/image-creatives/${encodeURIComponent(bundle.project.id)}/export?${kind === "variant" ? "variantId" : "batchId"}=${encodeURIComponent(id)}${aspect?"&aspect="+aspect:""}`;
    const result = await apiRequest<{url:string;name:string}>(address, {token:accessToken});
    const url = new URL(result.url);
    if (url.protocol !== "https:") throw new Error("다운로드 주소를 확인할 수 없어요.");
    return { url: url.href, name: result.name };
  }
  const download = (id:string, kind:"variant"|"batch"="variant", aspect?: import("@/lib/ad-production").AdAspect) => void run(async () => {
    if (!bundle) return;
    const ids = kind === "variant" ? [id] : bundle.state.batches.find(batch=>batch.id===id)?.variantIds || [];
    const variants = ids.map(key=>bundle.state.variants.find(row=>row.id===key)).filter((v): v is CreativeVariant => Boolean(v));
    if (variants.length !== ids.length || !variants.length) throw new Error("저장된 시안을 확인해 주세요.");
    const reviewed = bundle.state.batches.find(batch=>variants.every(v=>batch.variantIds.includes(v.id)));
    const complete = bundle.renders?.find(r=>r.id===reviewed?.review?.final?.runId && r.status==="done");
    if (!complete || complete.id!==reviewed?.review?.preview?.runId) throw new Error("출력본의 최종 검수를 먼저 완료해 주세요.");
    if (demo) {
      await downloadWarehouseSelection(variants, v=>previewBlobs.current.get(v.id), async v => {
        const visible = previewBlobs.current.get(v.id);
        if (visible) return visible;
        throw new Error("체험 출력본을 확인한 뒤 다시 시도해 주세요.");
      }, kind === "variant" ? id + (aspect ? "-"+aspect : "") + ".png" : id + ".zip", kind, { brief: productionBrief(bundle.state.brief), batch: reviewed }, aspect ? [aspect] : bundle.state.adSetup?.aspects);
      return;
    }
    const file = await storedExport(id,kind,aspect);
    const anchor = document.createElement("a"); anchor.href=file.url; anchor.download=file.name; anchor.rel="noopener noreferrer"; anchor.click();
  });
  function continueWithFormats() {
    if (busy || !formatIds.length) return;
    if (!bundle) {
      setMessage(`디자인 ${formatIds.length}개를 골랐어요. 새 작업 이름을 입력하면 선택한 디자인으로 시작합니다.`);
      focusToolField("ic-new-project-name");
      return;
    }
    focusToolField("image-brief-title");
  }
  const copyPrompt=()=>void run(async()=>{if(!approved || !prompt)throw new Error("먼저 현재 조건의 포맷을 승인해 주세요.");const extra=`\n선택 크기: ${size}\n사용 가능한 업로드 이미지: ${JSON.stringify(bundle?.assets.map(({path,w,h})=>({path,w,h})) || [])}\n선택한 이미지 경로: ${(["appeal","copy"].includes(mode) ? selected?.asset?.path : assetPaths.join(", ")) || "없음"}`;await navigator.clipboard.writeText(prompt+extra);setMessage("요청문을 복사했어요. 구독 중인 AI에 전달한 뒤 JSON을 가져와 주세요.");});
  const machinePicker = (
<section className="panel panel-pad-lg ic-panel" aria-label="PNG 출력 설정">
        <label className="ic-field">이미지를 출력할 컴퓨터
          <select className="field" value={target} onChange={event => { setTarget(event.target.value as RenderTarget); setShowConnect(false); }}>
            <option value="render-pc">{targetNames["render-pc"]}</option>
            <option value="local">{targetNames.local}</option>
          </select>
        </label>
        {target === "local" && !demo && <div className="ic-actions">
          <p className="ic-muted">{local.status?.state === "online" ? "내 Mac이 연결되어 있어요." : "영상 제작용 연결 프로그램을 내 Mac에서 켜면 대기 중인 출력을 가져갑니다."}</p>
          {local.status?.state !== "online" && <button type="button" className="secondary-button" aria-expanded={showConnect} onClick={() => setShowConnect(!showConnect)}>내 Mac 연결 방법</button>}
          {showConnect && <LocalConnect token={accessToken} onDone={() => void local.reload()} />}
        </div>}
      </section>
  );
  return <div className="ic-page">
    <header className="ic-workspace-header">
      <div><Link className="ic-back-link" href="/content/projects?platform=card">← 내 카드뉴스</Link><h1>이미지 광고</h1>
        <p className="ic-page-description">상품과 메시지를 정하고, 원하는 디자인으로 광고를 완성하세요.</p></div>
      <div className="ic-row">
        {!flowPreview && (!experimentList || bundle) && <button type="button" className="secondary-button" disabled={busy} onClick={toggleTools}>{showTools?"단계별 제작으로 돌아가기":"작업 도구"}</button>}
        {!flowPreview && <button type="button" className="secondary-button" aria-pressed={sources} onClick={toggleSources}>{sources ? "이미지 광고로 돌아가기" : "광고 소재 만들기"}</button>}
        <button type="button" className="secondary-button" disabled={busy} onClick={showTrash}>휴지통</button>
      </div>
    </header>
    {saved && <CanonRail refs={sourceBatch ? sourceBatch.trace : saved.formatRecommendation?.trace} check={sourceBatch ? (sourceBatch.review?.final ? "최종 검수 완료" : sourceBatch.review?.copy ? "카피 검수 완료" : "최종 검수 전") : undefined} pending={!sourceBatch && !saved.formatRecommendation?.items?.length && !saved.formatRecommendation?.appealOptions?.length && !saved.formatRecommendation?.concepts?.length} />}
    {demo&&<p className="os-callout" data-tone="info">{flowPreview ? "반영 전 테스트 · 작업은 이 브라우저에만 저장됩니다. AI 생성과 Mac 출력은 실행하지 않습니다." : localDirectionPlanner
      ? "개발 화면 · 작업은 이 브라우저에 저장됩니다."
      : "체험 모드 · 시안과 PNG를 이 브라우저에서 만듭니다. 실제 AI와 Mac 작업은 연결된 OS에서 실행됩니다."}</p>}
    {demo && flowPreview && <details className="ic-details"><summary>테스트 순서와 연결 범위</summary>
      <p>핵심 보고서 → 소구점 5개 → ‘시안까지 확인 가능’ 레퍼런스 2종 중 선택 → 카피 확인 → 시안·말로 수정 → 최종 확인 순서로 진행하세요.</p>
      <p className="ic-muted">메뉴·상품 선택·뒤로 이동·삭제·휴지통 복구를 확인할 수 있습니다. AI 카피와 이미지 수정은 준비된 예시만 사용하며 실제 AI 생성·운영 저장·Mac 출력은 연결하지 않았습니다.</p>
    </details>}
    {error&&<p role="alert" className="os-callout" data-tone="danger">{error}</p>}{message&&<p role="status" className="os-callout" data-tone="info">{message}</p>}
    {trashTarget && <ImageProjectTrashConfirm project={trashTarget} busy={busy} cancel={()=>setTrashTarget(undefined)} confirm={()=>changeTrash(trashTarget,"trash")}/>}
    {trashOpen && <ImageProjectTrash projects={trashProjects} busy={busy} restore={project=>changeTrash(project,"restore")} close={()=>setTrashOpen(false)}/>}
    <div className="ic-workspace-content" hidden={trashOpen}>
    {sources && <Suspense fallback={null}><AdSourceStudio /></Suspense>}
    {!showTools && !sources && <>
      <GuidedImageCreative projects={projects} listReady={listReady} experimentList={experimentList}
        reloadList={()=>void run(readList)} openProject={open} flowPreview={demo ? flowPreview : undefined} previewProducts={demo ? previewProducts : undefined} localDirectionPlanner={localDirectionPlanner} key={wizardEpoch} bundle={bundle} brief={brief} setBrief={setBrief} demo={demo} busy={busy}
        createProject={createProject} patch={guidedPatch} receive={applyBundle} run={run} refresh={refresh} trashProject={setTrashTarget}
        assetPaths={assetPaths} setAssetPaths={setAssetPaths} upload={upload} leave={leaveProject}
        openTools={toggleTools} />
    </>}
    {showTools && !sources && <>
    <section className="panel panel-pad-lg ic-panel ic-project-selector" aria-labelledby="ic-project-title">
      <div className="ic-section-heading"><div><h2 id="ic-project-title">작업 선택</h2><p className="ic-muted">이어서 할 작업을 열거나, 새 작업에 광고를 모아보세요.</p></div><span className="ic-status-badge">작업 도구</span></div>
      <div className="ic-project-table">
        <form className="ic-project-table-row" onSubmit={event=>{event.preventDefault();if(projectToOpen)open(projectToOpen);}}>
          <label className="ic-project-row-label" htmlFor="ic-existing-project">기존 작업<span aria-hidden="true">저장한 광고 이어하기</span></label>
          <div className="ic-project-row-input"><select id="ic-existing-project" className="field" aria-label="기존 작업" disabled={busy || !listReady || !projects.length} value={projectToOpen} onChange={e=>setProjectToOpen(e.target.value)} aria-describedby="ic-existing-project-hint"><option value="">{listReady && !projects.length ? "저장된 작업이 없습니다" : "작업을 선택하세요"}</option>{projects.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select>
            <p id="ic-existing-project-hint" className="ic-field-hint">{!listReady ? "저장된 작업을 불러오고 있어요." : projects.length ? "작업을 고른 뒤 ‘작업 열기’를 눌러주세요." : "아래에서 이름을 입력해 새 작업을 시작하세요."}</p></div>
          <button type="submit" className="secondary-button" disabled={busy || !projectToOpen || !listReady}>작업 열기</button>
        </form>
        <form className="ic-project-table-row" onSubmit={event=>{event.preventDefault();create();}}>
          <label className="ic-project-row-label" htmlFor="ic-new-project-name">새 작업 이름<span aria-hidden="true">새로운 광고 시작하기</span></label>
          <div className="ic-project-row-input"><input id="ic-new-project-name" className="field" aria-label="새 작업 이름" required disabled={busy} value={title} onChange={e=>setTitle(e.target.value)} placeholder="예: 11월 첫 수업 모집 광고" aria-describedby="ic-new-project-hint"/>
            <p id="ic-new-project-hint" className="ic-field-hint">{!bundle && formatIds.length ? `아래에서 선택한 디자인 ${formatIds.length}개로 시작합니다.` : "상품이나 캠페인 이름을 적으면 나중에 찾기 쉬워요."}</p></div>
          <button type="submit" className="primary-button" disabled={busy || !title.trim()}>새 작업 만들기</button>
        </form>
      </div>
      {bundle && <p className="ic-active-project" role="status">현재 작업 <strong>{bundle.project.title}</strong></p>}
    </section>
    <ImageFormatLibrary selected={formatIds} onSelect={toggleFormat} onSelectionChange={selectToolFormats} onContinue={continueWithFormats} hasProject={!!bundle} disabled={busy} local={localDirectionPlanner} />
    {saved?.formatTests?.length ? <details className="ic-details"><summary>이전에 저장한 포맷 비교</summary>
      {saved.formatTests.map((item,index)=><section key={item.id}><h3>{index+1}번째 비교 · {item.copy.headline}</h3>
        <p>{item.copy.brand} · {item.appeal} · {item.copy.support} · {item.copy.cta}</p>
        {item.followup && <p>{IMAGE_FORMATS[item.followup.formatId].name} · {modes.find(m=>m.id===item.followup?.mode)?.title}</p>}
      </section>)}</details> : null}
    <section className="panel panel-pad-lg ic-panel" aria-labelledby="image-brief-title"><h2 id="image-brief-title" tabIndex={-1}>1. 무엇을 만들까요?</h2><p className="ic-muted">{saved?.variants.length ? "시안이 만들어진 작업의 조건은 보존됩니다. 조건을 바꾸려면 새 작업을 만드세요." : "선택한 디자인에 담을 상품과 고객 정보를 입력하고 저장하세요. 다음으로 사진과 문구를 준비합니다."}</p><div className="ic-grid">{fields.map(([name,label,placeholder])=><label className="ic-field" key={name}>{label}{name==="facts"?<textarea className="field is-prose" rows={3} disabled={Boolean(saved?.variants.length)} value={brief[name] ?? ""} placeholder={placeholder} onChange={e=>setBrief({...brief,[name]:e.target.value})}/>:<input className="field" disabled={Boolean(saved?.variants.length) && (name !== "brand" || Boolean(saved?.brief.brand?.trim()))} value={brief[name] ?? ""} placeholder={placeholder} onChange={e=>setBrief({...brief,[name]:e.target.value,...(["product","brand","audience","offer"].includes(name) ? {productSource:undefined} : {})})}/>}</label>)}</div><div className="ic-row ic-actions"><button className="secondary-button" disabled={!bundle||busy} onClick={saveBrief}>입력 저장</button></div></section>
    {bundle&&<>
      <section id="image-format-start" className="panel panel-pad-lg ic-panel"><h2>2. 제작 방식</h2><div className="ic-modes">{modes.map(m=><div className="ic-mode" key={m.id}><button type="button" className="secondary-button" aria-pressed={mode===m.id} onClick={()=>{setMode(m.id);if(m.id==="image")setAssetPaths([]);}}>{m.title}</button><p className="ic-mode-hint">{m.hint}</p></div>)}</div>{!["initial","standalone"].includes(mode)&&<p className="os-callout" data-tone="info">{selected?`기준 시안: ${selected.copy.headline || selected.id}`:"아래 결과에서 기준 시안을 먼저 선택하세요."} 승리 여부는 직접 확인하고 선택합니다.</p>}</section>
      {["initial","standalone"].includes(mode)&&<section className="panel panel-pad-lg ic-panel"><h2>3. 포맷 고르기</h2><p className="ic-muted">입력 내용에 맞춘 구조 추천이에요. 광고 성과를 예측한 결과는 아닙니다.</p><fieldset className="ic-checks"><legend>창고 디자인 · 피드 4:5</legend>
        {WAREHOUSE_FORMAT_IDS.map(id=><label key={id} className="ic-check"><input type="checkbox" checked={formatIds.includes(id)} onChange={()=>toggleFormat(id)}/>{IMAGE_FORMATS[id].name}{recommendations.some(row=>row.id===id) ? " · 추천" : ""}</label>)}
      </fieldset><div className="ic-preview-grid">{displayedFormats.map(item=>{const f=IMAGE_FORMATS[item.id];const example:CreativeVariant={id:"format-preview",formatId:item.id,formatVersion:1,size,appeal:{id:"preview",meaning:"구성 확인"},copy:{headline:"여기에 제목이 들어갑니다",body:"짧은 설명을 넣어 주세요",cta:"자세히 보기"},at:"",by:"preview"};return <article key={item.id} className={`ic-card ${formatIds.includes(item.id)?"ic-selected":""}`}>{item.id === "thumbnail_subject" ? <ImageFormatSample id={item.id} size={size}/> : <LegacyPreview variant={example}/>}<div className="ic-card-body"><h3>{item.name}</h3><p className="ic-muted">{item.reason}</p>{f.assetRequired&&<p className="ic-muted">이미지 필요</p>}<button className="secondary-button" type="button" aria-pressed={formatIds.includes(item.id)} onClick={()=>setFormatIds(old=>old.includes(item.id)?old.filter(x=>x!==item.id):[...old,item.id])}>{formatIds.includes(item.id)?"선택됨":"이 포맷 선택"}</button></div></article>;})}</div><details className="ic-details"><summary>다른 포맷 보기</summary><div className="ic-row ic-actions">{IMAGE_FORMAT_IDS.filter(id=>!isWarehouseFormat(id)&&!recommendations.some(r=>r.id===id)).map(id=><button className="secondary-button" aria-pressed={formatIds.includes(id)} key={id} onClick={()=>setFormatIds(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id])}>{IMAGE_FORMATS[id].name}</button>)}</div></details></section>}
      <section className="panel panel-pad-lg ic-panel"><h2>이미지 준비</h2><p className="ic-muted">공개 가능한 이미지만 올려 주세요. 시안이 이미지를 요구하면 업로드한 파일을 선택합니다.</p>{formatIds.some(isWarehouseFormat) && <details className="ic-details"><summary>선택한 디자인에 맞는 사진 구도</summary><ul>{formatIds.filter(isWarehouseFormat).map(id=><li key={id}><strong>{IMAGE_FORMATS[id].name}</strong> · {IMAGE_FORMATS[id].photoGuide}</li>)}</ul></details>}<div className="ic-row"><label className="secondary-button">이미지 올리기<input className="ic-sr" type="file" accept="image/png,image/jpeg" onChange={e=>{upload(e.target.files?.[0]||null);e.target.value="";}} /></label><fieldset className="ic-checks"><legend>사용할 이미지</legend>{bundle.assets.length ? bundle.assets.map((a,i)=><label key={a.path} className="ic-check"><input type={compareFormats ? "radio" : "checkbox"} name={compareFormats ? "common-ad-image" : undefined} checked={assetPaths.includes(a.path)} onChange={e=>setAssetPaths(old=>compareFormats ? [a.path] : e.target.checked?[...old,a.path]:old.filter(p=>p!==a.path))} /> 이미지 {i+1} · {a.w}×{a.h}</label>):<span className="ic-muted">아직 올린 이미지가 없어요.</span>}</fieldset>{["initial","standalone"].includes(mode)&&<label className="ic-field">광고 크기<select className="field" value={size} disabled={formatIds.some(isWarehouseFormat)} onChange={e=>setSize(e.target.value as CreativeVariant["size"])}>{Object.entries(CREATIVE_SIZES).map(([id,s])=><option value={id} key={id}>{s.label}</option>)}</select></label>}</div></section>
      <section className="panel panel-pad-lg ic-panel"><h2>포맷 승인</h2><div className="ic-row"><label className="ic-field">후보 수<input className="field" type="number" min={1} max={20} value={compareFormats ? formatIds.length : count} disabled={compareFormats} onChange={e=>setCount(Math.min(20,Math.max(1,Number(e.target.value)||1)))} /></label>{canCompareFormats && <label className="ic-check"><input type="checkbox" checked={fixFormatInputs} onChange={event=>{setFixFormatInputs(event.target.checked);if(event.target.checked)setAssetPaths(old=>old.slice(0,1));}}/>공통 소구·카피·사진으로 포맷만 비교</label>}{mode==="copy"&&<fieldset className="ic-checks"><legend>바꿀 카피</legend>{(["headline","body","cta"] as const).map(field=><label key={field} className="ic-check"><input type="checkbox" disabled={field==="cta" && Boolean(selected && isWarehouseFormat(selected.formatId))} checked={copyFields.includes(field) && !(field==="cta" && selected && isWarehouseFormat(selected.formatId))} onChange={e=>setCopyFields(old=>e.target.checked?[...old,field]:old.filter(x=>x!==field))}/>{({headline:"제목",body:"본문",cta:"버튼"})[field]}</label>)}</fieldset>}</div>{["initial","standalone"].includes(mode)&&<p className="ic-muted">선택한 포맷마다 최소 1장씩 만듭니다{formatIds.length ? ` · 현재 ${formatIds.length}개 선택` : ""}.</p>}{formatCountProblem&&<p className="os-callout" data-tone="danger" role="alert">{formatCountProblem}</p>}{boardFormats.length > 0 && <div className="ic-preview-grid ic-actions">{boardFormats.map(id=>
        <FormatBoard key={id} id={id} size={isNew ? size : selected?.size || size}/>)}</div>}
        {approvalProblem && !approved && <p className="os-callout" data-tone="info" role="status">{approvalProblem}</p>}
        {compareFormats && <p className="ic-muted">공통 사진은 1장만 선택합니다. 사진을 바꾸려면 사용할 사진을 눌러 주세요.</p>}
        <button type="button" className="primary-button ic-actions" onClick={approveRequest} disabled={busy || !approvalKey || approved}>{approved?"포맷 승인됨":"포맷 승인"}</button>
      </section>
      {directPossible && <section className="panel panel-pad-lg ic-panel" aria-label="창고 디자인 제작">
        <h2>공통 카피 입력</h2>
        <div className="ic-grid">{([["appeal","공통 소구",160],["headline","광고 제목",manualLimits.headline],["body","광고 본문",manualLimits.body],["cta","광고 버튼 문구",manualLimits.cta]] as const).map(([field,name,max])=>
          <label key={field} className="ic-field">{name}<input className="field" aria-label={name} maxLength={max} value={manual[field]} onChange={e=>setManual({...manual,[field]:e.target.value})}/><span className="ic-field-hint">{manual[field].length}/{max}자 · 선택한 모든 디자인에 맞는 길이</span></label>
        )}</div>
        <button type="button" className="primary-button ic-actions" disabled={busy || manualTooLong} onClick={makeWarehouse}>선택한 포맷 {formatIds.length}장 카피 저장</button>
      </section>}
      <section className="panel panel-pad-lg ic-panel"><h2>카피 준비</h2>
        {!approved && <p className="ic-muted">포맷과 작업 입력을 저장·승인하면 카피 후보를 준비할 수 있습니다.</p>}
      <div className="ic-row"><button className="primary-button" disabled={busy||!approved} onClick={queue}>내 AI에게 맡기기</button><button className="secondary-button" disabled={busy||!approved} onClick={copyPrompt}>요청문 복사</button></div><details className="ic-details"><summary>구독 AI 결과 직접 가져오기</summary><p className="ic-muted">요청문을 구독 중인 AI에 전달하고 받은 JSON을 붙여 넣으세요. 업로드한 이미지는 요청문에 적힌 경로로 사용합니다.</p><label className="ic-field">결과 JSON<textarea disabled={!approved} className="field is-prose" rows={8} value={result} onChange={e=>setResult(e.target.value)} placeholder={'{"variants": [...]}'}/></label><button className="secondary-button" disabled={busy||!approved||!result.trim()} onClick={importResult}>결과 가져오기</button></details>{(bundle.jobs.length > 0 || Boolean(bundle.renders?.length)) && <div className="ic-jobs"><div className="ic-row"><h3>맡긴 일</h3><button className="secondary-button" disabled={busy} onClick={refresh}>상태 새로고침</button></div>
        {bundle.jobs.map(job => <p key={job.id} className="ic-muted">{jobLabels[job.status] || job.status}{job.model && ` · ${job.model}`}{job.target && ` · 출력할 곳 ${targetNames[job.target]}`}{job.failReason && ` · ${job.failReason}`}</p>)}
      </div>}</section>
    </>}
    </>}
    {bundle && !firstDraft && (showTools || Boolean(saved?.batches.length)) && <ImageSavedSteps key={bundle.project.id} bundle={bundle} busy={busy} leave={leaveProject} enabled={!showTools && !!refReview}>
      {refReview && <ImageReferenceSteps current={refReview.final ? 5 : refReview.preview ? 4 : 3}/>}
      {(!demo || !refFlow) && (showTools || saved?.batches.some(batch=>batch.review?.copy && !batch.review.final && (!batch.review.preview || bundle.renders?.some(row=>row.id===batch.review?.preview?.runId && row.status==="failed")))) && machinePicker}
      {saved?.batches.at(-1)?.review?.final && (() => {
        const batch=saved.batches.at(-1)!,v=saved.variants.find(v=>batch.variantIds.includes(v.id) && v.id===saved.selectedId) ?? saved.variants.find(v=>batch.variantIds.includes(v.id));
        return v && <>{saved.adSetup && <section className="panel panel-pad-lg"><h2>승인한 파일 내려받기</h2><div className="ic-row">{saved.adSetup.aspects.map(aspect=><button type="button" className="secondary-button" key={aspect} disabled={busy} onClick={()=>download(v.id,"variant",aspect)}>{aspect.replace("x",":")} PNG</button>)}<button className="secondary-button" onClick={()=>download(batch.id,"batch")}>전체 규격 ZIP</button></div></section>}<AdDelivery key={bundle.project.id + ":" + batch.id} path={saved.adSetup?.path} medium="image" headline={v.copy.headline} body={v.copy.body} cta={v.copy.cta}
          landing={saved.brief.landingUrl || saved.adSetup?.landingUrl || ""} campaign={saved.adSetup?.campaign??bundle.project.id} aspects={saved.adSetup?.aspects??[v.size==="portrait"?"4x5":v.size==="story"?"9x16":"1x1"]}
          release={saved.adRelease} measurement={saved.adMeasurement} isTest={!!saved.isTest}
          save={async disposition=>{if(demo)updateDemo({...saved,adRelease:{...disposition,at:new Date().toISOString()}});else applyBundle(await patch({action:"release-ad",disposition,batchId:batch.id}));}}
          measure={async measurement=>{if(demo)updateDemo({...saved,adMeasurement:measurement});else applyBundle(await patch({action:"measure-ad",measurement}));}}/></>;
      })()}
      <section id="image-creative-results" className="panel panel-pad-lg ic-panel" aria-labelledby="creative-results-title"><h2 id="creative-results-title">{showTools ? "4. 시안 비교·선택" : refReview ? refReview.preview ? "확정" : refReview.copy ? "디자인 수정" : "카피 작성" : "광고 시안 검토"}</h2>
        {editing && <ImageDesignEditor key={editing.id} projectId={bundle.project.id} base={editing}
          assetUrl={bundle.assets.find(a => a.path === editing.asset?.path)?.url} referenceUrl={bundle.assets.find(a => a.path === editing.referenceLayout?.source.path)?.url} detailUrl={bundle.assets.find(a => a.path === editing.detailAsset?.path)?.url}
          promptEditUrl={bundle.assets.find(a=>a.path===editing.promptEdit?.image.path)?.url} referenceArtworkUrl={bundle.assets.find(a=>a.path===editing.referenceArtwork?.image.path)?.url} demo={demo}
          examplePrompt={process.env.NODE_ENV==="development" && demo ? flowPreview?.promptEditExamples?.[0]?.prompt : undefined}
          propose={proposePromptEdit} apply={applyPromptEdit} onSave={saveDesign} onClose={() => setEditingId("")}/>}
        {saved?.batches.some(batch=>batch.review?.copy) && <label className="ic-check ic-guide-switch"><input type="checkbox" checked={showSafeZone}
          onChange={event => setShowSafeZone(event.target.checked)}/> 결과에 세이프 존 표시</label>}
        {saved?.batches.length ? saved.batches.map((batch,index)=>{const review = <ImageApprovalBatch aspects={saved.adSetup?.aspects} key={[batch.id,batch.review?.copy?.at,batch.review?.preview?.runId,batch.review?.final?.runId,JSON.stringify(batch.variantIds.map(id=>{const v=saved.variants.find(row=>row.id===id);return [id,v?.referenceArtwork?.inputHash,v?.referenceArtwork?.image.path,v?.promptEdit?.image.path,v?.asset?.path];}))].join("-")} batch={batch} index={index}
          variants={batch.variantIds.map(id=>saved.variants.find(v=>v.id===id)!).filter(Boolean)} assets={bundle.assets}
          projectId={bundle.project.id} target={target} render={bundle.renders?.find(row=>row.id===batch.review?.preview?.runId)}
          demo={demo} guided={!showTools} busy={busy} showGuide={showSafeZone} selectedId={saved.selectedId} rendered={bundle.rendered} reviewable={bundle.reviewable}
          experimentRound={Boolean(experiment && !batch.designRevision && ["appeal","copy","image"].includes(batch.mode))}
          registerWinner={currentRound?.id===batch.id && !saved.formatApproval ? registerWinner : undefined}
          winner={activeImageWinner(batch,saved)} control={saved.variants.find(v=>v.id===batch.baseId)}
          revisions={experiment && !batch.designRevision ? imageExperimentCandidateIds(saved,batch)
            .filter(id=>id !== batch.baseId && !batch.variantIds.includes(id)).flatMap(id=>saved.variants.find(v=>v.id===id) ?? []) : []}
          review={reviewBatch} returnReview={sendBack} edit={setEditingId} select={select} download={download}
          attachPhoto={saved.formatRecommendation?.referenceFirst && !batch.baseId && !batch.designRevision && !batch.review?.preview ? attachPhoto : undefined} uploadPhoto={file=>upload(file)} generateReference={generateReference} referenceRun={bundle.referenceRun} generating={generatingReference===batch.id} refresh={refresh}
          keepBlob={(id,blob)=>{if(blob)previewBlobs.current.set(id,blob);else previewBlobs.current.delete(id);}}/>;
          return showTools || index===saved.batches.length-1 || currentRound?.id===batch.id ? review :
            <details key={batch.id} className="ic-details"><summary>이전 시안 · {index+1}번째 묶음 ({batch.count}장){experiment && batch.winner ? " · 승리 소재 기록됨" : ""}</summary>{review}</details>;
        }) :
          <p className="ic-muted">포맷을 승인하고 첫 카피 후보를 만들어 주세요.</p>}
      </section>
    </ImageSavedSteps>}
    </div>
  </div>;
}
