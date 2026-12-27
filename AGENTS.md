# Seebataillon workspace

Read `docs/ARCHITECTURE.md`, `docs/PRODUCT.md`, `docs/DESIGN.md`, and `docs/tasks/todo.md` before implementation.

## Stack & structure

- Active repository: `/home/ion/Projects/seebataillon` (single top-level monorepo).
- Bun workspaces (`bun@1.4.4`); one root `bun.lock`. Node 24+ runs the Express/Colyseus backend.
- `packages/shared`: browser-safe TypeScript rules, constants, and `@colyseus/schema` state. Never import backend code into the browser.
- `apps/backend`: Node + Express 5 + Colyseus authoritative 2D sea rooms (50ms simulation tick, 100ms patches, 1024-byte WebSocket payload cap, rate limiting). Live room state stays in RAM; never put database calls in the simulation tick.
- `apps/game`: React 19 + Vite + Tailwind CSS UI and **Plain Three.js** (`three` + `@types/three`) isometric 3D sea chart renderer (`src/SeaChart.tsx`). Zero React re-renders per frame.
- `assets/reference/`: retained original harbor art and font licenses for reference and later Harbor milestones. Keep `.blend` sources outside `public/` and export runtime `.glb` models to `apps/game/public/models/`.

## Working rules

- Write all player-facing copy, identifiers, comments, tests, and technical docs in English.
- Keep the server 100% authoritative: reject malformed, non-finite, out-of-bounds, forged, and excessive messages.
- Keep the strict CSP in `apps/backend/src/server.ts`. Standard `.glb` models work without `'unsafe-eval'` or CDNs; self-host decoders if Draco compression is introduced later.
- Do not touch the legacy Docker project `new` or external volume `new_mongo-data`.
- Persistence uses Node 24 built-in `node:sqlite` (WAL mode in `apps/backend/src/db.ts`, flushed outside the 50ms simulation tick); always use isolated `:memory:` or temp SQLite stores for database tests.
- Install dependencies with `--ignore-scripts` and run `bun audit` after dependency changes.
- Run `bun run check`, `bun run test`, `bun run build`, and `bun run test:e2e` before marking a milestone complete. Record results only in `docs/tasks/todo.md` with `[X]`. Remove redundant completed task/handoff Markdown; preserve specifications and active product/design/architecture references.
- Commit each small, verified milestone locally on a feature branch. No pushes, deployments, paid services, or manual motion fixes unless explicitly requested.

## Motion-specific approval rules

Do not apply motion fixes manually. When asked to run transitions-agent, run the
read-only scan from this application root:

```sh
npx transitions-agent@latest --json
```

Report the score, CLI version, recognized components and their motions/recipes,
then findings grouped by rule with file:line. Always present exactly two options
and wait for the owner to choose before running a fix:

- **Polish fix** — `npx transitions-agent@latest fix --yes`
- **Revamp fix** — `npx transitions-agent@latest fix --mode revamp --yes`

Every fix step needs the owner's go-ahead. Hosted fixes resolve a license from
`TRANSITIONS_AGENT_LICENSE` or `~/.transitions-agent.json`; otherwise offer
`npx transitions-agent@latest signup` and wait for it. Re-scan after a fix and
report the score change. Use `fix --pr` only with explicit authorization; never
push to main. Relay revamp plan refusals with https://transitions.dev/pro.html.
Stop if a proposed motion fix touches component logic.

`init-ci` requests are CI setup only: run `npx transitions-agent@latest init-ci`,
relay its status and exact lettered options, then run only the option chosen.
Never add a scan/fix to that workflow. Network failures or stale npm versions need
network-enabled execution; never present a stale cached scan as current.
