import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/http";
import type { RequestActor } from "@/lib/server/auth";
import { youtubeActor } from "@/lib/server/youtube-process";
import { scheduleEntries } from "@/lib/server/content-schedule-entries";
import { overviewSocial } from "@/lib/server/overview-social";
import { overviewYoutube } from "@/lib/server/overview-youtube";
import { parsePublishingMap } from "@/lib/youtube-process/publishing-map";
import type { Feed, Plan } from "@/lib/youtube-process/publishing";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function channelMap(actor: RequestActor) {
  // Personal channels are listed in the map. Other members see only the explicitly shared registry and their projects.
  if (actor.role !== "admin") return { map: [], warnings: [] };
  const title = "유튜브 채널 지도", policy = "네 교실 유튜브 운영 기준 대조표와 영상 검토표";
  const { data, error } = await actor.supabase.from("os_documents").select("title,content_md")
    .in("title", [title, policy]).eq("status", "canonical").is("archived_at", null).limit(3);
  if (error) throw error;
  const unique = (key: string) => {
    const rows = (data ?? []).filter(row => row.title === key);
    return rows.length === 1 ? String(rows[0].content_md ?? "") : "";
  };
  const map = parsePublishingMap(unique(title), unique(policy));
  return { map, warnings: map.some(c => c.daily) ? [] : [map.length ? "루틴 기준 미확인" : "유튜브 채널 지도 미확인"] };
}

// Pull only dates and the upload receipt. Editing a future date doesn't book a YouTube release.
async function plans(actor: RequestActor) {
  const { data: visible, error: denied } = await actor.supabase.from("os_records").select("id")
    .eq("record_type", "content_topic").eq("metadata->>workflow", "youtube_v1").is("archived_at", null).limit(500);
  if (denied) throw denied;
  const allowed = new Set((visible ?? []).map(row => row.id));
  const { data, error } = await actor.supabase.from("os_records")
    .select("parent_id,plan:metadata->yp->>uploadPlan,intended:metadata->yp->>publishAt,sent:metadata->yp->run->>publishAt,video:metadata->yp->run->>videoId")
    .eq("record_type", "content_package").in("metadata->>packageKind", ["yp_upload", "yp_make"])
    .is("archived_at", null).order("updated_at", { ascending: false }).limit(1000);
  if (error) throw error;
  const byProject = new Map<string, Plan>();
  for (const row of data ?? []) {
    if (!allowed.has(row.parent_id) || !(row.plan || row.intended || row.sent || row.video)) continue;
    const plan: Plan = byProject.get(row.parent_id) ?? { id: row.parent_id };
    if (row.plan) plan.date ??= row.plan;
    if (row.intended) plan.intended ??= row.intended;
    if (row.video) {
      plan.video ??= row.video;
      if (row.sent) plan.sent ??= row.sent;
    }
    byProject.set(row.parent_id, plan);
  }
  return { plans: [...byProject.values()], capped: data?.length === 1000 };
}

// A failed provider must not hide other channels, or be represented as a day of zero posts.
export async function GET(request: Request) {
  try {
    const actor = await youtubeActor(request);
    const [yt, social, calendar, manual, directory] = await Promise.allSettled([
      overviewYoutube(actor), overviewSocial(actor), plans(actor), scheduleEntries(), channelMap(actor),
    ]);
    const feed: Feed = {
      directory: directory.status === "fulfilled" ? directory.value.map : [],
      youtube: yt.status === "fulfilled" ? yt.value : { channels: [], videos: [], checks: [], uploads: [] },
      social: social.status === "fulfilled" ? social.value.items : [],
      plans: calendar.status === "fulfilled" ? calendar.value.plans : [],
      entries: manual.status === "fulfilled" ? manual.value.map(({ id, date, kind, title, assigneeId }) => ({ id, date, kind, title, assigneeId })) : [],
      warnings: [
        ...(directory.status === "fulfilled" ? directory.value.warnings : ["채널 지도 조회 실패"]),
        ...(yt.status === "fulfilled" ? yt.value.warnings : ["유튜브 조회 실패"]),
        ...(social.status === "fulfilled" ? social.value.warnings : ["소셜 게시 기록 조회 실패"]),
        ...(calendar.status === "rejected" ? ["예약 조회 실패"] : calendar.value.capped ? ["최근 일정 기록 1,000건만 표시"] : []),
        ...(manual.status === "rejected" ? ["직접 추가한 일정 조회 실패"] : []),
      ],
    };
    // Do not recover a hidden/private upload through a project's run metadata.
    const known = new Set([...feed.youtube.videos, ...feed.youtube.uploads].map(item => item.id));
    feed.plans = feed.plans.map(plan => plan.video && !known.has(plan.video)
      ? { id: plan.id, date: plan.date, intended: plan.intended } : plan);
    return NextResponse.json(feed, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return apiErrorResponse(error); }
}
