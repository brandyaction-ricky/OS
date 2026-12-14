// PD 체크표 (PD 개발요청 2026-12-01): the eleven lines a PD reads a 원고 by, opening to ending. Every line is a rule already in the
// 원고 구조 · 검수 정본; the screen only lists them.
export interface PdLine { n: number; at: string; check: string; fail: string; basis: string; kind: string }
export const PD_LINES: PdLine[] = [
  { n: 1, at: "0~5초", check: "첫 문장이 썸네일 문구와 같은 말의 시청자 장면인가", fail: "통계·사회 현상·외부 인물·개념 정의·배경 설명·잡담·화자 고백으로 시작", basis: "구조 §3 ①", kind: "반려" },
  { n: 2, at: "~30초", check: "장면 → 공감 → 얻을 것 약속이 30초(270자) 안에 있는가", fail: "예고 5초 초과, 도입에 비유, 가상 인물 소개", basis: "구조 §3", kind: "반려" },
  { n: 3, at: "~1분", check: "흔한 생각 깨기 또는 첫 답이 1분(545자) 안에 있는가", fail: "앞에서 개수 예고", basis: "구조 §3 ④ · §2-4", kind: "반려" },
  { n: 4, at: "본론 뼈대", check: "성질·형식에 맞는 뼈대인가", fail: "키풀링 10분 기준 마디 4~6개 / 방법형 = 절차형, 단계 하나 = 마디 하나(시험 6편) / 풀링 강의형 = 번호 마디 6~9개(시험 6편)", basis: "구조 §1 · §12 · 풀링형 §8", kind: "반려" },
  { n: 5, at: "마디마다", check: "결론 한 줄 → 장면 → 실물 예시 → 정의 → 반론 → 당장 할 일 → 다음 질문", fail: "이론·실습만 떼어 낸 마디", basis: "구조 §4", kind: "반려" },
  { n: 6, at: "3~4분마다", check: "시청자 반론을 시청자 말로 받는가", fail: "\"○○? 맞아요. 근데…\" 꼴 3회 이상", basis: "구조 §6", kind: "반려" },
  { n: 7, at: "본론 중간", check: "적어 볼 숙제 1개", fail: "없음", basis: "구조 §7 · 검수 관문 4", kind: "반려" },
  { n: 8, at: "본론 중간", check: "돌려 볼 장면 1개(체크표·비교표·질문 목록)", fail: "없음", basis: "구조 §7", kind: "확인(기록)" },
  { n: 9, at: "뒤쪽 20%", check: "새 강 주장 1개 이상", fail: "총정리만 있음", basis: "검수 관문 3", kind: "반려" },
  { n: 10, at: "진단", check: "역할에 맞는가", fail: "전환형: 반전 자리 1회 + CTA 뒤 짧은 콘텐츠 복귀 / 유입형: 마지막 마디 뒤 · 마무리 앞 한 줄(15초 이내, 고정 댓글만 · 설명 없음) / 풀링 관점형: 0회 · 강의형: 마무리 앞 한 줄 15초 / 공통: 가격 언급, 최종 화면 진단 링크", basis: "구조 §9", kind: "반려" },
  { n: 11, at: "마무리 35초", check: "총정리 → 반전 → 이어서 볼 영상", fail: "끝 인사·구독 부탁·\"마지막으로\"로 닫힘", basis: "구조 §9 · 검수 관문 4", kind: "반려" },
];
/** 최신정보형 (최신정보형 정본 v0.1, 대표 2026-12-14): the same eleven places, read by its own rules — it opens on a clip, not a 시청자 장면,
 *  has 대목 of five lines instead of 마디, and no 숙제. The numbers stay 1–11 so a check saves the same way. */
export const PD_NEWS_LINES: PdLine[] = [
  { n: 1, at: "도입", check: "클립으로 열고, 클립 뒤 첫 말이 「방금 이 말을 한 사람이 누구인가」인가", fail: "인사·자기소개·배경 설명으로 시작", basis: "최신정보형 §4", kind: "반려" },
  { n: 2, at: "~1분", check: "답을 첫 1분 안에 한 번 주는가", fail: "1분 안에 답이 없음", basis: "최신정보형 §4 · 관점형 9번", kind: "반려" },
  { n: 3, at: "사실 확인", check: "그 사람이 정말 한 말인가(원본 확인) · 말한 날과 퍼진 날을 갈랐는가", fail: "재게시 클립만 보고 씀 · 날짜가 섞임 · 확인 못 한 말을 그 사람 말로 씀", basis: "최신정보형 §3 · §0 1~2", kind: "반려" },
  { n: 4, at: "본론 뼈대", check: "대목 4~5개 · 말 → 숫자 → 사람 → 옮겨 간 일 → 남는 것으로 좁혀 드는가", fail: "대목 수가 벗어남 · 마지막 대목에 안저의 얘기가 없음", basis: "최신정보형 §4", kind: "반려" },
  { n: 5, at: "대목마다", check: "부르는 말 → 원문 → 넘기는 한 줄 → 쪽지 낱말 → 판정과 풀이", fail: "빠진 줄 · 같은 꼴의 넘기는 한 줄", basis: "최신정보형 §5", kind: "반려" },
  { n: 6, at: "대목마다", check: "안저의 판정이 그 사람 말과 다른 말인가(뜻 읽기 · 말과 숫자 잇기 · 답 없는 물음 · 내 자리에서 받기)", fail: "원문을 우리말로 다시 읽어 줌", basis: "최신정보형 §6 · §11-3", kind: "반려" },
  { n: 7, at: "대목 끝", check: "다음 대목을 거는가(매번 다른 말)", fail: "요약으로 닫음", basis: "최신정보형 §4", kind: "반려" },
  { n: 8, at: "말과 숫자", check: "말을 받치는 숫자·문서가 함께 있는가", fail: "말만 있음", basis: "최신정보형 §0 3", kind: "반려" },
  { n: 9, at: "표기", check: "숫자·영문 낭독 줄 아래에 「↳ 자막:」 줄이 있는가", fail: "빠진 줄", basis: "최신정보형 §7", kind: "반려" },
  { n: 10, at: "원고 끝", check: "자료 표 · 근거 표가 있고 「확인 필요」 줄을 셌는가", fail: "표가 없음", basis: "최신정보형 §10", kind: "확인(기록)" },
  { n: 11, at: "맺음", check: "흔한 답 하나 짚기 → 자기 결심과 바람 → 가벼운 댓글 권유", fail: "끝 인사·구독 부탁·요약으로 닫힘", basis: "최신정보형 §4 · 관점형 22번", kind: "반려" },
];
export const pdLines = (style: "news" | undefined | null) => style === "news" ? PD_NEWS_LINES : PD_LINES;
/** The tests running on videos now: which ones this video carries, so a video that broke a rule can be left out of that test. */
export const PD_TESTS = ["마무리 35초", "풀링 흐름", "방법형 절차형", "화면 8번", "여성 인물"] as const;
export type PdMark = "ok" | "bad" | "na";
export type PdWhy = "script" | "canon";
export const PD_MARK: Record<PdMark, string> = { ok: "✓", bad: "✗", na: "해당 없음" };
export const PD_WHY: Record<PdWhy, string> = { script: "원고 문제", canon: "정본 문제" };
export interface PdRow { mark: PdMark; why?: PdWhy; memo?: string }
/** A PD's check of one 원고: key = scriptKey() of the 원고 checked; bundle = the 정본 묶음 of the AI draft it grew from. */
export interface YpPdCheck { key: string; v: number; at: string; by: string; bundle?: string; rows: Record<string, PdRow>; length: string; tests: string[]; lines?: "news" }

/** What stops a check from saving: a ✗ without its reason. Lines may stay open; the card counts them. */
export const pdCheckProblem = (rows: Record<string, PdRow>) => {
  const open = PD_LINES.filter(line => rows[line.n]?.mark === "bad" && !rows[line.n]?.why).map(line => line.n);
  return open.length ? `✗를 고른 ${open.join(" · ")}번 줄에 사유(원고 문제 · 정본 문제)를 골라 주세요.` : "";
};
export function pdCheckSummary(check: Pick<YpPdCheck, "rows">) {
  const rows = PD_LINES.map(line => check.rows[line.n]).filter((row): row is PdRow => Boolean(row));
  const bad = rows.filter(row => row.mark === "bad");
  return { done: rows.length, bad: bad.length, canon: bad.filter(row => row.why === "canon").length };
}
