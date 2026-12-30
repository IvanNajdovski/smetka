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
  `@/i18n/navigation` (they keep the locale), never `next/link`. That `Link`
  prefetches only on hover, touch or focus (`navigation/intent-link`); pass
  `prefetch` to get Next.js's scroll-into-view prefetch for one link.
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
- **Header search** (`navigation/header-search`): a field from `lg` up (the
  slogan beside the logo now shows only from `2xl`, to make room), a
  magnifier below `lg` that opens it in a row under the header. Its
  dropdown shows the first 6 matches (`HEADER_SEARCH_RESULTS`; same 500 ms /
  2 letters as every search) and "All N results"; Enter opens
  `/products?q=…`. The Products page keeps its search in the address: a
  `?q=` changed from outside (the header, Back) resets the box, the box's
  own changes only `replaceState` the address. `navigation/url-query-sync`
  reads `?q=` inside its own `<Suspense>` so the page still renders on the
  server; never call `useSearchParams` in a page component itself.
- **Analytics (Umami on the NAS)**: `providers/analytics-script` loads it
  only when `NEXT_PUBLIC_UMAMI_URL` and `NEXT_PUBLIC_UMAMI_WEBSITE_ID` are
  set (baked in at build; `NEXT_PUBLIC_UMAMI_DOMAINS=smetka.mk` in
  production). Query strings and hashes are excluded; login, sign-up and My
  products page views are dropped (`UNTRACKED_PATHS`, in the before-send
  hook `analytics-script.helpers.ts`, tested), but events sent from those
  pages still go (`auth-page` counts their visits), and a shared list's
  token and a saved list's id are masked in URLs and referrers. Accounts
  and lists send `login`, `signup`, `email-confirmed`, `list-import`,
  `list-create`, `list-share`, `list-delete`, `shared-list-open`; Where to
  buy sends `list-plan` and `plan-tab`. Events are named in
  `AnalyticsEventEnum` (`analytics.constants.ts`) and sent with
  `AnalyticsServices.track()` (a no-op without Umami), or with Umami's
  `data-umami-event` attributes on plain external `<a>` links. Searches go
  through `useTrackSearch` (where + result count). Never send typed text,
  contacts, emails or ids of people; a new event is added to the enum and
  to the privacy text if it records anything new.
- **Seasonal collections** (`/collections`, `/collections/<slug>`): the
  API decides what's in season and which products belong
  (`services/api` CLAUDE.md). The home page renders `layouts/season-strip`
  (one sideways row, three in view on large screens, arrows beside the title)
  under the hero (its query is in the page's dehydrated state; nothing in
  season, nothing shown), the header adds `navigation/season-link` (desktop
  nav and mobile menu) for the first collection in season with `header`,
  and each collection page is `layouts/collection-page`: name, season,
  description, related collections (one sideways row below `lg`, so they
  don't push the products down), then `CompareProductList` with
  `collection` and department chips. Names and descriptions come from the
  API in mk/en/sq (`localName`); UI text is the `Collections` namespace.
  A collection is linked only in its season (user rule): out of season, or
  with no products today, it's off the strip, the header and
  `/collections`, but its page still answers with today's products and
  "back on …", and `/sitemap_collections.xml` keeps it at priority 0.3
  (in season 0.6, `lastmod` = the season's first day).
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
  build): `NEXT_PUBLIC_ACCOUNTS_ENABLED=true` turns on log in, My products
  and saving (off: `app/[locale]/(account)/layout.tsx` 404s them).
  Logged out, the header shows a guest avatar (`navigation/guest-menu`: a
  person icon in the account menu's spot, opening a one-line pitch and Log
  in). `NEXT_PUBLIC_SIGNUP_ENABLED=true` adds /signup and Sign up in that
  menu (off: /signup 404s and nothing links to it). `NEXT_PUBLIC_RECEIPTS_ENABLED=true` adds Scan receipt and the
  Receipts pages (off: nothing mentions receipts, Account settings' export
  and delete texts included (`*NoReceipts` keys); the public API has no
  receipt routes anyway) and the receipt lines in Log in / Sign up
  (`*SubtitleReceipts`, the side panel's first feature), the home page's
  "How it works" and the app teaser (`appBody`). That side panel then pitches
  shopping lists (several lists, shared), saved products and promotions. `NEXT_PUBLIC_RECEIPT_PHOTO_READ_ENABLED=true` adds
  Scan receipt's Gemini checkbox (`photoReadConsent`, the app's text; remembered
  in local storage) and, on a receipt that doesn't add up, "Read just this
  photo with Gemini" (one photo, never sets the checkbox): the photo (JPEG, 2000 px) goes to `POST /receipts`
  instead of Tesseract's lines. Before turning it on in production the
  privacy text must name Google as a recipient. Locally set all three in `.env.local`; production
  sets only accounts. Account pages are out of robots and analytics
  (`robots.ts`, `UNTRACKED_PATHS`).
- **Shopping lists** (`/list`, `/lists`; signed in only): `context/shopping-list`
  loads the account's lists (`/shopping-lists`; edits show at once and are
  written whole after 600 ms, and on tab hide); the open list is
  `smetka.list.current`, never a trip. Logged out, the same context keeps one
  browser session in localStorage (`smetka.list.v1`, at most 60 lines, read
  after mount; other tabs follow via `storage`): that is /shop's session, not
  a list. The first sign-in moves it into the account as a list (or starts
  "Shopping list" from the favourites) and follows the browser's favourites.
  Lists are picked as cards on `/lists` (`cards/shopping-list-summary-card`:
  photos in `carousels/scroll-row`, count, progress, today's estimate, "Shop
  now"; Duplicate and Delete in its "⋯" menu); "New list" (empty or from the
  favourites) asks for the name first (`modals/rename-list-modal` `isNew`).
  `/lists` shows Continue shopping while a trip is under way, "Shop several
  lists" (from two active lists; to `/shop`, where lists are picked) and,
  beside the search, `indicators/save-status-icon` and the button that opens
  Combine (`lists/list-book/combine`: merge, copy, move; no trip mode). Pinned and Archived chips show only with lists in them.
  An archived list has no "Shop now" anywhere, since `/shop` leaves it out.
  A list's page `/list/<id>` (`layouts/shopping-list`; `/list` goes to the
  open one, logged out and a trip's id go to `/shop`): "← My lists", the name,
  Share / Rename / Delete icons, `ListRail`, today's lowest estimate with
  "Shop now" (`/shop?list=<id>`), "Add products"
  (`lists/shop-product-search`), and the lines by department in `Disclosure`
  accordions, or as one list with `view-mode-toggle` (department from `GET /landing/products?ids=`, kept on the line;
  none known → "Other", last), each `cards/shopping-list-line` (photo, name
  link, today's lowest, − qty +). Lists have no ticks: a list is only a
  collection of products; only Shopping's third step passes `isTickable`. A product sold by
  weight (`byWeight`, `qty` in kg) shows its price per kg, "about" what the
  weight costs, and `inputs/weight-picker` between − and +; all quantity
  maths and labels are `@smetka/api-client`'s `quantity.ts`, and
  `withByWeight()` marks lines the server hasn't yet. Each group has
  "Clear" and the list "Clear all", two-tap `buttons/confirm-button`. A
  list's preferred store is kept; its budget isn't (budgets are per trip).
  Share opens `modals/share-list-modal`: "Create link", the phone's share
  sheet (`navigator.share`) or Copy link, and Stop sharing. The link,
  `/list/shared/<token>` (`layouts/shared-list`, `noindex`, no referrer), is
  open to anyone: the name, read-only lines (`ShoppingListLine`
  `isReadOnly`), today's prices and the store tabs and trip (`useShopPlan`);
  signed in, "Copy to my lists" saves a copy (`importList`). Delete asks in
  `modals/confirm-modal` (never browser `confirm()`).
- **Shopping** (`/shop`, `layouts/shop-page`, `noindex`): one trip in three
  steps on `navigation/stepper`, the step in the hash (`#where`,
  `#shopping`) so a reload in the store stays put; each step change is a
  history entry (`pushState`, read back on `popstate`), so Back goes a step
  back before leaving; a step that isn't open (Shopping after Finish, Where
  with nothing to buy) shows Products instead; a trip under way opens on
  Shopping. Offline (`hooks/use-online`), the save icon is a crossed-out
  signal (edits wait in the browser, `ListSync` sends them on `online`), and
  signed in, Start shopping and Finish wait for the connection. Each step
  ends in `layouts/shop-action-bar`, stuck to the screen's bottom: where the
  step stands and its one action ("8 products · 883 den" + Start shopping,
  the picked stores + Start, "3 of 8 in the basket · 240 den" + Finish);
  the steps have no other Start or Finish button. Title "Shopping", never a list name: no rename, share or delete.
  Everything it shops for is `hooks/use-shop-session` (`useShopSession`):
  - logged out: the browser session above; the favourites are the guest's
    own, kept in this browser (`hooks/use-guest-favourites`,
    `smetka.favourites.v1`, the heart in `ProductActions`), added in one tap;
  - signed in, before "Start shopping": a draft in this browser
    (`smetka.shop.draft.<user id>`: lists picked, products left out or
    added, quantities, budget), by default the open list;
  - signed in, shopping: the trip, a `shopping_lists` row with
    `tripSources` (`POST /shopping-lists/organize` mode `trip` with
    `extras`, `excluded`, `budget`), so the phone picks it up. The context
    keeps trips off `lists` and exposes the newest unfinished one as
    `trip`; `editList` writes its lines. Its lists can change on step 1 (mode
    `relist`; Start over deletes it and picks again); Finish (mode `finish`) archives
    it and leaves its lists as they are (Undo for 8 s: mode `reopen`).
    A trip left 24 hours without an edit is finished on the next load
    (the API's `TRIP_EXPIRY_HOURS`). `lists/continue-shopping` ("Continue
    shopping · 7 of 17", home and `/lists`) opens `/shop`.
  A list's "Shop now" (`/shop?list=<id>`) always opens step 1 with only
  that list (nothing left out or added); a trip on other lists is never
  replaced silently: a banner asks first (its added products, quantities
  and ticks would go).
  Saving shows only when it fails or offline (`indicators/save-status-icon`
  with `isProblemOnly`, beside the settings), not
  as `ListStatus`'s "Saved" line (that keeps only conflicts and undo there).
  Beside the title, `layouts/shop-location-bar` sums up where and how we
  shop in one line ("Current location · 3 km · 16 markets · Budget 2,000 den":
  the saved choice, never the nearest store's town) and
  opens `modals/shop-prefs-sheet` (a side panel on desktop, a bottom sheet
  on a phone; each change saves at once, Done closes):
  "Your location" (`buttons/place-button`, opening `modals/place-modal`: the app's three
  tabs, near me, on the map, a town, opened on the saved one's; also on
  the suggestion while no place is saved) with the distance (1, 3, 5, 10 km), markets (`inputs/multi-select`, "All
  markets" when none picked; stored as the ones left out), Balanced /
  Cheapest basket / Closest market
  (`hooks/use-shop-prefs`: the account's when signed in, else
  `smetka.shopPrefs`; a pin or a town is used as saved, while
  "near me" (`label: 'gps'`, or nothing saved) only says to follow the
  browser: `hooks/use-live-place` / `LivePlaceServices` read it when the page
  opens or is come back to and watch it in between. The coordinates saved
  with it are never used (they may be old, or the phone's); an answer rougher
  than 5 km counts as none, and then the page asks for a town or a pin. A
  trip keeps the place it started from, over a reload too, for 6 hours.
  The product alert's town (`use-local-town`) follows the same place) and, from `/shop`, the trip's budget (`onBudget`, full width).
  The account's favourite chains (`hooks/use-shop-chains`, Account
  settings, which has no town) are preferred in the suggestion. **1 Products****1 Products**
  (`steps/shop-products-step`): signed in, list chips (several; a product on
  two lists once, quantities added up); add by search (`ShopProductSearch`
  with `has`/`onToggle`: a +/✓ button); the lines in a fold per department
  (`groupByDepartment`, By category / All with `view-mode-toggle`), and Clear
  (`session.clear`: every list unpicked, every product off, a trip deleted,
  the lists unchanged); a line taken off goes to "Left out"
  to put back (its list keeps it); "Save as list" (signed in, named in the
  rename modal) and Cancel are in the title row's ⋯ (`buttons/shop-menu`),
  on every step; then `cards/shop-recommendation-card`: the trip we'd
  suggest (`useShopPlan`'s `preferredChainIds`: the settings' chains, else
  the picked lists' preferred stores; the preferred store with most of the
  list, cheapest first), its total against the budget, why it's the one
  (`ReasonNote` from `@smetka/api-client`'s `shopReason`: preferred chain,
  the split's saving or extra products with its extra km, closest, has
  everything, or has the most), the other way to shop in one line (the
  Where step's `alternativeLine`; a tap picks it and opens Where), and
  Other options. **2 Where to shop** (`steps/shop-where-step`):
  `ShopPlanHeader`, every store and the split as tabs with the one answer
  from `shopOptions` picked, one line
  for the alternative (`alternativeLine`: the split it passed over, or one
  store back) and "Hide options", kept in `smetka.shop.options`
  (`navigation/shop-store-tabs`; the picked one kept in `smetka.shop.tab` with its day, for that day only),
  then `ShopPlanPanel` (the map, until "Hide route", kept in `smetka.shop.route`; stops, what the
  picked store lacks: "No price at …", never "not sold"). **3 Shopping**
  (`steps/shop-trip-step`): the products by stop (`groupByStop`: one
  section per chain with its store and subtotal, what no stop has last),
  ticked off as they go in the basket, total against the budget, Finish.
  The header's cart (`buttons/list-link-button`) opens `/shop` with the
  count left (guest session, or the trip).
  All of "Where to buy" lives in `hooks/use-shop-plan` (`useShopPlan`):
  `POST /shop/plan` for the lines (quantities debounced 600 ms; the plan
  covers ticked lines too, so ticking one never re-plans the rest); the
  start is the saved place: the browser's location (sent rounded to 3
  decimals), a pin (`maps/place-map`) or a town (`lists/town-list`), with the saved
  distance sent as `maxKm`; an empty answer offers "Show stores up to
  10 km" and "Include all markets". The answer is a row of store
  tabs (`navigation/shop-store-tabs`: the cheapest single store, every other
  chain's store with its total, found meter and "N den less/more" badge
  (`compareTrips`), and a "Cheapest mix" tab when the API's split finds more
  products or saves at least 10% and 100 den (`bestSplit`)); chain tabs add
  stops for exclusive items (up to three stores), with a switch to shop only
  at that chain. The picked tab is the trip: `cards/shop-plan-trip-bar`,
  `cards/shop-plan-store-card`s (Closest toggle), `cards/shop-plan-missing-card`
  and `maps/shop-route-map` (numbered stops, the car route from
  `POST /shop/route`, our own OSRM, else a dashed straight line;
  "Route in Google Maps" without `origin`, so our location never goes in a
  URL).
  Receipts and a receipt page draw `charts/cost-over-time-chart` (hand-written
  SVG: the change in % on top, 3 / 6 months / All once the history is longer,
  one line tinted red above and teal below the dashed "paid" line, a dot on
  the purchase week, pointer, tap and arrow keys, sr-only table) from
  `GET /receipts/cost-over-time`. Its geometry is `buildCostChart()` in
  `@smetka/api-client`, shared with mobile's chart: change it there. A product with no price at any chain
  today gets `indicators/unavailable-badge` ("Not sold today", amber) on
  receipt and list lines. `cards/chain-inflation-card` on Receipts is mobile's My inflation (own figure
  and every chain), once receipts span 3 months. The account tabs are Lists · Receipts · My
  products; Scan receipt stays on top of Receipts, which starts with
  `charts/month-spending-chart` and has a search and a store filter over its cards; those carry
  `cards/receipt-worth-today`, with the whole history's version on top
  (`worthToday` from the API). A receipt's name is chain · store · date, time
  (`receiptTitle`), with the chain's logo (`indicators/chain-mark`); its page
  header has the total, "Add to list" (`buttons/receipt-list-button`: any of
  the lists or a new one, weighed goods left out) and `buttons/receipt-menu`
  (Remove), then the best saving today, the products (one fold, closed on a
  receipt of more than `MATCHED_OPEN_MAX` lines; a fold per department by
  default, `groupLinesByCategory()`, or one list with `view-mode-toggle`), and last
  `receipt-worth-today` with `isDetail` and the chart. The total is labelled
  by `receiptTotalKind()` (`@smetka/api-client`): with no printed total read
  the API stores the lines' sum, which must never read "You paid". Other
  chains are compared with the receipt's own chain today
  (`receiptChainsToday()`), not with what was paid then. Receipts groups the
  cards by month with the month's checked spending and keeps the chart
  closed until asked. A line shows the chain list price
  when it differs from the printed one. Products another chain usually sells
  cheaper (`usuallyCheaperCount`, `cheaperAt`) get a teal chip on the card, a
  callout on the page and a chip per cheaper chain on the line. No "cheapest
  mix" and no total-mismatch flag on receipt cards or the page (the user
  found both distracting); only the scan dialog still warns. The
  `ProductActions` three-dot menu holds the favourite heart (everyone) and,
  signed in, alerts (active ones link to the detailed rule editor). It never
  changes a list: from a search or a card it isn't clear which list, so
  products go on one only through "Add products" (`shop-product-search`, on
  a list's page and in Shopping) and a receipt's "Add to list" (user rule). `quickAdd`
  puts that search's + / ✓ (`buttons/add-button`) beside the menu.
  A menu with nothing usable in it isn't drawn. On cards (`cardHeader`) the on-list,
  favourite and alert icons float above the card (absolute, 24 px), so they
  never move it: a container of cards leaves about 24 px above each row and
  must not clip upwards (`overflow-x-clip`, not `overflow-hidden`).
- **Notifications** (signed in, accounts on): no bell in the header (the
  user asked to drop it, 2026-12-17); the user menu's avatar carries the
  unread count and links `/notifications` (`layouts/notifications-page`,
  out of robots and analytics), which draws `layouts/notification-inbox` (All /
  Unread, a type filter, entries grouped by kind, up to three columns from
  `lg` and stacked below it, as `cards/notification-card`, "Mark all as read", and Settings:
  `layouts/notification-preferences`, which turns this browser's push on
  or off and mutes kinds in the inbox or the pop-up only). Browser push
  is `utils/services/browser-push.services.ts` (`BrowserPushServices`) and
  `public/notifications-sw.js`, which only shows messages and opens our own
  product, list or notifications paths; sign-out unsubscribes the browser
  (`session.services.ts`). My products' cards with the bell on get
  "Alert" (`buttons/product-alerts-button` → `modals/product-alerts-modal`
  → `forms/product-alerts-form`: newly listed at a chain or chosen stores,
  and the price condition). Data through `api/queries/notifications` and `api/queries/savings`.
  The privacy text names the browser makers' push services as recipients;
  keep it in step.
- **Receipt scanning in the browser**: `modals/receipt-scan-modal` (header's
  `buttons/scan-receipt-button`, the user menu, Receipts) reads the photo
  on the device with `utils/services/receipt-ocr.services.ts`: `zxing-wasm`
  finds the fiscal code (raw bytes, base64'd exactly; no code = "retake",
  nothing sent). **The code is a Data Matrix on most MK receipts, a QR on
  some**: jsQR-style QR-only readers miss it. Its `.wasm` is served from
  `public/zxing/` (copied from node_modules by `scripts/copy-zxing-wasm.mjs`
  on `dev`/`build`, gitignored); bumping `zxing-wasm` means updating
  `ZXING_WASM_URL`. A small code photographed from afar (~6 px per module)
  won't read, the modal keeps the photos and asks for a close-up of the
  code (`ReceiptScanStepEnum.CloseUp`); the text still comes from the receipt's
  photos. **One photo or Long receipt (user, 2026-12-25)**, a switch
  over the picker: one photo is read as soon as it's picked, a long receipt
  takes up to `MAX_RECEIPT_PHOTOS`, top to bottom, until "Done, scan the QR
  code". Several files picked at once are a long receipt. The photos stay on
  screen through Review (`lists/receipt-photo-list`: one row of three, arrows
  past three); a click opens one (`modals/receipt-photo-modal`), to replace or
  delete until it's read. The code is looked for in the photos, last one
  first, so the QR step only asks when none has it readable; the server joins the photos and drops the repeated rows. Some printers' codes (Spar, Tinex) don't read in zxing even sharp
  and close: thermal dots bleed into each other. Before the text is read,
  `prepareForOcr` keeps only the paper (largest bright, colourless patch;
  the table or rug around it is painted white, else Tesseract reads it as
  junk rows), scales it to ~1400 px wide and turns it upright (deskew by
  row profile). Then `tesseract.js` (`mkd`+`eng`, imported only when a photo is
  read; models from jsDelivr on first use, cached by the browser) reads
  the lines, grouped into rows like mobile's (`ocr-rows.helpers`). The
  date row is then read again (`ocr-date.helpers`): three strips around
  the time word, enlarged 3x, digits only, and each field kept where two
  agree, sent as a last "ДАТУМ ..." line (the page read took 27 for 77 and
  08 for 09; the server keeps the last plausible date). Only
  `{ qrPayloadBase64, ocrPages }` (one list per photo) goes to `POST /receipts`; the photo never
  leaves the device. Three visible steps, as on mobile: Photos, QR code,
  Review (`progressStep()`); the saved screen has none. Review (`cards/scan-summary-card`) has one switch for My products right
  under the total (`inputs/my-products-switch`, in view whenever Save is),
  then the lines without a product (one open at a time, the next opening
  after a pick: `openReviewLine()`), then the matched ones (folded past
  `MATCHED_OPEN_MAX`, a checkbox each, no product menu or link), Save stays
  under the scrolling part, and a receipt whose total doesn't check out says
  by how much and makes a new photo the main button. After Save
  `cards/scan-saved-card` shows what the scan gave. Each unmatched line opens
  `lists/receipt-line-suggestions` (pick = `POST .../match`, the line moves
  over); a matched line has "Change product", which opens the same
  suggestions. Cancel or the X stops a scan at any point and deletes its
  draft (`runRef` makes a late reading, upload or match stop).
  `tesseract.js` is `false` in `pnpm-workspace.yaml` `allowBuilds`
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
  `useMutationState` on `WATCHLIST_TOGGLE_KEY`; it also lists followed
  products with no public page, unreleased or with no photo, as a scanned
  receipt follows whatever it matched: the API marks them `unlisted`, and
  `product-card` shows them with a photo placeholder and no product link,
  as a receipt line with no photo shows plain text), `receipts-page`
  (`/receipts`: Scan receipt, `cards/receipt-summary-card`s, "Load more") and
  `receipt-page` (`/receipts/[id]`: the printed total in the header, `lists/receipt-line-list`, Remove (only here) with
  a confirm step), `auth-shell` (log in / sign up, `mode` prop: the form card with Log in / Sign up tabs, language and theme, back to the site; on `lg`+ a panel in the inverse colors (`bg-foreground`/`text-background`) with what an account gives; texts in the `Auth` namespace; the show-password eye is `buttons/password-reveal-button`, passed as `FormField`'s `trailing`).
- **Home page**: `chain-hero` (Embla, one `layouts/chain-hero-slide` per chain: the chain's own colour (`brandColor`, else teal) as accent bar and tint, logo + name + store/product counts, the lead highlight as the big claim with "See the deals" and "Stores and flyers", the right-hand panel `layouts/chain-price-panel` (price level against the other chains with 4 department bars and a toggle for the rest, teal cheaper / amber dearer, full at ±12%; this week's shelf price moves; the flyers as one "Flyers (n)" link to `/chains/<slug>#flyers`; chains with neither number show the logo there); paid places 1-3 (`chains.hero_position`, set on the admin Chains card) come first labelled "Promoted", the rest in a new random order on every load; the home `page.tsx`
  fetches `GET /landing/hero/chains` and `GET /landing/hero` on the server
  per request (`force-dynamic`: a cached page would freeze one order) and
  hands them to react-query through `HydrationBoundary`, so the hero
  arrives drawn (an API that's down leaves the client to fetch: tabs, logo
  and flyers first, then two highlight rows, skeletons until then). Only
  the shown slide, its neighbours and slides already shown are drawn; the
  rest are empty frames (every slide at once was ~22k DOM nodes and
  seconds of blocked main thread). Everything the hero prints is now
  server-rendered, so no `Intl`, `#` or `{n, number}` in it: counts go
  through `formatCount()` as `{countText}`, dates through `date.helpers`.
  `products-section` and `brand-spotlight` come in through
  `layouts/home-lazy-sections`: `next/dynamic` (`ssr: false`) inside
  `layouts/lazy-section`, drawn only when 800 px from the screen or when
  the address's hash names them (the footer's links), then scrolled to;
  a new lower home section goes the same way;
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
  `layouts/home-about` and `layouts/app-teaser` (the Android app, linked to
  `GOOGLE_PLAY_URL`, as is the footer). Every page ends with
  `layouts/site-footer` (chains from `GET /landing/hero/chains`, home
  sections, contact with the Facebook and Instagram links from
  `site.constants.ts` (also the Organization JSON-LD `sameAs`), language). Nested carousels pass
  `ownDragOnly` (`utils/helpers/carousel.helpers.ts`) as `watchDrag` and mark
  their viewport `data-carousel`, so a drag moves only the innermost one.
  `product-card` follows the hotels_airbnb StayCard: `image-gallery`, the brand (logo, name) over the name
  (without one its subcategory, plain text linking to the category page; left out where the list
  already names it, `currentCategoryId`, or the product has the same name), a
  `product-actions` menu,
  name, then either one row per chain (deals, `offers`: 3, then "View more"
  opens every chain in a Headless UI popover, so the grid row doesn't
  stretch) or the price and the market average (hero: the slide's chain, not
  named on the card). The badge names itself ("promo" amber /
  "vs avg" teal). Below `sm` the card is a grid: small photo with brand and
  name beside it, price rows across the full width (its body is
  `display: contents`); product grids are one column and Embla rows show
  88% of a card there.
  Gallery images are `draggable={false}` so a mouse drag swipes them.
  `/chains/[slug]/[departmentId]` ("View all", `chain-department-products`)
  is every product the chain sells in that department, on the same compare
  list filtered to the chain.
- **By category | All** (`navigation/view-mode-toggle`, `ProductViewModeEnum`):
  two icon buttons (name in the tooltip and `aria-label`) at the far right
  of the search row on `/products`, My products and the brand page. "By
  category" is a row per category (`lists/product-category-rows`, from
  `GET /landing/products/rows`, `?brandId=` for a brand, or
  `GET /watchlist/products/rows` for My products); "All" is the compare
  grid. Department chips show only in "All" (they filter the grid); in "By
  category" an opened department gets its subcategory chips and an "All
  departments" link back. Each department row has its own subcategory
  chips (`subcategories` on the row): one picked loads that subcategory's
  first page into the row (`GET /landing/products?categoryId=`, `followed`
  on My products, `brandId` on a brand page) and "View all" opens it (a
  department's "View all" on a brand page fills the grid with that
  department); a department with one subcategory gets no chips; the picks live in
  `product-category-rows`, so a row scrolled out and back keeps its chip.
  A search keeps the toggle's meaning on all three pages: "By category" is
  the rows with a match, each with only its matches (`q` on the rows
  routes, never cached), "All" the grid. `compare-product-list` hands its
  search to the page through `onSearchChange`.
  Pass it the query's `isError`, or a failed request reads as an empty list.
  Each page keeps its old default (/products: By category, but All for a
  search until the toggle is used; My products and brands: All). The content follows the toggle through `useDeferredValue`,
  so the buttons flip at once; until the new view has rendered, the list
  shows the coming view's `indicators/product-list-skeleton` (Grid, Rows,
  or one Row while a chip loads), never the old items. Rows match a real
  row's size (heading + "View all", a chip row of pills unless the rows are
  an open department's subcategories (`withChips`), 30 rem cards: ~570 px),
  so nothing jumps when the rows arrive; keep them in step if the row
  changes.
- **Long lists are virtualized**: a list that can put hundreds of cards in
  the DOM (the category rows: 20 rows × 12 cards) renders through
  `@tanstack/react-virtual`'s `useWindowVirtualizer` (window scroll,
  `measureElement` for rows of varying height, `scrollMargin` = the list's
  page offset, `initialRect` so the server renders the first rows), as
  `lists/window-virtual-list` does (used by the product and brand rows);
  render through it rather than a new virtualizer. Unvirtualized, the 20 rows were
  ~16k elements and every switch took ~0.5-0.9 s of layout. A paged grid
  ("Load more", 12 at a time) doesn't need it. Use TanStack Virtual for any
  new long list rather than adding another virtualizer.
- **Products, chains and brands indexes**: `/products`
  (`layouts/products-page`, `GET /landing/products/rows`) has department
  chips and a search. "By category" shows every department as a
  `lists/product-category-row` (name, count, "View all", its most widely
  sold products on a `highlight-product-list` with every chain's price); a
  department chip (or a row's "View all") swaps the rows for its
  subcategories and adds a subcategory chip row; a subcategory
  shows the `product-grid` for it (`GET /landing/products`). During a search
  the chips have no counts (they'd be the department's total, not the matches). The picked
  department and subcategory live in the URL: `/categories/<department>[/<subcategory>]`
  (`app/[locale]/categories/[...slug]`, slugs from the English names,
  `utils/helpers/category-path.helpers.ts`; unknown slug → 404) renders the
  same layout opened there. A chip or "View all" (a real `<a>`) calls
  `history.pushState` with the current `?q=` (without it the search would be
  cleared), so the search stays and Back works; the layout reads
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
  department) and the API's either-script name search. Its "By category"
  toggle (default "All") shows `lists/brand-category-rows` instead: a row
  per department of its top brands (`GET /landing/brands/rows`), no chips,
  "View all" opens the department in "All"; a search always shows cards. The server renders
  the first data of each. All three are in the sitemap and the header.
- **Chain page**: `/chains/[slug]` (`layouts/chain-page`, opened from the
  hero's logo, the department page's heading and the product page's price
  rows; product cards don't link chains, the card is already a link): the
  chain with website and store count, the same `chain-price-panel` as its
  hero slide (no flyer link), its hero highlights
  (`lists/chain-highlight-list`, shared with the hero), its stores on
  `maps/store-map` beside a list with a town filter and a directions
  link per store, its products (`#products`, the header's first button)
  on the compare list, and its brands. The price panel's departments open
  `/chains/[slug]/[departmentId]`. Stores stay above the products: the
  product grid grows with "Load more" and would bury them. Its flyers sit in the header
  under the buttons as `lists/flyer-link-list` rows (small cover, name,
  dates; 2 columns from sm), `#flyers`, where the hero's flyer link lands.
  A row opens the flyer in the site's viewer, `/chains/<slug>/flyers/<id>`
  (`layouts/flyer-viewer`, `noindex`; the flyer comes from the chain
  page's data, so an expired one 404s), or the chain's own flipbook in a
  new tab when we hold no PDF. The viewer is pdf.js
  (`pdfjs-dist`, legacy build, imported only there; its worker is copied
  to `public/pdfjs/` by `scripts/copy-pdfjs-worker.mjs` on dev and build,
  with its image decoders in `wasm-<version>/`, the `wasmUrl`: without
  openjpeg, JPEG 2000 pages such as Ramstore's catalog draw white):
  a flipbook on a dark stage, fitted to the window: the cover alone, then
  two pages side by side when the stage is wide (760 px+) and landscape,
  else one page. Flip with the side arrows, a swipe, the arrow keys or the
  thumbnail strip; double-click or the bar zooms 100-300% (the stage then
  scrolls); full screen; the page is kept in the address (`#page-5`). The
  open spread and the next one draw at once (`layouts/flyer-pdf-page`
  `isEager`), thumbnails only near the screen and one at a time
  (`inThumbQueue`); each page's decoded images are released after drawing
  (`page.cleanup()`: pdf.js otherwise keeps ~20 MB a page). pdf.js reads the PDF in 1 MB
  ranges (`disableAutoFetch`), so a 28 MB catalog's first page shows after
  ~2 MB. It reads it through
  `app/flyer-files/[chain]/[file]` (R2's `flyers/` only, hash names only,
  byte ranges passed through, cached a year), so the R2 bucket needs no CORS rule. **Server-rendered**: `page.tsx` fetches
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
- `charts/price-history-chart` on the product page: the lowest price at any
  chain per day, or one chain's line over it (dashed); geometry in
  `packages/api-client`'s `buildPriceHistoryChart`; left out under 14 days.
- `indicators/price-verdict` on `product-card`: "Lowest in 3 months" (teal)
  or "Highest since August 2026" (danger), the longest time it holds for
  (`check.record`, `priceRecordKey`), else "Good price" or "Higher than
  usual", nothing for a usual price (`cardVerdict`; all in
  `packages/api-client`). It loads after the card, on a line kept for it.
  `asBadge` is the chip beside the product page's price: records only.
- **Price spread and grade**: under a chain's price, beside the pie,
  `indicators/price-range` shows 1-3 amber bars when its stores' prices
  differ (`offer.priceRange`; Headless UI popover "49–89 ден", via
  `hooks/use-hover-popover`, shared with the pie). `indicators/produce-grade`
  is the produce chip after the chain name: Екстра (teal), 1. класа
  (neutral), 2./3. класа (amber; those rows sort last, never cheapest).
  `indicators/short-dated-chip` is the amber "Краток рок" chip of a
  `shortDated` offer, with its month ("Краток рок 03.2027") on the product
  page only; `indicators/reduced-chip` is the same for a `reduced` one ("Намалено").
- `indicators/discount-check`: the "Нереален попуст" chip under the chain's
  name, on the product page and cards; its hover popover says what the
  product usually cost there before the promotion. The shop's own old price
  stays crossed out (`discountCheck.claimedPrice`), without the percentage.
- An offer's or plan store's `listDate` (the chain's list is more than 3
  days old) prints "price from 9 December" under the chain's name on the
  product page, the shop plan card and `/shop`'s suggestion; the price still counts as usual.
- **Web shops**: `lists/online-offer-list` ("Order online", under the prices
  by chain on the product page) and `cards/online-shop-card` (above the
  stores on the chain page), both with `indicators/delivery-terms`. `/shop`'s
  first two steps show `cards/shop-online-option-card` ("Or order online")
  under the trip: the plan's `online`, beside its totals, never in them.
- **Brand and product pages**: `/brands/[id]` (`layouts/brand-page`: a
  header with logo, description, website and `cards/manufacturer-card`, the
  brand's categories as `filter-chip`s that filter the compare list below
  (`brandId`, `categoryId`), then similar brands on `brand-ribbon`) and
  `/companies/[id]` (`layouts/company-page`: a maker's, brand owner's or
  distributor's page; `/companies` (`layouts/company-directory-page`,
  `cards/company-directory-card`: logo, kind and country, a two-line
  description, up to 6 brand logo tiles that link to their brand pages
  beside the card's own stretched link ("+N" opens the company's `#brands`), counts; name search plus department
  and country `filter-chip-row`s, where a department narrows the counts and
  tiles to its products, a chip counts what picking it would list (0 is
  hidden), and all three live in the address: `?q=&departmentId=&country=`) lists them, linked from the header and
  mobile menu as "Companies"; both public: the company page is
  server-rendered like the brand page with an Organization JSON-LD, the
  directory's first page too (like `/brands`), and both are in the sitemap;
  countries are stored in English and shown per locale by
  `utils/helpers/country.helpers.ts` (Intl.DisplayNames). Header with kind, country, description, counts and
  website; "Its brands" and "Brands it distributes in North Macedonia" as
  `cards/company-brand-card`s (a group with none is hidden, past 8 brands the rest wait behind "Show all"); its products on
  promotion with their price-list day (`GET /landing/companies/:id/deals` on `product-grid`,
  a short line when none; `product-grid` keeps its products when the next page fails); then every product on the compare list
  (`companyId`) with department chips. `cards/manufacturer-card` links its
  name here, except for an own label or a brand with no products, where the
  page may not exist) and
  `/products/[id]` (`layouts/product-page`: the full-size `image-gallery`
  left and the facts right: brand, name, size, best price,
  `indicators/diet-badges`, ingredients, allergens, additives, nutrition and
  the Open Food Facts credit when the API sends `dataCredit`, all hidden
  while `PRODUCT_LABEL_ENABLED` (`features.constants.ts`; the API has its own,
  and sends none of it while off) is false, as in
  release 1; the best price says at how many of the chain's stores it is when
  not all, and with only unconfirmed or second-class prices it's never called
  cheapest; under the best price, every chain's price, cheapest first
  (the cheapest a tinted, teal-bordered card, the others with "+N den"
  against it); for a pack, `lists/pack-contents-list` ("What's in the
  pack", each line linked to its product when it has a page; on an item,
  "Also in these packs"); then the brand and maker (a set or pack: one "About the brand" block per
  part brand, `partBrands`; its title line and its cards name those brands too, joined by "+",
  falling back to its own brand when no part is linked); an `unconfirmed`
  offer comes last, greyed, with its store counts, and never gets
  "Cheapest" or into the JSON-LD; cards show it as "4/10 stores"; a
  `secondClass`, `shortDated` or `reduced` offer is treated the same way with its own
  chip, and a chain can then have several rows, so offer rows key on `offerKey()`;
  `isAsideOffer()` in `utils/helpers/offer.helpers.ts` covers them all). A card's photos and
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
  (`breadcrumbJsonLd()`, `itemListJsonLd()`). A brand with no products is `noindex`.
  A product that 404s asks `getProductRedirect()` and answers with a 308 to
  the product it was merged into, if there is one. Only the home page sets
  the `/` canonical; the layout sets none, so 404 and `noindex` pages send
  no canonical. `app/sitemap.ts` lists
  home, the index pages and products from `GET /landing/sitemap`
  (one file until 50,000 URLs, then split with `generateSitemaps()` and list
  each part in `robots.ts`); company, chain and brand pages have files of
  their own, `app/sitemap_manufacturers.xml/route.ts`,
  `app/sitemap_chains.xml/route.ts` and `app/sitemap_brands.xml/route.ts`, and so do the department and
  subcategory pages, `app/sitemap_categories.xml/route.ts` from the
  product rows (route handlers writing the XML by hand:
  Next's `sitemap.ts` convention can't take those names), from the same
  endpoint's `companies`, `chains` and `brands`, all listed in `robots.ts`. The chains,
  brands and categories files have one `<url>` per page and language (mk, en, sq), each with all
  three hreflang alternates and mk as `x-default`;
  `app/robots.ts` keeps out login, sign-up, My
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
- **Auth**: `context/auth` (`AuthProvider`/`useAuth`) reads the access
  token from `localStorage` via `useSyncExternalStore` (no SSR mismatch;
  `utils/services/session.services.ts`, which also keeps the refresh token
  and follows other tabs through the `storage` event). `ApiClient`'s
  `tokenStore` refreshes an expired access token and retries; a refused
  refresh clears both tokens, so every tab shows "Log in". Forms hand the
  pair to `setSession`; `signOut` also ends the session server-side
  (`/auth/logout`). Sign-up logs in right after `POST /auth/register` (which
  returns the user, not tokens); a 409 shows on the email field.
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
