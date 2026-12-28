import { test, expect } from "@playwright/test";
import { openHarborSubmenu } from "./harborNav.ts";

test("donates to Battalion treasury, inspects Doubloon ordnance, buys Grapeshot and checks live HUD", async ({
  page,
}) => {
  test.setTimeout(55_000);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (/Content Security Policy|unsafe-eval/.test(message.text())) errors.push(message.text());
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Harbor Portal", exact: true }).click();
  await page.getByRole("tab", { name: "Create Captain", exact: true }).click();
  await page.getByLabel("Username", { exact: true }).fill("treasurer_m7");
  await page.getByLabel("Captain name", { exact: true }).fill("Treasurer M7");
  await page.getByLabel("Password", { exact: true }).fill("seafight123");
  await page.getByRole("button", { name: "Sign commission", exact: true }).click();
  await expect(page.locator("#harbor-heading")).toContainText("Port Alder · Treasurer M7");
  await expect(page.locator("#harbor-doubloons")).toHaveText("0 Db");

  // Found Battalion -> claim Banner Raised (+75g) -> donate 50g to treasury
  await openHarborSubmenu(page, "Fleet", "Battalion");
  await page.getByLabel("Battalion name", { exact: true }).fill("Gold Fleet");
  await page.getByLabel("Tag (2–4 chars)", { exact: true }).fill("GOLD");
  await page.getByRole("button", { name: "Found Battalion (25g)", exact: true }).click();
  await expect(page.locator("#my-battalion-card")).toContainText("[GOLD] Gold Fleet");

  await openHarborSubmenu(page, "Port", /Commendations/);
  await page.getByRole("button", { name: "Claim Banner Raised", exact: true }).click();
  await expect(page.locator("#harbor-summary")).toContainText("100g");

  await openHarborSubmenu(page, "Fleet", /Battalion/);
  await page.locator("#guild-donate-amount").fill("50");
  await page.getByRole("button", { name: "Donate Gold", exact: true }).click();
  await expect(page.locator("#guild-treasury")).toHaveText("50g");
  await expect(page.locator("#guild-doctrine")).toContainText("Tier 0 / 3");
  await page.screenshot({ path: "test-results/harbor-m7-treasury.png", fullPage: true });

  // Arsenal -> Cannons shows only cannons (including Doubloon 18-Pounder Demi-Cannon)
  await openHarborSubmenu(page, "Arsenal", "Cannons");
  await expect(
    page.getByRole("heading", { name: "18-Pounder Admiralty Demi-Cannon", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Grapeshot", exact: true })).toHaveCount(0);

  // Arsenal -> Ammunition buys Grapeshot (20g)
  await openHarborSubmenu(page, "Arsenal", "Ammunition");
  await page.getByRole("button", { name: "Buy Grapeshot (20g)", exact: true }).click();
  await expect(page.locator("#harbor-summary")).toContainText("30g");

  // Set sail and verify Grapeshot (25) + Doubloons readout on live Sea HUD
  await page.getByRole("button", { name: "Set sail", exact: true }).click();
  await expect(page.locator("#own-loot")).toContainText("0 Db");
  await expect(page.getByRole("button", { name: "Grapeshot (25)", exact: true })).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: "test-results/sea-m7-ammo.png", fullPage: true });

  // Verify narrow mobile viewport has zero overflow
  await page.setViewportSize({ width: 390, height: 1000 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);

  expect(errors).toEqual([]);
});
