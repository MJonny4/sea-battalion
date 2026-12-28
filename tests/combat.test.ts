import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  COMBAT,
  HULL_DAMAGE,
  MAPS,
  MAP_1_1,
  NPC_ARCHETYPES,
  canAttackTarget,
  canBoardTarget,
  computeDamage,
  computeShipStats,
  formatTargetId,
  getHullDamageStage,
  hullDamageSpeedFactor,
  parseTargetId,
  safeHarborRespawnPoint,
  validateBoardCommand,
  validateCombatMode,
  validateRepairToggle,
  validateSelectTarget,
  validateUsePortal,
} from "@seebataillon/shared";

describe("combat validators", () => {
  it("parses and validates target IDs", () => {
    assert.deepEqual(parseTargetId(formatTargetId("npc", "npc_skiff_1")), {
      raw: "npc:npc_skiff_1",
      kind: "npc",
      entityId: "npc_skiff_1",
    });
    assert.equal(parseTargetId("invalid:123"), null);
    assert.equal(parseTargetId("npc:bad id!"), null);
    assert.deepEqual(validateSelectTarget({ targetId: "monster:kelp_1" }), {
      targetId: "monster:kelp_1",
    });
    assert.deepEqual(validateSelectTarget({ targetId: null }), { targetId: null });
    assert.equal(validateSelectTarget({ targetId: "npc:ok", extra: true }), null);
    assert.equal(validateSelectTarget({ targetId: "unknown:1" }), null);
  });

  it("validates combat mode, repair toggle, portals and board commands strictly", () => {
    assert.deepEqual(validateCombatMode({ mode: "cannon" }), { mode: "cannon" });
    assert.deepEqual(validateCombatMode({ mode: "harpoon" }), { mode: "harpoon" });
    assert.deepEqual(validateCombatMode({ mode: "none" }), { mode: "none" });
    assert.equal(validateCombatMode({ mode: "laser" }), null);
    assert.equal(validateCombatMode({ mode: "cannon", dmg: 999 }), null);

    assert.deepEqual(validateRepairToggle({ active: true }), { active: true });
    assert.deepEqual(validateRepairToggle({ active: false }), { active: false });
    assert.equal(validateRepairToggle({ active: "yes" }), null);
    assert.equal(validateRepairToggle({ active: true, extra: 1 }), null);

    assert.deepEqual(validateUsePortal({ portalId: "gate_1_1_east" }), {
      portalId: "gate_1_1_east",
    });
    assert.equal(validateUsePortal({ portalId: "bad id!" }), null);
    assert.equal(validateUsePortal({ portalId: "gate_1_1_east", x: 0 }), null);

    assert.equal(validateBoardCommand({}), true);
    assert.equal(validateBoardCommand(undefined), true);
    assert.equal(validateBoardCommand({ force: true }), false);
  });
});

describe("combat rules", () => {
  it("blocks weapons inside Port Alder safe harbor", () => {
    const inside = { x: 200, y: 500 };
    const outside = { x: 750, y: 500 };
    assert.deepEqual(canAttackTarget(inside, outside, "npc", "cannon", MAP_1_1.islands), {
      ok: false,
      reason: "SAFE_HARBOR",
    });
    assert.deepEqual(canAttackTarget(outside, inside, "ship", "cannon", MAP_1_1.islands), {
      ok: false,
      reason: "SAFE_HARBOR",
    });
  });

  it("enforces cannons for ships, harpoons for monsters, and sector PvP rules", () => {
    const a = { x: 800, y: 500 };
    const b = { x: 900, y: 500 };
    assert.equal(canAttackTarget(a, b, "monster", "cannon", MAP_1_1.islands).ok, false);
    assert.equal(canAttackTarget(a, b, "monster", "harpoon", MAP_1_1.islands).ok, true);
    assert.equal(canAttackTarget(a, b, "npc", "harpoon", MAP_1_1.islands).ok, false);
    assert.equal(canAttackTarget(a, b, "npc", "cannon", MAP_1_1.islands).ok, true);

    assert.deepEqual(canAttackTarget(a, b, "ship", "cannon", MAP_1_1.islands, false), {
      ok: false,
      reason: "PVP_PROTECTED",
    });
    assert.equal(canAttackTarget(a, b, "ship", "cannon", MAP_1_1.islands, true).ok, true);
  });

  it("enforces boarding range, HP threshold, marines, target kind and PvP safety", () => {
    const a = { x: 800, y: 500 };
    const close = { x: 850, y: 500 };
    const far = { x: 950, y: 500 };

    assert.deepEqual(canBoardTarget(a, close, "monster", 20, 100, 10, MAP_1_1.islands, true), {
      ok: false,
      reason: "WRONG_TARGET",
    });
    assert.deepEqual(canBoardTarget(a, close, "npc", 30, 100, 0, MAP_1_1.islands, true), {
      ok: false,
      reason: "NEED_MARINES",
    });
    assert.deepEqual(canBoardTarget(a, close, "npc", 60, 100, 5, MAP_1_1.islands, true), {
      ok: false,
      reason: "TARGET_TOO_STRONG",
    });
    assert.deepEqual(canBoardTarget(a, far, "npc", 30, 100, 5, MAP_1_1.islands, true), {
      ok: false,
      reason: "OUT_OF_RANGE",
    });
    assert.deepEqual(canBoardTarget(a, close, "ship", 30, 100, 5, MAP_1_1.islands, false), {
      ok: false,
      reason: "PVP_PROTECTED",
    });
    assert.equal(canBoardTarget(a, close, "npc", 35, 100, 5, MAP_1_1.islands, false).ok, true);
    assert.equal(canBoardTarget(a, close, "ship", 35, 100, 5, MAP_1_1.islands, true).ok, true);
  });

  it("enforces weapon range and computes gentle damage falloff", () => {
    const a = { x: 800, y: 500 };
    const far = { x: 800 + COMBAT.cannonRange + 20, y: 500 };
    assert.deepEqual(canAttackTarget(a, far, "npc", "cannon", MAP_1_1.islands), {
      ok: false,
      reason: "OUT_OF_RANGE",
    });

    assert.equal(computeDamage(24, 100, 250, 1), 24);
    assert.equal(computeDamage(24, 250, 250, 1), 18);
    assert.ok(computeDamage(1, 250, 250, 0.1) >= 1);
  });

  it("places respawns cleanly outside shoreline and inside safe harbor", () => {
    const port = MAP_1_1.islands[0];
    for (let i = 0; i < 8; i++) {
      const p = safeHarborRespawnPoint(port, i);
      const dist = Math.hypot(p.x - port.x, p.y - port.y);
      assert.ok(dist > port.collisionRadius + 40);
      assert.ok(dist < port.safeZoneRadius);
    }
  });

  it("aggregates crew specialists and ship equipment into ship stats", () => {
    const stats = computeShipStats({
      activeShipId: "ship_cutter",
      cannons: { iron_six_pounder: 4, brass_twelve_pounder: 0 },
      crew: ["cannoneer", "navigator", "quartermaster", "surgeon"],
      marines: 10,
      equipment: {
        sails: "reinforced_linen",
        plating: "copper_sheathing",
        figurehead: "gilded_albatross",
      },
    });
    assert.equal(stats.maxHp, 175); // 120 + 55
    assert.equal(stats.cannonReloadMs, Math.round(COMBAT.cannonReloadMs * 0.85));
    assert.equal(stats.repairPerSecond, Math.round(COMBAT.repairPerSecond * 1.45));
    assert.equal(stats.goldMultiplier, 1.25);
    assert.equal(stats.xpMultiplier, 1.1);
    assert.equal(stats.marines, 10);
    assert.ok(stats.speed > 190);
  });

  it("scales harpoon damage across ship hulls and keeps 2/1 boss spawn clear of North Gate", () => {
    const cutter = computeShipStats({
      activeShipId: "ship_cutter",
      cannons: { iron_six_pounder: 4 },
    });
    const corvette = computeShipStats({
      activeShipId: "ship_corvette",
      cannons: { iron_six_pounder: 4 },
    });
    const dreadnought = computeShipStats({
      activeShipId: "ship_dreadnought",
      cannons: { iron_six_pounder: 4 },
      equipment: { sails: "canvas_sails", plating: "oak_planks", figurehead: "gilded_phoenix" },
    });
    assert.equal(cutter.harpoonDamage, 28);
    assert.equal(corvette.harpoonDamage, 36);
    assert.equal(dreadnought.harpoonDamage, 65);

    const northGateArrival = MAPS["1-2"].portals.find(p => p.targetMapId === "2-1")!;
    const bossSpawn = MAPS["2-1"].eventBossSpawn!;
    const dist = Math.hypot(
      bossSpawn.home.x - northGateArrival.arrivalX,
      bossSpawn.home.y - northGateArrival.arrivalY,
    );
    assert.ok(
      dist > NPC_ARCHETYPES.renegade_commodore.aggroRadius,
      `Expected boss spawn dist (${dist}) > aggroRadius (${NPC_ARCHETYPES.renegade_commodore.aggroRadius})`,
    );
  });

  it("classifies 3-stage hull damage and scales speed cleanly", () => {
    assert.equal(getHullDamageStage(100, 100), "normal");
    assert.equal(hullDamageSpeedFactor(100, 100), 1);

    assert.equal(getHullDamageStage(51, 100), "normal");
    assert.equal(getHullDamageStage(50, 100), "damaged");
    assert.equal(hullDamageSpeedFactor(50, 100), HULL_DAMAGE.damagedSpeedFactor);

    assert.equal(getHullDamageStage(26, 100), "damaged");
    assert.equal(getHullDamageStage(25, 100), "demasted");
    assert.equal(hullDamageSpeedFactor(25, 100), HULL_DAMAGE.demastedSpeedFactor);

    assert.equal(getHullDamageStage(10, 100), "demasted");
    assert.equal(hullDamageSpeedFactor(10, 100), HULL_DAMAGE.demastedSpeedFactor);

    assert.equal(getHullDamageStage(50, 0), "normal");
    assert.equal(hullDamageSpeedFactor(50, 0), 1);
  });
});
