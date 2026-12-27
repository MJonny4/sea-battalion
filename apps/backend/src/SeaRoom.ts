import { Room, ServerError, type Client } from "@colyseus/core";
import {
  AMMO_CATALOG,
  COMBAT,
  MAP_1_1,
  MONSTER_ARCHETYPES,
  NPC_ARCHETYPES,
  SEA,
  Glitter,
  NpcShip,
  SeaMonster,
  SeaState,
  Ship,
  canAttackTarget,
  captainName,
  computeDamage,
  computeShipStats,
  destination,
  formatTargetId,
  isPointInSafeHarbor,
  parseTargetId,
  resolveIslandCollision,
  safeHarborRespawnPoint,
  stepMovement,
  validateAmmoSelection,
  validateCombatMode,
  validateRepairToggle,
  validateSelectTarget,
  type AmmoTypeId,
  type CombatEvent,
  type LimitedAmmoId,
  type MonsterArchetypeId,
  type NpcArchetypeId,
  type Point,
  type QuestProgress,
} from "@seebataillon/shared";
import type { GameStore } from "./db.ts";

interface SeaRoomOptions {
  store?: GameStore;
}

interface ShipRuntime {
  accountId: string | null;
  lastFireAt: number;
  lastDamagedAt: number;
  slowUntilMs: number;
  slowFactor: number;
  repairAccum: number;
  repairEmitAccum: number;
  speed: number;
  cannonDamage: number;
  harpoonDamage: number;
  respawnIndex: number;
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
  kind: "drift" | "wreck";
}

interface RespawnEntry {
  kind: "npc" | "monster";
  id: string;
  archetype: NpcArchetypeId | MonsterArchetypeId;
  home: Point;
  waypoints: Point[];
  readyAt: number;
}

const INITIAL_NPCS: ReadonlyArray<{
  id: string;
  archetype: NpcArchetypeId;
  home: Point;
  waypoints: Point[];
}> = [
  {
    id: "npc_skiff_1",
    archetype: "reef_skiff",
    home: { x: 760, y: 260 },
    waypoints: [
      { x: 720, y: 220 },
      { x: 880, y: 280 },
      { x: 760, y: 360 },
    ],
  },
  {
    id: "npc_skiff_2",
    archetype: "reef_skiff",
    home: { x: 940, y: 760 },
    waypoints: [
      { x: 860, y: 740 },
      { x: 1020, y: 790 },
      { x: 920, y: 690 },
    ],
  },
  {
    id: "npc_raider_1",
    archetype: "salt_raider",
    home: { x: 1260, y: 300 },
    waypoints: [
      { x: 1210, y: 240 },
      { x: 1380, y: 310 },
      { x: 1260, y: 400 },
    ],
  },
  {
    id: "npc_raider_2",
    archetype: "salt_raider",
    home: { x: 1320, y: 760 },
    waypoints: [
      { x: 1260, y: 700 },
      { x: 1410, y: 760 },
      { x: 1300, y: 840 },
    ],
  },
];

const INITIAL_MONSTERS: ReadonlyArray<{
  id: string;
  archetype: MonsterArchetypeId;
  home: Point;
  waypoints: Point[];
}> = [
  {
    id: "monster_serpent_1",
    archetype: "kelp_stalker",
    home: { x: 860, y: 520 },
    waypoints: [
      { x: 800, y: 480 },
      { x: 930, y: 540 },
      { x: 840, y: 600 },
    ],
  },
  {
    id: "monster_serpent_2",
    archetype: "kelp_stalker",
    home: { x: 1180, y: 540 },
    waypoints: [
      { x: 1120, y: 500 },
      { x: 1260, y: 560 },
      { x: 1160, y: 620 },
    ],
  },
];

const AMBIENT_GLITTER_SPOTS: ReadonlyArray<Point> = [
  { x: 660, y: 420 },
  { x: 740, y: 680 },
  { x: 1020, y: 300 },
  { x: 1080, y: 660 },
  { x: 1360, y: 520 },
  { x: 1460, y: 240 },
  { x: 1440, y: 820 },
  { x: 880, y: 180 },
];

function clampOpenSea(point: Point): Point {
  const resolved = resolveIslandCollision(point, SEA.radius, MAP_1_1.islands);
  const port = MAP_1_1.islands[0];
  const dx = resolved.x - port.x;
  const dy = resolved.y - port.y;
  const dist = Math.hypot(dx, dy);
  const minSafe = port.safeZoneRadius + 24;
  if (dist < minSafe) {
    const ux = dist === 0 ? 1 : dx / dist;
    const uy = dist === 0 ? 0 : dy / dist;
    return {
      x: Math.max(SEA.radius, Math.min(SEA.width - SEA.radius, port.x + ux * minSafe)),
      y: Math.max(SEA.radius, Math.min(SEA.height - SEA.radius, port.y + uy * minSafe)),
    };
  }
  return resolved;
}

function getAmmoStock(ship: Ship, ammoId: LimitedAmmoId): number {
  if (ammoId === "chain_shot") return ship.chainShotCount;
  if (ammoId === "incendiary_shot") return ship.incendiaryShotCount;
  return ship.barbedHarpoonCount;
}

function consumeAmmo(ship: Ship, ammoId: LimitedAmmoId): boolean {
  if (ammoId === "chain_shot") {
    if (ship.chainShotCount <= 0) return false;
    ship.chainShotCount -= 1;
    return true;
  }
  if (ammoId === "incendiary_shot") {
    if (ship.incendiaryShotCount <= 0) return false;
    ship.incendiaryShotCount -= 1;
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
  private flushTimer: ReturnType<typeof setInterval> | null = null;
  private dirtyAccountIds = new Set<string>();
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
    this.patchRate = SEA.patchMs;

    for (const def of INITIAL_NPCS) this.spawnNpc(def.id, def.archetype, def.home, def.waypoints);
    for (const def of INITIAL_MONSTERS) {
      this.spawnMonster(def.id, def.archetype, def.home, def.waypoints);
    }
    while (this.countAmbientGlitters() < COMBAT.worldGlitterTarget) {
      this.spawnAmbientGlitter();
    }

    // Separate out-of-tick persistence flush timer (never called inside 50ms simulation tick)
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
        isPointInSafeHarbor(ship, MAP_1_1.islands) ||
        isPointInSafeHarbor(target.entity, MAP_1_1.islands)
      ) {
        ship.combatMode = "none";
        client.send("commandError", {
          code: "SAFE_HARBOR",
          message: "Weapons are locked inside Port Alder's safe harbor.",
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
      if (spec.kind === "cannon") {
        ship.ammoType = parsed.ammoType;
      } else {
        ship.harpoonType = parsed.ammoType;
      }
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

    // https://docs.colyseus.io/room#game-loop
    this.setTimestep(elapsed => {
      const dt = Math.max(0, Math.min(elapsed, SEA.maximumStepMs));
      this.simTimeMs += dt;
      this.tickSimulation(dt);
    }, SEA.tickMs);
  }

  onAuth(_client: Client, options: unknown) {
    const input = options && typeof options === "object" ? (options as Record<string, unknown>) : {};
    if (typeof input.token === "string" && input.token.length > 0) {
      if (!this.store) throw new ServerError(500, "Account store unavailable.");
      const profile = this.store.getAccountByToken(input.token);
      if (!profile) {
        throw new ServerError(401, "Your Harbor session expired. Sign in again.");
      }
      return { name: profile.captainName, accountId: profile.accountId };
    }
    const name = captainName(input.name);
    if (!name) {
      throw new ServerError(
        400,
        "Use a captain name of 2–20 letters, numbers, spaces, periods, apostrophes or hyphens.",
      );
    }
    return { name, accountId: null as string | null };
  }

  onJoin(client: Client) {
    const ship = new Ship();
    const spawnIndex = this.nextSpawn++;
    const accountId = (client.auth as { accountId: string | null }).accountId;
    const profile = accountId && this.store ? this.store.getProfile(accountId) : null;

    if (profile) {
      const stats = computeShipStats(profile);
      ship.name = profile.captainName;
      ship.shipAssetId = stats.assetId;
      ship.hp = stats.maxHp;
      ship.maxHp = stats.maxHp;
      ship.gold = profile.gold;
      ship.xp = profile.xp;
      ship.rank = profile.rank;
      ship.kills = profile.kills;
      ship.ammoType = "round_shot";
      ship.harpoonType = "bronze_harpoon";
      ship.chainShotCount = profile.ammo.chain_shot;
      ship.incendiaryShotCount = profile.ammo.incendiary_shot;
      ship.barbedHarpoonCount = profile.ammo.barbed_harpoon;

      this.shipRuntime.set(client.sessionId, {
        accountId: profile.accountId,
        lastFireAt: -10_000,
        lastDamagedAt: -10_000,
        slowUntilMs: -10_000,
        slowFactor: 1,
        repairAccum: 0,
        repairEmitAccum: 0,
        speed: stats.speed,
        cannonDamage: stats.cannonDamage,
        harpoonDamage: COMBAT.baseHarpoonDamage,
        respawnIndex: spawnIndex,
        activeQuest: profile.activeQuest ? { ...profile.activeQuest } : null,
      });
    } else {
      ship.name = client.auth.name;
      ship.shipAssetId = "ship_cutter";
      ship.hp = COMBAT.baseMaxHp;
      ship.maxHp = COMBAT.baseMaxHp;
      ship.gold = 0;
      ship.xp = 0;
      ship.rank = 1;
      ship.kills = 0;
      ship.ammoType = "round_shot";
      ship.harpoonType = "bronze_harpoon";
      ship.chainShotCount = 0;
      ship.incendiaryShotCount = 0;
      ship.barbedHarpoonCount = 0;

      this.shipRuntime.set(client.sessionId, {
        accountId: null,
        lastFireAt: -10_000,
        lastDamagedAt: -10_000,
        slowUntilMs: -10_000,
        slowFactor: 1,
        repairAccum: 0,
        repairEmitAccum: 0,
        speed: SEA.speed,
        cannonDamage: COMBAT.baseCannonDamage,
        harpoonDamage: COMBAT.baseHarpoonDamage,
        respawnIndex: spawnIndex,
        activeQuest: null,
      });
    }

    const spawn = resolveIslandCollision(
      { x: 200 + (spawnIndex % SEA.maxPlayers) * 90, y: 500 },
      SEA.radius,
      MAP_1_1.islands,
    );
    ship.x = ship.destinationX = spawn.x;
    ship.y = ship.destinationY = spawn.y;
    this.state.ships.set(client.sessionId, ship);
  }

  onLeave(client: Client) {
    this.persistShipNow(client.sessionId);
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
    this.dirtyAccountIds.clear();
  }

  private markDirty(rt: ShipRuntime) {
    if (rt.accountId) this.dirtyAccountIds.add(rt.accountId);
  }

  private persistShipNow(sessionId: string) {
    if (!this.store) return;
    const ship = this.state.ships.get(sessionId);
    const rt = this.shipRuntime.get(sessionId);
    if (!ship || !rt || !rt.accountId) return;
    this.store.saveVoyageProgress(rt.accountId, {
      gold: ship.gold,
      xp: ship.xp,
      rank: ship.rank,
      kills: ship.kills,
      ammo: {
        chain_shot: ship.chainShotCount,
        incendiary_shot: ship.incendiaryShotCount,
        barbed_harpoon: ship.barbedHarpoonCount,
      },
      activeQuest: rt.activeQuest,
    });
    this.dirtyAccountIds.delete(rt.accountId);
  }

  private flushDirtyAccounts() {
    if (!this.store || this.dirtyAccountIds.size === 0) return;
    for (const [sessionId, rt] of this.shipRuntime) {
      if (rt.accountId && this.dirtyAccountIds.has(rt.accountId)) {
        this.persistShipNow(sessionId);
      }
    }
    this.dirtyAccountIds.clear();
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

  private spawnNpc(id: string, archetype: NpcArchetypeId, home: Point, waypoints: Point[]) {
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
    });
  }

  private spawnMonster(
    id: string,
    archetype: MonsterArchetypeId,
    home: Point,
    waypoints: Point[],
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

  private spawnGlitter(kind: "drift" | "wreck", point: Point, gold: number) {
    const id = `g_${this.nextGlitterSeq++}`;
    const safe = clampOpenSea(point);
    const glitter = new Glitter();
    glitter.id = id;
    glitter.kind = kind;
    glitter.x = safe.x;
    glitter.y = safe.y;
    glitter.gold = gold;
    this.state.glitters.set(id, glitter);
    this.glitterRuntime.set(id, { createdAt: this.simTimeMs, kind });
  }

  private countAmbientGlitters(): number {
    let count = 0;
    for (const rt of this.glitterRuntime.values()) {
      if (rt.kind === "drift") count++;
    }
    return count;
  }

  private spawnAmbientGlitter() {
    const base = AMBIENT_GLITTER_SPOTS[this.ambientCursor++ % AMBIENT_GLITTER_SPOTS.length];
    const gold = 15 + ((this.nextGlitterSeq * 7) % 11);
    this.spawnGlitter("drift", base, gold);
  }

  private sendClientError(sessionId: string, code: string, message: string) {
    const client = this.clients.find(c => c.sessionId === sessionId);
    if (client) client.send("commandError", { code, message });
  }

  private tickSimulation(dt: number) {
    // 1. Move player ships, handle glitters & repair
    for (const [sessionId, ship] of this.state.ships) {
      const rt = this.shipRuntime.get(sessionId);
      if (!rt) continue;

      const prevX = ship.x;
      const prevY = ship.y;
      const speedMult = this.simTimeMs < rt.slowUntilMs ? rt.slowFactor : 1;
      stepMovement(ship, dt, MAP_1_1.islands, rt.speed * speedMult);
      if (Math.hypot(ship.x - prevX, ship.y - prevY) > 0.01) {
        ship.repairing = false;
      }

      // Collect nearby Drift / Wreck Glitters
      for (const [glitterId, glitter] of [...this.state.glitters.entries()]) {
        if (Math.hypot(ship.x - glitter.x, ship.y - glitter.y) <= COMBAT.glitterPickupRadius) {
          ship.gold += glitter.gold;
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
            gold: glitter.gold,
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
          rt.repairAccum += (COMBAT.repairPerSecond * dt) / 1000;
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
    const check = canAttackTarget(ship, target.entity, target.kind, mode, MAP_1_1.islands);
    if (!check.ok) {
      if (check.reason === "SAFE_HARBOR") {
        ship.combatMode = "none";
        this.sendClientError(
          sessionId,
          "SAFE_HARBOR",
          "Weapons are locked inside Port Alder's safe harbor.",
        );
      } else if (check.reason === "WRONG_WEAPON") {
        ship.combatMode = "none";
      }
      return;
    }

    const reloadMs = mode === "harpoon" ? COMBAT.harpoonReloadMs : COMBAT.cannonReloadMs;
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
      sunk = npc.hp <= 0;
      this.emitCombat({
        type: "shot",
        weapon: "cannon",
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
      }
      sunk = victim.hp <= 0;
      this.emitCombat({
        type: "shot",
        weapon: "cannon",
        fromX: ship.x,
        fromY: ship.y,
        toX: victim.x,
        toY: victim.y,
        damage,
        sunk,
        targetId: ship.targetId,
      });
      if (sunk) {
        ship.xp += COMBAT.playerKillXp;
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
  ) {
    const rt = this.npcRuntime.get(npcId);
    const spec = NPC_ARCHETYPES[npc.archetype as NpcArchetypeId] ?? NPC_ARCHETYPES.reef_skiff;
    killer.gold += spec.goldReward;
    killer.xp += spec.xpReward;
    killer.kills += 1;
    if (killerRt.activeQuest && killerRt.activeQuest.status === "active") {
      killerRt.activeQuest.npcKills += 1;
    }
    this.markDirty(killerRt);
    this.emitCombat({
      type: "loot",
      x: npc.x,
      y: npc.y,
      gold: spec.goldReward,
      xp: spec.xpReward,
      sessionId: killerSessionId,
      kind: "bounty",
    });
    this.spawnGlitter("wreck", { x: npc.x + 12, y: npc.y - 10 }, Math.round(spec.goldReward * 0.4));
    this.state.npcs.delete(npcId);
    this.npcRuntime.delete(npcId);
    this.clearTargetLocks(formatTargetId("npc", npcId));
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
    killer.gold += spec.goldReward;
    killer.xp += spec.xpReward;
    killer.kills += 1;
    if (killerRt.activeQuest && killerRt.activeQuest.status === "active") {
      killerRt.activeQuest.monsterKills += 1;
    }
    this.markDirty(killerRt);
    this.emitCombat({
      type: "loot",
      x: monster.x,
      y: monster.y,
      gold: spec.goldReward,
      xp: spec.xpReward,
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
    const spawn = safeHarborRespawnPoint(MAP_1_1.islands[0], rt?.respawnIndex ?? 0);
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
      const speedMult = this.simTimeMs < rt.slowUntilMs ? rt.slowFactor : 1;

      let targetShip = npc.targetSessionId ? this.state.ships.get(npc.targetSessionId) : undefined;
      if (
        !targetShip ||
        isPointInSafeHarbor(targetShip, MAP_1_1.islands) ||
        Math.hypot(targetShip.x - rt.home.x, targetShip.y - rt.home.y) > spec.leashRadius
      ) {
        npc.targetSessionId = "";
        targetShip = undefined;
      }

      if (!targetShip && spec.aggressive) {
        let bestDist = spec.aggroRadius;
        for (const [sid, ship] of this.state.ships) {
          if (isPointInSafeHarbor(ship, MAP_1_1.islands)) continue;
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
          const safeGoal = clampOpenSea({ x: targetShip.x, y: targetShip.y });
          npc.destinationX = safeGoal.x;
          npc.destinationY = safeGoal.y;
        } else {
          npc.destinationX = npc.x;
          npc.destinationY = npc.y;
        }
        stepMovement(npc, dt, MAP_1_1.islands, spec.speed * speedMult);
        const clamped = clampOpenSea(npc);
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
          const safeGoal = clampOpenSea(goal);
          npc.destinationX = safeGoal.x;
          npc.destinationY = safeGoal.y;
          stepMovement(npc, dt, MAP_1_1.islands, spec.speed * 0.55 * speedMult);
          const clamped = clampOpenSea(npc);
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
        isPointInSafeHarbor(targetShip, MAP_1_1.islands) ||
        Math.hypot(targetShip.x - rt.home.x, targetShip.y - rt.home.y) > spec.leashRadius
      ) {
        monster.targetSessionId = "";
        targetShip = undefined;
      }

      if (targetShip && monster.targetSessionId) {
        const dist = Math.hypot(targetShip.x - monster.x, targetShip.y - monster.y);
        if (dist > spec.range * 0.72) {
          const safeGoal = clampOpenSea({ x: targetShip.x, y: targetShip.y });
          monster.destinationX = safeGoal.x;
          monster.destinationY = safeGoal.y;
        } else {
          monster.destinationX = monster.x;
          monster.destinationY = monster.y;
        }
        stepMovement(monster, dt, MAP_1_1.islands, spec.speed);
        const clamped = clampOpenSea(monster);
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
          const safeGoal = clampOpenSea(goal);
          monster.destinationX = safeGoal.x;
          monster.destinationY = safeGoal.y;
          stepMovement(monster, dt, MAP_1_1.islands, spec.speed * 0.5);
          const clamped = clampOpenSea(monster);
          monster.x = clamped.x;
          monster.y = clamped.y;
        }
      }
    }
  }
}
