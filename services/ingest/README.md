# services/ingest

Python archiver, parsers and product-matching scripts for smetka's price
data. A standalone [uv](https://docs.astral.sh/uv/) project, not part of the
pnpm workspace. How it works and what to watch out for: `CLAUDE.md`.

## Setup

```
curl -LsSf https://astral.sh/uv/install.sh | sh   # if uv isn't installed yet
uv sync
cp .env.example .env   # DATABASE_URL, plus LLM API keys for the matching scripts
```

`dm_mk` needs Tesseract: `sudo apt-get install tesseract-ocr tesseract-ocr-mkd tesseract-ocr-srp`.

## Daily MK job

```
uv run run_daily.py
```

Runs three steps in order (each also runs on its own):

1. `archiver.py [chain ...]`: fetches every chain's price lists into
   `ARCHIVE_ROOT` (default `../../data/archive`): `blobs/` by sha256, plus
   `manifests/{date}.json`. No parsing.
2. `seed_stores.py`: re-syncs `chains`/`stores` from each chain's live store
   list, so a new store is known before parsing.
3. `parse.py [start end]`: turns archived files into the price tables
   (`raw_products`, `prices`, `price_stores`, `store_days`). `CHAINS=vero,kam uv run parse.py 2026-08-01 2026-08-28` re-parses a
   subset over a date range.

## Other entry points

| Command | What it does |
|---|---|
| `uv run run_rs_daily.py` | Serbia: `rs_fetch.py` + `parse_rs.py` for today |
| `uv run hr_fetch.py --dm-url <url>` then `uv run parse_hr.py` | Croatia (dm.hr's URL is found by hand) |
| `uv run build_silver_products.py --chains X --provider gemini [--staging]` | Silver rows for a chain (LLM) |
| `uv run promote_silver_staging.py --chains X [--apply]` | Promote checked staging rows |
| `./run_gold_daily.sh` | Gold sync, merges, cleanups, quality report, snapshot |
| `uv run quality_checks.py` | Read-only quality report into `data/logs/` |

Every script documents its flags in its own docstring.

## Adding a chain

Full steps: the `add-chain` skill (`.claude/skills/add-chain/SKILL.md`). In short:

1. Inspect the chain's real price-list source; don't assume it matches another
   chain.
2. Add `adapters/<chain>.py` with `discover(client) -> list[Target]` (and
   `list_stores()` for `seed_stores.py`), registered in `archiver.CHAINS`.
   Adapters only find URLs; see `adapters/base.py`.
3. Add `parsers/<chain>.py` with `parse(blob) -> list[dict]`, registered in
   `parse.PARSERS`, written against a real archived file.
4. Build its silver rows with `--staging`, then promote.

## Scheduling

`services/api`'s `IngestSchedulerModule` (`@nestjs/schedule`) spawns
`poll_daily.py` every 30 minutes from 06:00 to 21:30 (chains that print an update time, each
ingested once its list for today is out), `run_daily.py` at 11:00 (the other
chains, an hour after the legal 10:00 publish deadline), `run_rs_daily.py`
at 11:15 (only with `INGEST_RS_ENABLED=true`; off) and `run_gold_daily.sh` when `run_daily.py` ends (14:00 at the latest), logging to `data/logs/`. It only fires while `services/api` is
running; don't add OS crontab entries for these, or they run twice. `INGEST_DIR`, `INGEST_UV_BIN` and `INGEST_LOGS_DIR` in
`services/api`'s `.env` override where it looks. Gold logs to its own
`data/logs/gold_daily_<date>.log`, and it runs alongside the MK jobs, not
queued behind them.

## Deployment (Synology)

```
docker build -t smetka-ingest .
docker run --rm \
  -v /volume1/smetka/archive:/data/archive \
  -e DATABASE_URL=postgres://smetka:smetka@<host>:5432/smetka \
  smetka-ingest
```

Schedule that in DSM's Task Scheduler daily at 10:35. `DATABASE_URL` only has
to reach Postgres over the network; it doesn't need to be on the same machine.
