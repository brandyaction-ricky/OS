import { createHash } from "node:crypto";
import { z } from "zod";
const hash = z.string().regex(/^[0-9a-f]{64}$/);
const text = z.string().trim().min(1).max(500);
const url = z
  .string()
  .max(900)
  .url()
  .refine((s) => {
    const u = new URL(s);
    return (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      !u.port &&
      !u.search &&
      !u.hash &&
      u.hostname === "github.com" &&
      /^\/[\w-]+\/[\w.-]+\/blob\/[a-f0-9]{40}(?:[a-f0-9]{24})?\/[\w./-]+$/.test(u.pathname) &&
      u.href === s
    );
  });
const media = url.refine((v) => /\.(?:gif|mp4|webm|mov)$/i.test(v));
const claim = z
  .object({
    text,
    post: z.number().int().min(0).max(3),
    sentence: z.number().int().min(0).max(60),
    kind: z.enum(["fact", "interpretation"]),
    source: url,
  })
  .strict();
const ref = { source: media };
const files = { ...ref, input: hash, output: hash };
export const intakeSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("check"), ...ref }).strict(),
  z.object({ action: z.literal("prepare"), ...files }).strict(),
  z
    .object({
      action: z.literal("store"),
      ...files,
      title: text.max(130),
      description: text,
      rights: text.max(350),
      duration: z.number().positive().max(300.1),
      cues: z.array(z.unknown()).min(1).max(250),
      posts: z.array(text).min(2).max(4),
      claims: z.array(claim).min(2).max(100),
      publishedAt: z.string().datetime({ offset: true }),
      screening: z.object({ rule: text, digest: hash, originalAudio: z.literal(true) }).strict().optional(),
    })
    .strict(),
]);
// Repeated downloads of the same upstream demo (even after a README-only change)
// have one owner-scoped identity. No client-chosen destination or update verb.
export function storyId(owner: string, source: string) {
  const media = source.replace(/\/blob\/[a-f0-9]{40}(?:[a-f0-9]{24})?\//, "/").toLowerCase();
  const h = createHash("sha256")
    .update(JSON.stringify(["kkachi-inbox-v1", owner, media]))
    .digest("hex");
  return [h.slice(0, 8), h.slice(8, 12), "5" + h.slice(13, 16), "a" + h.slice(17, 20), h.slice(20, 32)].join(
    "-",
  );
}
export function intakeEnabled(env: Record<string, string | undefined>) {
  return (
    env.VERCEL_ENV === "preview" &&
    ["development", "qa", "preview"].includes(env.OS_ENVIRONMENT ?? "") &&
    /^[a-z]{20}$/.test(env.KKACHI_INTAKE_DEV_REF ?? "") &&
    env.NEXT_PUBLIC_SUPABASE_URL === "https://" + env.KKACHI_INTAKE_DEV_REF + ".supabase.co" &&
    env.KKACHI_AUTO_PREPARE === "true" &&
    ["KKACHI_LIVE_PUBLISH_ENABLED", "THREADS_AUTOMATION_PUBLISH_ENABLED", "META_LIVE_PUBLISH_ENABLED"].every(
      (k) => env[k] === "false",
    )
  );
}
