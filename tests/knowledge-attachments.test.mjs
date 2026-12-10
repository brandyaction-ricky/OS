import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  attachmentForLinkText,
  KNOWLEDGE_ATTACHMENT_MAX_BYTES,
  knowledgeAttachmentCreateSchema,
  knowledgeAttachmentDocumentId,
  knowledgeAttachmentMarkdown,
  knowledgeAttachmentPathSchema,
  knowledgeAttachmentTarget,
  parseKnowledgeAttachmentTarget,
} from "../lib/knowledge-attachments.ts";

const documentId = "00000000-0000-4000-8000-000000000001";
const uploaderId = "00000000-0000-4000-8000-000000000002";
const objectId = "00000000-0000-4000-8000-000000000003";
const path = `documents/${documentId}/${uploaderId}/2026-09-29/${objectId}.png`;

test("knowledge attachments validate a private document-scoped object path", () => {
  const valid = { documentId, fileName: "화면.png", fileSize: 2048, mimeType: "image/png" };
  assert.equal(knowledgeAttachmentCreateSchema.safeParse(valid).success, true);
  assert.equal(knowledgeAttachmentCreateSchema.safeParse({ ...valid, mimeType: "text/html" }).success, false);
  assert.equal(knowledgeAttachmentCreateSchema.safeParse({ ...valid, fileSize: KNOWLEDGE_ATTACHMENT_MAX_BYTES + 1 }).success, false);
  assert.equal(knowledgeAttachmentPathSchema.safeParse(path).success, true);
  assert.equal(knowledgeAttachmentPathSchema.safeParse(`documents/${documentId}/../${objectId}.png`).success, false);
  assert.equal(knowledgeAttachmentDocumentId(path), documentId);
});

test("knowledge attachment markdown round-trips safe image, video and file metadata", () => {
  const image = { path, name: "화면 [최종].png", type: "image/png", size: 2048 };
  const target = knowledgeAttachmentTarget(image);
  assert.deepEqual(parseKnowledgeAttachmentTarget(target), image);
  assert.match(knowledgeAttachmentMarkdown(image), /^!\[화면  최종 .png\]\(knowledge-attachment:\?/);
  const video = { ...image, path: path.replace(/\.png$/, ".mp4"), name: "설명.mp4", type: "video/mp4" };
  assert.match(knowledgeAttachmentMarkdown(video), /^\[설명.mp4\]\(knowledge-attachment:\?/);
  assert.equal(parseKnowledgeAttachmentTarget("knowledge-attachment:?path=../secret&type=image%2Fpng&name=x"), null);
  // The editor saves "&" as "\&" inside link targets.
  const zip = { path: path.replace(/\.png$/, ".zip"), name: "runtime.zip", type: "application/zip", size: 5351927 };
  assert.deepEqual(parseKnowledgeAttachmentTarget(knowledgeAttachmentTarget(zip).replaceAll("&", "\\&")), zip);
});

test("knowledge attachment API checks document access and keeps storage private", async () => {
  const route = await readFile(new URL("../app/api/v1/knowledge-attachments/route.ts", import.meta.url), "utf8");
  const handler = (name) => { const start = route.indexOf("export async function " + name); const next = route.indexOf("export async function", start + 1); return route.slice(start, next < 0 ? undefined : next); };
  // 2026-12-10: AI keys upload (knowledge.write) and download (knowledge.read) through the MCP file tools; deleting stays human-only.
  assert.match(handler("POST"), /authenticateRequest\(request, \{ allowAgent: true, requiredAgentScope: "knowledge\.write" \}\)/);
  assert.match(handler("GET"), /authenticateRequest\(request, \{ allowAgent: true \}\)/);
  assert.match(handler("DELETE"), /authenticateRequest\(request\)/);
  assert.match(route, /assertEditableDocument\(actor, input\.documentId\)/);
  assert.match(route, /canEditDocument\(access\.actor, document, access\.context\)/);
  assert.doesNotMatch(route, /const editable = actor\.role === "admin"/);
  assert.match(route, /readableDocument\(actor, knowledgeAttachmentDocumentId\(path\)\)/);
  assert.match(route, /createSignedUploadUrl\(path\)/);
  assert.match(route, /registerPendingKnowledgeAttachment\(\{ path, documentId: input\.documentId, uploaderId: uploaderOf\(actor\) \}\)/);
  assert.match(route, /createSignedUrl\(path, 900[,)]/);
  assert.match(route, /forgetKnowledgeAttachment\(path\)/);
  assert.match(route, /claimPendingKnowledgeAttachment\(path\)/);
  assert.doesNotMatch(route, /getPublicUrl/);
});

test("unused uploads are tracked, transactionally referenced and cleaned only through the Storage API", async () => {
  const lifecycleMigration = await readFile(new URL("../supabase/migrations/20260929025147_knowledge_attachment_lifecycle.sql", import.meta.url), "utf8");
  const lifecycle = await readFile(new URL("../lib/server/knowledge-attachment-lifecycle.ts", import.meta.url), "utf8");
  const cron = await readFile(new URL("../app/api/v1/indexing/cron/route.ts", import.meta.url), "utf8");
  const humanDocumentRoute = await readFile(new URL("../app/api/v1/documents/route.ts", import.meta.url), "utf8");
  const documentRoute = await readFile(new URL("../app/api/v1/knowledge-documents/route.ts", import.meta.url), "utf8");
  const workspace = await readFile(new URL("../components/knowledge-workspace.tsx", import.meta.url), "utf8");
  assert.match(lifecycleMigration, /create table if not exists public\.os_knowledge_attachment_uploads/i);
  assert.match(lifecycleMigration, /after insert on public\.os_document_versions/i);
  assert.match(lifecycleMigration, /os_claim_stale_knowledge_attachments/i);
  assert.match(lifecycleMigration, /for update skip locked/i);
  assert.match(lifecycleMigration, /status = 'deleting'/i);
  assert.match(lifecycleMigration, /raise exception 'OS_ATTACHMENT_EXPIRED'/i);
  assert.match(lifecycleMigration, /position\(encoded_path in new\.content_md\) > 0/i);
  assert.match(lifecycleMigration, /revoke all on table public\.os_knowledge_attachment_uploads from public, anon, authenticated/i);
  assert.match(lifecycle, /\.storage\.from\(KNOWLEDGE_ATTACHMENT_BUCKET\)\.remove\(paths\)/);
  assert.match(lifecycle, /\.rpc\("os_claim_stale_knowledge_attachments"/);
  assert.match(humanDocumentRoute, /KNOWLEDGE_ATTACHMENT_EXPIRED/);
  assert.match(documentRoute, /KNOWLEDGE_ATTACHMENT_EXPIRED/);
  assert.doesNotMatch(lifecycle, /from\(["']storage\.objects["']\).*delete/s);
  assert.match(cron, /cleanupPendingKnowledgeAttachments\(\)/);
  assert.match(workspace, /cleanupPendingAttachments\(selected\.id, uploadedPaths\)/);
  assert.match(workspace, /discardAndContinue\(action\)/);
});

test("the knowledge editor applies Markdown in one rich pane and accepts dragged attachments", async () => {
  const workspace = await readFile(new URL("../components/knowledge-workspace.tsx", import.meta.url), "utf8");
  const imageDragPlugin = await readFile(new URL("../components/knowledge-image-drag-plugin.tsx", import.meta.url), "utf8");
  const styles = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(workspace, /onDrop=\{dropAttachments\}/);
  assert.match(workspace, /placeAttachmentDrop\(event, true\)/);
  assert.match(workspace, /dispatchKnowledgeFileDropPosition/);
  assert.match(workspace, /Array\.from\(event\.dataTransfer\.files\)/);
  assert.match(workspace, /requestAnimationFrame\(\(\) => void attachFiles\(files\)\)/);
  assert.match(workspace, /BAUPLOAD/);
  assert.match(workspace, /replaceAttachmentPlaceholder/);
  assert.match(workspace, /!types\.includes\("application\/x-lexical-drag"\)/);
  assert.match(workspace, /aria-label="문서 바로 편집 영역"/);
  assert.match(workspace, /KnowledgeRichEditor/);
  assert.match(workspace, /<code>##<\/code> 제목/);
  assert.match(imageDragPlugin, /image\.draggable = true/);
  assert.match(imageDragPlugin, /\$createNodeSelection\(\)/);
  assert.match(imageDragPlugin, /root\.addEventListener\("pointerdown"/);
  assert.match(imageDragPlugin, /MutationObserver/);
  assert.match(imageDragPlugin, /knowledge-image-drop-indicator/);
  assert.match(imageDragPlugin, /\$createParagraphNode\(\)/);
  assert.match(styles, /Single-pane, Markdown-backed rich knowledge editor/);
  assert.match(styles, /\.knowledge-live-editor\{display:block/);
  assert.match(styles, /\.knowledge-rich-content\{min-height:/);
  assert.match(styles, /data-knowledge-draggable/);
  assert.match(styles, /knowledge-image-drop-indicator/);
});

test("knowledge attachment migration creates a private 100MB bucket", async () => {
  const migration = await readFile(new URL("../supabase/migrations/20260929013627_knowledge_document_attachments.sql", import.meta.url), "utf8");
  assert.match(migration, /'os-knowledge-attachments'.*false, 104857600/s);
  assert.doesNotMatch(migration, /public\s*=\s*true/i);
});

// Logan 2026-10-27: the editor writes link text with markdown escapes, so a file whose name has "_" never downloaded.
test("a file link is found by its on-screen text even when the markdown escapes it", () => {
  const target = "knowledge-attachment:?path=documents%2F11111111-1111-4111-8111-111111111111%2F22222222-2222-4222-8222-222222222222%2F2026-10-27%2F33333333-3333-4333-8333-333333333333.zip\\&name=approved_native_adapter_v4.zip\\&type=application%2Fzip";
  const markdown = `회신\n\n[approved\\_native\\_adapter\\_v4.zip](${target}) [다른 파일](knowledge-attachment:?path=x)`;
  assert.equal(attachmentForLinkText(markdown, "approved_native_adapter_v4.zip")?.name, "approved_native_adapter_v4.zip");
  assert.equal(attachmentForLinkText(markdown, "없는 파일"), null);
});

test("AI file tools: same edit rules as edit_document, bytes checked before linking, moves audited (2026-12-10)", async () => {
  const route = await readFile(new URL("../app/api/v1/knowledge-attachments/route.ts", import.meta.url), "utf8");
  const mcp = await readFile(new URL("../lib/server/mcp.ts", import.meta.url), "utf8");
  assert.match(route, /if \(document\.status === "canonical"\) return true;/, "canon takes the link as a proposal, like edit_document");
  assert.match(route, /return document\.status !== "draft" \|\| document\.owner_id === actor\.ownerId;/, "never someone else's personal note");
  assert.match(route, /actor\.type === "agent" && !canReadKnowledgeDocument\(actor, data\)/);
  assert.match(route, /knowledgeAttachmentUploaderId\(check\.path\) !== uploaderOf\(actor\)/, "attach only what this key's owner uploaded");
  // 12-10 AI-key test: the ledger's uploader column takes people only, so a key id there failed every prepare.
  assert.match(route, /actor\.type === "agent" && actor\.ownerId \? actor\.ownerId : actor\.id/, "an AI key uploads as its owner");
  assert.ok(route.indexOf("registerPendingKnowledgeAttachment({ path") < route.indexOf("createSignedUploadUrl(path)"), "ledger row first: no unlisted upload slot if it fails");
  assert.match(route, /if \(size !== check\.fileSize\)/, "no link before the bytes are in the bucket");
  assert.match(route, /auditAgent\(actor, document, "attachment\.upload"/);
  assert.match(route, /auditAgent\(actor, document, "attachment\.download"/);
  for (const name of ["upload_file", "download_file", "list_files"]) assert.match(mcp, new RegExp(`name: "${name}"`));
  assert.doesNotMatch(mcp, /name: "delete_file"/, "removing a file = removing its link line (owner 12-10)");
  assert.match(mcp, /expectedVersion: document\.current_version, contentMd: `\$\{document\.content_md\.trimEnd\(\)\}\\n\\n\$\{line\}\\n`/);
  assert.match(mcp, /if \(document\.content_md\.includes\(input\.path\)\) return \{ attached: true, already: true, line \}/);

  const { documentAttachments, knowledgeAttachmentMarkdown } = await import("../lib/knowledge-attachments.ts");
  const pdf = { path: "documents/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222/2026-12-10/33333333-3333-4333-8333-333333333333.pdf", name: "계약서_v2.pdf", type: "application/pdf", size: 2600000 };
  const png = { ...pdf, path: pdf.path.replace("33333333-3333", "44444444-4444").replace(".pdf", ".png"), name: "표.png", type: "image/png", size: 10 };
  const body = `# 색인\n\n${knowledgeAttachmentMarkdown(pdf)}\n\n${knowledgeAttachmentMarkdown(png).replaceAll("&", "\\&")}\n\n${knowledgeAttachmentMarkdown(pdf)}\n[일반 링크](https://example.com)`;
  assert.deepEqual(documentAttachments(body), [
    { name: "계약서_v2.pdf", type: "application/pdf", size: 2600000, uploadedOn: "2026-12-10", path: pdf.path },
    { name: "표.png", type: "image/png", size: 10, uploadedOn: "2026-12-10", path: png.path },
  ]);
});
