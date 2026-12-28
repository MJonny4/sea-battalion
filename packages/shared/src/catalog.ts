import type { AchievementId } from "./achievements.js";
import { COMBAT } from "./combat.js";
import type { MapId } from "./maps.js";

export type ShipHullId =
  | "ship_cutter"
  | "ship_corvette"
  | "ship_frigate"
  | "ship_manowar"
  | "ship_dreadnought";
export type CannonId =
  | "iron_six_pounder"
  | "brass_twelve_pounder"
  | "admiralty_eighteen_pounder";
export type AmmoTypeId =
  | "round_shot"
  | "chain_shot"
  | "grapeshot"
  | "incendiary_shot"
  | "ap_shot"
  | "bronze_harpoon"
  | "barbed_harpoon";
export type LimitedAmmoId =
  | "chain_shot"
  | "grapeshot"
  | "incendiary_shot"
  | "ap_shot"
  | "barbed_harpoon";
export type QuestId =
  | "trial_mate"
  | "bounty_kelp"
  | "trial_ensign"
  | "trial_captain"
  | "trial_commodore";

export const SALVAGE_KEY = {
  price: 60,
  maxKeys: 20,
} as const;
export type CrewSpecialistId = "cannoneer" | "navigator" | "quartermaster" | "surgeon";
export type EquipmentSlot = "sails" | "plating" | "figurehead";
export type EquipmentId =
  | "canvas_sails"
  | "reinforced_linen"
  | "storm_silk_sails"
  | "oak_planks"
  | "copper_sheathing"
  | "iron_bulkheads"
  | "none"
  | "gilded_albatross"
  | "iron_kraken_prow"
  | "gilded_phoenix";

export interface ShipHullSpec {
  id: ShipHullId;
  name: string;
  assetId: "ship_cutter" | "ship_corvette" | "ship_frigate" | "ship_dreadnought";
  price: number;
  minRank: number;
  maxHp: number;
  speed: number;
  cannonSlots: number;
  description: string;
}

export const SHIP_HULLS: Record<ShipHullId, ShipHullSpec> = {
  ship_cutter: {
    id: "ship_cutter",
    name: "Alder Cutter",
    assetId: "ship_cutter",
    price: 0,
    minRank: 1,
    maxHp: 120,
    speed: 150,
    cannonSlots: 4,
    description: "Nimble starter sloop suited for coastal patrols around Port Alder.",
  },
  ship_corvette: {
    id: "ship_corvette",
    name: "Corsair Corvette",
    assetId: "ship_corvette",
    price: 200,
    minRank: 2,
    maxHp: 220,
    speed: 165,
    cannonSlots: 8,
    description: "Twin-masted raider with double broadside capacity and brisk speed.",
  },
  ship_frigate: {
    id: "ship_frigate",
    name: "Ironclad Frigate",
    assetId: "ship_frigate",
    price: 550,
    minRank: 3,
    maxHp: 360,
    speed: 155,
    cannonSlots: 12,
    description: "Triple-masted warship plated with riveted gunmetal armor belts.",
  },
  ship_manowar: {
    id: "ship_manowar",
    name: "Bastion Man-o-War",
    assetId: "ship_frigate",
    price: 1200,
    minRank: 4,
    maxHp: 540,
    speed: 145,
    cannonSlots: 16,
    description: "Heavy flagship hull built to hold contested open-sea waters.",
  },
  ship_dreadnought: {
    id: "ship_dreadnought",
    name: "Sovereign Dreadnought",
    assetId: "ship_dreadnought",
    price: 2200,
    minRank: 5,
    maxHp: 760,
    speed: 142,
    cannonSlots: 20,
    description: "Sovereign flagship hull forged for The Cauldron's deepest boss raids.",
  },
};

export interface CannonSpec {
  id: CannonId;
  name: string;
  price: number;
  doubloonPrice?: number;
  damagePerCannon: number;
  description: string;
}

export const CANNON_CATALOG: Record<CannonId, CannonSpec> = {
  iron_six_pounder: {
    id: "iron_six_pounder",
    name: "6-Pounder Iron Cannon",
    price: 45,
    damagePerCannon: 4,
    description: "Reliable cast-iron broadside gun for coastal engagements.",
  },
  brass_twelve_pounder: {
    id: "brass_twelve_pounder",
    name: "12-Pounder Brass Cannon",
    price: 110,
    damagePerCannon: 7,
    description: "Heavy naval-brass ordnance delivering high-impact salvos.",
  },
  admiralty_eighteen_pounder: {
    id: "admiralty_eighteen_pounder",
    name: "18-Pounder Admiralty Demi-Cannon",
    price: 0,
    doubloonPrice: 45,
    damagePerCannon: 10,
    description: "Rare Admiralty ordnance forged for Doubloons; deals heavy broadside damage.",
  },
};

export interface AmmoSpec {
  id: AmmoTypeId;
  name: string;
  kind: "cannon" | "harpoon";
  bundleSize: number;
  price: number;
  damageMultiplier: number;
  slowFactor?: number;
  slowMs?: number;
  burnDamage?: number;
  burnTicks?: number;
  burnIntervalMs?: number;
  stripsMarines?: number;
  weakenBoardingMs?: number;
  description: string;
}

export const AMMO_CATALOG: Record<AmmoTypeId, AmmoSpec> = {
  round_shot: {
    id: "round_shot",
    name: "Round Shot",
    kind: "cannon",
    bundleSize: 0,
    price: 0,
    damageMultiplier: 1.0,
    description: "Unlimited standard iron cannonballs.",
  },
  chain_shot: {
    id: "chain_shot",
    name: "Chain Shot",
    kind: "cannon",
    bundleSize: 25,
    price: 15,
    damageMultiplier: 0.85,
    slowFactor: 0.7,
    slowMs: 4000,
    description: "Shreds enemy rigging, slowing speed by 30% for 4 seconds.",
  },
  grapeshot: {
    id: "grapeshot",
    name: "Grapeshot",
    kind: "cannon",
    bundleSize: 25,
    price: 20,
    damageMultiplier: 0.75,
    stripsMarines: 1,
    weakenBoardingMs: 6000,
    description: "Scatters enemy decks: strips 1 marine in PvP and opens NPC boarding at 65% HP for 6s.",
  },
  incendiary_shot: {
    id: "incendiary_shot",
    name: "Incendiary Shot",
    kind: "cannon",
    bundleSize: 25,
    price: 30,
    damageMultiplier: 1.15,
    burnDamage: 10,
    burnTicks: 3,
    burnIntervalMs: 1500,
    description: "Heated pitch shot dealing 15% bonus damage plus 3 × 10 burn damage over time.",
  },
  ap_shot: {
    id: "ap_shot",
    name: "Armor-Piercing Shot",
    kind: "cannon",
    bundleSize: 20,
    price: 45,
    damageMultiplier: 1.65,
    description: "Hardened steel shot dealing 65% bonus hull damage against ironclads and flagships.",
  },
  bronze_harpoon: {
    id: "bronze_harpoon",
    name: "Bronze Harpoons",
    kind: "harpoon",
    bundleSize: 0,
    price: 0,
    damageMultiplier: 1.0,
    description: "Unlimited starter bolts for hunting sea monsters.",
  },
  barbed_harpoon: {
    id: "barbed_harpoon",
    name: "Barbed Harpoons",
    kind: "harpoon",
    bundleSize: 20,
    price: 25,
    damageMultiplier: 1.45,
    description: "Heavy barbed bolts dealing 45% bonus damage to sea monsters.",
  },
};

export interface CrewSpecialistSpec {
  id: CrewSpecialistId;
  name: string;
  price: number;
  bonusText: string;
  description: string;
}

export const CREW_CATALOG: Record<CrewSpecialistId, CrewSpecialistSpec> = {
  cannoneer: {
    id: "cannoneer",
    name: "Cannoneer",
    price: 120,
    bonusText: "−15% cannon reload time",
    description: "Veteran gun captain who drills faster broadside salvos.",
  },
  navigator: {
    id: "navigator",
    name: "Navigator",
    price: 110,
    bonusText: "+12% sailing speed",
    description: "Chart reader who trims canvas to catch every coastal gust.",
  },
  quartermaster: {
    id: "quartermaster",
    name: "Quartermaster",
    price: 130,
    bonusText: "+25% Gold yield",
    description: "Shrewd purser maximizing bounties and drift salvage.",
  },
  surgeon: {
    id: "surgeon",
    name: "Surgeon",
    price: 115,
    bonusText: "+45% hull repair rate",
    description: "Keeps carpenter crews steady while patching damage out of combat.",
  },
};

export const MARINE_BUNDLE = {
  squadSize: 5,
  price: 35,
  maxMarines: 25,
} as const;

export interface EquipmentSpec {
  id: EquipmentId;
  slot: EquipmentSlot;
  name: string;
  price: number;
  doubloonPrice?: number;
  bonusHp: number;
  bonusSpeed: number;
  speedMultiplier: number;
  bonusCannonDamage: number;
  xpMultiplier: number;
  description: string;
}

export const EQUIPMENT_CATALOG: Record<EquipmentId, EquipmentSpec> = {
  canvas_sails: {
    id: "canvas_sails",
    slot: "sails",
    name: "Standard Canvas Sails",
    price: 0,
    bonusHp: 0,
    bonusSpeed: 0,
    speedMultiplier: 1,
    bonusCannonDamage: 0,
    xpMultiplier: 1,
    description: "Serviceable dockyard canvas issued with every vessel.",
  },
  reinforced_linen: {
    id: "reinforced_linen",
    slot: "sails",
    name: "Reinforced Linen Sails",
    price: 140,
    bonusHp: 0,
    bonusSpeed: 18,
    speedMultiplier: 1,
    bonusCannonDamage: 0,
    xpMultiplier: 1,
    description: "Tight-woven sailcloth adding +18 u/s sailing speed.",
  },
  storm_silk_sails: {
    id: "storm_silk_sails",
    slot: "sails",
    name: "Storm-Silk Sails",
    price: 320,
    bonusHp: 0,
    bonusSpeed: 34,
    speedMultiplier: 1,
    bonusCannonDamage: 0,
    xpMultiplier: 1,
    description: "Featherlight sea-silk rigging adding +34 u/s speed.",
  },
  oak_planks: {
    id: "oak_planks",
    slot: "plating",
    name: "Oak Hull Planks",
    price: 0,
    bonusHp: 0,
    bonusSpeed: 0,
    speedMultiplier: 1,
    bonusCannonDamage: 0,
    xpMultiplier: 1,
    description: "Traditional seasoned oak hull sheathing.",
  },
  copper_sheathing: {
    id: "copper_sheathing",
    slot: "plating",
    name: "Copper Sheathing",
    price: 160,
    bonusHp: 55,
    bonusSpeed: 0,
    speedMultiplier: 1,
    bonusCannonDamage: 0,
    xpMultiplier: 1,
    description: "Riveted copper hull strips adding +55 max HP.",
  },
  iron_bulkheads: {
    id: "iron_bulkheads",
    slot: "plating",
    name: "Iron Bulkheads",
    price: 380,
    bonusHp: 125,
    bonusSpeed: 0,
    speedMultiplier: 1,
    bonusCannonDamage: 0,
    xpMultiplier: 1,
    description: "Reinforced iron ribs and plates adding +125 max HP.",
  },
  none: {
    id: "none",
    slot: "figurehead",
    name: "No Figurehead",
    price: 0,
    bonusHp: 0,
    bonusSpeed: 0,
    speedMultiplier: 1,
    bonusCannonDamage: 0,
    xpMultiplier: 1,
    description: "Bare timber bowsprit with no carved prow figurehead.",
  },
  gilded_albatross: {
    id: "gilded_albatross",
    slot: "figurehead",
    name: "Gilded Albatross",
    price: 180,
    bonusHp: 0,
    bonusSpeed: 0,
    speedMultiplier: 1.08,
    bonusCannonDamage: 0,
    xpMultiplier: 1.1,
    description: "Carved prow crest granting +8% speed and +10% XP.",
  },
  iron_kraken_prow: {
    id: "iron_kraken_prow",
    slot: "figurehead",
    name: "Iron Kraken Prow",
    price: 360,
    bonusHp: 30,
    bonusSpeed: 0,
    speedMultiplier: 1,
    bonusCannonDamage: 8,
    xpMultiplier: 1,
    description: "Heavy prow ram adding +8 cannon damage and +30 max HP.",
  },
  gilded_phoenix: {
    id: "gilded_phoenix",
    slot: "figurehead",
    name: "Sovereign Gilded Phoenix",
    price: 0,
    doubloonPrice: 60,
    bonusHp: 50,
    bonusSpeed: 0,
    speedMultiplier: 1.05,
    bonusCannonDamage: 10,
    xpMultiplier: 1.15,
    description:
      "Prestigious Doubloon figurehead granting +50 HP, +10 cannon damage, +5% speed, and +15% XP.",
  },
};

export interface RankSpec {
  rank: number;
  title: string;
  xpRequired: number;
}

export const RANKS: readonly RankSpec[] = [
  { rank: 1, title: "Recruit", xpRequired: 0 },
  { rank: 2, title: "Mate", xpRequired: 50 },
  { rank: 3, title: "Ensign", xpRequired: 150 },
  { rank: 4, title: "Captain", xpRequired: 350 },
  { rank: 5, title: "Commodore", xpRequired: 700 },
] as const;

export function rankTitle(rank: number): string {
  return RANKS.find(r => r.rank === rank)?.title ?? "Recruit";
}

export interface QuestRequirement {
  npcKills: number;
  monsterKills: number;
  glitters: number;
}

export interface QuestSpec {
  id: QuestId;
  name: string;
  description: string;
  require: QuestRequirement;
  rewardGold: number;
  rewardXp: number;
  promoteToRank?: number;
}

export const QUEST_CATALOG: Record<QuestId, QuestSpec> = {
  trial_mate: {
    id: "trial_mate",
    name: "Mate's Commission",
    description: "Sink 1 NPC ship in open water to earn your Mate's berth.",
    require: { npcKills: 1, monsterKills: 0, glitters: 0 },
    rewardGold: 150,
    rewardXp: 40,
    promoteToRank: 2,
  },
  bounty_kelp: {
    id: "bounty_kelp",
    name: "Clear the Kelp Beds",
    description: "Hunt 1 Kelp Stalker with harpoons along Haven Reach.",
    require: { npcKills: 0, monsterKills: 1, glitters: 0 },
    rewardGold: 120,
    rewardXp: 50,
  },
  trial_ensign: {
    id: "trial_ensign",
    name: "Ensign's Broadside",
    description: "Sink 2 NPC ships and recover 2 Drift Glitters from the tide.",
    require: { npcKills: 2, monsterKills: 0, glitters: 2 },
    rewardGold: 300,
    rewardXp: 80,
    promoteToRank: 3,
  },
  trial_captain: {
    id: "trial_captain",
    name: "Captain's Gauntlet",
    description: "Sink 3 NPC ships and hunt 1 sea monster to claim Captain rank.",
    require: { npcKills: 3, monsterKills: 1, glitters: 0 },
    rewardGold: 450,
    rewardXp: 140,
    promoteToRank: 4,
  },
  trial_commodore: {
    id: "trial_commodore",
    name: "Commodore's Reckoning",
    description: "Sink 3 warships, hunt 2 sea monsters, and claim 2 glitters or lockboxes.",
    require: { npcKills: 3, monsterKills: 2, glitters: 2 },
    rewardGold: 750,
    rewardXp: 260,
    promoteToRank: 5,
  },
};

export interface QuestProgress {
  questId: QuestId;
  status: "active" | "completed";
  npcKills: number;
  monsterKills: number;
  glitters: number;
}

export interface EquippedGear {
  sails: EquipmentId;
  plating: EquipmentId;
  figurehead: EquipmentId;
}

export const STARTER_OWNED_EQUIPMENT: readonly EquipmentId[] = [
  "canvas_sails",
  "oak_planks",
  "none",
];

export const STARTER_EQUIPMENT: EquippedGear = {
  sails: "canvas_sails",
  plating: "oak_planks",
  figurehead: "none",
};

export interface CaptainProfile {
  accountId: string;
  username: string;
  captainName: string;
  gold: number;
  doubloons: number;
  xp: number;
  rank: number;
  kills: number;
  currentMapId: MapId;
  ownedShips: ShipHullId[];
  activeShipId: ShipHullId;
  cannons: Record<CannonId, number>;
  ammo: Record<LimitedAmmoId, number>;
  crew: CrewSpecialistId[];
  marines: number;
  ownedEquipment: EquipmentId[];
  equipment: EquippedGear;
  activeQuest: QuestProgress | null;
  completedQuests: QuestId[];
  guildId: string | null;
  guildTag: string | null;
  guildName: string | null;
  guildPerkLevel: number;
  unreadMessages: number;
  salvageKeys: number;
  lockboxesOpened: number;
  bossesSunk: number;
  visitedMaps: MapId[];
  claimedAchievements: AchievementId[];
}

export interface ComputedShipStats {
  assetId: "ship_cutter" | "ship_corvette" | "ship_frigate" | "ship_dreadnought";
  maxHp: number;
  speed: number;
  cannonDamage: number;
  harpoonDamage: number;
  cannonReloadMs: number;
  repairPerSecond: number;
  goldMultiplier: number;
  xpMultiplier: number;
  marines: number;
  cannonCount: number;
  cannonSlots: number;
}

export function computeShipStats(
  profile: { activeShipId: ShipHullId; cannons: Partial<Record<CannonId, number>> } &
    Partial<Pick<CaptainProfile, "crew" | "marines" | "equipment" | "guildPerkLevel">>,
): ComputedShipStats {
  const hull = SHIP_HULLS[profile.activeShipId] ?? SHIP_HULLS.ship_cutter;
  const ironCount = Math.max(0, profile.cannons.iron_six_pounder ?? 0);
  const brassCount = Math.max(0, profile.cannons.brass_twelve_pounder ?? 0);
  const admiraltyCount = Math.max(0, profile.cannons.admiralty_eighteen_pounder ?? 0);

  const fittedAdmiralty = Math.min(hull.cannonSlots, admiraltyCount);
  const fittedBrass = Math.min(hull.cannonSlots - fittedAdmiralty, brassCount);
  const fittedIron = Math.min(hull.cannonSlots - fittedAdmiralty - fittedBrass, ironCount);

  const eq = profile.equipment ?? STARTER_EQUIPMENT;
  const sails = EQUIPMENT_CATALOG[eq.sails] ?? EQUIPMENT_CATALOG.canvas_sails;
  const plating = EQUIPMENT_CATALOG[eq.plating] ?? EQUIPMENT_CATALOG.oak_planks;
  const figurehead = EQUIPMENT_CATALOG[eq.figurehead] ?? EQUIPMENT_CATALOG.none;

  const crewSet = new Set(profile.crew ?? []);
  const perkLevel = Math.max(0, Math.min(3, Math.floor(profile.guildPerkLevel ?? 0)));
  const doctrineMult = 1 + perkLevel * 0.05;

  const cannonDamage =
    8 +
    fittedAdmiralty * CANNON_CATALOG.admiralty_eighteen_pounder.damagePerCannon +
    fittedBrass * CANNON_CATALOG.brass_twelve_pounder.damagePerCannon +
    fittedIron * CANNON_CATALOG.iron_six_pounder.damagePerCannon +
    sails.bonusCannonDamage +
    plating.bonusCannonDamage +
    figurehead.bonusCannonDamage;

  const harpoonDamage =
    COMBAT.baseHarpoonDamage +
    (hull.cannonSlots - SHIP_HULLS.ship_cutter.cannonSlots) * 2 +
    Math.floor(figurehead.bonusCannonDamage / 2);

  const maxHp = hull.maxHp + sails.bonusHp + plating.bonusHp + figurehead.bonusHp;

  const baseSpeed = hull.speed + sails.bonusSpeed + plating.bonusSpeed + figurehead.bonusSpeed;
  const speedMult =
    (crewSet.has("navigator") ? 1.12 : 1) *
    doctrineMult *
    sails.speedMultiplier *
    plating.speedMultiplier *
    figurehead.speedMultiplier;

  const cannonReloadMs = crewSet.has("cannoneer")
    ? Math.round(COMBAT.cannonReloadMs * 0.85)
    : COMBAT.cannonReloadMs;
  const baseRepair = crewSet.has("surgeon")
    ? COMBAT.repairPerSecond * 1.45
    : COMBAT.repairPerSecond;
  const repairPerSecond = Math.round(baseRepair * doctrineMult);
  const goldMultiplier = crewSet.has("quartermaster") ? 1.25 : 1;
  const xpMultiplier = sails.xpMultiplier * plating.xpMultiplier * figurehead.xpMultiplier;

  return {
    assetId: hull.assetId,
    maxHp,
    speed: Math.round(baseSpeed * speedMult),
    cannonDamage,
    harpoonDamage,
    cannonReloadMs,
    repairPerSecond,
    goldMultiplier,
    xpMultiplier,
    marines: Math.max(0, profile.marines ?? 0),
    cannonCount: fittedAdmiralty + fittedBrass + fittedIron,
    cannonSlots: hull.cannonSlots,
  };
}

export function isQuestComplete(progress: QuestProgress): boolean {
  const spec = QUEST_CATALOG[progress.questId];
  if (!spec) return false;
  return (
    progress.npcKills >= spec.require.npcKills &&
    progress.monsterKills >= spec.require.monsterKills &&
    progress.glitters >= spec.require.glitters
  );
}

export function validateUsername(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return /^[A-Za-z0-9_-]{3,20}$/.test(trimmed) ? trimmed : null;
}

export function validatePassword(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (value.length < 6 || value.length > 72) return null;
  return value;
}

export function validateAmmoSelection(value: unknown): { ammoType: AmmoTypeId } | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const keys = Object.keys(input);
  if (keys.length !== 1 || keys[0] !== "ammoType") return null;
  if (typeof input.ammoType !== "string") return null;
  if (!(input.ammoType in AMMO_CATALOG)) return null;
  return { ammoType: input.ammoType as AmmoTypeId };
}
