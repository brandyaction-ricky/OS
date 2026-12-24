// 숏폼 포맷 (대표 2026-12-08 「OS에서 포맷별로 선택 · 포맷 그대로」): kept apart from the storyboard check so the 대본 screen can list them.
// Each format was measured on 10 shorts with 1M+ views (개발/임시/숏폼레퍼런스/spec) and is drawn by its own scenes in tools/web-short.
/** What the 대본 step picks; each format draws its own frame and uses only its own scenes (+ endcard in an ad). */
export const WEB_SHORT_FORMATS = {
  classic: { name: "기본 (사진 + 카드)", desc: "상황 사진 위에 카드 · 그림이 움직이는 지금의 웹 숏폼", chars: [250, 490],
    script: "",
    scenes: ["opening", "photo", "react", "messenger", "list", "compare", "clock", "spotlight", "push", "vignette", "split"] },
  letterbox: { name: "사진 해설 (제목 고정 · 이유 셋)", desc: "검은 화면 위 두 줄 제목 고정, 가운데 정사각형 그림이 문장마다 바뀌고 그림 안에 굵은 테두리 자막 (40~60초)", chars: [300, 490],
    script: "헤드 카피는 두 줄(윗줄 주제, 아랫줄 궁금증 「…하는 진짜 이유」 꼴, 한 줄 13자 이하)이고 첫 문장은 그 제목을 소리 내어 읽는 말이고, 바로 다음 문장이 「첫째,」입니다(대표 12-09: 이유 셋이 먼저 나와야 이탈이 줄어듦 — 사연 · 비유로 시작하지 않습니다). 번호 셋(「첫째, · 둘째, · 셋째,」)마다 한 줄 주장 + 풀이 · 짧은 예 한두 문장(한 사람의 이야기는 이 예로만 씁니다), 마지막 줄은 결론 한 문장이나 되묻는 말(그 뒤에 렌더러가 엔딩 카드를 붙입니다). 말은 쉼 없이 빠르게 이어지는 이야기체로, 문장마다 그림 한 장이 되므로 눈에 보이는 장면(사람 · 물건 · 장소 · 몸짓)으로 씁니다.",
    scenes: ["panel"] },
  // 9번 (대표 2026-12-09, 레퍼런스 youtube.com/shorts/6HZCIlLbTlU 15초): the letterbox frame with drawn cuts — a black-box caption a beat, the
  // conclusion of each point in red
  toon: { name: "툰 컷 (그림 이야기 · 빨간 결론)", desc: "두 줄 제목 고정, 가운데 툰 그림이 말 한 박자마다 바뀌고 검은 박스 자막, 결론 줄만 빨간 글씨 (15~30초, 그림은 AI가 그림)", chars: [90, 220],
    script: "헤드 카피는 두 줄(윗줄 누가 · 언제, 아랫줄 「알게 된 ○○의 진실」 꼴, 한 줄 13자 이하)이고 첫 문장은 그 제목을 읽는 말입니다. 이어서 진실 셋: 하나마다 통념 두 박자(「공부 못 해도 / 취업만 잘하면 되고」처럼 짧게 끊은 두 줄)와 그것을 뒤집는 결론 한 줄(「열심히와 잘하는 건 다름」 — 12자 이하 단언, 화면에서 빨간 글씨가 됩니다). 한 줄은 12자 이하, 한 줄이 그림 한 컷이 되므로 사람이 무엇을 하는 순간으로 씁니다(설명 · 통계 없이). 마지막 줄은 한 줄 소감이나 되묻는 말.",
    scenes: ["panel"] },
  listcard: { name: "쌓이는 목록 (읽어 주기)", desc: "제목 띠 아래 항목이 말할 때마다 하나씩 쌓이는 목록 (15~30초)", chars: [120, 260],
    script: "첫 줄은 목록의 이름(「지쳤다는 신호 다섯 가지」처럼 숫자가 든 말), 둘째 줄은 부제 한 줄(「이 중 세 개면 멈추세요」), 이어서 항목 하나에 한 줄씩 3~8개(한 줄 14자 안팎, 항목끼리 같은 꼴), 마지막 줄은 꼭 마무리 말 한 줄(보고 나서 할 일, 「세 개가 넘었다면 오늘은 꼭 쉬세요」 — 대표 12-09: 목록만 쌓고 끝나면 갑자기 끝나는 느낌). 설명 문장을 끼우지 않습니다 — 화면에는 항목만 쌓입니다.",
    scenes: ["sheet"] },
  listloop: { name: "한 장 목록 (음악만)", desc: "제목과 목록 5가지가 첫 화면부터 그대로, 음악만 깔리고 4~8초로 짧게 반복 재생 (레퍼런스 10편 중 7편)", chars: [50, 150],
    script: "첫 줄은 목록 이름(숫자가 든 말), 이어서 항목 한 줄씩 4~6개(5개가 기본 — 한눈에 읽히게, 한 줄 14자 안팎, 항목끼리 같은 꼴, 짧은 단언), 마지막 줄은 긴 영상으로 보내는 한 줄(「전체 영상에서 이어 보기」). 읽어 주는 목소리 없이 화면 글자만 남습니다.",
    scenes: ["sheet"], voiceless: true },
  explainer: { name: "도형 · 숫자 해설", desc: "사진 없이 단순한 그림 · 막대 · 숫자로 설명, 자막은 한 단어씩 크게 튀어나옴 (20~45초)", chars: [160, 370],
    script: "첫 3초 안에 상황을 던지는 말(「같은 날 시작한 두 사람이 있어요」 · 질문 · 만약에), 2~5초마다 그림이 바뀌게 한 줄에 변화 하나(멈춤 · 계속 · 늘어남 · 줄어듦 · 숫자), 숫자는 한 번 크게, 마지막 줄은 첫 줄로 되돌아가는 결론.",
    scenes: ["versus", "counter", "react", "messenger", "list", "compare", "clock"] },
  parable: { name: "두 사람 비교 만화 (음악만)", desc: "위아래 두 사람이 같은 일을 하다 한 사람은 멈추고 한 사람은 해내는 무성 비유, 끝에 두 줄 교훈 (10~17초)", chars: [40, 160],
    script: "두 사람의 이름표(위 · 아래, 7자 이하), 위 사람의 속마음 한마디(10자 이하), 결론 교훈 두 줄(각 8자 이하)만 씁니다. 말소리 없이 그림과 음악으로만 흘러갑니다.",
    scenes: ["versus"], voiceless: true },
  kinetic: { name: "어두운 사진 명언", desc: "어둡게 보정한 사진 컷 위로 짧은 문장이 한 단어씩 찍히는 동기부여형 (8~15초)", chars: [50, 140],
    script: "3~6줄, 한 줄 = 한 컷 = 짧은 단언(14자 이하, 「~다」로 끝나는 말). 첫 줄은 멈춰 세우는 주장, 가운데는 같은 꼴로 쌓고, 마지막 줄이 가장 센 한 문장. 설명 · 예시 · 사례 없이. 헤드 카피(훅)가 먼저 1.3초 혼자 뜬 뒤 첫 줄이 시작됩니다.",
    scenes: ["shot"] },
  rules: { name: "사진 컷 규칙 (음악만)", desc: "어두운 사진 컷마다 규칙 하나가 튀어나오고 음악이 터지는 순간 마지막 규칙 (12~20초, 레퍼런스 10편 중 5편)", chars: [40, 140],
    script: "첫 줄은 「강해지는 5가지 규칙」처럼 숫자가 든 제목, 이어서 규칙 3~6개(한 줄 14자 이하, 「~하라」로 끝나는 짧은 명령), 마지막 규칙이 가장 센 한 줄. 목소리 없이 음악에 맞춰 넘어갑니다.",
    scenes: ["rule"], voiceless: true },
  quiz: { name: "번호 고르기 성향 테스트", desc: "훅 한 줄 → 번호 보기 4개 → 3초 타이머 → 번호별 결과를 차례로 공개, 댓글로 내 번호 (22~38초)", chars: [200, 340],
    script: "첫 줄은 질문이 아니라 훅 — 고른 번호가 무엇을 드러내는지 약속하는 한 줄(「고른 번호에 숨은 욕구가 보여요」), 이어서 질문 1줄(「주말 하루가 생기면 어디로 갈래요?」), 고르라는 말 1줄(「끌리는 번호를 두 번 터치하세요」 — 이 말 뒤에 3초 멈춤), 「고른 번호를 기억하세요」, 번호마다 결과 2줄(「1번은 ○○한 사람」 + 한 줄 풀이)을 보기 순서대로, 마지막 줄은 댓글에 번호를 남기라는 말. 가장 의외인 결과를 마지막 번호에 둡니다(끝까지 볼 이유). 보기는 2개 · 3개 · 4개 중 내용에 맞게(글자 보기나 상황 사진 보기), 각각 8자 이하 명사구로 대본 안에서 한 번씩 부릅니다.",
    scenes: ["question", "result", "comment"] },
  // 광고 포맷 10 (대표 2026-12-10 「광고 영상 완료본을 받아서 포맷을 하나씩 추가」 — 완료본 「단점 → 강점 → 천직」, 4:5 · 3.5초 반복 · 무음)
  table: { name: "세 칸 표 (소리 없이 반복)", desc: "두 줄 제목 아래 세 칸 표(왼쪽 말 → 가운데 말 → 오른쪽 말, 줄마다 마이니 표정)가 첫 화면부터 그대로, 아래 버튼 글자만 깜빡이며 3.6초로 반복 (피드 광고 4:5 기준)", chars: [50, 170],
    script: "헤드 카피는 두 줄(윗줄은 보는 사람의 생각, 아랫줄은 그것을 뒤집는 물음 「사실 내 천직이 따로 있었다면?」 꼴, 한 줄 띄어쓰기 포함 17자 이하)이고 첫 문장은 그 제목입니다. 이어서 표의 머리말 한 줄(세 낱말, 「단점 강점 천직」), 표의 줄 하나에 한 줄씩 4~6줄(「예민하다 꼼꼼함 품질 관리자」처럼 왼쪽 말 8자 이하 · 가운데 말 6자 이하 · 오른쪽 말 7자 이하, 줄끼리 같은 꼴), 마지막 줄은 버튼 문구 한 줄(「지금 나에게 딱 맞는 천직 검사 해보기」, 18자 이하). 읽어 주는 목소리 없이 화면 글자만 남습니다.",
    scenes: ["table"], voiceless: true },
  // 광고 포맷 11 (대표 2026-12-11 「광고 포맷으로 이 포맷도 추가하자」 — 완료본 「평생직업」 세 원 그림, 4:5 · 6초 반복 · 무음)
  venn: { name: "세 원 겹침 (소리 없이 반복)", desc: "두 줄 제목 아래 세 원이 겹친 그림(원마다 한 마디, 둘씩 겹친 자리에 손글씨 한 마디, 셋이 다 겹친 가운데에 답)이 첫 화면부터 그대로, 가운데 답만 켜졌다 꺼지며 6초로 반복 (피드 광고 4:5 기준)", chars: [40, 120],
    script: "헤드 카피는 두 줄(윗줄은 보는 사람의 막막한 순간 「뭐해 먹고 살지 모를 때」, 아랫줄은 찾는 것 「내 평생직업 찾는 방법」, 한 줄 띄어쓰기 포함 17자 이하)이고 첫 문장은 그 제목입니다. 이어서 세 원의 이름 한 줄(「돈이 되는 일 / 잘하는 일 / 좋아하는 일」처럼 빗금으로 나눈 세 마디, 마디마다 7자 이하), 둘만 겹칠 때 남는 아쉬움 한 줄(「지겨움 / 불안함 / 배고픔」 — 차례는 첫째와 둘째, 첫째와 셋째, 둘째와 셋째가 겹친 자리, 마디마다 4자 이하), 셋이 다 겹친 가운데의 답 한 줄(「평생직업」, 5자 이하), 마지막 줄은 버튼 문구 한 줄(「지금 평생직업 찾는 검사 해보기」, 18자 이하). 읽어 주는 목소리 없이 화면 글자만 남습니다.",
    scenes: ["venn"], voiceless: true },
  // 광고 포맷 12 (대표 2026-12-12 「이 포맷으로도 만들자」 — 완료본 「나와 안 맞는 일을 하고 있다는 신호 10」, 9:16 · 10초 반복 · 무음)
  checklist: { name: "사진 위 체크리스트 (소리 없이 반복)", desc: "일하는 장면 사진 위에 흰 제목 띠 한 줄, 번호 붙은 검은 띠 항목 10개, 파란 버튼이 첫 화면부터 그대로, 사진만 천천히 움직이며 10초로 반복 (세로 기준)", chars: [110, 320],
    script: "헤드 카피는 한 줄(「나와 안 맞는 일을 하고 있다는 신호 10」처럼 숫자로 끝나는 목록 이름, 띄어쓰기 포함 22자 이하)이고 첫 문장은 그 제목입니다. 이어서 항목 한 줄씩 5~10개(10개가 기본 — 「경력은 쌓이는데 불안하다.」처럼 보는 사람이 자기 얘기라고 느낄 짧은 한 문장, 띄어쓰기 빼고 17자 이하, 번호는 쓰지 않습니다 — 화면이 붙입니다), 마지막 줄은 버튼 문구 한 줄(「지금 나랑 딱 맞는 일 찾는 검사 해보기」, 18자 이하). 읽어 주는 목소리 없이 화면 글자만 남습니다.",
    scenes: ["checklist"], voiceless: true },
  // 광고 포맷 13 (대표 2026-12-17 「영상 소재는 영상 광고 포맷으로 추가」 — 완료본 「이력서」 · 「강점 찾는 법」, 9:16 · 22~26초 · 읽어 주는 목소리)
  vlog: { name: "브이로그 자막 (일상 컷 · 읽어 주기)", desc: "일상 장면 컷이 3~5초마다 바뀌고 화면 가운데 흰 박스 자막이 말 한 박자마다 바뀌어요. 첫 컷에는 큰 제목, 감탄 한마디는 박스 없이 크게, 서비스 화면은 둥근 카드로 한 번 (18~25초, 컷마다 직접 찍은 영상을 올려 바꿀 수 있어요)", // 길이 (운영 시험 2026-12-18: 184자가 13.8초, 226자가 18.0초 — 이 포맷의 목소리는 1초에 13자쯤 읽는다): 190~290자 = 낭독 15~22초 + 끝 카드 3초
    chars: [190, 290], pace: 13,
    script: "헤드 카피는 두 줄(윗줄은 누구의 이야기인지 「이력서만 100개 넘게 쓴」, 아랫줄은 얻을 것 「취뽀생의 팁」 꼴, 한 줄 띄어쓰기 포함 11자 안팎)이고 첫 문장은 그 제목을 소리 내어 읽는 말입니다. 이어서 겪은 사람이 자기 얘기를 하듯 1인칭 입말로 14~20줄(한 줄 띄어쓰기 빼고 14자 이하): 막혔던 때 3~5줄(「이력서만 광탈하다가」) → 알게 된 계기 3~5줄(서비스가 여기서 한 번 나옵니다, 「제 강점을 알려주는 곳을 알게 됐고」) → 달라진 것 3~5줄 → 마지막 줄은 보는 사람에게 건네는 한마디(「여러분도 시도해 보시길」). 감탄 한마디(「드디어!」 · 「해피엔딩」처럼 2~6자)를 두세 번 따로 한 줄로 둡니다 — 「어?」 · 「아!」 같은 한 글자 소리는 목소리가 읽지 않고 지나가므로 쓰지 않습니다. 설명 · 목록 · 숫자 나열 없이 겪은 순서대로 씁니다.",
    scenes: ["daily"],
    // 목소리 (대표 2026-12-18 「작업기에 등록된 음성 말고, fish.ai 사이트에 있는 일반 여성용 음성」 → 「1번 내돈내산으로」): Fish 공개 음성
    // 「20대 여자_내돈내산 쇼츠」. The run takes it as its voice, so the render PC, the OS-made lines and the staff-PC Fish relay all read in it.
    voice: "46939387dd944a45a399bd92b8de52cb" },
} as const;
/** 끝 장면 (CEO 12-09 「CTA는 무조건 영상 보기가 아니라 영상 스타일에 맞게 댓글 유도나 영상 유도 선택」): the PD picks on the 대본 step (absent =
 *  auto); the script's last line carries the choice — a line that asks for a comment gets the comment card, any other the long-video card. */
export const WEB_SHORT_ENDINGS = { auto: ["자동", "대본 내용에 맞춰 골라요"], video: ["영상 보기", "긴 영상으로 이어 보게 해요"], comment: ["댓글 남기기", "자기 답을 댓글로 남기게 해요"] } as const;
export type WebShortEnding = keyof typeof WEB_SHORT_ENDINGS;
export const WEB_SHORT_ENDING_KEYS = Object.keys(WEB_SHORT_ENDINGS) as [WebShortEnding, ...WebShortEnding[]];
export const webShortEndingScript = (ending: WebShortEnding = "auto") => ending === "comment" ? "끝 장면은 PD가 「댓글 남기기」로 골랐습니다: 마지막 줄을 무엇을 남길지 짚어 댓글을 청하는 말로 씁니다(「몇 개였는지 댓글로 남겨 주세요」)."
  : ending === "video" ? "끝 장면은 PD가 「영상 보기」로 골랐습니다: 마지막 줄에 댓글을 청하는 말을 쓰지 않고 결론이나 되묻는 말로 끝냅니다(「전체 영상 보기」 카드가 붙습니다)."
  : "끝 장면은 영상 스타일에 맞게 둘 중 하나입니다: 보는 사람이 자기 답을 남길 수 있는 내용(목록 · 테스트 · 질문으로 끝남)이면 마지막 줄을 댓글을 청하는 말(「몇 개였는지 댓글로 남겨 주세요」)로, 긴 영상의 한 대목이면 댓글 말 없이 결론으로 끝냅니다(「전체 영상 보기」 카드가 붙습니다).";
export type WebShortFormat = keyof typeof WEB_SHORT_FORMATS;
/** Music-only formats: the reader's voice still times the script, but the video drops it and lays the scenes on the references' grid. */
/** Formats that close on their own button (the one-sheet loops): no ending card is added, in a short or in an ad. */
export const endsOnOwnButton = (f: WebShortFormat | null | undefined) => f === "listloop" || f === "table" || f === "venn" || f === "checklist";
export const isVoicelessFormat = (f: WebShortFormat) => "voiceless" in WEB_SHORT_FORMATS[f];
/** Formats read in 담백판 1.2 (대표 2026-12-24): every narrated one but 브이로그 자막 (its own voice) and 어두운 사진 명언 (low and heavy). Unset = 기본. */
export const isPlainVoiceFormat = (f: WebShortFormat | null | undefined) => !f || (!isVoicelessFormat(f) && !hasOwnVoice(f) && f !== "kinetic");
/** Formats read in a voice of their own (브이로그 자막), not the channel's. */
export const hasOwnVoice = (f: WebShortFormat | null | undefined) => Boolean(f && "voice" in WEB_SHORT_FORMATS[f]);
export const WEB_SHORT_FORMAT_KEYS = Object.keys(WEB_SHORT_FORMATS) as [WebShortFormat, ...WebShortFormat[]];
export const isWebShortFormat = (v: unknown): v is WebShortFormat => typeof v === "string" && v in WEB_SHORT_FORMATS;
