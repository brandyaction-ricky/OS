import { Activity, ListTodo, TrendingUp, Archive, AtSign, BarChart3, CalendarDays, CheckCircle2, Eye, Film, GalleryHorizontal, LayoutGrid, Lightbulb, Link2, Mic, Music, Palette, PenLine, Radar, Scissors, Search, Settings, SlidersHorizontal, Smartphone, UploadCloud, Youtube } from "lucide-react";
import type { NavPage, NavStage } from "../navigation";

// Owner decision 2026-10-21: the side menu is 내 영상 · 스케줄 · 성과; the steps live inside a video (its progress line), so nobody
// has to know which step menu to open. No processNumber (no legacy process bar).
export const YOUTUBE_V1_PAGES: NavPage[] = [
  { label: "내 영상", href: "/content/projects", icon: LayoutGrid, aliases: ["프로젝트", "유튜브 프로젝트", "새 영상"], ready: true },
  { label: "스케줄", href: "/content/schedule", icon: CalendarDays, aliases: ["업로드 일정", "편집 일정"], ready: true },
  { label: "콘텐츠 성과", href: "/content/performance", icon: BarChart3, aliases: ["영상 성과", "조회수", "CTR"], ready: true },
  // Owner decision 2026-10-26: any address shortened on the MYIN site, any time. 채널/링크 관리 (owner 2026-11-07): the 채널 카드 live here too.
  { label: "채널/링크 관리", href: "/content/links", icon: Link2, aliases: ["링크관리", "링크 관리", "채널", "채널 관리", "채널 카드", "채널 모양", "단축 링크", "단축링크", "단축 URL", "링크 줄이기", "UTM", "UTM 링크", "링크 대장", "마이인 링크", "에듀 링크", "에듀 단축 링크", "고정 링크"], ready: true },
];
/** The steps of one video: found by address (titles, breadcrumbs) and shown under 내 영상, never as their own menu. */
/** 카드뉴스 정본 다듬기: in the 카드뉴스 menu, and found by address (title, breadcrumb, menu permission) like the steps. */
export const CARD_CANON_PAGE: NavPage = { label: "정본 다듬기", href: "/content/card-canon", icon: SlidersHorizontal, aliases: ["카드뉴스 정본", "평가표", "시험 묶음", "정본 그라인딩"], ready: true };
/** The same for 숏폼 대본 (설계서 §9: the second kind after 카드뉴스). */
export const SHORT_CANON_PAGE: NavPage = { label: "정본 다듬기", href: "/content/short-canon", icon: SlidersHorizontal, aliases: ["숏폼 대본 정본", "숏폼 평가표", "숏폼 시험 묶음"], ready: true };
/** And for 스레드 (the third kind), at the end of the 스레드 menu. */
export const THREADS_CANON_PAGE: NavPage = { label: "정본 다듬기", href: "/content/threads-canon", icon: SlidersHorizontal, aliases: ["스레드 정본", "스레드 평가표", "스레드 시험 묶음"], ready: true };
/** And for the SEO 칼럼 a 롱폼 ends with, in the 롱폼 menu (named for the 칼럼: the 롱폼 원고 gets its own later). */
export const COLUMN_CANON_PAGE: NavPage = { label: "칼럼 정본 다듬기", href: "/content/column-canon", icon: SlidersHorizontal, aliases: ["SEO 칼럼 정본", "칼럼 평가표", "칼럼 시험 묶음"], ready: true };
/** And the 롱폼 원고 itself (설계서 §9, the last kind): its 두 번째 검수 by 정본 묶음, nothing drawn again. */
export const SCRIPT_CANON_PAGE: NavPage = { label: "원고 정본 다듬기", href: "/content/script-canon", icon: SlidersHorizontal, aliases: ["롱폼 원고 정본", "원고 정본 묶음", "관문 통과율", "두 번째 검수 모음"], ready: true };
export const YOUTUBE_V1_STEP_PAGES: NavPage[] = [
  { label: "기획", href: "/content/plan", navHref: "/content/projects", icon: PenLine, aliases: ["주제", "기획안", "구성안"], ready: true },
  { label: "제작", href: "/content/make", navHref: "/content/projects", icon: Film, aliases: ["최종본 올리기"], ready: true },
  { label: "최종 검토", href: "/content/final-check", navHref: "/content/projects", icon: Eye, aliases: ["영상 피드백"], ready: true },
  { label: "업로드", href: "/content/upload", navHref: "/content/projects", icon: UploadCloud, aliases: ["유튜브 업로드", "설명란"], ready: true },
  { label: "쇼츠 · 칼럼", href: "/content/shorts", navHref: "/content/projects", icon: Scissors, aliases: ["쇼츠", "SEO 칼럼", "칼럼"], ready: true },
  // 로건 OS 요청 2026-10-30: the dictionaries the render PC reads at every voice job — opened from 제작's 음성 확인, not a menu of its own
  // (the side menu is the owner's decision).
  { label: "음성 사전", href: "/content/voice-dictionary", navHref: "/content/projects", icon: Mic, aliases: ["읽기 사전", "발음 사전", "끊김 시험 문제", "음성 수정"], ready: true },
];
// Owner decision 2026-10-29 (메뉴 A안 「만드는 것별」): what is made decides the menu. Shared work (주제 찾기 · 스케줄 · 성과 ·
// 링크관리) sits under 공통; each platform lists its own videos; 스레드 gets the channel-automation flow, and the rest of the old
// automation pages stay under 콘텐츠 자동화. Bookmarks and menu permissions follow the page address.
/** 한눈에 보기 (리키 관제실 시안, owner decision 2026-10-31: its own menu with an everyday name, first under 공통). */
export const OVERVIEW_PAGE: NavPage = { label: "한눈에 보기", href: "/content/overview", icon: Activity, aliases: ["관제실", "진행 현황", "확인 필요", "AI 일하는 중", "맡긴 일 현황"], ready: true };
/** 한눈에 보기 as a group (리키 화면 기획서 2026-12-23): its three views, each with a menu entry of its own. */
export const WORK_NOW_HREF = `${OVERVIEW_PAGE.href}?view=now`;
export const KPI_HREF = `${OVERVIEW_PAGE.href}?view=kpi`;
export const YOUTUBE_V1_OVERVIEW_STAGE: NavStage = { id: "overview", label: "한눈에 보기", icon: Activity, href: OVERVIEW_PAGE.href, pages: [
  { ...OVERVIEW_PAGE, label: "채널 현황", icon: Youtube, aliases: ["한눈에 보기", "관제실", "발행 현황", "진행 현황"] },
  { label: "KPI", href: KPI_HREF, icon: TrendingUp, hint: "유튜브 · 광고", aliases: ["채널 KPI", "가설", "클릭률", "기준선"], ready: true },
  { label: "작업·컨펌", href: WORK_NOW_HREF, icon: ListTodo, aliases: ["할 일", "컨펌", "확인 필요", "AI 결과", "AI 일하는 중", "맡긴 일 현황"], ready: true },
] };
/** 아카이브 (수정 요청 2026-11-13): what the team drops in the Telegram archive rooms, as reference cards by topic folder. */
export const ARCHIVE_PAGE: NavPage = { label: "아카이브", href: "/content/archive", icon: Archive, aliases: ["레퍼런스 아카이브", "텔레그램 아카이브", "인스타 아카이빙", "썸네일 아카이빙", "AI방", "레퍼런스 인박스"], ready: true };
/** 채널 스타일 보드 (설계 v0.1, 대표 2026-12-08): the 부품 창고 and each channel's bundle — picked once per channel, used by every video after. */
export const STYLE_BOARD_PAGE: NavPage = { label: "채널 스타일 보드", href: "/content/style-board", icon: Palette, aliases: ["스타일 보드", "부품 창고", "채널 묶음", "부품 묶음", "r5 부품", "채널 스타일"], ready: true };
/** 클립 창고 (B-roll 에세이형, 대표 2026-11-29): the owner's clips the B-roll 기획표 picks from; in 공통 since 대표 2026-12-16 「공통 메뉴에 넣어줘」. */
export const CLIP_PAGE: NavPage = { label: "클립 창고", href: "/content/broll", icon: GalleryHorizontal, aliases: ["B-roll", "B-roll 창고", "실사 클립", "클립"], ready: true };
/** 음악 창고 (대표 2026-12-24): the songs people put in and where each may play; every 롱폼 engine takes its songs from here. */
export const MUSIC_PAGE: NavPage = { label: "음악 창고", href: "/content/music", icon: Music, aliases: ["배경음악", "BGM", "곡", "음악", "Artlist"], ready: true };
/** 영상 찾기 (대표 2026-12-16, 뷰트랩식): keyword search with 기여도 · 성과도 · 노출 확률, 필터, 검색 내역, 수집 · 제거. */
export const FINDER_PAGE: NavPage = { label: "영상 찾기", href: "/content/finder", icon: Search, aliases: ["뷰트랩", "노출 확률", "기여도", "성과도", "수집한 영상", "검색 내역", "레퍼런스 찾기", "참고 영상 찾기", "채널 찾기", "채널 분석", "핫 비디오", "인기 영상", "퍼스트 히트"], ready: true };
export const PRODUCTION_CANON_PAGE: NavPage = { label: "제작 정본 현황", href: "/content/canon", icon: SlidersHorizontal, ready: true };
export const YOUTUBE_V1_COMMON_PAGES: NavPage[] = [
  PRODUCTION_CANON_PAGE,
  { label: "주제 찾기", href: "/content/projects?view=discover", icon: Radar, aliases: ["주제", "레퍼런스", "참고 영상", "새 주제", "주제·기획", "콘텐츠 레이더"], ready: true },
  FINDER_PAGE,
  ARCHIVE_PAGE,
  ...YOUTUBE_V1_PAGES.slice(1),
  STYLE_BOARD_PAGE,
  CLIP_PAGE,
  MUSIC_PAGE,
];
const platformStage = (id: string, label: string, page: string, platform: string, icon: NavPage["icon"]): NavStage => {
  const href = `/content/projects?platform=${platform}`;
  return { id, label, icon, href, pages: [{ label: page, href, icon: LayoutGrid, aliases: ["내 영상", label], ready: true }] };
};
export const YOUTUBE_V1_PLATFORM_STAGES: NavStage[] = [
  { ...platformStage("yt-longform", "롱폼 유튜브", "내 롱폼 영상", "longform", Youtube), pages: [...platformStage("yt-longform", "롱폼 유튜브", "내 롱폼 영상", "longform", Youtube).pages, SCRIPT_CANON_PAGE, COLUMN_CANON_PAGE] },
  // 광고 영상 경로 통일 (수정 요청 2026-12-15): no 광고 group — a video ad is a 숏폼 made 「숏폼 쓰임: 광고」 and is listed in 숏폼 필터.
  { ...platformStage("yt-short", "숏폼 · 릴스", "숏폼 필터", "short", Smartphone), pages: [...platformStage("yt-short", "숏폼 · 릴스", "숏폼 필터", "short", Smartphone).pages, SHORT_CANON_PAGE] },
  // 정본 다듬기 (정본 §9) sits beside the list: the same 시험 묶음 drawn under each 정본 version and scored.
  { ...platformStage("yt-card", "카드뉴스", "내 카드뉴스", "card", GalleryHorizontal),
    pages: [...platformStage("yt-card", "카드뉴스", "내 카드뉴스", "card", GalleryHorizontal).pages, CARD_CANON_PAGE] },
];
const THREADS_FLOW: Record<string, string> = {
  "/automation/references": "스레드 글감 모으기", "/automation/topics": "주제 기획", "/automation/threads": "스레드 쓰기",
  "/automation/review": "최종 확인", "/automation/calendar": "발행", "/automation/performance": "반응 · 성과",
};
/** The v1 side menu built from the shared stages: 한눈에 보기 + 공통 + one group per platform + 스레드 + 콘텐츠 자동화. */
export function youtubeV1Stages(stages: NavStage[]): NavStage[] {
  return stages.flatMap(stage => {
    // 이미지 광고 sits in the 카드뉴스 group after 내 카드뉴스: only its menu place moved (its screen and list stay its own).
    if (stage.id === "content") return [YOUTUBE_V1_OVERVIEW_STAGE, { ...stage, label: "공통", icon: Lightbulb, href: YOUTUBE_V1_COMMON_PAGES[0].href, pages: YOUTUBE_V1_COMMON_PAGES }, ...YOUTUBE_V1_PLATFORM_STAGES.map(platform => platform.id === "yt-card" ? { ...platform, pages: [platform.pages[0], ...(stages.find(item => item.id === "ads")?.pages ?? []), ...platform.pages.slice(1)] } : platform)];
    if (stage.id === "ads") return [];
    if (stage.id !== "automation") return [stage];
    let step = 0;
    const threads = Object.keys(THREADS_FLOW).map(href => stage.pages.find(page => page.href === href)).filter((page): page is NavPage => Boolean(page))
      .map(page => ({ ...page, label: THREADS_FLOW[page.href], processNumber: page.href === "/automation/references" ? undefined : ++step, aliases: [page.label, ...(page.aliases ?? [])] }));
    const rest = stage.pages.filter(page => !THREADS_FLOW[page.href] && !["/automation/cardnews", "/automation/shorts"].includes(page.href)).map(page => ({ ...page, processNumber: undefined }));
    return [{ ...stage, id: "threads", label: "스레드", icon: AtSign, href: threads[0]?.href ?? stage.href, pages: [...threads, THREADS_CANON_PAGE] }, { ...stage, icon: Settings, href: rest[0]?.href ?? stage.href, pages: rest }];
  });
}
/** Which v1 group a screen belongs to: a platform list by its ?platform=, a page of its own (정본 다듬기) by its group, 주제 찾기 and
 * every step of a video under 공통. */
export function youtubeV1StageId(stages: NavStage[], pathname: string, params: URLSearchParams, fallback: string, canonical = pathname) {
  if (pathname === "/content/projects" && params.get("view") !== "discover") {
    const platform = params.get("platform");
    const match = YOUTUBE_V1_PLATFORM_STAGES.find(stage => stage.href.endsWith(`=${platform}`));
    if (match) return match.id;
  }
  const platformIds = new Set(YOUTUBE_V1_PLATFORM_STAGES.map(stage => stage.id));
  // A platform's list (/content/projects?platform=) is matched above; only its own pages (no query) match here.
  return stages.find(stage => stage.id !== "content" && stage.pages.some(page => !(platformIds.has(stage.id) && page.href.includes("?")) && [pathname, canonical].includes(page.href.split("?")[0])))?.id ?? fallback;
}
/** A menu entry with a query (주제 찾기, 내 숏폼 영상 …) is selected only when the address carries the same values. */
export function youtubeV1EntrySelected(href: string, pathname: string, params: URLSearchParams) {
  const [path, query] = href.split("?");
  if (path === OVERVIEW_PAGE.href && path === pathname) {
    const view = params.get("view") ?? "";
    return href === (view === "kpi" ? `${path}?view=kpi` : ["now", "list", "board", "map"].includes(view) ? WORK_NOW_HREF : path);
  }
  if (path !== pathname || !query) return false;
  return [...new URLSearchParams(query)].every(([key, value]) => params.get(key) === value);
}

/** 대표 메뉴 › 컨펌: shown only to the company approver (D1). */
export const YOUTUBE_V1_CONFIRM_PAGE: NavPage = { label: "컨펌", href: "/content/confirm", icon: CheckCircle2, aliases: ["대표 메뉴", "대표 컨펌"], ready: true };
export const YOUTUBE_V1_CEO_STAGE: NavStage = { id: "ceo", label: "대표 메뉴", icon: CheckCircle2, href: YOUTUBE_V1_CONFIRM_PAGE.href, pages: [YOUTUBE_V1_CONFIRM_PAGE] };

export const YOUTUBE_V1_SCREENS = {
  "/content/projects": "projects",
  "/content/overview": "overview",
  "/content/canon": "canon",
  "/content/plan": "plan",
  "/content/make": "make",
  "/content/final-check": "final-check",
  "/content/upload": "upload",
  "/content/schedule": "schedule",
  "/content/confirm": "confirm",
  "/content/links": "links",
  "/content/archive": "archive",
  "/content/card-canon": "card-canon",
  "/content/short-canon": "short-canon",
  "/content/threads-canon": "threads-canon",
  "/content/column-canon": "column-canon",
  "/content/script-canon": "script-canon",
  "/content/voice-dictionary": "voice-dictionary",
  "/content/broll": "broll",
  "/content/music": "music",
  "/content/finder": "finder",
  "/content/style-board": "style-board",
} as const;
export type YoutubeV1Screen = (typeof YOUTUBE_V1_SCREENS)[keyof typeof YOUTUBE_V1_SCREENS];
/** The new routes (and 단축 링크, 2026-10-26); /content/shorts is the existing screen and is not listed. */
export const YOUTUBE_V1_HREFS = Object.keys(YOUTUBE_V1_SCREENS);
export const youtubeV1Screen = (href: string): YoutubeV1Screen | null =>
  (YOUTUBE_V1_SCREENS as Record<string, YoutubeV1Screen>)[href] ?? null;
