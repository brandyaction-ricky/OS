import { NextResponse } from "next/server";

// Remote MCP clients (claude.ai's 커스텀 커넥터 추가 among them) read /.well-known/oauth-protected-resource,
// oauth-authorization-server and openid-configuration to learn whether a server wants an OAuth login.
// Brandy OS has none: the key rides in the /api/mcp?key= address that [내 AI 연결] hands out. Before this route
// app/(os)/[stage]/[page] caught these two-segment addresses and answered with the 홈 page (200, HTML), so claude.ai
// took it for a broken login and stopped with a connection error (2026-12-10). A 404 says "no login here".
// Files under public/.well-known, if one is ever added, are still served first.
function notFound() {
  return NextResponse.json({ error: "not_found" }, { status: 404, headers: { "Cache-Control": "no-store" } });
}

export const GET = notFound;
export const POST = notFound;
