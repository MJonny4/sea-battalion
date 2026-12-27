export type ShipHullId = "ship_cutter" | "ship_corvette" | "ship_frigate" | "ship_manowar";
export type CannonId = "iron_six_pounder" | "brass_twelve_pounder";
export type AmmoTypeId =
  | "round_shot"
  | "chain_shot"
  | "incendiary_shot"
  | "bronze_harpoon"
  | "barbed_harpoon";
export type LimitedAmmoId = "chain_shot" | "incendiary_shot" | "barbed_harpoon";
export type QuestId = "trial_mate" | "bounty_kelp" | "trial_ensign";

export interface ShipHullSpec {
  id: ShipHullId;
  name: string;
  assetId: "ship_cutter" | "ship_corvette" | "ship_frigate";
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
};

export interface CannonSpec {
  id: CannonId;
  name: string;
  price: number;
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
  incendiary_shot: {
    id: "incendiary_shot",
    name: "Incendiary Shot",
    kind: "cannon",
    bundleSize: 25,
    price: 30,
    damageMultiplier: 1.35,
    description: "Heated pitch shot dealing 35% bonus hull damage.",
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
};

export interface QuestProgress {
  questId: QuestId;
  status: "active" | "completed";
  npcKills: number;
  monsterKills: number;
  glitters: number;
}

export interface CaptainProfile {
  accountId: string;
  username: string;
  captainName: string;
  gold: number;
  xp: number;
  rank: number;
  kills: number;
  ownedShips: ShipHullId[];
  activeShipId: ShipHullId;
  cannons: Record<CannonId, number>;
  ammo: Record<LimitedAmmoId, number>;
  activeQuest: QuestProgress | null;
  completedQuests: QuestId[];
}

export interface ComputedShipStats {
  assetId: "ship_cutter" | "ship_corvette" | "ship_frigate";
  maxHp: number;
  speed: number;
  cannonDamage: number;
  cannonCount: number;
  cannonSlots: number;
}

export function computeShipStats(profile: Pick<CaptainProfile, "activeShipId" | "cannons">): ComputedShipStats {
  const hull = SHIP_HULLS[profile.activeShipId] ?? SHIP_HULLS.ship_cutter;
  const ironCount = Math.max(0, profile.cannons.iron_six_pounder ?? 0);
  const brassCount = Math.max(0, profile.cannons.brass_twelve_pounder ?? 0);

  // Fill slots prioritizing strongest cannons (brass first, then iron)
  const fittedBrass = Math.min(hull.cannonSlots, brassCount);
  const fittedIron = Math.min(hull.cannonSlots - fittedBrass, ironCount);
  const cannonDamage =
    8 +
    fittedBrass * CANNON_CATALOG.brass_twelve_pounder.damagePerCannon +
    fittedIron * CANNON_CATALOG.iron_six_pounder.damagePerCannon;

  return {
    assetId: hull.assetId,
    maxHp: hull.maxHp,
    speed: hull.speed,
    cannonDamage,
    cannonCount: fittedBrass + fittedIron,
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
