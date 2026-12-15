import type { RequestActor } from "./auth";
import { parseInstagramAccounts, parsePublishingMap } from "../youtube-process/publishing-map.ts";

const root = "02_Wiki/콘텐츠/채널운영";
const youtube = "유튜브 채널 지도";
const policy = "네 교실 유튜브 운영 기준 대조표와 영상 검토표";
const instagram = "인스타그램 계정 지도";

// These maps include personal channels. Read them with the signed-in admin's
// document permissions only. They can be drafts, so require a unique title
// in the designated folder. No document text or staff assignment leaves here.
export async function overviewDirectory(actor: RequestActor) {
  if (actor.type !== "user" || actor.role !== "admin") return { map: [], instagram: [] };
  const { data, error } = await actor.supabase.from("os_documents").select("title,folder,content_md")
    .in("title", [youtube, policy, instagram]).in("folder", [root, root + "/인스타그램", "마케팅/콘텐츠"])
    .neq("status", "archived").is("archived_at", null).limit(12);
  if (error || !data || data.length === 12) throw new Error("채널 지도 조회 실패");
  const unique = (title: string, folder: string) => {
    const rows = data.filter(row => row.title === title && row.folder === folder);
    return rows.length === 1 ? String(rows[0].content_md ?? "") : "";
  };
  return {
    map: parsePublishingMap(unique(youtube, root), unique(policy, "마케팅/콘텐츠")),
    instagram: parseInstagramAccounts(unique(instagram, root + "/인스타그램")),
  };
}
