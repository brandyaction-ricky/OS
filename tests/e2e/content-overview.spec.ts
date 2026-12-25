import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  test.skip(process.env.YOUTUBE_V1_ENABLED !== "true", "Requires the isolated YouTube-process demo.");
  await page.addInitScript(() => localStorage.setItem("brandy-os-menu-guide-final", "seen"));
});

test("채널별 발행표에서 본편·쇼츠, 미달과 미확인을 구분하고 작업·이력을 찾는다", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-15T01:00:00Z"));
  await page.goto("/content/overview?space=classroom");
  const info = page.getByRole("region", { name: "콘텐츠 상세" });
  const matrix = page.getByRole("region", { name: "채널별 발행표" });
  await expect(matrix).toContainText("2 / 4 달성");
  await expect(matrix.getByRole("button", { name: /기초언어교실 · 12\/14 · 목표 미달/ })).toBeVisible();
  await matrix.getByRole("button", { name: /생활경제교실 · 12\/15/ }).click();
  await expect(info).toContainText("본편 1/1 · 쇼츠 0/1");
  await expect(info).toContainText("금리가 바뀌면");
  await info.getByRole("button", { name: /7일 게시/ }).click();
  await expect(info).toContainText("마트 가격표");
  await matrix.getByRole("button", { name: /기초경제교실 · 12\/15 · 미확인/ }).click();
  await expect(info).toContainText("공개 여부를 확인하지 못했어요");
  await page.getByRole("link", { name: "본 채널로" }).click();
  await page.getByRole("group", { name: "플랫폼 필터" }).getByRole("button", { name: /Threads/ }).click();
  await expect(matrix).not.toContainText("생활경제교실");
  await info.getByRole("button", { name: /진행·확인/ }).click();
  await expect(info).toContainText("초안 작성 중 · Claude");
  await info.getByLabel("콘텐츠 검색").fill("없는 제목");
  await expect(info).toContainText("검색 결과가 없어요");
  await info.getByRole("button", { name: "해제" }).click();
  await expect(info).toContainText("브랜드를 기억하게");
  await matrix.getByRole("button", { name: "이전 7일" }).click();
  await expect(matrix).toContainText("12/2 – 12/8");
  await matrix.getByRole("button", { name: "오늘", exact: true }).click();
  await expect(matrix).toContainText("12/9 – 12/15");
});

test("휴대폰에서 날짜를 고르면 상세로 이동하고 제작 중인 작업을 확인한다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date("2026-12-15T01:00:00Z"));
  await page.goto("/content/overview?space=classroom");
  await page.getByRole("button", { name: /생활언어교실 · 12\/15/ }).click();
  const info = page.getByRole("region", { name: "콘텐츠 상세" });
  await expect(info).toBeFocused();
  await expect(info).toContainText("본편 2/2 · 쇼츠 2/2");
  await expect(info.locator(".yp-pulse-piece")).toHaveCount(4);
  await page.getByRole("button", { name: /^제작 중/ }).click();
  await expect(info).toContainText("AI 작업");
  await expect(info.locator('[data-state="published"]')).toHaveCount(0);
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390);
});

test("채널 상세에서 발행 목표와 진행 작업을 함께 보고 날짜, 형식, 작업 상태를 좁힌다", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-15T01:00:00Z"));
  await page.goto("/content/overview?space=classroom");
  const open = page.getByRole("button", { name: "유튜브 생활경제교실 채널 상세" });
  await open.click();
  await expect(page).toHaveURL(/#channel=.*date=2026-12-15/);
  const detail = page.getByRole("region", { name: "채널 상세", exact: true });
  const records = detail.getByRole("region", { name: "채널 발행 기록" });
  const work = detail.getByRole("region", { name: "채널 진행 작업" });
  await expect(detail.getByRole("heading", { name: /생활경제교실/ })).toBeVisible();
  await expect(detail).toContainText("쇼츠 1편 남음");
  await expect(records).toContainText("금리가 바뀌면");
  await expect(work).toContainText("GPT");
  await expect(work).toContainText("Claude");
  await work.getByRole("button", { name: /확인 필요/ }).click();
  await expect(work).toContainText("대본 검토 대기");
  await expect(work).not.toContainText("금리와 대출");
  await work.getByRole("button", { name: /예약·예정/ }).click();
  await expect(work).toContainText("공개 예약");
  await detail.getByRole("button", { name: /12\/14 · 루틴 달성/ }).click();
  await expect(records.locator(".yp-pulse-piece")).toHaveCount(2);
  await expect(records).toContainText("마트 가격표");
  await records.getByLabel("콘텐츠 형식").selectOption({label:"쇼츠"});
  await expect(records.locator(".yp-pulse-piece")).toHaveCount(1);
  await records.getByRole("button", {name: /불러온 기록/}).click();
  await records.getByLabel("채널 내 제목 검색").fill("일치하지 않음");
  await records.getByRole("button", { name: "검색 조건 해제" }).click();
  await records.getByRole("button", { name: /더 보기/ }).click();
  await expect(records.locator(".yp-pulse-piece")).toHaveCount(24);
  await detail.getByLabel("채널 변경").selectOption({ label:"기초경제교실" });
  await expect(detail).toContainText("공개 미확인");
  await expect(detail).toContainText("7일간 게시 미확인");
  await expect(records).not.toContainText("게시 기록이 없어요");
  await expect(detail).not.toContainText("목표 미달");
  await expect(detail.getByLabel("채널 변경").locator("option")).toHaveCount(4);
  await expect(detail.getByLabel("채널 변경")).not.toContainText("@sample.studio");
  await expect(detail).not.toContainText("쇼츠 1편 남음");
  await page.goBack();
  await expect(open).toBeFocused();
  await expect(page).not.toHaveURL(/#channel=/);
  await page.goForward();
  await expect(page.getByRole("heading", { name: /기초경제교실/ })).toBeVisible();
});

test("모바일에서 빠른 확인과 상세를 구분하고 전체 현황의 필터, 선택일, 스크롤, 초점을 복원한다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date("2026-12-15T01:00:00Z"));
  await page.goto("/content/overview?space=classroom");

  const chosen = page.getByRole("button", { name: /생활경제교실 · 12\/14/ });
  await chosen.click();
  const quick = page.getByRole("region", { name: "콘텐츠 상세" });
  await expect(quick).toContainText("마트 가격표");
  const open = quick.getByRole("button", {name:"채널 상세", exact:true});
  await open.scrollIntoViewIfNeeded();
  const before = await open.evaluate(el => el.getBoundingClientRect().top);
  await open.click();
  await expect(page).toHaveURL(/date=2026-12-14/);
  await expect(page.getByRole("region",{name:"선택일 발행 요약"})).toContainText("루틴 달성");
  await page.getByRole("button", { name: /^진행 작업/ }).click();
  await expect(page.getByRole("region", { name: "채널 진행 작업" })).toContainText("대본 검토 대기");
  await page.getByRole("button", { name: "서브 채널로" }).click();
  await expect(open).toBeFocused();
  await expect(page).toHaveURL(/space=classroom/);
  await expect(chosen).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => Math.abs(before - await open.evaluate(el => el.getBoundingClientRect().top))).toBeLessThan(3);
  await quick.getByRole("button",{name:"발행표로 돌아가기"}).click();
  await expect(page.getByRole("region",{name:"채널별 발행표"})).toBeFocused();
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390);
});

test("공유 주소로 상세를 열고 새로고침해도 같은 채널이 유지되며 권한 밖 채널은 노출되지 않는다", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-15T01:00:00Z"));
  await page.goto("/content/overview#channel=youtube%3A" + encodeURIComponent("생활경제교실") + "&date=2026-12-15");
  const view = page.getByRole("region", {name:"채널 상세", exact:true});
  await expect(view).toContainText("쇼츠 1편 남음");
  await view.getByRole("button", { name: "다음 7일" }).click();
  await view.getByRole("button", { name: /12\/16 · 예정/ }).click();
  await expect(view.getByRole("region", {name:"채널 발행 기록"})).toContainText("단리와 복리");
  await page.reload();
  await expect(view).toContainText("12/16 (수)");
  await view.getByRole("button", { name: "서브 채널로" }).click();
  await expect(page.locator(".yp-pulse-grid")).toBeVisible();
  await expect(page).toHaveURL(/space=classroom/);
  await page.goto("/content/overview#channel=youtube:missing&date=bad");
  await expect(view).toContainText("이 채널을 표시할 수 없어요");
  await expect(view).not.toContainText("생활경제교실");
  await view.getByRole("button", { name: "전체 현황으로" }).click();
  await expect(page.locator(".yp-pulse-grid")).toBeVisible();
});

test("모바일 어두운 테마에서 이전 영상과 진행 작업이 있는 채널을 열면 맥락이 유지된다", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.clock.setFixedTime(new Date("2026-12-15T01:00:00Z"));
  await page.addInitScript(() => localStorage.setItem("brandy-os-theme", "dark"));
  await page.goto("/content/overview?space=classroom");
  const quick = page.getByRole("region", { name: "콘텐츠 상세" });
  const detail = page.getByRole("region", {name:"채널 상세", exact:true});
  await quick.getByRole("button", { name: /7일 게시/ }).click();
  await quick.getByLabel("콘텐츠 검색").fill("마트 가격표");
  await quick.getByRole("button", { name: "생활경제교실 상세 보기" }).first().click();
  await expect(page).toHaveURL(/date=2026-12-14/);
  await expect(detail.getByRole("region", {name:"채널 발행 기록"})).toContainText("마트 가격표");
  await page.goBack();
  await expect(quick.getByLabel("콘텐츠 검색")).toHaveValue("마트 가격표");
  await page.getByRole("button",{name:/^제작 중/}).click();
  await quick.getByRole("button", { name: "생활경제교실 상세 보기" }).click();
  await expect(detail.getByRole("region", {name:"채널 진행 작업"})).toBeVisible();
  await expect(detail).toContainText("GPT");
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(360);
});

// 한눈에 보기 (리키 관제실 시안 v0.1 P1, owner decision 2026-10-31).
test("한눈에 보기 groups open work, confirms from the panel and switches to the board", async ({ page }) => {
  await page.goto("/content/overview?view=list");
  const pane = page.getByRole("complementary", { name: "내 승인 필요" });
  await expect(pane.getByRole("heading", { name: "내 승인 필요 1" })).toBeVisible();
  await expect(page.getByRole("region", { name: "AI 일하는 중" })).toContainText("분째");
  const blocked = page.getByRole("region", { name: "막힘" });
  await expect(blocked).toContainText("다시 확인 필요");
  await expect(blocked).not.toContainText("참고 영상 주소를 열지 못했어요");
  await blocked.getByRole("button").first().click();
  await page.getByText("오류 상세", { exact: true }).click();
  await expect(page.getByRole("complementary", { name: "고른 일" })).toContainText("참고 영상 주소를 열지 못했어요");
  await page.getByRole("button", { name: "상세 닫기" }).click();
  await expect(page.getByRole("link", { name: "채널 현황", exact: true })).toBeVisible();
  // The state cards are 주제 찾기's platform cards; one narrows the list to its group.
  await page.getByRole("button", { name: /^사람 작업 중/ }).click();
  await expect(page.getByRole("region", { name: "AI 일하는 중" })).toHaveCount(0);
  await page.getByRole("button", { name: "전체 보기" }).click();

  await pane.getByRole("button", { name: "컨펌", exact: true }).click();
  await expect(pane.getByRole("heading", { name: "내 승인 필요 0" })).toBeVisible();
  await expect(pane).toContainText("주제 컨펌 → 컨펌");
  await expect(pane.getByRole("button", { name: "채택" })).toHaveCount(0);
  // The menu counts what waits for me: the confirmed video now asks for its next step, so only the two decided things move it.
  const todo = page.locator('a[href="/content/overview?view=now"] .nav-entry-badge');
  await expect(todo).toHaveText(/^할 일 \d+$/);
  await page.getByRole("button", { name: /^AI 결과 도착 1/ }).click();
  const results = page.getByRole("complementary", { name: "AI 결과 도착" });
  await expect(results).toContainText("[예시] 초안 한 편 완성 · 고칠 곳 2군데만 보면 돼요");
  await expect(results).toContainText("정본 점검");
  await expect(results.getByRole("link", { name: /화면에서 고치거나 다시 맡기기/ })).toHaveAttribute("href", /project=/);
  await results.getByRole("button", { name: "채택", exact: true }).click();
  await expect(results.getByRole("heading", { name: "AI 결과 도착 0" })).toBeVisible();
  await expect(results).toContainText("새로 도착한 AI 결과가 없습니다.");
  await page.getByRole("button", { name: "전체 보기" }).click();

  await page.getByRole("button", { name: "보드" }).click();
  await expect(page).toHaveURL(/view=board/);
  await page.getByRole("region", { name: "AI 일하는 중" }).getByRole("button").first().click();
  const detail = page.getByRole("complementary", { name: "고른 일" });
  await expect(detail).toContainText("AI가 가져감");
  await expect(detail.getByRole("link", { name: "화면 열기 →" })).toHaveAttribute("href", /\/content\/make\?project=/);
});

// 시안 P3: 지도 (never the default), a branch per channel, 채널 확대 with 어제 · 오늘 · 다음, and 지켜보기.
test("marking a project as a test hides it in decisions and schedules until each view includes tests", async ({ page }) => {
  await page.goto("/content/projects?platform=card");
  const title = "[예시] 월요일마다 무거운 사람의 공통점";
  const card = page.locator(".yp-mv").filter({ hasText: title });
  await card.getByRole("button", { name: /더 보기$/ }).click();
  await card.getByRole("button", { name: /^시험으로 표시/ }).click();
  await expect(card).toHaveCount(0);
  await page.getByRole("checkbox", { name: "시험·복사본 포함" }).check();
  await card.getByRole("button", { name: /더 보기$/ }).click();
  await expect(card.getByRole("button", { name: "시험 표시 풀기" })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  const work = page.locator('a[href="/content/overview?view=now"]').first();
  if (!await work.isVisible()) await page.getByRole("button", { name: /^한눈에 보기/ }).first().click();
  await work.click();
  await page.getByRole("button", { name: "목록" }).click();
  const decisions = page.locator(".yp-ov-list");
  await expect(decisions).toBeVisible();
  await expect(decisions).not.toContainText(title);
  await page.getByRole("checkbox", { name: "시험 포함" }).check();
  await expect(decisions).toContainText(title);
  await page.getByRole("button", { name: /^공통/ }).first().click();
  await page.getByRole("link", { name: "스케줄", exact: true }).first().click();
  const undated = page.getByRole("complementary", { name: "날짜 없는 콘텐츠" });
  await expect(undated).toBeVisible();
  await expect(undated).not.toContainText(title);
  await page.getByRole("checkbox", { name: "시험 포함" }).check();
  await expect(undated).toContainText(title);
});

test("지도 shows a branch per channel, zooms into one and watches for changes", async ({ page }) => {
  await page.goto("/content/overview");
  await page.getByRole("button", { name: /^작업·컨펌/ }).click();
  await expect(page).toHaveURL(/view=now/);
  await page.getByRole("button", { name: "지도" }).click();
  await expect(page).toHaveURL(/view=map/);
  for (const name of ["롱폼", "숏폼 · 릴스", "광고", "카드뉴스", "스레드"]) await expect(page.getByRole("region", { name, exact: true })).toBeVisible();
  await page.locator(".yp-map-ch", { hasText: "롱폼" }).click();
  await expect(page).toHaveURL(/ch=longform/);
  await expect(page.locator(".yp-map-branch")).toHaveCount(1);
  const zoom = page.locator(".yp-ov-pane");
  await expect(zoom).toContainText("어제 · 오늘 · 다음");
  await expect(zoom).toContainText("AI가 가져감");
  await page.locator(".yp-map-leaf[data-s=ai]").first().click();
  await expect(page.getByRole("complementary", { name: "고른 일" })).toContainText("AI가 가져감");
  await page.getByRole("button", { name: "지켜보기" }).click();
  await expect(page.getByRole("status").filter({ hasText: "지켜보는 중" })).toContainText("마지막 갱신");
  await page.getByRole("button", { name: "목록" }).click();
  await expect(page).toHaveURL(/view=list/);
  await expect(page).not.toHaveURL(/ch=/);
});

test("새 일 시작하기 opens the right first step for each platform", async ({ page }) => {
  await page.goto("/content/overview?view=list");
  await page.getByLabel("새로 만들 것").fill("월요일이 무거운 이유");
  await page.getByLabel("어디에").selectOption("short");
  await page.getByRole("button", { name: "시작하기" }).click();
  await expect(page).toHaveURL(/view=discover&platform=short&q=/);
  await expect(page.getByLabel(/초안 키워드/)).toHaveValue("월요일이 무거운 이유");
});

test("the old step addresses open the v1 screens that replaced them", async ({ page }) => {
  await page.goto("/content/scripts");
  await expect(page).toHaveURL(/\/content\/projects$/);
  await page.goto("/content/topics");
  await expect(page).toHaveURL(/\/content\/projects\?view=discover/);
});

test("메인 합계·검색·상세와 서브 채널 네 곳이 분리되고 작업 화면과 새로고침에도 유지된다", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-15T01:00:00Z"));
  await page.goto("/content/overview");
  const table = page.getByRole("region", { name: "채널별 발행표" });
  const total = page.locator('.yp-pulse-metrics [data-kind="published"] strong');
  await expect(total).toHaveText("3");
  await expect(table).not.toContainText("교실");
  await expect(table.locator(".yp-pulse-routine")).toHaveCount(0);
  await page.getByLabel("콘텐츠 검색").fill("마트 가격표");
  await expect(page.getByText("검색 결과가 없어요")).toBeVisible();
  await table.locator(".yp-pulse-name").first().click();
  await expect(page.getByLabel("채널 변경")).not.toContainText("교실");
  await page.getByRole("button", { name: "전체 현황으로" }).click();
  await page.getByRole("link", { name: "서브 채널", exact: true }).click();
  await expect(table.locator(".yp-pulse-name")).toHaveCount(4);
  await expect(total).toHaveText("7");
  await expect(page.getByLabel("콘텐츠 검색")).toHaveValue("");
  await expect(table).toContainText("2 / 4 달성");
  await page.getByRole("button", { name: /^작업·컨펌/ }).click();
  await expect(page).toHaveURL(/space=classroom.*view=now/);
  await expect(page.getByText("지금 내 차례인 일이 없어요")).toBeVisible();
  await page.getByRole("button", { name: "목록" }).click();
  await expect(page.locator(".yp-ov-list")).toBeVisible();
  await expect(page.locator(".yp-ov-row")).toHaveCount(0);
  await page.getByRole("button", { name: "채널 현황" }).click();
  await expect(table).toContainText("2 / 4 달성");
  await page.reload();
  await expect(total).toHaveText("7");
  await page.getByRole("link", { name: "본 채널로" }).click();
  await expect(total).toHaveText("3");
});

test("모바일에서 인스타그램 계정마다 게시와 예약이 분리되고 상세에서 돌아와도 필터가 남는다", async ({ page }) => {
  await page.setViewportSize({width:360, height:800});
  await page.clock.setFixedTime(new Date("2026-12-15T01:00:00Z"));
  await page.goto("/content/overview");
  const filter = page.getByRole("group", { name: "플랫폼 필터" }).getByRole("button", { name: "인스타그램" });
  await filter.click();
  const open = page.getByRole("button", { name: "인스타그램 @sample.life 채널 상세" });
  await open.click();
  const detail = page.getByRole("region", { name: "채널 상세", exact: true });
  await expect(detail).toContainText("선택이 어려울 때");
  await expect(detail).not.toContainText("오늘의 일에서");
  await detail.getByLabel("채널 변경").selectOption({ label: "@sample.team" });
  await detail.getByRole("button", { name: /^진행 작업/ }).click();
  await expect(detail).toContainText("오늘의 일에서");
  await expect(detail).not.toContainText("선택이 어려울 때");
  await detail.getByLabel("채널 변경").selectOption({ label: "@sample.studio" });
  await expect(detail).toContainText("초안 작성 중");
  await page.goBack();
  await expect(open).toBeFocused();
  await expect(filter).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(360);
});

test("내 승인과 도착한 결과는 각각 목록·보드·지도와 메뉴에서 별도로 집계한다", async ({ page }) => {
  await page.goto("/content/overview?view=list");
  // 한눈에 보기 counts 할 일; each platform's group keeps 승인 · 결과 apart.
  const menu = page.locator(".nav-section-trigger", { hasText: "롱폼 유튜브" });
  await expect(menu.locator(".nav-group-count.is-alert")).toHaveText("승인 1");
  await expect(menu.locator(".nav-group-count.is-result")).toHaveText("결과 1");
  for (const [queue, title] of [["decide", "내 승인 필요"], ["result", "AI 결과 도착"]]) {
    const tab = page.getByRole("button", { name: new RegExp("^" + title + " 1") });
    await tab.click();
    await expect(tab).toHaveAttribute("aria-pressed", "true");
    await expect(page).toHaveURL(new RegExp("queue=" + queue));
    await expect(page.getByRole("region", { name: "멈춘 일 정리" })).toHaveCount(0);
    const pane = page.getByRole("complementary", { name: title });
    await expect(pane.getByRole("article")).toHaveCount(1);
    await expect(pane).not.toContainText("오늘 내가 내린 결정");
    await expect(pane.getByRole("article")).toContainText(queue === "decide" ? "내게 온 컨펌" : "내가 요청한 결과");
    await expect(pane.getByRole("button", { name: "컨펌", exact: true })).toHaveCount(queue === "decide" ? 1 : 0);
    await expect(pane.getByRole("button", { name: "채택", exact: true })).toHaveCount(queue === "result" ? 1 : 0);
    await expect(page.locator(".yp-ov-row")).toHaveCount(1);
    await expect(page.locator(".yp-ov-row")).toHaveAttribute("data-s", queue);
    await page.getByRole("button", { name: "보드", exact: true }).click();
    await expect(page.locator(".yp-ov-card")).toHaveCount(1);
    await expect(page.locator(".yp-ov-card")).toHaveAttribute("data-s", queue);
    await page.getByRole("button", { name: "지도", exact: true }).click();
    await expect(page.locator(".yp-map-leaf")).toHaveCount(1);
    await expect(page.locator(".yp-map-root")).toContainText(title);
    await expect(page.locator(".yp-map-root")).toContainText("진행 중 1");
    await page.getByRole("button", { name: "목록", exact: true }).click();
  }
  await page.getByRole("button", { name: "전체 보기" }).click();
  await expect(page.getByRole("region", { name: "막힘" })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "내 승인 필요" })).toContainText("오늘 내가 내린 결정");
});

test("모바일에서 AI 결과를 채택해도 승인 요청이 그대로 남고 직접 링크가 유지된다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/content/overview?view=list&queue=result");
  const pane = page.getByRole("complementary", { name: "AI 결과 도착" });
  await expect(pane.getByRole("article")).toBeVisible();
  await page.reload();
  await expect(pane.getByRole("article")).toHaveCount(1);
  await expect(pane.getByRole("button", { name: "컨펌" })).toHaveCount(0);
  expect(await page.locator(".yp-ov").evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await pane.getByRole("button", { name: "채택", exact: true }).click();
  await expect(pane.getByRole("heading", { name: "AI 결과 도착 0" })).toBeVisible();
  await page.getByRole("button", { name: /^내 승인 필요 1/ }).click();
  await expect(page.locator(".yp-ov-row")).toHaveAttribute("data-s", "decide");
  await expect(page.getByRole("complementary", { name: "내 승인 필요" }).getByRole("button", { name: "컨펌", exact: true })).toBeVisible();
});

test("채널 상태를 직접 바꾸고 새로고침해도 작업 오류와 게시 기록은 남는다", async ({ page }) => {
  await page.goto("/content/overview");
  const matrix = page.getByRole("region", { name: "채널별 발행표" });
  const first = matrix.locator(".yp-pulse-row").filter({ has: page.locator(".yp-operation-issue") }).first();
  const select = first.getByRole("combobox");
  await expect(select).toHaveValue("active");
  const published = page.locator('[data-kind=published] strong');
  const before = await published.textContent();
  await select.selectOption("improving");
  await expect(select).toHaveValue("improving");
  await expect(page.getByRole("status").filter({hasText:"공정 개선 중"})).toBeVisible();
  await page.reload();
  await expect(select).toHaveValue("improving");
  await expect(published).toHaveText(before!);
  await expect(matrix.getByLabel("인스타그램 @sample.team 운영 상태")).toHaveValue("active");
  await first.getByRole("button", { name: /작업 오류/ }).click();
  const results = page.getByRole("region", { name: "콘텐츠 상세" });
  await expect(results.locator(".yp-pulse-piece")).toHaveCount(1);
  await expect(results.locator(".yp-pulse-piece")).toContainText("작업 오류");
  await first.locator(".yp-pulse-name").click();
  const detail = page.getByRole("region", { name: "채널 상세", exact: true });
  await expect(detail).toContainText("발행 누락 알림을 쉬고");
  await detail.getByRole("button", { name: /작업 오류/ }).click();
  await expect(detail.getByRole("region",{ name:"채널 진행 작업" }).locator(".yp-pulse-piece")).toHaveCount(1);
  await detail.getByLabel(/운영 상태/).selectOption("active");
  await page.goBack();
  await expect(select).toHaveValue("active");
});

test("공정 개선 기간은 목표 미달과 분모에서 빠지고 재개할 때 소급되지 않는다", async ({ page }) => {
  await page.setViewportSize({width:390, height:844});
  await page.goto("/content/overview?space=classroom");
  const table = page.getByRole("region", { name: "채널별 발행표" });
  const picker = table.getByLabel("유튜브 기초언어교실 운영 상태");
  await expect(table).toContainText("2 / 4 달성");
  const missed = table.getByRole("button", {name:/기초언어교실 .*목표 미달/});
  await expect(missed).toBeVisible();
  await picker.selectOption("improving");
  await expect(missed).toHaveCount(0);
  await expect(table).toContainText("1 / 3 달성");
  await expect(table.getByRole("button", {name:/기초경제교실 .*미확인/}).first()).toBeVisible();
  await table.getByRole("button", { name: "유튜브 기초언어교실 채널 상세" }).click();
  const detail = page.getByRole("region", {name:"채널 상세",exact:true});
  await expect(detail).not.toContainText("목표 미달");
  await expect(detail).toContainText("발행 누락 알림을 쉬고");
  await detail.getByLabel(/운영 상태/).selectOption("active");
  await page.goBack();
  await expect(missed).toHaveCount(0);
  await expect(table).toContainText("2 / 4 달성");
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390);
});

test("인스타 계정별 독립 상태와 실패 시 기존 상태 유지", async ({ page }) => {
  await page.goto("/content/overview");
  const one = page.getByLabel("인스타그램 @sample.life 운영 상태");
  const two = page.getByLabel("인스타그램 @sample.team 운영 상태");
  await one.selectOption("preparing");
  await two.selectOption("paused");
  await page.reload();
  await expect(one).toHaveValue("preparing");
  await expect(two).toHaveValue("paused");
  await page.evaluate(() => {
    const save = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key.startsWith("yp-demo-operation-v1:")) throw new Error("Demo write unavailable");
      return save.call(this, key, value);
    };
  });
  await one.selectOption("active");
  await expect(page.getByRole("alert").filter({ hasText: "저장하지 못했어요" })).toBeVisible();
  await expect(one).toHaveValue("preparing");
  await expect(two).toHaveValue("paused");
});

test("AI 결과 개인 보관을 취소·확정·복원해도 승인과 오류는 그대로다", async ({ page }) => {
  await page.goto("/content/overview?view=list&queue=result");
  const tools = page.getByRole("region", { name: "내 결과함 관리" });
  const toggle = tools.getByRole("switch", { name: "자동 정리" });
  const batch = tools.getByRole("button", { name: "현재 1건 보관" });
  const badge = page.locator(".nav-section-trigger", { hasText: "롱폼 유튜브" }).locator(".nav-group-count.is-result");
  await expect(toggle).not.toBeChecked();
  await batch.click();
  await tools.getByRole("button", { name: "취소" }).click();
  await expect(badge).toHaveText("결과 1");
  await batch.click();
  await tools.getByRole("button", { name: "나만 보관하기" }).click();
  await expect(badge).toHaveCount(0);
  await toggle.click();
  await expect(toggle).toBeChecked();
  await tools.getByRole("button", { name: "내 보관함 1" }).click();
  await expect(tools).toContainText("직접 보관");
  await tools.getByRole("button", { name: "복원" }).click();
  await expect(badge).toHaveText("결과 1");
  await page.getByRole("button", { name: "나만 보관", exact: true }).click();
  await expect(page.getByRole("button", { name: /^AI 결과 도착 0/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^내 승인 필요 1/ })).toBeVisible();
  const errors = page.getByRole("region", { name: "작업 오류" });
  await errors.getByRole("button", { name: /작업 오류/ }).click();
  await expect(errors.getByRole("link").first()).toBeVisible();
});

// KPI and 지금 할 일 (리키 화면 기획서 2026-12-23): judge a hypothesis and take it back; confirm where the work is listed and take that back.
test("KPI 판정과 지금 할 일 컨펌은 그 자리에서 끝나고 되돌릴 수 있다", async ({ page }) => {
  await page.goto("/content/overview?view=kpi");
  await expect(page.locator(".yp-kpi-card")).toHaveCount(4);
  await page.getByRole("button", { name: "판정하기" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /^맞음/ }).click();
  await dialog.getByRole("button", { name: "맞음으로 확정" }).click();
  await expect(page.getByRole("button", { name: "판정하기" })).toHaveCount(0);
  await page.getByRole("button", { name: "되돌리기" }).click();
  await expect(page.getByRole("button", { name: "판정하기" })).toHaveCount(1);
  await page.getByRole("button", { name: /^작업·컨펌/ }).click();
  const count = page.getByRole("heading", { name: /^지금 할 일/ }), before = await count.textContent();
  await page.getByRole("button", { name: "컨펌하기" }).click();
  await expect(page.getByRole("region", { name: "오늘 내가 끝낸 일" })).toContainText("주제 컨펌");
  await page.getByRole("region", { name: "오늘 내가 끝낸 일" }).getByRole("button", { name: "되돌리기" }).first().click();
  await expect(count).toHaveText(before!);
  await expect(page.getByRole("button", { name: "컨펌하기" })).toBeVisible();
});
