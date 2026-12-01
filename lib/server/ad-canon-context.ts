import { ApiError } from "@/lib/http";
import { imageBriefMatchesProduct } from "@/lib/image-creative/products";
import type { YpProject } from "@/lib/youtube-process/project";
import { PRODUCT_CANON_SECTIONS, type CanonTrace } from "@/lib/youtube-process/canon-trace";
import type { RequestActor } from "./auth";
import { readImageAdProducts } from "./image-ad-products";

/** Resolve only the actor-readable catalog. User-entered doc_id strings never authorize a document read. */
export async function adCanonContext(actor: RequestActor, project: YpProject): Promise<CanonTrace[]> {
  const setup = project.yp.topic.purpose === "ad" ? project.yp.adSetup : undefined;
  if (!setup?.productSource) return [];
  const product = (await readImageAdProducts(actor)).find(row => row.id === setup.productSource!.productId);
  if (!imageBriefMatchesProduct({ product: setup.product, brand: setup.brand ?? "", audience: setup.audience ?? "", offer: setup.offer ?? "",
    objective: setup.goal, funnel: "", facts: setup.evidence, productSource: setup.productSource }, product))
    throw new ApiError(409, "IMAGE_PRODUCT_CHANGED", "상품 정본이 바뀌었거나 읽을 수 없어요. 최신 상품 정보를 확인한 뒤 다시 요청해 주세요.");
  // The product canon is read by its 「한눈에 보기」·「상품 사실」 sections (how a report is built stays out of an ad); the audience canon whole.
  return [...new Map([{ ...product!.source, sections: PRODUCT_CANON_SECTIONS }, ...(product!.audienceSource ? [product!.audienceSource] : [])].map(ref => [ref.id, ref])).values()];
}
