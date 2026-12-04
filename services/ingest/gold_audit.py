"""Read-only audit of multi-chain gold products: do their listings' own texts
contradict each other? No model calls; nothing is written to the database.

    uv run gold_audit.py --sample 400            # random multi-chain gold products
    uv run gold_audit.py --known-good            # products a person confirmed: every flag here is a false one
    uv run gold_audit.py --ids FILE              # these gold ids

Checks, each comparing facts both listings state (a fact one listing leaves
out is a gap, never a conflict):
  variant   cross-chain rules gold already uses (variant_guard: flavour, colour,
            gender, set vs single, brand lines...)
  code      different manufacturer article numbers (Nivea 80052 vs 95784). A
            5-6 digit number counts as one only if it appears at 2+ chains on
            listings of a single brand; a chain's own stock number (Spar
            550332) appears at one chain and is ignored
  size      sizes in one unit more than 10% apart, or different pack counts
  brand     a member's brand appears nowhere in its own listing text (silver
            error; reported, not a reason to split)

Writes data/logs/gold_audit_<stamp>.md and .json.
"""

import argparse
import json
import random
import re
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

import db
import variant_guard as vg
from build_gold_products import _BRAND_FAMILY, SilverItem, _listing, load_brand_families

LOGS = Path(__file__).resolve().parents[2] / "data" / "logs"
_CODE = re.compile(r"(?<![\d.,/-])(\d{5,6})(?![\d.,%])(?!\s*(?:г|гр|кг|мл|л|g|gr|kg|ml|l|ком|kom|пар)(?![a-zа-ш]))", re.I)


def raw_codes(raw: str) -> set[str]:
    return set(_CODE.findall(raw))


def code_index(conn) -> set[str]:
    """Numbers that behave like manufacturer codes: on listings of one brand
    at 2+ chains, and on no other brand's. Unbranded rows don't count (a
    Viola bib shares Spar's stock number 551075 by chance)."""
    chains: dict[str, dict[str, set[str]]] = defaultdict(lambda: defaultdict(set))
    for chain, raw, brand in conn.execute(
            "select chain_id::text, raw_string, brand_id::text from silver_products where raw_string ~ '\\d{5,6}' and brand_id is not null"):
        for code in raw_codes(raw):
            chains[code][brand].add(chain)
    return {c for c, by_brand in chains.items() if len(by_brand) == 1 and len(next(iter(by_brand.values()))) >= 2}


def brand_phrases(conn) -> dict[str, list[tuple[tuple[str, ...], str]]]:
    """first folded token -> (phrase tokens, brand id) for every brand name
    and alias of 4+ letters, to spot a listing that names another brand"""
    out: dict[str, list[tuple[tuple[str, ...], str]]] = defaultdict(list)
    for bid, name in conn.execute(
            """select id::text, canonical_name from brands union select id::text, canonical_name_en from brands where canonical_name_en is not null
               union select brand_id::text, raw_text from brand_aliases"""):
        toks = tuple(vg.tokens(name or ""))
        if toks and len("".join(toks)) >= 4 and not all(t.isdigit() for t in toks):
            out[toks[0]].append((toks, bid))
    return out


def named_brands(raw: str, phrases) -> set[str]:
    toks = vg.tokens(raw)
    found = set()
    for i, t in enumerate(toks):
        for ph, bid in phrases.get(t, ()):
            if tuple(toks[i:i + len(ph)]) == ph:
                found.add(bid)
    return found


def _size(m) -> tuple | None:
    if m["size_value"] is None or not m["size_unit"]:
        return None
    return (m["size_unit"], float(m["size_value"]))


def audit_product(members: list[dict], codes: set[str], phrases=None) -> list[dict]:
    flags = []
    # variant / brand-line rules, as gold applies them
    items = [SilverItem(id=m["id"], chain_id=m["chain_id"], raw_string=m["raw"], category_id="", unit_type=None,
                        size_value=None, size_unit=None, package_size=1, brand_id=m["brand_id"], brand_raw=None,
                        sale_type="") for m in members]
    groups = vg.split_cross_chain([_listing(i) for i in items])
    if len(groups) > 1:
        flags.append({"check": "variant", "odd": [members[k]["raw"] for g in groups[1:] for k in g]})
    # article codes
    have = [(m, raw_codes(m["raw"]) & codes) for m in members]
    have = [(m, c) for m, c in have if c]
    for i, (a, ca) in enumerate(have):
        for b, cb in have[i + 1:]:
            if a["chain_id"] != b["chain_id"] and not (ca & cb):
                flags.append({"check": "code", "odd": [f"{a['raw']} [{','.join(sorted(ca))}]", f"{b['raw']} [{','.join(sorted(cb))}]"]})
                break
        else:
            continue
        break
    # sizes and pack counts
    sizes = [(m, _size(m)) for m in members]
    sized = [(m, s) for m, s in sizes if s]
    for i, (a, sa) in enumerate(sized):
        bad = next((b for b, sb in sized[i + 1:] if sa[0] == sb[0] and max(sa[1], sb[1]) > 1.1 * min(sa[1], sb[1])), None)
        if bad:
            flags.append({"check": "size", "odd": [f"{a['raw']} [{sa[1]:g}{sa[0]}]", f"{bad['raw']} [{float(bad['size_value']):g}{bad['size_unit']}]"]})
            break
    packs = {m["package_size"] for m in members if m["package_size"]}
    if len(packs) > 1:
        flags.append({"check": "size", "odd": [f"{m['raw']} [pack {m['package_size']}]" for m in members]})
    # brand: the text doesn't name the member's brand but names another one
    # (outside its maker family): "ВОЧНА ДОЛИНА ЈАБОЛКО" filed under Зелена Долина
    for m in members:
        if not (m["brand_id"] and m["brand_names"] and phrases) or vg.mentions_brand(m["raw"], m["brand_names"]):
            continue
        fam = _BRAND_FAMILY.get(m["brand_id"], m["brand_id"])
        named = named_brands(m["raw"], phrases)
        other = {b for b in named if _BRAND_FAMILY.get(b, b) != fam}
        # naming its own maker ("ЧАЈ АЛКАЛОИД" under Гуд Нејчр) is no mismatch,
        # whatever common word ("ДУПЛЕКС") is also some brand's name
        if other and len(other) == len(named):
            flags.append({"check": "brand", "odd": [f"{m['raw']} [brand {m['brand_names'][0]}; text names {len(other)} other]"]})
    return flags


def load(conn, gold_ids: list[str]) -> dict[str, list[dict]]:
    rows = conn.execute(
        """select l.gold_product_id::text, s.id::text, s.chain_id::text, ch.slug, s.raw_string, s.brand_id::text,
                  s.size_value, s.size_unit, s.package_size,
                  case when b.id is null then '{}'::text[] else array_remove(array[b.canonical_name, b.canonical_name_en], null) ||
                       coalesce((select array_agg(a.raw_text) from brand_aliases a where a.brand_id = b.id), '{}') end
           from silver_products_gold_product l join silver_products s on s.id = l.silver_product_id
           join chains ch on ch.id = s.chain_id left join brands b on b.id = s.brand_id
           where l.gold_product_id::text = any(%s) order by 1, ch.slug""", (gold_ids,)).fetchall()
    out: dict[str, list[dict]] = defaultdict(list)
    for g, sid, cid, slug, raw, bid, sv, su, ps, names in rows:
        out[g].append({"id": sid, "chain_id": cid, "chain": slug, "raw": raw, "brand_id": bid, "size_value": sv,
                       "size_unit": su, "package_size": ps, "brand_names": tuple(names)})
    return out


def multi_chain_ids(conn) -> list[str]:
    return [g for (g,) in conn.execute(
        """select l.gold_product_id::text from silver_products_gold_product l join silver_products s on s.id = l.silver_product_id
           group by 1 having count(distinct s.chain_id) > 1""")]


def known_good_ids(conn) -> list[str]:
    """Multi-chain products a person confirmed: reviewed ok, an approved merge,
    or every link set by hand."""
    return [g for (g,) in conn.execute(
        """select g from (
             select product_id::text g from quality_reviews where layer = 'gold' and verdict = 'ok'
             union select keeper_gold_product_id::text from gold_merge_candidates where status = 'approved' and keeper_gold_product_id is not null
             union select l.gold_product_id::text from silver_products_gold_product l group by 1 having bool_and(l.source = 'manual')) k
           where g in (select l.gold_product_id::text from silver_products_gold_product l join silver_products s on s.id = l.silver_product_id
                       group by 1 having count(distinct s.chain_id) > 1)""")]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--sample", type=int)
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--known-good", action="store_true")
    ap.add_argument("--ids")
    ap.add_argument("--run", help="gold products whose links this gold run created or moved")
    ap.add_argument("--all", action="store_true", help="every multi-chain gold product")
    args = ap.parse_args()
    with db.connect() as conn:
        load_brand_families(conn)
        codes = code_index(conn)
        phrases = brand_phrases(conn)
        if args.ids:
            ids, label = [l.strip() for l in open(args.ids) if l.strip()], f"ids from {args.ids}"
        elif args.run:
            ids = [g for (g,) in conn.execute(
                """select distinct gold_product_id::text from silver_products_gold_product
                   where moved_by_gold_run_id::text = %s or gold_run_id::text = %s""", (args.run, args.run))]
            ids = [g for g in ids if g in set(multi_chain_ids(conn))]
            label = f"multi-chain gold products touched by gold run {args.run}"
        elif args.all:
            ids, label = multi_chain_ids(conn), "all multi-chain gold products"
        elif args.known_good:
            ids, label = known_good_ids(conn), "known-good (confirmed by a person)"
        else:
            pool = multi_chain_ids(conn)
            ids = random.Random(args.seed).sample(pool, min(args.sample or 400, len(pool)))
            label = f"random sample of {len(ids)} / {len(pool)} multi-chain gold products (seed {args.seed})"
        products = load(conn, ids)
        names = dict(conn.execute("select id::text, canonical_name from gold_products where id::text = any(%s)", (ids,)).fetchall())
    results = {g: audit_product(ms, codes, phrases) for g, ms in products.items()}
    flagged = {g: f for g, f in results.items() if f}
    per_check = defaultdict(int)
    for f in flagged.values():
        for c in {x["check"] for x in f}:
            per_check[c] += 1
    lines = [f"# Gold audit — {label}", "", f"{len(codes)} article codes learned; {len(flagged)} of {len(results)} products flagged: "
             + ", ".join(f"{c} {n}" for c, n in sorted(per_check.items())), ""]
    for g, f in sorted(flagged.items(), key=lambda kv: kv[1][0]["check"]):
        lines.append(f"## {names.get(g, g)}  `{g}`")
        lines += [f"- {m['chain']}: {m['raw']}" for m in products[g]]
        for x in f:
            lines.append(f"  - **{x['check']}**: " + " | ".join(x["odd"]))
        lines.append("")
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    md = LOGS / f"gold_audit_{stamp}.md"
    md.write_text("\n".join(lines))
    (LOGS / f"gold_audit_{stamp}.json").write_text(json.dumps({"label": label, "flagged": flagged}, ensure_ascii=False, indent=1))
    print("\n".join(lines[:3]))
    print(md)


if __name__ == "__main__":
    main()
