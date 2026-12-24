---
name: add-chain
description: Add a new retail chain or pharmacy to the MK price archive (adapter, parser, store seeding, first parse). Use when asked to ingest, scrape or add a new chain's price lists.
---

# Add a chain to services/ingest

Work in `services/ingest`. Read its `CLAUDE.md` "Archiving and parsing" and
"Chains" sections first: no two chains share code unless they share a platform.

1. **Investigate live, don't assume.** Find the chain's legally required
   per-store price-list page. Check whether it's on a known platform
   (`*.proverkanaceni.mk` → reuse `adapters/stokomak.py` via `base`;
   `ceni.zur.mk` → `adapters/ceni_zur.py` with the chain's own `action`).
   Note: GET or POST, pagination (compute page counts, never probe
   page by page), number format (decimal vs thousands comma), encoding,
   and whether rows carry store ids.
2. **Adapter** `adapters/<chain>.py`: `discover(client) -> list[Target]`
   (`(label, url)` or `(label, url, post_data)`) and `list_stores(client)`
   for `seed_stores.py`. No fetching/parsing logic in the adapter. Register
   in `archiver.CHAINS` and `seed_stores.py`.
3. **Archive one run**: `uv run archiver.py <chain>`; open one real blob.
4. **Parser** `parsers/<chain>.py`: `parse(blob) -> list[dict]` with the
   `parse.py` fields, written against that real blob. Register in
   `parse.PARSERS`. Add the chain's number format to
   `tests/test_number_parsing.py`.
5. `uv run seed_stores.py`, then `CHAINS=<chain> uv run parse.py <today> <today>`.
6. **Confirm and snapshot** (use the `data-snapshot` skill): row counts per
   store look sane, no store skipped for a missing `stores` row.
7. Add one row to the Chains table in `services/ingest/CLAUDE.md` with the
   quirks you found. Silver comes later (`silver-for-chain` skill).
8. Run `uv run python chain_text_report.py --chain <chain>`, read ~50 of its
   texts, and add the chain to `docs/chain-listing-texts.md`: how it writes
   short-dated, class and reduced stock, its codes, letters and cut-off length.
