# Task: company pages (maker or distributor) on the public site

Written 2026-12-04 for a Claude Code session on the second account. Where
this brief says "recommended", it is the owner's starting point; ask the
owner before changing a product decision, not before an implementation
detail.

Read first: root `CLAUDE.md`, `services/api/CLAUDE.md` (Landing section),
`apps/web/CLAUDE.md`, `.claude/rules/ui-components.md`,
`.claude/rules/theming.md`. The brand page (`apps/web/src/app/[locale]/brands/[id]/page.tsx`,
`GET /landing/brands/:id`) is the closest existing page: follow it.

## What the page is

A public page per **company**: a manufacturer, a brand owner or a
distributor. It shows:

1. **Header**: logo, name (per locale), kind ("Manufacturer" /
   "Distributor"), country, website, description when there is one.
2. **Its brands**, in two groups when both exist: brands it **makes**
   (`brands.manufacturer_id`) and brands it **distributes in North
   Macedonia** (new, below). Each brand card: logo, name, released product
   count, link to the brand page. Own labels (store brands) left out, like
   the brand directory.
3. **Products on promotion today** across all those brands: the home page's
   deal rules exactly (prices from `gold_chain_prices`, the same discount
   band, released gold with an image, enabled chains, no unconfirmed or
   second-class prices), widely sold first, then the deeper cut; paged.
   Product cards are the existing deal/product cards.
4. **All its products** below the deals: the compare list (`/landing/products`)
   narrowed to the company's brands, paged, with the department chips.

Links in: the brand page header says "Made by <company>" and, when known,
"Distributed in North Macedonia by <company>", both linking here. Company
pages go in the sitemap (only companies with at least one released product
with an image). A `/companies` directory page is **not** part of this task.

Languages mk (default) / en / sq like every page; light and dark theme;
works at phone width.

## Data

The owner's reviewing account is filling the data on two branches
(`review-makers`, `review-brand-makers`): makers per brand, companies'
kind/country/website, and each brand's distributor (in North Macedonia
first, else one in the region). The page must work today with what exists
(876 companies, 1,845 brands with a maker, no distributors yet) and fill in
as the reviews are applied.

Recommended schema (one migration, a real file in `services/api/drizzle/`):

- `manufacturers` stays the companies table (renaming it is not worth the
  churn). Add `kind varchar(20)` (`manufacturer` | `brand_owner` |
  `distributor`, null = not reviewed yet; enum in shared-types,
  `CompanyKindEnum`).
- New `brand_distributors`: `id`, `brand_id` (FK brands, cascade),
  `company_id` (FK manufacturers, cascade), `country char(2)` (MK, RS, HR,
  SI, BA, ME, XK, AL, BG, GR), `source_url varchar(512)` (the evidence),
  `created_at`; unique `(brand_id, company_id, country)`; index both FKs.
  The page and the brand-page link use `country = 'MK'` only; regional rows
  are stored for the admin and later use.
- Brand merge (`catalog-admin` `mergeBrands`) must move
  `brand_distributors` rows (a new FK to `brands`, see services/api
  CLAUDE.md), and a company merge, if you add one, must move both.

**Migrations are not applied by the deploy.** Say in the PR description, at
the top, that it contains drizzle SQL, so the owner applies it on the NAS
before merging (a past merge without that broke logins).

## API (public, `landing`)

- `GET /landing/companies/:id`: the header, the two brand groups (with
  logos and released counts) and the department chips; 404 for a company
  with no released product with an image. Cached 10 minutes per company
  like `brands/:id`.
- `GET /landing/companies/:id/deals?page=&pageSize=`: the deals, built with
  the existing deals code narrowed to the company's brand ids (add a brand
  filter to it rather than copying it), paged in SQL or sliced from the
  cached deal list.
- The full product list reuses `GET /landing/products` with a new
  `companyId` filter (beside `brandId`), so pricing stays identical.
- `GET /landing/brands/:id` gains `distributor` (MK) beside `manufacturer`.
- `GET /landing/sitemap` gains company ids.
- Admin (local only): `PATCH /admin/catalog/manufacturers/:id` takes `kind`;
  brand detail can add/remove a distributor (company + country +
  source_url). A minimal form is enough; the reviews will load most rows by
  script.

Every route the web calls gets its Zod schema (`packages/validation`), its
client method (`packages/api-client`) and its types
(`packages/shared-types`) in the same change; rebuild the packages.

## Web

- `apps/web/src/app/[locale]/companies/[id]/page.tsx`, server-rendered like
  the brand page, with `generateMetadata` (title, description, canonical,
  hreflang) and the existing Umami page events.
- Reuse the brand page's header, brand cards and product grid components;
  shared atoms come from `@smetka/ui`. No new colours: theme tokens only.
- Empty states: no deals today ("No promotions today"), no distributed
  brands (hide the group).
- Strings in the three locale files.

## Tests and checks

- API: unit specs for any new helpers (brand grouping, the deal filter),
  service specs with the fake Drizzle builder like the landing specs.
- `pnpm build`, `pnpm run lint`, `pnpm run typecheck`, `pnpm run test`
  from the root must pass (CI runs the same).
- Try it against real data: `pnpm db:up` locally has no data; ask the owner
  for a snapshot (`pnpm db:restore`) or test against the owner's API. Check
  a big maker (Vitaminka, Podravka), a small one, and one with no deals.

## Branch and PR

Work on `claude/company-page`, push it, open a PR against `master` with
the repo's PR template. The owner merges; never merge it yourself.
