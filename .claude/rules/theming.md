---
paths:
  - "apps/web/**"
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

Corners are rounded but moderate, the same two sizes in both apps:
`rounded-card` (14 px) for cards and product tiles, `rounded-control`
(10 px) for buttons and inputs, `rounded-full` for chips, badges and price
tags. The `/admin` pages are denser and use `rounded-lg` (8 px).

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

**`apps/web`** — Tailwind v4, CSS-first config in `src/app/globals.css` (no
`tailwind.config.js`). Tokens are CSS custom properties registered in
`@theme inline` and defined once under `:root`, overridden under
`@media (prefers-color-scheme: dark)`.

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
  custom component styled with classes, native stack headers get React
  Navigation's own `DefaultTheme`/`DarkTheme` (switched on
  `useColorScheme()` in `components/providers`), and inputs use labels
  instead of placeholders. `ActivityIndicator` is fine —
  NativeWind maps `text-*` onto its `color` prop.
- `app.json` has `userInterfaceStyle: "automatic"` (it was `"light"`,
  which pinned the app to light mode and made the dark tokens dead code),
  and Android needs `expo-system-ui` installed for that setting to apply.


## No manual dark-mode toggle yet, in either app

Both apps currently follow the OS color scheme only
(`prefers-color-scheme`/NativeWind's default media-based `dark:` variant) —
there's no theme-preference UI or persisted override. This is deliberate for
now: neither app has a settings screen yet. If either app needs a manual toggle later (a settings
screen is the natural trigger), copy preprop's pattern rather than inventing
a new one: a `Theme` context (`context/theme/Theme.context.ts` +
`.context.provider.tsx` + `.context.types.ts` + `useTheme.hook.ts`, per
`.claude/rules/ui-components.md`'s file-splitting convention) backed by a
small storage helper (`localStorage` + `matchMedia` on web; an
AsyncStorage-backed equivalent on mobile, using NativeWind's own
`useColorScheme`/`colorScheme.set()` from the `nativewind` package as the
mechanism that actually flips the classes) — don't build a second, different
theming mechanism alongside the CSS-variable one described above.
