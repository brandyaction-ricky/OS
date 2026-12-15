import type { AdAspect, AdSetup } from "./ad-production.ts";
import type { ImageBrief } from "./image-creative/model.ts";
import type { ImageAdProduct } from "./image-creative/products.ts";

/** Only supplied product facts become defaults. Never infer a price, benefit, or landing URL. */
export function quickAdDefaults(brief: ImageBrief, kind: "video" | "image", request: string, campaignId: string) {
  return {
    title: (request.trim().split("\n")[0] || `${brief.product} ${kind === "video" ? "영상 광고" : "이미지 광고"}`).slice(0, 120),
    evidence: brief.facts.trim() || brief.offer.trim(),
    campaign: campaignId,
    aspect: (kind === "video" ? "9x16" : "4x5") as AdAspect,
    path: (brief.productSource?.productId === "myin-free" ? "free" : brief.productSource?.productId.startsWith("myin-") ? "paid" : undefined) as AdSetup["path"] | undefined,
  };
}

/**
 * 광고 쓰임의 채널 기본 상품 (수정 요청 2026-12-15 D3): picking 「숏폼 쓰임: 광고」 fills the ad's product from its channel, with no new
 * field. A 마이인 channel (every channel's column today) advertises 무료 진단, the free path a quick ad starts on; a channel without
 * one, or a product the canon could not read, gets none and the 대본 확정 waits for the product to be filled in by hand.
 */
export function channelAdSetup(products: ImageAdProduct[], column: string | undefined, campaign: string): AdSetup | null {
  if ((column || "myin") !== "myin") return null;
  const row = products.find(item => item.id === "myin-free" && !item.needsData && item.source.id);
  if (!row) return null;
  return { product: row.product, brand: row.brand, audience: row.audience, offer: row.offer, evidence: row.offer, goal: row.objective || `${row.product} 시작`,
    landingUrl: "", campaign, aspects: ["9x16"], path: "free",
    productSource: { productId: row.id, source: { id: row.source.id, version: row.source.version },
      ...(row.audienceSource ? { audienceSource: { id: row.audienceSource.id, version: row.audienceSource.version } } : {}) } };
}
