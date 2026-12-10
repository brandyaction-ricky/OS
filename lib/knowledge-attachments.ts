import { z } from "zod";

export const KNOWLEDGE_ATTACHMENT_BUCKET = "os-knowledge-attachments";
export const KNOWLEDGE_ATTACHMENT_MAX_BYTES = 100 * 1024 * 1024;

export const KNOWLEDGE_ATTACHMENT_TYPES = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif",
  "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm",
  "application/pdf": "pdf", "text/plain": "txt", "text/csv": "csv",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.ms-powerpoint": "ppt",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
  "application/vnd.ms-excel": "xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/zip": "zip",
} as const;

export const knowledgeAttachmentCreateSchema = z.object({
  documentId: z.string().uuid(),
  fileName: z.string().trim().min(1).max(240),
  fileSize: z.number().int().positive().max(KNOWLEDGE_ATTACHMENT_MAX_BYTES),
  mimeType: z.enum(Object.keys(KNOWLEDGE_ATTACHMENT_TYPES) as [keyof typeof KNOWLEDGE_ATTACHMENT_TYPES, ...(keyof typeof KNOWLEDGE_ATTACHMENT_TYPES)[]]),
}).strict();

export const knowledgeAttachmentPathSchema = z.string().regex(
  /^documents\/[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9]{4}-[0-9]{2}-[0-9]{2}\/[0-9a-f-]{36}\.(jpg|png|webp|gif|mp4|mov|webm|pdf|txt|csv|doc|docx|ppt|pptx|xls|xlsx|zip)$/,
);

/** AI upload, step 2: the tool asks whether the bytes it was told about are in the bucket. */
export const knowledgeAttachmentCheckSchema = z.object({
  path: knowledgeAttachmentPathSchema,
  fileSize: z.number().int().positive().max(KNOWLEDGE_ATTACHMENT_MAX_BYTES),
  fileName: z.string().trim().min(1).max(240),
  mimeType: z.enum(Object.keys(KNOWLEDGE_ATTACHMENT_TYPES) as [keyof typeof KNOWLEDGE_ATTACHMENT_TYPES, ...(keyof typeof KNOWLEDGE_ATTACHMENT_TYPES)[]]),
}).strict();

export interface KnowledgeAttachmentReference {
  path: string;
  name: string;
  type: string;
  size?: number;
}

export function knowledgeAttachmentDocumentId(path: string) {
  return path.split("/")[1] ?? "";
}

export function knowledgeAttachmentUploaderId(path: string) {
  return path.split("/")[2] ?? "";
}

export function knowledgeAttachmentTarget(reference: KnowledgeAttachmentReference) {
  const params = new URLSearchParams({ path: reference.path, name: reference.name, type: reference.type });
  if (reference.size) params.set("size", String(reference.size));
  return `knowledge-attachment:?${params.toString()}`;
}

export function parseKnowledgeAttachmentTarget(target: string): KnowledgeAttachmentReference | null {
  if (!target.startsWith("knowledge-attachment:?")) return null;
  // The editor saves markdown with "&" escaped as "\&"; drop markdown backslash escapes first.
  const params = new URLSearchParams(target.slice("knowledge-attachment:?".length).replace(/\\([!-/:-@[-`{-~])/g, "$1"));
  const path = params.get("path") ?? "";
  const name = params.get("name") ?? "";
  const type = params.get("type") ?? "";
  const size = Number(params.get("size") ?? 0);
  if (!knowledgeAttachmentPathSchema.safeParse(path).success || !name || name.length > 240 || !(type in KNOWLEDGE_ATTACHMENT_TYPES)) return null;
  return { path, name, type, ...(Number.isFinite(size) && size > 0 ? { size } : {}) };
}

/**
 * The file link in the editor's markdown whose text reads `text` on screen. The editor writes link text with markdown escapes
 * (approved\_native\_adapter\_v4.zip), so a name with "_" never matched and the link opened about:blank (Logan 2026-10-27).
 * ponytail: two file links with the same text resolve to the first one.
 */
export function attachmentForLinkText(markdown: string, text: string) {
  const unescape = (value: string) => value.replace(/\\([!-/:-@[-`{-~])/g, "$1");
  const match = [...markdown.matchAll(/(?<!!)\[([^\]]*)\]\((knowledge-attachment:\?[^)\s]+)\)/g)].find(found => unescape(found[1]) === text);
  return parseKnowledgeAttachmentTarget(match?.[2] ?? text);
}

export function knowledgeAttachmentMarkdown(reference: KnowledgeAttachmentReference) {
  const target = knowledgeAttachmentTarget(reference);
  const safeName = reference.name.replace(/[\[\]\r\n]/g, " ").trim() || "첨부 파일";
  return reference.type.startsWith("image/") ? `![${safeName}](${target})` : `[${safeName}](${target})`;
}

/** Every file link in a document body, in order, once each (the AI list_files tool). */
export function documentAttachments(markdown: string) {
  const seen = new Set<string>();
  return [...markdown.matchAll(/\[[^\]]*\]\((knowledge-attachment:\?[^)\s]+)\)/g)].flatMap((match) => {
    const file = parseKnowledgeAttachmentTarget(match[1]);
    if (!file || seen.has(file.path)) return [];
    seen.add(file.path);
    return [{ name: file.name, type: file.type, size: file.size ?? null, uploadedOn: file.path.split("/")[3], path: file.path }];
  });
}
