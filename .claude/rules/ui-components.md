---
paths:
  - "apps/web/**"
  - "apps/admin/**"
  - "packages/ui/**"
  - "apps/mobile/**"
---

# UI components

Applies to `apps/web` and `apps/mobile`. This mirrors the sibling `preprop`
project's convention (see its root `CLAUDE.md`, "Component file organization"
and "React component structure") — follow it rather than inventing a
different shape, so the convention doesn't have to be re-learned per project.
The apps have a real `components/` tree: `apps/web` (the public site and
auth), `apps/admin` (the admin tools), `packages/ui` (atoms both web apps
use: `base-input`, `form-field`, `form-banner`, `filter-chip`, `skeleton`,
`app-logo`; imported from `@smetka/ui`, same folder layout; a piece moves
there only once both apps need it) and `apps/mobile` (auth, receipt capture, receipts,
spending, search, product page, shopping list, promotions, brands,
chains — see "`apps/mobile`" below). Keep this file updated per the root
`CLAUDE.md`'s clause if the convention changes.

## Component file organization

`components/` is divided by **kind**, not by feature —
`components/<kind>/<component-name>/`. This list isn't exhaustive; it grows
as new kinds of component get built. Starting set (from preprop, adapt
kind-by-kind to what each app actually ends up needing):

- `components/buttons/` — buttons (web `report-problem-button`: the
  quiet "Report a problem" link that owns its modal's open state;
  `scan-receipt-button`: opens the receipt scan modal; `shop-menu` (web and
  mobile): Shopping's three dots, Save as list and Cancel; `add-button`:
  the + / ✓ beside the product menu, drawn by `product-actions` with
  `quickAdd`; `accordion-button` (web and mobile): the heading of a part
  that folds away, the caller renders the part;
  `place-button` (web and mobile): where we shop, in one row, opening "Your
  location" (web `modals/place-modal`, mobile `navigation/place-tabs`: near
  me, on the map, a town);
  `list-link-button`: the header's way to `/list` with the count left; admin `image-upload-button`: the gold list's
  "+" that uploads the files clicked or dropped on it)
- `components/inputs/` — form fields, banners, switches, and other small
  form-building-block atoms (web `search-input`: a search box with a
  magnifier; the caller debounces; `weight-picker`: a list line's weight,
  quick picks or exact grams; admin `asset-picker`: an image preview
  plus "Add/Change", on light and dark tiles for logos, used by the brand
  and manufacturer cards)
- `components/layouts/` — shells and structural/decorative wrappers that
  compose other components (web `admin-data-list`: every admin data
  section's search, filter chips, rows and pages; `chain-hero-slide`: one
  chain's home hero slide in its own colour, promoted label for paid places; `merge-bar`: the bar under
  a list with rows ticked, keep one and merge; `brand-spotlight-item`: one
  brand of the home brand section, summary card plus products row;
  `home-about`: the home page's pitch beside its features printed as a
  receipt; `app-teaser`: the Android app's Google Play link on the dark brand band;
  `shopping-list`: a saved list's `/list/<id>` page, its lines grouped by department in
  accordions (one line is `cards/shopping-list-line`) with "Shop now";
  `shop-page`: `/shop`, one trip in three steps (`navigation/stepper`,
  `steps/shop-*-step`, fed by `hooks/use-shop-session` and `hooks/use-shop-plan`);
  `shop-action-bar`: `/shop`'s one action per step (Start shopping,
  Finish) with a one-line summary, stuck to the screen's bottom;
  `shop-location-bar`: where and how we shop in one line, beside `/shop`'s title (and on the shared
  list), opening `modals/shop-prefs-sheet`; `shop-plan-header`: the "Where to shop" step's
  one answer, its alternative and the other stores; `shop-plan-panel`: the picked tab's trip;
  `cards/shop-plan-trip-bar`: the answer's bar and store chips;
  `cards/shop-recommendation-card`: the first step's suggested trip;
  `modals/confirm-modal`: yes/no for anything irreversible (red when deleting);
  `modals/rename-list-modal`; `modals/share-list-modal`: a list's read-only link on or off, sent or copied; `shared-list`: the `/list/shared/<token>` page; `charts/cost-over-time-chart`: receipts over time; `charts/price-history-chart`: the product page's price graph;
  `cards/shopping-list-summary-card`: a saved list on `/lists`; `cards/receipt-worth-today`:
  a receipt priced today; `buttons/confirm-button`:
  a destructive action in two taps;
  `lazy-section`: draws its children only near the screen or on its
  `#hash`, the home page's lower sections (`home-lazy-sections`);
  `notification-inbox`, `notification-preferences`, `notifications-page`:
  the notification inbox, its settings and `/notifications` (mobile:
  `lists/notification-list` with `cards/notification-row-card`);
  `flyer-viewer`: a chain flyer's PDF in pdf.js, one
  `flyer-pdf-page` per page;
  `site-footer`: every page's footer, rendered after `<main>` like the
  header before it; `account-shell`: the account pages' tabs, title and
  logged-out guard)
- `components/forms/` — full composed forms (one per user-facing form; web
  `product-alerts-form`: a followed product's alert settings)
- `components/indicators/` — loaders, skeletons, and other status/progress
  indicators (web `save-status-icon`: whether the account's lists are
  saved, one icon (tick, turning arrows, a warning that retries), beside
  `/shop`'s location line and `/lists`' search; `diet-badges`: the product page's known diet facts as
  token-colored badges; `short-dated-chip`: "Краток рок" beside a chain's
  short-dated price, `reduced-chip`: "Намалено" beside its reduced one;
  `discount-check` (web and mobile): "Not a real
  discount" under a chain's name, the reason in a popup; admin `ingest-status-legend`: what every ingest
  status means, on the Runs board and the Chains page, from the same `hint`s
  the badges show as tooltips)
- `components/cards/` — self-contained review/display units that don't
  compose into a form or a page shell: one admin item with its own actions
  (`brand-admin-card`, `manufacturer-admin-card`,
  `chain-admin-card`, `category-suggestion-card`, `copyright-image-card`
  (To review > Copyright: replace, remove or keep a staged image), and
  `silver-review-card` (To review > No brand)), and the home page's
  display tiles (`product-card`: photos, name, prices;
  `receipt-summary-card`: a receipt's chain, store, time, matched count, total;
  `shop-plan-store-card`: one stop of the shopping list's plan, an accordion (closed at first) with its products; `shop-plan-missing-card`: the list's products the plan's stores don't list, an accordion;
  `flyer-card`; `manufacturer-card`: who makes a brand, on the brand and
  product pages; `brand-summary-card`: the home brand section's brand;
  `company-brand-card`: one brand on the company page; admin
  `inputs/brand-distributors`: a brand card's distributor rows per country).
- `components/carousels/` — Embla carousels used inside other components
  (web `image-gallery`: a card's photos, dots and hover arrows; a single
  photo renders without Embla; photos sit on the light `photo` plate, see
  theming.md; `href` links the photos, not the arrows, and Embla swallows the
  click that ends a swipe; `full` loads full-size images, the product page).

  `scroll-row` (web and mobile): any one line of items, with left and right
  buttons at an end with more past it (`/shop`'s lists).

- `components/icons/` — the app's own inline SVGs, colored by theme tokens
  (web `app-logo`: the receipt mark beside "Сметка" in the header, where
  `animated` prints the receipt every 10 s (rows draw in, hold, shrink back),
  `app-logo-*` keyframes in `theme.css`, the coming-soon page's loop, still under reduce motion; the same
  drawing is `app/icon.svg`, the favicon, and the mobile icons in
  `apps/mobile/assets/`; `leaf-icon` for plant-based diet badges, which
  heroicons lacks; `collection-icon`, one line drawing per seasonal collection).

- `components/lists/` — a list that loads and acts on its own data inside
  another component (mobile and web `receipt-line-suggestions`, web
  `receipt-line-list` (a receipt's Not matched and Matched lines; the page's products fold away and
  can be split by department),
  `receipt-photo-list` (a scan's photos in one row of three with arrows;
  mobile `receipt-photo-strip`), `gold-image-list`,
  `gold-row-images` (a gold list row's thumbnails plus the upload "+");
  the admin data sections' `<x>-admin-list`s, shown on their pages and,
  with a fixed filter, on To review; admin `runs-day-board`: the Runs
  page's per-chain day board),
  or a row of display tiles with its own small state (web
  `highlight-product-list`: products on an Embla row with arrows (a hero
  highlight's; `showOffers` and `onEndReached` for the brand section);
  `flyer-list`; `product-grid`: product cards with "Showing x of y" and
  "Load more", the caller owning the query; `compare-product-list`: a
  debounced name search over `product-grid`; `brand-product-row`: a
  brand's search, category chips and products row;
  `brand-ribbon`: brand logos on a CSS marquee (`animate-marquee` in
  `globals.css`), not Embla: it isn't swiped; `band` is the tilted dark band
  (all brands, closing `layouts/brand-spotlight`), `inline` flat chips with faded
  ends (a chain's brands in its hero slide);
  `chain-highlight-list`: a chain's highlight rows, claim plus "View all"
  plus its product row, used by the hero and the chain page).
- `components/maps/` — interactive maps (web `store-map`: MapLibre GL with
  OpenFreeMap tiles, a chain's stores as pins, `next/dynamic` without SSR;
  `shop-route-map`: the shopping list plan's stops in visiting order with a dashed
  straight line from the user's start).
- `components/navigation/` — links themselves (web `intent-link`: the
  site's `Link`, exported as `Link` from `@/i18n/navigation`; prefetches a
  page only on hover, touch or focus, not when it scrolls into view), the
  site's menus (web `chains-menu`, the
  header's Chains dropdown, and `mobile-nav`, the hamburger panel on narrow
  screens, both fed by `hooks/use-nav-chains`), moving between pages of a list (web
  `pagination`: "Showing 31–60 of 412", Previous / numbers / Next; takes a
  zero-based page, the page size and the API's `total`), and switching
  between views (web `chain-tabs`: the home hero's picker under the slider (and, with
  `label`, the brand section's), every chain as a
  logo tile (ARIA tabs with arrow keys) on a row that scrolls between two
  arrow buttons, the selected tile underlined in teal; the hero never
  turns by itself (user rule: an automatic turn moved the content below); `stepper`: a
  multi-step flow's numbered steps in one row, done ones ticked, later
  ones disabled until reachable; `shop-store-tabs`: the
  shopping list's stores as ARIA tabs, each with its total, found meter and
  price badge, on a sideways-scrolling row; the mix tab's stop logos take
  turns in one logo's room, flipping in (`logo-flip` in `globals.css`), still
  under reduced motion), and account actions
  (web `user-menu`: the header's avatar and its Headless UI `Menu`),
  filters (web `filter-chip-row`: one scrolling line of `FilterChip`s with
  an arrow at an end that has more, the picked chip kept in view; every
  category/department filter on the home page uses it, `allLabel` adds the
  "All" chip), and the language (web `language-switcher`: the current code, МК/SQ/EN, opening
  a Headless UI `Menu` of the three languages named in themselves).
- Carousels use Embla (`embla-carousel-react`; web `layouts/chain-hero`
  sizes its row to the shown slide with a ResizeObserver, and has no
  autoplay: slides differ in height, so turning by itself moved the page
  under the reader); don't hand-roll transforms and swipe handlers.
- `components/steps/` — one step of a multi-step flow, driven by its page's
  state (web `shop-products-step`, `shop-where-step`, `shop-trip-step`, the
  three steps of `/shop`; mobile's are below). The page owns the step and the
  shared hooks; a step only renders and calls back.
- `components/modals/` — Headless UI `Dialog`s (web `report-problem-modal`:
  a product's or brand's report form, a bottom sheet on phones;
  `request-chain-modal`: a shopper's or owner's chain request;
  `receipt-scan-modal`: pick a photo, read it in the browser, upload, then
  matched / not matched lines (steps from a reducer in its `.helpers.ts`);
  `receipt-photo-modal`: one of its photos at full size, opened inside its dialog;
  `modal-renderer`;
  admin `image-preview-modal`:
  a 600x600 full-size image, opened by clicking a `gold-image-list` or
  `gold-row-images` thumb; `onRemove` adds a Remove button with a confirm step).

When a new component doesn't fit any existing kind, don't force it into the
closest-but-wrong bucket — add a new top-level kind-folder for it.

Each component lives in its own kebab-case folder named after the component,
holding only that component's own files, split by role:

- Component: `<kebab-name>.component.tsx` — Next.js App Router page/layout
  files (`page.tsx`, `layout.tsx`) and Expo Router route files in
  `apps/mobile/src/app/` (`_layout.tsx`, `login.tsx`, `[id].tsx`, ...) are
  the exceptions, since each framework requires its own filenames.
- Types: `<kebab-name>.types.ts`
- Helpers: `<kebab-name>.helpers.ts`, or `.helpers.tsx` if a helper itself
  returns JSX
- Constants: `<kebab-name>.constants.ts` — constant identifiers are
  `SCREAMING_SNAKE_CASE`

```
components/
  buttons/
    cta-button/
      cta-button.component.tsx
      cta-button.types.ts
  layouts/
    hero-section/
      hero-section.component.tsx
```

Cross-bucket imports (a form in `forms/` using a button from `buttons/`) use
the app's absolute alias (`@/components/...`) rather than `../../`;
same-bucket sibling imports stay relative.

## React component structure

Components are declared as `const` arrow functions, not `function`
declarations — `export const CtaButton = ({ label }: ICtaButtonProps) => { ... };`.
Always named exports, never `export default` — the exceptions are Next.js
App Router files and Expo Router route files, which the frameworks require
to default-export (declare the `const` arrow, then `export default` it).

Inside every function component, declare hooks/values in this order, top to
bottom. Don't interleave sections (no `useState` appearing after a
`useMemo`); within a section, order is otherwise free.

1. Context consumers — `useContext`
2. Custom hooks — `useSomething` from `hooks/`, third-party hooks
3. Refs — `useRef`
4. State — `useState`, `useReducer`
5. Derived values — `useMemo` and local constants
6. Callbacks and functions — `useCallback` and plain function declarations
7. Effects — `useEffect`, `useLayoutEffect`

## TypeScript naming conventions

Same as the root `CLAUDE.md`'s monorepo-wide convention, restated here since
it's directly relevant to component props/types:

- `enum` declarations end with `Enum`
- `interface` declarations start with `I` — component props are
  `I<ComponentName>Props`
- `type` aliases start with `T`

## Input primitives (`apps/web`, once forms exist)

Preprop's `apps/web` builds actual input elements on `@headlessui/react`
(`Dialog`, `Combobox`, `Checkbox`, `Switch`, `Input`, `Textarea`, `Menu`),
layered as `Base*` (thin styled wrapper around one Headless UI primitive, no
label/error handling) vs `Form*` (composes a `Base*` with label + error text
— what the rest of the app actually uses). Follow that same two-layer split
in this repo's `apps/web` once it has more than the one landing page and
needs a real form — extend the `Base*` set before reaching for a new one-off
input, and keep new form fields going through a `Form*` wrapper rather than
using a `Base*` primitive directly in a form.

`apps/mobile` (decided 2026-10-01, with its first forms): the same
two-layer split, built on React Native's core `TextInput` — no headless or
form library. `components/inputs/base-input` is the styled `TextInput`,
`components/inputs/form-field` adds the visible label and error text, and
forms only use `FormField`. Fields carry a label instead of a placeholder
(a placeholder color would need a raw color value, see
`.claude/rules/theming.md`).

Selects: `inputs/base-select` (Headless UI `Select`, a native `<select>`)
and `inputs/form-select` (label added). `inputs/brand-select` is a form's
brand field: a server-side brand search plus "No brand".

## Modal registry (`apps/web`)

Modals open by type, never with a trigger's own `useState<boolean>`:
`useModal().openModal(ModalTypeEnum.X, config)` (`context/modal/`). A new
modal adds one `ModalTypeEnum` member, one `IModalConfigByType` entry (its
config interface lives in the modal's own `.types.ts`) and one `case` in
`modals/modal-renderer`, which lazy-loads it. Modal components take
`{ config, onClose }`, render their `Dialog` with `open` always true (the
renderer mounts them only while open) and start fresh on each open.

## Long lists (`apps/web`)

A list that can render hundreds of cards (rows of carousels, long grids
with no paging) is virtualized with `@tanstack/react-virtual`
(`useWindowVirtualizer` for page-level lists: `measureElement` for
items of varying height, `scrollMargin` for the list's offset on the
page, `initialRect` so the server renders the first items). Use `lists/window-virtual-list` (shared by the
product and brand rows) rather than calling the hook again. Don't add a second
virtualizer library, and don't hide a heavy view with `display: none` to
"keep it mounted": showing it again lays out every card at once. Paged
lists ("Load more") don't need it.

## Product rows (both apps)

Every row that shows a product's photo beside its name (receipt lines,
shopping-list lines, and any new list of products) follows one standard:

- the photo is `buttons/product-photo-button` (`ProductPhotoButton`): a
  click opens `ImagePreviewModal` (`ModalTypeEnum.ImagePreview`) with the
  photo at full size, the name as its title and a link to the product page;
  without a photo it renders the placeholder, not a button;
- the name is a `Link` to `/products/<id>`;
- the rest of the row (prices, badges) isn't one big link, so the photo,
  the name and the row's own buttons stay separate targets.

Product cards in grids (`cards/product-card`) stay whole-card links.

`apps/mobile` follows the same standard with its own pieces:
`buttons/product-photo-button` opens `modals/image-preview-modal` (a
React Native `Modal`, with "Open the product page"), the name is a
`Pressable` that pushes `/products/[id]`, and the three-dot menu
is its own target. Rows: `cards/product-row-card` (search, promotions, a
brand's or a chain's products, all through `lists/product-list`, which
pages; its first page loads as `indicators/row-skeleton`), `cards/list-line-card` (shopping list). Home's promotion tiles
(`cards/deal-tile-card`) are whole-tile links, like the site's cards. Both
follow the site's product card: a promotion's badge sits on the photo
(solid `amber`, `ink` text), the price is `foreground` with the old one
struck through beside or under it, and the tile holds its name to two
lines so prices line up along the row.

## `apps/mobile`

Same kinds as `apps/web` (`buttons`, `inputs`, `layouts`, `forms`,
`indicators`, `cards`, `providers`), plus one new kind:

- `components/steps/` — one full-screen step of a multi-step flow, driven
  by a parent screen's state machine (added 2026-10-01 for the receipt
  capture flow: `scan-step` (photos, then the code, one camera),
  `send-failed-step`, `result-step` (Review: the draft's lines and Save) and `saved-step`, switched on by `app/capture.tsx` from
  `hooks/use-capture-flow`). Not a form (no schema submit) and not a
  layout (it doesn't wrap other screens).

Shopping (`app/shop.tsx`) mirrors the site's `/shop`: `layouts/shop-screen`
owns the step and the hooks, `steps/shop-products-step`,
`steps/shop-where-step` and `steps/shop-trip-step` render the three steps,
`navigation/stepper` (a new kind here: the step row) switches them,
`layouts/shop-location-bar` is the one-line summary opening
`lists/shop-prefs-sheet`, `cards/shop-recommendation-card` closes step 1,
`layouts/shop-action-bar` (under the ScrollView) holds each step's one
action, `lists/shop-product-search` adds products, `inputs/multi-select` picks the
markets and `modals/save-list-modal` names "Save as list".
`modals/weight-modal` picks the weight of a list line sold by the kg (web
`inputs/weight-picker`).

`components/layouts/` also holds the navigation pieces: `root-navigator`
(the `Stack.Protected` guards and the native-header theme), `app-tab-bar`
(custom tab bar: Home · Search · Scan button · List · Receipts),
`camera-permission-gate`, `settings-group` (Profile's titled rows with their value)
and `notification-settings` (the notifications switch, signed in);
`inputs/option-list` is a pick of a few, a row each (language, theme).
`components/icons/app-icon` draws the tab icons (Heroicons outline paths,
colored by a theme token read with `useUnstableNativeVariable`), and
`icons/app-logo` the receipt mark beside "Сметка";
`layouts/section-header` is a section's title with its "View all →";
`components/inputs/segmented-control` (web too) is one choice out of a few. Imports
use the `@/` alias, same as `apps/web`.
`components/modals/` holds full-screen React Native `Modal`s
(`image-preview-modal`, `receipt-photo-modal`, `shopping-lists-modal`, a page sheet);
`buttons/confirm-button` is the two-tap text button for what can't be
undone (no system dialogs); `components/carousels/image-gallery` is the
product page's swipeable photos; `components/lists/` holds a screen's
larger sections (`product-list`, `chain-store-list`, `shop-place-picker`,
`shop-plan-result`). `inputs/filter-chips` is a sideways row of chips, one
picked (`bg-teal-soft`, teal border and text), `isSmall` for a second,
narrower row (Search's subcategories); `buttons/map-button` the way to the stores map; `buttons/browse-link-button` a
row that opens a browse screen; `indicators/brand-logo` the square brand
logo on its plate.
`indicators/chain-logo` puts a chain's logo on its `logo-plate`.
`indicators/product-image` (web and mobile) is a product's photo inside its plate, and the
gray plate with a photo icon when there is none or it fails to load: use it
for every product photo.
`buttons/account-button` is the header's way to Profile, on every tab, guests
included; `indicators/account-avatar` is its circle, larger on Profile.
`carousels/season-carousel` is Home's and Search's "In season" row of
`cards/collection-tile-card`s, hidden when nothing is in season; a tile
whose photos fail shows `icons/collection-icon`, the site's drawing.
`indicators/result-count` is a list's "N products", a small spinner while a
search is refined.
Home's personal pieces: `carousels/my-deals-carousel`,
`cards/month-compare-card`,
`cards/personal-inflation-card` (its chains, and `/inflation`'s, are
`cards/chain-inflation-row`; web `cards/chain-inflation-card`); `indicators/matching-progress` is a
scanned receipt's "3 / 10", `indicators/code-frame` the square over the
camera while it looks for the code. `navigation/view-mode-toggle` is the
site's By category / All switch, on a receipt's products, Shopping's and a list's.
