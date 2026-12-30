import { NextResponse } from "next/server";
import { ApiError, apiErrorResponse } from "@/lib/http";
import { authenticateRequest } from "@/lib/server/auth";
import { createServiceSupabase } from "@/lib/supabase/server";
import { buildPersonalWork } from "@/lib/personal-work";
import { stopViews, type JobAttempt, type JobContent, type StoppedJob } from "@/lib/stopped-jobs";
import type { OsRecord } from "@/lib/record-types";
import type { KnowledgeDocument } from "@/lib/types";
export const dynamic = "force-dynamic";
// Only what buildPersonalWork reads. AI-job rows carry several KB of prompt/result each, and the home page waited
// about 2 seconds for up to 1000 of them in full; the metadata keys come back as single JSON values instead.
const META_KEYS = ["kind", "nextAction", "doneCriteria", "origin", "studioKind", "packageKind", "sourceId", "contentId"] as const;
const RECORD_COLUMNS = ["id,record_type,title,status,due_date,assignee_id,created_by,updated_at,archived_at", ...META_KEYS.map(key => `m_${key}:metadata->${key}`)].join(",");
const LIMIT = 1000;
// Which of my stopped AI jobs still need someone. A colleague may have asked for the same work again, so the attempts are read past my own
// rows — their times only, for content my own jobs already name. Newest first: past 1,000 only old attempts are left out.
const ATTEMPT = "id,parent_id,created_at,kind:metadata->>kind,task:metadata->>task,itemId:metadata->>itemId";
async function myStops(actor: Awaited<ReturnType<typeof authenticateRequest>>) {
  const { data, error } = await actor.supabase.from("os_records")
    .select(`${ATTEMPT},title,stage,requestedAt:metadata->>requestedAt,requestedStage:metadata->>requestedStage,failReason:metadata->>failReason,errorCode:metadata->lastError->>code`)
    .eq("record_type", "ai_job").eq("status", "blocked").or("metadata->>kind.is.null,metadata->>kind.neq.development_request")
    .or(`assignee_id.eq.${actor.id},created_by.eq.${actor.id}`).is("archived_at", null).limit(LIMIT);
  if (error) throw error;
  const stopped = (data ?? []) as unknown as StoppedJob[];
  const ids = [...new Set(stopped.flatMap(job => job.parent_id ?? []))];
  if (!ids.length) return stopViews(stopped, [], []);
  const service = createServiceSupabase();
  const [attempts, contents] = await Promise.all([
    service.from("os_records").select(ATTEMPT).eq("record_type", "ai_job").in("parent_id", ids).is("archived_at", null).order("created_at", { ascending: false }).limit(LIMIT),
    service.from("os_records").select("id,title,archived_at,yp:metadata->yp").in("id", ids),
  ]);
  if (attempts.error || contents.error) throw attempts.error ?? contents.error;
  return stopViews(stopped, (attempts.data ?? []) as unknown as JobAttempt[], (contents.data ?? []) as unknown as JobContent[]);
}
export async function GET(request: Request) {
  try {
    const actor = await authenticateRequest(request);
    const [operating, documents, stops] = await Promise.all([
      actor.supabase.from("os_records").select(RECORD_COLUMNS).in("record_type", ["task", "ai_job", "leave_request", "decision"])
        .or(`assignee_id.eq.${actor.id},created_by.eq.${actor.id}`).is("archived_at", null).order("updated_at", { ascending: false }).limit(LIMIT + 1),
      actor.supabase.from("os_documents").select("id,title,status,owner_id").in("status", ["review", "reviewed"]).order("updated_at", { ascending: false }).limit(LIMIT + 1),
      // Reading this fails safe: every stopped job then shows, as before.
      myStops(actor).catch(error => { console.error(JSON.stringify({ event: "my_work_stops_failed", message: String(error?.message ?? error) })); return undefined; }),
    ]);
    if (operating.error || documents.error) throw new ApiError(500, "MY_WORK_FAILED", "내 할 일을 불러오지 못했습니다.");
    const records = ((operating.data ?? []) as unknown as Array<Record<string, unknown>>).slice(0, LIMIT).map(row => {
      const metadata = Object.fromEntries(META_KEYS.filter(key => row[`m_${key}`] != null).map(key => [key, row[`m_${key}`]]));
      return { ...row, description: "", metadata } as unknown as OsRecord;
    });
    return NextResponse.json({ tabs: buildPersonalWork(records, ((documents.data ?? []) as KnowledgeDocument[]).slice(0, LIMIT), actor.id, actor.role === "admin", stops),
      truncated: (operating.data?.length ?? 0) > LIMIT || (documents.data?.length ?? 0) > LIMIT, checkedAt: new Date().toISOString(),
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return apiErrorResponse(error); }
}
