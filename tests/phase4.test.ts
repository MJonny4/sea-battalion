import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { test } from "node:test";
import { Client } from "@colyseus/sdk";
import {
  AMMO_CATALOG,
  COMBAT,
  ISLAND_TOWER_TYPES,
  computeShipStats,
  emptyCannons,
  formatTargetId,
  validateActionItemUse,
  validateCastleUpgrade,
  validateGemEquip,
  validateTowerBuild,
  type CombatEvent,
  type SeaState,
  type SectorAnnouncement,
} from "@seebataillon/shared";
import { GameStore, StoreError } from "../apps/backend/src/db.ts";
import { createGameServer } from "../apps/backend/src/server.ts";

function wait(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

test("Phase 4 shared rules: reload floor, specialty cannons, 5-tier harpoons, castles, gems & validators", () => {
  // Validators accept clean payloads and reject forged/mismatched payloads
  assert.deepEqual(validateActionItemUse({ itemId: "black_gunpowder" }), {
    itemId: "black_gunpowder",
  });
  assert.equal(validateActionItemUse({ itemId: "nuke" }), null);
  assert.equal(validateActionItemUse({ itemId: "swiftwind", extra: 1 }), null);

  assert.deepEqual(validateCastleUpgrade({ section: "wardhouse", moduleId: "aegis_condenser" }), {
    section: "wardhouse",
    moduleId: "aegis_condenser",
  });
  assert.equal(validateCastleUpgrade({ section: "forecastle", moduleId: "aegis_condenser" }), null);

  assert.deepEqual(validateGemEquip({ slot: "offense_1", gemId: "gem_ruby_1" }), {
    slot: "offense_1",
    gemId: "gem_ruby_1",
  });
  assert.equal(validateGemEquip({ slot: "defense_1", gemId: "gem_ruby_1" }), null);

  assert.deepEqual(
    validateTowerBuild({ territoryId: "marrow_beacon", slot: 0, towerType: "offensive" }),
    { territoryId: "marrow_beacon", slot: 0, towerType: "offensive" },
  );
  assert.equal(
    validateTowerBuild({ territoryId: "marrow_beacon", slot: 3, towerType: "offensive" }),
    null,
  );

  // 5-tier harpoon ladder monotonically increases damage multiplier
  assert.ok(AMMO_CATALOG.copper_harpoon.damageMultiplier < AMMO_CATALOG.lead_harpoon.damageMultiplier);
  assert.ok(AMMO_CATALOG.lead_harpoon.damageMultiplier < AMMO_CATALOG.barbed_harpoon.damageMultiplier);
  assert.ok(AMMO_CATALOG.barbed_harpoon.damageMultiplier < AMMO_CATALOG.iron_harpoon.damageMultiplier);
  assert.ok(AMMO_CATALOG.iron_harpoon.damageMultiplier < AMMO_CATALOG.steel_harpoon.damageMultiplier);

  // Hard 1500ms cannon reload floor holds even with Cannoneer + Powder Hoist L3 + 8 Rapid Culverins
  const stats = computeShipStats({
    activeShipId: "ship_corvette",
    cannons: { ...emptyCannons(0), rapid_culverin: 8 },
    crew: ["cannoneer"],
    castles: {
      forecastle: { moduleId: "powder_hoist", level: 3 },
      wardhouse: { moduleId: "aegis_condenser", level: 2 },
    },
    equippedGems: {
      offense_1: "gem_ruby_1",
      offense_2: "gem_amber_1",
      defense_1: "gem_sapphire_1",
      special: "gem_emerald_1",
    },
    boardingGear: ["boarding_axes", "boarding_flintlocks"],
    marines: 10,
    completedQuests: ["trial_ensign"],
  });
  assert.equal(stats.cannonReloadMs, COMBAT.minCannonReloadMs);
  assert.equal(stats.cannonSlots, 9); // Corvette 8 + trial_ensign 1
  assert.equal(stats.maxVp, 110 + 55); // Aegis L2 + Sapphire I
  assert.ok(stats.vpRegenPerSecond >= 16);
  assert.equal(stats.boardingAttack, 25 + 10 * (2 + 2 + 3));
  assert.equal(stats.boardingGoldMultiplier, 1.25);
});

test("GameStore persists castles, gems (duplicate-stat guard), boarding gear, action items & island towers", () => {
  const store = new GameStore(":memory:");
  try {
    const a = store.registerAccount("p4_adm", "secret123", "Admiral P4");
    const b = store.registerAccount("p4_mate", "secret123", "Mate P4");
    const idA = a.profile.accountId;

    store.saveVoyageProgress(idA, {
      gold: 2500,
      doubloons: 100,
      xp: 0,
      rank: 1,
      kills: 0,
      ammo: {},
      activeQuest: null,
    });

    // Castles upgrade L1 -> L2 -> L3 (Wardhouse L3 costs 20 Db)
    let p = store.upgradeCastle(idA, "wardhouse", "aegis_condenser");
    assert.equal(p.castles.wardhouse?.level, 1);
    p = store.upgradeCastle(idA, "wardhouse", "aegis_condenser");
    assert.equal(p.castles.wardhouse?.level, 2);
    const dbBefore = p.doubloons;
    p = store.upgradeCastle(idA, "wardhouse", "aegis_condenser");
    assert.equal(p.castles.wardhouse?.level, 3);
    assert.equal(p.doubloons, dbBefore - 20);

    // Gems: buy Ruby I (auto-equips offense_1), buy Ruby II (duplicate stat -> NOT auto-equipped, manual equip rejected!)
    p = store.buyGem(idA, "gem_ruby_1");
    assert.equal(p.equippedGems.offense_1, "gem_ruby_1");
    p = store.buyGem(idA, "gem_ruby_2");
    assert.equal(p.equippedGems.offense_2, undefined);
    assert.throws(
      () => store.equipGem(idA, "offense_2", "gem_ruby_2"),
      (err: unknown) => err instanceof StoreError && err.code === "DUPLICATE_STAT",
    );

    // Boarding gear & action items
    p = store.buyBoardingGear(idA, "boarding_axes");
    assert.ok(p.boardingGear.includes("boarding_axes"));
    p = store.buyActionItem(idA, "dragonfire_rocket");
    assert.equal(p.actionItems.dragonfire_rocket, 3);
    p = store.buyAmmo(idA, "steel_harpoon");
    assert.equal(p.ammo.steel_harpoon, 15);

    // Battalion tower build guards (owner + Commander only)
    const { guild } = store.createGuild(idA, { name: "Bastion Guard", tag: "BAST" });
    store.joinGuild(b.profile.accountId, guild.id);
    store.donateToGuild(idA, { amount: 500 });
    store.setTerritoryOwner("marrow_beacon", "2-1", "Sovereign Shoal Beacon", guild.id, "BAST", "Bastion Guard");

    assert.throws(
      () =>
        store.buildTerritoryTower(b.profile.accountId, {
          territoryId: "marrow_beacon",
          slot: 0,
          towerType: "defensive",
        }),
      /Commander/i,
    );

    const built = store.buildTerritoryTower(idA, {
      territoryId: "marrow_beacon",
      slot: 0,
      towerType: "defensive",
    });
    assert.equal(built.guild.treasuryGold, 500 - ISLAND_TOWER_TYPES.defensive.cost);
    const terr = store.getTerritory("marrow_beacon");
    assert.equal(terr?.towers.length, 1);
    assert.equal(terr?.towers[0].maxHp, ISLAND_TOWER_TYPES.defensive.maxHp);
  } finally {
    store.close();
  }
});

test("SeaRoom: cooperative damage-share, Sector Admiral trigger, Action Items, VP Shield & Tower conquest", { timeout: 30_000 }, async () => {
  const port = 2601;
  const server = createGameServer({
    dbPath: ":memory:",
    eventBossDelayMs: 120_000,
    admiralKillsRequired: 1,
  });
  await server.listen(port, "127.0.0.1");
  try {
    const base = `http://127.0.0.1:${port}`;
    const regA = await fetch(`${base}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "p4_cap_a", password: "password123", captainName: "Cap A" }),
    });
    const { token: tokenA } = (await regA.json()) as { token: string };

    // Stock Black Gunpowder (25g) and Swiftwind (20g) from starting 50g
    assert.equal(
      (
        await fetch(`${base}/api/harbor/foundry/buy-action-item`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenA}` },
          body: JSON.stringify({ itemId: "black_gunpowder" }),
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await fetch(`${base}/api/harbor/foundry/buy-action-item`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenA}` },
          body: JSON.stringify({ itemId: "swiftwind" }),
        })
      ).status,
      200,
    );

    const clientA = new Client(base);
    const clientB = new Client(base);
    const roomA = await clientA.joinOrCreate<SeaState>("sea", { token: tokenA });
    const roomB = await clientB.joinOrCreate<SeaState>("sea", { name: "Cap B" });

    const notices: SectorAnnouncement[] = [];
    const actions: CombatEvent[] = [];
    const lootsA: CombatEvent[] = [];
    const lootsB: CombatEvent[] = [];
    roomA.onMessage("sectorAnnouncement", (a: SectorAnnouncement) => notices.push(a));
    roomA.onMessage("combatEvent", (ev: CombatEvent) => {
      if (ev.type === "action") actions.push(ev);
      if (ev.type === "loot" && ev.sessionId === roomA.sessionId) lootsA.push(ev);
    });
    roomA.onMessage("commandError", () => {});
    roomB.onMessage("combatEvent", (ev: CombatEvent) => {
      if (ev.type === "loot" && ev.sessionId === roomB.sessionId) lootsB.push(ev);
    });
    roomB.onMessage("commandError", () => {});

    await wait(250);
    // Activate Black Gunpowder buff
    roomA.send("useActionItem", { itemId: "black_gunpowder" });
    await wait(200);
    assert.equal(roomA.state.ships.get(roomA.sessionId)?.activeBuffs, "powder");
    assert.equal(roomA.state.ships.get(roomA.sessionId)?.gunpowderCount, 4);
    assert.ok(actions.some(a => a.type === "action" && a.itemId === "black_gunpowder"));

    // Co-op kill Reef Skiff 1 -> both captains earn shared Gold/XP & Sector Admiral spawns (killsRequired = 1)
    const skiff = roomA.state.npcs.get("npc_skiff_1");
    assert.ok(skiff);
    roomA.send("moveTo", { x: skiff.x - 95, y: skiff.y + 40 });
    roomB.send("moveTo", { x: skiff.x - 95, y: skiff.y - 40 });
    roomA.send("selectTarget", { targetId: formatTargetId("npc", "npc_skiff_1") });
    roomB.send("selectTarget", { targetId: formatTargetId("npc", "npc_skiff_1") });

    let admiralSpawned = false;
    for (let i = 0; i < 60; i++) {
      await wait(250);
      const npc = roomA.state.npcs.get("npc_skiff_1");
      if (npc) {
        const sA = roomA.state.ships.get(roomA.sessionId)!;
        const sB = roomB.state.ships.get(roomB.sessionId)!;
        if (Math.hypot(npc.x - sA.x, npc.y - sA.y) <= 210) {
          roomA.send("setCombatMode", { mode: "cannon" });
        }
        if (Math.hypot(npc.x - sB.x, npc.y - sB.y) <= 210) {
          roomB.send("setCombatMode", { mode: "cannon" });
        }
      }
      if (roomA.state.npcs.has("npc_sector_admiral")) {
        admiralSpawned = true;
        break;
      }
    }

    assert.equal(admiralSpawned, true, "Expected kill-triggered Sector Admiral to spawn");
    assert.ok(notices.some(n => n.message.includes("Sector Admiral Alert")));
    assert.ok(lootsA.length >= 1, "Expected Captain A to receive bounty loot");
    assert.ok(lootsB.length >= 1, "Expected Captain B to receive damage-share loot");

    await roomA.leave();
    await roomB.leave();
  } finally {
    await server.gracefullyShutdown(false);
  }
});

test("SeaRoom: Battalion Island Towers persist, block passive capture, fire, and transfer on fall", { timeout: 25_000 }, async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "seebataillon-p4-towers-"));
  const dbPath = join(tempDir, "towers.sqlite");
  const port = 2602;
  const seedStore = new GameStore(dbPath);
  const def = seedStore.registerAccount("def_p4", "password123", "Defender");
  const atk = seedStore.registerAccount("atk_p4", "password123", "Attacker");
  seedStore.saveVoyageProgress(def.profile.accountId, {
    gold: 600,
    doubloons: 100,
    xp: 0,
    rank: 1,
    kills: 0,
    ammo: {},
    activeQuest: null,
  });
  seedStore.saveVoyageProgress(atk.profile.accountId, {
    gold: 2000,
    doubloons: 100,
    xp: 200,
    rank: 3,
    kills: 0,
    ammo: { repair_shot: 10, wardbreaker_shot: 10 },
    actionItems: { emergency_patch: 3, contact_mine: 3, dragonfire_rocket: 3 },
    activeQuest: null,
  });
  seedStore.buyShip(atk.profile.accountId, "ship_frigate");
  seedStore.buyCannon(atk.profile.accountId, "brass_twelve_pounder");
  seedStore.buyCannon(atk.profile.accountId, "brass_twelve_pounder");
  seedStore.upgradeCastle(atk.profile.accountId, "wardhouse", "aegis_condenser");
  const { guild: defGuild } = seedStore.createGuild(def.profile.accountId, {
    name: "Iron Wall",
    tag: "WALL",
  });
  seedStore.donateToGuild(def.profile.accountId, { amount: 200 });
  seedStore.setTerritoryOwner(
    "marrow_beacon",
    "2-1",
    "Sovereign Shoal Beacon",
    defGuild.id,
    "WALL",
    "Iron Wall",
  );
  seedStore.buildTerritoryTower(def.profile.accountId, {
    territoryId: "marrow_beacon",
    slot: 0,
    towerType: "offensive",
  });
  seedStore.createGuild(atk.profile.accountId, { name: "Sea Wolves", tag: "WOLF" });
  seedStore.close();

  const server = createGameServer({ dbPath, eventBossDelayMs: 120_000 });
  await server.listen(port, "127.0.0.1");
  try {
    const base = `http://127.0.0.1:${port}`;
    const tokDef = (
      await (
        await fetch(`${base}/api/auth/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username: "def_p4", password: "password123" }),
        })
      ).json()
    ).token as string;
    const tokAtk = (
      await (
        await fetch(`${base}/api/auth/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username: "atk_p4", password: "password123" }),
        })
      ).json()
    ).token as string;

    // Treasury is now 50g (< 150g defensive tower) -> 400 INSUFFICIENT_TREASURY
    const badBuild = await fetch(`${base}/api/harbor/guilds/build-tower`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokDef}` },
      body: JSON.stringify({ territoryId: "marrow_beacon", slot: 1, towerType: "defensive" }),
    });
    assert.equal(badBuild.status, 400);

    const clientAtk = new Client(base);
    const roomAtk = await clientAtk.joinOrCreate<SeaState>("sea_2-1", { token: tokAtk });
    const shots: CombatEvent[] = [];
    const notices: SectorAnnouncement[] = [];
    roomAtk.onMessage("combatEvent", (ev: CombatEvent) => {
      if (ev.type === "shot") shots.push(ev);
    });
    roomAtk.onMessage("sectorAnnouncement", (n: SectorAnnouncement) => notices.push(n));
    roomAtk.onMessage("commandError", () => {});

    await wait(250);
    // Built tower loaded into SeaState.towers
    const towerId = "marrow_beacon_0";
    assert.equal(roomAtk.state.towers.has(towerId), true, "Expected standing defense tower");
    const ownAtk = roomAtk.state.ships.get(roomAtk.sessionId)!;
    assert.equal(ownAtk.maxVp, 55, "Expected Aegis Ward Condenser Lv.1 VP Shield");
    assert.equal(ownAtk.vp, 55);

    const tower = roomAtk.state.towers.get(towerId)!;
    roomAtk.send("moveTo", { x: tower.x - 100, y: tower.y });
    roomAtk.send("selectTarget", { targetId: formatTargetId("tower", towerId) });
    roomAtk.send("setCombatMode", { mode: "cannon" });

    // Sail in range, verify tower blocks passive capture & fires into VP Shield, then falls to attacker
    let fell = false;
    let sawTowerShot = false;
    for (let i = 0; i < 65; i++) {
      await wait(250);
      if (shots.some(s => s.type === "shot" && s.targetId === formatTargetId("ship", roomAtk.sessionId))) {
        sawTowerShot = true;
      }
      if (roomAtk.state.towers.has(towerId)) {
        const s = roomAtk.state.ships.get(roomAtk.sessionId)!;
        if (Math.hypot(tower.x - s.x, tower.y - s.y) <= 240) {
          roomAtk.send("setCombatMode", { mode: "cannon" });
          roomAtk.send("useActionItem", { itemId: "dragonfire_rocket" });
        }
      } else {
        fell = true;
        break;
      }
    }

    assert.equal(sawTowerShot, true, "Expected defense tower to fire at hostile ship");
    assert.equal(
      shots.some(s => s.type === "shot" && (s.vpDamage ?? 0) > 0),
      true,
      "Expected Wardhouse VP Shield to absorb incoming tower damage",
    );
    assert.equal(fell, true, "Expected hostile ship to destroy the defense tower");
    assert.equal(roomAtk.state.territoryOwnerTag, "WOLF", "Expected [WOLF] to conquer island after last tower fell");
    assert.ok(notices.some(n => n.message.includes("conquered")));

    await roomAtk.leave();
  } finally {
    await server.gracefullyShutdown(false);
    rmSync(tempDir, { recursive: true, force: true });
  }
});
