"use client";

import { DEVELOPMENT_STATUS_LABELS, requestPlainSummary } from "@/lib/development-status";
import { ReleaseNoticeCheck } from "./release-notice-check";
import { DevelopmentRequestDrawer } from "./development-request-drawer";
import { PageTitle } from "./page-title";

import { ArrowUpRight, Check, CheckCircle2, Circle, CircleAlert, Copy, CornerDownRight, Download, Eye, FileText, FolderGit2, GitBranch, GitCommitHorizontal, Loader2, MessageCircle, Plus, RefreshCw, Rocket, Search, Send, SlidersHorizontal, Trash2, UploadCloud, UserRound, X } from "lucide-react";
import { FormEvent, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { createDevelopmentAttachmentUpload, createRecord, deleteDevelopmentAttachment, developmentAttachmentMimeType, getDevelopmentAttachmentUrl, listMembers, listRecords, updateRecord, uploadDevelopmentAttachment, type OsMember } from "@/lib/api-client";
import { buildDevelopmentHandoff, projectDashboardUrl, recordText as meta, repositoryUrl, safeWebUrl } from "@/lib/development-handoff";
import type { OsRecord } from "@/lib/record-types";
import { useSession } from "./session-provider";
import "./development-workspace.css";
import { DevelopmentProjectOverview } from "./development-project-overview";

const LABELS = DEVELOPMENT_STATUS_LABELS;
const PRIORITY: Record<string, string> = { urgent: "긴급", high: "높음", normal: "보통", low: "낮음" };
const CATEGORIES: Record<string, string> = { bug: "오류 신고", usability: "사용성 개선", question: "사용 문의", feature: "기능 제안" };
const FLOW = ["backlog", "active", "review", "done", "blocked"];
const EMPTY_COUNTS: Record<string, number> = { backlog: 0, active: 0, review: 0, done: 0, blocked: 0 };
const PAGE_SIZE = 25;
type Modal = "project" | "projectEdit" | "request" | "featureRequest" | "edit" | "log" | "deployment" | null;
interface Inbox { requests: OsRecord[]; total: number; counts: Record<string, number> }
interface AttachmentPreview { requestId: string; content: string; loading: boolean; error: string; truncated: boolean }
const MARKDOWN_PREVIEW_MAX_BYTES = 256 * 1024;

function previewRecord(input: Partial<OsRecord>): OsRecord {
  return { id: crypto.randomUUID(), record_type: "ai_job", title: "", description: "", status: "backlog", priority: "normal", stage: "", brand: "브랜디액션", team: "", owner_id: "demo-ricky", assignee_id: null, parent_id: null, due_date: null, starts_at: null, ends_at: null, progress: 0, metric_target: null, metric_current: null, metric_unit: "", amount: null, currency: "KRW", source_url: null, tags: [], metadata: {}, version: 1, created_by: "demo-ricky", updated_by: "demo-ricky", created_at: new Date().toISOString(), updated_at: new Date().toISOString(), archived_at: null, ...input };
}
function projectLabel(title: string) { return /\bOS\b/i.test(title) ? "OS" : /에듀|\bedu\b/i.test(title) ? "에듀" : /melatonin/i.test(title) ? "마이인 멜라토닌" : /마이인|\bmyin\b/i.test(title) ? "마이인" : title; }
function date(value: string) { return new Date(value).toLocaleDateString("ko-KR", { month: "short", day: "numeric" }); }
function dateTime(value: string) { return new Date(value).toLocaleString("ko-KR", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }); }
function fileSize(value: string) { const bytes = Number(value); return !bytes ? "" : bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)}KB` : `${(bytes / 1024 / 1024).toFixed(1)}MB`; }
function isMarkdownAttachment(name: string, type: string) { return type === "text/markdown" || /\.md$/i.test(name); }
function attachmentTypeLabel(name: string, type: string) { return isMarkdownAttachment(name, type) ? "Markdown" : type || "파일"; }
function Status({ value }: { value: string }) { return <span className={`dev-status dev-status-${value}`}><Circle size={11} />{LABELS[value] || value}</span>; }
function fullPageUrl(value: string) { return value.startsWith("/") && !value.startsWith("//") && !value.includes("\\") ? `https://brandyaction-os.vercel.app${value}` : value; }
function developmentDocumentId(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(trimmed)) return trimmed;
  try { return new URL(trimmed, "https://brandyaction-os.vercel.app").searchParams.get("document") || ""; } catch { return ""; }
}
function developmentDocumentUrl(id: string) { return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id) ? `/knowledge/doc/${encodeURIComponent(id)}` : ""; }
function SafeLink({ url, children }: { url: string | null | undefined; children: React.ReactNode }) { const href = safeWebUrl(url); return href ? <a href={href} target="_blank" rel="noreferrer">{children}<ArrowUpRight size={13} /></a> : null; }
async function requestApi<T>(token: string | null, query = "", body?: Record<string, unknown>, method = "GET"): Promise<T> {
  const response = await fetch(`/api/v1/development-requests${query ? `?${query}` : ""}`, { method, cache: "no-store", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || "수정요청을 처리하지 못했습니다.");
  return data;
}
async function commentApi<T>(token: string | null, requestId: string, body?: Record<string, unknown>, method: "POST" | "PATCH" = "POST"): Promise<T> {
  const response = await fetch(`/api/v1/development-request-comments${body ? "" : `?requestId=${encodeURIComponent(requestId)}`}`, {
    method: body ? method : "GET", cache: "no-store",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify({ requestId, ...body }) } : {}),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || "요청 대화를 처리하지 못했습니다.");
  return data;
}
async function projectRecords(token: string | null, type: "project" | "development_log" | "deployment", parentId?: string) {
  const result: OsRecord[] = [];
  for (let offset = 0; ; offset += 200) {
    const page = await listRecords(token, type, new URLSearchParams({ limit: "200", offset: String(offset), ...(parentId ? { parentId } : {}) }).toString());
    result.push(...page.records);
    if (!page.records.length || result.length >= page.total) return result;
  }
}

export function ProjectHubWorkspace() {
  return <Suspense fallback={<div className="loading-state">개발 관리를 불러오는 중…</div>}><ProjectHubContent /></Suspense>;
}

function ProjectHubContent() {
  const searchParams = useSearchParams();
  const navigationQuery = searchParams.toString();
  const { accessToken, demo, profile, loading: sessionLoading } = useSession();
  const admin = profile?.role === "admin";
  const [projects, setProjects] = useState<OsRecord[]>([]);
  const [members, setMembers] = useState<OsMember[]>([]);
  const [projectId, setProjectId] = useState("");
  const [inbox, setInbox] = useState<Inbox>({ requests: [], total: 0, counts: EMPTY_COUNTS });
  const [history, setHistory] = useState<OsRecord[]>([]);
  const [selected, setSelected] = useState<OsRecord | null>(null);
  const [tab, setTab] = useState<"requests" | "history" | "context" | "connections" | "guide">("requests");
  const [status, setStatus] = useState("");
  const [scope, setScope] = useState("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [modal, setModal] = useState<Modal>(null);
  const [loading, setLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [historyError, setHistoryError] = useState("");
  const [comments, setComments] = useState<OsRecord[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentsError, setCommentsError] = useState("");
  const [commentSaving, setCommentSaving] = useState(false);
  const [commentRevision, setCommentRevision] = useState(0);
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);   // 내 댓글 고치기 (2026-10-28)
  const [mentionIds, setMentionIds] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const [copyFallback, setCopyFallback] = useState("");
  const [attachmentPreview, setAttachmentPreview] = useState<AttachmentPreview | null>(null);
  const [requestAttachmentName, setRequestAttachmentName] = useState("");
  const [requestAttachmentDragActive, setRequestAttachmentDragActive] = useState(false);
  const [pageUrl, setPageUrl] = useState("");
  const [revision, setRevision] = useState(0);
  const [projectRevision, setProjectRevision] = useState(0);
  const [demoRequests, setDemoRequests] = useState<OsRecord[]>([]);
  const deepRequest = useRef("");
  const initialProject = useRef("");
  const modalRef = useRef<HTMLDivElement>(null);
  const requestAttachmentInputRef = useRef<HTMLInputElement>(null);
  const current = projects.find(item => item.id === projectId) || null;
  const detailProject = selected ? projects.find(item => item.id === selected.parent_id) || null : current;
  const selectedId = selected?.id || "";
  const memberNames = useMemo(() => new Map(members.map(member => [member.id, member.display_name || member.email.split("@")[0]])), [members]);
  const assigneeName = (id: string | null) => id ? memberNames.get(id) || `구성원 ${id.slice(0, 8)}` : "미지정";
  const commentName = (comment: OsRecord) => meta(comment, "authorName") || assigneeName(comment.created_by);
  const commentMentionNames = (comment: OsRecord) => Array.isArray(comment.metadata.mentionNames) ? comment.metadata.mentionNames.filter((name): name is string => typeof name === "string") : [];
  const commentIds = useMemo(() => new Set(comments.map(comment => comment.id)), [comments]);
  const rootComments = comments.filter(comment => !meta(comment, "replyTo") || !commentIds.has(meta(comment, "replyTo")));
  const replies = (commentId: string) => comments.filter(comment => meta(comment, "replyTo") === commentId && !meta(comment, "deletedAt"));
  const shownComments = rootComments.filter(comment => !meta(comment, "deletedAt") || replies(comment.id).length);
  const chooseProject = (id: string, nextStatus = "") => { setProjectId(id); setSelected(null); setStatus(nextStatus); setScope(""); setSearch(""); setQuery(""); setOffset(0); setTab("requests");
    if (["history", "updates"].includes(new URLSearchParams(navigationQuery).get("tab") ?? "")) {
      const next = new URLSearchParams(); if (id) next.set("project",id); if (nextStatus) next.set("status",nextStatus);
      window.history.replaceState(null,"",`/knowledge/development${next.size ? `?${next}` : ""}`);
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(navigationQuery);
    setTab(params.get("tab") === "updates" ? "history" : (["requests", "history", "context", "connections", "guide"] as const).find(value => value === params.get("tab")) ?? "requests");
    deepRequest.current = params.get("request") || "";
    initialProject.current = params.get("project") || "";
    if (!params.get("project") && !params.get("request")) setProjectId("");
    setStatus(FLOW.includes(params.get("status") || "") ? params.get("status") || "" : "");
    setScope(params.get("scope") === "mine" ? "mine" : "");
    setSelected(null);
    if (params.get("new") === "request") {
      const page = params.get("page");
      setPageUrl(page?.startsWith("/") && !page.startsWith("//") ? `${window.location.origin}${page}` : "");
      setModal("request");
    }
  }, [navigationQuery]);

  useEffect(() => {
    const requestedProject = initialProject.current;
    if (!requestedProject || !projects.some(item => item.id === requestedProject)) return;
    setProjectId(requestedProject);
    initialProject.current = "";
  }, [navigationQuery, projects]);

  useEffect(() => {
    if (sessionLoading || (!demo && !accessToken)) return;
    let cancelled = false;
    if (demo) {
      const project = previewRecord({ id: "preview-os-project", record_type: "project", title: "브랜디액션 OS", description: "직원 요청부터 수정·검증·배포 기록까지 한 곳에서 관리합니다.", status: "active", metadata: { repository: "brandyaction-ricky/OS", productionUrl: "https://brandyaction-os.vercel.app" } });
      setProjects([project, previewRecord({ id: "preview-edu", record_type: "project", title: "브랜디에듀", description: "강의 판매·수강·교육 운영", status: "active" }), previewRecord({ id: "preview-myin", record_type: "project", title: "마이인", description: "진단·보고서·회원 경험", status: "active" })]); setLoading(false);
      return;
    }
    projectRecords(accessToken, "project").then(records => {
      if (cancelled) return;
      setProjects([...records].sort((a, b) => (["OS", "Edu", "Myin"].indexOf(projectLabel(a.title)) + 4) % 4 - (["OS", "Edu", "Myin"].indexOf(projectLabel(b.title)) + 4) % 4));
      setProjectId(previous => previous || records.find(item => item.id === initialProject.current)?.id || "");
      setLoading(false);
      if (!records.length) setLoading(false);
    }).catch(reason => { if (!cancelled) { setError(reason.message); setLoading(false); } });
    return () => { cancelled = true; };
  }, [accessToken, demo, sessionLoading, projectRevision]);

  useEffect(() => {
    if (sessionLoading || (!demo && !accessToken)) return;
    let cancelled = false;
    if (demo) {
      setMembers([{ id: "demo-ricky", email: "", display_name: "리키", role: "admin", team: "개발", is_active: true, affiliation: "브랜디액션", roles: [], onboarding: {}, finance_access: false, account_connected: true }]);
      return;
    }
    listMembers(accessToken).then(result => {
      if (!cancelled) setMembers(result.members.filter(member => member.is_active && member.account_connected !== false));
    }).catch(() => { if (!cancelled) setMembers([]); });
    return () => { cancelled = true; };
  }, [accessToken, demo, sessionLoading]);

  useEffect(() => {
    if (!deepRequest.current || demo || !accessToken) return;
    let cancelled = false;
    requestApi<Inbox>(accessToken, `id=${encodeURIComponent(deepRequest.current)}`).then(result => {
      if (cancelled) return;
      const item = result.requests[0];
      if (item) { setSelected(item); if (item.parent_id) setProjectId(item.parent_id); }
      else setError("요청을 찾지 못했습니다. 접근 권한과 링크를 확인해 주세요.");
      deepRequest.current = "";
    }).catch(reason => { if (!cancelled) setError(reason.message); });
    return () => { cancelled = true; };
  }, [accessToken, demo, navigationQuery]);

  useEffect(() => { setOffset(0); }, [projectId, status, query, scope]);
  useEffect(() => {
    if ((!projectId && !status && !scope) || sessionLoading || (!demo && !accessToken)) return;
    let cancelled = false;
    let pending = false;
    const load = async (quiet = false) => {
      if (pending) return;
      pending = true;
      if (!quiet) setLoading(true);
      try {
        let result: Inbox;
        if (demo) {
          const all = demoRequests.filter(item => (!projectId || item.parent_id === projectId) && (!query || `${item.title} ${item.description}`.includes(query)) && (!scope || item.created_by === profile?.id));
          const filtered = all.filter(item => !status || item.status === status);
          result = { requests: filtered.slice(offset, offset + PAGE_SIZE), total: filtered.length, counts: Object.fromEntries(FLOW.map(value => [value, all.filter(item => item.status === value).length])) };
        } else result = await requestApi<Inbox>(accessToken, new URLSearchParams({ ...(projectId ? { projectId } : {}), ...(status ? { status } : {}), ...(scope ? { scope } : {}), q: query, limit: String(PAGE_SIZE), offset: String(offset) }).toString());
        if (!cancelled) { setInbox(result); if (offset > 0 && offset >= result.total) setOffset(Math.max(0, Math.floor((result.total - 1) / PAGE_SIZE) * PAGE_SIZE)); setError(""); }
      } catch (reason) { if (!cancelled) setError(reason instanceof Error ? reason.message : "요청을 불러오지 못했습니다."); }
      finally { pending = false; if (!cancelled) setLoading(false); }
    };
    void load();
    const refresh = () => { if (document.visibilityState === "visible") void load(true); };
    const interval = window.setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    return () => { cancelled = true; clearInterval(interval); window.removeEventListener("focus", refresh); };
  }, [accessToken, demo, demoRequests, projectId, profile?.id, query, status, scope, offset, revision, sessionLoading]);

  useEffect(() => {
    if ((!projectId && tab !== "history") || demo || !accessToken) return;
    let cancelled = false;
    setHistory([]); setHistoryLoading(true); setHistoryError("");
    Promise.all([projectRecords(accessToken, "development_log", projectId), projectRecords(accessToken, "deployment", projectId)]).then(([logs, deployments]) => {
      if (!cancelled) setHistory([...logs, ...deployments].sort((a, b) => b.created_at.localeCompare(a.created_at)));
    }).catch(reason => { if (!cancelled) setHistoryError(reason.message); }).finally(() => { if (!cancelled) setHistoryLoading(false); });
    return () => { cancelled = true; };
  }, [accessToken, demo, projectId, revision, tab]);

  useEffect(() => {
    if (!selectedId) { setComments([]); setCommentsError(""); setReplyTo(null); setMentionIds([]); return; }
    if (demo || !accessToken) { setComments([]); setCommentsError(""); setReplyTo(null); setMentionIds([]); return; }
    let cancelled = false;
    setCommentsLoading(true); setCommentsError(""); setReplyTo(null); setMentionIds([]);
    commentApi<{ comments: OsRecord[] }>(accessToken, selectedId)
      .then(result => { if (!cancelled) setComments(result.comments); })
      .catch(reason => { if (!cancelled) setCommentsError(reason instanceof Error ? reason.message : "요청 대화를 불러오지 못했습니다."); })
      .finally(() => { if (!cancelled) setCommentsLoading(false); });
    return () => { cancelled = true; };
  }, [accessToken, commentRevision, demo, selectedId]);

  useEffect(() => { setAttachmentPreview(null); }, [selectedId]);

  useEffect(() => {
    if (!modal && !copyFallback) return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    modalRef.current?.querySelector<HTMLElement>("input, textarea, select, button")?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving) { setModal(null); setCopyFallback(""); }
      if (event.key === "Tab") {
        const elements = Array.from(modalRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]') || []);
        const first = elements[0], last = elements[elements.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = overflow; window.removeEventListener("keydown", onKey); previous?.focus(); };
  }, [modal, copyFallback, saving]);

  const retryAll = () => { setProjectRevision(value => value + 1); changed(); };
  const changed = useCallback(() => { setRevision(value => value + 1); window.dispatchEvent(new Event("brandy-development-requests-changed")); }, []);
  const open = (value: Modal) => {
    setFormError(""); setRequestAttachmentDragActive(false);
    setRequestAttachmentName(value === "edit" && selected ? meta(selected, "attachmentName") : "");
    setModal(value);
  };
  const copy = async (request?: OsRecord | null) => {
    const project = request ? detailProject : current;
    if (!project) return;
    const text = buildDevelopmentHandoff(project, request, history.filter(item => item.parent_id === project.id));
    try { await navigator.clipboard.writeText(text); setNotice("Work에 전달할 내용을 복사했습니다. 새 채팅에 붙여넣으세요."); }
    catch { setCopyFallback(text); }
  };
  const openAttachment = async (request: OsRecord) => {
    const path = meta(request, "attachmentPath");
    if (!path) return;
    const name = meta(request, "attachmentName") || "첨부 자료";
    const type = meta(request, "attachmentType");
    try {
      const { url } = await getDevelopmentAttachmentUrl(accessToken, path);
      if (!isMarkdownAttachment(name, type)) {
        const anchor = document.createElement("a"); anchor.href = url; anchor.target = "_blank"; anchor.rel = "noreferrer"; anchor.click();
        return;
      }
      setAttachmentPreview({ requestId: request.id, content: "", loading: true, error: "", truncated: false });
      const response = await fetch(url, { cache: "no-store" });
      if (!response.ok) throw new Error("Markdown 내용을 불러오지 못했습니다.");
      const blob = await response.blob();
      const content = await blob.slice(0, MARKDOWN_PREVIEW_MAX_BYTES).text();
      setAttachmentPreview({ requestId: request.id, content, loading: false, error: "", truncated: blob.size > MARKDOWN_PREVIEW_MAX_BYTES });
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "첨부 자료를 열지 못했습니다.";
      if (isMarkdownAttachment(name, type)) setAttachmentPreview({ requestId: request.id, content: "", loading: false, error: message, truncated: false });
      else setError(message);
    }
  };
  const downloadAttachment = async (request: OsRecord) => {
    const path = meta(request, "attachmentPath");
    const name = meta(request, "attachmentName") || "첨부-자료";
    if (!path) return;
    try {
      const { url } = await getDevelopmentAttachmentUrl(accessToken, path, name);
      // A cross-origin signed URL can make Chrome ignore Content-Disposition's UTF-8
      // filename and save its percent-encoded URL segment instead. Download the
      // private object first, then use a same-origin blob URL with the original name.
      const response = await fetch(url, { cache: "no-store" });
      if (!response.ok) throw new Error("첨부 자료를 내려받지 못했습니다.");
      const objectUrl = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a"); anchor.href = objectUrl; anchor.download = name; document.body.appendChild(anchor); anchor.click(); anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "첨부 자료를 내려받지 못했습니다."); }
  };
  const chooseRequestAttachment = (file?: File) => {
    if (!file || !requestAttachmentInputRef.current) return false;
    setFormError("");
    if (file.size <= 0) { requestAttachmentInputRef.current.value = ""; setRequestAttachmentName(""); setFormError("빈 파일은 첨부할 수 없습니다."); return false; }
    if (file.size > 25 * 1024 * 1024) { requestAttachmentInputRef.current.value = ""; setRequestAttachmentName(""); setFormError("첨부 자료는 25MB 이하여야 합니다."); return false; }
    try { developmentAttachmentMimeType(file); }
    catch (reason) { requestAttachmentInputRef.current.value = ""; setRequestAttachmentName(""); setFormError(reason instanceof Error ? reason.message : "지원하는 파일 형식을 선택해 주세요."); return false; }
    const transfer = new DataTransfer(); transfer.items.add(file); requestAttachmentInputRef.current.files = transfer.files;
    setRequestAttachmentName(file.name);
    return true;
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) || "").trim();
    let uploadedPath = "";
    setSaving(true); setFormError("");
    try {
      if (modal === "request" || modal === "featureRequest" || modal === "edit") {
        const file = form.get("attachment");
        let attachment = modal === "edit" && selected ? { path: meta(selected, "attachmentPath"), name: meta(selected, "attachmentName"), size: meta(selected, "attachmentSize"), type: meta(selected, "attachmentType") } : { path: "", name: "", size: "", type: "" };
        if (file instanceof File && file.name && file.size <= 0) throw new Error("빈 파일은 첨부할 수 없습니다.");
        if (!demo && file instanceof File && file.size > 0) {
          const signed = await createDevelopmentAttachmentUpload(accessToken, file);
          uploadedPath = signed.path;
          await uploadDevelopmentAttachment(signed.path, signed.token, file, signed.uploadType);
          attachment = { path: signed.path, name: signed.name, size: String(signed.size), type: signed.type };
        } else if (demo && file instanceof File && file.size > 0) attachment = { path: "", name: file.name, size: String(file.size), type: file.type };
        const body = { title: value("title"), description: value("description"), parentId: value("parentId"), priority: value("priority"), category: value("category"), pageUrl: value("pageUrl"), expectedResult: value("expectedResult"), attachmentUrl: modal === "edit" && selected ? meta(selected, "attachmentUrl") : "", attachmentPath: attachment.path, attachmentName: attachment.name, attachmentSize: attachment.size, attachmentType: attachment.type, ...(modal === "edit" && selected ? { id: selected.id, expectedVersion: selected.version } : {}) };
        let saved: OsRecord;
        if (demo) {
          saved = previewRecord({ ...selected && modal === "edit" ? selected : {}, title: body.title, description: body.description, parent_id: body.parentId, priority: body.priority as OsRecord["priority"], metadata: { ...(modal === "edit" ? selected?.metadata : {}), kind: "development_request", pageUrl: body.pageUrl, category: body.category, expectedResult: body.expectedResult, attachmentUrl: body.attachmentUrl, attachmentPath: body.attachmentPath, attachmentName: body.attachmentName, attachmentSize: body.attachmentSize, attachmentType: body.attachmentType }, version: modal === "edit" ? (selected?.version || 0) + 1 : 1 });
          setDemoRequests(previous => [saved, ...previous.filter(item => item.id !== saved.id)]);
        } else ({ record: saved } = await requestApi<{ record: OsRecord }>(accessToken, "", body, modal === "edit" ? "PATCH" : "POST"));
        const previousPath = modal === "edit" && selected ? meta(selected, "attachmentPath") : "";
        if (!demo && uploadedPath && previousPath && previousPath !== uploadedPath) void deleteDevelopmentAttachment(accessToken, previousPath).catch(() => undefined);
        setSelected(saved); setProjectId(saved.parent_id || projectId); setStatus(""); setQuery(""); setSearch(""); setOffset(0); setTab("requests");
        setNotice(modal === "edit" ? "요청 내용을 수정했습니다." : modal === "featureRequest" ? "추가 개발 요청이 접수됐습니다." : "수정 요청이 접수됐습니다.");
      } else if (modal === "project" || modal === "projectEdit") {
        const repository = value("repository");
        if (repository && !repositoryUrl(repository)) throw new Error("저장소는 owner/repository 또는 GitHub 저장소 주소로 입력해 주세요.");
        const supabaseProjectUrl = value("supabaseProjectUrl");
        const vercelProjectUrl = value("vercelProjectUrl");
        if (supabaseProjectUrl && !projectDashboardUrl(supabaseProjectUrl, "supabase")) throw new Error("Supabase 프로젝트 대시보드 주소를 확인해 주세요.");
        if (vercelProjectUrl && !projectDashboardUrl(vercelProjectUrl, "vercel")) throw new Error("Vercel 프로젝트 대시보드 주소를 확인해 주세요.");
        const documentId = developmentDocumentId(value("developmentDocument"));
        if (documentId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(documentId)) throw new Error("정본 문서 주소 또는 문서 ID를 확인해 주세요.");
        const metadata = { ...(modal === "projectEdit" ? current?.metadata : {}), repository, productionUrl: value("productionUrl"), supabaseProjectUrl, vercelProjectUrl, developmentDocumentId: documentId };
        const body = { recordType: "project", title: value("title"), description: value("description"), status: "active", metadata };
        const saved = demo
          ? previewRecord({ ...(modal === "projectEdit" ? current || {} : {}), record_type: "project", title: body.title, description: body.description, status: "active", metadata, version: modal === "projectEdit" ? (current?.version || 0) + 1 : 1 })
          : modal === "projectEdit" && current
            ? (await updateRecord(accessToken, { ...body, id: current.id, expectedVersion: current.version })).record
            : (await createRecord(accessToken, body)).record;
        setProjects(previous => modal === "projectEdit" ? previous.map(item => item.id === saved.id ? saved : item) : [...previous, saved]); setProjectId(saved.id); if (!demo) setProjectRevision(value => value + 1); setNotice(modal === "projectEdit" ? "프로젝트 연결 정보를 저장했습니다." : "프로젝트를 등록했습니다.");
      } else if ((modal === "log" || modal === "deployment") && current) {
        const body = { recordType: modal === "log" ? "development_log" : "deployment", parentId: current.id, title: value("title"), description: value("description"), status: value("status"), stage: value("environment"), sourceUrl: value("resultUrl") || null, metadata: { repository: meta(current, "repository"), branch: value("branch"), commitSha: value("commitSha"), ...(modal === "log" ? { plainSummary: value("plainSummary") } : {}), checks: value("checks").split("\n").filter(Boolean), nextSteps: value("nextSteps").split("\n").filter(Boolean), requestId: selected?.parent_id === current.id ? selected.id : null } };
        const saved = demo ? previewRecord({ record_type: body.recordType as OsRecord["record_type"], parent_id: current.id, title: body.title, description: body.description, status: body.status, stage: body.stage, source_url: body.sourceUrl, metadata: body.metadata }) : (await createRecord(accessToken, body)).record;
        if (demo) setHistory(previous => [saved, ...previous]);
        setTab("history"); setNotice("작업 결과를 기록했습니다.");
      }
      setModal(null); changed();
    } catch (reason) { setFormError(reason instanceof Error ? reason.message : "저장하지 못했습니다. 입력 내용은 유지됩니다."); }
    finally { setSaving(false); }
  };

  // 내 댓글 고치기 · 지우기: only the author's own, not in the demo. The server keeps the earlier text and shows a deleted one as such.
  const changeComment = async (comment: OsRecord, remove: boolean) => {
    if (!selected || commentSaving || (remove && !window.confirm("이 댓글을 지울까요? 지운 댓글은 되살릴 수 없어요."))) return;
    setCommentSaving(true); setCommentsError("");
    try {
      const saved = (await commentApi<{ comment: OsRecord }>(accessToken, selected.id, remove ? { commentId: comment.id, delete: true } : { commentId: comment.id, body: editing?.text.trim() }, "PATCH")).comment;
      setComments(previous => previous.map(row => row.id === saved.id ? saved : row)); setEditing(null);
    } catch (reason) { setCommentsError(reason instanceof Error ? reason.message : "댓글을 저장하지 못했습니다."); }
    finally { setCommentSaving(false); }
  };
  const commentHeader = (comment: OsRecord) => <header><strong>{commentName(comment)}</strong>{meta(comment, "authorType") === "agent" && <span>AI가 대신 작성</span>}<time dateTime={comment.created_at}>{dateTime(comment.created_at)}{meta(comment, "editedAt") && !meta(comment, "deletedAt") ? ` · 고침 ${dateTime(meta(comment, "editedAt"))}` : ""}</time></header>;
  const commentBody = (comment: OsRecord) => meta(comment, "deletedAt") ? <p className="dev-comment-deleted">지운 댓글이에요</p>
    : editing?.id === comment.id ? <div className="dev-comment-edit"><textarea aria-label="댓글 고치기" rows={5} maxLength={5000} value={editing.text} onChange={event => setEditing({ id: comment.id, text: event.target.value })} />
      <div><button type="button" className="dev-button primary-button" disabled={commentSaving || !editing.text.trim()} onClick={() => void changeComment(comment, false)}>{commentSaving ? "저장 중…" : "저장"}</button><button type="button" className="dev-text-button" disabled={commentSaving} onClick={() => setEditing(null)}>취소</button></div></div>
    : <p>{comment.description}</p>;
  const commentTools = (comment: OsRecord) => !demo && comment.created_by === profile?.id && !meta(comment, "deletedAt") && editing?.id !== comment.id ? <>
    <button type="button" className="dev-text-button" disabled={commentSaving} onClick={() => setEditing({ id: comment.id, text: comment.description ?? "" })}>고치기</button>
    <button type="button" className="dev-text-button danger" disabled={commentSaving} onClick={() => void changeComment(comment, true)}>지우기</button></> : null;
  const submitComment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!selected || commentSaving) return;
    const formElement = event.currentTarget;
    const body = String(new FormData(formElement).get("comment") || "").trim();
    if (!body) return;
    setCommentSaving(true); setCommentsError("");
    try {
      const saved = demo
        ? previewRecord({ record_type: "development_comment", title: replyTo ? "개발 요청 답글" : "개발 요청 댓글", description: body, status: "active", parent_id: selected.id, created_by: profile?.id || "demo-ricky", updated_by: profile?.id || "demo-ricky", metadata: { kind: "development_comment", requestId: selected.id, replyTo: replyTo || "", authorName: profile?.displayName || "리키", authorType: "member", mentionIds, mentionNames: mentionIds.map(id => assigneeName(id)) } })
        : (await commentApi<{ comment: OsRecord }>(accessToken, selected.id, { body, replyTo, mentionIds })).comment;
      setComments(previous => [...previous, saved]);
      formElement.reset(); setReplyTo(null); setMentionIds([]); setNotice(replyTo ? "답글을 남겼습니다." : "댓글을 남겼습니다.");
      if (!demo) setCommentRevision(value => value + 1);
    } catch (reason) { setCommentsError(reason instanceof Error ? reason.message : "댓글을 저장하지 못했습니다."); }
    finally { setCommentSaving(false); }
  };

  const saveResolution = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!selected) return;
    const form = new FormData(event.currentTarget);
    const body: Record<string, string | null> = { ...Object.fromEntries(["status", "resolution", "branch", "commitSha", "prUrl", "deploymentUrl", "plainSummary", "nextAction", "holdReason", "reviewDate"].map(key => [key, String(form.get(key) || "").trim()])), assigneeId: String(form.get("assigneeId") || "").trim() || null };
    for (const key of ["plainSummary", "nextAction", "holdReason", "reviewDate"]) {
      if (body[key] === "" && !(key in selected.metadata)) delete body[key];
    }
    await patchSelected(body);
  };
  const refreshSelected = async () => {
    if (!selected || saving) return;
    try {
      const result = await requestApi<Inbox>(accessToken, `id=${selected.id}`);
      setSelected(result.requests[0] || null); setError("");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "요청을 불러오지 못했습니다."); }
  };
  const patchSelected = async (body: Record<string, unknown>) => {
    if (!selected || saving) return;
    setSaving(true); setError("");
    try {
      const saved = demo ? { ...selected, status: String(body.status || selected.status), assignee_id: Object.hasOwn(body, "assigneeId") ? String(body.assigneeId || "") || null : selected.assignee_id, version: selected.version + 1, metadata: { ...selected.metadata, ...Object.fromEntries(Object.entries(body).filter(([key]) => !["status", "assigneeId"].includes(key))) } } : (await requestApi<{ record: OsRecord }>(accessToken, "", { ...body, id: selected.id, expectedVersion: selected.version }, "PATCH")).record;
      setSelected(saved); setOffset(0);
      if (demo) setDemoRequests(previous => previous.map(item => item.id === saved.id ? saved : item));
      changed(); setNotice("담당자와 처리 상태를 저장했습니다.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "상태를 변경하지 못했습니다."); }
    finally { setSaving(false); }
  };
  const deleteSelected = async () => {
    if (!selected || saving || !window.confirm(`“${selected.title}” 요청을 삭제할까요?\n삭제한 요청은 목록에서 사라집니다.`)) return;
    setSaving(true); setError("");
    try {
      if (demo) setDemoRequests(previous => previous.filter(item => item.id !== selected.id));
      else await requestApi<{ archived: true }>(accessToken, new URLSearchParams({ id: selected.id, expectedVersion: String(selected.version) }).toString(), undefined, "DELETE");
      setSelected(null); setOffset(0); changed(); setNotice("개발 요청을 삭제했습니다.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "개발 요청을 삭제하지 못했습니다."); }
    finally { setSaving(false); }
  };
  const pending = useMemo(() => ["backlog", "active", "review", "blocked"].reduce((sum, key) => sum + (inbox.counts[key] || 0), 0), [inbox.counts]);
  const selectedHistory = useMemo(() => selected ? history.filter(item => meta(item, "requestId") === selected.id) : [], [history, selected]);

  return <div className="dev-workspace">
    <header className="dev-page-header"><div><PageTitle /><p>불편한 점과 필요한 기능을 남기고, 무엇이 바뀌었는지 함께 확인하세요.</p></div><div className="dev-actions"><button className="dev-button secondary-button" disabled={!current} onClick={() => copy()}><Copy size={14} /> Work에서 이어하기</button><button className="dev-button secondary-button" onClick={() => open("request")} disabled={saving || !projects.length}><Plus size={15} /> 수정 요청</button><button className="dev-button primary-button" onClick={() => open("featureRequest")} disabled={saving || !projects.length}><Plus size={15} /> 추가 개발 요청</button></div></header>
    {demo && <div className="dev-banner">미리보기 · 여기서 등록한 내용은 현재 화면에서만 유지됩니다.</div>}
    {notice && <div className="dev-notice" role="status"><CheckCircle2 size={15} />{notice}<button aria-label="안내 닫기" onClick={() => setNotice("")}><X size={14} /></button></div>}
    {error && <div className="dev-error" role="alert"><CircleAlert size={15} />{error}<button onClick={retryAll}>다시 불러오기</button></div>}
    <nav className="dev-project-navigation" aria-label="프로젝트 전환"><button disabled={saving} aria-current={!projectId ? "page" : undefined} onClick={() => chooseProject("")}>전체 현황</button>{projects.map(item => <button key={item.id} disabled={saving} aria-current={projectId === item.id ? "page" : undefined} onClick={() => chooseProject(item.id)}>{projectLabel(item.title)}</button>)}</nav>
    <div className="dev-project-bar"><label><FolderGit2 size={15} /><select aria-label="개발 프로젝트 선택" disabled={saving} value={projectId} onChange={event => { setProjectId(event.target.value); setSelected(null); }}><option value="">전체 현황</option>{projects.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label><SafeLink url={current ? repositoryUrl(meta(current, "repository")) : null}>GitHub 저장소</SafeLink>{current && developmentDocumentUrl(meta(current, "developmentDocumentId")) ? <a href={developmentDocumentUrl(meta(current, "developmentDocumentId"))}>프로젝트 정본<ArrowUpRight size={13} /></a> : null}{admin && <button className="dev-text-button" onClick={() => open("project")}><Plus size={13} /> 프로젝트 추가</button>}</div>
    {admin && <ReleaseNoticeCheck key={projectId} token={accessToken} demo={demo} history={history} projectId={projectId} projects={projects} revision={revision} />}
    {!current && !status && !scope && tab !== "history" && <DevelopmentProjectOverview projects={projects} token={accessToken} demo={demo} requests={demoRequests} onChoose={chooseProject} />}
    {current && <div className="dev-tabs" role="tablist" aria-label="개발 관리 보기">{([["requests", "개발 요청"], ["history", "업데이트 내역"], ["context", "프로젝트 맥락"], ["connections", "연결 정보"], ["guide", "운영 방법"]] as const).map(([id, label]) => <button key={id} role="tab" aria-selected={tab === id} onClick={() => { setTab(id); const next = new URLSearchParams(navigationQuery); next.set("tab",id); if(projectId) next.set("project",projectId); window.history.replaceState(null,"",`/knowledge/development?${next}`); }}>{label}{id === "requests" && <span>{loading ? "…" : pending}</span>}</button>)}</div>}
    {current && tab === "context" && <details open className="dev-project-context"><summary>프로젝트 맥락·협업 방식</summary><p>{current.description}</p><dl><dt>저장소</dt><dd>{meta(current, "repository") || meta(current, "frontendRepository") || "미지정"}</dd><dt>운영 주소</dt><dd>{meta(current, "productionUrl") || "미지정"}</dd><dt>배포 규칙</dt><dd>{meta(current, "deploymentRule") || "프로젝트 저장소 지침 확인"}</dd><dt>현재 우선순위</dt><dd>{meta(current, "currentPriority") || "최근 개발 기록과 미완료 요청을 확인하세요."}</dd><dt>협업</dt><dd>요청 접수 → Work 인수인계 → 브랜치·PR → 검증 → 승인된 배포 → 같은 요청에 결과 기록</dd></dl></details>}
    {(current || status || scope) && tab === "requests" && <>
      <div className="dev-toolbar"><div className="dev-filters"><button className={!status ? "active" : ""} onClick={() => setStatus("")}>전체</button>{FLOW.map(value => <button key={value} className={status === value ? "active" : ""} onClick={() => setStatus(value)}>{LABELS[value]}<span>{loading ? "·" : inbox.counts[value] || 0}</span></button>)}</div><div className="dev-search-tools"><form onSubmit={event => { event.preventDefault(); setQuery(search.trim()); }}><Search size={14} /><input aria-label="수정요청 검색" value={search} onChange={event => setSearch(event.target.value)} placeholder="요청 검색 후 Enter" /><button aria-label="검색 실행" type="submit"><ArrowUpRight size={13} /></button></form><button className="dev-button secondary-button" aria-pressed={Boolean(scope)} onClick={() => setScope(value => value ? "" : "mine")}><SlidersHorizontal size={13} /> 내 요청</button><button className="dev-button secondary-button" aria-label="요청 새로고침" onClick={changed} disabled={loading}><RefreshCw size={14} /></button></div></div>
      {(loading || inbox.requests.length > 0 || selected) && <div className={`dev-inbox-layout ${selected ? "has-detail" : ""}`}><section className="dev-inbox" aria-label="수정요청 목록">
        <div className="dev-list-head"><span>요청</span><span>상태 / 등록일</span></div>
        {loading ? <div className="dev-empty"><Loader2 className="dev-spin" size={22} /><p>요청을 불러오는 중입니다.</p></div> : inbox.requests.map(item => <button className={`dev-request-row ${selected?.id === item.id ? "selected" : ""}`} disabled={saving} key={item.id} onClick={() => { setSelected(item); setError(""); }}><span className={`dev-priority ${item.priority}`} title={`우선순위 ${PRIORITY[item.priority]}`} /><div className="dev-row-main"><small>{!current && `${projects.find(project => project.id === item.parent_id)?.title || "프로젝트 미지정"} · `}{CATEGORIES[meta(item, "category")] || "수정요청"} · {item.id.slice(0, 8)}</small><strong>{item.title}</strong><span>{requestPlainSummary(item).summary}</span><small>다음 · {requestPlainSummary(item).nextAction}</small>{item.status === "blocked" && <small>보류 · {requestPlainSummary(item).holdReason || "사유 미입력"} · 재검토 {requestPlainSummary(item).reviewDate || "날짜 미지정"}</small>}</div><div className="dev-row-meta"><Status value={item.status} />{item.assignee_id && <span className="dev-assignee"><UserRound size={10} />{assigneeName(item.assignee_id)}</span>}<time dateTime={item.created_at}>{date(item.created_at)}</time></div></button>)}
        {inbox.total > PAGE_SIZE && <div className="dev-pagination"><button disabled={offset === 0 || loading} onClick={() => setOffset(value => Math.max(0, value - PAGE_SIZE))}>이전</button><span>{offset + 1}–{Math.min(offset + PAGE_SIZE, inbox.total)} / {inbox.total}</span><button disabled={offset + PAGE_SIZE >= inbox.total || loading} onClick={() => setOffset(value => value + PAGE_SIZE)}>다음</button></div>}
      </section>
      {selected && <aside className="dev-detail" aria-label="개발 요청 상세"><div className="dev-detail-top"><span>요청 상세 · {selected.id.slice(0, 8)}</span><button className="dev-icon-button" aria-label="요청 상세 닫기" disabled={saving} onClick={() => setSelected(null)}><X size={17} /></button></div><div className="dev-detail-body"><Status value={selected.status} /><h2>{selected.title}</h2><div className="dev-detail-properties"><span>{CATEGORIES[meta(selected, "category")] || "개발 요청"}</span><span>우선순위 {PRIORITY[selected.priority]}</span><span className="dev-assignee"><UserRound size={10} />담당자 {assigneeName(selected.assignee_id)}</span><span>{date(selected.created_at)} 등록</span></div><section><h3>{meta(selected, "category") === "feature" ? "필요한 기능" : "현재 문제"}</h3><p>{selected.description}</p></section>{meta(selected, "expectedResult") && <section><h3>기대하는 결과</h3><p>{meta(selected, "expectedResult")}</p></section>}<div className="dev-detail-links"><SafeLink url={fullPageUrl(meta(selected, "pageUrl"))}>{meta(selected, "category") === "feature" ? "관련 페이지" : "문제가 발생한 페이지"}</SafeLink>{meta(selected, "attachmentPath") ? <div className="dev-attachment-card"><FileText size={18} /><span><strong>{meta(selected, "attachmentName") || "첨부 자료"}</strong><small>{attachmentTypeLabel(meta(selected, "attachmentName"), meta(selected, "attachmentType"))}{meta(selected, "attachmentSize") ? ` · ${fileSize(meta(selected, "attachmentSize"))}` : ""}</small></span><div><button type="button" onClick={() => openAttachment(selected)}>{isMarkdownAttachment(meta(selected, "attachmentName"), meta(selected, "attachmentType")) ? <><Eye size={13} /> 내용 확인</> : <><ArrowUpRight size={13} /> 열기</>}</button><button type="button" onClick={() => downloadAttachment(selected)}><Download size={13} /> 내려받기</button></div></div> : <SafeLink url={meta(selected, "attachmentUrl")}>첨부 자료 확인</SafeLink>}</div>{attachmentPreview?.requestId === selected.id ? <section className="dev-attachment-preview"><header><span><FileText size={14} /> Markdown 원문 미리보기</span><button type="button" onClick={() => setAttachmentPreview(null)}>닫기</button></header>{attachmentPreview.loading ? <p role="status">내용을 불러오는 중입니다…</p> : attachmentPreview.error ? <p className="dev-attachment-preview-error">{attachmentPreview.error}</p> : <><pre>{attachmentPreview.content || "빈 내용입니다."}</pre>{attachmentPreview.truncated ? <small>앞부분 256KB만 표시했습니다. 전체 내용은 내려받아 확인해 주세요.</small> : null}</>}</section> : null}<button className="dev-button secondary-button dev-wide" onClick={() => copy(selected)}><Copy size={14} /> 이 요청을 Work에 전달</button>
      {(admin || selected.created_by === profile?.id) && <div className="dev-request-actions">{(admin || selected.status === "backlog") && <button className="dev-text-button" onClick={() => open("edit")}>요청 내용 수정</button>}<button className="dev-text-button danger" disabled={saving} onClick={deleteSelected}><Trash2 size={13} /> 요청 삭제</button></div>}
      <section className="dev-plain-summary"><h3>진행 안내</h3><p>{requestPlainSummary(selected).summary}</p><p>다음 · {requestPlainSummary(selected).nextAction}</p>{selected.status === "blocked" && <p>보류 · {requestPlainSummary(selected).holdReason || "사유 미입력"} · 재검토 {requestPlainSummary(selected).reviewDate || "날짜 미지정"}</p>}</section>
      <section className="dev-resolution"><h3><GitCommitHorizontal size={14} /> 처리 결과</h3><p>{meta(selected, "resolution") || "아직 처리 결과가 등록되지 않았습니다."}</p><div className="dev-detail-links"><SafeLink url={meta(selected, "prUrl")}>GitHub 변경 내역</SafeLink><SafeLink url={meta(selected, "deploymentUrl")}>반영 화면 확인</SafeLink></div>{meta(selected, "commitSha") && <small>커밋 {meta(selected, "commitSha").slice(0, 12)}</small>}</section>
      <section className="dev-linked-history"><h3><GitBranch size={14} /> 자동 연결된 개발 이력 <span>{selectedHistory.length}</span></h3>{historyLoading ? <p>연결 기록을 확인하는 중입니다.</p> : selectedHistory.length ? selectedHistory.slice(0, 5).map(item => <article key={item.id}><div><strong>{item.title}</strong><Status value={item.status} /></div><p className="dev-history-desc" tabIndex={0} title="눌러서 전체 보기">{item.description}</p><small>{date(item.created_at)}{meta(item, "branch") && ` · ${meta(item, "branch")}`}{meta(item, "commitSha") && ` · ${meta(item, "commitSha").slice(0, 12)}`}</small><SafeLink url={item.source_url}>결과 확인</SafeLink></article>) : <p>이 요청 ID로 저장된 개발·배포 기록이 아직 없습니다. Work에서 로그를 남길 때 요청 ID를 함께 보내면 여기에 자동으로 표시됩니다.</p>}</section>
      <section className="dev-comments" aria-label="요청 대화">
        <h3><MessageCircle size={14} /> 요청 대화 <span>{comments.filter(comment => !meta(comment, "deletedAt")).length}</span>{!demo && <button type="button" aria-label="요청 대화 새로고침" disabled={commentsLoading} onClick={() => setCommentRevision(value => value + 1)}><RefreshCw className={commentsLoading ? "dev-spin" : ""} size={13} /></button>}</h3>
        {commentsError && <div className="dev-error" role="alert">{commentsError}</div>}
        {commentsLoading ? <p className="dev-comment-empty">대화를 불러오는 중입니다.</p> : shownComments.length ? <div className="dev-comment-list">{shownComments.map(comment => <article className="dev-comment" key={comment.id}>
          {commentHeader(comment)}
          {commentMentionNames(comment).length > 0 && !meta(comment, "deletedAt") && <div className="dev-comment-mentions">{commentMentionNames(comment).map((name, index) => <span key={`${name}-${index}`}>@{name}</span>)}</div>}
          {commentBody(comment)}
          {!meta(comment, "deletedAt") && <button type="button" className="dev-text-button" onClick={() => { setReplyTo(comment.id); setMentionIds(comment.created_by && comment.created_by !== profile?.id && members.some(member => member.id === comment.created_by) ? [comment.created_by] : []); }}><CornerDownRight size={13} /> 답글</button>}
          {commentTools(comment)}
          {replies(comment.id).map(reply => <div className="dev-comment-reply" key={reply.id}>{commentHeader(reply)}{commentMentionNames(reply).length > 0 && <div className="dev-comment-mentions">{commentMentionNames(reply).map((name, index) => <span key={`${name}-${index}`}>@{name}</span>)}</div>}{commentBody(reply)}{commentTools(reply)}</div>)}
        </article>)}</div> : <p className="dev-comment-empty">아직 대화가 없습니다. 진행 상황이나 확인할 내용을 남겨 보세요.</p>}
        <form className="dev-comment-form" onSubmit={submitComment}>
          {replyTo && <div className="dev-reply-target"><span><CornerDownRight size={13} /> {commentName(comments.find(comment => comment.id === replyTo) || selected)}님의 댓글에 답글</span><button type="button" onClick={() => { setReplyTo(null); setMentionIds([]); }}>취소</button></div>}
          <details className="dev-mention-picker">
            <summary>@ 함께 볼 사람{mentionIds.length > 0 && <span>{mentionIds.length}명</span>}</summary>
            <div>{members.filter(member => member.id !== profile?.id).map(member => {
              const checked = mentionIds.includes(member.id);
              return <label key={member.id}><input type="checkbox" checked={checked} onChange={() => setMentionIds(previous => checked ? previous.filter(id => id !== member.id) : [...previous, member.id])} /><span>@{member.display_name || member.email.split("@")[0]}</span><small>{member.team || member.affiliation}</small></label>;
            })}{members.filter(member => member.id !== profile?.id).length === 0 && <p>멘션할 수 있는 활성 구성원이 없습니다.</p>}</div>
          </details>
          {mentionIds.length > 0 && <div className="dev-selected-mentions">{mentionIds.map(id => <button type="button" key={id} onClick={() => setMentionIds(previous => previous.filter(value => value !== id))}>@{assigneeName(id)} <X size={11} /></button>)}</div>}
          <label>{replyTo ? "답글" : "댓글"}<textarea name="comment" required rows={5} maxLength={5000} placeholder={replyTo ? "답글을 입력하세요." : "진행 상황, 질문, 확인할 내용을 남겨 주세요."} /></label>
          <button className="dev-button primary-button" disabled={commentSaving}>{commentSaving ? <><Loader2 className="dev-spin" size={14} /> 저장 중…</> : <><Send size={13} /> {replyTo ? "답글 남기기" : "댓글 남기기"}</>}</button>
        </form>
      </section>
      {admin ? <form key={`${selected.id}-${selected.version}`} className="dev-resolution-form" onSubmit={saveResolution}><h3>담당자·처리 상태 업데이트</h3>{!demo && <button type="button" className="dev-text-button" disabled={saving} onClick={refreshSelected}>최신 요청 다시 열기 · 입력 중인 내용 초기화</button>}<label>담당자<select name="assigneeId" defaultValue={selected.assignee_id || ""}><option value="">담당자 미지정</option>{selected.assignee_id && !members.some(member => member.id === selected.assignee_id) && <option value={selected.assignee_id}>{assigneeName(selected.assignee_id)} · 현재 비활성</option>}{members.map(member => <option key={member.id} value={member.id}>{member.display_name || member.email}</option>)}</select></label><label>상태<select name="status" defaultValue={selected.status}>{FLOW.map(value => <option key={value} value={value}>{LABELS[value]}</option>)}</select></label><label>쉬운 설명<input name="plainSummary" maxLength={240} defaultValue={meta(selected, "plainSummary")} placeholder="직원이 이해할 수 있는 한 줄" /></label><label>다음 행동<input name="nextAction" maxLength={500} defaultValue={meta(selected, "nextAction")} /></label><label>보류 사유<textarea name="holdReason" maxLength={2000} defaultValue={meta(selected, "holdReason")} /></label><label>재검토일<input name="reviewDate" type="date" defaultValue={meta(selected, "reviewDate")} /></label><label>수정 내용·검증 결과<textarea name="resolution" rows={4} defaultValue={meta(selected, "resolution")} maxLength={10000} placeholder="무엇을 수정했고 어떻게 확인했나요? 해결 처리 시 필수" /></label><details><summary><GitBranch size={13} /> 코드·배포 연결</summary><label>브랜치<input name="branch" defaultValue={meta(selected, "branch")} maxLength={200} /></label><label>커밋 SHA<input name="commitSha" defaultValue={meta(selected, "commitSha")} pattern="[a-fA-F0-9]{7,40}" /></label><label>GitHub PR 주소<input type="url" name="prUrl" defaultValue={meta(selected, "prUrl")} placeholder="https://github.com/…/pull/…" /></label><label>미리보기 또는 운영 주소<input type="url" name="deploymentUrl" defaultValue={meta(selected, "deploymentUrl")} /></label></details><button className="dev-button primary-button dev-wide" disabled={saving}>{saving ? "저장 중…" : "담당자·처리 결과 저장"}</button></form> : null}
      {selected.created_by === profile?.id && ["done", "review"].includes(selected.status) && <button className="dev-button secondary-button dev-wide" disabled={saving} onClick={() => patchSelected({ status: "backlog" })}>아직 문제가 있어요 · 다시 요청</button>}
      </div></aside>}
      </div>}
      {!loading && !inbox.requests.length && !selected ? <p className="dev-no-results" role="status">표시할 요청이 없습니다. {status || query || scope ? "검색어와 필터를 바꿔보세요." : "새 요청은 상단의 수정 요청에서 등록할 수 있습니다."}</p> : null}
    </>}
    {tab === "history" && <section className="dev-history"><header><div><h2>변경과 배포의 기록</h2><p>작업 기록과 실제 배포 결과를 각각 남깁니다.</p></div>{admin && <div className="dev-actions"><button className="dev-button secondary-button" disabled={!current} onClick={() => open("log")}><FileText size={14} /> 개발 기록</button><button className="dev-button secondary-button" disabled={!current} onClick={() => open("deployment")}><Rocket size={14} /> 배포 기록</button></div>}</header>{historyError && <div className="dev-error" role="alert">{historyError}<button onClick={retryAll}>다시 불러오기</button></div>}{historyLoading ? <div className="dev-empty"><Loader2 className="dev-spin" size={22} />기록을 불러오는 중입니다.</div> : history.filter(item => !projectId || item.parent_id === projectId).map(item => <article key={item.id}><span className="dev-history-icon">{item.record_type === "deployment" ? <Rocket size={16} /> : <GitCommitHorizontal size={16} />}</span><div><div className="dev-history-title"><h3>{item.title}</h3><Status value={item.status} /></div><p className="dev-history-desc" tabIndex={0} title="눌러서 전체 보기">{item.description}</p><small>{date(item.created_at)} · {item.stage || "환경 미기재"} {meta(item, "branch") && `· ${meta(item, "branch")}`} {meta(item, "commitSha") && `· ${meta(item, "commitSha").slice(0, 12)}`}</small>{meta(item, "requestId") && <a className="dev-history-request-link" href={`/knowledge/development?request=${encodeURIComponent(meta(item, "requestId"))}`}>연결 요청 · {meta(item, "requestId").slice(0, 8)}<ArrowUpRight size={13} /></a>}{Array.isArray(item.metadata.checks) && <ul>{item.metadata.checks.filter(check => typeof check === "string").map((check, index) => <li key={index}>{String(check)}</li>)}</ul>}{Array.isArray(item.metadata.nextSteps) && item.metadata.nextSteps.length > 0 && <p className="dev-next-steps">다음 작업: {item.metadata.nextSteps.map(String).join(" · ")}</p>}<SafeLink url={item.source_url}>결과 보기</SafeLink></div></article>)}{!historyLoading && !historyError && !history.some(item => !projectId || item.parent_id === projectId) && <div className="dev-empty"><GitCommitHorizontal size={25} /><h3>아직 작업 기록이 없습니다</h3><p>Work에서 수정한 뒤 브랜치·커밋·검증 결과를 남기세요.</p></div>}</section>}
    {current && tab === "guide" && <section className="dev-guide"><div><span className="dev-kicker">팀과 함께</span><h2>불편함과 아이디어를 바로 요청하세요.</h2><p>불편한 점은 ‘수정 요청’, 새 기능 아이디어는 ‘추가 개발 요청’으로 남기세요. 자료나 이미지를 파일로 함께 올릴 수 있습니다.</p><ol><li><strong>직원 · 요청 남기기</strong><span>프로젝트·요청 내용·기대 결과와 참고 자료를 기록합니다.</span></li><li><strong>리키 · Work에서 수정하기</strong><span>요청 상세의 ‘Work에 전달’을 복사해 새 채팅에서 작업을 시작합니다.</span></li><li><strong>개발 · GitHub에 버전 남기기</strong><span>수정 내용을 따로 저장해 두고 테스트와 미리보기 화면을 확인합니다.</span></li><li><strong>운영 · 검토하고 결과 남기기</strong><span>같은 요청에 처리 결과와 반영 화면을 연결합니다. 문제가 남으면 다시 요청할 수 있습니다.</span></li></ol></div><aside><h3>세 곳의 역할</h3><p><strong>회사 OS</strong> 요청·처리 상태·개발·배포 기록</p><p><strong>ChatGPT Work</strong> 분석·코드 수정·검증</p><p><strong>GitHub</strong> 코드 버전·변경 검토·되돌리기</p><hr /><p>요청은 OS에 접수되며 열린 화면은 60초마다, 탭에 돌아오면 즉시 갱신됩니다.</p><p>Work 작업은 요청의 맥락을 전달해 시작합니다. 요청 등록만으로 자동 수정·배포가 실행되지는 않습니다.</p><button className="dev-button secondary-button dev-wide" disabled={!current} onClick={() => copy()}><Copy size={14} /> 프로젝트 이어가기 복사</button></aside></section>}
    {current && tab === "connections" && <section className="dev-guide"><div><h2>{current.title} 연결 정보</h2><p>개발 환경에서 검증한 뒤 운영 반영 상태를 별도로 기록합니다.</p>{[["GitHub 저장소", repositoryUrl(meta(current, "repository") || meta(current, "frontendRepository"))], ["백엔드 저장소", repositoryUrl(meta(current, "backendRepository"))], ["개발 사이트", meta(current, "developmentUrl") || meta(current, "devUrl")], ["운영 사이트", meta(current, "productionUrl")], ["Supabase 프로젝트", projectDashboardUrl(meta(current, "supabaseProjectUrl"), "supabase")], ["Vercel 프로젝트", projectDashboardUrl(meta(current, "vercelProjectUrl"), "vercel")]].map(([label, url]) => <p key={label}>{label}: {safeWebUrl(url) ? <SafeLink url={url}>{url}</SafeLink> : "미등록"}</p>)}<p>프로젝트 정본: {developmentDocumentUrl(meta(current, "developmentDocumentId")) ? <a href={developmentDocumentUrl(meta(current, "developmentDocumentId"))}>{developmentDocumentUrl(meta(current, "developmentDocumentId"))}<ArrowUpRight size={13} /></a> : "미등록"}</p><p>개발 브랜치: {meta(current, "developmentBranch") || meta(current, "devBranch") || "미등록"}</p><p>운영 브랜치: {meta(current, "productionBranch") || "미등록"}</p>{admin ? <button className="dev-button secondary-button" onClick={() => open("projectEdit")}>연결 정보 수정</button> : null}</div><aside><h3>정본과 개발 기록</h3><p>프로젝트 정본 문서를 연결하면 해당 문서의 읽기 화면에 요청 상태와 개발·배포 기록이 실시간으로 표시됩니다.</p><p>자유 서술 본문과 버전은 자동으로 수정하지 않습니다.</p></aside></section>}
      {modal === "request" && <DevelopmentRequestDrawer open onClose={() => setModal(null)} initialPageUrl={pageUrl} initialProjectId={projectId} onCreated={record => { setModal(null); setNotice("수정 요청이 접수됐습니다."); setSelected(record); setProjectId(record.parent_id || projectId); changed(); }} />}
      {((modal && modal !== "request") || copyFallback) && <div className="dev-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !saving) { setModal(null); setCopyFallback(""); } }}><div ref={modalRef} className="dev-modal" role="dialog" aria-modal="true" aria-labelledby="dev-modal-title"><header><div><span className="dev-kicker">{copyFallback ? "Work 인수인계" : "개발 관리"}</span><h2 id="dev-modal-title">{copyFallback ? "아래 내용을 복사해 주세요" : modal === "project" ? "프로젝트 추가" : modal === "projectEdit" ? "프로젝트 연결 수정" : modal === "log" ? "개발 기록 남기기" : modal === "deployment" ? "배포 결과 남기기" : modal === "edit" ? "요청 내용 수정" : modal === "featureRequest" ? "어떤 기능이 더 필요하신가요?" : "무엇이 불편하셨나요?"}</h2></div><button disabled={saving} className="dev-icon-button" aria-label="입력창 닫기" onClick={() => { setModal(null); setCopyFallback(""); }}><X size={19} /></button></header>{copyFallback ? <div className="dev-modal-fields"><textarea aria-label="Work 전달 내용" readOnly rows={20} value={copyFallback} onFocus={event => event.target.select()} /></div> : <form onSubmit={submit}><div className="dev-modal-fields">{formError && <div className="dev-error" role="alert">{formError}</div>}
      {(modal === "request" || modal === "featureRequest" || modal === "edit") ? <><label>프로젝트<select name="parentId" required defaultValue={modal === "edit" ? selected?.parent_id || projectId : projectId}><option value="" disabled>프로젝트를 선택하세요</option>{projects.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label><div className="dev-form-grid"><label>요청 종류<select name="category" defaultValue={modal === "edit" ? meta(selected, "category") || "bug" : modal === "featureRequest" ? "feature" : "bug"}>{Object.entries(CATEGORIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label>업무 영향<select name="priority" defaultValue={modal === "edit" ? selected?.priority : "normal"}><option value="normal">보통 · 사용은 가능해요</option><option value="high">높음 · 업무가 지연돼요</option><option value="urgent">긴급 · 업무를 못해요</option><option value="low">낮음 · 나중에 개선해도 돼요</option></select></label></div><label>제목<input name="title" required maxLength={240} defaultValue={modal === "edit" ? selected?.title : ""} placeholder={modal === "featureRequest" ? "예: 요청에 담당자와 완료 예정일을 지정하고 싶어요" : "예: 원고를 저장해도 목록에 나타나지 않아요"} /></label><label>{modal === "featureRequest" ? "관련 페이지" : "문제가 발생한 페이지"}<input name="pageUrl" type="url" maxLength={2000} defaultValue={modal === "edit" ? fullPageUrl(meta(selected, "pageUrl")) : pageUrl} placeholder="https://brandyaction-os.vercel.app/…" /></label><label>{modal === "featureRequest" ? "어떤 기능이 필요한가요?" : "현재 어떤 문제가 있나요?"}<textarea name="description" required rows={4} maxLength={10000} defaultValue={modal === "edit" ? selected?.description : ""} placeholder={modal === "featureRequest" ? "누가, 언제, 어떤 목적으로 사용할 기능인지 적어 주세요." : "누른 버튼과 화면에 나온 결과를 적어 주세요."} /></label><label>{modal === "featureRequest" ? "어떻게 사용되면 좋을까요?" : "어떤 결과를 원하시나요?"}<textarea name="expectedResult" required rows={3} maxLength={5000} defaultValue={modal === "edit" ? meta(selected, "expectedResult") : ""} placeholder="원하는 화면이나 동작을 적어 주세요." /></label><label className="dev-file-field"><span>자료 또는 이미지 <small>선택·끌어놓기 · 최대 25MB</small></span><span className={`dev-file-picker ${requestAttachmentDragActive ? "drag-active" : ""}`} onDragEnter={(event) => { event.preventDefault(); setRequestAttachmentDragActive(true); }} onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = "copy"; }} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setRequestAttachmentDragActive(false); }} onDrop={(event) => { event.preventDefault(); setRequestAttachmentDragActive(false); const selectedFile = chooseRequestAttachment(event.dataTransfer.files[0]); if (selectedFile && event.dataTransfer.files.length > 1) setFormError("첨부는 한 요청에 파일 1개만 올릴 수 있어 첫 번째 파일을 선택했습니다."); }}><UploadCloud size={18} /><span>{requestAttachmentName ? `선택한 파일: ${requestAttachmentName}` : "이미지·영상·문서·Markdown 파일 선택 또는 끌어놓기"}</span><input ref={requestAttachmentInputRef} aria-label="자료 또는 이미지 선택" name="attachment" type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm,application/pdf,text/plain,text/markdown,.md,text/csv,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.zip" onChange={(event) => { const file = event.target.files?.[0]; if (!file) return; try { developmentAttachmentMimeType(file); setRequestAttachmentName(file.name); setFormError(file.size <= 0 ? "빈 파일은 첨부할 수 없습니다." : file.size > 25 * 1024 * 1024 ? "첨부 자료는 25MB 이하여야 합니다." : ""); } catch (reason) { setFormError(reason instanceof Error ? reason.message : "지원하는 파일 형식을 선택해 주세요."); event.target.value = ""; setRequestAttachmentName(""); } }} /></span></label><p className="dev-field-help">요청 내용과 첨부 자료는 회사 구성원이 확인합니다. Markdown은 안전한 원문 미리보기로 표시하며 HTML·스크립트를 실행하지 않습니다. 비밀번호나 고객 개인정보는 입력하지 마세요.</p></> : modal === "project" || modal === "projectEdit" ? <><label>프로젝트명<input name="title" required maxLength={240} defaultValue={modal === "projectEdit" ? current?.title : ""} placeholder="프로젝트명" /></label><label>목적과 완료 기준<textarea name="description" required rows={4} defaultValue={modal === "projectEdit" ? current?.description : ""} placeholder="이 프로젝트로 해결할 업무와 완료 기준" /></label><label>GitHub 저장소<input name="repository" defaultValue={modal === "projectEdit" ? meta(current, "repository") : ""} placeholder="owner/repository" /></label><label>운영 주소<input name="productionUrl" type="url" defaultValue={modal === "projectEdit" ? meta(current, "productionUrl") : ""} placeholder="https://…" /></label><label>프로젝트 정본 문서<input name="developmentDocument" defaultValue={modal === "projectEdit" ? developmentDocumentUrl(meta(current, "developmentDocumentId")) : ""} placeholder="OS 문서 주소 또는 문서 ID" /></label><p className="dev-field-help">연결된 정본을 열면 요청·상태·개발·배포 기록이 실시간으로 표시됩니다. 문서 본문은 자동 수정하지 않습니다.</p></> : <><label>기록 제목<input name="title" required maxLength={240} placeholder="예: 수정요청 접수·처리 기능 반영" /></label>{modal === "log" && <label>직원에게 알릴 내용<textarea name="plainSummary" maxLength={2500} rows={3} placeholder="무엇이 바뀌고 어떻게 쓰면 되는지 적어 주세요." /><small>환경이 운영이고 상태가 완료이면 저장 후 텔레그램에 공지됩니다. 같은 배포의 커밋을 입력해 주세요.</small></label>}<label>변경 내용과 결과<textarea name="description" required maxLength={10000} rows={5} /></label><div className="dev-form-grid"><label>환경<select name="environment" defaultValue="local"><option value="local">로컬</option><option value="dev">Preview</option><option value="production">운영</option></select></label><label>상태<select name="status" defaultValue={modal === "log" ? "working" : "ready"}>{(modal === "log" ? ["working", "tested", "dev_deployed", "review", "completed", "blocked"] : ["deploying", "ready", "failed", "rolled_back"]).map(value => <option key={value} value={value}>{LABELS[value]}</option>)}</select></label></div><label>브랜치<input name="branch" maxLength={200} placeholder="codex/수정주제-날짜" /></label><label>커밋 SHA<input name="commitSha" required={modal === "deployment"} pattern="[a-fA-F0-9]{7,40}" /></label><label>검증 내용 <small>한 줄에 하나씩</small><textarea name="checks" required rows={4} placeholder="테스트 통과\n원고 저장 후 새로고침하여 유지 확인\n모바일 확인 미실시" /></label><label>결과 또는 배포 주소<input name="resultUrl" type="url" required={modal === "deployment"} /></label><label>남은 문제와 다음 작업<textarea name="nextSteps" rows={3} /></label><p className="dev-field-help">이 양식은 이미 수행한 작업을 기록합니다. 저장으로 코드 배포가 실행되지는 않습니다.</p></>}
      {(modal === "project" || modal === "projectEdit") ? <><label>Supabase 프로젝트 링크<input name="supabaseProjectUrl" type="url" defaultValue={modal === "projectEdit" ? meta(current, "supabaseProjectUrl") : ""} placeholder="https://supabase.com/dashboard/project/…" /></label><label>Vercel 프로젝트 링크<input name="vercelProjectUrl" type="url" defaultValue={modal === "projectEdit" ? meta(current, "vercelProjectUrl") : ""} placeholder="https://vercel.com/team/project" /></label></> : null}
      </div><footer><button type="button" className="dev-button secondary-button" disabled={saving} onClick={() => setModal(null)}>취소</button><button className="dev-button primary-button" disabled={saving || ((modal === "request" || modal === "featureRequest" || modal === "edit") && !projects.length)}>{saving ? <><Loader2 className="dev-spin" size={14} /> 업로드·저장 중…</> : <><Check size={14} />{modal === "request" ? "수정 요청 등록" : modal === "featureRequest" ? "추가 개발 요청 등록" : "저장"}</>}</button></footer></form>}</div></div>}
  </div>;
}
