import { expect, test } from "@playwright/test";

test("fixture preview shows only available navigation", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Welcome to Trinetra" })).toBeVisible();
  await expect(page.getByText("Test · Synthetic data")).toBeVisible();
  await expect(page.getByText("Fixture", { exact: true })).toHaveCount(2);
  for (const [path, name] of [["learn", "Learn"], ["support", "Support"], ["ops", "Operations"]]) {
    await page.getByRole("link", { name: new RegExp(`^${name}`) }).click();
    await expect(page).toHaveURL(`/${path}`);
    await expect(page.getByRole("heading", { name })).toBeVisible();
    await expect(page.getByText(/unavailable/)).toBeVisible();
    await page.getByRole("link", { name: /Back to workspaces/ }).click();
  }
  await expect(page).toHaveURL("/");
});

test("ordinary requests cannot override the fixture time", async ({ page }) => {
  await page.goto("/?clock=1999-01-01&CLOCK_MODE=system");
  await expect(page.getByText("15 Jan 2027, 12:00 IST")).toBeVisible();
});
