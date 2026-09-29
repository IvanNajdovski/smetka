"""Second opinion on categories assigned by weaker models — built
2026-09-25 after spot-checks found each provider's real error rate:
Gemini ~28/30 correct, OpenRouter's glm-5.2 ~24/30 (e.g. taco shells ->
frozen seafood, a lip pencil -> office supplies), Groq weaker still.

Targets silver_products rows whose category was set by one of
`--weak-models` (the actor-provenance column `updated_by_model` makes
this exact) and re-classifies them with the stronger `--provider` via the
same two-stage classify every other script uses. Where the second opinion
DIFFERS, it queues a `category_review_candidates` row for a human to
approve/reject in apps/web's /admin/category-review page — it never
overwrites a category itself. Agreement or "no fit" leaves the row alone.

Idempotent / resumable: skips rows that already have ANY
category_review_candidates row, and tracks checked ids in PROGRESS
(delete it to re-check everything).

Run:
    uv run second_opinion_categories.py --dry-run
    uv run second_opinion_categories.py --provider gemini
"""

import argparse
from pathlib import Path

import db
from categorize import classify_products_two_stage, load_main_categories, out_of_scope_main_ids
from llm_match import _PROVIDERS, _chunks

CHUNK = 100
DEFAULT_WEAK_MODELS = ["z-ai/glm-5.2:free", "openai/gpt-oss-120b", "nvidia/nemotron-3-ultra-550b-a55b:free", "qwen/qwen3.8-27b"]
PROGRESS = Path(__file__).resolve().parents[2] / "data" / "logs" / "second_opinion_progress.txt"


def target_rows(conn, weak_models: list[str], limit: int | None):
    done = set(PROGRESS.read_text().split()) if PROGRESS.exists() else set()
    rows = conn.execute(
        """
        select sp.id::text, sp.raw_string, sp.category_id::text
        from silver_products sp
        where sp.category_id is not null
          and sp.updated_by_model = any(%s)
          and not exists (select 1 from category_review_candidates crc where crc.product_id = sp.id)
        order by sp.updated_at
        """,
        (weak_models,),
    ).fetchall()
    rows = [r for r in rows if r[0] not in done]
    return rows[:limit] if limit else rows


def run(provider: str, weak_models: list[str], limit: int | None, dry_run: bool) -> None:
    caller = _PROVIDERS[provider]
    with db.connect(provider) as conn:
        targets = target_rows(conn, weak_models, limit)
        chunks = list(_chunks(targets, CHUNK))
        print(f"{len(targets)} row(s) classified by {weak_models} to re-check, {len(chunks)} chunk(s)")
        if dry_run or not targets:
            return
        mains = load_main_categories(conn)
        out_of_scope = out_of_scope_main_ids(conn)

        agreed = queued = no_answer = consecutive_failures = 0
        for i, chunk in enumerate(chunks):
            batch = [(rid, raw, None) for rid, raw, _ in chunk]
            try:
                second = classify_products_two_stage(conn, caller, batch, mains, out_of_scope)
                consecutive_failures = 0
            except Exception as e:  # noqa: BLE001
                print(f"chunk {i + 1}/{len(chunks)} FAILED: {e}")
                consecutive_failures += 1
                if consecutive_failures >= 5:
                    print("5 consecutive failures — provider throttled, stopping this pass (safe to resume)")
                    break
                continue
            checked = []
            with conn.cursor() as cur:
                for rid, raw, current in chunk:
                    suggested = second.get(rid)
                    if suggested is None:
                        no_answer += 1  # not recorded as checked — retried next pass
                        continue
                    checked.append(rid)
                    if suggested == current:
                        agreed += 1
                        continue
                    cur.execute(
                        """insert into category_review_candidates
                             (product_table, product_id, raw_text, current_category_id, suggested_category_id)
                           values ('silver_products', %s, %s, %s, %s)""",
                        (rid, raw[:400], current, suggested),
                    )
                    queued += 1
            conn.commit()
            with PROGRESS.open("a") as f:
                f.writelines(f"{rid}\n" for rid in checked)
            print(f"chunk {i + 1}/{len(chunks)} — {agreed} agreed, {queued} queued for review, {no_answer} no answer so far")

        print(f"done — {agreed} agreed, {queued} queued for review in /admin/category-review, {no_answer} no answer")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--provider", choices=sorted(_PROVIDERS), default="gemini")
    parser.add_argument("--weak-models", nargs="+", default=DEFAULT_WEAK_MODELS)
    parser.add_argument("--limit", type=int, default=None)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    run(args.provider, args.weak_models, args.limit, args.dry_run)
