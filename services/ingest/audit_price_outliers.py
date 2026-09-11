#!/usr/bin/env python3
"""Finds product_aliases that are almost certainly wrong merges, not just
uncertain ones.

Real bug found live 2026-08-30 while building a cross-chain price
comparison: a MKD ~90-239 makeup-brush-set got clustered together with a
~1500 MKD Pierre Cardin body-care gift set — both at confidence 0.95, the
highest tier `llm_match.py` produces. `reresolve.py`'s existing safety net
(`flagged_aliases`, default threshold 0.9) exists specifically to catch
*uncertain* matches (the 0.4 straggler-fallback and 0.6 ambiguous
confidences) — it never looks at 0.95 aliases, so a confident-but-wrong
merge like this one silently bypasses it entirely.

**The check**: a real, correctly-merged product should sell for roughly the
same price at every chain that carries it (MK retail margins don't vary
7x for the same physical product — verified this session via the honest,
non-outlier comparisons in the same query this script's logic is lifted
from). So for every product with aliases in 2+ chains, compare each
chain's average price against the group: an alias whose own chain-price is
far from where most of the other chains land is either a wrong merge, or
(more rarely) a real chain-specific pricing anomaly — either way it's
worth a fresh look, not blind trust at 0.95.

**What this does, not does**: it only *flags* — downgrades the suspect
alias's confidence below `reresolve.py`'s threshold so the next
`llm_match.py reresolve` pass re-examines it with fresh clustering context
(including a chance to *not* repeat the same mistake). It never guesses
which side of a mismatch is "right" and never deletes/reassigns anything
itself — that judgment call belongs to the re-clustering pass, not a
price-heuristic.

Run:
    uv run audit_price_outliers.py                 # print only, no writes
    uv run audit_price_outliers.py --apply          # downgrade confidence
"""

import argparse
from decimal import Decimal

import db

# Products with only 2 chains: no majority to compare against, so a bad
# ratio here means "these two disagree a lot" — flag both, since there's no
# principled way to tell which one (if either) is the real mismatch.
PAIR_RATIO_THRESHOLD = Decimal("2.5")

# Products with 3+ chains: compare each chain's price against the group
# median (robust to one outlier skewing an average) — a tighter bound than
# the pair case since a real majority to compare against exists.
MEDIAN_RATIO_THRESHOLD = Decimal("1.8")

# below reresolve.py's default --threshold (0.9), same tier as the existing
# "ambiguous" confidence (0.6) — distinguishable from the 0.4
# straggler-fallback and 0.9/0.95 auto-merge tiers in a future audit query
FLAGGED_CONFIDENCE = Decimal("0.6")


def _median(values: list[Decimal]) -> Decimal:
    s = sorted(values)
    n = len(s)
    mid = n // 2
    return s[mid] if n % 2 else (s[mid - 1] + s[mid]) / 2


def find_outliers(conn) -> list[tuple[str, str, str, Decimal, Decimal]]:
    """Returns [(chain_id, raw_string, product_name, chain_price, reference_price), ...]
    for every alias flagged as a likely wrong merge."""
    rows = conn.execute(
        """
        select pa.chain_id, pa.raw_string, pa.product_id, p.canonical_name,
               round(avg(po.price), 2) as chain_price
        from product_aliases pa
        join products p on p.id = pa.product_id
        join price_observations po
            on po.raw_string = pa.raw_string and po.product_id = pa.product_id
        group by pa.chain_id, pa.raw_string, pa.product_id, p.canonical_name
        """
    ).fetchall()

    by_product: dict[str, list[tuple]] = {}
    for chain_id, raw_string, product_id, name, price in rows:
        by_product.setdefault(product_id, []).append((chain_id, raw_string, name, price))

    outliers = []
    for product_id, members in by_product.items():
        if len(members) < 2:
            continue
        prices = [m[3] for m in members]
        if len(members) == 2:
            lo, hi = min(prices), max(prices)
            # a real $0.00-priced observation crashed this live 2026-08-31
            # (DivisionByZero) — a zero price is a data artifact (a free
            # promo item, or a parse gap) either way, not a ratio to
            # compute; flag it unconditionally rather than divide by it
            if lo == 0 or hi / lo > PAIR_RATIO_THRESHOLD:
                for chain_id, raw_string, name, price in members:
                    outliers.append((chain_id, raw_string, name, price, _median(prices)))
        else:
            med = _median(prices)
            for chain_id, raw_string, name, price in members:
                ratio = max(price, med) / min(price, med) if min(price, med) > 0 else Decimal(0)
                if ratio > MEDIAN_RATIO_THRESHOLD:
                    outliers.append((chain_id, raw_string, name, price, med))
    return outliers


def flag(conn, outliers: list[tuple]) -> int:
    n = 0
    for chain_id, raw_string, _name, _price, _ref in outliers:
        conn.execute(
            "update product_aliases set confidence = %s "
            "where chain_id = %s and raw_string = %s and confidence > %s",
            (FLAGGED_CONFIDENCE, chain_id, raw_string, FLAGGED_CONFIDENCE),
        )
        n += 1
    return n


def _ratio(a: Decimal, b: Decimal) -> Decimal:
    """A $0.00 observation (a real one crashed this live 2026-08-31, same
    root cause as find_outliers()'s pair-case fix above) isn't a ratio to
    compute — treat it as maximally severe instead of dividing by it, so it
    sorts to the top rather than crashing."""
    lo, hi = min(a, b), max(a, b)
    if lo == 0:
        return Decimal("999")
    return hi / lo


def run(apply: bool) -> None:
    with db.connect() as conn:
        outliers = find_outliers(conn)
        print(f"{len(outliers)} alias(es) flagged as likely wrong merges")
        for chain_id, raw_string, name, price, ref in sorted(
            outliers, key=lambda o: -_ratio(o[3], o[4])
        ):
            ratio = _ratio(price, ref)
            print(f"  [{ratio:.1f}x] {price} vs ~{ref} median | {raw_string!r} -> {name!r}")

        if apply and outliers:
            n = flag(conn, outliers)
            conn.commit()
            print(f"\nDowngraded confidence on {n} alias(es) to {FLAGGED_CONFIDENCE} "
                  f"(below reresolve's default 0.9 threshold — will be re-examined "
                  f"on the next `llm_match.py reresolve` run)")
        elif outliers:
            print("\nDry run — no writes. Pass --apply to flag these for reresolve.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true", help="downgrade confidence (default: print only)")
    args = parser.parse_args()
    run(args.apply)
