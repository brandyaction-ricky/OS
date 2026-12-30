import assert from "node:assert/strict";
import test from "node:test";
import { findPage, findStage, searchNavigation, NAV_STAGES } from "../lib/navigation.ts";
import { youtubeV1Enabled } from "../lib/youtube-process/gate.ts";
import { CONFIRM_LOG_HREF, WORK_NOW_HREF, YOUTUBE_V1_HREFS, YOUTUBE_V1_PAGES, YOUTUBE_V1_STEP_PAGES, youtubeV1EntrySelected, youtubeV1Screen } from "../lib/youtube-process/navigation.ts";
import { YOUTUBE_V1_GUIDES } from "../lib/youtube-process/guides.ts";

test("the switch is off unless YOUTUBE_V1_ENABLED is exactly true", () => {
  assert.equal(youtubeV1Enabled({}), false);
  assert.equal(youtubeV1Enabled({ YOUTUBE_V1_ENABLED: "1" }), false);
  assert.equal(youtubeV1Enabled({ YOUTUBE_V1_ENABLED: "true" }), true);
});

test("v1 menu is 내 영상 · 스케줄 · 성과 (owner decision 2026-10-21) and 단축 링크 (2026-10-26); the steps sit under 내 영상; 컨펌 is in 작업·컨펌", () => {
  assert.deepEqual(YOUTUBE_V1_PAGES.map(page => page.label), ["내 영상", "스케줄", "콘텐츠 성과", "채널/링크 관리"]);
  assert.deepEqual(YOUTUBE_V1_STEP_PAGES.map(page => [page.href, page.navHref]), [["/content/plan", "/content/projects"], ["/content/make", "/content/projects"], ["/content/final-check", "/content/projects"], ["/content/upload", "/content/projects"], ["/content/shorts", "/content/projects"],
    // 음성 사전 (로건 OS 요청 2026-10-30): opened from 제작's 음성 확인 and by address, not a menu of its own.
    ["/content/voice-dictionary", "/content/projects"]]);
  assert.ok(YOUTUBE_V1_PAGES.every(page => page.processNumber === undefined), "no legacy process bar on v1 screens");
  // One place to confirm (대표 2026-12-29): 컨펌 기록 lights the same menu entry as 할 일.
  assert.ok(!YOUTUBE_V1_HREFS.includes("/content/confirm"));
  for (const href of [WORK_NOW_HREF, CONFIRM_LOG_HREF]) assert.equal(youtubeV1EntrySelected(WORK_NOW_HREF, "/content/overview", new URLSearchParams(href.split("?")[1])), true);
});

test("new routes resolve to their names inside the YouTube group; shorts keeps the existing screen", () => {
  assert.equal(findPage("/content/plan?project=p1&view=outline").label, "기획");
  assert.equal(findStage("/content/final-check?project=p1&tab=video").id, "content");
  assert.equal(youtubeV1Screen("/content/upload"), "upload");
  assert.equal(youtubeV1Screen("/content/shorts"), null);
  assert.equal(youtubeV1Screen("/content/topics"), null);
  assert.ok(!YOUTUBE_V1_HREFS.some(href => NAV_STAGES.some(stage => stage.pages.some(page => page.href === href))), "no new route shadows an existing one");
});

test("image ads belong to ads and keep their project links with the YouTube menu off", () => {
  const content = NAV_STAGES.find(stage => stage.id === "content");
  assert.deepEqual(content.pages.map(page => page.href), ["/content/topics", "/content/scripts", "/content/video", "/content/packages", "/content/shorts", "/content/publishing", "/content/youtube", "/content/performance"]);
  assert.equal(findPage("/content/shorts").label, "숏폼 편집");
  assert.equal(findPage("/content/video").label, "영상 제작");
  assert.equal(findPage("/content/images").label, "이미지 광고");
  assert.equal(findStage("/content/images?project=p1").label, "광고");
  const pages = NAV_STAGES.find(stage => stage.id === "automation").pages;
  const firstStep = pages.findIndex(page => page.processNumber === 1);
  assert.deepEqual(pages.slice(firstStep, firstStep + 7).map(page => page.processNumber), [1, 2, 3, 4, 5, 6, 7]);
  assert.ok(!pages.some(page => page.href === "/content/images"));
  assert.equal(searchNavigation("이미지 광고")[0].stage, "광고");
  assert.equal(findStage("/content/images?view=tests&project=old").id, "ads");
});

test("each v1 screen has a three-step guide whose next page exists", () => {
  assert.deepEqual(Object.keys(YOUTUBE_V1_GUIDES).sort(), [...YOUTUBE_V1_HREFS].sort());
  for (const [href, guide] of Object.entries(YOUTUBE_V1_GUIDES)) {
    assert.equal(guide.steps.length, 3, href);
    assert.notEqual(findPage(guide.next).label, "홈", `${href} → ${guide.next}`);
  }
});

test("the platform sidebar has no 광고 group: video ads list in 숏폼 필터, 이미지 광고 sits in 카드뉴스", async () => {
  const { NAV_STAGES } = await import("../lib/navigation.ts");
  const { youtubeV1Stages, youtubeV1StageId, youtubeV1EntrySelected } = await import("../lib/youtube-process/navigation.ts");
  const stages = youtubeV1Stages(NAV_STAGES);
  const ids = stages.map(stage => stage.id);
  assert.deepEqual(ids.slice(0, 7), ["overview", "content", "yt-longform", "yt-short", "yt-card", "threads", "automation"]);
  assert.ok(!ids.includes("yt-ad") && !ids.includes("ads"));
  assert.deepEqual(stages.map(stage => stage.label).slice(0, 7), ["한눈에 보기", "공통", "롱폼 유튜브", "숏폼 · 릴스", "카드뉴스", "스레드", "콘텐츠 자동화"]);
  assert.deepEqual(stages.filter(stage => stage.pages.some(page => page.href === "/content/images")).map(stage => stage.id), ["yt-card"]);
  assert.deepEqual(stages.find(stage => stage.id === "yt-card").pages.map(page => page.label), ["내 카드뉴스", "이미지 광고", "정본 다듬기"]);
  assert.deepEqual(stages.find(stage => stage.id === "yt-short").pages.map(page => page.label), ["숏폼 필터", "정본 다듬기"]);
  // 한눈에 보기 (리키 화면 기획서 2026-12-23): its three views lead the menu, and exactly one of them is selected for every address.
  assert.deepEqual(stages[0].pages.map(page => page.label), ["채널 현황", "KPI", "작업·컨펌"]);
  for (const [query, label] of [["", "채널 현황"], ["space=classroom", "채널 현황"], ["view=kpi&ch=brandy", "KPI"], ["view=now", "작업·컨펌"], ["view=board", "작업·컨펌"]])
    assert.deepEqual(stages[0].pages.filter(page => youtubeV1EntrySelected(page.href, "/content/overview", new URLSearchParams(query))).map(page => page.label), [label]);
  assert.deepEqual(stages[1].pages.map(page => page.label), ["제작 정본 현황", "주제 찾기", "영상 찾기", "아카이브", "스케줄", "콘텐츠 성과", "채널/링크 관리", "채널 스타일 보드", "클립 창고", "음악 창고"]);
  const threads = stages.find(stage => stage.id === "threads");
  assert.equal(threads.pages[0].label, "스레드 글감 모으기", "레퍼런스 수집 says what it collects");
  assert.equal(threads.pages[0].href, "/automation/references");
  // The old card and shorts URLs redirect to their current screens and are absent from the v1 sidebar.
  const before = NAV_STAGES.filter(stage => stage.id === "automation").flatMap(stage => stage.pages.map(page => page.href)).filter(href => !["/automation/cardnews", "/automation/shorts"].includes(href)).sort();
  const after = stages.filter(stage => ["threads", "automation"].includes(stage.id)).flatMap(stage => stage.pages.map(page => page.href))
    .filter(href => href !== "/content/threads-canon").sort();
  assert.deepEqual(after, before);
  assert.equal(threads.pages.at(-1).href, "/content/threads-canon", "스레드 정본 다듬기 closes the 스레드 menu");
  assert.deepEqual(stages.find(stage => stage.id === "yt-longform").pages.map(page => page.href), ["/content/projects?platform=longform", "/content/script-canon", "/content/column-canon"], "원고 · 칼럼 정본 다듬기 sit under the 롱폼 list");
  for (const stage of stages.slice(1, 5)) for (const page of stage.pages) assert.ok(!page.href.includes("?") || page.href.startsWith("/content/projects?"), page.href);
  const p = query => new URLSearchParams(query);
  assert.equal(youtubeV1StageId(stages, "/content/images", p("view=tests"), "ads"), "yt-card");
  assert.equal(youtubeV1StageId(stages, "/content/projects", p("platform=short"), "content"), "yt-short");
  assert.equal(youtubeV1StageId(stages, "/content/projects", p("view=discover&platform=short"), "content"), "content");
  assert.equal(youtubeV1StageId(stages, "/automation/threads", p(""), "automation"), "threads");
  assert.equal(youtubeV1StageId(stages, "/automation/requests", p(""), "automation"), "automation");
  assert.equal(youtubeV1StageId(stages, "/content/plan", p("id=x"), "content"), "content");
  // 정본 다듬기 opens its own group (the breadcrumb said 공통 and the group stayed folded).
  assert.equal(youtubeV1StageId(stages, "/content/column-canon", p(""), "content"), "yt-longform");
  assert.equal(youtubeV1StageId(stages, "/content/script-canon", p(""), "content"), "yt-longform");
  assert.equal(youtubeV1StageId(stages, "/content/short-canon", p(""), "content"), "yt-short");
  assert.equal(youtubeV1StageId(stages, "/content/card-canon", p(""), "content"), "yt-card");
  assert.equal(youtubeV1StageId(stages, "/content/threads-canon", p(""), "content"), "threads");
  assert.equal(youtubeV1StageId(stages, "/content/projects", p(""), "content"), "content", "내 영상 without a platform stays under 공통");
  assert.equal(youtubeV1StageId(stages, "/content/automation", p(""), "automation", "/automation/topics"), "threads", "an old alias address opens the group of the page it shows");
  assert.ok(youtubeV1EntrySelected("/content/projects?platform=short", "/content/projects", p("platform=short")));
  assert.ok(!youtubeV1EntrySelected("/content/projects?platform=short", "/content/projects", p("platform=card")));
  assert.ok(youtubeV1EntrySelected("/content/projects?view=discover", "/content/projects", p("view=discover&platform=threads")));
});
