import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { ApiError, apiErrorResponse, parseJson } from "@/lib/http";
import { authenticateRequest } from "@/lib/server/auth";
import { archiveCategorizeSchema, archiveCategorySchema, categorizeArchive, saveArchiveCategory, archiveGradesSchema, archiveReachSchema, fillArchiveReach, fillInstagramReach, saveGradeBounds, addArchiveToMeeting, addArchiveToPlan, archiveChangeSchema, archiveChatterSchema, archivePageSchema, createArchivePage, archiveKeepSchema, archiveMeetingSchema, archivePlanSchema, changeArchive, keepArchiveVideo, listArchive, planVideos,
  sweepArchiveChatter, upcomingMeetings } from "@/lib/server/content-archive";

// 아카이브 (수정 요청 2026-11-13, 2단계): the Telegram reference cards, and their 상태 · 주제.
export const dynamic = "force-dynamic";
export const maxDuration = 300;   // 인스타 수치 채우기 walks accounts for up to 4 minutes
const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  try {
    const actor = await authenticateRequest(request);
    // 회의 안건으로: the meetings a card can be added to; 썸네일 참고로: the videos in 기획안.
    const params = new URL(request.url).searchParams;
    return NextResponse.json(params.get("meetings") ? await upcomingMeetings(actor) : params.get("videos") ? await planVideos(actor) : await listArchive(actor), { headers });
  }
  catch (error) { return apiErrorResponse(error); }
}

export async function PATCH(request: Request) {
  try {
    const actor = await authenticateRequest(request);
    const body = await parseJson(request, 12_000) as Record<string, unknown>;
    // 성과 등급 기준 (admin, 2026-12-10)
    if (body && "grades" in body) {
      const grades = archiveGradesSchema.safeParse(body);
      if (!grades.success) throw new ApiError(400, "INVALID_ARCHIVE_GRADES", grades.error.issues[0]?.message ?? "등급 기준을 확인해 주세요.");
      return NextResponse.json(await saveGradeBounds(actor, grades.data), { headers });
    }
    // 채널별 카테고리 (2026-12-30): cards into one, or the list itself (추가 · 이름 바꾸기)
    if (body && "cards" in body) {
      const cards = archiveCategorizeSchema.safeParse(body);
      if (!cards.success) throw new ApiError(400, "INVALID_ARCHIVE_CARDS", cards.error.issues[0]?.message ?? "바꿀 카드를 확인해 주세요.");
      return NextResponse.json(await categorizeArchive(actor, cards.data), { headers });
    }
    if (body && "category" in body) {
      const category = archiveCategorySchema.safeParse(body);
      if (!category.success) throw new ApiError(400, "INVALID_ARCHIVE_CATEGORY", category.error.issues[0]?.message ?? "카테고리 이름을 확인해 주세요.");
      return NextResponse.json(await saveArchiveCategory(actor, category.data), { headers });
    }
    return NextResponse.json(await changeArchive(actor, archiveChangeSchema.parse(body)), { headers });
  } catch (error) {
    return apiErrorResponse(error instanceof ZodError ? new ApiError(400, "INVALID_ARCHIVE_CHANGE", "바꿀 상태나 주제를 확인해 주세요.") : error);
  }
}

/** 새로 만들기, or 3단계: a YouTube video card into 주제 찾기 › 담아 둔 영상 (the card turns 주제 후보) or a 기획안's 참고 영상, or a card onto a meeting's 안건. */
export async function POST(request: Request) {
  try {
    const actor = await authenticateRequest(request);
    const body = await parseJson(request, 100_000) as Record<string, unknown>;
    // 새로 만들기: a page typed on the screen (제목 · 본문 · 영상 링크).
    if (body && "title" in body) {
      const page = archivePageSchema.safeParse(body);
      if (!page.success) throw new ApiError(400, "INVALID_ARCHIVE_PAGE", page.error.issues[0]?.message ?? "제목과 링크를 확인해 주세요.");
      return NextResponse.json(await createArchivePage(actor, page.data), { headers });
    }
    // 잡담 사진 정리 (2026-12-09, admin): preview lists, apply moves the listed cards to 보관.
    // 유튜브 수치 채우기 (admin, 2026-12-10)
    if (body && "reach" in body) { const { reach } = archiveReachSchema.parse(body);
      return NextResponse.json(reach === "instagram" ? await fillInstagramReach(actor) : await fillArchiveReach(actor), { headers }); }
    if (body && "chatter" in body) return NextResponse.json(await sweepArchiveChatter(actor, archiveChatterSchema.parse(body)), { headers });
    if (body && "projectId" in body) return NextResponse.json(await addArchiveToPlan(actor, archivePlanSchema.parse(body)), { headers });
    if (body && "meetingId" in body) return NextResponse.json(await addArchiveToMeeting(actor, archiveMeetingSchema.parse(body)), { headers });
    return NextResponse.json(await keepArchiveVideo(actor, archiveKeepSchema.parse(body)), { headers });
  } catch (error) {
    return apiErrorResponse(error instanceof ZodError ? new ApiError(400, "INVALID_ARCHIVE_KEEP", "담을 카드를 확인해 주세요.") : error);
  }
}
