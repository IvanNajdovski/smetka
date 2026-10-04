# Месара Атанасовски ingest — handoff 2026-10-04

## Goal
Add the butcher shop chain Месара Атанасовски (https://atanasovski.com.mk/) to
the MK daily ingest (`services/ingest`), including the chain lists and the
CLAUDE.md mentions.

## Where things are
- Repo / branch: `IvanNajdovski/smetka` / `claude/mesara-atanasovski-ingest` (pushed)
- PR: https://github.com/IvanNajdovski/smetka/pull/19 — open, mergeable,
  CI green (Node + Python, 2026-10-04 12:02 UTC), no reviews yet
- Last commit: `5c3bf53 ingest(atanasovski): fetch the price list as its Google Sheets PDF export`
- This note and the `/handoff` skill are on a separate branch,
  `claude/handoff-skill`, so PR #19 stays about the chain only.
- The session started on `IvanNajdovski/preprop` (branch
  `claude/mesara-atanasovski-ingest-gwmt32`) by mistake. Nothing was changed there.

## Done
- `services/ingest/parsers/atanasovski.py` — tested against a real copy of the
  price list (`tests/fixtures/atanasovski_cenovnik.pdf`, 23/09/2026): 207 of
  208 rows parse (code 351 has no name).
- `services/ingest/adapters/atanasovski.py` — finds the homepage's "Ценовник"
  button, which links to a Google Sheet
  (`docs.google.com/spreadsheets/d/1f-RHXYmF5IYiM31NbU5MBqGkHwwrgCv0DVcRa6NHxCw/edit?gid=1398233423`),
  and fetches that tab's PDF export. One synthetic `company` store.
- Registered in `archiver.py` CHAINS, `parse.py` PARSERS, `seed_stores.py`,
  and `populate_brand_web_presence.py`'s excluded retailer domains.
- Tests: `tests/test_atanasovski_parser.py` (incl. `discover()` against the real
  button HTML) + `_num` cases in `test_number_parsing.py`. `uv run pytest`:
  169 passed, 65 skipped (need a DB), 10 xfailed.
- Docs: `services/ingest/CLAUDE.md` adapter entry; root `CLAUDE.md` chain list
  (14), Build order note, Tests section.

## In progress
- Nothing uncommitted.

## Next steps
1. Wait for the user's check of the export URL in a private window:
   https://docs.google.com/spreadsheets/d/1f-RHXYmF5IYiM31NbU5MBqGkHwwrgCv0DVcRa6NHxCw/export?format=pdf&gid=1398233423
   If it downloads a PDF like the fixture, nothing to change. If it errors,
   downloads are off for viewers: fall back to `export?format=csv&gid=…` or
   the HTML view and add a parser for that.
2. Address any review comments on PR #19.
3. After merge, on a machine that can reach the site: run
   `uv run archiver.py atanasovski`, check the blob starts with `%PDF`, then
   `uv run seed_stores.py` + `CHAINS=atanasovski uv run parse.py <today>`,
   confirm rows in `price_observations`, `pnpm db:snapshot` (root CLAUDE.md rule).

## Decisions (user's, with reasons)
- The work belongs in `smetka`, not `preprop` (preprop has no ingest).
- Add it to every chain list and the CLAUDE.md mentions.
- PR branch `claude/mesara-atanasovski-ingest` (no smetka branch was assigned).

## Blockers / needs from the user
- `atanasovski.com.mk` and `docs.google.com` are blocked by this cloud
  environment's network policy, so discovery is untested live. Either allow
  them (environment settings → Network access) or run step 3 locally.
- The user confirmed the sheet opens in a private window (public). Whether the
  PDF export is allowed is still unconfirmed (step 1).

## Gotchas found
- Names mix Latin-typed Macedonian with YUSCII stand-ins; `]`/`}` = Ќ/ќ (new vs
  Spar), lowercase stand-ins inside ALL-CAPS words — documented in
  `services/ingest/CLAUDE.md`, `adapters/atanasovski.py` entry.
- A Google Sheets link returns the web app HTML; use `/export?format=pdf&gid=`
  — documented in the adapter docstring.
- No promo rows in the sample, so promo parsing is untested on real data.

## Verify on resume
- `git -C ~/smetka fetch origin claude/mesara-atanasovski-ingest && git -C ~/smetka log --oneline -1 FETCH_HEAD`
  — expected: `5c3bf53` (or newer if review fixes were pushed)
- `cd services/ingest && uv sync && uv run pytest -q tests/test_atanasovski_parser.py`
  — expected: all pass
- PR #19 state via GitHub MCP — merged? new review comments?
