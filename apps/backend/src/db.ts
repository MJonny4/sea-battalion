import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  AMMO_CATALOG,
  CANNON_CATALOG,
  CREW_CATALOG,
  EQUIPMENT_CATALOG,
  MARINE_BUNDLE,
  QUEST_CATALOG,
  RANKS,
  SHIP_HULLS,
  STARTER_EQUIPMENT,
  STARTER_OWNED_EQUIPMENT,
  captainName,
  isQuestComplete,
  isValidMapId,
  validatePassword,
  validateUsername,
  type CannonId,
  type CaptainProfile,
  type CrewSpecialistId,
  type EquipmentId,
  type EquippedGear,
  type LimitedAmmoId,
  type MapId,
  type QuestId,
  type QuestProgress,
  type ShipHullId,
} from "@seebataillon/shared";

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export class StoreError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

interface AccountRow {
  id: string;
  username: string;
  captain_name: string;
  password_salt: string;
  password_hash: string;
}

interface CaptainRow {
  account_id: string;
  username: string;
  captain_name: string;
  gold: number;
  xp: number;
  rank: number;
  kills: number;
  current_map_id: string;
  owned_ships_json: string;
  active_ship_id: string;
  cannons_json: string;
  ammo_json: string;
  crew_json: string;
  marines: number;
  owned_equipment_json: string;
  equipment_json: string;
  active_quest_json: string | null;
  completed_quests_json: string;
}

export interface VoyageSnapshot {
  gold: number;
  xp: number;
  rank: number;
  kills: number;
  currentMapId?: MapId;
  ammo: Record<LimitedAmmoId, number>;
  activeQuest: QuestProgress | null;
}

function hashPassword(password: string, saltHex: string): string {
  return scryptSync(password, Buffer.from(saltHex, "hex"), 64).toString("hex");
}

function verifyPassword(password: string, saltHex: string, expectedHex: string): boolean {
  const actual = Buffer.from(hashPassword(password, saltHex), "hex");
  const expected = Buffer.from(expectedHex, "hex");
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

function parseJson<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function rowToProfile(row: CaptainRow): CaptainProfile {
  const owned = parseJson<ShipHullId[]>(row.owned_ships_json, ["ship_cutter"]);
  const cannons = parseJson<Record<CannonId, number>>(row.cannons_json, {
    iron_six_pounder: 4,
    brass_twelve_pounder: 0,
  });
  const ammo = parseJson<Record<LimitedAmmoId, number>>(row.ammo_json, {
    chain_shot: 0,
    incendiary_shot: 0,
    barbed_harpoon: 0,
  });
  const crewRaw = parseJson<CrewSpecialistId[]>(row.crew_json, []);
  const crew = crewRaw.filter((c): c is CrewSpecialistId => c in CREW_CATALOG);
  const ownedEqRaw = parseJson<EquipmentId[]>(row.owned_equipment_json, [
    ...STARTER_OWNED_EQUIPMENT,
  ]);
  const ownedEquipment = ownedEqRaw.filter((e): e is EquipmentId => e in EQUIPMENT_CATALOG);
  const eqRaw = parseJson<Partial<EquippedGear>>(row.equipment_json, STARTER_EQUIPMENT);
  const equipment: EquippedGear = {
    sails: eqRaw.sails && eqRaw.sails in EQUIPMENT_CATALOG ? eqRaw.sails : "canvas_sails",
    plating: eqRaw.plating && eqRaw.plating in EQUIPMENT_CATALOG ? eqRaw.plating : "oak_planks",
    figurehead:
      eqRaw.figurehead && eqRaw.figurehead in EQUIPMENT_CATALOG ? eqRaw.figurehead : "none",
  };
  const activeQuest = parseJson<QuestProgress | null>(row.active_quest_json, null);
  const completedQuests = parseJson<QuestId[]>(row.completed_quests_json, []);
  const activeShipId =
    row.active_ship_id in SHIP_HULLS ? (row.active_ship_id as ShipHullId) : "ship_cutter";
  const currentMapId: MapId = isValidMapId(row.current_map_id) ? row.current_map_id : "1-1";

  return {
    accountId: row.account_id,
    username: row.username,
    captainName: row.captain_name,
    gold: row.gold,
    xp: row.xp,
    rank: row.rank,
    kills: row.kills,
    currentMapId,
    ownedShips: owned,
    activeShipId,
    cannons: {
      iron_six_pounder: Math.max(0, cannons.iron_six_pounder ?? 0),
      brass_twelve_pounder: Math.max(0, cannons.brass_twelve_pounder ?? 0),
    },
    ammo: {
      chain_shot: Math.max(0, ammo.chain_shot ?? 0),
      incendiary_shot: Math.max(0, ammo.incendiary_shot ?? 0),
      barbed_harpoon: Math.max(0, ammo.barbed_harpoon ?? 0),
    },
    crew,
    marines: Math.max(0, row.marines ?? 0),
    ownedEquipment,
    equipment,
    activeQuest,
    completedQuests,
  };
}

function rankForXp(xp: number, currentRank: number): number {
  let rank = currentRank;
  for (const spec of RANKS) {
    if (xp >= spec.xpRequired && spec.rank > rank) rank = spec.rank;
  }
  return rank;
}

export class GameStore {
  private readonly db: DatabaseSync;
  private closed = false;

  constructor(dbPath = process.env.SEEBATAILLON_DB_PATH ?? "data/seebataillon.sqlite") {
    if (dbPath !== ":memory:") {
      mkdirSync(dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    if (dbPath !== ":memory:") {
      this.db.exec("PRAGMA journal_mode = WAL;");
    }
    this.db.exec("PRAGMA foreign_keys = ON;");
    this.initSchema();
  }

  private initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS accounts (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        captain_name TEXT NOT NULL,
        password_salt TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        account_id TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS captains (
        account_id TEXT PRIMARY KEY,
        gold INTEGER NOT NULL DEFAULT 50,
        xp INTEGER NOT NULL DEFAULT 0,
        rank INTEGER NOT NULL DEFAULT 1,
        kills INTEGER NOT NULL DEFAULT 0,
        current_map_id TEXT NOT NULL DEFAULT '1-1',
        owned_ships_json TEXT NOT NULL,
        active_ship_id TEXT NOT NULL,
        cannons_json TEXT NOT NULL,
        ammo_json TEXT NOT NULL,
        crew_json TEXT NOT NULL DEFAULT '[]',
        marines INTEGER NOT NULL DEFAULT 0,
        owned_equipment_json TEXT NOT NULL DEFAULT '["canvas_sails","oak_planks","none"]',
        equipment_json TEXT NOT NULL DEFAULT '{"sails":"canvas_sails","plating":"oak_planks","figurehead":"none"}',
        active_quest_json TEXT,
        completed_quests_json TEXT NOT NULL,
        FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE
      );
    `);

    // Safe forward migration for existing M3 SQLite databases
    const columns = this.db.prepare("PRAGMA table_info(captains)").all() as Array<{ name: string }>;
    const existing = new Set(columns.map(c => c.name));
    const migrations: ReadonlyArray<[string, string]> = [
      ["current_map_id", "TEXT NOT NULL DEFAULT '1-1'"],
      ["crew_json", "TEXT NOT NULL DEFAULT '[]'"],
      ["marines", "INTEGER NOT NULL DEFAULT 0"],
      ["owned_equipment_json", `TEXT NOT NULL DEFAULT '["canvas_sails","oak_planks","none"]'`],
      [
        "equipment_json",
        `TEXT NOT NULL DEFAULT '{"sails":"canvas_sails","plating":"oak_planks","figurehead":"none"}'`,
      ],
    ];
    for (const [col, def] of migrations) {
      if (!existing.has(col)) {
        this.db.exec(`ALTER TABLE captains ADD COLUMN ${col} ${def};`);
      }
    }
  }

  private createSession(accountId: string): string {
    const token = randomBytes(32).toString("hex");
    const expiresAt = Date.now() + SESSION_TTL_MS;
    this.db
      .prepare("INSERT INTO sessions (token, account_id, expires_at) VALUES (?, ?, ?)")
      .run(token, accountId, expiresAt);
    return token;
  }

  registerAccount(rawUsername: unknown, rawPassword: unknown, rawCaptainName: unknown): {
    token: string;
    profile: CaptainProfile;
  } {
    const username = validateUsername(rawUsername);
    if (!username) {
      throw new StoreError(
        400,
        "INVALID_USERNAME",
        "Use a username of 3–20 letters, numbers, underscores or hyphens.",
      );
    }
    const password = validatePassword(rawPassword);
    if (!password) {
      throw new StoreError(400, "INVALID_PASSWORD", "Use a password between 6 and 72 characters.");
    }
    const cleanedName = captainName(rawCaptainName);
    if (!cleanedName) {
      throw new StoreError(
        400,
        "INVALID_CAPTAIN_NAME",
        "Use a captain name of 2–20 letters, numbers, spaces, periods, apostrophes or hyphens.",
      );
    }

    const existing = this.db
      .prepare("SELECT id FROM accounts WHERE username = ?")
      .get(username) as { id: string } | undefined;
    if (existing) {
      throw new StoreError(409, "USERNAME_TAKEN", "That username is already claimed.");
    }

    const id = randomUUID();
    const salt = randomBytes(16).toString("hex");
    const hash = hashPassword(password, salt);

    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db
        .prepare(
          "INSERT INTO accounts (id, username, captain_name, password_salt, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        )
        .run(id, username, cleanedName, salt, hash, Date.now());

      this.db
        .prepare(
          `INSERT INTO captains (
            account_id, gold, xp, rank, kills, current_map_id, owned_ships_json, active_ship_id,
            cannons_json, ammo_json, crew_json, marines, owned_equipment_json, equipment_json,
            active_quest_json, completed_quests_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          id,
          50,
          0,
          1,
          0,
          "1-1",
          JSON.stringify(["ship_cutter"]),
          "ship_cutter",
          JSON.stringify({ iron_six_pounder: 4, brass_twelve_pounder: 0 }),
          JSON.stringify({ chain_shot: 0, incendiary_shot: 0, barbed_harpoon: 0 }),
          JSON.stringify([]),
          0,
          JSON.stringify([...STARTER_OWNED_EQUIPMENT]),
          JSON.stringify(STARTER_EQUIPMENT),
          null,
          JSON.stringify([]),
        );

      const token = this.createSession(id);
      this.db.exec("COMMIT");
      return { token, profile: this.getProfile(id)! };
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  loginAccount(rawUsername: unknown, rawPassword: unknown): {
    token: string;
    profile: CaptainProfile;
  } {
    const username = validateUsername(rawUsername);
    const password = validatePassword(rawPassword);
    if (!username || !password) {
      throw new StoreError(401, "INVALID_CREDENTIALS", "Invalid username or password.");
    }
    const row = this.db
      .prepare(
        "SELECT id, username, captain_name, password_salt, password_hash FROM accounts WHERE username = ?",
      )
      .get(username) as AccountRow | undefined;
    if (!row || !verifyPassword(password, row.password_salt, row.password_hash)) {
      throw new StoreError(401, "INVALID_CREDENTIALS", "Invalid username or password.");
    }
    const token = this.createSession(row.id);
    return { token, profile: this.getProfile(row.id)! };
  }

  getAccountByToken(token: string | null | undefined): CaptainProfile | null {
    if (!token || typeof token !== "string" || token.length < 16) return null;
    const row = this.db
      .prepare("SELECT account_id, expires_at FROM sessions WHERE token = ?")
      .get(token) as { account_id: string; expires_at: number } | undefined;
    if (!row) return null;
    if (row.expires_at <= Date.now()) {
      this.db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
      return null;
    }
    return this.getProfile(row.account_id);
  }

  logoutToken(token: string | null | undefined): void {
    if (!token || typeof token !== "string") return;
    this.db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
  }

  getProfile(accountId: string): CaptainProfile | null {
    const row = this.db
      .prepare(
        `SELECT a.id AS account_id, a.username, a.captain_name,
                c.gold, c.xp, c.rank, c.kills, c.current_map_id,
                c.owned_ships_json, c.active_ship_id,
                c.cannons_json, c.ammo_json,
                c.crew_json, c.marines, c.owned_equipment_json, c.equipment_json,
                c.active_quest_json, c.completed_quests_json
         FROM accounts a
         JOIN captains c ON c.account_id = a.id
         WHERE a.id = ?`,
      )
      .get(accountId) as CaptainRow | undefined;
    return row ? rowToProfile(row) : null;
  }

  saveVoyageProgress(accountId: string, snapshot: VoyageSnapshot): void {
    if (this.closed) return;
    const nextRank = rankForXp(snapshot.xp, snapshot.rank);
    if (snapshot.currentMapId && isValidMapId(snapshot.currentMapId)) {
      this.db
        .prepare(
          `UPDATE captains
           SET gold = ?, xp = ?, rank = ?, kills = ?, current_map_id = ?, ammo_json = ?, active_quest_json = ?
           WHERE account_id = ?`,
        )
        .run(
          Math.max(0, Math.round(snapshot.gold)),
          Math.max(0, Math.round(snapshot.xp)),
          Math.max(1, nextRank),
          Math.max(0, Math.round(snapshot.kills)),
          snapshot.currentMapId,
          JSON.stringify({
            chain_shot: Math.max(0, Math.round(snapshot.ammo.chain_shot)),
            incendiary_shot: Math.max(0, Math.round(snapshot.ammo.incendiary_shot)),
            barbed_harpoon: Math.max(0, Math.round(snapshot.ammo.barbed_harpoon)),
          }),
          snapshot.activeQuest ? JSON.stringify(snapshot.activeQuest) : null,
          accountId,
        );
      return;
    }
    this.db
      .prepare(
        `UPDATE captains
         SET gold = ?, xp = ?, rank = ?, kills = ?, ammo_json = ?, active_quest_json = ?
         WHERE account_id = ?`,
      )
      .run(
        Math.max(0, Math.round(snapshot.gold)),
        Math.max(0, Math.round(snapshot.xp)),
        Math.max(1, nextRank),
        Math.max(0, Math.round(snapshot.kills)),
        JSON.stringify({
          chain_shot: Math.max(0, Math.round(snapshot.ammo.chain_shot)),
          incendiary_shot: Math.max(0, Math.round(snapshot.ammo.incendiary_shot)),
          barbed_harpoon: Math.max(0, Math.round(snapshot.ammo.barbed_harpoon)),
        }),
        snapshot.activeQuest ? JSON.stringify(snapshot.activeQuest) : null,
        accountId,
      );
  }

  setCurrentMap(accountId: string, mapId: unknown): void {
    if (this.closed || !isValidMapId(mapId)) return;
    this.db
      .prepare("UPDATE captains SET current_map_id = ? WHERE account_id = ?")
      .run(mapId, accountId);
  }

  buyShip(accountId: string, shipId: unknown): CaptainProfile {
    if (typeof shipId !== "string" || !(shipId in SHIP_HULLS)) {
      throw new StoreError(400, "INVALID_SHIP", "Unknown ship hull.");
    }
    const spec = SHIP_HULLS[shipId as ShipHullId];
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const profile = this.getProfile(accountId);
      if (!profile) throw new StoreError(404, "NOT_FOUND", "Captain profile not found.");
      if (profile.ownedShips.includes(spec.id)) {
        throw new StoreError(409, "ALREADY_OWNED", `You already own the ${spec.name}.`);
      }
      if (profile.rank < spec.minRank) {
        throw new StoreError(
          403,
          "RANK_REQUIRED",
          `Reach Rank ${spec.minRank} before purchasing the ${spec.name}.`,
        );
      }
      if (profile.gold < spec.price) {
        throw new StoreError(400, "INSUFFICIENT_GOLD", `Not enough Gold for the ${spec.name}.`);
      }
      const ownedShips = [...profile.ownedShips, spec.id];
      this.db
        .prepare(
          "UPDATE captains SET gold = ?, owned_ships_json = ?, active_ship_id = ? WHERE account_id = ?",
        )
        .run(profile.gold - spec.price, JSON.stringify(ownedShips), spec.id, accountId);
      this.db.exec("COMMIT");
      return this.getProfile(accountId)!;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  equipShip(accountId: string, shipId: unknown): CaptainProfile {
    if (typeof shipId !== "string" || !(shipId in SHIP_HULLS)) {
      throw new StoreError(400, "INVALID_SHIP", "Unknown ship hull.");
    }
    const profile = this.getProfile(accountId);
    if (!profile) throw new StoreError(404, "NOT_FOUND", "Captain profile not found.");
    if (!profile.ownedShips.includes(shipId as ShipHullId)) {
      throw new StoreError(403, "NOT_OWNED", "Buy this hull before equipping it.");
    }
    this.db
      .prepare("UPDATE captains SET active_ship_id = ? WHERE account_id = ?")
      .run(shipId, accountId);
    return this.getProfile(accountId)!;
  }

  buyCannon(accountId: string, cannonId: unknown): CaptainProfile {
    if (typeof cannonId !== "string" || !(cannonId in CANNON_CATALOG)) {
      throw new StoreError(400, "INVALID_CANNON", "Unknown cannon type.");
    }
    const spec = CANNON_CATALOG[cannonId as CannonId];
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const profile = this.getProfile(accountId);
      if (!profile) throw new StoreError(404, "NOT_FOUND", "Captain profile not found.");
      const hull = SHIP_HULLS[profile.activeShipId];
      const totalCannons =
        (profile.cannons.iron_six_pounder ?? 0) + (profile.cannons.brass_twelve_pounder ?? 0);
      if (totalCannons >= hull.cannonSlots) {
        throw new StoreError(
          400,
          "SLOTS_FULL",
          `Your ${hull.name} has all ${hull.cannonSlots} cannon slots filled.`,
        );
      }
      if (profile.gold < spec.price) {
        throw new StoreError(400, "INSUFFICIENT_GOLD", `Not enough Gold for a ${spec.name}.`);
      }
      const nextCannons: Record<CannonId, number> = {
        ...profile.cannons,
        [spec.id]: (profile.cannons[spec.id] ?? 0) + 1,
      };
      this.db
        .prepare("UPDATE captains SET gold = ?, cannons_json = ? WHERE account_id = ?")
        .run(profile.gold - spec.price, JSON.stringify(nextCannons), accountId);
      this.db.exec("COMMIT");
      return this.getProfile(accountId)!;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  buyAmmo(accountId: string, ammoType: unknown): CaptainProfile {
    if (
      ammoType !== "chain_shot" &&
      ammoType !== "incendiary_shot" &&
      ammoType !== "barbed_harpoon"
    ) {
      throw new StoreError(400, "INVALID_AMMO", "Only limited special ammunition can be bought.");
    }
    const spec = AMMO_CATALOG[ammoType];
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const profile = this.getProfile(accountId);
      if (!profile) throw new StoreError(404, "NOT_FOUND", "Captain profile not found.");
      if (profile.gold < spec.price) {
        throw new StoreError(400, "INSUFFICIENT_GOLD", `Not enough Gold for ${spec.name}.`);
      }
      const nextAmmo: Record<LimitedAmmoId, number> = {
        ...profile.ammo,
        [ammoType]: (profile.ammo[ammoType] ?? 0) + spec.bundleSize,
      };
      this.db
        .prepare("UPDATE captains SET gold = ?, ammo_json = ? WHERE account_id = ?")
        .run(profile.gold - spec.price, JSON.stringify(nextAmmo), accountId);
      this.db.exec("COMMIT");
      return this.getProfile(accountId)!;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  hireSpecialist(accountId: string, specialistId: unknown): CaptainProfile {
    if (typeof specialistId !== "string" || !(specialistId in CREW_CATALOG)) {
      throw new StoreError(400, "INVALID_SPECIALIST", "Unknown crew specialist.");
    }
    const spec = CREW_CATALOG[specialistId as CrewSpecialistId];
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const profile = this.getProfile(accountId);
      if (!profile) throw new StoreError(404, "NOT_FOUND", "Captain profile not found.");
      if (profile.crew.includes(spec.id)) {
        throw new StoreError(409, "ALREADY_HIRED", `${spec.name} is already aboard your ship.`);
      }
      if (profile.gold < spec.price) {
        throw new StoreError(400, "INSUFFICIENT_GOLD", `Not enough Gold to hire a ${spec.name}.`);
      }
      const nextCrew = [...profile.crew, spec.id];
      this.db
        .prepare("UPDATE captains SET gold = ?, crew_json = ? WHERE account_id = ?")
        .run(profile.gold - spec.price, JSON.stringify(nextCrew), accountId);
      this.db.exec("COMMIT");
      return this.getProfile(accountId)!;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  hireMarines(accountId: string): CaptainProfile {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const profile = this.getProfile(accountId);
      if (!profile) throw new StoreError(404, "NOT_FOUND", "Captain profile not found.");
      if (profile.marines >= MARINE_BUNDLE.maxMarines) {
        throw new StoreError(
          400,
          "MARINES_FULL",
          `Your vessel already carries the maximum ${MARINE_BUNDLE.maxMarines} boarding marines.`,
        );
      }
      if (profile.gold < MARINE_BUNDLE.price) {
        throw new StoreError(400, "INSUFFICIENT_GOLD", "Not enough Gold for a squad of marines.");
      }
      const nextMarines = Math.min(MARINE_BUNDLE.maxMarines, profile.marines + MARINE_BUNDLE.squadSize);
      this.db
        .prepare("UPDATE captains SET gold = ?, marines = ? WHERE account_id = ?")
        .run(profile.gold - MARINE_BUNDLE.price, nextMarines, accountId);
      this.db.exec("COMMIT");
      return this.getProfile(accountId)!;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  buyEquipment(accountId: string, itemId: unknown): CaptainProfile {
    if (typeof itemId !== "string" || !(itemId in EQUIPMENT_CATALOG)) {
      throw new StoreError(400, "INVALID_EQUIPMENT", "Unknown ship equipment.");
    }
    const spec = EQUIPMENT_CATALOG[itemId as EquipmentId];
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const profile = this.getProfile(accountId);
      if (!profile) throw new StoreError(404, "NOT_FOUND", "Captain profile not found.");
      if (profile.ownedEquipment.includes(spec.id)) {
        throw new StoreError(409, "ALREADY_OWNED", `You already own ${spec.name}.`);
      }
      if (profile.gold < spec.price) {
        throw new StoreError(400, "INSUFFICIENT_GOLD", `Not enough Gold for ${spec.name}.`);
      }
      const ownedEquipment = [...profile.ownedEquipment, spec.id];
      const equipment: EquippedGear = { ...profile.equipment, [spec.slot]: spec.id };
      this.db
        .prepare(
          "UPDATE captains SET gold = ?, owned_equipment_json = ?, equipment_json = ? WHERE account_id = ?",
        )
        .run(
          profile.gold - spec.price,
          JSON.stringify(ownedEquipment),
          JSON.stringify(equipment),
          accountId,
        );
      this.db.exec("COMMIT");
      return this.getProfile(accountId)!;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  equipEquipment(accountId: string, itemId: unknown): CaptainProfile {
    if (typeof itemId !== "string" || !(itemId in EQUIPMENT_CATALOG)) {
      throw new StoreError(400, "INVALID_EQUIPMENT", "Unknown ship equipment.");
    }
    const spec = EQUIPMENT_CATALOG[itemId as EquipmentId];
    const profile = this.getProfile(accountId);
    if (!profile) throw new StoreError(404, "NOT_FOUND", "Captain profile not found.");
    if (!profile.ownedEquipment.includes(spec.id)) {
      throw new StoreError(403, "NOT_OWNED", "Purchase this equipment before equipping it.");
    }
    const equipment: EquippedGear = { ...profile.equipment, [spec.slot]: spec.id };
    this.db
      .prepare("UPDATE captains SET equipment_json = ? WHERE account_id = ?")
      .run(JSON.stringify(equipment), accountId);
    return this.getProfile(accountId)!;
  }

  acceptQuest(accountId: string, questId: unknown): CaptainProfile {
    if (typeof questId !== "string" || !(questId in QUEST_CATALOG)) {
      throw new StoreError(400, "INVALID_QUEST", "Unknown harbor contract.");
    }
    const id = questId as QuestId;
    const profile = this.getProfile(accountId);
    if (!profile) throw new StoreError(404, "NOT_FOUND", "Captain profile not found.");
    if (profile.activeQuest) {
      throw new StoreError(409, "QUEST_ACTIVE", "Finish or claim your active contract first.");
    }
    if (profile.completedQuests.includes(id)) {
      throw new StoreError(409, "QUEST_DONE", "That contract has already been completed.");
    }
    const progress: QuestProgress = {
      questId: id,
      status: "active",
      npcKills: 0,
      monsterKills: 0,
      glitters: 0,
    };
    this.db
      .prepare("UPDATE captains SET active_quest_json = ? WHERE account_id = ?")
      .run(JSON.stringify(progress), accountId);
    return this.getProfile(accountId)!;
  }

  claimQuest(accountId: string): CaptainProfile {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const profile = this.getProfile(accountId);
      if (!profile) throw new StoreError(404, "NOT_FOUND", "Captain profile not found.");
      const active = profile.activeQuest;
      if (!active) {
        throw new StoreError(400, "NO_QUEST", "No active harbor contract to claim.");
      }
      if (!isQuestComplete(active)) {
        throw new StoreError(400, "QUEST_INCOMPLETE", "Contract objectives are not yet complete.");
      }
      const spec = QUEST_CATALOG[active.questId];
      const nextGold = profile.gold + spec.rewardGold;
      const nextXp = profile.xp + spec.rewardXp;
      let nextRank = rankForXp(nextXp, profile.rank);
      if (spec.promoteToRank && spec.promoteToRank > nextRank) {
        nextRank = spec.promoteToRank;
      }
      const completed = [...profile.completedQuests, active.questId];
      this.db
        .prepare(
          `UPDATE captains
           SET gold = ?, xp = ?, rank = ?, active_quest_json = NULL, completed_quests_json = ?
           WHERE account_id = ?`,
        )
        .run(nextGold, nextXp, nextRank, JSON.stringify(completed), accountId);
      this.db.exec("COMMIT");
      return this.getProfile(accountId)!;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.db.close();
  }
}
