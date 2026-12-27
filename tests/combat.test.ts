import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  COMBAT,
  MAP_1_1,
  canAttackTarget,
  computeDamage,
  formatTargetId,
  parseTargetId,
  safeHarborRespawnPoint,
  validateCombatMode,
  validateRepairToggle,
  validateSelectTarget,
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

  it("validates combat mode and repair toggle strictly", () => {
    assert.deepEqual(validateCombatMode({ mode: "cannon" }), { mode: "cannon" });
    assert.deepEqual(validateCombatMode({ mode: "harpoon" }), { mode: "harpoon" });
    assert.deepEqual(validateCombatMode({ mode: "none" }), { mode: "none" });
    assert.equal(validateCombatMode({ mode: "laser" }), null);
    assert.equal(validateCombatMode({ mode: "cannon", dmg: 999 }), null);

    assert.deepEqual(validateRepairToggle({ active: true }), { active: true });
    assert.deepEqual(validateRepairToggle({ active: false }), { active: false });
    assert.equal(validateRepairToggle({ active: "yes" }), null);
    assert.equal(validateRepairToggle({ active: true, extra: 1 }), null);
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

  it("enforces cannons for ships and harpoons for sea monsters", () => {
    const a = { x: 800, y: 500 };
    const b = { x: 900, y: 500 };
    assert.equal(canAttackTarget(a, b, "monster", "cannon", MAP_1_1.islands).ok, false);
    assert.equal(canAttackTarget(a, b, "monster", "harpoon", MAP_1_1.islands).ok, true);
    assert.equal(canAttackTarget(a, b, "npc", "harpoon", MAP_1_1.islands).ok, false);
    assert.equal(canAttackTarget(a, b, "npc", "cannon", MAP_1_1.islands).ok, true);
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
});
