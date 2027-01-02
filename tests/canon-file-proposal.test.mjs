import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

// 정본에 파일 붙이기 (개발 요청 2027-01-01): a key that may not write 정본 was refused (403) where the tool promised a change proposal.
// The real route and clean-up run here over an in-memory store.
const root = fileURLToPath(new URL("..", import.meta.url));
const state = globalThis.__canonFile = { actor: null, tables: {}, rpc: [], removed: [] };
const stubs = {
  "@/lib/supabase/server": "export const createServiceSupabase = () => globalThis.__canonFile.db; export const createUserSupabase = createServiceSupabase;",
  "@/lib/server/auth": "export const authenticateRequest = async () => globalThis.__canonFile.actor; export const requireAgentScope = () => {};",
  "@/lib/server/organization": "export const assertOrganization = async () => {};",
  "@/lib/server/knowledge-page-access": "export const readableKnowledgePages = async (_actor, docs) => new Set(docs.map((d) => d.id));",
};
registerHooks({
  resolve(spec, context, next) {
    if (stubs[spec]) return { url: `stub:${spec}`, shortCircuit: true };
    if (/^next\/[\w/-]+$/.test(spec) && !context.parentURL?.includes("node_modules")) return next(`${spec}.js`, context);
    const own = context.parentURL?.startsWith("file:") && !context.parentURL.includes("node_modules");
    const base = spec.startsWith("@/") ? path.join(root, spec.slice(2)) : own && spec.startsWith(".") ? path.resolve(path.dirname(fileURLToPath(context.parentURL)), spec) : null;
    const hit = base && [base, `${base}.ts`, `${base}.tsx`].find((f) => existsSync(f) && /\.\w+$/.test(f));
    return hit ? { url: pathToFileURL(hit).href, shortCircuit: true } : next(spec, context);
  },
  load(url, context, next) {
    if (url.startsWith("stub:")) return { format: "module", shortCircuit: true, source: stubs[url.slice(5)] };
    if (!/\.tsx?$/.test(url)) return next(url, context);
    return { format: "module", shortCircuit: true, source: ts.transpileModule(readFileSync(new URL(url), "utf8"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText };
  },
});

let made = 0;
function table(name) {
  const rows = state.tables[name] ??= [], tests = []; let patch = null, added = null, cap = Infinity, newest = null;
  const run = () => {
    if (added) { rows.push(added); return [added]; }
    let hit = rows.filter((row) => tests.every((t) => t(row)));
    if (newest) hit = [...hit].sort((a, b) => b[newest] > a[newest] ? 1 : -1);
    hit = hit.slice(0, cap);
    if (patch) for (const row of hit) Object.assign(row, patch);
    return hit;
  };
  const like = (pattern) => new RegExp(`^${pattern.split("%").map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[\\s\\S]*")}$`);
  const q = {
    select: () => q, order: (key) => { newest = key; return q; }, limit: (n) => { cap = n; return q; },
    insert: (row) => { added = { id: `p${++made}`, created_at: String(1e6 + made), return_kind: null, decided_at: null, note: "", author_note: "", ...row }; return q; },
    update: (row) => { patch = row; return q; },
    eq: (k, v) => { tests.push((r) => r[k] === v); return q; }, is: (k) => { tests.push((r) => r[k] == null); return q; },
    in: (k, v) => { tests.push((r) => v.includes(r[k])); return q; }, gte: (k, v) => { tests.push((r) => r[k] >= v); return q; },
    like: (k, v) => { const re = like(v); tests.push((r) => re.test(r[k] ?? "")); return q; },
    single: async () => ({ data: structuredClone(run()[0] ?? null), error: null }), maybeSingle: async () => ({ data: structuredClone(run()[0] ?? null), error: null }),
    then: (ok) => ok({ data: structuredClone(run()), error: null }),
  };
  return q;
}
state.db = {
  from: table,
  rpc: async (name, args) => {
    state.rpc.push([name, args]);
    if (name !== "os_agent_apply_own_proposal") return { data: state.tables.os_documents[0], error: null };
    const p = state.tables.os_document_proposals.find((row) => row.id === args.p_proposal_id), d = state.tables.os_documents.find((row) => row.id === p.document_id);
    p.status = "approved"; d.content_md = p.content_md; d.current_version += 1;
    return { data: d, error: null };
  },
};
const { PATCH } = await import("../app/api/v1/knowledge-documents/route.ts");
const { callMcpTool } = await import("../lib/server/mcp.ts");
const { releaseDroppedProposalAttachments } = await import("../lib/server/knowledge-attachment-lifecycle.ts");

const DOC = "11111111-1111-4111-8111-111111111111", ORG = "22222222-2222-4222-8222-222222222222", OWNER = "44444444-4444-4444-8444-444444444444";
const filePath = (n) => `documents/${DOC}/${OWNER}/2027-01-01/3333333${n}-3333-4333-8333-333333333333.pdf`;
const link = (n) => `[${n}.pdf](knowledge-attachment:?path=${encodeURIComponent(filePath(n))}&name=${n}.pdf&type=application%2Fpdf)`;
const reading = ["draft", "team", "review", "reviewed", "canonical"];
const agent = (writable) => ({ type: "agent", id: "key1", ownerId: OWNER, name: "AI", role: "member", allowedStatuses: reading, writableStatuses: writable, scopes: ["knowledge.write"], organizationId: ORG });
function start(writable, { approver = false, status = "canonical" } = {}) {
  state.actor = agent(writable); state.rpc = [];
  state.tables = {
    os_documents: [{ id: DOC, title: "정본", content_md: "# 정본\n\n본문", folder: "", brand: "", team: "", tags: [], status, source: "wiki", owner_id: "someone", current_version: 3 }],
    os_document_proposals: [], os_approval_assignments: approver ? [{ user_id: OWNER, kind: "approver", revoked_at: null }] : [],
  };
}
const patch = async (body) => { const r = await PATCH(new Request("https://os.test/", { method: "PATCH", body: JSON.stringify({ organizationId: ORG, documentId: DOC, ...body }) })); return { status: r.status, body: await r.json() }; };
const attach = (n) => callMcpTool({ name: "upload_file", arguments: { action: "attach", document_id: DOC, path: filePath(n), file_name: `${n}.pdf`, mime_type: "application/pdf", file_size: 10 } }, ORG, async (url, init) => {
  if (url === "/api/v1/knowledge-attachments") return { line: link(n) };
  if (!init) return { document: structuredClone(state.tables.os_documents[0]) };
  const r = await patch(JSON.parse(init.body)); if (r.status >= 400) throw new Error(r.body.error?.message ?? r.status); return r.body;
});
const open = () => state.tables.os_document_proposals.filter((p) => p.status === "open");

test("a key without 정본 write leaves a text change and files as proposals; the 정본 itself stays", async () => {
  start(["draft"]);
  const text = await patch({ contentMd: "# 정본\n\n고친 본문", reason: "가격 고침" });
  assert.equal(text.status, 202);
  assert.equal(text.body.proposalId, open()[0].id);
  assert.match(text.body.message, /변경 제안으로 보냈어요/);
  assert.equal(open()[0].author_note, "가격 고침", "the review screen shows why");

  const first = await attach(1), second = await attach(2);
  assert.equal(first.proposed, true); assert.equal(first.attached, false); assert.ok(first.proposal_id);
  const files = open().filter((p) => p.author_note.startsWith("파일 연결:"));
  assert.equal(files.length, 1, "two files wait in one proposal");
  assert.equal(files[0].id, second.proposal_id);
  assert.equal(files[0].content_md, `# 정본\n\n본문\n\n${link(1)}\n\n${link(2)}\n`);
  assert.equal(files[0].author_note, "파일 연결: 1.pdf\n파일 연결: 2.pdf");
  assert.equal(state.tables.os_document_proposals.find((p) => p.id === first.proposal_id).status, "withdrawn");
  assert.equal((await attach(2)).proposal_id, second.proposal_id, "the same file again adds nothing");
  assert.equal(open().length, 2, "the text change is decided on its own");
  assert.equal(state.tables.os_documents[0].content_md, "# 정본\n\n본문");
  assert.equal(state.rpc.length, 0);
});

test("the approver's own key applies at once only when it may write 정본", async () => {
  start(["draft", "canonical"], { approver: true });
  assert.equal((await attach(1)).attached, true);
  assert.equal(state.tables.os_documents[0].content_md, `# 정본\n\n본문\n\n${link(1)}\n`);
  start(["draft"], { approver: true });
  assert.equal((await attach(1)).proposed, true);
  assert.deepEqual(state.rpc, [], "no 정본 write, no shortcut");
  assert.equal(open().length, 1);
});

test("an own draft still takes the file at once; a status the key cannot read stays closed", async () => {
  start(["draft"], { status: "draft" });
  Object.assign(state.tables.os_documents[0], { source: "mcp", owner_id: OWNER });
  assert.equal((await attach(1)).attached, true);
  assert.equal(state.rpc[0][0], "os_agent_update_document");
  assert.equal(state.rpc[0][1].p_content_md, `# 정본\n\n본문\n\n${link(1)}\n`);
  assert.deepEqual(state.rpc[0][1].p_changed_fields, ["content_md"]);
  start(["draft"]); state.actor.allowedStatuses = ["draft", "team"];
  assert.equal((await patch({ contentMd: "x" })).status, 403);
  start(["draft"]);
  assert.equal((await patch({ contentMd: "x", appendMd: "y" })).status, 400, "one or the other");
});

test("only a file no one shows any more goes back to waiting after its proposal is dropped", async () => {
  const now = new Date("2027-01-10T00:00:00Z"), decided_at = "2027-01-09T00:00:00Z";
  const all = [1, 2, 3, 4, 5, 6].map(link).join("\n");
  state.tables = {
    os_documents: [{ id: DOC, content_md: link(2) }], os_document_versions: [{ id: "v", document_id: DOC, content_md: link(3) }],
    os_document_drafts: [], os_knowledge_assets: [{ id: "a", storage_path: filePath(6) }],
    os_document_proposals: [
      { id: "no", document_id: DOC, status: "returned", return_kind: "reject", decided_at, content_md: all },
      { id: "again", document_id: DOC, status: "open", return_kind: null, decided_at: null, content_md: link(4) },
      { id: "fix", document_id: DOC, status: "returned", return_kind: "revise", decided_at, content_md: `${link(5)}\n${link(7)}` },
    ],
    os_knowledge_attachment_uploads: [1, 2, 3, 4, 5, 6, 7].map((n) => ({ path: filePath(n), document_id: DOC, status: "referenced" })),
  };
  assert.deepEqual(await releaseDroppedProposalAttachments(now), { released: 1 });
  assert.deepEqual(state.tables.os_knowledge_attachment_uploads.map((f) => f.status), ["pending", ...Array(6).fill("referenced")]);
  state.tables.os_knowledge_attachment_uploads[0].status = "referenced";
  assert.deepEqual(await releaseDroppedProposalAttachments(new Date("2027-03-01T00:00:00Z")), { released: 0 }, "a month on, it is left alone");
});
