# syntax=docker/dockerfile:1
# smetka-server: services/api (node dist/public for the website's API, node
# dist/worker for the daily ingest scheduler) plus services/ingest (Python via
# uv, Tesseract with Macedonian for dm.mk's OCR). Laid out like the repo, so
# every relative path (../ingest, ../../data) works: /app/services/api is the
# working directory, /app/data is one NAS folder (archive, logs, uploads,
# cache, db-snapshots). Built from the repo root by .github/workflows/deploy.yml.

FROM node:22.17.1-bookworm-slim AS node-build
ENV CI=true
RUN npm install -g pnpm@11.21.0
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile --filter api...
RUN pnpm --filter @smetka/shared-types --filter @smetka/validation build && pnpm --filter api build
# production dependencies only (the workspace links into packages/*/dist stay)
RUN pnpm install --frozen-lockfile --prod --filter api...

FROM node:22.17.1-bookworm-slim
# pg_dump must match the server (postgres:17), and Debian's own client is 15,
# so the client comes from the PostgreSQL apt repository
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl gnupg \
 && install -d /usr/share/postgresql-common/pgdg \
 && curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc \
 && echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt bookworm-pgdg main" > /etc/apt/sources.list.d/pgdg.list \
 && apt-get update \
 && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-mkd postgresql-client-17 procps bash tzdata \
 && apt-get purge -y gnupg && apt-get autoremove -y \
 && rm -rf /var/lib/apt/lists/*
COPY --from=ghcr.io/astral-sh/uv:0.12.7 /uv /uvx /usr/local/bin/
ENV UV_PYTHON_INSTALL_DIR=/opt/uv-python UV_LINK_MODE=copy UV_COMPILE_BYTECODE=1 TZ=Europe/Skopje
# the image ships the synced environment; `uv run` uses it as is (no network)
ENV UV_NO_SYNC=1 UV_FROZEN=1
WORKDIR /app/services/ingest
COPY services/ingest/pyproject.toml services/ingest/uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY services/ingest/ ./
COPY scripts/ /app/scripts/

WORKDIR /app
COPY --from=node-build /app/package.json /app/pnpm-workspace.yaml ./
COPY --from=node-build /app/node_modules ./node_modules
COPY --from=node-build /app/packages/shared-types/package.json ./packages/shared-types/package.json
COPY --from=node-build /app/packages/shared-types/dist ./packages/shared-types/dist
COPY --from=node-build /app/packages/validation/package.json ./packages/validation/package.json
COPY --from=node-build /app/packages/validation/dist ./packages/validation/dist
COPY --from=node-build /app/packages/validation/node_modules ./packages/validation/node_modules
COPY --from=node-build /app/services/api/package.json ./services/api/package.json
COPY --from=node-build /app/services/api/node_modules ./services/api/node_modules
COPY --from=node-build /app/services/api/dist ./services/api/dist
COPY --from=node-build /app/services/api/drizzle ./services/api/drizzle

WORKDIR /app/services/api
ENV NODE_ENV=production PORT=3001 INGEST_UV_BIN=uv
EXPOSE 3001
CMD ["node", "dist/public"]
