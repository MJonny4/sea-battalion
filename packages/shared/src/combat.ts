import type { IslandObstacle, Point } from "./index.js";
import type { MapId } from "./maps.js";

export type TargetKind = "ship" | "npc" | "monster" | "tower";
export type CombatMode = "none" | "cannon" | "harpoon";
export type HullDamageStage = "normal" | "damaged" | "demasted";

export const HULL_DAMAGE = {
  damagedThreshold: 0.5,
  demastedThreshold: 0.25,
  damagedSpeedFactor: 0.84,
  demastedSpeedFactor: 0.62,
} as const;

export function getHullDamageStage(hp: number, maxHp: number): HullDamageStage {
  if (maxHp <= 0) return "normal";
  const ratio = hp / maxHp;
  if (ratio <= HULL_DAMAGE.demastedThreshold) return "demasted";
  if (ratio <= HULL_DAMAGE.damagedThreshold) return "damaged";
  return "normal";
}

export function hullDamageSpeedFactor(hp: number, maxHp: number): number {
  const stage = getHullDamageStage(hp, maxHp);
  if (stage === "demasted") return HULL_DAMAGE.demastedSpeedFactor;
  if (stage === "damaged") return HULL_DAMAGE.damagedSpeedFactor;
  return 1;
}
export type NpcArchetypeId =
  | "reef_skiff"
  | "salt_raider"
  | "red_brig"
  | "blackwake_schooner"
  | "admiralty_patrol"
  | "renegade_commodore"
  | "ironclad_escort"
  | "ashen_adelheid"
  | "admiral_haven"
  | "admiral_ironwake";
export type MonsterArchetypeId =
  | "kelp_stalker"
  | "tideback_maw"
  | "abyssal_octopod"
  | "frostback_leviathan";

export const COMBAT = {
  cannonRange: 250,
  cannonReloadMs: 1800,
  minCannonReloadMs: 1500,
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
  boardingRange: 95,
  boardingMaxTargetHpRatio: 0.5,
  boardingMinMarines: 5,
  boardingCooldownMs: 6000,
} as const;

export interface NpcArchetype {
  id: NpcArchetypeId;
  name: string;
  assetId: "npc_raider" | "ship_frigate" | "boss_adelheid";
  tier: 1 | 2 | 3;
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
  isEventBoss?: boolean;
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
  red_brig: {
    id: "red_brig",
    name: "Red-Pennant Brig",
    assetId: "npc_raider",
    tier: 2,
    maxHp: 165,
    speed: 110,
    damage: 18,
    range: 230,
    reloadMs: 2150,
    aggroRadius: 0,
    leashRadius: 400,
    goldReward: 95,
    xpReward: 70,
    aggressive: false,
  },
  blackwake_schooner: {
    id: "blackwake_schooner",
    name: "Blackwake Schooner",
    assetId: "npc_raider",
    tier: 2,
    maxHp: 145,
    speed: 135,
    damage: 17,
    range: 225,
    reloadMs: 1950,
    aggroRadius: 230,
    leashRadius: 440,
    goldReward: 105,
    xpReward: 75,
    aggressive: true,
  },
  admiralty_patrol: {
    id: "admiralty_patrol",
    name: "Admiralty Patrol Frigate",
    assetId: "npc_raider",
    tier: 2,
    maxHp: 210,
    speed: 120,
    damage: 22,
    range: 245,
    reloadMs: 1900,
    aggroRadius: 240,
    leashRadius: 460,
    goldReward: 145,
    xpReward: 100,
    aggressive: true,
  },
  renegade_commodore: {
    id: "renegade_commodore",
    name: "Renegade Commodore",
    assetId: "ship_frigate",
    tier: 3,
    maxHp: 340,
    speed: 118,
    damage: 26,
    range: 255,
    reloadMs: 1850,
    aggroRadius: 260,
    leashRadius: 520,
    goldReward: 260,
    xpReward: 180,
    aggressive: true,
    isEventBoss: true,
  },
  ironclad_escort: {
    id: "ironclad_escort",
    name: "Ironclad Escort",
    assetId: "ship_frigate",
    tier: 2,
    maxHp: 260,
    speed: 118,
    damage: 24,
    range: 250,
    reloadMs: 1900,
    aggroRadius: 245,
    leashRadius: 480,
    goldReward: 185,
    xpReward: 130,
    aggressive: true,
  },
  ashen_adelheid: {
    id: "ashen_adelheid",
    name: "Ashen Flagship Adelheid",
    assetId: "boss_adelheid",
    tier: 3,
    maxHp: 520,
    speed: 112,
    damage: 32,
    range: 265,
    reloadMs: 1850,
    aggroRadius: 280,
    leashRadius: 560,
    goldReward: 420,
    xpReward: 320,
    aggressive: true,
    isEventBoss: true,
  },
  admiral_haven: {
    id: "admiral_haven",
    name: "Captain Vane's Galleon",
    assetId: "ship_frigate",
    tier: 3,
    maxHp: 240,
    speed: 114,
    damage: 20,
    range: 250,
    reloadMs: 1900,
    aggroRadius: 240,
    leashRadius: 480,
    goldReward: 180,
    xpReward: 130,
    aggressive: true,
    isEventBoss: true,
  },
  admiral_ironwake: {
    id: "admiral_ironwake",
    name: "Dread Admiral Kael",
    assetId: "boss_adelheid",
    tier: 3,
    maxHp: 440,
    speed: 112,
    damage: 29,
    range: 260,
    reloadMs: 1850,
    aggroRadius: 260,
    leashRadius: 520,
    goldReward: 340,
    xpReward: 240,
    aggressive: true,
    isEventBoss: true,
  },
};

export interface MonsterArchetype {
  id: MonsterArchetypeId;
  name: string;
  assetId: "monster_serpent" | "monster_octopod" | "monster_leviathan";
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
  tideback_maw: {
    id: "tideback_maw",
    name: "Tideback Maw",
    assetId: "monster_serpent",
    maxHp: 170,
    speed: 115,
    damage: 19,
    range: 185,
    reloadMs: 2050,
    aggroRadius: 0,
    leashRadius: 420,
    goldReward: 105,
    xpReward: 80,
  },
  abyssal_octopod: {
    id: "abyssal_octopod",
    name: "Abyssal Octopod",
    assetId: "monster_octopod",
    maxHp: 240,
    speed: 112,
    damage: 24,
    range: 195,
    reloadMs: 2000,
    aggroRadius: 0,
    leashRadius: 440,
    goldReward: 165,
    xpReward: 120,
  },
  frostback_leviathan: {
    id: "frostback_leviathan",
    name: "Frostback Leviathan",
    assetId: "monster_leviathan",
    maxHp: 360,
    speed: 108,
    damage: 28,
    range: 210,
    reloadMs: 2100,
    aggroRadius: 0,
    leashRadius: 500,
    goldReward: 280,
    xpReward: 220,
  },
};

export interface ParsedTargetId {
  raw: string;
  kind: TargetKind;
  entityId: string;
}

const TARGET_ID_PATTERN = /^(ship|npc|monster|tower):([A-Za-z0-9_-]{1,48})$/;
const PORTAL_ID_PATTERN = /^[A-Za-z0-9_-]{3,48}$/;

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

export function validateUsePortal(value: unknown): { portalId: string } | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const keys = Object.keys(input);
  if (keys.length !== 1 || keys[0] !== "portalId") return null;
  if (typeof input.portalId !== "string" || !PORTAL_ID_PATTERN.test(input.portalId)) return null;
  return { portalId: input.portalId };
}

export function validateBoardCommand(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value !== "object" || Array.isArray(value)) return false;
  return Object.keys(value as Record<string, unknown>).length === 0;
}

export type AttackBlockReason =
  | "INVALID_MODE"
  | "WRONG_WEAPON"
  | "SAFE_HARBOR"
  | "PVP_PROTECTED"
  | "OUT_OF_RANGE";

export type BoardBlockReason =
  | "WRONG_TARGET"
  | "SAFE_HARBOR"
  | "PVP_PROTECTED"
  | "NEED_MARINES"
  | "TARGET_TOO_STRONG"
  | "OUT_OF_RANGE";

export function isPointInSafeHarbor(point: Point, islands: readonly IslandObstacle[]): boolean {
  for (const island of islands) {
    if (island.safeZoneRadius <= 0) continue;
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
  pvpAllowed = true,
): { ok: true; distance: number; maxRange: number } | { ok: false; reason: AttackBlockReason } {
  if (mode !== "cannon" && mode !== "harpoon") {
    return { ok: false, reason: "INVALID_MODE" };
  }
  if (targetKind === "monster" && mode !== "harpoon") {
    return { ok: false, reason: "WRONG_WEAPON" };
  }
  if ((targetKind === "ship" || targetKind === "npc" || targetKind === "tower") && mode !== "cannon") {
    return { ok: false, reason: "WRONG_WEAPON" };
  }
  if (isPointInSafeHarbor(attackerPos, islands) || isPointInSafeHarbor(targetPos, islands)) {
    return { ok: false, reason: "SAFE_HARBOR" };
  }
  if (targetKind === "ship" && !pvpAllowed) {
    return { ok: false, reason: "PVP_PROTECTED" };
  }
  const distance = Math.hypot(targetPos.x - attackerPos.x, targetPos.y - attackerPos.y);
  const maxRange = mode === "harpoon" ? COMBAT.harpoonRange : COMBAT.cannonRange;
  if (distance > maxRange) {
    return { ok: false, reason: "OUT_OF_RANGE" };
  }
  return { ok: true, distance, maxRange };
}

export function canBoardTarget(
  attackerPos: Point,
  targetPos: Point,
  targetKind: TargetKind,
  targetHp: number,
  targetMaxHp: number,
  marines: number,
  islands: readonly IslandObstacle[],
  pvpAllowed: boolean,
  weakenedForBoarding = false,
): { ok: true; distance: number } | { ok: false; reason: BoardBlockReason } {
  if (targetKind === "monster" || targetKind === "tower") {
    return { ok: false, reason: "WRONG_TARGET" };
  }
  if (isPointInSafeHarbor(attackerPos, islands) || isPointInSafeHarbor(targetPos, islands)) {
    return { ok: false, reason: "SAFE_HARBOR" };
  }
  if (targetKind === "ship" && !pvpAllowed) {
    return { ok: false, reason: "PVP_PROTECTED" };
  }
  if (marines < COMBAT.boardingMinMarines) {
    return { ok: false, reason: "NEED_MARINES" };
  }
  const threshold = weakenedForBoarding ? 0.65 : COMBAT.boardingMaxTargetHpRatio;
  if (targetMaxHp <= 0 || targetHp > targetMaxHp * threshold) {
    return { ok: false, reason: "TARGET_TOO_STRONG" };
  }
  const distance = Math.hypot(targetPos.x - attackerPos.x, targetPos.y - attackerPos.y);
  if (distance > COMBAT.boardingRange) {
    return { ok: false, reason: "OUT_OF_RANGE" };
  }
  return { ok: true, distance };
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
  const radius = Math.min(island.safeZoneRadius - 42, island.collisionRadius + 78);
  const angle = Math.PI * 0.35 + (index % 8) * (Math.PI / 6);
  return {
    x: Math.round(island.x + Math.cos(angle) * radius),
    y: Math.round(island.y + Math.sin(angle) * radius),
  };
}

export interface PortalTransferEvent {
  targetMapId: MapId;
  fromMapId: MapId;
  mapName: string;
}

export type CombatEvent =
  | {
      type: "shot";
      weapon: "cannon" | "harpoon";
      ammoType?: string;
      fromX: number;
      fromY: number;
      toX: number;
      toY: number;
      damage: number;
      vpDamage?: number;
      crit?: boolean;
      healed?: number;
      sunk: boolean;
      targetId: string;
    }
  | {
      type: "action";
      itemId: string;
      sessionId: string;
      x: number;
      y: number;
      targetX?: number;
      targetY?: number;
      value?: number;
    }
  | {
      type: "board";
      fromX: number;
      fromY: number;
      toX: number;
      toY: number;
      damage: number;
      bonusGold: number;
      captured: boolean;
      targetId: string;
    }
  | {
      type: "burn";
      x: number;
      y: number;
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
      doubloons?: number;
      sessionId: string;
      kind: "drift" | "wreck" | "bounty" | "lockbox";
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
