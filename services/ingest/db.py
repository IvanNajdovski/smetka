"""Shared Postgres connection helper for seed_stores.py and parse.py.

services/ingest writes directly to Postgres — it never goes through
services/api (see services/api/CLAUDE.md and services/ingest/CLAUDE.md).
Same fail-loudly-on-missing-config approach as services/api's
DrizzleProvider: no fallback connection string.
"""

import os

import psycopg
from dotenv import load_dotenv

load_dotenv()


def connect() -> psycopg.Connection:
    url = os.environ.get("DATABASE_URL")
    if not url:
        raise SystemExit(
            "DATABASE_URL is not set — copy .env.example to .env and fill it in"
        )
    return psycopg.connect(url)
