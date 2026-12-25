import { randomUUID } from "node:crypto";
import { ApiError } from "@/lib/http";
import { createServiceSupabase } from "@/lib/supabase/server";
import { addDays, ptDay, ytFormat } from "@/lib/youtube-channel-analytics";
import { DAYS_PER_VIDEO, KPI_CHANNELS, KpiError, SETTLED, applyKpiChange, channelName, cleanSettings, kstToday, seesKpi, videosFromDays, type KpiBoard, type KpiChange, type KpiState, type MetricDayRow, type VideoExtra } from "@/lib/youtube-process/kpi";
import type { RequestActor } from "./auth";
import { youtubeAnalyticsConnected } from "./channel-metrics";
import { channelUploads, google } from "./youtube-channel-analytics";
import { getYoutubeAccessToken, type YoutubeStoredConnection } from "./youtube-oauth";

// 채널 KPI: what people decide (기준 · 가설 · 직접 적은 숫자) in one company setting, and the two numbers YouTube gives only per video
// (구독자 밖 도달 · 처음 30초) in another, so the morning collection never collides with a person's save. Everything else is read from
// the daily rows the OS already collects.
const STATE_ID = "c5ced000-0000-4000-8000-000000000004", EXTRA_ID = "c5ced000-0000-4000-8000-000000000005";
/** Enough for 10 videos before the week shown at one 롱폼 a week, and for the last two weeks. */
const WINDOW_DAYS = 120;
const readFailed = () => new ApiError(503, "CONTENT_KPI_READ_FAILED", "KPI를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.");

async function readSetting(id: string) {
  const { data, error } = await createServiceSupabase().from("os_records").select("version,metadata").eq("id", id).eq("record_type", "company_setting").maybeSingle();
  if (error) throw readFailed();
  return data ? { version: Number(data.version), metadata: (data.metadata ?? {}) as Record<string, unknown> } : null;
}
/** Insert or versioned update; false when another save came first. */
async function writeSetting(id: string, version: number | null, title: string, metadata: Record<string, unknown>, actorId: string) {
  const service = createServiceSupabase();
  const query = version === null
    ? service.from("os_records").insert({ id, record_type: "company_setting", title, status: "active", priority: "normal", brand: "브랜디액션", team: "콘텐츠", tags: ["콘텐츠", "KPI"], metadata,
        owner_id: actorId, created_by: actorId, updated_by: actorId })
    : service.from("os_records").update({ metadata, updated_by: actorId }).eq("id", id).eq("version", version);
  const { data, error } = await query.select("id").maybeSingle();
  return !error && Boolean(data);
}
const stateOf = (metadata?: Record<string, unknown>): KpiState => ({ settings: cleanSettings(metadata?.settings as KpiState["settings"]),
  hypotheses: Array.isArray(metadata?.hypotheses) ? metadata.hypotheses as KpiState["hypotheses"] : [], hand: (metadata?.hand ?? {}) as KpiState["hand"] });

async function readVideos(now: Date) {
  const service = createServiceSupabase(), from = addDays(ptDay(now), -WINDOW_DAYS), rows: MetricDayRow[] = [];
  const extra = readSetting(EXTRA_ID);
  extra.catch(() => undefined);
  for (let at = 0; ; at += 1000) {
    const { data, error } = await service.from("os_content_metric_days").select("day,video,channel,title,source_url,published,views,minutes,impressions,ctr")
      .in("channel", KPI_CHANNELS.map(channel => channel.channelId)).eq("format", "long").gte("day", from).gte("published", from).order("record_id").range(at, at + 999);
    if (error) throw readFailed();
    rows.push(...(data ?? []) as MetricDayRow[]);
    if ((data?.length ?? 0) < 1000) break;
  }
  const through = rows.reduce<string | null>((last, row) => !last || row.day > last ? row.day : last, null);
  return { videos: videosFromDays(rows, ((await extra)?.metadata.videos ?? {}) as VideoExtra, ptDay(now), ptDay), through };
}

/** 협업 담당자 neither read nor change it. */
async function kpiReader(actor: RequestActor) {
  const { data, error } = await createServiceSupabase().from("os_profiles").select("role,affiliation").eq("id", actor.id).maybeSingle();
  if (error || !data) throw readFailed();
  if (!seesKpi(data)) throw new ApiError(403, "CONTENT_KPI_STAFF_ONLY", "KPI는 직원만 볼 수 있어요.");
}

export async function kpiBoard(actor: RequestActor, now = new Date()): Promise<KpiBoard> {
  await kpiReader(actor);
  const [state, feed, members] = await Promise.all([readSetting(STATE_ID), readVideos(now),
    createServiceSupabase().from("os_profiles").select("id,display_name,role,affiliation").eq("is_active", true).order("display_name")]);
  return { state: stateOf(state?.metadata), ...feed, members: (members.data ?? []).filter(member => member.role !== "admin" && seesKpi(member)).map(member => ({ id: String(member.id), name: String(member.display_name ?? "") })), me: { id: actor.id, admin: actor.role === "admin" } };
}

/** One change on the latest state (3 tries). 맞음 also makes the 굳힐 일 task; undoing it puts the task in the bin. */
export async function changeKpi(actor: RequestActor, change: KpiChange, now = new Date()) {
  await kpiReader(actor);
  const service = createServiceSupabase(), id = randomUUID(), iso = now.toISOString();
  const { videos } = change.action === "add" || change.action === "judge" ? await readVideos(now) : { videos: { brandy: [], think: [], marketing: [], ssam: [] } };
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const current = await readSetting(STATE_ID), before = stateOf(current?.metadata);
    let next: KpiState;
    try { next = applyKpiChange(before, change, { id: actor.id, name: actor.name, admin: actor.role === "admin" }, videos, { iso, today: kstToday(now.getTime()), id }); }
    catch (error) { if (error instanceof KpiError) throw new ApiError(error.status, "CONTENT_KPI_REFUSED", error.message); throw error; }
    if (!await writeSetting(STATE_ID, current?.version ?? null, "채널 KPI", { kind: "content_kpi", schemaVersion: 1, ...next }, actor.id)) continue;
    const item = "id" in change ? next.hypotheses.find(other => other.id === change.id) : undefined;
    let warning: string | undefined;
    if (change.action === "judge" && item?.taskId) {
      // The person who wrote the hypothesis keeps doing it from now on.
      const { error } = await service.from("os_records").insert({ id: item.taskId, record_type: "task", title: item.keep || item.change, description: `${channelName(item.channel)} 가설이 맞아서 앞으로 늘 이렇게 해요: ${item.change}`,
        status: "planned", priority: "normal", brand: "브랜디액션", team: "콘텐츠", tags: ["KPI", "굳힐 일"], assignee_id: item.byId, owner_id: actor.id, created_by: actor.id, updated_by: actor.id, metadata: { kind: "kpi_keep", hypothesisId: item.id } });
      if (error) { console.error("[content-kpi] task", error.code); warning = "판정은 저장했지만 업무를 만들지 못했어요. 되돌린 뒤 다시 확정해 주세요."; }
    }
    const undone = change.action === "unjudge" ? before.hypotheses.find(other => other.id === change.id)?.taskId : undefined;
    if (undone) {
      const { error } = await service.from("os_records").update({ archived_at: iso, updated_by: actor.id }).eq("id", undone).eq("record_type", "task").is("archived_at", null);
      if (error) { console.error("[content-kpi] task undo", error.code); warning = "되돌렸지만 만들어진 업무는 남아 있어요. 업무에서 지워 주세요."; }
    }
    return { state: next, warning };
  }
  throw new ApiError(409, "RECORD_VERSION_CONFLICT", "다른 사람이 KPI를 고치는 중이었어요. 새로 불러와 다시 해 주세요.");
}

type Report = { columnHeaders?: { name?: string }[]; rows?: unknown[][] };
const ANALYTICS = "https://youtubeanalytics.googleapis.com/v2/reports?";
/** 구독자가 아닌 사람의 조회 비율 (percent) over the video's first 3 days, null without views. */
export function reachOf(report: Report) {
  const rows = report.rows ?? [], sum = (name?: string) => rows.filter(row => !name || row[0] === name).reduce((total, row) => total + (Number(row[1]) || 0), 0);
  return sum() ? sum("UNSUBSCRIBED") / sum() * 100 : null;
}
/** Of the plays, how many were still watching at 30 seconds (percent): the report has 100 points along the video's length. */
export function hookOf(report: Report, seconds: number) {
  const target = 30 / seconds, near = (report.rows ?? []).map(row => [Number(row[0]), Number(row[1])]).filter(([at, ratio]) => Number.isFinite(at) && Number.isFinite(ratio)).sort((a, b) => Math.abs(a[0] - target) - Math.abs(b[0] - target))[0];
  return near ? near[1] * 100 : null;
}

/** Each 롱폼's 구독자 밖 도달 and 처음 30초, once, when its first 3 days are final. The first run reads the last 120 days. */
export async function collectKpiVideos(now = new Date(), budgetMs = 200_000) {
  const started = Date.now(), today = ptDay(now), counts = { channels: 0, videos: 0, reconnectRequired: 0, laterForTime: 0, failures: 0 };
  const { data, error } = await createServiceSupabase().from("os_youtube_connections").select("*").in("channel_id", KPI_CHANNELS.map(channel => channel.channelId));
  if (error) throw new ApiError(503, "YOUTUBE_CONNECTIONS_UNAVAILABLE", "YouTube 연결을 읽지 못했습니다.");
  const have = ((await readSetting(EXTRA_ID))?.metadata.videos ?? {}) as VideoExtra, found: VideoExtra = {};
  let owner = "";
  for (const connection of (data ?? []) as YoutubeStoredConnection[]) {
    if (!youtubeAnalyticsConnected(connection)) { counts.reconnectRequired++; continue; }
    try {
      const token = await getYoutubeAccessToken(connection.owner_id, connection.channel_id);
      owner ||= connection.owner_id; counts.channels++;
      for (const video of await channelUploads(token, connection.channel_id)) {
        const published = ptDay(video.publishedAt), seconds = video.durationSeconds ?? 0;
        if (have[video.id] || ytFormat(seconds) !== "long" || seconds <= 30 || published < addDays(today, -WINDOW_DAYS) || addDays(published, SETTLED) > today) continue;
        if (Date.now() - started > budgetMs) { counts.laterForTime++; continue; }
        try {
          const ask = (dimensions: string, metrics: string) => google<Report>(ANALYTICS + new URLSearchParams({ ids: "channel==MINE", startDate: published, endDate: addDays(published, DAYS_PER_VIDEO - 1), dimensions, metrics, filters: `video==${video.id}` }), token);
          const [reach, hook] = await Promise.all([ask("subscribedStatus", "views"), ask("elapsedVideoTimeRatio", "audienceWatchRatio")]);
          found[video.id] = { reach: reachOf(reach), hook: hookOf(hook, seconds) };
          counts.videos++;
        } catch { counts.failures++; }
      }
    } catch { counts.failures++; }
  }
  for (let attempt = 0; Object.keys(found).length; attempt += 1) {
    const current = await readSetting(EXTRA_ID);
    if (await writeSetting(EXTRA_ID, current?.version ?? null, "채널 KPI (영상별 숫자)", { kind: "content_kpi_videos", schemaVersion: 1, videos: { ...current?.metadata.videos as VideoExtra, ...found } }, owner)) break;
    if (attempt === 2) throw new ApiError(409, "RECORD_VERSION_CONFLICT", "영상별 숫자를 저장하지 못했습니다.");
  }
  return counts;
}
