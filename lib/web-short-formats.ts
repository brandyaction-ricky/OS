// 숏폼 포맷 (대표 2026-12-08 「OS에서 포맷별로 선택 · 포맷 그대로」): kept apart from the storyboard check so the 대본 screen can list them.
// Each format was measured on 10 shorts with 1M+ views (개발/임시/숏폼레퍼런스/spec) and is drawn by its own scenes in tools/web-short.
/** What the 대본 step picks; each format draws its own frame and uses only its own scenes (+ endcard in an ad). */
export const WEB_SHORT_FORMATS = {
  classic: { name: "기본 (사진 + 카드)", desc: "상황 사진 위에 카드 · 그림이 움직이는 지금의 웹 숏폼", chars: [250, 490],
    script: "",
    scenes: ["opening", "photo", "react", "messenger", "list", "compare", "clock", "spotlight", "push", "vignette", "split"] },
  letterbox: { name: "레터박스 그림", desc: "검은 화면 위 두 줄 제목 고정, 가운데 정사각형 그림이 문장마다 바뀌고 그림 안에 굵은 테두리 자막 (40~60초)", chars: [300, 490],
    script: "헤드 카피는 두 줄(윗줄 주제, 아랫줄 궁금증 「…하는 진짜 이유」 꼴, 한 줄 13자 이하)이고 첫 문장은 그 제목을 소리 내어 읽는 말입니다. 이어서 한 사람의 이야기나 비유로 상황을 깔고, 번호를 붙여 하나씩 풀고(「첫째,」), 마지막 줄은 결론 한 문장이나 되묻는 말. 문장마다 그림 한 장이 되므로 눈에 보이는 장면(사람 · 물건 · 장소 · 몸짓)으로 씁니다.",
    scenes: ["panel"] },
  listcard: { name: "리스트 카드", desc: "제목 띠 아래 항목이 말할 때마다 하나씩 쌓이는 목록 (15~30초)", chars: [120, 260],
    script: "첫 줄은 목록의 이름(「지쳤다는 신호 다섯 가지」처럼 숫자가 든 말), 이어서 항목 하나에 한 줄씩 3~8개(한 줄 14자 안팎, 항목끼리 같은 꼴), 마지막 줄은 보고 나서 할 일 한 줄. 설명 문장을 끼우지 않습니다 — 화면에는 항목만 쌓입니다.",
    scenes: ["sheet"] },
  explainer: { name: "그림 설명", desc: "사진 없이 단순한 그림 · 막대 · 숫자로 설명, 자막은 한 단어씩 크게 튀어나옴 (20~45초)", chars: [160, 370],
    script: "첫 3초 안에 상황을 던지는 말(「같은 날 시작한 두 사람이 있어요」 · 질문 · 만약에), 2~5초마다 그림이 바뀌게 한 줄에 변화 하나(멈춤 · 계속 · 늘어남 · 줄어듦 · 숫자), 숫자는 한 번 크게, 마지막 줄은 첫 줄로 되돌아가는 결론.",
    scenes: ["versus", "counter", "react", "messenger", "list", "compare", "clock"] },
  kinetic: { name: "시네마틱 글자", desc: "어둡게 보정한 사진 컷 위로 짧은 문장이 한 단어씩 찍히는 동기부여형 (8~15초)", chars: [50, 140],
    script: "3~6줄, 한 줄 = 한 컷 = 짧은 단언(14자 이하, 「~다」로 끝나는 말). 첫 줄은 멈춰 세우는 주장, 가운데는 같은 꼴로 쌓고, 마지막 줄이 가장 센 한 문장. 설명 · 예시 · 사례 없이.",
    scenes: ["shot"] },
  quiz: { name: "성향 테스트", desc: "번호 보기 4개 → 5초 타이머 → 번호별 결과를 차례로 공개, 댓글로 내 번호 (25~40초)", chars: [200, 340],
    script: "질문 1~2줄(「주말 하루가 생긴다면 어디로 가고 싶나요?」), 고른 번호가 무엇을 보여 주는지 1줄, 고르라는 말 1줄(「지금 하나만 고르세요」 — 이 말 뒤에 5초 멈춤), 「고른 번호를 기억하세요」, 번호마다 결과 2줄(「1번은 ○○한 사람」 + 한 줄 풀이)을 보기 순서대로, 마지막 줄은 댓글에 번호를 남기라는 말. 보기는 2~4개, 각각 8자 이하 명사구로 대본 안에서 한 번씩 부릅니다.",
    scenes: ["question", "result", "comment"] },
} as const;
export type WebShortFormat = keyof typeof WEB_SHORT_FORMATS;
export const WEB_SHORT_FORMAT_KEYS = Object.keys(WEB_SHORT_FORMATS) as [WebShortFormat, ...WebShortFormat[]];
export const isWebShortFormat = (v: unknown): v is WebShortFormat => typeof v === "string" && v in WEB_SHORT_FORMATS;
