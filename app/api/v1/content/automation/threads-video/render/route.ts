import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { isDemoMode } from "@/lib/config";
import { parseJson } from "@/lib/http";
import { safeSecretMatch } from "@/lib/server/auth";

import { bucket, writeJob, verifyObject, original, oldestJob, discover, readJob } from "@/lib/server/threads-video";
import { cuesSchema } from "@/lib/threads-video";

export const runtime = "nodejs";
const idVersion = { id: z.string().uuid(), version: z.number().int().positive() };
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("claim") }).strict(),
  z
    .object({
      action: z.literal("fail"),
      ...idVersion,
      error: z.enum(["input", "speech", "translation", "render", "storage"]),
    })
    .strict(),
  z
    .object({
      action: z.literal("finish"),
      ...idVersion,
      digest: z.string().regex(/^[a-f0-9]{64}$/),
      duration: z.number().positive().max(300.1),
      cues: cuesSchema,
    })
    .strict(),
]);
const json = (v: object, status = 200) =>
  NextResponse.json(v, { status, headers: { "Cache-Control": "private, no-store" } });
const fail = () => json({ ok: false }, 409);
export async function POST(req: Request) {
  const secret = process.env.KKACHI_VIDEO_WORKER_SECRET;
  if (
    isDemoMode() ||
    !secret ||
    secret.length < 32 ||
    !safeSecretMatch(req.headers.get("authorization") ?? "", "Bearer " + secret)
  )
    return json({ ok: false }, 403);
  try {
    const data = schema.parse(await parseJson(req, 400000));
    if (data.action === "claim") {
      const row = (await oldestJob()) ?? (await discover());
      if (!row) return json({ job: null });
      const j = row.payload;
      const output = "kkachi/" + row.publication_id + "/review-" + randomUUID() + ".mp4";
      const input = await original(row).catch(() => null);
      const upload = await bucket().createSignedUploadUrl(output, { upsert: false });
      if (!input || !upload.data) {
        await writeJob(row.publication_id, row.owner_id, row.revision, { ...j, stage: "failed", error: "storage" });
        return fail();
      }
      await writeJob(row.publication_id, row.owner_id, row.revision, { ...j, stage: "working", output });
      return json({
        job: {
          id: row.publication_id,
          version: row.revision + 1,
          input,
          upload: upload.data.signedUrl,
          start: j.start,
          end: j.end,
          korean: j.korean,
          cues: j.cues,
        },
      });
    }
    const row = await readJob(data.id, process.env.KKACHI_OWNER_ID ?? "");
    const j = row?.payload;
    if (
      !row ||
      row.revision !== data.version ||
      j?.stage !== "working" ||
      !j.output?.startsWith("kkachi/" + data.id + "/review-")
    )
      return fail();
    if (data.action === "fail") {
      await writeJob(row.publication_id, row.owner_id, row.revision, { ...j, stage: "failed", error: data.error });
      return json({ ok: true });
    }
    if (j.end !== null && Math.abs(j.end - j.start - data.duration) > 0.3) return fail();
    if (
      j.korean !== !!data.cues.length ||
      data.cues.some((c) => c.end > data.duration) ||
      (j.cues.length &&
        JSON.stringify(j.cues.map((c) => [c.start, c.end, c.original, c.ko])) !==
          JSON.stringify(data.cues.map((c) => [c.start, c.end, c.original, c.ko])))
    )
      return fail();
    const objectVersion = await verifyObject(j.output, 100 * 1024 * 1024);
    await writeJob(row.publication_id, row.owner_id, row.revision, {
      ...j,
      objectVersion,
      stage: "ready",
      duration: data.duration,
      digest: data.digest,
      cues: data.cues,
    });
    return json({ ok: true });
  } catch {
    return fail();
  }
}
