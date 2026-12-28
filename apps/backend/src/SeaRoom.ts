import { randomUUID } from "node:crypto";
import { Room, ServerError, type Client } from "@colyseus/core";
import {
  ACTION_ITEM_CATALOG,
  AMMO_CATALOG,
  BOARDING_GEAR_CATALOG,
  COMBAT,
  EVENT_BOSS,
  ISLAND_TOWER_OFFSETS,
  ISLAND_TOWER_TYPES,
  LIMITED_AMMO_IDS,
  MAPS,
  MINE_RULES,
  MONSTER_ARCHETYPES,
  NPC_ARCHETYPES,
  ROCKET_RULES,
  SALVAGE_KEY,
  SEA,
  SOCIAL,
  Glitter,
  IslandTower,
  NpcShip,
  SeaMine,
  SeaMonster,
  SeaState,
  Ship,
  StateView,
  arrivalPointForMap,
  canAttackTarget,
  canBoardTarget,
  captainName,
  computeDamage,
  computeShipStats,
  destination,
  emptyActionItems,
  formatTargetId,
  hullDamageSpeedFactor,
  isPointInSafeHarbor,
  isValidMapId,
  parseTargetId,
  resolveIslandCollision,
  safeHarborRespawnPoint,
  stepMovement,
  validateActionItemUse,
  validateAmmoSelection,
  validateBoardCommand,
  validateChatMessage,
  validateCombatMode,
  validateRepairToggle,
  validateSelectTarget,
  validateUsePortal,
  type ActionItemId,
  type AmmoSpec,
  type AmmoTypeId,
  type CaptainProfile,
  type ChatMessage,
  type CombatEvent,
  type IslandTowerType,
  type LimitedAmmoId,
  type LogbookCategory,
  type MapId,
  type MapPortal,
  type MonsterArchetypeId,
  type NpcArchetypeId,
  type Point,
  type PortalTransferEvent,
  type QuestProgress,
  type SeaMapDefinition,
  type SectorAnnouncement,
} from "@seebataillon/shared";
import type { GameStore } from "./db.ts";
import type { LiveAccountBridge } from "./liveSync.ts";

const EVENT_BOSS_ID = "npc_event_commodore";
const SECTOR_ADMIRAL_ID = "npc_sector_admiral";

interface SeaRoomOptions {
  store?: GameStore;
  liveBridge?: LiveAccountBridge;
  mapId?: MapId;
  eventBossDelayMs?: number;
  admiralKillsRequired?: number;
}

interface ShipRuntime {
  accountId: string | null;
  guildId: string | null;
  guildTag: string;
  guildName: string;
  joinedAtMs: number;
  lastFireAt: number;
  lastBoardAt: number;
  lastDamagedAt: number;
  lastChatAt: number;
  lastKeyHintAt: number;
  lockboxesOpened: number;
  bossesSunk: number;
  burnTicksRemaining: number;
  burnNextAtMs: number;
  burnDamage: number;
  burnSourceSessionId: string;
  weakenedUntilMs: number;
  slowUntilMs: number;
  slowFactor: number;
  repairAccum: number;
  repairEmitAccum: number;
  vpRegenAccum: number;
  speed: number;
  visionRange: number;
  cannonDamage: number;
  cannonReloadMs: number;
  repairPerSecond: number;
  vpRegenPerSecond: number;
  damageReductionPct: number;
  critChancePct: number;
  boardingAttack: number;
  boardingDefense: number;
  boardingGoldMultiplier: number;
  incomingBoardDmgMult: number;
  allyRepairPower: number;
  baseGoldMultiplier: number;
  baseXpMultiplier: number;
  goldMultiplier: number;
  xpMultiplier: number;
  harpoonDamage: number;
  respawnIndex: number;
  transferring: boolean;
  activeQuest: QuestProgress | null;
  actionItems: Record<ActionItemId, number>;
  actionCooldowns: Partial<Record<ActionItemId, number>>;
  buffs: Partial<Record<"black_gunpowder" | "armor_plates" | "swiftwind", number>>;
}

interface NpcRuntime {
  id: string;
  archetype: NpcArchetypeId;
  home: Point;
  waypoints: Point[];
  waypointIndex: number;
  lastFireAt: number;
  patrolWaitMs: number;
  slowUntilMs: number;
  slowFactor: number;
  burnTicksRemaining: number;
  burnNextAtMs: number;
  burnDamage: number;
  burnSourceSessionId: string;
  weakenedUntilMs: number;
  damageBySession: Map<string, number>;
}

interface MonsterRuntime {
  id: string;
  archetype: MonsterArchetypeId;
  home: Point;
  waypoints: Point[];
  waypointIndex: number;
  lastFireAt: number;
  patrolWaitMs: number;
  damageBySession: Map<string, number>;
}

interface TowerRuntime {
  id: string;
  territoryId: string;
  slot: number;
  towerType: IslandTowerType;
  lastFireAt: number;
}

interface MineRuntime {
  id: string;
  ownerSessionId: string;
  ownerGuildId: string;
  createdAt: number;
}

interface GlitterRuntime {
  createdAt: number;
  kind: "drift" | "wreck" | "lockbox";
}

interface RespawnEntry {
  kind: "npc" | "monster";
  id: string;
  archetype: NpcArchetypeId | MonsterArchetypeId;
  home: Point;
  waypoints: Point[];
  readyAt: number;
}

function getAmmoStock(ship: Ship, ammoId: LimitedAmmoId): number {
  switch (ammoId) {
    case "chain_shot":
      return ship.chainShotCount;
    case "grapeshot":
      return ship.grapeshotCount;
    case "incendiary_shot":
      return ship.incendiaryShotCount;
    case "ap_shot":
      return ship.apShotCount;
    case "hollow_shot":
      return ship.hollowShotCount;
    case "frostflame_shot":
      return ship.frostflameShotCount;
    case "shrapnel_shot":
      return ship.shrapnelShotCount;
    case "wardbreaker_shot":
      return ship.wardbreakerShotCount;
    case "repair_shot":
      return ship.repairShotCount;
    case "lead_harpoon":
      return ship.leadHarpoonCount;
    case "barbed_harpoon":
      return ship.barbedHarpoonCount;
    case "iron_harpoon":
      return ship.ironHarpoonCount;
    case "steel_harpoon":
      return ship.steelHarpoonCount;
  }
}

function setAmmoStock(ship: Ship, ammoId: LimitedAmmoId, next: number): void {
  const safe = Math.max(0, next);
  switch (ammoId) {
    case "chain_shot":
      ship.chainShotCount = safe;
      break;
    case "grapeshot":
      ship.grapeshotCount = safe;
      break;
    case "incendiary_shot":
      ship.incendiaryShotCount = safe;
      break;
    case "ap_shot":
      ship.apShotCount = safe;
      break;
    case "hollow_shot":
      ship.hollowShotCount = safe;
      break;
    case "frostflame_shot":
      ship.frostflameShotCount = safe;
      break;
    case "shrapnel_shot":
      ship.shrapnelShotCount = safe;
      break;
    case "wardbreaker_shot":
      ship.wardbreakerShotCount = safe;
      break;
    case "repair_shot":
      ship.repairShotCount = safe;
      break;
    case "lead_harpoon":
      ship.leadHarpoonCount = safe;
      break;
    case "barbed_harpoon":
      ship.barbedHarpoonCount = safe;
      break;
    case "iron_harpoon":
      ship.ironHarpoonCount = safe;
      break;
    case "steel_harpoon":
      ship.steelHarpoonCount = safe;
      break;
  }
}

function consumeAmmo(ship: Ship, ammoId: LimitedAmmoId): boolean {
  const cur = getAmmoStock(ship, ammoId);
  if (cur <= 0) return false;
  setAmmoStock(ship, ammoId, cur - 1);
  return true;
}

function syncActionItemsToShip(ship: Ship, items: Record<ActionItemId, number>): void {
  ship.gunpowderCount = Math.max(0, items.black_gunpowder ?? 0);
  ship.armorPlatesCount = Math.max(0, items.armor_plates ?? 0);
  ship.swiftwindCount = Math.max(0, items.swiftwind ?? 0);
  ship.patchCount = Math.max(0, items.emergency_patch ?? 0);
  ship.rocketCount = Math.max(0, items.dragonfire_rocket ?? 0);
  ship.mineCount = Math.max(0, items.contact_mine ?? 0);
}

export class SeaRoom extends Room<{ state: SeaState }> {
  state = new SeaState();
  maxClients = SEA.maxPlayers;
  maxMessagesPerSecond = 20;
  private store: GameStore | null = null;
  private liveBridge: LiveAccountBridge | null = null;
  private mapDef: SeaMapDefinition = MAPS["1-1"];
  private flushTimer: ReturnType<typeof setInterval> | null = null;
  private dirtyAccountIds = new Set<string>();
  private pendingLogbook: Array<{
    accountId: string;
    category: LogbookCategory;
    summary: string;
  }> = [];
  private pendingTerritorySave: {
    id: string;
    mapId: MapId;
    name: string;
    guildId: string | null;
    guildTag: string | null;
    guildName: string | null;
  } | null = null;
  private pendingTowerDeletes: Array<{ territoryId: string; slot: number }> = [];
  private territoryOwnerGuildId: string | null = null;
  private territoryContenderGuildId: string | null = null;
  private eventBossNextAtMs = Number.POSITIVE_INFINITY;
  private admiralKillsRequiredOverride: number | undefined = undefined;
  private sectorNpcKills = 0;
  private nextMineSeq = 1;
  private nextSpawn = 0;
  private nextGlitterSeq = 1;
  private ambientCursor = 0;
  private simTimeMs = 0;

  private shipRuntime = new Map<string, ShipRuntime>();
  private npcRuntime = new Map<string, NpcRuntime>();
  private monsterRuntime = new Map<string, MonsterRuntime>();
  private glitterRuntime = new Map<string, GlitterRuntime>();
  private towerRuntime = new Map<string, TowerRuntime>();
  private mineRuntime = new Map<string, MineRuntime>();
  private towerDamageByGuild = new Map<
    string,
    { guildId: string; guildTag: string; guildName: string; damage: number }
  >();
  private respawns: RespawnEntry[] = [];
  private visTickCounter = 0;

  onCreate(options: SeaRoomOptions = {}) {
    this.store = options.store ?? null;
    this.liveBridge = options.liveBridge ?? null;
    this.admiralKillsRequiredOverride = options.admiralKillsRequired;
    const mapId: MapId = isValidMapId(options.mapId) ? options.mapId : "1-1";
    this.mapDef = MAPS[mapId];
    this.state.mapId = this.mapDef.id;
    this.state.pvpMode = this.mapDef.pvpMode;
    this.patchRate = SEA.patchMs;

    if (this.mapDef.territory && this.store) {
      const territory = this.store.getTerritory(this.mapDef.territory.id);
      if (territory?.ownerGuildId) {
        this.territoryOwnerGuildId = territory.ownerGuildId;
        this.state.territoryOwnerTag = territory.ownerGuildTag ?? "";
        this.state.territoryOwnerName = territory.ownerGuildName ?? "";
      }
      this.syncTowersFromStore();
    }
    if (this.mapDef.eventBossSpawn) {
      this.eventBossNextAtMs = options.eventBossDelayMs ?? EVENT_BOSS.defaultInitialDelayMs;
    }

    for (const def of this.mapDef.npcs) {
      this.spawnNpc(def.id, def.archetype, def.home, def.waypoints);
    }
    for (const def of this.mapDef.monsters) {
      this.spawnMonster(def.id, def.archetype, def.home, def.waypoints);
    }
    while (this.countAmbientGlitters() < COMBAT.worldGlitterTarget) {
      this.spawnAmbientGlitter();
    }
    if (this.mapDef.lockboxes) {
      for (const spot of this.mapDef.lockboxes) {
        this.spawnGlitter("lockbox", spot, this.lockboxGold());
      }
    }

    if (this.store) {
      this.flushTimer = setInterval(() => this.flushDirtyAccounts(), 3000);
    }

    this.onMessage("moveTo", (client, payload: unknown) => {
      const point = destination(payload);
      if (!point) {
        client.send("commandError", {
          code: "INVALID_DESTINATION",
          message: "Choose a destination inside the sea chart.",
        });
        return;
      }
      const ship = this.state.ships.get(client.sessionId);
      if (ship) {
        ship.destinationX = point.x;
        ship.destinationY = point.y;
        ship.repairing = false;
      }
    });

    this.onMessage("selectTarget", (client, payload: unknown) => {
      const parsed = validateSelectTarget(payload);
      if (!parsed) {
        client.send("commandError", {
          code: "INVALID_TARGET",
          message: "That target could not be locked.",
        });
        return;
      }
      const ship = this.state.ships.get(client.sessionId);
      if (!ship) return;
      if (parsed.targetId === null) {
        ship.targetId = "";
        ship.combatMode = "none";
        return;
      }
      const target = this.resolveTarget(parsed.targetId);
      if (!target || (target.kind === "ship" && target.entityId === client.sessionId)) {
        client.send("commandError", {
          code: "INVALID_TARGET",
          message: "That contact is no longer on the chart.",
        });
        return;
      }
      ship.targetId = parsed.targetId;
      if (target.kind === "monster" && ship.combatMode === "cannon") {
        ship.combatMode = "none";
      } else if (target.kind !== "monster" && ship.combatMode === "harpoon") {
        ship.combatMode = "none";
      }
    });

    this.onMessage("setCombatMode", (client, payload: unknown) => {
      const parsed = validateCombatMode(payload);
      if (!parsed) {
        client.send("commandError", {
          code: "INVALID_COMBAT_MODE",
          message: "Invalid weapon command.",
        });
        return;
      }
      const ship = this.state.ships.get(client.sessionId);
      if (!ship) return;
      if (parsed.mode === "none") {
        ship.combatMode = "none";
        return;
      }
      if (!ship.targetId) {
        client.send("commandError", {
          code: "INVALID_TARGET",
          message: "Lock a target before firing.",
        });
        return;
      }
      const target = this.resolveTarget(ship.targetId);
      if (!target) {
        ship.targetId = "";
        ship.combatMode = "none";
        client.send("commandError", {
          code: "INVALID_TARGET",
          message: "Locked target is no longer on the chart.",
        });
        return;
      }
      if (target.kind === "monster" && parsed.mode !== "harpoon") {
        client.send("commandError", {
          code: "WRONG_WEAPON",
          message: "Use harpoons to hunt sea monsters.",
        });
        return;
      }
      if (target.kind !== "monster" && parsed.mode !== "cannon") {
        client.send("commandError", {
          code: "WRONG_WEAPON",
          message: "Use cannons against ships.",
        });
        return;
      }
      if (
        isPointInSafeHarbor(ship, this.mapDef.islands) ||
        isPointInSafeHarbor(target.entity, this.mapDef.islands)
      ) {
        ship.combatMode = "none";
        client.send("commandError", {
          code: "SAFE_HARBOR",
          message: `Weapons are locked inside ${this.safeHarborName()}'s safe harbor.`,
        });
        return;
      }
      if (target.kind === "tower") {
        const tower = target.entity;
        if (tower.guildId && this.shipRuntime.get(client.sessionId)?.guildId === tower.guildId) {
          ship.combatMode = "none";
          client.send("commandError", {
            code: "WRONG_TARGET",
            message: "You cannot fire on your own Battalion's defense tower.",
          });
          return;
        }
      }
      const ammoSpec = AMMO_CATALOG[ship.ammoType as AmmoTypeId];
      const isRepairOnShip = target.kind === "ship" && Boolean(ammoSpec?.isRepairAmmo);
      if (target.kind === "ship" && this.mapDef.pvpMode !== "full" && !isRepairOnShip) {
        ship.combatMode = "none";
        client.send("commandError", {
          code: "PVP_PROTECTED",
          message:
            "PvP is disabled in this coastal sector. Sail to Sector 2/1 (Marrow Sound) for open PvP.",
        });
        return;
      }
      ship.repairing = false;
      ship.combatMode = parsed.mode;
    });

    this.onMessage("useActionItem", (client, payload: unknown) => {
      const parsed = validateActionItemUse(payload);
      if (!parsed) {
        client.send("commandError", {
          code: "INVALID_AMMO",
          message: "Invalid action item command.",
        });
        return;
      }
      this.handleActionItem(client.sessionId, parsed.itemId);
    });

    this.onMessage("setAmmo", (client, payload: unknown) => {
      const parsed = validateAmmoSelection(payload);
      if (!parsed) {
        client.send("commandError", {
          code: "INVALID_AMMO",
          message: "Unknown ammunition type.",
        });
        return;
      }
      const ship = this.state.ships.get(client.sessionId);
      if (!ship) return;
      const spec = AMMO_CATALOG[parsed.ammoType];
      if (spec.bundleSize > 0 && getAmmoStock(ship, parsed.ammoType as LimitedAmmoId) <= 0) {
        client.send("commandError", {
          code: "NO_AMMO",
          message: `No ${spec.name} remaining. Restock in Harbor.`,
        });
        return;
      }
      if (spec.kind === "cannon") ship.ammoType = parsed.ammoType;
      else ship.harpoonType = parsed.ammoType;
    });

    this.onMessage("boardTarget", (client, payload: unknown) => {
      if (!validateBoardCommand(payload)) {
        client.send("commandError", {
          code: "INVALID_TARGET",
          message: "Invalid boarding command.",
        });
        return;
      }
      this.handleBoardCommand(client.sessionId);
    });

    this.onMessage("usePortal", (client, payload: unknown) => {
      const parsed = validateUsePortal(payload);
      if (!parsed) {
        client.send("commandError", {
          code: "INVALID_PORTAL",
          message: "Invalid sea gate command.",
        });
        return;
      }
      const ship = this.state.ships.get(client.sessionId);
      const rt = this.shipRuntime.get(client.sessionId);
      if (!ship || !rt || rt.transferring) return;
      const portal = this.mapDef.portals.find(p => p.id === parsed.portalId);
      if (!portal) {
        client.send("commandError", {
          code: "INVALID_PORTAL",
          message: "That sea gate is not in this sector.",
        });
        return;
      }
      const dist = Math.hypot(ship.x - portal.x, ship.y - portal.y);
      if (dist > portal.radius + 45) {
        client.send("commandError", {
          code: "OUT_OF_RANGE",
          message: "Sail closer to the sea gate before crossing.",
        });
        return;
      }
      this.triggerPortalTransfer(client, ship, rt, portal);
    });

    this.onMessage("setRepair", (client, payload: unknown) => {
      const parsed = validateRepairToggle(payload);
      if (!parsed) {
        client.send("commandError", {
          code: "INVALID_REPAIR",
          message: "Invalid repair command.",
        });
        return;
      }
      const ship = this.state.ships.get(client.sessionId);
      const rt = this.shipRuntime.get(client.sessionId);
      if (!ship || !rt) return;
      if (!parsed.active) {
        ship.repairing = false;
        return;
      }
      if (ship.hp >= ship.maxHp) {
        client.send("commandError", {
          code: "FULL_HP",
          message: "Your hull is already in full trim.",
        });
        return;
      }
      if (this.simTimeMs - rt.lastDamagedAt < COMBAT.repairCombatLockMs) {
        client.send("commandError", {
          code: "COMBAT_COOLDOWN",
          message: "Break free of incoming fire for 3 seconds before repairing.",
        });
        return;
      }
      ship.combatMode = "none";
      ship.destinationX = ship.x;
      ship.destinationY = ship.y;
      ship.repairing = true;
    });

    this.onMessage("sendChat", (client, payload: unknown) => {
      const parsed = validateChatMessage(payload);
      if (!parsed) {
        client.send("commandError", {
          code: "INVALID_CHAT",
          message: "Enter a message between 1 and 200 characters.",
        });
        return;
      }
      const ship = this.state.ships.get(client.sessionId);
      const rt = this.shipRuntime.get(client.sessionId);
      if (!ship || !rt) return;
      if (this.simTimeMs - rt.lastChatAt < SOCIAL.chatCooldownMs) {
        client.send("commandError", {
          code: "CHAT_COOLDOWN",
          message: "Wait a moment before sending another message.",
        });
        return;
      }
      rt.lastChatAt = this.simTimeMs;

      const msg: ChatMessage =
        parsed.channel === "global" && this.store
          ? this.store.postGlobalChat(ship.name, ship.guildTag, this.mapDef.code, parsed.text)
          : {
              id: randomUUID(),
              channel: parsed.channel,
              senderName: ship.name,
              guildTag: ship.guildTag,
              mapCode: this.mapDef.code,
              text: parsed.text,
              createdAt: Date.now(),
            };
      this.broadcast("chatMessage", msg);
    });

    // https://docs.colyseus.io/room#game-loop
    this.setTimestep(elapsed => {
      const dt = Math.max(0, Math.min(elapsed, SEA.maximumStepMs));
      this.simTimeMs += dt;
      this.tickSimulation(dt);
    }, SEA.tickMs);
  }

  onAuth(_client: Client, options: unknown) {
    const input = options && typeof options === "object" ? (options as Record<string, unknown>) : {};
    const arrival = arrivalPointForMap(this.mapDef.id, input.fromMapId);
    const fromMapId = arrival && isValidMapId(input.fromMapId) ? input.fromMapId : null;

    if (typeof input.token === "string" && input.token.length > 0) {
      if (!this.store) throw new ServerError(500, "Account store unavailable.");
      const profile = this.store.getAccountByToken(input.token);
      if (!profile) {
        throw new ServerError(401, "Your Harbor session expired. Sign in again.");
      }
      return { name: profile.captainName, accountId: profile.accountId, fromMapId };
    }
    const name = captainName(input.name);
    if (!name) {
      throw new ServerError(
        400,
        "Use a captain name of 2–20 letters, numbers, spaces, periods, apostrophes or hyphens.",
      );
    }
    return { name, accountId: null as string | null, fromMapId };
  }

  onJoin(client: Client) {
    const ship = new Ship();
    const spawnIndex = this.nextSpawn++;
    const auth = client.auth as {
      name: string;
      accountId: string | null;
      fromMapId: MapId | null;
    };
    const profile = auth.accountId && this.store ? this.store.getProfile(auth.accountId) : null;

    if (profile) {
      const stats = computeShipStats(profile);
      const holdsTerritory =
        profile.guildId && this.store ? this.store.doesGuildHoldTerritory(profile.guildId) : false;
      const territoryGoldBonus = holdsTerritory ? SOCIAL.territoryGoldBonus : 0;
      const territoryXpBonus = holdsTerritory ? SOCIAL.territoryXpBonus : 0;
      ship.name = profile.captainName;
      ship.shipAssetId = stats.assetId;
      ship.guildTag = profile.guildTag ?? "";
      ship.hp = stats.maxHp;
      ship.maxHp = stats.maxHp;
      ship.vp = stats.maxVp;
      ship.maxVp = stats.maxVp;
      ship.gold = profile.gold;
      ship.doubloons = profile.doubloons;
      ship.xp = profile.xp;
      ship.rank = profile.rank;
      ship.kills = profile.kills;
      ship.ammoType = "round_shot";
      ship.harpoonType = "copper_harpoon";
      for (const aid of LIMITED_AMMO_IDS) {
        setAmmoStock(ship, aid, profile.ammo[aid] ?? 0);
      }
      syncActionItemsToShip(ship, profile.actionItems);
      ship.activeBuffs = "";
      ship.salvageKeys = profile.salvageKeys;
      ship.marines = stats.marines;
      ship.visionRange = stats.visionRange;
      const incomingBoardDmgMult = profile.boardingGear.includes("boarding_chainmail")
        ? BOARDING_GEAR_CATALOG.boarding_chainmail.incomingBoardDmgMult
        : 1;

      this.shipRuntime.set(client.sessionId, {
        accountId: profile.accountId,
        guildId: profile.guildId,
        guildTag: profile.guildTag ?? "",
        guildName: profile.guildName ?? "",
        joinedAtMs: this.simTimeMs,
        lastFireAt: -10_000,
        lastBoardAt: -10_000,
        lastDamagedAt: -10_000,
        lastChatAt: -10_000,
        lastKeyHintAt: -10_000,
        lockboxesOpened: profile.lockboxesOpened,
        bossesSunk: profile.bossesSunk,
        burnTicksRemaining: 0,
        burnNextAtMs: 0,
        burnDamage: 0,
        burnSourceSessionId: "",
        weakenedUntilMs: -10_000,
        slowUntilMs: -10_000,
        slowFactor: 1,
        repairAccum: 0,
        repairEmitAccum: 0,
        vpRegenAccum: 0,
        speed: stats.speed,
        visionRange: stats.visionRange,
        cannonDamage: stats.cannonDamage,
        cannonReloadMs: stats.cannonReloadMs,
        repairPerSecond: stats.repairPerSecond,
        vpRegenPerSecond: stats.vpRegenPerSecond,
        damageReductionPct: stats.damageReductionPct,
        critChancePct: stats.critChancePct,
        boardingAttack: stats.boardingAttack,
        boardingDefense: stats.boardingDefense,
        boardingGoldMultiplier: stats.boardingGoldMultiplier,
        incomingBoardDmgMult,
        allyRepairPower: stats.allyRepairPower,
        baseGoldMultiplier: stats.goldMultiplier,
        baseXpMultiplier: stats.xpMultiplier,
        goldMultiplier: stats.goldMultiplier + territoryGoldBonus,
        xpMultiplier: stats.xpMultiplier + territoryXpBonus,
        harpoonDamage: stats.harpoonDamage,
        respawnIndex: spawnIndex,
        transferring: false,
        activeQuest: profile.activeQuest ? { ...profile.activeQuest } : null,
        actionItems: { ...profile.actionItems },
        actionCooldowns: {},
        buffs: {},
      });
    } else {
      ship.name = auth.name;
      ship.shipAssetId = "ship_cutter";
      ship.guildTag = "";
      ship.hp = COMBAT.baseMaxHp;
      ship.maxHp = COMBAT.baseMaxHp;
      ship.vp = 0;
      ship.maxVp = 0;
      ship.gold = 0;
      ship.doubloons = 0;
      ship.xp = 0;
      ship.rank = 1;
      ship.kills = 0;
      ship.ammoType = "round_shot";
      ship.harpoonType = "copper_harpoon";
      for (const aid of LIMITED_AMMO_IDS) {
        setAmmoStock(ship, aid, 0);
      }
      const emptyItems = emptyActionItems();
      syncActionItemsToShip(ship, emptyItems);
      ship.activeBuffs = "";
      ship.salvageKeys = 0;
      ship.marines = 5;
      ship.visionRange = 520;

      this.shipRuntime.set(client.sessionId, {
        accountId: null,
        guildId: null,
        guildTag: "",
        guildName: "",
        joinedAtMs: this.simTimeMs,
        lastFireAt: -10_000,
        lastBoardAt: -10_000,
        lastDamagedAt: -10_000,
        lastChatAt: -10_000,
        lastKeyHintAt: -10_000,
        lockboxesOpened: 0,
        bossesSunk: 0,
        burnTicksRemaining: 0,
        burnNextAtMs: 0,
        burnDamage: 0,
        burnSourceSessionId: "",
        weakenedUntilMs: -10_000,
        slowUntilMs: -10_000,
        slowFactor: 1,
        repairAccum: 0,
        repairEmitAccum: 0,
        vpRegenAccum: 0,
        speed: SEA.speed,
        visionRange: 520,
        cannonDamage: COMBAT.baseCannonDamage,
        cannonReloadMs: COMBAT.cannonReloadMs,
        repairPerSecond: COMBAT.repairPerSecond,
        vpRegenPerSecond: 0,
        damageReductionPct: 0,
        critChancePct: 0,
        boardingAttack: 35,
        boardingDefense: 10,
        boardingGoldMultiplier: 1,
        incomingBoardDmgMult: 1,
        allyRepairPower: 0,
        baseGoldMultiplier: 1,
        baseXpMultiplier: 1,
        goldMultiplier: 1,
        xpMultiplier: 1,
        harpoonDamage: COMBAT.baseHarpoonDamage,
        respawnIndex: spawnIndex,
        transferring: false,
        activeQuest: null,
        actionItems: emptyItems,
        actionCooldowns: {},
        buffs: {},
      });
    }

    const portalArrival = auth.fromMapId
      ? arrivalPointForMap(this.mapDef.id, auth.fromMapId)
      : null;

    const rawSpawn = portalArrival ?? this.defaultSpawnPoint(spawnIndex);

    const spawn = resolveIslandCollision(rawSpawn, SEA.radius, this.mapDef.islands);
    ship.x = ship.destinationX = spawn.x;
    ship.y = ship.destinationY = spawn.y;
    this.state.ships.set(client.sessionId, ship);

    const view = new StateView();
    view.add(ship);
    client.view = view;
    this.syncClientVisibility(client, ship);

    if (profile && this.liveBridge) {
      this.liveBridge.register({
        accountId: profile.accountId,
        sessionId: client.sessionId,
        guildId: profile.guildId,
        flushNow: () => this.persistShipNow(client.sessionId),
        applyProfile: nextProfile => this.applyProfileToShip(client.sessionId, nextProfile),
        kickReplaced: () => {
          void client.leave(4001, "SESSION_REPLACED");
        },
      });
    }
  }

  private applyProfileToShip(sessionId: string, profile: CaptainProfile) {
    const ship = this.state.ships.get(sessionId);
    const rt = this.shipRuntime.get(sessionId);
    if (!ship || !rt) return;
    const stats = computeShipStats(profile);
    const holdsTerritory =
      profile.guildId && this.store ? this.store.doesGuildHoldTerritory(profile.guildId) : false;
    const territoryGoldBonus = holdsTerritory ? SOCIAL.territoryGoldBonus : 0;
    const territoryXpBonus = holdsTerritory ? SOCIAL.territoryXpBonus : 0;

    const prevMaxHp = ship.maxHp;
    const prevMaxVp = ship.maxVp;

    ship.name = profile.captainName;
    ship.shipAssetId = stats.assetId;
    ship.guildTag = profile.guildTag ?? "";
    ship.hp = ship.hp >= prevMaxHp ? stats.maxHp : Math.min(ship.hp, stats.maxHp);
    ship.maxHp = stats.maxHp;
    ship.vp = ship.vp >= prevMaxVp ? stats.maxVp : Math.min(ship.vp, stats.maxVp);
    ship.maxVp = stats.maxVp;
    ship.gold = profile.gold;
    ship.doubloons = profile.doubloons;
    ship.xp = profile.xp;
    ship.rank = profile.rank;
    ship.kills = profile.kills;
    ship.salvageKeys = profile.salvageKeys;
    ship.marines = stats.marines;
    ship.visionRange = stats.visionRange;
    for (const aid of LIMITED_AMMO_IDS) {
      setAmmoStock(ship, aid, profile.ammo[aid] ?? 0);
    }
    rt.actionItems = { ...profile.actionItems };
    syncActionItemsToShip(ship, profile.actionItems);

    const incomingBoardDmgMult = profile.boardingGear.includes("boarding_chainmail")
      ? BOARDING_GEAR_CATALOG.boarding_chainmail.incomingBoardDmgMult
      : 1;
    rt.guildId = profile.guildId;
    rt.guildTag = profile.guildTag ?? "";
    rt.guildName = profile.guildName ?? "";
    rt.speed = stats.speed;
    rt.visionRange = stats.visionRange;
    rt.cannonDamage = stats.cannonDamage;
    rt.cannonReloadMs = stats.cannonReloadMs;
    rt.repairPerSecond = stats.repairPerSecond;
    rt.vpRegenPerSecond = stats.vpRegenPerSecond;
    rt.damageReductionPct = stats.damageReductionPct;
    rt.critChancePct = stats.critChancePct;
    rt.boardingAttack = stats.boardingAttack;
    rt.boardingDefense = stats.boardingDefense;
    rt.boardingGoldMultiplier = stats.boardingGoldMultiplier;
    rt.incomingBoardDmgMult = incomingBoardDmgMult;
    rt.allyRepairPower = stats.allyRepairPower;
    rt.baseGoldMultiplier = stats.goldMultiplier;
    rt.baseXpMultiplier = stats.xpMultiplier;
    rt.goldMultiplier = stats.goldMultiplier + territoryGoldBonus;
    rt.xpMultiplier = stats.xpMultiplier + territoryXpBonus;
    rt.harpoonDamage = stats.harpoonDamage;
    rt.activeQuest = profile.activeQuest ? { ...profile.activeQuest } : null;
    this.dirtyAccountIds.delete(profile.accountId);
  }

  onLeave(client: Client) {
    client.view?.dispose();
    const rt = this.shipRuntime.get(client.sessionId);
    if (rt && !rt.transferring) {
      this.persistShipNow(client.sessionId);
    }
    if (rt?.accountId) {
      this.liveBridge?.unregister(rt.accountId, client.sessionId);
    }
    this.flushSocialQueues();
    const departedTargetId = formatTargetId("ship", client.sessionId);
    this.state.ships.delete(client.sessionId);
    this.shipRuntime.delete(client.sessionId);
    this.clearTargetLocks(departedTargetId);
    for (const npc of this.state.npcs.values()) {
      if (npc.targetSessionId === client.sessionId) npc.targetSessionId = "";
    }
    for (const monster of this.state.monsters.values()) {
      if (monster.targetSessionId === client.sessionId) monster.targetSessionId = "";
    }
  }

  onDispose() {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    for (const [sessionId, rt] of this.shipRuntime.entries()) {
      this.persistShipNow(sessionId);
      if (rt.accountId) {
        this.liveBridge?.unregister(rt.accountId, sessionId);
      }
    }
    this.flushSocialQueues();
    this.dirtyAccountIds.clear();
  }

  private clampOpenSea(point: Point): Point {
    const resolved = resolveIslandCollision(point, SEA.radius, this.mapDef.islands);
    let x = resolved.x;
    let y = resolved.y;
    for (const island of this.mapDef.islands) {
      if (island.safeZoneRadius <= 0) continue;
      const dx = x - island.x;
      const dy = y - island.y;
      const dist = Math.hypot(dx, dy);
      const minSafe = island.safeZoneRadius + 24;
      if (dist < minSafe) {
        const ux = dist === 0 ? 1 : dx / dist;
        const uy = dist === 0 ? 0 : dy / dist;
        x = Math.max(SEA.radius, Math.min(SEA.width - SEA.radius, island.x + ux * minSafe));
        y = Math.max(SEA.radius, Math.min(SEA.height - SEA.radius, island.y + uy * minSafe));
      }
    }
    return { x, y };
  }

  private markDirty(rt: ShipRuntime) {
    if (rt.accountId) this.dirtyAccountIds.add(rt.accountId);
  }

  private safeHarborName(): string {
    return this.mapDef.islands.find(i => i.safeZoneRadius > 0)?.name ?? "Safe Harbor";
  }

  private lockboxGold(): number {
    return this.mapDef.id === "3-1" ? 180 : 120;
  }

  private lockboxDoubloons(): number {
    return this.mapDef.id === "3-1" ? 20 : 15;
  }

  private lockboxXp(): number {
    return this.mapDef.id === "3-1" ? 45 : 30;
  }

  private defaultSpawnPoint(index: number): Point {
    if (this.mapDef.id === "1-1") {
      return { x: 840 + (index % SEA.maxPlayers) * 42, y: 1380 };
    }
    const safePort = this.mapDef.islands.find(i => i.safeZoneRadius > 0);
    if (safePort) {
      return safeHarborRespawnPoint(safePort, index);
    }
    return { x: 180, y: 420 + (index % 4) * 55 };
  }

  private persistShipNow(sessionId: string, mapOverride?: MapId) {
    if (!this.store) return;
    const ship = this.state.ships.get(sessionId);
    const rt = this.shipRuntime.get(sessionId);
    if (!ship || !rt || !rt.accountId) return;
    const ammo: Partial<Record<LimitedAmmoId, number>> = {};
    for (const aid of LIMITED_AMMO_IDS) {
      ammo[aid] = getAmmoStock(ship, aid);
    }
    this.store.saveVoyageProgress(rt.accountId, {
      gold: ship.gold,
      doubloons: ship.doubloons,
      xp: ship.xp,
      rank: ship.rank,
      kills: ship.kills,
      currentMapId: mapOverride ?? this.mapDef.id,
      ammo,
      actionItems: { ...rt.actionItems },
      salvageKeys: ship.salvageKeys,
      lockboxesOpened: rt.lockboxesOpened,
      bossesSunk: rt.bossesSunk,
      activeQuest: rt.activeQuest,
    });
    this.dirtyAccountIds.delete(rt.accountId);
  }

  private queueLogbook(rt: ShipRuntime, category: LogbookCategory, summary: string) {
    if (!rt.accountId || !this.store) return;
    this.pendingLogbook.push({ accountId: rt.accountId, category, summary });
  }

  private syncTowersFromStore() {
    const outpost = this.mapDef.territory;
    if (!outpost || !this.store) return;
    const territory = this.store.getTerritory(outpost.id);
    if (!territory) return;
    if (territory.ownerGuildId !== this.territoryOwnerGuildId) {
      this.territoryOwnerGuildId = territory.ownerGuildId;
      this.state.territoryOwnerTag = territory.ownerGuildTag ?? "";
      this.state.territoryOwnerName = territory.ownerGuildName ?? "";
    }
    for (const tInfo of territory.towers) {
      const id = `${outpost.id}_${tInfo.slot}`;
      if (this.pendingTowerDeletes.some(d => d.territoryId === outpost.id && d.slot === tInfo.slot)) {
        continue;
      }
      if (!this.state.towers.has(id) && tInfo.hp > 0) {
        const offset = ISLAND_TOWER_OFFSETS[tInfo.slot] ?? { x: 0, y: 0 };
        const tower = new IslandTower();
        tower.id = id;
        tower.territoryId = outpost.id;
        tower.slot = tInfo.slot;
        tower.towerType = tInfo.towerType;
        tower.guildId = territory.ownerGuildId ?? "";
        tower.guildTag = territory.ownerGuildTag ?? "";
        tower.x = outpost.x + offset.x;
        tower.y = outpost.y + offset.y;
        tower.hp = tInfo.hp;
        tower.maxHp = tInfo.maxHp;
        this.state.towers.set(id, tower);
        this.towerRuntime.set(id, {
          id,
          territoryId: outpost.id,
          slot: tInfo.slot,
          towerType: tInfo.towerType,
          lastFireAt: -10_000,
        });
      }
    }
  }

  private flushSocialQueues() {
    if (!this.store) return;
    if (this.pendingTowerDeletes.length > 0) {
      const dels = this.pendingTowerDeletes.splice(0, this.pendingTowerDeletes.length);
      for (const d of dels) {
        this.store.deleteTerritoryTower(d.territoryId, d.slot);
      }
    }
    if (this.pendingTerritorySave) {
      const t = this.pendingTerritorySave;
      this.pendingTerritorySave = null;
      this.store.setTerritoryOwner(t.id, t.mapId, t.name, t.guildId, t.guildTag, t.guildName);
    }
    if (this.pendingLogbook.length > 0) {
      const batch = this.pendingLogbook.splice(0, this.pendingLogbook.length);
      this.store.appendLogbookBatch(batch);
    }
  }

  private flushDirtyAccounts() {
    if (!this.store) return;
    this.flushSocialQueues();
    if (this.mapDef.territory) {
      this.syncTowersFromStore();
    }
    if (this.dirtyAccountIds.size === 0) return;
    for (const [sessionId, rt] of this.shipRuntime) {
      if (rt.accountId && this.dirtyAccountIds.has(rt.accountId)) {
        this.persistShipNow(sessionId);
      }
    }
    this.dirtyAccountIds.clear();
  }

  private triggerPortalTransfer(
    client: Client,
    ship: Ship,
    rt: ShipRuntime,
    portal: MapPortal,
  ) {
    if (rt.transferring) return;
    rt.transferring = true;
    ship.combatMode = "none";
    ship.repairing = false;
    ship.destinationX = ship.x;
    ship.destinationY = ship.y;
    const targetMap = MAPS[portal.targetMapId];
    this.queueLogbook(rt, "voyage", `Crossed sea gate into Sector ${targetMap.code} (${targetMap.name}).`);
    this.persistShipNow(client.sessionId, portal.targetMapId);
    if (rt.accountId) {
      this.liveBridge?.unregister(rt.accountId, client.sessionId);
    }
    this.flushSocialQueues();
    const payload: PortalTransferEvent = {
      targetMapId: portal.targetMapId,
      fromMapId: this.mapDef.id,
      mapName: targetMap.name,
    };
    client.send("portalTransfer", payload);
  }

  private handleBoardCommand(sessionId: string) {
    const ship = this.state.ships.get(sessionId);
    const rt = this.shipRuntime.get(sessionId);
    if (!ship || !rt) return;
    if (!ship.targetId) {
      this.sendClientError(sessionId, "INVALID_TARGET", "Lock a weakened enemy ship to board.");
      return;
    }
    const target = this.resolveTarget(ship.targetId);
    if (!target) {
      ship.targetId = "";
      ship.combatMode = "none";
      this.sendClientError(sessionId, "INVALID_TARGET", "Locked target is no longer on the chart.");
      return;
    }
    if (this.simTimeMs - rt.lastBoardAt < COMBAT.boardingCooldownMs) {
      this.sendClientError(
        sessionId,
        "COMBAT_COOLDOWN",
        "Your boarding marines are regrouping (6s cooldown).",
      );
      return;
    }
    if (target.kind === "tower") {
      this.sendClientError(sessionId, "WRONG_TARGET", "Defense towers cannot be boarded. Use cannons.");
      return;
    }
    const targetWeakened =
      target.kind === "npc"
        ? this.simTimeMs < (this.npcRuntime.get(target.entityId)?.weakenedUntilMs ?? -10_000)
        : target.kind === "ship"
          ? this.simTimeMs < (this.shipRuntime.get(target.entityId)?.weakenedUntilMs ?? -10_000)
          : false;
    const check = canBoardTarget(
      ship,
      target.entity,
      target.kind,
      target.entity.hp,
      target.entity.maxHp,
      ship.marines,
      this.mapDef.islands,
      this.mapDef.pvpMode === "full",
      targetWeakened,
    );
    if (!check.ok) {
      const messages: Record<typeof check.reason, string> = {
        WRONG_TARGET: "This target cannot be boarded. Use cannons or harpoons instead.",
        SAFE_HARBOR: `Boarding is forbidden inside ${this.safeHarborName()}'s safe harbor.`,
        PVP_PROTECTED:
          "PvP boarding is disabled in coastal sectors. Sail to Sector 2/1 (Marrow Sound).",
        NEED_MARINES: `Hire at least ${COMBAT.boardingMinMarines} boarding marines at the Tavern.`,
        TARGET_TOO_STRONG:
          "Weaken the enemy ship to 50% HP (65% with Grapeshot) before boarding.",
        OUT_OF_RANGE: `Close to within ${COMBAT.boardingRange} units to throw grappling hooks.`,
      };
      this.sendClientError(sessionId, check.reason, messages[check.reason]);
      return;
    }

    rt.lastBoardAt = this.simTimeMs;
    ship.repairing = false;
    const victimRt = target.kind === "ship" ? this.shipRuntime.get(target.entityId) : undefined;
    const defenderDef =
      target.kind === "npc"
        ? target.entity.tier === 3
          ? 35
          : target.entity.tier === 2
            ? 20
            : 10
        : (victimRt?.boardingDefense ?? 0);
    const rawBoardDmg = Math.max(
      12,
      Math.round(rt.boardingAttack - defenderDef * 0.25),
    );
    const damage =
      target.kind === "ship" && victimRt
        ? Math.max(10, Math.round(rawBoardDmg * victimRt.incomingBoardDmgMult))
        : rawBoardDmg;
    const baseBonusGold =
      target.kind === "npc"
        ? target.entity.tier === 3
          ? 65
          : target.entity.tier === 2
            ? 35
            : 20
        : 40;
    const bonusGold = Math.round(baseBonusGold * rt.goldMultiplier * rt.boardingGoldMultiplier);

    target.entity.hp = Math.max(0, target.entity.hp - damage);
    const captured = target.entity.hp <= 0;
    ship.gold += bonusGold;
    this.markDirty(rt);

    if (target.kind === "npc") {
      if (!target.entity.targetSessionId) target.entity.targetSessionId = sessionId;
      const npcRt = this.npcRuntime.get(target.entityId);
      if (npcRt) {
        npcRt.damageBySession.set(sessionId, (npcRt.damageBySession.get(sessionId) ?? 0) + damage);
      }
      let bootyText = "";
      if (captured) {
        if (target.entity.tier === 3) {
          ship.apShotCount += 5;
          bootyText = ", +5 AP Shot";
        } else {
          ship.chainShotCount += 5;
          bootyText = ", +5 Chain Shot";
        }
      }
      this.queueLogbook(
        rt,
        "boarding",
        `${captured ? "Captured" : "Boarded"} ${target.entity.name} (+${bonusGold}g salvage${bootyText}).`,
      );
      this.emitCombat({
        type: "board",
        fromX: ship.x,
        fromY: ship.y,
        toX: target.entity.x,
        toY: target.entity.y,
        damage,
        bonusGold,
        captured,
        targetId: ship.targetId,
      });
      if (captured) {
        this.handleNpcSunk(target.entityId, target.entity, sessionId, ship, rt, 1.4);
      }
    } else if (target.kind === "ship") {
      target.entity.repairing = false;
      if (victimRt) victimRt.lastDamagedAt = this.simTimeMs;
      this.queueLogbook(
        rt,
        "boarding",
        `${captured ? "Captured" : "Boarded"} ${target.entity.name} (+${bonusGold}g salvage).`,
      );
      this.emitCombat({
        type: "board",
        fromX: ship.x,
        fromY: ship.y,
        toX: target.entity.x,
        toY: target.entity.y,
        damage,
        bonusGold,
        captured,
        targetId: ship.targetId,
      });
      if (captured) {
        ship.xp += Math.round(COMBAT.playerKillXp * rt.xpMultiplier);
        ship.kills += 1;
        this.markDirty(rt);
        this.respawnPlayerShip(target.entityId, target.entity);
      }
    }
  }

  private syncClientVisibility(client: Client, ownShip: Ship) {
    const view = client.view;
    if (!view) return;
    const enterR = Math.max(260, ownShip.visionRange || 520);
    const exitR = enterR + 40;
    if (!view.has(ownShip)) view.add(ownShip);

    const syncCollection = <
      T extends Ship | NpcShip | SeaMonster | Glitter | IslandTower | SeaMine,
    >(
      collection: Map<string, T>,
      kind: "ship" | "npc" | "monster" | "glitter" | "tower" | "mine",
      skipId?: string,
    ) => {
      for (const [id, entity] of collection.entries()) {
        if (skipId && id === skipId) continue;
        const d = Math.hypot(entity.x - ownShip.x, entity.y - ownShip.y);
        const visible = view.has(entity);
        if (!visible && d <= enterR) {
          view.add(entity);
        } else if (visible && d > exitR) {
          view.remove(entity);
          if (
            (kind === "ship" || kind === "npc" || kind === "monster" || kind === "tower") &&
            ownShip.targetId === formatTargetId(kind, id)
          ) {
            ownShip.targetId = "";
            ownShip.combatMode = "none";
          }
        }
      }
    };

    syncCollection(this.state.ships, "ship", client.sessionId);
    syncCollection(this.state.npcs, "npc");
    syncCollection(this.state.monsters, "monster");
    syncCollection(this.state.glitters, "glitter");
    syncCollection(this.state.towers, "tower");
    syncCollection(this.state.mines, "mine");
  }

  private emitCombat(event: CombatEvent) {
    const eventSessionId = "sessionId" in event ? event.sessionId : undefined;
    const ex = "x" in event ? event.x : event.toX;
    const ey = "y" in event ? event.y : event.toY;
    const fx = "fromX" in event ? event.fromX : ex;
    const fy = "fromY" in event ? event.fromY : ey;
    for (const client of this.clients) {
      const ownShip = this.state.ships.get(client.sessionId);
      if (!ownShip) continue;
      if (eventSessionId && client.sessionId === eventSessionId) {
        client.send("combatEvent", event);
        continue;
      }
      const range = Math.max(260, ownShip.visionRange || 520) + 160;
      if (
        Math.hypot(ex - ownShip.x, ey - ownShip.y) <= range ||
        Math.hypot(fx - ownShip.x, fy - ownShip.y) <= range
      ) {
        client.send("combatEvent", event);
      }
    }
  }

  private applyDamageToShip(
    _sessionId: string,
    ship: Ship,
    rt: ShipRuntime | undefined,
    rawDamage: number,
    ammoSpec?: AmmoSpec,
  ): { totalDamage: number; vpDamage: number; hpDamage: number; sunk: boolean } {
    const platesActive = rt && this.simTimeMs < (rt.buffs.armor_plates ?? -10_000) ? 0.2 : 0;
    const red = Math.min(0.5, (rt?.damageReductionPct ?? 0) + platesActive);
    const mitigated = Math.max(1, Math.round(rawDamage * (1 - red)));
    let vpDamage = 0;
    let remaining = mitigated;
    if (ship.vp > 0) {
      const vpMult = ammoSpec?.vpDamageMultiplier ?? 1;
      const effectiveVpHit = Math.round(remaining * vpMult);
      if (ship.vp >= effectiveVpHit) {
        vpDamage = effectiveVpHit;
        ship.vp -= effectiveVpHit;
        remaining = 0;
      } else {
        vpDamage = ship.vp;
        const consumedRaw = Math.ceil(ship.vp / vpMult);
        ship.vp = 0;
        remaining = Math.max(0, remaining - consumedRaw);
      }
    }
    const hpDamage = Math.min(ship.hp, remaining);
    ship.hp = Math.max(0, ship.hp - remaining);
    ship.repairing = false;
    if (rt) rt.lastDamagedAt = this.simTimeMs;
    return {
      totalDamage: vpDamage + hpDamage,
      vpDamage,
      hpDamage,
      sunk: ship.hp <= 0,
    };
  }

  private refreshActiveBuffs(ship: Ship, rt: ShipRuntime) {
    const active: string[] = [];
    if (this.simTimeMs < (rt.buffs.black_gunpowder ?? -10_000)) active.push("powder");
    if (this.simTimeMs < (rt.buffs.armor_plates ?? -10_000)) active.push("plates");
    if (this.simTimeMs < (rt.buffs.swiftwind ?? -10_000)) active.push("swift");
    const next = active.join(",");
    if (ship.activeBuffs !== next) ship.activeBuffs = next;
  }

  private handleActionItem(sessionId: string, itemId: ActionItemId) {
    const ship = this.state.ships.get(sessionId);
    const rt = this.shipRuntime.get(sessionId);
    if (!ship || !rt) return;
    const spec = ACTION_ITEM_CATALOG[itemId];
    if ((rt.actionItems[itemId] ?? 0) <= 0) {
      this.sendClientError(sessionId, "NO_ITEM", `No ${spec.name} remaining. Restock in Harbor.`);
      return;
    }
    const lastUsed = rt.actionCooldowns[itemId] ?? -60_000;
    if (this.simTimeMs - lastUsed < spec.cooldownMs) {
      this.sendClientError(
        sessionId,
        "ACTION_COOLDOWN",
        `${spec.name} is still recharging.`,
      );
      return;
    }

    if (itemId === "emergency_patch") {
      if (ship.hp >= ship.maxHp) {
        this.sendClientError(sessionId, "FULL_HP", "Your hull is already in full trim.");
        return;
      }
      const healed = Math.min(ship.maxHp - ship.hp, Math.round(ship.maxHp * 0.3));
      ship.hp += healed;
      rt.actionItems[itemId] -= 1;
      rt.actionCooldowns[itemId] = this.simTimeMs;
      syncActionItemsToShip(ship, rt.actionItems);
      this.markDirty(rt);
      this.emitCombat({ type: "action", itemId, sessionId, x: ship.x, y: ship.y, value: healed });
      return;
    }

    if (itemId === "black_gunpowder" || itemId === "armor_plates" || itemId === "swiftwind") {
      rt.actionItems[itemId] -= 1;
      rt.actionCooldowns[itemId] = this.simTimeMs;
      rt.buffs[itemId] = this.simTimeMs + spec.durationMs;
      syncActionItemsToShip(ship, rt.actionItems);
      this.refreshActiveBuffs(ship, rt);
      this.markDirty(rt);
      this.emitCombat({ type: "action", itemId, sessionId, x: ship.x, y: ship.y });
      return;
    }

    if (itemId === "dragonfire_rocket") {
      if (!ship.targetId) {
        this.sendClientError(sessionId, "INVALID_TARGET", "Lock a target ship, NPC, or tower first.");
        return;
      }
      const target = this.resolveTarget(ship.targetId);
      if (!target || target.kind === "monster") {
        this.sendClientError(
          sessionId,
          "WRONG_TARGET",
          "Dragonfire Rockets target ships, NPCs, or defense towers.",
        );
        return;
      }
      if (
        isPointInSafeHarbor(ship, this.mapDef.islands) ||
        isPointInSafeHarbor(target.entity, this.mapDef.islands)
      ) {
        this.sendClientError(sessionId, "SAFE_HARBOR", "Rockets are locked inside safe harbor.");
        return;
      }
      if (target.kind === "ship" && this.mapDef.pvpMode !== "full") {
        this.sendClientError(sessionId, "PVP_PROTECTED", "PvP is disabled in this coastal sector.");
        return;
      }
      if (
        target.kind === "tower" &&
        target.entity.guildId &&
        target.entity.guildId === rt.guildId
      ) {
        this.sendClientError(sessionId, "WRONG_TARGET", "Cannot strike your own Battalion's tower.");
        return;
      }
      if (Math.hypot(target.entity.x - ship.x, target.entity.y - ship.y) > ROCKET_RULES.range) {
        this.sendClientError(
          sessionId,
          "OUT_OF_RANGE",
          `Target must be within ${ROCKET_RULES.range} units for Dragonfire Rocket.`,
        );
        return;
      }
      rt.actionItems[itemId] -= 1;
      rt.actionCooldowns[itemId] = this.simTimeMs;
      syncActionItemsToShip(ship, rt.actionItems);
      this.markDirty(rt);

      const dmg = ROCKET_RULES.damage;
      this.emitCombat({
        type: "action",
        itemId,
        sessionId,
        x: ship.x,
        y: ship.y,
        targetX: target.entity.x,
        targetY: target.entity.y,
        value: dmg,
      });

      if (target.kind === "npc") {
        const npcRt = this.npcRuntime.get(target.entityId);
        target.entity.hp = Math.max(0, target.entity.hp - dmg);
        if (!target.entity.targetSessionId) target.entity.targetSessionId = sessionId;
        if (npcRt) {
          npcRt.damageBySession.set(sessionId, (npcRt.damageBySession.get(sessionId) ?? 0) + dmg);
          npcRt.burnDamage = ROCKET_RULES.burnDamage;
          npcRt.burnTicksRemaining = Math.max(npcRt.burnTicksRemaining, ROCKET_RULES.burnTicks);
          npcRt.burnNextAtMs = this.simTimeMs + ROCKET_RULES.burnIntervalMs;
          npcRt.burnSourceSessionId = sessionId;
        }
        if (target.entity.hp <= 0) {
          this.handleNpcSunk(target.entityId, target.entity, sessionId, ship, rt);
        }
      } else if (target.kind === "tower") {
        this.applyDamageToTower(target.entityId, dmg, sessionId, rt);
      } else if (target.kind === "ship") {
        const vRt = this.shipRuntime.get(target.entityId);
        const res = this.applyDamageToShip(target.entityId, target.entity, vRt, dmg);
        if (vRt) {
          vRt.burnDamage = ROCKET_RULES.burnDamage;
          vRt.burnTicksRemaining = Math.max(vRt.burnTicksRemaining, ROCKET_RULES.burnTicks);
          vRt.burnNextAtMs = this.simTimeMs + ROCKET_RULES.burnIntervalMs;
          vRt.burnSourceSessionId = sessionId;
        }
        if (res.sunk) {
          ship.xp += Math.round(COMBAT.playerKillXp * rt.xpMultiplier);
          ship.kills += 1;
          this.markDirty(rt);
          this.respawnPlayerShip(target.entityId, target.entity);
        }
      }
      return;
    }

    if (itemId === "contact_mine") {
      if (isPointInSafeHarbor(ship, this.mapDef.islands)) {
        this.sendClientError(sessionId, "SAFE_HARBOR", "Cannot deploy mines inside safe harbor.");
        return;
      }
      rt.actionItems[itemId] -= 1;
      rt.actionCooldowns[itemId] = this.simTimeMs;
      syncActionItemsToShip(ship, rt.actionItems);
      this.markDirty(rt);
      const mineId = `mine_${this.nextMineSeq++}`;
      const mine = new SeaMine();
      mine.id = mineId;
      mine.ownerSessionId = sessionId;
      mine.ownerGuildId = rt.guildId ?? "";
      mine.x = ship.x;
      mine.y = ship.y;
      this.state.mines.set(mineId, mine);
      this.mineRuntime.set(mineId, {
        id: mineId,
        ownerSessionId: sessionId,
        ownerGuildId: rt.guildId ?? "",
        createdAt: this.simTimeMs,
      });
      this.emitCombat({ type: "action", itemId, sessionId, x: ship.x, y: ship.y });
    }
  }

  private resolveTarget(targetId: string) {
    const parsed = parseTargetId(targetId);
    if (!parsed) return null;
    if (parsed.kind === "ship") {
      const entity = this.state.ships.get(parsed.entityId);
      return entity ? { kind: "ship" as const, entityId: parsed.entityId, entity } : null;
    }
    if (parsed.kind === "npc") {
      const entity = this.state.npcs.get(parsed.entityId);
      return entity ? { kind: "npc" as const, entityId: parsed.entityId, entity } : null;
    }
    if (parsed.kind === "tower") {
      const entity = this.state.towers.get(parsed.entityId);
      return entity ? { kind: "tower" as const, entityId: parsed.entityId, entity } : null;
    }
    const entity = this.state.monsters.get(parsed.entityId);
    return entity ? { kind: "monster" as const, entityId: parsed.entityId, entity } : null;
  }

  private clearTargetLocks(targetId: string) {
    for (const ship of this.state.ships.values()) {
      if (ship.targetId === targetId) {
        ship.targetId = "";
        ship.combatMode = "none";
      }
    }
  }

  private spawnNpc(id: string, archetype: NpcArchetypeId, home: Point, waypoints: readonly Point[]) {
    const spec = NPC_ARCHETYPES[archetype];
    const npc = new NpcShip();
    npc.id = id;
    npc.archetype = archetype;
    npc.name = spec.name;
    npc.assetId = spec.assetId;
    npc.tier = spec.tier;
    npc.x = npc.destinationX = home.x;
    npc.y = npc.destinationY = home.y;
    npc.hp = spec.maxHp;
    npc.maxHp = spec.maxHp;
    npc.aggressive = spec.aggressive;
    npc.targetSessionId = "";
    this.state.npcs.set(id, npc);
    this.npcRuntime.set(id, {
      id,
      archetype,
      home: { ...home },
      waypoints: waypoints.map(w => ({ ...w })),
      waypointIndex: 0,
      lastFireAt: -10_000,
      patrolWaitMs: 0,
      slowUntilMs: -10_000,
      slowFactor: 1,
      burnTicksRemaining: 0,
      burnNextAtMs: 0,
      burnDamage: 0,
      burnSourceSessionId: "",
      weakenedUntilMs: -10_000,
      damageBySession: new Map(),
    });
  }

  private spawnMonster(
    id: string,
    archetype: MonsterArchetypeId,
    home: Point,
    waypoints: readonly Point[],
  ) {
    const spec = MONSTER_ARCHETYPES[archetype];
    const monster = new SeaMonster();
    monster.id = id;
    monster.archetype = archetype;
    monster.name = spec.name;
    monster.assetId = spec.assetId;
    monster.x = monster.destinationX = home.x;
    monster.y = monster.destinationY = home.y;
    monster.hp = spec.maxHp;
    monster.maxHp = spec.maxHp;
    monster.targetSessionId = "";
    this.state.monsters.set(id, monster);
    this.monsterRuntime.set(id, {
      id,
      archetype,
      home: { ...home },
      waypoints: waypoints.map(w => ({ ...w })),
      waypointIndex: 0,
      lastFireAt: -10_000,
      patrolWaitMs: 0,
      damageBySession: new Map(),
    });
  }

  private spawnGlitter(kind: "drift" | "wreck" | "lockbox", point: Point, gold: number) {
    const id = `g_${this.nextGlitterSeq++}`;
    const safe = this.clampOpenSea(point);
    const glitter = new Glitter();
    glitter.id = id;
    glitter.kind = kind;
    glitter.x = safe.x;
    glitter.y = safe.y;
    glitter.gold = gold;
    this.state.glitters.set(id, glitter);
    this.glitterRuntime.set(id, { createdAt: this.simTimeMs, kind });
  }

  private countGlittersByKind(kind: "drift" | "wreck" | "lockbox"): number {
    let count = 0;
    for (const rt of this.glitterRuntime.values()) {
      if (rt.kind === kind) count++;
    }
    return count;
  }

  private countAmbientGlitters(): number {
    return this.countGlittersByKind("drift");
  }

  private spawnAmbientGlitter() {
    const spots = this.mapDef.glitters;
    const base = spots[this.ambientCursor++ % spots.length];
    const [minG, maxG] = this.mapDef.glitterGoldRange;
    const span = Math.max(1, maxG - minG + 1);
    const gold = minG + ((this.nextGlitterSeq * 7) % span);
    this.spawnGlitter("drift", base, gold);
  }

  private sendClientError(sessionId: string, code: string, message: string) {
    const client = this.clients.find(c => c.sessionId === sessionId);
    if (client) client.send("commandError", { code, message });
  }

  private tickSimulation(dt: number) {
    // 1. Move player ships, handle glitters, portals & repair
    for (const [sessionId, ship] of this.state.ships) {
      const rt = this.shipRuntime.get(sessionId);
      if (!rt || rt.transferring) continue;

      const prevX = ship.x;
      const prevY = ship.y;
      const swiftMult = this.simTimeMs < (rt.buffs.swiftwind ?? -10_000) ? 1.25 : 1;
      const speedMult =
        (this.simTimeMs < rt.slowUntilMs ? rt.slowFactor : 1) *
        swiftMult *
        hullDamageSpeedFactor(ship.hp, ship.maxHp);
      this.refreshActiveBuffs(ship, rt);
      stepMovement(ship, dt, this.mapDef.islands, rt.speed * speedMult);
      if (Math.hypot(ship.x - prevX, ship.y - prevY) > 0.01) {
        ship.repairing = false;
      }

      // Auto-cross portal if sailed inside core gate after arrival grace period
      if (this.simTimeMs - rt.joinedAtMs >= 2500) {
        for (const portal of this.mapDef.portals) {
          if (Math.hypot(ship.x - portal.x, ship.y - portal.y) <= 44) {
            const client = this.clients.find(c => c.sessionId === sessionId);
            if (client) {
              this.triggerPortalTransfer(client, ship, rt, portal);
              break;
            }
          }
        }
        if (rt.transferring) continue;
      }

      // Collect nearby Drift / Wreck Glitters & Sunken Lockboxes
      for (const [glitterId, glitter] of [...this.state.glitters.entries()]) {
        if (Math.hypot(ship.x - glitter.x, ship.y - glitter.y) <= COMBAT.glitterPickupRadius) {
          if (glitter.kind === "lockbox") {
            if (ship.salvageKeys <= 0) {
              if (this.simTimeMs - rt.lastKeyHintAt >= 5000) {
                rt.lastKeyHintAt = this.simTimeMs;
                this.sendClientError(
                  sessionId,
                  "NEED_KEY",
                  "Carry a Salvage Key from the Salvage Exchange to open Sunken Lockboxes.",
                );
              }
              continue;
            }
            ship.salvageKeys -= 1;
            rt.lockboxesOpened += 1;
            const gainedGold = Math.round(glitter.gold * rt.goldMultiplier);
            const gainedDoubloons = this.lockboxDoubloons();
            const gainedXp = Math.round(this.lockboxXp() * rt.xpMultiplier);
            ship.gold += gainedGold;
            ship.doubloons += gainedDoubloons;
            ship.xp += gainedXp;
            ship.apShotCount += 5;
            if (rt.activeQuest && rt.activeQuest.status === "active") {
              rt.activeQuest.glitters += 1;
            }
            this.markDirty(rt);
            this.queueLogbook(
              rt,
              "voyage",
              `Unlocked a Sunken Lockbox in ${this.mapDef.code} (+${gainedGold}g, +${gainedDoubloons} Db, +${gainedXp} XP, +5 AP Shot).`,
            );
            this.state.glitters.delete(glitterId);
            this.glitterRuntime.delete(glitterId);
            this.emitCombat({
              type: "loot",
              x: glitter.x,
              y: glitter.y,
              gold: gainedGold,
              xp: gainedXp,
              doubloons: gainedDoubloons,
              sessionId,
              kind: "lockbox",
            });
            continue;
          }
          const ownedHere =
            Boolean(rt.guildId && this.territoryOwnerGuildId && rt.guildId === this.territoryOwnerGuildId);
          const sectorBonus = ownedHere ? 1.1 : 1;
          const gained = Math.round(glitter.gold * rt.goldMultiplier * sectorBonus);
          ship.gold += gained;
          if (rt.activeQuest && rt.activeQuest.status === "active") {
            rt.activeQuest.glitters += 1;
          }
          this.markDirty(rt);
          const gKind = glitter.kind === "wreck" ? "wreck" : "drift";
          this.state.glitters.delete(glitterId);
          this.glitterRuntime.delete(glitterId);
          this.emitCombat({
            type: "loot",
            x: glitter.x,
            y: glitter.y,
            gold: gained,
            xp: 0,
            sessionId,
            kind: gKind,
          });
        }
      }

      // Out-of-combat passive Shield (VP) recharge
      if (ship.maxVp > 0 && ship.vp < ship.maxVp && this.simTimeMs - rt.lastDamagedAt >= 6000) {
        const vpRate = ship.repairing ? rt.vpRegenPerSecond * 1.5 : rt.vpRegenPerSecond;
        rt.vpRegenAccum += (vpRate * dt) / 1000;
        const wholeVp = Math.floor(rt.vpRegenAccum);
        if (wholeVp > 0) {
          rt.vpRegenAccum -= wholeVp;
          ship.vp = Math.min(ship.maxVp, ship.vp + wholeVp);
        }
      }

      // Out-of-combat repair tick
      if (ship.repairing) {
        if (this.simTimeMs - rt.lastDamagedAt < COMBAT.repairCombatLockMs || ship.hp >= ship.maxHp) {
          ship.repairing = false;
        } else {
          rt.repairAccum += (rt.repairPerSecond * dt) / 1000;
          const whole = Math.floor(rt.repairAccum);
          if (whole > 0) {
            rt.repairAccum -= whole;
            const before = ship.hp;
            ship.hp = Math.min(ship.maxHp, ship.hp + whole);
            rt.repairEmitAccum += ship.hp - before;
          }
          if (rt.repairEmitAccum >= 10 || ship.hp >= ship.maxHp) {
            if (rt.repairEmitAccum > 0) {
              this.emitCombat({
                type: "repair",
                sessionId,
                x: ship.x,
                y: ship.y,
                healed: rt.repairEmitAccum,
              });
              rt.repairEmitAccum = 0;
            }
            if (ship.hp >= ship.maxHp) ship.repairing = false;
          }
        }
      }

      // Player combat auto-fire when armed
      if (ship.combatMode === "cannon" || ship.combatMode === "harpoon") {
        this.processPlayerAttack(sessionId, ship, rt);
      }
    }

    // 2. Step NPC pirate ships
    this.tickNpcs(dt);

    // 3. Step Sea Monsters
    this.tickMonsters(dt);

    // 4. Expire old wreck glitters & maintain ambient supply
    for (const [id, rt] of [...this.glitterRuntime.entries()]) {
      if (rt.kind === "wreck" && this.simTimeMs - rt.createdAt > COMBAT.glitterLifetimeMs) {
        this.state.glitters.delete(id);
        this.glitterRuntime.delete(id);
      }
    }
    while (this.countAmbientGlitters() < COMBAT.worldGlitterTarget) {
      this.spawnAmbientGlitter();
    }
    if (this.mapDef.lockboxes && this.countGlittersByKind("lockbox") < this.mapDef.lockboxes.length) {
      const idx = this.ambientCursor++ % this.mapDef.lockboxes.length;
      this.spawnGlitter("lockbox", this.mapDef.lockboxes[idx], this.lockboxGold());
    }

    // 5. Process respawns
    for (let i = this.respawns.length - 1; i >= 0; i--) {
      const entry = this.respawns[i];
      if (this.simTimeMs >= entry.readyAt) {
        this.respawns.splice(i, 1);
        if (entry.kind === "npc") {
          this.spawnNpc(entry.id, entry.archetype as NpcArchetypeId, entry.home, entry.waypoints);
        } else {
          this.spawnMonster(
            entry.id,
            entry.archetype as MonsterArchetypeId,
            entry.home,
            entry.waypoints,
          );
        }
      }
    }

    // 6. Burns, mines, towers, territory capture beacon & Event Boss timer (pure RAM)
    this.tickBurns();
    this.tickMines();
    this.tickTowers();
    this.tickTerritory(dt);
    this.tickEventBoss();

    // 7. Per-player StateView interest management every 2 ticks (~100ms)
    this.visTickCounter++;
    if (this.visTickCounter >= 2) {
      this.visTickCounter = 0;
      for (const client of this.clients) {
        const ownShip = this.state.ships.get(client.sessionId);
        if (ownShip) this.syncClientVisibility(client, ownShip);
      }
    }
  }

  private tickMines() {
    for (const [mineId, mRt] of [...this.mineRuntime.entries()]) {
      const mine = this.state.mines.get(mineId);
      if (!mine || this.simTimeMs - mRt.createdAt >= MINE_RULES.lifetimeMs) {
        this.state.mines.delete(mineId);
        this.mineRuntime.delete(mineId);
        continue;
      }
      let triggered = false;
      for (const [npcId, npc] of [...this.state.npcs.entries()]) {
        if (Math.hypot(npc.x - mine.x, npc.y - mine.y) <= MINE_RULES.triggerRadius) {
          const dmg = MINE_RULES.damage;
          npc.hp = Math.max(0, npc.hp - dmg);
          const npcRt = this.npcRuntime.get(npcId);
          if (npcRt) {
            npcRt.damageBySession.set(
              mRt.ownerSessionId,
              (npcRt.damageBySession.get(mRt.ownerSessionId) ?? 0) + dmg,
            );
          }
          this.emitCombat({
            type: "action",
            itemId: "contact_mine_blast",
            sessionId: mRt.ownerSessionId,
            x: mine.x,
            y: mine.y,
            value: dmg,
          });
          if (npc.hp <= 0) {
            const owner = this.state.ships.get(mRt.ownerSessionId);
            const ownerRt = this.shipRuntime.get(mRt.ownerSessionId);
            if (owner && ownerRt) {
              this.handleNpcSunk(npcId, npc, mRt.ownerSessionId, owner, ownerRt);
            } else {
              this.state.npcs.delete(npcId);
              this.npcRuntime.delete(npcId);
            }
          }
          triggered = true;
          break;
        }
      }
      if (!triggered && this.mapDef.pvpMode === "full") {
        for (const [sid, ship] of [...this.state.ships.entries()]) {
          if (sid === mRt.ownerSessionId) continue;
          const vRt = this.shipRuntime.get(sid);
          if (mRt.ownerGuildId && vRt?.guildId === mRt.ownerGuildId) continue;
          if (isPointInSafeHarbor(ship, this.mapDef.islands)) continue;
          if (Math.hypot(ship.x - mine.x, ship.y - mine.y) <= MINE_RULES.triggerRadius) {
            const res = this.applyDamageToShip(sid, ship, vRt, MINE_RULES.damage);
            this.emitCombat({
              type: "action",
              itemId: "contact_mine_blast",
              sessionId: mRt.ownerSessionId,
              x: mine.x,
              y: mine.y,
              value: res.totalDamage,
            });
            if (res.sunk) {
              const owner = this.state.ships.get(mRt.ownerSessionId);
              const ownerRt = this.shipRuntime.get(mRt.ownerSessionId);
              if (owner && ownerRt) {
                owner.xp += Math.round(COMBAT.playerKillXp * ownerRt.xpMultiplier);
                owner.kills += 1;
                this.markDirty(ownerRt);
              }
              this.respawnPlayerShip(sid, ship);
            }
            triggered = true;
            break;
          }
        }
      }
      if (triggered) {
        this.state.mines.delete(mineId);
        this.mineRuntime.delete(mineId);
      }
    }
  }

  private tickTowers() {
    for (const [id, tower] of this.state.towers) {
      const tRt = this.towerRuntime.get(id);
      if (!tRt || tower.hp <= 0) continue;
      const spec = ISLAND_TOWER_TYPES[tRt.towerType];
      if (this.simTimeMs - tRt.lastFireAt < spec.reloadMs) continue;

      let bestSid: string | null = null;
      let bestDist = spec.range;
      for (const [sid, ship] of this.state.ships) {
        const sRt = this.shipRuntime.get(sid);
        if (sRt && this.simTimeMs - sRt.joinedAtMs < 2500) continue;
        if (tower.guildId && sRt?.guildId === tower.guildId) continue;
        if (isPointInSafeHarbor(ship, this.mapDef.islands)) continue;
        const d = Math.hypot(ship.x - tower.x, ship.y - tower.y);
        if (d <= bestDist) {
          bestDist = d;
          bestSid = sid;
        }
      }
      if (!bestSid) continue;
      const victim = this.state.ships.get(bestSid);
      if (!victim) continue;
      tRt.lastFireAt = this.simTimeMs;
      const vRt = this.shipRuntime.get(bestSid);
      const rawDmg = computeDamage(spec.damage, bestDist, spec.range, 1);
      const res = this.applyDamageToShip(bestSid, victim, vRt, rawDmg);
      this.emitCombat({
        type: "shot",
        weapon: "cannon",
        ammoType: "round_shot",
        fromX: tower.x,
        fromY: tower.y,
        toX: victim.x,
        toY: victim.y,
        damage: res.hpDamage,
        vpDamage: res.vpDamage > 0 ? res.vpDamage : undefined,
        sunk: res.sunk,
        targetId: formatTargetId("ship", bestSid),
      });
      if (res.sunk) this.respawnPlayerShip(bestSid, victim);
    }
  }

  private applyDamageToTower(
    towerId: string,
    damage: number,
    attackerSessionId: string,
    attackerRt: ShipRuntime,
  ): boolean {
    const tower = this.state.towers.get(towerId);
    const tRt = this.towerRuntime.get(towerId);
    if (!tower || !tRt) return false;
    tower.hp = Math.max(0, tower.hp - damage);
    if (attackerRt.guildId) {
      const prev = this.towerDamageByGuild.get(attackerRt.guildId);
      if (prev) prev.damage += damage;
      else {
        this.towerDamageByGuild.set(attackerRt.guildId, {
          guildId: attackerRt.guildId,
          guildTag: attackerRt.guildTag,
          guildName: attackerRt.guildName,
          damage,
        });
      }
    }
    const destroyed = tower.hp <= 0;
    if (destroyed) {
      this.state.towers.delete(towerId);
      this.towerRuntime.delete(towerId);
      this.pendingTowerDeletes.push({ territoryId: tRt.territoryId, slot: tRt.slot });
      this.clearTargetLocks(formatTargetId("tower", towerId));

      const outpost = this.mapDef.territory;
      if (outpost && this.state.towers.size === 0) {
        let winner: { guildId: string; guildTag: string; guildName: string; damage: number } | null =
          null;
        for (const entry of this.towerDamageByGuild.values()) {
          if (!winner || entry.damage > winner.damage) winner = entry;
        }
        this.towerDamageByGuild.clear();
        const prevOwnerId = this.territoryOwnerGuildId;
        if (winner) {
          this.territoryOwnerGuildId = winner.guildId;
          this.state.territoryOwnerTag = winner.guildTag;
          this.state.territoryOwnerName = winner.guildName;
          this.pendingTerritorySave = {
            id: outpost.id,
            mapId: this.mapDef.id,
            name: outpost.name,
            guildId: winner.guildId,
            guildTag: winner.guildTag,
            guildName: winner.guildName,
          };
          for (const rt of this.shipRuntime.values()) {
            if (rt.guildId === winner.guildId) {
              rt.goldMultiplier = rt.baseGoldMultiplier + SOCIAL.territoryGoldBonus;
              rt.xpMultiplier = rt.baseXpMultiplier + SOCIAL.territoryXpBonus;
            } else if (prevOwnerId && rt.guildId === prevOwnerId) {
              rt.goldMultiplier = rt.baseGoldMultiplier;
              rt.xpMultiplier = rt.baseXpMultiplier;
            }
          }
          this.emitAnnouncement(
            "territory",
            `[${winner.guildTag}] ${winner.guildName} breached all towers and conquered ${outpost.name}!`,
          );
        } else {
          this.territoryOwnerGuildId = null;
          this.state.territoryOwnerTag = "";
          this.state.territoryOwnerName = "";
          this.pendingTerritorySave = {
            id: outpost.id,
            mapId: this.mapDef.id,
            name: outpost.name,
            guildId: null,
            guildTag: null,
            guildName: null,
          };
          this.emitAnnouncement(
            "territory",
            `${outpost.name}'s defense towers fell! The island is now unclaimed.`,
          );
        }
        this.queueLogbook(attackerRt, "territory", `Felled the last tower at ${outpost.name}.`);
      } else {
        this.emitAnnouncement("territory", `A defense tower fell in Sector ${this.mapDef.code}!`);
      }
      void attackerSessionId;
    }
    return destroyed;
  }

  private tickBurns() {
    const burnIntervalMs = AMMO_CATALOG.incendiary_shot.burnIntervalMs ?? 1500;
    for (const [npcId, npc] of [...this.state.npcs.entries()]) {
      const rt = this.npcRuntime.get(npcId);
      if (!rt || rt.burnTicksRemaining <= 0 || this.simTimeMs < rt.burnNextAtMs) continue;
      if (npc.hp <= 0) {
        rt.burnTicksRemaining = 0;
        continue;
      }
      rt.burnTicksRemaining -= 1;
      rt.burnNextAtMs = this.simTimeMs + burnIntervalMs;
      const dmg = Math.max(1, rt.burnDamage);
      npc.hp = Math.max(0, npc.hp - dmg);
      if (rt.burnSourceSessionId) {
        rt.damageBySession.set(
          rt.burnSourceSessionId,
          (rt.damageBySession.get(rt.burnSourceSessionId) ?? 0) + dmg,
        );
      }
      const sunk = npc.hp <= 0;
      this.emitCombat({
        type: "burn",
        x: npc.x,
        y: npc.y,
        damage: dmg,
        sunk,
        targetId: formatTargetId("npc", npcId),
      });
      if (sunk) {
        const killer = rt.burnSourceSessionId
          ? this.state.ships.get(rt.burnSourceSessionId)
          : undefined;
        const killerRt = rt.burnSourceSessionId
          ? this.shipRuntime.get(rt.burnSourceSessionId)
          : undefined;
        if (killer && killerRt) {
          this.handleNpcSunk(npcId, npc, rt.burnSourceSessionId, killer, killerRt);
        } else {
          this.state.npcs.delete(npcId);
          this.npcRuntime.delete(npcId);
          this.clearTargetLocks(formatTargetId("npc", npcId));
        }
      }
    }

    for (const [sid, ship] of [...this.state.ships.entries()]) {
      const rt = this.shipRuntime.get(sid);
      if (!rt || rt.burnTicksRemaining <= 0 || this.simTimeMs < rt.burnNextAtMs) continue;
      if (ship.hp <= 0) {
        rt.burnTicksRemaining = 0;
        continue;
      }
      rt.burnTicksRemaining -= 1;
      rt.burnNextAtMs = this.simTimeMs + burnIntervalMs;
      const dmg = Math.max(1, rt.burnDamage);
      ship.hp = Math.max(0, ship.hp - dmg);
      ship.repairing = false;
      rt.lastDamagedAt = this.simTimeMs;
      const sunk = ship.hp <= 0;
      this.emitCombat({
        type: "burn",
        x: ship.x,
        y: ship.y,
        damage: dmg,
        sunk,
        targetId: formatTargetId("ship", sid),
      });
      if (sunk) {
        const killer = rt.burnSourceSessionId
          ? this.state.ships.get(rt.burnSourceSessionId)
          : undefined;
        const killerRt = rt.burnSourceSessionId
          ? this.shipRuntime.get(rt.burnSourceSessionId)
          : undefined;
        if (killer && killerRt && rt.burnSourceSessionId !== sid) {
          killer.xp += Math.round(COMBAT.playerKillXp * killerRt.xpMultiplier);
          killer.kills += 1;
          this.markDirty(killerRt);
        }
        this.respawnPlayerShip(sid, ship);
      }
    }
  }

  private emitAnnouncement(kind: SectorAnnouncement["kind"], message: string) {
    const payload: SectorAnnouncement = { kind, message, createdAt: Date.now() };
    this.broadcast("sectorAnnouncement", payload);
  }

  private tickTerritory(dt: number) {
    const outpost = this.mapDef.territory;
    if (!outpost) return;

    if (outpost.id && this.state.towers.size > 0) {
      if (this.state.territoryProgress > 0) {
        this.state.territoryProgress = 0;
        this.territoryContenderGuildId = null;
        this.state.territoryContenderTag = "";
      }
      return;
    }

    const guildsInZone = new Map<string, { guildTag: string; guildName: string; rts: ShipRuntime[] }>();
    for (const [sessionId, ship] of this.state.ships) {
      const rt = this.shipRuntime.get(sessionId);
      if (!rt || !rt.guildId) continue;
      if (Math.hypot(ship.x - outpost.x, ship.y - outpost.y) <= outpost.captureRadius) {
        const entry = guildsInZone.get(rt.guildId);
        if (entry) {
          entry.rts.push(rt);
        } else {
          guildsInZone.set(rt.guildId, {
            guildTag: rt.guildTag,
            guildName: rt.guildName,
            rts: [rt],
          });
        }
      }
    }

    if (guildsInZone.size === 1) {
      const [contenderId, info] = [...guildsInZone.entries()][0];
      if (contenderId !== this.territoryOwnerGuildId) {
        if (this.territoryContenderGuildId !== contenderId) {
          this.territoryContenderGuildId = contenderId;
          this.state.territoryContenderTag = info.guildTag;
          this.state.territoryProgress = 0;
        }
        this.state.territoryProgress = Math.min(
          1,
          this.state.territoryProgress + dt / SOCIAL.territoryCaptureMs,
        );
        if (this.state.territoryProgress >= 1) {
          const prevOwnerId = this.territoryOwnerGuildId;
          this.territoryOwnerGuildId = contenderId;
          this.territoryContenderGuildId = null;
          this.state.territoryOwnerTag = info.guildTag;
          this.state.territoryOwnerName = info.guildName;
          this.state.territoryContenderTag = "";
          this.state.territoryProgress = 0;

          this.pendingTerritorySave = {
            id: outpost.id,
            mapId: this.mapDef.id,
            name: outpost.name,
            guildId: contenderId,
            guildTag: info.guildTag,
            guildName: info.guildName,
          };

          for (const rt of this.shipRuntime.values()) {
            if (rt.guildId === contenderId) {
              rt.goldMultiplier = rt.baseGoldMultiplier + SOCIAL.territoryGoldBonus;
              rt.xpMultiplier = rt.baseXpMultiplier + SOCIAL.territoryXpBonus;
            } else if (prevOwnerId && rt.guildId === prevOwnerId) {
              rt.goldMultiplier = rt.baseGoldMultiplier;
              rt.xpMultiplier = rt.baseXpMultiplier;
            }
          }

          for (const rt of info.rts) {
            this.queueLogbook(
              rt,
              "territory",
              `Captured ${outpost.name} in Sector ${this.mapDef.code} for [${info.guildTag}] ${info.guildName}.`,
            );
          }
          this.emitAnnouncement(
            "territory",
            `[${info.guildTag}] ${info.guildName} captured ${outpost.name}! (+15% Gold & XP for Battalion captains)`,
          );
        }
        return;
      }
    }

    if (this.state.territoryProgress > 0) {
      this.state.territoryProgress = Math.max(0, this.state.territoryProgress - dt / 6000);
      if (this.state.territoryProgress === 0) {
        this.territoryContenderGuildId = null;
        this.state.territoryContenderTag = "";
      }
    }
  }

  private tickEventBoss() {
    const bossSpawn = this.mapDef.eventBossSpawn;
    if (!bossSpawn) return;
    if (this.state.npcs.has(EVENT_BOSS_ID)) return;
    if (this.simTimeMs < this.eventBossNextAtMs) return;

    const archetype = this.mapDef.eventBossArchetype ?? "renegade_commodore";
    const bossName = NPC_ARCHETYPES[archetype].name;
    this.spawnNpc(EVENT_BOSS_ID, archetype, bossSpawn.home, bossSpawn.waypoints);
    this.eventBossNextAtMs = Number.POSITIVE_INFINITY;
    this.emitAnnouncement(
      "event",
      `Event Alert: ${bossName} sighted in ${this.mapDef.name} (${this.mapDef.code})! High Gold & XP bounty.`,
    );
  }

  private resolveActiveAmmo(ship: Ship, rt: ShipRuntime, mode: "cannon" | "harpoon"): AmmoTypeId {
    const selected = (mode === "harpoon" ? ship.harpoonType : ship.ammoType) as AmmoTypeId;
    const spec = AMMO_CATALOG[selected];
    if (!spec || spec.kind !== mode) {
      return mode === "harpoon" ? "copper_harpoon" : "round_shot";
    }
    if (spec.bundleSize > 0) {
      const ownedHere =
        Boolean(rt.guildId && this.territoryOwnerGuildId && rt.guildId === this.territoryOwnerGuildId);
      if (ownedHere && Math.random() < 0.1) {
        // Battalion island perk: 10% chance to conserve limited ammo inside owned sector
        return selected;
      }
      const ok = consumeAmmo(ship, selected as LimitedAmmoId);
      if (!ok) {
        const fallback: AmmoTypeId = mode === "harpoon" ? "copper_harpoon" : "round_shot";
        if (mode === "harpoon") ship.harpoonType = fallback;
        else ship.ammoType = fallback;
        return fallback;
      }
    }
    return selected;
  }

  private processPlayerAttack(sessionId: string, ship: Ship, rt: ShipRuntime) {
    if (!ship.targetId) {
      ship.combatMode = "none";
      return;
    }
    const target = this.resolveTarget(ship.targetId);
    if (!target) {
      ship.targetId = "";
      ship.combatMode = "none";
      return;
    }
    const mode = ship.combatMode as "cannon" | "harpoon";
    const activeAmmoSpec = AMMO_CATALOG[(mode === "harpoon" ? ship.harpoonType : ship.ammoType) as AmmoTypeId];
    const isRepairShot = mode === "cannon" && Boolean(activeAmmoSpec?.isRepairAmmo) && target.kind === "ship";
    if (target.kind === "tower" && target.entity.guildId && target.entity.guildId === rt.guildId) {
      ship.combatMode = "none";
      return;
    }
    const check = canAttackTarget(
      ship,
      target.entity,
      target.kind,
      mode,
      this.mapDef.islands,
      this.mapDef.pvpMode === "full" || isRepairShot,
    );
    if (!check.ok) {
      if (check.reason === "SAFE_HARBOR") {
        ship.combatMode = "none";
        this.sendClientError(
          sessionId,
          "SAFE_HARBOR",
          `Weapons are locked inside ${this.safeHarborName()}'s safe harbor.`,
        );
      } else if (check.reason === "PVP_PROTECTED") {
        ship.combatMode = "none";
        this.sendClientError(
          sessionId,
          "PVP_PROTECTED",
          "PvP is disabled in this coastal sector.",
        );
      } else if (check.reason === "WRONG_WEAPON") {
        ship.combatMode = "none";
      }
      return;
    }

    const reloadMs = mode === "harpoon" ? COMBAT.harpoonReloadMs : rt.cannonReloadMs;
    if (this.simTimeMs - rt.lastFireAt < reloadMs) return;
    rt.lastFireAt = this.simTimeMs;

    const ammoId = this.resolveActiveAmmo(ship, rt, mode);
    const ammoSpec = AMMO_CATALOG[ammoId];
    if (ammoSpec.bundleSize > 0) this.markDirty(rt);

    // Repair Shot on allied/other player ship heals instead of damaging
    if (target.kind === "ship" && ammoSpec.isRepairAmmo) {
      const ally = target.entity;
      const healAmount = Math.max(1, Math.round((ammoSpec.baseHeal ?? 22) + rt.allyRepairPower));
      const applied = Math.min(ally.maxHp - ally.hp, healAmount);
      ally.hp += applied;
      this.emitCombat({
        type: "shot",
        weapon: "cannon",
        ammoType: ammoId,
        fromX: ship.x,
        fromY: ship.y,
        toX: ally.x,
        toY: ally.y,
        damage: 0,
        healed: applied,
        sunk: false,
        targetId: ship.targetId,
      });
      return;
    }

    const baseDamage = mode === "harpoon" ? rt.harpoonDamage : rt.cannonDamage;
    const powderMult =
      mode === "cannon" && this.simTimeMs < (rt.buffs.black_gunpowder ?? -10_000) ? 1.2 : 1;
    const crit = rt.critChancePct > 0 && Math.random() < rt.critChancePct;
    const critMult = crit ? 1.5 : 1;
    const targetAmmoMult =
      target.kind === "npc" && ammoSpec.npcDamageMultiplier
        ? ammoSpec.npcDamageMultiplier
        : ammoSpec.damageMultiplier;
    const damage = computeDamage(
      baseDamage,
      check.distance,
      check.maxRange,
      targetAmmoMult * powderMult * critMult,
    );

    let sunk = false;
    if (target.kind === "npc") {
      const npc = target.entity;
      const npcRt = this.npcRuntime.get(target.entityId);
      npc.hp = Math.max(0, npc.hp - damage);
      if (!npc.targetSessionId) npc.targetSessionId = sessionId;
      if (npcRt) {
        npcRt.damageBySession.set(sessionId, (npcRt.damageBySession.get(sessionId) ?? 0) + damage);
      }
      if (npcRt && ammoSpec.slowFactor && ammoSpec.slowMs) {
        npcRt.slowFactor = ammoSpec.slowFactor;
        npcRt.slowUntilMs = this.simTimeMs + ammoSpec.slowMs;
      }
      if (npcRt && ammoSpec.burnDamage && ammoSpec.burnTicks && ammoSpec.burnIntervalMs) {
        if (npcRt.burnTicksRemaining <= 0) {
          npcRt.burnNextAtMs = this.simTimeMs + ammoSpec.burnIntervalMs;
        }
        npcRt.burnDamage = ammoSpec.burnDamage;
        npcRt.burnTicksRemaining = ammoSpec.burnTicks;
        npcRt.burnSourceSessionId = sessionId;
      }
      if (npcRt && ammoSpec.weakenBoardingMs) {
        npcRt.weakenedUntilMs = this.simTimeMs + ammoSpec.weakenBoardingMs;
      }
      sunk = npc.hp <= 0;
      this.emitCombat({
        type: "shot",
        weapon: "cannon",
        ammoType: ammoId,
        fromX: ship.x,
        fromY: ship.y,
        toX: npc.x,
        toY: npc.y,
        damage,
        crit: crit || undefined,
        sunk,
        targetId: ship.targetId,
      });
      if (sunk) this.handleNpcSunk(target.entityId, npc, sessionId, ship, rt);
    } else if (target.kind === "monster") {
      const monster = target.entity;
      const monsterRt = this.monsterRuntime.get(target.entityId);
      monster.hp = Math.max(0, monster.hp - damage);
      if (!monster.targetSessionId) monster.targetSessionId = sessionId;
      if (monsterRt) {
        monsterRt.damageBySession.set(
          sessionId,
          (monsterRt.damageBySession.get(sessionId) ?? 0) + damage,
        );
      }
      sunk = monster.hp <= 0;
      this.emitCombat({
        type: "shot",
        weapon: "harpoon",
        ammoType: ammoId,
        fromX: ship.x,
        fromY: ship.y,
        toX: monster.x,
        toY: monster.y,
        damage,
        crit: crit || undefined,
        sunk,
        targetId: ship.targetId,
      });
      if (sunk) this.handleMonsterSunk(target.entityId, monster, sessionId, ship, rt);
    } else if (target.kind === "tower") {
      const tower = target.entity;
      sunk = this.applyDamageToTower(target.entityId, damage, sessionId, rt);
      this.emitCombat({
        type: "shot",
        weapon: "cannon",
        ammoType: ammoId,
        fromX: ship.x,
        fromY: ship.y,
        toX: tower.x,
        toY: tower.y,
        damage,
        crit: crit || undefined,
        sunk,
        targetId: ship.targetId,
      });
    } else if (target.kind === "ship") {
      const victim = target.entity;
      const victimRt = this.shipRuntime.get(target.entityId);
      const res = this.applyDamageToShip(target.entityId, victim, victimRt, damage, ammoSpec);
      if (victimRt) {
        if (ammoSpec.slowFactor && ammoSpec.slowMs) {
          victimRt.slowFactor = ammoSpec.slowFactor;
          victimRt.slowUntilMs = this.simTimeMs + ammoSpec.slowMs;
        }
        if (ammoSpec.burnDamage && ammoSpec.burnTicks && ammoSpec.burnIntervalMs) {
          if (victimRt.burnTicksRemaining <= 0) {
            victimRt.burnNextAtMs = this.simTimeMs + ammoSpec.burnIntervalMs;
          }
          victimRt.burnDamage = ammoSpec.burnDamage;
          victimRt.burnTicksRemaining = ammoSpec.burnTicks;
          victimRt.burnSourceSessionId = sessionId;
        }
        if (ammoSpec.stripsMarines && ammoSpec.stripsMarines > 0) {
          victim.marines = Math.max(0, victim.marines - ammoSpec.stripsMarines);
        }
        if (ammoSpec.weakenBoardingMs) {
          victimRt.weakenedUntilMs = this.simTimeMs + ammoSpec.weakenBoardingMs;
        }
      }
      sunk = res.sunk;
      this.emitCombat({
        type: "shot",
        weapon: "cannon",
        ammoType: ammoId,
        fromX: ship.x,
        fromY: ship.y,
        toX: victim.x,
        toY: victim.y,
        damage: res.hpDamage,
        vpDamage: res.vpDamage > 0 ? res.vpDamage : undefined,
        crit: crit || undefined,
        sunk,
        targetId: ship.targetId,
      });
      if (sunk) {
        ship.xp += Math.round(COMBAT.playerKillXp * rt.xpMultiplier);
        ship.kills += 1;
        this.markDirty(rt);
        this.respawnPlayerShip(target.entityId, victim);
      }
    }
  }

  private handleNpcSunk(
    npcId: string,
    npc: NpcShip,
    killerSessionId: string,
    killer: Ship,
    killerRt: ShipRuntime,
    goldBonusMultiplier = 1,
  ) {
    const rt = this.npcRuntime.get(npcId);
    const spec = NPC_ARCHETYPES[npc.archetype as NpcArchetypeId] ?? NPC_ARCHETYPES.reef_skiff;
    const isBoss = npcId === EVENT_BOSS_ID || npcId === SECTOR_ADMIRAL_ID || Boolean(spec.isEventBoss);
    const isSectorAdmiral = npcId === SECTOR_ADMIRAL_ID;
    const bossDoubloons = isBoss
      ? npc.archetype === "ashen_adelheid"
        ? 60
        : npc.archetype === "admiral_ironwake"
          ? 45
          : 35
      : 0;

    // Cooperative damage-share payouts
    const contributors = rt
      ? [...rt.damageBySession.entries()].filter(
          ([sid, dmg]) => dmg > 0 && this.state.ships.has(sid) && this.shipRuntime.has(sid),
        )
      : [];
    const totalDmg = contributors.reduce((sum, [, dmg]) => sum + dmg, 0);

    if (contributors.length > 1 && totalDmg > 0) {
      let topSid = killerSessionId;
      let topDmg = -1;
      for (const [sid, dmg] of contributors) {
        if (dmg > topDmg) {
          topDmg = dmg;
          topSid = sid;
        }
        const cShip = this.state.ships.get(sid)!;
        const cRt = this.shipRuntime.get(sid)!;
        const share = dmg / totalDmg;
        const goldShare = Math.max(
          1,
          Math.round(spec.goldReward * share * cRt.goldMultiplier * goldBonusMultiplier),
        );
        const xpShare = Math.max(1, Math.round(spec.xpReward * share * cRt.xpMultiplier));
        const dbShare =
          bossDoubloons > 0
            ? Math.max(share >= 0.15 ? 5 : 0, Math.round(bossDoubloons * share))
            : 0;
        cShip.gold += goldShare;
        cShip.xp += xpShare;
        cShip.doubloons += dbShare;
        if (sid === killerSessionId) cShip.kills += 1;
        if (cRt.activeQuest && cRt.activeQuest.status === "active") {
          cRt.activeQuest.npcKills += 1;
        }
        this.markDirty(cRt);
        this.queueLogbook(
          cRt,
          isBoss ? "event" : "combat",
          `Shared kill on ${npc.name} (${Math.round(share * 100)}% dmg: +${goldShare}g, +${xpShare} XP).`,
        );
        this.emitCombat({
          type: "loot",
          x: npc.x,
          y: npc.y,
          gold: goldShare,
          xp: xpShare,
          doubloons: dbShare > 0 ? dbShare : undefined,
          sessionId: sid,
          kind: "bounty",
        });
      }
      if (isBoss) {
        const topShip = this.state.ships.get(topSid) ?? killer;
        const topRt = this.shipRuntime.get(topSid) ?? killerRt;
        topRt.bossesSunk += 1;
        if (topShip.salvageKeys < SALVAGE_KEY.maxKeys) topShip.salvageKeys += 1;
        this.spawnGlitter(
          "lockbox",
          { x: npc.x - 16, y: npc.y + 14 },
          this.mapDef.id === "3-1" ? 200 : 140,
        );
        this.emitAnnouncement(
          "event",
          `Event Victory: Fleet led by ${topShip.name} sank the ${npc.name}!`,
        );
      }
    } else {
      const goldEarned = Math.round(spec.goldReward * killerRt.goldMultiplier * goldBonusMultiplier);
      const xpEarned = Math.round(spec.xpReward * killerRt.xpMultiplier);
      killer.gold += goldEarned;
      killer.xp += xpEarned;
      killer.kills += 1;
      if (killerRt.activeQuest && killerRt.activeQuest.status === "active") {
        killerRt.activeQuest.npcKills += 1;
      }
      this.markDirty(killerRt);
      this.queueLogbook(
        killerRt,
        isBoss ? "event" : "combat",
        isBoss
          ? `Sank Event Boss ${npc.name} in ${this.mapDef.code} (+${goldEarned}g, +${xpEarned} XP).`
          : `Sank ${npc.name} in ${this.mapDef.code} (+${goldEarned}g, +${xpEarned} XP).`,
      );
      if (isBoss) {
        killerRt.bossesSunk += 1;
        killer.doubloons += bossDoubloons;
        if (killer.salvageKeys < SALVAGE_KEY.maxKeys) {
          killer.salvageKeys += 1;
        }
        this.spawnGlitter(
          "lockbox",
          { x: npc.x - 16, y: npc.y + 14 },
          this.mapDef.id === "3-1" ? 200 : 140,
        );
        this.emitAnnouncement(
          "event",
          `Event Victory: ${killer.name} sank the ${npc.name} (+${goldEarned}g, +${bossDoubloons} Db, +${xpEarned} XP, +1 Salvage Key)!`,
        );
      }
      this.emitCombat({
        type: "loot",
        x: npc.x,
        y: npc.y,
        gold: goldEarned,
        xp: xpEarned,
        doubloons: bossDoubloons > 0 ? bossDoubloons : undefined,
        sessionId: killerSessionId,
        kind: "bounty",
      });
    }

    this.spawnGlitter("wreck", { x: npc.x + 12, y: npc.y - 10 }, Math.round(spec.goldReward * 0.4));
    this.state.npcs.delete(npcId);
    this.npcRuntime.delete(npcId);
    this.clearTargetLocks(formatTargetId("npc", npcId));

    if (npcId === EVENT_BOSS_ID) {
      this.eventBossNextAtMs = this.simTimeMs + EVENT_BOSS.respawnIntervalMs;
    } else if (!isSectorAdmiral && !isBoss) {
      if (rt) {
        this.respawns.push({
          kind: "npc",
          id: rt.id,
          archetype: rt.archetype,
          home: rt.home,
          waypoints: rt.waypoints,
          readyAt: this.simTimeMs + COMBAT.npcRespawnMs,
        });
      }
      // Kill-triggered Sector Admiral spawn
      if (this.mapDef.admiralSpawn && !this.state.npcs.has(SECTOR_ADMIRAL_ID)) {
        const required =
          this.admiralKillsRequiredOverride ?? this.mapDef.admiralSpawn.killsRequired;
        this.sectorNpcKills += 1;
        if (this.sectorNpcKills >= required) {
          this.sectorNpcKills = 0;
          const adm = this.mapDef.admiralSpawn;
          const admSpec = NPC_ARCHETYPES[adm.archetype];
          this.spawnNpc(SECTOR_ADMIRAL_ID, adm.archetype, adm.home, adm.waypoints);
          this.emitAnnouncement(
            "event",
            `Sector Admiral Alert: ${admSpec.name} has entered ${this.mapDef.name} (${this.mapDef.code})!`,
          );
        }
      }
    }
  }

  private handleMonsterSunk(
    monsterId: string,
    monster: SeaMonster,
    killerSessionId: string,
    killer: Ship,
    killerRt: ShipRuntime,
  ) {
    const rt = this.monsterRuntime.get(monsterId);
    const spec =
      MONSTER_ARCHETYPES[monster.archetype as MonsterArchetypeId] ??
      MONSTER_ARCHETYPES.kelp_stalker;

    const contributors = rt
      ? [...rt.damageBySession.entries()].filter(
          ([sid, dmg]) => dmg > 0 && this.state.ships.has(sid) && this.shipRuntime.has(sid),
        )
      : [];
    const totalDmg = contributors.reduce((sum, [, dmg]) => sum + dmg, 0);

    if (contributors.length > 1 && totalDmg > 0) {
      for (const [sid, dmg] of contributors) {
        const cShip = this.state.ships.get(sid)!;
        const cRt = this.shipRuntime.get(sid)!;
        const share = dmg / totalDmg;
        const goldShare = Math.max(1, Math.round(spec.goldReward * share * cRt.goldMultiplier));
        const xpShare = Math.max(1, Math.round(spec.xpReward * share * cRt.xpMultiplier));
        cShip.gold += goldShare;
        cShip.xp += xpShare;
        if (sid === killerSessionId) cShip.kills += 1;
        if (cRt.activeQuest && cRt.activeQuest.status === "active") {
          cRt.activeQuest.monsterKills += 1;
        }
        this.markDirty(cRt);
        this.queueLogbook(
          cRt,
          "combat",
          `Shared hunt on ${monster.name} (${Math.round(share * 100)}% dmg: +${goldShare}g, +${xpShare} XP).`,
        );
        this.emitCombat({
          type: "loot",
          x: monster.x,
          y: monster.y,
          gold: goldShare,
          xp: xpShare,
          sessionId: sid,
          kind: "bounty",
        });
      }
    } else {
      const goldEarned = Math.round(spec.goldReward * killerRt.goldMultiplier);
      const xpEarned = Math.round(spec.xpReward * killerRt.xpMultiplier);
      killer.gold += goldEarned;
      killer.xp += xpEarned;
      killer.kills += 1;
      if (killerRt.activeQuest && killerRt.activeQuest.status === "active") {
        killerRt.activeQuest.monsterKills += 1;
      }
      this.markDirty(killerRt);
      this.queueLogbook(
        killerRt,
        "combat",
        `Hunted ${monster.name} in ${this.mapDef.code} (+${goldEarned}g, +${xpEarned} XP).`,
      );
      this.emitCombat({
        type: "loot",
        x: monster.x,
        y: monster.y,
        gold: goldEarned,
        xp: xpEarned,
        sessionId: killerSessionId,
        kind: "bounty",
      });
    }
    this.spawnGlitter(
      "wreck",
      { x: monster.x - 10, y: monster.y + 12 },
      Math.round(spec.goldReward * 0.45),
    );
    this.state.monsters.delete(monsterId);
    this.monsterRuntime.delete(monsterId);
    this.clearTargetLocks(formatTargetId("monster", monsterId));
    if (rt) {
      this.respawns.push({
        kind: "monster",
        id: rt.id,
        archetype: rt.archetype,
        home: rt.home,
        waypoints: rt.waypoints,
        readyAt: this.simTimeMs + COMBAT.monsterRespawnMs,
      });
    }
  }

  private respawnPlayerShip(sessionId: string, ship: Ship) {
    const rt = this.shipRuntime.get(sessionId);
    const spawn = resolveIslandCollision(
      this.defaultSpawnPoint(rt?.respawnIndex ?? 0),
      SEA.radius,
      this.mapDef.islands,
    );
    ship.x = ship.destinationX = spawn.x;
    ship.y = ship.destinationY = spawn.y;
    ship.hp = ship.maxHp;
    ship.targetId = "";
    ship.combatMode = "none";
    ship.repairing = false;
    this.clearTargetLocks(formatTargetId("ship", sessionId));
    for (const npc of this.state.npcs.values()) {
      if (npc.targetSessionId === sessionId) npc.targetSessionId = "";
    }
    for (const monster of this.state.monsters.values()) {
      if (monster.targetSessionId === sessionId) monster.targetSessionId = "";
    }
    this.emitCombat({
      type: "respawn",
      sessionId,
      x: spawn.x,
      y: spawn.y,
    });
  }

  private tickNpcs(dt: number) {
    for (const [id, npc] of this.state.npcs) {
      const rt = this.npcRuntime.get(id);
      if (!rt) continue;
      const spec = NPC_ARCHETYPES[rt.archetype];
      const speedMult =
        (this.simTimeMs < rt.slowUntilMs ? rt.slowFactor : 1) *
        hullDamageSpeedFactor(npc.hp, npc.maxHp);

      let targetShip = npc.targetSessionId ? this.state.ships.get(npc.targetSessionId) : undefined;
      if (
        !targetShip ||
        isPointInSafeHarbor(targetShip, this.mapDef.islands) ||
        Math.hypot(targetShip.x - rt.home.x, targetShip.y - rt.home.y) > spec.leashRadius
      ) {
        npc.targetSessionId = "";
        targetShip = undefined;
      }

      if (!targetShip && spec.aggressive) {
        let bestDist = spec.aggroRadius;
        for (const [sid, ship] of this.state.ships) {
          const shipRt = this.shipRuntime.get(sid);
          if (shipRt && this.simTimeMs - shipRt.joinedAtMs < 2500) continue;
          if (isPointInSafeHarbor(ship, this.mapDef.islands)) continue;
          const d = Math.hypot(ship.x - npc.x, ship.y - npc.y);
          if (d <= bestDist && Math.hypot(ship.x - rt.home.x, ship.y - rt.home.y) <= spec.leashRadius) {
            bestDist = d;
            npc.targetSessionId = sid;
            targetShip = ship;
          }
        }
      }

      if (targetShip && npc.targetSessionId) {
        const dist = Math.hypot(targetShip.x - npc.x, targetShip.y - npc.y);
        if (dist > spec.range * 0.78) {
          const safeGoal = this.clampOpenSea({ x: targetShip.x, y: targetShip.y });
          npc.destinationX = safeGoal.x;
          npc.destinationY = safeGoal.y;
        } else {
          npc.destinationX = npc.x;
          npc.destinationY = npc.y;
        }
        stepMovement(npc, dt, this.mapDef.islands, spec.speed * speedMult);
        const clamped = this.clampOpenSea(npc);
        npc.x = clamped.x;
        npc.y = clamped.y;

        if (dist <= spec.range && this.simTimeMs - rt.lastFireAt >= spec.reloadMs) {
          rt.lastFireAt = this.simTimeMs;
          const rawDmg = computeDamage(spec.damage, dist, spec.range, 1);
          const victimRt = this.shipRuntime.get(npc.targetSessionId);
          const res = this.applyDamageToShip(npc.targetSessionId, targetShip, victimRt, rawDmg);
          this.emitCombat({
            type: "shot",
            weapon: "cannon",
            fromX: npc.x,
            fromY: npc.y,
            toX: targetShip.x,
            toY: targetShip.y,
            damage: res.hpDamage,
            vpDamage: res.vpDamage > 0 ? res.vpDamage : undefined,
            sunk: res.sunk,
            targetId: formatTargetId("ship", npc.targetSessionId),
          });
          if (res.sunk) this.respawnPlayerShip(npc.targetSessionId, targetShip);
        }
      } else {
        const goal = rt.waypoints[rt.waypointIndex % rt.waypoints.length];
        if (Math.hypot(goal.x - npc.x, goal.y - npc.y) < 18) {
          rt.patrolWaitMs += dt;
          if (rt.patrolWaitMs >= 1600) {
            rt.patrolWaitMs = 0;
            rt.waypointIndex = (rt.waypointIndex + 1) % rt.waypoints.length;
          }
        } else {
          const safeGoal = this.clampOpenSea(goal);
          npc.destinationX = safeGoal.x;
          npc.destinationY = safeGoal.y;
          stepMovement(npc, dt, this.mapDef.islands, spec.speed * 0.55 * speedMult);
          const clamped = this.clampOpenSea(npc);
          npc.x = clamped.x;
          npc.y = clamped.y;
        }
      }
    }
  }

  private tickMonsters(dt: number) {
    for (const [id, monster] of this.state.monsters) {
      const rt = this.monsterRuntime.get(id);
      if (!rt) continue;
      const spec = MONSTER_ARCHETYPES[rt.archetype];

      let targetShip = monster.targetSessionId
        ? this.state.ships.get(monster.targetSessionId)
        : undefined;
      if (
        !targetShip ||
        isPointInSafeHarbor(targetShip, this.mapDef.islands) ||
        Math.hypot(targetShip.x - rt.home.x, targetShip.y - rt.home.y) > spec.leashRadius
      ) {
        monster.targetSessionId = "";
        targetShip = undefined;
      }

      if (targetShip && monster.targetSessionId) {
        const dist = Math.hypot(targetShip.x - monster.x, targetShip.y - monster.y);
        if (dist > spec.range * 0.72) {
          const safeGoal = this.clampOpenSea({ x: targetShip.x, y: targetShip.y });
          monster.destinationX = safeGoal.x;
          monster.destinationY = safeGoal.y;
        } else {
          monster.destinationX = monster.x;
          monster.destinationY = monster.y;
        }
        stepMovement(monster, dt, this.mapDef.islands, spec.speed);
        const clamped = this.clampOpenSea(monster);
        monster.x = clamped.x;
        monster.y = clamped.y;

        if (dist <= spec.range && this.simTimeMs - rt.lastFireAt >= spec.reloadMs) {
          rt.lastFireAt = this.simTimeMs;
          const rawDmg = computeDamage(spec.damage, dist, spec.range, 1);
          const victimRt = this.shipRuntime.get(monster.targetSessionId);
          const res = this.applyDamageToShip(monster.targetSessionId, targetShip, victimRt, rawDmg);
          this.emitCombat({
            type: "shot",
            weapon: "harpoon",
            fromX: monster.x,
            fromY: monster.y,
            toX: targetShip.x,
            toY: targetShip.y,
            damage: res.hpDamage,
            vpDamage: res.vpDamage > 0 ? res.vpDamage : undefined,
            sunk: res.sunk,
            targetId: formatTargetId("ship", monster.targetSessionId),
          });
          if (res.sunk) this.respawnPlayerShip(monster.targetSessionId, targetShip);
        }
      } else {
        const goal = rt.waypoints[rt.waypointIndex % rt.waypoints.length];
        if (Math.hypot(goal.x - monster.x, goal.y - monster.y) < 18) {
          rt.patrolWaitMs += dt;
          if (rt.patrolWaitMs >= 1400) {
            rt.patrolWaitMs = 0;
            rt.waypointIndex = (rt.waypointIndex + 1) % rt.waypoints.length;
          }
        } else {
          const safeGoal = this.clampOpenSea(goal);
          monster.destinationX = safeGoal.x;
          monster.destinationY = safeGoal.y;
          stepMovement(monster, dt, this.mapDef.islands, spec.speed * 0.5);
          const clamped = this.clampOpenSea(monster);
          monster.x = clamped.x;
          monster.y = clamped.y;
        }
      }
    }
  }
}
