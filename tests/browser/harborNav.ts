import { expect, type Page } from "@playwright/test";

export async function openHarborSubmenu(
  page: Page,
  category: "Port" | "Ship" | "Arsenal" | "Market" | "Fleet",
  item: string | RegExp,
) {
  const nav = page.locator("nav.harbor-nav-bar");
  await nav
    .locator(".nav-group > button")
    .filter({ hasText: new RegExp(`^${category}`) })
    .click();
  await nav.getByRole("menuitem", { name: item, exact: typeof item === "string" }).click();
}

export async function launchSeaTab(portalPage: Page, existingSeaPage?: Page): Promise<Page> {
  if (existingSeaPage && !existingSeaPage.isClosed()) {
    await portalPage.getByRole("button", { name: "Set sail", exact: true }).click();
    await expect(existingSeaPage.getByRole("status").first()).toContainText("Connected", {
      timeout: 15_000,
    });
    await expect(existingSeaPage.locator(".ocean-canvas-stage canvas")).toBeVisible();
    return existingSeaPage;
  }
  const [seaPage] = await Promise.all([
    portalPage.waitForEvent("popup"),
    portalPage.getByRole("button", { name: "Set sail", exact: true }).click(),
  ]);
  await seaPage.waitForLoadState("domcontentloaded");
  await expect(seaPage.locator(".sea-topbar .topbar-status")).toContainText("Connected", {
    timeout: 15_000,
  });
  await expect(seaPage.locator(".ocean-canvas-stage canvas")).toBeVisible();
  return seaPage;
}

export async function ensureChartToolsOpen(seaPage: Page): Promise<void> {
  const drawer = seaPage.locator("#tactical-drawer");
  if ((await drawer.count()) === 0 || !(await drawer.isVisible())) {
    await seaPage.locator("#drawer-toggle").click();
    await expect(drawer).toBeVisible();
  }
}
