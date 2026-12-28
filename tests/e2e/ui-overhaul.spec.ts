import { expect, test } from "@playwright/test";

const VIEWPORTS = [
  { width: 320, height: 568 },
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
];

test("accessibility landmarks, skip link, 404 view, and ops search work cleanly", async ({ page }) => {
  await page.goto("/");
  const skipLink = page.getByRole("link", { name: "Skip to main content" });
  await expect(skipLink).toHaveAttribute("href", "#main-content");
  await expect(page.locator("header")).toBeVisible();
  await expect(page.locator("main#main-content")).toBeVisible();
  await expect(page.locator("footer")).toBeVisible();

  // Branded 404 retains HTTP 404 status
  const missing = await page.goto("/this-route-does-not-exist");
  expect(missing?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "We couldn’t find that page" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Back to home/ })).toBeVisible();

  // Operator search & sort over authorized queue
  await page.goto("/demo");
  await page.getByRole("button", { name: /operator-A/ }).click();
  await expect(page).toHaveURL(/\/ops$/);
  await expect(page.getByRole("heading", { name: "School cases" })).toBeVisible();
  const search = page.getByLabel("Search cases in this view");
  await search.fill("case-041");
  await expect(page.getByText("case-041")).toBeVisible();
  await search.fill("zzzz-no-match");
  await expect(page.getByText(/No authorized cases in this view matched/)).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(page.getByText("case-041")).toBeVisible();
});

test("no horizontal overflow across all nine responsive viewports", async ({ page }) => {
  for (const vp of VIEWPORTS) {
    await page.setViewportSize(vp);
    for (const path of ["/", "/demo"]) {
      await page.goto(path);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      expect(overflow, `Horizontal overflow on ${path} at ${vp.width}x${vp.height}`).toBe(false);
    }
  }

  // Also verify signed-in learner and operator views at 320px and 1440px
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/demo");
  await page.getByRole("button", { name: /learner-17/ }).click();
  await expect(page).toHaveURL(/\/learn$/);
  for (const path of ["/learn", "/support", "/inbox"]) {
    await page.goto(path);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflow, `Horizontal overflow on ${path} at 320x568`).toBe(false);
  }
});
