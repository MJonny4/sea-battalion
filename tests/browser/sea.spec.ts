import { test, expect, type Page, type WebSocketRoute } from "@playwright/test";
import { ensureChartToolsOpen } from "./harborNav.ts";

async function join(page: Page, name: string) {
  await page.goto("/play");
  await expect(page.locator(".sea-topbar .topbar-status")).toContainText("Not connected");
  await page.getByLabel("Captain name", { exact: true }).fill(name);
  await page.getByRole("button", { name: "Set sail", exact: true }).click();
  await expect(page.locator(".sea-topbar .topbar-status")).toContainText("Connected");
  await expect(page.locator(".ocean-canvas-stage canvas")).toBeVisible();
}

test("two independent captains share pointer and keyboard sailing, leave and rejoin", async ({
  browser,
}) => {
  const firstContext = await browser.newContext();
  const secondContext = await browser.newContext();
  const first = await firstContext.newPage();
  const second = await secondContext.newPage();
  const errors: string[] = [];
  for (const page of [first, second]) {
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => {
      if (/Content Security Policy|unsafe-eval/.test(message.text())) errors.push(message.text());
    });
  }
  try {
    await join(first, "Ada");
    await join(second, "Bo");
    await ensureChartToolsOpen(first);
    await ensureChartToolsOpen(second);
    await expect(first.locator("#fleet li")).toHaveCount(2);
    await expect(second.locator("#fleet li")).toHaveCount(2);
    // Close drawer on first before testing keyboard + canvas click-to-sail
    await first.locator("#drawer-toggle").click();
    const chart = first.locator("#ocean-chart");
    await chart.focus();
    await expect(chart).toBeFocused();
    await first.keyboard.press("ArrowRight");
    const ada = second.locator('#fleet li[data-name="Ada"]');
    await expect.poll(async () => Number(await ada.getAttribute("data-x"))).toBeGreaterThan(220);
    await first.waitForTimeout(150);
    const canvas = await first.locator(".ocean-canvas-stage canvas").boundingBox();
    if (!canvas) throw new Error("Missing canvas.");
    await ensureChartToolsOpen(first);
    await first.locator("#drawer-toggle").click();
    await first.mouse.click(canvas.x + canvas.width * 0.36, canvas.y + canvas.height * 0.5);
    await ensureChartToolsOpen(first);
    await expect
      .poll(async () => {
        const text = (await first.locator("#destination").textContent()) ?? "";
        const [x, y] = text.split(",").map(v => Number(v.trim()));
        return x > 500 && x < 680 && y > 450 && y < 550;
      })
      .toBe(true);
    await expect.poll(async () => Number(await ada.getAttribute("data-x"))).toBeGreaterThan(300);
    await first.getByRole("button", { name: "Leave sea", exact: true }).click();
    await expect(first.locator(".sea-topbar .topbar-status")).toContainText("Not connected");
    await expect(first.getByLabel("Captain name", { exact: true })).toBeFocused();
    await expect(second.locator("#fleet li")).toHaveCount(1);
    await first.getByRole("button", { name: "Set sail", exact: true }).click();
    await expect(first.locator(".sea-topbar .topbar-status")).toContainText("Connected");
    await expect(second.locator("#fleet li")).toHaveCount(2);
    expect(errors).toEqual([]);
  } finally {
    await firstContext.close();
    await secondContext.close();
  }
});

test("keeps launch explicit, loads 3D models, supports zoom/minimap and every shipped width", async ({
  page,
}) => {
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

  await page.goto("/play");
  await expect(page.locator("#fleet li")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Leave sea", exact: true })).toHaveCount(0);
  await page.getByLabel("Captain name", { exact: true }).fill("Cartographer");
  await page.getByRole("button", { name: "Set sail", exact: true }).click();
  await expect(page.locator(".sea-topbar .topbar-status")).toContainText("Connected");
  await expect(page.locator("#zone-status")).toContainText("Safe Harbor · Port Alder");

  await expect.poll(() => modelStatuses.get("/models/ship_cutter.glb")).toBe(200);
  await expect.poll(() => modelStatuses.get("/models/town_haven.glb")).toBe(200);
  await expect.poll(() => modelStatuses.get("/models/npc_raider.glb")).toBe(200);
  await expect.poll(() => modelStatuses.get("/models/monster_serpent.glb")).toBe(200);

  // Allow GLB meshes to swap in before screenshots
  await page.waitForTimeout(350);

  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);
    await expect(page.locator(".ocean-canvas-stage canvas")).toBeVisible();
    await page.screenshot({ path: `test-results/sea-${width}.png`, fullPage: true });
  }

  // Test zoom controls without accidentally changing destination
  await page.setViewportSize({ width: 1440, height: 1000 });
  await ensureChartToolsOpen(page);
  const initialDest = await page.locator("#destination").textContent();
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect(page.locator("#zoom-level")).toHaveText("2.2×");
  await expect(page.locator("#destination")).toHaveText(initialDest ?? "");
  await page.waitForTimeout(550);
  await page.screenshot({ path: "test-results/sea-1440-zoom.png", fullPage: true });

  await page.getByRole("button", { name: "Reset zoom to fit map", exact: true }).click();
  await expect(page.locator("#zoom-level")).toHaveText("1.0×");

  // Click the right side of the minimap to plot a course into open sea
  const minimap = await page.locator(".minimap").boundingBox();
  if (!minimap) throw new Error("Missing minimap.");
  await page.mouse.click(minimap.x + minimap.width * 0.78, minimap.y + minimap.height * 0.65);
  await expect.poll(async () => {
    const text = (await page.locator("#destination").textContent()) ?? "";
    const x = Number(text.split(",")[0]);
    return x;
  }).toBeGreaterThan(1000);

  await page.getByLabel("Destination X", { exact: true }).fill("400");
  await page.getByLabel("Destination Y", { exact: true }).fill("600");
  await page.getByRole("button", { name: "Sail to coordinates", exact: true }).click();
  await expect(page.locator("#destination")).toContainText("400, 600");
  await expect
    .poll(async () =>
      Number(await page.locator('#fleet li[data-name="Cartographer"]').getAttribute("data-y")),
    )
    .toBeGreaterThan(500);
  await page.getByRole("button", { name: "Leave sea", exact: true }).click();
  expect(errors).toEqual([]);
});

test("engages an NPC ship in open sea, damages and sinks it for Gold and XP", async ({ page }) => {
  test.setTimeout(35_000);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (/Content Security Policy|unsafe-eval/.test(message.text())) errors.push(message.text());
  });

  await join(page, "Privateer");
  await ensureChartToolsOpen(page);
  await expect(page.locator('#contacts-list li[data-target-id="npc:npc_skiff_1"]')).toBeVisible();

  // Sail into open sea close to Reef Skiff
  await page.getByLabel("Destination X", { exact: true }).fill("720");
  await page.getByLabel("Destination Y", { exact: true }).fill("340");
  await page.getByRole("button", { name: "Sail to coordinates", exact: true }).click();

  await expect
    .poll(async () => ((await page.locator("#zone-status").textContent()) ?? "").includes("Open Sea"), {
      timeout: 8000,
    })
    .toBe(true);

  await page.getByRole("button", { name: "Lock Reef Skiff", exact: true }).first().click();
  await expect(page.locator("#locked-target-name")).toHaveText("Reef Skiff");

  await expect
    .poll(async () => ((await page.locator("#target-status").textContent()) ?? "").includes("In range"), {
      timeout: 8000,
    })
    .toBe(true);

  await page.getByRole("button", { name: "Fire Cannons", exact: true }).click();
  await page.locator("#drawer-toggle").click();
  await page.waitForTimeout(2100);
  await page.screenshot({ path: "test-results/sea-m2-combat.png", fullPage: true });

  await expect
    .poll(async () => Number((await page.locator("#own-kills").textContent()) ?? "0"), {
      timeout: 14_000,
    })
    .toBeGreaterThanOrEqual(1);

  const lootText = (await page.locator("#own-loot").textContent()) ?? "";
  expect(lootText).toMatch(/[3-9]\d+g|1\d+g/);

  await page.getByRole("button", { name: "Leave sea", exact: true }).click();
  expect(errors).toEqual([]);
});

test("reports an unavailable server and permits an explicit retry", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/play");
  await page.route("**/matchmake/**", route =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: '{"error":"Unavailable"}',
    }),
  );
  await page.getByLabel("Captain name", { exact: true }).fill("Retry Ada");
  await page.getByRole("button", { name: "Set sail", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Could not launch");
  await expect(page.getByRole("button", { name: "Set sail", exact: true })).toBeEnabled();
  await page.unroute("**/matchmake/**");
  await page.getByRole("button", { name: "Set sail", exact: true }).click();
  await expect(page.locator(".sea-topbar .topbar-status")).toContainText("Connected");
  await page.getByRole("button", { name: "Leave sea", exact: true }).click();
  expect(errors).toEqual([]);
});

test("ends a dropped guest voyage and only rejoins after another explicit launch", async ({
  page,
}) => {
  let connection: WebSocketRoute | undefined;
  let upstream: WebSocketRoute | undefined;
  await page.routeWebSocket(url => url.searchParams.has("sessionId"), socket => {
    connection = socket;
    upstream = socket.connectToServer();
  });
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await join(page, "Rejoin Ada");
  if (!connection || !upstream) throw new Error("Expected a room WebSocket.");
  await Promise.all([
    connection.close({ code: 1001, reason: "Test connection interruption" }),
    upstream.close({ code: 1000, reason: "Test connection interruption" }),
  ]);
  await expect(page.locator(".sea-topbar .topbar-status")).toContainText("Not connected");
  await expect(page.getByRole("alert")).toContainText("Connection lost");
  await page.getByRole("button", { name: "Set sail", exact: true }).click();
  await expect(page.locator(".sea-topbar .topbar-status")).toContainText("Connected");
  await expect(page.locator(".ocean-canvas-stage canvas")).toHaveCount(1);
  await ensureChartToolsOpen(page);
  await expect(page.locator("#fleet li")).toHaveCount(1);
  await page.getByRole("button", { name: "Leave sea", exact: true }).click();
  expect(errors).toEqual([]);
});
