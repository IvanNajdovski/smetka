# apps/web

Next.js (App Router) app: the marketing page, login and sign-up against
`services/api`'s auth module, and the `/admin` tools (catalog, brands,
manufacturers, chains, quality review). Architecture and conventions live in
the root `CLAUDE.md` (the `apps/web` section), `.claude/rules/ui-components.md`
and `.claude/rules/theming.md`; read `AGENTS.md` before relying on what you
remember about Next.js.

## Run

```bash
pnpm --filter web dev     # http://localhost:3000
pnpm --filter web build
pnpm --filter web lint
```

It calls `services/api` at `NEXT_PUBLIC_API_URL` (put it in `.env.local`),
defaulting to `http://localhost:3001`. Workspace packages are consumed as
built output, so after changing `packages/*` run `pnpm build` from the root
(or that package's own `build`) before the change shows up here.
