import { ApiError } from "@/lib/http";
import { myinCleanScript } from "@/lib/myin-script";
import { checkScriptBody } from "@/lib/youtube-script-check";
import { newsSpoken } from "@/lib/youtube-process/news-format";
import { createServiceSupabase } from "@/lib/supabase/server";
import { KNOWLEDGE_ATTACHMENT_BUCKET } from "@/lib/knowledge-attachments";
import { bracketLines, bracketMissing, mdSection } from "@/lib/youtube-script-steps";
import { checkScriptStyle, parseStyleRules, STYLE_RULES_TITLE, styleHitText, type StyleKeep } from "@/lib/youtube-script-style";
import type { RequestActor } from "./auth";
import { fixedDocIds, fixedDocProblem } from "./content-locations";
import { SCRIPT_CANON_KEYS } from "@/lib/content-locations";

export const SCRIPT_CANON = ["원고 공정 정본", "원고 구조 정본", "원고 말투 정본", "원고 검수 정본"];
/** The format canon of each 롱폼 형식 is found by its title prefix, so a new version (the title carries it) needs no change here. */
export const FORMAT_CANON_PREFIX = { pulling: "풀링형 롱폼", broll: "B-roll 에세이형 롱폼", key: "키형 롱폼" } as const;
/** 베마이 관점형 (대표 2026-12-14): 베이직한 마케팅 이야기의 집필 정본, found by title like the 형식 정본. */
export const BASIC_CANON_PREFIX = "베이직한 마케팅 이야기 — 관점형 원고 집필 정본";
/** 화자 설정집 (원리 영상의 「나」): who the speaker is — facts, temper, the anecdotes already told. Found by title like the 형식 정본. */
export const SPEAKER_DOC_PREFIX = "화자 설정집";
export const canonIds = () => (process.env.YOUTUBE_SCRIPT_CANON_IDS ?? "").split(",").map((value) => value.trim()).filter((id) => /^[0-9a-f-]{36}$/i.test(id));

/**
 * The four 원고 정본 (현재기준 is not one of them). Since 2026-12-16 they are team documents for 키풀링형 only, not canonical, so any status
 * but archived counts. Read by their pinned ids (콘텐츠 저장 위치, 2026-12-16 수정 요청), so a move or rename changes nothing; each is
 * returned under its canonical name. A pinned one that cannot be read says why, never falling back to another document of that title.
 * Before the four are pinned, by title as before.
 */
export async function scriptCanonRows(supabase: RequestActor["supabase"]) {
  const env = canonIds();
  const pinned = env.length ? env : await fixedDocIds(null).then(({ ids }) => SCRIPT_CANON_KEYS.map((key) => ids[key] ?? "")).catch(() => []);
  const ids = pinned.length === SCRIPT_CANON.length && pinned.every(Boolean) ? pinned : [];
  const query = supabase.from("os_documents").select("id,title,content_md,current_version");
  const { data, error } = await (ids.length ? query.in("id", ids) : query.in("title", SCRIPT_CANON)).neq("status", "archived");
  if (ids.length && !error) {
    const missing = ids.flatMap((id, index) => (data ?? []).some((doc) => doc.id === id) ? [] : [[SCRIPT_CANON[index], id]]);
    if (missing.length) {
      const why = await Promise.all(missing.map(async ([title, id]) => `「${title}」 ${await fixedDocProblem(id).catch(() => "열 수 없어요")}`));
      throw new ApiError(409, "SCRIPT_CANON_UNAVAILABLE", `원고 정본을 열지 못해 관문 1(정본 겹침)을 셀 수 없습니다: ${why.join(" · ")}`);
    }
    return ids.map((id, index) => ({ ...(data ?? []).find((doc) => doc.id === id)!, title: SCRIPT_CANON[index] }));
  }
  const docs = (data ?? []).filter((doc) => SCRIPT_CANON.includes(doc.title as string));
  if (error || docs.length !== SCRIPT_CANON.length || new Set(docs.map((doc) => doc.title)).size < SCRIPT_CANON.length)
    throw new ApiError(409, "SCRIPT_CANON_UNAVAILABLE", "원고 정본 네 편을 열지 못해 관문 1(정본 겹침)을 셀 수 없습니다. 잠시 뒤 다시 해 주세요.");
  return docs;
}
export async function scriptCanonDocs(supabase: RequestActor["supabase"]) {
  const docs = await scriptCanonRows(supabase);
  return Object.fromEntries(docs.map((doc) => [String(doc.title), String(doc.content_md ?? "")]));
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
  // 〔 〕 잠금 (대표 2026-12-16): a guess the owner has not settled never goes on to 제작 or the voice.
  const open = bracketLines(spoken);
  if (open.length) throw new ApiError(422, "SCRIPT_BRACKETS_OPEN", `${bracketMissing(open)}: ${open.slice(0, 5).join(" / ")}`);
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

const docText = async (title: string, prefix = false) => {
  const query = createServiceSupabase().from("os_documents").select("content_md").neq("status", "archived");
  const { data, error } = await (prefix ? query.like("title", `${title}%`) : query.eq("title", title)).order("updated_at", { ascending: false }).limit(1);
  if (error) throw new ApiError(503, "SCRIPT_CANON_UNAVAILABLE", `「${title}」 문서를 열지 못했어요. 잠시 뒤 다시 해 주세요.`);
  return String(data?.[0]?.content_md ?? "");
};

/** 원고 쓰는 순서 (대표 2026-12-15): the one-page map whose step table the 구성안 screen shows as its step bar. */
export const scriptStepsText = () => docText("원고 쓰는 순서", true);

/** 관점형 정본 for the GPT 검수: its body (0절 요약 · 1절 대표 확정) and, from the 전체 판 attached at its foot, 9-4 and 12절. */
export async function viewCanonText() {
  const body = await docText("관점형 정본 ", true);
  if (!body) return "";
  const link = [...body.matchAll(/knowledge-attachment:\?path=([^&)\s]+)/g)].at(-1)?.[1];
  if (!link) return body;
  const { data } = await createServiceSupabase().storage.from(KNOWLEDGE_ATTACHMENT_BUCKET).download(decodeURIComponent(link));
  const full = data ? await data.text() : "";
  const parts = [mdSection(full, "### 9-4."), mdSection(full, "## 12.")].filter(Boolean);
  return parts.length ? `${body}\n\n=== 전체 판에서 ===\n\n${parts.join("\n\n")}` : body;
}
