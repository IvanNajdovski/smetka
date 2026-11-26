@AGENTS.md

# apps/web

Next.js (App Router): the public site (home, chains, brands, products) in
Macedonian, English and Albanian, plus login, sign-up and My products
against `services/api`'s auth module (off in release 1). The admin tools are their own app, `apps/admin`. Tailwind
v4; the theme is `@smetka/ui/theme.css`, imported by `src/app/globals.css`; colors only through the tokens in
`.claude/rules/theming.md`. Component layout and hook order:
`.claude/rules/ui-components.md`. Both follow the sibling preprop project's
`apps/web`.

## Languages

- **next-intl** (`src/i18n/`): `mk` (default, no prefix), `/en`, `/sq`.
  No locale cookie and no detection (release 1 sets no cookies): the URL
  decides. `src/proxy.ts` is the middleware (Next 16's name). Every page
  lives under `app/[locale]/`; `robots.ts`, `sitemap.ts` and `icon.svg`
  stay at `app/`. Pages call `setRequestLocale()`; the layout renders
  `<html lang>` and `NextIntlClientProvider`.
- **UI text** lives in `messages/{en,mk,sq}.json`, one namespace per
  component. Keys are typed from `en.json` (`src/global.d.ts`), so a wrong
  key fails the build; add a key to all three files. Plurals and markup
  use ICU (`{count, plural, one {{count} x} other {{count} xs}}`, `t.rich`
  for `<b>` and `<link>`). Never `#` or `{x, number}`: they format with
  Intl, and Chrome has no mk/sq number data (it prints `1,104`, Node
  `1.104`), so a server-rendered page would differ from the browser. The Albanian was written by Claude: have a native speaker
  review it.
- **Links**: `Link`, `useRouter` and `usePathname` come from
  `@/i18n/navigation` (they keep the locale), never `next/link`.
  `navigation/language-switcher` in the header swaps only the locale.
- **Data names**: the API sends `name`/`nameEn`/`nameSq` (and
  `description`/`descriptionMk`/`descriptionSq`) from the `*_translations`
  tables; pick with `useLocalName()` / `localName()`: mk → mk, en → en ‖
  mk, sq → sq ‖ en ‖ mk. Product names have no sq yet (en is the fallback).
- **Formatting by hand**: `formatDenars(value, locale)` and `formatDay()`
  (no Intl, so server and browser agree).
- **SEO**: `localeAlternates()` (`seo.helpers.ts`) gives each page its
  canonical plus hreflang links (mk is `x-default`); the sitemap lists the
  mk URL with its en/sq alternates. Page titles and descriptions are still
  English + Macedonian (`bilingualName()`); localise them once the pages
  are final.
- **Accounts flag**: `NEXT_PUBLIC_ACCOUNTS_ENABLED=true` (`.env.local`)
  turns on login, sign-up, My products and the header's account links;
  off, `app/[locale]/(account)/layout.tsx` 404s them. They're English only.

## Structure

- **Inputs**: `BaseInput`, `FormField`, `FormBanner`, `FilterChip`,
  `Skeleton` and `AppLogo` come from `@smetka/ui` (`packages/ui`, shared
  with `apps/admin`). `Base*` wraps one `@headlessui/react` primitive,
  `Form*` adds label and error; forms only use `Form*`.
- **Layouts**: `header` (reads `useAuth()`, rendered per page, not in the root
  layout; logged in, `navigation/user-menu`: an avatar with the email's first
  letter opening a Headless UI `Menu` with the email, My products and Log
  out), `my-products` (`/my-products`: the followed products
  on the compare list with `followed`, from `GET /watchlist/products`; logged
  out goes to `/login`), `auth-shell` (login/sign-up chrome, with `BgGlassmorphism`).
- **Home page**: `chain-hero` (Embla, one slide per chain, loaded in two
  steps: `GET /landing/hero/chains` draws tabs, logo and flyers at once,
  `GET /landing/hero` then fills two highlight rows, skeletons until then;
  each highlight row is its own Embla row of `product-card`s, with "View
  all" under the claim; under them the chain's own brands on an `inline`
  `brand-ribbon`), `layouts/brands-section` at the bottom (all brands, top 30
  by products, on the tilted `band` ribbon)
  and, between them, `layouts/products-section` (two tabs, Promotions and
  All products, over one `lists/product-grid`: the department chips and
  the name search stay when switching, only the visible tab's list is
  fetched; Promotions from `GET /landing/deals/page`, All from
  `GET /landing/products`, both with `q`) and `layouts/brand-spotlight`
  (the top brands from `GET /landing/brands`, two at a time with "Show 2
  more brands", department chips on top filtering both the brands and
  their products; each brand is a `layouts/brand-spotlight-item`:
  `cards/brand-summary-card` left, `lists/brand-product-row` right: search,
  the brand's categories (in the picked department) on one scrolling chip
  row, its products on `highlight-product-list` with every chain's price,
  the next page loading at the row's end). Nested carousels pass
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
  in `robots.ts`); `app/robots.ts` keeps out login, sign-up and My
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

## Gotchas

- `packages/*` are built output, except `@smetka/ui` (TS source, listed in
  `next.config.ts`'s `transpilePackages`). After changing
  `@smetka/api-client` or `@smetka/validation`, rebuild them, or the page silently sends the old
  request shape.
- Typecheck with `pnpm --filter web build`: `LayoutProps` and route types are
  generated during the build, so a bare `tsc` fails.
- Theme: `context/theme` + the header toggle (`.claude/rules/theming.md`).
  No modal registry yet; see the rules files before adding
  either.
