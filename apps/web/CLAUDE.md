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
  lives under `app/[locale]/`; `robots.ts`, `sitemap.ts` and the icons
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
- **Header nav**: wide screens (`md`+) show `navigation/chains-menu` (a Headless
  UI `Menu` of every chain plus "All chains", `/chains`), a Brands link
  (`/brands`) and a Products link (`/products`), in that order; narrow screens get
  `navigation/mobile-nav`, a hamburger `Popover` hanging off the `relative`
  header with the same links (Chains unfolds; following a link closes it via
  `CloseButton`). Both read the chains from `hooks/use-nav-chains` (the hero
  chains query the footer shares, so no extra request).
- **Data names**: the API sends `name`/`nameEn`/`nameSq` (and
  `description`/`descriptionMk`/`descriptionSq`) from the `*_translations`
  tables; pick with `useLocalName()` / `localName()`: mk → mk, en → en ‖
  mk, sq → sq ‖ en ‖ mk. Product names have no sq yet (en is the fallback).
- **Formatting by hand**: `formatDenars(value, locale)`, `formatDay()` and
  `formatSize(size, locale)` (units per language: 500 г / 500 g, 2 ком /
  2 pcs / 2 copë; the API's `sizeLabel` is English, a fallback only). No
  Intl, so server and browser agree.
- **Search is debounced**: every product search box (home products,
  chain and My products lists, brand rows) binds the input directly but
  queries with `useDebounce(search.trim(), SEARCH_DEBOUNCE_MS)` (500 ms) and
  only from `MIN_SEARCH_LENGTH` (2) characters, both in
  `compare-product-list.constants.ts`. A new search box reuses them; never
  query per keystroke. The analytics `search` event fires once per settled
  term, after the debounced query has loaded.
- **Analytics (Umami on the NAS)**: `providers/analytics-script` loads it
  only when `NEXT_PUBLIC_UMAMI_URL` and `NEXT_PUBLIC_UMAMI_WEBSITE_ID` are
  set (baked in at build; `NEXT_PUBLIC_UMAMI_DOMAINS=smetka.mk` in
  production). Query strings and hashes are excluded; login, sign-up and My
  products page views are dropped (`UNTRACKED_PATHS`). Events are named in
  `AnalyticsEventEnum` (`analytics.constants.ts`) and sent with
  `AnalyticsServices.track()` (a no-op without Umami), or with Umami's
  `data-umami-event` attributes on plain external `<a>` links. Searches go
  through `useTrackSearch` (where + result count). Never send typed text,
  contacts, emails or ids of people; a new event is added to the enum and
  to the privacy text if it records anything new.
- **Privacy policy and terms**: `/privacy` and `/terms` (`layouts/legal-page`),
  texts in the `Privacy` / `Terms` namespaces as section arrays (`t.raw`;
  `{operator}` and `{email}` are filled in, a "- " paragraph is a list
  item). The operator, contact email and "last updated" date are
  `SITE_OPERATOR`, `SITE_CONTACT_EMAIL` and `LEGAL_UPDATED` in
  `site.constants.ts`. Linked from the footer, the sitemap and the owner
  contact field. Keep them true: anything new that collects data, sets a
  cookie or sends visitors' data to another service (Umami, accounts, the
  receipt app) updates the privacy text and `LEGAL_UPDATED` in the same
  change. The privacy text promises server logs kept at most 30 days and
  owner contacts at most 12 months after a request is closed.
- **Phones and tablets**: no page may scroll sideways at 360 px. Every link
  or button is at least 24 px tall to tap: pad small text links and cancel
  the padding with a negative margin (`py-1 -my-1`) so the look stays.
  Inside cards, lay out by the card's width (`@container`, as the product
  card's price rows do), not the screen's. The hero slide and the chain
  page header show the chain-logo panel only from `lg` (the logo is beside
  the name anyway); from `lg` the logo is always centred in that box and
  the flyers sit small (`compact`) in its bottom-left corner, absolute and
  unlabelled, so they add no height and stay clear of the logo.
- **Share card**: `public/og-image.png` (1200x630: logo, "Сметка", the
  slogan) is the layout's default Open Graph image (`SHARE_IMAGE_PATH`);
  chain, brand and product pages send their own logo or photo. Re-render it
  if the logo or slogan changes.
- **Icons**: `app/icon.svg` (follows the theme) plus raster copies of its
  light version for search engines and phones: `favicon.ico` (16/32/48),
  `icon1.png` (192, also the Organization logo in the JSON-LD) and
  `apple-icon.png` (180, on the paper colour). Google's result favicon
  wants a raster icon, a multiple of 48 px. Re-render all three with sharp
  if the logo changes.
- **SEO**: `localeAlternates()` (`seo.helpers.ts`) gives each page its
  canonical plus hreflang links (mk is `x-default`); the sitemap lists the
  mk URL with its en/sq alternates. Every page's title and description is
  in the page's language.
- **Account flags** (`utils/constants/features.constants.ts`, baked at
  build): `NEXT_PUBLIC_ACCOUNTS_ENABLED=true` turns on log in, My products,
  saving and Shop now (off: `app/[locale]/(account)/layout.tsx` 404s them).
  `NEXT_PUBLIC_SIGNUP_ENABLED=true` adds /signup and the header's Log in /
  Sign up buttons (off: /signup 404s, existing accounts open /login
  directly). `NEXT_PUBLIC_RECEIPTS_ENABLED=true` adds Scan receipt and the
  Receipts pages (off: nothing mentions receipts; the public API has no
  receipt routes anyway). Locally set all three in `.env.local`; production
  sets only accounts. Account pages are out of robots and analytics
  (`robots.ts`, `UNTRACKED_PATHS`).
- **Shop now**: `modals/shop-plan-modal` (`buttons/shop-now-button` on
  My products, and the user menu). Asks the browser for the location
  (sent rounded to 3 decimals); refused or unavailable, a town select
  (`GET /watchlist/shop-towns`, remembered as `smetka.shopTown`). Shows
  the plan for 1 / 2 / 3 stores as `cards/shop-plan-store-card`s (chain,
  store, distance or "in <town>, exact spot not on our map yet",
  Directions only for exact pins, items with prices), what no chosen store
  has, and "Your products" checkboxes that re-ask with `productIds`.
  `maps/shop-route-map` draws the plan: the user's rounded start, numbered
  stops (exact pins only) and the car route from `useShopRouteQuery`
  (`POST /watchlist/shop-route`, our own OSRM): its road `path`, its stop
  order and "12 min · 5.8 km by car". With no route (OSRM off or down) it
  falls back to a dashed straight line in the shortest straight-line order
  (`routeOrder`). The cards follow the shown order so the numbers match;
  unpinned stores come last, and a note under the map names them ("Stores 2 and 3 aren't on the map yet"); the drive time then says "to store 1". The map refits on resize (a `ResizeObserver`), since it first measures while the modal is still animating open. "Route in Google Maps" links every stop
  (pins, or chain + address + town for unpinned ones) with no `origin`, so
  Google starts from the device and our location never goes in a URL.
- **Receipt scanning in the browser**: `modals/receipt-scan-modal` (header's
  `buttons/scan-receipt-button`, the user menu, Receipts) reads the photo
  on the device with `utils/services/receipt-ocr.services.ts`: `zxing-wasm`
  finds the fiscal code (raw bytes, base64'd exactly; no code = "retake",
  nothing sent). **The code is a Data Matrix on most MK receipts, a QR on
  some**: jsQR-style QR-only readers miss it. Its `.wasm` is served from
  `public/zxing/` (copied from node_modules by `scripts/copy-zxing-wasm.mjs`
  on `dev`/`build`, gitignored); bumping `zxing-wasm` means updating
  `ZXING_WASM_URL`. A small code photographed from afar (~6 px per module)
  won't read, the modal keeps the photo and asks for a close-up of the
  code (`ReceiptScanStepEnum.CloseUp`); the text still comes from the first
  photo. Some printers' codes (Spar, Tinex) don't read in zxing even sharp
  and close: thermal dots bleed into each other. Before the text is read,
  `prepareForOcr` keeps only the paper (largest bright, colourless patch;
  the table or rug around it is painted white, else Tesseract reads it as
  junk rows), scales it to ~1400 px wide and turns it upright (deskew by
  row profile). Then `tesseract.js` (`mkd`+`eng`, imported only when a photo is
  read; models from jsDelivr on first use, cached by the browser) reads
  the lines, grouped into rows like mobile's (`ocr-rows.helpers`). Only
  `{ qrPayloadBase64, ocrLines }` goes to `POST /receipts`; the photo never
  leaves the device. The result lists Matched lines (follow heart, link to
  the product) and Not matched ones, each opening
  `lists/receipt-line-suggestions` (pick = `POST .../match`, the line moves
  over). `tesseract.js` is `false` in `pnpm-workspace.yaml` `allowBuilds`
  (its postinstall is only a donation message).

## Structure

- **Inputs**: `BaseInput`, `FormField`, `FormBanner`, `FilterChip`,
  `Skeleton` and `AppLogo` come from `@smetka/ui` (`packages/ui`, shared
  with `apps/admin`). `Base*` wraps one `@headlessui/react` primitive,
  `Form*` adds label and error; forms only use `Form*`.
- **Layouts**: `header` (reads `useAuth()`, rendered per page, not in the root
  layout; logged in, `navigation/user-menu`: an avatar with the email's first
  letter opening a Headless UI `Menu` with the email, My products, Receipts,
  Scan receipt and Log out), `account-shell` (every account page: My
  products / Receipts tabs, title, and the guard: logged out goes to
  `/login`), `my-products` (`/my-products`: the followed products on the
  compare list with `followed`, from `GET /watchlist/products`; unfollowing
  shows an "Undo" toast for 8 s that follows again, found through
  `useMutationState` on `WATCHLIST_TOGGLE_KEY`), `receipts-page`
  (`/receipts`: `cards/receipt-summary-card`s, "Load more") and
  `receipt-page` (`/receipts/[id]`: `lists/receipt-line-list`, Delete with
  a confirm step), `auth-shell` (log in / sign up, `mode` prop: the form card with Log in / Sign up tabs, language and theme, back to the site; on `lg`+ a panel in the inverse colors (`bg-foreground`/`text-background`) with what an account gives; texts in the `Auth` namespace; the show-password eye is `buttons/password-reveal-button`, passed as `FormField`'s `trailing`).
- **Home page**: `chain-hero` (Embla, one `layouts/chain-hero-slide` per chain: the chain's own colour (`brandColor`, else teal) as accent bar and tint, logo + name + store/product counts, the lead highlight as the big claim with "See the deals" and "Stores and flyers", the logo panel with the flyers under it; paid places 1-3 (`chains.hero_position`, set on the admin Chains card) come first labelled "Promoted", the rest in a new random order on every load; loaded in two
  steps: `GET /landing/hero/chains` draws tabs, logo and flyers at once,
  `GET /landing/hero` then fills two highlight rows, skeletons until then;
  each highlight row is its own Embla row of `product-card`s, with "View
  all" under the claim; under them the chain's own brands on an `inline`
  `brand-ribbon`), then `layouts/products-section` (two tabs, Promotions and
  All products, over one `lists/product-grid`: the department chips and
  the name search stay when switching, only the visible tab's list is
  fetched; Promotions from `GET /landing/deals/page`, All from
  `GET /landing/products`, both with `q`) and `layouts/brand-spotlight`
  (the top brands from `GET /landing/brands`, two at a time with "Show 2
  more brands", department chips on top choosing which brands show
  (each brand's row still shows all its products, that department's first) (every chip row is `navigation/filter-chip-row`); each
  brand is a `layouts/brand-spotlight-item`:
  `cards/brand-summary-card` left, `lists/brand-product-row` right: search,
  the brand's categories on one scrolling chip
  row, its products on `highlight-product-list` with every chain's price,
  the next page loading at the row's end; under the brands and "Show more", all brands, top 30 by products, on the tilted `band` ribbon, from `GET /landing/hero/chains`), then
  `layouts/home-about` and `layouts/app-teaser`. Every page ends with
  `layouts/site-footer` (chains from `GET /landing/hero/chains`, home
  sections, contact, language). Nested carousels pass
  `ownDragOnly` (`utils/helpers/carousel.helpers.ts`) as `watchDrag` and mark
  their viewport `data-carousel`, so a drag moves only the innermost one.
  `product-card` follows the hotels_airbnb StayCard: `image-gallery`, the brand (logo, name) over the name, a
  `follow-button` heart (logged-in only, deals only; adds to the watchlist),
  name, then either one row per chain (deals, `offers`: 3, then "View more"
  opens every chain in a Headless UI popover, so the grid row doesn't
  stretch) or the price and the market average (hero: the slide's chain, not
  named on the card; no heart). The badge names itself ("promo" amber /
  "vs avg" teal). Below `sm` the card is a grid: small photo with brand and
  name beside it, price rows across the full width (its body is
  `display: contents`); product grids are one column and Embla rows show
  88% of a card there.
  Gallery images are `draggable={false}` so a mouse drag swipes them.
  `/chains/[slug]/[departmentId]` ("View all", `chain-department-products`)
  is every product the chain sells in that department, on the same compare
  list filtered to the chain.
- **Products, chains and brands indexes**: `/products`
  (`layouts/products-page`, `GET /landing/products/rows`) has department
  chips and a search. "All" shows every department as a
  `lists/product-category-row` (name, count, "View all", its most widely
  sold products on a `highlight-product-list` with every chain's price); a
  department chip (or a row's "View all") swaps the rows for its
  subcategories and adds a subcategory chip row; a subcategory or a search
  shows the `product-grid` for it (`GET /landing/products`). The picked
  department and subcategory live in the URL: `/categories/<department>[/<subcategory>]`
  (`app/[locale]/categories/[...slug]`, slugs from the English names,
  `utils/helpers/category-path.helpers.ts`; unknown slug → 404) renders the
  same layout opened there. A chip or "View all" (a real `<a>`) calls
  `history.pushState`, so the search stays and Back works; the layout reads
  the category from `usePathname()`, never from local state. `/chains` (`layouts/chain-directory-page`, `GET
  /landing/chains`) is every chain as a full-width `cards/chain-stores-card`:
  counts, links, a row of its products at its own price (promotions first),
  and its stores folded in a `Disclosure` (town columns, scrolling panel); a
  client-side search over chain, store and town names narrows the cards and
  opens the matches. `/brands` (`layouts/brand-directory-page`, `GET
  /landing/brands/directory`) is every brand with a released product as
  `cards/brand-directory-card`s two to a row (maker, product and chain
  counts, four products with their lowest price), most products first,
  "Load more", department chips (the cards' products and counts follow the
  department) and the API's either-script name search. The server renders
  the first data of each. All three are in the sitemap and the header.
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
  files served from `public/`; v5 inlines it) on OpenFreeMap's `positron`
  style (`dark` in dark mode, the map rebuilt on a theme change; no key), loaded with `next/dynamic`,
  `ssr: false`. Circle layers on a GeoJSON source coloured from the theme
  tokens at load: filled teal for a street address, hollow for an
  approximate one; clusters above 40 pins. Keep the OSM attribution.
- **Store availability**: `indicators/store-availability` is a small pie
  beside a chain's price (product cards and product page rows; teal at
  every store, an amber slice for some) from the offer's `availability`.
  Hovering, focusing or tapping it opens a Headless UI `Popover` (opened on
  hover by `hooks/use-hover-popover`, closed after `HOVER_CLOSE_MS` off it) with
  "at 23 of 40 stores"; on the product page it also lists that chain's
  stores holding the product (`GET /landing/products/:id/stores`, loaded on
  first open) with a Google Maps "See directions" link
  (`utils/helpers/maps.helpers.ts`: coordinates only when not approximate,
  else chain, store and town).
- **Price spread and grade**: under a chain's price, beside the pie,
  `indicators/price-range` shows 1-3 amber bars when its stores' prices
  differ (`offer.priceRange`; Headless UI popover "49–89 ден", via
  `hooks/use-hover-popover`, shared with the pie). `indicators/produce-grade`
  is the produce chip after the chain name: Екстра (teal), 1. класа
  (neutral), 2./3. класа (amber; those rows sort last, never cheapest).
- **Brand and product pages**: `/brands/[id]` (`layouts/brand-page`: a
  header with logo, description, website and `cards/manufacturer-card`, the
  brand's categories as `filter-chip`s that filter the compare list below
  (`brandId`, `categoryId`), then similar brands on `brand-ribbon`) and
  `/products/[id]` (`layouts/product-page`: the full-size `image-gallery`
  left and the facts right: brand, name, size, best price,
  `indicators/diet-badges`, ingredients, allergens, additives, nutrition and
  the Open Food Facts credit when the API sends `dataCredit`, all hidden
  while `PRODUCT_LABEL_ENABLED` (`features.constants.ts`) is false, as in
  release 1; under the best price, every chain's price, cheapest first
  (the cheapest a tinted, teal-bordered card, the others with "+N den"
  against it); then the brand and maker; an `unconfirmed`
  offer comes last, greyed, with its store counts, and never gets
  "Cheapest" or into the JSON-LD; cards show it as "4/10 stores"; a
  `secondClass` offer is treated the same way with a "2nd class" chip, and
  a chain can then have two rows, so offer rows key on `offerKey()`;
  `isAsideOffer()` in `utils/helpers/offer.helpers.ts` covers both). A card's photos and
  name open the product page and its brand line the brand page; the
  ribbons' logos link to brand pages. Diet badges show only known facts: an
  unknown flag shows nothing, never "no".
- **Report a problem**: `buttons/report-problem-button` (under the product
  page's prices, "Spotted something wrong?", and beside the brand header's
  buttons) opens `modals/report-problem-modal`: reason chips (one or more),
  a chain select when "Wrong price" or "Not sold at a chain shown" is
  ticked, an optional note, a hidden `website` field for bots; posts
  `POST /reports/products|brands`; a 429 says to wait. Texts in the
  `ReportProblem` namespace.
- **Store missing? Request it**: `buttons/request-chain-button` (under the
  home page's chain tiles in `chain-hero`, and in the footer; `owner`
  makes it "Own a store or chain? Get listed") opens
  `modals/request-chain-modal`: shopper / owner chips, name (required),
  for an owner a contact (required) and store count, store kind chips,
  town, a note; posts `POST /reports/chains`. Texts in `RequestChain`.
- **Search engines**: the chain, brand and product pages are server-rendered
  the chain page's way (`serverApiClient`, `cache()`d loader shared by
  `generateMetadata` and the page, `initialData`, `revalidate = 3600`, 404
  for an unknown id). Their titles and descriptions are in the page's
  language: the name via `localName()`, the text from the `ProductMeta` /
  `BrandMeta` / `ChainMeta` messages (`productDescription()`,
  `brandDescription()` in `utils/helpers/seo.helpers.ts`; a brand's English
  blurb leads only on /en). Brand titles read "<brand> производи и акции" /
  "<brand> Products and Promotions" / "Produktet dhe aksionet <brand>"; chain titles "<chain>:
  продавници, брендови, производи, акции" (the user's wording, 2026-11-29). They print schema.org JSON-LD (Product with an `AggregateOffer` in
  MKD, Brand) named in the page's language, the other script as
  `alternateName`. A product with no confirmed price prints no Product at
  all: Google flags a Product without offers, review or aggregateRating as
  a critical error, and we have no reviews or ratings. The home page prints Organization + WebSite
  (`siteJsonLd()`); there's no `SearchAction`, as the site has no search URL. The index pages (`/products`, `/categories/…`, `/chains`,
  `/brands`) have titles and descriptions in the page's language (`metaTitle`
  / `metaDescription` / `categoryMeta*` messages) and print a
  `BreadcrumbList` plus an `ItemList` of the pages they link to
  (`breadcrumbJsonLd()`, `itemListJsonLd()`). The sitemap also lists every
  department and subcategory page. A brand with no products is `noindex`. `app/sitemap.ts` lists
  home, chains, products and brands from `GET /landing/sitemap` (one file
  until 50,000 URLs, then split with `generateSitemaps()` and list each part
  in `robots.ts`); `app/robots.ts` keeps out login, sign-up, My
  products and the raw `/api/`. Canonical and sitemap URLs use `NEXT_PUBLIC_SITE_URL`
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
  Modals open through the registry (ui-components.md): `context/modal`
  (`useModal().openModal(ModalTypeEnum.X, config)`), rendered lazily by
  `modals/modal-renderer`, mounted in `providers`.
