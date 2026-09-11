#!/usr/bin/env bash
# Restores a snapshot written by db-snapshot.sh into the local Postgres.
# Destructive: drops and recreates every object currently in the `smetka`
# database before restoring. Usage: scripts/db-restore.sh data/db-snapshots/smetka-<timestamp>.dump
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

FILE="${1:?usage: scripts/db-restore.sh <path-to-.dump>}"
if [ ! -f "$FILE" ]; then
  echo "No such file: $FILE" >&2
  exit 1
fi

docker compose exec -T postgres pg_restore --clean --if-exists -U smetka -d smetka < "$FILE"

echo "Restored $FILE into the smetka database."
