import { createServiceSupabase } from "@/lib/supabase/server";
import { REF_GATE, type GateRef } from "@/lib/youtube-process/ref-gate";
import { DAILY } from "./youtube-channel-analytics";

const DAYS = 180, MIN_IMPRESSIONS = 5_000, TOP = 12;
type Row = { title: string; video: string | null; format: string | null; views: number | null; impressions: number | null; ctr: number | null; retention: number | null; seconds: number | null };

/** 4단계 우리 채널: the videos with the best click-through over the last half year, from the daily rows the channel sync keeps
 *  (노출 · 클릭률 from the Reach report, 시청 유지 from the analytics API). Impressions weigh the 클릭률, views the 유지. */
// ponytail: every connected channel of ours, up to 6,000 daily rows read and summed here; a per-channel SQL view if this gets slow.
export async function ownChannelBest(short: boolean): Promise<GateRef[]> {
  const db = createServiceSupabase();
  const since = new Date(Date.now() - DAYS * 86_400_000).toISOString();
  const sums = new Map<string, { title: string; views: number; impressions: number; clicks: number; watched: number; retentionViews: number; seconds: number }>();
  for (let page = 0; page < 6; page += 1) {
    const { data, error } = await db.from("os_records")
      .select("title, video:metadata->>contentId, format:metadata->>format, views:metadata->views, impressions:metadata->impressions, ctr:metadata->ctr, retention:metadata->retention, seconds:metadata->durationSeconds")
      .eq("record_type", "content_metric").eq("metadata->>dataSource", DAILY).eq("metadata->>format", short ? "shorts" : "long").not("metadata->impressions", "is", null)
      .gte("starts_at", since).order("starts_at", { ascending: false }).range(page * 1000, page * 1000 + 999);
    if (error) break;
    for (const row of (data ?? []) as unknown as Row[]) {
      if (!row.video || !row.impressions) continue;
      const sum = sums.get(row.video) ?? { title: row.title, views: 0, impressions: 0, clicks: 0, watched: 0, retentionViews: 0, seconds: Number(row.seconds ?? 0) };
      const views = Number(row.views ?? 0);
      sum.views += views; sum.impressions += Number(row.impressions); sum.clicks += Number(row.impressions) * Number(row.ctr ?? 0) / 100;
      if (row.retention != null) { sum.watched += views * Number(row.retention); sum.retentionViews += views; }
      sums.set(row.video, sum);
    }
    if ((data?.length ?? 0) < 1000) break;
  }
  return [...sums].filter(([, sum]) => sum.impressions >= MIN_IMPRESSIONS)
    .map(([id, sum]): GateRef => ({ id, title: sum.title, channel: "우리 채널", views: sum.views, subscribers: null, ratio: null, short, seconds: sum.seconds || (short ? 60 : REF_GATE.shortSeconds + 1),
      thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, url: `https://www.youtube.com/watch?v=${id}`, stage: 4,
      ctr: Math.round(sum.clicks / sum.impressions * 1000) / 10, ...(sum.retentionViews ? { retention: Math.round(sum.watched / sum.retentionViews * 10) / 10 } : {}) }))
    .sort((a, b) => b.ctr! - a.ctr!).slice(0, TOP);
}
