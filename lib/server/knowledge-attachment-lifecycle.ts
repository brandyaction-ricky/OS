import { ApiError } from "@/lib/http";
import { KNOWLEDGE_ATTACHMENT_BUCKET } from "@/lib/knowledge-attachments";
import { createServiceSupabase } from "@/lib/supabase/server";

const DEFAULT_PENDING_AGE_MS = 24 * 60 * 60 * 1_000;
const DEFAULT_RETRY_AGE_MS = 60 * 60 * 1_000;
const DEFAULT_CLEANUP_LIMIT = 100;
const DROPPED_PROPOSAL_WINDOW_MS = 30 * 24 * 60 * 60 * 1_000;

export async function registerPendingKnowledgeAttachment(input: { path: string; documentId: string; uploaderId: string }) {
  const { error } = await createServiceSupabase().from("os_knowledge_attachment_uploads").insert({
    path: input.path,
    encoded_path: encodeURIComponent(input.path),
    document_id: input.documentId,
    uploader_id: input.uploaderId,
    status: "pending",
  });
  if (error) throw new ApiError(500, "KNOWLEDGE_ATTACHMENT_TRACK_FAILED", "자료 정리 정보를 준비하지 못했습니다.");
}

export async function forgetKnowledgeAttachment(path: string) {
  const { error } = await createServiceSupabase().from("os_knowledge_attachment_uploads").delete().eq("path", path);
  if (error) throw new ApiError(500, "KNOWLEDGE_ATTACHMENT_TRACK_DELETE_FAILED", "자료 정리 정보를 지우지 못했습니다.");
}

export async function claimPendingKnowledgeAttachment(path: string) {
  const { data, error } = await createServiceSupabase()
    .from("os_knowledge_attachment_uploads")
    .update({ status: "deleting", last_cleanup_attempt_at: new Date().toISOString() })
    .eq("path", path)
    .eq("status", "pending")
    .select("path")
    .maybeSingle();
  if (error) throw new ApiError(500, "KNOWLEDGE_ATTACHMENT_CLAIM_FAILED", "자료 정리를 준비하지 못했습니다.");
  if (!data) throw new ApiError(409, "KNOWLEDGE_ATTACHMENT_IN_USE", "이미 저장된 첨부 자료는 이 화면에서 삭제할 수 없습니다.");
}

export async function cleanupPendingKnowledgeAttachments(options: { now?: Date; olderThanMs?: number; limit?: number } = {}) {
  const now = options.now ?? new Date();
  const olderThanMs = options.olderThanMs ?? DEFAULT_PENDING_AGE_MS;
  const limit = Math.min(Math.max(options.limit ?? DEFAULT_CLEANUP_LIMIT, 1), 1_000);
  const supabase = createServiceSupabase();
  const cutoff = new Date(now.getTime() - olderThanMs).toISOString();
  const retryBefore = new Date(now.getTime() - DEFAULT_RETRY_AGE_MS).toISOString();
  const { data, error } = await supabase.rpc("os_claim_stale_knowledge_attachments", {
    p_cutoff: cutoff,
    p_retry_before: retryBefore,
    p_limit: limit,
  });
  if (error) throw new ApiError(500, "KNOWLEDGE_ATTACHMENT_CLEANUP_READ_FAILED", "정리할 자료를 확인하지 못했습니다.");
  const paths = (data ?? []).map((row: { path: string }) => row.path);
  if (!paths.length) return { eligible: 0, deleted: 0 };

  const { error: removeError } = await supabase.storage.from(KNOWLEDGE_ATTACHMENT_BUCKET).remove(paths);
  if (removeError) {
    throw new ApiError(502, "KNOWLEDGE_ATTACHMENT_CLEANUP_STORAGE_FAILED", "사용하지 않은 자료를 정리하지 못했습니다.");
  }
  const { error: deleteError } = await supabase.from("os_knowledge_attachment_uploads").delete().in("path", paths).eq("status", "deleting");
  if (deleteError) throw new ApiError(500, "KNOWLEDGE_ATTACHMENT_CLEANUP_RECEIPT_FAILED", "자료는 정리했지만 정리 기록을 마치지 못했습니다.");
  return { eligible: paths.length, deleted: paths.length };
}

/** Any place that still shows the file: a document, this document's past versions, an unsaved draft, a proposal that may yet be approved, an image entry. */
async function attachmentLinked(path: string, documentId: string) {
  const db = createServiceSupabase();
  // The file's own name (a uuid) has no LIKE wildcards, unlike the encoded path's "%2F".
  const text = `%${path.split("/").at(-1)}%`;
  const reads = await Promise.all([
    db.from("os_documents").select("id").like("content_md", text).limit(1),
    db.from("os_document_versions").select("id").eq("document_id", documentId).like("content_md", text).limit(1),
    db.from("os_document_drafts").select("document_id").like("content_md", text).limit(1),
    db.from("os_knowledge_assets").select("id").eq("storage_path", path).limit(1),
  ]);
  const proposals = await db.from("os_document_proposals").select("return_kind").in("status", ["open", "returned"]).like("content_md", text);
  if (proposals.error || reads.some((read) => read.error)) throw new ApiError(500, "KNOWLEDGE_ATTACHMENT_LINK_READ_FAILED", "자료를 쓰는 곳을 확인하지 못했습니다.");
  return reads.some((read) => read.data?.length) || proposals.data.some((row) => row.return_kind !== "reject");
}

/**
 * A file that only a rejected or withdrawn proposal showed goes back to waiting; the next night's cleanup deletes it, unless it is
 * linked again before then (the database marks it used).
 */
export async function releaseDroppedProposalAttachments(now = new Date()) {
  const db = createServiceSupabase();
  const { data, error } = await db.from("os_document_proposals").select("document_id,status,return_kind,content_md")
    .in("status", ["returned", "withdrawn"]).gte("decided_at", new Date(now.getTime() - DROPPED_PROPOSAL_WINDOW_MS).toISOString())
    .like("content_md", "%knowledge-attachment:%").order("decided_at", { ascending: false }).limit(200);
  if (error) throw new ApiError(500, "KNOWLEDGE_ATTACHMENT_PROPOSALS_READ_FAILED", "반려된 제안의 자료를 확인하지 못했습니다.");
  const dropped = (data ?? []).filter((row) => row.status === "withdrawn" || row.return_kind === "reject");
  let released = 0;
  for (const documentId of new Set(dropped.map((row) => String(row.document_id)))) {
    const text = dropped.filter((row) => row.document_id === documentId).map((row) => row.content_md).join("\n");
    const [files, document] = await Promise.all([
      db.from("os_knowledge_attachment_uploads").select("path").eq("document_id", documentId).eq("status", "referenced"),
      db.from("os_documents").select("content_md").eq("id", documentId).maybeSingle(),
    ]);
    if (files.error || document.error) throw new ApiError(500, "KNOWLEDGE_ATTACHMENT_LINK_READ_FAILED", "자료를 쓰는 곳을 확인하지 못했습니다.");
    for (const { path } of (files.data ?? []) as { path: string }[]) {
      const name = path.split("/").at(-1)!;
      if (!text.includes(name) || document.data?.content_md.includes(name) || await attachmentLinked(path, documentId)) continue;
      const set = (from: string, to: string) => db.from("os_knowledge_attachment_uploads").update({ status: to }).eq("path", path).eq("status", from);
      const moved = await set("referenced", "pending");
      if (moved.error) throw new ApiError(500, "KNOWLEDGE_ATTACHMENT_RELEASE_FAILED", "반려된 제안의 자료를 정리 대기로 옮기지 못했습니다.");
      // Linked between the look and the change: put it back.
      if (await attachmentLinked(path, documentId)) await set("pending", "referenced");
      else released += 1;
    }
  }
  return { released };
}
