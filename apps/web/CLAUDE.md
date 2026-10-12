@AGENTS.md

# apps/web

Next.js (App Router): the marketing page (`src/app/page.tsx`), login and
sign-up against `services/api`'s auth module, and the `/admin` pages
(to review, catalog, brands, manufacturers, chains, quality review). Tailwind v4 with
CSS-first config in `src/app/globals.css`; colors only through the tokens in
`.claude/rules/theming.md`. Component layout and hook order:
`.claude/rules/ui-components.md`. Both follow the sibling preprop project's
`apps/web`.

## Structure

- **Inputs**: `components/inputs/{base-input,form-field,form-banner,...}` —
  `Base*` wraps one `@headlessui/react` primitive, `Form*` adds label and
  error; forms only use `Form*`. `category-select` is a known one-off native
  `<select>`; the next select/combobox should be a real `Base*`/`Form*` pair.
  `category-picker` (the review cards' searchable subcategory pick, filtered
  client-side over the tree in both languages) and `brand-picker` build on
  `base-combobox`.
- **Layouts**: `header` (reads `useAuth()`, rendered per page, not in the root
  layout), `auth-shell` (login/sign-up chrome, with `BgGlassmorphism`),
  `admin-shell` (`wide` for side-by-side panels).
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

- `packages/*` are built output. After changing `@smetka/api-client` or
  `@smetka/validation`, rebuild them, or the page silently sends the old
  request shape.
- Typecheck with `pnpm --filter web build`: `LayoutProps` and route types are
  generated during the build, so a bare `tsc` fails.
- No theme toggle or modal registry yet; see the rules files before adding
  either.
