# Task: receipt capture in apps/mobile (build order step 1)

Written 2026-10-01 for a Claude Code cloud session. Read the repo's root
`CLAUDE.md`, `apps/mobile/CLAUDE.md` → `AGENTS.md`, `.claude/rules/ui-components.md`
and `.claude/rules/theming.md` first. Follow their conventions exactly:
component file layout, hook order, `I`/`T`/`Enum` naming, and semantic color
tokens with light and dark values (never a raw color).

## Goal

A signed-in user can photograph a Macedonian fiscal receipt, see what was
read, send it to the backend, and browse their receipts and spending. This is
step 1 of the build order. The server-side parsing already exists. This task
is mostly the mobile app, plus two small read endpoints.

## What already exists (don't rebuild it)

- `docs/receipt-format.md` describes the receipt layout. Two lines per
  item, a total line `ВКУПЕН ПРОМЕТ`, a date line and a device serial
  `ACnnnnnnnnn`. The QR payload is **bytes**: send it base64 and never
  decode it as UTF-8.
- `services/api` already handles:
  - `POST /auth/register`, `POST /auth/login` and `GET /auth/me`, using a
    JWT bearer token.
  - `POST /receipts` (JWT) with body `{ qrPayloadBase64: string; ocrLines: string[] }`,
    validated by `@smetka/validation`'s `uploadReceiptSchema`. The server
    parses lines, totals and VAT, dedups on (deviceSerial, receiptNumber),
    and sets `parseStatus` (`ok` / `total_mismatch` / `manual`).
  - Details are in `services/api/CLAUDE.md`, section "Receipts". It's **not
    yet verified against a real receipt**.
- `packages/api-client` has `ApiClient`. Add methods there, never call
  `fetch` directly from the app. `packages/shared-types` has `IReceipt`,
  `IReceiptLine`, `ReceiptParseStatusEnum` and `VatClassEnum`.
- `apps/mobile` is still the Expo SDK 57 template's demo screen, styled
  with NativeWind and themed through `global.css` / `tailwind.config.js`.

## Scope

### Mobile (`apps/mobile`)

1. **Navigation + auth.** Set up navigation following the current Expo 57
   docs (check whether Expo Router is the recommended choice; don't
   assume). Add a login screen against `/auth/login`, with the token stored
   securely (`expo-secure-store`). Mirror `apps/web`'s `context/auth`
   pattern (`AuthProvider` / `useAuth`) and its `useFormSubmit` +
   `@smetka/validation` approach to forms. A register screen is optional
   but welcome.
2. **Capture screen.**
   - Scan the QR with the camera (`expo-camera` barcode scanning) and keep
     the **raw bytes** of the payload, base64-encoded. Check in the Expo
     docs what raw-byte access the scanner gives. If only a decoded string
     is available, document that limitation clearly in code and in
     `apps/mobile/CLAUDE.md` rather than guessing.
   - Take a photo of the receipt body and run **on-device** OCR to get text
     lines. Expo Go has no built-in OCR. Pick a maintained on-device text
     recognition library that works with an Expo **development build**
     (for example an ML Kit wrapper), explain the choice in
     `apps/mobile/CLAUDE.md`, and set up the dev-build config it needs. No
     cloud OCR APIs.
   - Show the recognized lines for review, then send them with
     `POST /receipts`.
   - On `total_mismatch`, tell the user and offer a retake. Never present
     it as saved data.
3. **Receipts list + detail screens.** Show date, store (when resolved),
   total and parse status, then the lines (name, qty, unit price, line
   total).
4. **Spending screen (simple).** Totals by month, plus the top products by
   spend from the user's own receipts.

### Backend (`services/api`), small

- `GET /receipts` returns the current user's receipts, newest first,
  paginated.
- `GET /receipts/:id` returns one receipt with its lines (404 if it isn't
  the user's).
- Add the types to `packages/shared-types` if needed, and the methods to
  `packages/api-client`.

## Out of scope

Price comparison, notifications, the watchlist UI, matching changes,
`services/ingest`, `apps/web` admin pages, and any database data work.

## Constraints

- There's no database or real receipt available in the cloud session. Unit
  test what can be tested:
  - receipt-list/detail service logic, with mocks
  - API client methods
  - pure helpers, such as base64 handling of QR bytes
- Run `pnpm run typecheck`, `pnpm run lint` and `pnpm --filter api build`
  (or the closest equivalents) and fix everything they report.
- Keep each package building (`pnpm build`). Remember that `packages/*`
  must be rebuilt before consumers see changes.
- Update the docs as part of the change, per the root `CLAUDE.md`:
  - `apps/mobile/CLAUDE.md`: architecture, OCR library choice, how to make
    and run a dev build.
  - `services/api/CLAUDE.md`: the new endpoints.
  - the root `CLAUDE.md`'s apps/mobile section.
- Work on a new branch off `catalog-quality-2026-09-30`, commit in logical
  steps, and open a PR. Don't merge.

## Done means

- The app builds as a development build, and the flow reads: login →
  capture (QR + photo → OCR lines) → review → upload → result, then the
  receipts list, detail and spending screens.
- Typecheck, lint and tests pass, and the docs are updated.
- The PR description lists anything left unverified. Real-device OCR
  quality and the QR byte format need testing against a real receipt.
