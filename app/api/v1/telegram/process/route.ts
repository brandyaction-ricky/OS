import { NextResponse } from "next/server";
import { safeSecretMatch } from "@/lib/server/auth";
import { publishProcesses } from "@/lib/server/work-process";
import { createServiceSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !safeSecretMatch(request.headers.get("authorization") || "", "Bearer " + secret))
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!process.env.TELEGRAM_PROCESS_CHAT_ID?.trim()) return NextResponse.json({ disabled: true });
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return NextResponse.json({ error: "bot unavailable" }, { status: 503 });
  try {
    const sent = await publishProcesses(createServiceSupabase(), async (chat_id, text, entities) => {
      const res = await fetch("https://api.telegram.org/bot" + token + "/sendMessage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id, text, entities, link_preview_options: { is_disabled: true } }),
        signal: AbortSignal.timeout(12000),
      });
      const data = await res.json();
      if (!res.ok || !data.ok || !Number.isSafeInteger(data.result?.message_id)) throw new Error("send failed");
      return data.result.message_id;
    });
    return NextResponse.json({ sent });
  } catch {
    return NextResponse.json({ error: "공정 게시 결과를 확인해 주세요." }, { status: 503 });
  }
}
