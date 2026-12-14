"use client";

import { useEffect, useMemo, useState } from "react";
import { apiRequest } from "@/lib/api-client";
import { overviewOf } from "@/lib/finance/domain.mjs";
import type { FinanceData } from "@/lib/finance/schema";
import { calculateIncentive, EMPTY_INCENTIVE_CONFIG, incentiveConfigProblem, MAN, TIER_LIMIT, type IncentiveBusiness, type IncentiveConfig, type IncentivePerson } from "@/lib/finance/incentive";
import "./incentive.css";

type Loaded = { config: IncentiveConfig; version: number; updatedAt: string };
// 연습용 화면: made-up people, so the screen can be tried without the real list.
const DEMO: Loaded = { version: 1, updatedAt: "2026-12-14T00:00:00.000Z", config: {
  edu: [{ name: "직원 가", rate: 40 }, { name: "직원 나", rate: 30 }, { name: "직원 다", rate: 30 }],
  myin: [{ name: "직원 가", rate: 25 }, { name: "직원 나", rate: 25 }, { name: "직원 다", rate: 25 }, { name: "직원 라", rate: 25 }],
  team: ["직원 가", "직원 나", "직원 다", "직원 라", "직원 마"],
} };
const won = (value: number) => Math.round(value).toLocaleString("ko-KR");
const digits = (value: string) => value.replace(/[^\d]/g, "").slice(0, 13);
const toNumber = (value: string) => Number(digits(value) || 0);
/** 지난달 (서울 기준) — 정산은 다음 달에 하므로 기본값. */
function lastMonth() {
  const [year, month] = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" }).split("-").map(Number);
  return month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, "0")}`;
}
function manText(value: number) {
  if (!value) return "0원";
  const eok = Math.floor(value / (10_000 * MAN)), man = Math.floor((value % (10_000 * MAN)) / MAN), rest = value % MAN;
  return [eok ? `${eok.toLocaleString("ko-KR")}억` : "", man ? `${man.toLocaleString("ko-KR")}만` : "", rest ? rest.toLocaleString("ko-KR") : ""].filter(Boolean).join(" ") + "원";
}
const BUSINESS: Record<IncentiveBusiness, { label: string; unit: string }> = {
  edu: { label: "에듀", unit: "한 기수" },
  myin: { label: "마이인", unit: "한 달" },
};

function MoneyInput({ label, hint, value, onChange }: { label: string; hint?: string; value: string; onChange: (value: string) => void }) {
  const amount = toNumber(value);
  return <label className="inc-money">
    <span className="inc-money-l">{label}</span>
    {hint ? <span className="inc-money-h">{hint}</span> : null}
    <span className="inc-money-row"><input aria-label={label} inputMode="numeric" autoComplete="off" placeholder="0" value={value ? Number(digits(value)).toLocaleString("ko-KR") : ""} onChange={event => onChange(digits(event.target.value))} /><b>원</b></span>
    {amount ? <span className="inc-money-read">= {manText(amount)}</span> : null}
  </label>;
}

export function IncentiveCalculator({ token, demo }: { token: string | null; demo: boolean }) {
  const [loaded, setLoaded] = useState<Loaded | null>(demo ? DEMO : null);
  const [error, setError] = useState("");
  const [business, setBusiness] = useState<IncentiveBusiness>("myin");
  const [n, setN] = useState("");
  // 마이인 N = 그달 매출 그대로 (대표 결정 2026-12-14: 비용은 5,000만원 기준액에 들어 있고, 부가세는 따로 계산한다).
  const [month, setMonth] = useState(lastMonth);
  const [ledger, setLedger] = useState<FinanceData | null>(null);
  const [ledgerError, setLedgerError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (demo) return;
    const controller = new AbortController();
    apiRequest<Loaded>("/api/v1/finance/incentive", { token, signal: controller.signal }).then(setLoaded)
      .catch(reason => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "불러오지 못했어요."); });
    return () => controller.abort();
  }, [token, demo]);

  useEffect(() => {
    if (demo || business !== "myin" || ledger) return;
    const controller = new AbortController();
    // 재무 개요·손익 현황과 같은 원장, 같은 순매출 계산(overviewOf).
    import("@/lib/finance/client").then(({ loadLedger }) => loadLedger(() => token, controller.signal)).then(setLedger)
      .catch(reason => { if (!controller.signal.aborted) setLedgerError(reason instanceof Error ? reason.message : "매출을 불러오지 못했어요."); });
    return () => controller.abort();
  }, [demo, business, ledger, token]);
  const sales = useMemo(() => ledger && /^\d{4}-\d{2}$/.test(month) ? (overviewOf(ledger, month, "myin") as { netRevenue: number }).netRevenue : null, [ledger, month]);
  const salesN = sales === null ? null : Math.max(0, Math.floor(sales));
  useEffect(() => { if (business === "myin" && salesN !== null) setN(String(salesN)); }, [business, salesN]);
  const config = loaded?.config ?? EMPTY_INCENTIVE_CONFIG;
  const people = config[business];
  const amount = toNumber(n);
  const result = n ? calculateIncentive(amount, people, config.team.length) : null;

  const header = <div className="fin-ph"><div className="fin-ph-t"><h1>인센티브 계산기</h1>
    <p className="fin-ph-s">마이인은 그달 매출을 불러오고, 에듀는 이익 하나만 넣으면 사람별 인센티브가 바로 나와요. 재무 권한이 있는 사람만 볼 수 있어요.</p></div></div>;
  if (error) return <section className="finance-workspace finance-react" aria-label="인센티브 계산기">{header}<p className="fin-callout fin-warn" role="alert">{error}</p></section>;
  if (!loaded) return <section className="finance-workspace finance-react" aria-label="인센티브 계산기">{header}<p role="status">불러오는 중이에요…</p></section>;

  const copy = () => {
    if (!result) return;
    const lines = [
      `[${BUSINESS[business].label} 인센티브] ${business === "myin" ? `${month} 매출 N` : "이번 기수 이익(N)"} ${won(amount)}원`,
      `직원 인센티브 총액 ${won(result.total)}원`,
      `팀 몫 ${won(result.team)}원 → ${config.team.length}명에게 1명당 ${won(result.teamEach)}원 (${config.team.join(", ")})`,
      ...result.people.map(row => `${row.name} ${row.rate}% → ${won(row.amount)}원`),
      `회사에 남는 돈 ${won(result.companyLeft)}원`,
    ];
    void navigator.clipboard.writeText(lines.join("\n")).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); });
  };

  return <section className="finance-workspace finance-react inc-page" aria-label="인센티브 계산기">
    {header}

    <div className="fin-card inc-step">
      <h2><span className="inc-num">1</span>어느 사업을 계산하나요?</h2>
      <div className="inc-choice" role="radiogroup" aria-label="사업">
        {(Object.keys(BUSINESS) as IncentiveBusiness[]).map(key => <button key={key} type="button" role="radio" aria-checked={business === key} onClick={() => { setBusiness(key); setN(""); }}>
          <b>{BUSINESS[key].label}</b><span>{BUSINESS[key].unit}마다 계산</span>
        </button>)}
      </div>
    </div>

    <div className="fin-card inc-step">
      <h2><span className="inc-num">2</span>{business === "myin" ? "그달 매출을 불러와요" : "이번 기수의 이익(N)을 넣어 주세요"}</h2>
      {business === "edu"
        ? <p className="inc-say">에듀 정산표에서 <b>브액 배분이익</b>을 그대로 넣어요. 매출은 부가세를 뺀 금액(결제액 ÷ 1.1)으로 계산한 값이어야 해요.</p>
        : <>
          <label className="inc-money"><span className="inc-money-l">몇 월 것을 계산하나요?</span>
            <input className="inc-month" type="month" value={month} max={lastMonth()} onChange={event => setMonth(event.target.value)} /></label>
          {demo ? <p className="inc-say">연습용 화면이라 매출을 불러오지 않아요. 아래에 직접 넣어 보세요.</p>
            : ledgerError ? <p className="fin-callout fin-warn" role="alert">{ledgerError} 아래에 직접 넣어도 돼요.</p>
            : sales === null ? <p className="inc-say" role="status">그달 매출을 불러오는 중이에요…</p>
            : <p className="inc-sales">그달 마이인 매출 <b>{won(sales)}원</b> (환불 뺀 결제 + 외부 매출, 재무 개요의 순매출과 같음). 이 금액이 아래 N으로 들어가요.</p>}
        </>}
      <MoneyInput label={business === "myin" ? "N — 그달 매출 (고칠 수 있어요)" : "이익(N)"} value={n} onChange={setN} />
    </div>

    <div className="fin-card inc-step" aria-live="polite">
      <h2><span className="inc-num">3</span>결과</h2>
      {!n ? <p className="inc-say">위에 N이 들어가면 여기에 금액이 나와요.</p>
        : amount > TIER_LIMIT ? <p className="fin-callout fin-warn"><b>1억 5,000만원이 넘으면 아직 정한 규칙이 없어요.</b> 대표에게 물어보세요.</p>
        : !people.length ? <p className="fin-callout fin-warn">아직 {BUSINESS[business].label} 개인 몫 받는 사람과 비율이 없어요. 맨 아래 「받는 사람·비율 설정」에서 넣어 주세요.</p>
        : result ? <>
          {result.total === 0 ? <p className="fin-callout fin-info">이익이 5,000만원 이하라서 이번 인센티브는 <b>0원</b>이에요.</p> : null}
          <div className="inc-total"><span>직원 인센티브 총액</span><b>{won(result.total)}원</b><small>회사 확보 기준액 {won(result.base)}원을 넘은 부분의 10%</small></div>
          <div className="inc-split">
            <div className="inc-box"><h3>팀 몫 (총액의 20%) · {won(result.team)}원</h3>
              {config.team.length ? <><p className="inc-each">{config.team.length}명에게 <b>1명당 {won(result.teamEach)}원</b></p><p className="inc-names">{config.team.join(" · ")}</p></>
                : <p className="inc-warn">팀 몫 받는 사람이 없어요. 아래 설정에서 넣어 주세요.</p>}
            </div>
            <div className="inc-box"><h3>개인 몫 (총액의 80%) · {won(result.personal)}원</h3>
              <table className="fin-tbl inc-tbl"><thead><tr><th>이름</th><th className="fin-r">비율</th><th className="fin-r">받는 돈</th></tr></thead>
                <tbody>{result.people.map(row => <tr key={row.name}><td>{row.name}</td><td className="fin-r">{row.rate}%</td><td className="fin-r"><b>{won(row.amount)}원</b></td></tr>)}</tbody></table>
            </div>
          </div>
          <div className="inc-left"><span>지급 후 회사에 남는 돈</span><b>{won(result.companyLeft)}원</b></div>
          <p className="fin-note">세금 떼기 전 금액이에요 · 원 단위 아래는 버렸어요{result.remainder ? ` · 나누고 남은 ${won(result.remainder)}원은 회사에 남겨요` : ""} · 팀 몫 인원은 지급하는 날 기준으로 맞춰 주세요</p>
          <button type="button" className="secondary-button" onClick={copy}>{copied ? "복사했어요" : "결과 복사하기"}</button>
        </> : null}
    </div>

    {demo ? <p className="fin-callout fin-info">연습용 화면이에요. 사람 이름과 비율은 예시예요.</p> : <Settings key={loaded.version} loaded={loaded} token={token} onSaved={next => setLoaded(next)} />}
  </section>;
}

function Settings({ loaded, token, onSaved }: { loaded: Loaded; token: string | null; onSaved: (next: Loaded) => void }) {
  const [draft, setDraft] = useState<IncentiveConfig>(loaded.config);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const next: IncentiveConfig = { edu: draft.edu.map(person => ({ ...person, name: person.name.trim() })), myin: draft.myin.map(person => ({ ...person, name: person.name.trim() })), team: draft.team.map(name => name.trim()) };
  const setTeam = (team: string[]) => setDraft(value => ({ ...value, team }));
  const problem = incentiveConfigProblem(next);
  const setPeople = (key: IncentiveBusiness, people: IncentivePerson[]) => setDraft(value => ({ ...value, [key]: people }));
  const save = async () => {
    setBusy(true); setMessage("");
    try {
      const saved = await apiRequest<{ version: number; updatedAt: string }>("/api/v1/finance/incentive", { token, method: "PUT", body: JSON.stringify({ config: next, expectedVersion: loaded.version }) });
      onSaved({ config: next, ...saved });
    } catch (reason) { setMessage(reason instanceof Error ? reason.message : "저장하지 못했어요."); }
    finally { setBusy(false); }
  };
  return <details className="fin-card inc-settings">
    <summary>받는 사람·비율 설정 <small>(바뀔 때만 열어요)</small></summary>
    {(Object.keys(BUSINESS) as IncentiveBusiness[]).map(key => {
      const people = draft[key];
      const sum = Math.round(people.reduce((total, person) => total + (Number(person.rate) || 0), 0) * 100) / 100;
      return <fieldset key={key} className="inc-people"><legend>{BUSINESS[key].label} 개인 몫 (합계 {sum}%)</legend>
        {people.map((person, index) => <div key={index} className="inc-person">
          <input aria-label="이름" placeholder="이름" value={person.name} onChange={event => setPeople(key, people.map((row, at) => at === index ? { ...row, name: event.target.value } : row))} />
          <input aria-label="비율" inputMode="decimal" value={Number.isFinite(person.rate) ? String(person.rate) : ""} onChange={event => setPeople(key, people.map((row, at) => at === index ? { ...row, rate: Number(event.target.value.replace(/[^\d.]/g, "")) } : row))} /><span>%</span>
          <button type="button" className="secondary-button compact" onClick={() => setPeople(key, people.filter((_, at) => at !== index))}>빼기</button>
        </div>)}
        <button type="button" className="secondary-button compact" onClick={() => setPeople(key, [...people, { name: "", rate: 0 }])}>사람 더하기</button>
      </fieldset>;
    })}
    <fieldset className="inc-people"><legend>팀 몫 받는 사람 (에듀·마이인 같음, {draft.team.length}명)</legend>
      {draft.team.map((name, index) => <div key={index} className="inc-person">
        <input aria-label="이름" placeholder="이름" value={name} onChange={event => setTeam(draft.team.map((row, at) => at === index ? event.target.value : row))} />
        <button type="button" className="secondary-button compact" onClick={() => setTeam(draft.team.filter((_, at) => at !== index))}>빼기</button>
      </div>)}
      <button type="button" className="secondary-button compact" onClick={() => setTeam([...draft.team, ""])}>사람 더하기</button>
    </fieldset>
    {problem ? <p className="inc-warn" role="status">{problem}</p> : null}
    {message ? <p className="fin-callout fin-warn" role="alert">{message}</p> : null}
    <button type="button" className="primary-button" disabled={busy || Boolean(problem)} onClick={() => void save()}>{busy ? "저장하는 중…" : "저장"}</button>
    <p className="fin-note">마지막 저장 {new Date(loaded.updatedAt).toLocaleString("ko-KR")} · 저장한 내용은 재무 권한이 있는 사람만 봐요</p>
  </details>;
}
