import { test, expect } from "@playwright/test";
import { ensureChartToolsOpen, launchSeaTab, openHarborSubmenu } from "./harborNav.ts";

test("captain registers in Harbor, completes quest at sea, buys Corvette & Chain Shot, persists across reload", async ({
  page,
}) => {
  test.setTimeout(45_000);
  const modelStatuses = new Map<string, number>();
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (/Content Security Policy|unsafe-eval/.test(message.text())) errors.push(message.text());
  });
  page.on("response", response => {
    if (response.url().includes("/models/")) {
      modelStatuses.set(new URL(response.url()).pathname, response.status());
    }
  });

  await page.goto("/");
  await page.getByRole("tab", { name: "Create Captain", exact: true }).click();
  await page.getByLabel("Username", { exact: true }).fill("harbor_e2e");
  await page.getByLabel("Captain name", { exact: true }).fill("Corsair Ada");
  await page.getByLabel("Password", { exact: true }).fill("seafight123");
  await page.getByRole("button", { name: "Sign commission", exact: true }).click();

  await expect(page.locator("#harbor-heading")).toContainText("Port Alder · Corsair Ada");
  await page.screenshot({ path: "test-results/harbor-1440.png", fullPage: true });

  // Accept Mate's Commission
  await openHarborSubmenu(page, "Port", "Quests");
  await page.getByRole("button", { name: "Accept Mate's Commission", exact: true }).click();
  await expect(page.getByRole("button", { name: "In Progress", exact: true })).toBeVisible();

  // Set sail from Harbor -> opens dedicated Sea Chart tab (/play), sink Reef Skiff
  const seaPage = await launchSeaTab(page);
  seaPage.on("pageerror", error => errors.push(`sea: ${error.message}`));
  seaPage.on("console", message => {
    if (/Content Security Policy|unsafe-eval/.test(message.text())) errors.push(`sea: ${message.text()}`);
  });
  seaPage.on("response", response => {
    if (response.url().includes("/models/")) {
      modelStatuses.set(new URL(response.url()).pathname, response.status());
    }
  });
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

  // Return to Harbor, claim Mate's Commission -> Rank 2
  await seaPage.getByRole("button", { name: "Return to Harbor", exact: true }).click();
  await expect(seaPage.locator(".sea-topbar .topbar-status")).toContainText("Not connected");
  await expect(page.locator("#harbor-heading")).toContainText("Port Alder · Corsair Ada");
  await openHarborSubmenu(page, "Port", "Quests");
  await page.getByRole("button", { name: "Claim Mate's Commission", exact: true }).click();
  await expect(page.locator("#harbor-summary")).toContainText("Rank 2 (Mate)");

  // Buy Corsair Corvette
  await openHarborSubmenu(page, "Ship", "Hulls");
  await page.getByRole("button", { name: "Buy Corsair Corvette (200g)", exact: true }).click();
  await expect(page.locator("#harbor-summary")).toContainText("Corsair Corvette");
  await page.screenshot({ path: "test-results/harbor-shipyard-1440.png", fullPage: true });

  // Buy Chain Shot
  await openHarborSubmenu(page, "Arsenal", "Ammunition");
  await page.getByRole("button", { name: "Buy Chain Shot (15g)", exact: true }).click();
  await expect(page.getByText("Loaded 25 Chain Shot.")).toBeVisible();

  // Check narrow mobile Harbor layout
  await page.setViewportSize({ width: 390, height: 1000 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
  await page.screenshot({ path: "test-results/harbor-390.png", fullPage: true });
  await page.setViewportSize({ width: 1440, height: 1000 });

  // Set sail again (reuses seaPage) and verify upgraded hull GLB + 220 HP + Chain Shot switcher
  await launchSeaTab(page, seaPage);
  await expect.poll(() => modelStatuses.get("/models/ship_corvette.glb")).toBe(200);
  await expect(seaPage.locator("#own-hp")).toHaveText("220 / 220 HP");
  await expect(seaPage.getByRole("button", { name: "Chain Shot (25)", exact: true })).toBeEnabled();
  await seaPage.screenshot({ path: "test-results/sea-m3-corvette.png", fullPage: true });

  // Leave sea, reload Harbor Portal, verify cookie session keeps profile intact
  await seaPage.getByRole("button", { name: "Return to Harbor", exact: true }).click();
  await page.reload();
  await expect(page.locator("#harbor-summary")).toContainText("Corsair Corvette");
  await expect(page.locator("#harbor-summary")).toContainText("Rank 2 (Mate)");
  await seaPage.close();

  expect(errors).toEqual([]);
});
