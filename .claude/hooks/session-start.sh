#!/bin/bash
# Cloud sessions only: install everything up front so a session doesn't spend
# its first turns on installs, and build packages/* because apps consume
# their compiled dist/ (see the root CLAUDE.md).
set -euo pipefail

if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

cd "$CLAUDE_PROJECT_DIR"

pnpm install --prefer-offline
pnpm --filter "./packages/*" build

(cd services/ingest && uv sync)
