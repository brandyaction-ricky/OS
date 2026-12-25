"use client";

import {
  BookOpen,
  ChevronRight,
  ChevronDown,
  ChevronsUpDown,
  ChevronsLeft,
  ChevronsRight,
  Gauge,
  NotebookPen,
  CircleHelp,
  Command,
  MessageSquarePlus,
  KeyRound,
  LogOut,
  Menu,
  Moon,
  Search,
  Sun,
  X,
  UserRound,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { PrefetchKind } from "next/dist/client/components/router-reducer/router-reducer-types";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { findPage, findStage, NAV_STAGES } from "@/lib/navigation";
import { groupSidebarStages, restoreSidebarGroups, toggleSidebarGroup } from "@/lib/sidebar-navigation";
import { canOpenMenu } from "@/lib/menu-access";
import { useMenuAccess } from "./use-menu-access";
import { useContentOverviewCounts, useYoutubeCanConfirm, useYoutubeConfirmWaiting, useYoutubeV1Access } from "./use-youtube-confirm";
import type { YoutubeV1Mode } from "@/lib/youtube-process/gate";
import { seesKpi } from "@/lib/youtube-process/kpi";
import { KPI_HREF, OVERVIEW_PAGE, WORK_NOW_HREF, YOUTUBE_V1_CEO_STAGE, YOUTUBE_V1_STEP_PAGES, youtubeV1EntrySelected, youtubeV1StageId, youtubeV1Stages } from "@/lib/youtube-process/navigation";
import { fullscreenScreen } from "@/lib/fullscreen-screen";
import { roleLabel } from "@/lib/company-settings";
import { DevelopmentRequestDrawer } from "./development-request-drawer";
import { ServerConnectionStatus } from "./server-connection-status";
import { ApiCreditChips } from "./api-credit-chips";
import { useHrShell } from "./hr/use-hr-shell";
import { CommandPalette } from "./command-palette";
import { DevelopmentRequestNotifications } from "./development-request-notifications";
import {MovedMenuNotice} from "./moved-menu-notice";
import {ContentWorkProvider} from "./content-work-provider";
import { PasswordChangeForm } from "./password-change-form";
import { useSession } from "./session-provider";
import { ProjectLocationContext, type ProjectLocation } from "./content-project-navigation";

type DisplayTheme = "dark" | "light";

const THEME_STORAGE_KEY = "brandy-os-theme";
const GUIDANCE_STORAGE_KEY = "brandy-os-guidance";
const GROUPS_STORAGE_KEY = "brandy-os-nav-groups";
const COLLAPSED_STORAGE_KEY = "brandy-os-nav-collapsed";
const MENU_GUIDE_STORAGE_KEY = "brandy-os-menu-guide-final";
function Initials({ name }: { name: string }) {
  return <span>{name.slice(0, 1).toUpperCase()}</span>;
}

type WorkCounts = Pick<NonNullable<ReturnType<typeof useContentOverviewCounts>>, "decide" | "result" | "ai">;

function workDescription(work: WorkCounts | null) {
  if (!work) return undefined;
  return [work.decide && `내 승인 필요 ${work.decide}건`, work.result && `AI 결과 도착 ${work.result}건`,
    work.ai && `AI 처리 중 ${work.ai}건`].filter(Boolean).join(" · ") || undefined;
}

/** 작업·컨펌 in the menu: how many things wait for me (KPI 기획서 2026-12-23). */
const TodoBadge = ({ count, group = false }: { count?: number; group?: boolean }) => count
  ? <span className={group ? "nav-group-work" : "nav-entry-work"}><span className={`${group ? "nav-group-count" : "nav-entry-badge"} is-alert`}>할 일 {count}</span></span> : null;

function WorkBadges({ work }: { work: WorkCounts | null }) {
  if (!work || (!work.decide && !work.result && !work.ai)) return null;
  const badge = "nav-group-count";
  return <span className="nav-group-work" aria-hidden="true">
    {work.decide ? <span className={`${badge} is-alert`} title={`내 승인 필요 ${work.decide}건`}>승인 {work.decide}</span> : null}
    {work.result ? <span className={`${badge} is-result`} title={`AI 결과 도착 ${work.result}건`}>결과 {work.result}</span> : null}
    {work.ai ? <span className="nav-group-count is-ai" title={`AI 처리 중 ${work.ai}건`}>AI {work.ai}</span> : null}
  </span>;
}

const PLATFORM_GROUP = { "yt-longform": "longform", "yt-short": "short", "yt-card": "card" } as const;
// Set once per page load by the menu warm-up below.
let warmStarted = false;
const SIDEBAR_STAGE_IDS = [YOUTUBE_V1_CEO_STAGE.id, ...NAV_STAGES.map(item => item.id), ...youtubeV1Stages(NAV_STAGES).map(item => item.id)];
export function AppShell({ children, hrEnabled = false, teamV1Enabled = false, youtubeV1Mode = "off" }: { children: React.ReactNode; hrEnabled?: boolean; teamV1Enabled?: boolean; youtubeV1Mode?: YoutubeV1Mode }) {
  // The server owns the rollout flag; no environment values are read in the browser.
  const youtubeV1Enabled = useYoutubeV1Access(youtubeV1Mode);
  const pathname = usePathname(), router = useRouter();
  const params = useSearchParams();
  const navigationPath = `${pathname}?${params.toString()}`;
  const stage = useMemo(() => findStage(navigationPath), [navigationPath]);
  const page = useMemo(() => {
    const found = findPage(navigationPath);
    if (teamV1Enabled && pathname === "/organization/people") return { ...found, navHref: "/organization/people" };
    // With v1, 쇼츠 is a step of a video: it carries the step's name and sits under 내 영상.
    if (youtubeV1Enabled && pathname === "/content/shorts") return YOUTUBE_V1_STEP_PAGES.find(item => item.href === pathname)!;
    return teamV1Enabled && pathname === "/organization/schedule" ? { ...found, label: "팀 일정" } : found;
  }, [navigationPath, pathname, teamV1Enabled, youtubeV1Enabled]);
  const screen = fullscreenScreen(pathname, params.get("tab"));
  const { profile, accessToken, loading, demo, signOut } = useSession();
  const hrShell = useHrShell(hrEnabled);
  const menuAccess = useMenuAccess(profile, accessToken, demo);
  const canConfirm = useYoutubeCanConfirm(youtubeV1Enabled, accessToken, demo, profile?.role === "admin");
  const confirmWaiting = useYoutubeConfirmWaiting(Boolean(youtubeV1Enabled && canConfirm), pathname);
  const workCounts = useContentOverviewCounts(Boolean(youtubeV1Enabled));
  // 한눈에 보기 shows how many things wait for me (할 일); each platform its own work. Other groups keep their page count.
  // A video ad is listed in 숏폼 필터 (수정 요청 2026-12-15), so its work counts there too.
  const workOf = (id: string) => {
    if (!workCounts) return null;
    const own = workCounts.by[PLATFORM_GROUP[id as keyof typeof PLATFORM_GROUP]] ?? { decide: 0, result: 0, ai: 0 };
    const ad = id === "yt-short" ? workCounts.by.ad : undefined;
    return ad ? { decide: own.decide + ad.decide, result: own.result + ad.result, ai: own.ai + ad.ai } : own;
  };
  // 유튜브 공정 v1: 대표 메뉴 on top, then the menu by what is made (owner 2026-10-29, A안); old screens stay reachable by address.
  const navStages = youtubeV1Enabled ? [...(canConfirm ? [YOUTUBE_V1_CEO_STAGE] : []), ...youtubeV1Stages(NAV_STAGES)] : NAV_STAGES;
  const [projectLocation, setProjectLocation] = useState<ProjectLocation | null>(null);
  const projectStep = youtubeV1Enabled && YOUTUBE_V1_STEP_PAGES.some(item => item.href === pathname);
  // 대표 12-17: until the video loads the menu showed 「공통」; the kind each video last showed is kept in this tab so it is right from the start.
  const projectId = params.get("project");
  const [cachedLocation, setCachedLocation] = useState<ProjectLocation | null>(null);
  useEffect(() => {
    const platform = projectStep && projectId ? window.sessionStorage.getItem(`yp-loc:${projectId}`) : null;
    setCachedLocation(platform && projectId ? { id: projectId, platform } as ProjectLocation : null);
  }, [projectStep, projectId]);
  useEffect(() => { if (projectLocation) window.sessionStorage.setItem(`yp-loc:${projectLocation.id}`, projectLocation.platform); }, [projectLocation]);
  const knownLocation = [projectLocation, cachedLocation].find(location => location?.id === projectId) ?? null;
  const stepGroup = projectStep && knownLocation ? `yt-${knownLocation.platform === "ad" ? "short" : knownLocation.platform}` : null;
  const activeStageId = stepGroup ?? (youtubeV1Enabled ? youtubeV1StageId(navStages, pathname, params, stage.id, (page.navHref ?? page.href).split("?")[0]) : stage.id);
  // Without 유튜브 공정 v1 the content group keeps the name it always showed.
  const groupLabel = (item: { id: string; label: string }) => !youtubeV1Enabled && item.id === "content" ? "유튜브 공정" : item.label;
  const activeStage = navStages.find(item => item.id === activeStageId) ?? stage;
  const entrySelected = (href: string) => href.includes("?") || href === OVERVIEW_PAGE.href ? youtubeV1EntrySelected(href, pathname, params) : href === (page.navHref ?? page.href);
  const activeEntry = activeStage.pages.find(entry => (entry.href.includes("?") || activeStage.id === "overview") && entrySelected(entry.href))
    ?? activeStage.pages.find(entry => entry.href === pathname);
  const cardPageLabel = stepGroup === "yt-card" ? ({ "/content/plan": params.get("view") === "topic" ? "카드 주제" : "카드 만들기", "/content/final-check": "최종 검토", "/content/upload": "내보내기" } as Record<string, string>)[pathname] : undefined;
  const pageLabel = cardPageLabel ?? (youtubeV1Enabled && (activeStage.id === "threads" || activeStage.id.startsWith("yt-") || ["content", "overview"].includes(activeStage.id)) ? activeEntry?.label ?? page.label : page.label);
  const visibleStages = navStages.filter(item => !item.requiresHr || hrEnabled).map(item => ({ ...item, pages: item.pages
    .filter(entry => entry.href !== "/hr/my-leave"
      && (entry.href !== KPI_HREF || seesKpi(profile))
      && !(hrShell.legacyHidden && (!teamV1Enabled && entry.href === "/organization/members" || !teamV1Enabled && entry.href === "/organization/schedule"))
      && canOpenMenu(profile, entry.href, menuAccess.loading || menuAccess.error ? [] : menuAccess.allowed))
    .map(entry => teamV1Enabled && entry.href === "/organization/schedule" ? { ...entry, label: "팀 일정", aliases: ["이번 주 일정", "일정"] } : teamV1Enabled && entry.href === "/organization/members" ? { ...entry, label: "팀 현황", href: "/organization/people", icon: Gauge, aliases: ["팀원 업무량"] } : entry) })).filter(item => item.pages.length);  // canOpenMenu already keeps finance pages to finance access, plus 카드지출·정기 결제 for everyone
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [knowledgeFocus, setKnowledgeFocus] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [requestOpen, setRequestOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [theme, setTheme] = useState<DisplayTheme>("dark");
  const [guidanceOn, setGuidanceOn] = useState(true);
  const [collapsed, setCollapsed] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({ [activeStageId]: true });
  const groupOpen = (id: string) => Boolean(openGroups[id]);
  const [openSubmenus, setOpenSubmenus] = useState<Record<string, boolean>>({});
  const [menuGuide, setMenuGuide] = useState(false);
  const [serverOk, setServerOk] = useState<boolean | null>(null);
  const mobileTriggerRef = useRef<HTMLButtonElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const profileMenuRef = useRef<HTMLDivElement>(null);
  const profileTriggerRef = useRef<HTMLButtonElement>(null);
  const profileReturnFocusRef = useRef<HTMLButtonElement | null>(null);
  const profileMenuId = useId();

  const openPalette = useCallback(() => {
    // The palette restores focus to this visible trigger after the mobile drawer closes.
    if (mobileOpen) mobileTriggerRef.current?.focus();
    setProfileOpen(false);
    setNotificationsOpen(false);
    setMobileOpen(false);
    setPaletteOpen(true);
  }, [mobileOpen]);
  const closePalette = useCallback(() => setPaletteOpen(false), []);

  const toggleProfileMenu = (event: React.MouseEvent<HTMLButtonElement>) => {
    profileReturnFocusRef.current = event.currentTarget;
    setProfileOpen((value) => !value);
    setNotificationsOpen(false);
  };

  useEffect(() => {
    if (!profileOpen) return;
    const menu = profileMenuRef.current;
    (menu?.querySelector<HTMLElement>("a, button") ?? menu)?.focus();
    const containsProfileElement = (target: EventTarget | null) => target instanceof Node && (
      profileMenuRef.current?.contains(target) ||
      profileTriggerRef.current?.contains(target)
    );
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setProfileOpen(false);
      profileReturnFocusRef.current?.focus();
    };
    const onOutsideInteraction = (event: Event) => {
      if (!containsProfileElement(event.target)) setProfileOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onOutsideInteraction);
    document.addEventListener("focusin", onOutsideInteraction);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onOutsideInteraction);
      document.removeEventListener("focusin", onOutsideInteraction);
    };
  }, [profileOpen]);

  const changeNotificationsOpen = useCallback((open: boolean) => {
    setNotificationsOpen(open);
    if (open) setProfileOpen(false);
  }, []);

  useEffect(() => {
    // The server draws the boot screen, so a page's own CSS arrives only as a preload hint. React counts a hinted sheet as
    // not loaded, shows the loading skeleton and holds it 300 ms once the page is ready; attaching the sheets here, while the
    // profile loads, lets the page appear (and request its data) at once.
    for (const hint of document.querySelectorAll<HTMLLinkElement>('link[rel="preload"][as="style"]')) {
      const href = hint.getAttribute("href");
      if (!href || document.querySelector(`link[rel="stylesheet"][href="${CSS.escape(href)}"]`)) continue;
      const sheet = Object.assign(document.createElement("link"), { rel: "stylesheet", href });
      sheet.dataset.precedence = "next";
      document.head.appendChild(sheet);
    }
  }, []);

  // Right after a deploy each menu's new code comes from a far server the first time it is asked for (a 153 KB file took
  // 1.6 s on 11-03). Once per deployment, a few seconds after the menu is known, ask for each menu's first page so its
  // code is in this browser, and on the nearby server for colleagues, before anyone clicks.
  // The timer is not cleared: the shell may be hidden for a moment while a page loads, and a late prefetch is harmless.
  const warmStages = useRef(visibleStages);
  warmStages.current = visibleStages;
  const warmFor = menuAccess.loading ? null : profile?.id;
  useEffect(() => {
    if (!warmFor || warmStarted) return;
    warmStarted = true;
    const deployment = /[?&]dpl=([^&]+)/.exec(document.querySelector<HTMLScriptElement>('script[src*="dpl="]')?.src ?? "")?.[1] ?? "local";
    try { if (localStorage.getItem("brandy-os-warmed") === deployment) return; } catch { return; }
    window.setTimeout(() => {
      try { localStorage.setItem("brandy-os-warmed", deployment); } catch { /* the next load tries again */ }
      for (const stage of warmStages.current) { const href = stage.pages[0]?.href; if (href && href !== window.location.pathname) router.prefetch(href, { kind: "full" as PrefetchKind }); }
    }, 3000);
  }, [warmFor, router]);

  useEffect(() => {
    const savedTheme = document.documentElement.dataset.theme;
    const savedGuidance = document.documentElement.dataset.guidance;
    setTheme(savedTheme === "light" ? "light" : "dark");
    setGuidanceOn(savedGuidance !== "off");
    const syncTheme = () => setTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark");
    const device = window.matchMedia("(prefers-color-scheme: dark)");
    const deviceChanged = () => {
      try { if (window.localStorage.getItem(THEME_STORAGE_KEY)) return; } catch { /* Follow device without storage. */ }
      document.documentElement.dataset.theme = device.matches ? "dark" : "light";
      document.documentElement.style.colorScheme = device.matches ? "dark" : "light";
      syncTheme();
    };
    window.addEventListener("brandy-os-theme-change", syncTheme);
    device.addEventListener("change", deviceChanged);
    return () => {
      window.removeEventListener("brandy-os-theme-change", syncTheme);
      device.removeEventListener("change", deviceChanged);
    };
  }, []);

  useEffect(() => {
    // 한눈에 보기 exists only in the v1 menu; without it a first visit opens 콘텐츠.
    const groupIds = youtubeV1Enabled ? SIDEBAR_STAGE_IDS : SIDEBAR_STAGE_IDS.filter(id => id !== "overview");
    try {
      const stored = JSON.parse(window.localStorage.getItem(GROUPS_STORAGE_KEY) ?? "{}");
      setOpenGroups(restoreSidebarGroups(groupIds, activeStageId, stored));
      setCollapsed(window.localStorage.getItem(COLLAPSED_STORAGE_KEY) === "true");
      setMenuGuide(window.localStorage.getItem(MENU_GUIDE_STORAGE_KEY) !== "seen");
    } catch { setOpenGroups(restoreSidebarGroups(groupIds, activeStageId, null)); }
  }, [activeStageId, youtubeV1Enabled]);

  const toggleGroup = (id: string) => {
    const next = toggleSidebarGroup(openGroups, id);
    setOpenGroups(next);
    try { window.localStorage.setItem(GROUPS_STORAGE_KEY, JSON.stringify(next)); } catch { /* Current view still works without storage. */ }
    // A group opened at the bottom edge would open out of sight: bring its list into the sidebar view.
    if (next[id]) requestAnimationFrame(() => document.getElementById(`nav-${id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  };
  const toggleSidebar = () => {
    setCollapsed(!collapsed);
    try { window.localStorage.setItem(COLLAPSED_STORAGE_KEY, String(!collapsed)); } catch { /* Keep in-memory preference. */ }
  };
  const dismissGuide = () => {
    setMenuGuide(false);
    try { window.localStorage.setItem(MENU_GUIDE_STORAGE_KEY, "seen"); } catch { /* Keep in-memory preference. */ }
  };
  useEffect(() => {
    if (!mobileOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    sidebarRef.current?.querySelector<HTMLButtonElement>('[aria-label="메뉴 닫기"]')?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setMobileOpen(false); mobileTriggerRef.current?.focus(); }
      if (event.key !== "Tab") return;
      const items = Array.from(sidebarRef.current?.querySelectorAll<HTMLElement>('a[href], button:not([disabled])') ?? []).filter(item => item.getClientRects().length);
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = previousOverflow; document.removeEventListener("keydown", onKey); };
  }, [mobileOpen]);

  const changeTheme = () => {
    const nextTheme: DisplayTheme = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = nextTheme;
    document.documentElement.style.colorScheme = nextTheme;
    window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    setTheme(nextTheme);
  };

  const changeGuidance = () => {
    const nextGuidance = !guidanceOn;
    document.documentElement.dataset.guidance = nextGuidance ? "on" : "off";
    try {
      window.localStorage.setItem(GUIDANCE_STORAGE_KEY, nextGuidance ? "on" : "off");
      if (nextGuidance) Object.keys(window.localStorage).filter(key=>key.startsWith("brandy-os-guide-closed:")).forEach(key=>window.localStorage.removeItem(key));
    } catch { /* Display preferences still work when storage is unavailable. */ }
    window.dispatchEvent(new Event("brandy-guidance-change"));
    setGuidanceOn(nextGuidance);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        openPalette();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openPalette]);

  useEffect(() => {
    setMobileOpen(false);
    setProfileOpen(false);
    setNotificationsOpen(false);
  }, [pathname]);

  useEffect(() => {
    const handleFocus = (event: Event) => setKnowledgeFocus(Boolean((event as CustomEvent<boolean>).detail));
    window.addEventListener("brandy-knowledge-focus", handleFocus);
    return () => window.removeEventListener("brandy-knowledge-focus", handleFocus);
  }, []);

  useEffect(() => {
    // Next puts each page's own <title> in, sometimes a moment after this runs (streamed metadata). Setting document.title
    // while there is none made a second <title> that kept the previous page's name after the next move, so this renames
    // Next's element once it is there.
    const title = `${stepGroup ? activeStage.label + " · " : ""}${pageLabel} | 브랜디 OS`;
    const apply = () => { const element = document.head.querySelector("title"); if (element) element.textContent = title; return Boolean(element); };
    if (apply()) return;
    const observer = new MutationObserver(() => { if (apply()) observer.disconnect(); });
    observer.observe(document.head, { childList: true });
    return () => observer.disconnect();
  }, [pageLabel, activeStage.label, stepGroup]);

  if (loading || (!demo && !profile)) {
    return (
      <div className="boot-screen">
        <div className="brand-mark large">BA</div>
        <p>브랜디 OS를 여는 중입니다</p>
      </div>
    );
  }

  if (hrShell.blocked) return <div className="boot-screen"><p>퇴사일이 지난 계정은 사용할 수 없습니다.</p><button className="secondary-button" onClick={()=>void signOut()}>로그아웃</button></div>;

  if (!demo && profile?.mustChangePassword) {
    return <PasswordChangeForm forced />;
  }

  return (
    <div className={`os-app linear-shell unified-shell shell-v2${collapsed ? " nav-collapsed" : ""}${pathname.startsWith("/knowledge") && knowledgeFocus ? " knowledge-focus" : ""}`}>
      <aside ref={sidebarRef} id="main-navigation" data-ui="sidebar" className={`unified-sidebar page-sidebar os-sidebar${mobileOpen ? " mobile-open" : ""}`} aria-label="주요 메뉴">
        <div className="unified-sidebar-head sidebar-head" data-ui="sidebar-head">
          <Link className="brand-mark" data-ui="brand-mark" href="/home" aria-label="브랜디 OS 홈">BA</Link>
          <div className="sidebar-brand brand-copy"><b>브랜디 OS</b><span>우리 팀의 작업 공간</span></div>
          <button className="icon-button sidebar-collapse" data-ui="collapse-btn" aria-label={collapsed ? "사이드바 펼치기" : "사이드바 접기"} aria-expanded={!collapsed} onClick={toggleSidebar}>
            {collapsed ? <ChevronsRight size={17} /> : <ChevronsLeft size={17} />}
          </button>
          <button className="icon-button mobile-only" aria-label="메뉴 닫기" onClick={() => setMobileOpen(false)}><X size={18} /></button>
        </div>
        <button type="button" className="os-sidebar-search" aria-label="업무 메뉴 찾기" aria-haspopup="dialog" aria-expanded={paletteOpen} onClick={openPalette}><Search size={15} /><span>업무 메뉴 찾기</span><kbd>⌘K</kbd></button>
        <nav className="unified-nav page-nav" aria-label="업무 메뉴">
          {groupSidebarStages(visibleStages).map(workspace => <div key={workspace.id} className="os-nav-workspace" data-workspace={workspace.id} role={workspace.label ? "group" : undefined} aria-labelledby={workspace.label ? `os-nav-${workspace.id}` : undefined}>
          {workspace.label ? <h2 id={`os-nav-${workspace.id}`} className="os-nav-workspace-title">{workspace.label}</h2> : null}
          {workspace.stages.map(item => {
            const Icon = item.icon;
            const active = pathname !== "/settings/account" && item.id === activeStageId;
            const isWorkGroup = youtubeV1Enabled && item.id.startsWith("yt-");
            const work = isWorkGroup ? workOf(item.id) : null;
            return <section className={`nav-section${active ? " active" : ""}`} data-stage={item.id} key={item.id}>
              <Link className={`compact-group${active ? " active" : ""}`} href={item.pages[0].href} aria-label={item.label} title={item.label}><Icon size={20} /><span>{item.label}</span></Link>
              {item.id !== "home" ? <button className="nav-section-trigger nav-group" data-ui="nav-group" aria-label={groupLabel(item)} aria-describedby={work ? `nav-work-${item.id}` : undefined} onClick={() => toggleGroup(item.id)} aria-expanded={groupOpen(item.id)} aria-controls={`nav-${item.id}`}>
                <span className="nav-chevron" data-ui="nav-chevron" aria-hidden="true"><ChevronRight size={12} className={groupOpen(item.id) ? "expanded" : ""} /></span><span className="nav-icon"><Icon size={16} /></span><span className="nav-group-label">{groupLabel(item)}{item.id === "settings" && serverOk === false ? <small className="state-dot waiting" title="서버 확인 실패" aria-label="서버 확인 실패" /> : null}</span>{item.id === "ceo" ? <span className={`nav-group-count${confirmWaiting ? " is-alert" : ""}`} title={`컨펌 대기 ${confirmWaiting ?? 0}개`} aria-hidden="true">{confirmWaiting ?? ""}</span>
                  : item.id === "overview" ? <TodoBadge count={workCounts?.todo} group />
                  : isWorkGroup ? <WorkBadges work={work} />
                  : <span className="nav-group-count" title={`하위 메뉴 ${item.pages.length}개`} aria-hidden="true">{item.pages.length}</span>}
              </button> : null}
              {work ? <span id={`nav-work-${item.id}`} hidden>{workDescription(work)}</span> : null}
              <div id={`nav-${item.id}`} className="nav-section-pages" hidden={item.id !== "home" && !groupOpen(item.id)}>
                {item.pages.map((entry, index) => {
                  const selected = entrySelected(entry.href) || Boolean(stepGroup && item.id === stepGroup && entry.href === activeStage.href);
                  const submenuOpen = selected || Boolean(openSubmenus[entry.href]);
                  const PageIcon = entry.icon;
                  return <div key={entry.href}>
                    {entry.group && entry.group !== item.pages[index - 1]?.group ? <div className="temporary-nav-group">{entry.group}<small>임시 하위 메뉴</small></div> : null}
                    <div className="page-link-row">
                      <Link href={entry.href} data-ui={selected ? "nav-item-active" : item.id === "home" ? "nav-home" : "nav-item"} className={`page-link${item.id === "home" ? " nav-home" : ""}${selected ? " active" : ""}${entry.group ? " temporary-child" : ""}`} aria-current={selected ? "page" : undefined} onClick={() => setMobileOpen(false)}>
                        {entry.processNumber ? <span className="process-number nav-step-no" aria-hidden="true">{entry.processNumber}</span> : <PageIcon size={15} />}<span>{entry.label}</span>{hrShell.badges[entry.href] ? <small aria-label={`${hrShell.badges[entry.href]}건 확인 필요`} style={{marginLeft:"auto",color:"var(--danger)"}}>{hrShell.badges[entry.href]}</small> : null}
                        {entry.hint ? <small className="nav-entry-hint">{entry.hint}</small> : null}{entry.href === WORK_NOW_HREF ? <TodoBadge count={workCounts?.todo} /> : null}
                      </Link>
                      {entry.children?.length ? <button type="button" className="page-submenu-toggle" aria-label={`${entry.label} 하위 메뉴`} aria-expanded={submenuOpen} aria-controls={`submenu-${item.id}-${index}`} onClick={() => setOpenSubmenus(current => ({ ...current, [entry.href]: !submenuOpen }))}><ChevronRight size={14} className={submenuOpen ? "expanded" : ""} /></button> : null}
                    </div>
                    {entry.children?.length ? <div id={`submenu-${item.id}-${index}`} className="page-submenu" hidden={!submenuOpen}>{entry.children.map(child => {
                      const childTab = new URLSearchParams(child.href.split("?")[1] ?? "").get("tab");
                      const childSelected = selected && params.get("tab") === childTab;
                      return <Link key={child.href} href={child.href} className={`page-sublink${childSelected ? " active" : ""}`} aria-current={childSelected ? "page" : undefined} onClick={() => setMobileOpen(false)}>{child.label}</Link>;
                    })}</div> : null}
                  </div>;
                })}
                {item.id === "automation" && canOpenMenu(profile, "/knowledge", menuAccess.allowed) ? <Link className="page-link nav-canon-link" href="/knowledge?tab=canon" onClick={() => setMobileOpen(false)}><BookOpen size={15}/><span>정본 관리 열기</span></Link> : null}
              </div>
            </section>;
          })}</div>)}
        </nav>
        <div className="unified-sidebar-foot sidebar-foot" data-ui="sidebar-foot">
          <button className="sidebar-request" onClick={() => { setRequestOpen(true); setMobileOpen(false); }} title="수정 요청"><MessageSquarePlus size={17} /><span>수정 요청 남기기</span></button>
          <div className="sidebar-status"><ServerConnectionStatus demo={demo} onStatusChange={setServerOk} /></div>
          <ApiCreditChips />
          <button ref={profileTriggerRef} className="profile-trigger" data-ui="profile-row" aria-label="내 계정 메뉴" aria-haspopup="dialog" aria-controls={profileOpen ? profileMenuId : undefined} aria-expanded={profileOpen} onClick={toggleProfileMenu}>
            <span className="avatar" data-ui="avatar"><Initials name={profile?.displayName ?? "B"} /></span>
            <span className="profile-copy"><b>{profile?.displayName ?? "구성원"}</b><span>내 계정 · 채널 연결</span></span><ChevronsUpDown size={14} />
          </button>
          {profileOpen ? <div ref={profileMenuRef} id={profileMenuId} className="profile-menu" role="dialog" aria-label="내 계정" tabIndex={-1}>
            <strong>{profile?.displayName}</strong><span>{profile?.email}</span><span className="role-badge">{roleLabel(profile?.role ?? "member")}</span>
            <div className="profile-menu-actions">
              <Link className="profile-menu-action" href="/settings/account" onClick={()=>setProfileOpen(false)}><UserRound size={15} /><span>내 계정 · 채널 연결</span></Link>
              {hrEnabled && canOpenMenu(profile, "/hr/my-leave", menuAccess.allowed) ? <Link className="profile-menu-action" href="/hr/my-leave" onClick={()=>setProfileOpen(false)}><UserRound size={15} /><span>내 휴가</span></Link> : null}
              <button className="profile-menu-action" onClick={() => { setMenuGuide(true); setProfileOpen(false); setMobileOpen(false); }}><CircleHelp size={15} /><span>메뉴 안내 다시 보기</span></button>
              {!demo ? <><button className="profile-menu-action" onClick={() => { setPasswordOpen(true); setProfileOpen(false); setMobileOpen(false); }}><KeyRound size={15} /><span>비밀번호 변경</span></button><button className="profile-menu-action" onClick={signOut}><LogOut size={15} /><span>로그아웃</span></button></> : null}
            </div>
          </div> : null}
        </div>
      </aside>
      {mobileOpen ? <button className="mobile-scrim" aria-label="메뉴 배경 닫기" onClick={() => setMobileOpen(false)} /> : null}
      <div className="app-main">
        <header className="topbar" data-ui="topbar">
          <button ref={mobileTriggerRef} className="icon-button mobile-only" aria-label="메뉴 열기" aria-expanded={mobileOpen} aria-controls="main-navigation" onClick={() => setMobileOpen(true)}><Menu size={19} /></button>
          <nav className="breadcrumbs" data-ui="breadcrumbs" aria-label="현재 위치">{pathname !== "/settings/account" ? <><Link href={activeStage.href}>{activeStage.label}</Link><ChevronRight size={14} /></> : null}<span aria-current="page">{pageLabel}</span></nav>
          <div className="topbar-actions">
            <button className="command-trigger" data-ui="search" aria-label="페이지·지식 검색" aria-haspopup="dialog" aria-expanded={paletteOpen} onClick={openPalette}><Search size={15} /><span>찾기</span><kbd data-ui="kbd"><Command size={11} />K</kbd></button>
            <button type="button" className={`display-control guidance-control${guidanceOn ? " active" : ""}`} data-ui={guidanceOn ? "guide-toggle-on" : "guide-toggle-off"} role="switch" aria-checked={guidanceOn} aria-label={`사용 가이드 ${guidanceOn ? "켜짐" : "꺼짐"}`} onClick={changeGuidance}><CircleHelp size={15} /><span>사용 가이드</span><em>{guidanceOn ? "ON" : "OFF"}</em></button>
            <button type="button" className="display-control theme-control" data-ui="theme-toggle" aria-label={`${theme === "dark" ? "라이트" : "다크"} 모드로 바꾸기`} title={`${theme === "dark" ? "라이트" : "다크"} 모드로 바꾸기`} onClick={changeTheme}>{theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}</button>
            <div className="quick-record-menu" onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setQuickOpen(false);}} onKeyDown={event=>{if(event.key==="Escape"){setQuickOpen(false);event.currentTarget.querySelector<HTMLButtonElement>("button")?.focus();}}}>
              <button className="quick-record-link quick-add" data-ui="quick-add" aria-label="빠른 기록" onClick={()=>{setQuickOpen(false);setRequestOpen(true);}}><NotebookPen size={16} /><span>빠른 기록</span></button>
              <button className="quick-record-more" aria-label="기록 종류 선택" aria-expanded={quickOpen} aria-controls="quick-record-options" onClick={()=>setQuickOpen(!quickOpen)}><ChevronDown size={14}/></button>
              {quickOpen ? <div id="quick-record-options" className="quick-record-options"><Link href="/knowledge/notes?new=1&tab=all" onClick={()=>setQuickOpen(false)}>메모</Link><Link href="/organization/tasks?new=1" onClick={()=>setQuickOpen(false)}>업무</Link><button onClick={()=>{setRequestOpen(true);setQuickOpen(false);}}>수정 요청</button></div> : null}
            </div>
            <DevelopmentRequestNotifications open={notificationsOpen} onOpenChange={changeNotificationsOpen} />
          </div>
        </header>
        <ContentWorkProvider youtubeV1={youtubeV1Enabled}><main className={`page-content${screen ? ` ui-v2 screen-${screen}` : ""}`}>
          <MovedMenuNotice />
          {menuGuide && !(youtubeV1Enabled && pathname.startsWith("/content/")) ? <section className="menu-guide" aria-label="메뉴 안내"><div><strong>새 메뉴에서 내 일을 찾아보세요</strong><p>유튜브 제작은 {youtubeV1Enabled ? "유튜브 공정의 프로젝트에서" : "콘텐츠의 8단계에서"}, 채널 자동화와 댓글은 콘텐츠 자동화에서 확인합니다. 회사 정본은 전체 문서에서, 채널 연결은 내 계정에서 관리합니다.</p></div><button className="secondary-button" onClick={dismissGuide}>확인했어요</button></section> : null}
          {menuAccess.loading ? <section className="panel settings-loading-state" role="status">메뉴 권한을 확인하는 중입니다.</section> : menuAccess.error ? <section className="panel menu-access-denied" role="alert"><h1>메뉴 권한을 확인하지 못했습니다.</h1><p>{menuAccess.error}</p><button className="secondary-button" onClick={menuAccess.retry}>다시 확인</button></section> : canOpenMenu(profile, navigationPath, menuAccess.allowed) ? <ProjectLocationContext.Provider value={setProjectLocation}>{children}</ProjectLocationContext.Provider> : <section className="panel menu-access-denied"><ShieldCheck size={24} /><h1>이 메뉴에 접근 권한이 없습니다.</h1><p>관리자에게 메뉴 권한 설정을 요청해 주세요.</p><Link className="secondary-button" href="/home">내 할 일로 이동</Link></section>}
        </main></ContentWorkProvider>
      </div>
      <DevelopmentRequestDrawer open={requestOpen} onClose={() => setRequestOpen(false)} />
      <CommandPalette stages={visibleStages} hrEnabled={hrEnabled} open={paletteOpen} onClose={closePalette} allowedMenus={menuAccess.loading || menuAccess.error ? [] : menuAccess.allowed} />
      {passwordOpen ? <div className="modal-backdrop" onMouseDown={() => setPasswordOpen(false)}><div onMouseDown={(event) => event.stopPropagation()}><PasswordChangeForm onCancel={() => setPasswordOpen(false)} /></div></div> : null}
    </div>
  );
}
