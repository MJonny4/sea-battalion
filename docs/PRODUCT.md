# Product — Seebataillon

## Objective

A desktop-first browser multiplayer naval game inspired by classic Flash Seafight: an authoritative 2D coordinate sea table paired with real-time 3D entities (ships, towns/harbor islands, sea monsters) rendered in **Plain Three.js**, and a unified **React 19 + Tailwind CSS** web interface for both the Sea HUD and future Harbor portal.

## Current milestone (M0 — Foundation & Three.js Sea Table)

Two guests explicitly join the same sea room, see both 3D ships on the tiled isometric ocean coordinate table, steer via click-to-sail, arrow keys, or coordinate inputs, leave, and join again. Opening the page never joins automatically. A guest's ship is removed on departure; progress is temporary.

No accounts, database, `.glb` assets, combat, economy, inventory, or clans exist in Milestone 0.

## Architecture and contracts

- Bun workspace (`bun@1.4.4`) and one root `bun.lock`. Node 24+ runs Express 5 + Colyseus.
- Sea table: `1600 × 1000` units, ship radius `16`, speed `150` units/second. Coordinates stay within the radius inset. Movement stops exactly at its destination.
- Server 2D `(x, y)` maps directly to Three.js world `(x, 0, z)` with sea level at `y = 0`.
- Simulation target: `50ms`. State patches: `100ms`. Delayed step clamped to `100ms`.
- Eight guests per room. Captain names are `2–20` letters, marks, digits, spaces, periods, apostrophes, or hyphens, trimmed on the server.
- `moveTo` accepts strictly `{ x: number, y: number }`, finite and within bounds. Unknown keys, invalid input, and excessive messages are rejected or disconnected.
- Live positions and destinations live only in RAM. Persistence starts in Milestone 3.

## Verification and boundaries

- Keep English copy, original identity/artwork, font licenses, and server authority.
- Never touch the legacy Docker project `new` or external volume `new_mongo-data`.
- Test shared rules, real WebSocket multi-client sync, and real two-browser Playwright flows at `1440`, `768`, `390`, and `320` widths. Record actual outcomes only in `docs/tasks/todo.md`.
- See `docs/ARCHITECTURE.md` for the full M0–M5 master plan and Blender → `.glb` standards.
