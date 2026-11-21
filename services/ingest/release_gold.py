"""Check silver rows linked to gold, and release pending gold products.

**Silver rows.** A row that joins a gold product (sync, merge, split relink:
trigger `silver_check_on_link`, migration 0057) is `check_status='pending'`.
This pass checks it against its raw text and its gold product; it becomes
'checked', or 'flagged' with reasons in check_blockers:

- brand_differs        its brand is outside the gold brand's family
- brand_not_in_raw     its raw text doesn't name its brand (or the gold's)
- category_differs     its category is in another department than the gold's
- size_differs         its size isn't the gold product's
- size_not_raw         its size isn't what its raw text says

Flagged rows are checked again each run (the gold may have changed) until a
person marks them 'checked'. Rows linked before 2026-11-12 are 'legacy'.
A row in an out-of-scope department (clothing, toys, ...; categorize.
OUT_OF_SCOPE_MAIN_CATEGORIES) that isn't in gold is 'out_of_scope', not
'pending': nothing will check it. It goes back to 'pending' when its
category moves into scope (and the link trigger resets it if it ever joins
gold).
A released gold product stays live when a new row joins it (user decision
2026-11-12): only the row waits for review.

**Gold products.** A new gold product starts as status 'pending' (migration
0056; the column default, so every insert path holds it back) and only shows
outside /admin once released. It is released when nothing blocks it;
otherwise its reasons go to release_blockers:

- no_name / no_name_en       canonical_name or canonical_name_en empty
- no_category                category_id null
- category_not_in_members    no member sits in the gold product's category
- brands_disagree            members carry a brand but the gold product has none
- no_size                    no size, and not sold loose (raw_bulk / prepared)
- no_image                   no gold_product_images row (user rule: at least one)
- members_not_checked        a member is pending or flagged

Pending products still merge and match like any other during sync, and a
released product merged into a pending one keeps it released
(build_gold_products.apply_gold_merge).

    uv run python release_gold.py            # dry run: counts per reason
    uv run python release_gold.py --apply
"""

from __future__ import annotations

import argparse
import collections

import db
from categorize import _script_normalize, out_of_scope_main_ids
from normalize import parse_size

SILVER_BLOCKERS = ("brand_differs", "brand_not_in_raw", "category_differs", "size_differs", "size_not_raw")
GOLD_BLOCKERS = ("no_name", "no_name_en", "no_category", "category_not_in_members", "brands_disagree",
                 "no_size", "no_image", "members_not_checked")
_LOOSE = {"raw_bulk", "prepared"}
_OPEN = ("pending", "flagged")


def _total(value, unit, pack) -> tuple[float, str] | None:
    if value is None or not unit:
        return None
    return float(value) * (pack or 1), unit


def _same(a: tuple[float, str], b: tuple[float, str]) -> bool:
    return a[1] == b[1] and abs(a[0] - b[0]) <= 0.01 * max(a[0], b[0], 1)


def _mentions(raw: str, names: tuple[str, ...]) -> bool:
    text = f" {_script_normalize(raw)} "
    keys = {_script_normalize(n).strip() for n in names} - {""}
    # "СТОБИ ВИНЕРИ" is written "STOBI": a brand's first word counts too
    keys |= {k.split()[0] for k in keys if " " in k and len(k.split()[0]) >= 4}
    return any(f" {k} " in text or (len(k) >= 5 and k in text) for k in keys)


def silver_blockers(member: dict, gold: dict, families: dict, brand_names: dict, departments: dict) -> list[str]:
    """Why this silver row doesn't fit its raw text or its gold product ([] = checked)."""
    out = []
    if member["brand_id"] and gold["brand_id"] and \
            families.get(member["brand_id"], member["brand_id"]) != families.get(gold["brand_id"], gold["brand_id"]):
        out.append("brand_differs")
    brand = member["brand_id"] or gold["brand_id"]
    if brand and not _mentions(member["raw"], brand_names.get(brand, ()) + brand_names.get(gold["brand_id"], ())):
        out.append("brand_not_in_raw")
    if member["category_id"] and gold["category_id"] and \
            departments.get(member["category_id"], member["category_id"]) != departments.get(gold["category_id"], gold["category_id"]):
        out.append("category_differs")
    size = _total(gold["size_value"], gold["size_unit"], gold["package_size"])
    ms = _total(member["size_value"], member["size_unit"], member["package_size"])
    if size and ms and not _same(size, ms):
        out.append("size_differs")
    p = parse_size(member["raw"])
    # "КЕСА 10/1 165 Г" parses as 10x165: also accept the parsed value as
    # the row's total or per-piece size
    if ms and p and not any(_same(x, y) for x in (ms, (float(member["size_value"]), member["size_unit"]))
                            for y in (_total(p.value, p.unit, p.package_count), (p.value, p.unit))):
        out.append("size_not_raw")
    return out


def gold_blockers(gold: dict, members: list[dict], has_image: bool) -> list[str]:
    """Why this gold product can't be released yet ([] = release it).
    `members` carry their check_status after this run's silver checks."""
    out = []
    if not (gold["name"] or "").strip():
        out.append("no_name")
    if not (gold["name_en"] or "").strip():
        out.append("no_name_en")
    if not gold["category_id"]:
        out.append("no_category")
    elif gold["category_id"] not in {m["category_id"] for m in members}:
        out.append("category_not_in_members")
    if any(m["brand_id"] for m in members) and not gold["brand_id"]:
        out.append("brands_disagree")
    if _total(gold["size_value"], gold["size_unit"], gold["package_size"]) is None and gold["sale_type"] not in _LOOSE:
        out.append("no_size")
    if not has_image:
        out.append("no_image")
    if any(m["check_status"] in _OPEN for m in members):
        out.append("members_not_checked")
    return out


_GOLD_COLS = ("id", "name", "name_en", "category_id", "brand_id", "size_value", "size_unit", "package_size", "sale_type")
_GOLD_SQL = """select id::text, canonical_name, canonical_name_en, category_id::text, brand_id::text,
                      size_value, size_unit, package_size, sale_type::text from gold_products"""


def sync_out_of_scope(conn) -> tuple[int, int]:
    """Unlinked rows in an out-of-scope department -> 'out_of_scope'; rows
    marked so whose category is back in scope, or that joined gold ->
    'pending'. Returns (marked, reopened)."""
    oos = list(out_of_scope_main_ids(conn))
    unlinked = "not exists (select 1 from silver_products_gold_product l where l.silver_product_id = s.id)"
    in_oos = "exists (select 1 from categories c where c.id = s.category_id and coalesce(c.parent_id, c.id)::text = any(%s))"
    marked = conn.execute(f"""update silver_products s set check_status = 'out_of_scope', check_blockers = null
                              where s.check_status = 'pending' and {unlinked} and {in_oos}""", (oos,)).rowcount
    reopened = conn.execute(f"""update silver_products s set check_status = 'pending'
                                where s.check_status = 'out_of_scope' and not ({unlinked} and {in_oos})""",
                            (oos,)).rowcount
    return marked, reopened


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true", help="write the statuses (default: dry run)")
    args = ap.parse_args()
    with db.connect() as conn:
        # every member of a pending gold product, and open rows anywhere
        rows = conn.execute(
            """select s.id::text, l.gold_product_id::text, s.raw_string, s.category_id::text, s.brand_id::text,
                      s.size_value, s.size_unit, s.package_size, s.check_status
               from silver_products_gold_product l join silver_products s on s.id = l.silver_product_id
               join gold_products g on g.id = l.gold_product_id
               where g.status = 'pending' or s.check_status = any(%s)""", (list(_OPEN),)).fetchall()
        members = collections.defaultdict(list)
        for sid, gid, raw, cat, brand, sv, su, ps, status in rows:
            members[gid].append({"id": sid, "raw": raw, "category_id": cat, "brand_id": brand, "size_value": sv,
                                 "size_unit": su, "package_size": ps, "check_status": status})
        golds = {r[0]: dict(zip(_GOLD_COLS, r)) for r in conn.execute(
            _GOLD_SQL + " where id::text = any(%s) or status = 'pending'", (list(members),))}
        families, brand_names = {}, {}
        for bid, fam, names in conn.execute(
                """select b.id::text, coalesce(b.manufacturer_id, b.id)::text,
                          array_remove(array[b.canonical_name, b.canonical_name_en], null) ||
                          coalesce((select array_agg(a.raw_text) from brand_aliases a where a.brand_id = b.id), '{}')
                   from brands b"""):
            families[bid], brand_names[bid] = fam, tuple(names)
        departments = dict(conn.execute("select id::text, coalesce(parent_id, id)::text from categories").fetchall())
        marked, reopened = sync_out_of_scope(conn)  # rolled back on a dry run
        print(f"out of scope: {marked} unlinked row(s) marked, {reopened} back to pending")

        # silver first: a gold product is released only once its rows are checked
        silver = {}
        for gid, ms in members.items():
            for m in ms:
                if m["check_status"] in _OPEN:
                    b = silver_blockers(m, golds[gid], families, brand_names, departments)
                    m["check_status"] = "flagged" if b else "checked"
                    silver[m["id"]] = b
        pending = [r[0] for r in conn.execute("select id::text from gold_products where status = 'pending'")]
        with_image = {r[0] for r in conn.execute(
            "select distinct gold_product_id::text from gold_product_images where gold_product_id::text = any(%s)",
            (pending,))}
        release, hold = [], {}
        for gid in pending:
            b = gold_blockers(golds[gid], members[gid], gid in with_image) if members[gid] else ["no_members"]
            (hold.__setitem__(gid, b) if b else release.append(gid))

        sc = collections.Counter(x for b in silver.values() for x in b)
        print(f"silver: {len(silver)} checked this run, {sum(not b for b in silver.values())} pass, "
              f"{sum(bool(b) for b in silver.values())} flagged")
        for name in SILVER_BLOCKERS:
            if sc[name]:
                print(f"  {name}: {sc[name]}")
        gc = collections.Counter(x for b in hold.values() for x in b)
        print(f"gold: {len(pending)} pending, {len(release)} to release, {len(hold)} held")
        for name in (*GOLD_BLOCKERS, "no_members"):
            if gc[name]:
                print(f"  {name}: {gc[name]}")
        if not args.apply:
            conn.rollback()
            return
        with conn.cursor() as cur:
            cur.executemany(
                """update silver_products set check_status = %s, check_blockers = %s, checked_at = now()
                   where id = %s""",
                [("flagged" if b else "checked", b or None, sid) for sid, b in silver.items()])
            cur.execute("""update gold_products set status = 'released', release_blockers = null, released_at = now()
                           where id::text = any(%s)""", (release,))
            cur.executemany("update gold_products set release_blockers = %s where id = %s",
                            [(b, gid) for gid, b in hold.items()])
        conn.commit()
        print("written")


if __name__ == "__main__":
    main()
