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
**not** `archiver.py` alone. Four steps, in order:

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
4. `match.apply_known_aliases()` — links today's freshly-parsed rows to a
   product wherever their `(chain, raw_string)` was already matched on some
   earlier day (see `services/ingest/CLAUDE.md`'s `run_daily.py` section for
   why this can't just be skipped — a real coverage gap otherwise).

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

## Automation (scheduled by services/api, not OS cron)

**2026-08-31: scheduling moved from a plain OS crontab on this dev machine
into `services/api` itself** (`src/modules/ingest-scheduler/`, using
`@nestjs/schedule`) — the plan is for the backend to own triggering this
pipeline once it's actually deployed, rather than depending on host-level
cron existing wherever `services/api` happens to run. A bare OS crontab did
run briefly first (same two schedules below) before this decision, and was
removed once the NestJS module replaced it — don't re-add crontab entries
for these scripts, that would double-trigger both jobs.

`IngestSchedulerService` (`services/api/src/modules/ingest-scheduler/
ingest-scheduler.service.ts`) does nothing but `spawn()` the three entry
points below on a schedule and log their output — every bit of real
pipeline logic stays here, in Python, completely unaware NestJS is the one
invoking it now:

- **10:35 daily** — `run_daily.py` (archive -> reseed -> parse -> backfill
  known aliases/categories). Cheap, no LLM calls, safe to run unattended
  every day without limit. Timed just after the legal 10:00 publish
  mandate, same reasoning as the Synology deployment note below.
- **11:15 daily** — `run_rs_daily.py` (added 2026-09-01; `rs_fetch.py` ->
  `parse_rs.py`, today only). RS is a bulk portal pull
  (conditional-GET against data.gov.rs — unchanged files are cheap to
  skip), not a same-day publication race the way MK's `archiver.py` is,
  so it doesn't need MK's 10:00-mandate timing; kept on its own schedule
  rather than folded into the 10:35 job. **Found live 2026-09-01: this had
  only ever run once** (a one-time historical pull on 2026-08-30,
  1,190,556 rows) despite this file's own RS section describing it as
  meant to run "on its own schedule" — that schedule was never actually
  created before this addition, confirmed missing by checking
  `max(observed date)` per source directly against Postgres. Confirmed
  live via a real `data.gov.rs` API response (Lidl's own dataset) that RS
  genuinely does publish continuously (`"frequency": "continuous"`, a
  same-day `last_modified`) — 11:15 isn't a guessed cadence, it matches
  what the source itself claims.
- **12:00 daily** — `run_llm_pipeline.py` (chains every LLM-quota-gated
  pass this pipeline has — `llm_match.py sync`/`consolidate`/`backfill-en`,
  `categorize.py sync`/`assign-parents`/`force-seed`/`consolidate-sub`,
  `apply_known_categories()`, `llm_match.py cross-chain-merge`,
  `audit_price_outliers.py`, `audit_brand_consistency.py`,
  `audit_en_names.py` — in that order: product matching before category
  work so categories have fresh matches to inherit through, category work
  before cross-chain-merge since its blocking key needs `categoryId`
  already populated, and before the audits so they review the fullest
  state available). 90-minute gap after the 10:35 job gives
  archive+parse (up to ~75 minutes historically) room to finish first.
  Each step is wrapped so one step's failure (a quota wall, a transient
  provider error) doesn't take down the steps after it — every step is
  independently idempotent/resumable already, so a bad day just means less
  progress, not lost work or a broken run. Uses a DIFFERENT model
  (`gemini`, with an `openrouter` fallback) to audit English names than
  the one that generated them (`openrouter`'s `minimax`, `llm_match.py`'s
  default) — see `audit_en_names.py`'s own docstring for why self-review
  isn't reliable.

`IngestSchedulerService` guards each job with an in-memory `Running` flag,
so an overrunning `run_llm_pipeline.py` (can take hours) never gets a
second overlapping instance spawned by the next day's trigger — it just
logs a warning and skips that trigger, same as a stuck cron job would need
manual guarding against anyway. Both jobs log to `data/logs/`
(gitignored, same as `data/archive/`/`data/db-snapshots/`) via
`INGEST_LOGS_DIR` (default: `<repo-root>/data/logs`, resolved relative to
`services/api`'s own working directory). `INGEST_DIR` (default:
`../ingest`, i.e. the sibling `services/ingest` directory) and
`INGEST_UV_BIN` (default: `uv`, resolved via PATH) are both overridable via
`services/api`'s `.env` if a deployment doesn't put the two services on the
same host in the standard monorepo layout — see
`ingest-scheduler.service.ts` for exactly how each default is computed.
Neither script needs `DATABASE_URL`/API keys passed through the spawn —
they load their own `.env` via `load_dotenv()` once `cwd` is set to
`services/ingest`.

Only actually fires while `services/api` itself is running — there is no
production deployment of `services/api` yet (see root `CLAUDE.md`'s Build
order), so today this only runs when someone starts the API locally
(`pnpm --filter api start:dev`) and leaves it running past 10:35/12:00.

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
