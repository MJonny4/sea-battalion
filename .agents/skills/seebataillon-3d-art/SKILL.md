---
name: seebataillon-3d-art
description: Project-specific 3D modeling, baking, island/port variety, and Plain Three.js realism rules for Seebataillon. Use whenever building or upgrading ships, safe ports, wild islands, sea monsters, ocean water, lighting, or exporting .glb models.
---

# Seebataillon 3D Art & Environment Guide

Use this skill alongside the installed global skills (`blender-director`, `environment-artist`, `vegetation-artist`, `creature-artist`, `sculpting`, `materials`, `texture-workflow`, `isometric-style`, `realistic-style`, `export-pipeline`, `hyperrealistic3d`, `craft3d`).

## 1. Pipeline & Strict Budget

- **Blender source files:** Keep `.blend` files under `assets/blender/` (outside `public/`). Never commit `.blend1` backups.
- **Runtime assets:** Export uncompressed `.glb` models to `apps/game/public/models/`.
- **Strict CSP:** No Draco WASM CDNs, no external HDRI downloads, no `'unsafe-eval'`. Any environment maps or textures must be embedded in `.glb` or generated procedurally in Three.js.
- **Budget:** Target `60–250 KB` per `.glb` (`1,200–4,500` triangles for ships/monsters/wild islands, up to `6,000` for hero safe ports) so large sectors with 20+ islands stay crisp at 60 FPS.

## 2. World Architecture: 3 Distinct Safe Ports + Unnamed Wild Islands

- **Safe Harbor Ports (exact 3 visual archetypes):**
  1. `town_haven` — Sunlit Mediterranean/Baltic timber quay, red-terracotta roofs, stone lighthouse, moored boats.
  2. `town_lantern` — Tropical driftwood trade cay, stilt warehouses, lantern pier, lush curved palms.
  3. `town_frosthelm` — Nordic snow-capped fjord anchorage, slate gables, hearth braziers, dark pine ridges.
- **Non-Safe Wild Islands (unnamed, no safe-zone ring, no banner):**
  - Build **5+ distinct organic silhouettes** (`island_cay`, `island_crag`, `island_cove`, `island_cliff`, `island_twinpeak`) so sectors scatter varied sizes and rotations deterministically (matching the yellow island cluster rhythm on classic Seafight minimaps).
  - Never use flat cylinders, smooth domes, or bare green cones. Sculpt layered height terraces, wet darker shore sand, dry golden beach sand, mossy cliffs, and curved palm trunks with arched multi-frond crowns.
  - Collision radius must tightly match the rendered shoreline so ships stop cleanly against rocks/sand with zero invisible walls or clipping.

## 3. PBR Texture Baking & Render-Critique-Fix Loop

1. Author procedural weathered wood, dark basalt rock, layered beach sand, stitched sail canvas, and foliage variation in Blender (`5.3.1`).
2. Bake **Ambient Occlusion + Albedo + Roughness** onto `512×512` embedded image textures inside each `.glb` so lighting/crevices read rich in WebGL.
3. Preserve exact glTF pivot groups on warships (`RigFore_Group`, `RigMain_Group_*`) for live 3-stage demasting (`100%` / `≤ 50%` / `≤ 25%` HP).
4. **Render-Critique-Fix:** Render an isometric `~53°` preview via Cycles CPU (`/snap/bin/blender --background`) and inspect with `read_file` before exporting. Fix flat silhouettes, floating props, seam gaps, or toy-like colors before updating `apps/game/public/models/`.

## 4. Plain Three.js Scene Realism (`apps/game/src/SeaChart.tsx`)

- Use `ACESFilmicToneMapping`, `SRGBColorSpace`, and a procedural `PMREMGenerator` sky/sea environment map (zero external HDRs) so varnished oak hulls, brass trim, wet monsters, and coastal water catch believable specular highlights.
- Deep marine-navy ocean textures with scrolling dual normal/bump maps and subtle coastal foam rings hugging island silhouettes.
- Zero React re-renders inside the animation loop; dispose all created geometries, materials, textures, and render targets cleanly on unmount.
