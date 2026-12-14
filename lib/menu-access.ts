import { INCENTIVE_HREF, STAFF_FINANCE_MENUS } from "./finance/access";
import { ACCOUNT_PAGE, findPage, NAV_STAGES, YOUTUBE_V1_HREFS } from "./navigation";

export interface MenuAccessPolicy {
  member_id: string;
  allowed_menus: string[] | null;
  version: number;
}

export interface MenuAccessProfile {
  role: string;
  isActive?: boolean;
  financeAccess?: boolean;
  incentiveAccess?: boolean;
}

export const MENU_HREFS = [...NAV_STAGES.flatMap(stage => stage.pages.map(page => page.href)).filter(href => href !== INCENTIVE_HREF), "/knowledge/search"];
export const REQUIRED_MENUS = ["/home", ACCOUNT_PAGE.href];
const LEGACY_DOCUMENT_MENUS = ["/knowledge", "/knowledge/decisions", "/knowledge/docs", "/knowledge/graph", "/knowledge/review", "/knowledge/templates"];
const AUTOMATION_PERMISSION_ALIASES: Record<string, string[]> = {
  "/automation/references": ["/automation/topics", "/automation/review"],
  "/automation/topics": ["/automation/review"],
  "/automation/cardnews": ["/automation/review"],
  "/automation/shorts": ["/automation/review"],
  "/automation/threads": ["/automation/review"],
  "/automation/settings": ["/automation/templates"],
  "/automation/performance": ["/content/comments"],
  // 부가세 신고 참고 자료 (2026-10-29) opens for anyone already allowed 매출내역.
  "/finance/vat": ["/finance/sales"],
  // 서류함 (2026-10-31) opens for anyone already allowed the finance 개요.
  "/finance/documents": ["/finance/overview"],
  // 손익 현황 (2026-11-13) deliberately has no alias: it lists payroll and bank rows, so a member whose finance menus an admin
  // narrowed does not gain it through another menu. Admins and finance members without a narrowed list see it at once.
};
// 유튜브 공정 v1 screens open for anyone allowed any existing YouTube process screen (지시서 5-3).
// Moving the image-ad menu must not revoke navigation access granted under its previous group.
const YOUTUBE_PROCESS_HREFS = [...NAV_STAGES.find(stage => stage.id === "content")!.pages.map(page => page.href), "/content/images"];

/** Navigation preferences never grant document, finance, or mutation privileges. */
export function canOpenMenu(profile: MenuAccessProfile | null, href: string, allowed: string[] | null = null) {
  if (profile?.isActive !== true) return false;
  const page = findPage(href);
  const canonical = page.navHref ?? page.href;
  // 인센티브 계산기 opens only for the listed members; admin role and finance access do not reach it.
  if (canonical === INCENTIVE_HREF) return profile.incentiveAccess === true;
  if (profile.role === "admin") return true;
  if (canonical === "/hr/my-leave") return true;
  if (STAFF_FINANCE_MENUS.includes(canonical)) return true;
  if (canonical.startsWith("/hr/") && !profile.financeAccess) return false;
  if (canonical.startsWith("/finance/") && !profile.financeAccess) return false;
  const companyDocument = href.split(/[?#]/)[0].startsWith("/knowledge/") && !href.startsWith("/knowledge/development");
  // A document opened from a permitted company-document list still uses the same
  // detail route. This is navigation only: document-level authorization stays server-side.
  if (href.split(/[?#]/)[0].startsWith("/knowledge/doc/") && allowed?.some(menu => ["/knowledge/vault", "/knowledge/notes", "/knowledge/docs", "/knowledge/canon", "/knowledge/review", "/knowledge/search", "/knowledge/graph"].includes(menu))) return true;
  if (canonical === "/knowledge/vault" && allowed?.some(menu => LEGACY_DOCUMENT_MENUS.includes(menu))) return true;
  return REQUIRED_MENUS.includes(canonical) || allowed === null || allowed.includes(canonical) || AUTOMATION_PERMISSION_ALIASES[canonical]?.some(previous => allowed.includes(previous)) || (YOUTUBE_V1_HREFS.includes(canonical) && YOUTUBE_PROCESS_HREFS.some(previous => allowed.includes(previous))) || (href.split(/[?#]/)[0] === "/knowledge/search" && allowed.includes("/knowledge/search")) || (companyDocument && allowed.includes("/knowledge"));
}

export function availableMenuGroups(profile: MenuAccessProfile, hrEnabled = false) {
  return NAV_STAGES.filter(stage => !stage.requiresHr || hrEnabled).map(stage => ({ ...stage, pages: stage.pages.filter(page => canOpenMenu(profile, page.href)) }));
}

export function isMissingMenuAccessTable(error: { code?: string; message?: string } | null) {
  return Boolean(error && ["42P01", "PGRST205"].includes(error.code ?? "") && error.message?.includes("os_member_menu_access"));
}
