import { z } from "zod";

export function sourceLink(raw: string) {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
  const host = u.hostname.replace(/^(www|m|mobile)\./, "");
  const path = u.pathname.replace(/\/$/, "");
  if (["x.com", "twitter.com"].includes(host)) {
    const m = path.match(/^\/([a-zA-Z0-9_]{1,15})\/status\/(\d{8,25})(?:\/video\/\d+)?$/);
    if (m) return { platform: "X", key: "x/" + m[2], url: "https://x.com/" + m[1] + "/status/" + m[2] };
  }
  if (host === "youtube.com" || host === "youtu.be") {
    const id =
      host === "youtu.be"
        ? path.slice(1)
        : path === "/watch"
          ? u.searchParams.get("v")
          : path.match(/^\/(?:shorts|live|embed)\/([\w-]+)$/)?.[1];
    if (id && /^[a-zA-Z0-9_-]{11}$/.test(id))
      return { platform: "YouTube", key: "yt/" + id, url: "https://www.youtube.com/watch?v=" + id };
  }
  if (host === "linkedin.com") {
    const id =
      path.match(/^\/posts\/[\w%.-]+[-_](?:activity|ugcPost|share)-(\d{10,24})(?:-[\w-]+)?$/)?.[1] ??
      path.match(/^\/feed\/update\/urn:li:(?:activity|ugcPost|share):(\d{10,24})$/)?.[1];
    if (id) return { platform: "LinkedIn", key: "li/" + id, url: "https://www.linkedin.com" + path };
  }
  return null;
}
export const sourceSchema = z
  .string()
  .max(1500)
  .transform((s) => sourceLink(s)?.url ?? "")
  .pipe(z.string().min(1));
export const cueSchema = z
  .object({
    start: z.number().min(0).max(300),
    end: z.number().positive().max(300),
    original: z.string().trim().min(1).max(1000),
    ko: z.string().trim().min(1).max(240),
  })
  .strict();
export const cuesSchema = z
  .array(cueSchema)
  .max(250)
  .refine((xs) => xs.every((c, i) => c.start < c.end && (!i || xs[i - 1].end <= c.start)));
export type Cue = z.infer<typeof cueSchema>;
export const trimFields = {
  start: z.number().min(0).max(36000),
  end: z.number().positive().max(36300).nullable(),
  korean: z.boolean(),
};
export function validClip(v: { start: number; end: number | null }) {
  return v.end === null || (v.end > v.start && v.end - v.start <= 300);
}
export const libraryEntry = z
  .object({
    source: sourceSchema,
    title: z.string().trim().min(1).max(180),
    path: z.string().regex(/^(?:moonshot\/originals|licensed)\/[a-zA-Z0-9_-]{1,100}\.mp4$/),
    rights: z.string().trim().min(4).max(350),
    repost: z.literal(true),
    translate: z.boolean(),
    match: z
      .string()
      .regex(/^https:\/\/www\.threads\.com\/@choi\.openai\/post\/[\w-]{4,64}$/)
      .optional(),
    ...trimFields,
  })
  .strict()
  .refine(validClip)
  .refine((e) => !e.korean || e.translate);
export type LibraryEntry = z.infer<typeof libraryEntry>;

export const KKACHI = "ai.kkachi";
export function kkachiItem(item: { title: string; metadata: Record<string, unknown> }) {
  return item.metadata.channel === "threads" && item.title.startsWith("[AI까치");
}
export function videoSources(claims: unknown) {
  const found = new Map<string, { url: string; platform: string; start: number }>();
  for (const claim of Array.isArray(claims) ? claims : []) {
    if (typeof claim?.source !== "string") continue;
    const parsed = sourceLink(claim.source);
    if (!parsed || found.has(parsed.key)) continue;
    const time = new URL(claim.source).searchParams.get("t")?.match(/^(\d+)s?$/);
    found.set(parsed.key, { platform: parsed.platform, url: parsed.url, start: time ? Number(time[1]) : 0 });
  }
  return [...found.values()];
}
export function matchLibrary(claims: unknown, notes: string, entries: LibraryEntry[]) {
  const keys = videoSources(claims).map((c) => sourceLink(c.url)?.key);
  const hits = entries.filter(
    (e) => keys.includes(sourceLink(e.source)?.key) || (e.match && notes.split(/[\s?#]+/).includes(e.match)),
  );
  // Multiple candidate interviews or clips require a human choice.
  return hits.length === 1 && (keys.length <= 1 || Boolean(hits[0].match)) ? hits[0] : null;
}
export type VideoStage = "upload" | "queued" | "working" | "ready" | "failed" | "text";
export type VideoPreview = {
  revision: number;
  version: number;
  stage: VideoStage | "empty";
  proof?: string;
  playback?: string;
  source?: string;
  cues?: Cue[];
  korean?: boolean;
  start?: number;
  end?: number | null;
  duration?: number;
  error?: string;
  rights?: string;
  stale?: boolean;
};
export const videoInput = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("upload"),
      source: sourceSchema,
      rights: z.string().trim().min(4).max(350),
      permitted: z.literal(true),
      ...trimFields,
    })
    .strict(),
  z.object({ action: z.literal("finishUpload") }).strict(),
  z
    .object({ action: z.literal("correct"), lines: z.array(z.string().trim().min(1).max(240)).min(1).max(250) })
    .strict(),
  z.object({ action: z.literal("retry") }).strict(),
  z.object({ action: z.literal("text"), confirmed: z.literal(true) }).strict(),
  z.object({ action: z.literal("library") }).strict(),
]);
export const videoCommand = z
  .object({ revision: z.number().int().nonnegative(), version: z.number().int().positive(), input: videoInput })
  .strict();
