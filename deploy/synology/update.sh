#!/bin/sh
# Pull the newest smetka images and restart only what changed.
# Run as root by a DSM Task Scheduler job every 5 minutes; see deploy/README.md.
set -eu
cd "$(dirname "$0")"
docker compose pull --quiet
docker compose up -d --remove-orphans
docker image prune -f >/dev/null
