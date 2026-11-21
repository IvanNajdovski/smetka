"""Apply a brand reviewer's database (another Claude account edits its own
copy restored from a baseline dump and publishes it as a release; see
review/brands/README.md on the review-brands branch). The reviewer's copy is
never restored over ours: both dumps are restored into side databases on the
same server, and only real differences are applied here.

    # once per release, side databases on the same Postgres:
    createdb smetka_base;  pg_restore -d smetka_base  <db-2026-11-14 dump>
    createdb smetka_rev0a; pg_restore -d smetka_rev0a <review dump>
    uv run python apply_review_dump.py --base smetka_base --review smetka_rev0a           # dry run
    uv run python apply_review_dump.py --base smetka_base --review smetka_rev0a --apply

What it applies (each only while our row still holds the baseline value,
otherwise it's reported as stale; releases are cumulative, so a note or
description the reviewer only appended to since the last release applies too):
- manufacturers and brands the reviewer added (same ids);
- changed brand fields; a renamed brand keeps its old names as aliases;
- brand_aliases the reviewer added;
- silver rows moved to another brand (gold follows when all its members agree).
Not applied, written to --out for the owner: logo/image URLs (they're
downloaded, checked on a contact sheet and stored by the API's helpers),
deleted brands/aliases, and `REVIEW: duplicate of` notes. Moved silver ids go
to --out too, for `rebuild_silver_names.py --ids`.
"""

from __future__ import annotations

import argparse
import json
import os
import pathlib
import re

import psycopg

os.environ.setdefault("SMETKA_ACTOR", "reviewer-claude")  # stamps silver updated_by

import db  # noqa: E402

BRAND_FIELDS = ("canonical_name", "canonical_name_en", "website_url", "description", "notes",
                "manufacturer_id", "private_label_chain_id")
ASSET_FIELDS = ("logo_url", "image_url")


def side_conn(name: str) -> psycopg.Connection:
    url = os.environ["DATABASE_URL"]
    return psycopg.connect(re.sub(r"/[^/?]+(\?|$)", f"/{name}\\1", url, count=1))


def rows(conn, sql: str) -> dict[str, dict]:
    cur = conn.execute(sql)
    cols = [d.name for d in cur.description]
    return {str(r[0]): dict(zip(cols, r)) for r in cur}


def diff_fields(base: dict, rev: dict, fields) -> dict[str, tuple]:
    return {f: (base.get(f), rev.get(f)) for f in fields if base.get(f) != rev.get(f)}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", required=True, help="side database with the baseline dump")
    ap.add_argument("--review", required=True, help="side database with the reviewer's dump")
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--out", type=pathlib.Path, default=pathlib.Path("../../data/review"))
    args = ap.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    tag = args.review

    with side_conn(args.base) as b, side_conn(args.review) as r:
        q_brands = "select id::text, * from brands"
        bb, rb = rows(b, q_brands), rows(r, q_brands)
        q_man = "select id::text, * from manufacturers"
        bm, rm = rows(b, q_man), rows(r, q_man)
        q_al = "select id::text, brand_id::text, raw_text, source_chain from brand_aliases"
        ba, ra = rows(b, q_al), rows(r, q_al)
        q_s = "select id::text, brand_id::text, raw_string from silver_products"
        bs, rs = rows(b, q_s), rows(r, q_s)

    report = {"stale": [], "assets": [], "deleted_brands": [], "deleted_aliases": [], "duplicates": [],
              "moved_silver": [], "applied": []}
    with db.connect() as m:
        mb = rows(m, q_brands)
        # manufacturers and brands the reviewer added
        for mid in sorted(set(rm) - set(bm)):
            if not m.execute("select 1 from manufacturers where id = %s", (mid,)).fetchone():
                x = rm[mid]
                m.execute("""insert into manufacturers (id, name, name_en, country, website_url, logo_url, gs1_prefix, notes)
                             values (%s,%s,%s,%s,%s,%s,%s,%s)""",
                          (mid, x["name"], x["name_en"], x["country"], x["website_url"], x["logo_url"], x["gs1_prefix"],
                           x["notes"]))
                report["applied"].append(f"manufacturer added: {x['name']} / {x['name_en']}")
        for bid in sorted(set(rb) - set(bb)):
            x = rb[bid]
            if bid not in mb:
                m.execute(f"""insert into brands (id, {", ".join(BRAND_FIELDS)}) values (%s, {", ".join(["%s"] * len(BRAND_FIELDS))})""",
                          (bid, *[x[f] for f in BRAND_FIELDS]))
                report["applied"].append(f"brand added: {x['canonical_name']} / {x['canonical_name_en']}")
            if any(x[f] for f in ASSET_FIELDS):
                report["assets"].append({"brand_id": bid, "name": x["canonical_name_en"],
                                         **{f: x[f] for f in ASSET_FIELDS if x[f]}})
        report["deleted_brands"] = [{"id": k, "name": bb[k]["canonical_name"]} for k in set(bb) - set(rb)]

        # changed brand fields
        for bid in sorted(set(rb) & set(bb)):
            ch = diff_fields(bb[bid], rb[bid], BRAND_FIELDS)
            assets = diff_fields(bb[bid], rb[bid], ASSET_FIELDS)
            if assets:
                report["assets"].append({"brand_id": bid, "name": rb[bid]["canonical_name_en"],
                                         **{f: new for f, (_, new) in assets.items()}})
            if "REVIEW: duplicate of" in (rb[bid]["notes"] or ""):
                report["duplicates"].append({"id": bid, "name": rb[bid]["canonical_name"], "notes": rb[bid]["notes"]})
            if bid not in mb:
                if ch:  # merged or deleted here after the baseline; untouched ones aren't news
                    report["stale"].append(f"brand {rb[bid]['canonical_name']} ({bid}) is gone here, "
                                           f"review changed {', '.join(ch)}")
                continue
            for f, (old, new) in ch.items():
                if mb[bid][f] == new:
                    continue
                # releases are cumulative: a note the reviewer only appended to
                # since we applied the previous one is still theirs to extend
                appended = f in ("notes", "description") and mb[bid][f] and (new or "").startswith(mb[bid][f])
                if mb[bid][f] != old and not appended:
                    report["stale"].append(f"brand {rb[bid]['canonical_name']} {f}: is {mb[bid][f]!r} here, "
                                           f"baseline {old!r}, review {new!r}")
                    continue
                m.execute(f"update brands set {f} = %s where id = %s", (new, bid))
                if f in ("canonical_name", "canonical_name_en") and old:
                    m.execute("""insert into brand_aliases (brand_id, raw_text) values (%s, %s)
                                 on conflict (raw_text) do nothing""", (bid, old[:120]))
                report["applied"].append(f"brand {rb[bid]['canonical_name']} {f}")

        # aliases
        for aid in set(ra) - set(ba):
            x = ra[aid]
            m.execute("""insert into brand_aliases (brand_id, raw_text, source_chain) values (%s, %s, %s)
                         on conflict (raw_text) do nothing""", (x["brand_id"], x["raw_text"], x["source_chain"]))
            report["applied"].append(f"alias {x['raw_text']!r}")
        report["deleted_aliases"] = [ba[k] for k in set(ba) - set(ra)]

        # silver brand moves
        ms = {sid: bid for sid, bid in m.execute(
            "select id::text, brand_id::text from silver_products where id::text = any(%s)",
            ([k for k in rs if k in bs and rs[k]["brand_id"] != bs[k]["brand_id"]],)).fetchall()}
        touched = set()
        live_brands = {b for (b,) in m.execute("select id::text from brands where id::text = any(%s)",
                                               ([rs[k]["brand_id"] for k in ms if rs[k]["brand_id"]],)).fetchall()}
        for sid, now in ms.items():
            old, new = bs[sid]["brand_id"], rs[sid]["brand_id"]
            if now == new:
                continue
            if now != old:
                report["stale"].append(f"silver {sid} {rs[sid]['raw_string']!r}: brand changed here since the baseline")
                continue
            # merged or deleted here since the baseline (an emptied brand goes)
            if new and new not in live_brands:
                report["stale"].append(f"silver {sid} {rs[sid]['raw_string']!r}: target brand "
                                       f"{rb.get(new, {}).get('canonical_name', new)} no longer exists here")
                continue
            m.execute("update silver_products set brand_id = %s, brand_status = 'matched' where id = %s", (new, sid))
            report["moved_silver"].append(sid)
            touched |= {old, new} - {None}
        gold = m.execute("""update gold_products gp set brand_id = x.b from (
                select l.gold_product_id g, min(s.brand_id::text)::uuid b
                from silver_products_gold_product l join silver_products s on s.id = l.silver_product_id
                group by 1 having count(distinct s.brand_id) = 1 and count(*) = count(s.brand_id)) x
              where gp.id = x.g and gp.brand_id is distinct from x.b and x.b::text = any(%s)""",
                         (list(touched),)).rowcount

        print(f"applied: {len(report['applied'])} brand/maker/alias changes, {len(report['moved_silver'])} silver moves, "
              f"{gold} gold products followed their members")
        print(f"stale: {len(report['stale'])}; logos/images to check: {len(report['assets'])}; "
              f"duplicates noted: {len(report['duplicates'])}; deleted brands: {len(report['deleted_brands'])}, "
              f"aliases: {len(report['deleted_aliases'])}")
        for s in report["stale"][:30]:
            print("  stale:", s)
        if args.apply:
            m.commit()
            (args.out / f"{tag}.report.json").write_text(json.dumps(report, ensure_ascii=False, indent=1, default=str))
            (args.out / f"{tag}.moved_silver.txt").write_text("\n".join(report["moved_silver"]))
            print(f"written; report in {args.out}/{tag}.report.json")
        else:
            m.rollback()
            print("dry run: nothing written (--apply to write)")


if __name__ == "__main__":
    main()
