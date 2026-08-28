# reference/

Working scripts written before the repo existed, kept for the domain
knowledge they encode — not wired into `archiver.py` or run by anything.

- `vero_scrape.py` — a full scrape-and-normalise pass against
  `pricelist.vero.com.mk`, written before `archiver.py`'s archive/parse split
  existed. `adapters/vero.py` already reuses its store-discovery logic. The
  parts not yet ported anywhere: `COLS` (the real Cyrillic column-header ->
  field mapping), `SIZE_RE` (the size-parsing regex), and `normalise()` (price
  cleanup, `Да`/`Не` -> boolean, promo-period splitting). Mine this file when
  building `parse.py` (SCAFFOLD.md build order §1) instead of re-deriving the
  column mapping from scratch.
