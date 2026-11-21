"""Apply a reviewer's decisions file (another Claude account reviews a dump
and pushes `decisions/<date>-<topic>.jsonl` to the `review-decisions`
branch; the format is in data/db-share/REVIEW-NOTES-*.md, also the
`db-2026-11-14` release asset).

One JSON object per line: {"kind": "gold"|"silver"|"brand", "id", "action",
...}. What happens to each action:

- confirm / wrong / unsure   (gold, silver) a quality_reviews row from the
  system user reviewer-claude, with the decision's `model`. Never replaces a
  person's verdict (model null). A confirmed silver row becomes
  check_status 'checked'. wrong and unsure are listed for the owner.
- change                      one whitelisted field, only while it still holds
  `old` (else "stale": the row changed since the dump). A brand rename keeps
  the old name as an alias.
- remove_image / remove_barcode   on a gold product, when still there.
- unlink, propose_merge, delete, add_image   never applied: listed for the
  owner, who settles them with the usual tools (re-sync, apply_gold_merge,
  images checked by eye).

    uv run python apply_review_decisions.py FILE...           # dry run
    uv run python apply_review_decisions.py FILE... --apply
"""

from __future__ import annotations

import argparse
import json
import os
import pathlib
import sys
from decimal import Decimal

os.environ.setdefault("SMETKA_ACTOR", "reviewer-claude")  # stamps silver updated_by

import db  # noqa: E402
from gold_images import remove_gold_image  # noqa: E402

TABLES = {"gold": "gold_products", "silver": "silver_products", "brand": "brands"}
FIELDS = {
    "gold": {"canonical_name", "canonical_name_en", "category_id", "brand_id", "size_value", "size_unit",
             "package_size"},
    "silver": {"canonical_name", "canonical_name_en", "category_id", "brand_id", "size_value", "size_unit",
               "package_size"},
    "brand": {"canonical_name", "canonical_name_en", "website_url", "manufacturer_id"},
}
VERDICTS = {"confirm": "ok", "wrong": "wrong", "unsure": "unsure"}
PROPOSALS = {"unlink", "propose_merge", "delete", "add_image"}


def same(a, b) -> bool:
    """Compare a DB value with a JSON one: 800 == 800.000, '' == None."""
    if a in (None, "") or b in (None, ""):
        return a in (None, "") and b in (None, "")
    if isinstance(a, (int, float, Decimal)) or isinstance(b, (int, float)):
        try:
            return Decimal(str(a)) == Decimal(str(b))
        except ArithmeticError:
            return False
    return str(a).strip() == str(b).strip()


def check(d: dict) -> str | None:
    """Why a decision is malformed (None = fine)."""
    kind, action = d.get("kind"), d.get("action")
    if kind not in TABLES or not d.get("id"):
        return "needs kind gold|silver|brand and id"
    if action in VERDICTS:
        return None if kind != "brand" else "brands take no verdict"
    if action == "change":
        if d.get("field") not in FIELDS[kind]:
            return f"field not allowed: {d.get('field')}"
        return None if "old" in d and "new" in d else "change needs old and new"
    if action in ("remove_image", "remove_barcode"):
        if kind != "gold":
            return f"{action} is for gold"
        return None if d.get("url" if action == "remove_image" else "barcode") else f"{action} needs its value"
    if action in PROPOSALS:
        return None
    return f"unknown action: {action}"


def apply_one(conn, d: dict, default_model: str) -> tuple[str, str]:
    """(outcome, detail); outcome is applied|already|stale|missing|proposal|invalid."""
    if (err := check(d)):
        return "invalid", err
    kind, rid, action = d["kind"], d["id"], d["action"]
    table = TABLES[kind]
    if conn.execute(f"select 1 from {table} where id::text = %s", (rid,)).fetchone() is None:
        return "missing", f"no {kind} {rid}"
    if action in PROPOSALS:
        return "proposal", d.get("why", "")
    if action in VERDICTS:
        verdict = VERDICTS[action]
        cur = conn.execute(
            """insert into quality_reviews (layer, product_id, verdict, note, reviewed_by, model)
               values (%s, %s, %s, %s, %s, %s)
               on conflict (layer, product_id) do update
                 set verdict = excluded.verdict, note = excluded.note, reviewed_by = excluded.reviewed_by,
                     model = excluded.model, reviewed_at = now()
                 where quality_reviews.model is not null
               returning id""",
            (kind, rid, verdict, (d.get("why") or "")[:400] or None, db.SYSTEM_USER_IDS["reviewer-claude"],
             d.get("model") or default_model))
        if cur.fetchone() is None:
            return "already", "a person's verdict is kept"
        if kind == "silver" and verdict == "ok":
            conn.execute("""update silver_products set check_status = 'checked', check_blockers = null,
                            checked_at = now() where id::text = %s""", (rid,))
        return ("applied" if verdict == "ok" else "proposal"), verdict + (f": {d['why']}" if d.get("why") else "")
    if action == "change":
        field = d["field"]
        current = conn.execute(f"select {field} from {table} where id::text = %s", (rid,)).fetchone()[0]
        if same(current, d["new"]):
            return "already", f"{field} = {current}"
        if not same(current, d["old"]):
            return "stale", f"{field} is {current!r} now, decision expected {d['old']!r}"
        conn.execute(f"update {table} set {field} = %s where id::text = %s", (d["new"], rid))
        if kind == "brand" and field in ("canonical_name", "canonical_name_en") and current:
            conn.execute("""insert into brand_aliases (brand_id, raw_text) values (%s, %s)
                            on conflict (raw_text) do nothing""", (rid, current))
        return "applied", f"{field}: {current!r} -> {d['new']!r}"
    if action == "remove_image":
        if conn.execute("select 1 from gold_product_images where gold_product_id::text = %s and url = %s",
                        (rid, d["url"])).fetchone() is None:
            return "already", "image not there"
        remove_gold_image(conn, rid, d["url"])
        return "applied", f"image removed: {d.get('why', '')}"
    n = conn.execute("delete from gold_product_barcodes where gold_product_id::text = %s and barcode = %s",
                     (rid, str(d["barcode"]))).rowcount
    return ("applied", f"barcode {d['barcode']} removed") if n else ("already", "barcode not there")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("files", nargs="+", type=pathlib.Path)
    ap.add_argument("--apply", action="store_true", help="write (default: dry run, rolled back)")
    ap.add_argument("--model", default="claude-opus-5-5", help="model when a decision names none")
    args = ap.parse_args()
    results = []
    with db.connect() as conn:
        # open the outer transaction first, so each row's conn.transaction() is a
        # savepoint inside it, not a transaction of its own that commits on a dry run
        conn.execute("select 1")
        for path in args.files:
            for n, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
                if not line.strip():
                    continue
                try:
                    d = json.loads(line)
                except json.JSONDecodeError as e:
                    results.append((path.name, n, {}, "invalid", f"bad JSON: {e}"))
                    continue
                try:
                    with conn.transaction():  # a savepoint: a failing row undoes only itself
                        outcome, detail = apply_one(conn, d, args.model)
                except Exception as e:  # noqa: BLE001 — report the row, keep going
                    outcome, detail = "invalid", f"{type(e).__name__}: {e}"
                results.append((path.name, n, d, outcome, detail))
        if args.apply:
            conn.commit()
        else:
            conn.rollback()

    counts: dict[str, int] = {}
    for *_, outcome, _ in results:
        counts[outcome] = counts.get(outcome, 0) + 1
    print(("applied" if args.apply else "dry run") + ": " + ", ".join(f"{k} {v}" for k, v in sorted(counts.items())))
    for name, n, d, outcome, detail in results:
        if outcome != "applied":
            print(f"  [{outcome}] {name}:{n} {d.get('kind', '')} {d.get('id', '')} {d.get('action', '')} — {detail}")
    if not args.apply:
        print("dry run: nothing written (--apply to write)")
    sys.exit(1 if counts.get("invalid") else 0)


if __name__ == "__main__":
    main()
