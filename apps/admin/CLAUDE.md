@AGENTS.md

# apps/admin

Next.js (App Router): the admin tools, **local only, English only**, never
deployed. Port 3002 (`pnpm --filter admin dev` / `start`). Talks to the full
API (`services/api`'s `dist/main`, `NEXT_PUBLIC_API_URL` in `.env.local`,
default `http://localhost:3001`); the deployed public API has none of these
routes. Split out of `apps/web` on 2026-11-25; component layout, hook order
and theming follow `.claude/rules/ui-components.md` and `theming.md`, the
same as `apps/web`.

## Structure

- **Routes** sit at the root: `/to-review`, `/reports`, `/runs`, `/manufacturers`,
  `/chains`, `/brands`, `/silver`, `/gold`, `/users`, `/traffic` (plus `[id]` editors). `/`
  redirects to To review. Every page except `/login` is in the `(admin)`
  route group, whose layout is a client-side guard: anyone not signed in as
  an admin goes to `/login` (the API checks the role on every route anyway).
  The token is per origin, so signing in on `apps/web` doesn't sign you in
  here.
- **Shell**: `layouts/admin-shell` (sidebar; `wide` for side-by-side
  panels), with links to the public site (`NEXT_PUBLIC_SITE_URL`,
  `utils/constants/site.constants.ts`, default `http://localhost:3000`) and
  Log out. "Public page" on a gold product opens it on the public site.
- **Inputs**: atoms from `@smetka/ui` (`BaseInput`, `FormField`,
  `FormBanner`, `FilterChip`, `Skeleton`); admin-only ones here: selects
  `base-select`/`form-select` (Headless UI `Select`), `brand-select` (a
  form's brand field), `category-picker` (searchable subcategory pick,
  filtered client-side over the tree in both languages) and `brand-picker`
  on `base-combobox`, `manufacturer-picker`, `store-brand-picker`.
- **Plumbing** is a copy of `apps/web`'s, not shared: `api/api-client.ts`,
  `context/auth`, `context/theme` (no toggle: saved choice or system),
  `components/providers`, `forms/login-form`, the session and local-storage
  services. Change both copies if the auth or API wiring changes.

## Traffic

`/traffic`: who uses the public API most (`lists/traffic-visitor-list`,
`cards/traffic-visitor-card` with Block), `lists/traffic-block-list` and
`lists/traffic-route-list`. Range (`days`) and order (`sort`) are in the URL.
An address with 5+ browsers (`TRAFFIC_SHARED_BROWSERS`) is marked "many
browsers": its block starts on the busiest browser, and blocking everyone
asks twice. A hosting company's address starts on everyone instead; a
privacy relay (iCloud) counts as shared. "Suspicious" (tag with its reasons,
filter, and the menu's 7-day count, which links to them) comes from the API's
`reasons`; a blocked visitor no longer counts. The card says each reason with its numbers
(`traffic-visitor-card.helpers.ts`) and lists the days. Needs an API whose `DATABASE_URL`
is the NAS's, like the rest.

## Collections

`/collections`: the seasonal collections as cards (season, today's count,
corrections, links to the products and the public page);
`/collections/<slug>` lists one's products (`lists/collection-product-admin-list`)
with Add / Take out / Undo per row and quick filters Added, Taken out and
Any product (search one to add). The rules are in `services/api`; this
only records corrections (migration 0106 must be applied).

## Admin data sections

Manufacturers, Chains, Brands, Silver and Gold are each a list component
(`lists/<x>-admin-list`) on `layouts/admin-data-list`: a heading with the count, a search box, quick
filter chips with counts, the rows, and `navigation/pagination`. The search
matches any name in either script. `hooks/use-admin-list-params` keeps the
search (`q`), filters (`f`), page and extras (`chain`) in the URL, so
pages using it render inside `<Suspense>` (`useSearchParams`). The data
comes from `api/queries/admin/admin-data.queries.ts`; every key starts
`['admin-data']`, and the older admin mutations (images, merges, brand and
chain edits) invalidate it too.
- `/silver/[id]` and `/gold/[id]` edit a row with
  `forms/product-edit-form`, which sends only the changed fields (`listing`
  adds packaging, barcode and chain code).
- Brands and Manufacturers have an add box in the toolbar (name only;
  search for the new one to edit it). Each chain card has "Ingest now":
  it queues a manual archive + parse for the worker (Runs > Manual).
- Brands and Gold tick rows across pages and merge them on
  `layouts/merge-bar` (pick the one to keep, confirm).
- Gold's page also has `lists/gold-image-list` (removing an image asks
  twice), `lists/gold-member-list` (tick listings, Split them off into one
  new product), `lists/gold-link-search` (link
  a listing after the API's link-check) and `lists/gold-merge-search`
  (similar products or a search, merged into this one).
- **Every list pages through the API** (`navigation/pagination`, fed the
  API's `total`): the data sections, To review's queues, Runs and an
  expanded run's items, a brand card's products and a maker card's brands.
  Never fetch a whole list and slice it. The pager shows whenever a list has
  rows; `hooks/use-page-clamp` steps back when settling empties the last page.
- Warnings: `indicators/warning-tag` (red from `AUDIT_LIKELY_SCORE`, amber
  below) with what it saw and since when, for each open `gold_audit_findings`
  kind on a Gold row (`AUDIT_KIND_HINTS`: what a kind means and what settles
  it), the `Has a
  warning` filter, and "Newest warning first" (`sort=warning`). `/gold/[id]`
  opens with `lists/gold-warning-list`: that product's findings, newest first,
  as `audit-finding-card`s whose merge keeps the product on the page.
- Gold list rows show every image (`lists/gold-row-images`, from the list
  row's `gallery`, aggregated in SQL for the page's rows only). A thumbnail
  opens `image-preview-modal` with Remove (asks once more); the separate
  `buttons/image-upload-button` "+" takes clicked or dropped files
  (appended; the first stays primary).
- `/chains/<slug>` (the chain card's "Stores & hours"): the chain's stores
  with an open-now dot (Skopje time; the week is yours, else the chain's,
  else Google's), a status select (a person's status sticks), "Edit
  hours", which opens To review's `store-hours-card`, and "Location"
  (`forms/store-location-form`: paste Google Maps' copied coordinates or a
  place link, see how far the pin moves, fix the street; saved as a
  `manual` pin the scripts keep).
- To review groups its queues as Gold, Silver, Brands, Manufacturers,
  Chains (Chains also holds Store hours); the New tabs are those lists with `fixedFilter` = `unreleased`
  (not on the site yet). Tab, page, search (`q`), `chain` and `blocker`
  live in the URL (`useAdminListParams`; switching tabs starts clean via
  `replaceAll`). Listings, Duplicates, Audit, Held gold, Names, English names and No brand
  have the search box and chain select; Listings, Audit and Held gold also have
  reason chips with counts (`BLOCKER_CHIPS`). Listings shows one
  `cards/listing-check-card` per gold product: each waiting listing with
  Approve / Split off, and "Approve all" (one request at a time, stops on
  an error). Only the open tab's query runs (`enabled`).
- To review > Duplicates (searchable, chain select): pending
  `gold_merge_candidates` from `services/ingest/find_gold_duplicates.py`,
  paged in SQL by score (`GET /admin/merge-candidates/pending`). One
  `cards/duplicate-pair-card` per group (2-4 products), most listings first
  and kept by default: untick products that differ, pick the keeper, "Merge"
  approves the ticked subset; "Not the same" rejects the group (its pairs
  never merge or come back). The Gold list's toolbar links here with the
  count.
- To review > Tax numbers (Chains group): numbers read on receipts whose
  chain the printed shop name (or the model) gave, most cash registers first,
  with the company name, matching items and what speaks against it. Approve
  adds it to `chain_tax_numbers`, so receipts find the chain by it; Reject
  holds for that number and chain for good.
- To review > Audit (searchable, chain select, score select, kind chips with
  counts): open `gold_audit_findings` scored 4+ (the select: 5+, 3+ or all,
  `score` in the URL; `sort=newest` by when it was found) from
  `services/ingest/audit_gold_findings.py`, highest score first
  (`GET /admin/audit-findings`, the kind travels as `blocker`). One
  `cards/audit-finding-card` each: the evidence in words, the product(s)
  with every listing, the chains it points at in amber. "Looks right" sets
  `correct` (never comes back), "Fixed" sets `fixed` after you split a
  listing off on the product page; a same-name / near-duplicate pair merges
  into the product with more listings and is marked `fixed`.
- To review > Brand doubts: silver rows with `brand_review` set (migration
  0076): a listing outside its brand's usual department whose raw text never
  names the brand, the reason (and a guessed brand) shown in amber on a
  `silver-review-card`. Changing the brand, "No brand" or "Looks right"
  clears the flag; the count and list skip out-of-scope departments.
- Reports (`lists/report-admin-list`, `cards/report-card`): what visitors
  sent with "Report a problem", newest first. Products / Brands / Chain requests tabs with
  open counts, a status select (Open, Resolved, Dismissed), reason chips
  (any of, with counts) and the search; `target`, `status`, `f`, `q` and
  page in the URL. A card links the product (`/gold/[id]`) or brand
  (Brands searched by name) and its public page; Resolved / Dismiss, or
  Reopen. The Chain requests tab lists "Store missing? Request it": kind
  chips as the reasons, an Owner / Shopper chip, the town, and for owners
  the store count and contact.
- Runs: the filters on top (a `inputs/base-multi-select` of run kinds,
  none picked = all; chain; ingest job and "hide empty polls" while ingest
  is included; Failed only), then `lists/runs-day-board` (a day's state per
  chain, Earlier / Later / Today, the evening gold run; a chain's name sets
  the chain filter; "Stores 23 / 81" under a chain's ingest opens
  `lists/ingest-chain-stores`, its stores by download state, refreshed every
  15 s while the run works on it; `indicators/list-age-warning` when the chain
  had no new price list for 3 days or more, on the Chains cards too), then one list of every matching run, newest first
  (`GET /admin/runs`). `kinds`, day, chain, `failed`, `job`, `polls` and
  page are in the URL.

## Gotchas

- `@smetka/ui` is TS source (`transpilePackages` in `next.config.ts`); the
  other `packages/*` are built output: rebuild `@smetka/api-client` or
  `@smetka/validation` after changing them, or the page silently sends the
  old request shape.
- Typecheck with `pnpm --filter admin build`: `LayoutProps` and route types
  are generated during the build.
