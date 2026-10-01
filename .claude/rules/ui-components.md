# UI components

Applies to `apps/web` and `apps/mobile`. This mirrors the sibling `preprop`
project's convention (see its root `CLAUDE.md`, "Component file organization"
and "React component structure") — follow it rather than inventing a
different shape, so the convention doesn't have to be re-learned per project.
`apps/web` now has a real `components/` tree (auth/login, the admin
merge-review UI added 2026-09-02, and the admin catalog-browser UI added
the same day); `apps/mobile` got its own tree on 2026-10-01 (auth, receipt
capture, receipts, spending — see "`apps/mobile`" below). Keep this file
updated per the root `CLAUDE.md`'s clause if the convention changes as more
real components get built.

## Component file organization

`components/` is divided by **kind**, not by feature —
`components/<kind>/<component-name>/`. This list isn't exhaustive; it grows
as new kinds of component get built. Starting set (from preprop, adapt
kind-by-kind to what each app actually ends up needing):

- `components/buttons/` — buttons
- `components/inputs/` — form fields, banners, switches, and other small
  form-building-block atoms
- `components/layouts/` — shells and structural/decorative wrappers that
  compose other components
- `components/forms/` — full composed forms (one per user-facing form)
- `components/indicators/` — loaders, skeletons, and other status/progress
  indicators
- `components/cards/` — self-contained review/display units that don't
  compose into a form or a page shell (added 2026-09-02 for
  `merge-candidate-card`, the admin merge-review UI's per-candidate unit —
  the first component that didn't fit `buttons`/`inputs`/`layouts`/`forms`/
  `indicators`; same day, the admin catalog UI added `catalog-product-card`
  and `category-suggestion-card` to the same bucket; `brand-admin-card`
  added 2026-09-04 for the admin Brands page — website URL edit + image
  upload per brand; `category-review-card` added 2026-09-07 for the admin
  category-review page — a single flagged listing + suggested replacement
  category, approve/reject, the category-audit sibling of
  `merge-candidate-card`; `manufacturer-admin-card` added 2026-09-27 for
  the admin Manufacturers page). On 2026-09-30 the Merge review and
  Category review pages were removed, along with `merge-candidate-card` and
  `category-review-card`. `gold-review-card` and `silver-review-card`
  (the Quality review page, `/admin/review`) replace them: sampled
  spot-checks showing each chain's raw text, instead of queues. The API
  endpoints and tables behind the removed pages are still there. Resolve's
  brand controls live on as `components/inputs/brand-picker`.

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

**One deliberate exception so far**: `components/inputs/category-select`
(the admin catalog UI's main→sub category picker, added 2026-09-02) is a
plain native `<select>` + checkbox list, not a `Base*`/`Form*` pair —
`apps/web` had no select/combobox primitive at all yet, and a single
cascading picker on one admin page didn't earn introducing one. The next
component that needs a real select/combobox should build the `Base*`/
`Form*` pair properly (on headlessui's `Combobox`/`Listbox`) rather than
copying this one-off — this exception doesn't set the pattern, it's just
the gap before the real one exists.

## Modal registry (`apps/web`, once modals exist)

If `apps/web` ever needs more than one modal, use preprop's registry pattern
rather than ad hoc `useState<boolean>` + inline `<Modal>` per trigger: a
`ModalContext`/`useModal()` opening modals by a `ModalTypeEnum` value, a
single `ModalRenderer` that `switch`es on the active type and lazy-loads
each modal component. See preprop's root `CLAUDE.md`, "`components/modals/`
— the modal registry" section, for the exact file layout.

## `apps/mobile`

Same kinds as `apps/web` (`buttons`, `inputs`, `layouts`, `forms`,
`indicators`, `cards`, `providers`), plus one new kind:

- `components/steps/` — one full-screen step of a multi-step flow, driven
  by a parent screen's state machine (added 2026-10-01 for the receipt
  capture flow: `qr-scan-step`, `photo-step`, `review-step`,
  `result-step`, switched on by `app/capture.tsx` from
  `hooks/use-capture-flow`). Not a form (no schema submit) and not a
  layout (it doesn't wrap other screens).

`components/layouts/` also holds the navigation pieces: `root-navigator`
(the `Stack.Protected` auth gate), `app-tab-bar` (custom tab bar) and
`camera-permission-gate`. Imports use the `@/` alias, same as `apps/web`.
