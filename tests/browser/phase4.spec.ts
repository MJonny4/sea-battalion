import { test, expect } from "@playwright/test";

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
  await page.getByRole("button", { name: "Harbor Portal", exact: true }).click();
  await page.getByRole("tab", { name: "Create Captain", exact: true }).click();
  await page.getByLabel("Username", { exact: true }).fill("phase4_e2e");
  await page.getByLabel("Captain name", { exact: true }).fill("Captain P4");
  await page.getByLabel("Password", { exact: true }).fill("seafight123");
  await page.getByRole("button", { name: "Sign commission", exact: true }).click();
  await expect(page.locator("#harbor-heading")).toContainText("Port Alder · Captain P4");

  // Drydock & Shipyard -> Castles sub-view
  await page.getByRole("tab", { name: "Drydock & Shipyard", exact: true }).click();
  await page.getByRole("button", { name: "Castles", exact: true }).click();
  await expect(page.locator("#castles-panel")).toContainText("Forecastle");
  await expect(page.locator("#castles-panel")).toContainText("Wardhouse");
  await page.screenshot({ path: "test-results/harbor-p4-castles.png", fullPage: true });

  // Drydock & Shipyard -> Ship Gems sub-view
  await page.getByRole("button", { name: "Ship Gems", exact: true }).click();
  await expect(page.locator("#gems-panel")).toContainText("Cut Ruby I");
  await expect(page.locator("#gems-panel")).toContainText("Ward Sapphire I");

  // Tavern -> Boarding Gear
  await page.getByRole("tab", { name: "Salt & Anchor Tavern", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Boarding Axes", exact: true })).toBeVisible();

  // Foundry -> Action Items -> buy Black Gunpowder (25g from starting 50g)
  await page.getByRole("tab", { name: "Foundry & Magazine", exact: true }).click();
  await page.getByRole("button", { name: "Action Items", exact: true }).click();
  await page.getByRole("button", { name: "Buy Powder (25g)", exact: true }).click();
  await expect(page.getByText("Stocked 5x Black Gunpowder.")).toBeVisible();

  // Launch Sea Chart and verify Tactical Action Bar shows Black Gunpowder (5)
  await page.getByRole("button", { name: "Set sail", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Connected");
  await expect(page.getByRole("button", { name: "Black Gunpowder (5)", exact: true })).toBeEnabled();
  await page.waitForTimeout(350);
  await page.screenshot({ path: "test-results/sea-p4-dock.png", fullPage: true });

  // Check zero horizontal overflow on 390px mobile
  await page.setViewportSize({ width: 390, height: 1000 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);

  expect(errors).toEqual([]);
});
