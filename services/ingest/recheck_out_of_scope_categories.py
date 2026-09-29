"""Re-checks every silver_products row the OLD flat classify put into an
out-of-scope (non-food) department, using the new department step
(categorize.classify_departments()). Built 2026-09-24 after the comparison
scope decision (see root CLAUDE.md's "Comparison scope" and
categorize.OUT_OF_SCOPE_MAIN_CATEGORIES): a sample showed the old classify
had filed real food into non-food departments — Jacobs coffee, wine, vodka,
beer, water and yogurt under "Ладник за шише" (bottle cooler), because
packaging words like STAKLO/ШИШЕ/ЧАША pulled them there — and with the scope
exclusion in place those rows would never reach the gold layer.

Per row, one department call (100 rows per request, no subcategory step):
- still an out-of-scope department -> category_id = that department (the
  convention for non-food: department only, stops at silver)
- an in-scope department -> category_id = NULL, so
  backfill_silver_categories.py gives it a real subcategory
- no confident answer / request failed -> left untouched

Resumable with no progress file: a row still pointing at a SUBCATEGORY
inside an out-of-scope department hasn't been rechecked yet; a rechecked
non-food row points at the department itself.

Run:
    uv run recheck_out_of_scope_categories.py --provider gemini --dry-run
    uv run recheck_out_of_scope_categories.py --provider gemini
"""

import argparse
from pathlib import Path

import db
from categorize import classify_departments, load_main_categories, out_of_scope_main_ids
from llm_match import _PROVIDERS, _chunks

CHUNK = 100
# progress for --department mode (see target_rows) — under the gitignored data/logs
DEPARTMENT_PROGRESS = Path(__file__).resolve().parents[2] / "data" / "logs" / "recheck_department_progress.txt"


def target_rows(conn, out_of_scope: set[str], limit: int | None, department: str | None = None) -> list[tuple[str, str, None]]:
    if department:
        # one-off mode (2026-09-25): re-check rows ALREADY confirmed as this
        # out-of-scope department, e.g. "Останато" after the stage-A prompt
        # gained its "Other is never a fallback for food" rule — a sample of
        # rows filed there earlier still held Regia pasta and a pet leash.
        # A re-confirmed row looks the same as before (the provenance trigger
        # ignores no-op updates), so progress is tracked in DEPARTMENT_PROGRESS
        # (checked row ids, one per line) — resumable across throttled passes.
        # Delete that file to re-check everything again after a prompt change.
        done = set(DEPARTMENT_PROGRESS.read_text().split()) if DEPARTMENT_PROGRESS.exists() else set()
        rows = conn.execute(
            """select sp.id::text, sp.raw_string, null::text from silver_products sp
               join categories c on c.id = sp.category_id
               where c.parent_id is null and c.name = %s order by sp.created_at""",
            (department,),
        ).fetchall()
        rows = [r for r in rows if r[0] not in done]
        return rows[:limit] if limit else rows
    sql = """
        select sp.id::text, sp.raw_string, null::text
        from silver_products sp
        join categories c on c.id = sp.category_id
        where c.parent_id is not null
          and c.parent_id::text = any(%s)
        order by sp.created_at
    """
    rows = conn.execute(sql, (list(out_of_scope),)).fetchall()
    return rows[:limit] if limit else rows


def run(provider: str, limit: int | None, dry_run: bool, department: str | None = None) -> None:
    caller = _PROVIDERS[provider]
    with db.connect(provider) as conn:
        out_of_scope = out_of_scope_main_ids(conn)
        mains = load_main_categories(conn)
        targets = target_rows(conn, out_of_scope, limit, department)
        chunks = list(_chunks(targets, CHUNK))
        print(f"{len(targets)} row(s) in out-of-scope departments still holding an old subcategory, {len(chunks)} request(s)")
        if dry_run:
            return

        kept = moved_in = untouched = consecutive_failures = 0
        for i, chunk in enumerate(chunks):
            try:
                departments = classify_departments(conn, caller, chunk, mains)
                consecutive_failures = 0
            except Exception as e:  # noqa: BLE001
                print(f"chunk {i + 1}/{len(chunks)} FAILED, left untouched: {e}")
                untouched += len(chunk)
                consecutive_failures += 1
                # a fully throttled provider costs ~30s of retries per chunk —
                # stop the pass instead of spending ~2h failing all 227; the
                # run is resumable, same guard as build_gold_products.py
                if consecutive_failures >= 5:
                    print("5 consecutive failures — provider throttled, stopping this pass (safe to resume)")
                    break
                continue
            with conn.cursor() as cur:
                for row_id, _, _ in chunk:
                    dept = departments.get(row_id)
                    if dept is None:
                        untouched += 1
                    elif dept in out_of_scope:
                        cur.execute("update silver_products set category_id = %s where id = %s", (dept, row_id))
                        kept += 1
                    else:
                        cur.execute("update silver_products set category_id = null where id = %s", (row_id,))
                        moved_in += 1
            conn.commit()
            if department:
                with DEPARTMENT_PROGRESS.open("a") as f:
                    f.writelines(f"{row_id}\n" for row_id, _, _ in chunk if departments.get(row_id))
            print(f"chunk {i + 1}/{len(chunks)} — {kept} confirmed non-food, {moved_in} moved back in scope, {untouched} untouched so far")

        print(f"done — {kept} confirmed non-food, {moved_in} moved back in scope (now NULL, "
              f"run backfill_silver_categories.py), {untouched} untouched")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--provider", choices=sorted(_PROVIDERS), default="gemini")
    parser.add_argument("--limit", type=int, default=None)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--department", help="one-off: re-check rows already filed as this out-of-scope department only")
    args = parser.parse_args()
    run(args.provider, args.limit, args.dry_run, args.department)
