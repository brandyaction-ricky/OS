import { expect, test } from "@playwright/test";
import { NAV_STAGES, ACCOUNT_PAGE } from "../../lib/navigation";
import { RETIRED_ROUTES } from "../../lib/final-routes";
import { expectNoHorizontalOverflow } from "./horizontal-overflow";
const pages = [...NAV_STAGES.filter(stage => !stage.requiresHr).flatMap(stage => stage.pages), ACCOUNT_PAGE];
const mobile = new Set(["/home", "/content/publishing", "/content/comments", "/content/performance", "/settings/account"]);
test("all current non-HR routes and eleven finance routes select their menu or explain retirement", async ({ page }) => {
  test.setTimeout(180000);
  const retained = NAV_STAGES.filter(stage => !stage.requiresHr).flatMap(stage => stage.pages).filter(
    entry => entry.href !== "/content/comments" && !entry.href.includes("?") && !entry.href.startsWith("/automation/"),
  );
  const merged = [
    { href: "/home/decisions", label: "회의·결정", nav: "/organization/meetings" },
    { href: "/organization/leave", label: "일정·휴가", nav: "/organization/schedule" },
    { href: "/settings/monitoring", label: "작동 상태", nav: "/settings/connections" },
    { href: "/settings/channels", label: "작동 상태", nav: "/settings/connections" },
  ];
  const financeRoutes = retained.filter(entry => entry.href.startsWith("/finance/"));
  expect(financeRoutes).toHaveLength(11);
  expect(retained.filter(entry=>entry.href.startsWith("/knowledge/")&&!entry.href.startsWith("/knowledge/development"))).toHaveLength(5);
  for (const entry of [...retained.map(entry => ({ ...entry, nav: entry.href })), ...merged]) {
    await page.goto(entry.href);
    await expect(page.getByRole("heading", { level: 1 }).first()).toHaveText(entry.href === "/home" ? /확인할 일 \d+건/ : entry.href === "/knowledge" ? "회사 문서" : entry.label);
    await expect(page.locator(`.page-link[href="${entry.nav}"]`)).toHaveAttribute("aria-current", "page");
  }
  for (const [href, label] of Object.entries(RETIRED_ROUTES)) {
    await page.goto(href);
    await expect(page).toHaveURL(url => url.pathname === "/home" && url.searchParams.get("moved") === label);
  }
});
for (const theme of ["light", "dark"]) for (const width of [1440, 390]) {
  test(`final screens ${width}px ${theme}`, async ({ page }, testInfo) => {
    test.setTimeout(180000);
    await page.setViewportSize({ width, height: 960 });
    await page.addInitScript(theme => {
      localStorage.setItem("brandy-os-theme", theme);
      localStorage.setItem("brandy-os-menu-guide-final", "seen");
    }, theme);
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    for (const [index, entry] of pages.entries()) {
      if (width === 390 && !mobile.has(entry.href)) continue;
      await page.goto(entry.href);
      await expect(page.getByRole("heading", { level: 1 }).first()).toHaveText(entry.href === "/home" ? /확인할 일 \d+건/ : entry.href === "/knowledge" ? "회사 문서" : entry.label);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(page.locator(".profile-trigger")).toBeAttached();
      // Only the numbered video steps carry the video selector; 이미지 광고 is not tied to a video.
      if (entry.href.startsWith("/content/") && entry.processNumber) await expect(page.getByLabel("작업 중인 영상 선택")).toBeEnabled();
      await expectNoHorizontalOverflow(page, entry.href, 1);
      await page.screenshot({ path: testInfo.outputPath(`${String(index).padStart(2,"0")}-${theme}-${width}.png`), fullPage: true, mask: [page.locator(".profile-trigger")] });
    }
    expect(errors).toEqual([]);
  });
}
test("mock metrics preserve missing snapshots and show measured sample bounds", async ({ page }) => {
  await page.goto("/content/performance?tab=days");
  const panel = page.getByRole("region", { name: "게시 후 경과일 비교" });
  await panel.getByRole("button", { name: "연습용 성과 불러오기" }).click();
  await expect(panel.getByText("연습용 수치 · 실제 플랫폼 조회 없음", { exact: true })).toBeVisible();
  await expect(panel.getByRole("button", { name: "인스타" })).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "Threads" })).toHaveCount(0);
  await expect(panel.getByRole("table", {name:"선택 경과일 측정 기록"}).getByRole("row")).toHaveCount(13);
  await panel.getByRole("button", { name: "게시 후 1일", exact: true }).click();
  await expect(panel.getByRole("table", {name:"선택 경과일 측정 기록"}).getByRole("row")).toHaveCount(1);
  await expect(panel.getByText("선택 범위의 측정값이 없습니다. 미측정은 0이 아닙니다.", { exact: true })).toBeVisible();
});
test("mock comment handling protects private channels and requires human confirmation", async ({ page }) => {
  await page.goto("/content/comments");
  await page.getByRole("button", { name: "연습용 댓글 불러오기" }).click();
  const privateRow = page.locator(".comment-row").filter({ hasText: "비공유 · 보기 전용" });
  await privateRow.getByRole("button", { name: "답글 · 처리" }).click();
  const composer = page.locator(".comment-composer");
  await expect(composer.getByRole("button", { name: "연습용 답글 보내기" })).toBeDisabled();
  await composer.getByRole("button", { name: "닫기", exact: true }).click();
  await page.locator(".comment-row").filter({ hasText: "내 채널" }).first().getByRole("button", { name: "답글 · 처리" }).click();
  await composer.getByLabel("답글 내용").fill("모의 검수 답변입니다.");
  await expect(composer.getByRole("button", { name: "연습용 답글 보내기" })).toBeDisabled();
  await composer.getByRole("checkbox").check();
  await composer.getByRole("button", { name: "연습용 답글 보내기" }).click();
  await expect(page.getByText("연습용 처리 완료 · 외부 전송 없음", { exact: true })).toBeVisible();
  await page.getByRole("navigation",{name:"댓글 보기"}).getByRole("button", { name: /^답함/ }).click();
  await expect(page.locator(".comment-row")).toHaveCount(1);
});
