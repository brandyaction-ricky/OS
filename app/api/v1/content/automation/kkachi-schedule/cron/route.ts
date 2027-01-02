import { NextResponse } from "next/server";
import { safeSecretMatch } from "@/lib/server/auth";
import { runDue } from "@/lib/server/kkachi-schedule";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const respond = (result: string, status = 200) =>
    NextResponse.json({ result }, { status, headers: { "Cache-Control": "no-store" } });
  if (!secret || !safeSecretMatch(req.headers.get("authorization") ?? "", "Bearer " + secret))
    return respond("unauthorized", 401);
  try {
    return respond(await runDue());
  } catch {
    return respond("check_required", 409);
  }
}
