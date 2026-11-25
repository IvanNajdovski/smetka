@AGENTS.md

# apps/web

Next.js (App Router): the marketing page (`src/app/page.tsx`), login and
sign-up against `services/api`'s auth module, and the `/admin` pages
(to review, runs, and the data sections: manufacturers, chains, brands,
silver, gold). Tailwind v4 with
CSS-first config in `src/app/globals.css`; colors only through the tokens in
`.claude/rules/theming.md`. Component layout and hook order:
`.claude/rules/ui-components.md`. Both follow the sibling preprop project's
`apps/web`.

## Structure

- **Inputs**: `components/inputs/{base-input,form-field,form-banner,...}` —
  `Base*` wraps one `@headlessui/react` primitive, `Form*` adds label and
  error; forms only use `Form*`. Selects are `base-select`/`form-select`
  (Headless UI `Select`); `brand-select` is a form's brand field.
  `category-picker` (the review cards' searchable subcategory pick, filtered
  client-side over the tree in both languages) and `brand-picker` build on
  `base-combobox`.
- **Layouts**: `header` (reads `useAuth()`, rendered per page, not in the root
  layout; logged in, `navigation/user-menu`: an avatar with the email's first
  letter opening a Headless UI `Menu` with the email, My products, Admin for
  admins, and Log out), `my-products` (`/my-products`: the followed products
  on the compare list with `followed`, from `GET /watchlist/products`; logged
  out goes to `/login`), `auth-shell` (login/sign-up chrome, with `BgGlassmorphism`),
  `admin-shell` (`wide` for side-by-side panels).
- **Home page**: `chain-hero` (Embla, one slide per chain, loaded in two
  steps: `GET /landing/hero/chains` draws tabs, logo and flyers at once,
  `GET /landing/hero` then fills two highlight rows, skeletons until then;
  each highlight row is its own Embla row of `product-card`s, with "View
  all" under the claim; under them the chain's own brands on an `inline`
  `brand-ribbon`), `layouts/brands-section` at the bottom (all brands, top 30
  by products, on the tilted `band` ribbon)
  and `deals-section` (the deals, 12 a page with "Load more" from
  `GET /landing/deals/page`, then `lists/compare-product-list`: every
  other product in the filter with each chain's price, a name search and
  "Load more"; while searching, the deals show in it too). Nested carousels pass
  `ownDragOnly` (`utils/helpers/carousel.helpers.ts`) as `watchDrag` and mark
  their viewport `data-carousel`, so a drag moves only the innermost one.
  `product-card` follows the hotels_airbnb StayCard: `image-gallery`, the brand (logo, name) over the name, a
  `follow-button` heart (logged-in only, deals only; adds to the watchlist),
  name, then either one row per chain (deals, `offers`: 3, then "View more"
  expands) or the price and the market average (hero: the slide's chain, not
  named on the card; no heart).
  Gallery images are `draggable={false}` so a mouse drag swipes them.
  `/chains/[slug]/[departmentId]` ("View all", `chain-department-products`)
  is every product the chain sells in that department, on the same compare
  list filtered to the chain.
- **Chain page**: `/chains/[slug]` (`layouts/chain-page`, opened from the
  hero's logo, the department page's heading and the product page's price
  rows; product cards don't link chains, the card is already a link): the
  chain with website, store count and flyers, its hero highlights
  (`lists/chain-highlight-list`, shared with the hero), its stores on
  `maps/store-map` beside a list with a town filter, then everything it
  sells on the compare list. **Server-rendered**: `page.tsx` fetches
  `GET /landing/chains/:slug` with `api/server-api-client.ts` (no session;
  `API_URL` overrides the base on the server), passes it as react-query
  `initialData`, sets `generateMetadata` and revalidates hourly. Anything a
  server-rendered page prints must not depend on the machine's locale:
  Node's Intl data differs from the browser's (`formatDenars()` formats by
  hand for that reason).
- **Store map**: `maps/store-map` is MapLibre GL **5** (v6 needs its worker
  files served from `public/`; v5 inlines it) on OpenFreeMap's `liberty`
  style (no key; light in both themes), loaded with `next/dynamic`,
  `ssr: false`. Circle layers on a GeoJSON source coloured from the theme
  tokens at load: filled teal for a street address, hollow for an
  approximate one; clusters above 40 pins. Keep the OSM attribution.
- **Brand and product pages**: `/brands/[id]` (`layouts/brand-page`: a
  header with logo, description, website and `cards/manufacturer-card`, the
  brand's categories as `filter-chip`s that filter the compare list below
  (`brandId`, `categoryId`), then similar brands on `brand-ribbon`) and
  `/products/[id]` (`layouts/product-page`: the full-size `image-gallery`
  left and the facts right: brand, name, size, best price,
  `indicators/diet-badges`, ingredients, allergens, additives, nutrition and
  the Open Food Facts credit when the API sends `dataCredit`; then the brand
  and maker; then every chain's price, cheapest first; an `unconfirmed`
  offer comes last, greyed, with its store counts, and never gets
  "Cheapest" or into the JSON-LD; cards show it as "4/10 stores"; a
  `secondClass` offer is treated the same way with a "2nd class" chip, and
  a chain can then have two rows, so offer rows key on `offerKey()`;
  `isAsideOffer()` in `utils/helpers/offer.helpers.ts` covers both). A card's photos and
  name open the product page and its brand line the brand page; the
  ribbons' logos link to brand pages. Diet badges show only known facts: an
  unknown flag shows nothing, never "no".
- **Search engines**: the chain, brand and product pages are server-rendered
  the chain page's way (`serverApiClient`, `cache()`d loader shared by
  `generateMetadata` and the page, `initialData`, `revalidate = 3600`, 404
  for an unknown id). Their titles and descriptions carry both the English
  and Macedonian names (`utils/helpers/seo.helpers.ts`, `bilingualName()`),
  and they print schema.org JSON-LD (Product with an `AggregateOffer` in
  MKD, Brand). A brand with no products is `noindex`. `app/sitemap.ts` lists
  home, chains, products and brands from `GET /landing/sitemap` (one file
  until 50,000 URLs, then split with `generateSitemaps()` and list each part
  in `robots.ts`); `app/robots.ts` keeps out `/admin`, login, sign-up and My
  products. Canonical and sitemap URLs use `NEXT_PUBLIC_SITE_URL`
  (`utils/constants/site.constants.ts`; unset is localhost, so set it in
  production). The lists on these pages still load in the browser, so a
  crawler finds products through the sitemap, not the brand page's list.
- **Forms**: `login-form`, `signup-form`, driven by `hooks/use-form-submit`:
  parse with a `@smetka/validation` schema, call a react-query mutation, map
  Zod/API errors to field or form messages. Its field-name type is derived
  from the schema (`Extract<keyof TInput, string>`), so call sites pass no
  type arguments; preprop's `useFormSubmit<TField>(...)` shape doesn't
  typecheck here.
- **Auth**: `context/auth` (`AuthProvider`/`useAuth`) reads the token from
  `localStorage` via `useSyncExternalStore` (no SSR mismatch;
  `utils/services/session.services.ts`). No refresh token: an expired token
  fails `/auth/me` and the header shows "Log in". Sign-up logs in right after
  `POST /auth/register` (which returns the user, not a token); a 409 shows on
  the email field.
- **API**: `api/api-client.ts` (an `@smetka/api-client` `ApiClient` with
  `NEXT_PUBLIC_API_URL` from `.env.local`, default `http://localhost:3001`),
  then `api/services/*` and `api/queries/*` (react-query hooks).
  `components/providers` wires `QueryClientProvider` + `AuthProvider`.
- Uploaded brand/chain images come back as either a full URL or a relative
  `/uploads/...` path; render them through `resolveAssetUrl()`.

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
- `/admin/silver/[id]` and `/admin/gold/[id]` edit a row with
  `forms/product-edit-form`, which sends only the changed fields (`listing`
  adds packaging, barcode and chain code).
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
- Gold list rows show every image (`lists/gold-row-images`, from the list
  row's `gallery`, aggregated in SQL for the page's rows only). A thumbnail
  opens `image-preview-modal` with Remove (asks once more); the separate
  `buttons/image-upload-button` "+" takes clicked or dropped files
  (appended; the first stays primary).
- To review groups its queues as Gold, Silver, Brands, Manufacturers,
  Chains; the New tabs are those lists with `fixedFilter` = `unreleased`
  (not on the site yet). `/admin/catalog` redirects to Gold and
  `/admin/review` (the old Quality review) to To review.

## Gotchas

- `packages/*` are built output. After changing `@smetka/api-client` or
  `@smetka/validation`, rebuild them, or the page silently sends the old
  request shape.
- Typecheck with `pnpm --filter web build`: `LayoutProps` and route types are
  generated during the build, so a bare `tsc` fails.
- Theme: `context/theme` + the header toggle (`.claude/rules/theming.md`).
  No modal registry yet; see the rules files before adding
  either.
