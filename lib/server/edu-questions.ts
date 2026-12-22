// 교육 질문답변 (개발 요청 2026-12-22): once a day, and on 「지금 가져오기」, the public 수업 questions EDU has answered become short summaries in
// 회사 문서 for the 기획안 · 관점 한 장 · 원고. The rules are in lib/edu-questions.ts. The original text is read, summarised and dropped here:
// it is never saved in OS and never logged. Each document carries its EDU question id (source_ref) and EDU's own last-change time, so
// the documents themselves are the list of what is already in.
import { z } from "zod";
import { ApiError } from "@/lib/http";
import { CLAUDE_SMART_MODEL } from "@/lib/config";
import { createServiceSupabase } from "@/lib/supabase/server";
import { copiesLearner, coverNames, documentChangedAt, EDU_QUESTION_SOURCE, NAME_CHECK_TAG, planImport, questionDocument, questionPrompt, QUESTION_SUMMARY_SCHEMA, staleImport,
  withNamesChecked, type EduQuestion, type ImportState, type KeptDocument, type QuestionSummary } from "@/lib/edu-questions";
import type { RequestActor } from "./auth";
import { generateContentText } from "./content-model";
import { contentLocations } from "./content-locations";
import { sendToRooms } from "./development-comment-telegram";

const STATE_ID = "a7c4e9d0-0000-4000-8000-000000000003";
const BATCH = 20, AT_ONCE = 5;
/** Stop starting new summaries here, so the run is saved inside the route's 300 s; what is left comes in the next run. */
const DEADLINE_MS = 215_000;
const RUNNING_MS = 6 * 60_000;

async function eduGet<T>(query: string): Promise<T[]> {
  const base = process.env.EDU_API_BASE?.trim().replace(/\/+$/, ""), secret = process.env.EDU_OS_LINKS_SECRET?.trim();
  if (!base || !secret) throw new ApiError(503, "EDU_NOT_CONFIGURED", "에듀 연결 설정이 아직 없어요. 관리자에게 알려 주세요.");
  let response: Response;
  try { response = await fetch(`${base}/api/integrations/brandy-os/questions${query}`, { headers: { authorization: `Bearer ${secret}` }, cache: "no-store", signal: AbortSignal.timeout(20_000) }); }
  catch { throw new ApiError(502, "EDU_UNREACHABLE", "에듀에 연결하지 못했어요. 잠시 뒤 다시 해 주세요."); }
  const json = await response.json().catch(() => null) as { data?: { items?: T[] } } | null;
  if (response.ok && Array.isArray(json?.data?.items)) return json.data.items;
  throw new ApiError(502, `EDU_${response.status}`, response.status === 401 || response.status === 403 ? "에듀 연결 키가 맞지 않아요. 관리자에게 알려 주세요." : "에듀에서 질문을 읽지 못했어요. 잠시 뒤 다시 해 주세요.");
}

async function readState(): Promise<ImportState> {
  const { data, error } = await createServiceSupabase().from("os_records").select("metadata").eq("id", STATE_ID).maybeSingle();
  if (error) throw new ApiError(503, "EDU_QUESTIONS_STATE_FAILED", "가져온 기록을 읽지 못했어요. 잠시 뒤 다시 해 주세요.");
  return (data?.metadata?.state ?? {}) as ImportState;
}
async function writeState(state: ImportState, by: string) {
  const service = createServiceSupabase();
  const row = { record_type: "company_setting", title: "교육 질문답변 가져오기", description: "에듀 전체 공개 질문을 마지막으로 가져온 시각과 결과", status: "active", priority: "normal", brand: "브랜디액션",
    team: "콘텐츠", tags: ["콘텐츠", "에듀"], metadata: { kind: "edu_question_import", state }, updated_by: by };
  const { data: seen } = await service.from("os_records").select("id").eq("id", STATE_ID).maybeSingle();
  const { error } = seen ? await service.from("os_records").update(row).eq("id", STATE_ID) : await service.from("os_records").insert({ ...row, id: STATE_ID, owner_id: by, created_by: by });
  if (error) throw new ApiError(500, "EDU_QUESTIONS_STATE_FAILED", "가져온 기록을 저장하지 못했어요.");
}

/** Every document the import made, the ones in the trash too: a person who threw one away does not get it back the next morning. */
async function keptDocuments() {
  const rows: (KeptDocument & { title: string; version: number; check: boolean })[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await createServiceSupabase().from("os_documents").select("id,title,source_ref,status,content_md,current_version,tags").eq("source", EDU_QUESTION_SOURCE).order("id").range(from, from + 499);
    if (error) throw new ApiError(503, "EDU_QUESTIONS_READ_FAILED", "모아 둔 문서를 읽지 못했어요. 잠시 뒤 다시 해 주세요.");
    rows.push(...data.map((doc) => ({ id: String(doc.id), title: String(doc.title), questionId: String(doc.source_ref), archived: doc.status === "archived", changedAt: documentChangedAt(String(doc.content_md ?? "")),
      version: Number(doc.current_version), check: ((doc.tags ?? []) as string[]).includes(NAME_CHECK_TAG) })));
    if (data.length < 500) return rows;
  }
}

/** Null when the question says nothing to learn from. */
async function summarise(item: EduQuestion) {
  for (const again of ["", "- 바로 앞 답에서 질문한 사람의 문장이 그대로 남았습니다. 이번에는 같은 표현을 쓰지 말고 뜻만 새로 씁니다.\n"]) {
    const answer = JSON.parse(await generateContentText({ model: CLAUDE_SMART_MODEL, effort: "low", maxTokens: 4_000, timeoutMs: 60_000, jsonSchema: QUESTION_SUMMARY_SCHEMA, prompt: questionPrompt(item, again) })) as QuestionSummary;
    if (answer.empty) return null;
    if (!copiesLearner(item, answer)) return coverNames(answer);
  }
  throw new ApiError(502, "EDU_QUESTION_COPIED", "수강생의 문장이 그대로 남아 저장하지 않았어요.");
}

/** One run. `by` is the person who pressed the button; the daily run writes as the first active admin, like the other daily jobs. */
export async function importEduQuestions(by?: string) {
  const service = createServiceSupabase();
  const owner = by ?? String((await service.from("os_profiles").select("id").eq("is_active", true).eq("role", "admin").order("id").limit(1).maybeSingle()).data?.id ?? "");
  if (!owner) throw new ApiError(503, "EDU_QUESTIONS_OWNER_MISSING", "문서를 만들 관리자를 찾지 못했어요.");
  const before = await readState(), started = Date.now();
  // ponytail: a plain time stamp, not a lock; two presses in the same second could both run, and the unique check below still keeps one document each.
  if (before.startedAt && started - Date.parse(before.startedAt) < RUNNING_MS) throw new ApiError(409, "EDU_QUESTIONS_RUNNING", "이미 가져오는 중이에요. 잠시 뒤 다시 열어 주세요.");
  await writeState({ ...before, startedAt: new Date(started).toISOString() }, owner);
  const done = { added: 0, updated: 0, removed: 0, left: 0 }, skipped = { ...before.skipped };
  try {
    const [index, kept, { folders }] = await Promise.all([eduGet<{ id: string; updatedAt: string }>(""), keptDocuments(), contentLocations()]);
    for (const id of Object.keys(skipped)) if (!index.some((row) => row.id === id)) delete skipped[id];
    const plan = planImport(index, kept, skipped), current = new Map(kept.map((doc) => [doc.questionId, doc]));
    if (plan.doubtful) throw new ApiError(502, "EDU_QUESTIONS_LIST_SHORT", "에듀에서 받은 목록이 갑자기 절반 넘게 줄어서 멈췄어요. 문서는 그대로 두었어요.");
    const trouble: string[] = [];
    const trash = async (id: string) => {
      const { error } = await service.rpc("os_trash_edu_question", { p_document_id: id });
      if (error) throw new ApiError(500, "EDU_QUESTION_TRASH_FAILED", "문서를 휴지통으로 옮기지 못했어요.");
      done.removed += 1;
    };
    for (const id of plan.trash) await trash(id).catch((error: ApiError) => { trouble.push(error.message); });
    let read = 0;
    const save = async (item: EduQuestion) => {
      const summary = await summarise(item), old = current.get(item.id);
      if (!summary) { if (old) await trash(old.id); skipped[item.id] = item.updatedAt; read += 1; return; }
      const { title, content, tags } = questionDocument(item, summary);
      if (old) {
        const { data, error } = await service.from("os_documents").update({ title, content_md: content, tags }).eq("id", old.id).eq("current_version", old.version).select("id").maybeSingle();
        if (error || !data) throw new ApiError(409, "EDU_QUESTION_CHANGED", "문서를 고치는 사이에 다른 사람이 바꿨어요.");
        done.updated += 1; read += 1; return;
      }
      const { data: twin } = await service.from("os_documents").select("id").eq("source", EDU_QUESTION_SOURCE).eq("source_ref", item.id).limit(1).maybeSingle();
      if (twin) return;
      const { error } = await service.from("os_documents").insert({ title, content_md: content, folder: folders.eduQuestions.path, status: "team", source: EDU_QUESTION_SOURCE, source_ref: item.id,
        owner_id: owner, created_by: owner, brand: "", team: "", tags });
      if (error) throw new ApiError(500, "EDU_QUESTION_SAVE_FAILED", "문서를 저장하지 못했어요.");
      done.added += 1; read += 1;
    };
    let failed = 0;
    for (let at = 0; at < plan.make.length && Date.now() - started < DEADLINE_MS; at += BATCH) {
      const queue = await eduGet<EduQuestion>(`?ids=${plan.make.slice(at, at + BATCH).join(",")}`);
      await Promise.all(Array.from({ length: AT_ONCE }, async () => {
        for (let item = queue.shift(); item && Date.now() - started < DEADLINE_MS; item = queue.shift()) {
          // The reason only: an error may quote the question.
          await save(item).catch((error) => { failed += 1; if (error instanceof ApiError && !trouble.includes(error.message)) trouble.push(error.message); });
        }
      }));
    }
    done.left = Math.max(0, plan.make.length - read);
    if (failed || trouble.length) throw new ApiError(502, "EDU_QUESTIONS_PARTIAL", `${failed ? `질문 ${failed}건을 요약하지 못했어요. ` : ""}${trouble.slice(0, 2).join(" ")}`.trim());
    const state: ImportState = { okAt: new Date().toISOString(), ...done, skipped };
    await writeState(state, owner);
    return state;
  } catch (error) {
    const message = error instanceof ApiError ? error.message : "가져오다가 멈췄어요. 잠시 뒤 다시 해 주세요.";
    // What did come in is kept and counted; the failure is shown beside the last good run.
    await writeState({ okAt: before.okAt, ...(done.added + done.updated + done.removed ? done : { added: before.added, updated: before.updated, removed: before.removed, left: before.left }), skipped, warnedAt: before.warnedAt,
      error: message, errorAt: new Date().toISOString() }, owner).catch(() => undefined);
    throw error instanceof ApiError ? error : new ApiError(500, "EDU_QUESTIONS_FAILED", message);
  }
}

const panelUrl = () => `${(process.env.OS_PUBLIC_URL || "https://brandyaction-os.vercel.app").replace(/\/$/, "")}/settings/connections`;
const tell = (text: string) => process.env.TELEGRAM_BOT_TOKEN ? sendToRooms(process.env.TELEGRAM_BOT_TOKEN, ["myin"], `${text}\n\n작동 상태에서 「지금 가져오기」를 눌러 다시 해 볼 수 있어요: ${panelUrl()}`, "edu questions") : Promise.resolve(0);

/** The daily run (vercel.json, 04:30 KST): a failure goes to the 업무방 at once. */
export async function runDailyEduQuestions() {
  try { return await importEduQuestions(); }
  catch (error) {
    await tell(`⚠️ 에듀 질문 가져오기가 오늘 새벽에 끝나지 않았어요\n${error instanceof ApiError ? error.message : "원인을 확인하지 못했어요."}`);
    throw error;
  }
}
/** Called by an hourly job: the daily run itself stopped coming. */
export async function warnStaleEduQuestions(now = Date.now()) {
  const state = await readState();
  if (!staleImport(state, now)) return false;
  await createServiceSupabase().from("os_records").update({ metadata: { kind: "edu_question_import", state: { ...state, warnedAt: new Date(now).toISOString() } } }).eq("id", STATE_ID);
  await tell("⚠️ 에듀 질문 가져오기가 이틀 넘게 돌지 않았어요");
  return true;
}

export async function eduQuestionStatus() {
  const [state, kept, { folders }] = await Promise.all([readState(), keptDocuments(), contentLocations()]);
  const shown = kept.filter((doc) => !doc.archived), { skipped, ...rest } = state;
  return { ...rest, empty: Object.keys(skipped ?? {}).length, running: Boolean(state.startedAt && Date.now() - Date.parse(state.startedAt) < RUNNING_MS), total: shown.length, folder: folders.eduQuestions.path,
    check: shown.filter((doc) => doc.check).map(({ id, title }) => ({ id, title })) };
}

export const eduQuestionCheckSchema = z.object({ checked: z.string().uuid() }).strict();
/** 「확인했어요」: a person read the document and nothing identifying is left. */
export async function confirmEduQuestion(actor: RequestActor, id: string) {
  const { data: doc } = await actor.supabase.from("os_documents").select("id,content_md,tags,current_version").eq("id", id).eq("source", EDU_QUESTION_SOURCE).neq("status", "archived").maybeSingle();
  if (!doc) throw new ApiError(404, "EDU_QUESTION_NOT_FOUND", "문서를 찾지 못했어요. 새로 불러와 주세요.");
  const { data, error } = await createServiceSupabase().from("os_documents").update({ content_md: withNamesChecked(String(doc.content_md)), tags: (doc.tags as string[]).filter((tag) => tag !== NAME_CHECK_TAG) })
    .eq("id", id).eq("current_version", doc.current_version).select("id").maybeSingle();
  if (error || !data) throw new ApiError(409, "EDU_QUESTION_CHANGED", "그 사이에 문서가 바뀌었어요. 새로 불러와 주세요.");
  return eduQuestionStatus();
}
