import { test, expect } from "@playwright/test";
import { launchSeaTab, openHarborSubmenu } from "./harborNav.ts";

test("explores Phase 4 Castles, Ship Gems, Boarding Gear, Action Items and Sea Chart Action Bar", async ({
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
  await page.getByLabel("Username", { exact: true }).fill("phase4_e2e");
  await page.getByLabel("Captain name", { exact: true }).fill("Captain P4");
  await page.getByLabel("Password", { exact: true }).fill("seafight123");
  await page.getByRole("button", { name: "Sign commission", exact: true }).click();
  await expect(page.locator("#harbor-heading")).toContainText("Port Alder · Captain P4");

  // Verify exact 5 top-level dropdown triggers
  const nav = page.locator("nav.harbor-nav-bar");
  await expect(nav.locator(".nav-group > button")).toHaveCount(5);

  // Open Ship dropdown and capture screenshot while open
  const shipTrigger = nav.locator('.nav-group[data-category="ship"] > button');
  await shipTrigger.click();
  await expect(nav.locator("#harbor-menu-ship")).toBeVisible();
  await page.screenshot({ path: "test-results/harbor-nav-dropdown-1440.png", fullPage: true });

  // Verify Escape closes dropdown cleanly
  await page.keyboard.press("Escape");
  await expect(nav.locator("#harbor-menu-ship")).toHaveCount(0);

  // Ship -> Castles (strictly single-part, no Hulls/Gems switcher mixed in)
  await openHarborSubmenu(page, "Ship", "Castles");
  await expect(page.locator("#castles-panel")).toContainText("Forecastle");
  await expect(page.locator("#castles-panel")).toContainText("Wardhouse");
  await expect(page.locator("#gems-panel")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Hulls", exact: true })).toHaveCount(0);
  await page.screenshot({ path: "test-results/harbor-p4-castles.png", fullPage: true });

  // Ship -> Ship Gems
  await openHarborSubmenu(page, "Ship", "Ship Gems");
  await expect(page.locator("#gems-panel")).toContainText("Cut Ruby I");
  await expect(page.locator("#gems-panel")).toContainText("Ward Sapphire I");

  // Ship -> Boarding Gear (strictly no marines mixed in)
  await openHarborSubmenu(page, "Ship", "Boarding Gear");
  await expect(page.getByRole("heading", { name: "Boarding Axes", exact: true })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Boarding Marines Squad", exact: true }),
  ).toHaveCount(0);

  // Mobile Harbor dropdown overflow check (390px, open dropdown)
  await page.setViewportSize({ width: 390, height: 1000 });
  await shipTrigger.click();
  await expect(nav.locator("#harbor-menu-ship")).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1440, height: 1000 });

  // Arsenal -> Action Items (strictly no cannons mixed in) -> buy Black Gunpowder (25g from starting 50g)
  await openHarborSubmenu(page, "Arsenal", "Action Items");
  await expect(
    page.getByRole("heading", { name: "6-Pounder Iron Cannon", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Buy Powder (25g)", exact: true }).click();
  await expect(page.getByText("Stocked 5x Black Gunpowder.")).toBeVisible();

  // Launch dedicated Sea Chart tab (/play) and verify Tactical Action Bar shows Black Gunpowder (5)
  const seaPage = await launchSeaTab(page);
  seaPage.on("pageerror", error => errors.push(`sea: ${error.message}`));
  seaPage.on("console", message => {
    if (/Content Security Policy|unsafe-eval/.test(message.text())) errors.push(`sea: ${message.text()}`);
  });
  await expect(seaPage.getByRole("button", { name: "Black Gunpowder (5)", exact: true })).toBeEnabled();
  await seaPage.waitForTimeout(350);
  await seaPage.screenshot({ path: "test-results/sea-p4-dock.png", fullPage: true });

  // Check zero horizontal overflow on 390px mobile
  await seaPage.setViewportSize({ width: 390, height: 1000 });
  await expect
    .poll(() => seaPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
  await seaPage.close();

  expect(errors).toEqual([]);
});
