import { test, expect } from "@playwright/test";

for (const width of [1366,390]) test("inspect missing deployment notice and linked log at " + width, async ({page}, testInfo) => {
  await page.setViewportSize({width,height:860});
  await page.clock.setFixedTime(new Date("2026-12-14T04:00:00Z"));
  await page.goto("/knowledge/development?tab=history&project=preview-os-project");
  const add = async (isLog: boolean) => {
    await page.getByRole("button",{name:isLog?"개발 기록":"배포 기록",exact:true}).click();
    const dialog = page.getByRole("dialog");
    const field = (name:string) => dialog.locator('[name="'+name+'"]');
    await field("title").fill("공지 확인용 가상 배포");
    await field("description").fill("시험");
    await field("environment").selectOption("production");
    if (isLog) {
      await field("status").selectOption("completed");
      await field("plainSummary").fill("가상 기록입니다.");
    }
    await field("commitSha").fill("abcdabc123");
    await field("checks").fill("가상 검수");
    await field("resultUrl").fill("https://example.com");
    await dialog.getByRole("button",{name:"저장",exact:true}).click();
    await expect(dialog).toHaveCount(0);
  };
  await add(false);
  const status = page.locator("details").filter({has:page.locator("summary").filter({hasText:"텔레그램 공지"})}).last();
  await expect(status.locator("summary")).toContainText("확인 중 1건");
  await page.clock.setFixedTime(new Date("2026-12-14T04:06:00Z"));
  await status.locator("summary").click();
  await status.getByRole("button",{name:"다시 확인"}).click();
  await expect(status.getByText("완료 로그 없음",{exact:true})).toBeVisible();
  expect(await status.evaluate(element=>element.scrollWidth<=element.clientWidth+1)).toBe(true);
  await status.screenshot({path:testInfo.outputPath("missing.png")});
  await add(true);
  await page.clock.setFixedTime(new Date("2026-12-14T04:12:00Z"));
  await status.getByRole("button",{name:"다시 확인"}).click();
  await expect(status.getByText("도착 미확인",{exact:true})).toBeVisible();
  await expect(status.getByText("완료 로그 없음",{exact:true})).toHaveCount(0);
});
