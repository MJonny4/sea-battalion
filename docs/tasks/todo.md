# Seebataillon work plan

Updated 27 December 2026. This is the single active task and verification record aligned with [ARCHITECTURE.md](ARCHITECTURE.md). Mark finished work `[X]` with actual test results; do not create separate handoff/completion Markdown files.

## Roadmap

- [X] **Milestone 0 — Foundation Alignment & Plain Three.js Sea Table.**
  Clean single top-level monorepo, single `bun run dev` command (`scripts/dev.ts`), authoritative Node/Colyseus 2D sea room, React 19 + Tailwind shell, and Plain Three.js orthographic isometric sea table with scrolling seamless ocean texture, 200-unit coordinate grid, brass border, gold destination ring, procedural 3D blockout ships facing `+Z`, raycast click-to-sail, arrow-key steering, explicit-only guest reconnection (`active.reconnection.enabled = false`), WebGL2 fallback, and deterministic GPU `dispose()`.
  Verified (27 December 2026): frozen install with `--ignore-scripts` clean; `bun audit` found 0 vulnerabilities across 214 packages; `bun run check` passed (shared, backend, game, and root TypeScript 7.0.2); `bun run test` passed (18/18 shared rule and real Colyseus multi-client tests); `bun run build` passed (Vite bundle built in 239ms); `bun run test:e2e` passed (4/4 Playwright tests using local Chromium 1254 with SwiftShader ANGLE: two-browser pointer/keyboard sailing, explicit launch + 1440/768/390/320px responsive checks with screenshots inspected, 503 recovery/retry, and dropped WebSocket recovery/rejoin with zero page or CSP errors). Note: Vite logs a bundle-size chunk warning because Three.js (`three@0.188.0`) is bundled in the main chunk; code-splitting can be addressed in later polish.

- [ ] **Milestone 1 — First 3D World: Ship, Town & Navigation Feel.**
  Shared map `1/1` definition with static island/town obstacle and safe-zone collision on server, first Blender-authored `.glb` models (`ship_cutter.glb`, `town_haven.glb`) via cached `GLTFLoader` registry + blockout fallback, smooth heading rotation, wake trails, clickable 2D minimap, coordinate HUD, and camera follow + clamped zoom.

- [ ] **Milestone 2 — Combat, NPCs, Sea Monsters & Loot (Core Fun Loop).**
  Authoritative target lock, range & reload timers, broadside damage, `InstancedMesh` cannonballs/glitters, hit/splash VFX, floating damage readouts, two tiers of roaming NPC ships, one Blender `.glb` sea monster, out-of-combat repair toggle, and sinking/respawn at safe harbor.

- [ ] **Milestone 3 — Persistence & Minimal Harbor Portal (Core RPG Loop).**
  Explicit database choice and isolated test store (outside the 50ms simulation tick), accounts/login, persistent Captain profile, and minimal React Harbor screens: Home/Overview + Set Sail, Shipyard (3–5 hulls), Cannons & Ammunition, and Quests / Pirate Tests.

- [ ] **Milestone 4 — Multi-Map Sea World & Classic Seafight Depth.**
  Multi-map Colyseus rooms (`1/1` safe → `1/2` mixed → `2/1` PvP) with map-edge portals, crew specialists, equipment (sails/hull/figureheads), boarding, and safe-zone PvP rules.

- [ ] **Milestone 5 — Social, Guilds & Production Polish.**
  Chat, persistent Logbook, private Messages, Guilds/Battalions, territory islands, leaderboards, event NPCs, audio/SFX, asset optimization/compression, rate-limiting hardening, and deployment runbook.
