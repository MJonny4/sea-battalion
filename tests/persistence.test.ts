import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@colyseus/sdk";
import type { CaptainProfile, SeaState } from "@seebataillon/shared";
import { GameStore, StoreError } from "../apps/backend/src/db.ts";
import { createGameServer } from "../apps/backend/src/server.ts";

async function until(condition: () => boolean, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error("Timed out waiting for condition.");
    await new Promise(resolve => setTimeout(resolve, 25));
  }
}

async function apiJson<T>(
  baseUrl: string,
  path: string,
  body?: Record<string, unknown>,
  token?: string,
): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = {};
  if (body) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method: body ? "POST" : "GET",
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = (await res.json()) as T;
  return { status: res.status, data };
}

describe("GameStore isolated SQLite rules", () => {
  it("handles account registration, duplicate guards, login and bad credentials", () => {
    const store = new GameStore(":memory:");
    try {
      const reg = store.registerAccount("captain_one", "secret123", "Ada");
      assert.equal(reg.profile.captainName, "Ada");
      assert.equal(reg.profile.gold, 50);
      assert.equal(reg.profile.activeShipId, "ship_cutter");

      assert.throws(
        () => store.registerAccount("CAPTAIN_ONE", "otherpass", "Ada Two"),
        (err: unknown) => err instanceof StoreError && err.code === "USERNAME_TAKEN",
      );

      assert.throws(
        () => store.loginAccount("captain_one", "wrongpass"),
        (err: unknown) => err instanceof StoreError && err.code === "INVALID_CREDENTIALS",
      );

      const login = store.loginAccount("captain_one", "secret123");
      assert.equal(login.profile.accountId, reg.profile.accountId);
      assert.equal(store.getAccountByToken(login.token)?.captainName, "Ada");

      store.logoutToken(login.token);
      assert.equal(store.getAccountByToken(login.token), null);
    } finally {
      store.close();
    }
  });

  it("enforces shipyard rank/gold guards, foundry slot caps, magazine and quest lifecycle", () => {
    const store = new GameStore(":memory:");
    try {
      const { profile } = store.registerAccount("trader_bo", "secret123", "Bo");
      const id = profile.accountId;

      // Starter cutter has 4 slots and 4 iron cannons fitted
      assert.throws(
        () => store.buyCannon(id, "iron_six_pounder"),
        (err: unknown) => err instanceof StoreError && err.code === "SLOTS_FULL",
      );

      // Rank 1 cannot buy Corvette (requires Rank 2)
      assert.throws(
        () => store.buyShip(id, "ship_corvette"),
        (err: unknown) => err instanceof StoreError && err.code === "RANK_REQUIRED",
      );

      // Accept & complete Mate's Commission
      store.acceptQuest(id, "trial_mate");
      store.saveVoyageProgress(id, {
        gold: 95,
        xp: 25,
        rank: 1,
        kills: 1,
        ammo: { chain_shot: 0, incendiary_shot: 0, ap_shot: 0, barbed_harpoon: 0 },
        activeQuest: {
          questId: "trial_mate",
          status: "active",
          npcKills: 1,
          monsterKills: 0,
          glitters: 0,
        },
      });
      const promoted = store.claimQuest(id);
      assert.equal(promoted.rank, 2);
      assert.equal(promoted.gold, 245);
      assert.ok(promoted.completedQuests.includes("trial_mate"));

      // Buy Corvette (200g -> 45g left) and Chain Shot (15g -> 30g left)
      const upgraded = store.buyShip(id, "ship_corvette");
      assert.equal(upgraded.activeShipId, "ship_corvette");
      assert.equal(upgraded.gold, 45);

      const stocked = store.buyAmmo(id, "chain_shot");
      assert.equal(stocked.ammo.chain_shot, 25);
      assert.equal(stocked.gold, 30);

      // Equip back and forth between owned ships
      assert.equal(store.equipShip(id, "ship_cutter").activeShipId, "ship_cutter");
      assert.equal(store.equipShip(id, "ship_corvette").activeShipId, "ship_corvette");

      // Corvette has 8 slots and 4 iron cannons fitted; can buy 1 iron cannon with 45g after earning
      store.saveVoyageProgress(id, {
        gold: 100,
        xp: stocked.xp,
        rank: stocked.rank,
        kills: stocked.kills,
        ammo: stocked.ammo,
        activeQuest: null,
      });
      const armed = store.buyCannon(id, "iron_six_pounder");
      assert.equal(armed.cannons.iron_six_pounder, 5);
    } finally {
      store.close();
    }
  });
});

it("persists earned combat progress, quest promotion, hull and ammo across full server restarts", { timeout: 25_000 }, async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "seebataillon-restart-"));
  const dbPath = join(tempDir, "persist.sqlite");
  let server1 = createGameServer({ dbPath });
  let server2: ReturnType<typeof createGameServer> | null = null;

  try {
    await server1.listen(0, "127.0.0.1");
    const addr1 = server1.transport.server!.address();
    assert.ok(addr1 && typeof addr1 !== "string");
    const url1 = `http://127.0.0.1:${addr1.port}`;

    // Register captain & accept Mate's Commission
    const reg = await apiJson<{ token: string; profile: CaptainProfile }>(
      url1,
      "/api/auth/register",
      { username: "persist_ada", password: "strongpassword", captainName: "Persist Ada" },
    );
    assert.equal(reg.status, 201);
    const token = reg.data.token;

    const acc = await apiJson<{ profile: CaptainProfile }>(
      url1,
      "/api/harbor/quests/accept",
      { questId: "trial_mate" },
      token,
    );
    assert.equal(acc.status, 200);

    // Join SeaRoom with Harbor session token & sink a Reef Skiff
    const room1 = await new Client(url1).joinOrCreate<SeaState>("sea", { token });
    room1.onMessage("combatEvent", () => {});
    room1.onMessage("commandError", () => {});
    await until(() => room1.state?.ships?.has(room1.sessionId) && room1.state.npcs.has("npc_skiff_1"));

    const skiff = room1.state.npcs.get("npc_skiff_1")!;
    room1.send("moveTo", { x: skiff.x - 100, y: skiff.y + 80 });
    room1.send("selectTarget", { targetId: "npc:npc_skiff_1" });
    await until(() => {
      const s = room1.state.ships.get(room1.sessionId)!;
      return s.x > 600 && s.y < 400;
    });
    room1.send("setCombatMode", { mode: "cannon" });
    await until(() => room1.state.ships.get(room1.sessionId)!.kills >= 1, 12_000);
    await room1.leave();

    // Claim Mate's Commission -> Rank 2 & enough Gold for Corvette + Chain Shot
    const claim = await apiJson<{ profile: CaptainProfile }>(url1, "/api/harbor/quests/claim", {}, token);
    assert.equal(claim.status, 200);
    assert.equal(claim.data.profile.rank, 2);
    assert.ok(claim.data.profile.gold >= 215);

    const buyShip = await apiJson<{ profile: CaptainProfile }>(
      url1,
      "/api/harbor/shipyard/buy",
      { shipId: "ship_corvette" },
      token,
    );
    assert.equal(buyShip.status, 200);

    const buyAmmo = await apiJson<{ profile: CaptainProfile }>(
      url1,
      "/api/harbor/magazine/buy-ammo",
      { ammoType: "chain_shot" },
      token,
    );
    assert.equal(buyAmmo.status, 200);

    // Shut down server #1 completely and restart server #2 on the same SQLite file
    await server1.gracefullyShutdown(false);

    server2 = createGameServer({ dbPath });
    await server2.listen(0, "127.0.0.1");
    const addr2 = server2.transport.server!.address();
    assert.ok(addr2 && typeof addr2 !== "string");
    const url2 = `http://127.0.0.1:${addr2.port}`;

    const reloaded = await apiJson<{ profile: CaptainProfile }>(url2, "/api/harbor/profile", undefined, token);
    assert.equal(reloaded.status, 200);
    assert.equal(reloaded.data.profile.rank, 2);
    assert.equal(reloaded.data.profile.activeShipId, "ship_corvette");
    assert.equal(reloaded.data.profile.ammo.chain_shot, 25);

    // Join SeaRoom on server #2 and verify upgraded hull & ammo load straight into RAM state
    const room2 = await new Client(url2).joinOrCreate<SeaState>("sea", { token });
    room2.onMessage("combatEvent", () => {});
    room2.onMessage("commandError", () => {});
    await until(() => room2.state?.ships?.has(room2.sessionId));
    const ship2 = room2.state.ships.get(room2.sessionId)!;
    assert.equal(ship2.shipAssetId, "ship_corvette");
    assert.equal(ship2.maxHp, 220);
    assert.equal(ship2.rank, 2);
    assert.equal(ship2.chainShotCount, 25);
    await room2.leave();
  } finally {
    await server2?.gracefullyShutdown(false).catch(() => {});
    await server1.gracefullyShutdown(false).catch(() => {});
    rmSync(tempDir, { recursive: true, force: true });
  }
});
