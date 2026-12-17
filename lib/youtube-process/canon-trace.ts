/** Captured by the server when it hands a worker the generation instructions. */
export interface CanonTrace { id: string; title: string; version: number; bundle?: string; sections?: string[] }
/** The 원고 공정 정본's 정본 묶음 in a draft's trace: since 2026-12-17 the only ref that carries one; a trace saved before that gave all four
 *  원고 정본 one, so there it is the ref under the old title. */
export const processBundle = (trace?: CanonTrace[]) => (trace?.find(ref => ref.title === "원고 공정 정본") ?? trace?.find(ref => ref.bundle))?.bundle;

/** A product canon's sections an ad reads: what it is and its facts, not how it is built. */
export const PRODUCT_CANON_SECTIONS = ["0. 한눈에 보기", "1. 상품 사실"];

/** The document's opening and its `## ` sections whose heading starts with one of `heads`; the whole text when none match. */
export function canonSections(md: string, heads: readonly string[]) {
  const [opening, ...parts] = md.split("\n## ");
  const picked = parts.filter(part => heads.some(head => part.startsWith(head)));
  return picked.length ? [opening, ...picked].join("\n## ") : md;
}
