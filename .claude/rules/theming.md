---
paths:
  - "apps/web/**"
  - "apps/admin/**"
  - "packages/ui/**"
  - "apps/mobile/**"
---

# Theming

Applies to `apps/web` and `apps/mobile`. Keep this file updated the same way
the root `CLAUDE.md` asks — if the token set or the mechanism changes, this
file changes in the same commit.

## The token contract

Both apps expose the same set of semantic color names. The **names** are
shared vocabulary across the whole product; the actual hex values are
defined independently per app (currently identical, since it's the same
brand, but nothing enforces that — check both files if you're changing a
value that should stay in sync).

| Token | Meaning |
|---|---|
| `background` / `foreground` | Page background / primary text. Flips with theme. |
| `ink-2` / `slate` | Secondary text & borders / muted text. Flips with theme. |
| `teal` | Accent (savings/positive). Flips with theme. |
| `amber` | Warning / promo highlight. Flips with theme. |
| `danger` | Error / price-increase. Flips with theme. |
| `surface` | Input/card fill (replaces raw white/black). Flips with theme. |
| `line` | Hairline borders and dividers. Flips with theme. |
| `photo` | The plate behind product photos. Light in both themes (white; a dimmed off-white in dark), since most photos have a white background: photos sit on it with `mix-blend-multiply`, so near-white backgrounds melt into it, and in dark mode the plate is inset with `rounded-control` (web `image-gallery`). Never use it for anything but photos. |
| `photo-empty` | The gray plate where a product has no photo or it fails to load (`indicators/product-image`, web and mobile). |
| `logo-plate` / `logo-plate-dark` | The plates behind brand, chain and maker logos (both apps; mobile: `indicators/chain-logo`). Fixed in both themes (barely dimmed in dark): `logo-plate` is light, since most logos are dark ink on transparency; `logo-plate-dark` is for the few in light ink, flagged `logoOnDark` by the API. Pick with `logoPlateClass(onDark)` (`utils/helpers/logo.helpers.ts`); never put a logo on `surface`/`paper`/`background`, which flip and hide dark logos. |
| `chart-1` … `chart-6` | Mobile only: the parts of a whole in a chart (`charts/spending-ring`), used in this order and never for anything else; the rest is `slate`/`line`. The order is what keeps neighbours apart for colour-blind readers, so re-check it when changing a value. SVG props only, so they aren't in `tailwind.config.js`. |
| `teal-soft` / `amber-soft` / `danger-soft` | Tinted fills behind a badge or banner of that color (mobile can't use `/opacity`). Flip with theme. |
| `ink` / `ink-hover` / `paper` | Fixed brand-accent pair for CTA buttons — dark surface + light text-on-it. **Deliberately does not flip with theme** (only its shade shifts slightly in dark mode, for separation from the also-dark page background). Never use these for normal page content — use `foreground`/`background` for that. |

This is the same token *set* (names and roles) as the sibling `preprop`
project's `apps/web/globals.css` uses, deliberately kept identical so the
convention itself doesn't have to be re-learned per project — only the
palette differs.

## What the colors mean, and corners

Color carries meaning, so don't use these decoratively: `teal` is the brand
and "cheaper / saved", `danger` is "more expensive" and errors, `amber` is a
promotion. Text and main buttons are `ink`; everything else stays neutral,
since product photos and chain logos bring their own color.

Corners are edgy, barely softened (user, 2026-11-24), the same sizes in
both apps: `rounded-card` (4 px) for cards and product tiles,
`rounded-control` (2 px) for buttons, icon buttons and inputs, `rounded-chip`
(2 px) for chips, badges, pills and price tags. `rounded-full` is only for
real circles (avatar, carousel dots, the background blobs). Tailwind's own
`rounded-lg`/`xl`/`2xl` are pulled down to 4 px in both theme files, so the
denser `/admin` pages follow without edits.

Type: body text is Geist. The "Сметка" wordmark (header, auth and admin
shells) is PT Mono, `font-brand` (user, 2026-11-24: a fiscal-printer feel
with real Cyrillic; typewriter fonts like Courier Prime or Special Elite
have no Cyrillic). It has one weight, so never put `font-semibold` on it.
The mobile app bundles both fonts (`apps/mobile/CLAUDE.md`, Fonts).

## The rule

**Whenever you add or touch a color, add both the light and dark value, in
both apps if the token is meant to exist in both.**

- Never use a raw platform color utility for themed UI — no Tailwind palette
  classes like `text-red-600`/`bg-white` in `apps/web`, no raw hex in a
  `className` or `StyleSheet` in `apps/mobile`. Extend the token set instead
  (both light and dark) and use the semantic name.
- If a new component needs a color not covered by an existing token, add the
  variable to both apps' theme files in the same change — don't ship a
  light-only value and leave dark mode (or the other app) to a follow-up.
- Prefer transparent/bordered surfaces (a border in `ink-2` at low opacity,
  no explicit background) over solid backgrounds where possible — it flips
  for free since it only depends on the page's own `background`.

## Mechanism per app

**`apps/web` and `apps/admin`** — Tailwind v4, CSS-first config. The tokens,
the `dark` variant, corners, fonts and the logo animation live once in
`packages/ui/src/styles/theme.css`, which each app's `src/app/globals.css`
imports after `tailwindcss` (it also `@source`s the package's components);
app-only keyframes stay in the app's `globals.css`. No
`tailwind.config.js`. `apps/admin` has no theme toggle: it follows the
saved choice or the system. Tokens are CSS custom properties registered in
`@theme inline`, defined under `:root` (light) and overridden under the
`.dark` class on `<html>`; `dark:` utilities follow the same class
(`@custom-variant dark`). Never key colors off `prefers-color-scheme` in
CSS. Who sets the class:
- `THEME_INIT_SCRIPT` (`utils/constants/theme.constants.ts`, run
  `beforeInteractive` in `app/layout.tsx`, which has
  `suppressHydrationWarning`) sets it before first paint: the saved choice,
  else the system's. Without it the page would flash light.
- `context/theme`'s `ThemeProvider`/`useTheme()`: system theme first; the
  header's `buttons/theme-toggle-button` saves a choice (`smetka.theme`),
  which wins from then on; while nothing is saved, a system change follows.
  `resetTheme()` forgets the choice. Browser access lives in
  `utils/services/theme.services.ts` (`ThemeServices`) and storage in
  `LocalStorageService` (`local-storage.services.ts`, static get/set/delete,
  safe on the server and where storage throws); all localStorage use goes
  through it.
- A component that renders differently per theme must decide on the client
  only (see the toggle's `useSyncExternalStore`), since the server can't
  know the theme.

**`apps/mobile`** — NativeWind (Tailwind v3 under the hood — see
`apps/mobile/package.json`; NativeWind 4.x's stable line doesn't yet target
Tailwind v4's engine, so don't "upgrade" `tailwindcss` there without checking
NativeWind's current peer range first). Tokens are CSS custom properties in
`global.css` (same `:root` / `@media (prefers-color-scheme: dark)` shape as
web), consumed via `theme.extend.colors` in `tailwind.config.js` (each color
mapped to `var(--token-name)`). NativeWind compiles this at build time
through Metro (`metro.config.js`'s `withNativeWind`) — component code just
uses `className="bg-background text-foreground"` etc. on core RN components
directly (no `styled()` wrapper needed, that's a NativeWind v2/v3-API
pattern this version doesn't use).

`apps/mobile` specifics (2026-10-01):

- **No `/opacity` modifiers** (`bg-teal/10`, `border-danger/30`). The
  tokens are plain `var(--x)` colors without Tailwind v3's `<alpha-value>`
  placeholder, so Tailwind can't apply an alpha to them. Use border-only
  tones instead (`border border-teal` + `text-teal`), which is also what
  "prefer transparent/bordered surfaces" above asks for. `apps/web`
  (Tailwind v4) doesn't have this limit.
- **Props that take a raw color** (`tabBarActiveTintColor`,
  `headerTintColor`, `placeholderTextColor`, `RefreshControl`'s
  `tintColor`, ...) can't use the tokens. Avoid them: the tab bar is a
  custom component styled with classes, and native stack headers get the
  tokens read with `useUnstableNativeVariable` (`layouts/root-navigator`). `ActivityIndicator` is fine —
  NativeWind maps `text-*` onto its `color` prop.
- `app.json` has `userInterfaceStyle: "automatic"` (it was `"light"`,
  which pinned the app to light mode and made the dark tokens dead code),
  and Android needs `expo-system-ui` installed for that setting to apply.


## Manual toggle: both apps

`apps/web` has the header toggle described above. `apps/mobile` has the
same shape: `context/theme` (`Theme.context.ts` + `.context.provider.tsx` +
`.context.types.ts` + `useTheme.hook.ts`), the choice saved through
`StorageServices` (AsyncStorage, `smetka.theme`), picked in Profile > Theme
(System / Light / Dark). The mechanism is NativeWind's own
`useColorScheme().setColorScheme()`, which flips `dark:` classes and
`global.css`'s `prefers-color-scheme` variables alike; it needs
`darkMode: 'class'` in `tailwind.config.js` (with `'media'` it can only
follow the OS). Don't build a second theming mechanism beside the CSS
variables. The fixed `ink` CTA fill nearly vanishes on the dark
background, so a selected state that must stand out (`inputs/segmented-control`)
uses `bg-foreground` + `text-background`, which flip.
