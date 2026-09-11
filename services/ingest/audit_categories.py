#!/usr/bin/env python3
"""
Category-quality audit — direct sibling of audit_brands.py, same
detector-only philosophy (report/flag, never auto-move), applied to
`categories`/`categoryId` instead of `brands`/`brandId`. Built at the
user's request 2026-09-06, right after the brand-consistency work, to
answer "how accurate are the category assignments" with a real number
instead of a guess.

    uv run audit_categories.py consistency --provider gemini
    uv run audit_categories.py consistency --provider gemini --like "Пиво"
    uv run audit_categories.py consistency --dry-run
"""

import argparse
import json
from pathlib import Path

import db
from llm_match import _PROVIDERS

CONSISTENCY_CHUNK = 15  # categories per request — lower than audit_brands.py's 20 since a category's own sample list is capped higher (25) below
SAMPLE_PER_CATEGORY = 25
# Real gap found live 2026-09-07: Gemini's quota here is so irregular
# that a single run typically only gets ~2-4 of the ~100 requests
# through before hitting sustained 429s. Every earlier retry restarted
# from request 1, re-checking (and re-paying for) the SAME first ~45
# categories every single time instead of making forward progress — this
# progress file fixes that: every category actually checked (regardless
# of outcome) gets appended here, and a new run skips anything already
# in it. One line per checked category id (JSONL: id + whether it was
# flagged + its outliers, so results accumulate across many partial runs
# without needing to keep the whole flagged set in one process's memory).
PROGRESS_PATH = Path(__file__).parent / "data" / "category_audit_progress.jsonl"

_SYSTEM_PROMPT = """\
You review product-category assignments in a Macedonian retail catalog. \
Each CATEGORY below is a real subcategory (its MAIN/parent category is \
also given for context) with a sample of raw product listings currently \
assigned to it.

Your job: flag any listing that clearly does NOT belong in that specific \
category — a genuinely different kind of product that was \
misclassified, not just an unusual or borderline member. Use the \
category's own name (and its main-category context) to judge fit.

Do NOT flag: a product that's a plausible, if slightly unusual, member \
of the category; brand/spelling/language variation; a product that \
could reasonably belong to more than one category (only flag if it \
CLEARLY belongs somewhere else instead).

Respond ONLY with JSON:
{"results": [{"category_id": "...", "consistent": true} or \
{"category_id": "...", "consistent": false, \
"outlier_raw_strings": ["<raw string exactly as given>", ...]}]}
Include every CATEGORY id exactly once. Omit outlier_raw_strings (or \
leave empty) for a consistent category.
"""


def categories_with_listings(conn, like: str | None = None) -> list[tuple[str, str, str, list[str]]]:
    """[(category_id, category_name, main_category_name, [raw, ...]), ...]
    for every subcategory with at least 1 product, across BOTH
    silver_products and catalog_products."""
    sql = """
        select c.id, c.name, coalesce(m.name, '(no main category)'), x.raw
        from categories c
        left join categories m on m.id = c.parent_id
        join (
            select category_id, raw_string as raw from silver_products where category_id is not null
            union
            select category_id, canonical_name as raw from catalog_products where category_id is not null
        ) x on x.category_id = c.id
        where c.parent_id is not null
    """
    params: tuple = ()
    if like:
        sql += " and c.name ilike %s"
        params = (f"%{like}%",)
    with conn.cursor() as cur:
        cur.execute(sql, params)
        rows = cur.fetchall()

    by_cat: dict[str, tuple[str, str, set[str]]] = {}
    for cid, name, main_name, raw in rows:
        entry = by_cat.setdefault(str(cid), (name, main_name, set()))
        entry[2].add(raw)

    return [(cid, name, main_name, sorted(raws)) for cid, (name, main_name, raws) in by_cat.items()]


def build_prompt(batch: list[tuple[str, str, str, list[str]]]) -> str:
    lines = []
    for cid, name, main_name, raws in batch:
        lines.append(f'CATEGORY id="{cid}" name={name!r} main={main_name!r}:')
        sample = raws[:SAMPLE_PER_CATEGORY]
        for raw in sample:
            lines.append(f"- {raw}")
        if len(raws) > SAMPLE_PER_CATEGORY:
            lines.append(f"  ...and {len(raws) - SAMPLE_PER_CATEGORY} more, omitted")
        lines.append("")
    return "\n".join(lines)


def parse_response(text: str) -> list[dict]:
    text = text.strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[1].rsplit("```", 1)[0]
    payload = json.loads(text)
    return payload["results"]


def _chunks(items: list, n: int):
    for i in range(0, len(items), n):
        yield items[i : i + n]


def load_checked_ids() -> set[str]:
    if not PROGRESS_PATH.exists():
        return set()
    ids = set()
    for line in PROGRESS_PATH.read_text().splitlines():
        if line.strip():
            ids.add(json.loads(line)["category_id"])
    return ids


def append_progress(cid: str, name: str, flagged: bool, outliers: list[str]) -> None:
    PROGRESS_PATH.parent.mkdir(exist_ok=True)
    with PROGRESS_PATH.open("a") as f:
        f.write(json.dumps({"category_id": cid, "name": name, "flagged": flagged, "outliers": outliers}) + "\n")


def load_all_flagged() -> list[tuple[str, str, list[str]]]:
    if not PROGRESS_PATH.exists():
        return []
    out = []
    for line in PROGRESS_PATH.read_text().splitlines():
        if not line.strip():
            continue
        row = json.loads(line)
        if row["flagged"]:
            out.append((row["category_id"], row["name"], row["outliers"]))
    return out


def run(provider: str, like: str | None, dry_run: bool, reset: bool) -> None:
    caller = _PROVIDERS[provider]
    if reset and PROGRESS_PATH.exists():
        PROGRESS_PATH.unlink()
        print("progress file cleared")

    with db.connect() as conn:
        targets = categories_with_listings(conn, like)
        already_checked = load_checked_ids()
        remaining = [t for t in targets if t[0] not in already_checked]
        print(
            f"{len(targets)} subcategor(ies) total, {len(already_checked)} already checked "
            f"in a prior run, {len(remaining)} remaining"
        )
        chunks = list(_chunks(remaining, CONSISTENCY_CHUNK))
        print(f"{len(chunks)} request(s) this run")

        consecutive_failures = 0
        for i, chunk in enumerate(chunks):
            prompt = build_prompt(chunk)
            if dry_run:
                print(f"\n--- request {i + 1}/{len(chunks)} ({len(chunk)} categories) ---")
                print(prompt[:3000])
                continue
            print(f"request {i + 1}/{len(chunks)} ({len(chunk)} categories) -> {provider}...", flush=True)
            by_id = {cid: name for cid, name, _, _ in chunk}
            try:
                results = parse_response(caller(prompt, _SYSTEM_PROMPT))
            except Exception as e:  # noqa: BLE001
                print(f"  FAILED, skipping: {e}")
                consecutive_failures += 1
                if consecutive_failures >= 5:
                    print(f"5 consecutive failures — aborting ({len(chunks) - i - 1} requests left, safe to resume)")
                    break
                continue
            consecutive_failures = 0
            results_by_id = {r.get("category_id"): r for r in results if r.get("category_id") in by_id}
            for cid, name in by_id.items():
                r = results_by_id.get(cid)
                is_flagged = bool(r) and not r.get("consistent", True) and r.get("outlier_raw_strings")
                outliers = r.get("outlier_raw_strings", []) if r else []
                # a hallucinated/missing category_id in the response still
                # gets recorded as "checked, not flagged" — otherwise a
                # model that silently drops an id would make that
                # category permanently unresumable (never in `remaining`
                # again since it'd never appear as "checked" either).
                append_progress(cid, name, is_flagged, outliers)

        flagged = load_all_flagged()
        if not dry_run:
            total_outliers = sum(len(o) for _, _, o in flagged)
            total_checked = len(load_checked_ids())
            print(
                f"\n{total_checked}/{len(targets)} categor(ies) checked so far (cumulative across all runs). "
                f"{len(flagged)} flagged with likely-misclassified listings ({total_outliers} outlier row(s) total):\n"
            )
            for cid, name, outliers in flagged:
                print(f"  {name!r} ({cid}):")
                for o in outliers:
                    print(f"    - {o}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="command", required=True)
    p_con = sub.add_parser("consistency")
    p_con.add_argument("--like")
    p_con.add_argument("--provider", choices=sorted(_PROVIDERS), default="gemini")
    p_con.add_argument("--dry-run", action="store_true")
    p_con.add_argument("--reset", action="store_true", help="clear saved progress and start over")
    args = parser.parse_args()
    run(args.provider, args.like, args.dry_run, args.reset)
