# Usage analytics (plan 2026-11-24; web part built 2026-11-27)

Umami runs on the NAS (user). The web wiring (section 2) is built; the
events actually sent are `AnalyticsEventEnum` in
`apps/web/src/utils/constants/analytics.constants.ts`, which supersedes the
table below (accounts are off in release 1, so follow/sign-up aren't sent).

Self-hosted **Umami** on the Synology NAS, plus **Google Search Console** for
search data. Chosen over Google Analytics: Umami needs no cookie or consent
banner (so it counts everyone), sends nothing to a third party, and keeps
`docs/SCAFFOLD.md`'s "no third-party analytics SDK" rule. Revisit Google
Analytics (public pages only, behind a consent banner) only if advertisers
ask for its numbers.

## What is recorded

- **Page views**, done by Umami automatically: path, title, referrer,
  `utm_*` tags, browser, OS, device, screen, language, and country/region
  from the IP. The IP itself isn't stored. Client-side navigation counts as
  page views too.
- **Visitors** are a hash of IP + browser + site + a monthly salt. No
  cookies, nothing in browser storage, and no tracking across sites or
  across months.
- **Our events**, named in one place (`ANALYTICS_EVENTS`):

  | Event | Data |
  |---|---|
  | `search` | `results: number` (never the text) |
  | `follow` / `unfollow` | `productId` |
  | `open-product` | `from: hero \| deals \| compare \| brand \| chain` |
  | `chain-website`, `chain-flyer` | `chain` (slug) |
  | `social` | `network` (facebook, instagram): a footer social link |
  | `sign-up`, `log-in` | none |
  | `theme` | `mode: light \| dark` |

- **Never sent:** query strings (`data-exclude-search`), email, user ids,
  receipts, spending, typed search text, or anything on `/admin`.

## 1. Umami on the NAS: `deploy/synology/stats/docker-compose.yml` (new)

- **A separate Portainer stack, `smetka-stats`**, which the user deploys
  like the runner stack.
  - **Not part of the site's compose file:** the deploy job runs
    `--remove-orphans` on project `smetka`, and Umami's secrets must not
    live in the repo.
  - **Services:** `umami` (official `ghcr.io/umami-software/umami` image,
    exact release tag pinned when built) and `umami-db` (Postgres 16 with a
    named volume, its own database, separate from the app's).
- **Settings** are stack environment variables set in Portainer, never
  committed: `DATABASE_URL`, `APP_SECRET`, and the Postgres password.
- **Network:**
  - `127.0.0.1:8091:3000`. DSM's reverse proxy sends
    `https://stats.smetka.mk` there.
  - The container runs `read_only` where the image allows, with
    `no-new-privileges`.
- **Dashboard:** behind Umami's own login. The script and `/api/send` must
  be public; nothing else needs to be.
- **Backups:** a weekly `pg_dump` to a NAS folder, through Synology Task
  Scheduler or a small sidecar. The user's call.
- **README section in `deploy/README.md`:**
  - DNS record for `stats.smetka.mk`
  - the DSM reverse-proxy rule
  - first login (change the default `admin` password at once)
  - adding the two websites (`smetka.mk` and the coming-soon page are the
    same domain, so one website) and copying their ids

## 2. Web app (`apps/web`)

- **Settings:** `NEXT_PUBLIC_UMAMI_URL` and `NEXT_PUBLIC_UMAMI_WEBSITE_ID`
  in `.env.local.example`. **Unset means no script and no events**, so
  local dev sends nothing.
- **Script:** `components/providers/analytics-script` (new) is a
  `<Script strategy="afterInteractive">` in `app/layout.tsx` with:
  - `data-website-id`
  - `data-host-url`
  - `data-domains="smetka.mk"` (counts only on the real domain)
  - `data-exclude-search="true"`
  - `data-before-send` (`analytics-script.helpers.ts`, tested): drops the
    account pages' page views (`UNTRACKED_PATHS`) but not events sent from
    them, and masks `/list/shared/<token>` and `/list/<id>` in URLs and
    referrers
- **Events:**
  - `utils/services/analytics.services.ts` (`AnalyticsServices.track(name,
    data?)`) is a no-op when Umami isn't loaded, so blockers or dev don't
    break anything.
  - `utils/constants/analytics.constants.ts` holds `AnalyticsEventEnum`
    with the event names above.
- **Calls are added at:**
  - the search debounce in `compare-product-list` (results count only)
  - `follow-button`
  - the `product-card` links
  - the chain page's website and flyer links
  - log in, sign up and email confirmed (`auth.queries.ts`), the Log in /
    Sign up page shown (`auth-shell`)
  - saved lists: created, shared or unshared, deleted, the browser list
    imported at first log in (`ShoppingList.context.provider.tsx`), a shared
    link opened (`shared-list`)
  - Where to buy: answered (`list-plan`) and the store tab picked (`plan-tab`)
  - `theme-toggle-button`
- **Docs:** `apps/web/CLAUDE.md` gets the settings, the no-PII rule, and
  "add new events to the enum, never free text".

## 3. Coming-soon page (`deploy/coming-soon/index.html`)

- One `<script defer src="https://stats.smetka.mk/script.js" …>` with the
  same attributes, page views only.
- `nginx.conf`: if it sends a Content-Security-Policy, allow
  `stats.smetka.mk` in `script-src` and `connect-src`.
- It ships through the existing workflow on merge to master.

## 4. Mobile (later, not in this pass)

- Same event names, `POST <UMAMI_URL>/api/send` with `type: "event"`, no
  SDK.
- Needs its own website id and a privacy-policy line before release.

## 5. Google Search Console (the user's steps)

- **Add `smetka.mk`** as a Domain property and verify with the DNS TXT
  record Google gives.
- **Submit `https://smetka.mk/sitemap.xml`** once the real site replaces
  the coming-soon page. Until then there's nothing to index but the one
  page.
- **Bing Webmaster Tools** (optional) can import the Search Console
  property.

## 6. Privacy page

- **What a short "Privacy" section says:**
  - We count visits with our own Umami server: no cookies, no IP stored,
    nothing shared.
  - Google sees only what any search engine sees.
- **Where it goes:** add it to the site footer when the real site launches.
  The receipt-data policy comes with step 1 of the app anyway.

## Verification

1. **Umami runs:** `stats.smetka.mk` opens the login page; the default
   password is changed.
2. **Coming-soon traffic:** open `smetka.mk` from a phone; the visit shows
   in Umami's realtime view, with no `?query` in the path.
3. **Web events:** run the web app locally with the two settings pointing
   at Umami and a test website id, and click through the events. Check that:
   - each event appears with only the listed data;
   - `/admin` views don't appear;
   - with the settings unset, the browser's network tab shows no request
     to Umami.
4. **Builds:** `pnpm --filter web lint` and `pnpm --filter web build`.

## Who does what

- **Claude:** the compose file, README, web code, coming-soon tag and docs,
  on a branch, committed only when asked.
- **User:**
  - DNS for `stats` and the TXT record
  - the DSM reverse-proxy rule
  - creating the Portainer stack with its secrets
  - Umami's first login and website id
  - Search Console
