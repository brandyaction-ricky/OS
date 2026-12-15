import test from "node:test";
import assert from "node:assert/strict";
import { channelAdSetup } from "../lib/ad-quick-start.ts";
import { adSetupSchema } from "../lib/ad-production-schema.ts";
import { adDraftMissing } from "../lib/ad-production.ts";
import { kindLabel } from "../lib/youtube-process/project.ts";

const source = { id: "00000000-0000-4000-8000-000000000001", title: "상품 정본", version: 3 };
const free = { id: "myin-free", product: "무료 진단", brand: "마이인", audience: "시험 독자", offer: "검증된 제공 내용", source };

test("광고 쓰임 fills the channel's default product from the canon, and only for a 마이인 channel", () => {
  const setup = channelAdSetup([free], "myin", "c1");
  assert.equal(setup.product, "무료 진단");
  assert.equal(setup.evidence, free.offer);
  assert.equal(setup.path, "free");
  assert.deepEqual(setup.productSource, { productId: "myin-free", source: { id: source.id, version: 3 } });
  assert(adSetupSchema.safeParse(setup).success);
  assert.equal(channelAdSetup([free], undefined, "c1")?.product, "무료 진단");
  assert.equal(channelAdSetup([free], "edu", "c1"), null);
  assert.equal(channelAdSetup([{ ...free, needsData: "가격 없음", source: { ...source, id: "" } }], "myin", "c1"), null);
  assert.equal(channelAdSetup([], "myin", "c1"), null);
});

test("an ad's 대본 확정 waits for a product, then for a format (「기본」 counts)", () => {
  assert.match(adDraftMissing("  ", "classic"), /상품/);
  assert.match(adDraftMissing("무료 진단", undefined), /포맷/);
  assert.equal(adDraftMissing("무료 진단", "classic"), "");
});

test("an ad is labelled 광고 영상; other kinds keep their label", () => {
  const project = (type, purpose) => ({ yp: { topic: { type, purpose } } });
  assert.equal(kindLabel(project("short", "ad")), "광고 영상");
  assert.equal(kindLabel(project("short", null)), "숏폼 (릴스 · 광고)");
  assert.equal(kindLabel(project(null, null)), "");
});
