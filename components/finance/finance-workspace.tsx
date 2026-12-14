"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { canAccessFinance, STAFF_FINANCE_MENUS } from "@/lib/finance/access";
import type { FinanceController } from "@/lib/finance/workspace.mjs";
import { useSession } from "../session-provider";
import { TossReadPanel } from "./toss-read-panel";
import { TossSyncPanel } from "./toss-sync-panel";
import { TaxInvoicePanel } from "./tax-invoice-panel";
import { VatReference, VatReferenceDemo } from "./vat-reference";
import { CompanyDocuments } from "./company-documents";
import { ProfitLoss } from "./profit-loss";
import { IncentiveCalculator } from "./incentive-calculator";
import { FinanceTilesLoading } from "./tiles-loading";
import "./finance.css";

/** A persistent, client-only adapter for the handoff's seven finance views. */
export function FinanceWorkspace() {
  const { profile, loading, demo, accessToken } = useSession();
  const token=useRef(accessToken);
  token.current=accessToken;
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const url = `${pathname}?${search.toString()}`;
  const currentUrl = useRef(url);
  currentUrl.current = url;
  const host = useRef<HTMLDivElement>(null);
  const controller = useRef<FinanceController | null>(null);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [fetching,setFetching]=useState(false);
  const validPage =
    /^\/finance\/(overview|sales|settlements|bank|cards|recurring|budget)$/.test(
      pathname,
    );
  const full = canAccessFinance(profile);
  // 카드지출·정기 결제 open to every active member, with only the staff actions (lib/finance/access).
  const staff = !full && profile?.isActive === true && STAFF_FINANCE_MENUS.includes(pathname);
  const allowed = full || staff;
  const actor = profile?.id;

  useEffect(() => {
    if (loading || !allowed || !validPage || !host.current) return;
    let cancelled = false;
    const abort=new AbortController();
    const node = host.current;
    setError("");setFetching(true);
    void Promise.all([import("@/lib/finance/workspace.mjs"),demo?Promise.resolve(undefined):import("@/lib/finance/client").then(({connectFinance})=>connectFinance(()=>token.current,abort.signal))])
      .then(([{ mountFinanceWorkspace },connection]) => {
        if (cancelled) return;
        controller.current = mountFinanceWorkspace(node, {
          ...connection,
          actorId:demo?undefined:actor,
          scope: full ? undefined : "staff",
          url: currentUrl.current,
          navigate: (next) => router.push(next, { scroll: false }),
          replaceUrl: (next) =>
            window.history.replaceState(window.history.state, "", next),
          onReset: () => setRevision((value) => value + 1),
        });
        setFetching(false);
      })
      .catch((reason) => {
        if (!cancelled){setError(reason instanceof Error?reason.message:"재무 화면을 불러오지 못했습니다.");setFetching(false);}
      });
    return () => {
      cancelled = true;
      abort.abort();
      controller.current?.destroy();
      controller.current = null;
      node.replaceChildren();
    };
  }, [allowed, full, loading, actor, revision, router, validPage, demo]);

  useEffect(() => {
    controller.current?.setUrl(url);
  }, [url]);

  const vatPage = pathname === "/finance/vat";
  const documentsPage = pathname === "/finance/documents";
  const pnlPage = pathname === "/finance/pnl";
  const incentivePage = pathname === "/finance/incentive";
  if (!validPage && !vatPage && !documentsPage && !pnlPage && !incentivePage) return null;
  if (loading) return <p role="status">재무 접근 권한을 확인하고 있습니다.</p>;
  // 인센티브 계산기 (2026-12-14) has its own viewer list instead of finance access; the app shell and the API both check it.
  if (incentivePage) return <IncentiveCalculator token={accessToken} demo={demo} />;
  if (!allowed)
    return (
      <section className="panel empty-state" role="status"><div>
        <h1>재무 권한이 있는 사람만 볼 수 있어요</h1>
        <p>카드지출과 정기 결제는 누구나 쓸 수 있어요.</p>
        <p><Link href="/finance/cards">카드지출로 가기</Link> · <Link href="/home">내 할 일로 돌아가기</Link></p>
      </div></section>
    );
  // 부가세 신고 참고 자료 is its own React page; the shared ledger app is not mounted for it.
  // 서류함 (2026-10-31) is its own React page too.
  if (documentsPage) return <CompanyDocuments token={accessToken} demo={demo} />;
  // 손익 현황 (2026-11-13) is its own React page as well: full finance access only; 연습용 shows an example ledger without calling the API.
  if (pnlPage) return <ProfitLoss token={accessToken} demo={demo} />;
  if (vatPage) return demo ? <VatReferenceDemo /> : <VatReference token={accessToken} />;
  return (
    <>
      {error ? (
        <div className="inline-alert" role="alert">
          {error}{" "}
          <button onClick={() => setRevision((value) => value + 1)}>
            다시 시도
          </button>
        </div>
      ) : null}
      {fetching?<FinanceTilesLoading label="재무 내역을 불러오고 있습니다…" />:null}
      <div
        ref={host}
        className="finance-workspace"
        aria-label={demo?"재무관리 모의 작업공간":"재무관리 작업공간"}
      />
      {!demo&&["/finance/overview","/finance/sales","/finance/settlements"].includes(pathname)?<TossSyncPanel key={`sync:${actor}`} token={accessToken} onRefresh={()=>setRevision(value=>value+1)}/>:null}
      {!demo&&(pathname==="/finance/sales"||pathname==="/finance/settlements")?<TaxInvoicePanel key={`tax:${actor}:${pathname}`} token={accessToken} mode={pathname==="/finance/sales"?"sales":"deposits"}/>:null}
      {!demo&&(pathname==="/finance/sales"||pathname==="/finance/settlements")?<TossReadPanel key={`${actor}:${pathname}`} token={accessToken} kind={pathname==="/finance/sales"?"transactions":"settlements"}/>:null}
    </>
  );
}
