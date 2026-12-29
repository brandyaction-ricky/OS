import { safeSecretMatch } from "@/lib/server/auth";
import { createServiceSupabase } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const reply = (result: string, status = 200, fields = {}) =>
  Response.json({ result, ...fields }, { status, headers: { "Cache-Control": "no-store" } });

// This is not a general Telegram relay. No caller-supplied chat, link, text or
// amount. EDU releases the three display fields to exactly one sender per claim.
export async function POST(request: Request) {
  const secret = process.env.EDU_EVIDENCE_RELAY_SECRET;
  if (process.env.VERCEL_ENV !== "production" || !secret || secret.length < 32 ||
      !safeSecretMatch(request.headers.get("authorization") || "", "Bearer " + secret)) {
    return reply("disabled", 401);
  }
  const profile = process.env.EDU_EVIDENCE_PROFILE_ID;
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token || !profile || !uuid.test(profile)) return reply("waiting");
  const claim = await request.json().catch(() => null);
  if (typeof claim?.id !== "string" || !uuid.test(claim.id) ||
      !Number.isSafeInteger(claim.attempt) || claim.attempt < 1) return reply("invalid", 400);

  let phase: "waiting" | "unknown" = "waiting";
  try {
    const { data, error } = await createServiceSupabase().from("os_telegram_users")
      .select("external_user_id").eq("status", "approved").eq("profile_id", profile).maybeSingle();
    // Registration can come from a group. Never use its external_chat_id.
    const recipient = String(data?.external_user_id ?? "");
    if (error || !/^[1-9]\d{0,15}$/.test(recipient)) return reply("waiting");
    const post = (url: string, payload: object, authorization?: string) => fetch(url, {
      method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(2500),
      headers: { "Content-Type": "application/json", ...(authorization ? { authorization } : {}) },
      body: JSON.stringify(payload),
    });
    const bot = "https://api.telegram.org/bot" + token;
    const isRecipient = (chat?: { type?: string; id?: number }) =>
      chat?.type === "private" && String(chat.id) === recipient;
    const lookup = await post(bot + "/getChat", { chat_id: recipient });
    if (!lookup.ok) return reply("waiting");
    const chat = await lookup.json();
    if (chat?.ok !== true || !isRecipient(chat.result)) return reply("waiting");

    phase = "unknown";
    const begin = await post("https://brandyaction-edu.com/api/integrations/brandy-os/bank-notice",
      { id: claim.id, attempt: claim.attempt }, "Bearer " + secret);
    if (begin.status === 409) return reply("stale");
    if (!begin.ok) return reply("unknown");
    const proof = await begin.json();
    if (!["invoice", "business"].includes(proof?.kind) || typeof proof.number !== "string" ||
        !/^BAE-BANK-[A-Z0-9-]{1,80}$/i.test(proof.number) ||
        !Number.isSafeInteger(proof.amount) || proof.amount <= 0) return reply("failed");
    const label = proof.kind === "invoice" ? "세금계산서" : "지출증빙용 현금영수증";
    const url = "https://brandyaction-edu.com/admin/orders?order=" + claim.id;
    const response = await post(bot + "/sendMessage", {
      chat_id: recipient, protect_content: true,
      text: ["증빙 발급 대기 · " + label, "주문번호 " + proof.number,
        "실입금액 " + proof.amount.toLocaleString("ko-KR") + "원"].join("\n"),
      reply_markup: { inline_keyboard: [[{ text: "주문 열기", url }]] },
    });
    const body = await response.json();
    if (response.ok && body?.ok === true && isRecipient(body.result?.chat) &&
        Number.isSafeInteger(body.result.message_id) && body.result.message_id > 0)
      return reply("sent", 200, { messageId: body.result.message_id });
    if (body?.ok === false && body.error_code === response.status) {
      if (response.status === 429) return reply("retry", 200, { delay: body.parameters?.retry_after });
      if ([400, 401, 403].includes(response.status)) return reply("failed");
    }
    return reply("unknown");
  } catch {
    // Neither the Telegram request URL nor any user data belongs in logs.
    return reply(phase);
  }
}
