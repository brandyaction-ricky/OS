// Server side of 첫 화면 · 끝 화면 (lib/myin-front-back.ts): the thumbnail picture of a project and the next-video list.
import { STAGE_RECORD } from "@/lib/youtube-process/stages";
import { NEXT_FALLBACK, VIDEO_ID, type NextVideo } from "@/lib/myin-front-back";
import type { createServiceSupabase } from "@/lib/supabase/server";
import { thumbCandidatePicture } from "./youtube-thumbs";

type Service = ReturnType<typeof createServiceSupabase>;
const MEDIA_BUCKET = "os-content-media";

/** Thumbnail A's text-free picture (the 제작 slot's own photo or candidate, else the 기획안 pick) and its size, or null. */
export async function thumbOpeningPicture(service: Service, projectId: string): Promise<{ path: string; bytes: number } | null> {
  const latest = async (kind: keyof typeof STAGE_RECORD) => {
    const rec = STAGE_RECORD[kind];
    const { data } = await service.from("os_records").select("metadata").eq("parent_id", projectId).eq("record_type", rec.recordType)
      .eq(`metadata->>${rec.key}`, rec.value).is("archived_at", null).order("created_at", { ascending: false }).limit(1);
    return (data?.[0]?.metadata as { yp?: Record<string, unknown> } | undefined)?.yp;
  };
  const make = await latest("make") as { thumbs?: { A?: { edit?: { image?: string; candidate?: string } } } } | undefined;
  const plan = await latest("plan") as { thumbs?: { pick?: { candidate?: string } }[] } | undefined;
  const edit = make?.thumbs?.A?.edit, candidate = edit?.candidate ?? plan?.thumbs?.[0]?.pick?.candidate;
  const path = edit?.image ?? (candidate ? await thumbCandidatePicture(service, projectId, candidate) : null);
  if (!path) return null;
  const slash = path.lastIndexOf("/");
  const { data } = await service.storage.from(MEDIA_BUCKET).list(path.slice(0, slash), { search: path.slice(slash + 1), limit: 1 });
  const bytes = Number((data?.[0]?.metadata as { size?: number } | undefined)?.size ?? 0);
  return bytes > 0 ? { path, bytes } : null;
}

/** The videos the storyboard AI may end on: our recent uploads (the script's last line names one of them) and the fallback three. */
export async function nextVideoCandidates(service: Service): Promise<NextVideo[]> {
  const { data } = await service.from("os_records").select("title,metadata,created_at").eq("record_type", "content_publish")
    .not("metadata->>youtubeVideoId", "is", null).is("archived_at", null).order("created_at", { ascending: false }).limit(40);
  const ours = (data ?? []).flatMap((row) => {
    const m = row.metadata as { youtubeVideoId?: string; privacyStatus?: string };
    return m.youtubeVideoId && VIDEO_ID.test(m.youtubeVideoId) && m.privacyStatus !== "private" && !/쇼츠|숏폼|#shorts|\[QA/i.test(String(row.title))
      ? [{ id: m.youtubeVideoId, title: String(row.title).slice(0, 120) }] : [];
  });
  return [...new Map([...NEXT_FALLBACK, ...ours].map((video) => [video.id, video])).values()].slice(0, 30);
}

