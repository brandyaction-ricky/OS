import { z } from "zod";
import { ApiError } from "@/lib/http";
import { applyInboxChange, emptyInbox, type InboxChange, type OverviewInbox } from "@/lib/youtube-process/inbox";
import type { RequestActor } from "./auth";
import { ypUuid } from "./youtube-process-stages";

const KIND = "content_result_inbox_v1";
const COLUMNS = "id,owner_id,record_type,version,metadata";
const ids = z.array(z.string().uuid());
const changeSchema = z.object({
  version: z.number().int().min(0).max(2147483647),
  automatic: z.boolean().optional(),
  hide: ids.optional(),
  restore: ids.optional(),
}).strict();
const stored = z.object({
  id: z.string(), owner_id: z.string(), record_type: z.literal("company_setting"),
  version: z.number().int().positive(),
  metadata: z.object({
    kind: z.literal(KIND), space: z.literal("personal"),
    automatic: z.boolean(), hidden: ids, kept: ids,
  }).strict(),
});
const conflict = () => new ApiError(409, "RECORD_VERSION_CONFLICT", "결과함 설정이 변경됐어요. 새로 불러온 뒤 다시 시도해 주세요.");
const unavailable = () => new ApiError(503, "INBOX_UNAVAILABLE", "개인 결과함 설정을 확인하지 못했어요. 잠시 후 다시 시도해 주세요.");

function inboxId(actor: RequestActor) {
  if (actor.type !== "user" || !actor.id || actor.ownerId !== actor.id) {
    throw new ApiError(403, "INBOX_FORBIDDEN", "본인의 결과함만 사용할 수 있어요.");
  }
  return ypUuid(KIND + ":" + actor.id);
}

function decode(row: unknown, id: string, ownerId: string): OverviewInbox {
  const result = stored.safeParse(row);
  if (!result.success || result.data.id !== id || result.data.owner_id !== ownerId) throw unavailable();
  const { automatic, hidden, kept } = result.data.metadata;
  if (new Set([...hidden, ...kept]).size !== hidden.length + kept.length) throw unavailable();
  return { version: result.data.version, automatic, hidden, kept };
}

export async function readOverviewInbox(actor: RequestActor): Promise<OverviewInbox> {
  const id = inboxId(actor);
  const { data, error } = await actor.supabase.from("os_records").select(COLUMNS)
    .eq("id", id).eq("owner_id", actor.id).is("archived_at", null).maybeSingle();
  if (error) throw unavailable();
  return data === null ? emptyInbox() : decode(data, id, actor.id);
}

export async function saveOverviewInbox(actor: RequestActor, change: InboxChange): Promise<OverviewInbox> {
  const id = inboxId(actor);
  const input = changeSchema.safeParse(change);
  const hide = new Set(input.data?.hide);
  if (!input.success || input.data.restore?.some(job => hide.has(job))) {
    throw new ApiError(400, "INVALID_INBOX_CHANGE", "결과함 변경 내용을 다시 확인해 주세요.");
  }
  const current = await readOverviewInbox(actor);
  if (input.data.version !== current.version) throw conflict();
  const next = applyInboxChange(current, input.data);
  if (next === current) return current;

  // Keep the authenticated client's personal-space RLS. The record trigger
  // increments version. A concurrent first save must conflict, never upsert.
  const metadata = { kind: KIND, space: "personal", automatic: next.automatic, hidden: next.hidden, kept: next.kept };
  const table = actor.supabase.from("os_records");
  const write = current.version === 0
    ? table.insert({
        id, owner_id: actor.id, record_type: "company_setting", title: "내 AI 결과함 설정",
        status: "active", metadata, created_by: actor.id, updated_by: actor.id,
      })
    : table.update({ metadata, updated_by: actor.id })
        .eq("id", id).eq("owner_id", actor.id).eq("record_type", "company_setting")
        .eq("metadata->>kind", KIND).eq("metadata->>space", "personal")
        .eq("version", current.version).is("archived_at", null);
  const { data, error } = await write.select(COLUMNS).maybeSingle();
  if (error?.code === "23505" || (!error && data === null)) throw conflict();
  if (error) throw unavailable();
  const saved = decode(data, id, actor.id);
  if (saved.version !== next.version) throw unavailable();
  return saved;
}
