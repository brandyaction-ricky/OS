import type { AdAspect, AdSetup } from "./ad-production.ts";
import type { ImageBrief } from "./image-creative/model.ts";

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
