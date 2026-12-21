import assert from "node:assert/strict";
import test from "node:test";
import { aiReviewed, viewStepsMissing } from "../lib/youtube-script-steps.ts";
import { topicKeywords } from "../lib/youtube-process/project.ts";
import { discoverExcludesOf, matchesDiscoverScope, parseDiscoverCategories } from "../lib/youtube-process/discover.ts";
import { bundleWords, channelBundles } from "../lib/youtube-process/x-search.ts";

test("영상 QA 5/7: 「업종 무관」 does not become a search word", () => {
  assert.ok(!topicKeywords("브랜드를 만드는 순서", "처음 브랜드를 만드는 1인 사업자, 업종 무관").includes("무관"));
});

test("영상 QA 5/7: the two fixed review lines alone are not a 따로 검사", () => {
  const head = "읽은 절: 2 · 4절\n점검: 기계 점검 걸린 곳 0 / 따로 검사 지적 0곳, 고친 곳 0곳";
  assert.equal(aiReviewed(head), false);
  assert.equal(aiReviewed(`${head}\n- 3문단: 「…」 → 고침`), true);
  assert.match(viewStepsMissing({ viewpoint: { confirmedAt: "x" }, ai: { review: head } }, false), /따로 검사/);
});

test("영상 QA 7/7: a 제외 line keeps those videos out and is not a category", () => {
  const card = { discover: "온라인 마케팅: 마케팅, 광고\n제외: 자영업, 식당" };
  assert.deepEqual(parseDiscoverCategories(card.discover).map(([, name]) => name), ["온라인 마케팅"]);
  const cats = parseDiscoverCategories(card.discover), ex = discoverExcludesOf(card);
  assert.equal(matchesDiscoverScope("식당 마케팅 이렇게 하세요", "all", cats, ex), false);
  assert.equal(matchesDiscoverScope("인스타 마케팅 이렇게 하세요", "all", cats, ex), true);
});

test("영상 QA 7/7: X buttons come from the channel's own 분류", () => {
  const [bundle] = channelBundles(parseDiscoverCategories("온라인 마케팅: 퍼널, 광고"));
  assert.equal(bundle.name, "온라인 마케팅");
  assert.equal(bundleWords(bundle, "all"), "\"온라인 마케팅\" OR 퍼널 OR 광고");
});
