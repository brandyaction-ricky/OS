export const kkachiRule = "threads-v23-kkachi-voice-1-timed-v5-selection-2";
const day = 86_400_000;
export type Slot = {
  state: "available" | "approved" | "blocked" | "held" | "off";
  message?: string;
  due?: string;
  approval?: string;
  version?: number;
  proof?: string;
  accountKey?: string;
};

// KST has no DST. Only a human may choose the next slot by accepting its explicit date.
export function nextSlot(now: number) {
  const today = Math.floor((now + 9 * 3600000) / day) * day + 11 * 3600000;
  return new Date(today > now ? today : today + day).toISOString();
}
export function currentSlot(now: number) {
  const slot = Math.floor(now / day) * day + 11 * 3600000;
  return now >= slot && now < slot + 60_000 ? new Date(slot).toISOString() : null;
}
export function freshAt(date: unknown, due: string, now: number) {
  if (typeof date !== "string") return false;
  const published = Date.parse(date);
  return (
    published <= now &&
    Number.isFinite(published) &&
    Date.parse(due) >= published &&
    Math.max(now, Date.parse(due)) - published <= 3 * day
  );
}
export function liveScheduleEnabled(env: Record<string, string | undefined>) {
  const ref = env.KKACHI_PRODUCTION_REF;
  return (
    env.KKACHI_SCHEDULE_ENABLED === "true" &&
    env.VERCEL_ENV === "production" &&
    env.OS_ENVIRONMENT === "production" &&
    env.NEXT_PUBLIC_DEMO_MODE !== "true" &&
    env.META_MODE === "live" &&
    env.KKACHI_LIVE_PUBLISH_ENABLED === "true" &&
    env.THREADS_AUTOMATION_PUBLISH_ENABLED === "true" &&
    env.META_LIVE_PUBLISH_ENABLED === "true" &&
    !!ref &&
    /^[a-z]{20}$/.test(ref) &&
    ref !== "gjmqkrxhoibopmoeiwtd" && ref !== env.KKACHI_INTAKE_DEV_REF &&
    env.NEXT_PUBLIC_SUPABASE_URL === "https://" + ref + ".supabase.co" &&
    !!env.KKACHI_OWNER_ID &&
    !!env.KKACHI_THREADS_ID &&
    !!env.META_TOKEN_ENCRYPTION_KEY &&
    !!env.CRON_SECRET
  );
}
