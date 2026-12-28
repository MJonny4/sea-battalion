import { test, expect } from "@playwright/test";
import { ensureChartToolsOpen, launchSeaTab, openHarborSubmenu } from "./harborNav.ts";

test("hires marines in Tavern, crosses sea gates 1/1 -> 1/2 -> 2/1 and enforces PvP badge", async ({
  page,
}) => {
  test.setTimeout(55_000);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (/Content Security Policy|unsafe-eval/.test(message.text())) errors.push(message.text());
  });

  await page.goto("/");
  await page.getByRole("tab", { name: "Create Captain", exact: true }).click();
  await page.getByLabel("Username", { exact: true }).fill("explorer_m4");
  await page.getByLabel("Captain name", { exact: true }).fill("Explorer Ada");
  await page.getByLabel("Password", { exact: true }).fill("seafight123");
  await page.getByRole("button", { name: "Sign commission", exact: true }).click();
  await expect(page.locator("#harbor-heading")).toContainText("Port Alder · Explorer Ada");

  // Hire Boarding Marines in Ship -> Boarding Marines
  await openHarborSubmenu(page, "Ship", "Boarding Marines");
  await page.getByRole("button", { name: "Hire 5 Marines (35g)", exact: true }).click();
  await expect(page.locator("#harbor-marines")).toHaveText("5 / 25");
  await page.screenshot({ path: "test-results/harbor-m4-tavern.png", fullPage: true });

  // Verify Market -> Sails renders cleanly
  await openHarborSubmenu(page, "Market", "Sails");
  await expect(
    page.getByRole("heading", { name: "Reinforced Linen Sails", exact: true }),
  ).toBeVisible();

  // Set sail on 1/1 in /play tab and sail into East Gate -> 1/2 Driftwood Shoals
  const seaPage = await launchSeaTab(page);
  seaPage.on("pageerror", error => errors.push(`sea: ${error.message}`));
  seaPage.on("console", message => {
    if (/Content Security Policy|unsafe-eval/.test(message.text())) errors.push(`sea: ${message.text()}`);
  });
  await expect(seaPage.locator("#sector-code")).toHaveText("Sector 1/1");
  await expect(seaPage.locator("#pvp-badge")).toHaveText("Coastal PvE");
  await expect(seaPage.locator("#own-marines")).toHaveText("5");

  await ensureChartToolsOpen(seaPage);
  await seaPage.getByRole("button", { name: "Sail to Gate", exact: true }).click();
  await expect(seaPage.locator("#sector-code")).toHaveText("Sector 1/2", { timeout: 15_000 });
  await expect(seaPage.locator("#sea-heading")).toHaveText("Driftwood Shoals");
  await expect(seaPage.locator("#pvp-badge")).toHaveText("Coastal PvE");
  await seaPage.waitForTimeout(450);
  await seaPage.screenshot({ path: "test-results/sea-m4-1-2.png", fullPage: true });

  // Sail into South Gate -> 2/1 Marrow Sound (Full PvP)
  await seaPage.locator('#portals-list li[data-portal-id="gate_1_2_south"] button').click();
  await expect(seaPage.locator("#sector-code")).toHaveText("Sector 2/1", { timeout: 15_000 });
  await expect(seaPage.locator("#sea-heading")).toHaveText("Marrow Sound");
  await expect(seaPage.locator("#pvp-badge")).toHaveText("Contested · Full PvP");
  await seaPage.locator("#drawer-toggle").click();
  await seaPage.waitForTimeout(450);
  await seaPage.screenshot({ path: "test-results/sea-m4-2-1.png", fullPage: true });

  // Check narrow mobile layout on 2/1
  await seaPage.setViewportSize({ width: 390, height: 1000 });
  await expect
    .poll(() => seaPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
  await seaPage.screenshot({ path: "test-results/sea-m4-390.png", fullPage: true });
  await seaPage.close();

  expect(errors).toEqual([]);
});
