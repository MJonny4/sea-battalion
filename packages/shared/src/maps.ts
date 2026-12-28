import type { IslandAssetId, IslandObstacle, Point } from "./index.js";
const WORLD_WIDTH = 7800;
const WORLD_HEIGHT = 7800;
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
  { assetId: "island_cay", baseRadius: 95 },
  { assetId: "island_crag", baseRadius: 95 },
  { assetId: "island_cove", baseRadius: 165 },
  { assetId: "island_cliff", baseRadius: 160 },
  { assetId: "island_twinpeak", baseRadius: 240 },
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
  const minMargin = 340;
  const maxAttempts = targetCount * 60;

  for (let attempt = 0; attempt < maxAttempts && placed.length < targetCount; attempt++) {
    const spec = WILD_ISLAND_SPECS[Math.floor(rng() * WILD_ISLAND_SPECS.length)];
    const scale = 0.85 + rng() * 0.42;
    const collisionRadius = Math.round(spec.baseRadius * scale);
    const x = Math.round(minMargin + rng() * (WORLD_WIDTH - minMargin * 2));
    const y = Math.round(minMargin + rng() * (WORLD_HEIGHT - minMargin * 2));

    let blocked = false;
    for (const other of all()) {
      const gap = other.safeZoneRadius > 0 ? other.safeZoneRadius + 150 : other.collisionRadius + 210;
      if (Math.hypot(x - other.x, y - other.y) < collisionRadius + gap) {
        blocked = true;
        break;
      }
    }
    if (blocked) continue;

    for (const pt of keepClear) {
      if (Math.hypot(x - pt.x, y - pt.y) < collisionRadius + 220) {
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
    x: 1150,
    y: 1150,
    collisionRadius: 210,
    safeZoneRadius: 480,
  },
  {
    id: "lantern_haven",
    name: "Lantern Cay",
    assetId: "town_lantern",
    x: 6350,
    y: 2750,
    collisionRadius: 205,
    safeZoneRadius: 470,
  },
  {
    id: "frosthelm_port",
    name: "Frosthelm Quay",
    assetId: "town_frosthelm",
    x: 2450,
    y: 6550,
    collisionRadius: 205,
    safeZoneRadius: 470,
  },
];

export const MAP_1_1_ISLANDS: readonly IslandObstacle[] = [
  ...MAP_1_1_SAFE_PORTS,
  ...generateWildIslands("1-1", 11078, 34, MAP_1_1_SAFE_PORTS, [
    { x: 840, y: 1380 },
    { x: 1460, y: 780 },
    { x: 1620, y: 1220 },
    { x: 1280, y: 1640 },
    { x: 1780, y: 920 },
    { x: 1690, y: 1580 },
    { x: 7580, y: 3900 },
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
        x: 7580,
        y: 3900,
        radius: 80,
        targetMapId: "1-2",
        arrivalX: 200,
        arrivalY: 1560,
      },
    ],
    npcs: [
      // Nearby starter encounters around Port Alder (enter/exit player vision immediately)
      {
        id: "npc_skiff_1",
        archetype: "reef_skiff",
        home: { x: 1120, y: 1620 },
        waypoints: [
          { x: 1020, y: 1640 },
          { x: 1260, y: 1680 },
          { x: 1160, y: 1560 },
        ],
      },
      {
        id: "npc_skiff_2",
        archetype: "reef_skiff",
        home: { x: 740, y: 980 },
        waypoints: [
          { x: 660, y: 940 },
          { x: 780, y: 1080 },
          { x: 680, y: 1180 },
        ],
      },
      {
        id: "npc_raider_1",
        archetype: "salt_raider",
        home: { x: 1620, y: 1220 },
        waypoints: [
          { x: 1560, y: 1120 },
          { x: 1740, y: 1240 },
          { x: 1600, y: 1360 },
        ],
      },
      {
        id: "npc_raider_2",
        archetype: "salt_raider",
        home: { x: 1480, y: 1760 },
        waypoints: [
          { x: 1400, y: 1700 },
          { x: 1640, y: 1760 },
          { x: 1500, y: 1880 },
        ],
      },
      // Distributed open-sea patrols across AA-CZ
      {
        id: "npc_skiff_3",
        archetype: "reef_skiff",
        home: { x: 2650, y: 1500 },
        waypoints: [{ x: 2500, y: 1400 }, { x: 2820, y: 1560 }, { x: 2620, y: 1700 }],
      },
      {
        id: "npc_skiff_4",
        archetype: "reef_skiff",
        home: { x: 3500, y: 2400 },
        waypoints: [{ x: 3340, y: 2300 }, { x: 3680, y: 2460 }, { x: 3480, y: 2620 }],
      },
      {
        id: "npc_raider_3",
        archetype: "salt_raider",
        home: { x: 4650, y: 1950 },
        waypoints: [{ x: 4500, y: 1850 }, { x: 4840, y: 2020 }, { x: 4620, y: 2150 }],
      },
      {
        id: "npc_raider_4",
        archetype: "salt_raider",
        home: { x: 5400, y: 3100 },
        waypoints: [{ x: 5250, y: 2980 }, { x: 5580, y: 3180 }, { x: 5360, y: 3320 }],
      },
      {
        id: "npc_skiff_5",
        archetype: "reef_skiff",
        home: { x: 2150, y: 3850 },
        waypoints: [{ x: 1980, y: 3760 }, { x: 2340, y: 3920 }, { x: 2120, y: 4080 }],
      },
      {
        id: "npc_raider_5",
        archetype: "salt_raider",
        home: { x: 3850, y: 4250 },
        waypoints: [{ x: 3680, y: 4120 }, { x: 4060, y: 4320 }, { x: 3840, y: 4480 }],
      },
      {
        id: "npc_skiff_6",
        archetype: "reef_skiff",
        home: { x: 5750, y: 4850 },
        waypoints: [{ x: 5600, y: 4720 }, { x: 5950, y: 4940 }, { x: 5720, y: 5100 }],
      },
      {
        id: "npc_raider_6",
        archetype: "salt_raider",
        home: { x: 4350, y: 5950 },
        waypoints: [{ x: 4200, y: 5820 }, { x: 4520, y: 6040 }, { x: 4320, y: 6180 }],
      },
      {
        id: "npc_skiff_7",
        archetype: "reef_skiff",
        home: { x: 1650, y: 5650 },
        waypoints: [{ x: 1500, y: 5540 }, { x: 1840, y: 5720 }, { x: 1620, y: 5880 }],
      },
      {
        id: "npc_raider_7",
        archetype: "salt_raider",
        home: { x: 6450, y: 6350 },
        waypoints: [{ x: 6300, y: 6220 }, { x: 6620, y: 6420 }, { x: 6400, y: 6580 }],
      },
    ],
    monsters: [
      {
        id: "monster_serpent_1",
        archetype: "kelp_stalker",
        home: { x: 1220, y: 1540 },
        waypoints: [
          { x: 1120, y: 1580 },
          { x: 1320, y: 1520 },
          { x: 1260, y: 1680 },
        ],
      },
      {
        id: "monster_serpent_2",
        archetype: "kelp_stalker",
        home: { x: 1560, y: 1020 },
        waypoints: [
          { x: 1480, y: 960 },
          { x: 1680, y: 1060 },
          { x: 1560, y: 1140 },
        ],
      },
      {
        id: "monster_serpent_3",
        archetype: "kelp_stalker",
        home: { x: 2850, y: 2150 },
        waypoints: [{ x: 2700, y: 2050 }, { x: 3000, y: 2220 }, { x: 2820, y: 2350 }],
      },
      {
        id: "monster_serpent_4",
        archetype: "kelp_stalker",
        home: { x: 4250, y: 1450 },
        waypoints: [{ x: 4100, y: 1350 }, { x: 4400, y: 1520 }, { x: 4220, y: 1660 }],
      },
      {
        id: "monster_serpent_5",
        archetype: "kelp_stalker",
        home: { x: 5850, y: 1950 },
        waypoints: [{ x: 5700, y: 1850 }, { x: 6020, y: 2020 }, { x: 5820, y: 2160 }],
      },
      {
        id: "monster_serpent_6",
        archetype: "kelp_stalker",
        home: { x: 1950, y: 3150 },
        waypoints: [{ x: 1800, y: 3050 }, { x: 2100, y: 3220 }, { x: 1920, y: 3360 }],
      },
      {
        id: "monster_serpent_7",
        archetype: "kelp_stalker",
        home: { x: 4950, y: 3950 },
        waypoints: [{ x: 4800, y: 3850 }, { x: 5120, y: 4020 }, { x: 4920, y: 4160 }],
      },
      {
        id: "monster_serpent_8",
        archetype: "kelp_stalker",
        home: { x: 3250, y: 5250 },
        waypoints: [{ x: 3100, y: 5150 }, { x: 3420, y: 5320 }, { x: 3220, y: 5460 }],
      },
      {
        id: "monster_serpent_9",
        archetype: "kelp_stalker",
        home: { x: 5350, y: 6150 },
        waypoints: [{ x: 5200, y: 6050 }, { x: 5520, y: 6220 }, { x: 5320, y: 6360 }],
      },
      {
        id: "monster_serpent_10",
        archetype: "kelp_stalker",
        home: { x: 1550, y: 6950 },
        waypoints: [{ x: 1400, y: 6850 }, { x: 1720, y: 7020 }, { x: 1520, y: 7160 }],
      },
    ],
    glitters: [
      { x: 960, y: 1260 },
      { x: 760, y: 1460 },
      { x: 1060, y: 1520 },
      { x: 1380, y: 1340 },
      { x: 1540, y: 1480 },
      { x: 1780, y: 1120 },
      { x: 2240, y: 1180 },
      { x: 2920, y: 1680 },
      { x: 3640, y: 1240 },
      { x: 4380, y: 1960 },
      { x: 5120, y: 1540 },
      { x: 5840, y: 2420 },
      { x: 1860, y: 2740 },
      { x: 2780, y: 3180 },
      { x: 3820, y: 2980 },
      { x: 4680, y: 3560 },
      { x: 6080, y: 3920 },
      { x: 6920, y: 3480 },
      { x: 1420, y: 4580 },
      { x: 2560, y: 4860 },
      { x: 3740, y: 5040 },
      { x: 4940, y: 5260 },
      { x: 6220, y: 5420 },
      { x: 3520, y: 6680 },
    ],
    admiralSpawn: {
      archetype: "admiral_haven",
      killsRequired: 5,
      home: { x: 2100, y: 1350 },
      waypoints: [
        { x: 1980, y: 1260 },
        { x: 2280, y: 1420 },
        { x: 2080, y: 1580 },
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
