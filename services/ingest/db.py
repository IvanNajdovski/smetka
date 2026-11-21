"""Shared Postgres connection helper for seed_stores.py and parse.py.

services/ingest writes directly to Postgres — it never goes through
services/api (see services/api/CLAUDE.md and services/ingest/CLAUDE.md).
Same fail-loudly-on-missing-config approach as services/api's
DrizzleProvider: no fallback connection string.
"""

import os
import re

import psycopg
from dotenv import load_dotenv

load_dotenv()

# Seeded system users (migration services/api/drizzle/0036_actor_provenance.sql,
# SYSTEM_USER_IDS in @smetka/shared-types) — fixed ids, same in every environment.
SYSTEM_USER_IDS = {
    "claude-code": "00000000-0000-0000-0000-00000000c1a0",
    "ingest-scheduler": "00000000-0000-0000-0000-000000005c4e",
    "reviewer-claude": "00000000-0000-0000-0000-00000000c1a1",  # AI reviews (0058)
}


# Pipeline runs (migration 0049/0051): the run a script works for, from the
# environment. services/api's scheduler sets SMETKA_INGEST_RUN_ID or
# SMETKA_GOLD_RUN_ID; new_listings.py sets SMETKA_SILVER_RUN_ID for its silver
# step; a manual build opens its own (run_log.manual_run). SMETKA_RUN_ID is
# what the scheduler set before 2026-11-07 (ingest or gold, by the job).
RUN_KINDS = ("ingest", "silver", "gold")
_UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", re.I)


def run_id(kind: str) -> str | None:
    rid = os.environ.get(f"SMETKA_{kind.upper()}_RUN_ID")
    if not rid and kind in ("ingest", "gold"):
        rid = os.environ.get("SMETKA_RUN_ID")
    return rid if rid and _UUID.match(rid) else None


def connect(provider: str | None = None) -> psycopg.Connection:
    """Every connection is stamped with WHO is writing: SMETKA_ACTOR
    ("claude-code" by default, "ingest-scheduler" when services/api's
    scheduler spawns the job) and, for LLM scripts, which provider. The
    stamp_row_actor() trigger reads these session settings to fill
    created_by/updated_by(+_provider) on tables that carry them (silver
    tables as of 2026-09-24), so no script has to set them by hand."""
    url = os.environ.get("DATABASE_URL")
    if not url:
        raise SystemExit(
            "DATABASE_URL is not set — copy .env.example to .env and fill it in"
        )
    actor = os.environ.get("SMETKA_ACTOR", "claude-code")
    if actor not in SYSTEM_USER_IDS:
        raise SystemExit(f"SMETKA_ACTOR={actor!r} is not one of {sorted(SYSTEM_USER_IDS)}")
    model = ""
    if provider:
        from llm_match import PROVIDER_MODELS  # lazy: only LLM scripts need it

        model = PROVIDER_MODELS.get(provider, "")
    conn = psycopg.connect(url)
    # session-level (is_local=false) and committed, so it survives every
    # later commit/rollback on this connection
    conn.execute("select set_config('smetka.actor_id', %s, false)", (SYSTEM_USER_IDS[actor],))
    conn.execute("select set_config('smetka.actor_provider', %s, false)", (provider or "",))
    conn.execute("select set_config('smetka.actor_model', %s, false)", (model,))
    # the run id stamped on rows this connection creates (triggers on
    # silver_products, gold_products and links; raw_products' insert):
    # only a run that exists, or every insert would fail its foreign key
    for kind in RUN_KINDS:
        rid = run_id(kind)
        if rid and not conn.execute(f"select 1 from {kind}_runs where id = %s", (rid,)).fetchone():
            rid = None
        conn.execute(f"select set_config('smetka.{kind}_run_id', %s, false)", (rid or "",))
    conn.commit()
    return conn
