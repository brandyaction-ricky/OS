// 베마이 도식 D01–D36 (디자이너 가이드 r11 85–131쪽, OS 문서 「베이직한 마케팅 이야기 — 화면 스타일 정본」 8절). The renderer draws each one
// (tools/basic/d_*.py); each family file's SPEC is this table, item for item (tests/basic-diagrams.test.mjs compares them).
// items: what each label says, in the order the AI writes them. groups: reveal steps — step 0 shows with the scene, each later step on one
// spoken phrase (the answer never shows before the question). focus: the items that may take the 강조 (main red) on the highlight phrase.
// chars: letters per label that fit the shape (two lines wrap by themselves).
/** word: the longest single word an item may hold (a label only breaks at a space). */
export interface BasicShape { items: string[]; groups: number[][]; focus: number[]; chars: number[]; word?: number }
/** more: the same type with other item counts (four steps instead of three). title: "none" = no title line, "optional". bgs: not only light ones.
 *  pick: focus is always given and shows with the last group (no highlight phrase). objects: how many 사물 그림 names it takes.
 *  screen: a made phone or shop page — 「화면 예시」 is always under it, and the PD can put a photo in its picture place. */
export interface BasicDiagram extends BasicShape { name: string; use: string; more?: BasicShape[]; title?: "none" | "optional"; bgs?: ("black" | "white" | "gray")[]; pick?: true; objects?: [number, number]; screen?: true }
const ONCE = (n: number, from = 0) => Array.from({ length: n }, (_, i) => [from + i]);
/** `lead` items that show with the scene (or on their own steps), then `rows` rows of the same items, one row a step. */
const rowed = (rows: number, row: string[], chars: number[], lead: { items: string[]; chars: number[] } = { items: [], chars: [] }): BasicShape => {
  const at = lead.items.length, one = (r: number) => row.map((_, k) => at + r * row.length + k);
  return { items: [...lead.items, ...Array.from({ length: rows }, (_, r) => row.map((t) => `${r + 1}번째 ${t}`)).flat()], chars: [...lead.chars, ...Array.from({ length: rows }, () => chars).flat()],
    groups: Array.from({ length: rows }, (_, r) => r ? one(r) : [...lead.items.map((_, k) => k), ...one(0)]), focus: Array.from({ length: rows }, (_, r) => at + r * row.length) };
};

export const BASIC_DIAGRAMS: Record<string, BasicDiagram> = {
  D01: { name: "교집합형", use: "두 조건을 모두 만족할 때", items: ["첫 집단", "둘째 집단", "두 조건을 모두 만족하는 것"], groups: [[0], [1], [2]], focus: [2], chars: [7, 7, 5] },
  D02: { name: "차집합형", use: "한 집단에서 다른 집단을 뺄 때", items: ["처음 집단", "그중에서 빼는 집단", "빼고 남는 것 (처음 집단 이름 자리에 대신 섬)"], groups: [[0], [1], [2]], focus: [2], chars: [8, 8, 8] },
  D03: { name: "포함형", use: "큰 범주 안에서 한 사례를 좁힐 때", items: ["가장 큰 범주", "그 안의 작은 범주", "작은 범주 안의 한 사례"], groups: [[0], [1], [2]], focus: [2], chars: [6, 5, 6] },
  D04: { name: "세 요소 결합형", use: "세 정보가 합쳐져 하나가 될 때", items: ["사람 (누가)", "대상 (무엇을)", "행동 (어떻게·언제까지)", "셋이 합쳐진 결과 (가운데 작은 원)"], groups: [[0], [1], [2, 3]], focus: [0, 1, 2], chars: [6, 6, 6, 3] },
  D05: { name: "대조형", use: "같은 기준으로 둘을 비교할 때", items: ["두 쪽에 똑같이 던지는 질문", "왼쪽 이름", "오른쪽 이름", "왼쪽의 답", "오른쪽의 답"], groups: [[0, 1, 2], [3], [4]], focus: [3, 4], chars: [14, 8, 8, 10, 10] },
  D06: { name: "전후형", use: "처음과 나중의 기준이 바뀔 때", items: ["이전 기준", "바뀐 계기 (화살표 위)", "새 기준"], groups: [[0], [1], [2]], focus: [2], chars: [8, 8, 8] },
  D07: { name: "균형형", use: "지금 더 급한 일을 고를 때", items: ["왼쪽 일", "오른쪽 일"], groups: [[0], [1]], focus: [0, 1], chars: [6, 6] },
  D08: { name: "2×2 매트릭스형", use: "두 축으로 네 집단을 나눌 때", items: ["가로축 (오른쪽으로 갈수록 높음)", "세로축 (위로 갈수록 높음)", "가로축만 높은 오른쪽 아래 칸의 한 사례"], groups: [[0], [1], [2]], focus: [], chars: [7, 7, 8] },
  D09: { name: "직선 단계형", use: "한 사람이 순서대로 행동할 때 (단계마다 한 칸 — 두 단계를 한 칸에 묶지 않음)", items: ["첫 행동", "다음 행동", "마지막 행동"], groups: ONCE(3), focus: [0, 1, 2], chars: [12, 12, 12], word: 9,
    more: [{ items: ["첫 행동", "다음 행동", "그다음 행동", "마지막 행동"], groups: ONCE(4), focus: [0, 1, 2, 3], chars: [9, 9, 9, 9], word: 7 },
      { items: ["첫 행동", "둘째 행동", "셋째 행동", "넷째 행동", "마지막 행동"], groups: ONCE(5), focus: [0, 1, 2, 3, 4], chars: [7, 7, 7, 7, 7], word: 5 }] },
  D10: { name: "분기형", use: "한 상황의 원인을 나눠 볼 때", items: ["나누기 전 상황", "첫째 갈래", "둘째 갈래"], groups: [[0], [1], [2]], focus: [1, 2], chars: [8, 9, 9] },
  D11: { name: "병합형", use: "여러 답변에서 공통점을 찾을 때", items: ["첫째 자료", "둘째 자료", "셋째 자료", "자료를 모아 만든 하나의 결과"], groups: [[0, 1, 2], [3]], focus: [3], chars: [13, 13, 13, 10] },
  D12: { name: "병렬 진행형", use: "두 과정을 같은 조건에서 볼 때", items: ["첫째 과정 이름", "첫째 과정에서 하는 일", "둘째 과정 이름(레드로 보는 쪽)", "둘째 과정에서 하는 일", "두 과정이 같은 조건 (· 로 나눠 세 개까지)", "두 과정이 함께 맞는 마지막 단계"], groups: [[0, 1], [2, 3], [4], [5]], focus: [], chars: [8, 9, 8, 9, 24, 7] },
  D13: { name: "순환형", use: "마지막 판단이 처음으로 돌아갈 때", items: ["처음 행동", "다음 행동", "그다음 행동", "처음으로 돌아가게 만드는 행동"], groups: [[0], [1], [2], [3]], focus: [0, 1, 2, 3], chars: [8, 8, 8, 8] },
  D14: { name: "피드백형", use: "결과를 반영해 앞 단계를 고칠 때", items: ["처음 한 일", "돌아온 결과", "결과를 보고 고친 것", "고쳐서 다시 하는 일(돌아가는 선 위 글자)"], groups: [[0], [1], [2, 3]], focus: [0, 1, 2], chars: [8, 8, 8, 13] },
  D15: { name: "확산형", use: "하나의 소재를 여러 곳에 쓸 때", items: ["하나의 소재", "첫째 쓰는 곳", "둘째 쓰는 곳", "셋째 쓰는 곳"], groups: [[0, 1], [2], [3]], focus: [0, 1, 2, 3], chars: [7, 7, 7, 7] },
  D16: { name: "수렴형", use: "서로 다른 단서를 한곳에 모을 때", items: ["첫째 단서", "둘째 단서", "두 단서가 모이는 하나"], groups: [[0], [1], [2]], focus: [0, 1, 2], chars: [8, 8, 12] },
  D17: { name: "피라미드형", use: "아래 단계가 다음 단계를 받칠 때", items: ["맨 아래 바탕이 되는 일", "그 위에 쌓이는 일", "맨 위에 서는 역할 이름"], groups: [[0], [1], [2]], focus: [2], chars: [12, 10, 8] },
  D18: { name: "역피라미드형", use: "단계를 지날수록 대상이 줄 때", items: ["처음 모인 전체", "기준으로 남긴 것", "끝에 고른 하나"], groups: [[0], [1], [2]], focus: [2], chars: [12, 10, 8] },
  D19: { name: "계단형", use: "앞 단계의 역량이 있어야 오를 때", items: ["첫 단계", "다음 단계", "마지막 단계"], groups: [[0], [1], [2]], focus: [2], chars: [7, 7, 7] },
  D20: { name: "누적형", use: "기존 구성에 항목을 더할 때", items: ["처음 놓는 것", "그 위에 더하는 것", "맨 위에 더해 완성되는 것"], groups: [[0], [1], [2]], focus: [2], chars: [14, 14, 14] },
  D21: { name: "트리형", use: "상위 질문을 하위 항목으로 나눌 때", items: ["나누기 전 위 질문", "첫 가지", "둘째 가지", "셋째 가지"], groups: [[0, 1], [2], [3]], focus: [1, 2, 3], chars: [9, 7, 7, 7] },
  D22: { name: "허브형", use: "한 대상과 주변의 관계를 볼 때", items: ["가운데 대상", "왼쪽에 이어지는 상대", "오른쪽에 이어지는 상대"], groups: [[0], [1], [2]], focus: [1, 2], chars: [5, 5, 5] },
  D23: { name: "레이어형", use: "한 묶음을 여러 층으로 나눌 때", items: ["맨 위 층(가장 넓은 묶음)", "가운데 층", "맨 아래 층(가장 좁은 핵심)"], groups: [[0], [1], [2]], focus: [2], chars: [14, 12, 10] },
  D24: { name: "연결망형", use: "여러 대상끼리 서로 연결될 때", items: ["가운데 대상", "첫 상대", "둘째 상대", "두 상대끼리 직접 하는 일"], groups: [[0, 1], [2], [3]], focus: [3], chars: [4, 4, 4, 8] },
  D25: { name: "번호 대응표형", use: "번호마다 대응하는 말이 있을 때", items: ["첫째 질문", "첫째 답", "둘째 질문", "둘째 답", "셋째 질문", "셋째 답"], groups: [[0, 1], [2, 3], [4, 5]], focus: [1, 3, 5], chars: [5, 12, 5, 12, 5, 12] },
  D26: { name: "삼중 교집합형", use: "세 조건을 동시에 충족해야 할 때", items: ["첫 조건", "둘째 조건", "셋째 조건 (나오면 세 조건이 모두 겹치는 곳을 강조)"], groups: [[0], [1], [2]], focus: [2], chars: [5, 5, 5] },
  D27: { name: "이중 경로형", use: "두 경로 끝의 결과까지 다를 때", items: ["공통 출발점", "위 경로의 조건", "위 경로의 결과", "아래 경로의 조건", "아래 경로의 결과"], groups: [[0], [1, 2], [3, 4]], focus: [], chars: [5, 5, 4, 5, 4] },
  D28: { name: "동심원형", use: "중심과의 거리에 뜻이 있을 때", items: ["가장 안쪽: 내가 정하는 것", "가운데 범위", "가장 바깥 범위"], groups: [[0], [1], [2]], focus: [], chars: [4, 5, 7] },
  D29: { name: "스펙트럼형", use: "두 극단 사이의 정도를 볼 때", items: ["한쪽 끝", "반대쪽 끝", "두 끝 사이에 놓을 대상"], groups: [[0], [1], [2]], focus: [], chars: [7, 7, 7] },
  D30: { name: "타임라인형", use: "시점 사이의 간격이 중요할 때", items: ["첫 시점", "첫 시점에 한 일", "둘째 시점", "둘째 시점에 한 일", "지금 시점", "지금 하는 일"], groups: [[0, 1], [2, 3], [4, 5]], focus: [1, 3, 5], chars: [6, 7, 6, 7, 6, 7] },
  D31: { name: "의사결정형", use: "조건에 따라 다음 행동이 갈릴 때", items: ["판단 질문", "첫 번째 답", "첫 답일 때 다음 행동", "두 번째 답", "두 번째 답일 때 다음 행동"], groups: [[0], [1, 2], [3, 4]], focus: [2, 4], chars: [9, 5, 9, 5, 9],
    more: [{ items: ["판단 질문", "첫 번째 답", "첫 답일 때 다음 행동", "두 번째 답", "두 번째 답일 때 다음 행동", "갈래 아래 결론 한 줄(강조할 낱말은 *별표*)"], groups: [[0], [1, 2], [3, 4], [5]], focus: [2, 4], chars: [9, 5, 9, 5, 9, 18] }] },
  D32: { name: "병목형", use: "한 구간의 막힘을 강조할 때", items: ["막히기 전 단계", "막히는 곳", "막힌 뒤 단계"], groups: [[0], [1], [2]], focus: [], chars: [6, 6, 6] },
  D33: { name: "빙산형", use: "보이는 행동과 원인을 구분할 때", items: ["물 위에 보이는 것(확인한 사실)", "물 위 설명(예: 확인한 행동)", "물 아래 숨은 것(아직 모르는 원인, 추측이면 물음표)", "물 아래 설명(예: 이유는 미확인)"], groups: [[0, 1], [2, 3]], focus: [0, 2], chars: [6, 10, 14, 10] },
  D34: { name: "기둥형", use: "여러 요건이 하나의 약속을 받칠 때", items: ["받쳐지는 약속이나 판단(지붕)", "첫째 근거(기둥)", "둘째 근거(기둥)", "셋째 근거(기둥)"], groups: [[0], [1], [2], [3]], focus: [0, 1, 2, 3], chars: [20, 10, 10, 10] },
  D35: { name: "원인·결과형", use: "근거가 있는 원인을 묶을 때", items: ["결과(일어난 일)", "첫 원인 후보", "둘째 원인 후보"], groups: [[0], [1], [2]], focus: [0], chars: [10, 10, 10] },
  D36: { name: "스윔레인형", use: "담당자에 따라 일이 넘어갈 때", items: ["윗줄 담당자", "윗줄 첫 일", "윗줄 다음 일", "아랫줄 담당자", "아랫줄로 넘어가는 것(연결선 말)", "아랫줄이 받은 일", "아랫줄의 결과"], groups: [[0, 1], [2], [3, 4, 5], [6]], focus: [1, 2, 5, 6], chars: [4, 10, 10, 4, 10, 10, 10] },
};

/** 구성 화면 (가이드 S13–S47, 2026-12-22): cards, pills, circles and tables with their words, timed like the diagrams. Drawn by tools/basic/s_forms.py.
 *  O01–O03 (가이드 밖, 디자이너 재편집본의 사물 장면): plain line drawings of things (lib/basic-objects.ts). */
export const BASIC_FORMS: Record<string, BasicDiagram> = {
  S13: { name: "메모 · 기록", use: "적어 볼 것 · 기준을 기록으로 보여 줄 때", ...rowed(3, ["줄 이름", "줄 내용"], [4, 17]), focus: [], more: [2, 4].map((n) => ({ ...rowed(n, ["줄 이름", "줄 내용"], [4, 17]), focus: [] })) },
  S14: { name: "두 인물 나란히", use: "두 사람의 행동을 나란히 볼 때 (한쪽을 정답처럼 꾸미지 않음)", items: ["왼쪽 사람", "왼쪽이 하는 것", "오른쪽 사람", "오른쪽이 하는 것"], groups: [[0, 1], [2, 3]], focus: [], chars: [7, 11, 7, 11],
    more: [{ items: ["왼쪽 사람", "왼쪽이 하는 것", "왼쪽 설명", "오른쪽 사람", "오른쪽이 하는 것", "오른쪽 설명"], groups: [[0, 1, 2], [3, 4, 5]], focus: [], chars: [7, 11, 20, 7, 11, 20] }] },
  S15: { name: "질문 전환", use: "막연한 고민을 살펴볼 수 있는 질문으로 바꿀 때", items: ["처음 질문(회색)", "바꾼 질문(레드 알약)"], groups: [[0], [1]], focus: [], chars: [20, 20] },
  S18: { name: "원인 나열", use: "흔히 떠올리는 이유나 말을 하나씩 늘어놓을 때", title: "optional", items: ["첫째", "둘째", "셋째"], groups: ONCE(3), focus: [], chars: [13, 13, 13],
    more: [{ items: ["첫째", "둘째"], groups: ONCE(2), focus: [], chars: [13, 13] }, { items: ["첫째", "둘째", "셋째", "넷째"], groups: ONCE(4), focus: [], chars: [13, 13, 13, 13] }] },
  S20: { name: "수렴", use: "흩어진 말이 결국 가리키는 기준 하나를 드러낼 때", title: "optional", items: ["둘레 첫째", "둘레 둘째", "둘레 셋째", "가운데 기준(크게)"], groups: [[0, 1, 2], [3]], focus: [], chars: [10, 10, 10, 7],
    more: [{ items: ["둘레 왼쪽", "둘레 오른쪽", "아래로 모이는 한 줄(강조할 낱말은 *별표*)"], groups: [[0, 1], [2]], focus: [], chars: [10, 10, 14] }] },
  S24: { name: "원 두 개 대비", use: "두 대상이나 두 뜻을 같은 크기로 맞세울 때", items: ["왼쪽 말", "왼쪽 설명", "오른쪽 말", "오른쪽 설명"], groups: [[0, 1], [2, 3]], focus: [0, 2], chars: [6, 9, 6, 9] },
  S25: { name: "비교표", use: "같은 질문을 두 대상에 똑같이 던질 때", ...rowed(3, ["줄 기준", "줄 왼쪽 값", "줄 오른쪽 값"], [5, 12, 12], { items: ["왼쪽 대상", "오른쪽 대상"], chars: [9, 9] }),
    more: [rowed(2, ["줄 기준", "줄 왼쪽 값", "줄 오른쪽 값"], [5, 12, 12], { items: ["왼쪽 대상", "오른쪽 대상"], chars: [9, 9] })] },
  S27: { name: "전후 변화", use: "같은 것을 이전과 이후로 고쳐 보일 때 (말 · 주문 · 기준)", items: ["이전 이름표", "이전 내용", "새 이름표", "새 내용"], groups: [[0, 1], [2, 3]], focus: [], chars: [6, 18, 6, 30] },
  S35: { name: "용어 정의", use: "이 영상에서 쓸 낱말의 뜻을 맞출 때", title: "none", items: ["용어", "이 영상에서 쓰는 뜻"], groups: ONCE(2), focus: [], chars: [6, 30],
    more: [{ items: ["용어", "이 영상에서 쓰는 뜻", "예"], groups: ONCE(3), focus: [], chars: [6, 30, 20] }] },
  S38: { name: "확대", use: "여러 항목 가운데 지금 말할 하나를 크게 볼 때 (focus = 확대할 항목 번호)", pick: true, items: ["묶음 이름", "첫 항목", "둘째 항목", "셋째 항목", "확대한 항목 설명"], groups: [[0, 1, 2, 3], [4]], focus: [1, 2, 3], chars: [10, 8, 8, 8, 16] },
  S39: { name: "숫자 강조", use: "근거가 있는 숫자 하나를 크게 보일 때 (한 화면에 숫자 하나)", title: "none", items: ["무엇의 숫자인지", "숫자와 단위", "기준 · 출처(예: 당시 검색 결과에 대한 화자의 설명)"], groups: [[0], [1, 2]], focus: [], chars: [20, 7, 28] },
  S42: { name: "말 인용", use: "실제로 확인한 말을 그대로 옮길 때 (지어내거나 다듬지 않음. 화자가 전하는 남들의 반응은 S18이나 S02)", title: "none", bgs: ["black", "white", "gray"], items: ["인용문", "말한 사람 · 출처"], groups: ONCE(2), focus: [], chars: [18, 20],
    more: [{ items: ["인용문 첫 줄", "인용문 둘째 줄", "말한 사람 · 출처"], groups: [[0, 1], [2]], focus: [], chars: [18, 18, 20] }] },
  S47: { name: "다음 행동", use: "바로 해 볼 행동 한 가지를 권할 때", title: "none", items: ["행동 첫 줄", "행동 둘째 줄"], groups: [[0, 1]], focus: [], chars: [12, 14],
    more: [{ items: ["행동 첫 줄", "행동 둘째 줄", "기록 칸 앞말", "첫 칸", "둘째 칸", "셋째 칸"], groups: [[0, 1], [2, 3, 4, 5]], focus: [], chars: [12, 14, 10, 5, 5, 5] }] },
  O01: { name: "여럿 중 하나", use: "비슷한 물건 여러 개 가운데 하나만 눈에 띌 때 (objects 한 이름, focus = 표시할 것의 번호 0~4)", pick: true, objects: [1, 1], items: ["늘어선 것들의 이름(가운데 아래 회색)", "눈에 띄는 하나의 이름"], groups: [[0], [1]], focus: [0, 1, 2, 3, 4], chars: [14, 8] },
  O02: { name: "사물 나란히", use: "물건 2~4개를 나란히 놓고 이름을 붙일 때", objects: [2, 4], items: ["첫 물건", "둘째 물건"], groups: ONCE(2), focus: [0, 1], chars: [10, 10],
    more: [{ items: ["첫 물건", "둘째 물건", "셋째 물건"], groups: ONCE(3), focus: [0, 1, 2], chars: [9, 9, 9] }, { items: ["첫 물건", "둘째 물건", "셋째 물건", "넷째 물건"], groups: ONCE(4), focus: [0, 1, 2, 3], chars: [7, 7, 7, 7] }] },
  O03: { name: "사물 전후", use: "쓰던 물건이나 방식이 다른 것으로 바뀔 때 (화살표로 이음)", objects: [2, 2], items: ["이전 물건", "바뀐 물건"], groups: ONCE(2), focus: [1], chars: [10, 10] },
};
/** 실제 화면 (가이드 42 · 44쪽, 대표 확정 견본 2026-12-30): the screen alone, large, no big words beside it. */
export const BASIC_SCREENS: Record<string, BasicDiagram> = {
  S12: { name: "휴대폰", use: "말 속 사람이 휴대폰으로 게시물이나 광고를 보고 있을 때 (items 2개 = 게시물, 3개 = 광고, 4개 = 광고와 게시물을 나란히)", title: "none", objects: [1, 1], screen: true, items: ["가게 이름", "사진 아래 한 줄"], groups: [[0, 1]], focus: [], chars: [8, 12],
    more: [{ items: ["가게 이름", "사진 아래 한 줄", "광고 버튼 글자"], groups: [[0, 1, 2]], focus: [], chars: [8, 12, 10] },
      { items: ["가게 이름", "왼쪽 광고의 한 줄", "광고 버튼 글자", "오른쪽 인스타 게시물의 한 줄"], groups: [[0, 1, 2], [3]], focus: [], chars: [8, 12, 10, 12] }] },
  S10: { name: "상세페이지", use: "상품을 파는 화면을 봐야 이해될 때, 특히 거기에 무엇이 빠졌는지 보일 때", title: "none", objects: [1, 1], screen: true, items: ["상품 이름", "빠진 것(「없음」은 저절로 붙음)"], groups: ONCE(2), focus: [], chars: [10, 8],
    more: [{ items: ["상품 이름"], groups: [[0]], focus: [], chars: [10] }] },
  S10R: { name: "후기 화면", use: "산 사람들의 후기를 찾아보는 말일 때 (별과 줄 모양만 나옴 — 후기 글 · 평점 숫자는 쓰지 않음)", title: "none", objects: [1, 1], screen: true, items: ["상품 이름"], groups: [[0]], focus: [], chars: [10] },
};
/** Under every S10 · S12 screen: they are made, not taken from a real shop or phone. */
export const SCREEN_CAPTION = "화면 예시";
export const BASIC_SHAPES: Record<string, BasicDiagram> = { ...BASIC_DIAGRAMS, ...BASIC_FORMS, ...BASIC_SCREENS };
/** The type's shape for this many items (the usual count when none fits). */
export const basicShape = (part: string, count: number): BasicShape => [BASIC_SHAPES[part], ...(BASIC_SHAPES[part].more ?? [])].find((s) => s.items.length === count) ?? BASIC_SHAPES[part];
export type BasicDiagramPart = keyof typeof BASIC_DIAGRAMS;
