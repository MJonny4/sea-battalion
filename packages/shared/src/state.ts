import { schema, t, type SchemaType } from "@colyseus/schema";

// https://docs.colyseus.io/state/schema#defining-a-schema-structure
export const Ship = schema({
  name: t.string().default(""),
  shipAssetId: t.string().default("ship_cutter"),
  guildTag: t.string().default(""),
  x: t.number().default(200),
  y: t.number().default(500),
  destinationX: t.number().default(200),
  destinationY: t.number().default(500),
  hp: t.number().default(120),
  maxHp: t.number().default(120),
  vp: t.number().default(0),
  maxVp: t.number().default(0),
  gold: t.number().default(0),
  doubloons: t.number().default(0),
  xp: t.number().default(0),
  rank: t.number().default(1),
  targetId: t.string().default(""),
  combatMode: t.string().default("none"),
  ammoType: t.string().default("round_shot"),
  harpoonType: t.string().default("copper_harpoon"),
  chainShotCount: t.number().default(0),
  grapeshotCount: t.number().default(0),
  incendiaryShotCount: t.number().default(0),
  apShotCount: t.number().default(0),
  hollowShotCount: t.number().default(0),
  frostflameShotCount: t.number().default(0),
  shrapnelShotCount: t.number().default(0),
  wardbreakerShotCount: t.number().default(0),
  repairShotCount: t.number().default(0),
  leadHarpoonCount: t.number().default(0),
  barbedHarpoonCount: t.number().default(0),
  ironHarpoonCount: t.number().default(0),
  steelHarpoonCount: t.number().default(0),
  gunpowderCount: t.number().default(0),
  armorPlatesCount: t.number().default(0),
  swiftwindCount: t.number().default(0),
  patchCount: t.number().default(0),
  rocketCount: t.number().default(0),
  mineCount: t.number().default(0),
  activeBuffs: t.string().default(""),
  salvageKeys: t.number().default(0),
  marines: t.number().default(0),
  visionRange: t.number().default(520),
  repairing: t.boolean().default(false),
  kills: t.number().default(0),
}, "Ship");
export type Ship = SchemaType<typeof Ship>;

export const NpcShip = schema({
  id: t.string().default(""),
  archetype: t.string().default("reef_skiff"),
  name: t.string().default("Reef Skiff"),
  assetId: t.string().default("npc_raider"),
  tier: t.number().default(1),
  x: t.number().default(800),
  y: t.number().default(300),
  destinationX: t.number().default(800),
  destinationY: t.number().default(300),
  hp: t.number().default(75),
  maxHp: t.number().default(75),
  aggressive: t.boolean().default(false),
  targetSessionId: t.string().default(""),
}, "NpcShip");
export type NpcShip = SchemaType<typeof NpcShip>;

export const SeaMonster = schema({
  id: t.string().default(""),
  archetype: t.string().default("kelp_stalker"),
  name: t.string().default("Kelp Stalker"),
  assetId: t.string().default("monster_serpent"),
  x: t.number().default(900),
  y: t.number().default(520),
  destinationX: t.number().default(900),
  destinationY: t.number().default(520),
  hp: t.number().default(110),
  maxHp: t.number().default(110),
  targetSessionId: t.string().default(""),
}, "SeaMonster");
export type SeaMonster = SchemaType<typeof SeaMonster>;

export const Glitter = schema({
  id: t.string().default(""),
  kind: t.string().default("drift"),
  x: t.number().default(700),
  y: t.number().default(400),
  gold: t.number().default(20),
}, "Glitter");
export type Glitter = SchemaType<typeof Glitter>;

export const IslandTower = schema({
  id: t.string().default(""),
  territoryId: t.string().default(""),
  slot: t.number().default(0),
  towerType: t.string().default("balanced"),
  guildId: t.string().default(""),
  guildTag: t.string().default(""),
  x: t.number().default(0),
  y: t.number().default(0),
  hp: t.number().default(280),
  maxHp: t.number().default(280),
}, "IslandTower");
export type IslandTower = SchemaType<typeof IslandTower>;

export const SeaMine = schema({
  id: t.string().default(""),
  ownerSessionId: t.string().default(""),
  ownerGuildId: t.string().default(""),
  x: t.number().default(0),
  y: t.number().default(0),
}, "SeaMine");
export type SeaMine = SchemaType<typeof SeaMine>;

export const SeaState = schema({
  mapId: t.string().default("1-1"),
  pvpMode: t.string().default("none"),
  territoryOwnerTag: t.string().default(""),
  territoryOwnerName: t.string().default(""),
  territoryProgress: t.number().default(0),
  territoryContenderTag: t.string().default(""),
  ships: t.map(Ship).view(),
  npcs: t.map(NpcShip).view(),
  monsters: t.map(SeaMonster).view(),
  glitters: t.map(Glitter).view(),
  towers: t.map(IslandTower).view(),
  mines: t.map(SeaMine).view(),
}, "SeaState");
export type SeaState = SchemaType<typeof SeaState>;
