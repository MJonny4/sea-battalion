import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  ACHIEVEMENT_CATALOG,
  ACTION_ITEM_CATALOG,
  ACTION_ITEM_IDS,
  AMMO_CATALOG,
  AUCTION,
  AUCTION_LOT_SPECS,
  BOARDING_GEAR_CATALOG,
  CANNON_CATALOG,
  CANNON_IDS,
  CASTLE_CATALOG,
  CASTLE_SECTIONS,
  CREW_CATALOG,
  EQUIPMENT_CATALOG,
  GEM_CATALOG,
  GUILD_DOCTRINE_TIERS,
  ISLAND_TOWER_SLOTS,
  ISLAND_TOWER_TYPES,
  LIMITED_AMMO_IDS,
  MARINE_BUNDLE,
  QUEST_CATALOG,
  RANKS,
  SALVAGE_KEY,
  SHIP_HULLS,
  SOCIAL,
  STARTER_EQUIPMENT,
  STARTER_OWNED_EQUIPMENT,
  captainName,
  castleUpgradeCost,
  computeShipStats,
  emptyActionItems,
  emptyCannons,
  emptyLimitedAmmo,
  evaluateAchievements,
  isQuestComplete,
  isValidMapId,
  slotCategoryFor,
  validateAuctionBid,
  validateCastleUpgrade,
  validateGemEquip,
  validateGuildCreate,
  validateGuildDonate,
  validatePassword,
  validatePrivateMessage,
  validateTowerBuild,
  validateUsername,
  type AchievementId,
  type ActionItemId,
  type AuctionLotView,
  type BoardingGearId,
  type CannonId,
  type CaptainProfile,
  type CastleSectionId,
  type ChatMessage,
  type CrewSpecialistId,
  type EquipmentId,
  type EquippedCastles,
  type EquippedGear,
  type EquippedGems,
  type GemId,
  type GemSlotId,
  type GuildInfo,
  type GuildListItem,
  type GuildMemberSummary,
  type IslandTowerType,
  type LeaderboardCaptain,
  type LeaderboardGuild,
  type LeaderboardSnapshot,
  type LimitedAmmoId,
  type LogbookCategory,
  type LogbookEntry,
  type MapId,
  type PrivateMessage,
  type QuestId,
  type QuestProgress,
  type ShipHullId,
  type TerritoryInfo,
  type TerritoryTowerInfo,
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
  doubloons: number;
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
  salvage_keys: number;
  lockboxes_opened: number;
  bosses_sunk: number;
  visited_maps_json: string;
  claimed_achievements_json: string;
  action_items_json: string;
  boarding_gear_json: string;
  castles_json: string;
  owned_gems_json: string;
  equipped_gems_json: string;
  guild_id: string | null;
  guild_tag: string | null;
  guild_name: string | null;
  guild_perk_level: number | null;
  unread_messages: number;
}

export interface VoyageSnapshot {
  gold: number;
  doubloons?: number;
  xp: number;
  rank: number;
  kills: number;
  currentMapId?: MapId;
  ammo: Partial<Record<LimitedAmmoId, number>>;
  actionItems?: Partial<Record<ActionItemId, number>>;
  salvageKeys?: number;
  lockboxesOpened?: number;
  bossesSunk?: number;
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
  const rawCannons = parseJson<Partial<Record<CannonId, number>>>(
    row.cannons_json,
    emptyCannons(4),
  );
  const cannons = emptyCannons(0);
  for (const cid of CANNON_IDS) {
    cannons[cid] = Math.max(0, Number(rawCannons[cid] ?? 0));
  }
  const rawAmmo = parseJson<Partial<Record<LimitedAmmoId, number>>>(
    row.ammo_json,
    emptyLimitedAmmo(),
  );
  const ammo = emptyLimitedAmmo();
  for (const aid of LIMITED_AMMO_IDS) {
    ammo[aid] = Math.max(0, Number(rawAmmo[aid] ?? 0));
  }
  const rawAction = parseJson<Partial<Record<ActionItemId, number>>>(
    row.action_items_json,
    emptyActionItems(),
  );
  const actionItems = emptyActionItems();
  for (const iid of ACTION_ITEM_IDS) {
    actionItems[iid] = Math.max(0, Number(rawAction[iid] ?? 0));
  }
  const boardingRaw = parseJson<BoardingGearId[]>(row.boarding_gear_json, []);
  const boardingGear = boardingRaw.filter((g): g is BoardingGearId => g in BOARDING_GEAR_CATALOG);
  const castlesRaw = parseJson<EquippedCastles>(row.castles_json, {});
  const castles: EquippedCastles = {};
  for (const sec of ["forecastle", "topcastle", "aftcastle", "wardhouse"] as CastleSectionId[]) {
    const entry = castlesRaw[sec];
    if (entry && entry.moduleId in CASTLE_CATALOG && CASTLE_CATALOG[entry.moduleId].section === sec) {
      castles[sec] = {
        moduleId: entry.moduleId,
        level: Math.max(1, Math.min(3, Math.floor(entry.level))),
      };
    }
  }
  const ownedGemsRaw = parseJson<GemId[]>(row.owned_gems_json, []);
  const ownedGems = ownedGemsRaw.filter((g): g is GemId => g in GEM_CATALOG);
  const equippedGemsRaw = parseJson<EquippedGems>(row.equipped_gems_json, {});
  const equippedGems: EquippedGems = {};
  for (const slot of ["offense_1", "offense_2", "defense_1", "defense_2", "special"] as GemSlotId[]) {
    const gid = equippedGemsRaw[slot];
    if (gid && gid in GEM_CATALOG && GEM_CATALOG[gid].category === slotCategoryFor(slot)) {
      equippedGems[slot] = gid;
    }
  }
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
  const visitedRaw = parseJson<string[]>(row.visited_maps_json, ["1-1"]);
  const visitedSet = new Set<MapId>(visitedRaw.filter(isValidMapId));
  visitedSet.add(currentMapId);
  const claimedRaw = parseJson<string[]>(row.claimed_achievements_json, []);
  const claimedAchievements = claimedRaw.filter(
    (id): id is AchievementId => id in ACHIEVEMENT_CATALOG,
  );

  return {
    accountId: row.account_id,
    username: row.username,
    captainName: row.captain_name,
    gold: row.gold,
    doubloons: Math.max(0, Number(row.doubloons ?? 0)),
    xp: row.xp,
    rank: row.rank,
    kills: row.kills,
    currentMapId,
    ownedShips: owned,
    activeShipId,
    cannons,
    ammo,
    crew,
    marines: Math.max(0, row.marines ?? 0),
    ownedEquipment,
    equipment,
    activeQuest,
    completedQuests,
    guildId: row.guild_id ?? null,
    guildTag: row.guild_tag ?? null,
    guildName: row.guild_name ?? null,
    guildPerkLevel: Math.max(0, Math.min(3, Number(row.guild_perk_level ?? 0))),
    unreadMessages: Math.max(0, Number(row.unread_messages ?? 0)),
    salvageKeys: Math.max(0, Number(row.salvage_keys ?? 0)),
    lockboxesOpened: Math.max(0, Number(row.lockboxes_opened ?? 0)),
    bossesSunk: Math.max(0, Number(row.bosses_sunk ?? 0)),
    visitedMaps: [...visitedSet],
    claimedAchievements,
    actionItems,
    boardingGear,
    castles,
    ownedGems,
    equippedGems,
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
  private readonly auctionRoundMs: number;
  private closed = false;

  constructor(
    dbPath = process.env.SEEBATAILLON_DB_PATH ?? "data/seebataillon.sqlite",
    options: { auctionRoundMs?: number } = {},
  ) {
    this.auctionRoundMs = options.auctionRoundMs ?? AUCTION.roundDurationMs;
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

      CREATE TABLE IF NOT EXISTS guilds (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL UNIQUE COLLATE NOCASE,
        tag TEXT NOT NULL UNIQUE COLLATE NOCASE,
        motto TEXT NOT NULL DEFAULT '',
        leader_account_id TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS guild_members (
        account_id TEXT PRIMARY KEY,
        guild_id TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'member',
        joined_at INTEGER NOT NULL,
        FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE,
        FOREIGN KEY (guild_id) REFERENCES guilds(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS territories (
        id TEXT PRIMARY KEY,
        map_id TEXT NOT NULL,
        name TEXT NOT NULL,
        owner_guild_id TEXT,
        owner_guild_tag TEXT,
        owner_guild_name TEXT,
        captured_at INTEGER,
        FOREIGN KEY (owner_guild_id) REFERENCES guilds(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS auction_lots (
        id TEXT PRIMARY KEY,
        spec_id TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        reward_kind TEXT NOT NULL,
        item_id TEXT NOT NULL,
        quantity INTEGER NOT NULL,
        starting_bid INTEGER NOT NULL,
        current_bid INTEGER NOT NULL DEFAULT 0,
        highest_bidder_id TEXT,
        highest_bidder_name TEXT,
        ends_at INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'open'
      );

      CREATE TABLE IF NOT EXISTS logbook_entries (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL,
        category TEXT NOT NULL,
        summary TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_logbook_account_time
        ON logbook_entries (account_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS private_messages (
        id TEXT PRIMARY KEY,
        sender_account_id TEXT NOT NULL,
        sender_name TEXT NOT NULL,
        recipient_account_id TEXT NOT NULL,
        recipient_name TEXT NOT NULL,
        subject TEXT NOT NULL,
        body TEXT NOT NULL,
        read_at INTEGER,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (sender_account_id) REFERENCES accounts(id) ON DELETE CASCADE,
        FOREIGN KEY (recipient_account_id) REFERENCES accounts(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_messages_recipient_time
        ON private_messages (recipient_account_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS global_chat (
        id TEXT PRIMARY KEY,
        sender_name TEXT NOT NULL,
        guild_tag TEXT NOT NULL DEFAULT '',
        map_code TEXT NOT NULL DEFAULT 'Harbor',
        text TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_global_chat_time
        ON global_chat (created_at DESC);
    `);

    this.db
      .prepare(
        "INSERT OR IGNORE INTO territories (id, map_id, name) VALUES ('marrow_beacon', '2-1', 'Sovereign Shoal Beacon')",
      )
      .run();
    this.db
      .prepare(
        "INSERT OR IGNORE INTO territories (id, map_id, name) VALUES ('frosthelm_watch', '2-2', 'Frosthelm Watch')",
      )
      .run();

    // Safe forward migration for existing SQLite databases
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
      ["salvage_keys", "INTEGER NOT NULL DEFAULT 0"],
      ["lockboxes_opened", "INTEGER NOT NULL DEFAULT 0"],
      ["bosses_sunk", "INTEGER NOT NULL DEFAULT 0"],
      ["visited_maps_json", `TEXT NOT NULL DEFAULT '["1-1"]'`],
      ["claimed_achievements_json", "TEXT NOT NULL DEFAULT '[]'"],
      ["doubloons", "INTEGER NOT NULL DEFAULT 0"],
      ["action_items_json", "TEXT NOT NULL DEFAULT '{}'"],
      ["boarding_gear_json", "TEXT NOT NULL DEFAULT '[]'"],
      ["castles_json", "TEXT NOT NULL DEFAULT '{}'"],
      ["owned_gems_json", "TEXT NOT NULL DEFAULT '[]'"],
      ["equipped_gems_json", "TEXT NOT NULL DEFAULT '{}'"],
    ];
    for (const [col, def] of migrations) {
      if (!existing.has(col)) {
        this.db.exec(`ALTER TABLE captains ADD COLUMN ${col} ${def};`);
      }
    }

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS territory_towers (
        territory_id TEXT NOT NULL,
        slot INTEGER NOT NULL,
        tower_type TEXT NOT NULL,
        hp INTEGER NOT NULL,
        max_hp INTEGER NOT NULL,
        PRIMARY KEY (territory_id, slot),
        FOREIGN KEY (territory_id) REFERENCES territories(id) ON DELETE CASCADE
      );
    `);

    const guildCols = this.db.prepare("PRAGMA table_info(guilds)").all() as Array<{ name: string }>;
    const existingGuild = new Set(guildCols.map(c => c.name));
    if (!existingGuild.has("treasury_gold")) {
      this.db.exec("ALTER TABLE guilds ADD COLUMN treasury_gold INTEGER NOT NULL DEFAULT 0;");
    }
    if (!existingGuild.has("perk_level")) {
      this.db.exec("ALTER TABLE guilds ADD COLUMN perk_level INTEGER NOT NULL DEFAULT 0;");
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
          JSON.stringify({
            iron_six_pounder: 4,
            brass_twelve_pounder: 0,
            admiralty_eighteen_pounder: 0,
          }),
          JSON.stringify({
            chain_shot: 0,
            grapeshot: 0,
            incendiary_shot: 0,
            ap_shot: 0,
            barbed_harpoon: 0,
          }),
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
                c.gold, c.doubloons, c.xp, c.rank, c.kills, c.current_map_id,
                c.owned_ships_json, c.active_ship_id,
                c.cannons_json, c.ammo_json,
                c.crew_json, c.marines, c.owned_equipment_json, c.equipment_json,
                c.active_quest_json, c.completed_quests_json,
                c.salvage_keys, c.lockboxes_opened, c.bosses_sunk,
                c.visited_maps_json, c.claimed_achievements_json,
                c.action_items_json, c.boarding_gear_json,
                c.castles_json, c.owned_gems_json, c.equipped_gems_json,
                g.id AS guild_id, g.tag AS guild_tag, g.name AS guild_name,
                g.perk_level AS guild_perk_level,
                (SELECT COUNT(*) FROM private_messages pm
                 WHERE pm.recipient_account_id = a.id AND pm.read_at IS NULL) AS unread_messages
         FROM accounts a
         JOIN captains c ON c.account_id = a.id
         LEFT JOIN guild_members gm ON gm.account_id = a.id
         LEFT JOIN guilds g ON g.id = gm.guild_id
         WHERE a.id = ?`,
      )
      .get(accountId) as CaptainRow | undefined;
    return row ? rowToProfile(row) : null;
  }

  saveVoyageProgress(accountId: string, snapshot: VoyageSnapshot): void {
    if (this.closed) return;
    const nextRank = rankForXp(snapshot.xp, snapshot.rank);
    const currentRow = this.db
      .prepare(
        "SELECT doubloons, salvage_keys, lockboxes_opened, bosses_sunk, visited_maps_json, ammo_json, action_items_json FROM captains WHERE account_id = ?",
      )
      .get(accountId) as
      | {
          doubloons: number;
          salvage_keys: number;
          lockboxes_opened: number;
          bosses_sunk: number;
          visited_maps_json: string;
          ammo_json: string;
          action_items_json: string;
        }
      | undefined;
    if (!currentRow) return;
    const prevAmmo = parseJson<Partial<Record<LimitedAmmoId, number>>>(
      currentRow.ammo_json,
      emptyLimitedAmmo(),
    );
    const nextAmmoObj = emptyLimitedAmmo();
    for (const aid of LIMITED_AMMO_IDS) {
      const val = snapshot.ammo[aid] !== undefined ? snapshot.ammo[aid] : prevAmmo[aid];
      nextAmmoObj[aid] = Math.max(0, Math.round(Number(val ?? 0)));
    }
    const ammoJson = JSON.stringify(nextAmmoObj);

    const prevAction = parseJson<Partial<Record<ActionItemId, number>>>(
      currentRow.action_items_json,
      emptyActionItems(),
    );
    const nextActionObj = emptyActionItems();
    for (const iid of ACTION_ITEM_IDS) {
      const val =
        snapshot.actionItems && snapshot.actionItems[iid] !== undefined
          ? snapshot.actionItems[iid]
          : prevAction[iid];
      nextActionObj[iid] = Math.max(0, Math.round(Number(val ?? 0)));
    }
    const actionItemsJson = JSON.stringify(nextActionObj);

    const nextDoubloons =
      snapshot.doubloons !== undefined
        ? Math.max(0, Math.round(snapshot.doubloons))
        : currentRow.doubloons;
    const visited = new Set<MapId>(
      parseJson<string[]>(currentRow.visited_maps_json, ["1-1"]).filter(isValidMapId),
    );
    if (snapshot.currentMapId && isValidMapId(snapshot.currentMapId)) {
      visited.add(snapshot.currentMapId);
    }
    const nextKeys =
      snapshot.salvageKeys !== undefined
        ? Math.max(0, Math.round(snapshot.salvageKeys))
        : currentRow.salvage_keys;
    const nextLockboxes =
      snapshot.lockboxesOpened !== undefined
        ? Math.max(0, Math.round(snapshot.lockboxesOpened))
        : currentRow.lockboxes_opened;
    const nextBosses =
      snapshot.bossesSunk !== undefined
        ? Math.max(0, Math.round(snapshot.bossesSunk))
        : currentRow.bosses_sunk;

    if (snapshot.currentMapId && isValidMapId(snapshot.currentMapId)) {
      this.db
        .prepare(
          `UPDATE captains
           SET gold = ?, doubloons = ?, xp = ?, rank = ?, kills = ?, current_map_id = ?,
               ammo_json = ?, action_items_json = ?,
               salvage_keys = ?, lockboxes_opened = ?, bosses_sunk = ?, visited_maps_json = ?,
               active_quest_json = ?
           WHERE account_id = ?`,
        )
        .run(
          Math.max(0, Math.round(snapshot.gold)),
          nextDoubloons,
          Math.max(0, Math.round(snapshot.xp)),
          Math.max(1, nextRank),
          Math.max(0, Math.round(snapshot.kills)),
          snapshot.currentMapId,
          ammoJson,
          actionItemsJson,
          nextKeys,
          nextLockboxes,
          nextBosses,
          JSON.stringify([...visited]),
          snapshot.activeQuest ? JSON.stringify(snapshot.activeQuest) : null,
          accountId,
        );
      return;
    }
    this.db
      .prepare(
        `UPDATE captains
         SET gold = ?, doubloons = ?, xp = ?, rank = ?, kills = ?,
             ammo_json = ?, action_items_json = ?,
             salvage_keys = ?, lockboxes_opened = ?, bosses_sunk = ?, visited_maps_json = ?,
             active_quest_json = ?
         WHERE account_id = ?`,
      )
      .run(
        Math.max(0, Math.round(snapshot.gold)),
        nextDoubloons,
        Math.max(0, Math.round(snapshot.xp)),
        Math.max(1, nextRank),
        Math.max(0, Math.round(snapshot.kills)),
        ammoJson,
        actionItemsJson,
        nextKeys,
        nextLockboxes,
        nextBosses,
        JSON.stringify([...visited]),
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
      this.insertLogbookRow(accountId, "harbor", `Commissioned ${spec.name} for ${spec.price}g.`);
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
      const maxSlots = computeShipStats(profile).cannonSlots;
      const totalCannons = CANNON_IDS.reduce((sum, id) => sum + (profile.cannons[id] ?? 0), 0);
      const nextCannons: Record<CannonId, number> = { ...profile.cannons };
      if (totalCannons >= maxSlots) {
        const replaceOrder: CannonId[] = ["iron_six_pounder", "rapid_culverin", "brass_twelve_pounder"];
        let weakerId = replaceOrder.find(
          id =>
            CANNON_CATALOG[id].damagePerCannon < spec.damagePerCannon &&
            (nextCannons[id] ?? 0) > 0,
        );
        if (!weakerId && spec.specialty && (nextCannons.iron_six_pounder ?? 0) > 0) {
          weakerId = "iron_six_pounder";
        }
        if (!weakerId) {
          throw new StoreError(
            400,
            "SLOTS_FULL",
            `Your ${hull.name} has all ${maxSlots} cannon slots filled.`,
          );
        }
        nextCannons[weakerId] = Math.max(0, (nextCannons[weakerId] ?? 0) - 1);
      }
      nextCannons[spec.id] = (nextCannons[spec.id] ?? 0) + 1;
      if (spec.doubloonPrice && spec.doubloonPrice > 0) {
        if (profile.doubloons < spec.doubloonPrice) {
          throw new StoreError(
            400,
            "INSUFFICIENT_DOUBLOONS",
            `Not enough Doubloons for a ${spec.name} (${spec.doubloonPrice} Db).`,
          );
        }
        this.db
          .prepare("UPDATE captains SET doubloons = ?, cannons_json = ? WHERE account_id = ?")
          .run(profile.doubloons - spec.doubloonPrice, JSON.stringify(nextCannons), accountId);
      } else {
        if (profile.gold < spec.price) {
          throw new StoreError(400, "INSUFFICIENT_GOLD", `Not enough Gold for a ${spec.name}.`);
        }
        this.db
          .prepare("UPDATE captains SET gold = ?, cannons_json = ? WHERE account_id = ?")
          .run(profile.gold - spec.price, JSON.stringify(nextCannons), accountId);
      }
      this.db.exec("COMMIT");
      return this.getProfile(accountId)!;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  buyAmmo(accountId: string, ammoType: unknown): CaptainProfile {
    if (typeof ammoType !== "string" || !(LIMITED_AMMO_IDS as readonly string[]).includes(ammoType)) {
      throw new StoreError(400, "INVALID_AMMO", "Only limited special ammunition can be bought.");
    }
    const id = ammoType as LimitedAmmoId;
    const spec = AMMO_CATALOG[id];
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const profile = this.getProfile(accountId);
      if (!profile) throw new StoreError(404, "NOT_FOUND", "Captain profile not found.");
      const nextAmmo: Record<LimitedAmmoId, number> = {
        ...profile.ammo,
        [id]: (profile.ammo[id] ?? 0) + spec.bundleSize,
      };
      if (spec.doubloonPrice && spec.doubloonPrice > 0) {
        if (profile.doubloons < spec.doubloonPrice) {
          throw new StoreError(
            400,
            "INSUFFICIENT_DOUBLOONS",
            `Not enough Doubloons for ${spec.name} (${spec.doubloonPrice} Db).`,
          );
        }
        this.db
          .prepare("UPDATE captains SET doubloons = ?, ammo_json = ? WHERE account_id = ?")
          .run(profile.doubloons - spec.doubloonPrice, JSON.stringify(nextAmmo), accountId);
      } else {
        if (profile.gold < spec.price) {
          throw new StoreError(400, "INSUFFICIENT_GOLD", `Not enough Gold for ${spec.name}.`);
        }
        this.db
          .prepare("UPDATE captains SET gold = ?, ammo_json = ? WHERE account_id = ?")
          .run(profile.gold - spec.price, JSON.stringify(nextAmmo), accountId);
      }
      this.db.exec("COMMIT");
      return this.getProfile(accountId)!;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  buyActionItem(accountId: string, itemId: unknown): CaptainProfile {
    if (typeof itemId !== "string" || !(itemId in ACTION_ITEM_CATALOG)) {
      throw new StoreError(400, "INVALID_ITEM", "Unknown action item.");
    }
    const id = itemId as ActionItemId;
    const spec = ACTION_ITEM_CATALOG[id];
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const profile = this.getProfile(accountId);
      if (!profile) throw new StoreError(404, "NOT_FOUND", "Captain profile not found.");
      const nextItems = {
        ...profile.actionItems,
        [id]: (profile.actionItems[id] ?? 0) + spec.bundleSize,
      };
      if (spec.doubloonPrice && spec.doubloonPrice > 0) {
        if (profile.doubloons < spec.doubloonPrice) {
          throw new StoreError(
            400,
            "INSUFFICIENT_DOUBLOONS",
            `Not enough Doubloons for ${spec.name} (${spec.doubloonPrice} Db).`,
          );
        }
        this.db
          .prepare("UPDATE captains SET doubloons = ?, action_items_json = ? WHERE account_id = ?")
          .run(profile.doubloons - spec.doubloonPrice, JSON.stringify(nextItems), accountId);
      } else {
        const discount = profile.guildId && this.doesGuildHoldTerritory(profile.guildId) ? 0.9 : 1;
        const cost = Math.max(1, Math.round(spec.price * discount));
        if (profile.gold < cost) {
          throw new StoreError(400, "INSUFFICIENT_GOLD", `Not enough Gold for ${spec.name} (${cost}g).`);
        }
        this.db
          .prepare("UPDATE captains SET gold = ?, action_items_json = ? WHERE account_id = ?")
          .run(profile.gold - cost, JSON.stringify(nextItems), accountId);
      }
      this.insertLogbookRow(
        accountId,
        "harbor",
        `Stocked ${spec.bundleSize}x ${spec.name}.`,
      );
      this.db.exec("COMMIT");
      return this.getProfile(accountId)!;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  buyBoardingGear(accountId: string, gearId: unknown): CaptainProfile {
    if (typeof gearId !== "string" || !(gearId in BOARDING_GEAR_CATALOG)) {
      throw new StoreError(400, "INVALID_GEAR", "Unknown boarding gear.");
    }
    const id = gearId as BoardingGearId;
    const spec = BOARDING_GEAR_CATALOG[id];
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const profile = this.getProfile(accountId);
      if (!profile) throw new StoreError(404, "NOT_FOUND", "Captain profile not found.");
      if (profile.boardingGear.includes(id)) {
        throw new StoreError(409, "ALREADY_OWNED", `You already own ${spec.name}.`);
      }
      if (profile.gold < spec.price) {
        throw new StoreError(400, "INSUFFICIENT_GOLD", `Not enough Gold for ${spec.name}.`);
      }
      const nextGear = [...profile.boardingGear, id];
      this.db
        .prepare("UPDATE captains SET gold = ?, boarding_gear_json = ? WHERE account_id = ?")
        .run(profile.gold - spec.price, JSON.stringify(nextGear), accountId);
      this.insertLogbookRow(accountId, "harbor", `Outfitted crew with ${spec.name} (${spec.price}g).`);
      this.db.exec("COMMIT");
      return this.getProfile(accountId)!;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  upgradeCastle(accountId: string, section: unknown, moduleId: unknown): CaptainProfile {
    const parsed = validateCastleUpgrade({ section, moduleId });
    if (!parsed) {
      throw new StoreError(400, "INVALID_CASTLE", "Invalid castle section or module.");
    }
    const mod = CASTLE_CATALOG[parsed.moduleId];
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const profile = this.getProfile(accountId);
      if (!profile) throw new StoreError(404, "NOT_FOUND", "Captain profile not found.");
      const existing = profile.castles[parsed.section];
      const nextLevel =
        existing && existing.moduleId === parsed.moduleId ? existing.level + 1 : 1;
      if (nextLevel > mod.maxLevel) {
        throw new StoreError(400, "MAX_LEVEL", `${mod.name} is already at maximum level ${mod.maxLevel}.`);
      }
      const rawCost = castleUpgradeCost(parsed.section, nextLevel);
      const nextCastles: EquippedCastles = {
        ...profile.castles,
        [parsed.section]: { moduleId: parsed.moduleId, level: nextLevel },
      };
      if (rawCost.doubloons > 0) {
        if (profile.doubloons < rawCost.doubloons) {
          throw new StoreError(
            400,
            "INSUFFICIENT_DOUBLOONS",
            `Need ${rawCost.doubloons} Db to upgrade ${mod.name} to Lv.${nextLevel}.`,
          );
        }
        this.db
          .prepare("UPDATE captains SET doubloons = ?, castles_json = ? WHERE account_id = ?")
          .run(profile.doubloons - rawCost.doubloons, JSON.stringify(nextCastles), accountId);
      } else {
        const discount = profile.guildId && this.doesGuildHoldTerritory(profile.guildId) ? 0.9 : 1;
        const goldCost = Math.max(1, Math.round(rawCost.gold * discount));
        if (profile.gold < goldCost) {
          throw new StoreError(
            400,
            "INSUFFICIENT_GOLD",
            `Need ${goldCost}g to build ${mod.name} Lv.${nextLevel}.`,
          );
        }
        this.db
          .prepare("UPDATE captains SET gold = ?, castles_json = ? WHERE account_id = ?")
          .run(profile.gold - goldCost, JSON.stringify(nextCastles), accountId);
      }
      this.insertLogbookRow(
        accountId,
        "harbor",
        `Upgraded ${CASTLE_SECTIONS[parsed.section].name}: ${mod.name} Lv.${nextLevel}.`,
      );
      this.db.exec("COMMIT");
      return this.getProfile(accountId)!;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  buyGem(accountId: string, gemId: unknown): CaptainProfile {
    if (typeof gemId !== "string" || !(gemId in GEM_CATALOG)) {
      throw new StoreError(400, "INVALID_GEM", "Unknown ship gem.");
    }
    const id = gemId as GemId;
    const spec = GEM_CATALOG[id];
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const profile = this.getProfile(accountId);
      if (!profile) throw new StoreError(404, "NOT_FOUND", "Captain profile not found.");
      if (profile.ownedGems.includes(id)) {
        throw new StoreError(409, "ALREADY_OWNED", `You already own ${spec.name}.`);
      }
      const nextOwned = [...profile.ownedGems, id];
      const nextEquipped: EquippedGems = { ...profile.equippedGems };
      const equippedStats = new Set(
        Object.values(nextEquipped)
          .filter((g): g is GemId => Boolean(g && g in GEM_CATALOG))
          .map(g => GEM_CATALOG[g].statType),
      );
      if (!equippedStats.has(spec.statType)) {
        const candidates: GemSlotId[] =
          spec.category === "offense"
            ? ["offense_1", "offense_2"]
            : spec.category === "defense"
              ? ["defense_1", "defense_2"]
              : ["special"];
        const openSlot = candidates.find(s => !nextEquipped[s]);
        if (openSlot) nextEquipped[openSlot] = id;
      }

      if (spec.doubloonPrice && spec.doubloonPrice > 0) {
        if (profile.doubloons < spec.doubloonPrice) {
          throw new StoreError(
            400,
            "INSUFFICIENT_DOUBLOONS",
            `Need ${spec.doubloonPrice} Db for ${spec.name}.`,
          );
        }
        this.db
          .prepare(
            "UPDATE captains SET doubloons = ?, owned_gems_json = ?, equipped_gems_json = ? WHERE account_id = ?",
          )
          .run(
            profile.doubloons - spec.doubloonPrice,
            JSON.stringify(nextOwned),
            JSON.stringify(nextEquipped),
            accountId,
          );
      } else {
        if (profile.gold < spec.price) {
          throw new StoreError(400, "INSUFFICIENT_GOLD", `Need ${spec.price}g for ${spec.name}.`);
        }
        this.db
          .prepare(
            "UPDATE captains SET gold = ?, owned_gems_json = ?, equipped_gems_json = ? WHERE account_id = ?",
          )
          .run(
            profile.gold - spec.price,
            JSON.stringify(nextOwned),
            JSON.stringify(nextEquipped),
            accountId,
          );
      }
      this.insertLogbookRow(accountId, "harbor", `Cut and vaulted gem: ${spec.name}.`);
      this.db.exec("COMMIT");
      return this.getProfile(accountId)!;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  equipGem(accountId: string, slot: unknown, gemId: unknown): CaptainProfile {
    const parsed = validateGemEquip({ slot, gemId });
    if (!parsed) {
      throw new StoreError(400, "INVALID_GEM_SLOT", "Invalid gem slot or mismatched gem category.");
    }
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const profile = this.getProfile(accountId);
      if (!profile) throw new StoreError(404, "NOT_FOUND", "Captain profile not found.");
      const nextEquipped: EquippedGems = { ...profile.equippedGems };
      if (parsed.gemId === null) {
        delete nextEquipped[parsed.slot];
      } else {
        if (!profile.ownedGems.includes(parsed.gemId)) {
          throw new StoreError(403, "NOT_OWNED", "Buy this gem before slotting it.");
        }
        const statType = GEM_CATALOG[parsed.gemId].statType;
        for (const [otherSlot, otherGem] of Object.entries(nextEquipped) as Array<
          [GemSlotId, GemId | undefined]
        >) {
          if (otherSlot === parsed.slot || !otherGem) continue;
          if (otherGem === parsed.gemId) {
            throw new StoreError(409, "DUPLICATE_GEM", "That gem is already fitted in another slot.");
          }
          if (GEM_CATALOG[otherGem]?.statType === statType) {
            throw new StoreError(
              409,
              "DUPLICATE_STAT",
              `Cannot equip two gems sharing the same stat (${statType}).`,
            );
          }
        }
        nextEquipped[parsed.slot] = parsed.gemId;
      }
      this.db
        .prepare("UPDATE captains SET equipped_gems_json = ? WHERE account_id = ?")
        .run(JSON.stringify(nextEquipped), accountId);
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
      const ownedEquipment = [...profile.ownedEquipment, spec.id];
      const equipment: EquippedGear = { ...profile.equipment, [spec.slot]: spec.id };
      if (spec.doubloonPrice && spec.doubloonPrice > 0) {
        if (profile.doubloons < spec.doubloonPrice) {
          throw new StoreError(
            400,
            "INSUFFICIENT_DOUBLOONS",
            `Not enough Doubloons for ${spec.name} (${spec.doubloonPrice} Db).`,
          );
        }
        this.db
          .prepare(
            "UPDATE captains SET doubloons = ?, owned_equipment_json = ?, equipment_json = ? WHERE account_id = ?",
          )
          .run(
            profile.doubloons - spec.doubloonPrice,
            JSON.stringify(ownedEquipment),
            JSON.stringify(equipment),
            accountId,
          );
        this.insertLogbookRow(
          accountId,
          "harbor",
          `Acquired ${spec.name} for ${spec.doubloonPrice} Doubloons.`,
        );
      } else {
        if (profile.gold < spec.price) {
          throw new StoreError(400, "INSUFFICIENT_GOLD", `Not enough Gold for ${spec.name}.`);
        }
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
        this.insertLogbookRow(accountId, "harbor", `Acquired ${spec.name} for ${spec.price}g.`);
      }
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
      this.insertLogbookRow(
        accountId,
        "harbor",
        `Completed contract "${spec.name}" (+${spec.rewardGold}g, +${spec.rewardXp} XP).`,
      );
      this.db.exec("COMMIT");
      return this.getProfile(accountId)!;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  private insertLogbookRow(accountId: string, category: LogbookCategory, summary: string) {
    this.db
      .prepare(
        "INSERT INTO logbook_entries (id, account_id, category, summary, created_at) VALUES (?, ?, ?, ?, ?)",
      )
      .run(randomUUID(), accountId, category, summary.slice(0, 240), Date.now());
    this.db
      .prepare(
        `DELETE FROM logbook_entries
         WHERE account_id = ?
           AND id NOT IN (
             SELECT id FROM logbook_entries
             WHERE account_id = ?
             ORDER BY created_at DESC, rowid DESC
             LIMIT 100
           )`,
      )
      .run(accountId, accountId);
  }

  appendLogbook(accountId: string, category: LogbookCategory, summary: string): void {
    if (this.closed) return;
    this.insertLogbookRow(accountId, category, summary);
  }

  appendLogbookBatch(
    entries: ReadonlyArray<{ accountId: string; category: LogbookCategory; summary: string }>,
  ): void {
    if (this.closed || entries.length === 0) return;
    this.db.exec("BEGIN IMMEDIATE");
    try {
      for (const entry of entries) {
        this.insertLogbookRow(entry.accountId, entry.category, entry.summary);
      }
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  getLogbook(accountId: string, limit = SOCIAL.logbookLimit): LogbookEntry[] {
    const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
    const rows = this.db
      .prepare(
        `SELECT id, category, summary, created_at
         FROM logbook_entries
         WHERE account_id = ?
         ORDER BY created_at DESC, rowid DESC
         LIMIT ?`,
      )
      .all(accountId, safeLimit) as Array<{
      id: string;
      category: LogbookCategory;
      summary: string;
      created_at: number;
    }>;
    return rows.map(r => ({
      id: r.id,
      category: r.category,
      summary: r.summary,
      createdAt: r.created_at,
    }));
  }

  sendPrivateMessage(senderAccountId: string, rawPayload: unknown): PrivateMessage {
    const parsed = validatePrivateMessage(rawPayload);
    if (!parsed) {
      throw new StoreError(
        400,
        "INVALID_MESSAGE",
        "Provide a recipient, subject (1–60 chars), and message body (1–500 chars).",
      );
    }
    const sender = this.getProfile(senderAccountId);
    if (!sender) throw new StoreError(404, "NOT_FOUND", "Sender account not found.");

    const recipient = this.db
      .prepare(
        `SELECT id, captain_name FROM accounts
         WHERE username = ? COLLATE NOCASE OR captain_name = ? COLLATE NOCASE
         LIMIT 1`,
      )
      .get(parsed.recipient, parsed.recipient) as { id: string; captain_name: string } | undefined;
    if (!recipient) {
      throw new StoreError(404, "RECIPIENT_NOT_FOUND", `No captain found matching "${parsed.recipient}".`);
    }
    if (recipient.id === senderAccountId) {
      throw new StoreError(400, "SELF_MESSAGE", "You cannot send Harbor Mail to yourself.");
    }

    const id = randomUUID();
    const createdAt = Date.now();
    this.db
      .prepare(
        `INSERT INTO private_messages (
          id, sender_account_id, sender_name, recipient_account_id, recipient_name,
          subject, body, read_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
      )
      .run(
        id,
        sender.accountId,
        sender.captainName,
        recipient.id,
        recipient.captain_name,
        parsed.subject,
        parsed.body,
        createdAt,
      );

    return {
      id,
      senderAccountId: sender.accountId,
      senderName: sender.captainName,
      recipientAccountId: recipient.id,
      recipientName: recipient.captain_name,
      subject: parsed.subject,
      body: parsed.body,
      readAt: null,
      createdAt,
    };
  }

  getMessages(accountId: string): {
    inbox: PrivateMessage[];
    outbox: PrivateMessage[];
    unreadCount: number;
  } {
    type MsgRow = {
      id: string;
      sender_account_id: string;
      sender_name: string;
      recipient_account_id: string;
      recipient_name: string;
      subject: string;
      body: string;
      read_at: number | null;
      created_at: number;
    };
    const mapRow = (r: MsgRow): PrivateMessage => ({
      id: r.id,
      senderAccountId: r.sender_account_id,
      senderName: r.sender_name,
      recipientAccountId: r.recipient_account_id,
      recipientName: r.recipient_name,
      subject: r.subject,
      body: r.body,
      readAt: r.read_at,
      createdAt: r.created_at,
    });
    const inboxRows = this.db
      .prepare(
        `SELECT * FROM private_messages
         WHERE recipient_account_id = ?
         ORDER BY created_at DESC, rowid DESC
         LIMIT 50`,
      )
      .all(accountId) as MsgRow[];
    const outboxRows = this.db
      .prepare(
        `SELECT * FROM private_messages
         WHERE sender_account_id = ?
         ORDER BY created_at DESC, rowid DESC
         LIMIT 50`,
      )
      .all(accountId) as MsgRow[];
    const inbox = inboxRows.map(mapRow);
    const outbox = outboxRows.map(mapRow);
    const unreadCount = inbox.filter(m => m.readAt === null).length;
    return { inbox, outbox, unreadCount };
  }

  markMessageRead(accountId: string, messageId: unknown): PrivateMessage {
    if (typeof messageId !== "string" || messageId.length < 4) {
      throw new StoreError(400, "INVALID_MESSAGE_ID", "Invalid message identifier.");
    }
    const existing = this.db
      .prepare("SELECT * FROM private_messages WHERE id = ?")
      .get(messageId) as
      | {
          id: string;
          sender_account_id: string;
          sender_name: string;
          recipient_account_id: string;
          recipient_name: string;
          subject: string;
          body: string;
          read_at: number | null;
          created_at: number;
        }
      | undefined;
    if (!existing) throw new StoreError(404, "NOT_FOUND", "Message not found.");
    if (existing.recipient_account_id !== accountId) {
      throw new StoreError(403, "FORBIDDEN", "Only the recipient can mark this message read.");
    }
    const readAt = existing.read_at ?? Date.now();
    if (existing.read_at === null) {
      this.db.prepare("UPDATE private_messages SET read_at = ? WHERE id = ?").run(readAt, messageId);
    }
    return {
      id: existing.id,
      senderAccountId: existing.sender_account_id,
      senderName: existing.sender_name,
      recipientAccountId: existing.recipient_account_id,
      recipientName: existing.recipient_name,
      subject: existing.subject,
      body: existing.body,
      readAt,
      createdAt: existing.created_at,
    };
  }

  createGuild(
    accountId: string,
    rawPayload: unknown,
  ): { profile: CaptainProfile; guild: GuildInfo } {
    const parsed = validateGuildCreate(rawPayload);
    if (!parsed) {
      throw new StoreError(
        400,
        "INVALID_GUILD",
        "Use a Battalion name (3–24 letters/numbers) and a 2–4 character tag.",
      );
    }
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const profile = this.getProfile(accountId);
      if (!profile) throw new StoreError(404, "NOT_FOUND", "Captain profile not found.");
      if (profile.guildId) {
        throw new StoreError(409, "ALREADY_IN_GUILD", "Leave your current Battalion first.");
      }
      if (profile.gold < SOCIAL.guildFoundCost) {
        throw new StoreError(
          400,
          "INSUFFICIENT_GOLD",
          `Founding a Battalion requires ${SOCIAL.guildFoundCost}g.`,
        );
      }
      const dup = this.db
        .prepare("SELECT id FROM guilds WHERE name = ? COLLATE NOCASE OR tag = ? COLLATE NOCASE")
        .get(parsed.name, parsed.tag) as { id: string } | undefined;
      if (dup) {
        throw new StoreError(409, "GUILD_EXISTS", "That Battalion name or tag is already taken.");
      }

      const guildId = randomUUID();
      const now = Date.now();
      this.db
        .prepare("UPDATE captains SET gold = ? WHERE account_id = ?")
        .run(profile.gold - SOCIAL.guildFoundCost, accountId);
      this.db
        .prepare(
          "INSERT INTO guilds (id, name, tag, motto, leader_account_id, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        )
        .run(guildId, parsed.name, parsed.tag, parsed.motto, accountId, now);
      this.db
        .prepare(
          "INSERT INTO guild_members (account_id, guild_id, role, joined_at) VALUES (?, ?, 'leader', ?)",
        )
        .run(accountId, guildId, now);
      this.insertLogbookRow(
        accountId,
        "guild",
        `Founded Battalion [${parsed.tag}] ${parsed.name} (${SOCIAL.guildFoundCost}g).`,
      );
      this.db.exec("COMMIT");
      return {
        profile: this.getProfile(accountId)!,
        guild: this.getGuildById(guildId)!,
      };
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  listGuilds(): GuildListItem[] {
    const rows = this.db
      .prepare(
        `SELECT g.id, g.name, g.tag, g.motto, g.treasury_gold, g.perk_level,
                COUNT(DISTINCT gm.account_id) AS member_count,
                COUNT(DISTINCT t.id) AS territories_held
         FROM guilds g
         LEFT JOIN guild_members gm ON gm.guild_id = g.id
         LEFT JOIN territories t ON t.owner_guild_id = g.id
         GROUP BY g.id
         ORDER BY territories_held DESC, member_count DESC, g.name ASC`,
      )
      .all() as Array<{
      id: string;
      name: string;
      tag: string;
      motto: string;
      treasury_gold: number;
      perk_level: number;
      member_count: number;
      territories_held: number;
    }>;
    return rows.map(r => ({
      id: r.id,
      name: r.name,
      tag: r.tag,
      motto: r.motto,
      treasuryGold: Math.max(0, Number(r.treasury_gold ?? 0)),
      perkLevel: Math.max(0, Math.min(3, Number(r.perk_level ?? 0))),
      memberCount: Number(r.member_count),
      territoriesHeld: Number(r.territories_held),
    }));
  }

  getGuildById(guildId: string): GuildInfo | null {
    const row = this.db
      .prepare(
        `SELECT g.id, g.name, g.tag, g.motto, g.leader_account_id, g.treasury_gold, g.perk_level,
                (SELECT COUNT(*) FROM territories t WHERE t.owner_guild_id = g.id) AS territories_held
         FROM guilds g
         WHERE g.id = ?`,
      )
      .get(guildId) as
      | {
          id: string;
          name: string;
          tag: string;
          motto: string;
          leader_account_id: string;
          treasury_gold: number;
          perk_level: number;
          territories_held: number;
        }
      | undefined;
    if (!row) return null;
    const memberRows = this.db
      .prepare(
        `SELECT a.id AS account_id, a.captain_name, gm.role, c.rank, c.kills, c.xp
         FROM guild_members gm
         JOIN accounts a ON a.id = gm.account_id
         JOIN captains c ON c.account_id = gm.account_id
         WHERE gm.guild_id = ?
         ORDER BY CASE gm.role WHEN 'leader' THEN 0 ELSE 1 END, c.xp DESC, a.captain_name ASC`,
      )
      .all(guildId) as Array<{
      account_id: string;
      captain_name: string;
      role: "leader" | "member";
      rank: number;
      kills: number;
      xp: number;
    }>;
    const members: GuildMemberSummary[] = memberRows.map(m => ({
      accountId: m.account_id,
      captainName: m.captain_name,
      role: m.role,
      rank: m.rank,
      kills: m.kills,
      xp: m.xp,
    }));
    return {
      id: row.id,
      name: row.name,
      tag: row.tag,
      motto: row.motto,
      leaderAccountId: row.leader_account_id,
      treasuryGold: Math.max(0, Number(row.treasury_gold ?? 0)),
      perkLevel: Math.max(0, Math.min(3, Number(row.perk_level ?? 0))),
      memberCount: members.length,
      territoriesHeld: Number(row.territories_held),
      members,
    };
  }

  donateToGuild(
    accountId: string,
    rawPayload: unknown,
  ): { profile: CaptainProfile; guild: GuildInfo } {
    const parsed = validateGuildDonate(rawPayload);
    if (!parsed) {
      throw new StoreError(
        400,
        "INVALID_DONATION",
        "Donate an integer amount between 25g and 1000g.",
      );
    }
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const profile = this.getProfile(accountId);
      if (!profile) throw new StoreError(404, "NOT_FOUND", "Captain profile not found.");
      if (!profile.guildId) {
        throw new StoreError(400, "NOT_IN_GUILD", "Join or found a Battalion first.");
      }
      if (profile.gold < parsed.amount) {
        throw new StoreError(
          400,
          "INSUFFICIENT_GOLD",
          `Not enough Gold to donate ${parsed.amount}g.`,
        );
      }
      this.db
        .prepare("UPDATE captains SET gold = ? WHERE account_id = ?")
        .run(profile.gold - parsed.amount, accountId);
      this.db
        .prepare("UPDATE guilds SET treasury_gold = treasury_gold + ? WHERE id = ?")
        .run(parsed.amount, profile.guildId);
      this.insertLogbookRow(
        accountId,
        "guild",
        `Donated ${parsed.amount}g to Battalion [${profile.guildTag}] treasury.`,
      );
      this.db.exec("COMMIT");
      return {
        profile: this.getProfile(accountId)!,
        guild: this.getGuildById(profile.guildId)!,
      };
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  upgradeGuildDoctrine(accountId: string): { profile: CaptainProfile; guild: GuildInfo } {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const profile = this.getProfile(accountId);
      if (!profile) throw new StoreError(404, "NOT_FOUND", "Captain profile not found.");
      if (!profile.guildId) {
        throw new StoreError(400, "NOT_IN_GUILD", "You are not in a Battalion.");
      }
      const guild = this.getGuildById(profile.guildId);
      if (!guild) throw new StoreError(404, "NOT_FOUND", "Battalion not found.");
      if (guild.leaderAccountId !== accountId) {
        throw new StoreError(
          403,
          "LEADER_ONLY",
          "Only the Battalion Commander can upgrade Fleet Doctrine.",
        );
      }
      const nextTier = GUILD_DOCTRINE_TIERS.find(t => t.level === guild.perkLevel + 1);
      if (!nextTier) {
        throw new StoreError(400, "MAX_TIER", "Fleet Doctrine is already at maximum level.");
      }
      if (guild.treasuryGold < nextTier.cost) {
        throw new StoreError(
          400,
          "INSUFFICIENT_TREASURY",
          `Battalion treasury needs ${nextTier.cost}g for ${nextTier.label}.`,
        );
      }
      this.db
        .prepare(
          "UPDATE guilds SET treasury_gold = treasury_gold - ?, perk_level = ? WHERE id = ?",
        )
        .run(nextTier.cost, nextTier.level, guild.id);
      this.insertLogbookRow(
        accountId,
        "guild",
        `Upgraded [${guild.tag}] to ${nextTier.label} (${nextTier.bonusText}).`,
      );
      this.db.exec("COMMIT");
      return {
        profile: this.getProfile(accountId)!,
        guild: this.getGuildById(guild.id)!,
      };
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  joinGuild(
    accountId: string,
    guildId: unknown,
  ): { profile: CaptainProfile; guild: GuildInfo } {
    if (typeof guildId !== "string" || guildId.length < 4) {
      throw new StoreError(400, "INVALID_GUILD", "Unknown Battalion identifier.");
    }
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const profile = this.getProfile(accountId);
      if (!profile) throw new StoreError(404, "NOT_FOUND", "Captain profile not found.");
      if (profile.guildId) {
        throw new StoreError(409, "ALREADY_IN_GUILD", "Leave your current Battalion first.");
      }
      const guild = this.getGuildById(guildId);
      if (!guild) throw new StoreError(404, "NOT_FOUND", "Battalion not found.");
      if (guild.memberCount >= SOCIAL.guildMaxMembers) {
        throw new StoreError(
          400,
          "GUILD_FULL",
          `${guild.name} already holds ${SOCIAL.guildMaxMembers} captains.`,
        );
      }
      this.db
        .prepare(
          "INSERT INTO guild_members (account_id, guild_id, role, joined_at) VALUES (?, ?, 'member', ?)",
        )
        .run(accountId, guild.id, Date.now());
      this.insertLogbookRow(accountId, "guild", `Joined Battalion [${guild.tag}] ${guild.name}.`);
      this.db.exec("COMMIT");
      return {
        profile: this.getProfile(accountId)!,
        guild: this.getGuildById(guild.id)!,
      };
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  leaveGuild(accountId: string): CaptainProfile {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const member = this.db
        .prepare(
          `SELECT gm.guild_id, gm.role, g.tag, g.name
           FROM guild_members gm
           JOIN guilds g ON g.id = gm.guild_id
           WHERE gm.account_id = ?`,
        )
        .get(accountId) as
        | { guild_id: string; role: string; tag: string; name: string }
        | undefined;
      if (!member) {
        throw new StoreError(400, "NOT_IN_GUILD", "You are not a member of any Battalion.");
      }
      this.db.prepare("DELETE FROM guild_members WHERE account_id = ?").run(accountId);
      const remaining = this.db
        .prepare(
          `SELECT account_id FROM guild_members
           WHERE guild_id = ?
           ORDER BY joined_at ASC, rowid ASC`,
        )
        .all(member.guild_id) as Array<{ account_id: string }>;
      if (remaining.length === 0) {
        this.db
          .prepare(
            "UPDATE territories SET owner_guild_id = NULL, owner_guild_tag = NULL, owner_guild_name = NULL, captured_at = NULL WHERE owner_guild_id = ?",
          )
          .run(member.guild_id);
        this.db.prepare("DELETE FROM guilds WHERE id = ?").run(member.guild_id);
      } else if (member.role === "leader") {
        const nextLeaderId = remaining[0].account_id;
        this.db
          .prepare("UPDATE guild_members SET role = 'leader' WHERE account_id = ?")
          .run(nextLeaderId);
        this.db
          .prepare("UPDATE guilds SET leader_account_id = ? WHERE id = ?")
          .run(nextLeaderId, member.guild_id);
      }
      this.insertLogbookRow(accountId, "guild", `Left Battalion [${member.tag}] ${member.name}.`);
      this.db.exec("COMMIT");
      return this.getProfile(accountId)!;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  getTerritoryTowers(territoryId: string): TerritoryTowerInfo[] {
    const rows = this.db
      .prepare(
        "SELECT territory_id, slot, tower_type, hp, max_hp FROM territory_towers WHERE territory_id = ? ORDER BY slot ASC",
      )
      .all(territoryId) as Array<{
      territory_id: string;
      slot: number;
      tower_type: string;
      hp: number;
      max_hp: number;
    }>;
    return rows
      .filter(r => r.tower_type in ISLAND_TOWER_TYPES && r.slot >= 0 && r.slot < ISLAND_TOWER_SLOTS)
      .map(r => ({
        territoryId: r.territory_id,
        slot: r.slot,
        towerType: r.tower_type as IslandTowerType,
        hp: Math.max(0, r.hp),
        maxHp: Math.max(1, r.max_hp),
      }));
  }

  deleteTerritoryTower(territoryId: string, slot: number): void {
    if (this.closed) return;
    this.db
      .prepare("DELETE FROM territory_towers WHERE territory_id = ? AND slot = ?")
      .run(territoryId, slot);
  }

  clearTerritoryTowers(territoryId: string): void {
    if (this.closed) return;
    this.db.prepare("DELETE FROM territory_towers WHERE territory_id = ?").run(territoryId);
  }

  buildTerritoryTower(
    accountId: string,
    rawPayload: unknown,
  ): { profile: CaptainProfile; guild: GuildInfo; territories: TerritoryInfo[] } {
    const parsed = validateTowerBuild(rawPayload);
    if (!parsed) {
      throw new StoreError(400, "INVALID_TOWER", "Choose a valid territory, slot (0–2), and tower type.");
    }
    const spec = ISLAND_TOWER_TYPES[parsed.towerType];
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const profile = this.getProfile(accountId);
      if (!profile) throw new StoreError(404, "NOT_FOUND", "Captain profile not found.");
      if (!profile.guildId) {
        throw new StoreError(400, "NOT_IN_GUILD", "You must belong to a Battalion.");
      }
      const guild = this.getGuildById(profile.guildId);
      if (!guild) throw new StoreError(404, "NOT_FOUND", "Battalion not found.");
      if (guild.leaderAccountId !== accountId) {
        throw new StoreError(
          403,
          "LEADER_ONLY",
          "Only the Battalion Commander can build defense towers.",
        );
      }
      const territory = this.getTerritory(parsed.territoryId);
      if (!territory) throw new StoreError(404, "NOT_FOUND", "Territory not found.");
      if (territory.ownerGuildId !== guild.id) {
        throw new StoreError(
          403,
          "NOT_OWNER",
          "Your Battalion must hold this island before building towers.",
        );
      }
      if (guild.treasuryGold < spec.cost) {
        throw new StoreError(
          400,
          "INSUFFICIENT_TREASURY",
          `Battalion treasury needs ${spec.cost}g for a ${spec.name}.`,
        );
      }
      this.db
        .prepare("UPDATE guilds SET treasury_gold = treasury_gold - ? WHERE id = ?")
        .run(spec.cost, guild.id);
      this.db
        .prepare(
          `INSERT INTO territory_towers (territory_id, slot, tower_type, hp, max_hp)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(territory_id, slot) DO UPDATE SET
             tower_type = excluded.tower_type,
             hp = excluded.hp,
             max_hp = excluded.max_hp`,
        )
        .run(parsed.territoryId, parsed.slot, parsed.towerType, spec.maxHp, spec.maxHp);
      this.insertLogbookRow(
        accountId,
        "territory",
        `Built ${spec.name} (Slot ${parsed.slot + 1}) at ${territory.name} (${spec.cost}g treasury).`,
      );
      this.db.exec("COMMIT");
      return {
        profile: this.getProfile(accountId)!,
        guild: this.getGuildById(guild.id)!,
        territories: this.getTerritories(),
      };
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  getTerritories(): TerritoryInfo[] {
    const rows = this.db
      .prepare("SELECT * FROM territories ORDER BY map_id ASC, name ASC")
      .all() as Array<{
      id: string;
      map_id: string;
      name: string;
      owner_guild_id: string | null;
      owner_guild_tag: string | null;
      owner_guild_name: string | null;
      captured_at: number | null;
    }>;
    return rows.map(r => ({
      id: r.id,
      mapId: isValidMapId(r.map_id) ? r.map_id : "2-1",
      name: r.name,
      ownerGuildId: r.owner_guild_id,
      ownerGuildTag: r.owner_guild_tag,
      ownerGuildName: r.owner_guild_name,
      capturedAt: r.captured_at,
      towers: this.getTerritoryTowers(r.id),
    }));
  }

  getTerritory(id: string): TerritoryInfo | null {
    const r = this.db.prepare("SELECT * FROM territories WHERE id = ?").get(id) as
      | {
          id: string;
          map_id: string;
          name: string;
          owner_guild_id: string | null;
          owner_guild_tag: string | null;
          owner_guild_name: string | null;
          captured_at: number | null;
        }
      | undefined;
    if (!r) return null;
    return {
      id: r.id,
      mapId: isValidMapId(r.map_id) ? r.map_id : "2-1",
      name: r.name,
      ownerGuildId: r.owner_guild_id,
      ownerGuildTag: r.owner_guild_tag,
      ownerGuildName: r.owner_guild_name,
      capturedAt: r.captured_at,
      towers: this.getTerritoryTowers(r.id),
    };
  }

  setTerritoryOwner(
    territoryId: string,
    mapId: MapId,
    name: string,
    guildId: string | null,
    guildTag: string | null,
    guildName: string | null,
  ): TerritoryInfo {
    const capturedAt = guildId ? Date.now() : null;
    this.db
      .prepare(
        `INSERT INTO territories (id, map_id, name, owner_guild_id, owner_guild_tag, owner_guild_name, captured_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           owner_guild_id = excluded.owner_guild_id,
           owner_guild_tag = excluded.owner_guild_tag,
           owner_guild_name = excluded.owner_guild_name,
           captured_at = excluded.captured_at`,
      )
      .run(territoryId, mapId, name, guildId, guildTag, guildName, capturedAt);
    return {
      id: territoryId,
      mapId,
      name,
      ownerGuildId: guildId,
      ownerGuildTag: guildTag,
      ownerGuildName: guildName,
      capturedAt,
      towers: this.getTerritoryTowers(territoryId),
    };
  }

  doesGuildHoldTerritory(guildId: string): boolean {
    if (!guildId) return false;
    const row = this.db
      .prepare("SELECT 1 AS ok FROM territories WHERE owner_guild_id = ? LIMIT 1")
      .get(guildId) as { ok: number } | undefined;
    return Boolean(row);
  }

  postGlobalChat(
    senderName: string,
    guildTag: string,
    mapCode: string,
    text: string,
  ): ChatMessage {
    const id = randomUUID();
    const createdAt = Date.now();
    const safeText = text.slice(0, SOCIAL.chatMaxLength);
    this.db
      .prepare(
        "INSERT INTO global_chat (id, sender_name, guild_tag, map_code, text, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run(id, senderName, guildTag, mapCode, safeText, createdAt);
    this.db
      .prepare(
        `DELETE FROM global_chat
         WHERE id NOT IN (
           SELECT id FROM global_chat ORDER BY created_at DESC, rowid DESC LIMIT 100
         )`,
      )
      .run();
    return {
      id,
      channel: "global",
      senderName,
      guildTag,
      mapCode,
      text: safeText,
      createdAt,
    };
  }

  getGlobalChat(limit = 40): ChatMessage[] {
    const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
    const rows = this.db
      .prepare(
        `SELECT id, sender_name, guild_tag, map_code, text, created_at
         FROM global_chat
         ORDER BY created_at DESC, rowid DESC
         LIMIT ?`,
      )
      .all(safeLimit) as Array<{
      id: string;
      sender_name: string;
      guild_tag: string;
      map_code: string;
      text: string;
      created_at: number;
    }>;
    return rows.reverse().map(r => ({
      id: r.id,
      channel: "global",
      senderName: r.sender_name,
      guildTag: r.guild_tag,
      mapCode: r.map_code,
      text: r.text,
      createdAt: r.created_at,
    }));
  }

  getLeaderboard(): LeaderboardSnapshot {
    const captainRows = this.db
      .prepare(
        `SELECT a.captain_name, g.tag AS guild_tag, c.rank, c.active_ship_id, c.kills, c.xp, c.gold
         FROM captains c
         JOIN accounts a ON a.id = c.account_id
         LEFT JOIN guild_members gm ON gm.account_id = a.id
         LEFT JOIN guilds g ON g.id = gm.guild_id
         ORDER BY c.xp DESC, c.kills DESC, c.gold DESC, a.captain_name ASC
         LIMIT ?`,
      )
      .all(SOCIAL.leaderboardLimit) as Array<{
      captain_name: string;
      guild_tag: string | null;
      rank: number;
      active_ship_id: string;
      kills: number;
      xp: number;
      gold: number;
    }>;
    const captains: LeaderboardCaptain[] = captainRows.map((r, i) => ({
      rankPosition: i + 1,
      captainName: r.captain_name,
      guildTag: r.guild_tag ?? null,
      rank: r.rank,
      activeShipId: r.active_ship_id in SHIP_HULLS ? (r.active_ship_id as ShipHullId) : "ship_cutter",
      kills: r.kills,
      xp: r.xp,
      gold: r.gold,
    }));

    const guildRows = this.db
      .prepare(
        `SELECT g.name, g.tag,
                COUNT(DISTINCT gm.account_id) AS member_count,
                COUNT(DISTINCT t.id) AS territories_held,
                COALESCE(SUM(c.kills), 0) AS total_kills,
                COALESCE(SUM(c.xp), 0) AS total_xp
         FROM guilds g
         LEFT JOIN guild_members gm ON gm.guild_id = g.id
         LEFT JOIN captains c ON c.account_id = gm.account_id
         LEFT JOIN territories t ON t.owner_guild_id = g.id
         GROUP BY g.id
         ORDER BY territories_held DESC, total_kills DESC, total_xp DESC, g.name ASC
         LIMIT ?`,
      )
      .all(SOCIAL.leaderboardLimit) as Array<{
      name: string;
      tag: string;
      member_count: number;
      territories_held: number;
      total_kills: number;
      total_xp: number;
    }>;
    const guilds: LeaderboardGuild[] = guildRows.map((r, i) => ({
      rankPosition: i + 1,
      name: r.name,
      tag: r.tag,
      memberCount: Number(r.member_count),
      territoriesHeld: Number(r.territories_held),
      totalKills: Number(r.total_kills),
      totalXp: Number(r.total_xp),
    }));

    return { captains, guilds, territories: this.getTerritories() };
  }

  buySalvageKey(accountId: string): CaptainProfile {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const profile = this.getProfile(accountId);
      if (!profile) throw new StoreError(404, "NOT_FOUND", "Captain profile not found.");
      if (profile.salvageKeys >= SALVAGE_KEY.maxKeys) {
        throw new StoreError(
          400,
          "KEYS_FULL",
          `You already carry the maximum ${SALVAGE_KEY.maxKeys} Salvage Keys.`,
        );
      }
      if (profile.gold < SALVAGE_KEY.price) {
        throw new StoreError(400, "INSUFFICIENT_GOLD", "Not enough Gold for a Salvage Key.");
      }
      this.db
        .prepare("UPDATE captains SET gold = ?, salvage_keys = ? WHERE account_id = ?")
        .run(profile.gold - SALVAGE_KEY.price, profile.salvageKeys + 1, accountId);
      this.insertLogbookRow(
        accountId,
        "harbor",
        `Purchased a Salvage Key (${SALVAGE_KEY.price}g).`,
      );
      this.db.exec("COMMIT");
      return this.getProfile(accountId)!;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  claimAchievement(accountId: string, achievementId: unknown): CaptainProfile {
    if (typeof achievementId !== "string" || !(achievementId in ACHIEVEMENT_CATALOG)) {
      throw new StoreError(400, "INVALID_ACHIEVEMENT", "Unknown commendation.");
    }
    const id = achievementId as AchievementId;
    const spec = ACHIEVEMENT_CATALOG[id];
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const profile = this.getProfile(accountId);
      if (!profile) throw new StoreError(404, "NOT_FOUND", "Captain profile not found.");
      const status = evaluateAchievements(profile).find(a => a.id === id);
      if (!status || !status.unlocked) {
        throw new StoreError(
          400,
          "ACHIEVEMENT_LOCKED",
          `${spec.title} has not been unlocked yet.`,
        );
      }
      if (status.claimed) {
        throw new StoreError(409, "ALREADY_CLAIMED", `${spec.title} has already been claimed.`);
      }
      const nextGold = profile.gold + spec.rewardGold;
      const nextDoubloons = profile.doubloons + (spec.rewardDoubloons ?? 0);
      const nextXp = profile.xp + spec.rewardXp;
      const nextRank = rankForXp(nextXp, profile.rank);
      const claimed = [...profile.claimedAchievements, id];
      this.db
        .prepare(
          `UPDATE captains
           SET gold = ?, doubloons = ?, xp = ?, rank = ?, claimed_achievements_json = ?
           WHERE account_id = ?`,
        )
        .run(nextGold, nextDoubloons, nextXp, nextRank, JSON.stringify(claimed), accountId);
      const dbText =
        spec.rewardDoubloons && spec.rewardDoubloons > 0
          ? `, +${spec.rewardDoubloons} Db`
          : "";
      this.insertLogbookRow(
        accountId,
        "harbor",
        `Claimed commendation "${spec.title}" (+${spec.rewardGold}g${dbText}, +${spec.rewardXp} XP).`,
      );
      this.db.exec("COMMIT");
      return this.getProfile(accountId)!;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  private settleAndReplenishAuctions(now: number): void {
    type LotRow = {
      id: string;
      spec_id: string;
      title: string;
      reward_kind: string;
      item_id: string;
      quantity: number;
      current_bid: number;
      highest_bidder_id: string | null;
    };
    const expired = this.db
      .prepare(
        "SELECT id, spec_id, title, reward_kind, item_id, quantity, current_bid, highest_bidder_id FROM auction_lots WHERE status = 'open' AND ends_at <= ?",
      )
      .all(now) as LotRow[];

    for (const lot of expired) {
      if (lot.highest_bidder_id) {
        const winner = this.getProfile(lot.highest_bidder_id);
        if (winner) {
          if (lot.reward_kind === "cannon") {
            const cId = lot.item_id as CannonId;
            const nextCannons = {
              ...winner.cannons,
              [cId]: (winner.cannons[cId] ?? 0) + lot.quantity,
            };
            this.db
              .prepare("UPDATE captains SET cannons_json = ? WHERE account_id = ?")
              .run(JSON.stringify(nextCannons), winner.accountId);
          } else if (lot.reward_kind === "equipment") {
            const eqId = lot.item_id as EquipmentId;
            if (winner.ownedEquipment.includes(eqId)) {
              this.db
                .prepare("UPDATE captains SET gold = gold + ? WHERE account_id = ?")
                .run(lot.current_bid, winner.accountId);
              this.insertLogbookRow(
                winner.accountId,
                "harbor",
                `Auction duplicate refund: ${lot.title} (+${lot.current_bid}g).`,
              );
            } else {
              const nextOwned = [...winner.ownedEquipment, eqId];
              this.db
                .prepare("UPDATE captains SET owned_equipment_json = ? WHERE account_id = ?")
                .run(JSON.stringify(nextOwned), winner.accountId);
            }
          } else if (lot.reward_kind === "ammo") {
            const ammoId = lot.item_id as LimitedAmmoId;
            const nextAmmo = {
              ...winner.ammo,
              [ammoId]: (winner.ammo[ammoId] ?? 0) + lot.quantity,
            };
            this.db
              .prepare("UPDATE captains SET ammo_json = ? WHERE account_id = ?")
              .run(JSON.stringify(nextAmmo), winner.accountId);
          } else if (lot.reward_kind === "key") {
            const nextKeys = Math.min(SALVAGE_KEY.maxKeys, winner.salvageKeys + lot.quantity);
            this.db
              .prepare("UPDATE captains SET salvage_keys = ? WHERE account_id = ?")
              .run(nextKeys, winner.accountId);
          }
          this.insertLogbookRow(
            winner.accountId,
            "harbor",
            `Won Harbor Auction: ${lot.title} for ${lot.current_bid}g.`,
          );
        }
      }
      this.db.prepare("UPDATE auction_lots SET status = 'settled' WHERE id = ?").run(lot.id);
    }

    const openSpecs = new Set(
      (
        this.db.prepare("SELECT spec_id FROM auction_lots WHERE status = 'open'").all() as Array<{
          spec_id: string;
        }>
      ).map(r => r.spec_id),
    );
    const endsAt = now + this.auctionRoundMs;
    for (const spec of AUCTION_LOT_SPECS) {
      if (openSpecs.has(spec.specId)) continue;
      this.db
        .prepare(
          `INSERT INTO auction_lots (
            id, spec_id, title, description, reward_kind, item_id, quantity,
            starting_bid, current_bid, highest_bidder_id, highest_bidder_name, ends_at, status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, NULL, ?, 'open')`,
        )
        .run(
          randomUUID(),
          spec.specId,
          spec.title,
          spec.description,
          spec.rewardKind,
          spec.itemId,
          spec.quantity,
          spec.startingBid,
          endsAt,
        );
    }
  }

  private queryOpenAuctionViews(accountId: string): AuctionLotView[] {
    const rows = this.db
      .prepare(
        `SELECT id, spec_id, title, description, starting_bid, current_bid,
                highest_bidder_id, highest_bidder_name, ends_at, status
         FROM auction_lots
         WHERE status = 'open'
         ORDER BY starting_bid ASC, title ASC`,
      )
      .all() as Array<{
      id: string;
      spec_id: string;
      title: string;
      description: string;
      starting_bid: number;
      current_bid: number;
      highest_bidder_id: string | null;
      highest_bidder_name: string | null;
      ends_at: number;
      status: "open" | "settled";
    }>;
    return rows.map(r => ({
      id: r.id,
      specId: r.spec_id,
      title: r.title,
      description: r.description,
      startingBid: r.starting_bid,
      currentBid: r.current_bid,
      minNextBid: r.current_bid > 0 ? r.current_bid + AUCTION.minBidIncrement : r.starting_bid,
      highestBidderName: r.highest_bidder_name,
      isOwnBid: r.highest_bidder_id === accountId,
      endsAt: r.ends_at,
      status: r.status,
    }));
  }

  listAuctionLots(accountId: string, now = Date.now()): AuctionLotView[] {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.settleAndReplenishAuctions(now);
      const views = this.queryOpenAuctionViews(accountId);
      this.db.exec("COMMIT");
      return views;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  placeAuctionBid(
    accountId: string,
    rawPayload: unknown,
    now = Date.now(),
  ): { lots: AuctionLotView[]; profile: CaptainProfile } {
    const parsed = validateAuctionBid(rawPayload);
    if (!parsed) {
      throw new StoreError(400, "INVALID_BID", "Enter a valid lot and whole-Gold bid amount.");
    }
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.settleAndReplenishAuctions(now);
      const lot = this.db
        .prepare(
          `SELECT id, title, starting_bid, current_bid, highest_bidder_id, ends_at, status
           FROM auction_lots
           WHERE id = ?`,
        )
        .get(parsed.lotId) as
        | {
            id: string;
            title: string;
            starting_bid: number;
            current_bid: number;
            highest_bidder_id: string | null;
            ends_at: number;
            status: string;
          }
        | undefined;
      if (!lot || lot.status !== "open" || lot.ends_at <= now) {
        throw new StoreError(404, "LOT_CLOSED", "That auction lot has already closed.");
      }
      if (lot.highest_bidder_id === accountId) {
        throw new StoreError(409, "ALREADY_HIGHEST", "You already hold the highest bid.");
      }
      const minRequired =
        lot.current_bid > 0 ? lot.current_bid + AUCTION.minBidIncrement : lot.starting_bid;
      if (parsed.amount < minRequired) {
        throw new StoreError(
          400,
          "BID_TOO_LOW",
          `Bid at least ${minRequired}g for ${lot.title}.`,
        );
      }
      const bidder = this.getProfile(accountId);
      if (!bidder) throw new StoreError(404, "NOT_FOUND", "Captain profile not found.");
      if (bidder.gold < parsed.amount) {
        throw new StoreError(400, "INSUFFICIENT_GOLD", `Not enough Gold to bid ${parsed.amount}g.`);
      }

      this.db
        .prepare("UPDATE captains SET gold = gold - ? WHERE account_id = ?")
        .run(parsed.amount, accountId);

      if (lot.highest_bidder_id && lot.current_bid > 0) {
        this.db
          .prepare("UPDATE captains SET gold = gold + ? WHERE account_id = ?")
          .run(lot.current_bid, lot.highest_bidder_id);
        this.insertLogbookRow(
          lot.highest_bidder_id,
          "harbor",
          `Outbid on ${lot.title} — refunded ${lot.current_bid}g.`,
        );
      }

      this.db
        .prepare(
          "UPDATE auction_lots SET current_bid = ?, highest_bidder_id = ?, highest_bidder_name = ? WHERE id = ?",
        )
        .run(parsed.amount, accountId, bidder.captainName, lot.id);
      this.insertLogbookRow(
        accountId,
        "harbor",
        `Placed auction bid of ${parsed.amount}g on ${lot.title}.`,
      );
      this.db.exec("COMMIT");
      return {
        lots: this.queryOpenAuctionViews(accountId),
        profile: this.getProfile(accountId)!,
      };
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
