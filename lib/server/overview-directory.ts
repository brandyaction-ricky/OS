import type { RequestActor } from "./auth";
import { parseInstagramAccounts, parsePublishingMap } from "../youtube-process/publishing-map.ts";

export type DirectoryIds = { youtubeMap?: string; instagramMap?: string; classroomPolicy?: string };
const LABELS: Record<keyof DirectoryIds, string> = { youtubeMap: "유튜브 채널 지도", instagramMap: "인스타그램 계정 지도", classroomPolicy: "네 교실 공통 검토표" };

// The dashboard reads the channel documents by their id (lib/content-locations.ts), so moving or renaming their folder changes
// nothing. Admin only, through the admin's own document scope. A pinned document that cannot be read gives a reason, never
// another document of the same name; `problem` explains it (trash · no access · gone).
export async function overviewDirectory(actor: RequestActor, ids: DirectoryIds = {}, problem?: (id: string) => Promise<string>) {
  if (actor.type !== "user" || actor.role !== "admin") return { map: [], instagram: [], problems: [] as string[] };
  const wanted = Object.values(ids).filter((id): id is string => Boolean(id));
  const { data, error } = wanted.length ? await actor.supabase.from("os_documents").select("id,content_md")
    .in("id", wanted).neq("status", "archived").is("archived_at", null).limit(3) : { data: [], error: null };
  if (error || !data) throw new Error("채널 지도 조회 실패");
  const problems: string[] = [];
  const read = async (key: keyof DirectoryIds) => {
    const id = ids[key];
    if (!id) return "";
    const row = data.find(item => item.id === id);
    if (!row) problems.push(`${LABELS[key]}: ${problem ? await problem(id) : "열 수 없어요"}`);
    return String(row?.content_md ?? "");
  };
  const [youtube, policy, instagram] = await Promise.all([read("youtubeMap"), read("classroomPolicy"), read("instagramMap")]);
  return { map: parsePublishingMap(youtube, policy), instagram: parseInstagramAccounts(instagram), problems };
}
