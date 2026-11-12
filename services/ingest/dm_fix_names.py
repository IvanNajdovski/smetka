#!/usr/bin/env python3
"""
One silver row per dm.mk product, under the name dm prints (2026-11-08).

Until 2026-11-08 dm's names came from OCR, and each misreading of a product
became a listing, often with a silver row of its own built from the
misread text ("ЛОРЕАЛ ШАМПОН жиЈАлурон пјур 250Мл"). The page text
(parsers/dm_text.py) now gives each SKU its exact name. For every SKU of
the current flyer whose name the text gives:

  1. the product's listings: the exact-name one, and older ones carrying
     that SKU whose name still looks like it (SKU_NAME_RATIO, the dm_snap
     rule: old OCR read SKUs wrong, so a SKU alone moves nothing);
  2. their silver rows, plus any silver row already named exactly so;
  3. one stays: the one whose gold product spans most chains (a duplicate
     in a multi-chain product must not take dm out of it), then one with a
     manual gold link, one in gold, the exact-name one, most listings. Every listing of the
     group is linked to it; the others are deleted with their gold links,
     and a gold product left without members is deleted when nothing else
     (receipts, stats, notifications) points to it;
  4. the kept row takes the exact name as raw_string, its size and
     Macedonian name are rebuilt from it (brand and category stay), and
     its English is cleared for re-translation unless the old text was
     nearly the same (ENGLISH_KEEP_RATIO). A gold product whose members
     are all dm takes the new Macedonian name too.

No model calls. Dry run by default; writes the plan to
data/logs/dm_fix_names_<plan|applied>_<stamp>.json.

    uv run dm_fix_names.py            # dry run
    uv run dm_fix_names.py --apply
"""

import argparse
import json
import re
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

import httpx
from rapidfuzz import fuzz

import db
from gold_images import move_gold_images
import normalize
from adapters import dm_mk as adapter
from build_catalog import build_canonical_name
from parsers import dm_text
from silver_names_backfill import cyrillic_units

LOG_DIR = Path(__file__).resolve().parents[2] / "data" / "logs"
SKU_NAME_RATIO = 70      # an old listing with the SKU must still look like the product
ENGLISH_KEEP_RATIO = 90  # old text this close to the exact name keeps its English
GOLD_FROM_OLD_RATIO = 90  # a gold name this close to a misread silver name came from it


def norm(s: str) -> str:
    return re.sub(r"[^\w]+", " ", (s or "").upper()).strip()


def exact_names() -> dict[str, str]:
    """{sku: exact name} for the current flyer, from the live page text;
    a name two SKUs share, or a SKU named two ways, is left out."""
    names: dict[str, set] = defaultdict(set)
    with httpx.Client(timeout=60, follow_redirects=True, headers={"User-Agent": "Mozilla/5.0"}) as c:
        for slug in adapter.CATEGORIES.values():
            _images, parts = adapter._category_pages(c, slug)
            blobs = [c.get(u).content for u in parts]
            for text in dm_text.page_texts(blobs).values():
                for sku, name in dm_text.PageText(text).by_sku.items():
                    names[sku].add(name)
    one = {sku: next(iter(n)) for sku, n in names.items() if len(n) == 1}
    count = Counter(one.values())
    return {sku: n for sku, n in one.items() if count[n] == 1}


def plan(conn, exact: dict[str, str]) -> list[dict]:
    listings = conn.execute(
        """select r.id::text, r.raw_string, r.chain_sku, r.silver_product_id::text
           from raw_products r join chains c on c.id = r.chain_id where c.slug = 'dm_mk'""").fetchall()
    silver = {r[0]: r for r in conn.execute(
        """select s.id::text, s.raw_string, s.chain_sku, s.canonical_name, s.canonical_name_en,
                  (select count(*) from raw_products r where r.silver_product_id = s.id),
                  (select m.gold_product_id::text from silver_products_gold_product m where m.silver_product_id = s.id limit 1),
                  exists (select 1 from silver_products_gold_product m where m.silver_product_id = s.id and m.source = 'manual'),
                  (select count(distinct s2.chain_id) from silver_products_gold_product m
                     join silver_products_gold_product m2 on m2.gold_product_id = m.gold_product_id
                     join silver_products s2 on s2.id = m2.silver_product_id where m.silver_product_id = s.id)
           from silver_products s join chains c on c.id = s.chain_id where c.slug = 'dm_mk'""").fetchall()}
    by_raw = defaultdict(list)
    by_sku = defaultdict(list)
    for row in listings:
        by_raw[row[1]].append(row)
        if row[2]:
            by_sku[row[2]].append(row)
    silver_by_raw = {s[1]: sid for sid, s in silver.items()}

    groups = []
    # a listing or silver row named exactly as another SKU is that product,
    # however alike the two names are (ГАЗИРАНА / НЕГАЗИРАНА ВОДА, АА / ААА
    # БАТЕРИЈА: 2026-11-09, six such pairs swapped one row on every run)
    exact_names = set(exact.values())
    for sku, name in exact.items():
        group = {r[0]: r for r in by_raw.get(name, [])}
        for r in by_sku.get(sku, []):
            if r[1] not in exact_names and fuzz.token_set_ratio(norm(r[1]), norm(name)) >= SKU_NAME_RATIO:
                group[r[0]] = r
        sids = {r[3] for r in group.values() if r[3] and (silver[r[3]][1] == name or silver[r[3]][1] not in exact_names)}
        if name in silver_by_raw:
            sids.add(silver_by_raw[name])
        if not sids:
            continue  # no silver yet: the next silver run builds it from the exact name
        rows = [silver[s] for s in sids]
        keep = max(rows, key=lambda s: (s[8], s[7], s[6] is not None, s[1] == name, s[5]))
        extras = [s for s in rows if s[0] != keep[0]]
        relink = [r[0] for r in group.values() if r[3] != keep[0]]
        if not extras and not relink and keep[1] == name:
            continue
        groups.append({
            "sku": sku, "name": name, "keep": keep[0], "keep_raw": keep[1], "keep_name": keep[3],
            "keep_gold": keep[6], "rename": keep[1] != name,
            "keep_english": fuzz.ratio(norm(keep[1]), norm(name)) >= ENGLISH_KEEP_RATIO,
            "extras": [{"id": s[0], "raw": s[1], "gold": s[6], "manual": s[7]} for s in extras],
            "relink": relink,
        })
    return groups


def apply(conn, groups: list[dict]) -> Counter:
    from build_gold_products import recompute_gold_attributes
    n: Counter = Counter()
    touched_gold: set[str] = set()
    for g in groups:
        with conn.transaction():
            extra_ids = [e["id"] for e in g["extras"]]
            # a product's listings all on the kept row
            conn.execute("update raw_products set silver_product_id = %s where id = any(%s::uuid[])",
                         (g["keep"], g["relink"]))
            conn.execute("update raw_products set silver_product_id = %s where silver_product_id = any(%s::uuid[])",
                         (g["keep"], extra_ids))
            # the kept row takes a gold link from an extra when it has none
            if not g["keep_gold"]:
                moved = next((e for e in g["extras"] if e["gold"]), None)
                if moved:
                    conn.execute("update silver_products_gold_product set silver_product_id = %s where silver_product_id = %s",
                                 (g["keep"], moved["id"]))
                    g["keep_gold"] = moved["gold"]
                    n["gold_link_moved"] += 1
            gold_of_extras = [e["gold"] for e in g["extras"] if e["gold"]]
            conn.execute("delete from silver_products_gold_product where silver_product_id = any(%s::uuid[])", (extra_ids,))
            conn.execute("delete from silver_products where id = any(%s::uuid[])", (extra_ids,))
            n["silver_deleted"] += len(extra_ids)
            n["listings_relinked"] += len(g["relink"])
            for gid in gold_of_extras:
                if gid == g["keep_gold"]:
                    continue
                left = conn.execute("select count(*) from silver_products_gold_product where gold_product_id = %s",
                                    (gid,)).fetchone()[0]
                used = conn.execute(
                    """select exists (select 1 from receipt_lines where gold_product_id = %(g)s)
                              or exists (select 1 from user_product_stats where gold_product_id = %(g)s)
                              or exists (select 1 from notification_log where gold_product_id = %(g)s)""",
                    {"g": gid}).fetchone()[0]
                if left == 0 and not used:
                    conn.execute("update gold_merge_candidates set keeper_gold_product_id = null where keeper_gold_product_id = %s", (gid,))
                    with conn.cursor() as cur:
                        move_gold_images(cur, gid, g["keep_gold"])
                    conn.execute("delete from gold_products where id = %s", (gid,))
                    n["gold_deleted"] += 1
                elif left:
                    touched_gold.add(gid)
                else:
                    n["gold_empty_kept_referenced"] += 1
            if g["rename"]:
                rename(conn, g)
                n["renamed"] += 1
                n["english_cleared"] += not g["keep_english"]
            if g["keep_gold"]:
                touched_gold.add(g["keep_gold"])
    for gid in touched_gold:
        with conn.transaction():
            recompute_gold_attributes(conn, gid)
            # a dm-only gold product takes its member's new name
            conn.execute(
                """update gold_products gp set canonical_name = s.canonical_name
                   from silver_products_gold_product m join silver_products s on s.id = m.silver_product_id
                   where gp.id = %(g)s and m.gold_product_id = gp.id and s.raw_string = any(%(names)s)
                     and not exists (select 1 from silver_products_gold_product m2 join silver_products s2 on s2.id = m2.silver_product_id
                                     join chains c2 on c2.id = s2.chain_id where m2.gold_product_id = gp.id and c2.slug <> 'dm_mk')
                     and (select count(*) from silver_products_gold_product m3 where m3.gold_product_id = gp.id) = 1""",
                {"g": gid, "names": [g["name"] for g in groups if g["rename"]]})
    n["gold_recomputed"] = len(touched_gold)
    return n


def rename(conn, g: dict) -> None:
    row = conn.execute(
        """select b.canonical_name, s.brand_raw, s.variant, s.packaging, s.chain_sku
           from silver_products s left join brands b on b.id = s.brand_id where s.id = %s""", (g["keep"],)).fetchone()
    brand, brand_raw, variant, packaging, chain_sku = row
    size = normalize.parse_size(g["name"])
    sv, su, ut = (size.value, size.unit, size.unit_type) if size else (None, None, None)
    ps = size.package_count if size and size.package_count else 1
    name = cyrillic_units(build_canonical_name(brand, variant, packaging, sv, su, ps,
                                               raw_string=g["name"], brand_words=[brand_raw or ""]))
    sku_free = not conn.execute(
        """select 1 from silver_products where chain_id = (select chain_id from silver_products where id = %s)
           and chain_sku = %s and id <> %s""", (g["keep"], g["sku"], g["keep"])).fetchone()
    conn.execute(
        """update silver_products set raw_string = %s, canonical_name = %s, size_value = %s, size_unit = %s,
                  unit_type = %s, package_size = %s, chain_sku = case when %s then %s else chain_sku end,
                  canonical_name_en = case when %s then canonical_name_en end,
                  canonical_name_en_review = case when %s then canonical_name_en_review end,
                  canonical_name_en_confidence = case when %s then canonical_name_en_confidence end
           where id = %s""",
        (g["name"], name, sv, su, ut, ps, sku_free, g["sku"],
         g["keep_english"], g["keep_english"], g["keep_english"], g["keep"]))
    g["new_name"] = name


def gold_pass(conn, exact: dict[str, str], do_apply: bool) -> dict:
    """Leftovers inside gold: a gold product holding one exact-name dm row
    and dm rows whose names are no SKU's name (misreadings the SKU rule
    couldn't place) is one product, so they join the exact row; then a
    dm-only gold product with one member takes that member's names."""
    names = set(exact.values())
    rows = conn.execute(
        """select m.gold_product_id::text, s.id::text, s.raw_string,
                  exists (select 1 from silver_products_gold_product x where x.silver_product_id = s.id and x.source = 'manual')
           from silver_products_gold_product m join silver_products s on s.id = m.silver_product_id
           join chains c on c.id = s.chain_id where c.slug = 'dm_mk'""").fetchall()
    # each silver row's misread name before the fix (the applied logs), so a
    # gold name taken from it can be told from one a person or a tool fixed
    old_name: dict[str, str] = {}
    for log in sorted(LOG_DIR.glob("dm_fix_names_applied_*.json")):
        for g in json.loads(log.read_text())["groups"]:
            if g["rename"] and g["keep_name"]:
                old_name.setdefault(g["keep"], g["keep_name"])
    by_gold = defaultdict(list)
    for gid, sid, raw, manual in rows:
        by_gold[gid].append((sid, raw, manual))
    merges = []
    for gid, members in by_gold.items():
        exact_rows = [m for m in members if m[1] in names]
        others = [m for m in members if m[1] not in names]
        if len(exact_rows) == 1 and others:
            merges.append({"gold": gid, "keep": exact_rows[0][0], "keep_raw": exact_rows[0][1],
                           "extras": [{"id": o[0], "raw": o[1], "manual": o[2]} for o in others]})
    out = {"merges": merges}
    extra_names = dict(conn.execute(
        "select id::text, canonical_name from silver_products where id = any(%s::uuid[])",
        ([e["id"] for m in merges for e in m["extras"]],)).fetchall())
    for m in merges:
        for e in m["extras"]:
            if extra_names.get(e["id"]):
                old_name.setdefault(m["keep"] + ":" + e["id"], extra_names[e["id"]])
    if do_apply:
        for mg in merges:
            ids = [e["id"] for e in mg["extras"]]
            with conn.transaction():
                conn.execute("update raw_products set silver_product_id = %s where silver_product_id = any(%s::uuid[])", (mg["keep"], ids))
                conn.execute("delete from silver_products_gold_product where silver_product_id = any(%s::uuid[])", (ids,))
                conn.execute("delete from silver_products where id = any(%s::uuid[])", (ids,))
        from build_gold_products import recompute_gold_attributes
        for mg in merges:
            recompute_gold_attributes(conn, mg["gold"])
    # dm-only gold products with one exact-name member take its names when
    # the gold name is still the misread one (GOLD_FROM_OLD_RATIO alike to a
    # misread name of that member); names fixed by hand or by
    # rename_gold_missing_words.py stay
    olds_of: dict[str, list[str]] = defaultdict(list)
    for key, name in old_name.items():
        olds_of[key.split(":")[0]].append(name)
    cands = conn.execute(
        """select gp.id::text, gp.canonical_name, s.id::text, s.canonical_name, s.canonical_name_en
           from gold_products gp join silver_products_gold_product m on m.gold_product_id = gp.id
           join silver_products s on s.id = m.silver_product_id join chains c on c.id = s.chain_id
           where c.slug = 'dm_mk' and s.raw_string = any(%s)
             and (select count(*) from silver_products_gold_product m2 where m2.gold_product_id = gp.id) = 1
             and gp.canonical_name is distinct from s.canonical_name""", (list(names),)).fetchall()
    renamed = [r for r in cands if r[2] in olds_of and max(
        fuzz.ratio(r[1].lower(), o.lower()) for o in olds_of[r[2]]) >= GOLD_FROM_OLD_RATIO]
    out["gold_renamed"] = [{"gold": r[0], "old": r[1], "new": r[3]} for r in renamed]
    if do_apply:
        for gid, _old, _sid, new, new_en in renamed:
            conn.execute("""update gold_products set canonical_name = %s,
                              canonical_name_en = coalesce(%s, canonical_name_en) where id = %s""", (new, new_en, gid))
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--gold-pass", action="store_true", help="only the leftovers inside gold (gold_pass)")
    args = ap.parse_args()
    exact = exact_names()
    print(f"{len(exact)} SKUs with an exact name on the current flyer")
    if args.gold_pass:
        with db.connect() as conn:
            res = gold_pass(conn, exact, args.apply)
            conn.commit()
        print(f"{len(res['merges'])} gold product(s): {sum(len(m['extras']) for m in res['merges'])} misread dm row(s) "
              f"join the exact one (manual links among them: {sum(e['manual'] for m in res['merges'] for e in m['extras'])}); "
              f"{len(res['gold_renamed'])} dm-only gold product(s) take their member's name")
        for m in res["merges"][:10]:
            print(f"  {m['keep_raw'][:45]:45} <- {'; '.join(e['raw'][:30] for e in m['extras'][:3])}")
        for r in res["gold_renamed"][:8]:
            print(f"  gold {r['old'][:45]!r} -> {r['new'][:45]!r}")
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        out = LOG_DIR / f"dm_fix_names_gold_{'applied' if args.apply else 'plan'}_{stamp}.json"
        out.write_text(json.dumps(res, ensure_ascii=False, indent=1, default=str))
        print(f"log: {out}")
        return
    with db.connect() as conn:
        groups = plan(conn, exact)
        renames = [g for g in groups if g["rename"]]
        merged = [g for g in groups if g["extras"]]
        print(f"{len(groups)} product(s) to fix: {len(renames)} silver row(s) renamed "
              f"({sum(not g['keep_english'] for g in renames)} lose English for re-translation), "
              f"{sum(len(g['extras']) for g in groups)} duplicate silver row(s) merged away "
              f"in {len(merged)} product(s), {sum(len(g['relink']) for g in groups)} listing(s) relinked")
        print(f"  duplicates in gold: {sum(1 for g in groups for e in g['extras'] if e['gold'])}, "
              f"manual links among them: {sum(1 for g in groups for e in g['extras'] if e['manual'])}")
        for g in renames[:12]:
            print(f"  rename  {g['keep_raw'][:45]:45} -> {g['name'][:45]}")
        for g in merged[:12]:
            print(f"  merge   {g['name'][:45]:45} <- {'; '.join(e['raw'][:30] for e in g['extras'][:3])}")
        result = None
        if args.apply and groups:
            result = apply(conn, groups)
            conn.commit()
            print(dict(result))
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    out = LOG_DIR / f"dm_fix_names_{'applied' if args.apply else 'plan'}_{stamp}.json"
    out.write_text(json.dumps({"groups": groups, "result": result}, ensure_ascii=False, indent=1, default=str))
    print(f"log: {out}")


if __name__ == "__main__":
    main()
