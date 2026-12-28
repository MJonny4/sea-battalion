import type { IslandAssetId } from "./index.js";

export interface IslandFootprintLobe {
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

/**
 * Auto-generated exact coastline collision discs derived from each Blender island mesh.
 * Local coordinates are converted to Three.js / world space (x = blenderX, y = -blenderY).
 */
export const ISLAND_FOOTPRINTS: Record<IslandAssetId, readonly IslandFootprintLobe[]> = {
  town_haven: [
    { x: -39, y: -26, r: 162 },
    { x: 26, y: -52, r: 139 },
    { x: -65, y: 26, r: 139 },
    { x: 144, y: -26, r: 62 },
    { x: -52, y: 65, r: 115 },
    { x: -65, y: 13, r: 146 },
  ],
  town_lantern: [
    { x: 37, y: -25, r: 143 },
    { x: -75, y: -25, r: 130 },
    { x: 50, y: -12, r: 143 },
    { x: 50, y: -25, r: 143 },
    { x: -174, y: 75, r: 33 },
    { x: -37, y: -37, r: 132 },
    { x: 100, y: -37, r: 100 },
  ],
  town_frosthelm: [
    { x: -25, y: -50, r: 139 },
    { x: 100, y: 0, r: 109 },
    { x: -75, y: -25, r: 126 },
    { x: 75, y: -75, r: 95 },
    { x: -100, y: 75, r: 59 },
    { x: 100, y: 75, r: 59 },
    { x: -100, y: -25, r: 109 },
    { x: 87, y: 125, r: 26 },
  ],
  island_cay: [
    { x: 6, y: 0, r: 77 },
    { x: -24, y: 0, r: 70 },
    { x: 12, y: 0, r: 75 },
    { x: 73, y: 12, r: 29 },
    { x: -49, y: -6, r: 53 },
    { x: -6, y: -6, r: 75 },
  ],
  island_crag: [
    { x: -18, y: 6, r: 59 },
    { x: 24, y: -18, r: 55 },
    { x: -36, y: 6, r: 53 },
    { x: -55, y: 6, r: 42 },
    { x: -30, y: 6, r: 57 },
    { x: 42, y: 6, r: 35 },
  ],
  island_cove: [
    { x: -53, y: -32, r: 112 },
    { x: 53, y: -32, r: 101 },
    { x: -84, y: 0, r: 99 },
    { x: 105, y: 42, r: 63 },
    { x: -84, y: 84, r: 50 },
    { x: 0, y: -53, r: 103 },
    { x: 95, y: 0, r: 81 },
  ],
  island_cliff: [
    { x: 0, y: 0, r: 135 },
    { x: 10, y: -20, r: 130 },
    { x: -10, y: 10, r: 135 },
  ],
  island_twinpeak: [
    { x: -92, y: -31, r: 125 },
    { x: 107, y: 15, r: 111 },
    { x: -138, y: 0, r: 105 },
    { x: -61, y: -46, r: 117 },
    { x: 123, y: 31, r: 103 },
    { x: 92, y: 0, r: 114 },
  ],
};
