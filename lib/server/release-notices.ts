import type { SupabaseClient } from "@supabase/supabase-js";
import { needsNoticeCheck, releaseNotices, type HistoryRow, type Receipt } from "@/lib/release-notices";
import { createServiceSupabase } from "@/lib/supabase/server";

// Use the caller's visibility for history. Never accept a client-supplied list of log IDs.
export async function readReleaseNotices(client: SupabaseClient, projectId?: string) {
  try {
    const service = createServiceSupabase();
    const { data: start, error: startError } = await service.from("os_release_notice_start").select("tracked_from").single();
    if (startError || !start?.tracked_from) throw new Error();
    const rows: HistoryRow[] = [];
    const receipts: Receipt[] = [];
    let cursor = "";
    for (;;) {
      let query = client.from("os_records")
        .select("id,parent_id,record_type,title,version,status,stage,created_at,commitSha:metadata->>commitSha,requestId:metadata->>requestId,deploymentRecordId:metadata->>deploymentRecordId")
        .in("record_type", ["deployment","development_log"]).eq("stage","production").in("status",["ready","completed"])
        .gte("created_at", start.tracked_from).is("archived_at",null).or("metadata->>space.is.null,metadata->>space.neq.personal")
        .order("id").limit(500);
      query = projectId ? query.eq("parent_id",projectId) : query.not("parent_id","is",null);
      if (cursor) query = query.gt("id",cursor);
      const { data, error } = await query;
      if (error || !data) throw new Error();
      for (const {commitSha,requestId,deploymentRecordId,...row} of data) {
        rows.push({...row, metadata: {commitSha, requestId, deploymentRecordId}});
      }
      if (data.length < 500) break;
      cursor = data[data.length - 1].id;
    }
    const logs = rows.filter(r => r.record_type === "development_log");
    if (logs.length) {
      for (let i = 0; i < logs.length; i += 100) {
        const { data, error } = await service.from("os_release_notice_receipts")
          .select("log_id,room,message_ids,state,started_at").in("log_id",logs.slice(i,i+100).map(r => r.id));
        if (error || !data) throw new Error();
        receipts.push(...data as Receipt[]);
      }
    }
    const items = releaseNotices(rows,receipts);
    return { available: true, trackedFrom: start.tracked_from, items, unresolved: items.filter(item => needsNoticeCheck(item)).length };
  } catch {
    return { available: false, items: [], unresolved: null };
  }
}
