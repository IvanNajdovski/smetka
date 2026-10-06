# services/api

NestJS + Fastify backend for smetka: auth, receipt upload and spending,
watchlist, the admin catalog/review endpoints, and the scheduler that runs
`services/ingest`'s daily jobs. Postgres via Drizzle ORM. Architecture,
endpoints and gotchas: `CLAUDE.md`.

## Setup

```bash
pnpm install                 # from the repo root
pnpm db:up                   # local Postgres (root docker-compose.yml)
cp .env.example .env         # DATABASE_URL, JWT_SECRET, JWT_EXPIRATION
pnpm --filter api db:push    # see CLAUDE.md: migrations alone don't build the current schema yet
```

## Run and test

```bash
pnpm --filter api start:dev   # http://localhost:3001 (PORT to override)
pnpm --filter api build
pnpm --filter api lint
pnpm --filter api test        # unit tests, no database
pnpm --filter api test:e2e    # needs Postgres
```

Workspace packages (`@smetka/shared-types`, `@smetka/validation`) are used
as built output; run `pnpm build` from the root after changing them.
