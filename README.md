# Seebataillon

Browser multiplayer naval game inspired by classic Flash Seafight: an authoritative 2D coordinate sea table run by Node + Colyseus, real-time 3D ships/towns/monsters rendered in **Plain Three.js** (authored in Blender as `.glb`), and one **React 19 + Vite + Tailwind CSS** web interface.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the master plan and Blender asset standards, and [docs/tasks/todo.md](docs/tasks/todo.md) for milestone status and verification results.

## Prerequisites

- Bun `1.4.4`
- Node `24+`

## Development

```sh
bun install --frozen-lockfile --ignore-scripts
bun run dev
```

`bun run dev` builds `@seebataillon/shared`, starts the Node/Colyseus backend on `http://127.0.0.1:2569`, and starts the Vite frontend on `http://127.0.0.1:5175` (proxying `/game` HTTP and WebSocket traffic to port `2569`). Open `http://127.0.0.1:5175/`. Press `Ctrl+C` to stop both servers cleanly.

You can also run them separately with `bun run dev:server` and `bun run dev:client`.

## Build & Verification

```sh
bun run check      # Build shared package + typecheck backend, game, and tests
bun run test       # Shared rules + real Colyseus multi-client tests
bun run build      # Check + build Vite frontend and backend dist
bun run test:e2e   # Playwright two-browser, responsive, and recovery tests
bun run start      # Serve production build from http://127.0.0.1:2569
bun audit          # Dependency vulnerability audit
```

If reusing an existing local Chromium installation for `bun run test:e2e`, set `CHROMIUM_PATH` (and `LD_LIBRARY_PATH` if needed for shared libraries).
