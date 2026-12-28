import type { IslandAssetId, IslandObstacle, Point } from "./index.js";
import type { MonsterArchetypeId, NpcArchetypeId } from "./combat.js";

export type MapId = "1-1" | "1-2" | "2-1" | "2-2" | "3-1";
export type PvpMode = "none" | "full";

export interface MapPortal {
  id: string;
  label: string;
  x: number;
  y: number;
  radius: number;
  targetMapId: MapId;
  arrivalX: number;
  arrivalY: number;
}

export interface MapNpcSpawn {
  id: string;
  archetype: NpcArchetypeId;
  home: Point;
  waypoints: readonly Point[];
}

export interface MapMonsterSpawn {
  id: string;
  archetype: MonsterArchetypeId;
  home: Point;
  waypoints: readonly Point[];
}

export interface TerritoryOutpost {
  id: string;
  name: string;
  x: number;
  y: number;
  captureRadius: number;
}

export interface EventBossSpawn {
  home: Point;
  waypoints: readonly Point[];
}

export interface AdmiralSpawnConfig {
  archetype: NpcArchetypeId;
  killsRequired: number;
  home: Point;
  waypoints: readonly Point[];
}

export interface SeaMapDefinition {
  id: MapId;
  code: string;
  name: string;
  region: string;
  pvpMode: PvpMode;
  waterTintHex: number;
  glitterGoldRange: readonly [number, number];
  islands: readonly IslandObstacle[];
  portals: readonly MapPortal[];
  territory?: TerritoryOutpost;
  eventBossArchetype?: NpcArchetypeId;
  eventBossSpawn?: EventBossSpawn;
  admiralSpawn?: AdmiralSpawnConfig;
  npcs: readonly MapNpcSpawn[];
  monsters: readonly MapMonsterSpawn[];
  glitters: readonly Point[];
  lockboxes?: readonly Point[];
}

const WILD_ISLAND_SPECS: readonly { assetId: IslandAssetId; baseRadius: number }[] = [
  { assetId: "island_cay", baseRadius: 56 },
  { assetId: "island_crag", baseRadius: 54 },
  { assetId: "island_cove", baseRadius: 96 },
  { assetId: "island_cliff", baseRadius: 92 },
  { assetId: "island_twinpeak", baseRadius: 140 },
];

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}

function generateWildIslands(
  mapId: MapId,
  seed: number,
  targetCount: number,
  safeIslands: readonly IslandObstacle[],
  keepClear: readonly Point[],
): IslandObstacle[] {
  const rng = createSeededRng(seed);
  const placed: IslandObstacle[] = [];
  const all = () => [...safeIslands, ...placed];
  const minMargin = 200;
  const maxAttempts = targetCount * 45;

  for (let attempt = 0; attempt < maxAttempts && placed.length < targetCount; attempt++) {
    const spec = WILD_ISLAND_SPECS[Math.floor(rng() * WILD_ISLAND_SPECS.length)];
    const scale = 0.8 + rng() * 0.42;
    const collisionRadius = Math.round(spec.baseRadius * scale);
    const x = Math.round(minMargin + rng() * (3840 - minMargin * 2));
    const y = Math.round(minMargin + rng() * (3120 - minMargin * 2));

    let blocked = false;
    for (const other of all()) {
      const gap = other.safeZoneRadius > 0 ? other.safeZoneRadius + 90 : other.collisionRadius + 130;
      if (Math.hypot(x - other.x, y - other.y) < collisionRadius + gap) {
        blocked = true;
        break;
      }
    }
    if (blocked) continue;

    for (const pt of keepClear) {
      if (Math.hypot(x - pt.x, y - pt.y) < collisionRadius + 145) {
        blocked = true;
        break;
      }
    }
    if (blocked) continue;

    placed.push({
      id: `wild_${mapId}_${placed.length + 1}`,
      name: "",
      assetId: spec.assetId,
      x,
      y,
      collisionRadius,
      safeZoneRadius: 0,
      scale: Number(scale.toFixed(2)),
      rotation: Number((rng() * Math.PI * 2).toFixed(2)),
    });
  }
  return placed;
}

const MAP_1_1_SAFE_PORTS: readonly IslandObstacle[] = [
  {
    id: "port_alder",
    name: "Port Alder",
    assetId: "town_haven",
    x: 520,
    y: 520,
    collisionRadius: 105,
    safeZoneRadius: 270,
  },
  {
    id: "lantern_haven",
    name: "Lantern Cay",
    assetId: "town_lantern",
    x: 3180,
    y: 1220,
    collisionRadius: 100,
    safeZoneRadius: 260,
  },
  {
    id: "frosthelm_port",
    name: "Frosthelm Quay",
    assetId: "town_frosthelm",
    x: 1280,
    y: 2640,
    collisionRadius: 100,
    safeZoneRadius: 260,
  },
];

export const MAP_1_1_ISLANDS: readonly IslandObstacle[] = [
  ...MAP_1_1_SAFE_PORTS,
  ...generateWildIslands("1-1", 11011, 20, MAP_1_1_SAFE_PORTS, [
    { x: 380, y: 740 },
    { x: 760, y: 260 },
    { x: 860, y: 520 },
    { x: 940, y: 760 },
    { x: 1260, y: 300 },
    { x: 1320, y: 760 },
    { x: 3720, y: 1560 },
  ]),
];

export const MAPS: Record<MapId, SeaMapDefinition> = {
  "1-1": {
    id: "1-1",
    code: "1/1",
    name: "Haven Reach",
    region: "Gold Coast",
    pvpMode: "none",
    waterTintHex: 0x165a8a,
    glitterGoldRange: [15, 25],
    islands: MAP_1_1_ISLANDS,
    portals: [
      {
        id: "gate_1_1_east",
        label: "East Gate → 1/2 Driftwood Shoals",
        x: 3720,
        y: 1560,
        radius: 64,
        targetMapId: "1-2",
        arrivalX: 200,
        arrivalY: 1560,
      },
    ],
    npcs: [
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
    ],
    monsters: [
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
    ],
    glitters: [
      { x: 660, y: 420 },
      { x: 740, y: 680 },
      { x: 1020, y: 300 },
      { x: 1080, y: 660 },
      { x: 1360, y: 520 },
      { x: 1460, y: 240 },
      { x: 1440, y: 820 },
      { x: 880, y: 180 },
    ],
    admiralSpawn: {
      archetype: "admiral_haven",
      killsRequired: 5,
      home: { x: 1120, y: 420 },
      waypoints: [
        { x: 1040, y: 360 },
        { x: 1220, y: 460 },
        { x: 1100, y: 560 },
      ],
    },
  },

  "1-2": {
    id: "1-2",
    code: "1/2",
    name: "Driftwood Shoals",
    region: "Storm Reef",
    pvpMode: "none",
    waterTintHex: 0x1f6fa6,
    glitterGoldRange: [25, 40],
    islands: [
      {
        id: "lantern_cay",
        name: "Lantern Cay",
        assetId: "town_haven",
        x: 260,
        y: 240,
        collisionRadius: 74,
        safeZoneRadius: 195,
      },
    ],
    portals: [
      {
        id: "gate_1_2_west",
        label: "West Gate → 1/1 Haven Reach",
        x: 70,
        y: 500,
        radius: 64,
        targetMapId: "1-1",
        arrivalX: 1400,
        arrivalY: 500,
      },
      {
        id: "gate_1_2_south",
        label: "South Gate → 2/1 Marrow Sound",
        x: 800,
        y: 930,
        radius: 64,
        targetMapId: "2-1",
        arrivalX: 800,
        arrivalY: 180,
      },
    ],
    npcs: [
      {
        id: "npc_brig_1",
        archetype: "red_brig",
        home: { x: 680, y: 280 },
        waypoints: [
          { x: 620, y: 220 },
          { x: 800, y: 270 },
          { x: 700, y: 370 },
        ],
      },
      {
        id: "npc_brig_2",
        archetype: "red_brig",
        home: { x: 520, y: 720 },
        waypoints: [
          { x: 440, y: 690 },
          { x: 620, y: 760 },
          { x: 520, y: 640 },
        ],
      },
      {
        id: "npc_schooner_1",
        archetype: "blackwake_schooner",
        home: { x: 1200, y: 280 },
        waypoints: [
          { x: 1120, y: 220 },
          { x: 1320, y: 300 },
          { x: 1210, y: 400 },
        ],
      },
      {
        id: "npc_schooner_2",
        archetype: "blackwake_schooner",
        home: { x: 1280, y: 740 },
        waypoints: [
          { x: 1180, y: 690 },
          { x: 1380, y: 750 },
          { x: 1260, y: 840 },
        ],
      },
    ],
    monsters: [
      {
        id: "monster_shoals_kelp",
        archetype: "kelp_stalker",
        home: { x: 780, y: 540 },
        waypoints: [
          { x: 720, y: 500 },
          { x: 860, y: 560 },
          { x: 780, y: 620 },
        ],
      },
      {
        id: "monster_shoals_maw",
        archetype: "tideback_maw",
        home: { x: 1140, y: 520 },
        waypoints: [
          { x: 1060, y: 460 },
          { x: 1240, y: 540 },
          { x: 1120, y: 600 },
        ],
      },
    ],
    glitters: [
      { x: 540, y: 420 },
      { x: 640, y: 600 },
      { x: 960, y: 260 },
      { x: 1040, y: 740 },
      { x: 1380, y: 500 },
      { x: 1460, y: 260 },
      { x: 1440, y: 800 },
      { x: 820, y: 180 },
    ],
    admiralSpawn: {
      archetype: "admiral_haven",
      killsRequired: 5,
      home: { x: 980, y: 520 },
      waypoints: [
        { x: 880, y: 440 },
        { x: 1080, y: 500 },
        { x: 980, y: 620 },
      ],
    },
  },

  "2-1": {
    id: "2-1",
    code: "2/1",
    name: "Marrow Sound",
    region: "Fog Coast",
    pvpMode: "full",
    waterTintHex: 0x465c44,
    glitterGoldRange: [35, 55],
    islands: [
      {
        id: "northgate_quay",
        name: "Northgate Quay",
        assetId: "town_haven",
        x: 1320,
        y: 240,
        collisionRadius: 74,
        safeZoneRadius: 195,
      },
    ],
    portals: [
      {
        id: "gate_2_1_north",
        label: "North Gate → 1/2 Driftwood Shoals",
        x: 800,
        y: 70,
        radius: 64,
        targetMapId: "1-2",
        arrivalX: 800,
        arrivalY: 810,
      },
      {
        id: "gate_2_1_east",
        label: "East Gate → 2/2 Ironwake Channel",
        x: 1530,
        y: 500,
        radius: 64,
        targetMapId: "2-2",
        arrivalX: 180,
        arrivalY: 500,
      },
    ],
    territory: {
      id: "marrow_beacon",
      name: "Sovereign Shoal Beacon",
      x: 800,
      y: 500,
      captureRadius: 115,
    },
    eventBossSpawn: {
      home: { x: 800, y: 700 },
      waypoints: [
        { x: 640, y: 660 },
        { x: 960, y: 660 },
        { x: 800, y: 780 },
      ],
    },
    admiralSpawn: {
      archetype: "admiral_ironwake",
      killsRequired: 5,
      home: { x: 560, y: 540 },
      waypoints: [
        { x: 460, y: 460 },
        { x: 660, y: 560 },
        { x: 520, y: 640 },
      ],
    },
    npcs: [
      {
        id: "npc_patrol_1",
        archetype: "admiralty_patrol",
        home: { x: 420, y: 340 },
        waypoints: [
          { x: 320, y: 260 },
          { x: 560, y: 320 },
          { x: 440, y: 460 },
        ],
      },
      {
        id: "npc_patrol_2",
        archetype: "admiralty_patrol",
        home: { x: 1180, y: 720 },
        waypoints: [
          { x: 1080, y: 660 },
          { x: 1320, y: 720 },
          { x: 1200, y: 840 },
        ],
      },
      {
        id: "npc_marrow_raider_1",
        archetype: "salt_raider",
        home: { x: 420, y: 740 },
        waypoints: [
          { x: 320, y: 680 },
          { x: 560, y: 780 },
          { x: 400, y: 860 },
        ],
      },
      {
        id: "npc_marrow_raider_2",
        archetype: "salt_raider",
        home: { x: 960, y: 420 },
        waypoints: [
          { x: 880, y: 380 },
          { x: 1040, y: 460 },
          { x: 920, y: 520 },
        ],
      },
    ],
    monsters: [
      {
        id: "monster_marrow_maw_1",
        archetype: "tideback_maw",
        home: { x: 640, y: 540 },
        waypoints: [
          { x: 560, y: 500 },
          { x: 740, y: 580 },
          { x: 640, y: 640 },
        ],
      },
      {
        id: "monster_marrow_maw_2",
        archetype: "tideback_maw",
        home: { x: 1240, y: 520 },
        waypoints: [
          { x: 1160, y: 480 },
          { x: 1360, y: 540 },
          { x: 1260, y: 600 },
        ],
      },
    ],
    glitters: [
      { x: 260, y: 260 },
      { x: 320, y: 580 },
      { x: 620, y: 260 },
      { x: 780, y: 780 },
      { x: 1060, y: 260 },
      { x: 1420, y: 620 },
      { x: 1420, y: 840 },
      { x: 900, y: 640 },
    ],
  },

  "2-2": {
    id: "2-2",
    code: "2/2",
    name: "Ironwake Channel",
    region: "Ice Fjords",
    pvpMode: "full",
    waterTintHex: 0x1d527a,
    glitterGoldRange: [45, 70],
    islands: [
      {
        id: "frosthelm_anchorage",
        name: "Frosthelm Anchorage",
        assetId: "town_frosthelm",
        x: 280,
        y: 250,
        collisionRadius: 74,
        safeZoneRadius: 195,
      },
    ],
    portals: [
      {
        id: "gate_2_2_west",
        label: "West Gate → 2/1 Marrow Sound",
        x: 70,
        y: 500,
        radius: 64,
        targetMapId: "2-1",
        arrivalX: 1400,
        arrivalY: 500,
      },
      {
        id: "gate_2_2_east",
        label: "East Gate → 3/1 The Cauldron",
        x: 1530,
        y: 500,
        radius: 64,
        targetMapId: "3-1",
        arrivalX: 180,
        arrivalY: 500,
      },
    ],
    territory: {
      id: "frosthelm_watch",
      name: "Frosthelm Watch",
      x: 820,
      y: 560,
      captureRadius: 115,
    },
    npcs: [
      {
        id: "npc_escort_1",
        archetype: "ironclad_escort",
        home: { x: 680, y: 220 },
        waypoints: [
          { x: 600, y: 180 },
          { x: 780, y: 230 },
          { x: 660, y: 260 },
        ],
      },
      {
        id: "npc_escort_2",
        archetype: "ironclad_escort",
        home: { x: 1180, y: 780 },
        waypoints: [
          { x: 1080, y: 750 },
          { x: 1280, y: 790 },
          { x: 1180, y: 840 },
        ],
      },
      {
        id: "npc_i_patrol_1",
        archetype: "admiralty_patrol",
        home: { x: 520, y: 800 },
        waypoints: [
          { x: 420, y: 760 },
          { x: 640, y: 820 },
          { x: 500, y: 860 },
        ],
      },
      {
        id: "npc_i_patrol_2",
        archetype: "admiralty_patrol",
        home: { x: 1220, y: 210 },
        waypoints: [
          { x: 1120, y: 170 },
          { x: 1320, y: 220 },
          { x: 1200, y: 255 },
        ],
      },
    ],
    monsters: [
      {
        id: "monster_octopod_1",
        archetype: "abyssal_octopod",
        home: { x: 960, y: 260 },
        waypoints: [
          { x: 880, y: 220 },
          { x: 1040, y: 290 },
          { x: 940, y: 350 },
        ],
      },
      {
        id: "monster_octopod_2",
        archetype: "abyssal_octopod",
        home: { x: 880, y: 800 },
        waypoints: [
          { x: 780, y: 760 },
          { x: 980, y: 820 },
          { x: 880, y: 720 },
        ],
      },
    ],
    glitters: [
      { x: 480, y: 480 },
      { x: 740, y: 200 },
      { x: 1020, y: 520 },
      { x: 1360, y: 320 },
      { x: 1380, y: 700 },
      { x: 640, y: 840 },
    ],
    lockboxes: [
      { x: 640, y: 280 },
      { x: 1180, y: 760 },
    ],
    admiralSpawn: {
      archetype: "admiral_ironwake",
      killsRequired: 5,
      home: { x: 1080, y: 420 },
      waypoints: [
        { x: 980, y: 360 },
        { x: 1180, y: 440 },
        { x: 1060, y: 540 },
      ],
    },
  },

  "3-1": {
    id: "3-1",
    code: "3/1",
    name: "The Cauldron",
    region: "Deep Sea",
    pvpMode: "full",
    waterTintHex: 0x2f3b31,
    glitterGoldRange: [65, 95],
    islands: [],
    portals: [
      {
        id: "gate_3_1_west",
        label: "West Gate → 2/2 Ironwake Channel",
        x: 70,
        y: 500,
        radius: 64,
        targetMapId: "2-2",
        arrivalX: 1400,
        arrivalY: 500,
      },
    ],
    eventBossArchetype: "ashen_adelheid",
    eventBossSpawn: {
      home: { x: 960, y: 460 },
      waypoints: [
        { x: 820, y: 340 },
        { x: 1120, y: 460 },
        { x: 960, y: 620 },
      ],
    },
    npcs: [
      {
        id: "npc_cauldron_escort_1",
        archetype: "ironclad_escort",
        home: { x: 580, y: 260 },
        waypoints: [
          { x: 480, y: 220 },
          { x: 680, y: 280 },
          { x: 560, y: 360 },
        ],
      },
      {
        id: "npc_cauldron_escort_2",
        archetype: "ironclad_escort",
        home: { x: 620, y: 760 },
        waypoints: [
          { x: 520, y: 700 },
          { x: 740, y: 790 },
          { x: 600, y: 840 },
        ],
      },
    ],
    monsters: [
      {
        id: "monster_cauldron_octopod",
        archetype: "abyssal_octopod",
        home: { x: 1260, y: 280 },
        waypoints: [
          { x: 1180, y: 220 },
          { x: 1360, y: 300 },
          { x: 1260, y: 380 },
        ],
      },
      {
        id: "monster_cauldron_leviathan",
        archetype: "frostback_leviathan",
        home: { x: 1240, y: 740 },
        waypoints: [
          { x: 1120, y: 680 },
          { x: 1360, y: 760 },
          { x: 1240, y: 840 },
        ],
      },
    ],
    glitters: [
      { x: 340, y: 280 },
      { x: 360, y: 720 },
      { x: 780, y: 200 },
      { x: 820, y: 800 },
      { x: 1420, y: 340 },
      { x: 1420, y: 680 },
    ],
    lockboxes: [
      { x: 720, y: 500 },
      { x: 1360, y: 500 },
    ],
  },
};

export const MAP_IDS: readonly MapId[] = ["1-1", "1-2", "2-1", "2-2", "3-1"] as const;

export function isValidMapId(value: unknown): value is MapId {
  return (
    value === "1-1" ||
    value === "1-2" ||
    value === "2-1" ||
    value === "2-2" ||
    value === "3-1"
  );
}

export function roomNameForMap(mapId: MapId): string {
  return mapId === "1-1" ? "sea" : `sea_${mapId}`;
}

export function arrivalPointForMap(targetMapId: MapId, fromMapId: unknown): Point | null {
  if (!isValidMapId(fromMapId)) return null;
  const origin = MAPS[fromMapId];
  const portal = origin.portals.find(p => p.targetMapId === targetMapId);
  if (!portal) return null;
  return { x: portal.arrivalX, y: portal.arrivalY };
}
