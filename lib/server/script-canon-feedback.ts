import { z } from "zod";
import { ApiError } from "@/lib/http";
import { createServiceSupabase } from "@/lib/supabase/server";
import { FEEDBACK_NOTE_MARK, feedbackLine, withFeedbackRule } from "@/lib/youtube-process/canon-feedback";
import { projectName } from "@/lib/youtube-process/project";
import { kstDay } from "@/lib/youtube-process/reviewers";
import type { RequestActor } from "./auth";
import { createCanonicalProposal } from "./document-proposals";
import { roleDocs } from "./canon-roles";
import { BROLL_WRITING_ROLE, FORMAT_ROLE, SPEAKER_ROLE, VIEW_CANON_ROLE } from "./youtube-script-canon";

/**
 * 원고 피드백 → 정본 (대표 2026-12-07): any comment on a 원고 (구간 의견, PD 체크, a free note) can be sent to one of the documents the
 * 원고 job card points to, as a 정본 검토 proposal that adds one rule line. The 대표 approves it once on 정본 검토 and every later
 * 원고 job reads it, because the card already opens those documents. Nothing is written to a 정본 without that approval.
 */
export type FeedbackTarget = { id: string; title: string; kind: string };
/** Every document a 원고 job reads as rules that a comment can go to, by role (대표 2026-12-17), each with the name the picker shows.
 *  The old four 원고 정본 and the 키형 정본 are [기록] since every 원고 is written from 「[공통] 집필 — 관점형」 (B-roll 에세이형 from its own
 *  「[공통] 집필 — B-roll 에세이」, 2026-12-21), so they take no new rule. */
const TARGETS: [string, string][] = [[VIEW_CANON_ROLE, "관점형"], [BROLL_WRITING_ROLE, "B-roll 집필"], [FORMAT_ROLE.pulling, "풀링형"], [FORMAT_ROLE.broll, "B-roll"], [SPEAKER_ROLE, "화자"]];

export async function scriptFeedbackTargets(): Promise<FeedbackTarget[]> {
  const docs = await roleDocs(createServiceSupabase(), TARGETS.map(([role]) => role));
  return docs.map((doc, at) => ({ id: doc.id, title: doc.title, kind: TARGETS[at][1] }));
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
