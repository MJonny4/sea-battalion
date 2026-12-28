import { test, expect } from "@playwright/test";
import { ensureChartToolsOpen, launchSeaTab, openHarborSubmenu } from "./harborNav.ts";

test("opens dedicated full-screen /play tab with live 2D-canvas rulers and bidirectional money/crew sync", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (/Content Security Policy|unsafe-eval/.test(message.text())) errors.push(message.text());
  });

  // Tab 1: Harbor Portal (/)
  await page.goto("/");
  await page.getByRole("tab", { name: "Create Captain", exact: true }).click();
  await page.getByLabel("Username", { exact: true }).fill("twotab_e2e");
  await page.getByLabel("Captain name", { exact: true }).fill("TwoTab Ada");
  await page.getByLabel("Password", { exact: true }).fill("seafight123");
  await page.getByRole("button", { name: "Sign commission", exact: true }).click();
  await expect(page.locator("#harbor-heading")).toContainText("Port Alder · TwoTab Ada");
  await expect(page.locator("#harbor-summary")).toContainText("50g");

  // Launch Tab 2: Full-Screen Sea Chart (/play)
  const seaPage = await launchSeaTab(page);
  seaPage.on("pageerror", error => errors.push(`sea: ${error.message}`));
  seaPage.on("console", message => {
    if (/Content Security Policy|unsafe-eval/.test(message.text())) errors.push(`sea: ${message.text()}`);
  });

  expect(new URL(seaPage.url()).pathname).toBe("/play");
  await expect(seaPage.locator(".chart-ruler-top canvas")).toBeVisible();
  await expect(seaPage.locator(".chart-ruler-left canvas")).toBeVisible();
  await expect(seaPage.locator("#sea-coord-badge")).toContainText("1/1 ·");
  await expect(seaPage.locator("#own-gold-top")).toHaveText("50g");

  // Verify full-viewport layout has zero scrollbars at 1440px
  const dims = await seaPage.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
    scrollH: document.documentElement.scrollHeight,
    innerH: window.innerHeight,
  }));
  expect(dims.scrollW).toBeLessThanOrEqual(dims.innerW);
  expect(dims.scrollH).toBeLessThanOrEqual(dims.innerH);

  await seaPage.waitForTimeout(350);
  await seaPage.screenshot({ path: "test-results/sea-fullscreen-1440.png", fullPage: true });

  // While Tab 2 stays connected at sea, buy Boarding Marines (35g) & Chain Shot (15g) in Tab 1
  await openHarborSubmenu(page, "Ship", "Boarding Marines");
  await page.getByRole("button", { name: "Hire 5 Marines (35g)", exact: true }).click();
  await expect(page.locator("#harbor-marines")).toHaveText("5 / 25");

  await openHarborSubmenu(page, "Arsenal", "Ammunition");
  await page.getByRole("button", { name: "Buy Chain Shot (15g)", exact: true }).click();
  await expect(page.getByText("Loaded 25 Chain Shot.")).toBeVisible();

  // Verify Tab 2 (/play) synced Gold, Marines, and Chain Shot LIVE without reloading!
  await expect(seaPage.locator("#own-gold-top")).toHaveText("0g", { timeout: 5000 });
  await expect(seaPage.locator("#own-marines")).toHaveText("5", { timeout: 5000 });
  await expect(seaPage.getByRole("button", { name: "Chain Shot (25)", exact: true })).toBeEnabled({
    timeout: 5000,
  });

  // Now sink a Reef Skiff in Tab 2 (/play) and confirm Tab 1 (/) Gold & XP sync LIVE!
  await ensureChartToolsOpen(seaPage);
  await seaPage.getByLabel("Destination X", { exact: true }).fill("720");
  await seaPage.getByLabel("Destination Y", { exact: true }).fill("340");
  await seaPage.getByRole("button", { name: "Sail to coordinates", exact: true }).click();
  await expect
    .poll(async () => ((await seaPage.locator("#zone-status").textContent()) ?? "").includes("Open Sea"), {
      timeout: 8000,
    })
    .toBe(true);
  await seaPage.getByRole("button", { name: "Lock Reef Skiff", exact: true }).first().click();
  await expect
    .poll(async () => ((await seaPage.locator("#target-status").textContent()) ?? "").includes("In range"), {
      timeout: 8000,
    })
    .toBe(true);
  await seaPage.getByRole("button", { name: "Fire Cannons", exact: true }).click();
  await expect
    .poll(async () => Number((await seaPage.locator("#own-kills").textContent()) ?? "0"), {
      timeout: 14_000,
    })
    .toBeGreaterThanOrEqual(1);

  const seaGold = await seaPage.locator("#own-gold-top").textContent();
  expect(seaGold).not.toBe("0g");
  await expect(page.locator("#harbor-summary")).toContainText(seaGold ?? "", { timeout: 6000 });

  await seaPage.close();
  expect(errors).toEqual([]);
});
