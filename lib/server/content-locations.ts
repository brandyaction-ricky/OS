import { ApiError } from "@/lib/http";
import { createServiceSupabase } from "@/lib/supabase/server";
import { CONTENT_LOCATION_SETTING_KEY, FIXED_DOCS, pinCandidate, readRoots, remapLocations, withLocationDefaults, type ContentLocations, type FixedDocKey } from "@/lib/content-locations";

// 콘텐츠 위치: one company setting (fixed id). See lib/content-locations.ts.
const RECORD_ID = "c5ced000-0000-4000-8000-000000000002";

async function readRecord() {
  const { data, error } = await createServiceSupabase().from("os_records").select("version,metadata").eq("id", RECORD_ID).eq("record_type", "company_setting").maybeSingle();
  if (error) throw new ApiError(503, "CONTENT_LOCATIONS_READ_FAILED", "콘텐츠 저장 위치를 읽지 못했어요. 잠시 후 다시 시도해 주세요.");
  return data ? { version: Number(data.version), locations: withLocationDefaults(data.metadata) } : null;
}

/**
 * The current locations; before anything was saved, the defaults (today's folders). A failed read also gives the defaults, so a capture
 * is never lost over it: after a move they are an old path, which is still read.
 */
export async function contentLocations(): Promise<ContentLocations> { return (await readRecord().catch(() => null))?.locations ?? withLocationDefaults(null); }

/** Applies a change on top of the latest saved locations; another save in between is read again (3 tries). */
async function changeLocations(actorId: string | null, change: (current: ContentLocations) => ContentLocations | null) {
  const service = createServiceSupabase();
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const current = await readRecord();
    const next = change(current?.locations ?? withLocationDefaults(null));
    if (!next) return current?.locations ?? withLocationDefaults(null);
    if (!current && !actorId) return next;   // the setting is first saved by a person (a folder move or the admin's dashboard); until then nothing is kept
    const metadata = { settingKey: CONTENT_LOCATION_SETTING_KEY, schemaVersion: 1, ...next };
    const query = current
      ? service.from("os_records").update({ metadata, updated_by: actorId }).eq("id", RECORD_ID).eq("version", current.version)
      : actorId && service.from("os_records").insert({ id: RECORD_ID, record_type: "company_setting", title: "콘텐츠 저장 위치", description: "OS가 스스로 저장하는 폴더와 AI가 읽는 고정 문서 (폴더 이동 시 자동 갱신)",
          status: "active", priority: "normal", brand: "브랜디액션", team: "콘텐츠", tags: ["콘텐츠", "설정"], metadata, owner_id: actorId, created_by: actorId, updated_by: actorId });
    if (!query) return next;
    const { data, error } = await query.select("id").maybeSingle();
    if (!error && data) return next;
  }
  throw new ApiError(409, "RECORD_VERSION_CONFLICT", "다른 곳에서 저장 위치를 바꾸는 중이었어요. 다시 해 주세요.");
}

/** 회사 문서에서 폴더를 옮기거나 이름을 바꾼 뒤: saved paths at or under it follow. Returns which locations changed. */
export async function remapContentLocations(actorId: string, from: string, to: string) {
  let changed: string[] = [];
  await changeLocations(actorId, current => { const result = remapLocations(current, from, to); changed = result.changed; return result.changed.length ? result.next : null; });
  return changed;
}

/**
 * The fixed documents' ids. One not pinned yet is pinned once, by its title in its known folders (else the single one anywhere);
 * with no single match it stays unpinned and says why, never guessing between same-named documents.
 */
export async function fixedDocIds(actorId: string | null) {
  const current = await contentLocations();
  const missing = (Object.keys(FIXED_DOCS) as FixedDocKey[]).filter(key => !current.docs[key]);
  if (!missing.length) return { ids: current.docs, unpinned: [] as string[] };
  const { data, error } = await createServiceSupabase().from("os_documents").select("id,title,folder")
    .in("title", missing.map(key => FIXED_DOCS[key].title)).neq("status", "archived").is("archived_at", null).limit(50);
  if (error) return { ids: current.docs, unpinned: missing.map(key => `${FIXED_DOCS[key].label} 확인 실패`) };
  const found = Object.fromEntries(missing.flatMap(key => { const id = pinCandidate(key, data ?? []); return id ? [[key, id]] : []; })) as ContentLocations["docs"];
  const saved = Object.keys(found).length ? await changeLocations(actorId, latest => ({ ...latest, docs: { ...found, ...latest.docs } })).catch(() => ({ ...current, docs: { ...found, ...current.docs } })) : current;
  return { ids: saved.docs, unpinned: missing.filter(key => !saved.docs[key]).map(key => `${FIXED_DOCS[key].label}: 같은 제목 문서가 없거나 여러 개라 연결할 문서를 정해야 해요`) };
}

/** Why a pinned document could not be read: in the trash, not readable by this person, or gone. Never another document of the same name. */
export async function fixedDocProblem(id: string) {
  const { data } = await createServiceSupabase().from("os_documents").select("status,archived_at").eq("id", id).maybeSingle();
  if (!data) return "지워져서 찾을 수 없어요";
  if (data.status === "archived" || data.archived_at) return "휴지통에 있어요";
  return "볼 권한이 없어요";
}

/** The reference archive's folders to read: the current one, then the old ones documents may still sit in. */
export async function archiveRoots() { return readRoots((await contentLocations()).folders.archive); }
/** A PostgREST `or` filter for documents under any of the roots (quoted, so spaces and dots in folder names are safe). */
export const folderUnder = (roots: string[]) => roots.map(root => `folder.like."${root.replace(/["\\]/g, "\\$&")}/%"`).join(",");
/** Where a new reference document goes: the current folder only. */
export async function archiveFolder() { return (await contentLocations()).folders.archive.path; }
