import type { RequestActor } from "./auth";
import { channelCanonDoc, roleDocs } from "./canon-roles";
import { projectCard } from "./channel-canon";

// 단계별 문서 (대표 2026-12-17 「다섯 곳으로 줄이고 … 모든 채널이 같은 방식으로 관리할 수 있는 위계로」): what a longform card tells its AI
// to open. Each row names a role in the role table of the 업무 라우팅·역할 색인, so pointing a role at another document is an edit of that
// table, not of code. The project's own 채널 정본 comes last on every channel, the 기본 채널 included.
// ponytail: stage → roles lives here; read it from the OS 단계별 문서 인덱스 once that document is approved.
type StageDoc = { role: string; read: string };
const PACKAGING: StageDoc = { role: "youtube.packaging", read: "처음부터 끝까지 읽습니다. 제목 · 썸네일 · 참고 영상 관문의 기준입니다." };
const PLANNING: StageDoc[] = [
  { role: "youtube.planning", read: "본문을 읽습니다. 「폐기 … 기록」 절과 「… 변경 이력」 절은 읽지 않습니다." },
  { role: "content.entry-language", read: "1절(제1원리) · 4절(검증된 제목 구조) · 5절(금지 목록)만 읽습니다." },
  { role: "youtube.metrics", read: "1 · 3 · 4 · 6절만 읽습니다. 6절은 인용하면 안 되는 기각된 기준입니다." },
  PACKAGING,
];
// 영상 QA 4/7 (대표 2026-12-21): the 재료 은행 is where a 기획안's 재료 후보 come from, as the 관점 한 장 and the 원고 read it too.
const MATERIALS: StageDoc = { role: "script.materials", read: "재료 후보를 고르는 창고입니다. 대표의 프레임 IP · 경험 장면 · 실제 발화예요. 여기 없는 대표 경험은 지어내지 않습니다." };
export const STAGE_DOCS = { plan: [...PLANNING, MATERIALS], "topic-formula": PLANNING, retitle: [PACKAGING] } satisfies Record<string, StageDoc[]>;

/** 영상 QA 4/7 (대표 2026-12-21): 기획안 · 관점 한 장 · 원고 take their 관점 and 재료 from the OS 인사이트, never by asking the 대표. */
export const INSIGHT_FIRST = `## OS 인사이트 먼저 — 재료를 대표에게 묻지 않습니다
대표 2026-12-21: 「브랜딩 강의와 이미 관점이 많아. 재료가 거기 다 있음. 나한테 재료를 물을 필요가 없고, 관점을 os에서 찾아서 써야 함.」
- 주제 핵심어로 search_knowledge(include_my_drafts: false)를 한 번에 하나씩(동시에 부르면 검색이 실패해요) 불러, folder가 「02_Wiki/인사이트/」로 시작하는 대표 강의 · 칼럼(브랜딩커리큘럼_강의 · 스택업마케팅_강의 · 브랜딩기초 · 브랜딩칼럼 등)을 찾습니다. 주제에 맞는 폴더의 「… INDEX」 문서로 차례를 보고, 쓸 강의 · 칼럼은 get_document로 원문을 엽니다.
- 관점(명제 · 개념어)과 재료는 이 인사이트와 「재료 은행」에서 고르고, 쓴 문서의 doc_id를 출처로 적습니다.
- 교육 사례와 초보의 실제 질문은 「02_Wiki/인사이트/교육_질문답변」 폴더에서 찾습니다(검색어 앞에 「교육 질문답변」을 붙입니다). 이름 · 상호를 되살려 쓰지 않고, 요약이므로 수강생의 말로 따옴표 인용하지 않습니다.
- 재료를 대표에게 묻지 않습니다. OS를 다 찾아도 없는 대표 본인의 일화 · 감정만 〔 〕로 남기고, 어디까지 찾았는지 적습니다.`;

/** The card's 「먼저 끝까지 열 문서」 lines: each role's document from the role table, then the project's 채널 정본. */
export async function stageDocLines(supabase: RequestActor["supabase"], stage: keyof typeof STAGE_DOCS, projectId: string) {
  const { card } = await projectCard(projectId);
  const [docs, own] = await Promise.all([roleDocs(supabase, STAGE_DOCS[stage].map(doc => doc.role)), card ? channelCanonDoc(supabase, card) : null]);
  return [...docs.map((doc, at) => `- ${doc.title} (doc_id: ${doc.id}) — ${STAGE_DOCS[stage][at].read}`),
    ...(own ? [`- ${own.title} (doc_id: ${own.id}) — 이 영상 채널의 정본입니다. 입구(주제 범위) · 제목과 표지 · 맺음의 권유 · 담당을 봅니다.`] : [])].join("\n");
}
