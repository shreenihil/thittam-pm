#!/usr/bin/env bash
set -euo pipefail

# Reversible database backup & restore helper for Thittam PM (SQLite and PostgreSQL).
# Usage:
#   ./scripts/db_backup_rollback.sh backup [output_dir]
#   ./scripts/db_backup_rollback.sh restore <backup_file>

CMD="${1:-}"
BACKUP_DIR="${2:-./backups}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
DB_URL="${DATABASE_URL:-file:./prisma/dev.db}"

mkdir -p "$BACKUP_DIR"

case "$CMD" in
  backup)
    if [[ "$DB_URL" == file:* ]]; then
      SRC="${DB_URL#file:}"
      OUT="${BACKUP_DIR}/thittam-sqlite-${TIMESTAMP}.db"
      if [[ ! -f "$SRC" ]]; then
        echo "SQLite database not found at: $SRC" >&2
        exit 1
      fi
      cp "$SRC" "$OUT"
      echo "Backup created: $OUT"
    else
      OUT="${BACKUP_DIR}/thittam-pg-${TIMESTAMP}.sql.gz"
      pg_dump "$DB_URL" | gzip > "$OUT"
      echo "Backup created: $OUT"
    fi
    ;;
  restore)
    BACKUP_FILE="${2:-}"
    if [[ -z "$BACKUP_FILE" || ! -f "$BACKUP_FILE" ]]; then
      echo "Usage: $0 restore <existing_backup_file>" >&2
      exit 1
    fi
    if [[ "$DB_URL" == file:* ]]; then
      DEST="${DB_URL#file:}"
      cp "$BACKUP_FILE" "$DEST"
      echo "Restored SQLite DB from: $BACKUP_FILE"
    else
      gunzip -c "$BACKUP_FILE" | psql "$DB_URL"
      echo "Restored PostgreSQL DB from: $BACKUP_FILE"
    fi
    ;;
  *)
    echo "Usage: $0 {backup [dir] | restore <backup_file>}" >&2
    exit 1
    ;;
esac
