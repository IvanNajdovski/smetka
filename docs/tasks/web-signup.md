# Task: sign-up page in apps/web

Written 2026-10-01 for a Claude Code cloud session. Read the root `CLAUDE.md`
(the `apps/web` section), `apps/web/AGENTS.md`, `.claude/rules/ui-components.md`
and `.claude/rules/theming.md` first.

## Goal

Registration already exists on the backend (`POST /auth/register`,
`registerSchema` in `packages/validation`), but `apps/web` has only a login
page. Add `/signup`.

## Scope

- `src/app/signup/page.tsx` using `AuthShell`, the same as
  `src/app/login/page.tsx`.
- `components/forms/signup-form`, built the same way as `login-form`:
  `useFormSubmit` + `registerSchema`, a react-query mutation, field-level
  and form-level errors, and `Form*` inputs only.
- Add a `register` method to `packages/api-client` if it's missing, plus
  the service and query layers (`api/services/auth`, `api/queries/auth`).
- On success, store the token the same way login does and redirect the
  same way. If register returns no token, log in right after.
- Link between `/login` and `/signup`. The header shows "Sign up" next to
  "Log in" when signed out.
- Handle "email already registered" as a field error on email. Check what
  the API actually returns for it.
- Use theme tokens only, with both light and dark values.

## Out of scope

Email verification, password reset and refresh tokens. They're deferred
on purpose (see the root CLAUDE.md, "Auth").

## Deliverable

- Branch `web-signup` from `catalog-quality-2026-09-30`.
- A PR into that branch. Don't merge it.
- `pnpm build` and `pnpm run lint` must pass.
- Update the root CLAUDE.md's `apps/web` section; it currently says there's
  no signup page.
