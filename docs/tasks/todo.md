# Seebataillon work plan

Updated 27 December 2026. This is the single active task and verification record aligned with [ARCHITECTURE.md](ARCHITECTURE.md). Mark finished work `[X]` with actual test results; do not create separate handoff/completion Markdown files.

## Roadmap

- [X] **Milestone 0 — Foundation Alignment & Plain Three.js Sea Table.**
  Clean single top-level monorepo, single `bun run dev` command (`scripts/dev.ts`), authoritative Node/Colyseus 2D sea room, React 19 + Tailwind shell, and Plain Three.js orthographic isometric sea table with scrolling seamless ocean texture, 200-unit coordinate grid, brass border, gold destination ring, procedural 3D blockout ships facing `+Z`, raycast click-to-sail, arrow-key steering, explicit-only guest reconnection (`active.reconnection.enabled = false`), WebGL2 fallback, and deterministic GPU `dispose()`.
  Verified (27 December 2026): frozen install with `--ignore-scripts` clean; `bun audit` found 0 vulnerabilities across 214 packages; `bun run check` passed (shared, backend, game, and root TypeScript 7.0.2); `bun run test` passed (18/18 shared rule and real Colyseus multi-client tests); `bun run build` passed (Vite bundle built in 239ms); `bun run test:e2e` passed (4/4 Playwright tests using local Chromium 1254 with SwiftShader ANGLE: two-browser pointer/keyboard sailing, explicit launch + 1440/768/390/320px responsive checks with screenshots inspected, 503 recovery/retry, and dropped WebSocket recovery/rejoin with zero page or CSP errors). Note: Vite logs a bundle-size chunk warning because Three.js (`three@0.188.0`) is bundled in the main chunk; code-splitting can be addressed in later polish.

- [X] **Milestone 1 — First 3D World: Ship, Town & Navigation Feel.**
  Added original content bible (`docs/WORLD-CATALOGUE.md`), shared Map `1/1` (`Haven Reach`) with Port Alder (`320, 280`, collision radius `86`, safe-zone radius `260`) and server-authoritative shoreline collision/stopping (`packages/shared`, `apps/backend/src/SeaRoom.ts`), two Blender-authored `.glb` models (`assets/blender/ship_cutter.blend` → `apps/game/public/models/ship_cutter.glb`, 59 KB, 1,772 tris; `assets/blender/town_haven.blend` → `apps/game/public/models/town_haven.glb`, 93 KB, 1,748 tris) visually verified in Blender renders and live Playwright screenshots, cached `GLTFLoader` `ModelRegistry` with procedural fallbacks and per-ship pennant/trim tinting, `InstancedMesh` ship wake trails (160-puff pool), clamped mouse-wheel + accessible button zoom (`1.0×`–`3.2×`) with smooth camera follow, and interactive brass-framed SVG minimap.
  Verified (27 December 2026): `bun audit` 0 vulnerabilities (214 packages); `bun run check` passed; `bun run test` passed (22/22 shared collision/safe-harbor + real Colyseus multi-client tests); `bun run build` passed (554ms); `bun run test:e2e` passed (4/4 Playwright tests confirming HTTP `200` for both `.glb` files, zoom/fit without moving ship, minimap plotting, `1440`/`768`/`390`/`320`px + `1440` zoomed close-up screenshots inspected, zero page/CSP errors).

- [ ] **Milestone 2 — Combat, NPCs, Sea Monsters & Loot (Core Fun Loop).**
  Authoritative target lock, range & reload timers, broadside damage, `InstancedMesh` cannonballs/glitters, hit/splash VFX, floating damage readouts, two tiers of roaming NPC ships, one Blender `.glb` sea monster, out-of-combat repair toggle, and sinking/respawn at safe harbor.

- [ ] **Milestone 3 — Persistence & Minimal Harbor Portal (Core RPG Loop).**
  Explicit database choice and isolated test store (outside the 50ms simulation tick), accounts/login, persistent Captain profile, and minimal React Harbor screens: Home/Overview + Set Sail, Shipyard (3–5 hulls), Cannons & Ammunition, and Quests / Pirate Tests.

- [ ] **Milestone 4 — Multi-Map Sea World & Classic Seafight Depth.**
  Multi-map Colyseus rooms (`1/1` safe → `1/2` mixed → `2/1` PvP) with map-edge portals, crew specialists, equipment (sails/hull/figureheads), boarding, and safe-zone PvP rules.

- [ ] **Milestone 5 — Social, Guilds & Production Polish.**
  Chat, persistent Logbook, private Messages, Guilds/Battalions, territory islands, leaderboards, event NPCs, audio/SFX, asset optimization/compression, rate-limiting hardening, and deployment runbook.
