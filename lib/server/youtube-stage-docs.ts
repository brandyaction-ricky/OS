import { ApiError } from "@/lib/http";
import { mergeRoles, parseRegistry, REGISTRY_DOCUMENTS } from "@/lib/knowledge/registry";
import { channelCanonTitle } from "@/lib/youtube-process/channel-style";
import type { RequestActor } from "./auth";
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
export const STAGE_DOCS = { plan: PLANNING, "topic-formula": PLANNING, retitle: [PACKAGING] } satisfies Record<string, StageDoc[]>;

const unavailable = () => new ApiError(503, "STAGE_DOCS_UNAVAILABLE", "이 단계에서 읽을 문서를 열지 못했어요. 잠시 뒤 다시 해 주세요.");

/** The card's 「먼저 끝까지 열 문서」 lines: each role's document from the role table, then the project's 채널 정본 when it has one. */
export async function stageDocLines(supabase: RequestActor["supabase"], stage: keyof typeof STAGE_DOCS, projectId: string) {
  const [registries, { card }] = await Promise.all([supabase.from("os_documents").select("id,content_md").in("id", REGISTRY_DOCUMENTS), projectCard(projectId)]);
  if (registries.error) throw unavailable();
  const roles = mergeRoles([...(registries.data ?? [])].sort((a, b) => REGISTRY_DOCUMENTS.indexOf(a.id) - REGISTRY_DOCUMENTS.indexOf(b.id))
    .map(row => parseRegistry(String(row.content_md ?? ""))));
  const wanted = STAGE_DOCS[stage].map(doc => ({ ...doc, id: roles.find(role => role.key === doc.role)?.id }));
  const [docs, channel] = await Promise.all([
    supabase.from("os_documents").select("id,title").in("id", wanted.flatMap(doc => doc.id ? [doc.id] : [])).neq("status", "archived"),
    card ? supabase.from("os_documents").select("id,title").eq("title", channelCanonTitle(card.name)).neq("status", "archived").order("updated_at", { ascending: false }).limit(1) : null,
  ]);
  if (docs.error || channel?.error) throw unavailable();
  const lines = wanted.map(({ role, id, read }) => {
    const doc = docs.data?.find(row => row.id === id);
    if (!doc) throw new ApiError(409, "STAGE_DOC_MISSING", `업무 라우팅·역할 색인의 「${role}」 문서를 찾지 못했어요(색인에 없거나 휴지통). 색인의 문서 번호를 확인해 주세요.`);
    return `- ${doc.title} (doc_id: ${doc.id}) — ${read}`;
  });
  const own = channel?.data?.[0];
  return [...lines, ...(own ? [`- ${own.title} (doc_id: ${own.id}) — 이 영상 채널의 정본입니다. 입구(주제 범위) · 제목과 표지 · 맺음의 권유 · 담당을 봅니다.`] : [])].join("\n");
}
