# Seebataillon — Production Deployment Runbook

**Updated:** 27 December 2026. This runbook covers running Seebataillon in production on Linux with Node 24+, SQLite WAL persistence, strict Content Security Policy, and a TLS-terminating reverse proxy.

---

## 1. Prerequisites

- **Runtime:** Node.js **24+** (uses built-in `node:sqlite` `DatabaseSync` — zero native addon compilation required).
- **Build tool:** Bun **1.4+** (`bun@1.4.4`) for installing workspaces and building shared/frontend bundles.
- **Persistent disk:** A writable local directory for the SQLite database file (never place SQLite on NFS or ephemeral container layers).

---

## 2. Build & Run

```sh
cd /srv/seebataillon
bun install --frozen-lockfile --ignore-scripts
bun audit
bun run build
```

Start the authoritative server bound locally behind your reverse proxy:

```sh
NODE_ENV=production \
HOST=127.0.0.1 \
PORT=2569 \
SEEBATAILLON_DB_PATH=/var/lib/seebataillon/seebataillon.sqlite \
node apps/backend/src/index.ts
```

Environment variables:

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `HOST` | `127.0.0.1` | Bind interface (keep loopback behind a reverse proxy). |
| `PORT` | `2569` | HTTP & WebSocket listen port (`1–65535`). |
| `SEEBATAILLON_DB_PATH` | `data/seebataillon.sqlite` | Persistent SQLite database path (WAL mode enabled automatically for file paths). |

---

## 3. Reverse Proxy (WebSockets & TLS)

Forward both standard HTTP (`/api/*`, static assets, `/healthz`) and Colyseus WebSocket upgrades to `127.0.0.1:2569`.

### Caddy example

```caddyfile
seebataillon.example.com {
    reverse_proxy 127.0.0.1:2569
}
```

### Nginx example

```nginx
server {
    listen 443 ssl http2;
    server_name seebataillon.example.com;

    ssl_certificate     /etc/letsencrypt/live/seebataillon.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/seebataillon.example.com/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:2569;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 60s;
    }
}
```

Note: When running behind a trusted loopback reverse proxy, set `app.set("trust proxy", "loopback")` if per-IP rate limiting must key on `X-Forwarded-For` rather than `127.0.0.1`.

---

## 4. SQLite WAL Online Backups & Restore

Because WAL mode keeps recent writes in `*.sqlite-wal`, **never copy only the main `.sqlite` file while the server is running**. Use SQLite's online backup command:

```sh
DB=/var/lib/seebataillon/seebataillon.sqlite
BACKUP=/var/backups/seebataillon/seebataillon-$(date +%F-%H%M).sqlite
mkdir -p /var/backups/seebataillon
sqlite3 "$DB" ".backup '$BACKUP'"
gzip "$BACKUP"
```

Restore procedure (stop the server first):

```sh
systemctl stop seebataillon
rm -f /var/lib/seebataillon/seebataillon.sqlite-wal /var/lib/seebataillon/seebataillon.sqlite-shm
gunzip -c /var/backups/seebataillon/seebataillon-YYYY-MM-DD-HHMM.sqlite.gz > /var/lib/seebataillon/seebataillon.sqlite
systemctl start seebataillon
```

Schedule backups nightly via cron or a systemd timer and retain 14–30 days off-host.

---

## 5. Health Check & CSP Verification

Readiness probe:

```sh
curl -fsS http://127.0.0.1:2569/healthz
# Expected: {"status":"ok"}
```

Confirm strict security headers and Content Security Policy are intact:

```sh
curl -sI http://127.0.0.1:2569/ | grep -iE "content-security-policy|x-content-type-options|x-frame-options|referrer-policy"
```

Expected CSP:

```text
default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'
```

All `.glb` models, fonts (`Cinzel`, `Public Sans`), Web Audio SFX, and split Vite JS chunks run self-hosted with zero `'unsafe-eval'` and zero external CDNs.

---

## 6. Asset & Bundle Budgets

- **3D Models (`apps/game/public/models/`):** 11 uncompressed Blender-authored `.glb` assets totaling ~1.0 MB (`ship_cutter`, `ship_corvette`, `ship_frigate`, `ship_dreadnought`, `town_haven`, `town_frosthelm`, `npc_raider`, `boss_adelheid`, `monster_serpent`, `monster_octopod`, `monster_leviathan`).
- **Frontend chunks:** Vite separates `three-vendor`, `colyseus-vendor`, `react-vendor`, and lazily loads `HarborPortal` so the Sea Chart loads cleanly with zero chunk warnings.
- **Rate limits & caps:** Colyseus WebSocket payload capped at `1024` bytes, `maxMessagesPerSecond = 20`; Express JSON body capped at `8kb`; HTTP auth/write endpoints protected by sliding-window rate limiters (`429 RATE_LIMITED`).

---

## 7. Containerized Self-Hosting & Automated Backups

An isolated multi-stage `Dockerfile`, `compose.yml` (`name: seebataillon`, volume `seebataillon_sqlite_data`), GitHub Actions CI workflow (`.github/workflows/ci.yml`), and zero-dependency WAL-safe backup helper (`scripts/backup-sqlite.sh`) are included:

```sh
docker compose up -d --build
# Optional host loopback port override (defaults to 2569):
# SEEBATAILLON_PORT=2579 docker compose -f compose.yml up -d --build
# Containerized WAL-safe online backup:
docker compose -f compose.yml exec -T seebataillon /app/scripts/backup-sqlite.sh /data/seebataillon.sqlite /data/backups
# Host-side WAL-safe online backup:
./scripts/backup-sqlite.sh /var/lib/seebataillon/seebataillon.sqlite /var/backups/seebataillon
```

`scripts/backup-sqlite.sh` uses Node 24's built-in `node:sqlite` (`VACUUM INTO`) and prunes snapshots older than `KEEP_DAYS` (default `14`).
