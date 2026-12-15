import { expect, test } from "@playwright/test";

test.beforeEach(() => {
  test.skip(process.env.YOUTUBE_V1_ENABLED !== "true", "주제 찾기 requires the YouTube process v1 flag.");
});

// 주제 찾기 한 곳 (owner 2026-10-28): pick the platform first; each shows its own references and 반응도 기준 in the same place.
// 광고 영상 경로 통일 (수정 요청 2026-12-15): no 광고 tab — an ad starts as a 숏폼 whose 쓰임 is set to 광고 on the plan screen.
test("주제 찾기 switches platforms and starts a 숏폼, which the plan screen can turn into a 광고", async ({ page }) => {
  const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
  await page.goto("/content/projects?view=discover");
  const tabs = page.getByRole("tablist", { name: "무엇을 만드나요" });
  await expect(tabs.getByRole("tab")).toHaveText([/롱폼/, /숏폼 · 릴스/, /스레드/, /카드뉴스/]);
  await expect(page.locator(".yp-pf-bar")).toContainText("채널 평소 조회수의 2배");
  await tabs.getByRole("tab", { name: /스레드/ }).click();
  await expect(page.locator(".yp-pf-bar")).toContainText("조회 10만 이상");
  // The old 광고 address lands on 숏폼.
  await page.goto("/content/projects?view=discover&platform=ad");
  await expect(page).toHaveURL(/platform=short/);
  await expect(tabs.getByRole("tab", { name: /숏폼 · 릴스/ })).toHaveAttribute("aria-selected", "true");
  await page.goto("/content/projects?view=discover&platform=short");
  await page.getByLabel("초안 키워드").fill("[시험] 일이 안 맞는 신호");
  await page.getByLabel("관련 링크").fill("https://www.tiktok.com/@demo/video/1");
  await page.getByRole("button", { name: /참고 자료 찾으러 가기/ }).click();
  await expect(page).toHaveURL(/view=topic/);
  await expect(page.getByRole("radiogroup", { name: "숏폼 쓰임" }).getByRole("radio", { name: /숏폼 · 릴스/ })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText("틱톡 · https://www.tiktok.com/@demo/video/1")).toBeVisible();
  const use = page.getByRole("radiogroup", { name: "숏폼 쓰임" });
  await use.getByRole("radio", { name: /광고/ }).click();
  await expect(use.getByRole("radio", { name: /광고/ })).toHaveAttribute("aria-checked", "true");
  // 카드뉴스 (설계서 2026-10-30): a topic of its own goes straight to 카드 만들기 with the topic already confirmed.
  await page.goto("/content/projects?view=discover&platform=card");
  await page.getByLabel("한 줄 주제").fill("[시험] 월요일마다 무거운 사람의 공통점");
  await page.getByText("독자와 참고 자료 추가", { exact: true }).click();
  await page.getByLabel("누구에게").fill("3~7년 차 직장인");
  await page.getByRole("button", { name: /카드 만들러 가기/ }).click();
  await expect(page).toHaveURL(/view=draft/);
  await expect(page.getByRole("heading", { name: "카드 만들기" })).toBeVisible();
  await page.getByText("여러 포맷의 초안 비교 · 직접 쓰기", { exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "정리형" })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/content/projects?view=discover&platform=short");
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: "local-artifacts/topic-hub-mobile.png", fullPage: true });
  expect(errors).toEqual([]);
});
