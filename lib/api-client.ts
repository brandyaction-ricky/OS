import { decodeHtmlEntities } from "./html-entities";
import type { DocumentProposal, DocumentVersion, KnowledgeDocument, SearchResult } from "./types";
import type { KnowledgeGraph } from "./knowledge-links";
import { unpackKnowledgeGraph, type CompactKnowledgeGraph } from "./knowledge/graph-transport";
import type { OsRecord, RecordType } from "./record-types";
import { DEFAULT_PERIOD, kstDay, periodRange } from "./performance-period";
import type { ProductionWorkflowStep } from "./content-production-workflow";
import { developmentAttachmentUploadBody } from "./development-attachments";
import type { KnowledgeAsset, MissingKnowledgeAssetReference } from "./knowledge-assets";

interface RequestOptions extends RequestInit {
  token?: string | null;
}

export class ApiRequestError extends Error {
  constructor(message: string, public readonly code: string, public readonly status: number) { super(message); this.name = "ApiRequestError"; }
}

// Only explicitly selected, side-effect-free reads share an in-flight request.
// Results are never retained after settlement or reused across access tokens.
const pendingReads = new Map<string, Promise<unknown>>();
let pendingWrites = 0;

// The last good response of each read, kept in this tab's memory only (never in
// browser storage). Screens may show it at once on a revisit and then replace it
// with the fresh response. Any save clears it; entries expire after 15 minutes.
const recentReads = new Map<string, { at: number; body: unknown }>();
const RECENT_READ_MS = 15 * 60_000;
// Bumped when a save starts and ends; a read is remembered only if none overlapped it.
let writeEpoch = 0;
export function recentRead<T>(path: string, token: string | null): T | undefined {
  if (typeof window === "undefined" || !token) return undefined;
  const hit = recentReads.get(JSON.stringify([token, path]));
  return hit && Date.now() - hit.at < RECENT_READ_MS ? structuredClone(hit.body) as T : undefined;
}
export function rememberRead(path: string, token: string | null, body: unknown) {
  if (typeof window === "undefined" || !token) return;
  if (recentReads.size >= 50) recentReads.delete(recentReads.keys().next().value!);
  recentReads.set(JSON.stringify([token, path]), { at: Date.now(), body: structuredClone(body) });
}

// A read started while the session still loads its profile, for the screen that asks for it once it mounts (a full page
// load). The screen takes it once; one not taken within 10 s is dropped and the screen reads again.
const earlyReads = new Map<string, { at: number; read: Promise<unknown> }>();
export function startEarlyRead(path: string, token: string) {
  const read = apiRequest(path, { token });
  read.catch(() => undefined);
  earlyReads.set(JSON.stringify([token, path]), { at: Date.now(), read });
}
export function takeEarlyRead<T>(path: string, token: string | null): Promise<T> | undefined {
  const key = JSON.stringify([token, path]), early = earlyReads.get(key);
  earlyReads.delete(key);
  return early && Date.now() - early.at < 10_000 ? early.read as Promise<T> : undefined;
}

async function sharedRead<T>(path: string, token: string | null): Promise<T> {
  if (typeof window === "undefined" || !token || pendingWrites) return apiRequest<T>(path, { token });
  const key = JSON.stringify([token, path]);
  let pending = pendingReads.get(key);
  if (!pending) {
    pending = takeEarlyRead<T>(path, token) ?? apiRequest<T>(path, { token });
    // Bound the map even if a connection takes a long time to settle.
    if (pendingReads.size >= 100) pendingReads.clear();
    pendingReads.set(key, pending);
  }
  try {
    // Callers may sort or edit returned rows locally; keep their copies isolated.
    return structuredClone(await pending) as T;
  } finally {
    if (pendingReads.get(key) === pending) pendingReads.delete(key);
  }
}

/** Set by a 유튜브 공정 step screen of a project someone else runs: asked before each change, false stops it. Null everywhere else. */
let editGuard: ((path: string) => boolean) | null = null;
export const setEditGuard = (guard: typeof editGuard) => { editGuard = guard; };

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set("accept", "application/json");
  if (options.body && !(options.body instanceof FormData)) headers.set("content-type", "application/json");
  if (options.token) headers.set("authorization", `Bearer ${options.token}`);

  const mutation = !["GET", "HEAD"].includes((options.method ?? "GET").toUpperCase());
  if (mutation && editGuard && !editGuard(path)) throw new ApiRequestError("고치지 않았어요. 담당자에게 메모로 남겨 주세요.", "EDIT_DECLINED", 403);
  if (mutation) { pendingWrites += 1; writeEpoch += 1; pendingReads.clear(); recentReads.clear(); earlyReads.clear(); }
  const startedEpoch = writeEpoch;
  try {
    const response = await fetch(path, { ...options, headers, cache: "no-store" });
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      const message = body?.error?.message ?? `요청을 처리하지 못했습니다. (${response.status})`;
      throw new ApiRequestError(message, body?.error?.code ?? "REQUEST_FAILED", response.status);
    }
    if (!mutation && !pendingWrites && startedEpoch === writeEpoch && path.startsWith("/api/")) rememberRead(path, options.token ?? null, body);
    return body as T;
  } finally {
    // A refresh after a save must never join a read from before/during that save.
    if (mutation) { pendingWrites -= 1; writeEpoch += 1; pendingReads.clear(); recentReads.clear(); }
  }
}

export async function listDocuments(token: string | null, query = "") {
  const suffix = query ? `?${query}` : "";
  return apiRequest<{ documents: KnowledgeDocument[]; total: number }>(`/api/v1/documents${suffix}`, {
    token,
  });
}

export async function getDocument(token: string | null, id: string) {
  return apiRequest<{ document: KnowledgeDocument }>(`/api/v1/documents/${encodeURIComponent(id)}`, { token });
}

// Folder counts per scope; simultaneous screens share one request.
export function documentFolderPath(scope: string) {
  return `/api/v1/documents/index?folders=true&scope=${encodeURIComponent(scope)}`;
}
export function readDocumentFolders(token: string | null, scope: string) {
  return sharedRead<{ total: number; folders: Array<{ path: string; count: number }> }>(documentFolderPath(scope), token);
}

export async function listDocumentFolders(token: string | null) {
  return apiRequest<{ folders: string[] }>("/api/v1/documents?view=folders", { token });
}

export async function getKnowledgeGraph(token: string | null) {
  return unpackKnowledgeGraph(await apiRequest<KnowledgeGraph | CompactKnowledgeGraph>("/api/v1/knowledge/graph?format=compact", { token }));
}

export async function repairKnowledgeLinks(token: string | null, input: {
  oldTarget: string; targetId: string; sources: Array<{ id: string; expectedVersion: number }>;
}) {
  return apiRequest<{ results: Array<{ id: string; outcome: "updated" | "proposal" | "failed"; count?: number; code?: string; message?: string }>; partial: boolean }>("/api/v1/knowledge/graph/repair", {
    token, method: "POST", body: JSON.stringify(input),
  });
}

export async function setDocumentSteward(token: string | null, documentId: string, expectedVersion: number, stewardId: string | null) {
  return apiRequest<{ document: KnowledgeDocument }>("/api/v1/documents/steward", {
    token, method: "PATCH", body: JSON.stringify({ documentId, expectedVersion, stewardId }),
  });
}

export async function getDocumentReaders(token: string | null, documentId: string) {
  return apiRequest<{ scope: "all" | "restricted"; readerIds: string[]; currentVersion: number }>(`/api/v1/documents/readers?documentId=${encodeURIComponent(documentId)}`, { token });
}

export async function setDocumentReaders(token: string | null, input: { documentId: string; expectedVersion: number; scope: "all" | "restricted"; readerIds: string[] }) {
  return apiRequest<{ scope: "all" | "restricted"; readerIds: string[] }>("/api/v1/documents/readers", { token, method: "PUT", body: JSON.stringify(input) });
}

export async function createDocument(
  token: string | null,
  input: { title: string; content: string; folder?: string; brand?: string; team?: string; tags?: string[]; source?: string; sourceRef?: string | null; parentDocumentId?: string | null },
) {
  return apiRequest<{ document: KnowledgeDocument; indexing: string }>("/api/v1/documents", {
    method: "POST",
    token,
    body: JSON.stringify(input),
  });
}

/** 콘텐츠 저장 위치 (lib/content-locations.ts). */
export async function getContentLocations(token: string | null) {
  return apiRequest<{ locations: import("./content-locations").ContentLocations }>("/api/v1/content/locations", { token });
}

/** A folder moved or renamed: OS's own save locations under it follow. */
export async function remapContentLocations(token: string | null, from: string, to: string) {
  return apiRequest<{ changed: string[] }>("/api/v1/content/locations", { token, method: "POST", body: JSON.stringify({ from, to }) });
}

export async function updateDocument(
  token: string | null,
  input: {
    id: string;
    expectedVersion: number;
    title?: string;
    content?: string;
    folder?: string;
    brand?: string;
    team?: string;
    tags?: string[];
    reason?: string;
  },
) {
  return apiRequest<{ document: KnowledgeDocument; proposal?: DocumentProposal; indexing: string }>("/api/v1/documents", {
    method: "PATCH",
    token,
    body: JSON.stringify(input),
  });
}

export async function moveKnowledgePage(token: string | null, input: {
  id: string; parentDocumentId: string | null; folder: string; expectedUpdatedAt: string;
}) {
  return apiRequest<{ document: KnowledgeDocument }>("/api/v1/documents/pages", {
    method: "PATCH", token, body: JSON.stringify(input),
  });
}

export async function deleteDocument(token: string | null, id: string) {
  return apiRequest<{ deleted: boolean }>(`/api/v1/documents?id=${encodeURIComponent(id)}`, {
    method: "DELETE",
    token,
  });
}

export async function changeDocumentStatus(token: string | null, id: string, status: string, note = "") {
  return apiRequest<{ document: KnowledgeDocument }>(`/api/v1/documents/${id}/status`, {
    method: "POST",
    token,
    body: JSON.stringify({ status, note }),
  });
}

export async function listDocumentVersions(token: string | null, id: string) {
  return apiRequest<{ versions: DocumentVersion[] }>(`/api/v1/documents/${id}/versions`, { token });
}

export async function restoreDocumentVersion(token: string | null, id: string, version: number, expectedVersion: number) {
  return apiRequest<{ document: KnowledgeDocument; proposal?: DocumentProposal }>(`/api/v1/documents/${id}/versions`, {
    method: "POST", token, body: JSON.stringify({ version, expectedVersion, reason: `v${version}로 되돌리기` }),
  });
}

export async function searchKnowledge(
  token: string | null,
  input: {
    quick?: boolean;
    query: string;
    mode?: "hybrid" | "keyword" | "semantic";
    topK?: number;
    filters?: { statuses?: string[]; folder?: string; brand?: string };
  },
  signal?: AbortSignal,
) {
  return apiRequest<{
    query: string;
    mode: string;
    degraded: boolean;
    degradationReasons?: import("./search-diagnostics").SearchDegradation[];
    results: SearchResult[];
    tookMs: number;
  }>("/api/v1/search", {
    method: "POST", signal,
    token,
    body: JSON.stringify(input),
  });
}

function decodedRecordTitles(records: OsRecord[]) {
  return records.map(record => record.record_type.startsWith("content_") ? { ...record, title: decodeHtmlEntities(record.title) } : record);
}

export async function listRecords(token: string | null, recordType: RecordType, query = "") {
  const params = new URLSearchParams(query);
  params.set("type", recordType);
  // Pagination helpers use offset=0; screens often omit that same default.
  if (params.get("offset") === "0") params.delete("offset");
  params.sort();
  const result = await sharedRead<{ records: OsRecord[]; total: number }>(`/api/v1/records?${params}`, token);
  return { ...result, records: decodedRecordTitles(result.records) };
}

export function recentAllRecordsOfType(token: string | null, recordType: RecordType) {
  return recentRead<OsRecord[]>(`all-records:${recordType}`, token);
}
export async function listAllRecordsOfType(token: string | null, recordType: RecordType) {
  const startedEpoch = writeEpoch;
  const records = await readAllRecordsOfType(token, recordType);
  if (!pendingWrites && startedEpoch === writeEpoch) rememberRead(`all-records:${recordType}`, token, records);
  return records;
}
async function readAllRecordsOfType(token: string | null, recordType: RecordType) {
  // Keep the first page identical to list screens so their in-flight read is shared.
  const first = await listRecords(token, recordType, "limit=200");
  const records = first.records;
  if (records.length < 200) return records;
  // The first count fixes every remaining offset. Page cost grows with rows, so
  // uncounted 500-row pages are read sixteen at a time (8,000 rows per round).
  const offsets: number[] = [];
  for (let offset = 200; offset < first.total; offset += 500) offsets.push(offset);
  for (let index = 0; index < offsets.length; index += 16) {
    const pages = await Promise.all(offsets.slice(index, index + 16).map(offset => {
      const params = new URLSearchParams({ count: "none", limit: "500", offset: String(offset), type: recordType });
      return sharedRead<{ records: OsRecord[]; total: null }>(`/api/v1/records?${params}`, token);
    }));
    for (const page of pages) records.push(...decodedRecordTitles(page.records));
    if (pages.some(page => page.records.length < 500)) break;
  }
  return records;
}

/** content_metric as the performance screens use it: per date window, the latest cumulative snapshot per
 *  video plus daily rows (not every hourly observation); `snapshots` = the D1 · D7 · D28 rows of posts published
 *  in the window instead. No dates = all history. */
export function metricWindowPath(from?: string, to?: string, snapshots = false) {
  const params = new URLSearchParams();
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  if (snapshots) params.set("snapshots", "1");
  return `/api/v1/content/metrics${params.size ? `?${params}` : ""}`;
}
/** The period 영상 성과 opens with (최근 30일 in Korean days, inclusive) — the same window its period buttons start on. */
export function defaultMetricWindow(now = Date.now()) {
  return periodRange(DEFAULT_PERIOD, kstDay(new Date(now)))!;
}
/** 영상 성과 in one small answer: YouTube Analytics days and videos added up, plus the window's other rows (`observed` adds the
 *  hourly tracked-channel rows, which 시장 레퍼런스 · 전체 need). */
export function metricSummaryPath(from: string, to: string, observed = false) {
  return `/api/v1/content/metrics/summary?${new URLSearchParams({ from, to, ...(observed ? { observed: "1" } : {}) })}`;
}
type MetricSummaryBody = { days: import("./content-metric-summary").SummaryDay[]; videos: import("./content-metric-summary").SummaryVideo[]; rows: OsRecord[] };
const decodedSummary = (body: MetricSummaryBody) => ({ ...body, rows: decodedRecordTitles(body.rows ?? []), videos: (body.videos ?? []).map((video) => ({ ...video, title: decodeHtmlEntities(video.title ?? "") })) });
export function recentMetricSummary(token: string | null, from: string, to: string, observed = false) {
  const hit = recentRead<MetricSummaryBody>(metricSummaryPath(from, to, observed), token);
  return hit ? decodedSummary(hit) : undefined;
}
export async function listMetricSummary(token: string | null, from: string, to: string, observed = false) {
  return decodedSummary(await sharedRead<MetricSummaryBody>(metricSummaryPath(from, to, observed), token));
}
/** On a full load of 영상 성과 the session asks for these figures beside the profile (startEarlyRead). */
export function firstMetricRead(pathname: string) {
  if (pathname !== "/content/performance") return null;
  const { from, to } = defaultMetricWindow();
  return metricSummaryPath(from, to);
}
export function recentMetricWindow(token: string | null, from?: string, to?: string) {
  const hit = recentRead<{ records: OsRecord[] }>(metricWindowPath(from, to), token);
  return hit ? decodedRecordTitles(hit.records) : undefined;
}
export async function listMetricWindow(token: string | null, from?: string, to?: string, snapshots = false) {
  const { records } = await sharedRead<{ records: OsRecord[] }>(metricWindowPath(from, to, snapshots), token);
  return decodedRecordTitles(records);
}

export async function listAllRecords(token: string | null, query = "limit=200") {
  return apiRequest<{ records: OsRecord[]; total: number }>(`/api/v1/records?${query}`, { token });
}

export async function createRecord(token: string | null, input: Record<string, unknown>) {
  return apiRequest<{ record: OsRecord }>("/api/v1/records", {
    method: "POST", token, body: JSON.stringify(input),
  });
}

export async function updateRecord(token: string | null, input: Record<string, unknown>) {
  return apiRequest<{ record: OsRecord }>("/api/v1/records", {
    method: "PATCH", token, body: JSON.stringify(input),
  });
}

export async function archiveRecord(token: string | null, id: string) {
  return apiRequest<{ archived: boolean }>(`/api/v1/records?id=${encodeURIComponent(id)}`, {
    method: "DELETE", token,
  });
}

export interface RecordVersionSummary {
  eventId: number;
  version: number;
  eventType: string;
  title: string;
  changedFields: string[];
  note: string;
  createdAt: string;
}

export async function listRecordVersions(token: string | null, id: string) {
  return apiRequest<{ versions: RecordVersionSummary[] }>(`/api/v1/records/${encodeURIComponent(id)}/versions`, { token });
}

export async function restoreRecordVersion(token: string | null, id: string, version: number, expectedVersion: number) {
  return apiRequest<{ record: OsRecord }>(`/api/v1/records/${encodeURIComponent(id)}/versions`, {
    method: "POST", token, body: JSON.stringify({ version, expectedVersion, reason: `v${version}로 되돌리기` }),
  });
}

export async function uploadMeetingRecording(token: string | null, file: Blob) {
  const body = new FormData();
  body.set("file", file, `meeting-${Date.now()}.webm`);
  return apiRequest<{ path: string; size: number }>("/api/v1/meeting-recordings", {
    method: "POST", token, body,
  });
}

export async function transcribeMeeting(token: string | null, file: Blob) {
  const body = new FormData();
  body.set("file", file, `meeting-${Date.now()}.webm`);
  // A long recording outlives the hourly access token (production 401 at minute 50, 2026-11-11): ask the session
  // for the current one, which refreshes it when expired, instead of trusting the token the screen last rendered.
  const { getBrowserSupabase } = await import("@/lib/supabase/client");
  const fresh = (await getBrowserSupabase()?.auth.getSession())?.data.session?.access_token;
  return apiRequest<{ transcript: string; mode: "ai" }>("/api/v1/meeting-transcription", { method: "POST", token: fresh ?? token, body });
}

export async function getMeetingRecordingUrl(token: string | null, path: string) {
  return apiRequest<{ url: string }>(`/api/v1/meeting-recordings?path=${encodeURIComponent(path)}`, { token });
}

export interface MeetingTodo { title: string; assignee: string; dueDate: string; dueLabel: string; topic?: string }
export interface MeetingSummaryResult { summary: string; decisions: string[]; decisionDetails?: Array<{ topic: string; brief: string; needsOwner: boolean }>; pending: string[]; todos: MeetingTodo[]; carried?: Array<{ id: string; action: "resolved" | "task" | "next"; reason: string; assignee: string; dueDate: string; sameAs?: string }>; mode: "ai" | "local" }

export async function summarizeMeeting(token: string | null, transcript: string, meetingDate?: string, business?: string, carried: Array<{ id: string; text: string; context?: string; decided?: boolean }> = [], background: string[] = []) {
  return apiRequest<MeetingSummaryResult>("/api/v1/meeting-summary", {
    method: "POST", token, body: JSON.stringify({ transcript, meetingDate, business, carried, background }),
  });
}

export async function prepareMeeting(token: string | null, brand = "", team = "") {
  const query = new URLSearchParams(); if (brand) query.set("brand", brand); if (team) query.set("team", team);
  return apiRequest<{ latestMeeting: { id: string; title: string; date: string | null; pending: string[]; summary: string } | null; pending: string[]; parked?: string[]; followUps?: OsRecord[]; todos: OsRecord[]; completed: OsRecord[]; kpis: { id: string; title: string; current: number; previous: number; unit: string; signal: string }[]; unreviewed?: Array<{ id: string; title: string; date: string | null }> }>(`/api/v1/meeting-prep?${query}`, { token });
}

export async function getConnectionChecks(token: string | null) {
  return apiRequest<{ checks: import("./connection-status").ConnectionCheck[]; checkedAt: string }>("/api/v1/connections", { token });
}
/** A provider's monthly API credit: the grant, this cycle, spent and left (GPT · Claude). */
export interface ApiCredit { configured: boolean; credit: number; start: string; end: string; spent?: number; remaining?: number; daily?: { day: string; usd: number }[] }
export async function getOpenAiCredit(token: string | null) {
  return apiRequest<ApiCredit>("/api/v1/connections/openai-credit", { token });
}
/** Claude API spend: this month (from the 1st, UTC) and the last 30 days. */
export interface ClaudeSpend { configured: boolean; month: string; spent?: number; spent30?: number; daily?: { day: string; usd: number }[] }
export async function getAnthropicCost(token: string | null) {
  return apiRequest<ClaudeSpend>("/api/v1/connections/anthropic-cost", { token });
}
export async function testConnection(token: string | null, service: string) {
  return apiRequest<{ ok: boolean; checks: import("./connection-status").ConnectionCheck[] }>("/api/v1/connections", { token, method: "POST", body: JSON.stringify({ service }) });
}
export async function saveConnectionOwners(token: string | null, input: { service: string; primaryOwner: string | null; backupOwner: string | null; expectedVersion: number }) {
  return apiRequest<{ ok: boolean }>("/api/v1/connections", { token, method: "PATCH", body: JSON.stringify(input) });
}
export async function getHealth() {
  return apiRequest<{
    ok: boolean;
    service: string;
    database: "ready" | "missing" | "error";
    auth: "ready" | "missing";
    accountPassword: "ready" | "missing";
    agentMcp: "ready" | "missing" | "error";
    embeddings: "ready" | "keyword_only";
    telegram: "ready" | "missing";
    contentAi: "ready" | "missing";
    youtube: "ready" | "missing";
    youtubeOAuth: "ready" | "missing";
    advertising: "ready" | "partial" | "missing";
    checkedAt: string;
    checks: Array<{ id: string; status: string; lastOkAt: string | null; scope: string }>;
  }>("/api/v1/health");
}

export interface AdPerformanceResponse {
  period: string;
  brand: "all" | "myin" | "brandyedu";
  range: { from: string; to: string };
  connections: Record<"meta" | "google", { configured: boolean; brands: Record<"myin" | "brandyedu", boolean> }>;
  rows: Array<{ provider: "meta" | "google"; brand_key: "myin" | "brandyedu"; metric_date: string; spend: number; attributed_revenue: number; conversions: number; impressions: number; clicks: number; currency: string; source_account: string }>;
  channels: Array<{ provider: "meta" | "google" } & ReturnType<typeof import("./ad-metrics").aggregateAdMetrics>>;
  summary: ReturnType<typeof import("./ad-metrics").aggregateAdMetrics> & { operatingRevenue: number | null; financeAdExpense: number | null };
  financeVisible: boolean;
  lastCollectedAt: string | null;
  lastRuns: Array<{ provider: "meta" | "google"; brand_key: "myin" | "brandyedu"; status: string; rows_written: number; error_message: string; started_at: string; finished_at: string | null }>;
}

export async function getAdPerformance(token: string | null, input: { period: string; brand: "all" | "myin" | "brandyedu" }) {
  const query = new URLSearchParams(input);
  return apiRequest<AdPerformanceResponse>(`/api/v1/ad-performance?${query}`, { token });
}

export async function syncAdPerformance(token: string | null, input: { provider: "meta" | "google" | "all"; brands?: Array<"myin" | "brandyedu">; from: string; to: string }) {
  return apiRequest<{ ok: true; result: { results: Array<{ provider: string; brand: string; status: string; rows: number; error?: string }> } }>("/api/v1/ad-performance", {
    method: "POST", token, body: JSON.stringify(input),
  });
}

export async function importPerformanceCsv(token: string | null, input: { kind: "revenue" | "ads"; rows: unknown[] }) {
  return apiRequest<{ ok: true; imported: number }>("/api/v1/performance/import", {
    method: "POST", token, body: JSON.stringify(input),
  });
}

export interface EmbeddingQueueStatus {
  coverage?: import("./indexing-diagnostics").IndexCoverage;
  pending: number;
  running: number;
  failed: number;
  done: number;
}

export async function getIndexingStatus(token: string | null) {
  return apiRequest<{ queue: EmbeddingQueueStatus; configured: boolean; cronConfigured: boolean }>("/api/v1/indexing", { token });
}

export async function runIndexing(token: string | null, action: "process" | "retry_failed", limit = 25) {
  return apiRequest<{ result?: { attempted: number; completed: number; failed: number; remaining: number }; retried?: number; queue?: EmbeddingQueueStatus }>("/api/v1/indexing", {
    method: "POST", token, body: JSON.stringify({ action, limit }),
  });
}

export interface TelegramConnectionStatus {
  configured: boolean;
  bot?: { username: string | null; name: string | null };
  webhook: null | { url: string; pendingUpdates: number; lastErrorAt: number | null; lastError: string | null; lastSynchronizationErrorAt?: number | null };
  diagnosticError?: string | null;
  lastReceivedAt?: string | null;
  lastProcessingError?: { at: string; message: string } | null;
  pendingCount?: number;
  approvedCount?: number;
  approvedUsers?: { external_user_id: string; display_name: string; username: string; status: string; profile_id: string | null; last_received_at: string | null }[];
  pendingUsers?: { external_user_id: string; external_chat_id: string | null; display_name: string; username: string; status: "pending"; profile_id: string | null; requested_at: string }[];
}

export async function getTelegramStatus(token: string | null) {
  return apiRequest<TelegramConnectionStatus>("/api/v1/telegram/setup", { token });
}

export async function connectTelegramWebhook(token: string | null) {
  return apiRequest<{ connected: boolean; url: string }>("/api/v1/telegram/setup", { method: "POST", token });
}

export async function decideTelegramUser(token: string | null, externalUserId: string, action: "approve" | "reject" | "link", profileId?: string | null) {
  return apiRequest<{ user: { external_user_id: string; status: "approved" | "rejected" } }>("/api/v1/telegram/setup", {
    method: "PATCH", token, body: JSON.stringify({ externalUserId, action, profileId }),
  });
}

export interface AgentAccessKey {
  id: string;
  name: string;
  key_prefix: string;
  team: string;
  brand: string | null;
  scopes: string[];
  allowed_statuses: string[];
  enforce_write_statuses?: boolean;
  owner_user_id: string;
  active: boolean;
  last_used_at: string | null;
  expires_at: string | null;
  created_at: string;
  owner: { id: string; display_name: string; email: string; is_active: boolean; is_shared_account?: boolean } | null;
}

export interface AgentAccessResponse {
  organization: { id: string; slug: string; name: string };
  keys: AgentAccessKey[];
}

export async function listAgentKeys(token: string | null) {
  return apiRequest<AgentAccessResponse>("/api/v1/agent-keys", { token });
}

export async function createAgentKey(token: string | null, input: {
  name: string;
  ownerUserId: string;
  access: "read" | "draft" | "write";
  team?: string;
  brand?: string | null;
  expiresAt: string;
  reason?: string;
}) {
  return apiRequest<{
    key: AgentAccessKey;
    organization: AgentAccessResponse["organization"];
    token: string;
    warning: string;
  }>("/api/v1/agent-keys", { method: "POST", token, body: JSON.stringify(input) });
}

export async function revokeAgentKey(token: string | null, id: string) {
  return apiRequest<{ revoked: boolean }>(`/api/v1/agent-keys?id=${encodeURIComponent(id)}`, { method: "DELETE", token });
}

export async function requestAgentKeyReissue(token: string | null, input: { keyId: string; recipientId: string }) {
  return apiRequest<{ requested: boolean; requestId: string }>("/api/v1/agent-keys/reissue-request", {
    method: "POST", token, body: JSON.stringify(input),
  });
}

export async function generateContent(token: string | null, input: {
  action: "appeal_candidates" | "topic_plan" | "script_draft" | "derivatives" | "title_package" | "shorts_proposal" | "youtube_kit";
  sourceId: string;
  mode?: "queue" | "api";
  platforms?: Array<"shorts" | "threads" | "column" | "instagram" | "essay">;
  count?: number;
  marketEvidence?: Array<Pick<YoutubeMarketItem, "title" | "channelTitle" | "viewCount" | "url">>;
}) {
  return apiRequest<{ configured: boolean; queued: boolean; records?: OsRecord[]; job?: OsRecord }>("/api/v1/content/generate", {
    method: "POST", token, body: JSON.stringify(input),
  });
}

export interface ContentSnapshotImportResult {
  ok: true;
  counts: { created: number; updated: number; skipped: number; sources: number; derivatives: number; metrics: number };
}

export async function importContentSnapshot(token: string | null, snapshot: unknown) {
  return apiRequest<ContentSnapshotImportResult>("/api/v1/content/import", {
    method: "POST", token, body: JSON.stringify(snapshot),
  });
}

export async function createContentMediaUpload(token: string | null, input: { sourceId: string; fileName: string; fileSize: number; mimeType: string; assetKind?: ProductionWorkflowStep | "sourceVideo" }) {
  return apiRequest<{ path: string; token: string; fileName: string; fileSize: number; mimeType: string; assetKind: ProductionWorkflowStep | "sourceVideo"; uploadedBy: string; retentionHours: number | null }>("/api/v1/content/media", {
    method: "POST", token, body: JSON.stringify(input),
  });
}

// Storage refuses a file over the project's upload limit with 413 (2026-10-28: a 최종본 v3 over 50MB failed with storage's English text at the page top).
const TOO_LARGE = "파일이 저장소가 받는 크기보다 커요. 대표나 관리자에게 「저장소 업로드 한도」를 올려 달라고 해 주세요.";
export async function uploadContentMedia(path: string, signedToken: string, file: File, contentType = file.type || "video/mp4", onProgress?: (percent: number) => void) {
  const { getBrowserSupabase } = await import("@/lib/supabase/client");
  const client = getBrowserSupabase();
  if (!client) throw new Error("파일 저장소 연결 정보가 없습니다.");
  const body = file.type === contentType ? file : new Blob([file], { type: contentType });
  if (file.size > 6 * 1024 * 1024) {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!supabaseUrl) throw new Error("파일 저장소 연결 정보가 없습니다.");
    const parsed = new URL(supabaseUrl);
    const directHost = parsed.hostname.endsWith(".supabase.co") ? parsed.hostname.replace(/\.supabase\.co$/, ".storage.supabase.co") : parsed.hostname;
    const { Upload } = await import("tus-js-client");
    await new Promise<void>((resolve, reject) => {
      const upload = new Upload(body, {
        endpoint: `${parsed.protocol}//${directHost}/storage/v1/upload/resumable/sign`,
        retryDelays: [0, 3_000, 5_000, 10_000, 20_000],
        chunkSize: 6 * 1024 * 1024,
        uploadDataDuringCreation: true,
        removeFingerprintOnSuccess: true,
        headers: { "x-signature": signedToken },
        metadata: { bucketName: "os-content-media", objectName: path, contentType, cacheControl: "3600" },
        onError: (error) => reject((error as { originalResponse?: { getStatus(): number } | null }).originalResponse?.getStatus() === 413 ? new Error(TOO_LARGE) : error),
        onProgress: (uploaded, total) => onProgress?.(total ? Math.round(uploaded / total * 100) : 0),
        onSuccess: () => resolve(),
      });
      upload.start();
    });
    return { path };
  }
  const { error } = await client.storage.from("os-content-media").uploadToSignedUrl(path, signedToken, body, {
    contentType,
    cacheControl: "3600",
  });
  if (error) throw new Error(/exceeded the maximum allowed size|payload too large/i.test(error.message) ? TOO_LARGE : error.message || "영상 원본을 저장하지 못했습니다.");
  onProgress?.(100);
  return { path };
}

export async function getContentMediaUrl(token: string | null, path: string) {
  return apiRequest<{ url: string; expiresIn: number }>(`/api/v1/content/media?path=${encodeURIComponent(path)}`, { token });
}

export async function getShortformLongform(token: string | null, sourceId: string, expectedKey?: string) {
  const query = new URLSearchParams({ sourceId });
  if (expectedKey) query.set("expectedKey", expectedKey);
  return apiRequest<import("./shortform-longform").ShortformLongformInput>(`/api/v1/content/shorts/longform?${query}`, { token });
}

export async function deleteContentMedia(token: string | null, path: string) {
  return apiRequest<{ deleted: true }>(`/api/v1/content/media?path=${encodeURIComponent(path)}`, { method: "DELETE", token });
}

export interface YoutubeMarketItem {
  live?: boolean;
  channelId?: string;
  id: string;
  title: string;
  channelTitle: string;
  publishedAt: string | null;
  thumbnail: string;
  viewCount: number;
  likeCount: number;
  commentCount: number;
  durationSeconds: number;
  subscribers: number | null;
  viewSubscriberRatio: number | null;
  url: string;
}

export async function searchYoutubeMarket(token: string | null, query: string, maxResults = 12, options: { region?: string; order?: string; own?: boolean } = {}) {
  const params = new URLSearchParams({ q: query, maxResults: String(maxResults), region: options.region ?? "KR", order: options.order ?? "viewCount" });
  if (options.own) params.set("own", "true");
  return apiRequest<{ query: string; configured: boolean; items: YoutubeMarketItem[] }>(`/api/v1/youtube/search?${params}`, { token });
}

export interface YoutubeChannelIdentity {
  id: string;
  title: string;
  description: string;
  handle: string;
  thumbnail: string;
  subscribers: number;
  videos: number;
  views: number;
  url: string;
}

export async function resolveYoutubeChannel(token: string | null, query: string) {
  const params = new URLSearchParams({ q: query });
  return apiRequest<{ channel: YoutubeChannelIdentity }>(`/api/v1/youtube/channel?${params}`, { token });
}

export interface YoutubeOAuthStatus {
  ownerId?: string;
  teamShared?: boolean;
  configured: boolean;
  canManage: boolean;
  connected: boolean;
  channelId: string | null;
  channelTitle: string | null;
  connectedAt: string | null;
}

export async function getYoutubeOAuthStatus(token: string | null) {
  return apiRequest<YoutubeOAuthStatus>("/api/v1/youtube/oauth", { token });
}

export async function startYoutubeOAuth(token: string | null) {
  return apiRequest<{ authorizationUrl: string }>("/api/v1/youtube/oauth", { method: "POST", token });
}

export async function disconnectYoutubeOAuth(token: string | null) {
  return apiRequest<{ disconnected: true }>("/api/v1/youtube/oauth", { method: "DELETE", token });
}

export async function createYoutubeUploadSession(token: string | null, input: { kitId: string; fileName: string; fileSize: number; mimeType: string; privacyStatus: "private" | "unlisted"; finalApproval: true; connectionOwnerId?: string }) {
  return apiRequest<{ uploadUrl: string; kitId: string; privacyStatus: "private" | "unlisted"; fileName: string }>("/api/v1/youtube/upload/session", { method: "POST", token, body: JSON.stringify(input) });
}

export function uploadYoutubeFile(uploadUrl: string, file: File, onProgress: (percent: number, loaded: number, total: number) => void) {
  return new Promise<{ id: string }>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", uploadUrl); request.setRequestHeader("content-type", file.type || "video/mp4");
    request.upload.onprogress = (event) => { if (event.lengthComputable) onProgress(Math.round(event.loaded / event.total * 100), event.loaded, event.total); };
    request.onerror = () => reject(new Error("YouTube로 영상 파일을 전송하지 못했습니다."));
    request.onload = () => {
      let body: { id?: string; error?: { message?: string } } = {};
      try { body = JSON.parse(request.responseText || "{}"); } catch { /* handled below */ }
      if (request.status < 200 || request.status >= 300 || !body.id) return reject(new Error(body.error?.message || `YouTube 업로드에 실패했습니다. (${request.status})`));
      onProgress(100, file.size, file.size); resolve({ id: body.id });
    };
    request.send(file);
  });
}

export async function completeYoutubeUpload(token: string | null, input: { kitId: string; videoId: string; privacyStatus: "private" | "unlisted"; finalApproval: true; connectionOwnerId?: string }) {
  return apiRequest<{ uploaded: true; videoId: string; videoUrl: string; privacyStatus: string }>("/api/v1/youtube/upload/complete", { method: "POST", token, body: JSON.stringify(input) });
}

// Straight to the private bucket through a signed URL, so large files and whole folders are not held to the function body limit.
export async function uploadCompanyFile(token: string | null, file: File) {
  const signed = await apiRequest<{ path: string; token: string; name: string; size: number; type: string }>("/api/v1/company-files", {
    method: "POST", token, body: JSON.stringify({ fileName: file.name, fileSize: file.size }),
  });
  const { getBrowserSupabase } = await import("@/lib/supabase/client");
  const client = getBrowserSupabase();
  if (!client) throw new Error("파일 저장소 연결 정보가 없습니다.");
  const { error } = await client.storage.from("os-company-files").uploadToSignedUrl(signed.path, signed.token, file, { contentType: signed.type });
  if (error) throw new Error(error.message || "파일을 올리지 못했습니다.");
  return { path: signed.path, name: signed.name, size: signed.size };
}

// downloadName: served as a download under that name (everything but PDFs and pictures).
export async function getCompanyFileUrl(token: string | null, path: string, downloadName?: string) {
  return apiRequest<{ url: string }>(`/api/v1/company-files?path=${encodeURIComponent(path)}${downloadName ? `&download=${encodeURIComponent(downloadName)}` : ""}`, { token });
}

const DEVELOPMENT_ATTACHMENT_FALLBACK_TYPES: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif",
  mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm", pdf: "application/pdf",
  txt: "text/plain", md: "text/markdown", csv: "text/csv", doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", zip: "application/zip",
};
const DEVELOPMENT_ATTACHMENT_MIME_TYPES = new Set(Object.values(DEVELOPMENT_ATTACHMENT_FALLBACK_TYPES));

export function developmentAttachmentMimeType(file: Pick<File, "name" | "type">) {
  const extension = file.name.split(".").pop()?.toLowerCase() || "";
  const mimeType = DEVELOPMENT_ATTACHMENT_FALLBACK_TYPES[extension] || file.type;
  if (!DEVELOPMENT_ATTACHMENT_MIME_TYPES.has(mimeType)) throw new Error("지원하는 파일 형식을 선택해 주세요. Markdown은 .md 파일로 올릴 수 있습니다.");
  return mimeType;
}

export async function createDevelopmentAttachmentUpload(token: string | null, file: File) {
  if (file.size <= 0) throw new Error("빈 파일은 첨부할 수 없습니다.");
  if (file.size > 25 * 1024 * 1024) throw new Error("첨부 자료는 25MB 이하여야 합니다.");
  const mimeType = developmentAttachmentMimeType(file);
  return apiRequest<{ path: string; token: string; name: string; size: number; type: string; uploadType: string }>("/api/v1/development-attachments", {
    method: "POST", token, body: JSON.stringify({ fileName: file.name, fileSize: file.size, mimeType }),
  });
}

export async function uploadDevelopmentAttachment(path: string, signedToken: string, file: File, contentType: string) {
  const { getBrowserSupabase } = await import("@/lib/supabase/client");
  const client = getBrowserSupabase();
  if (!client) throw new Error("파일 저장소 연결 정보가 없습니다.");
  // storage-js wraps Blob/File bodies in FormData and uses the body's MIME type.
  // Normalize the Blob itself so Markdown is accepted by the private bucket's text/plain allow-list.
  const uploadBody = developmentAttachmentUploadBody(file, contentType);
  const { error } = await client.storage.from("os-development-attachments").uploadToSignedUrl(path, signedToken, uploadBody, {
    contentType,
    cacheControl: "3600",
  });
  if (error) throw new Error(error.message || "첨부 자료를 업로드하지 못했습니다.");
}

export async function getDevelopmentAttachmentUrl(token: string | null, path: string, downloadName = "") {
  const params = new URLSearchParams({ path });
  if (downloadName) { params.set("download", "1"); params.set("name", downloadName); }
  return apiRequest<{ url: string; expiresIn: number }>(`/api/v1/development-attachments?${params}`, { token });
}

export async function deleteDevelopmentAttachment(token: string | null, path: string) {
  return apiRequest<{ deleted: true }>(`/api/v1/development-attachments?path=${encodeURIComponent(path)}`, { method: "DELETE", token });
}

export async function createKnowledgeAttachmentUpload(token: string | null, documentId: string, file: File) {
  const fallbackTypes: Record<string, string> = {
    jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif",
    mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm", pdf: "application/pdf",
    txt: "text/plain", csv: "text/csv", doc: "application/msword",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", zip: "application/zip",
  };
  const extension = file.name.split(".").pop()?.toLowerCase() || "";
  const mimeType = fallbackTypes[extension] || file.type;
  return apiRequest<{ path: string; token: string; name: string; size: number; type: string }>("/api/v1/knowledge-attachments", {
    method: "POST", token, body: JSON.stringify({ documentId, fileName: file.name, fileSize: file.size, mimeType }),
  });
}

export async function uploadKnowledgeAttachment(path: string, signedToken: string, file: File, contentType: string) {
  const { getBrowserSupabase } = await import("@/lib/supabase/client");
  const client = getBrowserSupabase();
  if (!client) throw new Error("파일 저장소 연결 정보가 없습니다.");
  const { error } = await client.storage.from("os-knowledge-attachments").uploadToSignedUrl(path, signedToken, file, {
    contentType,
    cacheControl: "3600",
  });
  if (error) throw new Error(error.message || "첨부 자료를 업로드하지 못했습니다.");
}

// downloadName: the signed URL then serves the file as an attachment under that name.
export async function getKnowledgeAttachmentUrl(token: string | null, path: string, downloadName?: string) {
  return apiRequest<{ url: string; expiresIn: number }>(`/api/v1/knowledge-attachments?path=${encodeURIComponent(path)}${downloadName ? `&download=${encodeURIComponent(downloadName)}` : ""}`, { token });
}

export async function deleteKnowledgeAttachment(token: string | null, path: string) {
  return apiRequest<{ deleted: true }>(`/api/v1/knowledge-attachments?path=${encodeURIComponent(path)}`, { method: "DELETE", token });
}

export async function knowledgeAssetSha256(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, "0")).join("");
}

export async function listKnowledgeAssets(token: string | null, input: { documentIds: string[]; reference?: string; covers?: boolean }) {
  const params = new URLSearchParams({ documentIds: input.documentIds.join(",") });
  if (input.reference) params.set("reference", input.reference);
  if (input.covers) params.set("covers", "true");
  return apiRequest<{ assets: KnowledgeAsset[] }>(`/api/v1/knowledge-assets?${params}`, { token });
}

export async function listMissingKnowledgeAssets(token: string | null, folder = "") {
  const params = new URLSearchParams({ missing: "true", folder });
  return apiRequest<{ references: MissingKnowledgeAssetReference[] }>(`/api/v1/knowledge-assets?${params}`, { token });
}

export interface KnowledgeAssetUploadInput {
  documentId: string;
  reference: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  sha256: string;
  sourceDocument?: string;
  fileCreatedAt?: string | null;
}

export async function prepareKnowledgeAssetUpload(token: string | null, input: KnowledgeAssetUploadInput) {
  return apiRequest<{ asset?: KnowledgeAsset; upload?: { path: string; token: string; type: string }; duplicate: boolean }>("/api/v1/knowledge-assets", {
    method: "POST", token, body: JSON.stringify(input),
  });
}

export async function finalizeKnowledgeAssetUpload(token: string | null, input: KnowledgeAssetUploadInput & { path: string }) {
  return apiRequest<{ asset: KnowledgeAsset; duplicate: boolean }>("/api/v1/knowledge-assets", {
    method: "PATCH", token, body: JSON.stringify(input),
  });
}

export interface OsMember {
  id: string;
  email: string;
  display_name: string;
  legal_name?: string;
  role: "member" | "lead" | "admin";
  team: string;
  is_active: boolean;
  is_shared_account?: boolean;
  member_kind?: "staff" | "partner" | null;
  affiliation: string;
  roles: string[];
  onboarding: Record<string, boolean>;
  finance_access: boolean;
  account_connected?: boolean;
  must_change_password?: boolean;
}

export async function listMembers(token: string | null) {
  return sharedRead<{ members: OsMember[] }>("/api/v1/members", token);
}

export async function getMenuAccess(token: string | null, all = false) {
  return apiRequest<{ policies: import("./menu-access").MenuAccessPolicy[]; ready: boolean }>(`/api/v1/members/menu-access${all ? "?view=all" : ""}`, { token });
}

export async function saveMenuAccess(token: string | null, input: { memberId: string; allowedMenus: string[] | null; expectedVersion: number }) {
  return apiRequest<{ policy: import("./menu-access").MenuAccessPolicy }>("/api/v1/members/menu-access", { token, method: "PATCH", body: JSON.stringify(input) });
}

// 대표 12-17 「페이지별 로딩 속도」: three parts of one page asked /me each; they now share one answer per sign-in.
type Me = { canConfirm: boolean; approvers?: string[] };
let meAsked: { token: string; result: Promise<Me> } | null = null;
export function youtubeMe(token: string): Promise<Me> {
  if (meAsked?.token !== token) {
    const result = apiRequest<Me>("/api/v1/content/youtube/me", { token });
    // A failed answer is not kept: the next caller asks again.
    result.catch(() => { if (meAsked?.result === result) meAsked = null; });
    meAsked = { token, result };
  }
  return meAsked.result;
}
