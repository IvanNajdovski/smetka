## Summary

<!-- What does this change do, and why? Link the issue or the build-order step it serves. -->

## Area

<!-- Tick everything this PR touches. -->

- [ ] `apps/mobile`
- [ ] `apps/web`
- [ ] `apps/admin`
- [ ] `services/api`
- [ ] `services/ingest`
- [ ] `packages/*` (`shared-types` / `validation` / `api-client` / `ui`)
- [ ] Docs / CI / tooling only

## How it was tested

<!-- Commands run, and what you checked by hand (device, browser, real receipt, real chain data). -->

- [ ] `pnpm build && pnpm run lint && pnpm run typecheck && pnpm run test`
- [ ] `cd services/ingest && uv run pytest -q` (with `DATABASE_URL` set if DB-backed tests matter)
- [ ] Manually verified:

## Review checklist

### General
- [ ] Naming follows the repo convention: `*Enum`, `I*` interfaces, `T*` type aliases
- [ ] No secrets, `.env` files, `data/archive/` or `data/db-snapshots/` content committed
- [ ] Docs this change makes stale are updated in the same PR, in the most specific place (module `CLAUDE.md`, path-scoped `.claude/rules/`, or a skill in `.claude/skills/`), as current state rather than a dated log

### Database (`services/api`)
- [ ] Schema changed in `schema.ts` and a migration was generated into `services/api/drizzle/`
- [ ] `packages/shared-types` mirrors the schema change
- [ ] New routes an app calls get their Zod schema, `api-client` method and types in this PR (apps never call `fetch` directly)
- [ ] `packages/*` changes rebuilt (`pnpm build`) before testing consumers

### UI (`apps/web` / `apps/admin` / `apps/mobile`)
- [ ] Each thing is said once: no logo or icon with text repeating it, no figure or link shown twice
- [ ] Components follow `.claude/rules/ui-components.md` (kind folders, `const` arrows, named exports, hook order); it and `theming.md` load when you open `apps/web` or `apps/mobile` files
- [ ] Colors use semantic tokens only, with light **and** dark values (`.claude/rules/theming.md`)
- [ ] `apps/mobile`: no `/opacity` modifiers on tokens, no raw color props

### Ingest (`services/ingest`)
- [ ] New chain/format verified against live data, not assumed from another chain
- [ ] Bug fixes add the real example to the matching table-driven test in `services/ingest/tests/`
- [ ] Costly data runs followed write → confirm (row counts queried) → `pnpm db:snapshot`
- [ ] Comparison scope respected (`OUT_OF_SCOPE_MAIN_CATEGORIES`)

## Screenshots / output

<!-- UI: light and dark screenshots. Ingest: row counts before/after. Delete if not applicable. -->

## Notes for the reviewer

<!-- Risky bits, follow-ups deliberately left out, anything you want a second pair of eyes on. -->
