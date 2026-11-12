#!/usr/bin/env python3
"""
Build silver rows with a model that can't reach the database: a Claude Code
cloud session (paid from cloud credits, no API key, no Gemini quota).

    export  writes the inputs: the chain's distinct product names not yet in
            staging, every brand (aliases + maker) and the category tree.
            Read-only.
    import  reads the session's answers and writes them to
            silver_products_staging the same way build_silver_products.run()
            does: the brand cache wins over the answer, brand_rules and the
            block list still apply, every brand/category id is checked
            against the real tables, and out-of-scope products get their
            department id. Promote with promote_silver_staging.py as usual.

The session's instructions are docs/tasks/silver-offline.md. Inputs and
answers travel on the `silver-input` branch (see that doc), never on master.

    uv run silver_offline.py export --chain zito --out ../../data/silver-input
    uv run silver_offline.py export --chain zito --sample 45 --seed 20261003 --out ...
    uv run silver_offline.py import --chain zito --names <dir>/names.jsonl --answers <answers.jsonl>   # dry run
    uv run silver_offline.py import ... --apply
"""

import argparse
import json
import random
from pathlib import Path

import db
from brand_rules import apply_brand_rules, is_blocked_brand_name
from build_catalog import LATIN_TEXT_CHAINS, build_canonical_name, format_product_name
from build_silver_products import (
    product_text,
    already_done_pairs,
    insert_silver_product,
    known_brand_id,
    resolve_brand_id,
    write_brand_alias,
)
from categorize import out_of_scope_main_ids
import normalize

PROVIDER = "claude-cloud"
BATCH_SIZE = 2000


def pending_raws(conn, chain: str, raws: list[str]) -> list[str]:
    """Listings with no row yet in silver or staging, so a chain already in
    silver (Spar, Vero) exports only its new listings."""
    done = {raw for _, raw in already_done_pairs(conn, [chain])}
    done |= {raw for _, raw in already_done_pairs(conn, [chain], staging=True)}
    return [r for r in raws if r not in done]


def reference_data(conn) -> tuple[list[dict], list[dict]]:
    """Every brand (aliases + maker) and the category tree, as the session reads them."""
    aliases: dict[str, list[str]] = {}
    for bid, raw in conn.execute("select brand_id, raw_text from brand_aliases order by raw_text"):
        aliases.setdefault(str(bid), []).append(raw)
    brands = [
        {"id": str(bid), "name": name, "name_en": name_en, "maker": maker,
         **({"aliases": aliases[str(bid)][:8]} if str(bid) in aliases else {})}
        for bid, name, name_en, maker in conn.execute(
            """select b.id, b.canonical_name, b.canonical_name_en, m.name from brands b
               left join manufacturers m on m.id = b.manufacturer_id order by b.canonical_name""")
    ]
    out_ids = out_of_scope_main_ids(conn)
    depts = []
    for did, name, name_en in conn.execute(
            "select id, name, name_en from categories where parent_id is null order by name"):
        subs = [] if str(did) in out_ids else [
            {"id": str(sid), "name": sn, "name_en": se}
            for sid, sn, se in conn.execute(
                "select id, name, name_en from categories where parent_id = %s order by name", (did,))]
        depts.append({"id": str(did), "name": name, "name_en": name_en,
                      "out_of_scope": str(did) in out_ids, "subcategories": subs})
    return brands, depts


def export(chain: str, out: Path, sample: int | None, seed: int | None, min_days: int | None = None) -> None:
    with db.connect() as conn:
        conn.read_only = True
        # the latest description too: product_text() reads Zegin's, since its
        # name column is cut short (build_silver_products.product_text)
        desc = dict(conn.execute(
            """select r.raw_string, r.description from raw_products r join chains ch on ch.id = r.chain_id
               where ch.slug = %s""", (chain,)))
        raws = sorted(desc)
        if min_days:
            seen = dict(conn.execute(
                """select v.raw_string, count(distinct v.observed_on) from price_observations_v v
                   join stores st on st.id = v.store_id join chains ch on ch.id = st.chain_id
                   where ch.slug = %s group by 1""", (chain,)))
            raws = [r for r in raws if seen.get(r, 0) >= min_days]
        if sample:
            # same draw as the provider comparison (scratchpad compare_silver.py)
            random.seed(seed)
            raws = random.sample(raws, sample)
        else:
            raws = pending_raws(conn, chain, raws)

        brands, depts = reference_data(conn)

    out.mkdir(parents=True, exist_ok=True)
    width = len(str(len(raws)))
    batches = [raws[i:i + BATCH_SIZE] for i in range(0, len(raws), BATCH_SIZE)]
    for b, batch in enumerate(batches, 1):
        name = "names.jsonl" if len(batches) == 1 else f"names_{b:02d}.jsonl"
        with open(out / name, "w") as f:
            for i, raw in enumerate(batch):
                # "raw" is what the session reads; "key" is the listing's
                # raw_string when that differs (Zegin), so import can find it
                text = product_text(chain, raw, desc.get(raw))
                row = {"id": f"{chain}-{(b - 1) * BATCH_SIZE + i:0{width}d}", "raw": text}
                if text != raw:
                    row["key"] = raw
                f.write(json.dumps(row, ensure_ascii=False) + "\n")
    json.dump(brands, open(out / "brands.json", "w"), ensure_ascii=False, indent=0)
    json.dump(depts, open(out / "categories.json", "w"), ensure_ascii=False, indent=1)
    print(f"{len(raws)} names in {len(batches)} file(s), {len(brands)} brands, {len(depts)} departments -> {out}")


def _load_jsonl(path: Path) -> list[dict]:
    return [json.loads(line) for line in open(path) if line.strip()]


def import_answers(chain: str, names_path: Path, answers_path: Path, apply: bool, answers_win: bool = False,
                   keep_cache: frozenset[str] = frozenset()) -> None:
    rows = _load_jsonl(names_path)
    names = {r["id"]: r.get("key", r["raw"]) for r in rows}   # the listing's raw_string
    texts = {r["id"]: r["raw"] for r in rows}                  # what the session read
    answers = {a["id"]: a for a in _load_jsonl(answers_path)}
    missing = [i for i in names if i not in answers]
    unknown = [i for i in answers if i not in names]
    print(f"{len(names)} names, {len(answers)} answers, {len(missing)} unanswered, {len(unknown)} unknown ids")

    stats = {"inserted": 0, "brand_cache": 0, "brand_existing": 0, "brand_new": 0, "not_a_brand": 0,
             "bad_brand_id": 0, "no_category": 0, "bad_category_id": 0, "failed": 0, "answer_over_cache": 0,
             "session_name": 0, "session_name_en": 0}
    overrides: list[dict] = []
    with db.connect(PROVIDER) as conn:
        chain_id = str(conn.execute("select id from chains where slug = %s", (chain,)).fetchone()[0])
        parent = {str(cid): (str(pid) if pid else None) for cid, pid in conn.execute("select id, parent_id from categories")}
        out_ids = out_of_scope_main_ids(conn)
        brand_ids = {str(r[0]) for r in conn.execute("select id from brands")}

        for aid, raw in names.items():
            a = answers.get(aid)
            if a is None:
                continue  # stays out of staging; a later export picks it up again
            try:
                brand_raw = (a.get("brand_raw") or "").strip() or None
                brand_id = known_brand_id(conn, brand_raw, staging=True) if brand_raw else None
                # --answers-win: the session judged the product with the whole
                # brand list in front of it; the cache only knows the word. A
                # generic word cached as an alias (ЕЛКА, ЕЛЕН) loses to the
                # session's "not a brand" or its own pick, logged for review.
                cached_name = conn.execute("select canonical_name from brands where id = %s", (brand_id,)).fetchone()[0] if brand_id else None
                if brand_id and answers_win and cached_name not in keep_cache and (a.get("not_a_brand") or a.get("new_brand")
                                                 or (a.get("existing_brand_id") and a["existing_brand_id"] != str(brand_id))):
                    overrides.append({"raw": raw, "cache": str(brand_id), "answer": {k: a.get(k) for k in
                                      ("existing_brand_id", "new_brand", "not_a_brand")}})
                    stats["answer_over_cache"] += 1
                    brand_id = None
                if brand_id:
                    stats["brand_cache"] += 1
                elif brand_raw and not a.get("not_a_brand"):
                    eid = a.get("existing_brand_id")
                    if eid and eid not in brand_ids:
                        stats["bad_brand_id"] += 1
                        eid = None
                    if eid:
                        brand_id = eid
                        stats["brand_existing"] += 1
                    elif a.get("new_brand") and not is_blocked_brand_name(a["new_brand"]):
                        brand_id = resolve_brand_id(conn, a["new_brand"], a.get("new_brand_en"))
                        stats["brand_new"] += 1
                    if brand_id:
                        write_brand_alias(conn, brand_id, brand_raw, staging=True)
                elif brand_raw:
                    stats["not_a_brand"] += 1
                text = texts[aid]
                brand_id = apply_brand_rules(conn, text, brand_id)

                cid = a.get("category_id")
                if cid and cid not in parent:
                    stats["bad_category_id"] += 1
                    cid = None
                if cid:
                    dept = parent[cid] or cid
                    if dept in out_ids:
                        cid = dept  # out of scope: department only, as classify_products_two_stage does
                    elif parent[cid] is None:
                        cid = None  # an in-scope product needs a subcategory
                if not cid:
                    stats["no_category"] += 1

                parsed = normalize.parse_size(text)
                size_value = parsed.value if parsed else None
                size_unit = parsed.unit if parsed else None
                package_size = parsed.package_count if parsed and parsed.package_count else 1
                brand_name = brand_en = None
                if brand_id:
                    brand_name, brand_en = conn.execute("select canonical_name, canonical_name_en from brands where id = %s",
                                                        (brand_id,)).fetchone()
                variant, packaging = a.get("variant") or None, a.get("packaging") or None
                # The session's own names when it wrote them (a Latin-typed
                # chain's built name keeps "Tabl Lenta Mg"); else the built one.
                spellings = [s for s in (brand_name, brand_en) if s]
                canonical_name = (format_product_name(a["name"].strip(), brand_name, spellings=spellings)
                                  if (a.get("name") or "").strip() else None)
                if canonical_name:
                    stats["session_name"] += 1
                else:
                    canonical_name = build_canonical_name(
                        brand_name, variant, packaging, size_value, size_unit, package_size,
                        raw_string=text, brand_words=[brand_raw or ""], keep_latin=chain in LATIN_TEXT_CHAINS,
                    )
                name_en = (format_product_name(a["name_en"].strip(), brand_en or brand_name, english=True, spellings=spellings)
                           if (a.get("name_en") or "").strip() else None)
                sid = insert_silver_product(
                    conn, chain_id, raw, None, brand_id, brand_raw, variant, packaging,
                    size_value, size_unit, parsed.unit_type if parsed else None, package_size,
                    cid, None, canonical_name, PROVIDER, staging=True,
                )
                if name_en:
                    conn.execute("update silver_products_staging set canonical_name_en = %s where id = %s", (name_en, sid))
                    stats["session_name_en"] += 1
                stats["inserted"] += 1
                if apply:
                    conn.commit()
            except Exception as e:  # noqa: BLE001
                conn.rollback()
                stats["failed"] += 1
                print(f"  FAILED {aid} {raw!r}: {e}")
        if not apply:
            conn.rollback()
    print(json.dumps(stats, indent=1))
    if overrides:
        log = Path(__file__).resolve().parents[2] / "data" / "logs" / f"silver_offline_overrides_{chain}_{answers_path.stem}.json"
        log.write_text(json.dumps(overrides, ensure_ascii=False, indent=1))
        print(f"{len(overrides)} cache brands overruled by the answers -> {log}")
    print("applied to silver_products_staging" if apply else "dry run, rolled back (pass --apply to write)")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest="cmd", required=True)
    e = sub.add_parser("export")
    e.add_argument("--chain", required=True)
    e.add_argument("--out", required=True, type=Path)
    e.add_argument("--sample", type=int, help="random sample size (for a quality test)")
    e.add_argument("--seed", type=int, default=20261003)
    e.add_argument("--min-days", type=int, help="only listings seen on at least this many days (dm's OCR names)")
    i = sub.add_parser("import")
    i.add_argument("--chain", required=True)
    i.add_argument("--names", required=True, type=Path)
    i.add_argument("--answers", required=True, type=Path)
    i.add_argument("--apply", action="store_true")
    i.add_argument("--answers-win", action="store_true",
                   help="the session's brand answer beats the alias cache where they disagree (logged)")
    i.add_argument("--keep-cache", action="append", default=[],
                   help="with --answers-win: a cached brand (canonical name) that still wins (repeatable)")
    args = p.parse_args()
    if args.cmd == "export":
        export(args.chain, args.out, args.sample, args.seed, args.min_days)
    else:
        import_answers(args.chain, args.names, args.answers, args.apply, args.answers_win, frozenset(args.keep_cache))
