import type { MapId } from "./maps.js";
import type { ShipHullId } from "./catalog.js";

export const SOCIAL = {
  chatMaxLength: 200,
  chatCooldownMs: 1200,
  guildFoundCost: 25,
  guildMaxMembers: 20,
  messageSubjectMax: 60,
  messageBodyMax: 500,
  logbookLimit: 50,
  leaderboardLimit: 20,
  territoryCaptureRadius: 115,
  territoryCaptureMs: 4000,
  territoryGoldBonus: 0.15,
  territoryXpBonus: 0.15,
} as const;

export const EVENT_BOSS = {
  defaultInitialDelayMs: 15_000,
  respawnIntervalMs: 90_000,
} as const;

export const GUILD_DOCTRINE_TIERS = [
  { level: 1, cost: 200, label: "Fleet Doctrine I", bonusText: "+5% speed & +5% repair" },
  { level: 2, cost: 500, label: "Fleet Doctrine II", bonusText: "+10% speed & +10% repair" },
  { level: 3, cost: 1000, label: "Fleet Doctrine III", bonusText: "+15% speed & +15% repair" },
] as const;

export type IslandTowerType = "defensive" | "balanced" | "offensive";

export interface IslandTowerSpec {
  type: IslandTowerType;
  name: string;
  cost: number;
  maxHp: number;
  damage: number;
  range: number;
  reloadMs: number;
  description: string;
}

export const ISLAND_TOWER_SLOTS = 3;

export const ISLAND_TOWER_OFFSETS: readonly { x: number; y: number }[] = [
  { x: -68, y: -46 },
  { x: 68, y: -46 },
  { x: 0, y: 72 },
] as const;

export const ISLAND_TOWER_TYPES: Record<IslandTowerType, IslandTowerSpec> = {
  defensive: {
    type: "defensive",
    name: "Defensive Bastion Tower",
    cost: 150,
    maxHp: 420,
    damage: 16,
    range: 240,
    reloadMs: 2200,
    description: "Thick masonry bastion built to endure prolonged sieges.",
  },
  balanced: {
    type: "balanced",
    name: "Balanced Watchtower",
    cost: 150,
    maxHp: 280,
    damage: 24,
    range: 265,
    reloadMs: 1950,
    description: "All-round coastal battery balancing durability and firepower.",
  },
  offensive: {
    type: "offensive",
    name: "Offensive Mortar Tower",
    cost: 180,
    maxHp: 190,
    damage: 34,
    range: 290,
    reloadMs: 1750,
    description: "Long-range mortar turret punishing raiding ships.",
  },
};

export interface TerritoryTowerInfo {
  territoryId: string;
  slot: number;
  towerType: IslandTowerType;
  hp: number;
  maxHp: number;
}

export type ChatChannel = "sector" | "global";

export interface ChatMessage {
  id: string;
  channel: ChatChannel;
  senderName: string;
  guildTag: string;
  mapCode: string;
  text: string;
  createdAt: number;
}

export type LogbookCategory =
  | "combat"
  | "boarding"
  | "harbor"
  | "guild"
  | "territory"
  | "voyage"
  | "event";

export interface LogbookEntry {
  id: string;
  category: LogbookCategory;
  summary: string;
  createdAt: number;
}

export interface PrivateMessage {
  id: string;
  senderAccountId: string;
  senderName: string;
  recipientAccountId: string;
  recipientName: string;
  subject: string;
  body: string;
  readAt: number | null;
  createdAt: number;
}

export interface GuildMemberSummary {
  accountId: string;
  captainName: string;
  role: "leader" | "member";
  rank: number;
  kills: number;
  xp: number;
}

export interface GuildInfo {
  id: string;
  name: string;
  tag: string;
  motto: string;
  leaderAccountId: string;
  treasuryGold: number;
  perkLevel: number;
  memberCount: number;
  territoriesHeld: number;
  members: GuildMemberSummary[];
}

export interface GuildListItem {
  id: string;
  name: string;
  tag: string;
  motto: string;
  treasuryGold: number;
  perkLevel: number;
  memberCount: number;
  territoriesHeld: number;
}

export interface TerritoryInfo {
  id: string;
  mapId: MapId;
  name: string;
  ownerGuildId: string | null;
  ownerGuildTag: string | null;
  ownerGuildName: string | null;
  capturedAt: number | null;
  towers: TerritoryTowerInfo[];
}

export interface LeaderboardCaptain {
  rankPosition: number;
  captainName: string;
  guildTag: string | null;
  rank: number;
  activeShipId: ShipHullId;
  kills: number;
  xp: number;
  gold: number;
}

export interface LeaderboardGuild {
  rankPosition: number;
  name: string;
  tag: string;
  memberCount: number;
  territoriesHeld: number;
  totalKills: number;
  totalXp: number;
}

export interface LeaderboardSnapshot {
  captains: LeaderboardCaptain[];
  guilds: LeaderboardGuild[];
  territories: TerritoryInfo[];
}

export interface SectorAnnouncement {
  kind: "event" | "territory";
  message: string;
  createdAt: number;
}

function stripControlChars(input: string): string {
  // Remove ASCII control characters (except spaces) so chat/mail stay safe plain text.
  return input.replace(/[\u0000-\u001F\u007F]/g, " ");
}

function stripControlCharsKeepNewlines(input: string): string {
  return input.replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, " ");
}

export function validateChatMessage(
  value: unknown,
): { channel: ChatChannel; text: string } | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const keys = Object.keys(input);
  if (keys.length !== 2 || !("channel" in input) || !("text" in input)) return null;
  if (input.channel !== "sector" && input.channel !== "global") return null;
  if (typeof input.text !== "string") return null;
  const text = stripControlChars(input.text).replace(/\s+/g, " ").trim();
  if (text.length < 1 || text.length > SOCIAL.chatMaxLength) return null;
  return { channel: input.channel, text };
}

export function validateGuildCreate(
  value: unknown,
): { name: string; tag: string; motto: string } | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const keys = Object.keys(input);
  if (
    keys.length < 2 ||
    keys.length > 3 ||
    !("name" in input) ||
    !("tag" in input) ||
    keys.some(k => k !== "name" && k !== "tag" && k !== "motto")
  ) {
    return null;
  }
  if (typeof input.name !== "string" || typeof input.tag !== "string") return null;
  const name = stripControlChars(input.name).replace(/\s+/g, " ").trim();
  if (!/^[A-Za-z0-9 .'-]{3,24}$/.test(name)) return null;
  const tag = stripControlChars(input.tag).trim().toUpperCase();
  if (!/^[A-Z0-9]{2,4}$/.test(tag)) return null;
  let motto = "";
  if ("motto" in input && input.motto !== undefined) {
    if (typeof input.motto !== "string") return null;
    motto = stripControlChars(input.motto).replace(/\s+/g, " ").trim();
    if (motto.length > 100) return null;
  }
  return { name, tag, motto };
}

export function validatePrivateMessage(
  value: unknown,
): { recipient: string; subject: string; body: string } | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const keys = Object.keys(input);
  if (
    keys.length !== 3 ||
    !("recipient" in input) ||
    !("subject" in input) ||
    !("body" in input)
  ) {
    return null;
  }
  if (
    typeof input.recipient !== "string" ||
    typeof input.subject !== "string" ||
    typeof input.body !== "string"
  ) {
    return null;
  }
  const recipient = stripControlChars(input.recipient).trim();
  if (recipient.length < 2 || recipient.length > 24) return null;
  const subject = stripControlChars(input.subject).replace(/\s+/g, " ").trim();
  if (subject.length < 1 || subject.length > SOCIAL.messageSubjectMax) return null;
  const body = stripControlCharsKeepNewlines(input.body).replace(/\r\n/g, "\n").trim();
  if (body.length < 1 || body.length > SOCIAL.messageBodyMax) return null;
  return { recipient, subject, body };
}

export function validateGuildDonate(value: unknown): { amount: number } | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const keys = Object.keys(input);
  if (keys.length !== 1 || keys[0] !== "amount") return null;
  if (typeof input.amount !== "number" || !Number.isInteger(input.amount)) return null;
  if (input.amount < 25 || input.amount > 1000) return null;
  return { amount: input.amount };
}
