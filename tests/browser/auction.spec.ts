import { test, expect } from "@playwright/test";
import { ensureChartToolsOpen, launchSeaTab, openHarborSubmenu } from "./harborNav.ts";

test("places Harbor Auction bid and loads all 5 new endgame Blender .glb models", async ({
  page,
}) => {
  test.setTimeout(75_000);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (/Content Security Policy|unsafe-eval/.test(message.text())) errors.push(message.text());
  });

  await page.goto("/");

  // Verify HTTP 200 for all 5 new Blender-authored .glb models
  for (const model of [
    "ship_dreadnought.glb",
    "boss_adelheid.glb",
    "monster_octopod.glb",
    "monster_leviathan.glb",
    "town_frosthelm.glb",
  ]) {
    const res = await page.request.get(`/models/${model}`);
    expect(res.status(), `Expected 200 for /models/${model}`).toBe(200);
  }

  await page.getByRole("tab", { name: "Create Captain", exact: true }).click();
  await page.getByLabel("Username", { exact: true }).fill("bidder_m7");
  await page.getByLabel("Captain name", { exact: true }).fill("Bidder M7");
  await page.getByLabel("Password", { exact: true }).fill("seafight123");
  await page.getByRole("button", { name: "Sign commission", exact: true }).click();
  await expect(page.locator("#harbor-heading")).toContainText("Port Alder · Bidder M7");

  // Found Battalion -> claim Banner Raised (+75g -> 100g total)
  await openHarborSubmenu(page, "Fleet", "Battalion");
  await page.getByLabel("Battalion name", { exact: true }).fill("Auction Guild");
  await page.getByLabel("Tag (2–4 chars)", { exact: true }).fill("AUCT");
  await page.getByRole("button", { name: "Found Battalion (25g)", exact: true }).click();
  await openHarborSubmenu(page, "Port", /Commendations/);
  await page.getByRole("button", { name: "Claim Banner Raised", exact: true }).click();
  await expect(page.locator("#harbor-summary")).toContainText("100g");

  // Open Market -> Auction House & place 70g bid on Armor-Piercing Shot Crate (×40)
  await openHarborSubmenu(page, "Market", "Auction House");
  const apCard = page.locator('[data-spec-id="lot_ap_crate"]');
  await expect(apCard).toBeVisible();
  await apCard.getByRole("button", { name: "Place Bid (70g+)", exact: true }).click();
  await expect(apCard).toContainText("70g");
  await expect(apCard).toContainText("Bidder M7 (You)");
  await expect(apCard.getByRole("button", { name: "Winning Bid", exact: true })).toBeDisabled();
  await page.screenshot({ path: "test-results/harbor-m7-auction.png", fullPage: true });

  // Sail through to 2/2 (Frosthelm Anchorage + Abyssal Octopod) and 3/1 (Frostback Leviathan)
  const seaPage = await launchSeaTab(page);
  seaPage.on("pageerror", error => errors.push(`sea: ${error.message}`));
  seaPage.on("console", message => {
    if (/Content Security Policy|unsafe-eval/.test(message.text())) errors.push(`sea: ${message.text()}`);
  });
  await ensureChartToolsOpen(seaPage);
  await seaPage.locator('#portals-list li[data-portal-id="gate_1_1_east"] button').click();
  await expect(seaPage.locator("#sector-code")).toHaveText("Sector 1/2", { timeout: 15_000 });
  await seaPage.locator('#portals-list li[data-portal-id="gate_1_2_south"] button').click();
  await expect(seaPage.locator("#sector-code")).toHaveText("Sector 2/1", { timeout: 15_000 });
  await seaPage.locator('#portals-list li[data-portal-id="gate_2_1_east"] button').click();
  await expect(seaPage.locator("#sector-code")).toHaveText("Sector 2/2", { timeout: 15_000 });
  await seaPage.locator("#drawer-toggle").click();
  await seaPage.waitForTimeout(900);
  await seaPage.screenshot({ path: "test-results/sea-m7-frosthelm.png", fullPage: true });

  await ensureChartToolsOpen(seaPage);
  await seaPage.locator('#portals-list li[data-portal-id="gate_2_2_east"] button').click();
  await expect(seaPage.locator("#sector-code")).toHaveText("Sector 3/1", { timeout: 18_000 });
  await seaPage.locator("#drawer-toggle").click();
  await seaPage.waitForTimeout(900);
  await seaPage.screenshot({ path: "test-results/sea-m7-cauldron.png", fullPage: true });
  await seaPage.close();

  expect(errors).toEqual([]);
});
