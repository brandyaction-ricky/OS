import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z, ZodError } from "zod";
import { ApiError, apiErrorResponse, parseJson } from "@/lib/http";
import {
  KNOWLEDGE_ATTACHMENT_BUCKET,
  KNOWLEDGE_ATTACHMENT_TYPES,
  documentAttachments,
  knowledgeAttachmentCheckSchema,
  knowledgeAttachmentCreateSchema,
  knowledgeAttachmentDocumentId,
  knowledgeAttachmentMarkdown,
  knowledgeAttachmentPathSchema,
  knowledgeAttachmentUploaderId,
} from "@/lib/knowledge-attachments";
import { authenticateRequest, type RequestActor } from "@/lib/server/auth";
import { claimPendingKnowledgeAttachment, forgetKnowledgeAttachment, registerPendingKnowledgeAttachment } from "@/lib/server/knowledge-attachment-lifecycle";
import { createServiceSupabase } from "@/lib/supabase/server";
import { readableKnowledgePages } from "@/lib/server/knowledge-page-access";
import { canEditDocument, knowledgeAccessContext } from "@/lib/server/knowledge-access";
import { canAgentWriteDocument, canReadKnowledgeDocument } from "@/lib/server/document-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };

async function readableDocument(actor: RequestActor, documentId: string) {
  const { data, error } = await actor.supabase.from("os_documents").select("*").eq("id", documentId).maybeSingle();
  const agentBlind = Boolean(data) && actor.type === "agent" && !canReadKnowledgeDocument(actor, data);
  if (error || !data || agentBlind || !(await readableKnowledgePages(actor, [data])).has(documentId)) {
    throw new ApiError(404, "KNOWLEDGE_ATTACHMENT_DOCUMENT_NOT_FOUND", "첨부 자료가 연결된 문서를 열 수 없습니다.");
  }
  return data;
}

/** An AI key may attach where edit_document would not refuse it: canon and others' team documents take the link as a proposal. */
function agentMayChange(actor: RequestActor, document: { status: string; owner_id: string | null }) {
  if (document.status === "canonical") return true;
  if (!canAgentWriteDocument(actor, document.status as never) && !actor.allowedStatuses.includes(document.status as never)) return false;
  return document.status !== "draft" || document.owner_id === actor.ownerId;
}

async function assertEditableDocument(actor: RequestActor, documentId: string) {
  const document = await readableDocument(actor, documentId);
  if (actor.type === "agent") {
    if (!agentMayChange(actor, document)) throw new ApiError(403, "KNOWLEDGE_ATTACHMENT_FORBIDDEN", "이 문서에 자료를 첨부할 권한이 없습니다.");
    return document;
  }
  const access = await knowledgeAccessContext(actor, [document]);
  // Canonical uploads are staged for a proposal; the published body stays locked.
  // A temporary admin read grant must not become permission to upload into a note.
  const editable = canEditDocument(access.actor, document, access.context) || document.status === "canonical";
  if (!editable) throw new ApiError(403, "KNOWLEDGE_ATTACHMENT_FORBIDDEN", "이 문서에 자료를 첨부할 권한이 없습니다.");
  return document;
}

/** AI file moves land in the AI audit log (the table allows knowledge.* actions only, so the move is in changed_fields). */
async function auditAgent(actor: RequestActor, document: { id: string; title: string }, move: "attachment.upload" | "attachment.download", note: string) {
  if (actor.type !== "agent") return;
  const { error } = await createServiceSupabase().from("os_agent_audit_logs").insert({
    organization_id: actor.organizationId, agent_key_id: actor.id, owner_user_id: actor.ownerId, action: "knowledge.update",
    document_id: document.id, title_snapshot: document.title, changed_fields: [move], reason: note.slice(0, 500),
  });
  if (error) throw new ApiError(500, "AGENT_AUDIT_FAILED", "AI 변경 감사 로그를 저장하지 못했습니다.");
}

/** The uploaded object's size, or null while it is not in the bucket yet. */
async function storedSize(path: string) {
  const cut = path.lastIndexOf("/");
  const { data } = await createServiceSupabase().storage.from(KNOWLEDGE_ATTACHMENT_BUCKET).list(path.slice(0, cut), { search: path.slice(cut + 1), limit: 1 });
  const size = data?.find((file) => file.name === path.slice(cut + 1))?.metadata?.size;
  return typeof size === "number" ? size : null;
}

function respondError(error: unknown) {
  if (error instanceof ZodError) return apiErrorResponse(new ApiError(400, "INVALID_KNOWLEDGE_ATTACHMENT", "첨부할 자료를 확인해 주세요.", error.flatten()));
  return apiErrorResponse(error);
}

// The pending-upload ledger and the path name a person: an AI key uploads as the person who owns it.
const uploaderOf = (actor: { type?: string; id: string; ownerId?: string }) => actor.type === "agent" && actor.ownerId ? actor.ownerId : actor.id;

export async function POST(request: Request) {
  try {
    const actor = await authenticateRequest(request, { allowAgent: true, requiredAgentScope: "knowledge.write" });
    const body = await parseJson(request, 4_000);
    if (body && typeof body === "object" && "path" in body) {
      // AI upload, step 2: the bytes must be in the bucket before the tool links them into the document.
      const check = knowledgeAttachmentCheckSchema.parse(body);
      await assertEditableDocument(actor, knowledgeAttachmentDocumentId(check.path));
      if (knowledgeAttachmentUploaderId(check.path) !== uploaderOf(actor)) throw new ApiError(403, "KNOWLEDGE_ATTACHMENT_FORBIDDEN", "이 키가 올린 파일이 아닙니다.");
      const size = await storedSize(check.path);
      if (size !== check.fileSize) throw new ApiError(409, "KNOWLEDGE_ATTACHMENT_NOT_UPLOADED", size === null ? "파일이 아직 올라가지 않았어요. 올리기 주소로 먼저 보내 주세요." : `올라간 파일 크기(${size})가 알려 준 크기와 달라요.`);
      const line = knowledgeAttachmentMarkdown({ path: check.path, name: check.fileName, type: check.mimeType, size });
      return NextResponse.json({ uploaded: true, path: check.path, size, line }, { headers });
    }
    const input = knowledgeAttachmentCreateSchema.parse(body);
    const document = await assertEditableDocument(actor, input.documentId);
    const extension = KNOWLEDGE_ATTACHMENT_TYPES[input.mimeType];
    const path = `documents/${input.documentId}/${uploaderOf(actor)}/${new Date().toISOString().slice(0, 10)}/${randomUUID()}.${extension}`;
    await registerPendingKnowledgeAttachment({ path, documentId: input.documentId, uploaderId: uploaderOf(actor) });
    const { data, error } = await createServiceSupabase().storage.from(KNOWLEDGE_ATTACHMENT_BUCKET).createSignedUploadUrl(path);
    if (error || !data) throw new ApiError(400, "KNOWLEDGE_ATTACHMENT_SIGN_FAILED", "자료 업로드 경로를 만들지 못했습니다.", error?.message);
    await auditAgent(actor, document, "attachment.upload", `${input.fileName} (${input.fileSize} bytes)`);
    return NextResponse.json({ path, token: data.token, uploadUrl: data.signedUrl, name: input.fileName, size: input.fileSize, type: input.mimeType }, { status: 201, headers });
  } catch (error) { return respondError(error); }
}

export async function GET(request: Request) {
  try {
    const actor = await authenticateRequest(request, { allowAgent: true });
    const params = new URL(request.url).searchParams;
    if (params.has("documentId")) {
      const document = await readableDocument(actor, z.string().uuid().parse(params.get("documentId")));
      return NextResponse.json({ files: documentAttachments(String(document.content_md ?? "")) }, { headers });
    }
    const path = knowledgeAttachmentPathSchema.parse(params.get("path") ?? "");
    const download = params.get("download")?.trim().slice(0, 240);
    const document = await readableDocument(actor, knowledgeAttachmentDocumentId(path));
    const { data, error } = await createServiceSupabase().storage.from(KNOWLEDGE_ATTACHMENT_BUCKET).createSignedUrl(path, 900, download ? { download } : undefined);
    if (error || !data) throw new ApiError(404, "KNOWLEDGE_ATTACHMENT_NOT_FOUND", "첨부 자료를 찾지 못했습니다.");
    await auditAgent(actor, document, "attachment.download", download || path.slice(path.lastIndexOf("/") + 1));
    return NextResponse.json({ url: data.signedUrl, expiresIn: 900 }, { headers });
  } catch (error) { return respondError(error); }
}

export async function DELETE(request: Request) {
  try {
    const actor = await authenticateRequest(request);
    const path = knowledgeAttachmentPathSchema.parse(new URL(request.url).searchParams.get("path") ?? "");
    await assertEditableDocument(actor, knowledgeAttachmentDocumentId(path));
    if (knowledgeAttachmentUploaderId(path) !== actor.id && actor.role !== "admin") {
      throw new ApiError(403, "KNOWLEDGE_ATTACHMENT_DELETE_FORBIDDEN", "이 첨부 자료를 삭제할 권한이 없습니다.");
    }
    await claimPendingKnowledgeAttachment(path);
    const { error } = await createServiceSupabase().storage.from(KNOWLEDGE_ATTACHMENT_BUCKET).remove([path]);
    if (error) throw new ApiError(400, "KNOWLEDGE_ATTACHMENT_DELETE_FAILED", "첨부 자료를 삭제하지 못했습니다.", error.message);
    await forgetKnowledgeAttachment(path);
    return NextResponse.json({ deleted: true }, { headers });
  } catch (error) { return respondError(error); }
}
