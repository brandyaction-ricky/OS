// 직원 인센티브 계산기 (2026-12-14 대표 결정). The tier table and the 20/80 split are the common rule for 에듀 and 마이인;
// who is paid and at what rate live only in os_incentive_settings (never in code), readable by the listed viewers.

export type IncentiveBusiness = "edu" | "myin";
export interface IncentivePerson { name: string; rate: number }
export interface IncentiveConfig {
  edu: IncentivePerson[];
  myin: IncentivePerson[];
  /** 팀 몫 받는 사람 (에듀·마이인 같은 명단). */
  team: string[];
}
export interface IncentiveResult {
  /** 회사 확보 기준액 (원). */
  base: number;
  /** 직원 인센티브 총액 (원). */
  total: number;
  team: number;
  teamEach: number;
  personal: number;
  people: { name: string; rate: number; amount: number }[];
  companyLeft: number;
  /** 원 단위로 나누고 남은 돈 (회사에 남김). */
  remainder: number;
}

export const MAN = 10_000;
export const TIER_LIMIT = 15_000 * MAN;
/** 회사 확보 기준액 시작점 (대표 결정 2026-12-17: 5,000만원 → 3,000만원). */
export const BASE = 3_000 * MAN;
/** "YYYY-MM" moved by whole months. */
export function shiftMonth(month: string, delta: number): string {
  const [year, m] = month.split("-").map(Number);
  const index = year * 12 + (m - 1) + delta;
  return `${Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, "0")}`;
}
export const EMPTY_INCENTIVE_CONFIG: IncentiveConfig = { edu: [], myin: [], team: [] };

/** 공통 구간표. N above 1억 5,000만원 is undecided, so it returns null instead of guessing. */
export function incentiveTotal(n: number): { base: number; total: number } | null {
  if (!Number.isFinite(n) || n < 0) return null;
  if (n <= BASE) return { base: BASE, total: 0 };
  if (n <= 10_000 * MAN) return { base: BASE, total: (n - BASE) * 0.1 };
  if (n <= TIER_LIMIT) {
    const base = BASE + (n - 10_000 * MAN) * 0.6;
    return { base, total: (n - base) * 0.1 };
  }
  return null;
}

/** Amounts are whole 원, rounded down per person; what rounding leaves stays with the company. */
export function calculateIncentive(n: number, people: IncentivePerson[], teamSize: number): IncentiveResult | null {
  const tier = incentiveTotal(n);
  if (!tier) return null;
  const total = Math.floor(tier.total);
  const team = Math.floor(total * 0.2);
  const personal = total - team;
  const teamEach = teamSize > 0 ? Math.floor(team / teamSize) : 0;
  const rows = people.map(person => ({ ...person, amount: Math.floor(personal * person.rate / 100) }));
  const paid = teamEach * teamSize + rows.reduce((sum, row) => sum + row.amount, 0);
  return { base: tier.base, total, team, teamEach, personal, people: rows, companyLeft: n - paid, remainder: total - paid };
}

export interface IncentivePayRow { name: string; edu: number; myin: number; total: number }

/** 한 달에 사람별로 받을 돈: 사업마다 개인 몫 + 팀 몫 1인분을 더한다. A business without a result (no N this month) adds nothing. */
export function combineIncentive(results: Partial<Record<IncentiveBusiness, IncentiveResult | null>>, team: string[]): IncentivePayRow[] {
  const rows = new Map<string, IncentivePayRow>();
  const add = (name: string, key: IncentiveBusiness, amount: number) => {
    const row = rows.get(name) ?? { name, edu: 0, myin: 0, total: 0 };
    row[key] += amount;
    row.total += amount;
    rows.set(name, row);
  };
  for (const key of ["edu", "myin"] as const) {
    const result = results[key];
    if (!result) continue;
    for (const person of result.people) add(person.name, key, person.amount);
    for (const name of team) add(name, key, result.teamEach);
  }
  return [...rows.values()];
}

/** Returns a Korean message for the first problem, or "" when the setting can be saved. */
export function incentiveConfigProblem(config: IncentiveConfig): string {
  for (const [key, label] of [["edu", "에듀"], ["myin", "마이인"]] as const) {
    const people = config[key];
    if (people.some(person => !person.name.trim())) return `${label} 개인 몫에 이름이 빈 줄이 있어요.`;
    if (people.some(person => !Number.isFinite(person.rate) || person.rate <= 0 || person.rate > 100)) return `${label} 비율은 0보다 크고 100 이하로 넣어 주세요.`;
    const sum = Math.round(people.reduce((total, person) => total + person.rate, 0) * 100) / 100;
    if (people.length && sum !== 100) return `${label} 개인 몫 비율을 더하면 ${sum}%예요. 100%가 되게 맞춰 주세요.`;
  }
  if (config.team.some(name => !name.trim())) return "팀 몫 명단에 이름이 빈 줄이 있어요.";
  return "";
}
