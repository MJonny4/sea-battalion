# Design — Seebataillon Sea Chart

The application pairs a unified Harbor Portal with a working isometric sea chart rather than a marketing page: one prominent ocean coordinate table with a compact captain/session bar, explicit join/leave controls, coordinate readouts/inputs, interactive minimap, combat/ammo bar, Sea Radio chat, and a live list of connected captains.

## Visual identity

Retain the warm maritime palette established in `docs/DESIGN-REFERENCE.md`: walnut framing (`#403024`), brass edges (`#a17d44`), antique gold accents (`#d8b46f`), canvas reading surfaces (`#e8ddc7`, `#f2e8d2`), and deep teal ocean (`#0d2b32` / `#153e44`). Self-hosted `Cinzel` provides display/heading identity; `Public Sans` provides readable working copy and tabular numerals. Both fonts include their OFL licenses under `apps/game/public/fonts/`.

## Sea chart presentation

- **Isometric Orthographic Camera:** Locked `THREE.OrthographicCamera` tilted over the 2D sea table (`(x, 0, z)`), giving uniform ship scale without perspective distortion.
- **Ocean Template & Grid:** Seamless procedural canvas water texture scrolling softly with wave normal/bump shading, sector grid lines every 200 units, a brass outer map boundary, and a gold destination ring when sailing.
- **3D `.glb` Entities & Procedural Fallbacks:** Eleven Blender-authored `.glb` models in `apps/game/public/models/` (player hulls, towns/harbor anchorages, NPC raiders, sea monsters, and boss flagship) load once through the cached `GLTFLoader` registry with crisp `THREE.Sprite` nameplates (`You` marked in gold) and clean procedural Three.js blockout fallbacks. `InstancedMesh` pools render ship wakes, projectiles, splash rings, glitters, and Sunken Lockboxes.
- **No React re-render loop:** Three.js runs inside `renderer.setAnimationLoop` reading `room.current.state` directly; React owns forms, errors, roster, and accessible controls.

## Accessibility & layout

- Usable at `1440px`, `768px`, `390px`, and `320px` with zero horizontal overflow.
- Skip link, visible keyboard focus outlines, 44px minimum touch targets, arrow-key steering on the chart, coordinate form fallback if WebGL2 fails, and clear `idle` / `joining` / `connected` / `leaving` / error states.
- No timed CSS transitions, keyframes, or manual motion fixes; ship movement and wave bobbing are gameplay rendering.
