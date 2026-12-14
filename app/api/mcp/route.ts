import { NextResponse } from "next/server";
import { z, ZodError } from "zod";
import { MCP_TOOLS, callMcpTool } from "@/lib/server/mcp";
import { createHash } from "node:crypto";
import { createServiceSupabase } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const protocolVersion = "2025-06-18";
const organizationIdSchema = z.string().uuid();
const rpcRequestSchema = z.object({
  jsonrpc: z.literal("2.0"),
  id: z.union([z.string(), z.number(), z.null()]).optional(),
  method: z.string().min(1),
  params: z.unknown().optional(),
}).passthrough();

function jsonRpc(id: string | number | null | undefined, result: unknown, status = 200) {
  return NextResponse.json({ jsonrpc: "2.0", id: id ?? null, result }, {
    status,
    headers: { "MCP-Protocol-Version": protocolVersion, "Cache-Control": "no-store" },
  });
}

function jsonRpcError(id: string | number | null | undefined, code: number, message: string, status = 200) {
  return NextResponse.json({ jsonrpc: "2.0", id: id ?? null, error: { code, message } }, {
    status,
    headers: { "MCP-Protocol-Version": protocolVersion, "Cache-Control": "no-store" },
  });
}

// The entry canon tells every new session where company rules start (it says "MCP가 지정한 이 문서의 고정 doc_id").
// Its id stays out of git: the server finds it by its canonical title.
const START_CANON_TITLE = "BRANDYACTION AI 에이전트 운영 정본 — OS ONLY";
const BASE_INSTRUCTIONS = "브랜디 OS의 지식·Skill·운영 기록을 검색·관리합니다. 업무 시작 전 list_skills로 적용할 회사 표준이 있는지 확인하고 get_skill로 절차와 품질 기준을 읽으세요. 프로젝트 작업 전 get_project_context로 현재 상태를 읽고, 작업 후 create_development_log로 검증·브랜치·다음 단계를 기록하세요. 운영 검수 후 record_deployment와 운영 완료 로그를 순서대로 대조·기록하고 get_project_context에서 텔레그램 업무방 도착까지 확인해야 완료입니다. 미확인 시 재발송하지 마세요. 새 지식은 개인 초안으로 만들고 모든 수정은 버전·감사를 남기며 삭제는 휴지통 이동만 허용합니다. 권한 변경, 외부 예약·발행, 영구 삭제는 OS에서 사람이 직접 승인해야 합니다. delete 도구는 confirm=true일 때만 호출하세요.";
let startCanon: Promise<string | null> | undefined;
async function startCanonId() {
  startCanon ??= Promise.resolve(createServiceSupabase().from("os_documents").select("id").eq("title", START_CANON_TITLE)
    .eq("status", "canonical").is("archived_at", null).limit(2))
    .then(({ data, error }) => !error && data?.length === 1 ? String(data[0].id) : null, () => null);
  const id = await startCanon;
  if (!id) startCanon = undefined;
  return id;
}
async function instructions() {
  const id = await startCanonId();
  const first = id
    ? `새 세션은 다른 일보다 먼저 get_document(document_id: "${id}")로 「${START_CANON_TITLE}」 원문을 읽고 따르세요.`
    : `새 세션은 다른 일보다 먼저 search_knowledge로 「${START_CANON_TITLE}」을 찾아 get_document로 원문을 읽고 따르세요.`;
  return `${first} 회사 업무는 그 문서가 연결한 업무 라우팅·역할 색인에서 담당 정본을 찾습니다. 그 문서를 읽지 못했으면 사용자에게 알리고, 읽었다고 말하지 마세요. ${BASE_INSTRUCTIONS}`;
}

class UpstreamToolError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

function toolError(id: string | number | null | undefined, error: unknown) {
  let message = "도구 실행에 실패했습니다.";
  if (error instanceof ZodError) message = `도구 입력값을 확인해 주세요: ${error.issues.slice(0, 3).map(issue => `${issue.path.join(".") || "입력"} ${issue.message}`).join(", ")}`;
  else if (error instanceof Error && !/bos_pat_|Bearer\s+/i.test(error.message)) message = error.message.slice(0, 1_000);
  return jsonRpc(id, { isError: true, ...(error instanceof UpstreamToolError ? { structuredContent: { status: error.status } } : {}), content: [{ type: "text", text: message }] });
}

async function keyOrganization(token: string) {
  const { data } = await createServiceSupabase().from("os_agent_keys").select("organization_id").eq("key_hash", createHash("sha256").update(token, "utf8").digest("hex")).maybeSingle();
  return data?.organization_id ? String(data.organization_id) : null;
}

export async function POST(request: Request) {
  let body: z.infer<typeof rpcRequestSchema>;
  try {
    body = rpcRequestSchema.parse(await request.json());
  } catch {
    return jsonRpcError(null, -32700, "유효한 JSON-RPC 요청이 필요합니다.", 400);
  }

  if (body.method === "initialize") {
    return jsonRpc(body.id, {
      protocolVersion,
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: "brandy-os", version: "3.3.0" },
      instructions: await instructions(),
    });
  }
  if (body.method === "notifications/initialized") return new NextResponse(null, { status: 202 });
  if (body.method === "ping") return jsonRpc(body.id, {});
  if (body.method === "tools/list") return jsonRpc(body.id, { tools: MCP_TOOLS });
  if (body.method !== "tools/call") return jsonRpcError(body.id, -32601, "지원하지 않는 MCP 메서드입니다.");

  try {
    const query = new URL(request.url).searchParams;
    // [내 AI 연결] hands out a URL with ?key= so a staff member pastes one line into Claude's 커넥터 추가 (no header field there).
    // ponytail: the key then sits in request logs; it is a 초안 쓰기, 90-day, self-revocable key. Move to OAuth if that matters.
    const urlKey = query.get("key");
    const authorization = request.headers.get("authorization") ?? (urlKey ? `Bearer ${urlKey}` : "");
    if (!authorization.startsWith("Bearer bos_pat_")) return jsonRpcError(body.id, -32001, "유효한 연결 키가 필요합니다.", 401);
    // A bare /api/mcp URL (no ?organizationId=) used to fail every call as bad input; the key already belongs to one organization.
    const organizationId = query.get("organizationId") ? organizationIdSchema.parse(query.get("organizationId")) : await keyOrganization(authorization.slice(7));
    if (!organizationId) return jsonRpcError(body.id, -32001, "유효한 연결 키가 필요합니다.", 401);
    const params = z.object({ name: z.string().min(1), arguments: z.unknown().optional() }).parse(body.params);
    const fetchApi = async (path: string, init: RequestInit = {}) => {
      const response = await fetch(new URL(path, request.url), {
        ...init,
        headers: { Authorization: authorization, "Content-Type": "application/json", ...(init.headers ?? {}) },
        cache: "no-store",
      });
      const payload = await response.json().catch(() => ({ error: { message: "OS API 응답을 읽지 못했습니다." } }));
      if (!response.ok) {
        const safeMessage = typeof payload?.error?.message === "string" ? payload.error.message : `OS API ${response.status}`;
        throw new UpstreamToolError(response.status, safeMessage);
      }
      return payload;
    };
    const value = await callMcpTool(params, organizationId, fetchApi);
    return jsonRpc(body.id, { content: [{ type: "text", text: JSON.stringify(value, null, 2) }] });
  } catch (error) {
    return toolError(body.id, error);
  }
}

export async function GET(request: Request) {
  // Streamable HTTP clients open a GET for server-sent events; this server has none, which the spec says to answer with 405.
  if (request.headers.get("accept")?.includes("text/event-stream")) return new NextResponse(null, { status: 405, headers: { Allow: "POST" } });
  return NextResponse.json({
    name: "Brandy OS MCP",
    transport: "streamable-http",
    protocolVersion,
    authentication: "bearer",
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE() {
  return new NextResponse(null, { status: 204 });
}
