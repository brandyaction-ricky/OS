import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";
import ts from "typescript";
import * as model from "../lib/ad-source-studio.ts";
class ApiError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }
const source = readFileSync(new URL("../lib/server/ad-source-topic.ts", import.meta.url), "utf8");
const ref = { id: "33333333-3333-4333-8333-333333333333", title: "시험 상품 정본", version: 2 };
const request = { topic: "시험 주제", productId: "fixture", mode: "image" };
const copy = { message: "시험 문구", appeal: "확인된 제공 내용", audience: "시험 고객", style: "차분한 화면", scenes: [{ narration: "첫 장면", visual: "첫 화면" }, { narration: "끝 장면", visual: "끝 화면" }] };
function harness(options = {}) {
  let calls = 0, reads = 0, prompt = "", catalogs = 0;
  const product = { id: "fixture", product: "시험 상품", source: ref };
  const modules = { "@/lib/http": { ApiError }, "@/lib/config": { OPENAI_ANSWER_MODEL: "fixture-model" }, "@/lib/ad-source-studio": model,
    "./image-ad-products": { readImageAdProducts: async () => { catalogs++; return options.hidden || options.revoked && catalogs > 1 ? [] : [{ ...product, ...(options.unavailable ? { needsData: "정본 필요" } : {}), source: { ...ref, version: options.changed ? 3 : 2 } }]; } },
    "./content-model": { generateContentText: async args => { calls++; prompt = args.prompt; return options.output ?? JSON.stringify(copy); } },
  };
  const exports = {};
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports, require: name => { assert(name in modules, name); return modules[name]; } });
  const q = { select: () => q, in: () => q, is: async () => { reads++; return { data: [{ id: ref.id, title: ref.title, current_version: options.stale ? 1 : options.changed ? 3 : 2, content_md: options.body ?? "원문 전체: 확인된 제공 내용. 끝부분도 생략하지 않는다." }], error: null }; } };
  return { api: exports, actor: { type: "user", id: "owner", ownerId: "owner", supabase: { from: () => q } }, calls: () => calls, reads: () => reads, prompt: () => prompt };
}
test("topic draft reads complete authorized originals and preserves source version", async () => {
  const h = harness();
  const result = await h.api.draftAdSourceTopic(h.actor, request);
  assert.equal(result.message, copy.message); assert.equal(result.canon.sources[0].version, 2);
  assert(h.prompt().includes("끝부분도 생략하지 않는다.")); assert(h.prompt().includes(request.topic)); assert.equal(h.calls(), 1);
  for (const mode of ["image", "video"]) {
    const input = { mode, aspect: "4:5", audience: result.audience, referenceCount: 0, canon: result.canon,
      ...(mode === "image" ? { message: result.message, appeal: result.appeal, count: 3 } : { script: result.scenes.map(s => s.narration).join("\n"), visuals: result.scenes.map(s => s.visual), style: result.style }) };
    assert(model.adSourceInputSchema.safeParse(input).success);
  }
});
test("unauthorized, absent, stale or oversized canon stops before a paid request", async () => {
  for (const options of [{ hidden: true }, { unavailable: true }, { stale: true }, { body: "" }, { body: "x".repeat(80_001) }]) {
    const h = harness(options); await assert.rejects(h.api.draftAdSourceTopic(h.actor, request)); assert.equal(h.calls(), 0);
    if (options.hidden || options.unavailable) assert.equal(h.reads(), 0);
  }
  const h = harness(); await assert.rejects(h.api.draftAdSourceTopic({ ...h.actor, type: "agent" }, request)); assert.equal(h.reads(), 0); assert.equal(h.calls(), 0);
});
test("invalid AI output and access revocation after generation never return an approved draft", async () => {
  for (const options of [{ output: "bad JSON" }, { output: JSON.stringify({ ...copy, scenes: [{ narration: "two\nlines", visual: "screen" }, copy.scenes[1]] }) }, { revoked: true }]) {
    const h = harness(options); await assert.rejects(h.api.draftAdSourceTopic(h.actor, request)); assert.equal(h.calls(), 1);
  }
});
test("saved provenance cannot substitute an unreadable or changed source", async () => {
  const canon = { topic: request.topic, productId: request.productId, sources: [ref] };
  for (const options of [{ changed: true }, { hidden: true }]) {
    const h = harness(options); await assert.rejects(h.api.validateAdSourceCanon(h.actor, canon), e => e.code === "AD_SOURCE_CANON_CHANGED"); assert.equal(h.calls(), 0);
  }
  const h = harness(); await h.api.validateAdSourceCanon(h.actor, canon);
  await assert.rejects(h.api.validateAdSourceCanon(h.actor, { ...canon, sources: [{ ...ref, id: "44444444-4444-4444-8444-444444444444" }] }));
  await h.api.validateAdSourceCanon(h.actor, undefined);
});
