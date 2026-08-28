# services/ingest

Python archiver + parser for smetka's daily price-list data. Not part of the
pnpm workspace — standalone [uv](https://docs.astral.sh/uv/) project. See the
root `CLAUDE.md` and `services/ingest/CLAUDE.md` for how this fits into the
rest of the system.

## Setup

```
curl -LsSf https://astral.sh/uv/install.sh | sh   # if uv isn't installed yet
uv sync
cp .env.example .env   # fill in DATABASE_URL if you changed the defaults
```

## Run

```
uv run run_daily.py
```

This is the actual daily job, and what cron/DSM Task Scheduler should call —
**not** `archiver.py` alone. Three steps, in order:

1. `archiver.py` — fetches raw price-list files, writes them content-addressed
   to `ARCHIVE_ROOT` (defaults to `../../data/archive`, i.e. the repo's
   gitignored `data/archive/`): `blobs/` (by sha256) and
   `manifests/{date}.json` (what was fetched today). No parsing.
2. `seed_stores.py` — re-syncs `chains`/`stores` from each chain's live store
   listing. Runs every day (cheap — a couple of API/HTML calls), specifically
   so a chain adding or closing stores gets picked up the same day, not
   whenever someone remembers to re-run it by hand.
3. `parse.py` — turns today's archived blobs into `price_observations` rows
   in Postgres (`product_id` left `NULL` — matching is separate, later work).

Each step can also be run standalone (e.g. `uv run parse.py 2026-08-01 2026-08-28`
to backfill a date range already archived, or `uv run seed_stores.py` on its
own after manually confirming a chain's store list changed). See each
script's own docstring.

## Adding a chain

Add `adapters/<chain>.py` with a `discover(client: httpx.Client) -> list[tuple[str, str]]`
function (label, url pairs to fetch), then register it in `archiver.py`'s
`CHAINS` dict. No fetching, storage, or parsing logic belongs in an adapter —
see `adapters/base.py`. Separately, add `parsers/<chain>.py` with a
`parse(blob: bytes) -> list[dict]` function (price_observations-shaped
dicts), registered in `parse.py`'s `PARSERS` dict, once you've inspected a
real archived blob for that chain's actual column layout — don't guess it
from another chain's format, they've differed each time so far.

## Deployment (Synology)

```
docker build -t smetka-ingest .
docker run --rm \
  -v /volume1/smetka/archive:/data/archive \
  -e DATABASE_URL=postgres://smetka:smetka@<host>:5432/smetka \
  smetka-ingest
```

Wire that `docker run` into DSM's Task Scheduler as a daily trigger at 10:35
(the mandate requires chains to publish by 10:00). `DATABASE_URL` needs to
reach wherever Postgres actually runs (`services/api`'s host) — the archiver
and Postgres don't have to be on the same machine, `services/ingest` talks to
Postgres directly over the network, same as any other client.
