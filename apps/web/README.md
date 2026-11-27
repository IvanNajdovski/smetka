# apps/web

Next.js (App Router) app: the public site (smetka.mk) in Macedonian,
English and Albanian. The admin tools are a separate app, `apps/admin`.
Architecture and conventions live in this folder's `CLAUDE.md`,
`.claude/rules/ui-components.md`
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

## Search

Search boxes are debounced: the input updates on every keystroke, but the
API is queried 500 ms after typing stops and only once at least 2
characters are typed (`SEARCH_DEBOUNCE_MS` and `MIN_SEARCH_LENGTH` in
`compare-product-list.constants.ts`). Search matches names in either
script, so "milka" finds МИЛКА.

## Settings (`.env.local`, see `.env.local.example`)

`NEXT_PUBLIC_*` values are baked in at build time, so a production build
needs them too.

- `NEXT_PUBLIC_API_URL`: the API (default `http://localhost:3001`).
- `NEXT_PUBLIC_SITE_URL`: the public address for canonical links and the
  sitemap.
- `NEXT_PUBLIC_IMAGES_URL`: the image host (`https://img.smetka.mk`).
- `NEXT_PUBLIC_UMAMI_URL`, `NEXT_PUBLIC_UMAMI_WEBSITE_ID`,
  `NEXT_PUBLIC_UMAMI_DOMAINS`: visit statistics; unset means no analytics.
