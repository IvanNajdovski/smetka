#!/usr/bin/env python3
"""
The daily new-products step, run by run_daily.py right after parse.py
(added 2026-10-10, for when price imports restart).

parse.py links each price row to its silver product by (chain, raw_string).
A listing seen for the first time has no silver row, so its prices stay
unlinked and gold never sees it. This step:

  1. finds the day's new listings: price rows with no silver link, at
     chains that already have silver (chains without silver are set up
     by hand with the `silver-for-chain` skill, not here);
  2. builds silver for just those (build_silver_products --since the day,
     which also links their price rows);
  3. writes their English names (translate_silver_names.py: Nemotron, Groq
     second opinion);
  4. writes data/logs/new_products_<date>.md: what came in per chain, and
     what needs a person (no brand, no category, an English name to review,
     listings still without silver).

Tomorrow's 09:07 gold job (run_gold_daily.sh) matches the new silver rows
into gold. A renamed listing arrives as a new one; gold sync attaches it to
the existing product. A listing that disappears is never deleted (KAM lists
only what's in stock). Volume is small (tens a day), so free providers do.

    uv run new_listings.py              # today
    uv run new_listings.py 2026-10-12   # one day
    uv run new_listings.py 2026-09-01 2026-10-12   # a whole range in one pass
    uv run new_listings.py --dry-run    # only list the new listings
"""

import os
import subprocess
import sys
from collections import Counter
from datetime import date, datetime, timezone
from pathlib import Path

# gemini-3.5-flash-lite: its own free quota, apart from the 3.1 model the
# 09:07 gold job spends (OpenRouter's free nemotron-3-super was withdrawn
# 2026-11; its successor took ~1 min a row)
GEMINI_MODEL = "gemini-3.5-flash-lite"
os.environ.setdefault("LLM_MATCH_GEMINI_MODEL", GEMINI_MODEL)

import build_silver_products  # noqa: E402 — reads the model at import
from llm_match import DailyQuotaExhausted  # noqa: E402
import db  # noqa: E402
from price_store import SOLD_AT_COMPARED_STORE  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
LOG_DIR = ROOT / "data" / "logs"
SILVER_PROVIDER = "gemini"
# every new product gets English, in scope or not (user, 2026-10-12)
TRANSLATE_ARGS = ["--include-out-of-scope", "--provider", "gemini", "--model", GEMINI_MODEL,
                  "--second-provider", "groq", "--second-model", "qwen/qwen3.8-27b", "--second-below", "1.01", "--apply"]


def new_listings(conn, day: date, until: date | None = None) -> list[tuple[str, str]]:
    """[(chain_slug, raw_string)] seen on `day` (or any day from `day` to
    `until`) with no silver row yet, at chains that have silver; listings
    only ever at excluded stores (Vero's Џамбо) are left out."""
    return conn.execute(
        """select c.slug, r.raw_string
           from raw_products r
           join chains c on c.id = r.chain_id
           where r.last_seen between %s and %s and r.silver_product_id is null
             and exists (select 1 from silver_products sp where sp.chain_id = r.chain_id)
             and not exists (select 1 from silver_products sp where sp.chain_id = r.chain_id and sp.raw_string = r.raw_string)
             and """ + SOLD_AT_COMPARED_STORE + """
           order by 1, 2""",
        (day, until or day),
    ).fetchall()


def link_day(conn, day: date, until: date | None = None) -> int:
    """Link the day's listings to silver rows that exist now (the silver
    build links what it inserts; this catches anything it skipped)."""
    n = conn.execute(
        """update raw_products r set silver_product_id = sp.id
           from silver_products sp
           where sp.chain_id = r.chain_id and sp.raw_string = r.raw_string
             and r.last_seen between %s and %s and r.silver_product_id is null""",
        (day, until or day),
    ).rowcount
    conn.commit()
    return n


def report(conn, day: date, started: datetime, waiting: list[tuple[str, str]], until: date | None = None) -> Path:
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
    out = LOG_DIR / (f"new_products_{day:%Y%m%d}_{until:%Y%m%d}.md" if until and until != day else f"new_products_{day:%Y%m%d}.md")
    out.write_text("\n".join(lines) + "\n")
    return out


MIN_DAYS = {"dm_mk": 2}


def run(day: date, dry_run: bool = False, until: date | None = None) -> None:
    """One day, or every day from `day` to `until` in one pass (a re-ingest
    of a gap: day by day, each day would count the same listings as new)."""
    started = datetime.now(timezone.utc)
    with db.connect() as conn:
        found = new_listings(conn, day, until)
    per_chain = Counter(c for c, _ in found)
    span = f"{day}..{until}" if until and until != day else f"{day}"
    print(f"{span}: {len(found)} new listing(s) " + str(dict(per_chain)))
    if dry_run or not found:
        return

    for chain in sorted(per_chain):
        try:
            # dm's OCR misreads names differently from day to day: wait until
            # a reading comes back on a second day (dm silver was built the same way)
            build_silver_products.run([chain], SILVER_PROVIDER, since=day, min_days=MIN_DAYS.get(chain))
        except DailyQuotaExhausted:
            # the other chains would fail the same way; the price import that
            # called this must not wait on LLM quota (a 2026-11-06 poll spent
            # 2h40m backing off on every chunk and held up run_daily.py).
            # Listings still on sale come back as new tomorrow (no silver yet)
            print(f"  silver stopped at {chain}: daily LLM quota exhausted; "
                  f"left for later: {', '.join(c for c in sorted(per_chain) if c >= chain)}")
            break
        except Exception as e:  # noqa: BLE001 — one chain failing must not stop the rest
            print(f"  silver build FAILED for {chain}: {e}")

    with db.connect() as conn:
        print(f"  linked {link_day(conn, day, until)} more price row(s)")
    # English names for just the rows built above (the out-of-scope backlog
    # has its own translation run)
    subprocess.run([sys.executable, "translate_silver_names.py", *TRANSLATE_ARGS, "--created-since", started.isoformat()],
                   cwd=Path(__file__).resolve().parent, check=False)
    with db.connect() as conn:
        out = report(conn, day, started, new_listings(conn, day, until), until)
    print(f"  report: {out}")


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    parse_day = lambda s: datetime.strptime(s, "%Y-%m-%d").date()
    run(parse_day(args[0]) if args else date.today(), dry_run="--dry-run" in sys.argv,
        until=parse_day(args[1]) if len(args) > 1 else None)
