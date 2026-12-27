# Seebataillon — Master Architecture & Development Plan

**Status:** Approved (27 December 2026) — Active Master Plan.

**Single active codebase:** `/home/ion/Projects/seebataillon`. The previous nested workspace and Astro/Alpine/Phaser application were cleared; reusable original artwork, fonts, licenses, specifications, and design tokens remain retained under `assets/reference/harbor/`, `docs/specifications/`, `docs/assets/`, and `docs/DESIGN-REFERENCE.md`.

---

## 1. Core Concept (Classic Seafight Model)

Seebataillon separates the authoritative 2D sea simulation from the 3D presentation and unified web interface:

- **2D Authoritative Coordinate Table (Server & Shared Rules):** Every sea map (`1/1`, `1/2`, `2/1`, …) is a flat 2D coordinate table `(x, y)` with sector grid coordinates, island/town collision footprints, safe-zone rings, cannon range and reload rules, NPC/monster AI, glitters/loot drops, and map borders.
- **3D Entities on a 2D Ocean Template (Client):** Real-time 3D `.glb` models (ships, towns/harbor islands, sea monsters) rendered in **Plain Three.js** over a flat tiled ocean plane with animated water normals and a crisp coordinate grid, viewed through a locked isometric `THREE.OrthographicCamera`.
- **Unified Web UI (Harbor + Sea HUD):** One **React 19 + Vite + Tailwind CSS** application owns both the Harbor portal screens and the Sea Chart HUD, menus, forms, and accessible controls.

---

## 2. Stack & Ownership Boundaries

| Layer | Technology & Location | Responsibility & Boundaries |
| :--- | :--- | :--- |
| **Shared Rules & Protocol** | TypeScript + `@colyseus/schema` (`packages/shared`) | Protocol definitions, replicated state (`Ship`, `SeaState` in `packages/shared/src/state.ts`), coordinate and movement/combat rules (`SEA`, `destination`, `stepMovement` in `packages/shared/src/index.ts`), and typed Asset Registry IDs. Browser-safe with zero backend imports. |
| **Authoritative Backend** | Node 24+ + Express 5 + Colyseus (`apps/backend`) | Rooms (`SeaRoom` in `apps/backend/src/SeaRoom.ts`), HTTP/CSP headers (`apps/backend/src/server.ts`), WebSockets, and validation. Runs a 50ms simulation tick (`SEA.tickMs`), 100ms state patches (`SEA.patchMs`), 100ms clamped delta (`SEA.maximumStepMs`), 1024-byte WebSocket payload cap, and rate-limited messages. Server is 100% authoritative; live room state stays in RAM (never put database calls in the simulation tick). |
| **Frontend UI (Harbor & HUD)** | React 19 + Vite + Tailwind CSS (`apps/game`) | Authentication/session, Harbor screens, Sea HUD, coordinate readout, minimap, target panel, accessible keyboard and text alternatives, and `room: RefObject<GameRoom \| null>`. Never stores per-frame entity positions in React state. |
| **3D Sea Renderer** | **Plain `three`** (`three` + `@types/three`) in `apps/game/src/SeaChart.tsx` | Dedicated canvas controller replacing PixiJS. Reads `room.current.state` directly inside `renderer.setAnimationLoop` with frame `delta` interpolation — zero React re-renders per frame. |
| **3D Asset Authoring** | Local **Blender** (via Blender Lab MCP) | Authors, cleans, scales, and exports binary `.glb` assets into `apps/game/public/models/`. Source `.blend` files live outside `public/` (e.g., `assets/blender/`). |
| **Persistence** | Node 24+ built-in `node:sqlite` (`apps/backend/src/db.ts`) | WAL-mode file persistence flushed outside the 50ms simulation tick (3s interval, `onLeave`, `onDispose`). Use isolated `:memory:` or temp SQLite stores in tests. Never touch the legacy Docker project `new` or external volume `new_mongo-data`. |

---

## 3. Three.js Technical Specification (Verified Pre-Build Decisions)

### Coordinate System & Camera
- **World mapping:** Server 2D `(x, y)` maps directly to Three.js world `(x, 0, z)` (`+Y` is up; sea level is always `y = 0`).
- **Camera:** Locked `THREE.OrthographicCamera` framed by `frustumSize * aspect` at an isometric offset looking at the player's ship (or the sea center when spectating). Supports clamped zoom without perspective distortion or uneven edge scaling.

### Input & Picking
- **Click-to-sail:** `THREE.Raycaster.setFromCamera(ndcPointer, camera)` intersected against an analytical sea plane (`new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)`) via `raycaster.ray.intersectPlane(seaPlane, hit)`. Sends validated 2D `{ x: hit.x, y: hit.z }` to the Colyseus `moveTo` message.
- **Entity targeting:** Picking enemy ships, sea monsters, glitters, or towns raycasts against lightweight hitbox proxies or registered entity meshes before falling back to sea-plane movement.

### Ocean Surface & Coordinate Grid
- A flat `PlaneGeometry` at `y = 0` with a seamless tiled water albedo texture and scrolling `normalMap` UV offset updated by frame `delta`.
- Crisp sector coordinate grid lines drawn slightly above water (`y = 0.05`) and a clear visual border framing `SEA.width × SEA.height`.

### Rendering Performance
- `GLTFLoader` loads each `.glb` asset once into an asset cache and clones it per entity instance.
- `THREE.InstancedMesh` pools handle high-count repeated visuals (cannonballs, glitters/crates, wake rings, and splashes) to keep draw calls low.
- Smooth visual yaw interpolation (`atan2(dx, dz)`) and gentle cosmetic wave bobbing run purely client-side using server coordinates and frame `delta`.

### WebGL2, CSP & GPU Lifecycle
- **WebGL2 requirement:** Three.js `WebGLRenderer` requires WebGL2 (WebGL1 was removed in r163). Keep an accessible non-WebGL fallback message and coordinate steering controls if WebGL2 context creation fails.
- **CSP compliance:** Preserve the strict Content Security Policy in `apps/backend/src/server.ts`:
  ```text
  script-src 'self'; connect-src 'self'; img-src 'self' data: blob:; worker-src 'self' blob:
  ```
  Standard uncompressed `.glb` models work under this CSP without `'unsafe-eval'` or external CDNs. If Draco compression (`DRACOLoader`) is added later, self-host the decoder files under `apps/game/public/draco/` and explicitly evaluate `'wasm-unsafe-eval'`.
- **Deterministic teardown:** Three.js does not garbage-collect GPU memory automatically. On unmount or Harbor ↔ Sea transitions:
  1. Call `renderer.setAnimationLoop(null)` to stop the render loop.
  2. Call `.dispose()` on every created geometry, material, and texture.
  3. Call `renderer.dispose()`.
  4. Disconnect `ResizeObserver` and remove DOM event listeners.

---

## 4. Blender → `.glb` 3D Asset Standards

| Convention | Standard |
| :--- | :--- |
| **Format & Paths** | Binary `.glb` exported to `apps/game/public/models/`. Keep `.blend` source files outside `public/` (e.g., `assets/blender/`). |
| **Naming** | Lowercase snake_case matching registry IDs: `ship_cutter.glb`, `town_harbor_01.glb`, `monster_serpent.glb`. |
| **Scale** | Consistent unit scale mapped directly to `SEA` units (e.g., starter Cutter ~28–36 world units long so visual footprint aligns cleanly with `SEA.radius = 16`). |
| **Origin & Waterline** | `(0, 0, 0)` at center of mass on the **waterline (`y = 0`)**: keel sits `< 0`, hull/masts/buildings sit `> 0`. |
| **Forward Axis** | **`+Z` forward** (bow facing `+Z`) and `+Y` up (Blender's glTF exporter handles Y-up conversion automatically with **Y Up** enabled). |
| **Transforms** | Apply Rotation and Scale (`Ctrl+A`) before export. |
| **Triangle Budgets** | Ships: **2k–8k tris** · Towns/Islands: **5k–15k tris** · Sea Monsters: **2k–6k tris**. |
| **Texture Budgets** | Max **512×512** or **1024×1024** per asset (each uncompressed `1024×1024` texture consumes roughly 4–6 MB of GPU memory). Prefer stylized PBR, shared color palettes, or trim textures where possible. |

**Asset Registry Rule:** Gameplay and server code reference string asset IDs only (e.g., `"ship_cutter"`, `"town_haven"`, `"monster_serpent"`). Every milestone works first with clean procedural Three.js blockout fallbacks; finished `.glb` models swap in transparently through the registry without changing game rules.

---

## 5. Anti-Chaos Development Rules

1. **One repository, one stack, one dev command:** Work strictly inside `/home/ion/Projects/seebataillon` with React + Plain Three.js + Colyseus and run everything via `bun run dev`.
2. **Placeholders first, 3D models via Asset Registry:** Never block gameplay milestones waiting on art; register procedural blockouts first and swap in Blender `.glb` exports seamlessly.
3. **Core sea loop before bureaucracy:** Prove sailing, combat, NPCs, monsters, and loot are fun before building accounts, databases, or full harbor workflows.
4. **One vertical slice at a time:** Do not start the next milestone until the current milestone passes automated verification (shared unit tests, real Colyseus multi-client tests, Playwright browser checks) plus visual inspection.
5. **Single task record:** Record completed milestones with `[X]`, actual test outcomes, and remaining limits only in `docs/tasks/todo.md`. Do not create separate completion or handoff Markdown files.

---

## 6. Ordered Milestone Roadmap (M0 → M5)

### Milestone 0 — Foundation Alignment & Three.js Sea Table
- **Goal:** Switch the restart cleanly to Plain Three.js on an isometric 2D sea table with one dev command.
- **IN:**
  - Align `AGENTS.md`, `docs/PRODUCT.md`, `docs/DESIGN.md`, `docs/tasks/todo.md`, and `package.json` (replace `pixi.js` with `three` and `@types/three`, run `bun audit`).
  - Add a clean single-command `bun run dev` script to start both backend and frontend.
  - Replace `apps/game/src/SeaChart.tsx` with a Plain Three.js `OrthographicCamera` isometric sea table, tiled water plane, coordinate grid, analytical raycast click-to-sail, keyboard steering, non-WebGL fallback, and deterministic `dispose()`.
- **OUT:** No `.glb` models, no combat, no NPCs, no database, no Harbor screens.
- **Exit Criteria:** `bun run check`, `bun run test`, `bun run build`, and two-browser Playwright movement/departure checks (plus desktop and narrow viewport captures) pass.

### Milestone 1 — First 3D World: Ship, Town & Navigation Feel
- **Goal:** Make sailing around a real 3D harbor town on the 2D ocean table feel cohesive and responsive.
- **IN:**
  - Shared map definition (`1/1`) with coordinates, static island/town obstacle footprint, safe-zone ring, and server-side collision/clamping.
  - First two Blender-authored `.glb` models (`ship_cutter.glb` and `town_haven.glb`), wired through a cached `GLTFLoader` asset registry with procedural blockout fallback.
  - Smooth client-side heading rotation (`atan2(dx, dz)`), gentle wave bobbing, ship wake trails, clickable 2D minimap, coordinate HUD, and camera follow with clamped zoom.
- **OUT:** No combat, no NPCs, no loot, no persistence, no Harbor portal menus.
- **Exit Criteria:** Two players smoothly sail around the real 3D town on the 2D ocean table with server-enforced shore collision and verified browser/visual checks.

### Milestone 2 — Combat, NPCs, Sea Monsters & Loot (Core Fun Loop)
- **Goal:** Prove the classic Seafight sea loop is genuinely fun before introducing persistence or Harbor screens.
- **IN:**
  - Authoritative target lock, cannon range and reload timers, broadside damage rules, `InstancedMesh` cannonball trajectories, hit/splash VFX, and floating damage readouts.
  - Two tiers of server-driven NPC pirate ships (patrol → aggro → chase → fire → leash) and one Blender-authored 3D sea monster (`monster_serpent.glb` or `monster_kraken.glb`).
  - Clickable glitters/shipwreck loot drops, out-of-combat repair toggle (cancels on movement or incoming damage), and sinking/respawn at the safe harbor town.
- **OUT:** No accounts, no database, no multi-map travel, no clans.
- **Exit Criteria:** Continuous 10-minute playable loop (sail → fight NPCs/monsters/players → loot → repair → respawn) verified by shared rule tests, multi-client tests, and browser tests.

### Milestone 3 — Persistence & Minimal Harbor Portal (Core RPG Loop)
- **Goal:** Turn the playable sea combat loop into a persistent progression game.
- **IN:**
  - Explicit database decision and isolated test store setup (kept outside the 50ms simulation tick).
  - Simple accounts/login and persistent Captain profile (Gold, XP, Rank, owned ships, cannons, ammunition, active quests).
  - Minimal Harbor screens inside the same React app: Home/Overview with **Set Sail**, Shipyard (3–5 hulls with distinct Blender `.glb` ships), Cannons & Ammunition (2–3 ammo types switchable on the Sea HUD), and Quests / Pirate Tests for rank advancement.
- **OUT:** No mail, no clans, no auctions/player trading, no account-export bureaucracy, no territory wars.
- **Exit Criteria:** A captain logs in, earns Gold/XP at sea, returns to Harbor, buys a stronger hull/cannons/ammo, sails back out, and retains real stat and visual upgrades across server restarts.

### Milestone 4 — Multi-Map Sea World & Classic Seafight Depth
- **Goal:** Expand from a single arena into a connected pirate world.
- **IN:**
  - Multi-map Colyseus room sharding (`1/1` safe starter → `1/2` mixed → `2/1` full PvP) with map-edge portals transferring captains cleanly between rooms.
  - Crew specialists (gunner, navigator, carpenter/surgeon), equipment (sails, hull plating, figureheads), boarding weakened ships at close range, and safe-zone PvP rules.
- **OUT:** No guild islands, territory battles, or live event calendars yet.
- **Exit Criteria:** Seamless cross-map sailing, enforced PvP safety rules, and verified progression from `1/1` through `2/1`.

### Milestone 5 — Social, Guilds & Production Polish
- **Goal:** Add MMO retention systems and production hardening.
- **IN:**
  - Map/global chat, persistent Logbook, private Messages, Guilds/Battalions, guild islands/territory control, leaderboards, and scheduled event NPCs.
  - Audio/SFX, asset optimization/compression (self-hosted Draco/KTX2 or optimized WebP textures if measured necessary), anti-cheat and rate-limiting hardening, deployment runbook, and backup strategy.
- **OUT:** No paid services or pay-to-win mechanics unless explicitly authorized later.
- **Exit Criteria:** Social features verified end-to-end, asset/frame budgets measured on target hardware, and production smoke checks passing under strict CSP.

---

## 7. Current Execution Status

Milestones M0–M7.4 are completed, verified, and merged on `main` (5 sea sectors `1/1`–`3/1`, 11 Blender-authored `.glb` models, full Harbor Portal, combat/economy/social/auction/endgame systems, GitHub Actions CI, Docker Compose packaging, and WAL-safe SQLite backup script). Active verification records and the refinement backlog live strictly in `docs/tasks/todo.md`.
