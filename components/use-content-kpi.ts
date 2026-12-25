"use client";
import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "@/lib/api-client";
import { applyKpiChange, kstToday, seesKpi, type KpiBoard, type KpiChange, type KpiState } from "@/lib/youtube-process/kpi";
import { useSession } from "./session-provider";

const PATH = "/api/v1/content/kpi", CHANGED = "yp-kpi-changed";
// The demo has no database: one board in this tab, changed by the same rules as the server.
let demoBoard: KpiBoard | null = null;

/** The KPI board (기준 · 가설 · 직접 적은 숫자 · 영상별 숫자) with its one way to change it. Every screen that shows it stays in step. */
export function useKpiBoard(enabled = true) {
  const { accessToken, demo, profile } = useSession();
  const [board, setBoard] = useState<KpiBoard | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const me = profile?.id ?? "", admin = profile?.role === "admin", name = profile?.displayName ?? "구성원", allowed = enabled && seesKpi(profile);
  const load = useCallback(async () => {
    if (!allowed || (!demo && !accessToken)) return;
    try {
      if (demo) demoBoard ??= (await import("@/lib/youtube-process/kpi-demo")).kpiDemo(kstToday(Date.now()));
      setBoard(demo ? { ...demoBoard!, me: { id: me, admin } } : await apiRequest<KpiBoard>(PATH, { token: accessToken! }));
      setError("");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "KPI를 불러오지 못했어요."); }
  }, [allowed, accessToken, demo, me, admin]);
  useEffect(() => {
    void load();
    const again = () => void load();
    window.addEventListener(CHANGED, again); window.addEventListener("focus", again);
    return () => { window.removeEventListener(CHANGED, again); window.removeEventListener("focus", again); };
  }, [load]);
  /** The new state, or the reason it was refused (thrown). */
  const change = useCallback(async (next: KpiChange) => {
    setBusy(true);
    try {
      let result: { state: KpiState; warning?: string };
      if (demo && demoBoard) {
        result = { state: applyKpiChange(demoBoard.state, next, { id: me, name, admin }, demoBoard.videos, { iso: new Date().toISOString(), today: kstToday(Date.now()), id: crypto.randomUUID() }) };
        demoBoard = { ...demoBoard, state: result.state };
      } else result = await apiRequest(PATH, { token: accessToken!, method: "POST", body: JSON.stringify(next) });
      setBoard(current => current && { ...current, state: result.state });
      window.dispatchEvent(new Event(CHANGED));
      return result;
    } finally { setBusy(false); }
  }, [accessToken, demo, me, admin, name]);
  return { board, error, busy, load, change };
}
