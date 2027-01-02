import {createHash} from "node:crypto";
import {kkachiRule} from "@/lib/kkachi-schedule";
import { NextResponse } from "next/server";
import { z } from "zod";
import { isDemoMode } from "@/lib/config";
import { parseJson } from "@/lib/http";
import { safeSecretMatch } from "@/lib/server/auth";
import { createServiceSupabase } from "@/lib/supabase/server";
import { intakeSchema, storyId, intakeEnabled } from "@/lib/kkachi-intake";
import { threadsClaims, threadsClaimsProblem, threadsPostsProblem } from "@/lib/threads-posts";
import { cuesSchema } from "@/lib/threads-video";
import { bucket, readJob, writeJob, verifyObject, scriptHash } from "@/lib/server/threads-video";

export const runtime = "nodejs";
const send = (result: object, status = 200) =>
  NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
const conflict = () => send({ ok: false }, 409);
const columns = "id,title,owner_id,description,version,metadata,status,stage,archived_at";
async function incoming(path: string) {
  const b = bucket();
  const { data: present } = await b.info(path);
  if (present?.version) {
    await verifyObject(path, 100 * 1024 * 1024);
    return null;
  }
  const { data, error } = await b.createSignedUploadUrl(path, { upsert: false });
  if (error || !data?.signedUrl) throw Error("upload");
  return data.signedUrl;
}
export async function POST(req: Request) {
  const prod=process.env.VERCEL_ENV==="production";
  const ref=process.env.KKACHI_PRODUCTION_REF;
  const prodInbox=prod && process.env.OS_ENVIRONMENT==="production" && process.env.KKACHI_PRODUCTION_INBOX==="true" &&
    !!ref && /^[a-z]{20}$/.test(ref) && ref!==process.env.KKACHI_INTAKE_DEV_REF && ref!=="gjmqkrxhoibopmoeiwtd" &&
    process.env.NEXT_PUBLIC_SUPABASE_URL==="https://"+ref+".supabase.co";
  const secret = prod ? process.env.KKACHI_INBOX_SECRET : process.env.KKACHI_VIDEO_WORKER_SECRET;
  const owner = z.string().uuid().safeParse(process.env.KKACHI_OWNER_ID).data;
  if (
    (!prodInbox && !intakeEnabled(process.env)) ||
    (prod && (!secret || secret.length<48 || secret===process.env.KKACHI_VIDEO_WORKER_SECRET || secret===process.env.CRON_SECRET)) ||
    isDemoMode() ||
    !owner ||
    !secret ||
    secret.length < 32 ||
    !safeSecretMatch(req.headers.get("authorization") ?? "", "Bearer " + secret)
  )
    return send({ ok: false }, 403);
  try {
    const data = intakeSchema.parse(await parseJson(req, 250000));
    const db = createServiceSupabase();
    const id = storyId(owner, data.source);
    const { data: existing, error } = await db
      .from("os_records")
      .select(columns)
      .eq("id", id)
      .eq("owner_id", owner)
      .eq("record_type", "content_publish")
      .maybeSingle();
    if (error) return conflict();
    const row = existing ? await readJob(id, owner) : null;
    if (row) return send({ id, state: "exists" });
    // Recover only our own interrupted insert. Never replace a human edit, reopen
    // a decision, or restore an archived draft.
    if (
      existing &&
      (existing.version !== 1 ||
        existing.status !== "draft" ||
        existing.stage !== "making" ||
        existing.archived_at ||
        existing.metadata.kkachiNews !== data.source ||
        existing.metadata.shared ||
        existing.metadata.space !== "personal" ||
        existing.metadata.channel !== "threads")
    )
      return conflict();
    if (data.action === "check") return send({ id, state: "new" });
    const prefix = "kkachi/" + id + "/";
    const input = prefix + "input-" + data.input + ".mp4",
      output = prefix + "review-" + data.output + ".mp4";
    if (data.action === "prepare") {
      const [original, review] = await Promise.all([incoming(input), incoming(output)]);
      return send({ id, state: "upload", original, review });
    }
    const {screening,...payload}=data;
    if (prod && (!screening || screening.rule!==kkachiRule ||
      screening.digest!==createHash("sha256").update(JSON.stringify(payload)).digest("hex") ||
      !/\.(mp4|mov|webm)$/i.test(data.source))) return conflict();
    const age = Date.now() - Date.parse(data.publishedAt);
    const cues = cuesSchema.parse(data.cues);
    const root = data.source.split("/").slice(0, 7).join("/") + "/";
    if (
      age < 0 ||
      age > 72 * 3600000 ||
      cues.some((c) => c.end > data.duration || !/[가-힣]/.test(c.ko)) ||
      !data.title.startsWith("[AI까치] ") ||
      threadsPostsProblem(data.posts, 2) ||
      threadsClaimsProblem(data.posts, data.claims) ||
      threadsClaims(data.posts, data.claims).length !== data.claims.length ||
      data.claims.some((c) => !c.source.startsWith(root)) ||
      !data.posts.every((p) => (p.match(/https?:\/\/\S+/gi) ?? []).every((link) => link.startsWith(root)))
    )
      return conflict();
    const [originalVersion, objectVersion] = await Promise.all(
      [input, output].map((path) => verifyObject(path, 100 * 1024 * 1024)),
    );
    const metadata = {
      channel: "threads",
      step: 0,
      pages: [],
      cuts: [],
      posts: data.posts,
      claims: data.claims,
      space: "personal",
      kkachiNews: data.source,
      kkachiDate: data.publishedAt,
    };
    const item =
      existing ??
      (
        await db
          .from("os_records")
          .insert({
            id,
            record_type: "content_publish",
            title: data.title,
            description: data.description,
            status: "draft",
            stage: "making",
            brand: "AI까치",
            owner_id: owner,
            created_by: owner,
            updated_by: owner,
            metadata,
          })
          .select(columns)
          .single()
      ).data;
    if (
      !item ||
      item.title !== data.title ||
      item.description !== data.description ||
      JSON.stringify(item.metadata.posts) !== JSON.stringify(data.posts)
    )
      return conflict();
    await writeJob(id, owner, 0, {
      stage: "ready",
      input,
      originalVersion,
      output,
      objectVersion,
      source: data.source,
      rights: data.rights,
      digest: data.output,
      duration: data.duration,
      cues,
      start: 0,
      end: null,
      korean: true,
      script: scriptHash(item),
      ...(prod && screening ? {screening:{...screening, publishedAt:data.publishedAt, rendered:data.output}} : {}),
    });
    return send({ id, state: "draft" });
  } catch {
    return conflict();
  }
}
