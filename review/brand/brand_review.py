"""Brand-by-brand review (review/brand/README.md).

    cd services/ingest
    PYTHONPATH=. uv run python ../../review/brand/brand_review.py dump "Becutan" > /tmp/x.txt
    PYTHONPATH=. uv run python ../../review/brand/brand_review.py apply ../../review/brand/ops/001_becutan.json [--dry-run]

dump: the brand's page fields (names, site, logo, texts EN/MK/SQ, maker),
then every released or pending gold product with its listings, grouped by
category, and hints: golds with the same size whose names are near-equal
(duplicate candidates), golds whose listings disagree on size or brand
(split candidates).

apply: an ops JSON, all in one transaction, revert data written next to it
(<ops>_revert.json):
  {"brand": "<brand id>",
   "set":    {"website_url": ..., "logo_url": ..., "logo_on_dark": ..., "notes": ...},
   "text":   {"en": "...", "mk": "...", "sq": "..."},        # descriptions
   "names":  {"en": "...", "mk": "...", "sq": "..."},        # translation names (optional)
   "merge":  [["<keep gold id/prefix>", ["<gold>", ...]], ...],
   "split":  [["<gold>", ["<silver id/prefix>", ...], "note"], ...],   # listed silver leave together
   "move":   [["<silver>", "<to gold>"], ...],      # one listing to another gold (never empties one)
   "link":   [["<silver with no gold>", "<gold>"], ...],
   "rename": [["<gold>", "MK name", "EN name"], ...],
   "images": [["<gold>", "<image url>", "<source: page or the image url itself>", "brand_site"|"url"], ...]}
Look at a photo before using it for several golds: packs often print a count or size.
Gold and silver ids may be given as 8-char prefixes (must be unique).
"""
from __future__ import annotations

import json
import re
import sys
from collections import defaultdict
from difflib import SequenceMatcher
from pathlib import Path

import db
from build_gold_products import recompute_gold_attributes, record_rejected_pair
from gold_images import add_gold_image, move_gold_images


def brand_row(conn, key: str):
    rows = conn.execute(
        """select id::text, canonical_name, canonical_name_en, website_url, logo_url, logo_on_dark, image_url,
                  logo_source_url, description, notes, manufacturer_id::text, private_label_chain_id::text
           from brands where id::text = %s or canonical_name = %s or canonical_name_en = %s""",
        (key, key, key),
    ).fetchall()
    if len(rows) != 1:
        raise SystemExit(f"{key!r}: {len(rows)} brands")
    return rows[0]


def norm(s: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^\w ]", " ", (s or "").lower())).strip()


def dump(key: str) -> None:
    with db.connect() as conn:
        b = brand_row(conn, key)
        bid = b[0]
        print(f"BRAND {bid}  {b[1]} / {b[2]}")
        print(f"  website {b[3]}\n  logo {b[4]} on_dark={b[5]}\n  image {b[6]}\n  logo_source {b[7]}")
        print(f"  notes {b[9]}")
        if b[10]:
            m = conn.execute("select name, name_en, country, website_url from manufacturers where id = %s", (b[10],)).fetchone()
            print(f"  maker {m}")
        if b[11]:
            print(f"  PRIVATE LABEL of chain {b[11]}")
        print(f"  text en: {b[8]}")
        for loc, name, desc in conn.execute(
            "select locale, name, description from brand_translations where brand_id = %s order by locale", (bid,)
        ):
            print(f"  text {loc} [{name}]: {desc}")
        al = conn.execute("select raw_text from brand_aliases where brand_id = %s order by 1", (bid,)).fetchall()
        print("  aliases: " + " | ".join(a[0] for a in al))

        golds = conn.execute(
            """select g.id::text, g.canonical_name, g.canonical_name_en, g.size_value, g.size_unit, g.package_size,
                      g.variant, g.status, g.image_url is not null, c.name,
                      (select count(*) from gold_product_images i where i.gold_product_id = g.id)
               from gold_products g left join categories c on c.id = g.category_id
               where g.brand_id = %s order by c.name nulls last, g.canonical_name""",
            (bid,),
        ).fetchall()
        mem = defaultdict(list)
        for gid, sid, ch, raw, sv, su, ps, sb in conn.execute(
            """select l.gold_product_id::text, s.id::text, c.slug, s.raw_string, s.size_value, s.size_unit, s.package_size,
                      s.brand_id::text
               from silver_products_gold_product l join silver_products s on s.id = l.silver_product_id
               join chains c on c.id = s.chain_id
               join gold_products g on g.id = l.gold_product_id
               where g.brand_id = %s order by c.slug""",
            (bid,),
        ):
            mem[gid].append((sid, ch, raw, sv, su, ps, sb))
        # listings of this brand sitting in a gold of another brand / no gold
        stray = conn.execute(
            """select s.id::text, c.slug, s.raw_string, g.id::text, g.canonical_name, gb.canonical_name_en
               from silver_products s join chains c on c.id = s.chain_id
               left join silver_products_gold_product l on l.silver_product_id = s.id
               left join gold_products g on g.id = l.gold_product_id
               left join brands gb on gb.id = g.brand_id
               where s.brand_id = %s and (g.id is null or g.brand_id is distinct from s.brand_id)""",
            (bid,),
        ).fetchall()

        n_img = sum(1 for g in golds if g[8])
        print(f"\n{len(golds)} gold ({sum(1 for g in golds if g[7] == 'released')} released), {n_img} with image\n")
        cat = None
        for g in golds:
            if g[9] != cat:
                cat = g[9]
                print(f"## {cat}")
            size = f"{g[3] or ''}{g[4] or ''}" + (f" x{g[5]}" if g[5] and g[5] != 1 else "")
            flag = "" if g[7] == "released" else f" [{g[7]}]"
            img = f"img{g[10]}" if g[8] else "NOIMG"
            print(f"{g[0][:8]} {g[1]} | {g[2]} | {size} | {img}{flag}")
            ms = mem[g[0]]
            sizes = {(m[3], m[4], m[5] or 1) for m in ms if m[3] is not None}
            brands = {m[6] for m in ms}
            warn = []
            if len(sizes) > 1:
                warn.append("SIZES " + ",".join(f"{v}{u}x{p}" for v, u, p in sizes))
            if len(brands) > 1:
                warn.append("BRANDS")
            if warn:
                print("    !! " + " ".join(warn))
            for sid, ch, raw, sv, su, ps, sb in ms:
                print(f"    {sid[:8]} {ch}: {raw}" + ("" if sb == bid else "  (other brand)"))

        print("\n## duplicate candidates (same size, similar name)")
        by_size = defaultdict(list)
        for g in golds:
            by_size[(g[3], g[4], g[5] or 1)].append(g)
        for gs in by_size.values():
            for i in range(len(gs)):
                for j in range(i + 1, len(gs)):
                    a, c = norm(gs[i][1]), norm(gs[j][1])
                    r = SequenceMatcher(None, a, c).ratio()
                    if r >= 0.85:
                        print(f"  {r:.2f} {gs[i][0][:8]} {gs[i][1]}  <>  {gs[j][0][:8]} {gs[j][1]}")

        print(f"\n## this brand's listings in another brand's gold or none ({len(stray)})")
        for sid, ch, raw, gid, gname, gb in stray:
            print(f"  {sid[:8]} {ch}: {raw}  -> {gid[:8] if gid else 'NO GOLD'} {gname or ''} [{gb or ''}]")


def resolve(conn, table: str, key: str) -> str:
    if len(key) == 36:
        return key
    rows = conn.execute(f"select id::text from {table} where id::text like %s", (key + "%",)).fetchall()
    if len(rows) != 1:
        raise SystemExit(f"{table} {key}: {len(rows)} matches")
    return rows[0][0]


def merge_gold(conn, keep: str, gone: str) -> None:
    """The admin API's mergeGold (gold-links.helpers.ts), no size guard: a
    person's decision. Listings, barcodes, images, suggestions, dietary,
    user stats, receipt lines and notifications move to the keeper; a
    released product merged into a pending one keeps the keeper live."""
    q = conn.execute
    q("update silver_products_gold_product set gold_product_id = %s where gold_product_id = %s", (keep, gone))
    q("""delete from gold_product_barcodes f where f.gold_product_id = %s and exists
         (select 1 from gold_product_barcodes k where k.gold_product_id = %s and k.barcode = f.barcode)""", (gone, keep))
    q("update gold_product_barcodes set gold_product_id = %s where gold_product_id = %s", (keep, gone))
    with conn.cursor() as cur:
        move_gold_images(cur, gone, keep)
    q("""update gold_image_suggestions f set gold_product_id = %s where f.gold_product_id = %s and not exists
         (select 1 from gold_image_suggestions k where k.gold_product_id = %s and k.source_url = f.source_url)""", (keep, gone, keep))
    q("""update gold_product_dietary set gold_product_id = %s where gold_product_id = %s and not exists
         (select 1 from gold_product_dietary k where k.gold_product_id = %s)""", (keep, gone, keep))
    q("""delete from user_product_stats f where f.gold_product_id = %s and exists
         (select 1 from user_product_stats k where k.gold_product_id = %s and k.user_id = f.user_id)""", (gone, keep))
    for t in ("user_product_stats", "receipt_lines", "notification_log"):
        q(f"update {t} set gold_product_id = %s where gold_product_id = %s", (keep, gone))
    q("update gold_merge_candidates set keeper_gold_product_id = %s where keeper_gold_product_id = %s", (keep, gone))
    q("""update gold_products k set status = 'released', release_blockers = null,
           released_at = coalesce(k.released_at, m.released_at, now())
         from gold_products m where k.id = %s and m.id = %s and m.status = 'released' and k.status <> 'released'""", (keep, gone))
    q("delete from gold_products where id = %s", (gone,))


def gname(conn, gid: str) -> str:
    return conn.execute("select canonical_name from gold_products where id = %s", (gid,)).fetchone()[0]


def apply(path: str, dry: bool) -> None:
    ops = json.loads(Path(path).read_text())
    revert: dict = {"brand": None, "translations": [], "gold": [], "links": [], "merged": [], "images": []}
    with db.connect() as conn:
        bid = brand_row(conn, ops["brand"])[0]
        cols = ["canonical_name", "canonical_name_en", "website_url", "logo_url", "logo_on_dark", "image_url",
                "logo_source_url", "description", "notes", "manufacturer_id"]
        before = conn.execute(f"select {', '.join(c + '::text' for c in cols)} from brands where id = %s", (bid,)).fetchone()
        revert["brand"] = {"id": bid, **dict(zip(cols, before))}
        revert["translations"] = [list(r) for r in conn.execute(
            "select locale::text, name, description from brand_translations where brand_id = %s", (bid,))]

        sets = dict(ops.get("set", {}))
        text = ops.get("text", {})
        if "en" in text:
            sets["description"] = text["en"]
        if "en" in ops.get("names", {}):
            sets["canonical_name_en"] = ops["names"]["en"]
        for col, val in sets.items():
            if col not in cols:
                raise SystemExit(f"unknown brand column {col}")
            conn.execute(f"update brands set {col} = %s where id = %s", (val, bid))
            print(f"brand.{col} = {str(val)[:90]}")
        for loc in ("mk", "sq"):
            desc, name = text.get(loc), ops.get("names", {}).get(loc)
            if desc is None and name is None:
                continue
            conn.execute(
                """insert into brand_translations (brand_id, locale, name, description) values (%s, %s, %s, %s)
                   on conflict (brand_id, locale) do update set
                     name = coalesce(excluded.name, brand_translations.name),
                     description = coalesce(excluded.description, brand_translations.description)""",
                (bid, loc, name, desc),
            )
            print(f"brand text {loc}: {(desc or name)[:90]}")

        for silver, to in ops.get("move", []):
            silver, to = resolve(conn, "silver_products", silver), resolve(conn, "gold_products", to)
            frm = conn.execute("select gold_product_id::text from silver_products_gold_product where silver_product_id = %s",
                               (silver,)).fetchone()[0]
            n = conn.execute("select count(*) from silver_products_gold_product where gold_product_id = %s", (frm,)).fetchone()[0]
            if n < 2:
                raise SystemExit(f"move {silver[:8]}: last listing of {frm[:8]}; merge instead")
            conn.execute("""update silver_products_gold_product set gold_product_id = %s, source = 'manual',
                              previous_gold_product_id = %s, moved_at = now() where silver_product_id = %s""", (to, frm, silver))
            recompute_gold_attributes(conn, frm)
            recompute_gold_attributes(conn, to)
            revert["links"].append({"silver": silver, "from": frm, "to": to})
            raw = conn.execute("select raw_string from silver_products where id = %s", (silver,)).fetchone()[0]
            print(f"move {raw}: {gname(conn, frm)} -> {gname(conn, to)}")

        for silver, to in ops.get("link", []):
            silver, to = resolve(conn, "silver_products", silver), resolve(conn, "gold_products", to)
            conn.execute("""insert into silver_products_gold_product (gold_product_id, silver_product_id, confidence, source)
                            values (%s, %s, 1, 'manual')""", (to, silver))
            recompute_gold_attributes(conn, to)
            revert["links"].append({"silver": silver, "from": None, "to": to})
            print(f"link {silver[:8]} -> {gname(conn, to)}")

        for keep, others in ops.get("merge", []):
            keep = resolve(conn, "gold_products", keep)
            for o in others:
                o = resolve(conn, "gold_products", o)
                revert["merged"].append({"keep": keep, "gone": o, "name": gname(conn, o), "members": [r[0] for r in conn.execute(
                    "select silver_product_id::text from silver_products_gold_product where gold_product_id = %s", (o,))]})
                print(f"merge {gname(conn, o)} -> {gname(conn, keep)}")
                merge_gold(conn, keep, o)
            recompute_gold_attributes(conn, keep)

        for gold, silvers, *note in ops.get("split", []):
            gold = resolve(conn, "gold_products", gold)
            silvers = [resolve(conn, "silver_products", s) for s in silvers]
            members = {r[0] for r in conn.execute(
                "select silver_product_id::text from silver_products_gold_product where gold_product_id = %s", (gold,))}
            if not set(silvers) <= members or len(silvers) >= len(members):
                raise SystemExit(f"split {gold[:8]}: listings not all members, or all of them")
            new = conn.execute(
                """insert into gold_products (brand_id, category_id, variant, size_value, size_unit, unit_type, package_size,
                     sale_type, canonical_name, canonical_name_en, status, released_at)
                   select s.brand_id, s.category_id, s.variant, s.size_value, s.size_unit, s.unit_type, coalesce(s.package_size, 1),
                     s.sale_type, s.canonical_name, s.canonical_name_en, g.status, case when g.status = 'released' then now() end
                   from silver_products s, gold_products g where s.id = %s and g.id = %s returning id::text""",
                (silvers[0], gold),
            ).fetchone()[0]
            conn.execute(
                """update silver_products_gold_product set gold_product_id = %s, source = 'manual',
                     previous_gold_product_id = %s, moved_at = now()
                   where gold_product_id = %s and silver_product_id = any(%s::uuid[])""",
                (new, gold, gold, silvers),
            )
            record_rejected_pair(conn, gold, new)
            recompute_gold_attributes(conn, gold)
            recompute_gold_attributes(conn, new)
            revert["links"].append({"from": gold, "new": new, "silver": silvers})
            name = conn.execute("select canonical_name from gold_products where id = %s", (new,)).fetchone()[0]
            print(f"split {gold[:8]}: {len(silvers)} -> new {new[:8]} {name}  {note[0] if note else ''}")

        for gold, mk, en in ops.get("rename", []):
            gold = resolve(conn, "gold_products", gold)
            old = conn.execute("select canonical_name, canonical_name_en from gold_products where id = %s", (gold,)).fetchone()
            revert["gold"].append({"id": gold, "canonical_name": old[0], "canonical_name_en": old[1]})
            conn.execute("update gold_products set canonical_name = %s, canonical_name_en = %s where id = %s", (mk, en, gold))
            print(f"rename {gold[:8]}: {old[0]} -> {mk}")

        for gold, url, source_url, *src in ops.get("images", []):
            gold = resolve(conn, "gold_products", gold)
            if not add_gold_image(conn, gold, url, src[0] if src else "url", source_url=source_url):
                print(f"  image NOT added to {gold[:8]}")
            revert["images"].append({"gold": gold, "url": url})
            print(f"image {gold[:8]} {url[:80]}")

        if dry:
            conn.rollback()
            print("dry run: rolled back")
        else:
            conn.commit()
            Path(path.replace(".json", "_revert.json")).write_text(json.dumps(revert, ensure_ascii=False, indent=1))
            print("applied; revert data saved")


if __name__ == "__main__":
    if sys.argv[1] == "dump":
        dump(sys.argv[2])
    elif sys.argv[1] == "apply":
        apply(sys.argv[2], "--dry-run" in sys.argv)
