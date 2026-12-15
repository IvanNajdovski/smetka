"""Put the stored size into gold names that leave it out, and write spirits'
ages one way.

  uv run fix_name_sizes.py                # dry run: data/logs/fix_name_sizes_<ts>.tsv
  uv run fix_name_sizes.py --apply        # writes, and logs old names to revert

Sizes: a released or pending gold product with size_value/size_unit whose
Macedonian (or English) name names no size gets it at the end ("ДЕЛИЦИУС
Рибички Крекери" -> "... 360г", English "360g"); a bare number equal to the
size gets its unit ("Палачинки 280" -> "280г"). A name already stating a
different size is left for flag_gold_sizes (it's a size question, not a
name one). One piece ("1 count") isn't added, nor 1 kg (chains write
"1КГ" on loose goods too: it would read as a 1 kg pack); 1000 g / 1000 ml print
as 1кг / 1л. A pack (package_size > 1) prints "4x200г".

Ages (spirits, the Alcoholic Beverages department only, gold and silver):
"12 Годишен", "12 Год.", "12г", "12 JO", "12 Години Старо" -> "12 Години";
English "12 Years", "12 Year", "12 Yo" -> "12 Year Old". "г" counts as
years only on a product sized in ml/l and never when it equals the size.
"""
import argparse
import csv
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

import db
from normalize import parse_size

LOGS = Path(__file__).resolve().parents[2] / "data" / "logs"
MK_UNIT = {"g": "г", "kg": "кг", "ml": "мл", "l": "л", "count": "ком"}
EN_UNIT = {"g": "g", "kg": "kg", "ml": "ml", "l": "l", "count": "pcs"}


def size_text(value, unit, pack, english):
    v = float(value)
    if unit == "g" and v >= 1000 and (v / 1000) * 4 == int((v / 1000) * 4):
        v, unit = v / 1000, "kg"
    elif unit == "ml" and v >= 1000 and (v / 1000) * 4 == int((v / 1000) * 4):
        v, unit = v / 1000, "l"
    num = f"{v:g}"
    s = f"{num}{(EN_UNIT if english else MK_UNIT)[unit]}"
    return f"{pack}x{s}" if pack and pack > 1 else s


def same_size(p, value, unit):
    if p is None:
        return False
    v = float(value)
    pv, pu = float(p.value), p.unit
    conv = {"kg": ("g", 1000), "l": ("ml", 1000)}
    if pu in conv:
        pu, pv = conv[pu][0], pv * conv[pu][1]
    if unit in conv:
        unit, v = conv[unit][0], v * conv[unit][1]
    return pu == unit and abs(pv - v) < 0.01


def add_size(name, value, unit, pack, english):
    """New name, or None when unchanged / not ours to change."""
    if not name or value is None or not unit:
        return None
    if unit == "count" and float(value) == 1:
        return None
    flat = re.sub(r"[\s.]", "", name.lower())
    if any(re.sub(r"[\s.]", "", size_text(value, unit, pack, e).lower()) in flat for e in (False, True)):
        return None  # printed already, where parse_size won't read it ("240l" bags, "2x44 pcs")
    p = parse_size(name)
    if p is not None:
        return None  # states a size: the same one, or a size question
    v = float(value)
    shown = f"{v:g}"
    if unit == "g" and v == 1000:
        return None  # loose goods priced per kg read as a 1 kg pack ("Gala Apple 1kg")
    if re.search(rf"(?<![\w.,]){re.escape(shown)}(?![\d.,])", name) and unit == "count":
        return None  # "Резерва 10", "Extra 6pcs", "30pk": the count is printed
    # "Паштета 75 Грама", "Палачинки 280" (the last word): the size without its unit
    m = re.search(rf"(?<![\w.,%+-]){re.escape(shown)}(\s+(грама|грам|гр))?$", name, re.IGNORECASE)
    if m and unit != "count" and not re.search(r"(spf|спф|mg|мг)\s*$", name[:m.start()], re.IGNORECASE):
        return name[:m.start()] + size_text(value, unit, pack, english)
    if unit == "count" and re.search(r"(?<![\w.,])\d+(?![\w.,%])", name):
        return None  # "Сет 32 Дела": a count is already printed
    return f"{name.rstrip()} {size_text(value, unit, pack, english)}"


# --- ages
MK_AGE = re.compile(
    r"(?<![\d.,])(\d{1,2})\s*(?:-?\s*)(годишен|годишно|годишна|години|годи|год\.?|ј\.?\s?о\.?|jo|yo|ѕо|y\.o\.?)"
    r"(?:\s+старо)?(?![\wа-шѓѕјљњќџ])", re.IGNORECASE)
MK_AGE_G = re.compile(r"(?<![\d.,])(\d{1,2})\s*г\.?(?:\s+старо)?(?![\wа-шѓѕјљњќџ])", re.IGNORECASE)
EN_AGE = re.compile(r"(?<![\d.,])(\d{1,2})\s*(?:-\s*)?(years?(?:\s+old)?|yo|y\.o\.?|yr)(?![\w])", re.IGNORECASE)


def fix_age(name, english, value, unit):
    if not name:
        return None
    if english:
        new = EN_AGE.sub(lambda m: f"{m.group(1)} Year Old", name)
    else:
        new = MK_AGE.sub(lambda m: f"{m.group(1)} Години", name)
        if unit in ("ml", "l"):
            def g(m):  # "Пралине 87г" in a set is grams; spirits are aged under 40 years
                return f"{m.group(1)} Години" if int(m.group(1)) <= 40 and not same_size(
                    parse_size(m.group(0)), value, unit) else m.group(0)
            new = MK_AGE_G.sub(g, new)
    new = re.sub(r"\s{2,}", " ", new).strip()
    return new if new != name else None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--only", choices=["sizes", "ages"])
    a = ap.parse_args()
    conn = db.connect()
    cur = conn.cursor()
    changes = []  # (table, id, field, old, new, kind)
    if a.only != "ages":
        # loose goods: 1 kg with no member printing a number before its unit
        # ("ГРОЗЈЕ КГ", "LIME") is the price per kg, not a 1 kg pack
        cur.execute("""select g.id, g.canonical_name, g.canonical_name_en, g.size_value, g.size_unit, g.package_size,
                              (g.size_unit = 'g' and g.size_value = 1000 and not exists (
                                 select 1 from silver_products_gold_product l join silver_products s on s.id=l.silver_product_id
                                 where l.gold_product_id=g.id and s.raw_string ~* '\\d\\s*(кг|kg|kgr|кгр|000\\s*(г|g)|гр|gr)'))
                       from gold_products g where g.status in ('released','pending') and g.size_value is not null""")
        for gid, mk, en, v, u, pack, loose in cur.fetchall():
            if loose:
                continue
            for field, name, eng in (("canonical_name", mk, False), ("canonical_name_en", en, True)):
                new = add_size(name, v, u, pack, eng)
                if new and new != name:
                    changes.append(("gold_products", str(gid), field, name, new, "size"))
    if a.only != "sizes":
        for table in ("gold_products", "silver_products"):
            cur.execute(f"""select t.id, t.canonical_name, t.canonical_name_en, t.size_value, t.size_unit
                            from {table} t join categories c on c.id=t.category_id
                            join categories p on p.id=c.parent_id where p.name_en='Alcoholic Beverages'""")
            for rid, mk, en, v, u in cur.fetchall():
                for field, name, eng in (("canonical_name", mk, False), ("canonical_name_en", en, True)):
                    new = fix_age(name, eng, v, u)
                    if new:
                        changes.append((table, str(rid), field, name, new, "age"))
    ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    out = LOGS / f"fix_name_sizes_{ts}.tsv"
    with out.open("w", newline="") as f:
        w = csv.writer(f, delimiter="\t")
        w.writerow(["table", "id", "field", "old", "new", "kind"])
        w.writerows(changes)
    by = {}
    for c in changes:
        by[(c[0], c[2], c[5])] = by.get((c[0], c[2], c[5]), 0) + 1
    for k, n in sorted(by.items()):
        print(*k, n)
    print(f"{len(changes)} change(s); list {out}")
    if not a.apply:
        print("dry run")
        return
    for table, rid, field, old, new, _ in changes:
        cur.execute(f"update {table} set {field}=%s where id=%s and {field}=%s", (new, rid, old))
    conn.commit()
    (LOGS / f"fix_name_sizes_{ts}_revert.json").write_text(json.dumps(changes, ensure_ascii=False))
    print("APPLIED")


if __name__ == "__main__":
    sys.exit(main())
