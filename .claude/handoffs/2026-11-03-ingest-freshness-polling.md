# Daily ingest on span tables, freshness polling — handoff 2026-11-03

## Goal
Daily price ingest back on (user, 2026-11-03), writing the new span tables;
then ingest each chain as soon as its prices for the day are out (poll every
30 min) instead of one fixed 11:00 run.

## Where things are
- Repo / branch: `smetka` / `claude/poll-scheduler` (from master, holds only this note)
- PRs merged today: #51 (span-table switch), #52 (brand rules, review card,
  unbuffered logs), #53 (`check_price_store.py`), #54 (freshness probes,
  `poll_daily.py`, parallel archiver, Vero availability, Џамбо excluded)
- master: `b555f9a Merge pull request #54`

## Done
- Every price writer/reader on raw_products/prices/price_stores/store_days — #51; live checks matched the old table
- 11-03 and 11-02 stored with real prices (14 chains, 690 stores each). 11-02 recovered from the 00:30 run's files via `data/archive/manifests/2026-11-02.json` (copy of that run's manifest, `note` field explains)
- Freshness probes for KAM, Ramstore, Vero, Montenegro, Zur, Dim, Spar — `services/ingest/freshness.py`; all 7 returned today's stamp live. Per-chain signals and confidence: `docs/chain-freshness.md`
- `poll_daily.py` tested on Montenegro + Dim (`--no-silver`): ingested both, re-run skipped in 1.7 s
- Archiver: per-chain workers (Spar 4) + 429/503 backoff — #54, tests in `tests/test_archiver_fetch.py`
- Vero "Не" rows kept (`in_stock=false`); Vero 11-03 re-parsed with it
- `stores.excluded_from_comparison` (migration 0048, applied locally) for the 3 Џамбо stores; skipped by silver and store rankings
- Many product/brand fixes in the DB (not in git): Hmbor, Gourdon, Magic Retouch, Velvet Ton, Fléchard, Eklekton, Akadia, Proculin, the dm "…&Sicher" brands, Natura split, persimmons, Excellence, Hansaplast Happy, …
- `uv run pytest -q` in `services/ingest`: 708 passed, 10 xfailed (2026-11-03)

## Next steps
1. **Snapshot** — `pnpm db:snapshot`; none since the 09:07 gold job (latest dump `smetka-20261103T095626Z`). User takes snapshots themselves; ask or remind.
2. Schedule `poll_daily.py` every 30 min in `services/api/src/modules/ingest-scheduler/` (keep `run_daily.py` for chains without a probe, excluding the probed ones). Editing the API restarts the dev server and kills a running ingest: do it when no ingest runs.
3. Same API change: watchlist `cheapest-stores` (`watchlist.service.ts`, `pp.in_stock = true`) must ignore in_stock for Vero; filter `stores.excluded_from_comparison`.
4. **2026-11-04 after the ingest**: compare Vero's "Не" flags (Gala, Грини Смит at Веро 9) with 11-03 — memory `vero_availability_ignored.md`.
5. New-listings silver backlog continues on the next run (Gemini `3.5-flash-lite` quota resets ~09:00): ~6,600 real listings (Vero 5,063 after the Џамбо skip; dm's 7,976 one-day OCR readings wait for a second day).
6. **On/after 2026-11-10**: `uv run check_price_store.py --days 7`, then drop `price_observations` with user OK — `docs/price-storage.md` step 7.

## Decisions (user's, with reasons)
- Ignore Vero's availability: its stores sell items marked "Не"
- Keep Џамбо stores archived but exclude them from comparison and silver (toys/household)
- Poll each chain until today's prices are out; Spar once a day (republishes 11:18, 13:16)
- Homepage highlights (most choice / promos / cheapest / healthiest) on hold until the data is complete — `docs/homepage-highlights.md`
- Wait a week of clean daily runs before dropping `price_observations`

## Blockers / needs from the user
- Atanasovski's site returns 500 since 2026-11-03 — nothing to do until it's back
- Kipper's printed update time (13:24) seen once: re-check it isn't a cache time
- Zegin/dm/Eurofarm/proverkanaceni chains have no reliable stamp: need a price-change probe (spec in `docs/chain-freshness.md`)

## Gotchas found
- A re-parse of an existing day is several times slower (rebuild path) than a new day — not yet in a CLAUDE.md
- `ALTER TABLE stores` waits behind long readers and then blocks every query on `stores` — not yet documented
- OpenRouter's free nemotron-3-super was withdrawn; daily silver uses Gemini 3.5-flash-lite — `new_listings.py` comment
- proverkanaceni's "Датум и време на последно ажурирање" is the load time — `docs/chain-freshness.md`

## Verify on resume
- `cat data/logs/poll_state_$(date +%Y%m%d).json` — today's ingested stamps (after a poll run)
- `cd services/ingest && uv run freshness.py` — 7 chains with a stamp, "fresh" after their publish times
- `docker compose exec -T postgres psql -U smetka -d smetka -At -c "select day, count(*) from store_days where day >= '2026-11-02' group by 1 order by 1"` — 690 per day (more once 11-04 lands)
