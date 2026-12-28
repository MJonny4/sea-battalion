export type CastleSectionId = "forecastle" | "topcastle" | "aftcastle" | "wardhouse";
export type CastleModuleId =
  | "powder_hoist"
  | "gun_ramps"
  | "harpoon_winch"
  | "crow_spotting"
  | "signal_flags"
  | "oarsmen_deck"
  | "reinforced_ribs"
  | "aegis_condenser"
  | "iron_baffles";

export interface CastleModuleSpec {
  id: CastleModuleId;
  section: CastleSectionId;
  name: string;
  description: string;
  bonusPerLevelText: string;
  maxLevel: 3;
  reloadDeltaPerLevel?: number;
  cannonDmgPerLevel?: number;
  harpoonDmgPerLevel?: number;
  critPctPerLevel?: number;
  economyPctPerLevel?: number;
  speedPerLevel?: number;
  hpPerLevel?: number;
  vpPerLevel?: number;
  vpRegenPerLevel?: number;
  dmgReductionPctPerLevel?: number;
}

export const CASTLE_SECTIONS: Record<
  CastleSectionId,
  { id: CastleSectionId; name: string; description: string }
> = {
  forecastle: {
    id: "forecastle",
    name: "Forecastle",
    description: "Forward ordnance deck governing reload speed, broadsides, and harpoon winches.",
  },
  topcastle: {
    id: "topcastle",
    name: "Topcastle",
    description: "Masthead spotting stations boosting critical strikes and bounty yields.",
  },
  aftcastle: {
    id: "aftcastle",
    name: "Aftcastle",
    description: "Stern quarters reinforcing oarsmen propulsion and structural hull ribs.",
  },
  wardhouse: {
    id: "wardhouse",
    name: "Wardhouse",
    description: "Protective sanctum sustaining Shield (VP) wards and damage-baffle armor.",
  },
};

export const CASTLE_LEVEL_COSTS: readonly {
  level: 1 | 2 | 3;
  gold: number;
  wardhouseL3Doubloons?: number;
}[] = [
  { level: 1, gold: 120 },
  { level: 2, gold: 240 },
  { level: 3, gold: 420, wardhouseL3Doubloons: 20 },
] as const;

export function castleUpgradeCost(
  section: CastleSectionId,
  nextLevel: number,
): { gold: number; doubloons: number } {
  const tier = CASTLE_LEVEL_COSTS.find(t => t.level === nextLevel) ?? CASTLE_LEVEL_COSTS[0];
  if (section === "wardhouse" && nextLevel === 3 && tier.wardhouseL3Doubloons) {
    return { gold: 0, doubloons: tier.wardhouseL3Doubloons };
  }
  return { gold: tier.gold, doubloons: 0 };
}

export const CASTLE_CATALOG: Record<CastleModuleId, CastleModuleSpec> = {
  powder_hoist: {
    id: "powder_hoist",
    section: "forecastle",
    name: "Powder Hoist",
    description: "Block-and-tackle hoists delivering powder charges faster to the gun deck.",
    bonusPerLevelText: "-50ms reload / lv (1.5s floor)",
    maxLevel: 3,
    reloadDeltaPerLevel: -50,
  },
  gun_ramps: {
    id: "gun_ramps",
    section: "forecastle",
    name: "Reinforced Gun Ramps",
    description: "Hardwood recoil ramps allowing heavier powder charges per broadside.",
    bonusPerLevelText: "+4 cannon dmg / lv",
    maxLevel: 3,
    cannonDmgPerLevel: 4,
  },
  harpoon_winch: {
    id: "harpoon_winch",
    section: "forecastle",
    name: "Heavy Harpoon Winch",
    description: "Iron-geared bow winch driving harpoon bolts deeper into sea monsters.",
    bonusPerLevelText: "+8 harpoon dmg / lv",
    maxLevel: 3,
    harpoonDmgPerLevel: 8,
  },
  crow_spotting: {
    id: "crow_spotting",
    section: "topcastle",
    name: "Crow's Nest Spotting",
    description: "Spyglass lookouts calling weak seams for devastating 1.5x critical hits.",
    bonusPerLevelText: "+5% crit chance / lv",
    maxLevel: 3,
    critPctPerLevel: 0.05,
  },
  signal_flags: {
    id: "signal_flags",
    section: "topcastle",
    name: "Signal Flags",
    description: "Coded pennant arrays coordinating swift salvage recovery and bounties.",
    bonusPerLevelText: "+8% Gold & XP / lv",
    maxLevel: 3,
    economyPctPerLevel: 0.08,
  },
  oarsmen_deck: {
    id: "oarsmen_deck",
    section: "aftcastle",
    name: "Oarsmen Deck",
    description: "Sweeps along the stern gallery keeping momentum even in slack wind.",
    bonusPerLevelText: "+10 u/s speed / lv",
    maxLevel: 3,
    speedPerLevel: 10,
  },
  reinforced_ribs: {
    id: "reinforced_ribs",
    section: "aftcastle",
    name: "Reinforced Hull Ribs",
    description: "Double-sawn oak frames absorbing brutal broadsides across the stern.",
    bonusPerLevelText: "+45 max HP / lv",
    maxLevel: 3,
    hpPerLevel: 45,
  },
  aegis_condenser: {
    id: "aegis_condenser",
    section: "wardhouse",
    name: "Aegis Ward Condenser",
    description: "Salt-copper ward coils projecting an outer Shield (VP) that absorbs hits before HP.",
    bonusPerLevelText: "+55 max VP & +6 VP/s / lv",
    maxLevel: 3,
    vpPerLevel: 55,
    vpRegenPerLevel: 6,
  },
  iron_baffles: {
    id: "iron_baffles",
    section: "wardhouse",
    name: "Iron Damage Baffles",
    description: "Angled internal bulkhead plates reducing all incoming weapon damage.",
    bonusPerLevelText: "+4% dmg reduction / lv",
    maxLevel: 3,
    dmgReductionPctPerLevel: 0.04,
  },
};

export interface InstalledCastleModule {
  moduleId: CastleModuleId;
  level: number;
}

export type EquippedCastles = Partial<Record<CastleSectionId, InstalledCastleModule>>;

export type GemSlotId = "offense_1" | "offense_2" | "defense_1" | "defense_2" | "special";
export type GemCategory = "offense" | "defense" | "special";
export type GemStatType =
  | "cannon_dmg"
  | "crit"
  | "harpoon_dmg"
  | "max_hp"
  | "max_vp"
  | "dmg_reduction"
  | "speed"
  | "economy"
  | "boarding";

export type GemId =
  | "gem_ruby_1"
  | "gem_ruby_2"
  | "gem_amber_1"
  | "gem_amber_2"
  | "gem_garnet_1"
  | "gem_garnet_2"
  | "gem_jade_1"
  | "gem_jade_2"
  | "gem_sapphire_1"
  | "gem_sapphire_2"
  | "gem_onyx_1"
  | "gem_onyx_2"
  | "gem_topaz_1"
  | "gem_emerald_1"
  | "gem_opal_1";

export const GEM_SLOTS: readonly { id: GemSlotId; label: string; category: GemCategory }[] = [
  { id: "offense_1", label: "Offense 1", category: "offense" },
  { id: "offense_2", label: "Offense 2", category: "offense" },
  { id: "defense_1", label: "Defense 1", category: "defense" },
  { id: "defense_2", label: "Defense 2", category: "defense" },
  { id: "special", label: "Special", category: "special" },
] as const;

export interface GemSpec {
  id: GemId;
  name: string;
  category: GemCategory;
  statType: GemStatType;
  price: number;
  doubloonPrice?: number;
  bonusText: string;
  description: string;
  cannonDmg?: number;
  critPct?: number;
  harpoonDmg?: number;
  maxHp?: number;
  maxVp?: number;
  dmgReductionPct?: number;
  speed?: number;
  economyPct?: number;
  boardingAtk?: number;
  boardingDef?: number;
}

export const GEM_CATALOG: Record<GemId, GemSpec> = {
  gem_ruby_1: {
    id: "gem_ruby_1",
    name: "Cut Ruby I",
    category: "offense",
    statType: "cannon_dmg",
    price: 90,
    bonusText: "+6 cannon dmg",
    description: "Crimson ballast crystal sharpening broadside powder yield.",
    cannonDmg: 6,
  },
  gem_ruby_2: {
    id: "gem_ruby_2",
    name: "Imperial Ruby II",
    category: "offense",
    statType: "cannon_dmg",
    price: 0,
    doubloonPrice: 25,
    bonusText: "+13 cannon dmg",
    description: "Faceted Admiralty ruby lending massive broadside punch.",
    cannonDmg: 13,
  },
  gem_amber_1: {
    id: "gem_amber_1",
    name: "Sun Amber I",
    category: "offense",
    statType: "crit",
    price: 90,
    bonusText: "+6% crit chance",
    description: "Warm Baltic amber aligning gunner sightlines.",
    critPct: 0.06,
  },
  gem_amber_2: {
    id: "gem_amber_2",
    name: "Radiant Amber II",
    category: "offense",
    statType: "crit",
    price: 0,
    doubloonPrice: 25,
    bonusText: "+12% crit chance",
    description: "Clear golden amber favored by veteran marksmen.",
    critPct: 0.12,
  },
  gem_garnet_1: {
    id: "gem_garnet_1",
    name: "Tide Garnet I",
    category: "offense",
    statType: "harpoon_dmg",
    price: 90,
    bonusText: "+10 harpoon dmg",
    description: "Deep red garnet weighted for monster-hunting bolts.",
    harpoonDmg: 10,
  },
  gem_garnet_2: {
    id: "gem_garnet_2",
    name: "Leviathan Garnet II",
    category: "offense",
    statType: "harpoon_dmg",
    price: 0,
    doubloonPrice: 25,
    bonusText: "+20 harpoon dmg",
    description: "Heavy garnet carved for deep-sea leviathan hunts.",
    harpoonDmg: 20,
  },
  gem_jade_1: {
    id: "gem_jade_1",
    name: "Keel Jade I",
    category: "defense",
    statType: "max_hp",
    price: 90,
    bonusText: "+45 max HP",
    description: "Sea-green jade reinforcing hull timbers against splintering.",
    maxHp: 45,
  },
  gem_jade_2: {
    id: "gem_jade_2",
    name: "Bastion Jade II",
    category: "defense",
    statType: "max_hp",
    price: 0,
    doubloonPrice: 25,
    bonusText: "+95 max HP",
    description: "Dense carved jade fortifying flagship keel beams.",
    maxHp: 95,
  },
  gem_sapphire_1: {
    id: "gem_sapphire_1",
    name: "Ward Sapphire I",
    category: "defense",
    statType: "max_vp",
    price: 90,
    bonusText: "+55 max VP",
    description: "Azure wardstone generating a Shield (VP) barrier over the hull.",
    maxVp: 55,
  },
  gem_sapphire_2: {
    id: "gem_sapphire_2",
    name: "Aegis Sapphire II",
    category: "defense",
    statType: "max_vp",
    price: 0,
    doubloonPrice: 25,
    bonusText: "+120 max VP",
    description: "Sovereign ward sapphire projecting a resilient outer barrier.",
    maxVp: 120,
  },
  gem_onyx_1: {
    id: "gem_onyx_1",
    name: "Hull Onyx I",
    category: "defense",
    statType: "dmg_reduction",
    price: 90,
    bonusText: "+4% dmg reduction",
    description: "Black volcanic onyx dampening incoming cannon shock.",
    dmgReductionPct: 0.04,
  },
  gem_onyx_2: {
    id: "gem_onyx_2",
    name: "Ironclad Onyx II",
    category: "defense",
    statType: "dmg_reduction",
    price: 0,
    doubloonPrice: 25,
    bonusText: "+8% dmg reduction",
    description: "Tempered obsidian-onyx plate shrugging off heavy salvos.",
    dmgReductionPct: 0.08,
  },
  gem_topaz_1: {
    id: "gem_topaz_1",
    name: "Gale Topaz",
    category: "special",
    statType: "speed",
    price: 110,
    bonusText: "+12 u/s speed",
    description: "Wind-cut topaz keeping sails brisk across open crossings.",
    speed: 12,
  },
  gem_emerald_1: {
    id: "gem_emerald_1",
    name: "Merchant Emerald",
    category: "special",
    statType: "economy",
    price: 110,
    bonusText: "+12% Gold & XP",
    description: "Prosperity gem multiplying salvage recovery and renown.",
    economyPct: 0.12,
  },
  gem_opal_1: {
    id: "gem_opal_1",
    name: "Corsair Opal",
    category: "special",
    statType: "boarding",
    price: 110,
    bonusText: "+15 board atk & +10 def",
    description: "Iridescent charm steadying marine squads during close actions.",
    boardingAtk: 15,
    boardingDef: 10,
  },
};

export type EquippedGems = Partial<Record<GemSlotId, GemId>>;

export type ActionItemId =
  | "black_gunpowder"
  | "armor_plates"
  | "swiftwind"
  | "emergency_patch"
  | "dragonfire_rocket"
  | "contact_mine";

export interface ActionItemSpec {
  id: ActionItemId;
  name: string;
  shortLabel: string;
  price: number;
  doubloonPrice?: number;
  bundleSize: number;
  durationMs: number;
  cooldownMs: number;
  description: string;
}

export const ACTION_ITEM_CATALOG: Record<ActionItemId, ActionItemSpec> = {
  black_gunpowder: {
    id: "black_gunpowder",
    name: "Black Gunpowder",
    shortLabel: "Powder",
    price: 25,
    bundleSize: 5,
    durationMs: 15_000,
    cooldownMs: 20_000,
    description: "Boosts cannon damage by +20% for 15 seconds (20s cooldown).",
  },
  armor_plates: {
    id: "armor_plates",
    name: "Reinforced Armor Plates",
    shortLabel: "Plates",
    price: 25,
    bundleSize: 5,
    durationMs: 15_000,
    cooldownMs: 20_000,
    description: "Grants +20% incoming damage mitigation for 15 seconds (20s cooldown).",
  },
  swiftwind: {
    id: "swiftwind",
    name: "Swiftwind Draught",
    shortLabel: "Swift",
    price: 20,
    bundleSize: 5,
    durationMs: 10_000,
    cooldownMs: 20_000,
    description: "Raises sailing speed by +25% for 10 seconds (20s cooldown).",
  },
  emergency_patch: {
    id: "emergency_patch",
    name: "Emergency Hull Patch",
    shortLabel: "Patch",
    price: 35,
    bundleSize: 3,
    durationMs: 0,
    cooldownMs: 25_000,
    description: "Instantly restores 30% of max HP even while under fire (25s cooldown).",
  },
  dragonfire_rocket: {
    id: "dragonfire_rocket",
    name: "Dragonfire Rocket",
    shortLabel: "Rocket",
    price: 0,
    doubloonPrice: 12,
    bundleSize: 3,
    durationMs: 0,
    cooldownMs: 18_000,
    description: "Strikes locked ship, NPC, or tower within 280u for 65 dmg + 2x10 burn (18s cd).",
  },
  contact_mine: {
    id: "contact_mine",
    name: "Sea Contact Mine",
    shortLabel: "Mine",
    price: 30,
    bundleSize: 3,
    durationMs: 25_000,
    cooldownMs: 18_000,
    description: "Drops an armed mine (25s life) dealing 75 dmg to the first hostile within 55u.",
  },
};

export const ACTION_ITEM_IDS: readonly ActionItemId[] = [
  "black_gunpowder",
  "armor_plates",
  "swiftwind",
  "emergency_patch",
  "dragonfire_rocket",
  "contact_mine",
] as const;

export const MINE_RULES = {
  triggerRadius: 55,
  damage: 75,
  lifetimeMs: 25_000,
} as const;

export const ROCKET_RULES = {
  range: 280,
  damage: 65,
  burnDamage: 10,
  burnTicks: 2,
  burnIntervalMs: 1500,
} as const;

export type BoardingGearId = "boarding_axes" | "boarding_chainmail" | "boarding_flintlocks";

export interface BoardingGearSpec {
  id: BoardingGearId;
  name: string;
  price: number;
  atkPerMarine: number;
  defPerMarine: number;
  incomingBoardDmgMult: number;
  bonusGoldMult: number;
  description: string;
}

export const BOARDING_GEAR_CATALOG: Record<BoardingGearId, BoardingGearSpec> = {
  boarding_axes: {
    id: "boarding_axes",
    name: "Boarding Axes",
    price: 85,
    atkPerMarine: 2,
    defPerMarine: 0,
    incomingBoardDmgMult: 1,
    bonusGoldMult: 1,
    description: "Tempered grappling axes adding +2 boarding attack per marine.",
  },
  boarding_chainmail: {
    id: "boarding_chainmail",
    name: "Deck Chainmail",
    price: 95,
    atkPerMarine: 0,
    defPerMarine: 2,
    incomingBoardDmgMult: 0.75,
    bonusGoldMult: 1,
    description: "Riveted mail adding +2 defense per marine and -25% incoming boarding damage.",
  },
  boarding_flintlocks: {
    id: "boarding_flintlocks",
    name: "Brace of Flintlocks",
    price: 130,
    atkPerMarine: 3,
    defPerMarine: 0,
    incomingBoardDmgMult: 1,
    bonusGoldMult: 1.25,
    description: "Twin deck pistols adding +3 attack per marine and +25% boarding bonus Gold.",
  },
};

export const BOARDING_GEAR_IDS: readonly BoardingGearId[] = [
  "boarding_axes",
  "boarding_chainmail",
  "boarding_flintlocks",
] as const;

export function emptyActionItems(): Record<ActionItemId, number> {
  return {
    black_gunpowder: 0,
    armor_plates: 0,
    swiftwind: 0,
    emergency_patch: 0,
    dragonfire_rocket: 0,
    contact_mine: 0,
  };
}

export function isValidGemSlot(value: unknown): value is GemSlotId {
  return (
    value === "offense_1" ||
    value === "offense_2" ||
    value === "defense_1" ||
    value === "defense_2" ||
    value === "special"
  );
}

export function slotCategoryFor(slot: GemSlotId): GemCategory {
  if (slot === "offense_1" || slot === "offense_2") return "offense";
  if (slot === "defense_1" || slot === "defense_2") return "defense";
  return "special";
}

export function validateActionItemUse(value: unknown): { itemId: ActionItemId } | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const keys = Object.keys(input);
  if (keys.length !== 1 || keys[0] !== "itemId") return null;
  if (typeof input.itemId !== "string" || !(input.itemId in ACTION_ITEM_CATALOG)) return null;
  return { itemId: input.itemId as ActionItemId };
}

export function validateCastleUpgrade(
  value: unknown,
): { section: CastleSectionId; moduleId: CastleModuleId } | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const keys = Object.keys(input);
  if (keys.length !== 2 || !("section" in input) || !("moduleId" in input)) return null;
  if (typeof input.section !== "string" || !(input.section in CASTLE_SECTIONS)) return null;
  if (typeof input.moduleId !== "string" || !(input.moduleId in CASTLE_CATALOG)) return null;
  const mod = CASTLE_CATALOG[input.moduleId as CastleModuleId];
  if (mod.section !== input.section) return null;
  return {
    section: input.section as CastleSectionId,
    moduleId: input.moduleId as CastleModuleId,
  };
}

export function validateGemEquip(
  value: unknown,
): { slot: GemSlotId; gemId: GemId | null } | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const keys = Object.keys(input);
  if (keys.length !== 2 || !("slot" in input) || !("gemId" in input)) return null;
  if (!isValidGemSlot(input.slot)) return null;
  if (input.gemId === null) return { slot: input.slot, gemId: null };
  if (typeof input.gemId !== "string" || !(input.gemId in GEM_CATALOG)) return null;
  const gem = GEM_CATALOG[input.gemId as GemId];
  if (gem.category !== slotCategoryFor(input.slot)) return null;
  return { slot: input.slot, gemId: input.gemId as GemId };
}

export function validateTowerBuild(
  value: unknown,
): { territoryId: string; slot: number; towerType: "defensive" | "balanced" | "offensive" } | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const keys = Object.keys(input);
  if (
    keys.length !== 3 ||
    !("territoryId" in input) ||
    !("slot" in input) ||
    !("towerType" in input)
  ) {
    return null;
  }
  if (typeof input.territoryId !== "string" || !/^[a-z0-9_]{3,40}$/.test(input.territoryId)) {
    return null;
  }
  if (
    typeof input.slot !== "number" ||
    !Number.isInteger(input.slot) ||
    input.slot < 0 ||
    input.slot > 2
  ) {
    return null;
  }
  if (
    input.towerType !== "defensive" &&
    input.towerType !== "balanced" &&
    input.towerType !== "offensive"
  ) {
    return null;
  }
  return {
    territoryId: input.territoryId,
    slot: input.slot,
    towerType: input.towerType,
  };
}
