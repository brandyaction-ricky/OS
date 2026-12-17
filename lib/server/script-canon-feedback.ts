import { z } from "zod";
import { ApiError } from "@/lib/http";
import { createServiceSupabase } from "@/lib/supabase/server";
import { FEEDBACK_NOTE_MARK, feedbackLine, withFeedbackRule } from "@/lib/youtube-process/canon-feedback";
import { projectName } from "@/lib/youtube-process/project";
import { kstDay } from "@/lib/youtube-process/reviewers";
import type { RequestActor } from "./auth";
import { createCanonicalProposal } from "./document-proposals";
import { FORMAT_CANON_PREFIX, SCRIPT_CANON, SPEAKER_DOC_PREFIX, scriptCanonRows } from "./youtube-script-canon";

/**
 * 원고 피드백 → 정본 (대표 2026-12-07): any comment on a 원고 (구간 의견, PD 체크, a free note) can be sent to one of the documents the
 * 원고 job card points to, as a 정본 검토 proposal that adds one rule line. The 대표 approves it once on 정본 검토 and every later
 * 원고 job reads it, because the card already opens those documents. Nothing is written to a 정본 without that approval.
 */
export type FeedbackTarget = { id: string; title: string; kind: string };
const KIND: Record<string, string> = { "원고 공정 정본": "공정", "원고 구조 정본": "구조", "원고 말투 정본": "말투", "원고 검수 정본": "검수" };
const FORMAT_KIND: Record<keyof typeof FORMAT_CANON_PREFIX, string> = { pulling: "풀링형", broll: "B-roll", key: "키형" };

export async function scriptFeedbackTargets(): Promise<FeedbackTarget[]> {
  const db = createServiceSupabase();
  const [canon, formats, speaker] = await Promise.all([
    // The four by their pinned ids, each under its canonical name (team documents since 2026-12-16, so not status=canonical).
    // If one cannot be opened, the 형식 정본 and 화자 설정집 stay offered; the 원고 screens say why the four are missing.
    scriptCanonRows(db).then(rows => ({ data: rows, error: null }), () => ({ data: [], error: null })),
    Promise.all((Object.keys(FORMAT_CANON_PREFIX) as (keyof typeof FORMAT_CANON_PREFIX)[]).map(async key => {
      const { data } = await db.from("os_documents").select("id,title").ilike("title", `${FORMAT_CANON_PREFIX[key]}%`).neq("status", "archived").order("updated_at", { ascending: false }).limit(1);
      return data?.[0] ? { id: String(data[0].id), title: String(data[0].title), kind: FORMAT_KIND[key] } : null;
    })),
    db.from("os_documents").select("id,title").ilike("title", `${SPEAKER_DOC_PREFIX}%`).neq("status", "archived").order("updated_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (canon.error) throw new ApiError(503, "CANON_READ_FAILED", "원고 정본 목록을 불러오지 못했어요. 잠시 뒤 다시 해 주세요.");
  const four = SCRIPT_CANON.flatMap(title => (canon.data ?? []).filter(doc => doc.title === title).slice(0, 1).map(doc => ({ id: String(doc.id), title, kind: KIND[title] })));
  return [...four, ...formats.filter((row): row is FeedbackTarget => Boolean(row)), ...(speaker.data ? [{ id: String(speaker.data.id), title: String(speaker.data.title), kind: "화자" }] : [])];
}

export const scriptFeedbackSchema = z.object({
  documentId: z.string().uuid(),
  projectId: z.string().uuid(),
  rule: z.string().trim().min(2).max(600),
  feedback: z.string().trim().max(2000).default(""),
}).strict();

export async function proposeScriptFeedback(actor: RequestActor, input: z.infer<typeof scriptFeedbackSchema>) {
  const targets = await scriptFeedbackTargets();
  if (!targets.some(target => target.id === input.documentId)) throw new ApiError(400, "FEEDBACK_TARGET_INVALID", "원고 정본 가운데 하나를 골라 주세요.");
  const db = createServiceSupabase();
  const [docRead, projectRead] = await Promise.all([
    db.from("os_documents").select("id,title,content_md,current_version,status,folder,brand,team,tags,owner_id,steward_id").eq("id", input.documentId).maybeSingle(),
    db.from("os_records").select("id,title").eq("id", input.projectId).eq("record_type", "content_topic").is("archived_at", null).maybeSingle(),
  ]);
  const doc = docRead.data;
  if (!doc) throw new ApiError(404, "DOCUMENT_NOT_FOUND", "고를 정본을 찾지 못했어요.");
  if (!projectRead.data) throw new ApiError(404, "YOUTUBE_PROJECT_NOT_FOUND", "프로젝트를 찾지 못했습니다.");
  const title = projectName({ title: String(projectRead.data.title ?? "") });
  const line = feedbackLine(input.rule, { title, day: kstDay(new Date().toISOString()), by: actor.name });
  // One open feedback proposal per 정본: a second feedback joins it (approving one would leave the other on an old version).
  const { data: open } = await db.from("os_document_proposals").select("id,content_md,note,author_note").eq("document_id", doc.id)
    .eq("status", "open").eq("base_version", doc.current_version).order("created_at", { ascending: false }).limit(20);
  const joined = (open ?? []).find(row => String(row.note ?? row.author_note ?? "").startsWith(FEEDBACK_NOTE_MARK));
  const base = joined ? String(joined.content_md ?? "") : String(doc.content_md ?? "");
  const note = [joined ? String(joined.note ?? joined.author_note ?? "") : FEEDBACK_NOTE_MARK,
    `「${title}」 (프로젝트 ${projectRead.data.id}) · ${actor.name}`, ...(input.feedback ? [`피드백: ${input.feedback}`] : []), `넣을 규칙: ${input.rule}`].join("\n").slice(0, 4000);
  const proposal = await createCanonicalProposal(actor, { id: String(doc.id), current_version: Number(doc.current_version), status: String(doc.status), owner_id: String(doc.owner_id ?? ""), steward_id: doc.steward_id as string | null },
    Number(doc.current_version), { title: String(doc.title), content_md: withFeedbackRule(base, line), folder: String(doc.folder ?? ""), brand: String(doc.brand ?? ""), team: String(doc.team ?? ""), tags: (doc.tags as string[] | null) ?? [] },
    note, { teamFromUser: true });
  if (joined) await db.from("os_document_proposals").update({ status: "withdrawn", note: `새 피드백 제안에 합쳤어요 (${proposal.id}).`, decided_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", joined.id).eq("status", "open");
  return { proposalId: String(proposal.id), document: String(doc.title), joined: Boolean(joined) };
}
