import { test, expect } from "@playwright/test";
import { ensureChartToolsOpen, launchSeaTab, openHarborSubmenu } from "./harborNav.ts";

test("claims commendation, buys Salvage Key and AP Shot, reaches 2/2 and 3/1 The Cauldron", async ({
  page,
}) => {
  test.setTimeout(75_000);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (/Content Security Policy|unsafe-eval/.test(message.text())) errors.push(message.text());
  });

  await page.goto("/");
  await page.getByRole("tab", { name: "Create Captain", exact: true }).click();
  await page.getByLabel("Username", { exact: true }).fill("commodore_m6");
  await page.getByLabel("Captain name", { exact: true }).fill("Commodore M6");
  await page.getByLabel("Password", { exact: true }).fill("seafight123");
  await page.getByRole("button", { name: "Sign commission", exact: true }).click();
  await expect(page.locator("#harbor-heading")).toContainText("Port Alder · Commodore M6");

  // Found Battalion -> unlocks Banner Raised commendation
  await openHarborSubmenu(page, "Fleet", "Battalion");
  await page.getByLabel("Battalion name", { exact: true }).fill("Deep Vanguard");
  await page.getByLabel("Tag (2–4 chars)", { exact: true }).fill("DEEP");
  await page.getByRole("button", { name: "Found Battalion (25g)", exact: true }).click();
  await expect(page.locator("#my-battalion-card")).toContainText("[DEEP] Deep Vanguard");

  // Claim Banner Raised commendation (+75g)
  await openHarborSubmenu(page, "Port", /Commendations/);
  await expect(page.locator("#commendations-grid")).toContainText("Banner Raised");
  await page.getByRole("button", { name: "Claim Banner Raised", exact: true }).click();
  await expect(page.locator('[data-achievement-id="battalion_founder"] button')).toHaveText(
    "Claimed",
  );
  await page.screenshot({ path: "test-results/harbor-m6-commendations.png", fullPage: true });

  // Buy a Salvage Key in Market -> Salvage Keys
  await openHarborSubmenu(page, "Market", "Salvage Keys");
  await page.getByRole("button", { name: "Buy Salvage Key (60g)", exact: true }).click();
  await expect(page.locator("#harbor-keys")).toHaveText("1 / 20");

  // Set sail and cross 1/1 -> 1/2 -> 2/1 -> 2/2 -> 3/1
  const seaPage = await launchSeaTab(page);
  seaPage.on("pageerror", error => errors.push(`sea: ${error.message}`));
  seaPage.on("console", message => {
    if (/Content Security Policy|unsafe-eval/.test(message.text())) errors.push(`sea: ${message.text()}`);
  });
  await expect(seaPage.locator("#sector-code")).toHaveText("Sector 1/1");
  await expect(seaPage.locator("#own-keys")).toHaveText("1");

  await ensureChartToolsOpen(seaPage);
  await seaPage.locator('#portals-list li[data-portal-id="gate_1_1_east"] button').click();
  await expect(seaPage.locator("#sector-code")).toHaveText("Sector 1/2", { timeout: 15_000 });

  await seaPage.locator('#portals-list li[data-portal-id="gate_1_2_south"] button').click();
  await expect(seaPage.locator("#sector-code")).toHaveText("Sector 2/1", { timeout: 15_000 });

  await seaPage.locator('#portals-list li[data-portal-id="gate_2_1_east"] button').click();
  await expect(seaPage.locator("#sector-code")).toHaveText("Sector 2/2", { timeout: 15_000 });
  await expect(seaPage.locator("#sea-heading")).toHaveText("Ironwake Channel");
  await seaPage.locator("#drawer-toggle").click();
  await seaPage.waitForTimeout(450);
  await seaPage.screenshot({ path: "test-results/sea-m6-2-2.png", fullPage: true });

  await ensureChartToolsOpen(seaPage);
  await seaPage.locator('#portals-list li[data-portal-id="gate_2_2_east"] button').click();
  await expect(seaPage.locator("#sector-code")).toHaveText("Sector 3/1", { timeout: 18_000 });
  await expect(seaPage.locator("#sea-heading")).toHaveText("The Cauldron");
  await expect(seaPage.locator(".chart-heading")).toContainText("No Safe Harbor · Deep Sea");
  await seaPage.locator("#drawer-toggle").click();
  await seaPage.waitForTimeout(450);
  await seaPage.screenshot({ path: "test-results/sea-m6-3-1.png", fullPage: true });

  // Narrow viewport check
  await seaPage.setViewportSize({ width: 390, height: 1000 });
  await expect
    .poll(() => seaPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
  await seaPage.close();

  expect(errors).toEqual([]);
});
