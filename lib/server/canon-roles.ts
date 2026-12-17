import { ApiError } from "@/lib/http";
import { mergeRoles, parseRegistry, REGISTRY_DOCUMENTS } from "@/lib/knowledge/registry";
import type { ChannelStyle } from "@/lib/youtube-process/channel-style";
import type { RequestActor } from "./auth";

// 정본은 역할로 찾는다 (대표 2026-12-17 「둘 다 진행」): a card finds each canon by its role in the role table (§9-2) of the 업무 라우팅·역할
// 색인, and a channel's own 채널 정본 by the id picked on its card, never by title — so a canon can be renamed freely, and pointing a role at
// another document is an edit of that table, not of code. A role or card without a live document stops the caller; nothing is dropped quietly.

type Db = RequestActor["supabase"];
export type RoleDoc = { id: string; title: string; current_version: number; status: string; owner_id: string | null; content_md?: string };
const COLUMNS = "id,title,current_version,status,owner_id";

const unavailable = () => new ApiError(503, "ROLE_DOCS_UNAVAILABLE", "업무 라우팅·역할 색인의 문서를 열지 못했어요. 잠시 뒤 다시 해 주세요.");
const missing = (role: string) => new ApiError(409, "ROLE_DOC_MISSING", `업무 라우팅·역할 색인의 「${role}」 문서를 찾지 못했어요(색인에 없거나 휴지통). 색인의 문서 번호를 확인해 주세요.`);

/** role key → document id, read from the role table; the first registry that names a key wins. */
export async function roleIds(db: Db) {
  const { data, error } = await db.from("os_documents").select("id,content_md").in("id", REGISTRY_DOCUMENTS);
  if (error) throw unavailable();
  const rows = [...(data ?? [])].sort((a, b) => REGISTRY_DOCUMENTS.indexOf(String(a.id)) - REGISTRY_DOCUMENTS.indexOf(String(b.id)));
  return new Map(mergeRoles(rows.map(row => parseRegistry(String(row.content_md ?? "")))).map(role => [role.key, role.id]));
}

/** Each role's live document, in the order asked. `body` adds content_md. */
export async function roleDocs(db: Db, roles: readonly string[], body = false): Promise<RoleDoc[]> {
  const ids = await roleIds(db);
  const wanted = roles.map(role => ({ role, id: ids.get(role) }));
  const unknown = wanted.find(item => !item.id);
  if (unknown) throw missing(unknown.role);
  const { data, error } = await db.from("os_documents").select(body ? `${COLUMNS},content_md` : COLUMNS).in("id", wanted.map(item => item.id!)).neq("status", "archived");
  if (error) throw unavailable();
  return wanted.map(({ role, id }) => {
    const doc = (data as unknown as RoleDoc[] | null)?.find(row => row.id === id);
    if (!doc) throw missing(role);
    return doc;
  });
}
export const roleDoc = async (db: Db, role: string, body = false) => (await roleDocs(db, [role], body))[0];

/** The { id, title, version } shape the procedure lists and canon traces use. */
export const procedureOf = (doc: RoleDoc) => ({ id: doc.id, title: doc.title, version: Number(doc.current_version) });

/** A channel card's own 채널 정본: the document picked on the card in 채널 설정. */
export async function channelCanonDoc(db: Db, card: Pick<ChannelStyle, "name" | "canonId">, body = false): Promise<RoleDoc> {
  if (!card.canonId) throw new ApiError(409, "CHANNEL_CANON_UNSET", `「${card.name}」 채널 카드에 채널 정본이 골라져 있지 않아요. 채널 설정에서 정본을 골라 주세요.`);
  const { data, error } = await db.from("os_documents").select(body ? `${COLUMNS},content_md` : COLUMNS).eq("id", card.canonId).neq("status", "archived").maybeSingle();
  if (error) throw new ApiError(503, "CHANNEL_CANON_READ_FAILED", "채널 정본을 읽지 못했어요. 잠시 뒤 다시 해 주세요.");
  if (!data) throw new ApiError(409, "CHANNEL_CANON_MISSING", `「${card.name}」 채널 카드에 고른 채널 정본을 찾지 못했어요(휴지통). 채널 설정에서 다시 골라 주세요.`);
  return data as unknown as RoleDoc;
}
