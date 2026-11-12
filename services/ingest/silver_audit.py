"""Read-only audit of in-scope silver rows against their own listing text:
does the row carry the facts its raw string states, and do they agree? No
model calls; nothing is written to the database.

    uv run silver_audit.py                 # every in-scope row
    uv run silver_audit.py --chains vero,spar

Per row (a fact the raw text doesn't state is never counted):
  size_missing     raw states a size, silver has none
  size_conflict    both have one, same unit, more than 2% apart (or different units)
  pack_conflict    raw states a multipack count (6X330МЛ, 1.5Л 6/1), silver's package_size differs
  brand_conflict   text doesn't name the row's brand but names another (outside its maker family)
  brand_missing    no brand, text names exactly one known brand of 5+ letters
  variant_missing  raw names a flavour/scent/colour/fat%... the name drops
  variant_conflict name and raw name different members of one variant group
  set_missing      raw is a set or gift pack, the name doesn't say so
  no_category      category_id is NULL
  no_english       canonical_name_en is NULL

Writes data/logs/silver_audit_<stamp>.md (counts per chain, examples) and .json.
"""

import argparse
import json
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

import db
import variant_guard as vg
from build_gold_products import _BRAND_FAMILY, load_brand_families
from categorize import OUT_OF_SCOPE_MAIN_CATEGORIES
from gold_audit import brand_phrases, named_brands
from normalize import parse_size

LOGS = Path(__file__).resolve().parents[2] / "data" / "logs"
CHECKS = ("size_missing", "size_conflict", "pack_conflict", "brand_conflict", "brand_missing",
          "variant_missing", "variant_conflict", "set_missing", "no_category", "no_english")
_SKIP_GROUPS = {"set", "set-part"}


def audit_row(r: dict, phrases) -> list[tuple[str, str]]:
    out = []
    raw, name = r["raw"], r["name"] or ""
    size = parse_size(raw)
    if size:
        if r["size_value"] is None:
            out.append(("size_missing", f"{size.value:g}{size.unit}"))
        elif r["size_unit"] != size.unit:
            out.append(("size_conflict", f"raw {size.value:g}{size.unit}, silver {float(r['size_value']):g}{r['size_unit']}"))
        elif abs(float(r["size_value"]) - size.value) > 0.02 * max(size.value, 1e-9):
            out.append(("size_conflict", f"raw {size.value:g}{size.unit}, silver {float(r['size_value']):g}{r['size_unit']}"))
        if size.package_count and size.package_count > 1 and (r["package_size"] or 1) != size.package_count:
            out.append(("pack_conflict", f"raw x{size.package_count}, silver x{r['package_size']}"))
    named = named_brands(raw, phrases)
    if r["brand_id"]:
        if r["brand_names"] and not vg.mentions_brand(raw, r["brand_names"]) and r["brand_id"] not in named:
            fam = _BRAND_FAMILY.get(r["brand_id"], r["brand_id"])
            other = {b for b in named if _BRAND_FAMILY.get(b, b) != fam}
            if other:
                out.append(("brand_conflict", f"brand {r['brand_names'][0]}; text names {', '.join(sorted(r['brand_lookup'][b] for b in other))}"))
    else:
        long = {b for b in named if len(r["brand_lookup"].get(b, "")) >= 5}
        if len(long) == 1:
            out.append(("brand_missing", f"text names {r['brand_lookup'][next(iter(long))]}"))
    if name:
        rv, nv = vg.variant_members(raw), vg.variant_members(name)
        dropped = [g for g in rv if g not in _SKIP_GROUPS and g not in nv]
        if dropped:
            out.append(("variant_missing", ", ".join(dropped)))
        clash = [g for g in rv if g not in _SKIP_GROUPS and g in nv and rv[g] - nv[g] and nv[g] - rv[g]]
        if clash:
            out.append(("variant_conflict", ", ".join(clash)))
        if vg.is_set(raw) and not vg.is_set(name):
            out.append(("set_missing", ""))
    if r["category_id"] is None:
        out.append(("no_category", ""))
    if not r["name_en"]:
        out.append(("no_english", ""))
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--chains")
    ap.add_argument("--examples", type=int, default=6, help="examples per check and chain in the report")
    args = ap.parse_args()
    chains = args.chains.split(",") if args.chains else None
    with db.connect() as conn:
        load_brand_families(conn)
        phrases = brand_phrases(conn)
        lookup = dict(conn.execute("select id::text, canonical_name from brands"))
        names = defaultdict(list)
        for bid, n in conn.execute(
                """select id::text, canonical_name from brands union all select id::text, canonical_name_en from brands where canonical_name_en is not null
                   union all select brand_id::text, raw_text from brand_aliases"""):
            names[bid].append(n)
        rows = conn.execute(
            """select s.id::text, ch.slug, s.raw_string, s.canonical_name, s.canonical_name_en, s.brand_id::text,
                      s.size_value, s.size_unit, s.package_size, s.category_id::text
               from silver_products s join chains ch on ch.id = s.chain_id
               left join categories c on c.id = s.category_id left join categories p on p.id = c.parent_id
               where (coalesce(p.name, c.name) is null or not (coalesce(p.name, c.name) = any(%s)))
                 and (%s::text[] is null or ch.slug = any(%s))""",
            (list(OUT_OF_SCOPE_MAIN_CATEGORIES), chains, chains)).fetchall()
    per_chain = Counter()
    hits: dict[tuple[str, str], list] = defaultdict(list)
    for sid, chain, raw, name, name_en, bid, sv, su, ps, cat in rows:
        per_chain[chain] += 1
        r = {"raw": raw, "name": name, "name_en": name_en, "brand_id": bid, "size_value": sv, "size_unit": su,
             "package_size": ps, "category_id": cat, "brand_names": tuple(names.get(bid, ())), "brand_lookup": lookup}
        for check, detail in audit_row(r, phrases):
            hits[(chain, check)].append({"id": sid, "raw": raw, "name": name, "detail": detail})
    order = sorted(per_chain, key=lambda c: -per_chain[c])
    lines = ["# Silver audit (in-scope rows vs their own listing text)", "",
             "| chain | rows | " + " | ".join(CHECKS) + " |", "|---|---:|" + "---:|" * len(CHECKS)]
    for ch in order + ["all"]:
        n = per_chain[ch] if ch != "all" else sum(per_chain.values())
        cells = []
        for c in CHECKS:
            k = len(hits[(ch, c)]) if ch != "all" else sum(len(hits[(x, c)]) for x in order)
            cells.append(f"{k} ({100 * k / n:.1f}%)" if k else "0")
        lines.append(f"| {ch} | {n} | " + " | ".join(cells) + " |")
    for c in CHECKS[:-2]:
        lines += ["", f"## {c}"]
        for ch in order:
            ex = hits[(ch, c)]
            if ex:
                lines.append(f"- **{ch}** ({len(ex)}):")
                lines += [f"  - `{e['raw']}` → {e['name']} — {e['detail']}" for e in ex[:args.examples]]
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    md = LOGS / f"silver_audit_{stamp}.md"
    md.write_text("\n".join(lines))
    (LOGS / f"silver_audit_{stamp}.json").write_text(json.dumps(
        {f"{ch}|{c}": v for (ch, c), v in hits.items()}, ensure_ascii=False))
    print("\n".join(lines[:len(order) + 5]))
    print(md)


if __name__ == "__main__":
    main()
