// 유튜브 공정 v1 stage records (지시서 6-1 · 6-2): 기획안 · 구성안 · 제작 · 업로드 (+ SEO 칼럼, 2026-10-25), one child record each under the project.
// Rules here are shared by the API, the screens and the demo store.
import type { NewsClip } from "./news-format.ts";
import type { CanonTrace } from "./canon-trace";
import type { YpPdCheck } from "./pd-check";
import type { StyleKeep } from "../youtube-script-style.ts";
import type { ScriptStepNotes } from "../youtube-script-steps.ts";
import type { YpReviewer } from "./reviewers";
import type { YpKind, YpRef, YpRole } from "./project";
import type { YpSource } from "./sources";
import type { YpFit } from "./direction";
import type { ThumbSavedEdit } from "./thumb-edit.ts";
import { isRedFrame, isSpecFrame, THUMB_STYLES, thumbLayout, type ThumbExtra, type ThumbFrameKind, type ThumbLook, type ThumbNumberLabel } from "./thumb-style.ts";
import type { AdResult } from "./ad-results";
import type { CardDraft, CardFormatId } from "../cardnews/formats.ts";
import { narrationFromMarkdown } from "../youtube-narration-document.ts";
import { BROLL_CHARS_PER_MINUTE } from "../youtube-script-check.ts";

export type YpStageKind = "plan" | "outline" | "make" | "upload" | "column" | "shortTopics" | "shortScript" | "review2" | "screenCheck" | "topicResearch" | "cards";
export const STAGE_RECORD: Record<YpStageKind, { recordType: "content_package" | "content_script"; key: "packageKind" | "scriptKind"; value: string; title: string }> = {
  plan: { recordType: "content_package", key: "packageKind", value: "yp_plan", title: "기획안" },
  outline: { recordType: "content_script", key: "scriptKind", value: "yp_outline", title: "구성안" },
  make: { recordType: "content_package", key: "packageKind", value: "yp_make", title: "제작" },
  upload: { recordType: "content_package", key: "packageKind", value: "yp_upload", title: "업로드" },
  column: { recordType: "content_package", key: "packageKind", value: "yp_column", title: "SEO 칼럼" },
  shortTopics: { recordType: "content_package", key: "packageKind", value: "yp_short_topics", title: "숏폼 주제 후보" },
  shortScript: { recordType: "content_package", key: "packageKind", value: "yp_short_script", title: "숏폼 대본" },
  review2: { recordType: "content_package", key: "packageKind", value: "yp_review2", title: "두 번째 검수" },
  screenCheck: { recordType: "content_package", key: "packageKind", value: "yp_screen_check", title: "화면 자동 검사" },
  cards: { recordType: "content_package", key: "packageKind", value: "yp_cards", title: "카드뉴스" },
  topicResearch: { recordType: "content_package", key: "packageKind", value: "yp_topic_research", title: "롱폼 주제 후보" },
};
/** The AI's own note on a plan or 주제 찾기 result, and the plan's 전달 사항 it lands in (대표 2026-12-17: 「메모 2000자 제한 풀자」). */
export const AI_NOTE_MAX = 20_000;
export const SLOTS = ["A", "B", "C"] as const;
export type YpSlot = (typeof SLOTS)[number];
/** Row i of the title or thumbnail list: A · B · C, then 예비. */
export const slotOf = (index: number): YpSlot | "예비" => index < SLOTS.length ? SLOTS[index] : "예비";

/** pick: a 롱폼 애니메이션 썸네일 picked from the AI's candidates — which picture, the copy and its blue word set on it, and what A and B
 *  differ in (카피 · 그림 · 배치) — so 제작 can set it again. path is then the composite PNG. */
export interface YpThumbPick { candidate: string; accent?: string; diff?: "카피" | "그림" | "배치"; frame?: ThumbFrameKind; flip?: boolean; extras?: ThumbExtra[]; kickerAt?: { x: number; y: number }; look?: ThumbLook; label?: ThumbNumberLabel; kickerInk?: "black" }
/** The frame a picked thumbnail was made in, carried into 제작's 다듬기 (인물형 2026-11-24) — with a collage's 이름표 (2026-11-29) and its 속마음 spot (2026-12-06). */
export const pickFrame = (pick?: YpThumbPick | null) => pick?.frame ? { frame: pick.frame, ...(pick.frame === "person" && pick.flip ? { flip: true } : {}),
  ...(pick.frame === "collage" && pick.extras?.length ? { extras: pick.extras } : {}), ...((pick.frame === "collage" || isSpecFrame(pick.frame)) && pick.kickerAt ? { kickerAt: pick.kickerAt } : {}),
  ...(pick.frame === "collage" && pick.look ? { look: pick.look } : {}), ...(isRedFrame(pick.frame) && pick.label ? { label: pick.label } : {}), ...(isRedFrame(pick.frame) && pick.kickerInk ? { kickerInk: pick.kickerInk } : {}) } : {};
export interface YpThumb { id: string; mode: "img" | "text"; path?: string; screen?: string; copy?: string; pick?: YpThumbPick; source?: YpSource; fit?: YpFit }
export interface YpPick { title: string; thumb: YpThumb | null }
/** One national figure the staff AI read from KOSIS for the 기획안 (owner decision 2026-11-01): the PD keeps or removes it,
 *  and the 원고 and the 설명란 [인용 및 출처] use it as written. */
export interface YpStat { fact: string; value: string; unit: string; period: string; table: string; organization: string; sourceUrl: string }
/** 롱폼 형식 = 화면 만드는 방식 · 빠르기 (원고 공정 정본 §10, 대표 2026-11-24). 풀링형(pulling) = 원리 하나를 쉽게 푸는 낭독형,
 *  관점 전달형(broll, 대표 2026-11-29) = 대표가 찍은 실사 영상 위의 1인칭 에세이 낭독(화면은 클립 창고). keypulling · key = 2026-12-22 전에
 *  고르던 키풀링형 · 키형: 그날부터 목적은 주제에서 한 번만 고르고(YpRole) 형식은 영상의 모습만 뜻해, 이미 만든 영상에만 남은 값이다. */
export type YpFormat = "keypulling" | "pulling" | "broll" | "key";
export const ypFormat = (plan: Pick<YpPlan, "format"> | null | undefined): YpFormat => plan?.format === "pulling" || plan?.format === "broll" || plan?.format === "key" ? plan.format : "keypulling";
/** Read at the 낭독형 pace (풀링형 · B-roll 에세이형): length estimates and the manuscript check. */
export const ypNarrated = (plan: Pick<YpPlan, "format"> | null | undefined) => ypFormat(plan) === "pulling" || ypFormat(plan) === "broll";
/** The reading pace a 원고 is measured at: B-roll 에세이형 is the calm one (대표 2026-11-30), 풀링형 낭독 D, else 키-풀링형. */
export type YpPace = boolean | "broll";
export const ypPace = (plan: Pick<YpPlan, "format"> | null | undefined): YpPace => ypFormat(plan) === "broll" ? "broll" : ypNarrated(plan);
/** 풀링형의 두 갈래 (풀링형 정본 v0.9, 대표 2026-11-29): 관점형 = 옆에서 이야기하듯(기본, 정본 §0~§7), 강의형 = 번호 마디 6~9개(정본 v1.0 §8, 6편 시험 2026-12-05).
 *  null = 풀링형이 아님. PD가 고르지 않았으면 관점형. */
export type YpPullStyle = "view" | "lecture" | "basic" | "news";
/** news = 최신정보형 (대표 2026-12-14, 「최신정보형 정본」): 권위자·공식 인물의 말을 원어 클립 · 번역 자막으로 보여 주고 대표 관점으로 푼다. 브랜디액션
 *  채널에만 쓰고, 이 날부터 강의형 대신 고른다(강의형으로 이미 만든 영상은 그대로). */
export const PULL_STYLE_NAME: Record<YpPullStyle, string> = { view: "관점형", lecture: "강의형", basic: "베마이 관점형", news: "최신정보형" };
/** basic = 베마이 관점형 (대표 2026-12-14 「베이직한 마케팅 이야기는 별도 정본이 있어」): 베이직한 마케팅 이야기 채널 전용. 풀링형 관점형을 바탕으로
 *  「베이직한 마케팅 이야기 — 관점형 원고 집필 정본」이 앞서고, 관점형처럼 쇼릴 · 잠깐 멈춤이 없다. */
export const ypPullStyle = (plan: Pick<YpPlan, "format" | "pullStyle"> | null | undefined): YpPullStyle | null =>
  ypFormat(plan) !== "pulling" ? null : plan?.pullStyle === "lecture" || plan?.pullStyle === "basic" || plan?.pullStyle === "news" ? plan.pullStyle : "view";
/** 「[공통] 집필 — 관점형」으로 쓰는 원고: 2026-12-15에는 관점형·최신정보형·베마이형 풀링과 B-roll 에세이형이었고, 대표 2026-12-17
 *  「관점형으로 바꾸기」부터 키풀링형 · 키형도 같다(정본 3절 「목적별 차이」만 목적에 따라 다름). 옛 풀링형 강의형만 남는다.
 *  B-roll 에세이형은 2026-12-21부터 「[공통] 집필 — 관점 전달형」으로 쓰지만, 관점 한 장 · 〔 〕 잠금 · 검수 관문 7~10은 같다. */
/** 풀링 r16 HTML 엔진 (2026-12-21, 브랜디액션 전용 · 시험): a 관점형 풀링 video drawn by the r16 engine on a render PC that has it.
 *  The 원고 is the same 관점형 원고; only the screen differs. */
//  최신정보형 too (대표 2026-12-21 「정보형도 바로 진행」): its clips come from 클립 준비, the engine places them.
export const ypR16 = (plan: Pick<YpPlan, "format" | "pullStyle" | "engine"> | null | undefined) => (ypPullStyle(plan) === "view" || ypPullStyle(plan) === "news") && plan?.engine === "r16";
export const ypViewFamily = (plan: Pick<YpPlan, "format" | "pullStyle"> | null | undefined) => ypPullStyle(plan) !== "lecture";
/** 원고 잠금 (요청 2026-12-28 「한 장이 확인 전이면 원고를 쓸 수 없다」): while the 구성안 is being written, a 원고 that goes by the 관점 한 장 waits for its
 *  확인 — typed, pasted, put back from a version or changed by a 수정안 alike. After 제작 has begun it stays open, as before. */
export const ypScriptLocked = (stage: string, kind: string | null | undefined, plan: Pick<YpPlan, "format" | "pullStyle"> | null | undefined, outline: { viewpoint?: { confirmedAt?: string } } | null | undefined) =>
  stage === "outline" && kind === "anim" && ypViewFamily(plan) && !outline?.viewpoint?.confirmedAt;
export const SCRIPT_LOCKED = "관점 한 장을 확인해야 원고를 쓰거나 고칠 수 있어요. 위 「관점 한 장」을 읽고 「확인」을 눌러 주세요.";
/** The purpose an old 기획안's 형식 carried, for a video made before the purpose was picked on 주제: 키형 → 키콘텐츠, 키풀링형 → 키풀링 콘텐츠, else 풀링 콘텐츠. */
export const ypPurposeDefault = (plan: Pick<YpPlan, "format"> | null | undefined): YpRole => ypFormat(plan) === "key" ? "판매형" : ypFormat(plan) === "keypulling" ? "전환형" : "유입형";
type RoleOf = { role?: string; confirmedAt?: string } | null | undefined;
const asRole = (role: string | null | undefined) => role && role in PURPOSE_NAME ? role as YpRole : null;
/** 영상 목적 for a new 관점 한 장 (대표 2026-12-22 「처음에 한 번만 고르고」): the one picked on 주제; a video from before that reads its page, then its old 형식. */
export const ypPurposeNow = (role: YpRole | null | undefined, plan: Pick<YpPlan, "format"> | null | undefined, page?: RoleOf): YpRole =>
  role ?? asRole(page?.role) ?? ypPurposeDefault(plan);
/** The one 영상 목적 the 원고, the GPT 검수 and the 기획표 read: a confirmed 관점 한 장 keeps the purpose it was confirmed for. */
export const ypPurpose = (role: YpRole | null | undefined, plan: Pick<YpPlan, "format"> | null | undefined, page?: RoleOf): YpRole =>
  (page?.confirmedAt ? asRole(page.role) : null) ?? ypPurposeNow(role, plan, page);

/** 영상 형식 = 영상의 모습 (대표 2026-12-22): what a 기획안 picks. null = nothing picked yet (an old 키풀링형 · 키형 was a purpose, not a look). */
export type YpLook = "view" | "news" | "broll" | "basic" | "lecture";
export const LOOK_NAME: Record<YpLook, string> = { view: "관점형", news: "최신정보형", broll: "관점 전달형", basic: "베마이 관점형", lecture: "강의형" };
export const LOOK_LINE: Record<YpLook, string> = { view: "원리 하나를 근거로 설득하는 설명 영상", news: "권위자의 말을 클립으로 보여 주고 관점으로 푸는 영상", broll: "실사 화면에 관점을 담담하게 건네는 에세이 영상",
  basic: "검은 바탕에 가운데 문장과 캐릭터로 푸는 마케팅 이야기", lecture: "번호 마디로 원리를 차례로 푸는 영상(예전 형식)" };
export const ypLook = (plan: Pick<YpPlan, "format" | "pullStyle"> | null | undefined): YpLook | null => ypFormat(plan) === "broll" ? "broll" : ypPullStyle(plan);
export const lookPlan = (look: YpLook): Pick<YpPlan, "format" | "pullStyle"> => look === "broll" ? { format: "broll" } : { format: "pulling", pullStyle: look };
/** 키콘텐츠는 관점형 화면으로만 만든다 (대표 2026-12-22 가안); 베이직한 마케팅 이야기의 관점형은 베마이 관점형이다. */
const saleLook = (look: YpLook) => look === "view" || look === "basic";
/** The looks a channel offers for a purpose: 최신정보형 only on the 기본 채널, 관점 전달형 only where the channel card's 롱폼 기본 형식 is it, 베마이 관점형 alone on its channel. */
export const ypLooks = (longform: string | undefined, home: boolean, role?: YpRole | null): YpLook[] => (longform === "basic" ? ["basic"] as YpLook[]
  : ["view", ...(home ? ["news"] : []), ...(longform === "broll" ? ["broll"] : [])] as YpLook[]).filter(look => role !== "판매형" || saleLook(look));
/** The look a 기획안 starts on: 풀링 = the channel's own, 키풀링 · 키 = 관점형. No purpose yet on a 관점형 channel = none, so the old 키풀링형 · 키형 drafts ask. */
export const startLook = (longform: string | undefined, role?: YpRole | null): YpLook | null => longform === "basic" ? "basic"
  : longform === "broll" && (role ?? "유입형") === "유입형" ? "broll" : role || longform === "pulling" ? "view" : null;
/** The 화면 엔진 a 기획안 not yet confirmed stands on (대표 2026-12-29 「레드 컬러가 기본 스타일」): on the 기본 채널 a 관점형 video starts on r16 whatever its purpose,
 *  which draws in 브랜디액션's red, and what the PD picked stays. Another channel has no such choice, so a video moved there leaves r16. */
export const startEngine = (plan: Pick<YpPlan, "format" | "pullStyle" | "engine">, role: YpRole | null | undefined, home: boolean): YpPlan["engine"] =>
  !home ? undefined : plan.engine ?? (role && ypPullStyle(plan) === "view" ? "r16" : undefined);
/** Why the purpose or the look still holds the 기획안 컨펌 of a 롱폼, or "". */
export function lookMissing(kind: YpKind | null | undefined, role: YpRole | null | undefined, plan: Pick<YpPlan, "format" | "pullStyle">) {
  if (kind !== "anim" && kind !== "live") return "";
  if (!role) return "주제에서 영상 목적(풀링 · 키풀링 · 키)을 골라 주세요";
  if (kind === "live") return "";
  const look = ypLook(plan);
  if (!look) return "영상 형식을 골라 주세요";
  return role === "판매형" && !saleLook(look) ? `키콘텐츠는 관점형으로만 만들어요. ${LOOK_NAME[look]} 말고 관점형을 골라 주세요` : "";
}
/** A video already past 기획안 whose purpose and 형식 disagree: the 담당자 is asked which one is right, nothing is changed for them. "" = they agree. */
export function purposeClash(role: YpRole | null | undefined, plan: Pick<YpPlan, "format" | "pullStyle"> | null | undefined) {
  if (!role) return "";
  const look = ypLook(plan), old = ypPurposeDefault(plan);
  if (!look) return old === role ? "" : `주제에서 고른 목적은 ${PURPOSE_NAME[role]}인데, 기획안의 예전 형식은 ${PURPOSE_NAME[old]}용이에요`;
  return role === "판매형" && !saleLook(look) ? `주제에서 고른 목적은 ${PURPOSE_NAME[role]}인데, 기획안의 영상 형식은 ${LOOK_NAME[look]}이에요(키콘텐츠는 관점형으로만 만들어요)` : "";
}
/** 키 세 포맷 (관점형 정본 3절 「키 세 포맷 짜임」, 대표 2026-12-22): which order a 키콘텐츠 원고 follows. The orders themselves stay in the 정본. */
export type YpKeyForm = "method" | "cause" | "compare";
export const KEY_FORMS: Record<YpKeyForm, { name: string; line: string }> = { method: { name: "방법형", line: "어떻게 찾지?" }, cause: { name: "원인형", line: "해 봤는데 왜 아직도 모르지?" }, compare: { name: "비교형", line: "다른 검사와 뭐가 다르지?" } };
/** Nobody picked one = 방법형, the 정본's 기본. */
export const keyFormOf = (form: YpKeyForm | null | undefined): YpKeyForm => form ?? "method";
/** The line the 관점 한 장 · 원고 cards carry for a 키콘텐츠 ("" for the others). */
export const keyFormLine = (role: string, form: YpKeyForm | null | undefined) => role !== "판매형" ? ""
  : `이 편은 ${KEY_FORMS[keyFormOf(form)].name}입니다${form ? "" : "(담당자가 아직 고르지 않아 기본인 방법형으로 봅니다)"}. 「[공통] 집필 — 관점형」 3절 「키 세 포맷 짜임」의 그 순서로 씁니다.`;
/** Why the 관점 한 장 on screen was made for something else (the purpose or the 키 포맷 changed after it), or "". */
export function pageMismatch(purpose: YpRole, form: YpKeyForm | null | undefined, page: { role?: string; keyForm?: YpKeyForm } | null | undefined) {
  if (!page) return "";
  if (page.role && page.role !== purpose) return `이 한 장은 ${purposeName(page.role)}로 만들었는데, 지금 목적은 ${PURPOSE_NAME[purpose]}예요`;
  return purpose === "판매형" && keyFormOf(page.keyForm) !== keyFormOf(form) ? `이 한 장은 ${KEY_FORMS[keyFormOf(page.keyForm)].name}으로 만들었는데, 지금 고른 포맷은 ${KEY_FORMS[keyFormOf(form)].name}이에요` : "";
}
/** 영상 목소리 (대표 2026-12-07, 시안 C): 롱폼 어느 형식이든 B-roll 목소리 모델을 밝게 읽은 목소리를 고를 수 있다. 빠르기 · 쉼은 형식 그대로
 *  (풀링형 · 키형 · 키풀링형 = 낭독 D, B-roll 에세이형 = 1배 · 긴 쉼). null = 그 형식의 기본(B-roll 에세이형은 차분한 B-roll 목소리). */
// m2 · l2 = 유튜브 공통 음성 로직 정본 (대표 2026-12-12): the B-roll model read a whole paragraph at once, picked by its transcript, nothing stretched.
export type YpVoiceStyle = "base" | "bright" | "m2" | "l2" | "calm" | "plain" | "plain105";
/** 통일판 (대표 2026-12-13 「풀링 키풀링 할 거 없이 이 버전으로 음성 통일하자」): every longform reads in m2, whatever an older 기획안 picked —
 *  except B-roll 에세이형, which reads in 담백판 (대표 2026-12-21: 차분판 「음성이 너무 차분한 것 같애」 → 견본 B 「B안으로 하되 속도는 지금 차분판
 *  속도 그대로」: 할 말은 하는 사람처럼 담백하고 또렷하게 · 화내지 않고, 1.0배, 쉼은 통일판과 같음, 문장별 연기 지시 없음). A new style name, so
 *  no 차분판 paragraph is lent to it (voiceDonors). A voice already made keeps its own style (the render PC's voice_style.txt).
 *  관점형 reads in 담백판 at 1.05 (대표 2026-12-23 「담백판 1.05배로 하자」, three samples of 「애매한 재능이 잔인한 이유」), also without 문장별 연기 지시;
 *  베마이 관점형 and 최신정보형 too (대표 같은 날 「1.05로 맞추기」), and 베이직한 생각 stays at 1.0 whatever the look (대표 2026-12-23 「베이직한 생각만 1.0 그대로」).
 *  channelLongform: the channel card's 롱폼 기본 형식 — "broll" is 베이직한 생각. */
export const ypVoiceStyle = (plan: Pick<YpPlan, "format" | "pullStyle"> | null | undefined, channelLongform?: string): "m2" | "plain" | "plain105" =>
  ypFormat(plan) === "broll" ? "plain" : !ypPullStyle(plan) || ypPullStyle(plan) === "lecture" ? "m2" : channelLongform === "broll" ? "plain" : "plain105";
/** gives: what that video does for its viewers (해 주는 일, 영상 방향 2026-12-22). */
export type YpPlanRef = YpRef & { gives?: string };
export interface YpPlan {
  titles: { id: string; text: string; source?: YpSource; fit?: YpFit }[]; thumbs: YpThumb[];
  /** 영상 흐름 목차 (flow.ts), as markdown; never needed for the 컨펌. */
  flow?: string;
  opening: string; body: string; closing: string; note: string; extraRefs: YpPlanRef[]; stats?: YpStat[]; format?: YpFormat; pullStyle?: YpPullStyle; voiceStyle?: YpVoiceStyle; engine?: "base" | "r16";
  /** The staff AI's last draft: who made it, and (when the PD had already written) the draft waiting beside the fields. */
  /** lack: 「참고 영상 부족」 — every stage was searched and too few videos passed, so the AI made no title or copy. */
  ai?: { by: string; model: string; at: string; jobId: string; patterns?: YpPatterns; lack?: string };
  aiDraft?: Pick<YpPlan, "titles" | "thumbs" | "opening" | "body" | "closing" | "note" | "stats">;
  /** Copied when the 기획안 컨펌 is OK: the A · B · (C) pairs that later screens compare against. */
  confirmed?: { at: string } & Partial<Record<YpSlot, YpPick>>;
}
export interface YpScriptVersion { v: number; at: string; by: string; md: string; why: "manual" | "ai" | "make" | "restore" | "kept"; model?: string; trace?: CanonTrace[] }
/**
 * 구간 의견 (수정 요청 2026-11-12): a passage of the 원고 with a comment on it, written in 의견 모드. The quote and a little text on
 * each side find the passage again; only 「반영」 changes the 원고, and only when the passage is found once.
 */
/** gate · reason: the GPT 검수 지적 the decision answers (2026-12-17), so 내 AI reads why, not only the suggestion. */
export interface ReviewDecision { key: string; issue: string; action: "adopt" | "revise" | "ignore"; gate?: number; reason?: string }
export interface YpScriptNote {
  decision?: ReviewDecision;
  id: string; quote: string; before: string; after: string; text: string;
  /** The 원고 version the comment was written on (0 = before any version was kept). */
  v: number; by: string; at: string;
  state: "open" | "proposed" | "applied" | "dismissed";
  proposal?: { text: string; why: string; by: string; model: string; at: string; jobId: string };
  appliedAt?: string;
  /** 지난 안 (2026-12-17): set aside because this note's passage went to 내 AI or into the 원고 with another note (its id). */
  past?: string;
  /** A note made of several on one paragraph, sent to 내 AI as one passage. */
  members?: string[];
}
export interface YpOutline {
  spec: { runtimeMin: number | null; res: string; fps: string; ratio: string };
  script: string; versions: YpScriptVersion[];
  notes?: YpScriptNote[];
  /** 최신정보형 클립 준비: per [클립 n], the address and part the render PC takes (news-format.ts). */
  clips?: NewsClip[];
  /** PD 체크표: the PD's eleven-line check of the 원고 (one, the newest; its key says which 원고 it was). */
  pdCheck?: YpPdCheck;
  /** 말투 기계 검사: 낭독 lines the owner kept as they are, with who and when. */
  styleKeeps?: StyleKeep[];
  /** 원고 쓰는 순서: 7단계 읽은 절 and 8단계 따로 검사, written before 다음: 제작 (관점형 원고 goes by records instead). */
  stepNotes?: ScriptStepNotes;
  /** 키 세 포맷 picked for a 키콘텐츠, before the 관점 한 장 is confirmed; absent = 「아직 안 고름」 (방법형으로 봄). */
  keyForm?: YpKeyForm;
  /** 6단계 관점 한 장 (관점형 정본 4절, 대표 2026-12-16): the page before the 원고 — made by the AI or typed — and the owner's 확인,
   *  which opens 「내 AI로 원고 쓰기」 and goes with the job. Changing the page takes the 확인 off. */
  viewpoint?: { md: string; by: string; at: string; model?: string; jobId?: string; trace?: CanonTrace[]; confirmedAt?: string; confirmedBy?: string; role?: string;
    /** The 키 세 포맷 the page was written for (키콘텐츠 only). */
    keyForm?: YpKeyForm;
    /** 영상 QA 5/7: the 개념어 쌍 the owner picked from the page's 보기; the 원고 card gets only this one. */
    pair?: string };
  /** The staff AI's working notes behind its draft (원고 공정 정본 §8-2): kept for reading, not edited. */
  ai?: { trace?: CanonTrace[]; jobId: string; model: string; at: string; by: string; materials: string; axis: string; design: string; review: string; canonBundle: string; suggestions: string[]; head?: string };
}
export type YpMakeStatus = "prep" | "shoot" | "edit" | "done";
export interface YpFinalUpload { v: number; at: string; by: string; path: string; name: string; bytes: number }
export interface YpMake {
  editDue: string; status: YpMakeStatus; statusAt: Partial<Record<YpMakeStatus, string>>;
  /** 업로드 일정 (예상), set on the 스케줄 screen; never before 편집 완료 (4-9). */
  uploadPlan?: string;
  log: { at: string; by: string; from: string; to: string; why: string; field?: "editDue" | "uploadPlan" }[];
  /** Finals uploaded by hand (실사). The OS-made 마이인 finals come from their run records. */
  finals: YpFinalUpload[];
  /** edit: 롱폼 애니메이션 썸네일 made with the frame — its picture, copy and 다듬기 edits, so 제작 can open and render it again. */
  thumbs: Partial<Record<YpSlot, { path: string; at: string; name: string; edit?: ThumbSavedEdit }>>;
  /** 'A 제목 바꿔 보기' (S5) before 2026-10-25: a title different from the confirmed A, with the reason. Read through finalPair. */
  aTitle: string; aReason: string;
  /** 최종 썸네일 [고치기] (owner request 2026-10-25): a slot's title or thumbnail copy changed on purpose, with why. */
  edits?: Partial<Record<YpSlot, YpPairEdit>>;
  /** [공식대로 다시 뽑기]: the staff AI's last candidates for one slot, from the 패키징 정본 formula. */
  redo?: Partial<Record<YpSlot, YpRedo>>;
  /** 검토할 사람 · 날짜 (유쓰 요청 8/8): who checks which part of the 최종 검토 by when. */
  reviewers?: YpReviewer[];
}
export interface YpPairEdit { title: string; copy: string; reason: string; at: string; by: string }
/** The formulas behind AI titles and copies (패키징 정본 작업 순서 2): the repeated words with [slots], how many references share them, and which. */
export interface YpPattern { skeleton: string; count: string; examples?: string[]; thumbs?: number[] }
/** market.off: most found videos share no word with the topic (「검색어를 바꿔 보세요」). */
/** A reference that passed both gates (패키징_절차 2026-12-16): the stage whose search found it and why it is the same worry. */
export interface YpGateRef { id: string; title: string; channel: string; views: number; ratio: number | null; url: string; stage: 1 | 2 | 3 | 4; reason: string; pull?: "image" | "copy"; ctr?: number; retention?: number }
/** stage · refs: which 대안 단계 the formulas came from and the videos behind them; the 썸네일 · 다시 뽑기 jobs reuse this set. */
export interface YpPatterns { titlePatterns: YpPattern[]; copyPatterns: { main: YpPattern[]; sub: YpPattern[] }; market?: { query: string; count: number; off?: boolean; dropped?: number }; stage?: 1 | 2 | 3 | 4; refs?: YpGateRef[] }
export interface YpRedo extends Partial<YpPatterns> {
  at: string; by: string; model: string; jobId: string; market?: { query: string; count: number; off?: boolean };
  /** One-sentence formulas from the first 다시 뽑기 runs (before the patterns, 2026-10-25). */
  formula?: string; titleBasis?: string; copyFormula?: string; copyBasis?: string;
  titles: YpRedoPick[]; copies: YpRedoPick[];
}
export interface YpRedoPick { text: string; sub?: string; hook: string; pattern?: number; why: string }
export interface YpUpload {
  /** url: where the 진단 링크 goes (owner decision 2026-10-26: the MYIN mall); missing = 정밀 진단. */
  utm: { cat: string; dest: string; camp: string; next: string; short: string; url?: string;
    /** 로건 요청 10/30: the line said above the 이어서 볼 영상 link, and other places to send viewers (카페 · PPT …) with their own line. */
    nextNote?: string; others?: { note: string; url: string }[] };
  srt: { path: string; name: string } | null;
  desc: string; pinned: string; hiddenTags: string[];
  descBy: { userId: string; name: string; model: string; jobId: string; at: string; draft: string; title?: string } | null;
  /** A 숏폼's YouTube title (2026-10-25); a longform goes up with its confirmed A title instead. */
  title?: string;
  /** The AI's pinned comment when a person had already edited the description (shown beside it, not applied). */
  pinnedDraft?: string;
  /** The same AI pass's copy for other channels and the upload checklist (the earlier 유튜브 관리 kit). */
  extras?: { kakao: string; cafe: string; post: string; checklist: string[]; checked: number[] };
  privacy: "private" | "unlisted" | "public";
  /** 예약 (로건 요청 10/30): goes up private and YouTube makes it public at this time. */
  publishAt?: string | null;
  /** AI 사용 공개 (직원 요청 11-19): YouTube's altered or synthetic content label, sent as status.containsSyntheticMedia. Unset = not chosen yet. */
  ai?: "yes" | "no" | null;
  /** 업로드 뒤 저절로 끄기 (요청 11-25 D2): true = after the upload nothing starts by itself (no GPT spend). Unset = on. */
  autoOff?: boolean;
  /** 광고 성과 1단계 (로건 QA 10/30): an ad's numbers per period, copied from Meta Ads Manager. */
  ads?: AdResult[];
  run: { at: string; by: string; status: "done" | "failed"; videoId?: string; videoUrl?: string; finalV?: number; /** Which final was sent (its time), 유쓰 요청 공통 조건 3. */ finalAt?: string; thumbnail?: "ok" | "fail" | "skip"; error?: string;
    /** What YouTube reports after the upload: a project not yet audited by YouTube can only upload private. */
    privacy?: string; publishAt?: string; /** What YouTube reports for the AI label after the upload. */ ai?: boolean;
    /** 업로드 뒤 저절로 (요청 11-25): the 숏폼 5편 and the 칼럼 were started by themselves after this upload. */ follow?: boolean } | null;
}
/** One SEO 칼럼 (owner request 2026-10-25): the staff AI's HTML from the 구성안 원고 (lib/seo-column.ts), and what fills its image places. */
export interface YpColumnItem {
  id: string;
  html: string;
  /** Per data-slot: an image the PD uploaded (path) or an address (url); the video place takes a YouTube link. */
  fills: Record<string, { path?: string; url?: string; name?: string }>;
  /** The AI's HTML as it arrived; a column whose HTML still equals it is replaced by the next AI pass, an edited one is kept. */
  ai: { trace?: CanonTrace[]; by: string; model: string; at: string; jobId: string; html: string } | null;
  /** Where it went on the MYIN 아티클 (2026-10-25): sent as a draft, made public from OS; `sig` is what was sent, to show a later edit. */
  myin?: YpColumnMyin;
}
/** The 칼럼 as sent (the field keeps its first name): `site` = where it went, 마이인 when missing (columns sent before 2026-12-14). */
export interface YpColumnMyin { site?: "myin" | "edu"; id: string; slug: string; status: "draft" | "published"; url: string; at: string; by: string; publishedAt: string | null; sig: string }
/** A short fingerprint of a column's HTML and places, compared with the one last sent to MYIN (the same on both sides). */
export function columnSignature(item: Pick<YpColumnItem, "html" | "fills">) {
  const text = `${item.html}\u0000${JSON.stringify(Object.entries(item.fills).sort(([a], [b]) => a.localeCompare(b)))}`;
  let hash = 5381;
  for (let index = 0; index < text.length; index++) hash = (hash * 33 + text.charCodeAt(index)) | 0;
  return `${text.length.toString(36)}-${(hash >>> 0).toString(36)}`;
}
/** The columns of one longform: as many as the PD asked for, each aimed at its own search question. */
export interface YpColumn { items: YpColumnItem[] }
// 숏폼 대본 정본 (owner direction 2026-10-28): 입구 셋 · 길 하나 — 초안 주제(키워드 · 링크) → 레퍼런스 → 공식 뽑기 → 주제 확정(PD) → 우리 말로 대본 → 대본 확정(PD).
/** 입구 A on a longform: the staff AI's 숏폼 주제 후보 from the 원고 (통찰 한 줄 + 장면 하나 + 어느 문단), and the 숏폼 made from each. */
export interface YpShortTopic { id: string; insight: string; scene: string; paragraph: string; why: string; made?: { projectId: string; at: string; by: string } }
export interface YpShortTopics { items: YpShortTopic[]; ai?: { by: string; model: string; at: string; jobId: string };
  /** 롱폼에서 나온 숏폼 (「롱폼 재활용 숏폼 정본」 §1~§2): stretches of this longform's voice the staff AI picked, as voice times. */
  recycle?: { by: string; model: string; at: string; jobId: string; runId: string; items: YpRecycleItem[] } }
export interface YpRecycleItem { id: string; title: string[]; parts: { text: string; start: number; end: number }[]; seconds: number; why: string;
  made?: { projectId: string; at: string; by: string } }
/** A 레퍼런스 the PD added by hand; script = what is said in it, pasted (the AI reads titles only otherwise). */
/** Counts the PD (or Aside) read off the page, for a link the render PC cannot open (Reels without a login): 반응도 기준 from them. */
export interface YpShortRef { url: string; title: string; script: string; views?: number | null; likes?: number | null; followers?: number | null }
/**
 * One formula for the company 공식 창고 (§2-3 · §2-4): blanks only, no words of the reference. head = the first screen's 헤드 카피
 * (owner 2026-10-28: the most important), cover = the thumbnail copy, hook = the first spoken sentence, flow = the beats.
 */
export interface YpShortFormula { name: string; head: string; cover: string; hook: string; flow: string; why: string; refs: string[] }
/** A formula as the 공식 창고 keeps it: who added it and how many 대본 used it. */
export interface YpStoredFormula extends YpShortFormula { at: string; by: string; uses: number }
export interface YpShortHook { kind: "반전형" | "직격형"; text: string }
/** A 주제 후보 the staff AI drew from the references' formulas (owner 2026-10-28: 주제는 참고 영상 · 공식을 본 뒤에 정한다). */
export interface YpShortTopicPick { title: string; insight: string; formula: string; why: string }
/** A 숏폼's 대본 step: the search and references behind it, the formula used and the script (한 줄 = 한 문장 = 화면 한 장). */
export interface YpShortScript {
  query: string; refs: YpShortRef[]; text: string; hooks: YpShortHook[]; insight: string; formula: string;
  /** The big words on this 숏폼's first screen (헤드 카피), over the first three seconds. */
  headCopy: string;
  ai?: { trace?: CanonTrace[]; by: string; model: string; at: string; jobId: string; market?: { query: string; count: number }; picked: { title: string; url: string; views: number }[]; formulas: YpShortFormula[]; notes: string; text: string };
  /** 주제 step (owner 2026-10-28): the formulas the staff AI drew from the references and the 주제 후보 made from them; the PD fixes one. */
  research?: { origin?: "canon"; trace?: CanonTrace[]; by: string; model: string; at: string; jobId: string; market?: { query: string; count: number }; picked: { title: string; url: string; views: number }[]; formulas: YpShortFormula[]; topics: YpShortTopicPick[]; notes: string };
  /** The AI's script when the PD had already written: shown beside the fields, applied only on [이 초안으로 바꾸기]. */
  aiDraft?: Pick<YpShortScript, "text" | "hooks" | "insight" | "formula" | "headCopy">;
  /** 숏폼 포맷 (대표 2026-12-08): the web short's format, picked before 대본 확정 (absent = classic, the 「롱폼 재활용 숏폼 정본」 look). */
  shortFormat?: import("../web-short-formats.ts").WebShortFormat;
  /** 끝 장면 (대표 2026-12-09): 영상 보기 · 댓글 남기기, picked beside the format (absent = auto); the script's last line follows it. */
  shortEnding?: import("../web-short-formats.ts").WebShortEnding;
  /** Copied when the 대본 확정 is made: what 제작 starts from (headCopy since 2026-10-28; older ones read the step's headCopy). */
  confirmed?: { at: string; text: string; headCopy?: string; shortFormat?: YpShortScript["shortFormat"] };
}
/** 원고 검수 정본 관문 2~6 as GPT judged them (owner 2026-10-29: the 별도 판정 of 공정 정본 §12-3 by another company's model). Its own
 * record beside the 구성안, so a judgement landing while the PD types never bumps the 구성안 version. */
export interface YpReview2Item { paragraph: number; quote: string; grade: "상" | "중" | "하"; reason: string; fix: string }
export interface YpReview2 {
  state: "none" | "running" | "done" | "failed"; at: string; model: string;
  /** scriptKey() of the 원고 judged: when the 구성안 changes, the screen says the judgement is for an older 원고. */
  source?: { version: number; origin: "ai" | "human"; by: string; bundle?: string; trace?: CanonTrace[] };
  history?: Pick<YpReview2, "source" | "key" | "at" | "pass" | "gates">[];
  paragraphKeys?: string[];
  reviewedParagraphs?: number[];
  /** What a 판매가 들어가는 편 was judged for: the purpose, and a 키콘텐츠's 포맷 (판매형 · method). A judgement for another one is not reused. */
  sale?: string;
  /** 영상 QA 2/7: the project's billed GPT 검수 runs and their 원 so far; partial = runs from before this was kept, their 원 unknown. */
  tally?: { runs: number; won: number; partial?: boolean };
  key: string; pass?: boolean; gates: { gate: number; pass: boolean; items: YpReview2Item[] }[]; doubts: string[]; error?: string;
}
/** 화면 자동 검사 (owner 2026-10-29, ④): GPT looks at the render PC's 점검 시트 (one frame per scene) for text past its box,
 * overlaps, cut faces, blanks, broken letters, a logo or a crowded scene. Its own record, so the run's record never conflicts. */
export interface YpScreenIssue { scene: number; kind: string; issue: string; fix: string }
export interface YpScreenCheck {
  state: "none" | "running" | "done" | "failed"; at: string; model: string;
  /** The run and the preparation (its prepared.at) whose sheets were judged: a newer preparation means an older check. */
  runId: string; sheetsAt: string; scenes: YpScreenIssue[]; note: string; error?: string;
}
/** 카드뉴스 (설계서 2026-10-30): the text it was made from (a copy, so a later change upstream never moves it), the drafts, the one
 * picked, and what 카드 확정 fixed. Drafts of several formats sit side by side; the PD picks one and edits it. */
export interface YpCardSource { kind: "longform" | "short" | "threads" | "none"; title: string; text: string; at: string }
export interface YpCards {
  production?: import("../cardnews/production").ProductionInput;
  source: YpCardSource; focus: string; brief?: string; briefFormats?: CardFormatId[]; drafts: CardDraft[]; picked: string;
  recommend?: { formats: CardFormatId[]; why: string };
  /** sig = the confirmed card; aiSig = the AI draft it started from, to see how far the PD moved it (정본 다듬기). */
  confirmed?: { at: string; draftId: string; sig: string; aiSig?: string };
  exported?: { at: string; by: string; url: string; posts?: { episode: number; url: string }[]; withheldReason?: string; downloadedAt?: string; copiedAt?: string; postedAt?: string; downloadedEpisodes?: number[] };
  /** 인스타에 바로 올리기: the last try of each 화 (the server's own, never in a save from the screen). */
  instagram?: import("../cardnews/instagram").CardInstagramRun[];
}
/** 롱폼 주제 (owner 2026-10-30, like the 숏폼's): the title formulas the staff AI drew from the 참고 영상 and the 주제 후보 made from
 * them; the PD picks one and fixes the topic. channels = different channels among a formula's videos (3 = 확인된 주제, as in 틈새). */
export interface YpTopicFormula { formula: string; desire: string; refs: { title: string; url: string; channel: string }[]; channels: number }
export interface YpTopicResearch {
  research?: { by: string; model: string; at: string; jobId: string; market?: { query: string; count: number }; formulas: YpTopicFormula[]; topics: YpShortTopicPick[]; notes: string };
}
/** A short fingerprint of a 원고 (FNV-1a over the trimmed text), the same on the server and in the browser. */
export function scriptKey(md: string) {
  let hash = 0x811c9dc5;
  for (const char of md.replace(/\r/g, "").trim()) hash = Math.imul(hash ^ char.codePointAt(0)!, 0x01000193) >>> 0;
  return hash.toString(16).padStart(8, "0");
}
export type YpStageData = { plan: YpPlan; outline: YpOutline; make: YpMake; upload: YpUpload; column: YpColumn; shortTopics: YpShortTopics; shortScript: YpShortScript; review2: YpReview2; screenCheck: YpScreenCheck; topicResearch: YpTopicResearch; cards: YpCards };
export interface YpStageRecord<K extends YpStageKind = YpStageKind> { id: string | null; version: number; data: YpStageData[K] }
export type YpStages = { [K in YpStageKind]: YpStageRecord<K> };

const id = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`).slice(0, 12);
// 대표 2026-11-25: animation is made at 30 fps again (60 fps from 2026-10-29 doubled the render time); each kind marks
// only its own default — both 4K and FHD read 「기본」 before.
export const SPEC_DEFAULT: Record<YpKind, YpOutline["spec"]> = {
  // 로건 QA 10/30: the 러닝타임 was the one field typed again every time — a new longform starts at the usual length.
  live: { runtimeMin: 10, res: "4K (선명 · 기본)", fps: "30fps (기본)", ratio: "16:9 가로 (롱폼 · 기본)" },
  anim: { runtimeMin: 12, res: "FHD 1080p (기본)", fps: "30fps (기본)", ratio: "16:9 가로 (롱폼 · 기본)" },
  short: { runtimeMin: null, res: "720 × 1280", fps: "30fps (기본)", ratio: "9:16 세로" },
  card: { runtimeMin: null, res: "1080 × 1350", fps: "—", ratio: "4:5 세로" },
};
const LONG_RATIOS = ["16:9 가로 (롱폼 · 기본)", "9:16 세로", "1:1 정사각"];
export const SPEC_OPTIONS: Record<YpKind, Record<"res" | "fps" | "ratio", string[]>> = {
  live: { res: ["4K (선명 · 기본)", "FHD 1080p", "QHD 1440p"], fps: ["30fps (기본)", "24fps", "60fps"], ratio: LONG_RATIOS },
  anim: { res: ["FHD 1080p (기본)", "4K (선명)", "QHD 1440p"], fps: ["30fps (기본)", "60fps", "24fps"], ratio: LONG_RATIOS },
  short: { res: ["720 × 1280", "1080 × 1920"], fps: ["30fps (기본)", "60fps"], ratio: ["9:16 세로"] },
  // 카드뉴스 (설계서 2026-10-30): one size, no 구성안 screen reads these.
  card: { res: ["1080 × 1350"], fps: ["—"], ratio: ["4:5 세로"] },
};
/** 로건 QA 10/30: a value saved under an older label (「30fps (기본)」 before 60fps became the 애니 default) shows as its option now
 * (「30fps」), so the list never holds two 「(기본)」. */
export function specOption(kind: YpKind, key: "res" | "fps" | "ratio", saved: string) {
  const options = SPEC_OPTIONS[kind][key], bare = (value: string) => value.replace(/\s*\(.*\)$/, "");
  return options.find(option => option === saved) ?? options.find(option => bare(option) === bare(saved)) ?? saved;
}
// 보낼 곳 (owner decision 2026-10-26: 회사 유튜브는 마이인 자사몰로, 영상마다 UTM을 따로): a MYIN page, or any https address.
export const UTM_DESTS = [["정밀 진단", "https://www.myinlab.co.kr/services/n6"], ["무료 진단", "https://www.myinlab.co.kr/services/free"],
  ["마이인 홈", "https://www.myinlab.co.kr/"], ["직접 입력", ""]] as const;
export const UTM_DEFAULT_URL = UTM_DESTS[0][1];
/** The address the UTM is put on: the video's own, else 정밀 진단. */
export const utmBase = (utm: Pick<YpUpload["utm"], "url">) => /^https:\/\/[^\s]+$/.test(utm.url?.trim() ?? "") ? utm.url!.trim() : UTM_DEFAULT_URL;
/** utm_content: the project code, known before the upload, so the 단축 링크 can be made from the start. */
export const utmCode = (projectId: string) => `yp-${projectId.slice(0, 8)}`;
/** The campaign that goes with a 보낼 곳 preset (정밀 진단 → sales, 무료 진단 → leed); other places keep the one chosen. */
export const campaignFor = (url: string, current: string) => url.endsWith("/services/n6") ? "sales" : url.endsWith("/services/free") ? "leed" : current;
export const UTM_OPTIONS = {
  cat: [["키", "키"], ["풀링", "풀링"], ["키+풀링", "키+풀링"]],
  // 링크 대장의 캠페인 값 (로건 요청 2026-11-24): the same codes 링크관리 offers, so a video's row reads like every other one.
  camp: [["sales", "정밀검사 (sales)"], ["leed", "무료검사 (leed)"], ["core", "핵심보고서 (core)"], ["free", "무료강의 (free)"]],
} as const;

export function emptyStage<K extends YpStageKind>(kind: K, projectKind: YpKind | null): YpStageData[K] {
  const blank: YpStageData = {
    plan: { titles: [{ id: id(), text: "" }, { id: id(), text: "" }, { id: id(), text: "" }], thumbs: [{ id: id(), mode: "text" }, { id: id(), mode: "text" }],
      opening: "", body: "", closing: "", note: "", extraRefs: [] },
    outline: { spec: { ...SPEC_DEFAULT[projectKind ?? "anim"] }, script: "", versions: [] },
    make: { editDue: "", status: "prep", statusAt: {}, log: [], finals: [], thumbs: {}, aTitle: "", aReason: "" },
    upload: { utm: { cat: "키", dest: "진단", camp: "sales", next: "", short: "" }, srt: null, desc: "", pinned: "", hiddenTags: [], descBy: null, privacy: "private", run: null },
    column: { items: [] },
    shortTopics: { items: [] },
    shortScript: { query: "", refs: [], text: "", hooks: [], insight: "", formula: "", headCopy: "" },
    review2: { state: "none", at: "", model: "", key: "", gates: [], doubts: [] },
    screenCheck: { state: "none", at: "", model: "", runId: "", sheetsAt: "", scenes: [], note: "" },
    topicResearch: {},
    cards: { source: { kind: "none", title: "", text: "", at: "" }, focus: "", drafts: [], picked: "" },
  };
  return blank[kind] as YpStageData[K];
}
/** A stored record's data over the empty shape, so a field added later never reads as undefined. */
export function stageData<K extends YpStageKind>(kind: K, stored: unknown, projectKind: YpKind | null): YpStageData[K] {
  const base = emptyStage(kind, projectKind);
  return stored && typeof stored === "object" ? { ...base, ...(stored as object) } as YpStageData[K] : base;
}

// ── 올라갈 최종본 (유쓰 요청 공통 조건 3·4, 2026-11-02) ──
/**
 * The final that goes up: the newest one, except a video the OS made after the 최종 검토 컨펌 — it waits as a candidate until the PD
 * reopens and confirms again. A file put in by hand after the confirm stays the exception it is today (lateMakeOk).
 */
export function uploadFinal<T extends { at: string; source: string; aspect?: string; quick?: boolean }>(finals: T[], reviewOkAt?: string | null): T | null {
  // a 빠른 미리보기 (540p 10fps) never goes to YouTube
  return finals.filter(final => !final.aspect && !final.quick && (final.source === "upload" || !reviewOkAt || final.at <= reviewOkAt)).at(-1) ?? null;
}
/** When the 최종 검토 was confirmed, if it is. */
export const reviewOkAt = (gate: { state: string; decidedAt?: string }) => gate.state === "ok" ? gate.decidedAt ?? null : null;

// ── 제작 (S5) ──
/** 업로드 전 급한 수정 (로건 요청 2026-10-30): after the 최종 검토 컨펌, until the video is on YouTube, a new final or a thumbnail file still goes in
 * (the upload sends the newest final); titles, copies and dates stay as confirmed. */
export const lateMakeOk = (stage: string, uploaded: boolean, patch: object) =>
  stage === "upload" && !uploaded && Object.entries(patch).every(([key, value]) => value === undefined || key === "addFinal" || key === "thumb");

// ── 기획안 (S3) ──
// 로건 QA 10/30: only looking at the 「이미지」 tab of a card already written turned it back to empty — either one fills it (the card
// shows the words while it has no image).
export const thumbFilled = (thumb?: YpThumb | null) => Boolean(thumb && ((thumb.mode === "img" && thumb.path) || thumb.copy?.trim() || thumb.screen?.trim()));
/** 영상 QA 6/7: what the 기획안 컨펌 counts as a filled 썸네일 — a picture for 롱폼 애니메이션, else a picture or words — so the 점검표 and the button agree. */
export const thumbReady = (thumb: YpThumb | null | undefined, kind?: YpKind | null) => kind === "anim" ? Boolean(thumb?.path && thumb.mode === "img") : thumbFilled(thumb);
/** 기획안의 세 칸 (정본 위계, 대표 2026-12-16): 기획안은 약속 · 재료와 논점 후보 · 남길 한 문장까지만 정하고, 도입 꼴 · 개수 · 맺음 · 권유는 원고 정본이 정한다.
 * The stored keys stay opening / body / closing. 영상 흐름(flow, 요청 2026-12-24)은 PD가 적는 차례 후보라 이 셋에 들지 않는다: 차례는 관점 한 장이 확정한다. */
/** 영상 목적 (대표 2026-12-14 용어 통일, 유튜브 채널 지도): the stored values stay 유입형 · 전환형 · 판매형; staff and AI see these names. */
export const PURPOSE_NAME: Record<string, string> = { 유입형: "풀링 콘텐츠", 전환형: "키풀링 콘텐츠", 판매형: "키콘텐츠" };
export const purposeName = (role: string) => PURPOSE_NAME[role] ?? role;
/** 권유 안내 (관점형 정본 3절 「목적별 차이」, 대표 2026-12-22): it follows the purpose, never the 형식. */
export const PURPOSE_LINE: Record<YpRole, string> = { 유입형: "조회를 모으는 영상이에요. 말로 구독 · 진단 · 상품을 권하지 않아요.", 전환형: "조회를 모으다가 맨 끝에서 채널 상품을 말로 한 번 권하는 영상이에요.",
  판매형: "시청자가 이미 가진 문제에서 시작해 답을 영상 안에서 끝내고, 채널 상품을 말로 두 번까지 권하는 영상이에요." };
/** The purpose as an input of the 제목 · 썸네일 jobs (대표 2026-12-29): a 키콘텐츠 is packaged for someone who already has the problem, not for reach. */
export const purposeInput = (role?: string) => PURPOSE_LINE[role as YpRole] ? { purpose: `${purposeName(role!)}: ${PURPOSE_LINE[role as YpRole]}` } : {};
export const PLAN_FIELD = { opening: "약속", body: "재료 · 논점 후보", closing: "남길 한 문장" } as const;
/** The one-line reason the 기획안 컨펌 request is not ready, or "" (시안 draftMissing). */
export function draftMissing(plan: YpPlan, kind?: YpKind | null) {
  for (const [index, name] of [[0, "첫째"], [1, "둘째"]] as const) if (!plan.titles[index]?.text.trim()) return `${name} 줄 제목(${slotOf(index)})을 써 주세요`;
  // 롱폼 애니메이션 (썸네일 자동 제작 2026-11-09): the 기획안 confirm fixes the thumbnails themselves, so A and B are pictures —
  // picked from the candidates or put in by hand.
  if (kind === "anim") for (const index of [0, 1] as const) {
    const thumb = plan.thumbs[index];
    if (thumb?.path && thumb.mode === "img") continue;
    // 대표 2026-11-24 (풀링형 3편): the button only said 「썸네일 A · B 필요」 while the 기획안 copy was too long for the frame — say why.
    const broken = thumb?.copy?.trim() ? thumbLayout({ text: thumb.copy }, THUMB_STYLES.anim).checks.filter(check => !check.ok) : [];
    return broken.length ? `썸네일 ${slotOf(index)} 문구가 기본형 틀에 안 들어가요(${broken.map(check => check.text).join(" · ")}) — 줄을 나누거나 줄이거나, 인물형 틀로 골라요`
      : `썸네일 ${slotOf(index)}를 후보에서 골라 넣어 주세요`;
  }
  else for (const [index, name] of [[0, "첫 번째"], [1, "두 번째"]] as const) if (!thumbFilled(plan.thumbs[index])) return `${name} 썸네일 후보(${slotOf(index)})를 넣어 주세요`;
  if (!plan.opening.trim()) return `${PLAN_FIELD.opening}을 써 주세요`;
  if (!plan.body.trim()) return `${PLAN_FIELD.body}를 써 주세요`;
  if (!plan.closing.trim()) return `${PLAN_FIELD.closing}을 써 주세요`;
  return "";
}
/** What the 기획안 컨펌 OK fixes: title and thumbnail pairs A · B and C when both rows have something. */
export function confirmPlan(plan: YpPlan, at: string): NonNullable<YpPlan["confirmed"]> {
  const confirmed: NonNullable<YpPlan["confirmed"]> = { at };
  SLOTS.forEach((slot, index) => {
    const title = plan.titles[index]?.text.trim() ?? "";
    const thumb = thumbFilled(plan.thumbs[index]) ? plan.thumbs[index] : null;
    if (title || thumb) confirmed[slot] = { title, thumb };
  });
  return confirmed;
}
/** Plan fields → the keys the approver ticks in 수정 요청 (GATE_FIELDS.draft). */
export const PLAN_FIELD_KEY: Record<"titles" | "thumbs" | "format" | "pullStyle" | "voiceStyle" | "engine" | "flow" | "opening" | "body" | "closing" | "note" | "extraRefs" | "stats", string> = {
  titles: "draft.tt", format: "draft.format", pullStyle: "draft.format", voiceStyle: "draft.format", engine: "draft.format", thumbs: "draft.tt", flow: "draft.flow", opening: "draft.opening", body: "draft.body", closing: "draft.closing", note: "draft.note", extraRefs: "draft.note", stats: "draft.note",
};

// ── 구성안 (S4) ──
export const CHARS_PER_MINUTE_V1 = 390;   // 공백 뺀 350자 = 1분이던 것을 낭독 D(1.1배 · 짧은 문단 사이, 대표 2026-11-25)로
/** 풀링형 낭독 D (대표 2026-11-25, 풀링형 정본 v0.5): 공백 뺀 글자 × 0.148초. Fish 0.94배 그대로 낭독한 실측은 0.165초
 *  (원리 1편 3,254자 538초 · 2편 3,077자 508초 · 3편 리메이크 4,343자 713초); D는 문단 사이 0.3초 + 1.1배라 3편이 636초. */
export const PULLING_SEC_PER_CHAR = 0.148;
const secPerChar = (pace: YpPace) => pace === "broll" ? 60 / BROLL_CHARS_PER_MINUTE : pace ? PULLING_SEC_PER_CHAR : 60 / CHARS_PER_MINUTE_V1;
/** A voice's length counted from its spoken text before it is made (걸리는 시간 안내). */
export const voiceSeconds = (spoken: string, broll = false) => Math.max(1, Math.round(spoken.replace(/\s/g, "").length * secPerChar(broll ? "broll" : true)));
/** Spoken letters (no spaces, headings, tables or images) — the 예상 길이 count (3차 결정 12). */
export function scriptChars(markdown: string) {
  // The editor writes [ ] as \[ \] — the backslashes are not letters anyone says.
  // 영상 QA 5/7: 「↳ 자막:」 lines and <!-- --> notes are not spoken — the submit check leaves them out too (3,495 on screen vs 3,473 sent).
  const spokenOnly = markdown.split("\n").filter(line => !/^\s*(↳|<!--)/.test(line)).join("\n");
  return narrationFromMarkdown(withoutShots(spokenOnly).replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\\(?=[[\]])/g, "")).replace(/\s/g, "").length;
}
/**
 * 실사 촬영 콘티 (로건 QA 10/30): from [샷] · [B롤] · [인서트] to the end of its line is a shooting note, not something said; what comes
 * before it on the line is still said (the editor puts a marker after the sentence the cursor is in). The editor may keep the bracket
 * escaped (\[B롤]), so both read the same.
 */
export type ShotKind = "샷" | "B롤" | "인서트";
const SHOT = /\\?\[(샷|B롤|인서트)\\?\]\s*(.*)$/;
export const shotLine = (line: string) => {
  const match = line.match(SHOT);
  return match ? { kind: match[1] as ShotKind, text: match[2].trim(), before: line.slice(0, match.index).replace(/^\s*(?:[-*]\s+)?/, "").trim() } : null;
};
export const withoutShots = (markdown: string) => markdown.split("\n").map(line => shotLine(line)?.before ?? line).join("\n");
/** The shooting notes in order, each under the spoken paragraph it follows (0 = before the first). */
export function shotList(markdown: string) {
  const rows: { n: number; line: string; kind: ShotKind; text: string }[] = [];
  let n = 0, last = "";
  for (const raw of markdown.replace(/\r/g, "").split("\n")) {
    const line = raw.trim().replace(/\\(?=[[\]])/g, "");
    if (!line || /^(#|!\[|---|\|)/.test(line)) continue;
    const shot = shotLine(line);
    if (!shot || shot.before) { n++; last = shot ? shot.before : line; }
    if (shot) rows.push({ n, line: last, kind: shot.kind, text: shot.text });
  }
  return rows;
}
export function runtimeError(runtime: number | null) {
  if (runtime === null) return "";
  return Number.isInteger(runtime) && runtime >= 1 && runtime <= 120 ? "" : "러닝타임은 1 ~ 120분 사이 숫자로 써 주세요";
}
/** 예상 길이 and whether it is within ±20% of the runtime. */
/** 「3분 17초」: a length in seconds as people read it. */
export const minSec = (seconds: number) => { const s = Math.round(seconds); return s >= 60 ? `${Math.floor(s / 60)}분${s % 60 ? ` ${s % 60}초` : ""}` : `${s}초`; };
/**
 * The 원고's length against the 러닝타임: by its letters, or by the made voice once there is one (`voiceSec`). 로건 QA 10/30: ±20%
 * called 13분 6초 「맞아요」 for 12분 and rounded a 9분 35초 gap to 10분 — now within 30초 (or 5%) passes and the gap is exact.
 */
export function lengthEstimate(markdown: string, runtime: number | null, voiceSec?: number | null, pulling: YpPace = false) {
  const chars = scriptChars(markdown);
  const minutes = chars * secPerChar(pulling) / 60;
  const label = !chars ? "—" : minutes < 1 ? `약 ${Math.round(minutes * 60)}초` : `약 ${Math.floor(minutes)}분${Math.round((minutes % 1) * 60) >= 30 ? " 30초" : ""}`;
  if (!chars || !runtime || runtimeError(runtime)) return { chars, label, verdict: null as null | { ok: boolean; text: string } };
  const gap = (voiceSec ?? minutes * 60) - runtime * 60, what = voiceSec ? "실제 음성이 " : "";
  return { chars, label, verdict: Math.abs(gap) <= Math.max(30, runtime * 3) ? { ok: true, text: `${what}정한 러닝타임(${runtime}분)에 맞아요` }
    : { ok: false, text: `${what}정한 러닝타임(${runtime}분)보다 ${minSec(Math.abs(gap))} ${gap < 0 ? "짧아요" : "길어요"} · 내용이 필요하면 담당 PD가 위 「러닝타임」 칸을 원고에 맞춰 고쳐요` } };
}
/** 원고 문단 번호 · 예상 시각 (로건 QA 10/30): each spoken paragraph's start, spread over the made voice's length when there is one. */
export function paragraphTimes(spoken: string[], voiceSec?: number | null, pulling: YpPace = false) {
  const sizes = spoken.map(text => text.replace(/\s/g, "").length), total = sizes.reduce((sum, size) => sum + size, 0);
  const length = voiceSec || total * secPerChar(pulling);
  let before = 0;
  return spoken.map((text, index) => { const at = total ? before / total * length : 0; before += sizes[index]; return { n: index + 1, at, text }; });
}
/** 기획안 writes →, the 원고 came with -> (로건 QA 10/30): one arrow everywhere. */
export const oneArrow = (text: string) => text.replace(/->/g, "→");
export function outlineMissing(outline: YpOutline) {
  if (outline.spec.runtimeMin === null) return "러닝타임을 정해 주세요";
  const error = runtimeError(outline.spec.runtimeMin);
  if (error) return error;
  if (!scriptChars(outline.script)) return "원고를 써 주세요";
  return "";
}
/** The 기획안 영상 흐름 as the first 원고 (시안 scriptFromDraft). */
export const scriptFromPlan = (plan: YpPlan) => `### 오프닝 (첫 30초)\n\n${plan.opening}\n\n### 본론\n\n${plan.body}\n\n### 클로징 · 다음 행동\n\n${plan.closing}\n`;
export const MAX_SCRIPT_VERSIONS = 30;
/** A new current 원고, kept as a version (the oldest drop off after 30). */
export function withScriptVersion(outline: YpOutline, md: string, by: string, at: string, why: YpScriptVersion["why"], model?: string, trace?: CanonTrace[]): YpOutline {
  // A 원고 written over by another one, or by 되돌리기, is kept first when no version holds it (제작 QA 12-23); a passage mended is not.
  const last = outline.versions.at(-1), lost = scriptChars(outline.script) > 0 && outline.script !== md && outline.script !== last?.md && (why === "restore" || overwritten(outline.script, md));
  const versions: YpScriptVersion[] = lost ? [...outline.versions, { v: (last?.v ?? 0) + 1, at, by, md: outline.script, why: "kept" }] : outline.versions;
  const v = (versions.at(-1)?.v ?? 0) + 1;
  return { ...outline, script: md, versions: [...versions, { v, at, by, md, why, ...(model ? { model } : {}), ...(trace ? { trace } : {}) }].slice(-MAX_SCRIPT_VERSIONS) };
}

/** Lines as their letters only: the editor's own marks and escapes are no change of the text. */
const letterLines = (md: string) => md.split("\n").map(line => line.replace(/[^\p{L}\p{N}]/gu, "")).filter(Boolean);
/** Another 원고, not an edit of this one: less than half of its lines are left. */
function overwritten(before: string, after: string) {
  const old = letterLines(before), next = new Set(letterLines(after));
  return old.length > 0 && old.filter(line => next.has(line)).length < old.length / 2;
}
/**
 * An autosaved 원고 that is another one (붙여 넣기, or 지우고 새로) becomes a version like the others, and the one before it is kept; an edit
 * of a few lines makes no version.
 */
export function keepReplaced(outline: YpOutline, before: string, by: string, at: string): YpOutline {
  const script = outline.script, last = outline.versions.at(-1)?.md, had = scriptChars(before) > 0;
  if (!scriptChars(script)) return had && last !== before ? { ...withScriptVersion({ ...outline, script: before }, before, by, at, "kept"), script } : outline;
  if (had ? !overwritten(before, script) : !outline.versions.length || last === script) return outline;
  return withScriptVersion({ ...outline, script: before }, script, by, at, "manual");
}

/** Where a note's passage is in the 원고: found once (start index), or why it is not safe to change. */
export function noteSpot(script: string, note: Pick<YpScriptNote, "quote" | "before" | "after">): { at: number } | { problem: string } {
  const hits: number[] = [];
  for (let at = script.indexOf(note.quote); at >= 0; at = script.indexOf(note.quote, at + 1)) hits.push(at);
  if (!hits.length) return { problem: "원고가 바뀌어 이 구간을 찾지 못했어요" };
  if (hits.length === 1) return { at: hits[0] };
  // The same words appear more than once: the text written around the passage decides, or nothing changes.
  const tail = (text: string) => text.replace(/\s+/g, " ").trim();
  const near = hits.filter(at => tail(script.slice(Math.max(0, at - 200), at)).endsWith(tail(note.before)) && tail(script.slice(at + note.quote.length, at + note.quote.length + 200)).startsWith(tail(note.after)));
  return near.length === 1 ? { at: near[0] } : { problem: "같은 글이 원고에 여러 번 있어 어느 곳인지 확실하지 않아요" };
}
// The editor shows text without markdown marks or the blank lines between paragraphs; these are skipped when matching.
const MARKS = /[\s*_~`]/g;
const bare = (text: string) => text.replace(MARKS, "");
/**
 * 의견 모드: the text dragged in the editor, found in the 원고 markdown. The stored quote is the markdown itself, so 「반영」 replaces
 * exactly those characters; text the editor draws differently (a table, a link) is refused rather than guessed.
 */
export function quoteFromSelection(script: string, shown: string, shownBefore: string): { quote: string; before: string; after: string } | { problem: string } {
  const target = bare(shown);
  if (!target) return { problem: "고를 글이 없어요" };
  const pattern = new RegExp([...target].map(char => char.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[\\s*_~`]*"), "g");
  const hits = [...script.matchAll(pattern)].map(match => ({ at: match.index ?? 0, text: match[0] }));
  const before = bare(shownBefore);
  const picked = hits.length === 1 ? hits : hits.filter(hit => bare(script.slice(0, hit.at)).endsWith(before.slice(-40)));
  if (picked.length !== 1) return { problem: hits.length ? "같은 글이 원고에 여러 번 있어 어느 곳인지 정하지 못했어요. 조금 더 길게 골라 주세요" : "이 구간은 원고 글과 바로 맞출 수 없어요(표 · 링크 · 그림 등). 글만 골라 주세요" };
  // A drag that starts or ends inside bold or italic takes the marks next to it, so 「반영」 never leaves half a pair behind.
  let from = picked[0].at, to = from + picked[0].text.length;
  while (from > 0 && /[*_~`]/.test(script[from - 1])) from -= 1;
  while (to < script.length && /[*_~`]/.test(script[to])) to += 1;
  return { quote: script.slice(from, to), before: script.slice(Math.max(0, from - 40), from), after: script.slice(to, to + 40) };
}
/** Two notes whose passages overlap in the 원고 (sent together they could change the same words). */
/** Where a note's passage sits in the 원고, or null when it cannot be found once. */
export function noteSpan(script: string, note: Pick<YpScriptNote, "quote" | "before" | "after">) {
  const spot = noteSpot(script, note);
  return "at" in spot ? { from: spot.at, to: spot.at + note.quote.length } : null;
}
const spansMeet = (a: { from: number; to: number }, b: { from: number; to: number }) => a.from < b.to && b.from < a.to;
export function notesOverlap(script: string, notes: YpScriptNote[]) {
  const spans = notes.flatMap(note => noteSpan(script, note) ?? []).sort((a, b) => a.from - b.from);
  return spans.some((span, index) => index > 0 && span.from < spans[index - 1].to);
}
/** 같은 문장 (직원 요청 2026-12-17): notes are the same passage by their words and place in the 원고, whatever id each 지적 got. */
export function samePassage(script: string, a: YpScriptNote, b: YpScriptNote) {
  const x = noteSpan(script, a), y = noteSpan(script, b);
  return x && y ? spansMeet(x, y) : a.quote === b.quote;
}
const live = (note: YpScriptNote) => note.state === "open" || note.state === "proposed";
/**
 * Why this note's passage takes no new 내 AI 수정안 now: a job holding the passage is waiting or running, or a 수정안 for it
 * came and is not in the 원고 yet (the note it sits on). 「새로 받기」 (fresh) asks again over an arrived one.
 */
export function passageBusy(script: string, notes: YpScriptNote[], id: string, inJob: string[], fresh = false): { job: true } | { proposal: YpScriptNote } | null {
  const note = notes.find(item => item.id === id);
  if (!note) return null;
  const near = notes.filter(item => live(item) && samePassage(script, note, item));
  if (near.some(item => inJob.includes(item.id))) return { job: true };
  const proposal = fresh ? undefined : near.filter(item => item.state === "proposed").sort((a, b) => (b.proposal?.at ?? "").localeCompare(a.proposal?.at ?? ""))[0];
  return proposal ? { proposal } : null;
}
export interface YpNotePatch { note?: Pick<YpScriptNote, "quote" | "before" | "after" | "text" | "decision">; noteState?: { id: string; state: "open" | "dismissed" }; applyNote?: string; applyNotes?: string[] }
/** One 구간 의견 change (write · set aside or back · 반영), shared by the server and the demo; a refusal throws its reason. */
export function withNotePatch(outline: YpOutline, patch: YpNotePatch, by: string, at: string, newId: string): YpOutline {
  const notes = outline.notes ?? [];
  if (patch.note) {
    if (notes.length >= 200) throw new Error("구간 의견이 200개를 넘었어요. 끝난 의견을 정리한 뒤 남겨 주세요.");
    const decision = patch.note.decision;
    // 무시 (영상 QA 1/7, 대표 2026-12-21) can still settle a 지적 of the judgement before an edit; 채택 · 수정 요청 need the 원고 it read.
    if (decision && decision.action !== "ignore" && decision.key !== scriptKey(outline.script)) throw new Error("원고가 바뀌었어요. 현재 원고를 검수한 뒤 결정해 주세요.");
    // 결정 고치기 (영상 QA 4단계 19번): a 지적 set to 「무시」 may be decided again (its reason, or 채택 · 수정 요청 after all); the new decision takes the
    // old one's place, also one 다시 검수 carried over by its sentence and reason. 채택 · 수정 요청 stay: the 원고 may already hold them.
    const same = decision ? notes.filter(note => note.decision && (note.decision.key === decision.key && note.decision.issue === decision.issue
      || note.decision.action === "ignore" && Boolean(decision.reason) && note.decision.reason === decision.reason && bare(note.quote) === bare(patch.note!.quote))) : [];
    if (same.some(note => note.decision!.action !== "ignore" || decision!.action === "ignore" && note.text === patch.note!.text)) throw new Error("이미 결정한 지적이에요.");
    // The same 지적 again after 다시 검수: one note per passage and comment.
    if (notes.some(note => live(note) && note.quote === patch.note!.quote && note.text === patch.note!.text)) throw new Error("이 문장에 같은 의견이 이미 있어요. 구간 의견에서 그 의견을 이어 가 주세요.");
    outline = { ...outline, notes: [...notes.filter(note => !same.includes(note)), { id: newId, ...patch.note, v: outline.versions.at(-1)?.v ?? 0, by, at, state: decision?.action === "ignore" ? "dismissed" : "open" }] };
  }
  if (patch.noteState) {
    const { id, state } = patch.noteState, note = notes.find(item => item.id === id);
    if (!note) throw new Error("그 의견을 찾지 못했어요.");
    if (note.state === "applied") throw new Error("반영한 의견은 그대로 남겨요.");
    outline = { ...outline, notes: (outline.notes ?? []).map(item => item.id === id ? { ...item, past: undefined, state: state === "open" && item.proposal ? "proposed" : state } : item) };
  }
  const apply = patch.applyNotes ?? (patch.applyNote ? [patch.applyNote] : []);
  return apply.length ? applyScriptNotes(outline, apply, by, at) : outline;
}
const clipText = (text: string) => text.replace(/\s+/g, " ").trim();
/** One line of a bundled passage's comment: which 검수 갈래, why, and what to do. */
const commentLine = (note: YpScriptNote, gateName: (gate: number) => string) => {
  const gate = note.decision?.gate ? gateName(note.decision.gate) : "";
  const reason = note.decision?.reason && note.decision.reason !== note.text ? `${clipText(note.decision.reason)} → ` : "";
  return `· ${gate ? `[${gate}] ` : ""}“${clipText(note.quote).slice(0, 80)}”: ${reason}${clipText(note.text)}`;
};

/**
 * 채택한 지적 한 번에 다시 쓰기 (직원 요청 2026-12-17): notes on one paragraph become one passage — the whole paragraph, with every comment
 * under it — so 내 AI writes the paragraph once instead of pieces that overlap. The notes it came from fold away as 지난 안 of it, and
 * with 「새로 받기」 so does an earlier 수정안 on the same passage. Nothing in the 원고 changes here.
 */
export function bundleScriptNotes(outline: YpOutline, chosen: YpScriptNote[], fresh: boolean, newId: () => string, by: string, at: string, gateName: (gate: number) => string) {
  const script = outline.script;
  const paragraph = (span: { from: number; to: number }) => {
    const start = script.lastIndexOf("\n\n", span.from - 1), end = script.indexOf("\n\n", span.to);
    return { from: start < 0 ? 0 : start + 2, to: end < 0 ? script.length : end };
  };
  const groups: { from: number; to: number; notes: YpScriptNote[] }[] = [];
  for (const { note, range } of chosen.map(note => ({ note, range: paragraph(noteSpan(script, note)!) })).sort((a, b) => a.range.from - b.range.from)) {
    const last = groups.at(-1);
    if (last && range.from < last.to) { last.to = Math.max(last.to, range.to); last.notes.push(note); }
    else groups.push({ ...range, notes: [note] });
  }
  const v = outline.versions.at(-1)?.v ?? 0, past = new Map<string, string>(), made: YpScriptNote[] = [];
  const ids = groups.map(group => {
    const [one] = group.notes;
    if (group.notes.length === 1 && one.state === "open") return one.id;
    const id = newId();
    // 새로 받기 on a note whose 수정안 came: a fresh copy goes to 내 AI and the one with the 수정안 stays as 지난 안.
    if (group.notes.length === 1) made.push({ ...one, id, v, by, at, state: "open", proposal: undefined, past: undefined });
    else made.push({ id, quote: script.slice(group.from, group.to), before: script.slice(Math.max(0, group.from - 80), group.from), after: script.slice(group.to, group.to + 80),
      text: `이 문단에 걸린 의견 ${group.notes.length}개를 함께 반영해 주세요.\n${group.notes.map(note => commentLine(note, gateName)).join("\n")}`.slice(0, 4000),
      v, by, at, state: "open", members: group.notes.map(note => note.id) });
    for (const note of group.notes) past.set(note.id, id);
    return id;
  });
  if (fresh) for (const note of outline.notes ?? []) {
    const span = note.state === "proposed" && !ids.includes(note.id) ? noteSpan(script, note) : null;
    const over = span && groups.find(group => span.from < group.to && group.from < span.to);
    if (over) past.set(note.id, ids[groups.indexOf(over)]);
  }
  const notes = [...(outline.notes ?? []).map(note => past.has(note.id) ? { ...note, state: "dismissed" as const, past: past.get(note.id) } : note), ...made];
  return { outline: { ...outline, notes }, ids, changed: made.length > 0 || past.size > 0 };
}

/** 「반영」: the AI's text replaces the passage, as a new version; anything uncertain is refused instead of guessed. */
export const applyScriptNote = (outline: YpOutline, id: string, by: string, at: string) => applyScriptNotes(outline, [id], by, at);
/**
 * 「전부 반영」 (직원 요청 2026-12-17) is one new version, so the 원고 changes once and 다시 검수 runs once. Other open notes on a replaced
 * passage can no longer be found there: they fold away as 지난 안 of the note that went in.
 */
export function applyScriptNotes(outline: YpOutline, ids: string[], by: string, at: string): YpOutline {
  const notes = outline.notes ?? [];
  const picked = [...new Set(ids)].map(id => {
    const note = notes.find(item => item.id === id);
    if (!note) throw new Error("그 의견을 찾지 못했어요.");
    if (note.state !== "proposed" || !note.proposal) throw new Error("AI 수정안이 온 의견만 반영할 수 있어요.");
    const spot = noteSpot(outline.script, note);
    if ("problem" in spot) throw new Error(`${spot.problem}. 원고에서 직접 고치거나 의견을 다시 남겨 주세요.`);
    return { note, proposal: note.proposal, from: spot.at, to: spot.at + note.quote.length };
  }).sort((a, b) => b.from - a.from);
  if (picked.some((item, index) => index > 0 && item.to > picked[index - 1].from)) throw new Error("서로 겹치는 수정안은 하나씩 반영해 주세요.");
  let script = outline.script;
  for (const item of picked) script = script.slice(0, item.from) + item.proposal.text + script.slice(item.to);
  // Passages mended, however short the 원고: one version, nothing set aside (script on both sides).
  const next = withScriptVersion({ ...outline, script }, script, by, at, "ai", picked[0].proposal.model);
  const went = (note: YpScriptNote) => { const span = noteSpan(outline.script, note); return span ? picked.find(item => spansMeet(item, span)) : undefined; };
  return { ...next, notes: notes.map(item => {
    if (picked.some(p => p.note.id === item.id)) return { ...item, state: "applied" as const, appliedAt: at };
    const by = live(item) ? went(item) : undefined;
    return by ? { ...item, state: "dismissed" as const, past: by.note.id } : item;
  }) };
}

// ── 제작 (S5) ──
export const MAKE_STEPS: Record<YpKind, [YpMakeStatus, string][]> = {
  live: [["prep", "준비"], ["shoot", "촬영"], ["edit", "편집 중"], ["done", "완료"]],
  anim: [["prep", "준비"], ["edit", "편집"], ["done", "완료"]],
  short: [["prep", "준비"], ["done", "완료"]],
  card: [["prep", "준비"], ["done", "완료"]],
};
/** The title and thumbnail copy a slot goes out with: the confirmed pair, or what 제작 changed on purpose (empty keeps the confirmed one). */
export function finalPair(plan: Pick<YpPlan, "confirmed">, make: Pick<YpMake, "aTitle" | "aReason" | "edits">, slot: YpSlot) {
  const base = plan.confirmed?.[slot];
  if (!base) return null;
  const edit = make.edits?.[slot] ?? (slot === "A" && make.aTitle ? { title: make.aTitle, copy: "", reason: make.aReason } : null);
  const title = edit?.title || base.title;
  const copy = edit?.copy || base.thumb?.copy || "";
  const changed = title !== base.title || copy !== (base.thumb?.copy ?? "");
  return { title, copy, thumb: base.thumb ? { ...base.thumb, copy } : copy ? { id: slot, mode: "text" as const, copy } : null, changed, reason: changed ? edit?.reason ?? "" : "" };
}
export function thumbsMissing(make: YpMake) {
  for (const slot of ["A", "B"] as const) if (!make.thumbs[slot]) return `${slot} 최종 썸네일을 올려 주세요`;
  return "";
}

// ── 업로드 (S7) ──
export function utmUrl(utm: YpUpload["utm"], code?: string) {
  const base = utmBase(utm);
  return `${base}${base.includes("?") ? "&" : "?"}utm_source=youtube&utm_medium=organic&utm_campaign=${encodeURIComponent(utm.camp)}&utm_content=${code ?? "[올린 뒤 채워짐]"}`;
}
const isYoutubeLink = (link: string) => /^(https?:\/\/)?(www\.|m\.)?(youtube\.com|youtu\.be)\//i.test(link.trim());
/** The 단축 링크 when it is one: a YouTube address pasted there went out as the 진단 링크 (로건 피드백 10/26-10). */
const shortLink = (utm: Pick<YpUpload["utm"], "short">) => utm.short.trim() && !isYoutubeLink(utm.short) ? utm.short.trim() : "";
export const shortLinkProblem = (short: string) => isYoutubeLink(short) ? "단축 링크 칸에 유튜브 주소가 들어 있어요. 위 UTM 주소로 만든 단축 링크를 넣어요." : "";
/** The 진단 링크 the description and pinned comment carry: the 단축 링크, else the UTM address. */
export const diagnosisLink = (utm: YpUpload["utm"], code?: string) => shortLink(utm) || utmUrl(utm, code);
export function pinnedDraft(utm: YpUpload["utm"]) {
  return `[질문 한 줄]\n⬇️ [진단 CTA 한 줄]\n${shortLink(utm) || "[진단 단축 링크]"}\n${utm.nextNote?.trim() || "이어서 보면 좋을 영상 보러가기"}\n${utm.next || "[이어서 볼 영상 링크 — 1번에 붙여넣기]"}`;
}
/** The 이어서 볼 영상 and 다른 유입처 links of 1번, each with its line, that the description must carry. */
export const linkRows = (utm: YpUpload["utm"]) => [{ note: utm.nextNote?.trim() || "이어서 보면 좋을 영상", url: utm.next.trim() }, ...(utm.others ?? []).map(row => ({ note: row.note.trim(), url: row.url.trim() }))]
  .filter(row => /^https?:\/\/\S+$/.test(row.url));
/** 예약 (로건 요청 10/30): YouTube takes a publish time only while it is still ahead; 10 minutes leave room for the upload itself. */
export const publishAtProblem = (publishAt: string | null | undefined, now = Date.now()) =>
  publishAt && !(Date.parse(publishAt) >= now + 10 * 60_000) ? "예약 시각이 지났거나 10분도 안 남았어요. 5. 공개 범위에서 시각을 다시 정해 주세요." : "";
/** The links of 1번 the description does not have yet. */
export const linksMissing = (desc: string, utm: YpUpload["utm"]) => linkRows(utm).filter(row => !desc.includes(row.url));
/** Puts the missing links (line, then address) at the end of the ⬇️ 진단 CTA part, so they always reach YouTube (로건 요청 10/30). */
export function withLinks(desc: string, utm: YpUpload["utm"]) {
  const missing = linksMissing(desc, utm);
  if (!missing.length) return desc;
  const lines = desc.split("\n"), block = missing.flatMap(row => row.note ? [row.note, row.url] : [row.url]);
  const cta = lines.findIndex(line => line.trim().startsWith("⬇️"));
  const tags = lines.findIndex(line => line.trim() === "[히든 태그]");
  const end = cta >= 0 ? lines.findIndex((line, i) => i > cta && line.trim().startsWith("-----")) : tags > 0 && lines[tags - 1].trim().startsWith("-----") ? tags - 1 : -1;
  if (end < 0) return [...lines, ...block].join("\n");
  return [...lines.slice(0, end), ...block, ...lines.slice(end)].join("\n");
}
/** Lines under a [구역] heading up to the next ----- (시안 secOf). */
function section(text: string, key: string) {
  const at = text.indexOf(key);
  if (at < 0) return null;
  const rest = text.slice(at + key.length).split("\n");
  const lines: string[] = [];
  for (const line of rest.slice(1)) { if (line.trim().startsWith("-----")) break; if (line.trim()) lines.push(line.trim()); }
  return lines;
}
/** The 7 automatic checks under the description (시안 descChecks). Advisory only: they never block the upload. */
/** The 직접 쓰기 starting layout of the description: section labels and dividers only. */
// 「유튜브 발행 키트 만드는 절차」 정본 §1 (v1.3, 2026-10-26): 소개 1~2줄 → 해시태그 → 진단 CTA → 타임라인 → 요약 → 출처 → 히든 태그.
export const DESC_TEMPLATE = "\n-----\n#\n-----\n⬇️ \n-----\n[타임라인]\n00:00 \n-----\n[설명문 본문]\n\n-----\n[인용 및 출처]\n- \n-----\n[히든 태그]\n";
/** A description counts as written once it has something beyond that layout (usability QA 2026-10-25: the bare layout passed). */
export const descWritten = (text: string) => text.split("\n").some(line => { const t = line.trim(); return Boolean(t) && !/^(#|-+|⬇️|00:00|\[[^\]]+\])$/.test(t); });
/**
 * 채널별 설명란 · 고정 댓글 (대표 2026-12-14): a project's channel gives the 틀 both start from. `myin` = the 기본 채널, which keeps the
 * 마이인 진단 CTA, UTM and 진단 링크 checks; another channel's 틀 is its own and nothing in it is checked against 마이인.
 */
export interface ChannelText { myin: boolean; desc: string; pinned: string }
export const descTemplate = (channel?: ChannelText | null) => channel?.desc.trim() ? channel.desc : !channel || channel.myin ? DESC_TEMPLATE : DESC_TEMPLATE.replace("⬇️ \n-----\n", "");
export const pinnedStart = (utm: YpUpload["utm"], channel?: ChannelText | null) => channel?.pinned.trim() || (!channel || channel.myin ? pinnedDraft(utm) : "");
const SOURCE_MARK = /미제공|불확실|확인 필요/;
export function descChecks(text: string, upload: Pick<YpUpload, "srt" | "utm">, channel?: ChannelText | null) {
  const myin = !channel || channel.myin;
  // 정본 §1: the description opens with a 1–2 line introduction (what shows before 더보기), then the hashtags and the sections.
  const first = text.split("\n").map(line => line.trim()).find(Boolean) ?? "";
  const intro = Boolean(first) && !/^(#|-{3,}|⬇️|\[)/.test(first);
  const keys = [text.search(/^\s*#\S/m), ...[...(myin ? ["⬇️"] : []), "[타임라인]", "[설명문 본문]", "[인용 및 출처]", "[히든 태그]"].map(key => text.indexOf(key))];
  const order = intro && keys.every(at => at >= 0) && keys.every((at, i) => !i || at > keys[i - 1]) && text.lastIndexOf("-----") < keys[keys.length - 1];
  const timeline = section(text, "[타임라인]") ?? [];
  const timelineOk = timeline.length >= 5 && timeline.length <= 8 && /^00:00\b/.test(timeline[0]) && timeline.every(line => line.replace(/^\S+\s*/, "").length <= 24);
  const tags = hiddenTagsOf(text);
  const body = section(text, "[설명문 본문]") ?? [];
  const cta = text.split("\n").find(line => line.trim().startsWith("⬇️")) ?? "";
  const links = text.match(/https?:\/\/\S+/g) ?? [];
  const short = shortLink(upload.utm);
  const base = utmBase(upload.utm);
  const known = [...linkRows(upload.utm).map(row => row.url), ...(myin ? [] : `${channel!.desc}\n${channel!.pinned}`.match(/https?:\/\/\S+/g) ?? [])];
  const fake = links.filter(link => !(myin && link.startsWith(base)) && !(myin && short && link.startsWith(short)) && !known.some(url => link.startsWith(url)));
  // 로건 피드백 10/26-11: the link under the ⬇️ 진단 CTA must be the UTM address or its short link — a youtu.be there passed before.
  const lines = text.split("\n");
  const ctaAt = lines.findIndex(line => line.trim().startsWith("⬇️"));
  const underCta = ctaAt >= 0 ? lines.slice(ctaAt, ctaAt + 3).join("\n") : "";
  const diagnosisOk = Boolean(short && underCta.includes(short)) || (underCta.match(/https?:\/\/\S+/)?.[0] ?? "").startsWith(base);
  const sources = (section(text, "[인용 및 출처]") ?? []).filter(line => line.startsWith("-"));
  return [
    { ok: order, text: order ? "소개로 시작하고 구역 순서가 맞고 히든 태그가 맨 마지막이에요" : "소개 1~2줄로 시작하지 않거나, 구역 순서가 다르거나, 히든 태그가 맨 뒤가 아니에요" },
    { ok: timelineOk, text: timelineOk ? "타임라인: 00:00 시작 · 5~8줄 · 줄마다 20자 안팎" : "타임라인: 00:00 시작 · 5~8줄 · 줄마다 20자 안팎인지 봐 주세요" },
    { ok: Boolean(upload.srt), text: upload.srt ? "타임라인 시간이 자막 기준이에요" : "자막이 없어 타임라인 시간이 자리표시예요" },
    { ok: body.length >= 1 && body.length <= 3, text: body.length >= 1 && body.length <= 3 ? "요약이 3줄 이내예요" : `요약이 ${body.length}줄이에요 (1~3줄)` },
    ...(myin ? [{ ok: cta.length <= 40 && !(/무료/.test(cta) && /진단/.test(cta)), text: cta.length <= 40 && !(/무료/.test(cta) && /진단/.test(cta)) ? "진단 CTA가 짧고 '무료'가 없어요" : "진단 CTA가 길거나 '무료'가 붙었어요 (진단은 유료)" }] : []),
    !links.length ? { ok: true, text: "링크는 자리표시예요 (지어낸 링크 없음)" }
      : !myin ? { ok: !fake.length, text: fake.length ? `채널 틀 · 1번에 없는 링크가 있어요: ${fake[0]}` : "링크가 채널 틀 · 1번에 있는 주소예요" }
      : !diagnosisOk ? { ok: false, text: "진단 CTA 아래 링크가 UTM 주소(또는 그 단축 링크)가 아니에요" }
      : { ok: !fake.length, text: fake.length ? `확인 안 된 링크가 있어요: ${fake[0]}` : "진단 링크가 UTM 주소예요" },
    // 정본 §1-2 (v1.4, 2026-10-31): only what is known; 「미제공」「불확실」 never reach the viewer — unchecked sources leave the description.
    sources.some(line => SOURCE_MARK.test(line)) ? { ok: false, text: "출처에 「미제공」「불확실」 같은 말이 있어요. 모르는 칸은 빼고, 확인 못 한 출처는 지워 주세요" }
      : { ok: sources.every(line => line.includes("/")), text: sources.every(line => line.includes("/")) ? "출처가 「내용 / 종류 / 기관」 형식이에요" : "출처를 「내용 / 종류 / 기관 (시점)」 형식으로 써 주세요" },
    { ok: tags.length >= 6 && tags.length <= 12, text: tags.length >= 6 && tags.length <= 12 ? `히든 태그 ${tags.length}개예요` : `히든 태그가 ${tags.length}개예요 (6~12개)` },
  ];
}
/** What viewers see (요청 11-25): [히든 태그] only fills the tags field and 「[설명문 본문]」 is a writer's label, so both leave the public description. */
export function publicDesc(text: string) {
  let lines = text.split("\n");
  const at = lines.findIndex(line => line.trim().startsWith("[히든 태그]"));
  if (at >= 0) {
    const next = lines.findIndex((line, i) => i > at && line.trim().startsWith("-----"));
    let start = at;
    while (start > 0 && !lines[start - 1].trim()) start--;
    if (start > 0 && lines[start - 1].trim().startsWith("-----")) start--;
    lines = [...lines.slice(0, start), ...(next < 0 ? [] : lines.slice(next))];
  }
  return lines.flatMap(line => line.trim().startsWith("[설명문 본문]") ? (line.replace(/^\s*\[설명문 본문\]\s*/, "") || []) : [line]).join("\n").trimEnd();
}
/** The description exactly as the upload sends it (before 마이인 credits): 1번 links, this video's UTM code, no input-only parts. */
export const youtubeDesc = (desc: string, utm: YpUpload["utm"], code: string) =>
  publicDesc(withLinks(desc, utm)).replaceAll("[업로드 후 영상 ID]", code).replaceAll(utmUrl(utm), utmUrl(utm, code));
/** The hidden tags at the end of the description, for the YouTube tags field. */
export const hiddenTagsOf = (text: string) => (section(text, "[히든 태그]") ?? []).join(",").split(",").map(tag => tag.trim().replace(/^#/, "")).filter(Boolean);
