import { ApiError } from "@/lib/http";
import { matchingExcerpt, type SearchDegradation } from "@/lib/search-diagnostics";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod";
import { searchSchema } from "@/lib/validation";
import type { DocumentStatus, SearchResult } from "@/lib/types";
import type { RequestActor } from "./auth";
import { createEmbeddings, toPgVector } from "./embeddings";
import { hasLexicalEvidence, keywordQueryText, searchTerms, textMatch } from "@/lib/search-relevance";
import { readableKnowledgePages } from "./knowledge-page-access";
import { createServiceSupabase } from "@/lib/supabase/server";

type SearchInput = z.infer<typeof searchSchema>;

interface SearchOutcome { results: SearchResult[]; degraded: boolean; degradationReasons?: SearchDegradation[]; }

async function visiblePageResults(actor: RequestActor, results: SearchResult[]) {
  const ids = [...new Set(results.map((result) => result.documentId))];
  if (!ids.length) return results;
  const { data, error: pageError } = await actor.supabase.from("os_documents")
    .select("id,owner_id,status,parent_document_id").in("id", ids);
  let error = pageError;
  let rows: Array<{ id: string; owner_id: string; status: DocumentStatus; parent_document_id?: string | null }> = data ?? [];
  // The application can be deployed before the additive page-tree migration.
  if (error?.code === "42703") {
    const legacy = await actor.supabase.from("os_documents").select("id,owner_id,status").in("id", ids);
    rows = legacy.data ?? [];
    error = legacy.error;
  }
  if (error) throw new ApiError(503, "SEARCH_ACCESS_FAILED", "검색 권한을 확인하지 못했습니다.");
  const readable = await readableKnowledgePages(actor, rows);
  return results.filter((result) => readable.has(result.documentId));
}

function countOccurrences(value: string, term: string) {
  let count = 0;
  let offset = 0;
  while ((offset = value.indexOf(term, offset)) >= 0) {
    count += 1;
    offset += term.length;
  }
  return count;
}

function intersectStatuses(requested: DocumentStatus[], allowed: DocumentStatus[]) {
  return requested.filter((status) => allowed.includes(status));
}

async function addVersions(supabase: SupabaseClient, results: SearchResult[]) {
  const ids = [...new Set(results.map((result) => result.documentId))];
  if (!ids.length) return results;
  const { data } = await supabase.from("os_documents").select("id,current_version").in("id", ids);
  const versions = new Map((data ?? []).map((document) => [document.id, document.current_version]));
  return results.map((result) => ({ ...result, citation: { ...result.citation, version: versions.get(result.documentId) ?? null } }));
}

async function fallbackDocuments(actor: RequestActor, input: SearchInput, statuses: DocumentStatus[]): Promise<SearchResult[]> {
  const terms = searchTerms(input.query);
  if (!terms.length) return [];
  const filter = terms.flatMap((term) => [textMatch("title", term), textMatch("content_md", term)]).join(",");
  let builder = actor.supabase
    .from("os_documents")
    .select("id,title,folder,status,brand,content_md,current_version,updated_at")
    .in("status", statuses)
    .or(filter)
    .order("updated_at", { ascending: false })
    .limit(Math.min(Math.max(input.topK * 6, 24), 60));
  if (input.filters.folder) builder = builder.eq("folder", input.filters.folder);
  if (actor.type === "agent" && statuses.some((status) => status !== "canonical")) {
    builder = builder.or(`status.in.(canonical,team,review,reviewed),and(status.eq.draft,owner_id.eq.${actor.ownerId},source.eq.mcp)`);
  }
  const brand = actor.brand ?? input.filters.brand;
  if (brand) builder = builder.eq("brand", brand);
  const { data, error } = await builder.abortSignal(AbortSignal.timeout(4_000));
  if (error) throw new ApiError(503, "SEARCH_FALLBACK_FAILED", "검색을 완료하지 못했습니다. 잠시 후 다시 검색해 주세요.");
  const ranked = (data ?? []).map((document) => {
    const title = String(document.title ?? "").toLowerCase();
    const content = String(document.content_md ?? "").toLowerCase();
    const hits = terms.reduce((score, term) => score + countOccurrences(title, term) * 6 + Math.min(countOccurrences(content, term), 8), 0);
    return { document, hits };
  }).filter(({ hits }) => hits > 0).sort((left, right) => right.hits - left.hits).slice(0, input.topK);
  return ranked.map(({ document, hits }, index) => ({
    chunkId: null,
    documentId: document.id,
    title: document.title,
    folder: document.folder,
    status: document.status,
    brand: document.brand,
    ...matchingExcerpt(document.content_md, terms),
    score: Math.max(0.2, Math.min(0.88, 0.45 + hits * 0.025 - index * 0.02)),
    citation: { documentId: document.id, version: document.current_version, chunkId: null },
  }));
}

// Drafts, archives and every supplemental read stay on the person's own client.
function serviceClient() {
  try { return createServiceSupabase(); } catch { return null; }
}

export const searchInternals = { searchTerms };

export async function searchDocuments(actor: RequestActor, input: SearchInput): Promise<SearchOutcome> {
  const requested = (input.filters.statuses ?? ["canonical", "reviewed", "team"]) as DocumentStatus[];
  const statuses = intersectStatuses(requested, actor.allowedStatuses);
  if (!statuses.length) return { results: [], degraded: false };

  if(input.quick)return {results:await visiblePageResults(actor, await fallbackDocuments(actor,input,statuses)),degraded:false};
  const normalizedQuery = keywordQueryText(input.query);
  // An AI key's own drafts never enter the vector RPC (service client). Look only at those, and while the RPC runs: re-reading every
  // shared document here took 2.3 s on Production (2026-10-31) and timed out under concurrent AI searches (supplement_failed).
  const includeAgentDrafts = actor.type === "agent" && statuses.includes("draft");
  const ownDrafts = includeAgentDrafts ? fallbackDocuments(actor, input, ["draft"]).catch(() => null) : null;
  // A staff search under the person's own row rules took 12.7 s on Production (2026-11-01): the trigram and vector indexes
  // cannot run before row rules, so every one of ~67,000 chunks was read. The candidate RPC runs on the server's connection
  // instead (1.5 s), for shared statuses only, and every row is re-checked against the person's own access before it is used.
  const elevated = actor.type === "user" ? serviceClient() : null;
  let embedding: string | null = null;
  let degraded = false;
  const degradationReasons: SearchDegradation[] = [];
  if (input.mode !== "keyword") {
    // Keep the semantic and keyword sides of the hybrid query aligned. Korean
    // question endings and generic topic words can otherwise dominate the
    // embedding rank even when the literal answer phrase is in the corpus.
    if (process.env.OPENAI_API_KEY) {
      try { embedding = toPgVector((await createEmbeddings([normalizedQuery], 3_000))[0]); }
      catch (error) { degraded = true; degradationReasons.push(error instanceof ApiError && error.code === "EMBEDDING_TIMEOUT" ? "embedding_timeout" : "embedding_failed"); }
    } else { degraded = true; degradationReasons.push("embeddings_unconfigured"); }
  }

  // The vector RPC runs through the service client for PATs. Company-canonical
  // and shared rows (review stages too) may enter that query; personal agent-owned drafts are
  // merged through the explicitly owner-filtered keyword path below.
  const rpcStatuses = actor.type === "agent" || elevated
    ? statuses.filter((status) => ["canonical", "team", "review", "reviewed"].includes(status))
    : statuses;
  const { data, error } = rpcStatuses.length ? await (elevated ?? actor.supabase).rpc("os_search_knowledge", {
    p_query: normalizedQuery,
    p_embedding: embedding,
    // Rows the person cannot read are dropped below, so ask for a few more.
    p_limit: elevated ? Math.min(50, input.topK * 2) : input.topK,
    p_statuses: rpcStatuses,
    p_folder: input.filters.folder || null,
    p_brand: actor.brand ?? input.filters.brand ?? null,
    p_min_score: 0,
  }).abortSignal(AbortSignal.timeout(4_000)) : { data: [], error: null };
  if (error) {
    // The 4 s abort above comes back without a database code: count it as a timeout too.
    const timedOut = error.code === "57014" || /abort|timeout/i.test(`${error.message} ${error.details ?? ""}`);
    console.error("os_search_knowledge rpc failed", { category: timedOut ? "timeout" : "database" });
    const fallback = await fallbackDocuments(actor, input, statuses);
    degradationReasons.push(timedOut ? "search_timeout" : "search_failed");
    return { results: await visiblePageResults(actor, fallback), degraded: true, degradationReasons };
  }

  let results: SearchResult[] = (data ?? []).map((row: Record<string, unknown>) => ({
    chunkId: row.chunk_id as number,
    documentId: row.document_id as string,
    title: row.title as string,
    folder: (row.folder as string) ?? "",
    status: row.status as DocumentStatus,
    brand: (row.brand as string) ?? "",
    heading: (row.heading_path as string) ?? "본문",
    text: row.chunk_text as string,
    score: Number(row.score ?? 0),
    citation: { documentId: row.document_id as string, version: null, chunkId: row.chunk_id as number },
  }));
  // Without embeddings, the RPC can return low-signal full-text rows for an
  // unrelated sentence. Do not present those rows as evidence to chat users.
  if (degraded) results = results.filter((result) => hasLexicalEvidence(result, input.query));
  if (elevated) results = await visiblePageResults(actor, results);
  const sharedActor = actor; // Supplemental reads retain the requesting user’s RLS scope.
  let sharedKeyword: SearchResult[] = [];
  if (results.length < input.topK) {
    try { sharedKeyword = await fallbackDocuments(sharedActor, input, statuses); }
    catch (error) { if (!results.length) throw error; degraded = true; degradationReasons.push("supplement_failed"); }
  } else if (ownDrafts) {
    const drafts = await ownDrafts;
    if (drafts) sharedKeyword = drafts; else { degraded = true; degradationReasons.push("supplement_failed"); }
  }
  if (!results.length) results = sharedKeyword;
  else {
    const seen = new Set(results.map((result) => result.documentId));
    const extra = sharedKeyword.filter((result) => !seen.has(result.documentId));
    // The vector RPC deliberately excludes drafts, so a full shared page must still leave room for an own draft. The two lists score
    // on different scales (RPC ~0.03, keyword 0.2–0.88): sorting them together pushed every canonical hit out (영상 QA 4/7, 2026-12-21).
    // Alternate them instead, shared first.
    results = includeAgentDrafts ? [...results.flatMap((result, at) => extra[at] ? [result, extra[at]] : [result]), ...extra.slice(results.length)] : [...results, ...extra];
    results = results.slice(0, input.topK);
    results = await addVersions(sharedActor.supabase, results);
  }
  return { results: await visiblePageResults(actor, results), degraded, degradationReasons };
}
