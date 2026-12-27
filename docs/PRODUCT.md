# Product — Seebataillon

## Objective

A desktop-first browser multiplayer naval game inspired by classic Flash Seafight: an authoritative 2D coordinate sea table paired with real-time 3D entities (ships, towns/harbor islands, sea monsters) rendered in **Plain Three.js**, and a unified **React 19 + Tailwind CSS** web interface for both the Sea HUD and future Harbor portal.

## Current shipped state (M0–M7.4)

Players can join immediately as guests or sign in with persistent Harbor Captain accounts. The game ships 5 connected sea sectors (`1/1` *Haven Reach*, `1/2` *Driftwood Shoals*, `2/1` *Marrow Sound*, `2/2` *Ironwake Channel*, and `3/1` *The Cauldron*) with sea-gate transfers, safe-harbor vs full-PvP zones, territory beacons, Sunken Lockboxes, and Event Bosses. Eleven Blender-authored `.glb` models (ships, towns, NPCs, sea monsters, and boss flagship) render over the isometric ocean coordinate table with procedural Three.js fallbacks.

The unified Harbor Portal and Sea HUD deliver the complete naval loop: authoritative cannon/harpoon combat, tactical ammunition (*Chain Shot*, *Armor-Piercing Shot*, *Grapeshot*, *Incendiary Shot* burn DoT), close-range boarding, out-of-combat repair, Shipyard/Drydock, Foundry & Magazine, Harbor Master contracts, Tavern crew & Boarding Marines, Salvage Exchange, Harbor Auction House, Battalions with Treasury & Fleet Doctrine upgrades, Commendations, Logbook, Harbor Mail, Leaderboard, Sea Radio chat, and Web Audio SFX.

## Architecture and contracts

- Bun workspace (`bun@1.4.4`) and one root `bun.lock`. Node 24+ runs Express 5 + Colyseus.
- Sea table: `1600 × 1000` units, ship radius `16`, speed `150` units/second. Coordinates stay within the radius inset. Movement stops exactly at its destination.
- Server 2D `(x, y)` maps directly to Three.js world `(x, 0, z)` with sea level at `y = 0`.
- Simulation target: `50ms`. State patches: `100ms`. Delayed step clamped to `100ms`.
- Eight guests per room. Captain names are `2–20` letters, marks, digits, spaces, periods, apostrophes, or hyphens, trimmed on the server.
- `moveTo` accepts strictly `{ x: number, y: number }`, finite and within bounds. Unknown keys, invalid input, and excessive messages are rejected or disconnected.
- Live positions, combat, and destinations live strictly in RAM; durable captain, economy, auction, battalion, and social state persists via Node 24 built-in `node:sqlite` (`apps/backend/src/db.ts`, WAL mode) flushed outside the 50ms simulation tick. See `docs/DEPLOYMENT.md` for self-hosting and WAL-safe backup procedures.

## Verification and boundaries

- Keep English copy, original identity/artwork, font licenses, and server authority.
- Never touch the legacy Docker project `new` or external volume `new_mongo-data`.
- Test shared rules, real WebSocket multi-client sync, and real two-browser Playwright flows at `1440`, `768`, `390`, and `320` widths. Record actual outcomes only in `docs/tasks/todo.md`.
- See `docs/ARCHITECTURE.md` for the full M0–M5 master plan and Blender → `.glb` standards.
