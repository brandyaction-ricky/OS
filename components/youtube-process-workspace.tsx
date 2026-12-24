"use client";
import "./youtube-process.css";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { Lock } from "lucide-react";
import type { YoutubeV1Screen } from "@/lib/youtube-process/navigation";
import { useSession } from "./session-provider";
import { useYoutubeCanConfirm } from "./use-youtube-confirm";

// 대표 12-17 「페이지별 로딩 속도」: each screen is its own download, fetched when it opens (was one 331KB file for every screen).
const loading = () => <p className="yp-hint" role="status">화면을 여는 중이에요…</p>;
const YoutubeConfirmScreen = dynamic(() => import("./youtube-process-confirm").then(m => m.YoutubeConfirmScreen), { loading });
const YoutubePlanScreen = dynamic(() => import("./youtube-process-plan").then(m => m.YoutubePlanScreen), { loading });
const YoutubeProjectsScreen = dynamic(() => import("./youtube-process-projects").then(m => m.YoutubeProjectsScreen), { loading });
const YoutubeMakeScreen = dynamic(() => import("./youtube-process-make").then(m => m.YoutubeMakeScreen), { loading });
const YoutubeFinalCheckScreen = dynamic(() => import("./youtube-process-final").then(m => m.YoutubeFinalCheckScreen), { loading });
const YoutubeUploadScreen = dynamic(() => import("./youtube-process-upload").then(m => m.YoutubeUploadScreen), { loading });
const YoutubeScheduleScreen = dynamic(() => import("./youtube-process-schedule").then(m => m.YoutubeScheduleScreen), { loading });
const YoutubeShortsScreen = dynamic(() => import("./youtube-process-shorts").then(m => m.YoutubeShortsScreen), { loading });
const ContentFormatPerformance = dynamic(() => import("./content-format-performance").then(m => m.ContentFormatPerformance), { loading });
const YoutubeLinksScreen = dynamic(() => import("./youtube-process-links").then(m => m.YoutubeLinksScreen), { loading });
const YoutubeArchiveScreen = dynamic(() => import("./youtube-process-archive").then(m => m.YoutubeArchiveScreen), { loading });
const ProductionCanonScreen = dynamic(() => import("./production-canon").then(m => m.ProductionCanonScreen), { loading });
const CanonGrindScreen = dynamic(() => import("./canon-grind").then(m => m.CanonGrindScreen), { loading });
const ScriptCanonScreen = dynamic(() => import("./canon-grind").then(m => m.ScriptCanonScreen), { loading });
const YoutubeVoiceDictionaryScreen = dynamic(() => import("./youtube-process-voice-dictionary").then(m => m.YoutubeVoiceDictionaryScreen), { loading });
const YoutubeBrollScreen = dynamic(() => import("./youtube-process-broll").then(m => m.YoutubeBrollScreen), { loading });
const YoutubeMusicScreen = dynamic(() => import("./youtube-process-music").then(m => m.YoutubeMusicScreen), { loading });
const YoutubeFinderScreen = dynamic(() => import("./youtube-process-finder").then(m => m.YoutubeFinderScreen), { loading });
const YoutubeOverviewScreen = dynamic(() => import("./youtube-process-overview").then(m => m.YoutubeOverviewScreen), { loading });
const YoutubeStyleBoardScreen = dynamic(() => import("./youtube-style-board").then(m => m.YoutubeStyleBoardScreen), { loading });

// The step screens show this header only while they load, so only 스케줄 · 컨펌 carry a line under the title.
const SUB: Partial<Record<YoutubeV1Screen | "shorts", string>> = {
  overview: "",
  schedule: "영상별 업로드 예정일을 배치합니다. 왼쪽 목록을 달력으로 끌어 놓거나, 빈 날짜·「일정 추가」로 따로 올려 두세요.",
  confirm: "PD가 컨펌한 것을 보고 노트를 남기고, 요청받은 건 직접 컨펌해요.",
  links: "채널을 정하고, 회사 공용 선택값으로 UTM 링크를 만들어 링크 대장에 남기고, 마이인 단축 링크로 줄여요.",
  "voice-dictionary": "영상 만드는 컴퓨터가 음성을 만들 때마다 읽는 사전이에요.",
  broll: "관점 전달형 영상이 고르는 대표의 실사 클립이에요.",
  music: "영상에 깔 곡을 올리고 듣고, 채널 · 형식마다 어디에 쓸지 정해요.",
  finder: "키워드로 참고 영상과 채널을 찾고, 채널 크기에 비해 얼마나 잘 됐는지와 지금도 유튜브가 밀어 주는지를 한 표로 봐요.",
  "style-board": "채널마다 영상의 생김새를 한 번 정해 두면, 그 채널의 새 영상이 거기서 시작해요.",
  "card-canon": "같은 시험 묶음을 지금 정본으로 다시 뽑고, 평가표로 채점해 정본 버전끼리 비교해요.",
  "short-canon": "대본을 확정한 숏폼을 지금 정본으로 다시 쓰고, 정본 판정 검사로 채점해 정본 버전끼리 비교해요.",
  "threads-canon": "확정한 스레드 주제를 지금 정본으로 다시 쓰고, 정본의 검수 관문으로 채점해 정본 버전끼리 비교해요.",
  "column-canon": "원고를 확정한 롱폼을 지금 정본으로 SEO 칼럼으로 다시 써요. 칼럼을 올리는 작업자가 평가표로 채점하고 정본을 다듬어요.",
  "script-canon": "롱폼 원고마다 받은 두 번째 검수와 PD 체크표의 「정본 문제」를 모아, 어디서 자주 반려되는지 보고 정본을 다듬어요.",
};

const TITLES: Record<YoutubeV1Screen | "shorts", string> = { canon: "제작 정본 현황", overview: "한눈에 보기", projects: "내 영상", plan: "기획", make: "제작", "final-check": "최종 검토", upload: "업로드", shorts: "쇼츠 · 칼럼", schedule: "콘텐츠 일정", confirm: "컨펌", links: "채널/링크 관리", archive: "아카이브", "voice-dictionary": "음성 사전", music: "음악 창고", broll: "클립 창고", finder: "영상 찾기", "style-board": "채널 스타일 보드", "card-canon": "카드뉴스 정본 다듬기", "short-canon": "숏폼 대본 정본 다듬기", "threads-canon": "스레드 정본 다듬기", "column-canon": "SEO 칼럼 정본 다듬기", "script-canon": "롱폼 원고 정본 다듬기" };

/** 유튜브 공정 v1 screens behind YOUTUBE_V1_ENABLED. */
/**
 * Page width per screen (owner request 2026-10-21: no edge-to-edge pages): forms and lists read at 960px, split screens at 1200px,
 * the player · calendar · topic search at 1360px. The progress line stays full width.
 */
function widthOf(screen: YoutubeV1Screen | "shorts" | "performance", view: string | null) {
  if (screen === "projects") return view === "discover" ? "yp-w-l" : "yp-w-m";
  if (screen === "plan") return !view || view === "topic" ? "yp-w-m" : "";
  if (screen === "make" || screen === "links" || screen === "voice-dictionary") return "yp-w-m";
  return screen === "overview" || screen === "archive" || screen === "broll" || screen === "music" || screen === "finder" || screen === "style-board" || screen === "final-check" || screen === "schedule" || screen === "performance" || screen === "card-canon" || screen === "short-canon" || screen === "threads-canon" || screen === "column-canon" || screen === "script-canon" ? "yp-w-l" : "";
}

export function YoutubeProcessWorkspace({ screen }: { screen: YoutubeV1Screen | "shorts" | "performance" }) {
  const { accessToken, demo, profile } = useSession();
  const width = widthOf(screen, useSearchParams().get("view"));
  const cls = `yp ui-v2${width ? ` ${width}` : ""}`;
  const canConfirm = useYoutubeCanConfirm(screen === "confirm", accessToken, demo, profile?.role === "admin");
  // 성과 keeps its dashboard, in the same page width and without the guide box.
  if (screen === "performance") return <section className={cls}><ContentFormatPerformance /></section>;
  const sub = SUB[screen];
  // Owner request 2026-10-21: no "이 화면에서 할 일" guide on these screens; each screen shows what to do itself.
  const header = <header className="page-header"><div className="page-title-group"><h1 className="page-title" data-ui="page-title">{TITLES[screen]}</h1>{sub ? <p>{sub}</p> : null}</div></header>;
  // 기획 draws the progress line above its header (the line sits at the very top of the screen).
  if (screen === "plan") return <section className={cls}><YoutubePlanScreen header={header} /></section>;
  if (screen === "make") return <section className={cls}><YoutubeMakeScreen header={header} /></section>;
  if (screen === "final-check") return <section className={cls}><YoutubeFinalCheckScreen header={header} /></section>;
  if (screen === "upload") return <section className={cls}><YoutubeUploadScreen header={header} /></section>;
  if (screen === "shorts") return <section className={cls}><YoutubeShortsScreen header={header} /></section>;
  return <section className={cls}>
    {screen === "projects" || screen === "schedule" || screen === "overview" ? null : header}
    {screen === "projects" ? <YoutubeProjectsScreen />
      : screen === "schedule" ? <YoutubeScheduleScreen header={header} />
      : screen === "overview" ? <YoutubeOverviewScreen />
      : screen === "links" ? <YoutubeLinksScreen />
      : screen === "archive" ? <YoutubeArchiveScreen />
      : screen === "style-board" ? <YoutubeStyleBoardScreen />
      : screen === "canon" ? <ProductionCanonScreen />
      : screen === "card-canon" ? <CanonGrindScreen kind="card" />
      : screen === "short-canon" ? <CanonGrindScreen kind="short" />
      : screen === "threads-canon" ? <CanonGrindScreen kind="threads" />
      : screen === "column-canon" ? <CanonGrindScreen kind="column" />
      : screen === "script-canon" ? <ScriptCanonScreen />
      : screen === "voice-dictionary" ? <YoutubeVoiceDictionaryScreen />
      : screen === "broll" ? <YoutubeBrollScreen />
      : screen === "music" ? <YoutubeMusicScreen />
      : screen === "finder" ? <YoutubeFinderScreen />
      : screen === "confirm" && canConfirm === null ? <p className="yp-hint" role="status">권한을 확인하는 중이에요…</p>
      : screen === "confirm" && !canConfirm ? <div className="yp-locked"><Lock size={18} className="yp-i" aria-hidden="true" /><div><b>대표만 볼 수 있어요</b><p>컨펌 상태는 각 영상 화면에서 볼 수 있어요.</p></div></div>
        : screen === "confirm" ? <YoutubeConfirmScreen />
        : null}
  </section>;
}
