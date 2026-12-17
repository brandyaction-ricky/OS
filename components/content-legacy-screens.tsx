"use client";
import dynamic from "next/dynamic";

// 대표 12-17 「페이지별 로딩 속도」: the screens from before 유튜브 공정 v1 are fetched only on the address that shows them
// (they were part of every 콘텐츠 page's download). next/dynamic splits client screens only from a client file, hence this one.
export const ContentProductionWorkspace = dynamic(() => import("@/components/content-production-workspace").then(m => m.ContentProductionWorkspace));
export const ContentStepWorkspace = dynamic(() => import("@/components/content-step-workspace").then(m => m.ContentStepWorkspace));
export const ContentVideoWorkspace = dynamic(() => import("@/components/content-video-workspace").then(m => m.ContentVideoWorkspace));
export const PublishingCalendarWorkspace = dynamic(() => import("@/components/publishing-calendar-workspace").then(m => m.PublishingCalendarWorkspace));
export const ContentTopicsWorkspace = dynamic(() => import("@/components/content-radar-workspace").then(m => m.ContentRadarWorkspace));
export const ContentPerformanceWorkspace = dynamic(() => import("@/components/content-performance-dashboard").then(m => m.ContentPerformanceDashboard));
