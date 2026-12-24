#!/usr/bin/env python3
"""
The daily new-products step, run by run_daily.py right after parse.py
(added 2026-10-10, for when price imports restart).

parse.py links each price row to its silver product by (chain, raw_string).
A listing seen for the first time has no silver row, so its prices stay
unlinked and gold never sees it. This step:

  1. finds the day's listings without silver: seen that day or up to
     SEEN_DAYS before it (a slow chain's list can land after the night's
     run), first seen in the last WINDOW_DAYS days, at chains that already have silver
     (chains without silver are set up by hand with the `silver-for-chain`
     skill, not here). The window gives a listing that missed its first
     day (quota, a failed chunk, dm's second reading) more tries, and keeps
     an old backlog (a gap re-ingest, an outage) from spending each
     morning's quota: that one is cleared by a run of its own;
  2. builds silver for just those, newest first across all chains, so
     the day's quota reaches new products before older ones
     (build_silver_products --since, which also links their price rows);
  3. writes English names for the newest in-scope rows that have none,
     TRANSLATE_LIMIT a run, today's first (translate_silver_names.py,
     Gemini with a Groq second opinion), so a backlog from runs that hit
     the quota or rows built elsewhere catches up over the days;
  4. writes data/logs/new_products_<date>.md: what came in per chain, and
     what needs a person (no brand, no category, an English name to review,
     listings still without silver).

The gold job (run_gold_daily.sh) starts when run_daily.py ends and matches
the new silver rows
into gold. A renamed listing arrives as a new one; gold sync attaches it to
the existing product. A listing that disappears is never deleted (KAM lists
only what's in stock). Volume is small (tens a day), so free providers do.

    uv run new_listings.py              # today
    uv run new_listings.py 2026-10-12   # one day
    uv run new_listings.py 2026-09-01 2026-10-12   # a whole range in one pass
    uv run new_listings.py --dry-run    # only list the listings without silver
"""

import os
import subprocess
import sys
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

# gemini-3.5-flash-lite: its own free quota, apart from the 3.1 model the
# daily gold job spends (OpenRouter's free nemotron-3-super was withdrawn
# 2026-11; its successor took ~1 min a row)
GEMINI_MODEL = "gemini-3.5-flash-lite"
os.environ.setdefault("LLM_MATCH_GEMINI_MODEL", GEMINI_MODEL)

import build_silver_products  # noqa: E402 — reads the model at import
from llm_match import DailyQuotaExhausted  # noqa: E402
import db  # noqa: E402
import dm_snap  # noqa: E402
import run_log  # noqa: E402
from price_store import SOLD_AT_COMPARED_STORE  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
LOG_DIR = ROOT / "data" / "logs"
SILVER_PROVIDER = "gemini"
# every new product gets English, in scope or not (user, 2026-10-12)
# The newest rows without English, a few batches per run (2026-11-07: with
# --created-since <this run> only, rows built anywhere else, or by a run
# whose translation hit the quota, never got English: 7,039 of 7,279
# in-scope rows built 11-03..11-07). In scope only: out-of-scope rows stop at silver.
TRANSLATE_LIMIT = 100
TRANSLATE_ARGS = ["--order", "newest", "--limit", str(TRANSLATE_LIMIT), "--provider", "gemini", "--model", GEMINI_MODEL,
                  "--second-provider", "groq", "--second-model", "qwen/qwen3.8-27b", "--second-below", "1.01", "--apply"]


def new_listings(conn, day: date, until: date | None = None) -> list[tuple[str, str]]:
    """[(chain_slug, raw_string)] seen on `day` (or any day from `day` to
    `until`) or in the SEEN_DAYS before it, first seen WINDOW_DAYS before `day` or later, with no silver
    row yet, at chains that have silver; listings only ever at excluded
    stores (Vero's Џамбо) are left out."""
    return conn.execute(
        """select c.slug, r.raw_string
           from raw_products r
           join chains c on c.id = r.chain_id
           where r.last_seen between %s and %s and r.first_seen >= %s and r.silver_product_id is null
             and exists (select 1 from silver_products sp where sp.chain_id = r.chain_id)
             and not exists (select 1 from silver_products sp where sp.chain_id = r.chain_id and sp.raw_string = r.raw_string)
             and """ + SOLD_AT_COMPARED_STORE + """
           order by 1, 2""",
        (seen_since(day), until or day, window_start(day)),
    ).fetchall()


def link_day(conn, day: date, until: date | None = None) -> int:
    """Link the day's listings to silver rows that exist now (the silver
    build links what it inserts; this catches anything it skipped)."""
    n = conn.execute(
        """update raw_products r set silver_product_id = sp.id
           from silver_products sp
           where sp.chain_id = r.chain_id and sp.raw_string = r.raw_string
             and r.last_seen between %s and %s and r.silver_product_id is null""",
        (seen_since(day), until or day),
    ).rowcount
    conn.commit()
    return n


def report(conn, day: date, started: datetime, waiting: list[tuple[str, str]], until: date | None = None, tag: str | None = None) -> Path:
    rows = conn.execute(
        """select c.slug, sp.raw_string, sp.canonical_name, coalesce(b.canonical_name, ''), sp.brand_status::text,
                  coalesce(cat.name, ''), coalesce(sp.canonical_name_en, ''), coalesce(sp.canonical_name_en_review, '')
           from silver_products sp join chains c on c.id = sp.chain_id
           left join brands b on b.id = sp.brand_id left join categories cat on cat.id = sp.category_id
           where sp.created_at >= %s order by 1, 2""",
        (started,),
    ).fetchall()
    per_chain = Counter(r[0] for r in rows)
    span = f"{day} to {until}" if until and until != day else f"{day}"
    lines = [f"# New products {span}", "",
             f"{len(rows)} new silver product(s): " + (", ".join(f"{c} {n}" for c, n in per_chain.most_common()) or "none"), ""]
    attention = [r for r in rows if r[4] == "undetermined" or not r[5] or r[7]]
    if waiting:
        lines += [f"## Still without silver: {len(waiting)}", "",
                  "The silver build failed or skipped these; their prices stay unlinked.", ""]
        lines += [f"- {c}: `{raw}`" for c, raw in waiting[:50]] + [""]
    if attention:
        lines += [f"## Needs a look: {len(attention)}", ""]
        for c, raw, name, brand, bstatus, cat, en, review in attention:
            why = [w for w, bad in (("no brand decided", bstatus == "undetermined"), ("no category", not cat),
                                    (f"English: {review}", bool(review))) if bad]
            lines.append(f"- {c}: `{raw}` → {name} ({'; '.join(why)})")
        lines.append("")
    lines += ["## All new", "", "| chain | listing | name | brand | category | English |", "|---|---|---|---|---|---|"]
    lines += [f"| {c} | {raw} | {name} | {brand} | {cat} | {en} |" for c, raw, name, brand, _s, cat, en, _r in rows]
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    stem = f"new_products_{day:%Y%m%d}_{until:%Y%m%d}" if until and until != day else f"new_products_{day:%Y%m%d}"
    out = LOG_DIR / (f"{stem}_{tag}.md" if tag else f"{stem}.md")  # one report per chain when run per chain
    out.write_text("\n".join(lines) + "\n")
    return out


MIN_DAYS = {"dm_mk": 2}
# how long a listing stays in the daily step: older ones without silver are
# backlog (2026-11-06: 3,388 of Vero's 3,480 were from 09-28..11-02 and
# spent the morning's quota before the day's new products)
WINDOW_DAYS = 7
# how far back a listing may have been seen last. Tinex's list takes ~12 h
# and mostly lands after the 00:30 run for its day; by the next night those
# listings were "yesterday's" and never got silver (4,411 of 2026-12-02,
# when it went from 7 stores to 37, and every one of 12-21..12-23)
SEEN_DAYS = 3


def seen_since(day: date) -> date:
    return day - timedelta(days=SEEN_DAYS)


def window_start(day: date) -> date:
    return day - timedelta(days=WINDOW_DAYS)


def _only(found: list[tuple[str, str]], chains: list[str] | None) -> list[tuple[str, str]]:
    return [f for f in found if f[0] in chains] if chains else found


def run(day: date, dry_run: bool = False, until: date | None = None, chains: list[str] | None = None) -> None:
    """One day, or every day from `day` to `until` in one pass (a re-ingest
    of a gap: day by day, each day would count the same listings as new).
    `chains` limits it to those chains (chain_pipeline.py, right after a
    chain is parsed)."""
    started = datetime.now(timezone.utc)
    with db.connect() as conn:
        found = _only(new_listings(conn, day, until), chains)
    if not dry_run and any(c == "dm_mk" for c, _ in found):
        # dm's OCR misreads known products as new listings: link those to
        # their silver row first, without a model call (dm_snap.py)
        snapped = dm_snap.run(window_start(day), apply=True)
        print(f"  dm: {len(snapped)} reading(s) linked to known silver rows")
        with db.connect() as conn:
            found = _only(new_listings(conn, day, until), chains)
    per_chain = Counter(c for c, _ in found)
    span = f"{day}..{until}" if until and until != day else f"{day}"
    print(f"{span}: {len(found)} listing(s) without silver " + str(dict(per_chain)))
    if dry_run or not found:
        return
    silver_run = run_log.silver_start(day, until, len(found))
    status, chains_left, errors = "ok", [], []

    # one pass over every chain, newest first; chains with a min_days rule
    # (dm's OCR misreads names differently from day to day: wait until a
    # reading comes back on a second day) get their own pass after it
    plain = sorted(c for c in per_chain if c not in MIN_DAYS)
    passes = ([(plain, None)] if plain else []) + [([c], MIN_DAYS[c]) for c in sorted(per_chain) if c in MIN_DAYS]
    for n, (chains, min_days) in enumerate(passes):
        try:
            build_silver_products.run(chains, SILVER_PROVIDER, since=seen_since(day), min_days=min_days,
                                      first_seen_since=window_start(day))
        except DailyQuotaExhausted:
            # the next pass would fail the same way; the price import that
            # called this must not wait on LLM quota (a 2026-11-06 poll spent
            # 2h40m backing off on every chunk and held up run_daily.py).
            # Listings still on sale come back tomorrow (no silver yet)
            left = [c for cs, _ in passes[n:] for c in cs]
            print(f"  silver stopped: daily LLM quota exhausted; left for later: {', '.join(left)}")
            status, chains_left = "quota", left
            break
        except Exception as e:  # noqa: BLE001 — one pass failing must not stop the rest
            print(f"  silver build FAILED for {', '.join(chains)}: {e}")
            status = "failed"
            errors.append(f"{', '.join(chains)}: {e}"[:500])

    with db.connect() as conn:
        linked = link_day(conn, day, until)
        print(f"  linked {linked} more price row(s)")
    # English names for just the rows built above (the out-of-scope backlog
    # has its own translation run)
    subprocess.run([sys.executable, "translate_silver_names.py", *TRANSLATE_ARGS],
                   cwd=Path(__file__).resolve().parent, check=False)
    with db.connect() as conn:
        waiting = _only(new_listings(conn, day, until), chains)
        out = report(conn, day, started, waiting, until, tag="-".join(chains) if chains else None)
    print(f"  report: {out}")
    created = run_log.silver_created(silver_run) or 0
    run_log.silver_finish(silver_run, status, created=created, linked=linked, still_without=len(waiting),
                          chains_left=chains_left, errors=errors, report_file=os.path.relpath(out, ROOT))


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    parse_day = lambda s: datetime.strptime(s, "%Y-%m-%d").date()
    run(parse_day(args[0]) if args else date.today(), dry_run="--dry-run" in sys.argv,
        until=parse_day(args[1]) if len(args) > 1 else None)
