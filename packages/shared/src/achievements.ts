import type { CaptainProfile } from "./catalog.js";

export type AchievementId =
  | "first_blood"
  | "sea_hunter"
  | "cartographer"
  | "deep_voyager"
  | "battalion_founder"
  | "treasure_hunter"
  | "boss_slayer"
  | "veteran_officer";

export interface AchievementSpec {
  id: AchievementId;
  title: string;
  description: string;
  target: number;
  rewardGold: number;
  rewardXp: number;
  rewardDoubloons?: number;
}

export const ACHIEVEMENT_CATALOG: Record<AchievementId, AchievementSpec> = {
  first_blood: {
    id: "first_blood",
    title: "First Broadside",
    description: "Sink 1 enemy ship or sea monster in open waters.",
    target: 1,
    rewardGold: 40,
    rewardXp: 20,
  },
  sea_hunter: {
    id: "sea_hunter",
    title: "Depths Hunter",
    description: "Reach 5 total enemy ships or sea monsters defeated.",
    target: 5,
    rewardGold: 120,
    rewardXp: 60,
  },
  cartographer: {
    id: "cartographer",
    title: "Chart Explorer",
    description: "Visit 3 distinct sea sectors across the chart.",
    target: 3,
    rewardGold: 150,
    rewardXp: 80,
  },
  deep_voyager: {
    id: "deep_voyager",
    title: "Into The Cauldron",
    description: "Sail through the East Gate into Sector 3/1 (The Cauldron).",
    target: 1,
    rewardGold: 250,
    rewardXp: 140,
    rewardDoubloons: 20,
  },
  battalion_founder: {
    id: "battalion_founder",
    title: "Banner Raised",
    description: "Join or found a Battalion in Harbor.",
    target: 1,
    rewardGold: 75,
    rewardXp: 40,
  },
  treasure_hunter: {
    id: "treasure_hunter",
    title: "Lockbox Breaker",
    description: "Open 1 Sunken Lockbox using a Salvage Key.",
    target: 1,
    rewardGold: 160,
    rewardXp: 90,
    rewardDoubloons: 25,
  },
  boss_slayer: {
    id: "boss_slayer",
    title: "Flagship Nemesis",
    description: "Sink an Event Boss (Renegade Commodore or Ashen Flagship Adelheid).",
    target: 1,
    rewardGold: 350,
    rewardXp: 200,
    rewardDoubloons: 50,
  },
  veteran_officer: {
    id: "veteran_officer",
    title: "Admiralty Commission",
    description: "Advance to Rank 3 (Ensign) or higher.",
    target: 3,
    rewardGold: 200,
    rewardXp: 100,
  },
};

export const ACHIEVEMENT_IDS: readonly AchievementId[] = [
  "first_blood",
  "sea_hunter",
  "cartographer",
  "deep_voyager",
  "battalion_founder",
  "treasure_hunter",
  "boss_slayer",
  "veteran_officer",
] as const;

export interface AchievementStatus {
  id: AchievementId;
  progress: number;
  target: number;
  unlocked: boolean;
  claimed: boolean;
}

export function evaluateAchievements(
  profile: Pick<
    CaptainProfile,
    | "kills"
    | "visitedMaps"
    | "guildId"
    | "lockboxesOpened"
    | "bossesSunk"
    | "rank"
    | "claimedAchievements"
  >,
): AchievementStatus[] {
  const claimedSet = new Set<AchievementId>(profile.claimedAchievements ?? []);
  const visited = new Set(profile.visitedMaps ?? ["1-1"]);

  const rawProgress: Record<AchievementId, number> = {
    first_blood: profile.kills,
    sea_hunter: profile.kills,
    cartographer: visited.size,
    deep_voyager: visited.has("3-1") ? 1 : 0,
    battalion_founder: profile.guildId ? 1 : 0,
    treasure_hunter: profile.lockboxesOpened,
    boss_slayer: profile.bossesSunk,
    veteran_officer: profile.rank,
  };

  return ACHIEVEMENT_IDS.map(id => {
    const spec = ACHIEVEMENT_CATALOG[id];
    const progress = Math.min(spec.target, Math.max(0, rawProgress[id]));
    const unlocked = rawProgress[id] >= spec.target;
    const claimed = claimedSet.has(id);
    return { id, progress, target: spec.target, unlocked, claimed };
  });
}
