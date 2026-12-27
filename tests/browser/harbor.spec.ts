import { test, expect } from "@playwright/test";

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
  await page.getByRole("button", { name: "Harbor Portal", exact: true }).click();
  await page.getByRole("tab", { name: "Create Captain", exact: true }).click();
  await page.getByLabel("Username", { exact: true }).fill("harbor_e2e");
  await page.getByLabel("Captain name", { exact: true }).fill("Corsair Ada");
  await page.getByLabel("Password", { exact: true }).fill("seafight123");
  await page.getByRole("button", { name: "Sign commission", exact: true }).click();

  await expect(page.locator("#harbor-heading")).toContainText("Port Alder · Corsair Ada");
  await page.screenshot({ path: "test-results/harbor-1440.png", fullPage: true });

  // Accept Mate's Commission
  await page.getByRole("tab", { name: "Harbor Master", exact: true }).click();
  await page.getByRole("button", { name: "Accept Mate's Commission", exact: true }).click();
  await expect(page.getByRole("button", { name: "In Progress", exact: true })).toBeVisible();

  // Set sail from Harbor, sink Reef Skiff
  await page.getByRole("button", { name: "Set sail", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Connected");
  await page.getByLabel("Destination X", { exact: true }).fill("720");
  await page.getByLabel("Destination Y", { exact: true }).fill("340");
  await page.getByRole("button", { name: "Sail to coordinates", exact: true }).click();

  await expect
    .poll(async () => ((await page.locator("#zone-status").textContent()) ?? "").includes("Open Sea"), {
      timeout: 8000,
    })
    .toBe(true);
  await page.getByRole("button", { name: "Lock Reef Skiff", exact: true }).first().click();
  await expect
    .poll(async () => ((await page.locator("#target-status").textContent()) ?? "").includes("In range"), {
      timeout: 8000,
    })
    .toBe(true);
  await page.getByRole("button", { name: "Fire Cannons", exact: true }).click();
  await expect
    .poll(async () => Number((await page.locator("#own-kills").textContent()) ?? "0"), {
      timeout: 14_000,
    })
    .toBeGreaterThanOrEqual(1);

  // Return to Harbor, claim Mate's Commission -> Rank 2
  await page.getByRole("button", { name: "Return to Harbor", exact: true }).click();
  await expect(page.locator("#harbor-heading")).toContainText("Port Alder · Corsair Ada");
  await page.getByRole("tab", { name: "Harbor Master", exact: true }).click();
  await page.getByRole("button", { name: "Claim Mate's Commission", exact: true }).click();
  await expect(page.locator("#harbor-summary")).toContainText("Rank 2 (Mate)");

  // Buy Corsair Corvette
  await page.getByRole("tab", { name: "Drydock & Shipyard", exact: true }).click();
  await page.getByRole("button", { name: "Buy Corsair Corvette (200g)", exact: true }).click();
  await expect(page.locator("#harbor-summary")).toContainText("Corsair Corvette");
  await page.screenshot({ path: "test-results/harbor-shipyard-1440.png", fullPage: true });

  // Buy Chain Shot
  await page.getByRole("tab", { name: "Foundry & Magazine", exact: true }).click();
  await page.getByRole("button", { name: "Buy Chain Shot (15g)", exact: true }).click();
  await expect(page.getByText("Loaded 25 Chain Shot.")).toBeVisible();

  // Check narrow mobile Harbor layout
  await page.setViewportSize({ width: 390, height: 1000 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
  await page.screenshot({ path: "test-results/harbor-390.png", fullPage: true });
  await page.setViewportSize({ width: 1440, height: 1000 });

  // Set sail again and verify upgraded hull GLB + 220 HP + Chain Shot switcher
  await page.getByRole("button", { name: "Set sail", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Connected");
  await expect.poll(() => modelStatuses.get("/models/ship_corvette.glb")).toBe(200);
  await expect(page.locator("#own-hp")).toHaveText("220 / 220 HP");
  await expect(page.getByRole("button", { name: "Chain Shot (25)", exact: true })).toBeEnabled();
  await page.screenshot({ path: "test-results/sea-m3-corvette.png", fullPage: true });

  // Leave sea, reload page, verify cookie session keeps Harbor profile intact
  await page.getByRole("button", { name: "Return to Harbor", exact: true }).click();
  await page.reload();
  await page.getByRole("button", { name: "Harbor Portal (Corsair Ada)", exact: true }).click();
  await expect(page.locator("#harbor-summary")).toContainText("Corsair Corvette");
  await expect(page.locator("#harbor-summary")).toContainText("Rank 2 (Mate)");

  expect(errors).toEqual([]);
});
