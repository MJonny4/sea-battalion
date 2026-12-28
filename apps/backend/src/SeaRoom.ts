import { randomUUID } from "node:crypto";
import { Room, ServerError, type Client } from "@colyseus/core";
import {
  AMMO_CATALOG,
  COMBAT,
  EVENT_BOSS,
  MAPS,
  MONSTER_ARCHETYPES,
  NPC_ARCHETYPES,
  SALVAGE_KEY,
  SEA,
  SOCIAL,
  Glitter,
  NpcShip,
  SeaMonster,
  SeaState,
  Ship,
  arrivalPointForMap,
  canAttackTarget,
  canBoardTarget,
  captainName,
  computeDamage,
  computeShipStats,
  destination,
  formatTargetId,
  hullDamageSpeedFactor,
  isPointInSafeHarbor,
  isValidMapId,
  parseTargetId,
  resolveIslandCollision,
  safeHarborRespawnPoint,
  stepMovement,
  validateAmmoSelection,
  validateBoardCommand,
  validateChatMessage,
  validateCombatMode,
  validateRepairToggle,
  validateSelectTarget,
  validateUsePortal,
  type AmmoTypeId,
  type ChatMessage,
  type CombatEvent,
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

const EVENT_BOSS_ID = "npc_event_commodore";

interface SeaRoomOptions {
  store?: GameStore;
  mapId?: MapId;
  eventBossDelayMs?: number;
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
  speed: number;
  cannonDamage: number;
  cannonReloadMs: number;
  repairPerSecond: number;
  baseGoldMultiplier: number;
  baseXpMultiplier: number;
  goldMultiplier: number;
  xpMultiplier: number;
  harpoonDamage: number;
  respawnIndex: number;
  transferring: boolean;
  activeQuest: QuestProgress | null;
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
}

interface MonsterRuntime {
  id: string;
  archetype: MonsterArchetypeId;
  home: Point;
  waypoints: Point[];
  waypointIndex: number;
  lastFireAt: number;
  patrolWaitMs: number;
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
  if (ammoId === "chain_shot") return ship.chainShotCount;
  if (ammoId === "grapeshot") return ship.grapeshotCount;
  if (ammoId === "incendiary_shot") return ship.incendiaryShotCount;
  if (ammoId === "ap_shot") return ship.apShotCount;
  return ship.barbedHarpoonCount;
}

function consumeAmmo(ship: Ship, ammoId: LimitedAmmoId): boolean {
  if (ammoId === "chain_shot") {
    if (ship.chainShotCount <= 0) return false;
    ship.chainShotCount -= 1;
    return true;
  }
  if (ammoId === "grapeshot") {
    if (ship.grapeshotCount <= 0) return false;
    ship.grapeshotCount -= 1;
    return true;
  }
  if (ammoId === "incendiary_shot") {
    if (ship.incendiaryShotCount <= 0) return false;
    ship.incendiaryShotCount -= 1;
    return true;
  }
  if (ammoId === "ap_shot") {
    if (ship.apShotCount <= 0) return false;
    ship.apShotCount -= 1;
    return true;
  }
  if (ship.barbedHarpoonCount <= 0) return false;
  ship.barbedHarpoonCount -= 1;
  return true;
}

export class SeaRoom extends Room<{ state: SeaState }> {
  state = new SeaState();
  maxClients = SEA.maxPlayers;
  maxMessagesPerSecond = 20;
  private store: GameStore | null = null;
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
    guildId: string;
    guildTag: string;
    guildName: string;
  } | null = null;
  private territoryOwnerGuildId: string | null = null;
  private territoryContenderGuildId: string | null = null;
  private eventBossNextAtMs = Number.POSITIVE_INFINITY;
  private nextSpawn = 0;
  private nextGlitterSeq = 1;
  private ambientCursor = 0;
  private simTimeMs = 0;

  private shipRuntime = new Map<string, ShipRuntime>();
  private npcRuntime = new Map<string, NpcRuntime>();
  private monsterRuntime = new Map<string, MonsterRuntime>();
  private glitterRuntime = new Map<string, GlitterRuntime>();
  private respawns: RespawnEntry[] = [];

  onCreate(options: SeaRoomOptions = {}) {
    this.store = options.store ?? null;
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
      if (target.kind === "ship" && this.mapDef.pvpMode !== "full") {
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
      ship.gold = profile.gold;
      ship.doubloons = profile.doubloons;
      ship.xp = profile.xp;
      ship.rank = profile.rank;
      ship.kills = profile.kills;
      ship.ammoType = "round_shot";
      ship.harpoonType = "bronze_harpoon";
      ship.chainShotCount = profile.ammo.chain_shot;
      ship.grapeshotCount = profile.ammo.grapeshot;
      ship.incendiaryShotCount = profile.ammo.incendiary_shot;
      ship.apShotCount = profile.ammo.ap_shot;
      ship.barbedHarpoonCount = profile.ammo.barbed_harpoon;
      ship.salvageKeys = profile.salvageKeys;
      ship.marines = stats.marines;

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
        speed: stats.speed,
        cannonDamage: stats.cannonDamage,
        cannonReloadMs: stats.cannonReloadMs,
        repairPerSecond: stats.repairPerSecond,
        baseGoldMultiplier: stats.goldMultiplier,
        baseXpMultiplier: stats.xpMultiplier,
        goldMultiplier: stats.goldMultiplier + territoryGoldBonus,
        xpMultiplier: stats.xpMultiplier + territoryXpBonus,
        harpoonDamage: stats.harpoonDamage,
        respawnIndex: spawnIndex,
        transferring: false,
        activeQuest: profile.activeQuest ? { ...profile.activeQuest } : null,
      });
    } else {
      ship.name = auth.name;
      ship.shipAssetId = "ship_cutter";
      ship.guildTag = "";
      ship.hp = COMBAT.baseMaxHp;
      ship.maxHp = COMBAT.baseMaxHp;
      ship.gold = 0;
      ship.doubloons = 0;
      ship.xp = 0;
      ship.rank = 1;
      ship.kills = 0;
      ship.ammoType = "round_shot";
      ship.harpoonType = "bronze_harpoon";
      ship.chainShotCount = 0;
      ship.grapeshotCount = 0;
      ship.incendiaryShotCount = 0;
      ship.apShotCount = 0;
      ship.barbedHarpoonCount = 0;
      ship.salvageKeys = 0;
      ship.marines = 5;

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
        speed: SEA.speed,
        cannonDamage: COMBAT.baseCannonDamage,
        cannonReloadMs: COMBAT.cannonReloadMs,
        repairPerSecond: COMBAT.repairPerSecond,
        baseGoldMultiplier: 1,
        baseXpMultiplier: 1,
        goldMultiplier: 1,
        xpMultiplier: 1,
        harpoonDamage: COMBAT.baseHarpoonDamage,
        respawnIndex: spawnIndex,
        transferring: false,
        activeQuest: null,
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
  }

  onLeave(client: Client) {
    this.persistShipNow(client.sessionId);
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
    for (const sessionId of this.shipRuntime.keys()) {
      this.persistShipNow(sessionId);
    }
    this.flushSocialQueues();
    this.dirtyAccountIds.clear();
  }

  private clampOpenSea(point: Point): Point {
    const resolved = resolveIslandCollision(point, SEA.radius, this.mapDef.islands);
    let x = resolved.x;
    let y = resolved.y;
    for (const island of this.mapDef.islands) {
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
    return this.mapDef.islands[0]?.name ?? "Safe Harbor";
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
      return { x: 200 + (index % SEA.maxPlayers) * 90, y: 500 };
    }
    if (this.mapDef.islands.length > 0) {
      return safeHarborRespawnPoint(this.mapDef.islands[0], index);
    }
    return { x: 180, y: 420 + (index % 4) * 55 };
  }

  private persistShipNow(sessionId: string, mapOverride?: MapId) {
    if (!this.store) return;
    const ship = this.state.ships.get(sessionId);
    const rt = this.shipRuntime.get(sessionId);
    if (!ship || !rt || !rt.accountId) return;
    this.store.saveVoyageProgress(rt.accountId, {
      gold: ship.gold,
      doubloons: ship.doubloons,
      xp: ship.xp,
      rank: ship.rank,
      kills: ship.kills,
      currentMapId: mapOverride ?? this.mapDef.id,
      ammo: {
        chain_shot: ship.chainShotCount,
        grapeshot: ship.grapeshotCount,
        incendiary_shot: ship.incendiaryShotCount,
        ap_shot: ship.apShotCount,
        barbed_harpoon: ship.barbedHarpoonCount,
      },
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

  private flushSocialQueues() {
    if (!this.store) return;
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
        WRONG_TARGET: "Sea monsters cannot be boarded. Use harpoons instead.",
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
    const damage = 25 + ship.marines * 2;
    const baseBonusGold =
      target.kind === "npc"
        ? target.entity.tier === 3
          ? 65
          : target.entity.tier === 2
            ? 35
            : 20
        : 40;
    const bonusGold = Math.round(baseBonusGold * rt.goldMultiplier);

    target.entity.hp = Math.max(0, target.entity.hp - damage);
    const captured = target.entity.hp <= 0;
    ship.gold += bonusGold;
    this.markDirty(rt);

    if (target.kind === "npc") {
      if (!target.entity.targetSessionId) target.entity.targetSessionId = sessionId;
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
        this.handleNpcSunk(target.entityId, target.entity, sessionId, ship, rt, 1.4);
      }
    } else if (target.kind === "ship") {
      const victimRt = this.shipRuntime.get(target.entityId);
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

  private emitCombat(event: CombatEvent) {
    this.broadcast("combatEvent", event);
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
      const speedMult =
        (this.simTimeMs < rt.slowUntilMs ? rt.slowFactor : 1) *
        hullDamageSpeedFactor(ship.hp, ship.maxHp);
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
          const gained = Math.round(glitter.gold * rt.goldMultiplier);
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

    // 6. Burns, territory capture beacon & Event Boss timer (pure RAM, flushed outside tick)
    this.tickBurns();
    this.tickTerritory(dt);
    this.tickEventBoss();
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

  private resolveActiveAmmo(ship: Ship, mode: "cannon" | "harpoon"): AmmoTypeId {
    const selected = (mode === "harpoon" ? ship.harpoonType : ship.ammoType) as AmmoTypeId;
    const spec = AMMO_CATALOG[selected];
    if (!spec || spec.kind !== mode) {
      return mode === "harpoon" ? "bronze_harpoon" : "round_shot";
    }
    if (spec.bundleSize > 0) {
      const ok = consumeAmmo(ship, selected as LimitedAmmoId);
      if (!ok) {
        const fallback: AmmoTypeId = mode === "harpoon" ? "bronze_harpoon" : "round_shot";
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
    const check = canAttackTarget(
      ship,
      target.entity,
      target.kind,
      mode,
      this.mapDef.islands,
      this.mapDef.pvpMode === "full",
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

    const ammoId = this.resolveActiveAmmo(ship, mode);
    const ammoSpec = AMMO_CATALOG[ammoId];
    if (ammoSpec.bundleSize > 0) this.markDirty(rt);

    const baseDamage = mode === "harpoon" ? rt.harpoonDamage : rt.cannonDamage;
    const damage = computeDamage(baseDamage, check.distance, check.maxRange, ammoSpec.damageMultiplier);

    let sunk = false;
    if (target.kind === "npc") {
      const npc = target.entity;
      const npcRt = this.npcRuntime.get(target.entityId);
      npc.hp = Math.max(0, npc.hp - damage);
      if (!npc.targetSessionId) npc.targetSessionId = sessionId;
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
        sunk,
        targetId: ship.targetId,
      });
      if (sunk) this.handleNpcSunk(target.entityId, npc, sessionId, ship, rt);
    } else if (target.kind === "monster") {
      const monster = target.entity;
      monster.hp = Math.max(0, monster.hp - damage);
      if (!monster.targetSessionId) monster.targetSessionId = sessionId;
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
        sunk,
        targetId: ship.targetId,
      });
      if (sunk) this.handleMonsterSunk(target.entityId, monster, sessionId, ship, rt);
    } else if (target.kind === "ship") {
      const victim = target.entity;
      const victimRt = this.shipRuntime.get(target.entityId);
      victim.hp = Math.max(0, victim.hp - damage);
      victim.repairing = false;
      if (victimRt) {
        victimRt.lastDamagedAt = this.simTimeMs;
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
      sunk = victim.hp <= 0;
      this.emitCombat({
        type: "shot",
        weapon: "cannon",
        ammoType: ammoId,
        fromX: ship.x,
        fromY: ship.y,
        toX: victim.x,
        toY: victim.y,
        damage,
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
    const isBoss = npcId === EVENT_BOSS_ID || Boolean(spec.isEventBoss);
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
    const bossDoubloons = isBoss
      ? npc.archetype === "ashen_adelheid"
        ? 60
        : 35
      : 0;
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
    this.spawnGlitter("wreck", { x: npc.x + 12, y: npc.y - 10 }, Math.round(spec.goldReward * 0.4));
    this.state.npcs.delete(npcId);
    this.npcRuntime.delete(npcId);
    this.clearTargetLocks(formatTargetId("npc", npcId));
    if (isBoss) {
      this.eventBossNextAtMs = this.simTimeMs + EVENT_BOSS.respawnIntervalMs;
    } else if (rt) {
      this.respawns.push({
        kind: "npc",
        id: rt.id,
        archetype: rt.archetype,
        home: rt.home,
        waypoints: rt.waypoints,
        readyAt: this.simTimeMs + COMBAT.npcRespawnMs,
      });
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
          const damage = computeDamage(spec.damage, dist, spec.range, 1);
          const victimRt = this.shipRuntime.get(npc.targetSessionId);
          targetShip.hp = Math.max(0, targetShip.hp - damage);
          targetShip.repairing = false;
          if (victimRt) victimRt.lastDamagedAt = this.simTimeMs;
          const sunk = targetShip.hp <= 0;
          this.emitCombat({
            type: "shot",
            weapon: "cannon",
            fromX: npc.x,
            fromY: npc.y,
            toX: targetShip.x,
            toY: targetShip.y,
            damage,
            sunk,
            targetId: formatTargetId("ship", npc.targetSessionId),
          });
          if (sunk) this.respawnPlayerShip(npc.targetSessionId, targetShip);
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
          const damage = computeDamage(spec.damage, dist, spec.range, 1);
          const victimRt = this.shipRuntime.get(monster.targetSessionId);
          targetShip.hp = Math.max(0, targetShip.hp - damage);
          targetShip.repairing = false;
          if (victimRt) victimRt.lastDamagedAt = this.simTimeMs;
          const sunk = targetShip.hp <= 0;
          this.emitCombat({
            type: "shot",
            weapon: "harpoon",
            fromX: monster.x,
            fromY: monster.y,
            toX: targetShip.x,
            toY: targetShip.y,
            damage,
            sunk,
            targetId: formatTargetId("ship", monster.targetSessionId),
          });
          if (sunk) this.respawnPlayerShip(monster.targetSessionId, targetShip);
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
