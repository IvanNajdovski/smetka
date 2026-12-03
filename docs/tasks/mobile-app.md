# Task: the Smetka mobile app, release 1 (Android first)

Written 2026-12-03 for a Claude Code session on the second account. The
owner decided the product questions below in a Q&A; where this brief says
"recommended", the owner accepted that recommendation. Ask the owner before
changing any of them.

Read first: root `CLAUDE.md`, `apps/mobile/CLAUDE.md`,
`.claude/rules/ui-components.md`, `.claude/rules/theming.md`, and
`apps/web/CLAUDE.md` (the site this app follows).

## What the app is

**The website, centred on the user.** Everything the public site does
(products, prices across chains, deals, brands, chains, the shopping list
with "where to buy"), but the app opens on the user's own world: what they
buy, what they spend, what is cheaper for them today. Receipts are what make
it personal, so scanning is one tap away.

- **Accounts are optional.** Without one: browse, search, product pages,
  a shopping list saved on the phone, "where to buy". With one: receipts,
  spending, followed products, lists synced with the website, push.
- **Android first.** Play Store internal testing, then public. iOS later
  (EAS cloud builds + an Apple developer account, the owner's decision when
  the time comes).
- **Languages**: Macedonian (default), English, Albanian, like the site.
  Light and dark theme.

## Starting point

`apps/mobile` (Expo SDK 57, expo-router, NativeWind, dev build only) was
built 2026-10-01 and has **never run on a real device**: login/register,
receipt capture with on-device OCR (ML Kit), a receipt screen, spending.
The website has moved on a lot since (product pages, deals, shopping lists
with a shop plan, followed products, receipt line suggestions). Reuse what
works (auth storage, OCR row grouping, API client wiring), but the screens
follow the **current website**, not the October app.

First milestone, before any new screen: build and run the existing app on
an Android emulator or phone (`pnpm android`, or an EAS development build;
`eas.json` doesn't exist yet), log in against a local API, scan one real
receipt. Write down in `apps/mobile/CLAUDE.md` what broke and what you fixed.

## Navigation

Bottom tabs: **Home · Search · Scan · List · Me**.

- **Home**, adapts to the user:
  - signed in with receipts, in this order: *Deals on my products*
    (promotions today on products they bought or follow, at chains they
    use), *this month's spending* vs last month, *my shopping list* with
    the cheapest store nearby. *Personal inflation* (same basket now vs
    3/6/12 months ago) appears only once there are about 3 months of
    receipts;
  - new or signed out: the site's home (highlights, deals, chains) plus an
    invitation to scan a first receipt.
- **Search**: product search, browse by department, brand, chain. Product
  pages as on the site: photos, every chain's price, price spread, store
  availability, diet facts and ingredients, "Add to list", follow.
- **Scan**: a big centre button (see Receipts below).
- **List**: the shopping list (several saved lists when signed in), "where
  to buy" across 1-3 stores nearby or in a town.
- **Me**: receipts, followed products (with the notification bell),
  spending history, settings (language, theme, town), sign in / out.

Product rows everywhere follow the site's standard
(`.claude/rules/ui-components.md`, "Product rows"): the photo opens full
size, the name opens the product page, the row's buttons stay separate.

## Receipts

How the server reads a receipt today: `POST /receipts` takes
`{ qrPayloadBase64, ocrLines }` (`packages/validation/src/receipt.ts`): the
fiscal code's raw bytes identify the receipt (store, date, total) and the
OCR'd lines give the products. The photo never leaves the phone. Then
`resolveReceiptLine` matches lines one by one (show progress),
`getReceiptLineSuggestions` + the match route let the user fix an unmatched
line, `saveReceipt` stores it.

Owner's decision: **code first, photo as the fallback.**

- Read the fiscal code live with the camera (a Data Matrix on most MK
  receipts, a QR on some; a QR-only reader misses them). The phone camera
  should do better than the web's photo scan, which needs a close-up.
- Take the photo of the printed lines and read it on the device (ML Kit,
  already in the app).
- **Spar and Tinex codes don't read** in zxing even when sharp (thermal
  dots bleed). Try the native scanner on them first. If they still fail,
  the fallback means a receipt with no code: the API requires the code
  today, so that needs a server change (store/date/total from the OCR'd
  text, marked less certain). Propose it to the owner before building it.
- Reuse the web's lessons (`apps/web/CLAUDE.md`, "Receipt scanning in the
  browser"): keep only the paper, deskew, group words into rows.
- **Server photo reading** (`services/api/CLAUDE.md`, "Photo reading"):
  with the user's consent, send the photo as `photoJpegBase64` and let
  Gemini read it; in a 20-photo test it got every line right where
  on-device Tesseract got none. ML Kit reads only Latin letters, so the
  app will likely want this as its default reader, behind the same consent.

## Push notifications (v1)

Only two kinds, at most one notification a day, grouped:

1. a followed product got cheaper or went on promotion (the web's bell on
   My products already stores `notify` per product);
2. something on the shopping list is on promotion today near the user.

`app_users.push_token` exists (schema, `IAppUser.pushToken`); there is no
route to set it and no sender yet. Expo Push, sent by the API's worker after
the day's prices are in. Weekly summaries are for later.

## Location

Ask for location **the first time it's needed** ("where to buy", nearby
stores), never at launch. If refused, the user picks a town (the web's
`shopTowns()`). Foreground only, never background location.

## Rules that apply

- **Same API and packages as the web.** Every call goes through
  `@smetka/api-client`; a new route gets its Zod schema, client method and
  types in the same change (root `CLAUDE.md`). Rebuild `packages/*` after
  changing them.
- The site's public routes are in `packages/api-client/src/client.ts`
  (`getLanding*`, `getProductPage`, `getProductStores`, `shopPlan`,
  `getShoppingLists`, watchlist, receipts, spending). Prefer them over new
  mobile-only routes.
- **Before the app goes public: Cloudflare Bot Fight Mode must be turned
  off** (the owner does it), or the app's API calls get challenged.
- The release API is `https://smetka.mk/api/...` (Next.js forwards it to the
  API container; the API has no hostname of its own), behind Cloudflare
  with a rate limit of 300 requests per 10 s per IP (`deploy/README.md`).
  A release build needs HTTPS (Android blocks cleartext).
- Never print secrets; test accounts only on a local API.
- Commit and push only to a `claude/...` branch, open a PR, never merge it.

## Order of work

1. Run the existing app on Android (above).
2. Navigation shell (the five tabs), theme and language.
3. Search + product pages + shopping list without an account.
4. Sign in, receipts with the code-first scan, Me.
5. Personal Home.
6. Push (token route, sender, settings).
7. Play Store internal testing build (EAS), with the owner.

Open a PR per step or two; keep `apps/mobile/CLAUDE.md` current as you go.
