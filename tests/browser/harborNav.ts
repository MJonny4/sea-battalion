import type { Page } from "@playwright/test";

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
