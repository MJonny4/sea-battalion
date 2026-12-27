import type { IslandObstacle, Point } from "./index.js";

export type TargetKind = "ship" | "npc" | "monster";
export type CombatMode = "none" | "cannon" | "harpoon";
export type NpcArchetypeId = "reef_skiff" | "salt_raider";
export type MonsterArchetypeId = "kelp_stalker";

export const COMBAT = {
  cannonRange: 250,
  cannonReloadMs: 1800,
  harpoonRange: 230,
  harpoonReloadMs: 1600,
  baseMaxHp: 120,
  baseCannonDamage: 24,
  baseHarpoonDamage: 28,
  repairPerSecond: 18,
  repairCombatLockMs: 3000,
  glitterPickupRadius: 42,
  glitterLifetimeMs: 60000,
  npcRespawnMs: 12000,
  monsterRespawnMs: 15000,
  worldGlitterTarget: 6,
  playerKillXp: 40,
} as const;

export interface NpcArchetype {
  id: NpcArchetypeId;
  name: string;
  assetId: "npc_raider";
  tier: 1 | 2;
  maxHp: number;
  speed: number;
  damage: number;
  range: number;
  reloadMs: number;
  aggroRadius: number;
  leashRadius: number;
  goldReward: number;
  xpReward: number;
  aggressive: boolean;
}

export const NPC_ARCHETYPES: Record<NpcArchetypeId, NpcArchetype> = {
  reef_skiff: {
    id: "reef_skiff",
    name: "Reef Skiff",
    assetId: "npc_raider",
    tier: 1,
    maxHp: 75,
    speed: 95,
    damage: 10,
    range: 200,
    reloadMs: 2400,
    aggroRadius: 0,
    leashRadius: 360,
    goldReward: 35,
    xpReward: 25,
    aggressive: false,
  },
  salt_raider: {
    id: "salt_raider",
    name: "Salt-Tooth Raider",
    assetId: "npc_raider",
    tier: 2,
    maxHp: 135,
    speed: 115,
    damage: 16,
    range: 220,
    reloadMs: 2100,
    aggroRadius: 220,
    leashRadius: 420,
    goldReward: 75,
    xpReward: 55,
    aggressive: true,
  },
};

export interface MonsterArchetype {
  id: MonsterArchetypeId;
  name: string;
  assetId: "monster_serpent";
  maxHp: number;
  speed: number;
  damage: number;
  range: number;
  reloadMs: number;
  aggroRadius: number;
  leashRadius: number;
  goldReward: number;
  xpReward: number;
}

export const MONSTER_ARCHETYPES: Record<MonsterArchetypeId, MonsterArchetype> = {
  kelp_stalker: {
    id: "kelp_stalker",
    name: "Kelp Stalker",
    assetId: "monster_serpent",
    maxHp: 110,
    speed: 105,
    damage: 14,
    range: 170,
    reloadMs: 2200,
    aggroRadius: 0,
    leashRadius: 380,
    goldReward: 60,
    xpReward: 45,
  },
};

export interface ParsedTargetId {
  raw: string;
  kind: TargetKind;
  entityId: string;
}

const TARGET_ID_PATTERN = /^(ship|npc|monster):([A-Za-z0-9_-]{1,48})$/;

export function formatTargetId(kind: TargetKind, entityId: string): string {
  return `${kind}:${entityId}`;
}

export function parseTargetId(targetId: string): ParsedTargetId | null {
  if (typeof targetId !== "string") return null;
  const match = TARGET_ID_PATTERN.exec(targetId);
  if (!match) return null;
  return {
    raw: targetId,
    kind: match[1] as TargetKind,
    entityId: match[2],
  };
}

export function validateSelectTarget(value: unknown): { targetId: string | null } | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const keys = Object.keys(input);
  if (keys.length !== 1 || keys[0] !== "targetId") return null;
  if (input.targetId === null) return { targetId: null };
  if (typeof input.targetId !== "string") return null;
  if (!parseTargetId(input.targetId)) return null;
  return { targetId: input.targetId };
}

export function validateCombatMode(value: unknown): { mode: CombatMode } | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const keys = Object.keys(input);
  if (keys.length !== 1 || keys[0] !== "mode") return null;
  if (input.mode !== "cannon" && input.mode !== "harpoon" && input.mode !== "none") return null;
  return { mode: input.mode };
}

export function validateRepairToggle(value: unknown): { active: boolean } | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const keys = Object.keys(input);
  if (keys.length !== 1 || keys[0] !== "active") return null;
  if (typeof input.active !== "boolean") return null;
  return { active: input.active };
}

export type AttackBlockReason =
  | "INVALID_MODE"
  | "WRONG_WEAPON"
  | "SAFE_HARBOR"
  | "OUT_OF_RANGE";

export function isPointInSafeHarbor(point: Point, islands: readonly IslandObstacle[]): boolean {
  for (const island of islands) {
    if (Math.hypot(point.x - island.x, point.y - island.y) <= island.safeZoneRadius) {
      return true;
    }
  }
  return false;
}

export function canAttackTarget(
  attackerPos: Point,
  targetPos: Point,
  targetKind: TargetKind,
  mode: CombatMode,
  islands: readonly IslandObstacle[],
): { ok: true; distance: number; maxRange: number } | { ok: false; reason: AttackBlockReason } {
  if (mode !== "cannon" && mode !== "harpoon") {
    return { ok: false, reason: "INVALID_MODE" };
  }
  if (targetKind === "monster" && mode !== "harpoon") {
    return { ok: false, reason: "WRONG_WEAPON" };
  }
  if ((targetKind === "ship" || targetKind === "npc") && mode !== "cannon") {
    return { ok: false, reason: "WRONG_WEAPON" };
  }
  if (isPointInSafeHarbor(attackerPos, islands) || isPointInSafeHarbor(targetPos, islands)) {
    return { ok: false, reason: "SAFE_HARBOR" };
  }
  const distance = Math.hypot(targetPos.x - attackerPos.x, targetPos.y - attackerPos.y);
  const maxRange = mode === "harpoon" ? COMBAT.harpoonRange : COMBAT.cannonRange;
  if (distance > maxRange) {
    return { ok: false, reason: "OUT_OF_RANGE" };
  }
  return { ok: true, distance, maxRange };
}

export function computeDamage(
  baseDamage: number,
  distance: number,
  maxRange: number,
  multiplier = 1,
): number {
  const safeRange = Math.max(1, maxRange);
  const ratio = Math.max(0, Math.min(1, distance / safeRange));
  const falloff = ratio <= 0.6 ? 1 : 1 - ((ratio - 0.6) / 0.4) * 0.25;
  return Math.max(1, Math.round(baseDamage * multiplier * falloff));
}

export function safeHarborRespawnPoint(island: IslandObstacle, index: number): Point {
  // Deterministic ring well outside solid shore (collisionRadius + 68) and safely inside safeZoneRadius
  const radius = Math.min(island.safeZoneRadius - 42, island.collisionRadius + 78);
  const angle = Math.PI * 0.35 + (index % 8) * (Math.PI / 6);
  return {
    x: Math.round(island.x + Math.cos(angle) * radius),
    y: Math.round(island.y + Math.sin(angle) * radius),
  };
}

export type CombatEvent =
  | {
      type: "shot";
      weapon: "cannon" | "harpoon";
      fromX: number;
      fromY: number;
      toX: number;
      toY: number;
      damage: number;
      sunk: boolean;
      targetId: string;
    }
  | {
      type: "loot";
      x: number;
      y: number;
      gold: number;
      xp: number;
      sessionId: string;
      kind: "drift" | "wreck" | "bounty";
    }
  | {
      type: "respawn";
      sessionId: string;
      x: number;
      y: number;
    }
  | {
      type: "repair";
      sessionId: string;
      x: number;
      y: number;
      healed: number;
    };
