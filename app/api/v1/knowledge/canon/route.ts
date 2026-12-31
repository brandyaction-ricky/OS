import { NextResponse } from "next/server";
import { ApiError, apiErrorResponse } from "@/lib/http";
import { authenticateRequest } from "@/lib/server/auth";
import { createServiceSupabase } from "@/lib/supabase/server";
import { knowledgeAccessContext } from "@/lib/server/knowledge-access";
import { POLICY_FIELDS, readableKnowledgePages } from "@/lib/server/knowledge-page-access";
import type { CanonListDocument, CanonListSnapshot, CanonRole } from "@/lib/knowledge/canon-list";
import { mergeRoles, parseRegistry, registryIssue, REGISTRY_DOCUMENTS } from "@/lib/knowledge/registry";
import { parseWorkMap, WORK_MAPS } from "@/lib/knowledge/work-map";
import type { KnowledgeDocument } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function readError() {
  return new ApiError(503, "CANON_READ_FAILED", "정본 목록을 불러오지 못했습니다. 다시 시도해 주세요.");
}

export async function GET(request: Request) {
  try {
    const user = await authenticateRequest(request);
    const service = createServiceSupabase();
    const readDocuments = async () => {
      const rows: KnowledgeDocument[] = [];
      for (let cursor = "00000000-0000-0000-0000-000000000000";;) {
        const result = await user.supabase.from("os_documents")
          .select(`title,folder,review_due_on,current_version,updated_at,${POLICY_FIELDS}`)
          .eq("status", "canonical").gt("id", cursor).order("id").limit(500);
        if (result.error) throw readError();
        const batch = (result.data ?? []) as unknown as KnowledgeDocument[];
        rows.push(...batch);
        if (batch.length < 500) break;
        cursor = batch[batch.length - 1].id;
      }
      // Canonical documents can still be beneath a private parent or tied to a
      // restricted meeting. The same ancestor policy as document detail applies.
      const allowed = await readableKnowledgePages(user, rows);
      return rows.filter(row => allowed.has(row.id));
    };
    const readProposals = async () => {
      const documentIds: string[] = [];
      for (let offset = 0;; offset += 500) {
        const result = await service.from("os_document_proposals").select("id,document_id")
          .eq("status", "open").order("id").range(offset, offset + 499);
        if (result.error) throw readError();
        documentIds.push(...(result.data ?? []).map(row => row.document_id));
        if (!result.data || result.data.length < 500) return documentIds;
      }
    };
    // 자료실 ids and the 업무 표 roles; neither stops the list when their tables are not there yet.
    const readLibrary = async () => {
      const ids = new Set<string>();
      for (let offset = 0;; offset += 1000) {
        const result = await service.from("os_document_library").select("document_id").order("document_id").range(offset, offset + 999);
        if (result.error) return ids;
        (result.data ?? []).forEach(row => ids.add(row.document_id));
        if (!result.data || result.data.length < 1000) return ids;
      }
    };
    const readRoles = async () => {
      const tables = await service.from("os_documents").select("id,content_md").in("id", [...REGISTRY_DOCUMENTS, ...WORK_MAPS.map(map => map.source)]);
      if (tables.error) return { roles: [], maps: [], targets: [] };
      const text = (id: string) => (tables.data ?? []).find(row => row.id === id)?.content_md ?? "";
      const roles = mergeRoles(REGISTRY_DOCUMENTS.map(id => parseRegistry(text(id))));
      const maps = WORK_MAPS.map(map => ({ key: map.key, source: map.source, ...parseWorkMap(text(map.source), map.channels) }));
      const ids = [...new Set([...roles, ...maps.flatMap(map => map.rows)].map(row => row.id).filter(Boolean))];
      const targets = await service.from("os_documents").select("id,title,status,owner_only").in("id", ids);
      return targets.error ? { roles: [], maps: [], targets: [] } : { roles, maps, targets: targets.data ?? [] };
    };
    const [documents, proposals, access, library, tables] = await Promise.all([
      readDocuments(), readProposals(), knowledgeAccessContext(user, []), readLibrary(), readRoles(),
    ]);
    const admin = access.actor.role === "admin";
    const target = (id: string) => tables.targets.find(row => row.id === id);
    const issue = (id: string) => registryIssue(target(id)?.status, library.has(id), Boolean(target(id)?.owner_only));
    const roles: CanonRole[] = tables.roles.map(role => ({ ...role, issue: issue(role.id), ...(admin && target(role.id) ? { title: target(role.id)!.title } : {}) }));
    const visibleIds = new Set(documents.map(row => row.id));
    // A table still in a draft is not shown: `documents` holds only the company canon this person can read.
    const maps = tables.maps.filter(map => map.rows.length && visibleIds.has(map.source))
      .map(({ key, rows, unread }) => ({ key, unread, rows: rows.map(row => ({ ...row, issue: row.id ? issue(row.id) : null })) }));
    const stewardIds = [...new Set(documents.map(row => row.steward_id).filter((id): id is string => Boolean(id)))];
    const people: CanonListSnapshot["people"] = [];
    for (let offset = 0; offset < stewardIds.length; offset += 200) {
      const result = await service.from("os_profiles").select("id,display_name")
        .eq("is_active", true).in("id", stewardIds.slice(offset, offset + 200));
      if (result.error) throw readError();
      people.push(...(result.data ?? []));
    }
    const rows: CanonListDocument[] = documents.map(({ id, title, folder, steward_id, review_due_on, current_version, updated_at }) =>
      ({ id, title, folder, steward_id, review_due_on, current_version, updated_at, ...(library.has(id) ? { library: true } : {}) }));
    return NextResponse.json({ documents: rows, people,
      proposalDocumentIds: [...new Set(proposals.filter(id => visibleIds.has(id)))], actor: access.actor, roles, maps,
    } satisfies CanonListSnapshot, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return apiErrorResponse(error instanceof ApiError ? error : readError());
  }
}
