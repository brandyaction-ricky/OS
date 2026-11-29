import { createHash } from "node:crypto";
import { ApiError } from "@/lib/http";
import { createServiceSupabase } from "@/lib/supabase/server";

// 마이인 하루 매출 원장 (2026-11-29 요청): the morning cron pulls each of the last 7 KST days from MYIN's server ledger
// (counts and won only, no customer fields) into one "revenue" record per day, so a bot reads 결제·환불·순액 and the month so far
// with one list_records call. Re-reading 7 days keeps late refunds and the Toss check current.
const DAYS = 7;
const uuid = (parts: unknown[]) => { const hex = createHash("sha256").update(JSON.stringify(parts)).digest("hex"); return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`; };
export const ledgerRecordId = (date: string) => uuid(["myin-ledger", date]);

/** The KST days before today, newest first. */
export function ledgerDays(at: Date, count = DAYS) {
  const today = at.toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" });
  return Array.from({ length: count }, (_, i) => { const d = new Date(`${today}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - i - 1); return d.toISOString().slice(0, 10); });
}

type Ledger = { date: string; net_amount: number } & Record<string, unknown>;
async function readLedger(base: string, secret: string, day: string): Promise<{ ok: true; data: Ledger } | { ok: false; missing: boolean; error: string }> {
  try {
    const response = await fetch(`${base}/api/integrations/brandy-os/ledger?${new URLSearchParams({ day })}`, { headers: { authorization: `Bearer ${secret}` }, cache: "no-store", signal: AbortSignal.timeout(15_000) });
    const json = await response.json().catch(() => null) as { data?: Ledger; message?: string } | null;
    if (response.ok && json?.data?.date === day && typeof json.data.net_amount === "number") return { ok: true, data: json.data };
    return { ok: false, missing: response.status === 404, error: json?.message ?? `HTTP ${response.status}` };
  } catch { return { ok: false, missing: false, error: "MYIN_UNREACHABLE" }; }
}

export async function logMyinLedger(at = new Date()) {
  const base = process.env.MYIN_API_BASE?.trim().replace(/\/+$/, ""), secret = process.env.MYIN_OS_ARTICLE_SECRET?.trim();
  if (!base || !secret) throw new ApiError(503, "MYIN_NOT_CONFIGURED", "마이인 연결 설정이 아직 없어요.");
  const db = createServiceSupabase();
  const { data: admin } = await db.from("os_profiles").select("id").eq("is_active", true).eq("role", "admin").order("id").limit(1).maybeSingle();
  if (!admin) throw new ApiError(503, "LEDGER_OWNER_MISSING", "매출 기록을 만들 관리자를 찾지 못했습니다.");
  const counts = { saved: 0, blocked: 0, skipped: 0 };
  for (const day of ledgerDays(at)) {
    const read = await readLedger(base, secret, day);
    // MYIN not deployed yet: write nothing rather than a week of blocked rows.
    if (!read.ok && read.missing) { counts.skipped++; continue; }
    const id = ledgerRecordId(day), row = { id, record_type: "revenue", title: `마이인 ${day} 매출`, brand: "마이인", team: "경영", currency: "KRW", metric_unit: "원",
      owner_id: admin.id, created_by: admin.id, updated_by: admin.id, starts_at: `${day}T00:00:00+09:00` };
    if (read.ok) {
      const { error } = await db.from("os_records").upsert({ ...row, description: "마이인 서버 원장 하루 요약", status: "done", amount: read.data.net_amount, metadata: { ...read.data, kind: "myin_daily_ledger" } }, { onConflict: "id" });
      if (error) throw new ApiError(500, "LEDGER_SAVE_FAILED", "마이인 매출 기록을 저장하지 못했습니다.");
      counts.saved++;
    } else {
      // A failed day never overwrites a good one: a bot shows 미집계 only where nothing was read.
      const { data: kept } = await db.from("os_records").select("status").eq("id", id).maybeSingle();
      if (kept?.status === "done") { counts.skipped++; continue; }
      await db.from("os_records").upsert({ ...row, description: "마이인 서버 원장을 읽지 못했어요 (미집계)", status: "blocked", amount: null, metadata: { kind: "myin_daily_ledger", date: day, source: "myin_server_ledger", error: read.error } }, { onConflict: "id" });
      counts.blocked++;
    }
  }
  return counts;
}
