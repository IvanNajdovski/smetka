# Chain freshness: when each chain's prices are new

Goal (user, 2026-11-03): instead of one fixed daily run, poll each chain
every 30–60 minutes until its list for today is out, then archive and parse
that chain. A fixed time can't suit 15 chains that publish at different
hours: on 2026-11-03 a 00:30 run stored the previous day's KAM and
Montenegro lists under the new date, and Spar updated at 11:18, after the
11:00 schedule.

## Signals per chain (checked live 2026-11-03)

Each signal was read from one live fetch per chain; the user confirmed the
pages. "Update time" signals were fetched twice a minute apart: a value
that moves with the clock is the page's render time, not an update time.

| Chain | Signal | Where | Seen 2026-11-03 (Skopje) | Confidence |
|---|---|---|---|---|
| KAM | printed "Датум и време на последно ажурирање на цените: 03.11.2026 5:52:24AM" | top of each store PDF (`kam.com.mk/YYYY/MM/DD/<store>.pdf`) | 05:45–06:00 per store, the same pattern since August | high (read from 3 stores, middle stamp: one store's list can stick) |
| Ramstore | printed "Датум и време на последно ажурирање на цените: 03.11.2026 4:00AM" | top of each store page (`ramstore.com.mk/marketi/<store>/`) | 04:00 | high |
| Vero | page text "Последно ажурирање: 3/11/2026 8:02" and HTTP `Last-Modified` (agree) | bottom of each page (`pricelist.vero.com.mk/<store>_<page>.html`) | 08:02 | high |
| Montenegro | API field `timestamp` ("2026-11-03T07:00:13Z") | `ceni.montenegrofoods.mk/api/products?oe=<id>` | 08:00 | high |
| Zur, Dim | "Датум и време на последното ажурирање: 2026-11-03 10:00:02" | the HTML page (`ceni.zur.mk/`, `ceni.zur.mk/dim/`), not the admin-ajax JSON | 10:00 | high |
| Spar | `updated_at` per store ("2026-11-03T10:18:40Z"), also printed on the page | `api.prod.spar.mk/api/pricelists-web` (the store list: one call covers every store) | 11:18 | high |
| Zegin | HTTP `Last-Modified` and `ETag` on each branch PDF | response headers | 02:21 | medium-high (upload time, changes even if prices don't) |
| Kipper | printed "Датум и време на последно ажурирање на цените: 3 November 2026 - 13:24" | each store page (`kipper.mk/mk/<store>/`) | 13:24 (fetched 13:52) | medium: one sighting; confirm it isn't a page-cache time |
| dm | Publitas flyer revision in the image URLs (`rev-95488569`) | flyer image URLs, `spreads.json` | not daily: a new revision = a new list | medium |
| Zito, Stokomak, Viola | "Датум и време на последно ажурирање на цените" is shown **but is the load time** (13:55, then 13:56 a minute later) | proverkanaceni.mk pages | none usable | low: use the price-change fallback |
| Eurofarm | none in the API | `e-eurofarmapteka.mk` | none | low: price-change fallback |
| Atanasovski | site down (HTTP 500); the list is a Google Sheet | | unknown | unknown |

## How the probes should decide "fresh today"

- **Stamp chains** (high/medium): fresh when the stamp's date is today.
  Store the stamp as the list's "prices as of" time.
- **No-stamp chains** (Zito, Stokomak, Viola, Eurofarm): parse 1–2 store
  files and compare their prices with the last stored day. Unchanged can
  mean "not published yet" or "no price changes", so these need a deadline
  (e.g. 20:00) after which today's list is archived anyway and flagged.
- dm publishes a flyer, not a daily list: fresh means a new revision.

## What runs now

`services/ingest/poll_daily.py`, every 30 minutes 06:00-21:30 from `services/api`'s
ingest scheduler, covers the stamp chains (`freshness.PROBES`). From 16:00
Skopje (`DEADLINE_HOUR`) a stamp chain not yet ingested that day is
archived anyway (stale stamp or none found), so a stuck stamp can't cost a
day; the stamp stored with it shows it was stale. Every other chain still
goes through `run_daily.py` at 11:00 until it has a price-change probe.

## Known stale days in the archive

KAM's printed date shows lists stored under a later date: 2026-09-03 and
09-04 (lists of 09-02), 09-28 (09-25), 10-01 (09-30), 10-11 (10-07), and
11-03's 00:30 fetch (11-02, re-parsed the same day from a later fetch).
From 2026-12-10 it saved the 9 December list under every new date (files
byte-identical on 12-17 and 12-25). The site prints such a list's own date
beside the price and the admin warns (`services/api/CLAUDE.md`, "How old a
chain's list is").
