import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import * as crypto from "node:crypto";
import vm from "node:vm";
import test from "node:test";
import ts from "typescript";
import * as zod from "zod";
import * as model from "../lib/video-scene-images.ts";

const sharpModule = createRequire(import.meta.url)("next/dist/server/image-optimizer"), sharp = sharpModule.getSharp();
const source = readFileSync(new URL("../lib/server/video-scene-images.ts", import.meta.url), "utf8");
const owner = "11111111-1111-4111-8111-111111111111", id = "22222222-2222-4222-8222-222222222222";
const input = { target: { kind: "short", projectId: "33333333-3333-4333-8333-333333333333", scene: 1 }, prompt: "시험 장면의 종이와 연필", narration: "시험용 대사", aspect: "9:16", quality: "medium" };
class ApiError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }
async function harness({ missingKey = false, fail = false, hold = false, locked = false, access = true, lostSave = false, sourceRef = false, staleCanon = false } = {}) {
  let record = null, calls = 0, failProvider = fail, args, release, loseSave = lostSave;
  const files = new Map(), writes = [], gate = new Promise(resolve => { release = resolve; });
  const png = await sharp({ create: { width: 16, height: 12, channels: 3, background: "#407080" } }).png().toBuffer();
  const matches = (key, value) => key.startsWith("metadata->>") ? record?.metadata[key.slice(11)] === value : record?.[key] === value;
  function query() {
    const filters = []; let update, insert;
    const execute = async () => {
      if (insert) {
        if (record) return { data: null, error: { code: "23505" } };
        record = { ...structuredClone(insert), version: 1, archived_at: null }; writes.push("create");
      } else {
        if (!record || filters.some(([key, value]) => !matches(key, value))) return { data: null, error: null };
        if (update) {
          record = { ...record, ...structuredClone(update), version: record.version + 1 }; writes.push(record.metadata.status);
          if (record.metadata.asset && loseSave) { loseSave = false; throw new Error("Lost save response"); }
        }
      }
      return { data: structuredClone(record), error: null };
    };
    const q = { select: () => q, eq: (key, value) => { filters.push([key, value]); return q; }, is: (key, value) => { filters.push([key, value]); return q; },
      update: value => { update = value; return q; }, insert: value => { insert = value; return q; }, maybeSingle: execute, single: execute,
      order: () => q, limit: async () => { const result = await execute(); return { ...result, data: result.data ? [result.data] : [] }; },
    }; return q;
  }
  const db = { from: table => { assert.equal(table, "os_records"); return query(); }, storage: { from: () => ({
    upload: async (path, bytes) => { files.set(path, bytes); return { error: null }; },
    createSignedUrl: async path => ({ data: { signedUrl: `https://fixture.test/${path}` }, error: null }),
    remove: async paths => { paths.forEach(path => files.delete(path)); return { error: null }; },
  }) } };
  const modules = { "node:crypto": crypto, "next/dist/server/image-optimizer": sharpModule, zod, "@/lib/http": { ApiError },
    "@/lib/supabase/server": { createServiceSupabase: () => db }, "@/lib/video-scene-images": model,
    "@/lib/youtube-automation-gate": { canUseYoutubeAutomationPilot: () => true },
    "./youtube-process": { youtubeV1Allowed: async () => true, getYoutubeProject: async () => {
      if (!access) throw new ApiError(404, "PROJECT_MISSING", "접근할 수 없어요.");
      return { yp: { adSetup: sourceRef ? { productSource: {productId:"fixture",source:{id,version:1}} } : undefined } };
    } },
    "./image-ad-products": { readImageAdProducts: async () => [{ id:"fixture",source:{id,version:staleCanon ? 2 : 1},brand:"시험 브랜드",product:"시험 상품",audience:"시험 대상",offer:"시험 제공 내용" }] },
    "./youtube-process-short": { assertShortJobOpen: () => { if (locked) throw new ApiError(409, "LOCKED", "잠긴 제작"); } },
    "./myin-run": { myinPhotos: async () => ({ open: !locked, photos: [{ file: "fixture.png", scenes: [1, 2] }] }) },
    "./youtube-process-stages": { MEDIA_BUCKET: "fixture" }, "./card-draw": { drawImageBytes: async value => {
      calls++; args = value; if (hold) await gate; if (failProvider) throw new ApiError(502, "PROVIDER_FAIL", "시험 생성 실패"); return { bytes: png };
    } },
  };
  const exports = {};
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { exports, require: name => { assert(name in modules, name); return modules[name]; }, Buffer, Date, process: { env: { OPENAI_API_KEY: missingKey ? "" : "fixture-only" } } });
  return { api: exports, actor: { type: "user", id: owner, ownerId: owner, supabase: db, team: "test" }, files, release, writes,
    record: () => structuredClone(record), calls: () => calls, args: () => args, recover: () => { failProvider = false; },
    expire: () => { record.metadata.lease.expiresAt = Date.now() - 1; }, change: () => { record.version++; } };
}

test("bounded scene requests reject extra paths, invalid slots, empty descriptions and unsupported quality", () => {
  assert(model.videoImageInputSchema.safeParse(input).success);
  for (const change of [{ prompt: " " }, { prompt: "x".repeat(3001) }, { quality: "low" }, { url: "https://fixture.test" }, { target: { ...input.target, scene: 0 } }])
    assert(!model.videoImageInputSchema.safeParse({ ...input, ...change }).success);
  const prompt = model.videoImagePrompt(input);
  assert(prompt.includes(input.narration) && prompt.includes(input.prompt) && prompt.includes("No text, subtitles"));
});
test("create is idempotent, generates correct PNG and completed retries never call the provider again", async () => {
  const h = await harness();
  const first = await h.api.createVideoImage(h.actor, id, input);
  assert.equal((await h.api.createVideoImage(h.actor, id, input)).version, first.version);
  assert.equal(h.writes.length, 1);
  await assert.rejects(h.api.createVideoImage(h.actor, id, { ...input, prompt: "다른 요청" }), e => e.status === 409);
  const result = await h.api.generateVideoImage(h.actor, id, first.version);
  const meta = result.metadata;
  assert.equal(meta.status, "done"); assert.equal(meta.attempts, 1); assert(model.videoImageOwnsPath(id, meta.asset.path));
  const size = await sharp(h.files.get(meta.asset.path)).metadata(); assert.equal(size.width, 864); assert.equal(size.height, 1536);
  assert.equal(h.args().quality, "medium"); assert.equal(h.args().size, "1024x1536");
  await h.api.generateVideoImage(h.actor, id, first.version); assert.equal(h.calls(), 1);
  assert((await h.api.videoImageResult(result)).url.startsWith("https://fixture.test/"));
  assert.deepEqual(h.writes, ["create", "generating", "done"]); // no project, scene or render mutations
  assert.equal((await h.api.listVideoImages(h.actor, input.target)).length, 1);
});
test("ownership, unavailable projects, locked stages, stale canon, and missing keys stop before billing", async () => {
  for (const settings of [{ locked:true }, { access:false }, { missingKey:true }, { sourceRef:true,staleCanon:true }]) {
    const h = await harness(settings);
    await assert.rejects(async () => { const row = await h.api.createVideoImage(h.actor, id, input); await h.api.generateVideoImage(h.actor, id, row.version); });
    assert.equal(h.calls(), 0);
  }
  const h = await harness(); await h.api.createVideoImage(h.actor, id, input);
  await assert.rejects(h.api.videoImageRecord({ ...h.actor, type:"agent" }, id), e => e.status === 403);
  await assert.rejects(h.api.videoImageRecord({ ...h.actor, id:"other",ownerId:"other" }, id), e => e.status === 404);
  await assert.rejects(h.api.generateVideoImage(h.actor,id,99),e=>e.status===409); assert.equal(h.calls(),0);
});
test("current canon supplies product context without turning a generated picture into a report", async () => {
  const h = await harness({sourceRef:true}); await h.api.createVideoImage(h.actor,id,input); await h.api.generateVideoImage(h.actor,id,1);
  assert(h.args().prompt.includes("시험 제공 내용")); assert(h.args().prompt.includes("Never fabricate a report"));
});
test("concurrent generate calls share the lease and a failed attempt can be explicitly retried", async () => {
  const h = await harness({hold:true}); await h.api.createVideoImage(h.actor,id,input);
  const pending = h.api.generateVideoImage(h.actor,id,1);
  await new Promise(resolve=>setImmediate(resolve));
  await assert.rejects(h.api.generateVideoImage(h.actor,id,1),e=>e.status===409);
  h.release(); await pending; assert.equal(h.calls(),1);
  const failed = await harness({fail:true}); await failed.api.createVideoImage(failed.actor,id,input);
  await assert.rejects(failed.api.generateVideoImage(failed.actor,id,1));
  assert.equal(failed.record().metadata.status,"failed"); assert.equal(failed.record().metadata.lease,undefined);
  failed.recover(); await failed.api.generateVideoImage(failed.actor,id,failed.record().version); assert.equal(failed.calls(),2);
});
test("three failures stop retries; lost save responses preserve linked images", async () => {
  const h = await harness({fail:true}); await h.api.createVideoImage(h.actor,id,input);
  for(let i=0;i<3;i++)await assert.rejects(h.api.generateVideoImage(h.actor,id,h.record().version));
  await assert.rejects(h.api.generateVideoImage(h.actor,id,h.record().version),e=>e.code==="VIDEO_IMAGE_RETRY_LIMIT"); assert.equal(h.calls(),3);
  const lost = await harness({lostSave:true}); await lost.api.createVideoImage(lost.actor,id,input);
  await assert.rejects(lost.api.generateVideoImage(lost.actor,id,1));
  assert.equal(lost.record().metadata.status,"done"); assert.equal(lost.files.size,1);
  await lost.api.generateVideoImage(lost.actor,id,1); assert.equal(lost.calls(),1);
});
test("automatic-video generation validates the actual source and never separates a shared photo", async () => {
  const h = await harness();
  const target={kind:"myin",runId:input.target.projectId,file:"fixture.png",scene:2};
  await assert.rejects(h.api.createVideoImage(h.actor,id,{...input,target:{...target,scene:3}}),e=>e.code==="VIDEO_IMAGE_SCENE_CHANGED");
  const row=await h.api.createVideoImage(h.actor,id,{...input,target});
  await h.api.generateVideoImage(h.actor,id,row.version); assert.equal(h.calls(),1);
  assert.deepEqual(h.writes,["create","generating","done"]);
});
