# Сметка (Smetka)

Receipt-based spending tracker for North Macedonia, starting with groceries. Users photograph
fiscal receipts; the app shows what they actually spend, their personal
inflation rate, and notifies them when products they buy regularly go on
promotion at a store they use.

For product context, architecture, and conventions, see
[`CLAUDE.md`](./CLAUDE.md) — this README is just the map to get a dev
environment running. Original planning docs: [`docs/SPEC.md`](./docs/SPEC.md),
[`docs/SCAFFOLD.md`](./docs/SCAFFOLD.md) (note: `CLAUDE.md` records a few
places the actual implementation diverges from these).

## Monorepo layout

pnpm workspaces + Turborepo, plus one standalone Python service.

| Path | What it is |
|---|---|
| `apps/mobile` | Expo (React Native) app — the primary app, TypeScript + NativeWind |
| `apps/web` | Next.js (App Router) — landing page, login/sign-up, and the `/admin` catalog tools |
| `services/api` | NestJS + Fastify backend — Postgres + Drizzle ORM |
| `services/ingest` | Python (uv) — daily price-list archiver, parsers and product matching, **not** a pnpm workspace member |
| `packages/shared-types` | Domain types shared across `api`/`web`/`mobile` |
| `packages/validation` | Zod schemas shared across `api`/`web`/`mobile` |
| `packages/api-client` | Typed fetch client `web`/`mobile` use to call `services/api` |
| `docs/tasks` | Briefs for work handed to Claude Code cloud sessions; delete a brief once its work has merged |

`packages/*` compile to `dist/` and are consumed as built output, not raw TS
— see "Workspace packages are built, not consumed as raw source" in
`CLAUDE.md` before you go looking for why a change to a shared package isn't
showing up somewhere.

## Getting started

```bash
pnpm install                              # install and link the workspace
pnpm db:up                                # start local Postgres (docker compose)
cp services/api/.env.example services/api/.env   # fill in DATABASE_URL if you changed the defaults
pnpm --filter api db:migrate              # apply migrations
pnpm dev                                  # turbo run dev — starts api + web (+ mobile)
```

`apps/web` runs at `http://localhost:3000`, `services/api` at
`http://localhost:3001` (override either with `PORT`). `apps/mobile` needs a
development build, not Expo Go (it uses native modules); see
`apps/mobile/CLAUDE.md`.

For `services/ingest` (separate from the pnpm workspace):

```bash
cd services/ingest
curl -LsSf https://astral.sh/uv/install.sh | sh   # if uv isn't installed
uv sync
uv run run_daily.py   # archive -> reseed stores -> parse
```

## Common commands

Run from the repo root (Turbo-orchestrated across `apps/*`, `packages/*`,
`services/api`):

```bash
pnpm dev            # start dev servers
pnpm build           # build everything
pnpm run lint        # lint everything
pnpm run typecheck   # typecheck packages/* and apps/mobile
pnpm run test        # run tests
pnpm db:up / db:down # local Postgres via docker compose
```

Target a single workspace member with `pnpm --filter <name> <script>` —
package names are `api`, `web`, `mobile`, `@smetka/shared-types`,
`@smetka/validation`, `@smetka/api-client`.

## Where to go next

- [`CLAUDE.md`](./CLAUDE.md) — product overview, monorepo conventions,
  build order, decisions that diverge from the original planning docs.
- [`services/api/CLAUDE.md`](./services/api/CLAUDE.md) — backend module
  structure, Drizzle/migration workflow.
- [`services/ingest/CLAUDE.md`](./services/ingest/CLAUDE.md) — the price-data
  pipeline (archive, parse, silver/gold matching) and its gotchas.
- [`apps/mobile/CLAUDE.md`](./apps/mobile/CLAUDE.md) — the Expo app,
  receipt capture, dev builds.
- [`.claude/rules/theming.md`](./.claude/rules/theming.md) and
  [`.claude/rules/ui-components.md`](./.claude/rules/ui-components.md) —
  before writing any UI code in `apps/web` or `apps/mobile`.
