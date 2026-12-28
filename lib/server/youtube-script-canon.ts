import { ApiError } from "@/lib/http";
import { actingLines, actingMissing, myinCleanScript, skippedMissing } from "@/lib/myin-script";
import { checkScriptBody, scriptTooShort } from "@/lib/youtube-script-check";
import { newsSpoken } from "@/lib/youtube-process/news-format";
import { createServiceSupabase } from "@/lib/supabase/server";
import { KNOWLEDGE_ATTACHMENT_BUCKET } from "@/lib/knowledge-attachments";
import { bracketLines, bracketMissing, mdSection } from "@/lib/youtube-script-steps";
import { checkScriptStyle, parseStyleRules, STYLE_RULES_TITLE, styleHitText, type StyleKeep } from "@/lib/youtube-script-style";
import type { RequestActor } from "./auth";
import { roleDoc, roleDocs } from "./canon-roles";

// Every canon here is found by its role in the 업무 라우팅·역할 색인 (lib/server/canon-roles.ts), never by title (대표 2026-12-17).
/** The four 키풀링 원고 정본 — 공정 · 구조 · 말투 · 검수, in that order (현재기준 is not one of them). Team documents since 2026-12-16. */
export const SCRIPT_CANON_ROLES = ["youtube.writing", "youtube.structure", "script.voice", "youtube.editing"] as const;
/** The 형식 정본 of each 롱폼 형식. */
export const FORMAT_ROLE = { pulling: "youtube.format.pulling", broll: "youtube.format.broll", key: "youtube.format.key", news: "youtube.format.pulling-news" } as const;
/** 관점형 정본 — the one canon a 관점형 원고 is written from (대표 2026-12-16). */
export const VIEW_CANON_ROLE = "youtube.writing-view";
/** 「[공통] 집필 — 관점 전달형」 (대표 2026-12-21; key kept from its first name, B-roll 에세이): a B-roll 에세이형 원고 is written from it; 관점형 only where its 9절 points. */
export const BROLL_WRITING_ROLE = "youtube.writing-broll";
/** 베마이 관점형 (대표 2026-12-14): 베이직한 마케팅 이야기의 집필 보충. */
export const BASIC_CANON_ROLE = "youtube.basic-writing";
/** 화자 설정집 (원리 영상의 「나」): who the speaker is — facts, temper, the anecdotes already told. */
export const SPEAKER_ROLE = "youtube.speaker";
/** 베이직 화자·페르소나 (대표 2026-12-21 「추천대로해」): who speaks in a 베마이 관점형 — opened beside SPEAKER_ROLE, which still sorts 실제 from 설정. */
export const BASIC_SPEAKER_ROLE = "youtube.basic-speaker";

/** The four 원고 정본 with their bodies, 공정 first. */
export const scriptCanonRows = (supabase: RequestActor["supabase"]) => roleDocs(supabase, SCRIPT_CANON_ROLES, true);
/** Each 원고 정본's body by its role. */
export async function scriptCanonDocs(supabase: RequestActor["supabase"]) {
  const docs = await scriptCanonRows(supabase);
  return Object.fromEntries(SCRIPT_CANON_ROLES.map((role, at) => [role, String(docs[at].content_md ?? "")])) as Record<(typeof SCRIPT_CANON_ROLES)[number], string>;
}
/** The four 원고 정본 that the 관문 1 정본 겹침 count compares a script against. */
export const scriptCanonText = async (supabase: RequestActor["supabase"]) => Object.values(await scriptCanonDocs(supabase)).join("\n");

/**
 * 관문 1 body rules on the 원고 as it will be spoken, whoever wrote it last (원고 검수 정본 §7: a paragraph a person edited
 * runs 관문 1 again). The AI's own submission is counted in full when it arrives; this covers the 구성안 editor.
 */
/** 최신정보형 (news): only its 낭독 lines are checked, with its own sentence rule in place of 80~300자 — as the 구성안 screen checks it. */
/** `view`: 관점형 원고 keep only the 제출 형식 rules here; their 말투 is the 말투 기계 검사 below (대표 2026-12-16). */
export async function assertSpokenScript(supabase: RequestActor["supabase"], markdown: string, targetMinutes: number | null, news = false, keeps: Pick<StyleKeep, "line">[] = [], view = false) {
  const spoken = myinCleanScript(news ? newsSpoken(markdown) : markdown).spoken;
  // 0줄은 통과가 아니다 (대표 2026-12-15): a 원고 the check read no 낭독 line of is refused, not waved through.
  if (markdown.trim() && !spoken.some(line => line.trim())) throw new ApiError(422, "SCRIPT_NOT_READ", "원고에서 낭독 줄을 하나도 읽지 못했어요. 낭독할 문장을 넣어 주세요.");
  // 읽을 문장 빠짐 (요청 2026-12-28): a sentence the voice takes for a note is said here, not found out by ear.
  const skipped = skippedMissing(news ? newsSpoken(markdown) : markdown);
  if (skipped) throw new ApiError(422, "SCRIPT_LINES_SKIPPED", skipped);
  // 〔 〕 잠금 (대표 2026-12-16): a guess nobody has settled never goes on to 제작 or the voice.
  const open = bracketLines(spoken);
  if (open.length) throw new ApiError(422, "SCRIPT_BRACKETS_OPEN", `${bracketMissing(open)}: ${open.slice(0, 5).join(" / ")}`);
  const acting = actingLines(spoken);
  if (acting.length) throw new ApiError(422, "SCRIPT_ACTING_NOTE", `${actingMissing(acting)}: ${acting.slice(0, 5).map((l) => l.line.slice(0, 80)).join(" / ")}`);
  const short = news ? "" : scriptTooShort(spoken, targetMinutes);
  if (short) throw new ApiError(422, "SCRIPT_TOO_SHORT", short);
  const { issues } = checkScriptBody(spoken, targetMinutes, null, view ? "" : await scriptCanonText(supabase), false, news, view);
  if (issues.length) throw new ApiError(422, "SCRIPT_FORMAT_INVALID", `원고 형식 검사(관문 1)에서 걸린 곳 ${issues.length}건: ${issues.join(" / ")}`);
  const hits = checkScriptStyle(spoken, parseStyleRules(await styleRulesText()), keeps);
  if (hits.length) throw new ApiError(422, "SCRIPT_STYLE_INVALID", `말투 기계 검사에서 걸린 줄 ${hits.length}개: ${hits.map(styleHitText).join(" / ")}`);
}

/** 원고 말투 기계 검사 규칙 (대표 2026-12-15): one OS document anyone on the team reads; none yet means no style rule. */
export async function styleRulesText() {
  const { data, error } = await createServiceSupabase().from("os_documents").select("content_md").eq("title", STYLE_RULES_TITLE).neq("status", "archived").order("updated_at", { ascending: false }).limit(1);
  if (error) throw new ApiError(503, "SCRIPT_STYLE_RULES_UNAVAILABLE", "말투 기계 검사 규칙 문서를 열지 못했어요. 잠시 뒤 다시 해 주세요.");
  return String(data?.[0]?.content_md ?? "");
}

// `part`: the title only has to hold these words, so a tag in front (「[지도] 원고 쓰는 순서」, renamed 12-17) still finds it.
const docText = async (title: string, part = false) => {
  const query = createServiceSupabase().from("os_documents").select("content_md").neq("status", "archived");
  const { data, error } = await (part ? query.like("title", `%${title}%`) : query.eq("title", title)).order("updated_at", { ascending: false }).limit(1);
  if (error) throw new ApiError(503, "SCRIPT_CANON_UNAVAILABLE", `「${title}」 문서를 열지 못했어요. 잠시 뒤 다시 해 주세요.`);
  return String(data?.[0]?.content_md ?? "");
};

/** 원고 쓰는 순서 (대표 2026-12-15): the one-page map whose step table the 구성안 screen shows as its step bar. */
export const scriptStepsText = () => docText("원고 쓰는 순서", true);

/** 관점 전달형 집필 정본's body, for the GPT 검수 of a B-roll 에세이형 원고. */
export const brollWritingText = async () => String((await roleDoc(createServiceSupabase(), BROLL_WRITING_ROLE, true)).content_md ?? "");

/** 관점형 정본 for the GPT 검수: its body (0절 요약 · 1절 대표 확정) and, from the 전체 판 attached at its foot, 9-4 and 12절. */
export async function viewCanonText() {
  const body = String((await roleDoc(createServiceSupabase(), VIEW_CANON_ROLE, true)).content_md ?? "");
  if (!body) return "";
  const link = [...body.matchAll(/knowledge-attachment:\?path=([^&)\s]+)/g)].at(-1)?.[1];
  if (!link) return body;
  const { data } = await createServiceSupabase().storage.from(KNOWLEDGE_ATTACHMENT_BUCKET).download(decodeURIComponent(link));
  const full = data ? await data.text() : "";
  const parts = [mdSection(full, "### 9-4."), mdSection(full, "## 12.")].filter(Boolean);
  return parts.length ? `${body}\n\n=== 전체 판에서 ===\n\n${parts.join("\n\n")}` : body;
}
