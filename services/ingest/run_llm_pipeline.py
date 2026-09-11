#!/usr/bin/env python3
"""The daily "double-check everything" job — every LLM-quota-gated pass
this pipeline has, chained in one command, run on its own cron cadence
SEPARATE from run_daily.py (see that file's own docstring for why: this
one costs real API quota and takes real wall-clock time, run_daily.py is
cheap/unconditional).

Deliberately NOT part of run_daily.py itself — same reasoning root
CLAUDE.md and this file's sibling scripts already document per-script
(llm_match.py's module docstring, categorize.py's, the audit scripts'):
matching/categorization/auditing don't need to happen every single time
new data lands, just periodically, and a bad/slow LLM request shouldn't
block the cheap, always-safe archive->parse->backfill path.

Each step is wrapped in try/except so one step's failure (a quota wall,
a transient provider error) can't take down the steps after it — every
step here is independently idempotent and resumable already (see each
script's own module docstring), so "skip and move on" loses nothing that
a later run won't pick back up. Order matters somewhat: product matching
before category work (so apply_known_categories has fresh matches to
inherit through), category work before the consistency audits (so they
review the fullest state available).

With a live, daily-changing catalog there's no real "done forever" state
here — new raw strings/products appear continuously, so this is meant to
run indefinitely on a recurring cadence, each run picking up wherever
quota/time cut the previous one off, not a one-time backlog-clearer.

Run:
    uv run run_llm_pipeline.py
"""

from datetime import UTC, datetime

import audit_brand_consistency
import audit_en_names
import audit_price_outliers
import categorize
import db
import llm_match

PRODUCT_MATCH_PROVIDER = "openrouter"
CATEGORY_PROVIDER = "openrouter"
# a DIFFERENT model reviews translations than the one that generated them
# (llm_match.py's own default is minimax via openrouter) — see
# audit_en_names.py's module docstring for why self-review isn't reliable
EN_AUDIT_PROVIDER = "gemini"
EN_AUDIT_FALLBACK = "openrouter"


def _step(name: str, fn, *args, **kwargs) -> None:
    print(f"\n=== {name} ({datetime.now(UTC).isoformat()}) ===")
    try:
        fn(*args, **kwargs)
    except Exception as e:
        print(f"  {name} FAILED, moving to next step: {e}")


if __name__ == "__main__":
    _step("llm_match.py sync", llm_match.run, None, False, PRODUCT_MATCH_PROVIDER)
    _step("llm_match.py consolidate", llm_match.consolidate, None, False)
    _step("llm_match.py backfill-en", llm_match.backfill_en, PRODUCT_MATCH_PROVIDER, None, False)

    _step("categorize.py sync", categorize.run, CATEGORY_PROVIDER, None, False)
    _step("categorize.py assign-parents", categorize.assign_category_parents, CATEGORY_PROVIDER, False)
    _step("categorize.py force-seed", categorize.force_consolidate_to_seed, CATEGORY_PROVIDER, False)
    _step("categorize.py consolidate-sub", categorize.consolidate_subcategories, CATEGORY_PROVIDER, False)

    with db.connect() as conn:
        n = categorize.apply_known_categories(conn)
        print(f"\napply_known_categories: {n} product(s) backfilled")

    # AFTER apply_known_categories(), not before — cross_chain_merge()'s
    # blocking key requires products.categoryId, so it can only see
    # products that step just populated
    _step("llm_match.py cross-chain-merge", llm_match.cross_chain_merge, PRODUCT_MATCH_PROVIDER, None, False)

    _step("audit_price_outliers.py", audit_price_outliers.run, True)
    _step("audit_brand_consistency.py", audit_brand_consistency.run, PRODUCT_MATCH_PROVIDER, None, False)
    _step(
        "audit_en_names.py",
        audit_en_names.run,
        EN_AUDIT_PROVIDER,
        None,
        False,
        EN_AUDIT_FALLBACK,
    )

    print(f"\n=== run_llm_pipeline.py done ({datetime.now(UTC).isoformat()}) ===")
