import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

export type ModelAssetId =
  | "ship_cutter"
  | "ship_corvette"
  | "ship_frigate"
  | "ship_dreadnought"
  | "town_haven"
  | "town_lantern"
  | "town_frosthelm"
  | "island_cay"
  | "island_crag"
  | "island_cove"
  | "island_cliff"
  | "island_twinpeak"
  | "npc_raider"
  | "boss_adelheid"
  | "monster_serpent"
  | "monster_octopod"
  | "monster_leviathan";

const MODEL_PATHS: Record<ModelAssetId, string> = {
  ship_cutter: "/models/ship_cutter.glb",
  ship_corvette: "/models/ship_corvette.glb",
  ship_frigate: "/models/ship_frigate.glb",
  ship_dreadnought: "/models/ship_dreadnought.glb",
  town_haven: "/models/town_haven.glb",
  town_lantern: "/models/town_lantern.glb",
  town_frosthelm: "/models/town_frosthelm.glb",
  island_cay: "/models/island_cay.glb",
  island_crag: "/models/island_crag.glb",
  island_cove: "/models/island_cove.glb",
  island_cliff: "/models/island_cliff.glb",
  island_twinpeak: "/models/island_twinpeak.glb",
  npc_raider: "/models/npc_raider.glb",
  boss_adelheid: "/models/boss_adelheid.glb",
  monster_serpent: "/models/monster_serpent.glb",
  monster_octopod: "/models/monster_octopod.glb",
  monster_leviathan: "/models/monster_leviathan.glb",
};

export interface ClonedAsset {
  group: THREE.Group;
  ownedMaterials: THREE.Material[];
}

function disposeObjectResources(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  root.traverse(child => {
    if (child instanceof THREE.Mesh) {
      geometries.add(child.geometry);
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const mat of mats) materials.add(mat);
    }
  });
  for (const geo of geometries) geo.dispose();
  for (const mat of materials) {
    for (const value of Object.values(mat)) {
      if (value instanceof THREE.Texture) value.dispose();
    }
    mat.dispose();
  }
}

export class ModelRegistry {
  private readonly loader = new GLTFLoader();
  private readonly cache = new Map<ModelAssetId, THREE.Group>();
  private readonly pending = new Map<ModelAssetId, Promise<THREE.Group | null>>();
  private disposed = false;

  async load(assetId: ModelAssetId): Promise<THREE.Group | null> {
    if (this.disposed) return null;
    const cached = this.cache.get(assetId);
    if (cached) return cached;

    const inflight = this.pending.get(assetId);
    if (inflight) return inflight;

    const promise = this.loader
      .loadAsync(MODEL_PATHS[assetId])
      .then(gltf => {
        this.pending.delete(assetId);
        if (this.disposed) {
          disposeObjectResources(gltf.scene);
          return null;
        }
        this.cache.set(assetId, gltf.scene);
        return gltf.scene;
      })
      .catch(() => {
        this.pending.delete(assetId);
        return null;
      });

    this.pending.set(assetId, promise);
    return promise;
  }

  getCached(assetId: ModelAssetId): THREE.Group | null {
    return this.cache.get(assetId) ?? null;
  }

  cloneShipAsset(prototype: THREE.Group, own: boolean): ClonedAsset {
    const group = prototype.clone(true);
    group.scale.setScalar(1.18);
    const ownedMaterials: THREE.Material[] = [];

    group.traverse(child => {
      if (!(child instanceof THREE.Mesh)) return;
      const isPennant =
        child.name.includes("Pennant") ||
        (!Array.isArray(child.material) && child.material.name === "PennantMat");
      const isTrim =
        child.name.includes("HullTrim") ||
        (!Array.isArray(child.material) && child.material.name === "HullTrim");

      if (isPennant && !Array.isArray(child.material)) {
        const mat = child.material.clone();
        if (mat instanceof THREE.MeshStandardMaterial) {
          mat.color.setHex(own ? 0xe8b954 : 0x7eb3ad);
        }
        child.material = mat;
        ownedMaterials.push(mat);
      } else if (isTrim && !Array.isArray(child.material)) {
        const mat = child.material.clone();
        if (mat instanceof THREE.MeshStandardMaterial) {
          mat.color.setHex(own ? 0xd8a84a : 0x7c8e8c);
        }
        child.material = mat;
        ownedMaterials.push(mat);
      }
    });

    return { group, ownedMaterials };
  }

  cloneNpcAsset(prototype: THREE.Group, tier: number): ClonedAsset {
    const group = prototype.clone(true);
    group.scale.setScalar(tier >= 3 ? 1.38 : tier >= 2 ? 1.22 : 1.02);
    const ownedMaterials: THREE.Material[] = [];

    group.traverse(child => {
      if (!(child instanceof THREE.Mesh)) return;
      const isPennant =
        child.name.includes("Pennant") ||
        (!Array.isArray(child.material) && child.material.name === "PennantMat");
      const isTrim =
        child.name.includes("HullTrim") ||
        (!Array.isArray(child.material) && child.material.name === "HullTrim");

      if (isPennant && !Array.isArray(child.material)) {
        const mat = child.material.clone();
        if (mat instanceof THREE.MeshStandardMaterial) {
          mat.color.setHex(tier >= 3 ? 0xff4028 : tier >= 2 ? 0xc93b2b : 0xd68c3a);
        }
        child.material = mat;
        ownedMaterials.push(mat);
      } else if (isTrim && !Array.isArray(child.material)) {
        const mat = child.material.clone();
        if (mat instanceof THREE.MeshStandardMaterial) {
          mat.color.setHex(tier >= 3 ? 0xe0b450 : tier >= 2 ? 0x3b3332 : 0x7a6552);
        }
        child.material = mat;
        ownedMaterials.push(mat);
      }
    });

    return { group, ownedMaterials };
  }

  cloneMonsterAsset(prototype: THREE.Group): ClonedAsset {
    const group = prototype.clone(true);
    group.scale.setScalar(1.15);
    return { group, ownedMaterials: [] };
  }

  dispose(): void {
    this.disposed = true;
    for (const prototype of this.cache.values()) disposeObjectResources(prototype);
    this.cache.clear();
    this.pending.clear();
  }
}
