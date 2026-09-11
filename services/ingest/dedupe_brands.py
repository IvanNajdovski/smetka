#!/usr/bin/env python3
"""
One-off cleanup for pre-existing conflicting brand entities in `brands`/
`brand_aliases` — inherited from the OLD build_catalog.py pipeline (built
earlier in the 2026-09-04 session, since assessed as "not reliable and
not good enough" and superseded by silver_products/build_silver_products.py).

Real bug found live 2026-09-05: build_silver_products.py's case-insensitive
brand lookup (known_brand_id()) surfaced that brand_aliases already had
MULTIPLE rows for the same text (different casing) pointing at DIFFERENT
brand ids — e.g. "ДОВЕ" -> the wrong brand "Eco York" (created
2026-09-03), "Дове" -> the correct "Dove" (created 2026-09-04). A scan
found 81 such (case-insensitive-collision) groups, confirming this is
systemic old-pipeline data debt, not a one-off fluke. known_brand_id()
itself was fixed separately (exact-match-first) to stop silently picking
an arbitrary side of a conflict going forward — this script cleans up
the EXISTING bad data so already-resolved silver_products rows (and any
brand lookups that still collide after the known_brand_id() fix) get
corrected too.

Scope: only the case-insensitive-collision groups (found via a `group by
lower(raw_text) having count(distinct brand_id) > 1` scan) — NOT a
general fuzzy-duplicate brand scan (different-spelling duplicates that
don't collide under lower() need a separate pass, and some pairs found
here are genuine sub-brand-vs-manufacturer judgment calls flagged
earlier this session as a harder, not-yet-solved problem — e.g. Podravka/
Eko Podravka). One LLM call decides, per group, whether the two brand
entities are the same real brand (and which canonical name is correct)
or genuinely different — never assumed mechanically.

Run:
    uv run dedupe_brands.py --dry-run   # print the merge plan, no writes
    uv run dedupe_brands.py             # apply it
"""

import argparse
import json

import db
from llm_match import _PROVIDERS

_SYSTEM_PROMPT = """\
You are cleaning up duplicate brand entities in a Macedonian retail
product database. For each GROUP below, you're given two brand entities
that share a case-insensitive-identical alias text (meaning some raw
product listing text normalizes to the same string for both) — a strong
signal they MIGHT be the same real brand, wrongly split into two
database rows, but not always: some pairs are genuinely different
things (e.g. a manufacturer vs. one specific sub-brand/product line it
makes, which should stay separate).

For each group, decide:
- "same_brand": true if these are clearly the same real brand (the
  split is a database bug — different casing/script/spelling of one
  brand), false if they are genuinely different brands or if one is a
  distinct sub-brand/product line that should NOT be merged into the
  other.
- If same_brand is true, "canonical_name": the correct, properly-cased
  real name for the merged brand (usually one of the two given names,
  but fix obvious garbling if needed).

Judge from the example raw alias strings shown for each brand — they are
real product listing text and are the actual evidence, more reliable
than the stored canonical_name alone.

Respond ONLY with JSON:
{"decisions": [
  {"group": "<group index>", "same_brand": true or false,
   "canonical_name": "..." or null}
]}
Every input group must appear exactly once.
"""


def find_conflict_groups(conn) -> list[dict]:
    with conn.cursor() as cur:
        cur.execute(
            """
            select lower(raw_text) as norm, array_agg(distinct brand_id) as brand_ids
            from brand_aliases
            group by lower(raw_text)
            having count(distinct brand_id) > 1
            order by norm
            """
        )
        groups = []
        for norm, brand_ids in cur.fetchall():
            entities = []
            for bid in brand_ids:
                cur.execute("select canonical_name from brands where id = %s", (bid,))
                row = cur.fetchone()
                canonical_name = row[0] if row else "(missing)"
                cur.execute(
                    "select raw_text from brand_aliases where brand_id = %s order by raw_text limit 6",
                    (bid,),
                )
                examples = [r[0] for r in cur.fetchall()]
                cur.execute("select count(*) from catalog_products where brand_id = %s", (bid,))
                catalog_count = cur.fetchone()[0]
                cur.execute("select count(*) from silver_products where brand_id = %s", (bid,))
                silver_count = cur.fetchone()[0]
                entities.append(
                    {
                        "brand_id": str(bid),
                        "canonical_name": canonical_name,
                        "examples": examples,
                        "catalog_count": catalog_count,
                        "silver_count": silver_count,
                    }
                )
            groups.append({"norm": norm, "entities": entities})
        return groups


def build_prompt(groups: list[dict]) -> str:
    lines = []
    for i, g in enumerate(groups):
        lines.append(f"GROUP {i}:")
        for j, e in enumerate(g["entities"]):
            lines.append(
                f'  brand {chr(65 + j)}: canonical_name={e["canonical_name"]!r} '
                f'examples={e["examples"]!r}'
            )
        lines.append("")
    return "\n".join(lines)


def parse_response(text: str) -> dict[int, tuple[bool, str | None]]:
    text = text.strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[1].rsplit("```", 1)[0]
    payload = json.loads(text)
    out = {}
    for entry in payload["decisions"]:
        out[int(entry["group"])] = (bool(entry["same_brand"]), entry.get("canonical_name"))
    return out


def merge_brand(conn, winner_id: str, loser_id: str, canonical_name: str | None) -> None:
    with conn.cursor() as cur:
        cur.execute("update catalog_products set brand_id = %s where brand_id = %s", (winner_id, loser_id))
        cur.execute("update silver_products set brand_id = %s where brand_id = %s", (winner_id, loser_id))
        # repoint the loser's aliases too, then drop conflicts with an
        # alias text the winner already has (raw_text is globally unique)
        cur.execute(
            """
            update brand_aliases set brand_id = %s
            where brand_id = %s
              and raw_text not in (select raw_text from brand_aliases where brand_id = %s)
            """,
            (winner_id, loser_id, winner_id),
        )
        cur.execute("delete from brand_aliases where brand_id = %s", (loser_id,))
        # delete the loser's brand row BEFORE renaming the winner — real
        # bug found live 2026-09-05: renaming the winner to a name the
        # (still-existing) loser row already held hit brands'
        # canonical_name unique constraint, since the loser wasn't gone
        # yet at that point.
        cur.execute("delete from brands where id = %s", (loser_id,))
        if canonical_name:
            cur.execute("update brands set canonical_name = %s where id = %s", (canonical_name, winner_id))


def run(provider: str, dry_run: bool) -> None:
    caller = _PROVIDERS[provider]
    with db.connect() as conn:
        groups = find_conflict_groups(conn)
        print(f"{len(groups)} conflicting group(s) found")
        if not groups:
            return
        prompt = build_prompt(groups)
        if dry_run:
            print(prompt)
            return
        print(f"asking {provider} for merge decisions...")
        decisions = parse_response(caller(prompt, _SYSTEM_PROMPT))

        merged = kept_separate = 0
        for i, g in enumerate(groups):
            if i not in decisions:
                print(f"  GROUP {i} ({g['norm']!r}): no decision returned, skipping")
                continue
            same_brand, canonical_name = decisions[i]
            entities = g["entities"]
            if len(entities) != 2:
                print(f"  GROUP {i} ({g['norm']!r}): {len(entities)} entities (not 2), skipping — needs manual review")
                continue
            if not same_brand:
                kept_separate += 1
                continue
            # winner = whichever entity has more real usage (silver_products
            # first, since that's the live pipeline; catalog_products as
            # tie-break) — not just "first in the list", so the surviving
            # row is the one actually referenced by data.
            a, b = entities
            a_weight = (a["silver_count"], a["catalog_count"])
            b_weight = (b["silver_count"], b["catalog_count"])
            winner, loser = (a, b) if a_weight >= b_weight else (b, a)
            print(
                f"  GROUP {i} ({g['norm']!r}): merging {loser['canonical_name']!r} -> "
                f"{winner['canonical_name']!r}"
                + (f" (renamed to {canonical_name!r})" if canonical_name else "")
            )
            try:
                merge_brand(conn, winner["brand_id"], loser["brand_id"], canonical_name)
                conn.commit()
                merged += 1
            except Exception as e:  # noqa: BLE001
                # one bad merge (e.g. a name collision) shouldn't take
                # down the whole cleanup pass — skip it, safe to retry
                # later since nothing for this group committed.
                conn.rollback()
                print(f"    FAILED, skipping this group: {e}")

        print(f"done — {merged} group(s) merged, {kept_separate} kept separate (genuinely different brands)")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--provider", choices=sorted(_PROVIDERS), default="openrouter")
    parser.add_argument("--dry-run", action="store_true", help="print the prompt, no API call or writes")
    args = parser.parse_args()
    run(args.provider, args.dry_run)
