#!/usr/bin/env bash
set -euo pipefail

DB_PATH="${1:-${SEEBATAILLON_DB_PATH:-data/seebataillon.sqlite}}"
BACKUP_DIR="${2:-backups}"
KEEP_DAYS="${KEEP_DAYS:-14}"

if [[ ! -f "$DB_PATH" ]]; then
  echo "Database file not found: $DB_PATH" >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="${BACKUP_DIR}/seebataillon-${STAMP}.sqlite"

# Use Node 24 built-in node:sqlite VACUUM INTO for a consistent WAL-safe online snapshot.
node -e '
  const { DatabaseSync } = require("node:sqlite");
  const src = process.argv[1];
  const dest = process.argv[2];
  const db = new DatabaseSync(src, { readOnly: true });
  const escaped = dest.replaceAll("'\''", "'\'''\''");
  db.exec(`VACUUM INTO '\''${escaped}'\''`);
  db.close();
' "$DB_PATH" "$OUT_FILE"

find "$BACKUP_DIR" -name 'seebataillon-*.sqlite' -type f -mtime "+${KEEP_DAYS}" -delete
echo "Backup created: $OUT_FILE"
