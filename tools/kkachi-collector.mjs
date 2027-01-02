import { readFile, writeFile, mkdtemp, rm, rename, stat, readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { parseEnv } from "node:util";
import { createHash } from "node:crypto";
import { prepareCopy, finishClip, downloadOriginal, reviseCopy } from "./kkachi-media.mjs";
import { findNews, originalFor, isRecent, readerInterest } from "./kkachi-sources.mjs";
import { discoverChannels } from "./kkachi-channels.mjs";
import { mix } from "./kkachi-news.mjs";
import { discoverySignal, selectionEdition } from "./kkachi-selection.mjs";
import { auditDraft, auditBound, standard } from "./kkachi-standard.mjs";
import { requireVoiceExamples, voiceEdition } from "./kkachi-voice.mjs";
import { intakeSchema } from "../lib/kkachi-intake.ts";

const read = async (file) => JSON.parse(await readFile(file, "utf8"));
async function optional(file, fallback) {
  try {
    return await read(file);
  } catch (e) {
    if (e.code === "ENOENT") return fallback;
    throw e;
  }
}
async function atomic(file, obj) {
  await writeFile(file + ".new", JSON.stringify(obj, null, 2), { mode: 0o600 });
  await rename(file + ".new", file);
}
async function secret(file) {
  const s = await stat(file);
  if (!s.isFile() || s.mode & 0o077 || s.uid !== process.getuid()) throw Error("permissions");
  return (await readFile(file, "utf8")).trim();
}
const kst = (now) => new Date(now + 9 * 3600000).toISOString().slice(0, 10);
const digest = (b) => createHash("sha256").update(b).digest("hex");
export function intake(host, token, get = fetch) {
  if (!/^https:\/\/brandyaction-[a-z0-9]{9}-brandyaction-os\.vercel\.app$/.test(host) || token.length < 48)
    throw Error("DEV config");
  return inboxClient(host, token, get);
}
// A production inbox has a distinct write-only credential. No DEV redirect or fallback.
export function productionInbox(token, storageRef, get = fetch) {
  if (!/^[a-z]{20}$/.test(storageRef??"") || storageRef==="gjmqkrxhoibopmoeiwtd" || token.length<48) throw Error("production config");
  const api=inboxClient("https://brandyaction-os.vercel.app", token, get);
  const send = async (clip) => {
    if (!auditBound(clip.audit, clip.payload) || clip.payload.screening) throw Error("standard");
    const screened = {...clip.payload, screening:{rule:standard,digest:clip.audit.digest,originalAudio:true}};
    return deliverTo({...clip,payload:screened},api,get,"https://"+storageRef+".supabase.co");
  };
  return {api,send};
}
function inboxClient(host,token,get) {
  return async (body) => {
    const data = intakeSchema.parse(body);
    const r = await get(host + "/api/v1/content/automation/threads-video/intake", {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify(data),
      redirect: "error",
      signal: AbortSignal.timeout(45000),
    });
    if (!r.ok) throw Error("inbox " + r.status);
    const result = await r.json();
    if (
      !/^[0-9a-f-]{36}$/.test(result.id) ||
      !["exists", { check: "new", prepare: "upload", store: "draft" }[body.action]].includes(result.state)
    )
      throw Error("contract");
    return result;
  };
}
export async function deliver(clip, api, get = fetch) {
  return deliverTo(clip,api,get,"https://gjmqkrxhoibopmoeiwtd.supabase.co");
}
async function deliverTo({ payload, original, review }, api, get, storageOrigin) {
  intakeSchema.parse(payload);
  const { source, input, output } = payload;
  if (digest(original) !== input || digest(review) !== output) throw Error("checksum");
  const dest = await api({ action: "prepare", source, input, output });
  if (dest.state === "exists") return dest;
  for (const [link, name, data] of [
    [dest.original, "input-" + input, original],
    [dest.review, "review-" + output, review],
  ]) {
    if (link === null) continue;
    const u = new URL(link);
    if (
      u.origin !== storageOrigin ||
      u.username ||
      u.password ||
      !u.searchParams.get("token") ||
      u.pathname !== "/storage/v1/object/upload/sign/os-content-media/kkachi/" + dest.id + "/" + name + ".mp4"
    )
      throw Error("storage");
    const r = await get(u.href, {
      method: "PUT",
      body: data,
      redirect: "error",
      signal: AbortSignal.timeout(90000),
      headers: { "Content-Type": "video/mp4", "x-upsert": "false" },
    });
    if (!r.ok) throw Error("upload " + r.status);
    await r.body?.cancel();
  }
  return api(payload);
}
const idFor = (r) => r.name + "@" + (r.tag || "initial");
export function priorities(items, history) {
  const recent = history.slice(-19);
  const weight = (r) => mix[r.category] / (1 + recent.filter((h) => h.category === r.category).length);
  const result = [];
  const remaining = items.filter(readerInterest);
  const score = (r) =>
    readerInterest(r) +
    Math.min(5, r.signal || 0) +
    discoverySignal(r) +
    Number(!!r.creatorDemo) +
    Number(!!r.referral);
  while (remaining.length) {
    remaining.sort(
      (a, b) =>
        score(b) - score(a) ||
        Number(!!b.tag) - Number(!!a.tag) ||
        weight(b) - weight(a) ||
        b.stars - a.stars,
    );
    const row = remaining.shift();
    result.push(row);
    recent.push(row);
  }
  return result;
}
function reason(e) {
  const msg = e?.message;
  if (
    [
      "caption length",
      "ordinary",
      "opening",
      "language mismatch",
      "uncertain speech",
      "speech",
      "translation",
      "caption safety",
      "large",
    ].includes(msg)
  )
    return msg;
  return /^(?:standard|audience|sound|duration|source|old video|old mirror|size|format|empty|audio rights|no official demo|rights|not AI|alignment|topic|editorial hold|copy|claims|headline|vision API|editor request failed|rate|storage|checksum|contract|permissions|(?:inbox|upload) \d{3})$/.test(
    msg,
  )
    ? msg
    : e?.name === "ZodError"
      ? "validation"
      : e?.name === "TypeError" || e?.name === "TimeoutError"
        ? "connection"
        : "processing";
}
export async function runCollection({
  root,
  api,
  key,
  history = [],
  now = Date.now(),
  discover = findNews,
  channels = discover === findNews ? discoverChannels : null,
  resolve = originalFor,
  download = downloadOriginal,
  prepare = prepareCopy,
  render = finishClip,
  judge,
  previousReviews = [],
  previousHolds = [],
  send = deliver,
}) {
  if (previousReviews.length > 3) throw Error("contract");
  const target = 3 - previousReviews.length;
  history = [...history, ...previousReviews];
  const day = kst(now);
  const file = join(root, "state.json"),
    queued = join(root, "pending"),
    status = join(root, "status.json");
  const state = await optional(file, { history: [], tried: [] });
  if (day !== state.day) Object.assign(state, { day, attempts: 0, added: 0 });
  state.tried = state.tried.filter((e) => now - e.at < 4 * 86400000);
  const log = { time: new Date(now).toISOString(), scanned: 0, found: 0, holds: {}, results: [] };
  const flush = () => atomic(file, state);
  const report = async (phase) => {
    Object.assign(log, { phase, day, attempts: state.attempts, added: state.added });
    await atomic(status, log);
    return log;
  };
  const hold = (s) => {
    log.holds[s] = (log.holds[s] || 0) + 1;
  };
  const remember = async (r, why) => {
    state.tried.push({ key: idFor(r), at: now, why });
    await flush();
  };
  const sendPending = async () => {
    const entry = await optional(join(queued, "ready.json"), null);
    if (!entry) return;
    if (
      entry.rule !== standard ||
      !auditBound(entry.audit, entry.payload) ||
      !/\.(mp4|mov|webm)$/i.test(entry.payload.source)
    ) {
      // Retain old pending work locally, without inserting a stale silent clip.
      await rename(queued, join(root, "held-prior-" + now));
      hold("prior rules");
      return;
    }
    if (!isRecent(entry.payload.publishedAt, now)) {
      hold("expired");
      await rm(queued, { recursive: true });
      return;
    }
    const result = await send(
      {
        payload: entry.payload,
        audit: entry.audit,
        original: await readFile(join(queued, "input-notice.mp4")),
        review: await readFile(join(queued, "output-notice.mp4")),
      },
      api,
    );
    if (!["draft", "exists"].includes(result.state)) throw Error("contract");
    if (!state.history.some((h) => h.id === entry.history.id)) {
      state.history.push(entry.history);
      state.history = state.history.slice(-90);
      state.added++;
      await flush();
    }
    log.results.push(result.id);
    await rm(queued, { recursive: true });
  };
  try {
    await report("checking");
    for (const name of await readdir(root))
      if (/^work-[a-zA-Z0-9]{6}$/.test(name)) await rm(join(root, name), { recursive: true, force: true });
    if (state.added < target) await sendPending();
    if (state.added >= target || state.attempts >= 5) return report("daily limit");
    const prior = [...history, ...state.history];
    const all = [];
    if (channels) {
      const seed = await optional(join(root, "source-links.json"), []);
      const { report, rows } = await channels(now, prior, fetch, Array.isArray(seed) ? seed : []);
      await atomic(join(root, "channels.json"), { time: log.time, ...report });
      log.channels = report.counts;
      log.channelErrors = report.failures;
      all.push(...rows);
    }
    try {
      const found = await discover(now, prior);
      for (const row of found) {
        const existing = all.find((item) => idFor(item) === idFor(row));
        if (!existing) all.push(row);
        else if (row.creatorDemo) Object.assign(existing, row);
      }
    } catch (e) {
      if (!all.length) throw e;
      hold(reason(e));
    }
    log.found = all.length;
    const rows = priorities(
      all.filter((r) => !state.tried.some((t) => t.key === idFor(r)) && !previousHolds.includes(idFor(r))),
      prior,
    );
    log.shortlisted = rows.length;
    let interrupted = 0;
    const queue = rows.slice(0, 36).map((row) => ({ row, read: () => resolve(row, now) }));
    // Retry another pinned file only before paid work has started. The same
    // project can never earn an extra editorial attempt by supplying more clips.
    let extra = 0;
    while (queue.length) {
      const { row, read: readMovie, alternate } = queue.shift();
      if (state.added >= target || state.attempts >= 5) break;
      if (!alternate) log.scanned++;
      let s;
      const tryNext = (reason) => {
        if (
          !s?.nextMovie ||
          extra >= 12 ||
          !["sound", "duration", "format", "size", "empty", "source"].includes(reason)
        )
          return false;
        queue.unshift({ row, read: s.nextMovie, alternate: true });
        log.alternateFiles = ++extra;
        return true;
      };
      try {
        s = await readMovie();
      } catch (e) {
        const code = reason(e);
        hold(code);
        if (code === "rate") continue;
        if (!["source", "connection", "processing"].includes(code)) await remember(row, code);
        continue;
      }
      // The DEV connection may have gone idle while decoding a previous
      // recording. Only the read-only duplicate check is safe to replay here.
      const check = () => api({ action: "check", source: s.source });
      const existing = await check().catch(async (e) => {
        if (reason(e) !== "connection") throw e;
        log.reconnected = (log.reconnected || 0) + 1;
        return check();
      });
      if (existing.state === "exists") {
        await remember(row, "exists");
        continue;
      }
      if (existing.state !== "new") throw Error("contract");
      // A public download cannot incur model charges. Interrupted downloads are
      // safe to try on the next tick, separately from the metered editing budget.
      await report("downloading");
      let original;
      try {
        original = await download(s);
      } catch (e) {
        const code = reason(e);
        if (tryNext(code)) continue;
        hold("download " + code);
        if (code === "rate") break;
        if (["size", "empty", "host"].includes(code)) await remember(row, code);
        else if (++interrupted >= 2) break;
        continue;
      }
      const dir = await mkdtemp(join(root, "work-"));
      // Local decoding is free. Silent clips cannot consume a paid editing slot.
      let metered = false;
      const start = async () => {
        if (metered) return;
        state.attempts++;
        await remember(row, "started");
        metered = true;
        await report("editing");
      };
      try {
        const info = await prepare(
          dir,
          s,
          await key(),
          prior,
          async (meta) => atomic(join(dir, "analysis.json"), meta),
          now,
          original,
          start,
        );
        const clip = await render(dir, s, info);
        let payload, audit;
        for (let revision = 0; revision < 2; revision++) {
          payload = intakeSchema.parse({
            ...clip.payload,
            description: (
              "AI까치 주제·도입 " +
              selectionEdition +
              "판 · 사람 검수 대기 · " +
              clip.payload.description
            ).slice(0, 500),
          });
          audit = await auditDraft(s, { ...info, revision }, payload, await key(), now, judge);
          state.audits = [...(state.audits || []), audit].slice(-45);
          await flush();
          if (auditBound(audit, payload)) break;
          const c = audit.checks;
          if (!c.standout) throw Error("ordinary");
          // A failed source, speech or news-value check cannot be repaired by changing tone.
          if (revision || !c.news || !c.captions || !c.evidence || !c.issue || !info.story.facts)
            throw Error(!c.specific || !c.advance ? "opening" : "standard");
          info.copy = await reviseCopy(s, info, await key(), c.issue);
          const { posts, claims, title } = info.copy;
          Object.assign(clip.payload, { posts, claims, title });
        }
        if (!auditBound(audit, payload)) throw Error("standard");
        const h = {
          id: info.story.id,
          change: info.story.change,
          category: s.category,
          source: s.source,
          angle: info.copy.angle,
        };
        await atomic(join(dir, "ready.json"), {
          rule: standard,
          audit,
          payload,
          history: h,
        });
        await rename(dir, queued);
        prior.push(h);
      } catch (e) {
        const code = reason(e);
        if (!metered && tryNext(code)) {
          await rm(dir, { recursive: true, force: true });
          continue;
        }
        hold(code);
        if (metered) state.tried.at(-1).why = code;
        else if (!["connection", "processing", "permissions"].includes(code)) await remember(row, code);
        await flush();
        await rm(dir, { recursive: true, force: true });
        if (["vision API", "permissions", "editor request failed", "connection"].includes(code)) break;
        continue;
      }
      await report("saving");
      await sendPending();
    }
    return report("idle");
  } catch (e) {
    hold(reason(e));
    await report("retry");
    throw e;
  }
}
export async function main(root = process.cwd(), reviewDir, previousReviews = [], previousHolds = []) {
  process.umask(0o077);
  const parent = dirname(root);
  const { host, voice, publicMetadata, productionInboxRef } = await read(join(root, "collector.json"));
  if (publicMetadata === "gh") process.env.KKACHI_PUBLIC_METADATA = "gh";
  if (voice !== voiceEdition) throw Error("voice edition mismatch");
  requireVoiceExamples();
  const conf = JSON.parse(await secret(join(parent, "service.json")));
  if (productionInboxRef && (reviewDir || host!=="https://brandyaction-os.vercel.app")) throw Error("production config");
  const {api,send} = productionInboxRef
    ? productionInbox(await secret(join(parent, "production-inbox-token")),productionInboxRef)
    : {api:intake(host,await secret(join(parent,"service-token"))),send:deliver};
  const key = async () => {
    const k = parseEnv(await secret(conf.keyPath)).OPENAI_API_KEY;
    if (!k) throw Error("permissions");
    return k;
  };
  process.env.KKACHI_CAPTION_GLOSSARY = JSON.stringify(conf.glossary || {});
  const history = await read(join(parent, "news/history.json"));
  await key();
  if (reviewDir) {
    // Explicit isolated DEV acceptance batch, retaining the previous topics and
    // the same three-draft / five-edit caps. A scheduled run never takes this path.
    const state = await read(join(root, "state.json"));
    return runCollection({
      root: reviewDir,
      api,
      key,
      history: [...history, ...state.history],
      previousReviews,
      previousHolds,
    });
  }
  return runCollection({ root, api, key, history, send });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await main();
  } catch (e) {
    console.error(new Date().toISOString(), reason(e));
    process.exitCode = 1;
  }
}
