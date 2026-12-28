import { ISLAND_FOOTPRINTS, type IslandFootprintLobe } from "./islandFootprints.js";
export { ISLAND_FOOTPRINTS, type IslandFootprintLobe };
export { StateView } from "@colyseus/schema";

export const SEA = {
  width: 7800,
  height: 7800,
  radius: 16,
  speed: 150,
  tickMs: 50,
  patchMs: 100,
  maximumStepMs: 100,
  maxPlayers: 8,
} as const;

export interface Point {
  x: number;
  y: number;
}

export interface MovingShip extends Point {
  destinationX: number;
  destinationY: number;
}

export type IslandAssetId =
  | "town_haven"
  | "town_lantern"
  | "town_frosthelm"
  | "island_cay"
  | "island_crag"
  | "island_cove"
  | "island_cliff"
  | "island_twinpeak";

export interface IslandObstacle {
  id: string;
  name: string;
  assetId: IslandAssetId;
  x: number;
  y: number;
  collisionRadius: number;
  safeZoneRadius: number;
  scale?: number;
  rotation?: number;
}

export const MAP_1_1 = {
  id: "1-1",
  code: "1/1",
  name: "Haven Reach",
  width: SEA.width,
  height: SEA.height,
  islands: [
    {
      id: "port_alder",
      name: "Port Alder",
      assetId: "town_haven",
      x: 1150,
      y: 1150,
      collisionRadius: 210,
      safeZoneRadius: 480,
    },
  ] as readonly IslandObstacle[],
} as const;

export function captainName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim();
  return /^[\p{L}\p{M}\p{N} .'-]{2,20}$/u.test(name) ? name : null;
}

export function destination(value: unknown): Point | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  if (
    Object.keys(input).length !== 2 ||
    typeof input.x !== "number" ||
    typeof input.y !== "number" ||
    !Number.isFinite(input.x) ||
    !Number.isFinite(input.y) ||
    input.x < SEA.radius ||
    input.x > SEA.width - SEA.radius ||
    input.y < SEA.radius ||
    input.y > SEA.height - SEA.radius
  ) {
    return null;
  }
  return { x: input.x, y: input.y };
}

function forEachIslandLobe(
  island: IslandObstacle,
  fn: (wx: number, wy: number, wr: number) => void,
): void {
  const lobes = ISLAND_FOOTPRINTS[island.assetId];
  if (!lobes || lobes.length === 0) {
    fn(island.x, island.y, island.collisionRadius);
    return;
  }
  const sc = island.scale ?? 1;
  const rot = island.rotation ?? 0;
  const cosR = Math.cos(rot);
  const sinR = Math.sin(rot);
  for (const lobe of lobes) {
    const wx = island.x + (lobe.x * cosR + lobe.y * sinR) * sc;
    const wy = island.y + (-lobe.x * sinR + lobe.y * cosR) * sc;
    fn(wx, wy, lobe.r * sc);
  }
}

export function isInsideIsland(
  point: Point,
  shipRadius = SEA.radius,
  islands: readonly IslandObstacle[] = MAP_1_1.islands,
): boolean {
  for (const island of islands) {
    if (Math.hypot(point.x - island.x, point.y - island.y) > island.collisionRadius + shipRadius + 60) {
      continue;
    }
    let hit = false;
    forEachIslandLobe(island, (wx, wy, wr) => {
      if (!hit && Math.hypot(point.x - wx, point.y - wy) < wr + shipRadius) {
        hit = true;
      }
    });
    if (hit) return true;
  }
  return false;
}

export function resolveIslandCollision(
  point: Point,
  shipRadius = SEA.radius,
  islands: readonly IslandObstacle[] = MAP_1_1.islands,
): Point {
  let x = point.x;
  let y = point.y;
  for (let pass = 0; pass < 2; pass++) {
    for (const island of islands) {
      if (Math.hypot(x - island.x, y - island.y) > island.collisionRadius + shipRadius + 60) {
        continue;
      }
      forEachIslandLobe(island, (wx, wy, wr) => {
        const minDistance = wr + shipRadius;
        const dx = x - wx;
        const dy = y - wy;
        const dist = Math.hypot(dx, dy);
        if (dist < minDistance) {
          if (dist === 0) {
            x = wx + minDistance;
          } else {
            x = wx + (dx / dist) * minDistance;
            y = wy + (dy / dist) * minDistance;
          }
        }
      });
    }
  }
  return {
    x: Math.max(SEA.radius, Math.min(SEA.width - SEA.radius, x)),
    y: Math.max(SEA.radius, Math.min(SEA.height - SEA.radius, y)),
  };
}

export function safeHarborAt(
  point: Point,
  islands: readonly IslandObstacle[] = MAP_1_1.islands,
): IslandObstacle | null {
  for (const island of islands) {
    if (island.safeZoneRadius <= 0) continue;
    if (Math.hypot(point.x - island.x, point.y - island.y) <= island.safeZoneRadius) {
      return island;
    }
  }
  return null;
}

export function stepMovement(
  ship: MovingShip,
  elapsedMs: number,
  islands: readonly IslandObstacle[] = [],
  speedOverride?: number,
): void {
  const dx = ship.destinationX - ship.x;
  const dy = ship.destinationY - ship.y;
  const distance = Math.hypot(dx, dy);
  if (distance === 0) return;

  const speed = speedOverride ?? SEA.speed;
  const step = speed * Math.max(0, Math.min(elapsedMs, SEA.maximumStepMs)) / 1000;
  if (distance <= step) {
    ship.x = ship.destinationX;
    ship.y = ship.destinationY;
  } else {
    ship.x += (dx / distance) * step;
    ship.y += (dy / distance) * step;
  }

  if (islands.length > 0) {
    const rawX = ship.x;
    const rawY = ship.y;
    const resolved = resolveIslandCollision({ x: ship.x, y: ship.y }, SEA.radius, islands);
    ship.x = resolved.x;
    ship.y = resolved.y;

    // If the ship collided with an island that also contains its destination, stop cleanly at the shoreline
    const pushed = Math.hypot(ship.x - rawX, ship.y - rawY) > 0.001;
    if (pushed && isInsideIsland({ x: ship.destinationX, y: ship.destinationY }, SEA.radius, islands)) {
      ship.destinationX = ship.x;
      ship.destinationY = ship.y;
    }
  }
}

export { Ship, NpcShip, SeaMonster, Glitter, IslandTower, SeaMine, SeaState } from "./state.js";
export {
  COMBAT,
  HULL_DAMAGE,
  NPC_ARCHETYPES,
  MONSTER_ARCHETYPES,
  formatTargetId,
  parseTargetId,
  getHullDamageStage,
  hullDamageSpeedFactor,
  validateSelectTarget,
  validateCombatMode,
  validateRepairToggle,
  validateUsePortal,
  validateBoardCommand,
  isPointInSafeHarbor,
  canAttackTarget,
  canBoardTarget,
  computeDamage,
  safeHarborRespawnPoint,
  type TargetKind,
  type CombatMode,
  type HullDamageStage,
  type NpcArchetypeId,
  type MonsterArchetypeId,
  type NpcArchetype,
  type MonsterArchetype,
  type ParsedTargetId,
  type AttackBlockReason,
  type BoardBlockReason,
  type PortalTransferEvent,
  type CombatEvent,
} from "./combat.js";
export {
  MAPS,
  MAP_IDS,
  isValidMapId,
  roomNameForMap,
  arrivalPointForMap,
  type MapId,
  type PvpMode,
  type MapPortal,
  type TerritoryOutpost,
  type EventBossSpawn,
  type AdmiralSpawnConfig,
  type MapNpcSpawn,
  type MapMonsterSpawn,
  type SeaMapDefinition,
} from "./maps.js";
export {
  SHIP_HULLS,
  CANNON_CATALOG,
  CANNON_IDS,
  AMMO_CATALOG,
  LIMITED_AMMO_IDS,
  emptyLimitedAmmo,
  emptyCannons,
  SALVAGE_KEY,
  CREW_CATALOG,
  MARINE_BUNDLE,
  EQUIPMENT_CATALOG,
  STARTER_OWNED_EQUIPMENT,
  STARTER_EQUIPMENT,
  RANKS,
  QUEST_CATALOG,
  rankTitle,
  computeShipStats,
  isQuestComplete,
  validateUsername,
  validatePassword,
  validateAmmoSelection,
  type ShipHullId,
  type CannonId,
  type AmmoTypeId,
  type LimitedAmmoId,
  type QuestId,
  type CrewSpecialistId,
  type EquipmentSlot,
  type EquipmentId,
  type ShipHullSpec,
  type CannonSpec,
  type AmmoSpec,
  type CrewSpecialistSpec,
  type EquipmentSpec,
  type EquippedGear,
  type RankSpec,
  type QuestRequirement,
  type QuestSpec,
  type QuestProgress,
  type CaptainProfile,
  type ComputedShipStats,
} from "./catalog.js";
export {
  SOCIAL,
  EVENT_BOSS,
  GUILD_DOCTRINE_TIERS,
  ISLAND_TOWER_SLOTS,
  ISLAND_TOWER_OFFSETS,
  ISLAND_TOWER_TYPES,
  validateChatMessage,
  validateGuildCreate,
  validateGuildDonate,
  validatePrivateMessage,
  type IslandTowerType,
  type IslandTowerSpec,
  type TerritoryTowerInfo,
  type ChatChannel,
  type ChatMessage,
  type LogbookCategory,
  type LogbookEntry,
  type PrivateMessage,
  type GuildMemberSummary,
  type GuildInfo,
  type GuildListItem,
  type TerritoryInfo,
  type LeaderboardCaptain,
  type LeaderboardGuild,
  type LeaderboardSnapshot,
  type SectorAnnouncement,
} from "./social.js";
export {
  ACHIEVEMENT_CATALOG,
  ACHIEVEMENT_IDS,
  evaluateAchievements,
  type AchievementId,
  type AchievementSpec,
  type AchievementStatus,
} from "./achievements.js";
export {
  AUCTION,
  AUCTION_LOT_SPECS,
  validateAuctionBid,
  type AuctionRewardKind,
  type AuctionLotSpec,
  type AuctionLotView,
} from "./auction.js";
export {
  CASTLE_SECTIONS,
  CASTLE_LEVEL_COSTS,
  CASTLE_CATALOG,
  GEM_SLOTS,
  GEM_CATALOG,
  ACTION_ITEM_CATALOG,
  ACTION_ITEM_IDS,
  MINE_RULES,
  ROCKET_RULES,
  BOARDING_GEAR_CATALOG,
  BOARDING_GEAR_IDS,
  castleUpgradeCost,
  emptyActionItems,
  isValidGemSlot,
  slotCategoryFor,
  validateActionItemUse,
  validateCastleUpgrade,
  validateGemEquip,
  validateTowerBuild,
  type CastleSectionId,
  type CastleModuleId,
  type CastleModuleSpec,
  type InstalledCastleModule,
  type EquippedCastles,
  type GemSlotId,
  type GemCategory,
  type GemStatType,
  type GemId,
  type GemSpec,
  type EquippedGems,
  type ActionItemId,
  type ActionItemSpec,
  type BoardingGearId,
  type BoardingGearSpec,
} from "./builds.js";
export interface CommandError {
  code:
    | "INVALID_DESTINATION"
    | "INVALID_TARGET"
    | "INVALID_COMBAT_MODE"
    | "INVALID_REPAIR"
    | "INVALID_AMMO"
    | "INVALID_PORTAL"
    | "INVALID_CHAT"
    | "CHAT_COOLDOWN"
    | "NO_AMMO"
    | "NO_ITEM"
    | "ACTION_COOLDOWN"
    | "WRONG_TARGET"
    | "NEED_KEY"
    | "SAFE_HARBOR"
    | "PVP_PROTECTED"
    | "WRONG_WEAPON"
    | "COMBAT_COOLDOWN"
    | "FULL_HP"
    | "NEED_MARINES"
    | "TARGET_TOO_STRONG"
    | "OUT_OF_RANGE";
  message: string;
}
