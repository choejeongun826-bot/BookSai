import { expect, test } from "@playwright/test";

test("마이페이지에서 설치를 취소한 뒤 새 설치 요청과 설치 완료를 처리한다", async ({ page }) => {
  await page.addInitScript(() => {
    window.addEventListener("beforeinstallprompt", event => {
      if (event.isTrusted) event.stopImmediatePropagation();
    }, true);
  });
  await page.goto("/me");
  const install = page.getByRole("region", { name: "책사이 앱 설치" });
  await expect(install).toBeVisible();
  await page.getByRole("link", { name: "책사이", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);

  for (const outcome of ["dismissed", "accepted"] as const) {
    await page.evaluate(choice => {
      const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
        prompt: async () => { document.body.dataset.installPromptInvoked = choice; },
        userChoice: Promise.resolve({ outcome: choice }),
      });
      window.dispatchEvent(event);
    }, outcome);
    if (outcome === "dismissed") {
      // Eligibility can arrive on the home page before the user visits their account.
      await page.getByRole("link", { name: "마이페이지", exact: true }).click();
    }
    await install.getByRole("button", { name: "앱 설치하기" }).click();
    await expect(page.locator("body")).toHaveAttribute("data-install-prompt-invoked", outcome);
    await expect(install.getByRole("status")).toHaveText(outcome === "accepted" ? "기기에 설치를 요청했습니다." : "설치 창을 닫았습니다.");
    await expect(install.getByRole("button")).toHaveCount(0);
  }
  await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
  await expect(install.getByRole("status")).toHaveText("이 기기에 책사이가 설치되어 있습니다.");
});

test("아이폰에서 수동 설치 경로를 보여주고 앱으로 열었을 때 설치 상태를 표시한다", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "userAgent", { get: () => "iPhone" });
    // Emulate Safari, which uses the Share menu and does not raise install prompts.
    window.addEventListener("beforeinstallprompt", event => event.stopImmediatePropagation(), true);
  });
  await page.goto("/me");
  const install = page.getByRole("region", { name: "책사이 앱 설치" });
  await expect(install.getByText(/Safari에서 공유 메뉴/)).toBeVisible();
  await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
  await page.reload();
  await expect(install.getByRole("status")).toHaveText("이 기기에 책사이가 설치되어 있습니다.");
  await expect(install.getByRole("button")).toHaveCount(0);
});
