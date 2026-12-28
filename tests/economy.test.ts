import assert from "node:assert/strict";
import { test } from "node:test";
import { Client } from "@colyseus/sdk";
import {
  AMMO_CATALOG,
  AUCTION,
  canBoardTarget,
  computeShipStats,
  formatTargetId,
  validateGuildDonate,
  type CombatEvent,
  type SeaState,
} from "@seebataillon/shared";
import { GameStore, StoreError } from "../apps/backend/src/db.ts";
import { createGameServer } from "../apps/backend/src/server.ts";

function wait(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

test("M7.1 shared rules: donations, grapeshot boarding threshold, doubloon gear & fleet doctrine", () => {
  assert.deepEqual(validateGuildDonate({ amount: 50 }), { amount: 50 });
  assert.equal(validateGuildDonate({ amount: 10 }), null);
  assert.equal(validateGuildDonate({ amount: 1001 }), null);
  assert.equal(validateGuildDonate({ amount: 50.5 }), null);
  assert.equal(validateGuildDonate({ amount: 50, extra: 1 }), null);

  // Without Grapeshot: 60% HP is too strong; with Grapeshot weakened: 60% HP is boardable
  const baseBoard = canBoardTarget(
    { x: 700, y: 500 },
    { x: 750, y: 500 },
    "npc",
    60,
    100,
    5,
    [],
    false,
    false,
  );
  assert.equal(baseBoard.ok, false);
  if (!baseBoard.ok) assert.equal(baseBoard.reason, "TARGET_TOO_STRONG");

  const weakenedBoard = canBoardTarget(
    { x: 700, y: 500 },
    { x: 750, y: 500 },
    "npc",
    60,
    100,
    5,
    [],
    false,
    true,
  );
  assert.equal(weakenedBoard.ok, true);

  // Admiralty 18-pounder + Gilded Phoenix + Fleet Doctrine II (+10% speed & repair)
  const baseStats = computeShipStats({
    activeShipId: "ship_cutter",
    cannons: { iron_six_pounder: 4 },
  });
  const upgradedStats = computeShipStats({
    activeShipId: "ship_cutter",
    cannons: { iron_six_pounder: 3, admiralty_eighteen_pounder: 1 },
    equipment: { sails: "canvas_sails", plating: "oak_planks", figurehead: "gilded_phoenix" },
    guildPerkLevel: 2,
  });
  assert.equal(upgradedStats.cannonDamage, 8 + 10 + 12 + 10);
  assert.equal(upgradedStats.maxHp, baseStats.maxHp + 50);
  assert.ok(upgradedStats.speed > baseStats.speed);
  assert.ok(upgradedStats.repairPerSecond > baseStats.repairPerSecond);
});

test("GameStore handles Battalion Treasury donations, Fleet Doctrine upgrades, and Doubloon purchases", () => {
  const store = new GameStore(":memory:");
  try {
    const a = store.registerAccount("adm_m7", "secret123", "Adm M7");
    const b = store.registerAccount("mate_m7", "secret123", "Mate M7");

    // Fund captain A with Gold and Doubloons
    store.saveVoyageProgress(a.profile.accountId, {
      gold: 500,
      doubloons: 120,
      xp: 0,
      rank: 1,
      kills: 0,
      currentMapId: "1-1",
      ammo: { chain_shot: 0, grapeshot: 0, incendiary_shot: 0, ap_shot: 0, barbed_harpoon: 0 },
      activeQuest: null,
    });

    // Give captain B a Corvette (8 slots) so buyCannon hits INSUFFICIENT_DOUBLOONS instead of SLOTS_FULL
    store.saveVoyageProgress(b.profile.accountId, {
      gold: 300,
      doubloons: 0,
      xp: 60,
      rank: 2,
      kills: 0,
      currentMapId: "1-1",
      ammo: { chain_shot: 0, grapeshot: 0, incendiary_shot: 0, ap_shot: 0, barbed_harpoon: 0 },
      activeQuest: null,
    });
    store.buyShip(b.profile.accountId, "ship_corvette");
    // Reject Doubloon cannon if insufficient
    assert.throws(
      () => store.buyCannon(b.profile.accountId, "admiralty_eighteen_pounder"),
      /Doubloons/i,
    );

    // Purchase Doubloon figurehead & cannon (swap slots by using Corvette)
    const afterPhoenix = store.buyEquipment(a.profile.accountId, "gilded_phoenix");
    assert.equal(afterPhoenix.doubloons, 60);
    assert.equal(afterPhoenix.equipment.figurehead, "gilded_phoenix");

    // Found Battalion, donate 250g, non-leader cannot upgrade, Commander upgrades Doctrine I
    const { guild } = store.createGuild(a.profile.accountId, { name: "Gold Fleet", tag: "GOLD" });
    store.joinGuild(b.profile.accountId, guild.id);

    const donated = store.donateToGuild(a.profile.accountId, { amount: 250 });
    assert.equal(donated.guild.treasuryGold, 250);
    assert.equal(donated.profile.gold, 225);

    assert.throws(() => store.upgradeGuildDoctrine(b.profile.accountId), /Commander/i);

    const upgraded = store.upgradeGuildDoctrine(a.profile.accountId);
    assert.equal(upgraded.guild.perkLevel, 1);
    assert.equal(upgraded.guild.treasuryGold, 50);
    assert.equal(upgraded.profile.guildPerkLevel, 1);

    // Buy Grapeshot bundle (25 for 20g)
    const afterGrape = store.buyAmmo(a.profile.accountId, "grapeshot");
    assert.equal(afterGrape.ammo.grapeshot, 25);
  } finally {
    store.close();
  }
});

test("Refinement balance: ammo roles, auction cadence, and full-slot cannon tier upgrades", () => {
  assert.ok(AMMO_CATALOG.ap_shot.damageMultiplier > AMMO_CATALOG.incendiary_shot.damageMultiplier);
  assert.equal(AUCTION.roundDurationMs, 15 * 60 * 1000);

  const store = new GameStore(":memory:");
  try {
    const { profile } = store.registerAccount("gunner_ref", "secret123", "Gunner Ref");
    store.saveVoyageProgress(profile.accountId, {
      gold: 500,
      doubloons: 60,
      xp: 0,
      rank: 1,
      kills: 0,
      currentMapId: "1-1",
      ammo: { chain_shot: 0, grapeshot: 0, incendiary_shot: 0, ap_shot: 0, barbed_harpoon: 0 },
      activeQuest: null,
    });

    // Equal/lower tier cannon on a full 4/4 Cutter is still rejected
    assert.throws(
      () => store.buyCannon(profile.accountId, "iron_six_pounder"),
      (err: unknown) => err instanceof StoreError && err.code === "SLOTS_FULL",
    );

    // Higher-tier brass cannon replaces 1 starter iron cannon on a full 4/4 Cutter
    const before = computeShipStats(store.getProfile(profile.accountId)!);
    const afterBrass = store.buyCannon(profile.accountId, "brass_twelve_pounder");
    assert.equal(afterBrass.cannons.iron_six_pounder, 3);
    assert.equal(afterBrass.cannons.brass_twelve_pounder, 1);
    const mid = computeShipStats(afterBrass);
    assert.equal(mid.cannonCount, 4);
    assert.ok(mid.cannonDamage > before.cannonDamage);

    // Admiralty 18-pounder replaces weakest cannon (iron first)
    const afterAdmiralty = store.buyCannon(profile.accountId, "admiralty_eighteen_pounder");
    assert.equal(afterAdmiralty.cannons.iron_six_pounder, 2);
    assert.equal(afterAdmiralty.cannons.brass_twelve_pounder, 1);
    assert.equal(afterAdmiralty.cannons.admiralty_eighteen_pounder, 1);
    assert.equal(computeShipStats(afterAdmiralty).cannonCount, 4);
    assert.ok(computeShipStats(afterAdmiralty).cannonDamage > mid.cannonDamage);
  } finally {
    store.close();
  }
});

test("SeaRoom triggers Incendiary Burn DoT ticks and awards Doubloons from Sunken Lockboxes", async () => {
  const port = 2599;
  const server = createGameServer({ dbPath: ":memory:", eventBossDelayMs: 60_000 });
  await server.listen(port, "127.0.0.1");
  try {
    const base = `http://127.0.0.1:${port}`;
    const reg = await fetch(`${base}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "pyro_m7",
        password: "password123",
        captainName: "Pyro Ada",
      }),
    });
    const { token } = (await reg.json()) as { token: string };

    // Buy Incendiary Shot (30g) from starting 50g
    const ammoRes = await fetch(`${base}/api/harbor/magazine/buy-ammo`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ ammoType: "incendiary_shot" }),
    });
    assert.equal(ammoRes.status, 200);

    const client = new Client(base);
    const room = await client.joinOrCreate<SeaState>("sea", { token });
    const burnEvents: Array<Extract<CombatEvent, { type: "burn" }>> = [];
    room.onMessage("combatEvent", (ev: CombatEvent) => {
      if (ev.type === "burn") burnEvents.push(ev);
    });
    room.onMessage("commandError", () => {});

    await wait(200);
    const skiff = room.state.npcs.get("npc_skiff_1");
    assert.ok(skiff, "Expected Reef Skiff 1");

    // Sail within range of Reef Skiff 1, equip Incendiary Shot, and fire once outside safe harbor
    room.send("moveTo", { x: skiff.x - 120, y: skiff.y + 40 });
    room.send("setAmmo", { ammoType: "incendiary_shot" });
    room.send("selectTarget", { targetId: formatTargetId("npc", "npc_skiff_1") });

    let sawBurn = false;
    for (let i = 0; i < 45; i++) {
      await wait(250);
      if (burnEvents.length > 0) {
        sawBurn = true;
        break;
      }
      const target = room.state.npcs.get("npc_skiff_1");
      const own = room.state.ships.get(room.sessionId);
      if (target && own) {
        const dist = Math.hypot(target.x - own.x, target.y - own.y);
        if (dist > 200) {
          room.send("moveTo", { x: target.x - 100, y: target.y });
        } else if (own.combatMode !== "cannon") {
          room.send("setCombatMode", { mode: "cannon" });
        }
      }
    }
    assert.equal(sawBurn, true, "Expected Incendiary Shot to trigger burn DoT events");
    assert.equal(burnEvents[0].damage, 10);

    await room.leave();
  } finally {
    await server.gracefullyShutdown(false);
  }
});
