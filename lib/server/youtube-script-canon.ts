import { ApiError } from "@/lib/http";
import { myinCleanScript } from "@/lib/myin-script";
import { checkScriptBody } from "@/lib/youtube-script-check";
import { newsSpoken } from "@/lib/youtube-process/news-format";
import { createServiceSupabase } from "@/lib/supabase/server";
import { checkScriptStyle, parseStyleRules, STYLE_RULES_TITLE, styleHitText, type StyleKeep } from "@/lib/youtube-script-style";
import type { RequestActor } from "./auth";

export const SCRIPT_CANON = ["원고 공정 정본", "원고 구조 정본", "원고 말투 정본", "원고 검수 정본"];
/** The format canon of each 롱폼 형식 is found by its title prefix, so a new version (the title carries it) needs no change here. */
export const FORMAT_CANON_PREFIX = { pulling: "풀링형 롱폼", broll: "B-roll 에세이형 롱폼", key: "키형 롱폼" } as const;
/** 베마이 관점형 (대표 2026-12-14): 베이직한 마케팅 이야기의 집필 정본, found by title like the 형식 정본. */
export const BASIC_CANON_PREFIX = "베이직한 마케팅 이야기 — 관점형 원고 집필 정본";
/** 화자 설정집 (원리 영상의 「나」): who the speaker is — facts, temper, the anecdotes already told. Found by title like the 형식 정본. */
export const SPEAKER_DOC_PREFIX = "화자 설정집";
/** 관점형 정본 v0.4 (대표 2026-12-13 「말투가 부딪히면 이 문서가 앞선다」): one document whose versions keep its id. */
export const PERSPECTIVE_CANON_ID = "178c414c-dacf-4315-bfdd-9dccc54406bf";
export const canonIds = () => (process.env.YOUTUBE_SCRIPT_CANON_IDS ?? "").split(",").map((value) => value.trim()).filter((id) => /^[0-9a-f-]{36}$/i.test(id));

/** The four 원고 정본 (현재기준 is not one of them) by title. */
export async function scriptCanonRows(supabase: RequestActor["supabase"]) {
  const ids = canonIds();
  const query = supabase.from("os_documents").select("id,title,content_md,current_version");
  const { data, error } = await (ids.length ? query.in("id", ids).neq("status", "archived") : query.in("title", SCRIPT_CANON).eq("status", "canonical"));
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
export async function assertSpokenScript(supabase: RequestActor["supabase"], markdown: string, targetMinutes: number | null, news = false, keeps: Pick<StyleKeep, "line">[] = []) {
  const spoken = myinCleanScript(news ? newsSpoken(markdown) : markdown).spoken;
  const { issues } = checkScriptBody(spoken, targetMinutes, null, await scriptCanonText(supabase), false, news);
  if (issues.length) throw new ApiError(422, "SCRIPT_FORMAT_INVALID", `원고 형식 검사(관문 1)에서 걸린 곳 ${issues.length}건: ${issues.join(" / ")}`);
  const hits = checkScriptStyle(spoken, parseStyleRules(await styleRulesText()), keeps);
  if (hits.length) throw new ApiError(422, "SCRIPT_STYLE_INVALID", `말투 기계 검사에서 걸린 줄 ${hits.length}개: ${hits.map(styleHitText).join(" / ")}`);
}

/** 원고 말투 기계 검사 규칙 · 원고 쓰는 순서 (대표 2026-12-15): one OS document anyone on the team reads; none yet means no rule (no steps). */
export async function styleRulesText(title = STYLE_RULES_TITLE) {
  const { data, error } = await createServiceSupabase().from("os_documents").select("content_md").eq("title", title).neq("status", "archived").order("updated_at", { ascending: false }).limit(1);
  if (error) throw new ApiError(503, "SCRIPT_STYLE_RULES_UNAVAILABLE", `「${title}」 문서를 열지 못했어요. 잠시 뒤 다시 해 주세요.`);
  return String(data?.[0]?.content_md ?? "");
}
