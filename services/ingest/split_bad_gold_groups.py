"""Split bad gold groups (2026-09-30): for each gold product whose members
mix brand families, sizes or departments, have a cross-chain price spread
above 2x, or form a catch-all bucket (7+ rows, over two per chain), keep the majority part
(single packs preferred) and unlink the rest so the next sync re-matches
them. Dry run writes data/logs/split_bad_gold_groups_dryrun.json.

    PYTHONPATH=. uv run python split_bad_gold_groups.py [--apply]
"""
import collections, json, re, statistics, sys
from datetime import datetime, timezone
from pathlib import Path
import db
from sets import giftish, plain, set_kind, stated_size

APPLY = "--apply" in sys.argv
# a catch-all bucket: 7+ rows and more than two per chain on average. A
# product sold at every chain has 7+ rows but one or two per chain (a
# short-dated copy, a reworded duplicate), so the row count alone split the
# most widely sold products every morning
BIG = 7


KG = "(1000.000,g,1)"


def size_keys(ms) -> list[str | None]:
    """Each member's size key for the size check: index 4 is
    "(value,unit,pack)", index 10 says the listing states no size.

    Goods sold by weight: a listing with no size counts as 1 kg beside a real
    1 kg one (KAM's "ДОМАТ" vs Vero's "ДОМАТ КГ", Vero's "КАШКАВАЛ ... ВАКУМ"
    vs Ramstore's "... КГ"). Looser than build_gold_products._size_keys
    (unbranded only) on purpose: these merges already exist and the bare-КГ
    backfill (2026-10-09) gave only one side its 1000 g; the price check
    still catches a piece priced against a kg.

    Otherwise a listing with no size is a gap, not a conflict (gold_audit's
    rule): it is None and never splits a group. When the parser learned
    counts for one chain's wipes and diapers (2026-11-12), their siblings that
    print no count ("СТЕГАЧИ ЗА КОСА" beside "... 1/18") would have been
    unlinked the next morning."""
    kg = any(m[4] == KG for m in ms)
    return [(KG if kg else None) if m[10] else m[4] for m in ms]


def price_vouched(ms) -> bool:
    """One brand family and one stated size on every member: a price gap is
    then the chains' pricing, not a wrong merge. Dim sells Milka Leo Go 48 g
    at 25 against 38-50 elsewhere, Marlenka 800 g at 389 and 769 at two
    stores, and the price rule split those every morning (2026-11-12). The
    rule still checks unbranded and sizeless groups (a brush beside a gift
    set, one mask beside a box of ten)."""
    return all(m[3] for m in ms) and len({m[3] for m in ms}) == 1 \
        and all(m[4] is not None for m in ms) and len({m[4] for m in ms}) == 1


def is_bucket(ms) -> bool:
    return len(ms) >= BIG and len(ms) > 2 * len({m[7] for m in ms})


MULTI = re.compile(r"\d+\s?\+\s?\d+|гратис|gratis|\*\s?\d|(?<![\d/])[2-9]\s?/\s?1(?!\d)|(?<!\w)(сет|set)(?!\w)|(?<!\d)[2-9]\s?[xхXХ]\s?\d{2,3}(?!\d)|[xх]\s?\d+\s?(г|гр|мл|л|g|ml)", re.I)


def main() -> None:
    with db.connect() as c:
        c.execute("select set_config('smetka.actor_id','9df8c26c-fcb8-4988-b061-c797610e0a92',false), set_config('smetka.actor_provider','',false), set_config('smetka.actor_model','',false)")
        rows = c.execute("""
          with px as (select distinct on (r.silver_product_id) r.silver_product_id sid, coalesce(pp.regular_price, pp.price) p
                      from raw_products r join prices pp on pp.raw_product_id = r.id join price_stores ps on ps.price_id = pp.id
                      where r.silver_product_id in (select silver_product_id from silver_products_gold_product)
                      order by r.silver_product_id, ps.last_seen desc)
          select l.id, l.gold_product_id, s.id, (select coalesce(b.manufacturer_id, b.id) from brands b where b.id=s.brand_id),
                 (s.size_value, s.size_unit, s.package_size)::text,
                 -- the department, not the subcategory: multi-chain-merge blocks
                 -- by department because chains file one product in sibling
                 -- subcategories; gold keeps the majority category
                 (select coalesce(cat.parent_id, cat.id) from categories cat where cat.id = s.category_id),
                 case when px.p > 5 then px.p end, ch.name, s.raw_string, gp.canonical_name,
                 s.size_value is null and s.unit_type is null, l.source
          from silver_products_gold_product l join silver_products s on s.id=l.silver_product_id
          join chains ch on ch.id=s.chain_id join gold_products gp on gp.id=l.gold_product_id
          left join px on px.sid=s.id
          where l.gold_product_id in (select gold_product_id from silver_products_gold_product group by 1 having count(*)>1)
            -- a person already approved these: merges reviewed one by one, and
            -- gold products marked ok on /admin/review — never split them
            and l.gold_product_id not in (select keeper_gold_product_id from gold_merge_candidates
                                          where status = 'approved' and keeper_gold_product_id is not null)
            and l.gold_product_id not in (select product_id from quality_reviews where layer = 'gold' and verdict = 'ok')""").fetchall()
        groups = collections.defaultdict(list)
        for r in rows: groups[r[1]].append(r)
        for g, ms in groups.items():
            groups[g] = [(*m[:4], k, *m[5:]) for m, k in zip(ms, size_keys(ms))]

        detach, report, reasons = [], [], collections.Counter()
        for g, ms in groups.items():
            why = []
            if len({m[3] for m in ms if m[3]}) > 1: why.append("brands")
            if len({m[4] for m in ms if m[4] is not None}) > 1: why.append("size")
            if len({m[5] for m in ms}) > 1: why.append("category")
            ps = [m[6] for m in ms if m[6]]
            if len(ps) >= 2 and max(ps) / min(ps) > 2 and not price_vouched(ms): why.append("price")
            if is_bucket(ms): why.append("big")
            # a set beside the plain product (sets.py): Finlandia 0.7 л with
            # a "+ 2* ШВЕПС" bundle, Nescafé with a free cup
            if any(set_kind(m[8]) for m in ms) and any(plain(m[8]) for m in ms): why.append("set")
            if not why: continue
            keep = ms
            for idx in (3, 4, 5):
                vals = [m[idx] for m in keep if m[idx] is not None]
                if vals:
                    cnt = collections.Counter(vals)
                    if idx == 4:
                        # ties: prefer a single over a pack; a listing with no size stays
                        mode = max(cnt, key=lambda k: (cnt[k], k.endswith(",1)")))
                    else:
                        mode = cnt.most_common(1)[0][0]
                    keep = [m for m in keep if m[idx] is None or m[idx] == mode]
            if "set" in why:
                # the side the gold's own name describes stays. Beside a set, a
                # plain listing with no size stays too: Zegin's "NIVEA
                # 93390-00827 MEN HERO" is the set by its code
                keep = [m for m in keep if not set_kind(m[8]) and not giftish(m[8])] if plain(ms[0][9]) else \
                    [m for m in keep if not plain(m[8]) or not stated_size(m[8])]
            if "price" in why:
                single = [m for m in keep if not MULTI.search(m[8])]
                if single and len(single) < len(keep): keep = single
            ps = [float(m[6]) for m in keep if m[6]]
            if len(ps) >= 2:
                med = statistics.median(ps)
                keep = [m for m in keep if not m[6] or med / 1.8 <= float(m[6]) <= med * 1.8]
            if "big" in why and is_bucket(keep):
                # a catch-all bucket: nothing is trustworthy, keep only the first-linked row
                keep = keep[:1]
            if not keep: keep = ms[:1]
            kid = {m[0] for m in keep}
            # a link a person (or a reviewed fix) set by hand stays: Ramstore's
            # Nivea balm + deo set and Vero's Tofifi "5/1" were unlinked by
            # size/price the morning after they were placed (2026-11-05)
            out = [m for m in ms if m[0] not in kid and m[11] != "manual"]
            if out:
                for w in why: reasons[w] += 1
                detach += [m[0] for m in out]
                report.append({"gold": ms[0][9], "why": why, "keep": [f"{m[7]}:{m[8]}" for m in keep],
                               "unlink": [f"{m[7]}:{m[8]}" for m in out]})
        print(f"{len(report)} gold group(s) to split, {len(detach)} link(s) to remove; reasons {dict(reasons)}")
        if not APPLY:
            import random; random.seed(3)
            for r in random.sample(report, min(25, len(report))):
                print(f"\n[{','.join(r['why'])}] {r['gold']}\n  keep:   {' ¦ '.join(r['keep'])[:230]}\n  unlink: {' ¦ '.join(r['unlink'])[:230]}")
            Path(str(Path(__file__).resolve().parents[2] / 'data' / 'logs' / 'split_bad_gold_groups_dryrun.json')).write_text(json.dumps(report, ensure_ascii=False, indent=1))
            sys.exit()
        c.execute("delete from silver_products_gold_product where id = any(%s)", (detach,))
        # an emptied product's barcodes follow the listing that carries them
        # (gold_product_barcodes, 2026-11-05); any left without one go
        c.execute("""update gold_product_barcodes gb set gold_product_id = l.gold_product_id
                     from silver_products s join silver_products_gold_product l on l.silver_product_id = s.id
                     where s.barcode = gb.barcode
                       and not exists (select 1 from silver_products_gold_product x where x.gold_product_id = gb.gold_product_id)""")
        c.execute("""delete from gold_product_barcodes gb
                     where not exists (select 1 from silver_products_gold_product x where x.gold_product_id = gb.gold_product_id)""")
        gone = c.execute("delete from gold_products gp where not exists (select 1 from silver_products_gold_product l where l.gold_product_id=gp.id) returning id").rowcount
        c.commit()
    out = Path(__file__).resolve().parents[2] / "data" / "logs" / f"gold_groups_split_{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')}.json"
    out.write_text(json.dumps(report, ensure_ascii=False, indent=1))
    print(f"removed {len(detach)} link(s), {gone} emptied gold product(s) deleted; log {out}")


if __name__ == "__main__":
    main()
