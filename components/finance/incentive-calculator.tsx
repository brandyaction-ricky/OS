"use client";

import { useEffect, useMemo, useState } from "react";
import { apiRequest } from "@/lib/api-client";
import { overviewOf } from "@/lib/finance/domain.mjs";
import type { FinanceData } from "@/lib/finance/schema";
import { calculateIncentive, combineIncentive, EMPTY_INCENTIVE_CONFIG, incentiveConfigProblem, MAN, shiftMonth, TIER_LIMIT, type IncentiveBusiness, type IncentiveConfig, type IncentivePerson, type IncentiveResult } from "@/lib/finance/incentive";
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
/** 이번 달 (서울 기준). */
function thisMonth() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" }).slice(0, 7);
}
function manText(value: number) {
  if (!value) return "0원";
  const eok = Math.floor(value / (10_000 * MAN)), man = Math.floor((value % (10_000 * MAN)) / MAN), rest = value % MAN;
  return [eok ? `${eok.toLocaleString("ko-KR")}억` : "", man ? `${man.toLocaleString("ko-KR")}만` : "", rest ? rest.toLocaleString("ko-KR") : ""].filter(Boolean).join(" ") + "원";
}
const BUSINESS: Record<IncentiveBusiness, string> = { edu: "에듀", myin: "마이인" };

function MoneyInput({ label, hint, value, onChange }: { label: string; hint?: string; value: string; onChange: (value: string) => void }) {
  const amount = toNumber(value);
  return <label className="inc-money">
    <span className="inc-money-l">{label}</span>
    {hint ? <span className="inc-money-h">{hint}</span> : null}
    <span className="inc-money-row"><input aria-label={label} inputMode="numeric" autoComplete="off" placeholder="0" value={value ? Number(digits(value)).toLocaleString("ko-KR") : ""} onChange={event => onChange(digits(event.target.value))} /><b>원</b></span>
    {amount ? <span className="inc-money-read">= {manText(amount)}</span> : null}
  </label>;
}

/** 사업 하나의 계산 과정 (자세히 보기 안): 요약 세 칸 + 팀 몫까지 더한 사람별 표. */
function Breakdown({ label, n, result, team }: { label: string; n: number; result: IncentiveResult; team: string[] }) {
  const names = [...result.people.map(person => person.name), ...team.filter(name => !result.people.some(person => person.name === name))];
  const rows = names.map(name => {
    const person = result.people.find(row => row.name === name);
    const teamShare = team.includes(name) ? result.teamEach : 0;
    return { name, rate: person?.rate ?? null, personal: person?.amount ?? 0, team: teamShare, total: (person?.amount ?? 0) + teamShare };
  });
  const paid = rows.reduce((sum, row) => sum + row.total, 0);
  return <section className="inc-biz" aria-label={`${label} 계산`}>
    <header className="inc-biz-h"><h3>{label}</h3><span>N {won(n)}원</span></header>
    <dl className="inc-stats">
      <div><dt>인센티브 총액</dt><dd>{won(result.total)}원</dd><small>{manText(result.base)} 넘은 부분의 10%</small></div>
      <div><dt>팀 몫 20%</dt><dd>{won(result.team)}원</dd><small>{team.length}명 × {won(result.teamEach)}원</small></div>
      <div><dt>개인 몫 80%</dt><dd>{won(result.personal)}원</dd><small>정한 비율대로</small></div>
    </dl>
    <table className="fin-tbl inc-biz-tbl"><thead><tr><th>이름</th><th className="fin-r">개인 몫</th><th className="fin-r">팀 몫</th><th className="fin-r">받을 돈</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.name}><td>{row.name}</td>
        <td className="fin-r">{row.rate === null ? <span className="inc-dim">—</span> : <>{won(row.personal)}<span className="inc-rate">{row.rate}%</span></>}</td>
        <td className="fin-r">{row.team ? won(row.team) : <span className="inc-dim">—</span>}</td>
        <td className="fin-r"><b>{won(row.total)}원</b></td></tr>)}</tbody>
      <tfoot><tr><td>합계</td><td className="fin-r">{won(rows.reduce((sum, row) => sum + row.personal, 0))}</td><td className="fin-r">{won(result.teamEach * team.length)}</td><td className="fin-r"><b>{won(paid)}원</b></td></tr></tfoot></table>
    <p className="inc-names">지급 후 회사에 남는 돈 <b>{won(result.companyLeft)}원</b>{result.remainder ? ` · 원 단위로 나누고 남은 ${won(result.remainder)}원 포함` : ""}</p>
  </section>;
}

export function IncentiveCalculator({ token, demo }: { token: string | null; demo: boolean }) {
  const [loaded, setLoaded] = useState<Loaded | null>(demo ? DEMO : null);
  const [error, setError] = useState("");
  // 지급 월 기준 (대표 결정 2026-12-17): 두 사업 모두 끝난 다음 달 말일 급여에 넣는다.
  // 그래서 고른 달의 급여 = 마이인 지난달 매출 + 지난달에 끝난 에듀 기수.
  const [payMonth, setPayMonth] = useState(thisMonth);
  const month = /^\d{4}-\d{2}$/.test(payMonth) ? shiftMonth(payMonth, -1) : "";
  const unfinished = month !== "" && month >= thisMonth();
  const [myinN, setMyinN] = useState("");
  const [eduN, setEduN] = useState("");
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
    if (demo) return;
    const controller = new AbortController();
    // 재무 개요·손익 현황과 같은 원장, 같은 순매출 계산(overviewOf).
    import("@/lib/finance/client").then(({ loadLedger }) => loadLedger(() => token, controller.signal)).then(setLedger)
      .catch(reason => { if (!controller.signal.aborted) setLedgerError(reason instanceof Error ? reason.message : "매출을 불러오지 못했어요."); });
    return () => controller.abort();
  }, [demo, token]);
  // 마이인 N = 그달 매출 그대로 (대표 결정 2026-12-14: 비용은 빼지 않고, 부가세는 따로 계산한다).
  const sales = useMemo(() => ledger && /^\d{4}-\d{2}$/.test(month) ? Math.max(0, Math.floor((overviewOf(ledger, month, "myin") as { netRevenue: number }).netRevenue)) : null, [ledger, month]);
  useEffect(() => { if (sales !== null) setMyinN(String(sales)); }, [sales]);
  const config = loaded?.config ?? EMPTY_INCENTIVE_CONFIG;
  const inputs = { edu: eduN, myin: myinN };
  const results = Object.fromEntries((["edu", "myin"] as const).map(key => [key, inputs[key] ? calculateIncentive(toNumber(inputs[key]), config[key], config.team.length) : null])) as Record<IncentiveBusiness, IncentiveResult | null>;
  const rows = combineIncentive(results, config.team);
  const sum = { edu: 0, myin: 0, total: 0 };
  for (const row of rows) { sum.edu += row.edu; sum.myin += row.myin; sum.total += row.total; }
  const problems = (["myin", "edu"] as const).flatMap(key => !inputs[key] ? []
    : toNumber(inputs[key]) > TIER_LIMIT ? [`${BUSINESS[key]} N이 1억 5,000만원을 넘어요. 아직 정한 규칙이 없으니 대표에게 물어보세요.`]
    : !config[key].length ? [`${BUSINESS[key]} 개인 몫 받는 사람과 비율이 없어요. 맨 아래 「받는 사람·비율 설정」에서 넣어 주세요.`] : []);
  if (!config.team.length) problems.push("팀 몫 받는 사람이 없어요. 맨 아래 설정에서 넣어 주세요.");

  const header = <div className="fin-ph"><div className="fin-ph-t"><h1>인센티브 계산기</h1>
    <p className="fin-ph-s">급여 달을 고르면 지난달 마이인 매출을 불러오고, 지난달에 끝난 에듀 기수의 순수익을 넣으면 그 급여에 넣을 사람별 금액이 바로 나와요. 재무 권한이 있는 사람만 볼 수 있어요.</p></div></div>;
  if (error) return <section className="finance-workspace finance-react" aria-label="인센티브 계산기">{header}<p className="fin-callout fin-warn" role="alert">{error}</p></section>;
  if (!loaded) return <section className="finance-workspace finance-react" aria-label="인센티브 계산기">{header}<p role="status">불러오는 중이에요…</p></section>;

  const copy = () => {
    const lines = [
      `[${payMonth} 급여 직원 인센티브] 마이인 N(${month} 매출) ${won(toNumber(myinN))}원 · 에듀 N(${month}에 끝난 기수) ${eduN ? `${won(toNumber(eduN))}원` : "없음"}`,
      ...rows.map(row => `${row.name}: ${won(row.total)}원 (에듀 ${won(row.edu)} + 마이인 ${won(row.myin)})`),
      `합계 ${won(sum.total)}원 (세금 떼기 전)`,
    ];
    void navigator.clipboard.writeText(lines.join("\n")).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); });
  };

  return <section className="finance-workspace finance-react inc-page" aria-label="인센티브 계산기">
    {header}

    <div className="fin-card inc-step">
      <h2><span className="inc-num">1</span>몇 월 급여에 넣을 돈인가요?</h2>
      <input className="inc-month" aria-label="급여 달" type="month" value={payMonth} max={shiftMonth(thisMonth(), 1)} onChange={event => setPayMonth(event.target.value)} />
      <p className="inc-say">두 사업 모두 끝난 다음 달 말일 급여에 넣어요. 그래서 {month || "지난달"} 마이인 매출과 {month || "지난달"}에 끝난 에듀 기수를 계산해요.</p>
    </div>

    <div className="fin-card inc-step">
      <h2><span className="inc-num">2</span>{month || "지난달"} 금액을 확인해요</h2>
      {demo ? <p className="inc-say">연습용 화면이라 매출을 불러오지 않아요. 아래에 직접 넣어 보세요.</p>
        : ledgerError ? <p className="fin-callout fin-warn" role="alert">{ledgerError} 아래에 직접 넣어도 돼요.</p>
        : sales === null ? <p className="inc-say" role="status">마이인 매출을 불러오는 중이에요…</p>
        : <p className="inc-sales">{month} 마이인 매출 <b>{won(sales)}원</b> (환불 뺀 결제 + 외부 매출, 재무 개요의 순매출과 같음)을 불러왔어요.</p>}
      {unfinished && !demo ? <p className="fin-callout fin-warn">{month}은 아직 끝나지 않은 달이라 오늘까지의 매출이에요. 다음 달 15일 마감 뒤 다시 확인해 주세요.</p> : null}
      <MoneyInput label={`마이인 N — ${month || "지난달"} 매출 (고칠 수 있어요)`} value={myinN} onChange={setMyinN} />
      <MoneyInput label={`에듀 N — ${month || "지난달"}에 끝난 기수의 브랜디액션 순수익`} hint="에듀 정산표의 「브랜디액션 순수익」을 그대로 넣어요. 그달에 끝난 기수가 없으면 비워 두세요." value={eduN} onChange={setEduN} />
    </div>

    <div className="fin-card inc-step" aria-live="polite">
      <h2><span className="inc-num">3</span>{payMonth} 급여에 넣을 사람별 금액</h2>
      {problems.map(text => <p key={text} className="fin-callout fin-warn">{text}</p>)}
      {!rows.length ? <p className="inc-say">위에 N이 들어가면 여기에 사람별 금액이 나와요.</p> : <>
        <table className="fin-tbl inc-pay"><thead><tr><th>이름</th><th className="fin-r">에듀</th><th className="fin-r">마이인</th><th className="fin-r">받을 돈</th></tr></thead>
          <tbody>{rows.map(row => <tr key={row.name}><td>{row.name}</td><td className="fin-r">{won(row.edu)}</td><td className="fin-r">{won(row.myin)}</td><td className="fin-r"><b>{won(row.total)}원</b></td></tr>)}</tbody>
          <tfoot><tr><td>합계</td><td className="fin-r">{won(sum.edu)}</td><td className="fin-r">{won(sum.myin)}</td><td className="fin-r"><b>{won(sum.total)}원</b></td></tr></tfoot></table>
        <p className="fin-note">세금 떼기 전 금액이에요 · 에듀·마이인 각각 개인 몫과 팀 몫을 더했어요 · 원 단위 아래는 버렸어요 · 팀 몫 인원은 지급하는 날 기준으로 맞춰 주세요</p>
        <button type="button" className="secondary-button" onClick={copy}>{copied ? "복사했어요" : "결과 복사하기"}</button>
        <details className="inc-detail"><summary>에듀·마이인 계산 자세히 보기</summary>
          <div className="inc-biz-list">{(["myin", "edu"] as const).map(key => results[key] ? <Breakdown key={key} label={BUSINESS[key]} n={toNumber(inputs[key])} result={results[key]} team={config.team} /> : null)}</div>
        </details>
      </>}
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
      return <fieldset key={key} className="inc-people"><legend>{BUSINESS[key]} 개인 몫 (합계 {sum}%)</legend>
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
