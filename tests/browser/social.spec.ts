import { test, expect } from "@playwright/test";
import { ensureChartToolsOpen, launchSeaTab, openHarborSubmenu } from "./harborNav.ts";

test("creates battalion, sends harbor mail, checks logbook/leaderboard, chats and toggles audio", async ({
  page,
}) => {
  test.setTimeout(55_000);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (/Content Security Policy|unsafe-eval/.test(message.text())) errors.push(message.text());
  });

  // Pre-register a second captain for Harbor Mail target without keeping its cookie on page
  const regMate = await page.request.post("/api/auth/register", {
    data: { username: "mate_m5", password: "password123", captainName: "Mate Ben" },
  });
  expect(regMate.ok()).toBe(true);
  await page.context().clearCookies();

  await page.goto("/");
  await page.getByRole("tab", { name: "Create Captain", exact: true }).click();
  await page.getByLabel("Username", { exact: true }).fill("admiral_m5");
  await page.getByLabel("Captain name", { exact: true }).fill("Admiral M5");
  await page.getByLabel("Password", { exact: true }).fill("seafight123");
  await page.getByRole("button", { name: "Sign commission", exact: true }).click();
  await expect(page.locator("#harbor-heading")).toContainText("Port Alder · Admiral M5");

  // Found Battalion [IRON] Iron Tide
  await openHarborSubmenu(page, "Fleet", "Battalion");
  await page.getByLabel("Battalion name", { exact: true }).fill("Iron Tide");
  await page.getByLabel("Tag (2–4 chars)", { exact: true }).fill("IRON");
  await page.getByLabel("Motto (optional)", { exact: true }).fill("Hold the shoals.");
  await page.getByRole("button", { name: "Found Battalion (25g)", exact: true }).click();
  await expect(page.locator("#my-battalion-card")).toContainText("[IRON] Iron Tide");
  await page.screenshot({ path: "test-results/harbor-m5-battalion.png", fullPage: true });

  // Send Harbor Mail to mate_m5
  await openHarborSubmenu(page, "Fleet", "Harbor Mail");
  await page.getByLabel("Recipient (username or captain name)", { exact: true }).fill("mate_m5");
  await page.getByLabel("Subject", { exact: true }).fill("Convoy Orders");
  await page.getByLabel("Message", { exact: true }).fill("Meet at Lantern Cay before dusk.");
  await page.getByRole("button", { name: "Send Mail", exact: true }).click();
  await expect(page.locator("#mail-outbox")).toContainText("Convoy Orders");

  // Verify Logbook records Battalion founding
  await openHarborSubmenu(page, "Port", "Logbook");
  await expect(page.locator("#logbook-list")).toContainText("Founded Battalion [IRON] Iron Tide");

  // Verify Leaderboard shows Admiral M5 & [IRON]
  await openHarborSubmenu(page, "Fleet", "Leaderboard");
  await expect(page.locator("#leaderboard-captains")).toContainText("[IRON] Admiral M5");
  await expect(page.locator("#leaderboard-guilds")).toContainText("[IRON] Iron Tide");
  await page.screenshot({ path: "test-results/harbor-m5-leaderboard.png", fullPage: true });

  // Set sail in /play tab, verify [IRON] tag in fleet list, send Sector chat & toggle Audio
  const seaPage = await launchSeaTab(page);
  seaPage.on("pageerror", error => errors.push(`sea: ${error.message}`));
  seaPage.on("console", message => {
    if (/Content Security Policy|unsafe-eval/.test(message.text())) errors.push(`sea: ${message.text()}`);
  });
  await ensureChartToolsOpen(seaPage);
  await expect(seaPage.locator("#fleet")).toContainText("[IRON] Admiral M5");
  await seaPage.locator("#drawer-toggle").click();

  await seaPage.locator("#chat-input").fill("All hands to stations!");
  await seaPage.locator("#chat-send").click();
  await expect(seaPage.locator("#chat-messages")).toContainText("All hands to stations!");
  await expect(seaPage.locator("#chat-messages")).toContainText("[IRON]");

  const audioBtn = seaPage.locator("#audio-toggle");
  await expect(audioBtn).toHaveText("Sound: On");
  await audioBtn.click();
  await expect(audioBtn).toHaveText("Sound: Muted");
  await audioBtn.click();
  await expect(audioBtn).toHaveText("Sound: On");

  await seaPage.waitForTimeout(400);
  await seaPage.screenshot({ path: "test-results/sea-m5-chat.png", fullPage: true });

  // Verify narrow mobile viewport has zero horizontal overflow
  await seaPage.setViewportSize({ width: 390, height: 1000 });
  await expect
    .poll(() => seaPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
  await seaPage.screenshot({ path: "test-results/sea-m5-390.png", fullPage: true });
  await seaPage.close();

  expect(errors).toEqual([]);
});
