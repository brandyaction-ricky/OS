/** Captured by the server when it hands a worker the generation instructions. */
export interface CanonTrace { id: string; title: string; version: number; bundle?: string; sections?: string[] }

/** A product canon's sections an ad reads: what it is and its facts, not how it is built. */
export const PRODUCT_CANON_SECTIONS = ["0. 한눈에 보기", "1. 상품 사실"];

/** The document's opening and its `## ` sections whose heading starts with one of `heads`; the whole text when none match. */
export function canonSections(md: string, heads: readonly string[]) {
  const [opening, ...parts] = md.split("\n## ");
  const picked = parts.filter(part => heads.some(head => part.startsWith(head)));
  return picked.length ? [opening, ...picked].join("\n## ") : md;
}
